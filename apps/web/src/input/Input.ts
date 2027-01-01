import { Btn, clamp, wrapAngle } from '@lowcam/shared'
import { ACTION_BTN, settings, type Action, type TouchButton } from '../settings/settings'

import { watchGyro } from './gyro'

export interface TouchState { mx: number; mz: number; /** A finger is turning the view. */ looking: boolean; held: Set<TouchButton>; tapped: Set<TouchButton> }

/** Turns keyboard, mouse, gamepad and touch into the same few numbers. */
export class Input {
  yaw = 0
  pitch = 0
  readonly touch: TouchState = { mx: 0, mz: 0, looking: false, held: new Set(), tapped: new Set() }
  /** False while a menu is open; everything is released. */
  enabled = false
  scores = false
  /** Opened by touch; stays until it is tapped again. */
  scoresOpen = false
  /** The whole map is open. */
  mapOpen = false
  usingTouch = false
  onPause: (() => void) | null = null
  onLockLost: (() => void) | null = null
  /** View angle per pixel shrinks with the zoom, so aiming feels the same through a scope. */
  zoom = 1
  ads = 0
  private readonly keys = new Set<string>()
  private readonly mouse = new Set<number>()
  private slot = 0
  private crouch = false
  private prone = false
  private aimOn = false
  /** Presses since the last command. A tap that is over before the next frame still counts. */
  private pulses = 0
  private pad = { mx: 0, mz: 0, b: 0, prev: 0 }
  private readonly off: (() => void)[] = []

  constructor(private readonly el: HTMLElement) {
    const on = <K extends keyof WindowEventMap>(t: Window | Document | HTMLElement, k: K, f: (e: WindowEventMap[K]) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o)
      this.off.push(() => t.removeEventListener(k, f as EventListener, o))
    }
    on(window, 'keydown', (e) => {
      if (e.code === 'Escape' && this.enabled && !this.locked) { this.onPause?.(); return }
      if (!this.enabled || (e.target as HTMLElement)?.tagName === 'INPUT') return
      if (e.code !== 'F5' && e.code !== 'F11' && e.code !== 'F12' && !e.metaKey) e.preventDefault()
      if (e.repeat) return
      this.keys.add(e.code)
      const k = settings.value.controls.keys, c = settings.value.controls
      for (const a in ACTION_BTN) if (k[a as Action] === e.code) this.pulses |= ACTION_BTN[a as Action]!
      if (e.code === k.primary) this.slot = 1
      if (e.code === k.sidearm) this.slot = 2
      if (e.code === k.crouch && c.toggleCrouch && this.keys.has(k.sprint) && this.keys.has(k.forward)) this.pulses |= Btn.CROUCH // a slide, then the sprint goes on
      else if (e.code === k.crouch && c.toggleCrouch) { this.crouch = !this.crouch; this.prone = false }
      if (e.code === k.prone) { this.prone = !this.prone; this.crouch = false }
      if (e.code === k.jump || e.code === k.sprint) { this.crouch = false; this.prone = false }
      if (e.code === k.map) this.mapOpen = !this.mapOpen
      if (e.code === k.scores) this.scores = true
    })
    on(window, 'keyup', (e) => { this.keys.delete(e.code); if (e.code === settings.value.controls.keys.scores) this.scores = false })
    on(window, 'blur', () => this.release())
    on(document, 'pointerlockchange' as 'blur', () => { if (!this.locked && this.enabled && !this.usingTouch) this.onLockLost?.() })
    on(el, 'mousedown', (e) => {
      if (!this.enabled || this.usingTouch) return
      if (!this.locked) { this.lock(); return }
      this.mouse.add(e.button)
      if (e.button === 0) this.pulses |= Btn.FIRE
      if (e.button === 2 && settings.value.controls.toggleAim) this.aimOn = !this.aimOn
    })
    on(window, 'mouseup', (e) => this.mouse.delete(e.button))
    on(window, 'mousemove', (e) => { if (this.enabled && this.locked) this.look(e.movementX * 0.0021, e.movementY * 0.0021, settings.value.controls.sens) })
    on(el, 'wheel', (e) => { if (!this.enabled) return; e.preventDefault(); this.slot = this.slotNow === 1 ? 2 : 1 }, { passive: false })
    on(el, 'contextmenu', (e) => e.preventDefault())
    this.off.push(watchGyro((yaw, pitch) => {
      const { gyro, gyroSens } = settings.value.touch
      if (this.enabled && (gyro === 'always' || (gyro === 'aim' && this.aimOn))) this.turn(yaw * gyroSens * this.zoom, pitch * gyroSens * this.zoom)
    }))
  }
  slotNow = 1
  /** Slows the thumb down across a target. */
  drag = 1
  turn(yaw: number, pitch: number) { this.yaw = wrapAngle(this.yaw + yaw); this.pitch = clamp(this.pitch + pitch, -1.5, 1.5) }
  get locked() { return document.pointerLockElement === this.el }
  lock() {
    if (this.usingTouch) return
    // Refused right after Escape; the next click tries again.
    try { (this.el.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}) } catch { /* not supported */ }
  }
  unlock() { if (this.locked) document.exitPointerLock() }
  look(dx: number, dy: number, sens: number) {
    const c = settings.value.controls, k = sens * (1 + (c.aimSens - 1) * this.ads) * this.zoom
    this.yaw = wrapAngle(this.yaw - dx * k)
    this.pitch = clamp(this.pitch - dy * k * (c.invertY ? -1 : 1), -1.5, 1.5)
  }
  tap(b: TouchButton) {
    if (b === 'crouch') { if (this.prone) this.prone = false; else this.crouch = !this.crouch }
    if (b === 'aim' ) this.aimOn = !this.aimOn
    if (b === 'fire' || b === 'fire2') this.pulses |= Btn.FIRE
    if (b === 'use') this.pulses |= Btn.USE
    if (b === 'swap') this.slot = this.slotNow === 1 ? 2 : 1
    if (b === 'reload') this.pulses |= Btn.RELOAD
    if (b === 'jump') { this.crouch = false; this.prone = false; this.pulses |= Btn.JUMP }
    if (b === 'grenade') this.pulses |= Btn.GRENADE
    if (b === 'light') this.pulses |= Btn.LIGHT
  }
  proneToggle() { this.prone = !this.prone; this.crouch = false }
  get stance() { return this.prone ? 2 : this.crouch ? 1 : 0 }
  get aiming() { return this.aimOn }
  release() { this.keys.clear(); this.mouse.clear(); this.touch.held.clear(); this.touch.mx = this.touch.mz = 0; this.scores = this.scoresOpen = this.mapOpen = false; this.pulses = 0; this.aimOn = false }
  resetStance() { this.crouch = this.prone = this.aimOn = false; this.slot = 0 }

  private pollPad(dt: number) {
    const p = this.pad
    p.mx = p.mz = p.b = 0
    // Browsers hide gamepads on plain http pages, so this may simply find nothing.
    const g = navigator.getGamepads?.().find((x) => x?.connected && x.mapping === 'standard')
    if (!g || !this.enabled) return
    const dz = (v: number) => (Math.abs(v) < 0.14 ? 0 : (v - Math.sign(v) * 0.14) / 0.86)
    const b = (i: number) => !!g.buttons[i]?.pressed
    p.mx = dz(g.axes[0] ?? 0); p.mz = -dz(g.axes[1] ?? 0)
    const s = settings.value.controls.padSens * dt * 3.4, cu = (v: number) => v * Math.abs(v)
    const lx = cu(dz(g.axes[2] ?? 0)), ly = cu(dz(g.axes[3] ?? 0))
    if (lx || ly) this.look(lx * s, ly * s * 0.75, 1)
    p.b = (b(7) ? Btn.FIRE : 0) | (b(6) ? Btn.AIM : 0) | (b(2) ? Btn.RELOAD | Btn.USE : 0) | (b(0) ? Btn.JUMP : 0) | (b(10) ? Btn.SPRINT : 0) | (b(4) ? Btn.LEAN_L : 0) | (b(5) ? Btn.LEAN_R : 0) | (b(12) ? Btn.LIGHT : 0) | (b(13) ? Btn.GRENADE : 0)
    const bits = g.buttons.reduce((m, x, i) => m | (x.pressed ? 1 << i : 0), 0), down = bits & ~p.prev
    p.prev = bits
    if (down & 2 && p.b & Btn.SPRINT) this.pulses |= Btn.CROUCH
    else if (down & 2) { this.crouch = !this.crouch; this.prone = false }
    if (down & 8) this.slot = this.slotNow === 1 ? 2 : 1
    if (down & 512) this.onPause?.()
    this.scores = b(8) || this.scores && !!this.keys.size
  }
  frame(dt: number) { this.pollPad(dt) }

  /** One command's worth of input. One-shot actions are reported once. */
  sample(): { b: number; mx: number; mz: number; slot: number } {
    if (!this.enabled) return { b: 0, mx: 0, mz: 0, slot: 0 }
    const { keys: k, toggleAim, toggleCrouch } = settings.value.controls, t = this.touch
    const key = (a: Action) => (this.keys.has(k[a]) ? 1 : 0)
    let b = this.pad.b | this.pulses
    this.pulses = 0
    for (const a in ACTION_BTN) if (key(a as Action)) b |= ACTION_BTN[a as Action]!
    if (this.mouse.has(0) || t.held.has('fire') || t.held.has('fire2')) b |= Btn.FIRE
    if (this.aimOn || (!toggleAim && this.mouse.has(2))) b |= Btn.AIM
    if (t.held.has('sprint')) b |= Btn.SPRINT
    if (t.held.has('use')) b |= Btn.USE
    if (!toggleCrouch && key('crouch')) b |= Btn.CROUCH
    if (this.crouch) b |= Btn.CROUCH
    if (this.prone) b |= Btn.PRONE
    // Pushing the stick all the way forward also sprints
    if (t.mz > 0.96 && Math.abs(t.mx) < 0.35) b |= Btn.SPRINT
    if (b & Btn.SPRINT && this.usingTouch && t.mz > 0.5) this.crouch = this.prone = false
    const slot = this.slot
    this.slot = 0
    return { b, mx: clamp(key('right') - key('left') + t.mx + this.pad.mx, -1, 1), mz: clamp(key('forward') - key('back') + t.mz + this.pad.mz, -1, 1), slot }
  }
  dispose() { this.off.forEach((f) => f()); this.unlock() }
}
