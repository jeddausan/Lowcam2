import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Act, makePlayerState, makeSlot } from '@lowcam/shared'
import { guide, Tutorial } from '../../apps/web/src/gameplay/tutorial'

beforeEach(() => guide.set({ v: null }))
const start = () => {
  const done = vi.fn(), t = new Tutorial(done), p = makePlayerState(makeSlot('mr7', []), makeSlot('c17', []))
  Object.assign(p, { alive: true, nades: 2, act: Act.READY })
  const s = { p, yaw: 0, pitch: 0, hits: 0, use: 0, planted: false }
  return { done, t, p, s, run: (seconds: number, fps = 30) => { for (let i = 0; i < seconds * fps; i++) t.update(1 / fps, s) } }
}
describe('guide for new players', () => {
  it.each([60, 20, 4, 1.5])('counts a quick look around at %s pictures per second', (fps) => {
    const { t, s } = start()
    t.update(1 / fps, s)
    // 3.5 radians within 0.6 seconds, in as many pieces as the device draws pictures
    const n = Math.max(1, Math.floor(fps * 0.6))
    for (let i = 0; i < n; i++) { s.yaw += 3.5 / n; t.update(1 / fps, s) }
    for (let i = 0; i < 3 * fps; i++) t.update(1 / fps, s)
    expect(t.step).toBe(1)
  })
  it('only goes on when a step was really done', () => {
    const { t, p, s, run, done } = start(), w = p.slots[0]
    run(5); expect(t.step).toBe(0)
    for (let i = 0; i < 30; i++) { s.yaw += 0.1; run(0.03) }
    run(1); expect(t.step).toBe(1)
    // A respawn far away is not a walk
    p.x += 40; run(2); expect(t.step).toBe(1)
    for (let i = 0; i < 70; i++) { p.x += 0.1; run(0.03) }
    run(1); expect(t.step).toBe(2)
    p.sprint = 1; run(2); expect(t.step).toBe(2)
    p.slide = 0.5; run(0.1); p.slide = 0; run(1); expect(t.step).toBe(3)
    s.hits = 2; run(2); expect(t.step).toBe(3)
    s.hits = 3; run(1); expect(t.step).toBe(4)
    w.mag = 20; p.act = Act.RELOAD; run(0.5); p.act = Act.READY; run(1); expect(t.step).toBe(4)
    p.act = Act.RELOAD; run(0.5); w.mag = 30; p.act = Act.READY; run(1); expect(t.step).toBe(5)
    p.nades--; run(1); expect(t.step).toBe(6)
    s.use = 0.9; run(2); expect(t.step).toBe(6)
    expect(done).not.toHaveBeenCalled()
    s.planted = true; run(1)
    expect(done).toHaveBeenCalledOnce()
    expect(guide.value.v?.title).toBe('You are ready')
    run(8); expect(guide.value.v).toBeNull()
  })
})
