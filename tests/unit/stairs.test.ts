import { beforeAll, describe, expect, it } from 'vitest'
import { CMD_DT, COMBAT_MAPS, loadMap, PhysicsWorld, stepPlayer } from '@lowcam/shared'
import { Btn, cmd, init, player } from './helpers'

beforeAll(init)
const WAYS = [['run', 0, 1], ['sprint', Btn.SPRINT, 1], ['walk', Btn.WALK, 1], ['half stick', 0, 0.4], ['crouch', Btn.CROUCH, 1]] as const

describe('stairs', () => {
  it.each(COMBAT_MAPS)('of %s can be walked up and down at every speed, over their full width', (id) => {
    const m = loadMap(id), w = new PhysicsWorld(m), bad: string[] = []
    for (const s of m.solids.filter((x) => x.collide && x.rx > 0.2 && x.hy < 0.11 && x.hx < 2)) {
      const fx = -Math.sin(s.ry), fz = -Math.cos(s.ry), run = Math.cos(s.rx) * s.hz * 2, rise = Math.sin(s.rx) * s.hz * 2
      const bx = s.x - (fx * run) / 2, bz = s.z - (fz * run) / 2, by = s.y - rise / 2
      for (const up of [true, false]) for (const [name, b, mz] of WAYS) for (const off of [-0.4, 0, 0.4].filter((o) => Math.abs(o) < s.hx - 0.3)) {
        const p = player(), from = up ? -0.9 : run + 0.6
        p.x = bx + fx * from + Math.cos(s.ry) * off; p.z = bz + fz * from - Math.sin(s.ry) * off; p.y = by + (up ? 0.1 : rise + 0.15)
        const along = () => (p.x - bx) * fx + (p.z - bz) * fz
        for (let t = 0; t < 9 / CMD_DT && (up ? along() < run + 0.25 : along() > -0.25); t++) stepPlayer(p, cmd({ mz, b, yaw: s.ry + (up ? 0 : Math.PI) }), CMD_DT, w)
        if ((up ? along() < run + 0.25 : along() > -0.25) || Math.abs(p.y - by - (up ? rise : 0)) > 0.4) bad.push(`${up ? 'up' : 'down'}, ${name}, at ${bx.toFixed(1)} ${bz.toFixed(1)} side ${off}: stopped after ${along().toFixed(1)} m`)
      }
    }
    w.dispose()
    expect(bad).toEqual([])
  })
  it('do not let a player stand still and slide down', () => {
    const w = new PhysicsWorld(loadMap('industrial')), p = player()
    p.x = -6.95; p.z = 1.2; p.y = 1.9
    const wait = (n: number) => { for (let t = 0; t < n / CMD_DT; t++) stepPlayer(p, cmd(), CMD_DT, w) }
    wait(1)
    const { y, z } = p
    wait(3)
    expect(p.grounded).toBe(true)
    expect(Math.hypot(p.y - y, p.z - z)).toBeLessThan(0.02)
    w.dispose()
  })
})
