import type { z } from 'zod'
import { TICK_RATE } from '../constants'
import { CmdBatch, LoadoutSchema, MatchSettingsSchema, MODE_INFO, type JoinSchema, type MatchSettings, type Welcome, unpackCmd } from '../protocol'
import { RateLimit } from '../utilities/limits'
import type { Loadout } from '../weapons'
import { Match } from './match'

/** One connected device, whatever carries the messages. */
export interface Peer {
  readonly id: string
  send(type: string, data: unknown): void
  /** Throws the device out: because the host wants it, or for misbehaving. */
  kick(byHost?: boolean): void
}
interface Member {
  peer: Peer; name: string; loadout: Loadout; level: number; team: number; ready: boolean; nid: number; online: boolean
  cmds: RateLimit; misc: RateLimit; strikes: number
}
export interface LobbyPlayer { id: string; name: string; team: number; ready: boolean; level: number; host: boolean; online: boolean }
export interface LobbyState { code: string; settings: MatchSettings; players: LobbyPlayer[]; playing: boolean; teams: boolean }

const RESULTS_SECONDS = 14, MAX_STRIKES = 40

/**
 * One lobby and the matches played in it. Used by the computer host (Colyseus) and by a phone that hosts (WebRTC),
 * so both check and decide exactly the same things. Every message is untrusted.
 */
export class MatchHost {
  settings!: MatchSettings
  match: Match | null = null
  private readonly members = new Map<string, Member>()
  private hostId = ''
  private acc = 0
  private endsAt = 0

  constructor(settings: MatchSettings, private readonly code: string, private readonly limit: number, private readonly onChange: () => void = () => {}) { this.apply(settings) }

  get size() { return this.members.size }
  get full() { return this.members.size >= this.settings.maxPlayers }
  get hostName() { return this.members.get(this.hostId)?.name ?? '' }

  private apply(s: MatchSettings) {
    const maxPlayers = Math.min(s.maxPlayers, this.limit)
    this.settings = { ...s, maxPlayers, bots: Math.min(s.bots, maxPlayers - 1) }
  }

  join(peer: Peer, who: z.infer<typeof JoinSchema>) {
    let name = who.name
    for (let i = 2; [...this.members.values()].some((m) => m.name === name); i++) name = `${who.name.slice(0, 13)} ${i}`
    const teams = [...this.members.values()].reduce((d, m) => d + (m.team ? 1 : -1), 0)
    // 120 batches/s is twice what a client sends at most.
    const m: Member = { peer, name, loadout: who.loadout as Loadout, level: who.level, team: teams < 0 ? 1 : 0, ready: false, nid: 0, online: true, cmds: new RateLimit(120, 60), misc: new RateLimit(8, 20), strikes: 0 }
    this.members.set(peer.id, m)
    if (!this.hostId) { this.hostId = peer.id; this.onChange() }
    this.sendLobby()
    if (this.match) this.enter(m)
  }
  drop(id: string) { this.connected(id, false) }
  /** `peer` is given when the device came back over a new connection object. */
  back(id: string, peer?: Peer) {
    const m = this.members.get(id)
    if (!m) return
    if (peer) m.peer = peer
    this.connected(id, true)
    if (this.match?.players.has(m.nid)) this.welcome(m)
  }
  private connected(id: string, on: boolean) {
    const m = this.members.get(id)
    if (!m) return
    m.online = on
    if (on) this.match?.inTouch(m.nid)
    else this.match?.lostTouch(m.nid)
    this.sendLobby()
  }
  leave(id: string) {
    const m = this.members.get(id)
    if (!m) return
    this.members.delete(id)
    this.match?.removePlayer(m.nid)
    if (id === this.hostId) { this.hostId = this.members.keys().next().value ?? ''; this.onChange() }
    this.sendLobby()
  }
  dispose() { this.match?.dispose(); this.match = null }

  message(id: string, type: string, v: unknown) {
    const m = this.members.get(id)
    if (!m) return
    if (!(type === 'c' ? m.cmds : m.misc).take()) return this.strike(m)
    const host = id === this.hostId
    switch (type) {
      case 'c': {
        const b = CmdBatch.safeParse(v)
        if (!b.success) return this.strike(m)
        this.match?.input(m.nid, b.data.map(unpackCmd))
        return
      }
      case 'ping': if (typeof v === 'number') m.peer.send('pong', v); return
      case 'rtt': {
        const p = this.match?.players.get(m.nid)
        if (p && typeof v === 'number' && Number.isFinite(v)) p.ping = Math.max(0, Math.min(999, Math.round(v)))
        return
      }
      case 'loadout': {
        const l = LoadoutSchema.safeParse(v)
        if (!l.success) return
        m.loadout = l.data as Loadout
        this.match?.setLoadout(m.nid, m.loadout)
        return
      }
      case 'ready': m.ready = v === true; return this.sendLobby()
      case 'team': if (!this.match && (v === 0 || v === 1)) { m.team = v; this.sendLobby() } return
      case 'settings': {
        if (!host || this.match) return
        const s = MatchSettingsSchema.safeParse(v)
        if (!s.success || s.data.maxPlayers < this.members.size) return
        this.apply(s.data)
        this.onChange()
        return this.sendLobby()
      }
      case 'remove': {
        const o = typeof v === 'string' && v !== id ? this.members.get(v) : undefined
        if (!host || !o) return
        o.peer.kick(true)
        return this.leave(v as string)
      }
      case 'start': if (host && !this.match) this.start(); return
      default: this.strike(m)
    }
  }
  private strike(m: Member) { if (++m.strikes > MAX_STRIKES) m.peer.kick() }

  private broadcast(type: string, data: unknown) { for (const m of this.members.values()) if (m.online) m.peer.send(type, data) }
  private sendLobby() {
    const players = [...this.members].map(([id, m]) => ({ id, name: m.name, team: m.team, ready: m.ready, level: m.level, host: id === this.hostId, online: m.online }))
    this.broadcast('lobby', { code: this.code, settings: this.settings, players, playing: !!this.match, teams: MODE_INFO[this.settings.mode].teams } satisfies LobbyState)
  }
  private start() {
    this.match = new Match(this.settings)
    this.acc = 0
    this.endsAt = 0
    // Members whose connection is down right now keep their seat.
    for (const m of this.members.values()) this.enter(m)
    this.sendLobby()
  }
  private enter(m: Member) {
    m.ready = false
    m.nid = this.match!.addPlayer({ name: m.name, loadout: m.loadout, team: m.team, level: m.level }).nid
    if (m.online) this.welcome(m)
    else this.match!.lostTouch(m.nid)
  }
  private welcome(m: Member) { m.peer.send('welcome', { nid: m.nid, settings: this.settings, code: this.code, t: this.match!.time } satisfies Welcome) }

  /** Advances the match by real time in fixed steps. */
  update(dt: number) {
    const m = this.match
    if (!m) return
    this.acc = Math.min(this.acc + dt, 0.25)
    while (this.acc >= 1 / TICK_RATE) {
      this.acc -= 1 / TICK_RATE
      m.tick()
      for (const mem of this.members.values()) if (mem.online && m.players.has(mem.nid)) mem.peer.send('s', m.snapshot(mem.nid))
      m.endTick()
    }
    if (!m.result) return
    this.endsAt ||= performance.now() + RESULTS_SECONDS * 1000
    if (performance.now() < this.endsAt) return
    this.dispose()
    for (const mem of this.members.values()) mem.nid = 0
    this.broadcast('ended', null)
    this.sendLobby()
  }
}
