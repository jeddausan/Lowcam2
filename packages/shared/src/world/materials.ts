export type Surface = 'concrete' | 'metal' | 'wood' | 'dirt' | 'glass' | 'flesh'
/** Every solid names one of these; the client maps them to textures, both sides use the surface. */
export const MATS = {
  concrete: 'concrete', concrete_dark: 'concrete', brick: 'concrete', plaster: 'concrete', tile: 'concrete', asphalt: 'concrete',
  gravel: 'dirt', grass: 'dirt', dirt: 'dirt', sandbag: 'dirt',
  metal: 'metal', corrugated: 'metal', rust: 'metal', grate: 'metal', roof: 'metal',
  wood: 'wood', planks: 'wood', cardboard: 'wood', foliage: 'dirt', glass: 'glass', rubber: 'dirt', cloth: 'dirt',
} as const satisfies Record<string, Surface>
export type MatId = keyof typeof MATS
export const MAT_IDS = Object.keys(MATS) as MatId[]
export const surfaceOf = (m: MatId): Surface => MATS[m]
