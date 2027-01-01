import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedMesh, LineBasicMaterial, LineSegments, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, NormalBlending, Object3D, PlaneGeometry, Points, Quaternion, ShaderMaterial, TetrahedronGeometry, Vector3, type PointLight, type Scene,
} from 'three'
import { DEBRIS_GROUPS, RAPIER, surfaceOf, MAT_IDS, type Impact, type MapDef, type PhysicsWorld, type Surface, type Vec3 } from '@lowcam/shared'
import { nodeOf, type ModelSet } from '../core/assets'
import { flashGeo } from '../weapons/ViewModel'

const UP = new Vector3(0, 0, 1)
interface Particle { life: number; max: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; s0: number; s1: number; r: number; g: number; b: number; a: number; grav: number; drag: number }

/** Fixed-size pool of camera-facing sprites drawn in one call. */
class Sprites {
  readonly points: Points
  private readonly live: Particle[] = []
  private readonly pos: BufferAttribute
  private readonly col: BufferAttribute
  private readonly size: BufferAttribute
  private readonly mat: ShaderMaterial
  constructor(private readonly max: number, additive: boolean) {
    const g = new BufferGeometry()
    g.setAttribute('position', (this.pos = new BufferAttribute(new Float32Array(max * 3), 3).setUsage(DynamicDrawUsage)))
    g.setAttribute('aCol', (this.col = new BufferAttribute(new Float32Array(max * 4), 4).setUsage(DynamicDrawUsage)))
    g.setAttribute('aSize', (this.size = new BufferAttribute(new Float32Array(max), 1).setUsage(DynamicDrawUsage)))
    this.mat = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? AdditiveBlending : NormalBlending, uniforms: { uH: { value: 800 } },
      vertexShader: 'attribute vec4 aCol; attribute float aSize; varying vec4 c; varying float n; uniform float uH; void main() { c = aCol; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = min(uH * 0.9, aSize * uH * projectionMatrix[1][1] * 0.5 / max(0.1, -p.z)); c.a *= smoothstep(0.15, 0.7, -p.z); n = fract(position.x * 7.3 + position.z * 3.1); }',
      fragmentShader: `varying vec4 c; varying float n; void main() { vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0; float a = atan(p.y, p.x);
        ${additive ? '' : 'r += 0.16 * sin(a * 3.0 + n * 40.0) * sin(a * 5.0 - n * 17.0);'} float f = smoothstep(1.0, ${additive ? '0.0' : '0.15'}, r); if (f <= 0.003) discard; gl_FragColor = vec4(c.rgb, c.a * f); }`,
    })
    this.points = new Points(g, this.mat)
    this.points.frustumCulled = false
    this.points.renderOrder = additive ? 21 : 20
  }
  add(p: Partial<Particle> & Vec3 & { max: number }) {
    if (this.live.length >= this.max) this.live.shift()
    this.live.push({ life: 0, vx: 0, vy: 0, vz: 0, s0: 0.1, s1: 0.3, r: 1, g: 1, b: 1, a: 1, grav: 0, drag: 1, ...p })
  }
  update(dt: number, h: number) {
    this.mat.uniforms.uH!.value = h
    let o = 0
    for (let i = 0; i < this.live.length; i++) {
      const p = this.live[i]!
      p.life += dt
      if (p.life >= p.max) continue
      this.live[o] = p
      const k = Math.exp(-p.drag * dt)
      p.vx *= k; p.vy = p.vy * k - p.grav * dt; p.vz *= k
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt
      const t = p.life / p.max
      this.pos.setXYZ(o, p.x, p.y, p.z)
      this.col.setXYZW(o, p.r, p.g, p.b, p.a * Math.min(1, t * 12) * (1 - t) ** 1.3)
      this.size.setX(o, p.s0 + (p.s1 - p.s0) * Math.sqrt(t))
      o++
    }
    this.live.length = o
    this.points.geometry.setDrawRange(0, o)
    this.points.visible = o > 0
    if (o) { this.pos.needsUpdate = this.col.needsUpdate = this.size.needsUpdate = true }
  }
  dispose() { this.points.geometry.dispose(); this.mat.dispose() }
}

const DUST: Record<Surface, [number, number, number]> = { concrete: [0.62, 0.6, 0.56], metal: [0.4, 0.4, 0.4], wood: [0.5, 0.38, 0.25], dirt: [0.34, 0.27, 0.19], glass: [0.8, 0.85, 0.85], flesh: [0.3, 0.02, 0.015] }

interface Body { rb: InstanceType<typeof RAPIER.RigidBody>; life: number; hit: boolean; i: number; pool: InstancedMesh; metal: boolean }
export interface EffectsHooks { light: (p: Vec3) => Color; casing: (p: Vec3) => void }

/** Every short-lived visual: tracers, bullet holes, dust, sparks, blood, smoke, casings, glass, explosions, rain. All pooled. */
export class Effects {
  readonly group = new Group()
  private readonly dust: Sprites
  private readonly glow: Sprites
  private readonly holes: InstancedMesh
  private holeN = 0
  private readonly tracers: { m: Mesh; t: number; len: number; from: Vector3; dir: Vector3 }[] = []
  private readonly tracerMat = new MeshBasicMaterial({ color: new Color(6, 4.2, 2), transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false, fog: false })
  private readonly tracerGeo = new PlaneGeometry(1, 1)
  private readonly flashMat = new MeshBasicMaterial({ color: new Color(14, 7.5, 2.6), transparent: true, blending: AdditiveBlending, depthWrite: false, side: 2, fog: false })
  private readonly flashes: { m: Mesh; t: number }[] = []
  private readonly bodies: Body[] = []
  private readonly casings: InstancedMesh
  private readonly shards: InstancedMesh
  private casingN = 0
  private shardN = 0
  private readonly max: { holes: number; casing: number; shard: number }
  private readonly lights: { l: PointLight; t: number; max: number; p: number }[]
  private rain: { mesh: LineSegments; drops: Float32Array; roof: Float32Array; n: number } | null = null
  private readonly nadeSrc: Object3D
  readonly grenades = new Map<number, { o: Object3D; last: Vector3; spin: number }>()

  constructor(scene: Scene, private readonly map: MapDef, private readonly phys: PhysicsWorld, models: ModelSet, lights: PointLight[], detail: number, private readonly hooks: EffectsHooks, dress: (o: Object3D) => void) {
    scene.add(this.group)
    this.max = { holes: [40, 90, 160][detail]!, casing: [8, 20, 36][detail]!, shard: [10, 36, 70][detail]! }
    this.dust = new Sprites([90, 260, 500][detail]!, false)
    this.glow = new Sprites([60, 160, 300][detail]!, true)
    this.group.add(this.dust.points, this.glow.points)
    const hg = new PlaneGeometry(0.085, 0.085)
    this.holes = new InstancedMesh(hg, new ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: 'varying vec2 u; void main() { u = uv - 0.5; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 u; void main() { float r = length(u) * 2.0; float a = atan(u.y, u.x); r *= 1.0 + 0.18 * sin(a * 5.0) * sin(a * 3.0 + 1.0); float core = smoothstep(0.42, 0.3, r); float rim = smoothstep(1.0, 0.35, r); gl_FragColor = vec4(mix(vec3(0.16, 0.15, 0.14), vec3(0.008), core), max(core * 0.96, rim * 0.42)); }',
    }), this.max.holes)
    this.holes.count = 0
    this.holes.frustumCulled = false
    this.group.add(this.holes)
    for (let i = 0; i < 14; i++) { const m = new Mesh(this.tracerGeo, this.tracerMat); m.visible = false; m.frustumCulled = false; this.group.add(m); this.tracers.push({ m, t: 9, len: 0, from: new Vector3(), dir: new Vector3() }) }
    for (let i = 0; i < 12; i++) { const m = new Mesh(flashGeo, this.flashMat); m.visible = false; this.group.add(m); this.flashes.push({ m, t: 0 }) }

    const src = nodeOf(models.weapons, 'casing')
    let cg: BufferGeometry | null = null
    src.traverse((o) => { if ((o as Mesh).isMesh) cg ??= (o as Mesh).geometry })
    this.casings = new InstancedMesh(cg!, new MeshStandardMaterial({ color: 0xb98a3c, metalness: 0.85, roughness: 0.35 }), this.max.casing)
    this.shards = new InstancedMesh(new TetrahedronGeometry(0.06).scale(1, 1, 0.12), new MeshStandardMaterial({ color: 0xa9c4c4, metalness: 0.1, roughness: 0.08, transparent: true, opacity: 0.4, depthWrite: false }), this.max.shard)
    for (const m of [this.casings, this.shards]) { m.count = 0; m.frustumCulled = false; this.group.add(m) }
    this.lights = lights.map((l) => ({ l, t: 9, max: 0.05, p: 0 }))
    this.nadeSrc = nodeOf(models.weapons, 'grenade').clone()
    dress(this.nadeSrc)
    if (map.atmosphere.rain) this.makeRain([260, 520, 900][detail]!)
  }

  // ---- Shots ------------------------------------------------------------------------------------
  light(p: Vec3, power: number, secs = 0.05, color = 0xffa860) {
    const s = this.lights.reduce((a, b) => (b.t / b.max > a.t / a.max ? b : a), this.lights[0]!)
    s.l.position.set(p.x, p.y, p.z)
    s.l.color.setHex(color)
    s.t = 0; s.max = secs; s.p = power
  }
  flash(at: Vector3, dir: Vector3, scale: number) {
    let n = 0
    for (const f of this.flashes) {
      if (f.t > 0) continue
      f.t = 0.045
      f.m.position.copy(at)
      f.m.quaternion.setFromUnitVectors(new Vector3(0, 0, -1), dir)
      f.m.rotateZ((n * Math.PI) / 2 + Math.random())
      f.m.scale.setScalar(scale * (0.8 + Math.random() * 0.5))
      if (++n === 2) break
    }
    for (let i = 0; i < 2; i++) this.dust.add({ x: at.x, y: at.y, z: at.z, vx: dir.x * 2 + Math.random() * 0.4, vy: dir.y * 2 + 0.3, vz: dir.z * 2 + Math.random() * 0.4, drag: 4, max: 0.5, s0: 0.06, s1: 0.4, ...this.tint([0.6, 0.6, 0.6], at), a: 0.13 })
  }
  /** Dust that a sliding body pushes along. */
  scuff(p: Vec3, vx: number, vz: number, s: Surface) {
    const c = this.tint(DUST[s], { x: p.x, y: p.y + 0.3, z: p.z }), r = () => Math.random() - 0.5
    this.dust.add({ x: p.x + r() * 0.3, y: p.y, z: p.z + r() * 0.3, vx: vx * 0.35 + r(), vy: 0.3 + Math.random() * 0.7, vz: vz * 0.35 + r(), drag: 3, grav: 0.1, max: 0.5 + Math.random() * 0.5, s0: 0.08, s1: s === 'dirt' ? 0.75 : 0.5, ...c, a: s === 'dirt' ? 0.34 : 0.2 })
  }
  tracer(from: Vector3, to: Vector3) {
    const len = from.distanceTo(to)
    if (len < 4) return
    const t = this.tracers.reduce((a, b) => (b.t > a.t ? b : a))
    t.from.copy(from); t.dir.copy(to).sub(from).normalize(); t.len = len; t.t = 0
  }
  private tint(c: readonly [number, number, number], at: Vec3) {
    const l = this.hooks.light(at)
    return { r: c[0] * l.r * 0.42, g: c[1] * l.g * 0.42, b: c[2] * l.b * 0.42 }
  }
  impact([x, y, z, nx, ny, nz, mat]: Impact): Surface | null {
    if (mat === -3) return null
    const s: Surface = mat === -1 ? 'flesh' : mat === -2 ? 'wood' : surfaceOf(MAT_IDS[mat]!)
    const c = this.tint(DUST[s], { x: x + nx * 0.1, y: y + ny * 0.1, z: z + nz * 0.1 })
    const n = s === 'metal' ? 2 : 5
    for (let i = 0; i < n; i++) {
      const sp = 0.5 + Math.random() * (s === 'flesh' ? 1.4 : 2.4)
      this.dust.add({ x, y, z, vx: nx * sp + (Math.random() - 0.5), vy: ny * sp + Math.random() * 0.7, vz: nz * sp + (Math.random() - 0.5), drag: 5, max: 0.35 + Math.random() * 0.6, s0: 0.03, s1: s === 'flesh' ? 0.22 : 0.42, ...c, a: s === 'flesh' ? 0.7 : 0.45, grav: s === 'flesh' ? 1.5 : 0.2 })
    }
    if (s === 'dirt' || s === 'concrete' || s === 'wood') for (let i = 0; i < 4; i++) this.dust.add({ x, y, z, vx: nx * 2.5 + (Math.random() - 0.5) * 3, vy: ny * 2.5 + 1 + Math.random() * 2, vz: nz * 2.5 + (Math.random() - 0.5) * 3, drag: 0.6, grav: 11, max: 0.7, s0: 0.035, s1: 0.025, r: c.r * 0.6, g: c.g * 0.6, b: c.b * 0.6, a: 1 })
    if (s === 'metal') { for (let i = 0; i < 7; i++) this.glow.add({ x, y, z, vx: nx * 3 + (Math.random() - 0.5) * 6, vy: ny * 3 + Math.random() * 4, vz: nz * 3 + (Math.random() - 0.5) * 6, drag: 1.5, grav: 12, max: 0.2 + Math.random() * 0.25, s0: 0.03, s1: 0.012, r: 9, g: 5, b: 1.8 }); this.light({ x: x + nx * 0.15, y: y + ny * 0.15, z: z + nz * 0.15 }, 1.2, 0.04) }
    if (mat >= 0 && s !== 'glass') {
      const m = new Matrix4().compose(new Vector3(x + nx * 0.004, y + ny * 0.004, z + nz * 0.004), new Quaternion().setFromUnitVectors(UP, new Vector3(nx, ny, nz)), new Vector3().setScalar(s === 'metal' ? 0.7 : 0.9 + Math.random() * 0.4))
      this.holes.setMatrixAt(this.holeN++ % this.max.holes, m)
      this.holes.count = Math.min(this.holeN, this.max.holes)
      this.holes.instanceMatrix.needsUpdate = true
    }
    return s
  }

  // ---- Debris -----------------------------------------------------------------------------------
  private body(pool: InstancedMesh, i: number, at: Vec3, v: Vec3, size: number, metal: boolean) {
    const old = this.bodies.findIndex((b) => b.pool === pool && b.i === i)
    if (old >= 0) { this.phys.world.removeRigidBody(this.bodies[old]!.rb); this.bodies.splice(old, 1) }
    const w = this.phys.world
    const rb = w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setLinvel(v.x, v.y, v.z).setAngvel({ x: (Math.random() - 0.5) * 30, y: (Math.random() - 0.5) * 30, z: (Math.random() - 0.5) * 30 }).setAngularDamping(1.5))
    w.createCollider(RAPIER.ColliderDesc.cuboid(size, size * 0.6, size * 1.4).setCollisionGroups(DEBRIS_GROUPS).setRestitution(0.35).setFriction(0.7).setDensity(3), rb)
    this.bodies.push({ rb, life: 0, hit: false, i, pool, metal })
  }
  casing(at: Vec3, v: Vec3) {
    const i = this.casingN++ % this.max.casing
    this.casings.count = Math.min(this.casingN, this.max.casing)
    this.body(this.casings, i, at, v, 0.008, true)
  }
  glass(i: number, quiet = false) {
    const g = this.map.glass[i]
    if (!g || quiet) return
    const c = Math.cos(g.ry), s = Math.sin(g.ry), n = Math.min(this.max.shard / 2, Math.ceil(g.w * g.h * 9))
    for (let k = 0; k < n; k++) {
      const u = (Math.random() - 0.5) * g.w * 0.9, v = (Math.random() - 0.5) * g.h * 0.9, id = this.shardN++ % this.max.shard, f = (Math.random() - 0.5) * 2.2
      this.shards.count = Math.min(this.shardN, this.max.shard)
      this.body(this.shards, id, { x: g.x + c * u, y: g.y + v, z: g.z - s * u }, { x: s * f, y: Math.random(), z: c * f }, 0.03, false)
    }
    const t = this.tint([0.9, 0.95, 0.95], g)
    for (let k = 0; k < 8; k++) this.dust.add({ x: g.x + c * (Math.random() - 0.5) * g.w, y: g.y + (Math.random() - 0.5) * g.h, z: g.z - s * (Math.random() - 0.5) * g.w, vy: -0.4, max: 0.7, s0: 0.1, s1: 0.5, ...t, a: 0.16 })
  }

  explosion(p: Vec3, big: boolean) {
    const k = big ? 2.3 : 1, t = this.tint([0.42, 0.39, 0.36], { x: p.x, y: p.y + 0.6, z: p.z })
    this.light({ x: p.x, y: p.y + 0.7, z: p.z }, big ? 220 : 70, big ? 0.6 : 0.3, 0xffa050)
    for (let i = 0; i < 9; i++) this.glow.add({ x: p.x, y: p.y + 0.3, z: p.z, vx: (Math.random() - 0.5) * 9 * k, vy: Math.random() * 6 * k, vz: (Math.random() - 0.5) * 9 * k, drag: 6, max: 0.16 + Math.random() * 0.2 * k, s0: 0.8 * k, s1: 2.4 * k, r: 8, g: 3.4, b: 0.9, a: 0.8 })
    for (let i = 0; i < 24; i++) this.glow.add({ x: p.x, y: p.y + 0.2, z: p.z, vx: (Math.random() - 0.5) * 22, vy: Math.random() * 13, vz: (Math.random() - 0.5) * 22, drag: 1.4, grav: 12, max: 0.4 + Math.random() * 0.5, s0: 0.06, s1: 0.02, r: 9, g: 5, b: 2 })
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.28, r = Math.random()
      this.dust.add({ x: p.x + Math.cos(a) * r * 0.6, y: p.y + 0.2 + Math.random() * 0.6, z: p.z + Math.sin(a) * r * 0.6, vx: Math.cos(a) * r * 7 * k, vy: 1 + Math.random() * 3.6 * k, vz: Math.sin(a) * r * 7 * k, drag: 3, grav: -0.25, max: 1.4 + Math.random() * 2.4, s0: 0.5, s1: 2.6 * k, ...t, a: 0.42 })
    }
  }
  setGrenades(list: readonly (readonly [number, Vec3])[], dt: number) {
    const seen = new Set<number>()
    for (const [id, p] of list) {
      seen.add(id)
      let g = this.grenades.get(id)
      if (!g) { g = { o: this.nadeSrc.clone(), last: new Vector3(p.x, p.y, p.z), spin: 0 }; this.grenades.set(id, g); this.group.add(g.o) }
      const v = Math.hypot(p.x - g.last.x, p.y - g.last.y, p.z - g.last.z)
      g.spin += v * 4
      g.last.set(p.x, p.y, p.z)
      g.o.position.copy(g.last)
      g.o.rotation.set(g.spin, id, g.spin * 0.4)
    }
    for (const [id, g] of this.grenades) if (!seen.has(id)) { g.o.removeFromParent(); this.grenades.delete(id) }
    void dt
  }

  // ---- Rain -------------------------------------------------------------------------------------
  private makeRain(n: number) {
    // Height of the first roof above every square metre keeps interiors dry.
    const b = this.map.bounds, W = 64, roof = new Float32Array(W * W)
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const h = this.phys.ray({ x: b.x0 + ((i + 0.5) / W) * (b.x1 - b.x0), y: 30, z: b.z0 + ((j + 0.5) / W) * (b.z1 - b.z0) }, { x: 0, y: -1, z: 0 }, 60)
      roof[j * W + i] = h ? h.y : 0
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(n * 6), 3).setUsage(DynamicDrawUsage))
    const mesh = new LineSegments(g, new LineBasicMaterial({ color: 0xaeb9c0, transparent: true, opacity: 0.2, depthWrite: false }))
    mesh.frustumCulled = false
    this.group.add(mesh)
    this.rain = { mesh, drops: Float32Array.from({ length: n * 3 }, () => Math.random()), roof, n }
  }
  private stepRain(dt: number, cam: Vec3) {
    const r = this.rain!, b = this.map.bounds, p = r.mesh.geometry.attributes.position as BufferAttribute
    const R = 22, H = 14
    for (let i = 0; i < r.n; i++) {
      const k = i * 3
      r.drops[k + 1] = (r.drops[k + 1]! - (dt * 11) / H + 1) % 1
      // Drops live in a box that wraps around the camera
      const x = cam.x + (((r.drops[k]! * R - cam.x) % R) + R) % R - R / 2, z = cam.z + (((r.drops[k + 2]! * R - cam.z) % R) + R) % R - R / 2
      const y = cam.y - 5 + r.drops[k + 1]! * H
      const gi = Math.floor(((x - b.x0) / (b.x1 - b.x0)) * 64), gj = Math.floor(((z - b.z0) / (b.z1 - b.z0)) * 64)
      const top = gi >= 0 && gi < 64 && gj >= 0 && gj < 64 ? r.roof[gj * 64 + gi]! : 0
      const len = y < top ? 0 : 0.34
      p.setXYZ(i * 2, x, y, z)
      p.setXYZ(i * 2 + 1, x + len * 0.08, y + len, z)
    }
    p.needsUpdate = true
  }

  update(dt: number, cam: Vector3, viewH: number) {
    this.dust.update(dt, viewH)
    this.glow.update(dt, viewH)
    for (const t of this.tracers) {
      if (t.t > 1) { t.m.visible = false; continue }
      const head = Math.min(t.len, t.t * 260 + 3), tail = Math.max(0, head - 7)
      t.t = head >= t.len ? 9 : t.t + dt
      t.m.visible = true
      const mid = (head + tail) / 2
      t.m.position.copy(t.from).addScaledVector(t.dir, mid)
      // Ribbon that faces the camera
      _z.copy(cam).sub(t.m.position)
      _y.copy(t.dir)
      _x.crossVectors(_y, _z).normalize()
      _z.crossVectors(_x, _y)
      _m.makeBasis(_x, _y, _z)
      t.m.quaternion.setFromRotationMatrix(_m)
      t.m.scale.set(0.012 + t.m.position.distanceTo(cam) * 0.0009, head - tail, 1)
    }
    for (const f of this.flashes) { f.t -= dt; f.m.visible = f.t > 0 }
    for (const l of this.lights) { l.t += dt; l.l.intensity = l.t < l.max ? l.p * (1 - l.t / l.max) : 0 }
    if (this.bodies.length) {
      this.phys.world.timestep = Math.min(dt, 1 / 30)
      this.phys.world.step()
      const m = new Matrix4(), one = new Vector3(1, 1, 1)
      for (let i = this.bodies.length - 1; i >= 0; i--) {
        const b = this.bodies[i]!, p = b.rb.translation(), q = b.rb.rotation()
        b.life += dt
        b.pool.setMatrixAt(b.i, m.compose(_x.set(p.x, p.y, p.z), _q.set(q.x, q.y, q.z, q.w), one))
        b.pool.instanceMatrix.needsUpdate = true
        if (!b.hit && b.metal && b.life > 0.15 && b.rb.linvel().y > -0.5) { b.hit = true; this.hooks.casing({ x: p.x, y: p.y, z: p.z }) }
        // At rest: keep the picture, drop the physics
        if (b.life > 3 || b.rb.isSleeping()) { this.phys.world.removeRigidBody(b.rb); this.bodies.splice(i, 1) }
      }
    }
    if (this.rain) this.stepRain(dt, cam)
  }
  /** New round: clean floor and walls. */
  clear() { this.holeN = 0; this.holes.count = 0; this.casingN = this.shardN = 0; this.casings.count = this.shards.count = 0; for (const b of this.bodies.splice(0)) this.phys.world.removeRigidBody(b.rb) }
  dispose() {
    this.dust.dispose(); this.glow.dispose()
    for (const m of [this.holes, this.casings, this.shards]) { (m.material as MeshStandardMaterial).dispose(); m.dispose() }
    this.holes.geometry.dispose(); this.shards.geometry.dispose()
    this.tracerGeo.dispose(); this.tracerMat.dispose(); this.flashMat.dispose()
    if (this.rain) { this.rain.mesh.geometry.dispose(); (this.rain.mesh.material as LineBasicMaterial).dispose() }
    this.group.removeFromParent()
  }
}
const _x = new Vector3(), _y = new Vector3(), _z = new Vector3(), _m = new Matrix4(), _q = new Quaternion()
