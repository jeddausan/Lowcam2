import { Bone, Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { RF, type GameEvent, type RemoteRow } from '@lowcam/shared'
import { Dropped, Ragdoll, type Push, type Ray } from '../../apps/web/src/animation/Ragdoll'
import { blend, Eyes, Recorder } from '../../apps/web/src/gameplay/replay'

const row = (n: number, x: number, flags: number = RF.ALIVE | RF.GROUND, yaw = 0): RemoteRow => [n, x, 0, 0, yaw, 0, 1.78, 0, 3, 0, flags, 0, 0, 0, 0, -1, 0]
/** Killer 2 walks along x and kills player 1 at t = 10. */
const record = (seen = (_t: number) => true, until = 11.2) => {
  const r = new Recorder()
  for (let i = 0; i <= until * 30; i++) {
    const t = i / 30, dead = t >= 10
    const ev: GameEvent[] = i === 297 ? [{ e: 'shot', n: 2, w: 0, sup: 0, o: [0, 0, 0], h: [] }] : i === 300 ? [{ e: 'kill', k: 2, v: 1, w: 0, hs: 0, a: 0, dx: 0, dz: 1 }] : []
    r.add(t, seen(t) ? [row(2, t)] : [], row(1, 20, dead ? 0 : RF.ALIVE), ev)
  }
  return r
}
describe('kill replay', () => {
  it('shows the seconds before the kill and a moment after it', () => {
    const c = record().cut(2, 10, 4)!
    expect(c.from).toBeCloseTo(6.6, 1)
    expect(c.to).toBeCloseTo(10.5, 5)
    // Has to fit into the wait for the respawn
    const s = record().cut(2, 10, 2)!
    expect(s.to - s.from).toBeCloseTo(2, 1)
  })
  it('starts where the killer came into view, and is left out when that was too late', () => {
    expect(record((t) => t > 8).cut(2, 10, 4)!.from).toBeCloseTo(8, 0)
    expect(record((t) => t > 9.5).cut(2, 10, 4)).toBeNull()
    expect(record((t) => t < 9).cut(2, 10, 4)).toBeNull()
    expect(record().cut(3, 10, 4)).toBeNull()
  })
  it('plays positions smoothly and every event once', () => {
    const r = record(), at = r.at(9.05)
    expect(at.get(2)![1]).toBeCloseTo(9.05, 2)
    expect(at.get(1)![1]).toBe(20)
    const got: string[] = []
    for (let t = 9; t < 10.5; t += 0.017) got.push(...r.between(t, t + 0.017).map((e) => e.e))
    expect(got).toEqual(['shot', 'kill'])
  })
  it('does not glide across the map after a respawn', () => {
    expect(blend(row(1, 0), row(1, 30), 0.5)[1]).toBe(30)
    expect(blend(row(1, 0, 5, 3.1), row(1, 1, 5, -3.1), 0.5)[4]).toSatisfy((a: number) => Math.abs(Math.abs(a) - Math.PI) < 0.01)
  })
  it('raises the sights and carries on the steps of the one it follows', () => {
    const e = new Eyes(), r = row(2, 0, RF.ALIVE | RF.GROUND | RF.ADS)
    for (let i = 0; i < 30; i++) e.follow(r, 1 / 30)
    expect(e.p.ads).toBe(1)
    expect(e.p.bob).toBeCloseTo(3, 1)
    expect(e.p.slots[0].id).toBe('mr7')
  })
})

/** Joints of the soldier, as in blender/character.py. */
const J: [string, string | null, number, number, number][] = [
  ['hips', null, 0, 0.96, 0], ['spine', 'hips', 0, 0.12, 0], ['chest', 'spine', 0, 0.18, 0], ['neck', 'chest', 0, 0.22, 0], ['head', 'neck', 0, 0.09, 0],
  ...(['l', 'r'] as const).flatMap((s): [string, string, number, number, number][] => { const x = s === 'l' ? -1 : 1; return [[`arm_${s}`, 'chest', x * 0.195, 0.16, 0], [`fore_${s}`, `arm_${s}`, 0, 0.283, 0], [`hand_${s}`, `fore_${s}`, 0, 0.258, 0], [`thigh_${s}`, 'hips', x * 0.1, -0.03, 0], [`shin_${s}`, `thigh_${s}`, 0, 0.43, 0], [`foot_${s}`, `shin_${s}`, 0, 0.411, 0]] }),
]
const body = (x = 0, y = 0) => {
  const b: Record<string, Bone> = {}, root = new Bone()
  root.position.set(x, y, 0)
  for (const [n, p, px, py, pz] of J) { b[n] = new Bone(); b[n].position.set(px, py, pz); if (/^(arm|thigh)/.test(n)) b[n].rotation.x = Math.PI; (p ? b[p]! : root).add(b[n]) }
  root.updateMatrixWorld(true)
  return b
}
/** A floor with a step down at x = 0.6 and a wall at z = 1. */
const ray: Ray = (o, d, max) => {
  let best: ReturnType<Ray> = null
  for (const [h, in_] of [[0, (x: number) => x <= 0.6], [-1, (x: number) => x > 0.6]] as const) if (d.y < 0 && o.y > h) { const t = (h - o.y) / d.y; if (t <= max && in_(o.x + d.x * t) && (!best || t < best.t)) best = { t, nx: 0, ny: 1, nz: 0 } }
  if (d.z > 0 && o.z < 1) { const t = (1 - o.z) / d.z; if (t <= max && (!best || t < best.t)) best = { t, nx: 0, ny: 0, nz: -1 } }
  // The side of the step
  if (d.x < 0 && o.x > 0.6) { const t = (0.6 - o.x) / d.x, y = o.y + d.y * t; if (t <= max && y < 0 && y > -1 && (!best || t < best.t)) best = { t, nx: 1, ny: 0, nz: 0 } }
  return best
}
const push = (o: Partial<Push> = {}): Push => ({ dx: 0, dz: 1, power: 2, head: false, lift: 0, vx: 0, vy: 0, vz: 0, ...o })
describe('falling bodies', () => {
  it.each([['shot', {}], ['head', { head: true, dz: -1 }], ['running', { vz: 6 }], ['blast', { power: 4.5, lift: 2.6, dx: 0.7, dz: 0.7 }], ['over the edge', { dx: 1, dz: 0, vx: 5 }]] as [string, Partial<Push>][])('come to rest on the ground: %s', (_, o) => {
    for (let n = 0; n < 8; n++) {
      const b = body(), r = new Ragdoll(b, ray, push(o)), limb = r.p[7]!.distanceTo(r.p[9]!)
      let t = 0
      for (; t < 6 && !r.done; t += 1 / 30) { r.step(1 / 30); r.apply() }
      expect(r.done).toBe(true)
      expect(t).toBeLessThan(5.2)
      for (const p of r.p) { expect(p.y).toBeGreaterThan(p.x > 0.6 ? -1.03 : p.x < 0.5 ? -0.03 : -1.03); expect(p.z).toBeLessThan(1.03); expect(Number.isFinite(p.x + p.y + p.z)).toBe(true) }
      expect(Math.max(r.p[3]!.y, r.p[0]!.y)).toBeLessThan(0.75)
      expect(r.p[8]!.distanceTo(r.p[10]!)).toBeCloseTo(limb, 0)
      // The bones end up where the points are
      const hand = new Vector3().setFromMatrixPosition(b.hand_l!.matrixWorld)
      expect(hand.distanceTo(r.p[10]!)).toBeLessThan(0.16)
    }
  })
  it('the weapon lands on the floor', () => {
    const o = new Bone(), w = new Dropped(o, ray, push())
    o.position.set(0, 1.3, -0.3); o.quaternion.copy(new Quaternion())
    for (let i = 0; i < 150; i++) w.step(1 / 30, new Vector3())
    expect(w.done).toBe(true)
    expect(Math.abs(o.position.y)).toBeLessThan(0.1)
  })
})
