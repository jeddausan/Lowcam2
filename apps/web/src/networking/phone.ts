import { initNav, initPhysics, JoinSchema, MatchHost, PROTOCOL_VERSION, RateLimit, type Loadout, type MatchSettings, type Peer } from '@lowcam/shared'
import { Store } from '../core/store'
import { BaseLink } from './link'
import { newCode, Rendezvous, type Note, type Refusal } from './rendezvous'
import { NetRoom } from './session'
import { decodeSignal, encodeSignal, readSdp, writeSdp, type Signal } from './signal'

/** Players in a match that runs in a browser, the hosting one included. */
export const PHONE_MAX = 8
const MAX_MESSAGE = 16_384, MAX_BUFFER = 400_000, GRACE_MS = 20_000
interface Who { name: string; loadout: Loadout; level: number }

// Pairing by two QR codes works without internet and only inside one network. With a match code, a STUN server tells
// each device its public address, so that they can connect directly from different networks.
const STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }]
const connection = (online: boolean) => new RTCPeerConnection({ iceServers: online ? STUN : [] })
const gathered = (pc: RTCPeerConnection) => new Promise<void>((done) => {
  if (pc.iceGatheringState === 'complete') return done()
  const t = setTimeout(done, 2500)
  pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); done() } })
  // One public address is enough, a slow second server must not hold everything up
  pc.addEventListener('icecandidate', (e) => { if (e.candidate?.type === 'srflx') setTimeout(() => { clearTimeout(t); done() }, 250) })
})
const localSignal = async (pc: RTCPeerConnection, kind: Signal['kind'], online: boolean, to?: string) => {
  await gathered(pc)
  const s = readSdp(pc.localDescription!.sdp, kind, to, online)
  if (!s.hosts.length) throw new Error(online ? 'This device is not connected to a network.' : 'This device is not connected to a Wi-Fi.')
  return s
}
const parse = (d: unknown): [string, unknown] | null => {
  if (typeof d !== 'string') return null
  try { const m = JSON.parse(d) as unknown; return Array.isArray(m) && m.length === 2 && typeof m[0] === 'string' ? [m[0], m[1]] : null } catch { return null }
}

/** The hosting phone's own seat: messages go round inside the page. */
class LoopLink extends BaseLink {
  constructor(private readonly host: PhoneHost) { super('host') }
  send(type: string, data: unknown) { queueMicrotask(() => this.host.lobby.message(this.id, type, data)) }
  close() { this.host.close() }
}

const ONLINE_WAITING = 8, OFFER_MS = 45_000
/** Runs the lobby and its matches in this browser. Others join with the match code, or on the same Wi-Fi by scanning. */
export class PhoneHost {
  /** Names of the people who joined, newest last, for the invite screen. */
  readonly joined = new Store<{ names: string[] }>({ names: [] })
  readonly lobby: MatchHost
  private readonly open = new Map<string, { pc: RTCPeerConnection; ch: RTCDataChannel; used: boolean; online: boolean }>()
  private readonly live = new Map<string, { pc: RTCPeerConnection; ch: RTCDataChannel }>()
  private closed = false
  private readonly timer: number
  private meeting: Rendezvous | null = null
  /** Offers made to guests who asked with the match code, so that a repeated question gets the same answer. */
  private readonly asked = new Map<string, Promise<string>>()
  private readonly asks = new RateLimit(3, 10)

  /** `code` is empty when there is no internet: then only scanning works. */
  private constructor(settings: MatchSettings, readonly code: string) {
    this.lobby = new MatchHost(settings, code, PHONE_MAX)
    let last = performance.now()
    this.timer = window.setInterval(() => { const now = performance.now(); this.lobby.update((now - last) / 1000); last = now }, 1000 / 60)
  }
  static async create(settings: MatchSettings, who: Who): Promise<NetRoom> {
    if (typeof RTCPeerConnection === 'undefined') throw new Error('This browser cannot connect to other phones.')
    await initPhysics()
    await initNav()
    const code = newCode()
    let h: PhoneHost | null = null
    const meeting = await Rendezvous.open(code, (n) => { void h?.note(n) }, true).catch(() => null)
    h = new PhoneHost(settings, meeting ? code : '')
    h.meeting = meeting
    const link = new LoopLink(h)
    const room = new NetRoom(link, h)
    h.lobby.join({ id: link.id, send: (t, d) => queueMicrotask(() => link.receive(t, d)), kick: () => {} }, { v: PROTOCOL_VERSION, ...who })
    return room
  }

  private async note(n: Note) {
    if (this.closed || !this.meeting) return
    if (n.t === 'answer') { if (this.asked.has(n.from)) await this.accept(n.s, true).catch(() => {}); return }
    if (n.t !== 'hi') return
    const no = (why: Refusal) => this.meeting?.send({ t: 'no', to: n.from, why })
    if (n.v !== PROTOCOL_VERSION) return no('version')
    let offer = this.asked.get(n.from)
    if (!offer) {
      if (this.lobby.full) return no('full')
      if (this.asked.size >= ONLINE_WAITING || !this.asks.take()) return no('busy')
      offer = this.invite(true)
      this.asked.set(n.from, offer)
      setTimeout(() => {
        this.asked.delete(n.from)
        void offer!.then((c) => { const key = decodeSignal(c, true)!.ufrag, o = this.open.get(key); if (o && !o.used) { o.pc.close(); this.open.delete(key) } }, () => {})
      }, OFFER_MS)
    }
    try { this.meeting.send({ t: 'offer', to: n.from, s: await offer }) } catch { this.asked.delete(n.from); no('busy') }
  }

  /** A fresh invitation. Each one admits a single device. */
  async invite(online = false): Promise<string> {
    if (this.lobby.full) throw new Error('The match is full.')
    const pc = connection(online), ch = pc.createDataChannel('lowcam')
    await pc.setLocalDescription(await pc.createOffer())
    try {
      const s = await localSignal(pc, 'offer', online)
      // Unused invitations stay valid for a while: somebody may have scanned the previous one
      const idle = [...this.open].filter(([, v]) => !v.used && !v.online)
      if (!online && idle.length > 3) { idle[0]![1].pc.close(); this.open.delete(idle[0]![0]) }
      this.open.set(s.ufrag, { pc, ch, used: false, online })
      this.watch(s.ufrag, pc, ch)
      return encodeSignal(s)
    } catch (e) { pc.close(); throw e }
  }
  /** Takes the reply a guest shows. */
  async accept(text: string, online = false): Promise<void> {
    const s = decodeSignal(text, online)
    if (!s || s.kind !== 'answer') throw new Error('That is not a reply code.')
    const o = this.open.get(s.to ?? '')
    if (!o || o.online !== online) throw new Error('That reply belongs to an older invitation. Scan the current code again.')
    if (o.used) return
    o.used = true
    try { await o.pc.setRemoteDescription({ type: 'answer', sdp: writeSdp(s) }) } catch { o.pc.close(); this.open.delete(s.to!); throw new Error('That reply could not be read. Try again.') }
  }
  private watch(key: string, pc: RTCPeerConnection, ch: RTCDataChannel) {
    // Known to both sides without another message
    const id = key
    let grace = 0, member = false, behind = false
    const gone = () => {
      clearTimeout(grace)
      this.open.delete(key)
      if (this.live.delete(id)) this.lobby.leave(id)
      member = false
      pc.close()
    }
    const peer: Peer = {
      id,
      send: (type, data) => {
        if (ch.readyState !== 'open') return
        if (type === 's' && ch.bufferedAmount > MAX_BUFFER) { behind = true; return }
        if (behind) { behind = false; const p = this.lobby.match?.players; for (const q of p?.values() ?? []) q.needWorld = true }
        ch.send(JSON.stringify([type, data]))
      },
      kick: () => { try { ch.send('["bye","The host removed you for sending invalid data."]') } catch { /* already closed */ } setTimeout(gone, 200) },
    }
    ch.onmessage = (e) => {
      if (typeof e.data === 'string' && e.data.length > MAX_MESSAGE) return gone()
      const m = parse(e.data)
      if (member) { this.lobby.message(id, m?.[0] ?? '', m?.[1]); return }
      const who = m?.[0] === 'join' ? JoinSchema.safeParse(m[1]) : null
      if (!who?.success || this.lobby.full) {
        ch.send(JSON.stringify(['bye', who?.success ? 'That match is full.' : 'The two devices have different versions of the game. Reload both.']))
        setTimeout(gone, 200)
        return
      }
      member = true
      this.open.delete(key)
      this.live.set(id, { pc, ch })
      this.lobby.join(peer, who.data)
      this.joined.set({ names: [...this.joined.value.names, who.data.name] })
    }
    ch.onclose = gone
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState
      if (st === 'failed' || st === 'closed') return gone()
      if (!member) return
      if (st === 'disconnected') { this.lobby.drop(id); clearTimeout(grace); grace = window.setTimeout(gone, GRACE_MS) }
      if (st === 'connected' && grace) { clearTimeout(grace); grace = 0; this.lobby.back(id) }
    }
  }
  close() {
    if (this.closed) return
    this.closed = true
    clearInterval(this.timer)
    this.meeting?.close()
    for (const { ch } of this.live.values()) if (ch.readyState === 'open') ch.send('["bye","The host closed the match."]')
    const all = [...this.live.values(), ...this.open.values()]
    this.live.clear(); this.open.clear()
    setTimeout(() => { for (const { pc } of all) pc.close() }, 300)
    this.lobby.dispose()
  }
}

class GuestLink extends BaseLink {
  private dead = false
  constructor(id: string, private readonly pc: RTCPeerConnection, private readonly ch: RTCDataChannel) {
    super(id)
    let grace = 0
    ch.onmessage = (e) => { const m = parse(e.data); if (!m) return; if (m[0] === 'bye') this.lost(String(m[1])); else this.receive(m[0], m[1]) }
    ch.onclose = () => this.lost()
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState
      if (s === 'failed') this.lost()
      if (s === 'disconnected') { this.onState?.('reconnecting'); clearTimeout(grace); grace = window.setTimeout(() => this.lost(), GRACE_MS) }
      if (s === 'connected') { clearTimeout(grace); this.onState?.('ok') }
    }
  }
  private lost(why?: string) { if (this.dead) return; this.dead = true; this.pc.close(); this.onState?.('lost', why) }
  send(type: string, data: unknown) { if (this.ch.readyState === 'open') this.ch.send(JSON.stringify([type, data])) }
  close() { this.dead = true; this.pc.close() }
}

const CONNECT_MS = 25_000, ANSWER_MS = 15_000, ASK_MS = 2500
export interface Joining { reply: string; room: Promise<NetRoom>; cancel(): void }
/** Answers an invitation. The host has to scan `reply` before `room` resolves. */
export const answerInvite = async (text: string, who: Who, online = false): Promise<Joining> => {
  const offer = decodeSignal(text, online)
  if (!offer || offer.kind !== 'offer') throw new Error('That is not a LOWCAM invitation.')
  if (typeof RTCPeerConnection === 'undefined') throw new Error('This browser cannot connect to other phones.')
  const pc = connection(online)
  let cancelled = false, timer = 0
  const channel = new Promise<RTCDataChannel>((ok) => { pc.ondatachannel = (e) => { const ch = e.channel; if (ch.readyState === 'open') ok(ch); else ch.onopen = () => ok(ch) } })
  await pc.setRemoteDescription({ type: 'offer', sdp: writeSdp(offer) })
  await pc.setLocalDescription(await pc.createAnswer())
  let reply: string
  try { reply = encodeSignal(await localSignal(pc, 'answer', online, offer.ufrag)) } catch (e) { pc.close(); throw e }
  const timeout = new Promise<never>((_, no) => { timer = window.setTimeout(() => { if (!cancelled) { pc.close(); no(new Error(online ? 'These two networks do not allow a direct connection. Try another Wi-Fi, mobile data, or the hotspot of one phone.' : 'The host did not scan the reply in time.')) } }, online ? CONNECT_MS : 5 * 60_000) })
  const room = Promise.race([channel, timeout]).then((ch) => {
    clearTimeout(timer)
    const link = new GuestLink(offer.ufrag, pc, ch), r = new NetRoom(link)
    link.send('join', { v: PROTOCOL_VERSION, ...who })
    return r
  })
  return { reply, room, cancel: () => { cancelled = true; clearTimeout(timer); pc.close() } }
}

const REFUSED: Record<Refusal, string> = { full: 'That match is full.', version: 'The two devices have different versions of the game. Close and open it again on both.', busy: 'The host is busy. Try again in a moment.' }
/** Joins from anywhere with the match code. */
export const joinWithCode = async (code: string, who: Who): Promise<NetRoom> => {
  if (typeof RTCPeerConnection === 'undefined') throw new Error('This browser cannot connect to other phones.')
  const me = Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')
  let resend: ReturnType<typeof setInterval> | undefined, heard: (offer: string) => void = () => {}, refuse: (e: Error) => void = () => {}
  const offer = new Promise<string>((ok, no) => { heard = ok; refuse = no })
  offer.catch(() => {})
  const meeting = await Rendezvous.open(code, (n) => {
    if (n.t === 'offer' && n.to === me) heard(n.s)
    if (n.t === 'no' && n.to === me) refuse(new Error(REFUSED[n.why]))
  })
  const ask = () => meeting.send({ t: 'hi', from: me, v: PROTOCOL_VERSION })
  const again = setInterval(ask, ASK_MS), late = setTimeout(() => refuse(new Error('No match with that code. The host has to keep the game open.')), ANSWER_MS)
  try {
    ask()
    const text = await offer
    clearInterval(again); clearTimeout(late)
    const j = await answerInvite(text, who, true)
    // Nobody confirms these messages; the host ignores a repeated one
    const answer = () => meeting.send({ t: 'answer', from: me, s: j.reply })
    answer()
    resend = setInterval(answer, ASK_MS)
    return await j.room
  } finally { clearInterval(resend); clearInterval(again); clearTimeout(late); meeting.close() }
}
