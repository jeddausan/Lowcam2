import { Room, ServerError, type Client } from '@colyseus/core'
import { CmdBatch, CreateSchema, JoinSchema, LoadoutSchema, Match, MODE_INFO, MODES, MatchSettingsSchema, TICK_RATE, unpackCmd, type Loadout, type LobbyEntry, type MatchSettings, type Welcome } from '@lowcam/shared'
import type { z } from 'zod'
import { config } from '../networking/config'
import { RateLimit } from '../security/limits'

interface Member {
  name: string; loadout: Loadout; level: number; team: number; ready: boolean; nid: number; online: boolean
  cmds: RateLimit; misc: RateLimit; strikes: number
}
const CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const codes = new Set<string>()
const newCode = () => {
  for (;;) {
    const c = Array.from({ length: 4 }, () => CODE[Math.floor(Math.random() * CODE.length)]).join('')
    if (!codes.has(c)) { codes.add(c); return c }
  }
}
const RESULTS_SECONDS = 14, RECONNECT_SECONDS = 20, MAX_STRIKES = 40

/** One lobby and the matches played in it. All rules live in `Match`; this class only moves messages. */
export class MatchRoom extends Room {
  private settings!: MatchSettings
  private code = ''
  private readonly members = new Map<string, Member>()
  private hostId = ''
  private match: Match | null = null
  private acc = 0
  private endsAt = 0

  static override async onAuth(_token: string, options: unknown) {
    const r = JoinSchema.safeParse(options)
    if (!r.success) throw new ServerError(400, 'This page is out of date. Reload it and try again.')
    return r.data
  }

  override onCreate(options: unknown) {
    const r = CreateSchema.safeParse(options)
    if (!r.success) throw new ServerError(400, 'Invalid match settings.')
    this.applySettings(r.data.settings)
    this.code = newCode()
    this.patchRate = null
    this.publish()

    this.onMessage('c', (client, data: unknown) => {
      const m = this.members.get(client.sessionId)
      if (!m || !m.cmds.take()) return this.strike(client, m)
      const b = CmdBatch.safeParse(data)
      if (!b.success) return this.strike(client, m)
      this.match?.input(m.nid, b.data.map(unpackCmd))
    })
    this.on('ping', (client, _m, t) => { if (typeof t === 'number') client.send('pong', t) })
    this.on('rtt', (_c, m, v) => {
      const p = this.match?.players.get(m.nid)
      if (p && typeof v === 'number' && Number.isFinite(v)) p.ping = Math.max(0, Math.min(999, Math.round(v)))
    })
    this.on('loadout', (_c, m, v) => {
      const l = LoadoutSchema.safeParse(v)
      if (!l.success) return
      m.loadout = l.data as Loadout
      this.match?.setLoadout(m.nid, m.loadout)
    })
    this.on('ready', (_c, m, v) => { m.ready = v === true; this.sendLobby() })
    this.on('team', (_c, m, v) => { if (!this.match && (v === 0 || v === 1)) { m.team = v; this.sendLobby() } })
    this.on('settings', (c, _m, v) => {
      if (c.sessionId !== this.hostId || this.match) return
      const s = MatchSettingsSchema.safeParse(v)
      if (!s.success || s.data.maxPlayers < this.members.size) return
      this.applySettings(s.data)
      this.publish()
      this.sendLobby()
    })
    this.on('start', (c) => { if (c.sessionId === this.hostId && !this.match) this.startMatch() })
    this.onMessage('*', (client) => this.strike(client, this.members.get(client.sessionId)))
    // Real time, measured here: the framework clock is also ticked by other parts of the room.
    let last = performance.now()
    this.setTimestep(() => {
      const now = performance.now()
      this.update((now - last) / 1000)
      last = now
    }, 1000 / TICK_RATE / 2)
  }
  /** Registers a low-frequency message with its own rate limit. */
  private on(type: string, fn: (c: Client, m: Member, v: unknown) => void) {
    this.onMessage(type, (client, v: unknown) => {
      const m = this.members.get(client.sessionId)
      if (!m || !m.misc.take()) return this.strike(client, m)
      fn(client, m, v)
    })
  }
  private strike(client: Client, m: Member | undefined) {
    if (m && ++m.strikes > MAX_STRIKES) client.leave(4400, 'Too many invalid messages')
  }
  private applySettings(s: MatchSettings) {
    this.settings = { ...s, maxPlayers: Math.min(s.maxPlayers, config.MAX_PLAYERS), bots: Math.min(s.bots, Math.min(s.maxPlayers, config.MAX_PLAYERS) - 1) }
    this.maxClients = this.settings.maxPlayers
  }
  private publish() {
    const s = this.settings
    void this.setMatchmaking({
      maxClients: s.maxPlayers,
      metadata: { code: this.code, open: s.open, host: this.members.get(this.hostId)?.name ?? '', mode: s.mode, map: s.map, bots: s.bots } satisfies Omit<LobbyEntry, 'roomId' | 'players' | 'max'> & { open: boolean },
    })
  }

  override onJoin(client: Client, _options: unknown, auth: z.infer<typeof JoinSchema>) {
    let name = auth.name
    for (let i = 2; [...this.members.values()].some((m) => m.name === name); i++) name = `${auth.name.slice(0, 13)} ${i}`
    const teams = [...this.members.values()].reduce((d, m) => d + (m.team ? 1 : -1), 0)
    // 120 batches/s is twice what a client sends at most.
    const m: Member = { name, loadout: auth.loadout as Loadout, level: auth.level, team: teams < 0 ? 1 : 0, ready: false, nid: 0, online: true, cmds: new RateLimit(120, 60), misc: new RateLimit(8, 20), strikes: 0 }
    this.members.set(client.sessionId, m)
    if (!this.hostId) { this.hostId = client.sessionId; this.publish() }
    this.sendLobby()
    if (this.match) this.enter(client, m)
  }
  override async onDrop(client: Client) {
    const m = this.members.get(client.sessionId)
    if (!m) return
    m.online = false
    this.setConnected(m, false)
    this.sendLobby()
    try { await this.allowReconnection(client, RECONNECT_SECONDS) } catch { /* onLeave follows */ }
  }
  override onReconnect(client: Client) {
    const m = this.members.get(client.sessionId)
    if (!m) return
    m.online = true
    this.setConnected(m, true)
    this.sendLobby()
    const p = this.match?.players.get(m.nid)
    if (p) { p.needWorld = true; this.welcome(client, m) }
  }
  override onLeave(client: Client) {
    const m = this.members.get(client.sessionId)
    if (!m) return
    this.members.delete(client.sessionId)
    this.match?.removePlayer(m.nid)
    if (client.sessionId === this.hostId) { this.hostId = this.members.keys().next().value ?? ''; this.publish() }
    this.sendLobby()
  }
  override onDispose() { codes.delete(this.code); this.match?.dispose() }
  private setConnected(m: Member, on: boolean) { const p = this.match?.players.get(m.nid); if (p) p.connected = on }

  private sendLobby() {
    const players = [...this.members].map(([id, m]) => ({ id, name: m.name, team: m.team, ready: m.ready, level: m.level, host: id === this.hostId, online: m.online }))
    this.broadcast('lobby', { code: this.code, settings: this.settings, players, playing: !!this.match, teams: MODE_INFO[this.settings.mode].teams })
  }
  private startMatch() {
    if (!(MODES as readonly string[]).includes(this.settings.mode)) return
    this.match = new Match(this.settings)
    this.acc = 0
    this.endsAt = 0
    for (const c of this.clients) { const m = this.members.get(c.sessionId); if (m) this.enter(c, m) }
    // Members whose connection is down right now keep their seat.
    for (const m of this.members.values()) if (!m.online) this.add(m)
    this.sendLobby()
  }
  private add(m: Member) {
    m.ready = false
    m.nid = this.match!.addPlayer({ name: m.name, loadout: m.loadout, team: m.team, level: m.level }).nid
  }
  private enter(c: Client, m: Member) { this.add(m); this.welcome(c, m) }
  private welcome(c: Client, m: Member) { c.send('welcome', { nid: m.nid, settings: this.settings, code: this.code, t: this.match!.time } satisfies Welcome) }

  private update(dt: number) {
    const m = this.match
    if (!m) return
    this.acc = Math.min(this.acc + dt, 0.25)
    while (this.acc >= 1 / TICK_RATE) {
      this.acc -= 1 / TICK_RATE
      m.tick()
      for (const c of this.clients) {
        const mem = this.members.get(c.sessionId)
        if (mem && m.players.has(mem.nid)) c.send('s', m.snapshot(mem.nid))
      }
      m.endTick()
    }
    if (!m.result) return
    this.endsAt ||= performance.now() + RESULTS_SECONDS * 1000
    if (performance.now() < this.endsAt) return
    m.dispose()
    this.match = null
    for (const mem of this.members.values()) mem.nid = 0
    this.broadcast('ended', null)
    this.sendLobby()
  }
}
