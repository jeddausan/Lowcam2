import { Client } from '@colyseus/sdk'
import { type LobbyState, initNav, Match, packCmd, PROTOCOL_VERSION, TICK_DT, type Cmd, type LobbyEntry, type Loadout, type MatchSettings, type Snapshot, type Welcome } from '@lowcam/shared'
import { Store } from '../core/store'
import { colyseusLink, type Link } from './link'
import type { PhoneHost } from './phone'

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
  // A LAN host has no certificate, so a page that came over https is always the public copy
  if (location.protocol === 'https:') return null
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
  get sessionId() { return this.room.id }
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

  /** `phone` is set on the device whose browser runs the match for the others. */
  constructor(private readonly room: Link, readonly phone: PhoneHost | null = null) {
    room.on('lobby', (l) => {
      const state = l as LobbyState
      this.lobby.set({ state })
      // The match ended while the connection was down
      if (this.nid && !state.playing) { this.nid = 0; this.lastAt = 0; this.onEnded?.() }
    })
    room.on('welcome', (d) => {
      // The same seat in the same match goes on; anything else starts over
      const w = d as Welcome, again = this.nid === w.nid && this.onSnapshot && w.settings.map === this.settings.map && w.t >= this.lastT - 1
      this.nid = w.nid
      this.settings = w.settings
      if (!again) { this.early = []; this.onSnapshot = null; this.lastT = 0; this.onStart?.(w) }
    })
    room.on('s', (d) => {
      const s = d as Snapshot, now = performance.now()
      if (this.lastAt) this.late += (((now - this.lastAt) / 1000 - (s.t - this.lastT) > 0.05 ? 1 : 0) - this.late) * 0.02
      this.lastAt = now; this.lastT = s.t
      if (this.onSnapshot) this.onSnapshot(s)
      else { this.early.push(s); if (this.early.length > 600) this.early.shift() }
    })
    room.on('pong', (t) => {
      const rtt = performance.now() - (t as number)
      this.ping = this.ping ? this.ping + (rtt - this.ping) * 0.3 : rtt
      room.send('rtt', this.ping)
    })
    room.on('ended', () => { this.nid = 0; this.lastAt = 0; this.onEnded?.() })
    room.onState = (s, why) => {
      this.state = s
      if (s === 'ok') this.lastAt = 0
      if (s !== 'lost') return
      clearInterval(this.timer)
      if (!this.left) this.onGone?.(why ?? 'The connection to the host was lost.')
    }
    this.timer = window.setInterval(() => { if (this.state === 'ok') room.send('ping', performance.now()) }, 1000)
  }
  /** Host only. */
  remove(id: string) { this.room.send('remove', id) }
  private static client() {
    const u = new URL(document.baseURI)
    // The dev page server only proxies HTTP; sockets go straight to the match server.
    if (import.meta.env.DEV) u.port = '2567'
    return new Client(`${u.protocol}//${u.host}`)
  }
  private static async open(p: ReturnType<Client['create']>): Promise<NetRoom> {
    let timer = 0
    const timeout = new Promise<never>((_, no) => { timer = window.setTimeout(() => no(new Error('The host did not answer.')), 8000) })
    try { return new NetRoom(colyseusLink(await Promise.race([p, timeout]))) } catch (e) {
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
  /** A host whose browser went to the background stops sending without closing the connection. */
  link() { return { state: this.state === 'ok' && this.lastAt && performance.now() - this.lastAt > 2000 ? 'reconnecting' as const : this.state, ping: Math.round(this.ping), late: this.late } }
  leave() {
    this.left = true
    this.onSnapshot = null
    clearInterval(this.timer)
    this.room.close()
  }
}
