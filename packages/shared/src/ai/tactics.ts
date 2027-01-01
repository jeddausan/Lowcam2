import type { BombState } from '../protocol'
import type { Match, MatchPlayer } from '../simulation/match'
import { dist, distXZ, type Vec3 } from '../utilities/math'
import { GRENADE } from '../weapons'

/** What a bot should do next, as the rules of the mode see it. */
export interface BotGoal {
  pos: Vec3; radius: number; use: boolean
  /** Stays on the spot and watches, instead of wandering around in the radius. */
  hold?: boolean
  /** Where trouble is expected from. */
  face?: Vec3 | undefined
  /** Does not sprint, so that the others get there first. */
  easy?: boolean
  /** Somebody is near enough to watch over the one who uses it. */
  covered?: boolean
}
interface Posts { at: Vec3[]; entry: Vec3[] }

/** Seconds a site is left alone with an attack. Leaving earlier would open the other one for a diversion. */
const ROTATE_AFTER = 14
const LETHAL = 15
/** Share of the rounds in which the attackers try a diversion. */
const SPLIT = 0.4

/** Team plan for two bomb sites. Uses only what the bots of that team could know. */
export class SiteTactics {
  private readonly posts: Posts[] = []
  /** When an attack on a site became known to the defenders. */
  private alarm = [Infinity, Infinity]
  /** The bot that takes care of the charge. Changes only when somebody is clearly closer, so two do not swap places. */
  private runner = 0
  /** The attackers split up: some make noise at one site while the charge goes to the other. */
  private split = Math.random() < SPLIT
  constructor(private readonly m: Match) {}
  reset() { this.alarm = [Infinity, Infinity]; this.runner = 0; this.split = Math.random() < SPLIT }

  private team(team: number) { return [...this.m.players.values()].filter((p) => p.team === team) }
  private alive(team: number) { return this.team(team).filter((p) => p.ps.alive) }
  nearest(pos: Vec3) { const s = this.m.map.sites; return distXZ(s[0]!, pos) <= distXZ(s[1]!, pos) ? 0 : 1 }
  onDown(v: MatchPlayer, attackers: number) {
    if (v.team === attackers) return
    const s = this.nearest(v.ps)
    if (distXZ(this.m.map.sites[s]!, v.ps) < 25) this.alarm[s] = Math.min(this.alarm[s]!, this.m.time)
  }

  /** Places around a site that see it, well apart, and the ways in. */
  private postsOf(i: number): Posts {
    const have = this.posts[i]
    if (have) return have
    const { nav, phys, map } = this.m, s = map.sites[i]!, at: Vec3[] = [], eye = { x: s.x, y: s.y + 1.1, z: s.z }
    for (const apart of [5, 3, 1.5]) for (let n = 0; n < 40 && at.length < 6; n++) {
      const c = nav?.around(s, 9)
      if (!c || distXZ(c, s) < 2 || this.nearest(c) !== i || Math.abs(c.y - s.y) > 3 || at.some((a) => distXZ(a, c) < apart)) continue
      if (phys.los({ x: c.x, y: c.y + 1.2, z: c.z }, eye)) at.push(c)
    }
    if (!at.length) at.push(s)
    // Every way in: the last stretch of the walk from each spawn and from the other site
    const entry: Vec3[] = []
    for (const from of [...map.spawns, map.sites[1 - i]!]) {
      const p = nav?.path(from, s)
      const e = p?.findLast((q) => distXZ(q, s) > 9)
      if (e && !entry.some((o) => distXZ(o, e) < 5)) entry.push(e)
    }
    return (this.posts[i] = { at, entry })
  }
  /** One post each. The team spreads out and watches different ways in. */
  private guard(site: number, n: number): BotGoal {
    const { at, entry } = this.postsOf(site)
    return { pos: at[n % at.length]!, radius: 1.3, use: false, hold: true, face: entry.length ? entry[n % entry.length] : undefined }
  }
  private covered(p: MatchPlayer, mates: MatchPlayer[]) { return mates.some((o) => o !== p && distXZ(o.ps, p.ps) < 14) }
  private closest(pos: Vec3, list: MatchPlayer[]) {
    const bots = list.filter((p) => p.bot).sort((a, b) => dist(a.ps, pos) - dist(b.ps, pos)), now = bots.find((b) => b.nid === this.runner)
    if (!now || dist(bots[0]!.ps, pos) + 4 < dist(now.ps, pos)) this.runner = bots[0]?.nid ?? 0
    return this.runner
  }
  /** Out of reach of a charge that nobody can stop any more. */
  private getAway(p: MatchPlayer, from: Vec3): BotGoal {
    const safe = this.m.map.spawns.filter((s) => distXZ(s, from) > LETHAL + 5).sort((a, b) => distXZ(a, p.ps) - distXZ(b, p.ps))[0]
    return { pos: safe ?? p.ps, radius: 4, use: false }
  }

  attack(p: MatchPlayer, bomb: BombState, site: number): BotGoal {
    const mates = this.alive(p.team), n = mates.indexOf(p), s = this.m.map.sites[site]!
    if (bomb.state === 'planted') {
      if (bomb.left < 6 && distXZ(p.ps, bomb) < LETHAL + 3) return this.getAway(p, bomb)
      return this.guard(bomb.site < 0 ? site : bomb.site, n)
    }
    if (bomb.state === 'dropped') {
      if (this.closest(bomb, mates) === p.nid) return { pos: bomb, radius: 0.4, use: false }
      return { pos: bomb, radius: 7, use: false, hold: true, face: s }
    }
    if (bomb.carrier === p.nid) return { pos: s, radius: 0.8, use: true, covered: this.covered(p, mates), easy: mates.length > 1 && distXZ(p.ps, s) > 10 }
    const car = this.m.players.get(bomb.carrier)
    // A person decides where to go: the bots stay close and secure the site they walk up to
    if (car && !car.bot) { const near = this.nearest(car.ps); return distXZ(car.ps, this.m.map.sites[near]!) < 16 ? this.guard(near, n) : { pos: car.ps, radius: 5, use: false, face: this.m.map.sites[near]! } }
    // Two go along with the charge, the rest keeps the other site busy until the charge is down
    if (this.split && car) {
      const near = mates.filter((o) => o !== car).sort((a, b) => a.nid - b.nid).indexOf(p)
      if (near >= Math.ceil((mates.length - 1) / 2)) return this.guard(1 - site, n)
    }
    return this.guard(site, n)
  }

  defend(p: MatchPlayer, bomb: BombState, defuse: number): BotGoal {
    const mates = this.alive(p.team), all = this.team(p.team), n = all.indexOf(p)
    if (bomb.state === 'planted') {
      const need = defuse * (1 - p.useProgress) + Math.max(0, distXZ(p.ps, bomb) - 1) / 5
      if (bomb.left < need) return distXZ(p.ps, bomb) < LETHAL + 3 ? this.getAway(p, bomb) : { pos: p.ps, radius: 4, use: false, hold: true, face: bomb }
      // One works on the charge, the others keep watch. With little time left everybody goes for it
      if (this.closest(bomb, mates) === p.nid || bomb.left < need + 6) return { pos: bomb, radius: 0.9, use: true, covered: this.covered(p, mates) }
      return this.guard(bomb.site < 0 ? this.nearest(bomb) : bomb.site, mates.indexOf(p))
    }
    const own = n % 2, other = 1 - own
    // Help the other site, but leave one behind
    const stays = mates.filter((q) => all.indexOf(q) % 2 === own)[0] === p && mates.length > 2
    const go = this.m.time > this.alarm[other]! + ROTATE_AFTER && !stays && this.m.time < this.alarm[other]! + 30
    return this.guard(go ? other : own, n >> 1)
  }
}

/** Upward angle that lands a grenade `d` metres away and `dy` higher, or null if it is out of reach. */
export const lobAngle = (d: number, dy: number): number | null => {
  for (let a = -0.25; a < 1; a += 0.05) {
    // The hand adds a little height to the throw, see the weapon step
    const up = a + 0.14, vx = GRENADE.speed * Math.cos(up), vy = GRENADE.speed * Math.sin(up) + 1, t = d / vx
    if (t < GRENADE.fuse && 1.5 + vy * t - 7 * t * t >= dy) return a
  }
  return null
}
