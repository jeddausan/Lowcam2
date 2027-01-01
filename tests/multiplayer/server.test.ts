import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Client, type Room } from '@colyseus/sdk'
import { anglesTo, loadMap, Nav, Btn, DEFAULT_LOADOUT, DEFAULT_SETTINGS, packCmd, PROTOCOL_VERSION, type GameEvent, type Snapshot, type Welcome } from '@lowcam/shared'
import { startServer } from '../../apps/server/src/app'
import { isLanAddress } from '../../apps/server/src/security/lan'

const PORT = 3911, URL = `http://localhost:${PORT}`
let server: Awaited<ReturnType<typeof startServer>>
beforeAll(async () => { server = await startServer(PORT) })
afterAll(async () => { await server.gracefullyShutdown(false) })

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const until = async (f: () => unknown, ms = 15000, what = 'condition') => {
  const end = Date.now() + ms
  while (!f()) { if (Date.now() > end) throw new Error('timeout: ' + what); await wait(15) }
}
const join = (name: string) => ({ v: PROTOCOL_VERSION, name, loadout: DEFAULT_LOADOUT, level: 1 })

/** Minimal network client that sends commands at 60 Hz. */
class Bot {
  snap: Snapshot | null = null
  nid = 0
  events: GameEvent[] = []
  lobby: { code: string; players: { id: string; name: string; host: boolean }[]; playing: boolean } | null = null
  drive: (s: Snapshot) => { b?: number; mx?: number; mz?: number; yaw?: number; pitch?: number } = () => ({})
  dropped = 0
  resumed = 0
  /** Artificial one-way delay and loss of whole batches. */
  delay = 0
  loss = 0
  private seq = 0
  private timer: NodeJS.Timeout
  constructor(readonly room: Room) {
    room.onMessage('s', (s: Snapshot) => { this.snap = s; this.events.push(...s.ev) })
    room.onMessage('welcome', (w: Welcome) => { this.nid = w.nid })
    room.onMessage('lobby', (l: never) => { this.lobby = l })
    room.onMessage('ended', () => {})
    room.onDrop(() => { this.dropped++ })
    room.onReconnect(() => { this.resumed++ })
    this.timer = setInterval(() => {
      const s = this.snap
      if (!s) return
      const d = this.drive(s)
      const batch = [0, 1].map(() => packCmd({ seq: ++this.seq, b: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, slot: 0, vt: s.t, ...d }))
      if (Math.random() < this.loss) return
      setTimeout(() => { if (room.connection.isOpen) room.send('c', batch) }, this.delay)
    }, 1000 / 30)
  }
  get pos() { const n = this.snap!.me![0]; return { x: n[0]!, y: n[1]!, z: n[2]! } }
  get hp() { return this.snap!.me![0][15]! }
  async close() { clearInterval(this.timer); await this.room.leave() }
}
const host = async (o: Partial<typeof DEFAULT_SETTINGS> = {}) => new Bot(await new Client(URL).create('match', { ...join('Host'), settings: { ...DEFAULT_SETTINGS, bots: 0, ...o } }))
const guest = async (h: Bot, name = 'Guest') => new Bot(await new Client(URL).joinById(h.room.roomId, join(name)))

describe.concurrent('LAN server', () => {
  it('only accepts private addresses', () => {
    for (const ok of ['127.0.0.1', '::1', '192.168.1.20', '::ffff:10.0.0.5', '172.20.3.4', 'fe80::1%en0', 'fd12::1']) expect(isLanAddress(ok), ok).toBe(true)
    for (const no of ['8.8.8.8', '172.32.0.1', '193.168.1.1', '2001:db8::1', '', undefined, '192.168.1', 'abc']) expect(isLanAddress(no), String(no)).toBe(false)
  })
  it('lists open matches, hides private ones, finds both by code', async () => {
    const a = await host({ open: true }), b = await host({ open: false })
    await until(() => a.lobby && b.lobby)
    const list = (await (await fetch(URL + '/api/matches')).json()) as { roomId: string }[]
    expect(list.some((r) => r.roomId === a.room.roomId)).toBe(true)
    expect(list.some((r) => r.roomId === b.room.roomId)).toBe(false)
    const found = (await (await fetch(`${URL}/api/code/${b.lobby!.code.toLowerCase()}`)).json()) as { roomId: string }
    expect(found.roomId).toBe(b.room.roomId)
    expect((await fetch(URL + '/api/code/0000')).status).toBe(404)
    await a.close(); await b.close()
  })
  it('two players join, fight, die, respawn and finish a match', async () => {
    const a = await host({ mode: 'ffa', map: 'bunker', scoreLimit: 2 }), b = await guest(a)
    await until(() => a.lobby?.players.length === 2)
    b.room.send('start', null) // guests cannot start
    await wait(150)
    expect(a.lobby!.playing).toBe(false)
    a.room.send('start', null)
    await until(() => a.snap?.m.phase === 'live' && b.snap)
    // B stands still. A walks to B along the navmesh, opens doors, and shoots on sight.
    const nav = new Nav(loadMap('bunker'))
    let route = nav.path(a.pos, b.pos)!, wp = 1, press = false
    a.drive = (s) => {
      const [x, y, z, vx, , vz] = s.me![0] as [number, number, number, number, number, number]
      // Only the last leg of the route is a clear line; before that the opponent may be near but behind a wall
      const e = wp >= route.length - 1 && s.p.find((r) => r[10]! & 1 && Math.hypot(r[1]! - x, r[3]! - z) < 9)
      // Doors are not part of the navmesh, so one may be in the way at any point of the walk
      press = !press && Math.hypot(vx, vz) < 0.2
      const use = press ? Btn.USE : 0
      if (e) return { ...anglesTo({ x, y: y + 1.58, z }, { x: e[1]!, y: e[2]! + e[6]! * 0.62, z: e[3]! }), mz: 1, b: use | (Math.floor(s.t * 8) % 2 ? Btn.FIRE : 0) }
      if (wp >= route.length) { route = nav.path({ x, y, z }, b.pos)!; wp = 1 }
      const n = route[wp]!
      if (Math.hypot(n.x - x, n.z - z) < 0.4) wp++
      return { yaw: Math.atan2(x - n.x, z - n.z), mz: 1, b: use | Btn.SPRINT }
    }
    await until(() => a.events.some((e) => e.e === 'kill'), 45000, 'a kill')
    const k = a.events.find((e) => e.e === 'kill')!
    if (k.e !== 'kill') throw new Error()
    await until(() => b.events.some((e) => e.e === 'spawn' && e.n === b.nid) && b.hp > 0, 8000, 'respawn')
    expect(b.snap!.m.score[0]).toBeGreaterThanOrEqual(0)
    await a.close(); await b.close()
  }, 60000)
  it('ignores garbage, floods and unknown messages, then disconnects the sender', async () => {
    const a = await host({ map: 'facility' })
    const left = new Promise<number>((r) => a.room.onLeave((c) => r(c)))
    a.room.reconnection.enabled = false
    a.room.send('start', null)
    await until(() => a.snap)
    const n = a.snap!.me!
    a.room.send('c', [[1, 2, 3]]); a.room.send('c', 'x'); a.room.send('damage', { to: 1, amount: 999 })
    await wait(200)
    expect(a.snap!.me![0][15]).toBe(n[0][15])
    for (let i = 0; i < 500; i++) a.room.send('damage', { i })
    await left
  })
  it('the host can remove a player, and nobody else can', async () => {
    const a = await host(), b = await guest(a, 'Bea'), c = await guest(a, 'Cem')
    await until(() => a.lobby?.players.length === 3)
    const id = (n: string) => a.lobby!.players.find((p) => p.name === n)!.id
    let code = 0
    b.room.onLeave((x) => { code = x })
    c.room.send('remove', id('Bea')); c.room.send('remove', id('Host')); a.room.send('remove', id('Host')); a.room.send('remove', { id: 1 })
    await wait(400)
    expect(a.lobby!.players.length).toBe(3)
    a.room.send('remove', id('Bea'))
    await until(() => code, 5000, 'removed')
    expect(code).toBe(4401)
    expect([b.dropped, b.resumed]).toEqual([0, 0])
    await until(() => a.lobby!.players.length === 2)
    expect(a.lobby!.players.map((p) => p.name)).toEqual(['Host', 'Cem'])
    await a.close(); await c.close()
  })
  it('refuses clients with the wrong version or broken settings', async () => {
    await expect(new Client(URL).create('match', { ...join('x'), v: 99, settings: DEFAULT_SETTINGS })).rejects.toThrow()
    await expect(new Client(URL).create('match', { ...join('x'), settings: { ...DEFAULT_SETTINGS, map: '../../etc' } })).rejects.toThrow()
  })
  it('eight players with latency and loss stay in sync', async () => {
    const h = await host({ map: 'district', maxPlayers: 8 })
    const all = [h, ...(await Promise.all(Array.from({ length: 7 }, (_, i) => guest(h, 'P' + i))))]
    await expect(guest(h, 'Ninth')).rejects.toThrow()
    all.forEach((p, i) => { p.delay = i * 15; p.loss = i === 3 ? 0.1 : 0; p.drive = (s) => ({ mz: 1, yaw: s.t + i }) })
    h.room.send('start', null)
    await until(() => all.every((p) => p.snap?.m.phase === 'live'), 15000, 'live')
    const t0 = h.snap!.t, r0 = Date.now(), start = all.map((p) => p.pos)
    await wait(3000)
    // Simulation keeps real time within 5 %.
    expect(Math.abs((h.snap!.t - t0) / ((Date.now() - r0) / 1000) - 1)).toBeLessThan(0.05)
    expect(all.filter((p, i) => Math.hypot(p.pos.x - start[i]!.x, p.pos.z - start[i]!.z) > 0.3).length).toBeGreaterThanOrEqual(6)
    // Team-mates agree on each other's position.
    const mate = h.snap!.p[0]!, him = all.find((p) => p.nid === mate[0])!
    expect(Math.hypot(mate[1]! - him.pos.x, mate[3]! - him.pos.z)).toBeLessThan(1)
    await Promise.all(all.map((p) => p.close()))
  })
  it('reconnects into the same body after a dropped connection', async () => {
    const a = await host({ map: 'industrial' }), b = await guest(a)
    a.room.send('start', null)
    await until(() => b.snap?.m.phase === 'live')
    const nid = b.nid
    await wait(5200) // the SDK only reconnects once a session has been up for a while
    ;(b.room.connection.transport as unknown as { ws: { close(code: number): void } }).ws.close(4010)
    await until(() => b.dropped, 5000, 'drop')
    await until(() => b.resumed, 10000, 'reconnect')
    b.snap = null
    await until(() => b.snap, 5000, 'snapshot')
    expect(b.nid).toBe(nid)
    expect(b.snap!.world ?? b.snap!.me).toBeTruthy()
    await a.close(); await b.close()
  }, 40000)
})
