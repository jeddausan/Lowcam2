import type { MatchResult, ModeId, Phase, RosterRow } from '@lowcam/shared'
import { Store } from '../core/store'

export interface FeedRow { id: number; killer: string; kteam: number; victim: string; vteam: number; weapon: string; head: boolean; mine: boolean }
export const initialHud = () => ({
  mode: 'tdm' as ModeId, map: '', nid: 0, team: 0, teams: true,
  hp: 100, alive: true, stamina: 1, stance: 0, weapon: '', mag: 0, reserve: 0, cap: 1, nades: 0, light: false, hasLight: false, reloading: 0, shells: false,
  phase: 'countdown' as Phase, left: 0, score: [0, 0] as [number, number], limit: 0, round: 0, attacking: false, bomb: 'none' as 'none' | 'carried' | 'dropped' | 'planted', carrying: false,
  use: 0, prompt: '', respawn: -1, scoped: false, ads: false, slot: 1,
  roster: [] as RosterRow[], feed: [] as FeedRow[], scores: false,
  hit: { n: 0, kill: false, head: false }, killer: null as { name: string; weapon: string; head: boolean; hp: number } | null, spectating: '',
  banner: { n: 0, title: '', sub: '' }, link: 'ok' as 'ok' | 'reconnecting' | 'lost',
  range: { hits: 0, shots: 0, heads: 0, last: 0 },
  perf: { fps: 0, ms: 0, ping: 0, late: 0, res: '', calls: 0, tris: 0 },
  result: null as MatchResult | null,
})
export type Hud = ReturnType<typeof initialHud>
export const hud = new Store<Hud>(initialHud())
/** World positions drawn over the picture. Written every frame, read by one animation-frame component. */
export interface Marker { id: string; text: string; kind: 'mate' | 'site' | 'bomb'; x: number; y: number; dist: number; show: boolean }
export const markers: Marker[] = []
/** Values that change every frame and go straight into CSS. */
export const live = { spread: 0, hurt: [] as { angle: number; t: number }[], heading: 0 }
