import type { SpawnDef } from '../maps/types'
import type { BombState, ModeState, Phase } from '../protocol'
import { dist, distXZ } from '../utilities/math'
import { SiteTactics, type BotGoal } from '../ai/tactics'
import { resolveWeapon, type WeaponId } from '../weapons'
import { WPN_BOMB, type Match, type MatchPlayer } from './match'

export type { BotGoal }

/** Scoring, spawning and win conditions of one mode. */
export abstract class Rules {
  abstract readonly teams: boolean
  readonly respawnDelay: number | null = 4
  phase: Phase = 'countdown'
  left = 5
  score: [number, number] = [0, 0]
  constructor(protected readonly match: Match) {}

  setPhase(p: Phase, left: number) {
    this.phase = p
    this.left = left
    for (const q of this.match.players.values()) q.ps.frozen = p === 'countdown'
    this.match.emit({ e: 'phase', p })
  }
  tick(dt: number) {
    if (this.phase === 'ended') return
    this.left -= dt
    if (this.phase === 'countdown' && this.left <= 0) this.setPhase('live', this.liveSeconds())
    else if (this.phase === 'live') this.live(dt)
    else if (this.phase === 'roundEnd' && this.left <= 0) this.afterRound()
  }
  protected liveSeconds() { return this.match.settings.minutes * 60 }
  protected abstract live(dt: number): void
  protected afterRound() {}
  protected end(winner: number) { this.setPhase('ended', 0); this.match.finish(winner) }

  onJoin(p: MatchPlayer) { this.match.spawn(p) }
  onGone(_p: MatchPlayer) {}
  onKill(_v: MatchPlayer, _by: MatchPlayer | null) {}
  canSpawn(_p: MatchPlayer) { return this.phase === 'live' || this.phase === 'countdown' }
  spawnPoints(p: MatchPlayer): SpawnDef[] {
    const all = this.match.map.spawns
    const own = all.filter((s) => s.team === p.team)
    return own.length ? own : all
  }
  /** True if the use key belongs to a timed objective right now. */
  wantsUse(_p: MatchPlayer) { return false }
  botGoal(_p: MatchPlayer): BotGoal | null { return null }
  /** The only weapon this player may carry, in modes that hand them out. */
  weaponFor(_p: MatchPlayer): WeaponId | null { return null }
  state(_viewer: MatchPlayer): ModeState { return { phase: this.phase, left: Math.max(0, this.left), score: this.score, round: 0, attackers: -1, bomb: null } }
}

class TeamDeathmatch extends Rules {
  readonly teams = true
  override onKill(v: MatchPlayer, by: MatchPlayer | null) {
    const t = by && by !== v && this.match.enemies(by, v) ? by.team : 1 - v.team
    this.score[t as 0 | 1]++
  }
  override spawnPoints(p: MatchPlayer) {
    // Neutral points join in once the match runs, which keeps a team from being locked in its yard.
    const own = super.spawnPoints(p)
    return this.phase === 'live' ? [...own, ...this.match.map.spawns.filter((s) => s.team === -1)] : own
  }
  protected live() {
    const [a, b] = this.score, lim = this.match.settings.scoreLimit
    if (a >= lim || b >= lim || this.left <= 0) this.end(a === b ? -1 : a > b ? 0 : 1)
  }
}

class FreeForAll extends Rules {
  readonly teams = false
  override readonly respawnDelay = 3
  protected get goal() { return this.match.settings.scoreLimit }
  protected live() {
    const top = [...this.match.players.values()].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths)
    this.score = [top[0]?.kills ?? 0, top[1]?.kills ?? 0]
    if (this.score[0] >= this.goal || this.left <= 0) this.end(top[0] && (this.score[0] > this.score[1] || top[0].deaths < (top[1]?.deaths ?? 0)) ? top[0].nid : -1)
  }
}

/** Weapons in the order they are handed out. The sidearm comes last: the win has to be earned. */
export const GUN_LADDER: readonly WeaponId[] = ['wasp', 'mr7', 'mauler', 'kd12', 'warden', 'longbow', 'c17']
/** How far somebody has come. Equals the length of the ladder for the winner. */
export const gunStep = (kills: number, per: number) => Math.min(GUN_LADDER.length, Math.floor(Math.max(0, kills) / per))
class GunGame extends FreeForAll {
  private get per() { return Math.max(1, Math.min(this.match.settings.scoreLimit, 5)) }
  private readonly step = new Map<number, number>()
  override weaponFor(p: MatchPlayer) { return GUN_LADDER[Math.min(gunStep(p.kills, this.per), GUN_LADDER.length - 1)]! }
  override onGone(p: MatchPlayer) { this.step.delete(p.nid) }
  override onKill(_v: MatchPlayer, by: MatchPlayer | null) {
    if (!by) return
    const s = gunStep(by.kills, this.per)
    if (s === (this.step.get(by.nid) ?? 0)) return
    this.step.set(by.nid, s)
    if (by.ps.alive && s < GUN_LADDER.length) this.match.equip(by)
  }
  protected override get goal() { return GUN_LADDER.length * this.per }
  protected override live() {
    // There is no second weapon to fall back on, so nobody runs dry
    for (const p of this.match.players.values()) { const s = p.ps.slots[0], w = resolveWeapon(s.id, s.attach); if (s.reserve < w.mag) s.reserve = w.reserve }
    super.live()
  }
}

export const PLANT_TIME = 3.5, DEFUSE_TIME = 5, FUSE = 40, ROUND_TIME = 120
class SearchAndDestroy extends Rules {
  readonly teams = true
  override readonly respawnDelay = null
  private round = 1
  private attackers = 0
  private bomb: BombState = { state: 'none', carrier: 0, x: 0, y: 0, z: 0, left: 0, site: -1 }
  private planter = 0
  private botSite = Math.floor(Math.random() * 2)
  override left = 6
  private readonly tactics = new SiteTactics(this.match)

  private get toWin() { return Math.max(1, Math.min(this.match.settings.scoreLimit, 9)) }
  private alive(team: number) { return [...this.match.players.values()].filter((p) => p.team === team && p.ps.alive) }
  override canSpawn() { return false }
  override onJoin(p: MatchPlayer) {
    if (this.phase === 'countdown') {
      this.match.spawn(p)
      if (this.bomb.state === 'none' && p.team === this.attackers) this.give(p)
    }
  }
  private give(p: MatchPlayer) { this.bomb = { state: 'carried', carrier: p.nid, x: p.ps.x, y: p.ps.y, z: p.ps.z, left: 0, site: -1 } }
  override spawnPoints(p: MatchPlayer) {
    const side = p.team === this.attackers ? 0 : 1
    return this.match.map.spawns.filter((s) => s.team === side)
  }
  private drop(p: MatchPlayer) {
    if (this.bomb.state !== 'carried' || this.bomb.carrier !== p.nid) return
    this.bomb = { ...this.bomb, state: 'dropped', carrier: 0, x: p.ps.x, y: p.ps.y, z: p.ps.z }
    this.match.emit({ e: 'bomb', what: 'drop', n: p.nid })
  }
  override onKill(v: MatchPlayer) { this.drop(v); this.tactics.onDown(v, this.attackers) }
  override onGone(p: MatchPlayer) { this.drop(p) }
  protected override liveSeconds() { return ROUND_TIME }

  private siteOf(p: MatchPlayer) { return this.match.map.sites.findIndex((s) => distXZ(s, p.ps) < s.r && Math.abs(s.y - p.ps.y) < 1.6) }
  override wantsUse(p: MatchPlayer) {
    if (this.phase !== 'live') return false
    if (this.bomb.state === 'carried') return this.bomb.carrier === p.nid && this.siteOf(p) >= 0
    return this.bomb.state === 'planted' && p.team !== this.attackers && dist(p.ps, this.bomb) < 1.8
  }
  private endRound(team: number, why: string) {
    this.score[team as 0 | 1]++
    this.match.emit({ e: 'round', win: team, why })
    this.setPhase('roundEnd', 5)
  }
  protected live(dt: number) {
    const b = this.bomb, defenders = 1 - this.attackers
    const car = this.match.players.get(b.carrier)
    if (b.state === 'carried' && car) { b.x = car.ps.x; b.y = car.ps.y; b.z = car.ps.z }
    if (b.state === 'dropped') for (const p of this.alive(this.attackers)) if (distXZ(p.ps, b) < 1 && Math.abs(p.ps.y - b.y) < 1.5) {
      this.give(p)
      this.match.emit({ e: 'bomb', what: 'take', n: p.nid })
      break
    }
    for (const p of this.match.players.values()) {
      const still = Math.hypot(p.ps.vx, p.ps.vz) < 0.6
      if (!p.using || !p.ps.alive || !still || !this.wantsUse(p)) { p.useProgress = 0; continue }
      const planting = this.bomb.state === 'carried'
      p.useProgress += dt / (planting ? PLANT_TIME : DEFUSE_TIME)
      if (p.useProgress < 1) continue
      p.useProgress = 0
      p.score += 150
      if (planting) {
        this.bomb = { state: 'planted', carrier: 0, x: p.ps.x, y: p.ps.y, z: p.ps.z, left: FUSE, site: this.siteOf(p) }
        this.planter = p.nid
        this.match.emit({ e: 'bomb', what: 'plant', n: p.nid })
      } else {
        this.match.emit({ e: 'bomb', what: 'defuse', n: p.nid })
        this.bomb.state = 'none'
        return this.endRound(defenders, 'Charge defused')
      }
    }
    if (this.bomb.state === 'planted') {
      this.bomb.left -= dt
      if (this.bomb.left <= 0) {
        this.match.emit({ e: 'bomb', what: 'explode', n: this.planter })
        this.match.explode(this.bomb, 16, 260, null, WPN_BOMB, 1)
        this.bomb.state = 'none'
        return this.endRound(this.attackers, 'Charge detonated')
      }
      if (!this.alive(defenders).length) return this.endRound(this.attackers, 'Defenders eliminated')
      return
    }
    const atk = this.alive(this.attackers).length, def = this.alive(defenders).length
    if (!def && this.has(defenders)) return this.endRound(this.attackers, 'Defenders eliminated')
    if (!atk && this.has(this.attackers)) return this.endRound(defenders, 'Attackers eliminated')
    if (this.left <= 0) this.endRound(defenders, 'Time ran out')
  }
  private has(team: number) { return [...this.match.players.values()].some((p) => p.team === team) }
  protected override afterRound() {
    if (Math.max(...this.score) >= this.toWin) return this.end(this.score[0] > this.score[1] ? 0 : 1)
    this.round++
    if (this.round === this.toWin) this.attackers = 1 - this.attackers
    this.botSite = Math.floor(Math.random() * 2)
    this.bomb = { state: 'none', carrier: 0, x: 0, y: 0, z: 0, left: 0, site: -1 }
    this.tactics.reset()
    this.phase = 'countdown'
    this.match.resetWorld()
    this.setPhase('countdown', 5)
    const at = this.alive(this.attackers)
    if (at.length) this.give(at[Math.floor(Math.random() * at.length)]!)
  }
  override botGoal(p: MatchPlayer): BotGoal | null {
    if (this.phase === 'roundEnd') return null
    return p.team === this.attackers ? this.tactics.attack(p, this.bomb, this.botSite) : this.tactics.defend(p, this.bomb, DEFUSE_TIME)
  }
  override state(v: MatchPlayer): ModeState {
    // Defenders are not told where an unplanted charge is.
    const show = v.team === this.attackers || this.bomb.state === 'planted'
    return { ...super.state(v), round: this.round, attackers: this.attackers, bomb: show ? { ...this.bomb } : { ...this.bomb, carrier: 0, x: 0, y: 0, z: 0 } }
  }
}

const PRACTICE_BACK = 6
class Training extends Rules {
  readonly teams = false
  override readonly respawnDelay = 1
  override left = 0.5
  private readonly at = { x: 0, y: 0, z: 0 }
  /** Time until a planted practice charge is handed back. It never explodes. */
  private back = 0
  private atSite(p: MatchPlayer) { return this.match.map.sites.some((s) => distXZ(s, p.ps) < s.r && Math.abs(s.y - p.ps.y) < 1.6) }
  override wantsUse(p: MatchPlayer) { return this.phase === 'live' && this.back <= 0 && this.atSite(p) }
  protected live(dt: number) {
    this.left = 0
    this.back -= dt
    for (const p of this.match.players.values()) {
      if (!p.using || !p.ps.alive || Math.hypot(p.ps.vx, p.ps.vz) >= 0.6 || !this.wantsUse(p)) { p.useProgress = 0; continue }
      p.useProgress += dt / PLANT_TIME
      if (p.useProgress < 1) continue
      p.useProgress = 0
      this.back = PRACTICE_BACK
      Object.assign(this.at, { x: p.ps.x, y: p.ps.y, z: p.ps.z })
      this.match.emit({ e: 'bomb', what: 'plant', n: p.nid })
    }
  }
  /** Everybody here carries a charge of their own. */
  override state(v: MatchPlayer): ModeState {
    const planted = this.back > 0
    return { ...super.state(v), attackers: v.team, bomb: { state: planted ? 'planted' : 'carried', carrier: planted ? 0 : v.nid, ...this.at, left: Math.max(0, planted ? 30 : 0), site: planted ? 0 : -1 } }
  }
}

export const createRules = (m: Match): Rules => new { tdm: TeamDeathmatch, ffa: FreeForAll, gun: GunGame, snd: SearchAndDestroy, training: Training }[m.settings.mode](m)
