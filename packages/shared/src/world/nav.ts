import { init, NavMeshQuery, type NavMesh } from 'recast-navigation'
import { generateSoloNavMesh } from '@recast-navigation/generators'
import type { MapDef } from '../maps/types'
import { distXZ, type Vec3 } from '../utilities/math'
import { collisionSolids, quatYX, terrainMesh } from './physics'

let ready: Promise<void> | null = null
export const initNav = () => (ready ??= init())

/** Triangle soup of everything that blocks walking. Doors are left out: bots open them. */
const triangles = (map: MapDef) => {
  const pos: number[] = [], idx: number[] = []
  const solids = collisionSolids(map)
  for (const g of map.glass) solids.push({ shape: 'box', x: g.x, y: g.y, z: g.z, hx: g.w / 2, hy: g.h / 2, hz: 0.03, ry: g.ry, rx: 0, mat: 'glass', visible: false, collide: true })
  const F = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]]
  for (const s of solids) {
    const q = quatYX(s.ry, s.rx), base = pos.length / 3
    for (let i = 0; i < 8; i++) {
      const x = i & 4 ? s.hx : -s.hx, y = i & 2 ? s.hy : -s.hy, z = i & 1 ? s.hz : -s.hz
      const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x)
      pos.push(s.x + x + q.w * tx + q.y * tz - q.z * ty, s.y + y + q.w * ty + q.z * tx - q.x * tz, s.z + z + q.w * tz + q.x * ty - q.y * tx)
    }
    for (const [a, b, c, d] of F) idx.push(base + a!, base + b!, base + c!, base + a!, base + c!, base + d!)
  }
  if (map.terrain) {
    const t = terrainMesh(map.terrain), base = pos.length / 3
    for (const v of t.pos) pos.push(v)
    for (const i of t.idx) idx.push(base + i)
  }
  return { pos, idx }
}

const EXT = { x: 1.5, y: 1.5, z: 1.5 }

export class Nav {
  private readonly mesh: NavMesh
  private readonly query: NavMeshQuery
  constructor(map: MapDef) {
    const { pos, idx } = triangles(map)
    const { x0, z0, x1, z1 } = map.bounds
    const r = generateSoloNavMesh(pos, idx, {
      cs: 0.15, ch: 0.1, walkableSlopeAngle: 48, walkableHeight: 18, walkableClimb: 4, walkableRadius: 2,
      minRegionArea: 50, mergeRegionArea: 20, maxEdgeLen: 60, maxSimplificationError: 1.2,
      bounds: [[x0, -4, z0], [x1, 14, z1]],
    })
    if (!r.success) throw new Error('Navmesh generation failed: ' + r.error)
    this.mesh = r.navMesh
    this.query = new NavMeshQuery(this.mesh, { maxNodes: 4096 })
  }
  path(a: Vec3, b: Vec3): Vec3[] | null {
    const r = this.query.computePath(a, b, { halfExtents: EXT })
    return r.success && r.path.length ? r.path.map((p) => ({ x: p.x, y: p.y, z: p.z })) : null
  }
  closest(p: Vec3): Vec3 | null {
    const r = this.query.findClosestPoint(p, { halfExtents: EXT })
    return r.success ? { x: r.point.x, y: r.point.y, z: r.point.z } : null
  }
  /** A random walkable place at most `radius` away. The query only promises to start inside the circle and may end far outside. */
  around(p: Vec3, radius: number): Vec3 | null {
    let far: Vec3 | null = null
    for (let n = 0; n < 5; n++) {
      const r = this.query.findRandomPointAroundCircle(p, radius, { halfExtents: EXT })
      if (!r.success) return null
      far = { x: r.randomPoint.x, y: r.randomPoint.y, z: r.randomPoint.z }
      if (distXZ(far, p) <= radius) return far
    }
    // Small circle on a large surface: a place on the way there
    const k = (radius * Math.sqrt(Math.random())) / distXZ(far!, p)
    const c = this.query.findClosestPoint({ x: p.x + (far!.x - p.x) * k, y: p.y, z: p.z + (far!.z - p.z) * k }, { halfExtents: EXT })
    return c.success && distXZ(c.point, p) <= radius + 0.5 ? { x: c.point.x, y: c.point.y, z: c.point.z } : { x: p.x, y: p.y, z: p.z }
  }
  dispose() { this.query.destroy(); this.mesh.destroy() }
}
