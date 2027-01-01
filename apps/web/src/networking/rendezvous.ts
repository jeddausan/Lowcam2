/**
 * Where a host and a guest who only share a match code find each other: one Supabase Realtime channel per code. It
 * carries nothing but the few messages that set up the direct connection, and stores nothing. The key is the public
 * browser key of that project, made to be visible in web pages.
 */
const env = import.meta.env as Record<string, string | undefined>
const URL_ = env.VITE_RENDEZVOUS_URL ?? 'wss://legsbxwocthljkvldcyn.supabase.co/realtime/v1/websocket'
const KEY = env.VITE_RENDEZVOUS_KEY ?? 'sb_publishable_B1Vho8vWxkaa3d-nZ3waLw_FKkD6Eqp'

/** No letters or digits that look alike. */
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 6
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(CODE_LENGTH)), (b) => ALPHABET[b % ALPHABET.length]).join('')
export const cleanCode = (t: string) => t.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH)
export const isCode = (t: string) => new RegExp(`^[${ALPHABET}]{${CODE_LENGTH}}$`).test(t)

export type Refusal = 'full' | 'version' | 'busy'
/** hi: a guest asks to join. offer and answer: the two halves of the connection. no: the host refuses. */
export type Note = { t: 'hi'; from: string; v: number } | { t: 'offer'; to: string; s: string } | { t: 'answer'; from: string; s: string } | { t: 'no'; to: string; why: Refusal }
const ID = /^[0-9a-f]{16}$/, REFUSALS: readonly string[] = ['full', 'version', 'busy']
/** Everyone who knows the code can write here, so nothing is taken as it comes. */
export const readNote = (v: unknown): Note | null => {
  if (typeof v !== 'object' || v === null) return null
  const n = v as Record<string, unknown>, id = (x: unknown): x is string => typeof x === 'string' && ID.test(x), text = typeof n.s === 'string' && n.s.length <= 1500 ? n.s : ''
  if (n.t === 'hi' && id(n.from) && Number.isInteger(n.v)) return { t: 'hi', from: n.from, v: n.v as number }
  if (n.t === 'offer' && id(n.to) && text) return { t: 'offer', to: n.to, s: text }
  if (n.t === 'answer' && id(n.from) && text) return { t: 'answer', from: n.from, s: text }
  if (n.t === 'no' && id(n.to) && REFUSALS.includes(n.why as string)) return { t: 'no', to: n.to, why: n.why as Refusal }
  return null
}

const OPEN_MS = 7000, BEAT_MS = 25_000
/** One Realtime channel. `read` checks every message before anything else sees it. */
export class Rendezvous<N> {
  private ws: WebSocket | null = null
  private ref = 0
  private beat = 0
  private retry = 0
  private wait = 1000
  private closed = false
  private readonly topic: string

  private constructor(name: string, private readonly read: (v: unknown) => N | null, private readonly onNote: (n: N) => void, private readonly keep: boolean) { this.topic = `realtime:lowcam-${name}` }
  /** `keep` reconnects for as long as the match is open. */
  static async open<N>(name: string, read: (v: unknown) => N | null, onNote: (n: N) => void, keep = false) {
    const r = new Rendezvous(name, read, onNote, keep)
    try { await r.connect(); return r } catch (e) { r.close(); throw e }
  }
  private connect() {
    return new Promise<void>((ok, no) => {
      const ws = (this.ws = new WebSocket(`${URL_}?apikey=${encodeURIComponent(KEY)}&vsn=1.0.0`))
      const fail = () => { clearTimeout(late); no(new Error('The internet connection is not working.')) }
      const late = window.setTimeout(() => { fail(); ws.close() }, OPEN_MS)
      ws.onopen = () => this.push('phx_join', { config: { broadcast: { ack: false, self: false }, presence: { enabled: false }, postgres_changes: [], private: false } })
      ws.onmessage = (e) => {
        let m: { topic?: string; event?: string; payload?: Record<string, unknown> }
        try { m = JSON.parse(String(e.data)) as typeof m } catch { return }
        if (m.topic !== this.topic) return
        if (m.event === 'phx_reply' && m.payload?.status === 'ok') { clearTimeout(late); this.wait = 1000; ok() }
        else if (m.event === 'phx_reply' || m.event === 'phx_error' || m.event === 'phx_close') { fail(); ws.close() }
        else if (m.event === 'broadcast') { const n = this.read(m.payload?.payload); if (n) this.onNote(n) }
      }
      ws.onclose = () => {
        fail()
        clearInterval(this.beat)
        if (this.closed || !this.keep || this.ws !== ws) return
        this.retry = window.setTimeout(() => { this.connect().catch(() => {}) }, this.wait)
        this.wait = Math.min(this.wait * 2, 15_000)
      }
      clearInterval(this.beat)
      this.beat = window.setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(++this.ref) })) }, BEAT_MS)
    })
  }
  private push(event: string, payload: unknown) { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ topic: this.topic, event, payload, ref: String(++this.ref), join_ref: '1' })) }
  send(n: N) { this.push('broadcast', { type: 'broadcast', event: 'note', payload: n }) }
  close() { this.closed = true; clearInterval(this.beat); clearTimeout(this.retry); this.ws?.close() }
}
