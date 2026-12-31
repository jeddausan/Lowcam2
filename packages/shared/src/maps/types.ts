import type { MatId } from '../world/materials'
import type { PropType } from '../world/props'

export interface Solid {
  shape: 'box' | 'cyl'
  /** Centre and half extents (cyl: hx = radius). `ry` yaw, then `rx` tilt in local space. */
  x: number; y: number; z: number; hx: number; hy: number; hz: number
  ry: number; rx: number; mat: MatId
  visible: boolean; collide: boolean
  tint?: number
}
export interface PropInst { type: PropType; x: number; y: number; z: number; ry: number; s: number }
/** `x,y,z` is the bottom centre of the closed door leaf. */
export interface DoorDef { x: number; y: number; z: number; w: number; h: number; ry: number }
export interface GlassDef { x: number; y: number; z: number; w: number; h: number; ry: number }
export interface LightDef { x: number; y: number; z: number; color: number; power: number; range: number; group: number }
export interface SwitchDef { x: number; y: number; z: number; ry: number; group: number }
export interface PickupDef { kind: 'ammo' | 'med'; x: number; y: number; z: number }
export interface SpawnDef { x: number; y: number; z: number; yaw: number; team: 0 | 1 | -1 }
export interface SiteDef { name: 'A' | 'B'; x: number; y: number; z: number; r: number }
export type Reverb = 'outdoor' | 'room' | 'hall' | 'bunker'
export interface ZoneDef { x0: number; z0: number; x1: number; z1: number; y0: number; y1: number; reverb: Reverb }
export interface TargetDef { kind: 'static' | 'moving' | 'popup'; x: number; y: number; z: number; yaw: number; travel: number; speed: number; phase: number }
export interface TerrainDef { size: number; n: number; heights: Float32Array; mat: MatId }
export interface Atmosphere {
  skyTop: number; skyHorizon: number; sun: number; sunPower: number; sunDir: [number, number, number]
  ambient: number; ambientPower: number; fog: number; fogDensity: number; rain: boolean; wind: number
  ambience: 'yard' | 'city' | 'forest' | 'base' | 'bunker'
}
export type MapId = 'industrial' | 'district' | 'forest' | 'facility' | 'bunker' | 'range'
export interface MapDef {
  id: MapId; name: string; blurb: string
  bounds: { x0: number; z0: number; x1: number; z1: number }
  solids: Solid[]; props: PropInst[]; doors: DoorDef[]; glass: GlassDef[]; lights: LightDef[]; switches: SwitchDef[]
  pickups: PickupDef[]; spawns: SpawnDef[]; sites: SiteDef[]; zones: ZoneDef[]; targets: TargetDef[]
  terrain: TerrainDef | null; atmosphere: Atmosphere
}
