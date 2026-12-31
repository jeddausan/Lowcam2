import RAPIER from '@dimforge/rapier3d-compat'
import type { MapDef, Solid } from '../maps/types'
import type { Vec3 } from '../utilities/math'
import { PLAYER_RADIUS } from '../constants'
import { PROPS } from './props'
import type { MatId } from './materials'

let ready: Promise<void> | null = null
export const initPhysics = () => (ready ??= RAPIER.init())
export { RAPIER }

const SOLID = 1, GLASS = 2, DEBRIS = 4
const groups = (mem: number, filter: number) => ((mem << 16) | filter) >>> 0
const Q_BULLET = groups(0xffff, SOLID | GLASS), Q_SOLID = groups(0xffff, SOLID)
export const DEBRIS_GROUPS = groups(DEBRIS, SOLID | GLASS)

export interface RayHit { t: number; x: number; y: number; z: number; nx: number; ny: number; nz: number; mat: MatId; glass: number }
interface Tag { mat: MatId; glass: number }

export const quatYX = (ry: number, rx: number) => {
  const cy = Math.cos(ry / 2), sy = Math.sin(ry / 2), cx = Math.cos(rx / 2), sx = Math.sin(rx / 2)
  return { x: cy * sx, y: sy * cx, z: -sy * sx, w: cy * cx }
}

export const terrainMesh = (t: NonNullable<MapDef['terrain']>) => {
  const n = t.n + 1
  const pos = new Float32Array(n * n * 3)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i
    pos.set([(i / t.n - 0.5) * t.size, t.heights[k]!, (j / t.n - 0.5) * t.size], k * 3)
  }
  const idx = new Uint32Array(t.n * t.n * 6)
  let o = 0
  for (let j = 0; j < t.n; j++) for (let i = 0; i < t.n; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1
    idx.set([a, c, b, b, c, d], o)
    o += 6
  }
  return { pos, idx }
}

/** All blocking solids of a map, including the ones contributed by props. */
export const collisionSolids = (map: MapDef): Solid[] => {
  const out = map.solids.filter((s) => s.collide)
  for (const p of map.props) {
    const def = PROPS[p.type]
    const c = Math.cos(p.ry), s = Math.sin(p.ry)
    for (const [bx, by, bz, hx, hy, hz] of def.boxes) {
      const x = bx * p.s, z = bz * p.s
      out.push({ shape: 'box', x: p.x + x * c + z * s, y: p.y + by * p.s, z: p.z - x * s + z * c, hx: hx * p.s, hy: hy * p.s, hz: hz * p.s, ry: p.ry, rx: 0, mat: def.mat, visible: false, collide: true })
    }
  }
  return out
}

/** Static collision world of one map plus its door and glass state. Used by server, offline play and prediction. */
export class PhysicsWorld {
  readonly world: RAPIER.World
  readonly doorOpen: boolean[]
  readonly glassBroken: boolean[]
  private readonly tags = new Map<number, Tag>()
  private readonly doorCol: RAPIER.Collider[] = []
  private readonly glassCol: RAPIER.Collider[] = []
  private readonly kcc: RAPIER.KinematicCharacterController
  private readonly mover: RAPIER.Collider
  private readonly rayObj = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 })
  private moverHalf = 0
  private freed = false

  constructor(readonly map: MapDef) {
    const w = (this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }))
    const add = (d: RAPIER.ColliderDesc, g: number, tag: Tag) => {
      const c = w.createCollider(d.setCollisionGroups(groups(g, 0xffff)).setFriction(0.8))
      this.tags.set(c.handle, tag)
      return c
    }
    for (const s of collisionSolids(map)) {
      const d = s.shape === 'cyl' ? RAPIER.ColliderDesc.cylinder(s.hy, s.hx) : RAPIER.ColliderDesc.cuboid(s.hx, s.hy, s.hz)
      add(d.setTranslation(s.x, s.y, s.z).setRotation(quatYX(s.ry, s.rx)), SOLID, { mat: s.mat, glass: -1 })
    }
    if (map.terrain) {
      const { pos, idx } = terrainMesh(map.terrain)
      add(RAPIER.ColliderDesc.trimesh(pos, idx), SOLID, { mat: map.terrain.mat, glass: -1 })
    }
    for (const d of map.doors) this.doorCol.push(add(RAPIER.ColliderDesc.cuboid(d.w / 2, d.h / 2, 0.04).setTranslation(d.x, d.y + d.h / 2, d.z).setRotation(quatYX(d.ry, 0)), SOLID, { mat: 'wood', glass: -1 }))
    map.glass.forEach((g, i) => this.glassCol.push(add(RAPIER.ColliderDesc.cuboid(g.w / 2, g.h / 2, 0.02).setTranslation(g.x, g.y, g.z).setRotation(quatYX(g.ry, 0)), GLASS, { mat: 'glass', glass: i })))
    this.doorOpen = map.doors.map(() => false)
    this.glassBroken = map.glass.map(() => false)

    this.mover = w.createCollider(RAPIER.ColliderDesc.capsule(0.5, PLAYER_RADIUS).setSensor(true).setCollisionGroups(0))
    this.kcc = w.createCharacterController(0.02)
    this.kcc.enableAutostep(0.36, 0.12, false)
    this.kcc.enableSnapToGround(0.3)
    this.kcc.setMaxSlopeClimbAngle(0.9)
    this.kcc.setMinSlopeSlideAngle(0.95)
    w.step()
  }

  private pose(pos: Vec3, height: number) {
    const half = Math.max(0.01, height / 2 - PLAYER_RADIUS)
    if (Math.abs(half - this.moverHalf) > 1e-5) {
      this.mover.setHalfHeight(half)
      this.moverHalf = half
    }
    this.mover.setTranslation({ x: pos.x, y: pos.y + half + PLAYER_RADIUS, z: pos.z })
  }

  /** Moves `pos` (feet) by the wanted displacement, sliding along geometry. Returns whether it stands on ground. */
  move(pos: Vec3, height: number, dx: number, dy: number, dz: number, snap: boolean): boolean {
    this.pose(pos, height)
    if (snap) this.kcc.enableSnapToGround(0.3)
    else this.kcc.disableSnapToGround()
    this.kcc.computeColliderMovement(this.mover, { x: dx, y: dy, z: dz }, undefined, Q_BULLET)
    const m = this.kcc.computedMovement()
    pos.x += m.x
    pos.y += m.y
    pos.z += m.z
    return this.kcc.computedGrounded()
  }

  /** True when a body of `height` fits at `pos`. */
  fits(pos: Vec3, height: number, margin = 0.05): boolean {
    const half = Math.max(0.01, height / 2 - PLAYER_RADIUS)
    const shape = new RAPIER.Capsule(half, PLAYER_RADIUS - margin)
    return !this.world.intersectionWithShape({ x: pos.x, y: pos.y + half + PLAYER_RADIUS + margin, z: pos.z }, { x: 0, y: 0, z: 0, w: 1 }, shape, undefined, Q_BULLET, this.mover)
  }

  ray(o: Vec3, d: Vec3, max: number, throughGlass = false): RayHit | null {
    const r = this.rayObj
    r.origin.x = o.x; r.origin.y = o.y; r.origin.z = o.z
    r.dir.x = d.x; r.dir.y = d.y; r.dir.z = d.z
    const h = this.world.castRayAndGetNormal(r, max, true, undefined, throughGlass ? Q_SOLID : Q_BULLET)
    if (!h) return null
    const tag = this.tags.get(h.collider.handle) ?? { mat: 'concrete' as MatId, glass: -1 }
    const t = h.timeOfImpact
    return { t, x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t, nx: h.normal.x, ny: h.normal.y, nz: h.normal.z, mat: tag.mat, glass: tag.glass }
  }

  /** Cheap occlusion test along a direction. */
  blocked(o: Vec3, d: Vec3, max: number): boolean {
    const r = this.rayObj
    r.origin.x = o.x; r.origin.y = o.y; r.origin.z = o.z
    r.dir.x = d.x; r.dir.y = d.y; r.dir.z = d.z
    return this.world.castRay(r, max, true, undefined, Q_SOLID) !== null
  }
  /** Line of sight; glass does not block it. */
  los(a: Vec3, b: Vec3): boolean {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z
    const l = Math.hypot(dx, dy, dz)
    return l < 0.01 || !this.blocked(a, { x: dx / l, y: dy / l, z: dz / l }, l - 0.01)
  }

  setDoor(i: number, open: boolean) {
    if (this.doorOpen[i] === undefined || this.doorOpen[i] === open) return
    this.doorOpen[i] = open
    // An open leaf rests against the wall, so it neither blocks people nor bullets.
    this.doorCol[i]!.setEnabled(!open)
    this.world.step()
  }
  breakGlass(i: number) {
    if (this.glassBroken[i] !== false) return
    this.glassBroken[i] = true
    this.glassCol[i]!.setEnabled(false)
    this.world.step()
  }
  resetGlass() {
    this.glassCol.forEach((c, i) => { c.setEnabled(true); this.glassBroken[i] = false })
    this.world.step()
  }
  dispose() {
    if (this.freed) return
    this.freed = true
    this.world.free()
  }
}
