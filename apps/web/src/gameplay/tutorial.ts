import { Act, lerpAngle, type PlayerState } from '@lowcam/shared'
import { Store } from '../core/store'
import { isTouch, settings, type Action } from '../settings/settings'

export interface Guide { step: number; of: number; title: string; text: string; /** 0-1 */ f: number; done: boolean }
/** What the card on the screen shows. Null while nobody is taught. */
export const guide = new Store<{ v: Guide | null }>({ v: null })

export const keyName = (c: string) => c.replace(/^Key|^Digit/, '').replace(/^Arrow/, 'Arrow ').replace(/(Left|Right)$/, (m) => ` ${m.toLowerCase()}`).trim()
const key = (a: Action) => keyName(settings.value.controls.keys[a])

/** What a step can look at. `hits` counts the targets hit so far, `use` runs 0-1 while planting. */
export interface Seen { p: PlayerState; yaw: number; pitch: number; hits: number; use: number; planted: boolean }
const HITS = 3, METRES = 6, TURN = 2.5
interface Step { title: string; touch: string; keys: () => string; /** Progress 0-1. */ at: (t: Tutorial, s: Seen) => number }
const STEPS: Step[] = [
  { title: 'Look around', touch: 'Drag your right thumb across the screen', keys: () => 'Move the mouse', at: (t) => t.turned / TURN },
  { title: 'Walk', touch: 'Put your left thumb down and push', keys: () => `Use ${key('forward')}, ${key('left')}, ${key('back')} and ${key('right')}`, at: (t) => t.walked / METRES },
  { title: 'Sprint and slide', touch: 'Push the left thumb all the way up, then tap crouch', keys: () => `Hold ${key('sprint')} while running, then press ${key('crouch')}`, at: (t, s) => (t.slid ? 1 : s.p.sprint * 0.5) },
  { title: 'Hit 3 targets', touch: 'Tap the sight to aim, then fire', keys: () => 'Hold the right button to aim, fire with the left', at: (t, s) => (s.hits - t.base.hits) / HITS },
  { title: 'Reload', touch: 'Tap the round arrow', keys: () => `Press ${key('reload')}`, at: (t, s) => (t.reloaded ? 1 : s.p.act === Act.RELOAD ? s.p.actT / s.p.actDur : 0) },
  { title: 'Throw a grenade', touch: 'Look at the targets and tap the grenade', keys: () => `Look at the targets and press ${key('grenade')}`, at: (t) => (t.threw ? 1 : 0) },
  { title: 'Plant the charge', touch: 'Turn around and walk to marker A. Stand still, hold the hand button', keys: () => `Turn around and walk to marker A. Stand still, hold ${key('use')}`, at: (_, s) => (s.planted ? 1 : s.use) },
]
export const PLANT_STEP = STEPS.length - 1
/** Seconds a finished step stays on the screen, and the last card. */
const PAUSE = 0.8, FAREWELL = 7

/** Watches the player and goes on when a step was really done. Nothing is blocked meanwhile. */
export class Tutorial {
  step = 0
  turned = 0
  walked = 0
  slid = false
  reloaded = false
  threw = false
  base = { hits: 0 }
  private prev: { x: number; z: number; yaw: number; pitch: number; mag: number; nades: number; act: number } | null = null
  private wait = 0
  over = false
  constructor(private readonly finished: () => void) {}

  update(dt: number, s: Seen) {
    if (this.over) return
    const { p } = s, w = p.slots[p.cur as 0 | 1], now = { x: p.x, z: p.z, yaw: s.yaw, pitch: s.pitch, mag: w.mag, nades: p.nades, act: p.act }, o = this.prev
    this.prev = now
    if (!o || !p.alive) return
    if (this.step >= STEPS.length) {
      this.wait -= dt
      if (this.wait <= 0) this.end()
      return
    }
    const moved = Math.hypot(now.x - o.x, now.z - o.z)
    if (this.step === 0) this.turned += Math.abs(lerpAngle(0, now.yaw - o.yaw, 1)) + Math.abs(now.pitch - o.pitch)
    // A respawn is not a walk
    if (this.step === 1 && moved < 4) this.walked += moved
    if (this.step === 2 && p.slide > 0) this.slid = true
    // A reload during the shooting step counts as well, because a full magazine cannot be reloaded again
    if (this.step >= 3 && o.act === Act.RELOAD && now.mag > o.mag) this.reloaded = true
    if (this.step >= 3 && now.nades < o.nades) this.threw = true
    const d = STEPS[this.step]!, f = this.wait > 0 ? 1 : Math.min(1, Math.max(0, d.at(this, s)))
    if (f >= 1) {
      if (this.wait <= 0) this.wait = PAUSE
      else if ((this.wait -= dt) <= 0) {
        this.wait = 0
        this.step++
        this.base = { hits: s.hits }
        if (this.step === STEPS.length) {
          this.wait = FAREWELL
          this.finished()
          guide.set({ v: { step: STEPS.length, of: STEPS.length, title: 'You are ready', text: 'Keep practising, or open the menu and leave', f: 1, done: true } })
          return
        }
      }
    }
    this.show(f)
  }
  private show(f: number) {
    const d = STEPS[this.step]!, q = Math.round((this.wait > 0 ? 1 : this.step === guide.value.v?.step ? f : 0) * 50) / 50, v = guide.value.v
    if (v && v.step === this.step && v.f === q) return
    guide.set({ v: { step: this.step, of: STEPS.length, title: d.title, text: isTouch ? d.touch : d.keys(), f: q, done: q >= 1 } })
  }
  /** Stops for good, finished or not. */
  end() {
    if (this.over) return
    this.over = true
    guide.set({ v: null })
  }
}
