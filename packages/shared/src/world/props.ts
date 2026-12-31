import type { MatId } from './materials'
/** [centre x, y, z, half x, y, z] in the prop's own space; origin is on the floor. */
type Box = readonly [number, number, number, number, number, number]
export interface PropDef { boxes: readonly Box[]; mat: MatId }
const one = (w: number, h: number, d: number, mat: MatId): PropDef => ({ boxes: [[0, h / 2, 0, w / 2, h / 2, d / 2]], mat })

/** Collision for every Blender prop. Names match `apps/web/public/assets/models/props.glb`. */
export const PROPS = {
  crate: one(1.2, 1.2, 1.2, 'wood'),
  crate_small: one(0.7, 0.7, 0.7, 'wood'),
  pallet: one(1.2, 0.16, 1, 'wood'),
  boxes: one(1.1, 1.05, 0.8, 'cardboard'),
  barrel: one(0.6, 0.92, 0.6, 'metal'),
  container: one(6.1, 2.6, 2.44, 'corrugated'),
  truck: { boxes: [[0, 1.75, 0.95, 1.2, 1.35, 2.75], [0, 1.25, -2.9, 1.15, 1, 1], [0, 0.45, 0, 0.9, 0.3, 3.6]], mat: 'metal' },
  car: { boxes: [[0, 0.62, 0, 0.88, 0.36, 2.1], [0, 1.18, 0.15, 0.72, 0.24, 1.05]], mat: 'metal' },
  forklift: { boxes: [[0, 0.65, 0.2, 0.6, 0.5, 1], [0, 1.1, -0.95, 0.5, 1.1, 0.12]], mat: 'metal' },
  shelf: { boxes: [[0, 1.5, 0, 1.4, 1.5, 0.45]], mat: 'metal' },
  desk: { boxes: [[0, 0.38, 0, 0.8, 0.38, 0.4]], mat: 'wood' },
  console: { boxes: [[0, 0.6, 0, 0.9, 0.6, 0.4]], mat: 'metal' },
  chair: { boxes: [], mat: 'wood' },
  locker: one(1.2, 1.9, 0.5, 'metal'),
  bunk: { boxes: [[0, 0.45, 0, 0.5, 0.12, 1], [0, 1.45, 0, 0.5, 0.12, 1]], mat: 'metal' },
  sofa: { boxes: [[0, 0.4, 0, 1, 0.4, 0.42]], mat: 'cloth' },
  sandbags: one(2, 1.05, 0.6, 'sandbag'),
  jersey: one(2, 0.95, 0.5, 'concrete'),
  dumpster: one(2, 1.35, 1.1, 'metal'),
  generator: one(2, 1.4, 1, 'metal'),
  tank: one(1.6, 2.6, 1.6, 'rust'),
  pipes: { boxes: [], mat: 'metal' },
  duct: { boxes: [], mat: 'metal' },
  lamp: { boxes: [], mat: 'metal' },
  streetlamp: { boxes: [[0, 2.5, 0, 0.08, 2.5, 0.08]], mat: 'metal' },
  tires: one(1.1, 0.8, 1.1, 'rubber'),
  tree: { boxes: [[0, 2.5, 0, 0.2, 2.5, 0.2]], mat: 'wood' },
  tree_b: { boxes: [[0, 2.5, 0, 0.17, 2.5, 0.17]], mat: 'wood' },
  stump: one(0.7, 0.5, 0.7, 'wood'),
  bush: { boxes: [], mat: 'foliage' },
  grass_tuft: { boxes: [], mat: 'foliage' },
  rock: { boxes: [[0, 0.65, 0, 0.95, 0.65, 0.75]], mat: 'concrete' },
  rock_big: { boxes: [[0, 1.2, 0, 1.6, 1.2, 1.3]], mat: 'concrete' },
  log: one(3.4, 0.5, 0.5, 'wood'),
  debris: { boxes: [], mat: 'concrete' },
  sign: { boxes: [], mat: 'metal' },
  fence: one(4, 2.4, 0.08, 'metal'),
} as const satisfies Record<string, PropDef>
export type PropType = keyof typeof PROPS
