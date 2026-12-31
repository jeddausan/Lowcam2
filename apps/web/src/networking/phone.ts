import { initNav, initPhysics, JoinSchema, MatchHost, PROTOCOL_VERSION, type Loadout, type MatchSettings, type Peer } from '@lowcam/shared'
import { Store } from '../core/store'
import { BaseLink } from './link'
import { NetRoom } from './session'
import { decodeSignal, encodeSignal, readSdp, writeSdp, type Signal } from './signal'

/** Players in a match that runs in a browser, the hosting one included. */
export const PHONE_MAX = 8
const MAX_MESSAGE = 16_384, MAX_BUFFER = 400_000, GRACE_MS = 20_000
interface Who { name: string; loadout: Loadout; level: number }

// No STUN or TURN server: the two devices can only find each other inside the same network.
const connection = () => new RTCPeerConnection({ iceServers: [] })
const gathered = (pc: RTCPeerConnection) => new Promise<void>((done) => {
  if (pc.iceGatheringState === 'complete') return done()
  const t = setTimeout(done, 2500)
  pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); done() } })
})
const localSignal = async (pc: RTCPeerConnection, kind: Signal['kind'], to?: string) => {
  await gathered(pc)
  const s = readSdp(pc.localDescription!.sdp, kind, to)
  if (!s.hosts.length) throw new Error('This device is not connected to a Wi-Fi.')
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

/** Runs the lobby and its matches in this browser for others on the same Wi-Fi. */
export class PhoneHost {
  /** Names of the people who joined, newest last, for the invite screen. */
  readonly joined = new Store<{ names: string[] }>({ names: [] })
  readonly lobby: MatchHost
  private readonly open = new Map<string, { pc: RTCPeerConnection; ch: RTCDataChannel; used: boolean }>()
  private readonly live = new Map<string, { pc: RTCPeerConnection; ch: RTCDataChannel }>()
  private closed = false
  private readonly timer: number

  private constructor(settings: MatchSettings) {
    this.lobby = new MatchHost(settings, '', PHONE_MAX)
    let last = performance.now()
    this.timer = window.setInterval(() => { const now = performance.now(); this.lobby.update((now - last) / 1000); last = now }, 1000 / 60)
  }
  static async create(settings: MatchSettings, who: Who): Promise<NetRoom> {
    if (typeof RTCPeerConnection === 'undefined') throw new Error('This browser cannot connect to other phones.')
    await initPhysics()
    await initNav()
    const h = new PhoneHost(settings), link = new LoopLink(h)
    const room = new NetRoom(link, h)
    h.lobby.join({ id: link.id, send: (t, d) => queueMicrotask(() => link.receive(t, d)), kick: () => {} }, { v: PROTOCOL_VERSION, ...who })
    return room
  }

  /** A fresh invitation. Each one admits a single device. */
  async invite(): Promise<string> {
    if (this.lobby.full) throw new Error('The match is full.')
    const pc = connection(), ch = pc.createDataChannel('lowcam')
    await pc.setLocalDescription(await pc.createOffer())
    try {
      const s = await localSignal(pc, 'offer')
      // Unused invitations stay valid for a while: somebody may have scanned the previous one
      const idle = [...this.open].filter(([, v]) => !v.used)
      if (idle.length > 3) { idle[0]![1].pc.close(); this.open.delete(idle[0]![0]) }
      this.open.set(s.ufrag, { pc, ch, used: false })
      this.watch(s.ufrag, pc, ch)
      return encodeSignal(s)
    } catch (e) { pc.close(); throw e }
  }
  /** Takes the reply a guest shows. */
  async accept(text: string): Promise<void> {
    const s = decodeSignal(text)
    if (!s || s.kind !== 'answer') throw new Error('That is not a reply code.')
    const o = this.open.get(s.to ?? '')
    if (!o) throw new Error('That reply belongs to an older invitation. Scan the current code again.')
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

export interface Joining { reply: string; room: Promise<NetRoom>; cancel(): void }
/** Answers an invitation. The host has to scan `reply` before `room` resolves. */
export const answerInvite = async (text: string, who: Who): Promise<Joining> => {
  const offer = decodeSignal(text)
  if (!offer || offer.kind !== 'offer') throw new Error('That is not a LOWCAM invitation.')
  if (typeof RTCPeerConnection === 'undefined') throw new Error('This browser cannot connect to other phones.')
  const pc = connection()
  let cancelled = false, timer = 0
  const channel = new Promise<RTCDataChannel>((ok) => { pc.ondatachannel = (e) => { const ch = e.channel; if (ch.readyState === 'open') ok(ch); else ch.onopen = () => ok(ch) } })
  await pc.setRemoteDescription({ type: 'offer', sdp: writeSdp(offer) })
  await pc.setLocalDescription(await pc.createAnswer())
  let reply: string
  try { reply = encodeSignal(await localSignal(pc, 'answer', offer.ufrag)) } catch (e) { pc.close(); throw e }
  const timeout = new Promise<never>((_, no) => { timer = window.setTimeout(() => { if (!cancelled) { pc.close(); no(new Error('The host did not scan the reply in time.')) } }, 5 * 60_000) })
  const room = Promise.race([channel, timeout]).then((ch) => {
    clearTimeout(timer)
    const link = new GuestLink(offer.ufrag, pc, ch), r = new NetRoom(link)
    link.send('join', { v: PROTOCOL_VERSION, ...who })
    return r
  })
  return { reply, room, cancel: () => { cancelled = true; clearTimeout(timer); pc.close() } }
}
