import { bunker } from './bunker'
import { district } from './district'
import { facility } from './facility'
import { forest } from './forest'
import { industrial } from './industrial'
import { range } from './range'
import type { MapDef, MapId } from './types'

const FACTORY: Record<MapId, () => MapDef> = { industrial, district, forest, facility, bunker, range }
/** Maps are only built when used and never kept, so unused ones cost nothing. */
export const loadMap = (id: MapId): MapDef => FACTORY[id]()
export const COMBAT_MAPS = ['industrial', 'district', 'forest', 'facility', 'bunker'] as const satisfies MapId[]
export const MAP_INFO: Record<MapId, { name: string; blurb: string }> = {
  industrial: { name: 'Industrial Complex', blurb: 'Freight warehouse, two-storey office, container yard' },
  district: { name: 'Abandoned District', blurb: 'Rain-soaked crossroads, stairwells and rooftops' },
  forest: { name: 'Forest Outpost', blurb: 'A radio outpost in a misty pine forest' },
  facility: { name: 'Military Facility', blurb: 'Command centre, barracks and a plywood kill house' },
  bunker: { name: 'Underground Facility', blurb: 'Close corridors around a control room' },
  range: { name: 'Shooting Range', blurb: 'Static, moving and pop-up targets' },
}
export * from './types'
