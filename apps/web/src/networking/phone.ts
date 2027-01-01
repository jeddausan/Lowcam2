import { initNav, initPhysics, JoinSchema, MatchHost, PROTOCOL_VERSION, RateLimit, type Loadout, type MatchSettings, type Peer } from '@lowcam/shared'
import { Store } from '../core/store'
import { BaseLink } from './link'
import { Advert } from './directory'
import { newCode, readNote, Rendezvous, type Note, type Refusal } from './rendezvous'
import { NetRoom } from './session'
import { decodeSignal, encodeSignal, readSdp, writeSdp, type Signal } from './signal'

/** Players in a match that runs in a browser, the hosting one included. */
export const PHONE_MAX = 8
const MAX_MESSAGE = 16_384, MAX_BUFFER = 400_000, GRACE_MS = 20_000
/** How long the host keeps the seat of somebody whose connection dropped. */
const HOLD_MS = 120_000
interface Who { name: string; loadout: Loadout; level: number; key?: string }
/** `away` is the timer that gives the seat up. */
interface Seat { id: string; away: number; detach: () => void }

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
  private readonly seats = new Map<string, Seat>()
  private readonly timer: number
  private meeting: Rendezvous<Note> | null = null
  /** Present while the match is public. */
  private advert: Advert | null = null
  /** Offers made to guests who asked with the match code, so that a repeated question gets the same answer. */
  private readonly asked = new Map<string, Promise<string>>()
  /** Keys of players the host removed. */
  private readonly out = new Set<string>()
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
    const meeting = await Rendezvous.open(code, readNote, (n) => { void h?.note(n) }, true).catch(() => null)
    h = new PhoneHost(settings, meeting ? code : '')
    h.meeting = meeting
    const link = new LoopLink(h)
    const room = new NetRoom(link, h)
    // Every change of players, settings or state passes here
    room.lobby.subscribe(() => h.list())
    h.lobby.join({ id: link.id, send: (t, d) => queueMicrotask(() => link.receive(t, d)), kick: () => {} }, { v: PROTOCOL_VERSION, ...who })
    return room
  }

  /** Puts the match on the public list, keeps the entry current, or takes it off again. */
  private list() {
    const want = this.lobby.settings.open && !!this.code && !this.closed
    if (want && this.advert) this.advert.tell()
    else if (want) {
      this.advert = new Advert(() => { const l = this.lobby, s = l.settings; return { code: this.code, host: l.hostName, mode: s.mode, map: s.map, players: Math.max(1, l.size), bots: s.bots, max: s.maxPlayers, playing: !!l.match } })
      this.advert.retry = () => { this.advert = null; this.list() }
    } else { this.advert?.close(); this.advert = null }
  }
  private async note(n: Note) {
    if (this.closed || !this.meeting) return
    if (n.t === 'answer') { if (this.asked.has(n.from)) await this.accept(n.s, true).catch(() => {}); return }
    if (n.t !== 'hi') return
    const no = (why: Refusal) => this.meeting?.send({ t: 'no', to: n.from, why })
    if (n.v !== PROTOCOL_VERSION) return no('version')
    let offer = this.asked.get(n.from)
    if (!offer) {
      // Somebody may be coming back to a seat that is kept; the key decides that later
      if (this.lobby.full && ![...this.seats.values()].some((s) => s.away)) return no('full')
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
    if (this.lobby.full && !online) throw new Error('The match is full.')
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
    // Somebody who comes back keeps the id of the first connection
    let id = key, grace = 0, member = false, behind = false, secret = '', replaced = false
    const leave = () => {
      clearTimeout(grace)
      const s = this.seats.get(secret)
      if (s) { clearTimeout(s.away); this.seats.delete(secret) }
      this.open.delete(key)
      if (this.live.get(id)?.pc === pc) this.live.delete(id)
      if (member && !replaced && !this.closed) this.lobby.leave(id)
      member = false
      pc.close()
    }
    /** The connection is gone for good, the player maybe not. */
    const gone = () => {
      const s = this.seats.get(secret)
      if (!member || replaced || !s) return leave()
      if (this.live.get(id)?.pc === pc) this.live.delete(id)
      hold()
      pc.close()
    }
    const hold = () => {
      const s = this.seats.get(secret)
      if (!s || s.away || this.closed) return
      s.away = window.setTimeout(leave, HOLD_MS)
      this.lobby.drop(id)
    }
    const peer: Peer = {
      id,
      send: (type, data) => {
        if (ch.readyState !== 'open') return
        if (type === 's' && ch.bufferedAmount > MAX_BUFFER) { behind = true; return }
        if (behind) { behind = false; const p = this.lobby.match?.players; for (const q of p?.values() ?? []) q.needWorld = true }
        ch.send(JSON.stringify([type, data]))
      },
      kick: (byHost) => { try { if (byHost && secret) this.out.add(secret); ch.send(JSON.stringify(byHost ? ['bye', REMOVED] : ['bye', 'The host removed you for sending invalid data.'])) } catch { /* already closed */ } setTimeout(leave, 200) },
    }
    ch.onmessage = (e) => {
      if (typeof e.data === 'string' && e.data.length > MAX_MESSAGE) return leave()
      if (replaced) return
      const m = parse(e.data)
      if (m?.[0] === 'quit') return leave()
      if (member) { this.lobby.message(id, m?.[0] ?? '', m?.[1]); return }
      const who = m?.[0] === 'join' ? JoinSchema.safeParse(m[1]) : null
      const seat = who?.success && who.data.key ? this.seats.get(who.data.key) : undefined
      const out = !!who?.success && this.out.has(who.data.key ?? '')
      if (!who?.success || out || (this.lobby.full && !seat)) {
        ch.send(JSON.stringify(['bye', out ? REMOVED : who?.success ? 'That match is full.' : 'The two devices have different versions of the game. Reload both.']))
        setTimeout(leave, 200)
        return
      }
      member = true
      secret = who.data.key ?? ''
      this.open.delete(key)
      if (seat) { seat.detach(); clearTimeout(seat.away); id = seat.id }
      if (secret) this.seats.set(secret, { id, away: 0, detach: () => { replaced = true; clearTimeout(grace); pc.close() } })
      this.live.set(id, { pc, ch })
      ch.send(JSON.stringify(['seat', id]))
      if (seat) { this.lobby.back(id, peer); return }
      this.lobby.join(peer, who.data)
      this.joined.set({ names: [...this.joined.value.names, who.data.name] })
    }
    ch.onclose = gone
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState
      if (st === 'failed' || st === 'closed') return gone()
      if (!member || replaced) return
      const s = this.seats.get(secret)
      if (st === 'disconnected') { if (s) hold(); else { this.lobby.drop(id); clearTimeout(grace); grace = window.setTimeout(leave, GRACE_MS) } }
      if (st === 'connected' && (grace || s?.away)) { clearTimeout(grace); grace = 0; if (s) { clearTimeout(s.away); s.away = 0 } this.lobby.back(id) }
    }
  }
  close() {
    if (this.closed) return
    this.closed = true
    clearInterval(this.timer)
    this.advert?.close()
    this.meeting?.close()
    for (const s of this.seats.values()) clearTimeout(s.away)
    for (const { ch } of this.live.values()) if (ch.readyState === 'open') ch.send('["bye","The host closed the match."]')
    const all = [...this.live.values(), ...this.open.values()]
    this.live.clear(); this.open.clear()
    setTimeout(() => { for (const { pc } of all) pc.close() }, 300)
    this.lobby.dispose()
  }
}

/** One open connection to the host. */
interface Conn { id: string; pc: RTCPeerConnection; ch: RTCDataChannel }
const REMOVED = 'The host removed you from the match.'
/** Trying again will not help. */
class Refused extends Error {}
/** Host and guest found each other, but no direct connection came up. */
class NoPath extends Error {}

const RETRY_MS = 6000, GIVE_UP_MS = 110_000
/** A guest's seat. With `redial` a lost connection is replaced by a new one and the game goes on. */
class GuestLink extends BaseLink {
  private dead = false
  private dialing = false
  private grace = 0
  private pc!: RTCPeerConnection
  private ch!: RTCDataChannel
  constructor(c: Conn, private readonly who: Who, private readonly redial?: () => Promise<Conn>, private readonly onEnd: () => void = () => {}, private readonly onRemoved: () => void = () => {}) { super(c.id); this.plug(c) }
  private plug({ pc, ch }: Conn) {
    this.pc = pc; this.ch = ch
    ch.onmessage = (e) => {
      const m = parse(e.data)
      if (!m || this.pc !== pc) return
      if (m[0] === 'bye') { if (m[1] === REMOVED) this.onRemoved(); this.lost(String(m[1])) }
      else if (m[0] === 'seat') this.id = String(m[1])
      else this.receive(m[0], m[1])
    }
    ch.onclose = () => this.broken(pc)
    pc.onconnectionstatechange = () => {
      const s = pc.connectionState
      if (this.pc !== pc || this.dead) return
      if (s === 'failed') this.broken(pc)
      if (s === 'disconnected') { this.onState?.('reconnecting'); clearTimeout(this.grace); this.grace = window.setTimeout(() => this.broken(pc), this.redial ? RETRY_MS : GRACE_MS) }
      if (s === 'connected') { clearTimeout(this.grace); this.onState?.('ok') }
    }
    ch.send(JSON.stringify(['join', { v: PROTOCOL_VERSION, ...this.who }]))
  }
  private broken(pc: RTCPeerConnection) {
    if (this.dead || this.pc !== pc || this.dialing) return
    if (!this.redial) return this.lost()
    clearTimeout(this.grace)
    pc.close()
    this.onState?.('reconnecting')
    void this.again(this.redial)
  }
  private async again(redial: () => Promise<Conn>) {
    this.dialing = true
    const until = performance.now() + GIVE_UP_MS
    while (!this.dead && performance.now() < until) {
      try {
        const c = await redial()
        this.dialing = false
        if (this.dead) { c.pc.close(); return }
        this.plug(c)
        this.onState?.('ok')
        return
      } catch (e) { if (e instanceof Refused) return this.lost(e.message) }
      await new Promise((r) => setTimeout(r, 1500))
    }
    this.lost()
  }
  private lost(why?: string) { if (this.dead) return; this.dead = true; clearTimeout(this.grace); this.pc.close(); this.onEnd(); this.onState?.('lost', why) }
  send(type: string, data: unknown) { if (this.ch.readyState === 'open') this.ch.send(JSON.stringify([type, data])) }
  close() {
    if (this.dead) return
    this.dead = true
    clearTimeout(this.grace)
    this.onEnd()
    // Told apart from a dropped connection, so the host gives the seat to somebody else at once
    this.send('quit', null)
    setTimeout(() => this.pc.close(), 200)
  }
}

const CONNECT_MS = 25_000, ANSWER_MS = 15_000, ASK_MS = 2500
const answer = async (text: string, online: boolean, connectMs = CONNECT_MS) => {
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
  const timeout = new Promise<never>((_, no) => { timer = window.setTimeout(() => { if (!cancelled) { pc.close(); no(online ? new NoPath('These two networks do not allow a direct connection. Try another Wi-Fi, mobile data, or the hotspot of one phone.') : new Error('The host did not scan the reply in time.')) } }, online ? connectMs : 5 * 60_000) })
  const conn = Promise.race([channel, timeout]).then((ch): Conn => { clearTimeout(timer); return { id: offer.ufrag, pc, ch } })
  return { reply, conn, cancel: () => { cancelled = true; clearTimeout(timer); pc.close() } }
}
export interface Joining { reply: string; room: Promise<NetRoom>; cancel(): void }
/** Answers an invitation. The host has to scan `reply` before `room` resolves. */
export const answerInvite = async (text: string, who: Who): Promise<Joining> => {
  const a = await answer(text, false)
  return { reply: a.reply, cancel: a.cancel, room: a.conn.then((c) => new NetRoom(new GuestLink(c, who))) }
}

const hex = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, '0')).join('')
const REFUSED: Record<Refusal, string> = { full: 'That match is full.', version: 'The two devices have different versions of the game. Close and open it again on both.', busy: 'The host is busy. Try again in a moment.' }
/** Finds the host that owns the code and connects to it. */
const dial = async (code: string, connectMs?: number): Promise<Conn> => {
  const me = hex(8)
  let resend: ReturnType<typeof setInterval> | undefined, heard: (offer: string) => void = () => {}, refuse: (e: Error) => void = () => {}
  const offer = new Promise<string>((ok, no) => { heard = ok; refuse = no })
  offer.catch(() => {})
  const meeting = await Rendezvous.open(code, readNote, (n) => {
    if (n.t === 'offer' && n.to === me) heard(n.s)
    if (n.t === 'no' && n.to === me) refuse(n.why === 'version' ? new Refused(REFUSED.version) : new Error(REFUSED[n.why]))
  })
  const ask = () => meeting.send({ t: 'hi', from: me, v: PROTOCOL_VERSION })
  const again = setInterval(ask, ASK_MS), late = setTimeout(() => refuse(new Error('No match with that code. The host has to keep the game open.')), ANSWER_MS)
  try {
    ask()
    const text = await offer
    clearInterval(again); clearTimeout(late)
    const a = await answer(text, true, connectMs)
    // Nobody confirms these messages; the host ignores a repeated one
    const reply = () => meeting.send({ t: 'answer', from: me, s: a.reply })
    reply()
    resend = setInterval(reply, ASK_MS)
    return await a.conn
  } finally { clearInterval(resend); clearInterval(again); clearTimeout(late); meeting.close() }
}

// ---- Coming back after the page was closed or reloaded ------------------------------------------
const SEAT = 'lowcam.seat'
interface Saved { code: string; key: string; at: number }
const saved = (): Saved | null => {
  try {
    const s = JSON.parse(localStorage.getItem(SEAT) ?? 'null') as Saved | null
    return s && typeof s.code === 'string' && /^[0-9a-f]{32}$/.test(s.key) && Date.now() - s.at < HOLD_MS ? s : null
  } catch { return null }
}
const save = (s: Saved | null) => { try { if (s) localStorage.setItem(SEAT, JSON.stringify(s)); else localStorage.removeItem(SEAT) } catch { /* private mode */ } }
/** Matches this device was removed from. It stays away from them, also in Quick match. */
const OUT = 'lowcam.removed'
export const removedFrom = (): string[] => { try { const l = JSON.parse(localStorage.getItem(OUT) ?? '[]') as unknown; return Array.isArray(l) ? l.filter((c) => typeof c === 'string') : [] } catch { return [] } }
const markRemoved = (code: string) => { try { localStorage.setItem(OUT, JSON.stringify([...removedFrom(), code].slice(-20))) } catch { /* private mode */ } }
const inUse = async (key: string) => !!(await navigator.locks?.query().catch(() => null))?.held?.some((l) => l.name === SEAT + key)

/** Code of a match this device was thrown out of a moment ago. Empty while another tab is still playing it. */
export const lastSeat = async () => { const s = saved(); return s && !(await inUse(s.key)) ? s.code : '' }

/** Joins from anywhere with the match code. */
export const joinWithCode = async (code: string, who: Who): Promise<NetRoom> => {
  if (typeof RTCPeerConnection === 'undefined') throw new Error('This browser cannot connect to other phones.')
  if (removedFrom().includes(code)) throw new Error(REMOVED)
  const old = saved(), mine = old?.code === code && !(await inUse(old.key)) ? old.key : hex(16)
  // A first attempt that leads nowhere is often just bad luck, so a second one starts with fresh addresses
  const c = await dial(code, 9000).catch((e: unknown) => { if (e instanceof NoPath) return dial(code); throw e })
  // A second tab of the same browser must not take this seat, so it is marked while the page lives
  let release = () => {}
  void navigator.locks?.request(SEAT + mine, () => new Promise<void>((r) => { release = r })).catch(() => {})
  const keep = () => save({ code, key: mine, at: Date.now() })
  keep()
  const beat = setInterval(keep, 5000)
  return new NetRoom(new GuestLink(c, { ...who, key: mine }, () => dial(code), () => { clearInterval(beat); release(); if (saved()?.key === mine) save(null) }, () => markRemoved(code)))
}
