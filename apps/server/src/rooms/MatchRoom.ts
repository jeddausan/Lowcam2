import { Room, ServerError, type Client } from '@colyseus/core'
import { CreateSchema, JoinSchema, MatchHost, TICK_RATE, type LobbyEntry, type Peer } from '@lowcam/shared'
import type { z } from 'zod'
import { config } from '../networking/config'

const CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const codes = new Set<string>()
const newCode = () => {
  for (;;) {
    const c = Array.from({ length: 4 }, () => CODE[Math.floor(Math.random() * CODE.length)]).join('')
    if (!codes.has(c)) { codes.add(c); return c }
  }
}
const RECONNECT_SECONDS = 20, INVALID = 4400, REMOVED = 4401
const peer = (c: Client): Peer => ({ id: c.sessionId, send: (type, data) => c.send(type, data), kick: (byHost) => { if (byHost) c.leave(REMOVED, 'Removed by the host'); else c.leave(INVALID, 'Too many invalid messages') } })

/** Carries the messages of a `MatchHost` over WebSockets and lists it for others to find. */
export class MatchRoom extends Room {
  private host!: MatchHost
  private code = ''

  static override async onAuth(_token: string, options: unknown) {
    const r = JoinSchema.safeParse(options)
    if (!r.success) throw new ServerError(400, 'This page is out of date. Reload it and try again.')
    return r.data
  }

  override onCreate(options: unknown) {
    const r = CreateSchema.safeParse(options)
    if (!r.success) throw new ServerError(400, 'Invalid match settings.')
    this.code = newCode()
    this.patchRate = null
    this.host = new MatchHost(r.data.settings, this.code, config.MAX_PLAYERS, () => this.publish())
    this.publish()
    this.onMessage('*', (client, type, v: unknown) => this.host.message(client.sessionId, String(type), v))
    // Real time, measured here: the framework clock is also ticked by other parts of the room.
    let last = performance.now()
    this.setTimestep(() => {
      const now = performance.now()
      this.host.update((now - last) / 1000)
      last = now
    }, 1000 / TICK_RATE / 2)
  }
  private publish() {
    const s = this.host.settings
    this.maxClients = s.maxPlayers
    void this.setMatchmaking({
      maxClients: s.maxPlayers,
      metadata: { code: this.code, open: s.open, host: this.host.hostName, mode: s.mode, map: s.map, bots: s.bots } satisfies Omit<LobbyEntry, 'roomId' | 'players' | 'max'> & { open: boolean },
    })
  }
  override onJoin(client: Client, _options: unknown, auth: z.infer<typeof JoinSchema>) { this.host.join(peer(client), auth) }
  override async onDrop(client: Client, code?: number) {
    // Thrown out, so the seat is not kept
    if (code === INVALID || code === REMOVED) return
    this.host.drop(client.sessionId)
    try { await this.allowReconnection(client, RECONNECT_SECONDS) } catch { /* onLeave follows */ }
  }
  override onReconnect(client: Client) { this.host.back(client.sessionId, peer(client)) }
  override onLeave(client: Client) { this.host.leave(client.sessionId) }
  override onDispose() { codes.delete(this.code); this.host.dispose() }
}
