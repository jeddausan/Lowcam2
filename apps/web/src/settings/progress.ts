import type { MatchResult } from '@lowcam/shared'
import { COSTUMES, levelOf, profile, SKINS, UNIFORMS, type Profile } from './settings'

export const ACHIEVEMENTS: { id: string; name: string; text: string; got: (p: Profile, r: Row | null) => boolean }[] = [
  { id: 'first', name: 'On record', text: 'Finish a match', got: (p) => p.stats.matches >= 1 },
  { id: 'win', name: 'Debrief', text: 'Win a match', got: (p) => p.stats.wins >= 1 },
  { id: 'ten', name: 'Double digits', text: '10 kills in one match', got: (_, r) => (r?.kills ?? 0) >= 10 },
  { id: 'clean', name: 'No footage', text: 'Finish with 5 or more kills and no deaths', got: (_, r) => !!r && r.kills >= 5 && r.deaths === 0 },
  { id: 'steady', name: 'Steady hands', text: '40% accuracy with 5 or more kills', got: (_, r) => !!r && r.kills >= 5 && r.accuracy >= 0.4 },
  { id: 'heads', name: 'Eye level', text: '50 headshots in total', got: (p) => p.stats.headshots >= 50 },
  { id: 'help', name: 'Second camera', text: '25 assists in total', got: (p) => p.stats.assists >= 25 },
  { id: 'hundred', name: 'Regular', text: '100 kills in total', got: (p) => p.stats.kills >= 100 },
  { id: 'veteran', name: 'Archive', text: 'Finish 25 matches', got: (p) => p.stats.matches >= 25 },
]
interface Row { kills: number; deaths: number; assists: number; accuracy: number; score: number; headshots: number; damage: number }
export interface Reward { xp: number; from: number; to: number; unlocked: string[]; won: boolean | null }

/** Adds a finished match to the profile on this device. */
export const applyResult = (res: MatchResult, nid: number): Reward | null => {
  const raw = res.rows.find((r) => r[0] === nid)
  if (!raw) return null
  const [, , team, kills, deaths, assists, accuracy, score, headshots, damage] = raw
  const row: Row = { kills, deaths, assists, accuracy, score, headshots, damage }
  const won = res.winner === -1 ? null : res.winner === team
  const xp = Math.max(0, Math.round(score)) + Math.round((won ? 250 : won === null ? 120 : 60) * Math.min(1, res.seconds / 120)) + Math.min(200, Math.round(res.seconds / 3))
  const from = levelOf(profile.value.xp), unlocked: string[] = []
  profile.update((p) => {
    const s = p.stats
    s.matches++; s.kills += Math.max(0, kills); s.deaths += deaths; s.assists += assists; s.headshots += headshots; s.damage += damage; s.seconds += res.seconds
    if (won) s.wins++
    else if (won === false) s.losses++
    s.accuracySum += accuracy; s.accuracyN++
    s.bestKills = Math.max(s.bestKills, kills)
    p.xp += xp
    for (const a of ACHIEVEMENTS) if (!p.achievements.includes(a.id) && a.got(p, row)) { p.achievements.push(a.id); unlocked.push(a.name) }
  })
  const to = levelOf(profile.value.xp)
  for (const s of SKINS) if (s.level > from && s.level <= to) unlocked.push(`${s.name} finish`)
  for (const c of COSTUMES) if (c.level > from && c.level <= to) unlocked.push(`${c.name} costume`)
  for (const u of UNIFORMS) if (u.level > from && u.level <= to) unlocked.push(`${u.name} uniform`)
  return { xp, from, to, unlocked, won }
}
