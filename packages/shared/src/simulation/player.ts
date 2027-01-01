import { Btn, MAX_HP, MOVE, PLAYER_RADIUS, STANCE_EYE, STANCE_HEIGHT, Stance } from '../constants'
import { clamp, dirFromAngles, lerp, approach, type Vec3 } from '../utilities/math'
import { GRENADE, resolveWeapon, type AttachId, type WeaponConfig, type WeaponId } from '../weapons'
import type { PhysicsWorld } from '../world/physics'

export interface Cmd {
  seq: number; b: number; mx: number; mz: number; yaw: number; pitch: number
  /** 0 = keep, 1 = primary, 2 = sidearm. */
  slot: number
  /** Server time the player was looking at (for lag compensation). */
  vt: number
}
export const Act = { READY: 0, RELOAD: 1, SWITCH: 2, CYCLE: 3, THROW: 4 } as const

export interface WeaponSlot { id: WeaponId; attach: AttachId[]; mag: number; reserve: number }

export interface PlayerState {
  x: number; y: number; z: number; vx: number; vy: number; vz: number
  yaw: number; pitch: number
  /** Current body height, smoothly following the stance. */
  h: number; stance: number; lean: number; grounded: boolean; airTime: number
  /** Seconds left of a slide, and until the next one is possible. */
  slide: number; slideCd: number
  stamina: number; sprint: number; ads: number; hp: number; alive: boolean
  cur: number; next: number; act: number; actT: number; actDur: number
  /** Magazine is currently out of the weapon. */
  magOut: boolean; empty: boolean
  cd: number; prev: number; rp: number; ry: number; shotIdx: number; sinceShot: number; heat: number
  nades: number; light: boolean; t: number; bob: number; frozen: boolean
  slots: [WeaponSlot, WeaponSlot]
}

export const makeSlot = (id: WeaponId, attach: AttachId[]): WeaponSlot => {
  const w = resolveWeapon(id, attach)
  return { id, attach, mag: w.mag, reserve: w.reserve }
}
export const makePlayerState = (primary: WeaponSlot, secondary: WeaponSlot): PlayerState => ({
  x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, h: STANCE_HEIGHT[0]!, stance: 0, lean: 0, grounded: true, airTime: 0,
  slide: 0, slideCd: 0, stamina: 1, sprint: 0, ads: 0, hp: MAX_HP, alive: true, cur: 0, next: 0, act: Act.SWITCH, actT: 0.2, actDur: 0.5, magOut: false, empty: false,
  cd: 0, prev: 0, rp: 0, ry: 0, shotIdx: 0, sinceShot: 9, heat: 0, nades: GRENADE.count, light: false, t: 0, bob: 0, frozen: false, slots: [primary, secondary],
})

export interface ShotRequest { origin: Vec3; yaw: number; pitch: number; spread: number; weapon: WeaponConfig; vt: number }
/** What happened during a step. The server turns these into damage, the client into effects. */
export interface StepSink {
  fire?(s: ShotRequest): void
  dry?(): void
  reload?(stage: 'start' | 'out' | 'in' | 'rack' | 'shell'): void
  switch?(): void
  cycle?(): void
  throw?(origin: Vec3, dir: Vec3): void
  jump?(): void
  slide?(): void
  land?(speed: number): void
}

export const activeWeapon = (p: PlayerState): WeaponConfig => {
  const s = p.slots[p.cur as 0 | 1]
  return resolveWeapon(s.id, s.attach)
}
export const eyeHeight = (h: number) => {
  const [a, b, c] = STANCE_HEIGHT as [number, number, number], [ea, eb, ec] = STANCE_EYE as [number, number, number]
  return h > b ? lerp(eb, ea, (h - b) / (a - b)) : lerp(ec, eb, clamp((h - c) / (b - c), 0, 1))
}
export const LEAN_OFFSET = 0.42
export const eyePos = (p: Pick<PlayerState, 'x' | 'y' | 'z' | 'h' | 'lean' | 'yaw'>): Vec3 => ({
  x: p.x + Math.cos(p.yaw) * p.lean * LEAN_OFFSET,
  y: p.y + eyeHeight(p.h) - Math.abs(p.lean) * 0.07,
  z: p.z - Math.sin(p.yaw) * p.lean * LEAN_OFFSET,
})
/** Where the weapon points: view angles plus recoil and breathing sway. */
export const aimAngles = (p: PlayerState, w = activeWeapon(p)) => {
  const amp = (0.0016 + (1 - p.stamina) * 0.004) * w.sway * p.ads * (p.stance === Stance.PRONE ? 0.35 : p.stance === Stance.CROUCH ? 0.7 : 1)
  return { yaw: p.yaw + p.ry + Math.sin(p.t * 0.9) * amp, pitch: clamp(p.pitch + p.rp + Math.sin(p.t * 1.7 + 1) * amp * 0.8, -1.55, 1.55) }
}
export const currentSpread = (p: PlayerState, w = activeWeapon(p)) => {
  const speed = Math.hypot(p.vx, p.vz) / MOVE.run
  let s = lerp(w.hipSpread, w.adsSpread, p.ads) + w.moveSpread * Math.min(1.3, speed) * (1 - 0.75 * p.ads) + p.heat * lerp(1.6, 0.3, p.ads)
  if (!p.grounded) s += 4
  if (p.slide > 0) return s + 0.8
  return s * (p.stance === Stance.CROUCH ? 0.8 : p.stance === Stance.PRONE ? 0.65 : 1)
}

const startAct = (p: PlayerState, act: number, dur: number) => { p.act = act; p.actT = 0; p.actDur = dur }

const stepWeapon = (p: PlayerState, c: Cmd, dt: number, sink: StepSink) => {
  const pressed = c.b & ~p.prev
  const slot = p.slots[p.cur as 0 | 1]
  const w = activeWeapon(p)
  p.cd = Math.max(p.cd - dt, -dt)
  p.sinceShot += dt
  const firing = p.sinceShot < 0.13
  const k = Math.exp(-w.recoilRecover * (firing ? 0.25 : 1) * dt)
  p.rp *= k
  p.ry *= k
  p.heat = Math.max(0, p.heat - dt * (firing ? 0.4 : 3))
  if (p.sinceShot > 0.35) p.shotIdx = 0
  if (pressed & Btn.LIGHT && slot.attach.includes('flashlight')) p.light = !p.light
  if (!slot.attach.includes('flashlight')) p.light = false

  // Switching interrupts everything except a grenade that is already leaving the hand.
  const want = c.slot === 1 ? 0 : c.slot === 2 ? 1 : -1
  if (want >= 0 && p.slots[0].id !== p.slots[1].id && p.act !== Act.THROW && (p.act === Act.SWITCH ? want !== p.next : want !== p.cur)) {
    p.next = want
    startAct(p, Act.SWITCH, resolveWeapon(p.slots[want as 0 | 1].id, p.slots[want as 0 | 1].attach).switchTime)
    p.magOut = false
    sink.switch?.()
  }

  if (p.act !== Act.READY) {
    const before = p.actT / p.actDur
    p.actT += dt
    const f = p.actT / p.actDur
    const crossed = (m: number) => before < m && f >= m
    if (p.act === Act.SWITCH && crossed(0.45)) p.cur = p.next
    if (p.act === Act.THROW && crossed(0.55)) {
      const a = aimAngles(p, w)
      p.nades--
      sink.throw?.(eyePos(p), dirFromAngles(a.yaw, Math.min(1.5, a.pitch + 0.14)))
    }
    if (p.act === Act.RELOAD && !w.shellReload) {
      if (crossed(0.22)) {
        // Magazine out: the chambered round stays.
        const keep = Math.min(1, slot.mag)
        slot.reserve += slot.mag - keep
        slot.mag = keep
        p.magOut = true
        sink.reload?.('out')
      }
      if (crossed(p.empty ? 0.58 : 0.72)) {
        const n = Math.min(w.mag, slot.reserve)
        slot.reserve -= n
        slot.mag += n
        p.magOut = false
        sink.reload?.('in')
      }
      if (p.empty && crossed(0.8)) sink.reload?.('rack')
    }
    if (f >= 1) {
      if (p.act === Act.RELOAD && w.shellReload) {
        slot.mag++
        slot.reserve--
        sink.reload?.('shell')
        if (slot.mag < w.mag && slot.reserve > 0 && !(c.b & Btn.FIRE)) startAct(p, Act.RELOAD, w.reloadTac)
        else if (p.empty) { startAct(p, Act.CYCLE, 0.45); sink.cycle?.() }
        else p.act = Act.READY
      } else p.act = Act.READY
    }
  }

  const cap = w.mag + (w.shellReload ? 0 : 1)
  const wantReload = c.b & Btn.RELOAD || (slot.mag === 0 && pressed & Btn.FIRE)
  if (wantReload && p.act === Act.READY && slot.reserve > 0 && slot.mag < cap) {
    p.empty = slot.mag === 0
    startAct(p, Act.RELOAD, w.shellReload || !p.empty ? w.reloadTac : w.reloadEmpty)
    sink.reload?.('start')
    return
  }
  if (pressed & Btn.GRENADE && p.act === Act.READY && p.nades > 0) {
    startAct(p, Act.THROW, GRENADE.cooldown)
    return
  }
  const trigger = w.auto ? c.b & Btn.FIRE : pressed & Btn.FIRE
  if (!trigger || p.act !== Act.READY || p.sprint > 0.35 || p.cd > 0 || p.frozen) return
  if (slot.mag <= 0) {
    if (pressed & Btn.FIRE) sink.dry?.()
    return
  }
  slot.mag--
  p.cd += 60 / w.rpm
  const a = aimAngles(p, w)
  sink.fire?.({ origin: eyePos(p), yaw: a.yaw, pitch: a.pitch, spread: currentSpread(p, w), weapon: w, vt: c.vt })
  const stable = (p.stance === Stance.CROUCH ? 0.85 : p.stance === Stance.PRONE ? 0.6 : 1) * lerp(1.25, 1, p.ads)
  const i = p.shotIdx++
  // Fixed pattern: climbs, then snakes left and right. Learnable, and identical on client and server.
  p.rp = Math.min(p.rp + (w.recoilUp * stable * (i === 0 ? 1.15 : 1) * Math.PI) / 180, 0.22)
  p.ry += (Math.sin(i * 0.72 + 0.4) * w.recoilSide * (0.6 + Math.min(1, i / 8)) * stable * Math.PI) / 180
  p.heat = Math.min(1, p.heat + 0.12)
  p.sinceShot = 0
  if (w.bolt && slot.mag > 0) { startAct(p, Act.CYCLE, 60 / w.rpm - 0.12); sink.cycle?.() }
}

/** Whether pressing crouch now would start a slide. */
export const canSlide = (p: PlayerState) => p.alive && p.sprint > 0.6 && p.slide <= 0 && p.slideCd <= 0 && p.grounded && !p.frozen && p.stamina > MOVE.staminaSlide && Math.hypot(p.vx, p.vz) > 4.4

/** Advances one player by one command. Pure apart from `p`: client prediction and server must agree. */
export const stepPlayer = (p: PlayerState, c: Cmd, dt: number, phys: PhysicsWorld, sink: StepSink = {}) => {
  p.t += dt
  if (!p.alive) return
  p.yaw = c.yaw
  p.pitch = clamp(c.pitch, -1.5, 1.5)
  const pressed = c.b & ~p.prev
  const w = activeWeapon(p)

  // Sliding: crouch while sprinting
  const jump = !!(pressed & Btn.JUMP)
  p.slideCd = Math.max(0, p.slideCd - dt)
  if (p.slide > 0) {
    p.slide = c.b & Btn.PRONE || p.frozen || p.airTime > 0.15 || Math.hypot(p.vx, p.vz) < 2 ? 0 : Math.max(0, p.slide - dt)
    if (!p.slide) p.slideCd = MOVE.slideCool
  } else if (pressed & Btn.CROUCH && canSlide(p)) {
    p.slide = MOVE.slideTime
    p.stamina -= MOVE.staminaSlide
    p.vx *= MOVE.slideBoost
    p.vz *= MOVE.slideBoost
    sink.slide?.()
  }
  const sliding = p.slide > 0

  // Stance
  const wantStance = c.b & Btn.PRONE ? Stance.PRONE : sliding || c.b & Btn.CROUCH ? Stance.CROUCH : Stance.STAND
  const targetH = sliding ? MOVE.slideHeight : STANCE_HEIGHT[wantStance]!
  if (Math.abs(targetH - p.h) > 1e-4) {
    const nh = approach(p.h, targetH, dt * (p.h < 1.15 ? 1.7 : 3.4))
    if (nh < p.h || phys.fits(p, nh)) p.h = nh
  }
  p.stance = p.h > 1.5 ? Stance.STAND : p.h > 0.95 ? Stance.CROUCH : Stance.PRONE

  // Wish direction
  let mx = p.frozen ? 0 : clamp(c.mx, -1, 1), mz = p.frozen ? 0 : clamp(c.mz, -1, 1)
  const ml = Math.hypot(mx, mz)
  if (ml > 1) { mx /= ml; mz /= ml }
  const canSprint = !sliding && p.stance === Stance.STAND && mz > 0.5 && p.act !== Act.RELOAD && p.act !== Act.THROW && !(c.b & (Btn.FIRE | Btn.AIM)) && p.stamina > (p.sprint > 0.5 ? 0.01 : 0.18)
  const sprinting = !!(c.b & Btn.SPRINT) && canSprint
  p.sprint = approach(p.sprint, sprinting ? 1 : 0, dt * 5)
  const aim = !!(c.b & Btn.AIM) && p.act !== Act.RELOAD && p.act !== Act.SWITCH && p.act !== Act.THROW && p.sprint < 0.4 && p.grounded
  p.ads = approach(p.ads, aim ? 1 : 0, dt / (aim ? w.adsTime : 0.16))

  let speed = p.stance === Stance.PRONE ? MOVE.prone : p.stance === Stance.CROUCH ? MOVE.crouch : c.b & Btn.WALK ? MOVE.walk : lerp(MOVE.run, MOVE.sprint, sprinting ? p.sprint : 0)
  speed *= w.speed * lerp(1, MOVE.adsFactor, p.ads) * (mz < 0 ? 0.8 : 1)
  if (sprinting) mx *= 0.5
  const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw)
  const wx = (mx * cos - mz * sin) * speed, wz = (-mx * sin - mz * cos) * speed
  const wish = Math.hypot(wx, wz)
  if (sliding) {
    // Momentum decides; the stick only bends the path. Friction grows towards the end.
    const v = Math.hypot(p.vx, p.vz), nv = Math.max(0, v - (2.6 + 6.5 * (1 - p.slide / MOVE.slideTime)) * dt)
    const sx = p.vx + (mx * cos - mz * sin) * 5 * dt, sz = p.vz + (-mx * sin - mz * cos) * 5 * dt, sl = Math.hypot(sx, sz) || 1
    p.vx = (sx / sl) * nv
    p.vz = (sz / sl) * nv
  }
  const rate = sliding ? 0 : (p.grounded ? (wish > 0.01 ? MOVE.accel : MOVE.decel) : MOVE.airAccel) * dt
  const ex = wx - p.vx, ez = wz - p.vz, el = Math.hypot(ex, ez)
  if (el <= rate) { p.vx = wx; p.vz = wz } else { p.vx += (ex / el) * rate; p.vz += (ez / el) * rate }

  p.stamina = clamp(p.stamina + dt * (sprinting && wish > 1 ? -MOVE.staminaDrain : p.grounded ? MOVE.staminaRegen * (wish > 0.1 ? 0.6 : 1) : 0), 0, 1)
  let snap = p.grounded
  if (jump && p.grounded && (p.stance === Stance.STAND || (sliding && phys.fits(p, STANCE_HEIGHT[0]!))) && p.stamina > 0.1 && !p.frozen) {
    p.vy = MOVE.jump
    if (sliding) { p.slide = 0; p.slideCd = MOVE.slideCool }
    p.stamina = Math.max(0, p.stamina - MOVE.staminaJump)
    snap = false
    sink.jump?.()
  } else if (p.grounded) p.vy = 0 // Snapping keeps the feet down. Any push into the floor costs way uphill and makes single steps fail
  else p.vy -= MOVE.gravity * dt

  const ox = p.x, oy = p.y, oz = p.z, vy = p.vy
  const was = p.grounded
  p.grounded = phys.move(p, p.h, p.vx * dt, p.vy * dt, p.vz * dt, snap)
  // Velocity follows what the world allowed, so running into a wall does not store speed.
  const rx = (p.x - ox) / dt, rz = (p.z - oz) / dt
  // The climbed height counts as distance too: a staircase is not a wall.
  if (Math.hypot(rx, rz, p.grounded ? (p.y - oy) / dt : 0) < Math.hypot(p.vx, p.vz) * 0.6) { p.vx = rx; p.vz = rz }
  if (p.vy > 0 && p.y - oy < p.vy * dt * 0.2) p.vy = 0
  if (p.grounded && !was && p.airTime > 0.12) sink.land?.(-vy)
  if (p.grounded) { p.airTime = 0; if (p.vy < 0) p.vy = 0 } else p.airTime += dt
  if (p.grounded && !sliding) p.bob += Math.hypot(p.x - ox, p.z - oz)

  // Leaning, limited by walls beside the head
  let lean = p.stance === Stance.PRONE || p.sprint > 0.3 ? 0 : (c.b & Btn.LEAN_R ? 1 : 0) - (c.b & Btn.LEAN_L ? 1 : 0)
  if (lean) {
    const s = Math.sign(lean)
    const hit = phys.ray({ x: p.x, y: p.y + eyeHeight(p.h), z: p.z }, { x: cos * s, y: 0, z: -sin * s }, LEAN_OFFSET + 0.18)
    if (hit) lean = s * clamp((hit.t - 0.18) / LEAN_OFFSET, 0, 1)
  }
  p.lean = approach(p.lean, lean, dt * 5.5)

  stepWeapon(p, c, dt, sink)
  p.prev = c.b
}
export const BODY_RADIUS = PLAYER_RADIUS

// --- Wire format of the complete state, used for reconciliation -------------------------------
const NUMS = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'h', 'stance', 'lean', 'airTime', 'stamina', 'sprint', 'ads', 'hp', 'cur', 'next', 'act', 'actT', 'actDur',
  'cd', 'prev', 'rp', 'ry', 'shotIdx', 'sinceShot', 'heat', 'nades', 't', 'bob', 'slide', 'slideCd'] as const satisfies (keyof PlayerState)[]
const BOOLS = ['grounded', 'alive', 'magOut', 'empty', 'light', 'frozen'] as const satisfies (keyof PlayerState)[]
export type PackedPlayer = [nums: number[], bools: number, slots: [WeaponId, AttachId[], number, number][]]

export const packPlayer = (p: PlayerState): PackedPlayer => [
  NUMS.map((k) => p[k]),
  BOOLS.reduce((m, k, i) => m | (p[k] ? 1 << i : 0), 0),
  p.slots.map((s) => [s.id, s.attach, s.mag, s.reserve]),
]
export const unpackPlayer = (d: PackedPlayer, p: PlayerState) => {
  NUMS.forEach((k, i) => { p[k] = d[0][i]! })
  BOOLS.forEach((k, i) => { p[k] = !!(d[1] & (1 << i)) })
  p.slots = d[2].map(([id, attach, mag, reserve]) => ({ id, attach, mag, reserve })) as PlayerState['slots']
  return p
}
