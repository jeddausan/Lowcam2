import { describe, expect, it } from 'vitest'
import { KillLog } from '../../apps/web/src/gameplay/kills'

const kill = (k: number, v: number, o = {}) => ({ e: 'kill' as const, k, v, w: 0, hs: 0, a: 0, dx: 0, dz: 1, ...o })
describe('kill messages', () => {
  it('name the victim, count quick kills and long streaks, and start over after a death', () => {
    const log = new KillLog(), at = (t: number, o = {}) => log.add(kill(1, 2, o), 1, t, 'Sato', false)
    expect(at(0)).toEqual({ title: 'Sato', sub: 'Eliminated', points: 100, head: false })
    expect(at(3)).toMatchObject({ sub: 'Double kill' })
    expect(at(6, { hs: 1 })).toMatchObject({ sub: 'Triple kill', points: 125 })
    expect(at(20, { hs: 1 })).toMatchObject({ sub: 'Headshot' })
    expect(at(40)).toMatchObject({ sub: '5 kills without dying' })
    expect(log.add(kill(3, 1), 1, 41, 'Me', false)).toBeNull()
    expect(at(42)).toMatchObject({ sub: 'Eliminated' })
  })
  it('cover assists and team kills, and nothing else', () => {
    const log = new KillLog()
    expect(log.add(kill(3, 2, { a: 1 }), 1, 0, 'Sato', false)).toMatchObject({ sub: 'Assist', points: 50 })
    expect(log.add(kill(1, 2), 1, 0, 'Sato', true)).toMatchObject({ points: -100 })
    expect(log.add(kill(3, 2), 1, 0, 'Sato', false)).toBeNull()
  })
})
