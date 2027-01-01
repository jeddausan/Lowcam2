import { Act, activeWeapon, ATTACH_IDS, clamp, lerp, lerpAngle, makePlayerState, makeSlot, RF, WEAPON_IDS, type GameEvent, type PlayerState, type RemoteRow } from '@lowcam/shared'

/** Seconds kept, shown before the kill, and shown after it. */
const KEEP = 7, BEFORE = 3.4, AFTER = 0.5
/** Shorter than this is not worth a cut. */
const SHORTEST = 0.9
/** When the recording starts after a death: first comes the own fall. */
export const REPLAY_DELAY = 1.1

export interface Clip { from: number; to: number; killer: number }
interface Frame { t: number; rows: Map<number, RemoteRow> }

/** Position of everybody at a time between two recorded moments. Null where somebody was not in the picture. */
export const blend = (a: RemoteRow, b: RemoteRow, k: number): RemoteRow => {
  if (Math.hypot(b[1]! - a[1]!, b[3]! - a[3]!) > 2.5) return b
  const o = [...b]
  o[10] = a[10]!
  for (const j of [1, 2, 3, 5, 6, 7, 8, 9]) o[j] = lerp(a[j]!, b[j]!, k)
  o[4] = lerpAngle(a[4]!, b[4]!, k)
  if (a[13] === b[13] && b[14]! >= a[14]!) o[14] = lerp(a[14]!, b[14]!, k)
  return o
}

/** The last seconds as this device received them. Holds nothing that was not sent for playing. */
export class Recorder {
  private frames: Frame[] = []
  private events: { t: number; ev: GameEvent }[] = []
  add(t: number, rows: readonly RemoteRow[], me: RemoteRow | null, ev: readonly GameEvent[]) {
    this.frames.push({ t, rows: new Map([...rows, ...(me ? [me] : [])].map((r) => [r[0]!, r])) })
    for (const e of ev) if (e.e === 'shot' || e.e === 'kill' || e.e === 'boom') this.events.push({ t, ev: e })
    while (this.frames.length && this.frames[0]!.t < t - KEEP) this.frames.shift()
    while (this.events.length && this.events[0]!.t < t - KEEP) this.events.shift()
  }
  clear() { this.frames = []; this.events = [] }
  /** The longest piece up to `dead` during which the killer was known without a gap, at most `room` seconds long. */
  cut(killer: number, dead: number, room: number): Clip | null {
    const f = this.frames
    let i = f.findLastIndex((x) => x.t <= dead + 1e-6)
    const alive = (x?: Frame) => { const r = x?.rows.get(killer); return !!r && !!(r[10]! & RF.ALIVE) }
    if (i < 0 || !alive(f[i])) return null
    while (i > 0 && alive(f[i - 1]) && f[i]!.t - f[i - 1]!.t < 0.25) i--
    const from = Math.max(f[i]!.t, dead - Math.min(BEFORE, room - AFTER))
    return dead - from < SHORTEST ? null : { from, to: dead + AFTER, killer }
  }
  /** Everybody who was known at that time. */
  at(t: number): Map<number, RemoteRow> {
    const f = this.frames, i = f.findLastIndex((x) => x.t <= t), a = f[Math.max(0, i)], b = f[i + 1], out = new Map<number, RemoteRow>()
    if (!a) return out
    const k = b ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0
    for (const [n, r] of a.rows) { const q = b?.rows.get(n); out.set(n, q ? blend(r, q, k) : r) }
    return out
  }
  between(a: number, b: number) { return this.events.filter((e) => e.t > a && e.t <= b).map((e) => e.ev) }
}

/** Rebuilds what the camera and the weapon need to know from what others see of a player. */
export class Eyes {
  readonly p: PlayerState = makePlayerState(makeSlot('mr7', []), makeSlot('mr7', []))
  private key = -1
  follow(r: RemoteRow, dt: number): PlayerState {
    const p = this.p, flags = r[10]!, key = r[11]! * 1000 + r[12]!
    if (key !== this.key) { this.key = key; const s = makeSlot(WEAPON_IDS[r[11]!] ?? 'mr7', ATTACH_IDS.filter((_, i) => r[12]! & (1 << i))); p.slots = [s, s] }
    const sp = Math.hypot(r[8]!, r[9]!), on = (v: number, want: boolean, s: number) => clamp(v + (want ? dt : -dt) * s, 0, 1)
    Object.assign(p, { x: r[1], y: r[2], z: r[3], yaw: r[4], pitch: r[5], h: r[6], lean: r[7], vx: r[8], vz: r[9], alive: true, stamina: 1, rp: 0, ry: 0 })
    p.stance = p.h > 1.5 ? 0 : p.h > 0.95 ? 1 : 2
    p.grounded = !!(flags & RF.GROUND)
    p.airTime = p.grounded ? 0 : p.airTime + dt
    p.slide = flags & RF.SLIDE ? 0.5 : 0
    p.sprint = on(p.sprint, !!(flags & RF.SPRINT), 5)
    p.ads = on(p.ads, !!(flags & RF.ADS), 1 / activeWeapon(p).adsTime)
    if (p.grounded && !p.slide) p.bob += sp * dt
    p.t += dt
    p.act = r[13]!
    p.actDur = 1
    p.actT = p.act === Act.READY ? 0 : r[14]!
    p.magOut = !!(flags & RF.MAGOUT)
    return p
  }
}
