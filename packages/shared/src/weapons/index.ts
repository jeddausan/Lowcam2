export type WeaponId = 'mr7' | 'kd12' | 'wasp' | 'mauler' | 'warden' | 'longbow' | 'c17'
export type WeaponClass = 'Assault rifle' | 'Submachine gun' | 'Shotgun' | 'Marksman rifle' | 'Sniper rifle' | 'Pistol'
export type AttachSlot = 'optic' | 'muzzle' | 'grip' | 'stock' | 'mag' | 'light'
export type AttachId = 'reddot' | 'scope4' | 'suppressor' | 'vgrip' | 'heavystock' | 'lightstock' | 'extmag' | 'flashlight'

export interface WeaponConfig {
  id: WeaponId; name: string; cls: WeaponClass; slot: 'primary' | 'secondary'
  damage: number; pellets: number; headMul: number; limbMul: number
  /** Full damage until `range`, falling linearly to `minDamage` at `maxRange`. */
  range: number; maxRange: number; minDamage: number
  /** Rounds per minute. */
  rpm: number; auto: boolean
  mag: number; reserve: number
  reloadTac: number; reloadEmpty: number
  /** Loads one round at a time; reloadTac is then the time per shell. */
  shellReload: boolean
  /** Needs the action worked between shots (visual + audio). */
  bolt: boolean
  adsTime: number; adsFov: number
  /** Degrees. */
  hipSpread: number; adsSpread: number; moveSpread: number
  /** Kick per shot in degrees: up, and side-to-side pattern scale. */
  recoilUp: number; recoilSide: number; recoilRecover: number
  sway: number; speed: number; loudness: number
  attach: AttachSlot[]
  switchTime: number
}

const base = { pellets: 1, shellReload: false, bolt: false, limbMul: 0.8, loudness: 60, switchTime: 0.55 }

export const WEAPONS: Record<WeaponId, WeaponConfig> = {
  mr7: { ...base, id: 'mr7', name: 'MR-7 Harrow', cls: 'Assault rifle', slot: 'primary', damage: 34, headMul: 3.2, range: 28, maxRange: 80, minDamage: 22,
    rpm: 720, auto: true, mag: 30, reserve: 120, reloadTac: 2.1, reloadEmpty: 2.8, adsTime: 0.24, adsFov: 0.72, hipSpread: 2.2, adsSpread: 0.16, moveSpread: 1.6,
    recoilUp: 0.62, recoilSide: 0.28, recoilRecover: 7, sway: 1, speed: 0.95, attach: ['optic', 'muzzle', 'grip', 'stock', 'mag', 'light'] },
  kd12: { ...base, id: 'kd12', name: 'KD-12 Sable', cls: 'Assault rifle', slot: 'primary', damage: 42, headMul: 3, range: 32, maxRange: 90, minDamage: 29,
    rpm: 560, auto: true, mag: 25, reserve: 100, reloadTac: 2.4, reloadEmpty: 3.2, adsTime: 0.29, adsFov: 0.72, hipSpread: 2.6, adsSpread: 0.14, moveSpread: 1.9,
    recoilUp: 0.98, recoilSide: 0.42, recoilRecover: 6.2, sway: 1.15, speed: 0.92, attach: ['optic', 'muzzle', 'grip', 'stock', 'mag', 'light'] },
  wasp: { ...base, id: 'wasp', name: 'P9 Wasp', cls: 'Submachine gun', slot: 'primary', damage: 25, headMul: 2.6, range: 14, maxRange: 45, minDamage: 14,
    rpm: 880, auto: true, mag: 32, reserve: 128, reloadTac: 1.8, reloadEmpty: 2.4, adsTime: 0.18, adsFov: 0.78, hipSpread: 1.7, adsSpread: 0.35, moveSpread: 0.8,
    recoilUp: 0.4, recoilSide: 0.26, recoilRecover: 8, sway: 0.8, speed: 1, loudness: 45, attach: ['optic', 'muzzle', 'grip', 'stock', 'mag', 'light'] },
  mauler: { ...base, id: 'mauler', name: 'SG-8 Mauler', cls: 'Shotgun', slot: 'primary', damage: 15, pellets: 9, headMul: 1.5, range: 9, maxRange: 30, minDamage: 4,
    rpm: 75, auto: false, mag: 7, reserve: 35, reloadTac: 0.58, reloadEmpty: 0.58, shellReload: true, bolt: true, adsTime: 0.26, adsFov: 0.8, hipSpread: 3.3, adsSpread: 2.4, moveSpread: 0.6,
    recoilUp: 3.6, recoilSide: 0.7, recoilRecover: 5, sway: 1.1, speed: 0.94, attach: ['optic', 'stock', 'light'] },
  warden: { ...base, id: 'warden', name: 'DM-3 Warden', cls: 'Marksman rifle', slot: 'primary', damage: 58, headMul: 2.4, range: 50, maxRange: 130, minDamage: 45,
    rpm: 260, auto: false, mag: 15, reserve: 60, reloadTac: 2.5, reloadEmpty: 3.3, adsTime: 0.34, adsFov: 0.6, hipSpread: 3.6, adsSpread: 0.05, moveSpread: 2.4,
    recoilUp: 1.7, recoilSide: 0.5, recoilRecover: 5.5, sway: 1.25, speed: 0.9, attach: ['optic', 'muzzle', 'grip', 'stock', 'mag'] },
  longbow: { ...base, id: 'longbow', name: 'LR-50 Longbow', cls: 'Sniper rifle', slot: 'primary', damage: 92, headMul: 2.5, range: 90, maxRange: 200, minDamage: 80,
    rpm: 42, auto: false, mag: 5, reserve: 25, reloadTac: 2.9, reloadEmpty: 3.7, bolt: true, adsTime: 0.45, adsFov: 0.6, hipSpread: 5.5, adsSpread: 0.02, moveSpread: 3.5,
    recoilUp: 4.2, recoilSide: 0.8, recoilRecover: 4, sway: 1.5, speed: 0.86, loudness: 80, switchTime: 0.75, attach: ['optic', 'muzzle', 'stock'] },
  c17: { ...base, id: 'c17', name: 'C17 Sidearm', cls: 'Pistol', slot: 'secondary', damage: 28, headMul: 2.8, range: 14, maxRange: 45, minDamage: 15,
    rpm: 400, auto: false, mag: 15, reserve: 45, reloadTac: 1.5, reloadEmpty: 1.95, adsTime: 0.15, adsFov: 0.82, hipSpread: 1.8, adsSpread: 0.3, moveSpread: 0.9,
    recoilUp: 1.25, recoilSide: 0.35, recoilRecover: 8, sway: 0.7, speed: 1, loudness: 45, switchTime: 0.35, attach: ['muzzle', 'light'] },
}
export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[]
export const PRIMARIES = WEAPON_IDS.filter((w) => WEAPONS[w].slot === 'primary')

export interface AttachConfig { id: AttachId; slot: AttachSlot; name: string; pro: string; con: string; apply: (w: WeaponConfig) => void }
export const ATTACHMENTS: Record<AttachId, AttachConfig> = {
  reddot: { id: 'reddot', slot: 'optic', name: 'Reflex sight', pro: 'Clear sight picture, tighter aim', con: 'Slightly slower to raise', apply: (w) => { w.adsSpread *= 0.85; w.adsTime *= 1.05 } },
  scope4: { id: 'scope4', slot: 'optic', name: '4× scope', pro: '4× magnification', con: 'Much slower to raise, no peripheral view', apply: (w) => { w.adsFov = 0.27; w.adsTime *= 1.25; w.adsSpread *= 0.7 } },
  suppressor: { id: 'suppressor', slot: 'muzzle', name: 'Suppressor', pro: 'Quiet, no visible flash, less recoil', con: 'Less range', apply: (w) => { w.loudness *= 0.28; w.recoilUp *= 0.94; w.range *= 0.8; w.maxRange *= 0.85 } },
  vgrip: { id: 'vgrip', slot: 'grip', name: 'Vertical grip', pro: 'Less recoil', con: 'Slower to raise', apply: (w) => { w.recoilUp *= 0.86; w.recoilSide *= 0.75; w.adsTime *= 1.08 } },
  heavystock: { id: 'heavystock', slot: 'stock', name: 'Weighted stock', pro: 'Less sway and recoil', con: 'Slower movement', apply: (w) => { w.sway *= 0.7; w.recoilUp *= 0.92; w.speed *= 0.965 } },
  lightstock: { id: 'lightstock', slot: 'stock', name: 'Skeleton stock', pro: 'Faster aim and movement', con: 'More recoil', apply: (w) => { w.adsTime *= 0.86; w.speed = Math.min(1, w.speed * 1.03); w.recoilUp *= 1.1 } },
  extmag: { id: 'extmag', slot: 'mag', name: 'Extended magazine', pro: '+33% rounds', con: 'Slower reload and aim', apply: (w) => { w.mag = Math.round(w.mag * 1.33); w.reloadTac *= 1.12; w.reloadEmpty *= 1.12; w.adsTime *= 1.06 } },
  flashlight: { id: 'flashlight', slot: 'light', name: 'Weapon light', pro: 'Lights dark rooms (toggle)', con: 'Gives you away', apply: () => {} },
}
export const ATTACH_IDS = Object.keys(ATTACHMENTS) as AttachId[]

export interface Loadout { primary: WeaponId; attach: Partial<Record<WeaponId, AttachId[]>>; skin: number; uniform: number; costume: number }
export const DEFAULT_LOADOUT: Loadout = { primary: 'mr7', attach: { mr7: ['reddot', 'flashlight'], longbow: ['scope4'], warden: ['scope4'], c17: ['flashlight'] }, skin: 0, uniform: 0, costume: 0 }

/** Drops anything that does not exist, does not fit, or doubles up a slot. */
export const sanitizeAttachments = (id: WeaponId, list: readonly string[] | undefined): AttachId[] => {
  const used = new Set<AttachSlot>()
  const out: AttachId[] = []
  for (const a of list ?? []) {
    const cfg = Object.hasOwn(ATTACHMENTS, a) ? ATTACHMENTS[a as AttachId] : undefined
    if (!cfg || used.has(cfg.slot) || !WEAPONS[id].attach.includes(cfg.slot)) continue
    used.add(cfg.slot)
    out.push(cfg.id)
  }
  return out
}

const cache = new Map<string, WeaponConfig>()
/** Weapon stats with attachments applied. The result is shared: do not mutate it. */
export const resolveWeapon = (id: WeaponId, attach: readonly AttachId[]): WeaponConfig => {
  const key = id + '|' + attach.join()
  let w = cache.get(key)
  if (!w) {
    w = { ...WEAPONS[id] }
    for (const a of attach) ATTACHMENTS[a].apply(w)
    cache.set(key, w)
  }
  return w
}

export const attachMask = (list: readonly AttachId[]) => list.reduce((m, a) => m | (1 << ATTACH_IDS.indexOf(a)), 0)
export const attachFromMask = (m: number) => ATTACH_IDS.filter((_, i) => m & (1 << i))

export const damageAt = (w: WeaponConfig, distance: number, part: HitPart) => {
  const t = Math.min(1, Math.max(0, (distance - w.range) / (w.maxRange - w.range)))
  const d = w.damage + (w.minDamage - w.damage) * t
  return d * (part === 'head' ? w.headMul : part === 'legs' ? w.limbMul : 1)
}
export type HitPart = 'head' | 'torso' | 'legs'
export const GRENADE = { fuse: 2.6, radius: 7.5, damage: 145, speed: 13, count: 1, cooldown: 0.9 }
