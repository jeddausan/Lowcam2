import { Btn, DEFAULT_LOADOUT, type Loadout } from '@lowcam/shared'
import { get, set } from 'idb-keyval'

export type Quality = 'low' | 'medium' | 'high'
export type Action = 'forward' | 'back' | 'left' | 'right' | 'sprint' | 'walk' | 'jump' | 'crouch' | 'prone' | 'leanLeft' | 'leanRight' | 'reload' | 'use' | 'grenade' | 'light' | 'primary' | 'sidearm' | 'scores' | 'map'
export type TouchButton = 'fire' | 'aim' | 'reload' | 'jump' | 'crouch' | 'sprint' | 'swap' | 'use' | 'grenade' | 'light' | 'fire2'
/** When tilting the phone turns the view. */
export type GyroMode = 'off' | 'aim' | 'always'
export interface TouchPos { x: number; y: number; /** Own size of this button, 1 = normal. */ s?: number }

export const DEFAULT_KEYS: Record<Action, string> = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', sprint: 'ShiftLeft', walk: 'AltLeft', jump: 'Space', crouch: 'KeyC', prone: 'KeyZ', leanLeft: 'KeyQ', leanRight: 'KeyE',
  reload: 'KeyR', use: 'KeyF', grenade: 'KeyG', light: 'KeyT', primary: 'Digit1', sidearm: 'Digit2', scores: 'Tab', map: 'KeyM',
}
export const ACTION_LABEL: Record<Action, string> = {
  forward: 'Move forward', back: 'Move back', left: 'Move left', right: 'Move right', sprint: 'Sprint', walk: 'Walk quietly', jump: 'Jump', crouch: 'Crouch', prone: 'Go prone', leanLeft: 'Lean left', leanRight: 'Lean right',
  reload: 'Reload', use: 'Use / plant / defuse', grenade: 'Throw grenade', light: 'Weapon light', primary: 'Primary weapon', sidearm: 'Sidearm', scores: 'Scoreboard', map: 'Open the map',
}
export const ACTION_BTN: Partial<Record<Action, number>> = { sprint: Btn.SPRINT, walk: Btn.WALK, jump: Btn.JUMP, leanLeft: Btn.LEAN_L, leanRight: Btn.LEAN_R, reload: Btn.RELOAD, use: Btn.USE, grenade: Btn.GRENADE, light: Btn.LIGHT }

/** Diameter as a fraction of the screen height. */
export const touchSize = (b: TouchButton) => ({ fire: 0.21, fire2: 0.16, aim: 0.155, use: 0.15, swap: 0.12 } as Partial<Record<TouchButton, number>>)[b] ?? 0.13
/** Button centres as fractions of the screen, measured from the bottom right corner in units of screen height. */
export const TOUCH_PRESETS: Record<'default' | 'four' | 'compact', Record<TouchButton, TouchPos>> = {
  default: { fire: { x: 0.24, y: 0.32 }, aim: { x: 0.47, y: 0.2 }, reload: { x: 0.45, y: 0.44 }, jump: { x: 0.11, y: 0.55 }, crouch: { x: 0.11, y: 0.13 }, sprint: { x: 0.29, y: 0.58 }, swap: { x: 0.65, y: 0.1 }, use: { x: 0.62, y: 0.58 }, grenade: { x: 0.45, y: 0.66 }, light: { x: 0.28, y: 0.76 }, fire2: { x: 1.62, y: 0.72 } },
  // Thumbs move and look, index fingers rest on the upper corners: fire left and right, aim, grenade
  four: { fire: { x: 0.17, y: 0.7 }, aim: { x: 0.4, y: 0.72 }, reload: { x: 0.33, y: 0.12 }, jump: { x: 0.12, y: 0.34 }, crouch: { x: 0.12, y: 0.12 }, sprint: { x: 0.33, y: 0.33 }, swap: { x: 0.52, y: 0.1 }, use: { x: 0.56, y: 0.48 }, grenade: { x: 1.4, y: 0.76 }, light: { x: 0.6, y: 0.72 }, fire2: { x: 1.62, y: 0.72 } },
  compact: { fire: { x: 0.18, y: 0.24 }, aim: { x: 0.36, y: 0.14 }, reload: { x: 0.37, y: 0.34 }, jump: { x: 0.09, y: 0.43 }, crouch: { x: 0.215, y: 0.07 }, sprint: { x: 0.24, y: 0.46 }, swap: { x: 0.52, y: 0.09 }, use: { x: 0.52, y: 0.42 }, grenade: { x: 0.38, y: 0.53 }, light: { x: 0.22, y: 0.63 }, fire2: { x: 1.66, y: 0.62 } },
}

const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
export const defaults = () => ({
  graphics: { look: 'clear' as 'clear' | 'bodycam', quality: (touch ? 'low' : 'medium') as Quality, scale: 1, adaptive: true, shadows: true, antialias: true, post: true, fov: 78, fps: false },
  /** Strength 0-1 of every part of the bodycam look. */
  bodycam: { distortion: 0.55, chroma: 0.4, grain: 0.45, vignette: 0.55, compression: 0.35, blur: 0.4, exposure: 1, sway: 0.7, roll: 0.6, shake: 0.7, inertia: 0.7, overlay: 1 },
  controls: { sens: 1, aimSens: 0.75, padSens: 1, touchSens: 1, invertY: false, toggleAim: false, toggleCrouch: true, keys: { ...DEFAULT_KEYS } },
  touch: { size: 1, opacity: 0.55, stick: 1,
    /** Strength 0-1 of the help on touch screens. */
    assist: 0.5, gyro: 'off' as GyroMode, gyroSens: 1, layout: { ...TOUCH_PRESETS.default } as Record<TouchButton, TouchPos> },
  audio: { master: 0.8, weapons: 1, environment: 0.7, footsteps: 1, ui: 0.7 },
  hud: { crosshair: touch, hitmarker: true, minimap: true, kills: true, replay: true },
})
export type Settings = ReturnType<typeof defaults>

export interface Profile {
  id: string; name: string; created: number; xp: number; loadout: Loadout
  stats: { matches: number; wins: number; losses: number; kills: number; deaths: number; assists: number; headshots: number; damage: number; accuracySum: number; accuracyN: number; seconds: number; bestKills: number }
  achievements: string[]
  /** The guide on the range was finished or ended. */
  guided: boolean
}
/** `crypto.randomUUID` does not exist on plain http pages, which is exactly how LAN players open the game. */
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('')
export const newProfile = (): Profile => ({
  id: newId(), name: 'Operator ' + (100 + Math.floor(Math.random() * 900)), created: Date.now(), xp: 0, loadout: structuredClone(DEFAULT_LOADOUT),
  stats: { matches: 0, wins: 0, losses: 0, kills: 0, deaths: 0, assists: 0, headshots: 0, damage: 0, accuracySum: 0, accuracyN: 0, seconds: 0, bestKills: 0 }, achievements: [], guided: false,
})

/** Observable value that is written to IndexedDB shortly after it changes. */
class Persisted<T extends object> {
  private subs = new Set<() => void>()
  private timer = 0
  constructor(private readonly key: string, public value: T) {}
  async load() {
    try {
      const v = await get<T>(this.key)
      if (v) this.value = merge(this.value, v)
    } catch (e) { console.warn('Storage is unavailable, settings will not be kept.', e) }
  }
  update(fn: (draft: T) => void) {
    const next = structuredClone(this.value)
    fn(next)
    this.value = next
    this.subs.forEach((s) => s())
    clearTimeout(this.timer)
    this.timer = window.setTimeout(() => void this.flush(), 200)
  }
  flush() { return set(this.key, this.value).catch(() => {}) }
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f) } }
  get = () => this.value
}
/** Saved values over defaults, so settings added by an update get their default. */
const merge = <T,>(base: T, saved: unknown): T => {
  if (typeof base !== 'object' || base === null || Array.isArray(base)) return (typeof saved === typeof base ? saved : base) as T
  if (typeof saved !== 'object' || saved === null) return base
  const out = { ...(saved as object), ...base } as Record<string, unknown>
  for (const k of Object.keys(base)) if (k in (saved as object)) out[k] = merge((base as Record<string, unknown>)[k], (saved as Record<string, unknown>)[k])
  return out as T
}

export const settings = new Persisted<Settings>('lowcam.settings.v1', defaults())
export const profile = new Persisted<Profile>('lowcam.profile.v1', newProfile())
export const loadStorage = async () => { await Promise.all([settings.load(), profile.load()]); if (!profile.value.stats.matches) await profile.flush() }

export const isTouch = touch
export const xpForLevel = (l: number) => 400 * (l - 1) + 60 * (l - 1) * (l - 2)
export const levelOf = (xp: number) => { let l = 1; while (l < 50 && xp >= xpForLevel(l + 1)) l++; return l }
export const SKINS = [
  { name: 'Service', level: 1, a: 0x4a4d50, b: null }, { name: 'Range tan', level: 2, a: 0x7d6e54, b: 0x8f8062 }, { name: 'Pine', level: 4, a: 0x43503f, b: 0x55624c }, { name: 'Bone', level: 7, a: 0xa8a598, b: 0xb7b4a6 },
  { name: 'Oxide', level: 10, a: 0x7a3f2c, b: 0x3a3533 }, { name: 'Harbour', level: 14, a: 0x3b566a, b: 0x4c6578 }, { name: 'Evidence', level: 18, a: 0xc99a2e, b: 0x2b2b2a }, { name: 'Ash', level: 24, a: 0x8a8d8f, b: 0x1e2021 },
] as const
/** Gear sets of the soldier model, in the order of blender/character.py. Looks only: every costume has the same hit shape. */
export const COSTUMES = [
  { name: 'Rifleman', level: 1, camo: 'none', about: 'Helmet, goggles and plate carrier' },
  { name: 'Scout', level: 1, camo: 'woodland', about: 'Bush hat, scarf and a light chest rig' },
  { name: 'Contractor', level: 1, camo: 'none', about: 'Cap, sunglasses and headset' },
  { name: 'Breacher', level: 4, camo: 'digital', about: 'Visor and heavy armour plates' },
  { name: 'Hazard', level: 8, camo: 'none', about: 'Gas mask, hood and air tanks' },
  { name: 'Marksman', level: 12, camo: 'woodland', about: 'Hooded cape of cloth strips' },
] as const
export type Camo = (typeof COSTUMES)[number]['camo']
export const UNIFORMS = [
  { name: 'Issue', level: 1, c: null }, { name: 'Sand', level: 3, c: 0x857861 }, { name: 'Night', level: 6, c: 0x2c3036 }, { name: 'Forest', level: 9, c: 0x46503a }, { name: 'Slate', level: 13, c: 0x5b6670 }, { name: 'Rust', level: 20, c: 0x6b4636 },
] as const
