import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, Points, Quaternion, ShaderMaterial, Vector3, type Material,
} from 'three'
import { quatYX, terrainMesh, type MapDef, type PhysicsWorld, type PropType, type Solid } from '@lowcam/shared'
import { get, set } from 'idb-keyval'
import { nodeOf } from '../core/assets'
import { switchedLights, type MaterialLib, type Probe } from '../rendering/materials'
import { BAKE_VERSION, LightBaker } from './LightBaker'

const CELL = 26, PROP_CELL = 40
interface Bucket { mat: string; col: number[]; pos: number[]; nor: number[]; uv: number[]; idx: number[]; splat?: number[] }
interface Lod { near: Object3D[]; far: Object3D[]; x: number; z: number; dist: number }

const wait = () => new Promise<void>((r) => setTimeout(r))

/** Everything visible and static in a map, plus doors, glass and pickups. */
export class MapView {
  readonly group = new Group()
  readonly baker: LightBaker
  readonly doors: { pivot: Object3D; angle: number; target: number }[] = []
  readonly pickups: Object3D[] = []
  private glass: InstancedMesh | null = null
  private readonly lods: Lod[] = []
  private readonly geos: BufferGeometry[] = []
  private readonly own: Material[] = []

  constructor(private readonly map: MapDef, private readonly phys: PhysicsWorld, private readonly mats: MaterialLib, private readonly props: Object3D, private readonly detail: number) {
    this.baker = new LightBaker(map, phys, 14)
  }

  async build(progress: (f: number) => void) {
    const buckets = this.solids()
    if (this.map.terrain) buckets.push(this.terrain())
    await this.bake(buckets, progress)
    this.instances()
    this.movables()
    this.glow()
  }

  // ---- Static geometry --------------------------------------------------------------------------
  private solids(): Bucket[] {
    const by = new Map<string, Bucket>()
    const step = this.detail > 0 ? 1.25 : 2
    const v = new Vector3(), n = new Vector3(), q = new Quaternion(), a = new Vector3(), b = new Vector3()
    const { x0, x1, z0, z1 } = this.map.bounds
    for (const s of this.map.solids) {
      if (!s.visible) continue
      const { key: mat, color } = this.mats.tinted(`${s.mat}:${s.tint === undefined ? 'ffffff' : s.tint.toString(16).padStart(6, '0')}`, 'vertex')
      const key = `${mat}|${Math.floor(s.x / CELL)}|${Math.floor(s.z / CELL)}`
      let bk = by.get(key)
      if (!bk) by.set(key, (bk = { mat, col: [], pos: [], nor: [], uv: [], idx: [] }))
      const r = quatYX(s.ry, s.rx)
      q.set(r.x, r.y, r.z, r.w)
      const paint = () => { for (let i = bk.col.length; i < bk.pos.length; i += 3) bk.col.push(color.r, color.g, color.b) }
      if (s.shape === 'cyl') { this.addCylinder(bk, s, q); paint(); continue }
      const half = [s.hx, s.hy, s.hz] as const
      for (let ax = 0; ax < 3; ax++) for (const sign of [-1, 1]) {
        n.set(0, 0, 0).setComponent(ax, sign)
        const ua = ax === 0 ? 2 : 0, va = ax === 1 ? 2 : 1
        const hu = half[ua]!, hv = half[va]!
        const wn = n.clone().applyQuaternion(q)
        // Faces nobody can ever see
        if (wn.y < -0.9 && s.y - s.hy < 0.05) continue
        const cx = s.x + wn.x * half[ax]!, cz = s.z + wn.z * half[ax]!
        if (Math.abs(wn.y) < 0.1 && (cx > x1 + 0.1 || cx < x0 - 0.1 || cz > z1 + 0.1 || cz < z0 - 0.1)) continue
        const nu = Math.max(1, Math.min(60, Math.ceil((hu * 2) / step))), nv = Math.max(1, Math.min(60, Math.ceil((hv * 2) / step)))
        a.set(0, 0, 0).setComponent(ua, 1).applyQuaternion(q)
        b.set(0, 0, 0).setComponent(va, 1).applyQuaternion(q)
        const base = bk.pos.length / 3
        for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
          v.set(0, 0, 0).setComponent(ax, sign * half[ax]!).setComponent(ua, (i / nu * 2 - 1) * hu).setComponent(va, (j / nv * 2 - 1) * hv).applyQuaternion(q)
          v.x += s.x; v.y += s.y; v.z += s.z
          bk.pos.push(v.x, v.y, v.z)
          bk.nor.push(wn.x, wn.y, wn.z)
          bk.uv.push(v.dot(a), v.dot(b))
        }
        const flip = (ax === 0 ? -sign : ax === 1 ? -sign : sign) > 0
        for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
          const p = base + j * (nu + 1) + i, c = p + nu + 1
          if (flip) bk.idx.push(p, p + 1, c + 1, p, c + 1, c)
          else bk.idx.push(p, c + 1, p + 1, p, c, c + 1)
        }
      }
      paint()
    }
    return [...by.values()]
  }
  private addCylinder(bk: Bucket, s: Solid, q: Quaternion) {
    const g = new CylinderGeometry(s.hx, s.hx, s.hy * 2, 14, Math.max(1, Math.ceil(s.hy)))
    g.applyMatrix4(new Matrix4().compose(new Vector3(s.x, s.y, s.z), q, new Vector3(1, 1, 1)))
    const base = bk.pos.length / 3
    bk.pos.push(...g.attributes.position!.array)
    bk.nor.push(...g.attributes.normal!.array)
    const uv = g.attributes.uv!
    for (let i = 0; i < uv.count; i++) bk.uv.push(uv.getX(i) * s.hx * 6.28, uv.getY(i) * s.hy * 2)
    for (const i of g.index!.array) bk.idx.push(base + i)
    g.dispose()
  }
  private terrain(): Bucket {
    const t = this.map.terrain!, { pos, idx } = terrainMesh(t)
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(pos, 3))
    g.setIndex(new BufferAttribute(idx, 1))
    g.computeVertexNormals()
    const uv: number[] = [], splat: number[] = [], nor = [...g.attributes.normal!.array]
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i]!, z = pos[i + 2]!
      uv.push(x, -z)
      const road = Math.abs(z - Math.sin(x * 0.07) * 5)
      const pad = Math.hypot(x, z)
      const slope = 1 - nor[i + 1]!
      splat.push(Math.min(1, Math.max(0, Math.max(1.35 - road / 2.6, 1.5 - pad / 11, slope * 4 - 0.4))))
    }
    return { mat: 'terrain', col: [], pos: [...pos], nor, uv, idx: [...idx], splat }
  }

  private async bake(buckets: Bucket[], progress: (f: number) => void) {
    const total = buckets.reduce((s, b) => s + b.pos.length / 3, 0)
    const bake = new Float32Array(total * 3), lamp = new Float32Array(total * 3)
    const key = `lowcam.bake.${this.map.id}.${this.detail > 0 ? 1 : 0}`
    // Any change to geometry or lights changes this sum and invalidates the cached result.
    const sum = buckets.reduce((s, b) => b.pos.reduce((h, v) => (h * 31 + Math.round(v * 100)) | 0, s), 7) + this.map.lights.reduce((s, l) => s + l.power * l.x + l.color, 0) + this.map.atmosphere.ambientPower
    const id = `${BAKE_VERSION}:${total}:${sum}`
    const hit = await get<{ id: string; bake: Float32Array; lamp: Float32Array }>(key).catch(() => undefined)
    if (hit?.id === id) { bake.set(hit.bake); lamp.set(hit.lamp) } else {
      let o = 0, last = performance.now()
      const p = { x: 0, y: 0, z: 0 }, n = { x: 0, y: 0, z: 0 }
      for (const b of buckets) for (let i = 0; i < b.pos.length; i += 3, o += 3) {
        p.x = b.pos[i]!; p.y = b.pos[i + 1]!; p.z = b.pos[i + 2]!
        n.x = b.nor[i]!; n.y = b.nor[i + 1]!; n.z = b.nor[i + 2]!
        this.baker.sample(p, n, bake, lamp, o)
        if ((o & 255) === 0 && performance.now() - last > 40) { progress(o / (total * 3)); await wait(); last = performance.now() }
      }
      void set(key, { id, bake, lamp }).catch(() => {})
    }
    let o = 0
    for (const b of buckets) {
      const g = new BufferGeometry(), c = b.pos.length
      g.setAttribute('position', new BufferAttribute(new Float32Array(b.pos), 3))
      g.setAttribute('normal', new BufferAttribute(new Float32Array(b.nor), 3))
      g.setAttribute('uv', new BufferAttribute(new Float32Array(b.uv), 2))
      g.setAttribute('aBake', new BufferAttribute(bake.slice(o, o + c), 3))
      g.setAttribute('aLamp', new BufferAttribute(lamp.slice(o, o + c), 3))
      if (b.col.length) g.setAttribute('color', new BufferAttribute(new Float32Array(b.col), 3))
      if (b.splat) g.setAttribute('aSplat', new BufferAttribute(new Float32Array(b.splat), 1))
      g.setIndex(c / 3 > 65535 ? new BufferAttribute(new Uint32Array(b.idx), 1) : new BufferAttribute(new Uint16Array(b.idx), 1))
      const m = new Mesh(g, b.mat === 'terrain' ? this.mats.terrain('grass', 'dirt') : this.mats.get(b.mat, 'vertex'))
      m.castShadow = b.mat !== 'terrain'
      m.receiveShadow = true
      m.matrixAutoUpdate = false
      this.geos.push(g)
      this.group.add(m)
      o += c
    }
    progress(1)
  }

  // ---- Props ------------------------------------------------------------------------------------
  private instances() {
    const cells = new Map<string, { type: PropType; items: MapDef['props'] }>()
    this.map.props.forEach((p, i) => {
      if (p.type === 'grass_tuft' && this.detail < 2 && i % (this.detail ? 2 : 4)) return
      const size = p.type === 'grass_tuft' || p.type === 'bush' ? 18 : 30
      const key = `${p.type}|${Math.floor(p.x / size)}|${Math.floor(p.z / size)}`
      let c = cells.get(key)
      if (!c) cells.set(key, (c = { type: p.type, items: [] }))
      c.items.push(p)
    })
    const m4 = new Matrix4(), q = new Quaternion(), e = new Euler(), pos = new Vector3(), sc = new Vector3()
    const col = [0, 0, 0], lam = [0, 0, 0]
    // Props never move, so everything of one material in one area becomes a single mesh
    const merged = new Map<string, { spec: string; cast: boolean; col: number[]; pos: number[]; nor: number[]; uv: number[]; bake: number[]; lamp: number[]; idx: number[] }>()
    const v = new Vector3(), nm = new Quaternion()
    for (const { type, items } of cells.values()) {
      const bake = new Float32Array(items.length * 3), lamp = new Float32Array(items.length * 3)
      items.forEach((p, i) => {
        const at = { x: p.x, y: p.y + (type === 'lamp' ? -0.15 : type === 'grass_tuft' ? 0.15 : 1), z: p.z }
        // Start above the prop's own collision box, otherwise it would shade itself.
        const roof = this.phys.ray({ x: at.x, y: at.y, z: at.z }, { x: 0, y: 1, z: 0 }, 3, true)
        if (type !== 'lamp' && type !== 'grass_tuft' && type !== 'pipes' && type !== 'duct') at.y += roof ? Math.max(0, roof.t - 0.1) : 1.6
        for (const n of [{ x: 0, y: 1, z: 0 }, { x: 0.7, y: 0.3, z: 0.64 }, { x: -0.7, y: 0.3, z: -0.64 }]) {
          this.baker.sample(at, n, col, lam, 0)
          for (let k = 0; k < 3; k++) { bake[i * 3 + k]! += col[k]! / 3; lamp[i * 3 + k]! += lam[k]! / 3 }
        }
      })
      const cx = items.reduce((s, p) => s + p.x, 0) / items.length, cz = items.reduce((s, p) => s + p.z, 0) / items.length
      const make = (name: string): Object3D[] => {
        const out: Object3D[] = []
        nodeOf(this.props, name).traverse((o) => {
          const src = o as Mesh
          if (!src.isMesh) return
          const g = src.geometry.clone()
          g.setAttribute('aBake', new InstancedBufferAttribute(bake, 3))
          g.setAttribute('aLamp', new InstancedBufferAttribute(lamp, 3))
          const im = new InstancedMesh(g, this.mats.get((src.material as Material).name, 'instance'), items.length)
          items.forEach((p, i) => im.setMatrixAt(i, m4.compose(pos.set(p.x, p.y, p.z), q.setFromEuler(e.set(0, p.ry, 0)), sc.setScalar(p.s))))
          im.computeBoundingSphere()
          im.castShadow = type !== 'grass_tuft' && type !== 'lamp'
          im.receiveShadow = true
          im.matrixAutoUpdate = false
          this.geos.push(g)
          this.group.add(im)
          out.push(im)
        })
        return out
      }
      const lod = this.props.getObjectByName(type + '_lod1')
      // Plants are many and small: they stay instanced and fade with distance
      if (type === 'grass_tuft' || type === 'bush' || (lod && this.detail > 0)) {
        const near = make(type)
        if (lod || type === 'grass_tuft') this.lods.push({ near, far: lod ? make(type + '_lod1') : [], x: cx, z: cz, dist: type === 'grass_tuft' ? [22, 32, 46][this.detail]! : [16, 30, 44][this.detail]! })
        continue
      }
      nodeOf(this.props, type).traverse((o) => {
        const src = o as Mesh
        if (!src.isMesh) return
        const g = src.geometry, { key: spec, color } = this.mats.tinted((src.material as Material).name, 'instance'), cast = type !== 'lamp'
        const ap = g.attributes.position!, an = g.attributes.normal!, au = g.attributes.uv
        items.forEach((p, i) => {
          const key = `${spec}|${cast}|${Math.floor(p.x / PROP_CELL)}|${Math.floor(p.z / PROP_CELL)}`
          let b = merged.get(key)
          if (!b) merged.set(key, (b = { spec, cast, col: [], pos: [], nor: [], uv: [], bake: [], lamp: [], idx: [] }))
          const base = b.pos.length / 3
          nm.setFromEuler(e.set(0, p.ry, 0))
          for (let k = 0; k < ap.count; k++) {
            v.fromBufferAttribute(ap, k).multiplyScalar(p.s).applyQuaternion(nm)
            b.pos.push(v.x + p.x, v.y + p.y, v.z + p.z)
            v.fromBufferAttribute(an, k).applyQuaternion(nm)
            b.nor.push(v.x, v.y, v.z)
            b.col.push(color.r, color.g, color.b)
            b.uv.push(au?.getX(k) ?? 0, au?.getY(k) ?? 0)
            b.bake.push(bake[i * 3]!, bake[i * 3 + 1]!, bake[i * 3 + 2]!)
            b.lamp.push(lamp[i * 3]!, lamp[i * 3 + 1]!, lamp[i * 3 + 2]!)
          }
          if (g.index) for (let k = 0; k < g.index.count; k++) b.idx.push(base + g.index.getX(k))
          else for (let k = 0; k < ap.count; k++) b.idx.push(base + k)
        })
      })
    }
    for (const b of merged.values()) {
      const g = new BufferGeometry()
      for (const [name, data, n] of [['position', b.pos, 3], ['color', b.col, 3], ['normal', b.nor, 3], ['uv', b.uv, 2], ['aBake', b.bake, 3], ['aLamp', b.lamp, 3]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(data), n))
      g.setIndex(b.idx)
      const m = new Mesh(g, this.mats.get(b.spec, 'instance'))
      m.castShadow = b.cast
      m.receiveShadow = true
      m.matrixAutoUpdate = false
      this.geos.push(g)
      this.group.add(m)
    }
  }

  /** Light that hangs in the air: a halo around every lamp and a faint cone below it. Two draw calls for the whole map. */
  private glow() {
    const lamps = this.map.lights
    if (!lamps.length) return
    const pos: number[] = [], col: number[] = [], at: number[] = [], on: number[] = [], idx: number[] = [], c = new Color(), SIDES = 12
    const add = (l: (typeof lamps)[number], x: number, y: number, z: number, side: number, along: number, k: number) => { pos.push(x, y, z); col.push(c.r * k, c.g * k, c.b * k); at.push(side, along); on.push(l.group ? 1 : 0) }
    for (const l of lamps) {
      c.set(l.color)
      const under = this.phys.ray({ x: l.x, y: l.y - 0.2, z: l.z }, { x: 0, y: -1, z: 0 }, 8), h = Math.min(3.4, (under?.t ?? 3) * 0.92), r = h * 0.55, k = Math.min(1, l.power / 3)
      // Cone: fades downwards and towards its edge
      const base = pos.length / 3
      for (let i = 0; i <= SIDES; i++) { const a = (i / SIDES) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a); add(l, l.x + x * 0.14, l.y - 0.1, l.z + z * 0.14, 1, 0, k); add(l, l.x + x * r, l.y - 0.1 - h, l.z + z * r, 1, 1, k) }
      for (let i = 0; i < SIDES; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3) }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3)); g.setAttribute('at', new BufferAttribute(new Float32Array(at), 2)); g.setAttribute('aOn', new BufferAttribute(new Float32Array(on), 1))
    g.setIndex(idx)
    g.computeVertexNormals()
    const cone = new ShaderMaterial({ transparent: true, depthWrite: false, side: 2, blending: AdditiveBlending, uniforms: { uSwitched: switchedLights },
      vertexShader: 'attribute vec2 at; attribute float aOn; attribute vec3 color; uniform float uSwitched; varying vec3 c; varying float al; varying vec3 n, v; void main() { c = color * mix(1.0, uSwitched, aOn); al = at.y; n = normalMatrix * normal; vec4 p = modelViewMatrix * vec4(position, 1.0); v = -p.xyz; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying vec3 c; varying float al; varying vec3 n, v; void main() { float f = abs(dot(normalize(n), normalize(v))); gl_FragColor = vec4(c * f * f * (1.0 - al) * (1.0 - al) * 0.075 * smoothstep(0.3, 1.5, length(v)), 1.0); }' })
    const p = new BufferGeometry()
    p.setAttribute('position', new BufferAttribute(new Float32Array(lamps.flatMap((l) => [l.x, l.y - 0.14, l.z])), 3))
    p.setAttribute('color', new BufferAttribute(new Float32Array(lamps.flatMap((l) => { c.set(l.color); const k = Math.min(1, l.power / 3); return [c.r * k, c.g * k, c.b * k] })), 3))
    p.setAttribute('aOn', new BufferAttribute(new Float32Array(lamps.map((l) => (l.group ? 1 : 0))), 1))
    const halo = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uSwitched: switchedLights },
      vertexShader: 'attribute float aOn; attribute vec3 color; uniform float uSwitched; varying vec3 c; void main() { c = color * mix(1.0, uSwitched, aOn); vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = clamp(520.0 / max(0.6, -p.z), 4.0, 220.0); }',
      fragmentShader: 'varying vec3 c; void main() { float d = length(gl_PointCoord - 0.5) * 2.0, f = max(0.0, 1.0 - d); gl_FragColor = vec4(c * f * f * f * 0.55, 1.0); }' })
    this.own.push(cone, halo)
    this.geos.push(g, p)
    const a = new Mesh(g, cone), b = new Points(p, halo)
    for (const o of [a, b]) { o.frustumCulled = false; o.renderOrder = 20; o.matrixAutoUpdate = false; this.group.add(o) }
  }

  // ---- Doors, glass, pickups, switches ------------------------------------------------------------
  private movables() {
    const one = (name: string, probe: Probe) => {
      const o = nodeOf(this.props, name).clone()
      const free = this.mats.dress(o, probe)
      this.freeDress.push(free)
      // On the lowest setting only the biggest part casts a shadow, and only if it is a door
      const parts: Mesh[] = []
      o.traverse((m) => { m.receiveShadow = true; if ((m as Mesh).isMesh) parts.push(m as Mesh) })
      const size = (m: Mesh) => { m.geometry.computeBoundingSphere(); return m.geometry.boundingSphere!.radius }
      parts.sort((a, b) => size(b) - size(a)).forEach((m, i) => { m.castShadow = this.detail > 0 || (name === 'door' && i === 0) })
      return o
    }
    const lit = (x: number, y: number, z: number): Probe => ({ value: this.baker.probe({ x, y, z }, new Color(), 1) })
    for (const d of this.map.doors) {
      const c = Math.cos(d.ry), s = Math.sin(d.ry)
      const pivot = new Object3D()
      pivot.position.set(d.x - (c * d.w) / 2, d.y, d.z + (s * d.w) / 2)
      pivot.rotation.y = d.ry
      const leaf = one('door', lit(d.x + s * 0.4, d.y + 1.2, d.z + c * 0.4))
      leaf.position.set(d.w / 2, 0, 0)
      leaf.scale.set(d.w - 0.02, d.h - 0.02, 1)
      pivot.add(leaf)
      this.group.add(pivot)
      this.doors.push({ pivot, angle: 0, target: 0 })
    }
    for (const s of this.map.switches) {
      const o = one('switch', lit(s.x + Math.sin(s.ry) * 0.3, s.y, s.z + Math.cos(s.ry) * 0.3))
      o.position.set(s.x, s.y, s.z)
      o.rotation.y = s.ry
      this.group.add(o)
    }
    for (const p of this.map.pickups) {
      const o = one(p.kind === 'ammo' ? 'pickup_ammo' : 'pickup_med', lit(p.x, p.y + 0.6, p.z))
      o.position.set(p.x, p.y, p.z)
      this.pickups.push(o)
      this.group.add(o)
    }
    if (this.map.glass.length) {
      const mat = new MeshStandardMaterial({ color: 0xa9c4c4, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.2, side: 2, depthWrite: false, envMapIntensity: 1.4 })
      this.own.push(mat)
      const g = new PlaneGeometry(1, 1)
      this.geos.push(g)
      this.glass = new InstancedMesh(g, mat, this.map.glass.length)
      this.map.glass.forEach((_, i) => this.setGlass(i, false))
      this.glass.frustumCulled = false
      this.group.add(this.glass)
    }
  }
  private readonly freeDress: (() => void)[] = []

  setGlass(i: number, broken: boolean) {
    const g = this.map.glass[i]
    if (!g || !this.glass) return
    this.glass.setMatrixAt(i, new Matrix4().compose(new Vector3(g.x, g.y, g.z), new Quaternion().setFromEuler(new Euler(0, g.ry, 0)), broken ? new Vector3(0, 0, 0) : new Vector3(g.w, g.h, 1)))
    this.glass.instanceMatrix.needsUpdate = true
  }
  setDoor(i: number, open: boolean, instant = false) {
    const d = this.doors[i]
    if (!d) return
    d.target = open ? 1.75 : 0
    if (instant) d.angle = d.target
  }

  update(dt: number, cx: number, cz: number) {
    for (const [i, d] of this.doors.entries()) {
      if (d.angle === d.target) continue
      d.angle += (d.target - d.angle) * Math.min(1, dt * 9)
      if (Math.abs(d.angle - d.target) < 0.003) d.angle = d.target
      d.pivot.rotation.y = this.map.doors[i]!.ry + d.angle
    }
    for (const l of this.lods) {
      const near = Math.hypot(l.x - cx, l.z - cz) < l.dist
      for (const o of l.near) o.visible = near
      for (const o of l.far) o.visible = !near
    }
  }
  dispose() {
    this.geos.forEach((g) => g.dispose())
    this.own.forEach((m) => m.dispose())
    this.freeDress.forEach((f) => f())
    this.group.traverse((o) => { if ((o as InstancedMesh).isInstancedMesh) (o as InstancedMesh).dispose() })
    this.group.removeFromParent()
  }
}
