import { beforeAll, describe, expect, it } from 'vitest'
import { COMBAT_MAPS, dist, distXZ, loadMap, Nav, PhysicsWorld, STANCE_HEIGHT } from '@lowcam/shared'
import { init } from './helpers'

beforeAll(init)
describe.each(COMBAT_MAPS)('map %s', (id) => {
  const map = loadMap(id)
  let phys: PhysicsWorld, nav: Nav
  beforeAll(() => { phys = new PhysicsWorld(map); nav = new Nav(map) })

  it('has free, grounded spawn points', () => {
    for (const s of map.spawns) {
      expect(phys.fits({ x: s.x, y: s.y + 0.1, z: s.z }, STANCE_HEIGHT[0]!, 0.02), `spawn ${s.x},${s.z} blocked`).toBe(true)
      expect(phys.blocked({ x: s.x, y: s.y + 0.5, z: s.z }, { x: 0, y: -1, z: 0 }, 1), `spawn ${s.x},${s.z} floating`).toBe(true)
    }
    expect(map.spawns.filter((s) => s.team === 0).length).toBeGreaterThanOrEqual(6)
    expect(map.spawns.filter((s) => s.team === 1).length).toBeGreaterThanOrEqual(6)
  })
  it('connects every spawn, site and pickup by walking', () => {
    const from = map.spawns[0]!
    for (const [kind, list] of [['spawn', map.spawns], ['site', map.sites], ['pickup', map.pickups]] as const) for (const p of list) {
      const path = nav.path(from, p), end = path?.at(-1)
      expect(end && dist(end, p) < 1.3, `${kind} ${p.x},${p.y},${p.z} unreachable, path ends at ${JSON.stringify(end)}`).toBe(true)
    }
  })
  it('finds random places that are really near', () => {
    for (const site of map.sites) for (const radius of [1.3, 5, 9]) for (let i = 0; i < 60; i++) expect(distXZ(nav.around(site, radius)!, site)).toBeLessThan(radius + 0.51)
  })
  it('has no line of sight between the team spawns', () => {
    const eye = (s: { x: number; y: number; z: number }) => ({ x: s.x, y: s.y + 1.6, z: s.z })
    for (const a of map.spawns.filter((s) => s.team === 0)) for (const b of map.spawns.filter((s) => s.team === 1)) expect(phys.los(eye(a), eye(b)), `${a.x},${a.z} sees ${b.x},${b.z}`).toBe(false)
  })
  it('has two sites at comparable distances', () => {
    const len = (p: { x: number; y: number; z: number }[] | null) => p!.slice(1).reduce((s, q, i) => s + dist(q, p![i]!), 0)
    const a = map.spawns.find((s) => s.team === 0)!, d = map.spawns.find((s) => s.team === 1)!
    for (const s of map.sites) {
      const la = len(nav.path(a, s)), ld = len(nav.path(d, s))
      expect(ld / la, `site ${s.name}: attackers ${la.toFixed(0)} m, defenders ${ld.toFixed(0)} m`).toBeLessThan(1.6)
    }
  })
})
