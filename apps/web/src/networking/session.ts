import { Client, type Room } from '@colyseus/sdk'
import { initNav, Match, packCmd, PROTOCOL_VERSION, TICK_DT, type Cmd, type LobbyEntry, type Loadout, type MatchSettings, type Snapshot, type Welcome } from '@lowcam/shared'
import { Store } from '../core/store'

export type LinkState = 'ok' | 'reconnecting' | 'lost'
/** What the game needs from whoever runs the match. */
export interface Session {
  readonly kind: 'local' | 'net'
  readonly settings: MatchSettings
  readonly nid: number
  onSnapshot: ((s: Snapshot) => void) | null
  /** Snapshots received before the game had finished loading are kept until then. */
  send(cmds: Cmd[]): void
  setLoadout(l: Loadout): void
  update(dt: number, paused: boolean): void
  link(): { state: LinkState; ping: number; late: number }
  leave(): void
}

/** The full match running inside this browser: training and games against bots. */
export class LocalSession implements Session {
  readonly kind = 'local' as const
  readonly nid: number
  onSnapshot: ((s: Snapshot) => void) | null = null
  private readonly match: Match
  private acc = 0
  private constructor(readonly settings: MatchSettings, name: string, loadout: Loadout, level: number) {
    this.match = new Match(settings)
    this.nid = this.match.addPlayer({ name, loadout, level, team: settings.mode === 'snd' ? 0 : undefined }).nid
  }
  static async start(settings: MatchSettings, name: string, loadout: Loadout, level: number) {
    if (settings.mode !== 'training') await initNav()
    return new LocalSession(settings, name, loadout, level)
  }
  send(cmds: Cmd[]) { this.match.input(this.nid, cmds) }
  setLoadout(l: Loadout) { this.match.setLoadout(this.nid, l) }
  update(dt: number, paused: boolean) {
    if (paused || !this.onSnapshot) return
    this.acc = Math.min(this.acc + dt, 0.2)
    while (this.acc >= TICK_DT) {
      this.acc -= TICK_DT
      this.match.tick()
      const s = this.match.snapshot(this.nid)
      this.match.endTick()
      this.onSnapshot(s)
    }
  }
  link() { return { state: 'ok' as const, ping: 0, late: 0 } }
  leave() { this.onSnapshot = null; this.match.dispose() }
}

export interface LobbyPlayer { id: string; name: string; team: number; ready: boolean; level: number; host: boolean; online: boolean }
export interface LobbyState { code: string; settings: MatchSettings; players: LobbyPlayer[]; playing: boolean; teams: boolean }
export interface HostInfo { addresses: string[]; port: number; maxPlayers: number }

const api = async <T,>(path: string): Promise<T> => {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 4000)
  try {
    const r = await fetch(new URL(`api/${path}`, document.baseURI), { signal: c.signal })
    if (!r.ok) throw new Error(r.status === 404 ? 'Not found' : `The host answered with an error (${r.status})`)
    return await (r.json() as Promise<T>)
  } finally { clearTimeout(t) }
}
/** Null when this page was not opened from a LOWCAM host, e.g. from a static copy. */
export const findHost = async (): Promise<HostInfo | null> => {
  try { const h = await api<HostInfo & { lowcam?: unknown }>('host'); return h.lowcam ? h : null } catch { return null }
}
export const listMatches = () => api<LobbyEntry[]>('matches')

/** One room on the LAN host: lobby state, and the match while it runs. */
export class NetRoom implements Session {
  readonly kind = 'net' as const
  settings!: MatchSettings
  nid = 0
  onSnapshot: ((s: Snapshot) => void) | null = null
  readonly lobby = new Store<{ state: LobbyState | null }>({ state: null })
  readonly sessionId: string
  onStart: ((w: Welcome) => void) | null = null
  onEnded: (() => void) | null = null
  onGone: ((why: string) => void) | null = null
  private early: Snapshot[] = []
  private ping = 0
  private late = 0
  private lastT = 0
  private lastAt = 0
  private state: LinkState = 'ok'
  private readonly timer: number
  private left = false

  private constructor(private readonly room: Room) {
    this.sessionId = room.sessionId
    // A phone that briefly changes access point should get back into the same body
    room.reconnection.minUptime = 1000
    room.onMessage('lobby', (l: LobbyState) => this.lobby.set({ state: l }))
    room.onMessage('welcome', (w: Welcome) => {
      const again = this.nid === w.nid && this.onSnapshot
      this.nid = w.nid
      this.settings = w.settings
      if (!again) { this.early = []; this.onStart?.(w) }
    })
    room.onMessage('s', (s: Snapshot) => {
      const now = performance.now()
      if (this.lastAt) this.late += (((now - this.lastAt) / 1000 - (s.t - this.lastT) > 0.05 ? 1 : 0) - this.late) * 0.02
      this.lastAt = now; this.lastT = s.t
      if (this.onSnapshot) this.onSnapshot(s)
      else { this.early.push(s); if (this.early.length > 600) this.early.shift() }
    })
    room.onMessage('pong', (t: number) => {
      const rtt = performance.now() - t
      this.ping = this.ping ? this.ping + (rtt - this.ping) * 0.3 : rtt
      room.send('rtt', this.ping)
    })
    room.onMessage('ended', () => { this.nid = 0; this.onEnded?.() })
    room.onDrop(() => { this.state = 'reconnecting' })
    room.onReconnect(() => { this.state = 'ok'; this.lastAt = 0 })
    room.onError((code, msg) => console.warn('Room error', code, msg))
    room.onLeave((code) => {
      this.state = 'lost'
      clearInterval(this.timer)
      if (!this.left) this.onGone?.(code === 4400 ? 'The host removed you for sending invalid data.' : 'The connection to the host was lost.')
    })
    this.timer = window.setInterval(() => { if (this.state === 'ok') room.send('ping', performance.now()) }, 1000)
  }
  private static client() {
    const u = new URL(document.baseURI)
    // The dev page server only proxies HTTP; sockets go straight to the match server.
    if (import.meta.env.DEV) u.port = '2567'
    return new Client(`${u.protocol}//${u.host}`)
  }
  private static async open(p: Promise<Room>): Promise<NetRoom> {
    let timer = 0
    const timeout = new Promise<never>((_, no) => { timer = window.setTimeout(() => no(new Error('The host did not answer.')), 8000) })
    try { return new NetRoom(await Promise.race([p, timeout])) } catch (e) {
      const m = e instanceof Error ? e.message : ''
      throw new Error(/locked|full|seat/i.test(m) ? 'That match is full.' : /not found/i.test(m) ? 'That match no longer exists.' : m && !/fetch|network|offline|progress/i.test(m) ? m : 'The host cannot be reached. Is this device on the same Wi-Fi?')
    } finally { clearTimeout(timer) }
  }
  static create(name: string, loadout: Loadout, level: number, settings: MatchSettings) { return this.open(this.client().create('match', { v: PROTOCOL_VERSION, name, loadout, level, settings })) }
  static join(roomId: string, name: string, loadout: Loadout, level: number) { return this.open(this.client().joinById(roomId, { v: PROTOCOL_VERSION, name, loadout, level })) }
  static async joinCode(code: string, name: string, loadout: Loadout, level: number) {
    const { roomId } = await api<{ roomId: string }>(`code/${encodeURIComponent(code.trim().toUpperCase())}`).catch(() => { throw new Error('No match with that code.') })
    return this.join(roomId, name, loadout, level)
  }
  /** Hands over everything that arrived while the map was loading. */
  attach(fn: (s: Snapshot) => void) { this.onSnapshot = fn; for (const s of this.early.splice(0)) fn(s) }
  send(cmds: Cmd[]) { if (this.state === 'ok') this.room.send('c', cmds.map(packCmd)) }
  setLoadout(l: Loadout) { this.room.send('loadout', l) }
  ready(v: boolean) { this.room.send('ready', v) }
  team(v: number) { this.room.send('team', v) }
  configure(s: MatchSettings) { this.room.send('settings', s) }
  start() { this.room.send('start', null) }
  update() { /* the host runs the clock */ }
  link() { return { state: this.state, ping: Math.round(this.ping), late: this.late } }
  leave() {
    this.left = true
    this.onSnapshot = null
    clearInterval(this.timer)
    this.room.reconnection.enabled = false
    void this.room.leave().catch(() => {})
  }
}
