import { z } from 'zod'
import { CMD_RATE, PROTOCOL_VERSION } from '../constants'
import { COMBAT_MAPS, type MapId } from '../maps'
import type { Vec3 } from '../utilities/math'
import { WEAPON_IDS, type HitPart, type Loadout, type WeaponId } from '../weapons'
import type { Cmd, PackedPlayer } from '../simulation/player'

export const MODES = ['tdm', 'ffa', 'gun', 'snd', 'training'] as const
export type ModeId = (typeof MODES)[number]
export const MODE_INFO: Record<ModeId, { name: string; blurb: string; teams: boolean }> = {
  tdm: { name: 'Team Deathmatch', blurb: 'Two teams, respawns on, first to the score limit', teams: true },
  ffa: { name: 'Free For All', blurb: 'Everyone for themselves', teams: false },
  gun: { name: 'Gun Game', blurb: 'Kills hand you the next weapon. First through all seven wins', teams: false },
  snd: { name: 'Search and Destroy', blurb: 'One life per round. Plant the charge or stop it', teams: true },
  training: { name: 'Training', blurb: 'Shooting range with live accuracy', teams: false },
}

// ---- Client → server. Everything here is untrusted and validated. ----
const num = (lo: number, hi: number) => z.number().min(lo).max(hi)
const angle = num(-1e4, 1e4)
export const CmdTuple = z.tuple([z.number().int().min(0).max(2 ** 31), z.number().int().min(0).max(0x1fff), num(-1, 1), num(-1, 1), angle, num(-1.6, 1.6), z.number().int().min(0).max(2), num(0, 1e7)])
export const CmdBatch = z.array(CmdTuple).min(1).max(CMD_RATE / 2)
export const packCmd = (c: Cmd): z.infer<typeof CmdTuple> => [c.seq, c.b, c.mx, c.mz, c.yaw, c.pitch, c.slot, c.vt]
export const unpackCmd = ([seq, b, mx, mz, yaw, pitch, slot, vt]: z.infer<typeof CmdTuple>): Cmd => ({ seq, b, mx, mz, yaw, pitch, slot, vt })

const name = z.string().transform((s) => s.replace(/[^\p{L}\p{N} _.-]/gu, '').trim().slice(0, 16)).pipe(z.string().min(1))
export const LoadoutSchema = z.object({
  primary: z.enum(WEAPON_IDS as [WeaponId, ...WeaponId[]]),
  attach: z.partialRecord(z.enum(WEAPON_IDS as [WeaponId, ...WeaponId[]]), z.array(z.string().max(16)).max(6)),
  skin: z.number().int().min(0).max(15), uniform: z.number().int().min(0).max(15),
  // Pages from before costumes do not send one
  costume: z.number().int().min(0).max(15).default(0),
})
export const MatchSettingsSchema = z.object({
  mode: z.enum(['tdm', 'ffa', 'gun', 'snd']), map: z.enum(COMBAT_MAPS), maxPlayers: z.number().int().min(2).max(12),
  bots: z.number().int().min(0).max(11), botSkill: z.number().int().min(0).max(2),
  scoreLimit: z.number().int().min(1).max(100), minutes: z.number().int().min(2).max(30), friendlyFire: z.boolean(), open: z.boolean(),
})
export const JoinSchema = z.object({ v: z.literal(PROTOCOL_VERSION), name, loadout: LoadoutSchema, level: z.number().int().min(1).max(100).catch(1),
  /** Secret of this device for one match. Coming back with it gives the same seat and score. */
  key: z.string().regex(/^[0-9a-f]{32}$/).optional() })
export const CreateSchema = JoinSchema.extend({ settings: MatchSettingsSchema })
export interface MatchSettings { mode: ModeId; map: MapId; maxPlayers: number; bots: number; botSkill: number; scoreLimit: number; minutes: number; friendlyFire: boolean; open: boolean }
export const DEFAULT_SETTINGS: MatchSettings = { mode: 'tdm', map: 'industrial', maxPlayers: 8, bots: 4, botSkill: 1, scoreLimit: 30, minutes: 10, friendlyFire: false, open: true }

// ---- Server → client ----
export type Phase = 'countdown' | 'live' | 'roundEnd' | 'ended'
/** nid, name, team, bot, kills, deaths, assists, ping, uniform, skin, level, connected, costume */
export type RosterRow = [number, string, number, number, number, number, number, number, number, number, number, number, number]
/** nid, x, y, z, yaw, pitch, height, lean, vx, vz, flags, weapon index, attachment mask, action, action progress, hp (team-mates only, else -1), skin */
export type RemoteRow = number[]
export const RF = { ALIVE: 1, SPRINT: 2, GROUND: 4, LIGHT: 8, ADS: 16, MAGOUT: 32, BUSY: 64, SLIDE: 128 } as const

export interface BombState { state: 'none' | 'carried' | 'dropped' | 'planted'; carrier: number; x: number; y: number; z: number; left: number; site: number }
export interface ModeState { phase: Phase; left: number; score: [number, number]; round: number; attackers: number; bomb: BombState | null }
/** Hit point, normal, material index (-1 = body, -2 = training target). */
export type Impact = [number, number, number, number, number, number, number]
export type GameEvent =
  | { e: 'shot'; n: number; w: number; sup: number; o: [number, number, number]; h: Impact[] }
  | { e: 'hit'; part: HitPart; dmg: number; kill: number; x: number; y: number; z: number }
  | { e: 'hurt'; x: number; z: number; dmg: number }
  | { e: 'kill'; k: number; v: number; w: number; hs: number; a: number; dx: number; dz: number }
  | { e: 'spawn'; n: number }
  | { e: 'door'; i: number; o: number }
  | { e: 'glass'; i: number }
  | { e: 'light'; g: number; on: number }
  | { e: 'pickup'; i: number; n: number; back: number }
  | { e: 'throw'; id: number; n: number }
  | { e: 'boom'; x: number; y: number; z: number; big: number }
  | { e: 'bomb'; what: 'plant' | 'defuse' | 'drop' | 'take' | 'explode'; n: number }
  | { e: 'round'; win: number; why: string }
  | { e: 'phase'; p: Phase }
  | { e: 'reset' }
  | { e: 'target'; i: number; part: HitPart; d: number }
export interface WorldSync { doors: number[]; glass: number[]; lightsOff: number[]; pickups: number[] }
export interface MatchResult {
  winner: number; score: [number, number]; seconds: number; mode: ModeId; map: MapId
  /** nid, name, team, kills, deaths, assists, accuracy 0-1, score, headshots, damage */
  rows: [number, string, number, number, number, number, number, number, number, number][]
}
export interface Snapshot {
  t: number; ack: number; me: PackedPlayer | null
  p: RemoteRow[]
  g: [id: number, x: number, y: number, z: number][]
  ev: GameEvent[]
  m: ModeState
  /** Interaction progress 0-1 and seconds until respawn (-1 = not possible). */
  use: number; resp: number
  tgt?: number[]
  roster?: RosterRow[]
  world?: WorldSync
  result?: MatchResult
}
export interface Welcome { nid: number; settings: MatchSettings; code: string; t: number }

export interface LobbyEntry { roomId: string; code: string; host: string; mode: ModeId; map: MapId; players: number; bots: number; max: number }
export type { Cmd, Loadout, Vec3 }
