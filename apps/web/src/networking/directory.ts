import { COMBAT_MAPS, PROTOCOL_VERSION, type MapId, type ModeId } from '@lowcam/shared'
import { isCode, Rendezvous } from './rendezvous'

/**
 * The list of public matches. There is no server that keeps it: everyone looking and every public host share one
 * Realtime channel. Those who look ask, the hosts answer, and an entry disappears when its host falls silent.
 */
const CHANNEL = 'public'
export interface OpenMatch { code: string; host: string; mode: ModeId; map: MapId; players: number; bots: number; max: number; playing: boolean }
export type Listing = { t: 'who' } | { t: 'gone'; code: string } | { t: 'open'; v: number; m: OpenMatch }

const MODES: readonly string[] = ['tdm', 'ffa', 'gun', 'snd']
/** Anybody can write to the channel, so every field is checked. */
export const readListing = (v: unknown): Listing | null => {
  if (typeof v !== 'object' || v === null) return null
  const n = v as Record<string, unknown>
  if (n.t === 'who') return { t: 'who' }
  if (n.t === 'gone') return typeof n.code === 'string' && isCode(n.code) ? { t: 'gone', code: n.code } : null
  if (n.t !== 'open' || !Number.isInteger(n.v) || typeof n.m !== 'object' || n.m === null) return null
  const m = n.m as Record<string, unknown>, int = (x: unknown, lo: number, hi: number): x is number => Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi
  const host = typeof m.host === 'string' ? m.host.slice(0, 64).replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 16) : ''
  if (!host || typeof m.code !== 'string' || !isCode(m.code) || !MODES.includes(m.mode as string) || !(COMBAT_MAPS as readonly unknown[]).includes(m.map)) return null
  if (!int(m.max, 2, 12) || !int(m.players, 1, m.max) || !int(m.bots, 0, 11) || typeof m.playing !== 'boolean') return null
  return { t: 'open', v: n.v as number, m: { code: m.code, host, mode: m.mode as ModeId, map: m.map as MapId, players: m.players, bots: m.bots, max: m.max, playing: m.playing } }
}

// Every message goes to everyone on the channel, so few are sent: one question serves all who look
const ASK_MS = 10_000, QUIET_MS = 2000, FORGET_MS = 25_000, MAX_LISTED = 50

/** Free places first, then the fullest, because a match with people in it is what somebody is looking for. */
export const sortMatches = (l: readonly OpenMatch[]) => [...l].sort((a, b) => Number(a.players >= a.max) - Number(b.players >= b.max) || b.players - a.players || Number(a.playing) - Number(b.playing))

/** A public host's entry. */
export class Advert {
  private channel: Rendezvous<Listing> | null = null
  private closed = false
  private timer = 0
  private last = 0
  constructor(private readonly describe: () => OpenMatch) {
    void Rendezvous.open(CHANNEL, readListing, (n) => { if (n.t === 'who') this.tell() }, true).then((c) => {
      if (this.closed) { c.close(); return }
      this.channel = c
      this.tell()
    }, () => { if (!this.closed) this.timer = window.setTimeout(() => { if (!this.closed) this.retry() }, 10_000) })
  }
  /** Set by the owner: opening the channel failed, try with a new advert. */
  retry: () => void = () => {}
  /** Answers soon, but not at the same moment as all other hosts, and never in quick succession. */
  tell() {
    if (this.timer || this.closed || !this.channel) return
    const wait = Math.max(Math.random() * 250, this.last + QUIET_MS - performance.now())
    this.timer = window.setTimeout(() => {
      this.timer = 0
      this.last = performance.now()
      this.channel?.send({ t: 'open', v: PROTOCOL_VERSION, m: this.describe() })
    }, wait)
  }
  close() {
    if (this.closed) return
    this.closed = true
    clearTimeout(this.timer)
    this.channel?.send({ t: 'gone', code: this.describe().code })
    this.channel?.close()
  }
}

/** Keeps the list up to date until the returned function is called. */
export const browse = (onList: (l: OpenMatch[]) => void, onError: (e: Error) => void) => {
  const seen = new Map<string, { m: OpenMatch; at: number }>()
  let channel: Rendezvous<Listing> | null = null, stop = false, asked = -Infinity, retry = 0
  const show = () => onList(sortMatches([...seen.values()].map((s) => s.m)))
  const ask = () => { if (!channel || document.hidden) return; asked = performance.now(); channel.send({ t: 'who' }) }
  const connect = () => {
    Rendezvous.open(CHANNEL, readListing, (n) => {
      if (n.t === 'who') { asked = performance.now(); return }
      if (n.t === 'gone') { if (seen.delete(n.code)) show(); return }
      if (n.v !== PROTOCOL_VERSION || (!seen.has(n.m.code) && seen.size >= MAX_LISTED)) return
      seen.set(n.m.code, { m: n.m, at: performance.now() })
      show()
    }, true).then((c) => { if (stop) { c.close(); return } channel = c; show(); ask() }, (e: Error) => { if (stop) return; onError(e); retry = window.setTimeout(connect, 5000) })
  }
  connect()
  const timer = setInterval(() => {
    const now = performance.now(), old = [...seen].filter(([, s]) => now - s.at > FORGET_MS)
    for (const [c] of old) seen.delete(c)
    if (old.length) show()
    if (now - asked > ASK_MS) ask()
  }, 1000 + Math.random() * 400)
  const back = () => { if (!document.hidden) ask() }
  document.addEventListener('visibilitychange', back)
  return () => { stop = true; clearInterval(timer); clearTimeout(retry); document.removeEventListener('visibilitychange', back); channel?.close() }
}
