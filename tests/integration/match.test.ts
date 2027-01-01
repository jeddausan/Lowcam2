import { beforeAll, describe, expect, it } from 'vitest'
import { anglesTo, AWAY_SECONDS, Btn, CmdBatch, COMBAT_MAPS, CreateSchema, DEFAULT_LOADOUT, DEFAULT_SETTINGS, eyePos, Match, MODES, MOVE, PROTOCOL_VERSION, TICK_RATE, type GameEvent, type MatchPlayer } from '@lowcam/shared'
import { BotBrain } from '../../packages/shared/src/ai/bot'
import { cmd, init, settings } from '../unit/helpers'

beforeAll(init)
const step = (m: Match, seconds: number, each?: (evs: GameEvent[]) => void) => {
  for (let i = 0; i < seconds * TICK_RATE && !m.result; i++) {
    m.tick()
    each?.((m as unknown as { broadcast: GameEvent[] }).broadcast)
    m.endTick()
  }
}
/** Two humans facing each other in the open on the industrial east yard. */
const duel = (o = {}) => {
  const m = new Match(settings(o))
  const a = m.addPlayer({ name: 'A', team: 0 }), b = m.addPlayer({ name: 'B', team: 1 })
  step(m, 7)
  const put = (p: MatchPlayer, x: number, z: number) => { Object.assign(p.ps, { x, y: 0.03, z, vx: 0, vz: 0, act: 0 }); p.protectedUntil = 0 }
  put(a, 3.5, -3); put(b, 3.5, -9)
  let seq = 0
  const send = (p: MatchPlayer, c = {}, n = 2) => m.input(p.nid, Array.from({ length: n }, () => cmd({ seq: ++seq + 1000, vt: m.time, ...c })))
  step(m, 0.5)
  return { m, a, b, put, send }
}

describe('dropped players', () => {
  it('leave the fight after a moment and come back with their score', () => {
    const { m, a, b } = duel()
    a.kills = 3
    m.lostTouch(a.nid)
    step(m, AWAY_SECONDS - 1)
    expect(a.ps.alive).toBe(true)
    step(m, 8)
    expect(a.ps.alive).toBe(false)
    expect([a.deaths, b.kills, ...m.rules.score]).toEqual([0, 0, 0, 0])
    m.inTouch(a.nid)
    step(m, 0.5)
    expect([a.ps.alive, a.kills]).toEqual([true, 3])
    // A reloaded page counts its commands from 1
    const x = a.ps.x, z = a.ps.z
    for (let i = 1; i < 60; i += 2) { m.input(a.nid, [cmd({ seq: i, mz: 1 }), cmd({ seq: i + 1, mz: 1 })]); step(m, 1 / 30) }
    expect(Math.hypot(a.ps.x - x, a.ps.z - z)).toBeGreaterThan(0.4)
    m.dispose()
  })
})

describe('recovery', () => {
  const wound = (o = {}) => { const d = duel(o); d.m.damage(d.b, d.a, 70, 'torso', 0, d.b.ps); return d }
  it('starts after six quiet seconds and stops at 60', () => {
    const { m, a, b } = wound()
    step(m, 5.5)
    expect(b.ps.hp).toBe(30)
    m.damage(b, a, 5, 'torso', 0, b.ps)
    step(m, 5.5)
    expect(b.ps.hp).toBe(25)
    step(m, 2)
    expect(b.ps.hp).toBeGreaterThan(35)
    step(m, 10)
    expect(b.ps.hp).toBe(60)
    expect(a.ps.hp).toBe(100)
    m.dispose()
  })
  it('does not exist in Search and Destroy', () => {
    const { m, b } = wound({ mode: 'snd' })
    step(m, 12)
    expect(b.ps.hp).toBe(30)
    m.dispose()
  })
})

describe('bot matches', () => {
  it.each(COMBAT_MAPS)('team deathmatch finishes on %s', (map) => {
    const m = new Match(settings({ map, bots: 8, scoreLimit: 12, minutes: 8 }))
    step(m, 500)
    expect(m.result).not.toBeNull()
    expect(m.result!.score[0] + m.result!.score[1]).toBeGreaterThan(8)
    // Nobody fell out of the map.
    for (const p of m.players.values()) expect(p.ps.y).toBeGreaterThan(-5)
    m.dispose()
  })
  it('free for all names a single winner', () => {
    const m = new Match(settings({ mode: 'ffa', bots: 6, scoreLimit: 6 }))
    step(m, 600)
    expect(m.result!.rows[0]![3]).toBeGreaterThan(0)
    m.dispose()
  })
  it('search and destroy plays rounds and swaps sides', () => {
    let rounds = 0
    const sides = new Set<number>()
    for (const map of ['bunker', 'facility'] as const) {
      const m = new Match(settings({ mode: 'snd', map, bots: 8, scoreLimit: 4 }))
      step(m, 1400, (evs) => {
        for (const e of evs) if (e.e === 'round') rounds++
        sides.add(m.rules.state(m.players.values().next().value!).attackers)
      })
      expect(Math.max(...m.result!.score)).toBe(4)
      m.dispose()
    }
    expect(rounds).toBeGreaterThanOrEqual(8)
    expect(sides).toEqual(new Set([0, 1]))
  })
  it.each(COMBAT_MAPS)('a bot carries the charge to a site and it detonates on %s', (map) => {
    const m = new Match(settings({ mode: 'snd', map, scoreLimit: 4 }))
    // The only defender hovers out of reach, so nothing but the objective decides the round.
    const d = m.addPlayer({ name: 'D', team: 1 })
    const brain = new BotBrain(1)
    brain.attach(m, m.addPlayer({ name: 'Bot', team: 0 }, brain))
    const seen: string[] = []
    for (let i = 0; i < 175 && !seen.includes('explode'); i++) for (let k = 0; k < TICK_RATE; k++) {
      Object.assign(d.ps, { y: 300, vy: 0 })
      m.tick()
      for (const e of (m as unknown as { broadcast: GameEvent[] }).broadcast) if (e.e === 'bomb') seen.push(e.what)
      m.endTick()
    }
    expect(seen.slice(0, 2)).toEqual(['plant', 'explode'])
    m.dispose()
  })
})

describe('server authority', () => {
  it('kills with validated hits, counts score and respawns the victim', () => {
    const { m, a, b, send } = duel()
    let killed = false
    for (let i = 0; i < 90 && !killed; i++) {
      const aim = anglesTo(eyePos(a.ps), { x: b.ps.x, y: b.ps.y + 1.1, z: b.ps.z })
      send(a, { ...aim, b: Btn.AIM | (i > 12 ? Btn.FIRE : 0) }); send(b)
      step(m, 1 / 30, (evs) => { killed ||= evs.some((e) => e.e === 'kill' && e.k === a.nid && e.v === b.nid) })
    }
    expect(killed).toBe(true)
    expect(a.kills).toBe(1)
    expect(b.deaths).toBe(1)
    expect(m.rules.score).toEqual([1, 0])
    step(m, 5)
    expect(b.ps.alive).toBe(true)
    expect(b.ps.hp).toBe(100)
    m.dispose()
  })
  it('does not hit through walls', () => {
    const { m, a, b, put, send } = duel()
    put(b, 3.5, -16); step(m, 0.2)
    for (let i = 0; i < 30; i++) { send(a, { ...anglesTo(eyePos(a.ps), { x: 3.5, y: 1.1, z: -16 }), b: Btn.FIRE }); send(b); step(m, 1 / 30) }
    expect(b.ps.hp).toBe(100)
    m.dispose()
  })
  it('friendly fire is off unless enabled', () => {
    for (const friendlyFire of [false, true]) {
      const { m, a, b, send } = duel({ friendlyFire })
      b.team = 0
      for (let i = 0; i < 20; i++) { send(a, { ...anglesTo(eyePos(a.ps), { x: 3.5, y: 1.1, z: -9 }), b: Btn.FIRE }); send(b); step(m, 1 / 30) }
      expect(b.ps.hp < 100).toBe(friendlyFire)
      m.dispose()
    }
  })
  it('compensates for latency, but only within limits', () => {
    const { m, a, b, put, send } = duel()
    const past = m.time
    step(m, 0.2)
    put(b, 9.5, -9) // moved away since
    step(m, 1 / 30)
    const aim = anglesTo(eyePos(a.ps), { x: 3.5, y: 1.1, z: -9 })
    a.ps.ads = 1
    send(a, { ...aim, vt: past, b: Btn.FIRE | Btn.AIM }, 1)
    step(m, 1 / 30)
    expect(b.ps.hp).toBeLessThan(100)
    step(m, 1)
    b.ps.hp = 100
    a.ps.ads = 1
    send(a, { ...aim, vt: past, b: Btn.AIM }, 1); step(m, 1 / 30)
    send(a, { ...aim, vt: past, b: Btn.FIRE | Btn.AIM }, 1); step(m, 1 / 30)
    expect(b.ps.hp).toBe(100)
    m.dispose()
  })
  it('sending more commands does not move a player faster', () => {
    const { m, a, send } = duel()
    a.ps.x = 0; a.ps.z = 11.5
    const z = a.ps.z
    for (let i = 0; i < 30; i++) { send(a, { mz: 1, b: Btn.SPRINT }, 12); step(m, 1 / 30) }
    expect(Math.abs(a.ps.z - z)).toBeLessThan(MOVE.sprint * 1.3)
    m.dispose()
  })
  it('ignores replayed and duplicate commands', () => {
    const { m, a } = duel()
    const c = cmd({ seq: 9000, b: Btn.FIRE, vt: m.time })
    m.input(a.nid, [c, c, c]); m.input(a.nid, [c])
    expect(a.queue.length).toBe(1)
    m.dispose()
  })
  it('hides enemies that cannot be seen', () => {
    const { m, a, b, put } = duel()
    put(a, -36, -24); put(b, 36, 24)
    step(m, 1)
    expect(m.snapshot(a.nid).p.length).toBe(0)
    put(b, -30, -24)
    step(m, 0.3)
    expect(m.snapshot(a.nid).p.length).toBe(1)
    m.dispose()
  })
  it('replaces bots when humans join a full match', () => {
    const m = new Match(settings({ bots: 7, maxPlayers: 8 }))
    for (let i = 0; i < 3; i++) m.addPlayer({ name: 'H' + i })
    expect(m.players.size).toBe(8)
    expect([...m.players.values()].filter((p) => !p.bot).length).toBe(3)
    m.dispose()
  })
  it('opens doors on use', () => {
    const { m, a, put, send } = duel()
    const i = m.map.doors.findIndex((d) => Math.abs(d.x + 12) < 0.3 && Math.abs(d.z + 14) < 0.3), d = m.map.doors[i]!
    put(a, d.x, d.z - 1)
    send(a, { yaw: Math.PI }); step(m, 1 / 30)
    send(a, { yaw: Math.PI, b: Btn.USE }); step(m, 1 / 30)
    expect(m.phys.doorOpen[i]).toBe(true)
    m.dispose()
  })
})

describe('message validation', () => {
  it('rejects malformed commands', () => {
    const ok = [1, 0, 0, 0, 0, 0, 0, 0]
    expect(CmdBatch.safeParse([ok]).success).toBe(true)
    for (const bad of [null, {}, [], [[1, 2]], [[1, 0, 5, 0, 0, 0, 0, 0]], [[1, 0, NaN, 0, 0, 0, 0, 0]], [[1, 0, 0, 0, Infinity, 0, 0, 0]], [[1, 0, 0, 0, 0, 0, 7, 0]], Array(31).fill(ok)]) expect(CmdBatch.safeParse(bad).success).toBe(false)
  })
  it('cleans names and rejects unknown settings', () => {
    const base = { v: PROTOCOL_VERSION, name: ' <b>Zoë</b> ', loadout: DEFAULT_LOADOUT, level: 1, settings: DEFAULT_SETTINGS }
    expect(CreateSchema.parse(base).name).toBe('bZoëb')
    expect(CreateSchema.safeParse({ ...base, settings: { ...DEFAULT_SETTINGS, maxPlayers: 500 } }).success).toBe(false)
    expect(CreateSchema.safeParse({ ...base, settings: { ...DEFAULT_SETTINGS, mode: MODES[3] } }).success).toBe(false)
  })
})
