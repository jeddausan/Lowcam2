import { Btn, CMD_DT, CMD_RATE, MAX_HP, RECOVERY, MAX_REWIND, TICK_DT, TICK_RATE, USE_RANGE } from '../constants'
import { BotBrain, BOT_NAMES } from '../ai/bot'
import { loadMap, type MapDef } from '../maps'
import { clamp, dirFromAngles, dist, distXZ, lerp, lerpAngle, type Vec3 } from '../utilities/math'
import { attachMask, damageAt, DEFAULT_LOADOUT, GRENADE, PRIMARIES, resolveWeapon, sanitizeAttachments, WEAPON_IDS, type HitPart, type Loadout, type WeaponId } from '../weapons'
import { MAT_IDS } from '../world/materials'
import { Nav } from '../world/nav'
import { PhysicsWorld } from '../world/physics'
import { rayHitPlayer, type Pose } from './hitbox'
import { eyeHeight, eyePos, makePlayerState, makeSlot, packPlayer, stepPlayer, type Cmd, type PlayerState, type ShotRequest, type StepSink } from './player'
import { createRules, type Rules } from './modes'
import { rayHitTarget, TARGET_DOWN, targetUp } from './targets'
import { RF, type GameEvent, type Impact, type MatchResult, type MatchSettings, type RemoteRow, type RosterRow, type Snapshot } from '../protocol'

/** A dropped player stands in the match this long before leaving it until the connection is back. */
export const AWAY_SECONDS = 4
export const WPN_GRENADE = 100, WPN_BOMB = 101, WPN_FALL = 102

interface PoseAt extends Pose { t: number }
export interface MatchPlayer {
  nid: number; name: string; team: number; bot: BotBrain | null; ps: PlayerState
  loadout: Loadout; level: number; connected: boolean; ping: number
  /** Seconds since the connection dropped. */
  away: number
  kills: number; deaths: number; assists: number; shots: number; hits: number; headshots: number; damage: number; score: number
  queue: Cmd[]; budget: number; idle: number; ack: number; history: PoseAt[]
  respawnAt: number; protectedUntil: number; hurtAt: number; hurtBy: Map<number, number>
  /** Holding the use key, and progress 0-1 of a timed interaction. */
  using: boolean; useProgress: number
  events: GameEvent[]; needWorld: boolean; relevant: Map<number, number>
}
interface Grenade { id: number; owner: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; left: number }
export interface Noise { x: number; y: number; z: number; r: number; team: number; nid: number; t: number }

const r2 = (v: number) => Math.round(v * 100) / 100
const r3 = (v: number) => Math.round(v * 1000) / 1000

/** The authoritative game. Runs on the host for network play and in the browser for offline play. */
export class Match {
  readonly map: MapDef
  readonly phys: PhysicsWorld
  readonly nav: Nav | null
  readonly players = new Map<number, MatchPlayer>()
  readonly rules: Rules
  readonly noises: Noise[] = []
  readonly lightsOff = new Set<number>()
  readonly pickupBack: number[]
  time = 0
  result: MatchResult | null = null
  private grenades: Grenade[] = []
  private targetDown: number[]
  private broadcast: GameEvent[] = []
  private rosterDirty = true
  private rosterRows: RosterRow[] | null = null
  private nextNid = 1
  private nextId = 1
  private tickNo = 0

  constructor(readonly settings: MatchSettings) {
    this.map = loadMap(settings.map)
    this.phys = new PhysicsWorld(this.map)
    this.nav = settings.mode === 'training' ? null : new Nav(this.map)
    this.pickupBack = this.map.pickups.map(() => 0)
    this.targetDown = this.map.targets.map(() => 0)
    this.rules = createRules(this)
    for (let i = 0; i < settings.bots; i++) this.addBot()
  }

  // ---- Roster ---------------------------------------------------------------------------------
  addPlayer(o: { name: string; loadout?: Loadout; team?: number; level?: number }, brain: BotBrain | null = null): MatchPlayer {
    if (!brain) while (this.players.size >= this.settings.maxPlayers && this.dropBot());
    const nid = this.nextNid++
    const loadout = o.loadout ?? DEFAULT_LOADOUT
    const p: MatchPlayer = {
      nid, name: o.name, team: this.rules.teams ? (o.team ?? this.smallerTeam()) : nid, bot: brain, ps: this.freshState(loadout), loadout, level: o.level ?? 1, connected: true, ping: 0, away: 0,
      kills: 0, deaths: 0, assists: 0, shots: 0, hits: 0, headshots: 0, damage: 0, score: 0, queue: [], budget: 0, idle: 0, ack: 0, history: [],
      respawnAt: 0, protectedUntil: 0, hurtAt: 0, hurtBy: new Map(), using: false, useProgress: 0, events: [], needWorld: true, relevant: new Map(),
    }
    this.players.set(nid, p)
    this.rosterDirty = true
    p.ps.alive = false
    p.respawnAt = Infinity
    this.rules.onJoin(p)
    return p
  }
  removePlayer(nid: number) {
    const p = this.players.get(nid)
    if (!p) return
    this.rules.onGone(p)
    this.players.delete(nid)
    this.rosterDirty = true
  }
  /** The connection is down. The seat and the score are kept; after a moment the body is taken out of the fight. */
  lostTouch(nid: number) { const p = this.players.get(nid); if (p) { p.connected = false; this.rosterDirty = true } }
  /** Back again, maybe with a reloaded page that counts its commands from the start. */
  inTouch(nid: number) {
    const p = this.players.get(nid)
    if (!p) return
    Object.assign(p, { connected: true, away: 0, ack: 0, queue: [], needWorld: true })
    this.rosterDirty = true
  }
  private stepAway(p: MatchPlayer) {
    p.away += TICK_DT
    if (p.away < AWAY_SECONDS || !p.ps.alive) return
    this.rules.onGone(p)
    p.ps.alive = false
    p.ps.vx = p.ps.vy = p.ps.vz = 0
    p.useProgress = 0
    p.respawnAt = this.rules.respawnDelay === null ? Infinity : this.time
  }
  private addBot() {
    const used = new Set([...this.players.values()].map((p) => p.name))
    const free = BOT_NAMES.filter((n) => !used.has(n))
    const primary = PRIMARIES[Math.floor(Math.random() * PRIMARIES.length)]!
    const optic = primary === 'longbow' || primary === 'warden' ? 'scope4' : 'reddot'
    const loadout: Loadout = { primary, attach: { [primary]: sanitizeAttachments(primary, [optic, Math.random() < 0.3 ? 'suppressor' : 'flashlight']) }, skin: Math.floor(Math.random() * 4), uniform: 0, costume: Math.floor(Math.random() * 6) }
    const p = this.addPlayer({ name: free[Math.floor(Math.random() * free.length)] ?? 'Bot', loadout, level: 1 + Math.floor(Math.random() * 20) }, new BotBrain(this.settings.botSkill))
    p.bot!.attach(this, p)
  }
  private dropBot(): boolean {
    const bots = [...this.players.values()].filter((p) => p.bot)
    if (!bots.length) return false
    const count = (t: number) => [...this.players.values()].filter((p) => p.team === t).length
    bots.sort((a, b) => count(b.team) - count(a.team))
    this.removePlayer(bots[0]!.nid)
    return true
  }
  private smallerTeam() {
    let d = 0
    for (const p of this.players.values()) d += p.team === 0 ? 1 : -1
    return d > 0 ? 1 : 0
  }
  setLoadout(nid: number, l: Loadout) {
    const p = this.players.get(nid)
    if (!p) return
    p.loadout = l
    // On the range the new weapon is handed over at once; in a match it comes with the next life.
    if (this.settings.mode === 'training' && p.ps.alive) this.equip(p)
    this.rosterDirty = true
  }
  private slotsFor(l: Loadout, only: WeaponId | null) {
    // Twice the same weapon: there is nothing to switch to
    if (only) { const a = sanitizeAttachments(only, l.attach[only] ?? DEFAULT_LOADOUT.attach[only] ?? ['reddot']); return [makeSlot(only, a), makeSlot(only, a)] as const }
    return [makeSlot(l.primary, sanitizeAttachments(l.primary, l.attach[l.primary])), makeSlot('c17', sanitizeAttachments('c17', l.attach.c17))] as const
  }
  private freshState(l: Loadout, only: WeaponId | null = null) {
    const [a, b] = this.slotsFor(l, only), s = makePlayerState(a, b)
    if (only) s.nades = 0
    return s
  }
  equip(p: MatchPlayer) {
    const f = this.freshState(p.loadout, this.rules.weaponFor(p))
    Object.assign(p.ps, { slots: f.slots, cur: 0, next: 0, act: f.act, actT: f.actT, actDur: f.actDur, magOut: false, cd: 0, nades: f.nades })
  }

  // ---- Input ----------------------------------------------------------------------------------
  input(nid: number, cmds: Cmd[]) {
    const p = this.players.get(nid)
    if (!p || p.bot) return
    let last = p.queue.at(-1)?.seq ?? p.ack
    for (const c of cmds) if (c.seq > last) { p.queue.push(c); last = c.seq }
    if (p.queue.length > CMD_RATE / 2) p.queue.splice(0, p.queue.length - CMD_RATE / 2)
  }

  // ---- Main loop ------------------------------------------------------------------------------
  tick() {
    this.time += TICK_DT
    this.tickNo++
    while (this.noises.length && this.noises[0]!.t < this.time - 1) this.noises.shift()

    for (const p of this.players.values()) {
      if (!p.connected) this.stepAway(p)
      if (p.bot) this.run(p, p.bot.update(TICK_DT), TICK_DT)
      else {
        // Commands are paid for with real time, so sending more of them does not make anyone faster.
        p.budget = Math.min(p.budget + CMD_RATE * TICK_DT, CMD_RATE * 0.25)
        let n = Math.min(p.queue.length, Math.floor(p.budget + 1e-6))
        p.idle = p.queue.length ? 0 : p.idle + 1
        p.budget -= n
        for (; n > 0; n--) {
          const c = p.queue.shift()!
          p.ack = c.seq
          this.run(p, c, CMD_DT)
        }
        // A silent client still obeys gravity.
        if (p.idle > TICK_RATE / 4) this.run(p, { seq: 0, b: p.ps.prev & (Btn.CROUCH | Btn.PRONE), mx: 0, mz: 0, yaw: p.ps.yaw, pitch: p.ps.pitch, slot: 0, vt: this.time }, TICK_DT)
      }
      if (p.ps.alive) {
        p.history.push({ t: this.time, x: p.ps.x, y: p.ps.y, z: p.ps.z, yaw: p.ps.yaw, h: p.ps.h, lean: p.ps.lean })
        if (p.history.length > TICK_RATE) p.history.shift()
        if (p.ps.hp < RECOVERY.upTo && this.rules.respawnDelay !== null && this.time - p.hurtAt > RECOVERY.after) p.ps.hp = Math.min(RECOVERY.upTo, p.ps.hp + RECOVERY.perSecond * TICK_DT)
        if (p.ps.y < -12) this.damage(p, null, 999, 'torso', WPN_FALL, p.ps)
      } else if (p.connected && this.time >= p.respawnAt && this.rules.canSpawn(p)) this.spawn(p)
    }
    this.stepGrenades()
    this.stepPickups()
    this.targetDown.forEach((t, i) => { if (t && t < this.time) this.targetDown[i] = 0 })
    this.rules.tick(TICK_DT)
    if (this.tickNo % 3 === 0) this.updateRelevance()
    if (this.tickNo % TICK_RATE === 0) this.rosterDirty = true
    if (this.rosterDirty && (this.tickNo % 5 === 0 || this.result)) {
      this.rosterDirty = false
      this.rosterRows = this.roster()
    }
  }
  /** Call after every client has taken its snapshot. */
  endTick() {
    this.broadcast = []
    this.rosterRows = null
    for (const p of this.players.values()) p.events = []
  }

  private run(p: MatchPlayer, c: Cmd, dt: number) {
    const pressedUse = !!(c.b & Btn.USE) && !(p.ps.prev & Btn.USE)
    p.using = p.ps.alive && !!(c.b & Btn.USE)
    stepPlayer(p.ps, c, dt, this.phys, this.sinkFor(p))
    if (pressedUse && p.ps.alive) this.use(p)
    const sp = Math.hypot(p.ps.vx, p.ps.vz)
    if (p.ps.alive && p.ps.grounded && sp > 3.6 && Math.floor(p.ps.bob / 2) !== Math.floor((p.ps.bob - sp * dt) / 2)) this.noise(p, sp > 5 ? 15 : 9)
  }
  private readonly sinks = new WeakMap<MatchPlayer, StepSink>()
  private sinkFor(p: MatchPlayer): StepSink {
    let s = this.sinks.get(p)
    if (!s) {
      s = {
        fire: (r) => this.fire(p, r),
        throw: (o, d) => {
          const id = this.nextId++
          this.grenades.push({ id, owner: p.nid, x: o.x + d.x * 0.3, y: o.y + d.y * 0.3, z: o.z + d.z * 0.3, vx: d.x * GRENADE.speed + p.ps.vx * 0.5, vy: d.y * GRENADE.speed + 1, vz: d.z * GRENADE.speed + p.ps.vz * 0.5, left: GRENADE.fuse })
          this.emit({ e: 'throw', id, n: p.nid })
        },
        land: (v) => { if (v > 9.5) this.damage(p, null, (v - 9.5) * 11, 'legs', WPN_FALL, p.ps); this.noise(p, 10) },
      }
      this.sinks.set(p, s)
    }
    return s
  }
  emit(ev: GameEvent, to?: MatchPlayer) { (to ? to.events : this.broadcast).push(ev) }
  noise(p: MatchPlayer, r: number) { this.noises.push({ x: p.ps.x, y: p.ps.y + 1, z: p.ps.z, r, team: p.team, nid: p.nid, t: this.time }) }
  enemies(a: MatchPlayer, b: MatchPlayer) { return a !== b && a.team !== b.team }

  // ---- Combat ---------------------------------------------------------------------------------
  /** Where a player was at server time `t`, from the server's own records. */
  poseAt(p: MatchPlayer, t: number): Pose {
    const h = p.history
    if (!h.length) return p.ps
    for (let i = h.length - 1; i > 0; i--) {
      const a = h[i - 1]!, b = h[i]!
      if (t >= a.t) {
        const k = clamp((t - a.t) / (b.t - a.t), 0, 1)
        return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), z: lerp(a.z, b.z, k), yaw: lerpAngle(a.yaw, b.yaw, k), h: lerp(a.h, b.h, k), lean: lerp(a.lean, b.lean, k) }
      }
    }
    return h[0]!
  }
  private fire(p: MatchPlayer, s: ShotRequest) {
    if (this.rules.phase !== 'live') return
    p.protectedUntil = 0
    p.shots++
    const vt = p.bot ? this.time : clamp(s.vt, this.time - MAX_REWIND, this.time)
    const others = [...this.players.values()].filter((o) => o !== p && o.ps.alive).map((o) => ({ o, pose: this.poseAt(o, vt) }))
    const impacts: Impact[] = []
    const totals = new Map<MatchPlayer, { dmg: number; part: HitPart; at: Vec3 }>()
    const cone = (s.spread * Math.PI) / 180
    let anyHit = false
    for (let i = 0; i < s.weapon.pellets; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * cone
      const dir = dirFromAngles(s.yaw + Math.cos(a) * r, clamp(s.pitch + Math.sin(a) * r, -1.57, 1.57))
      let from = s.origin, travelled = 0
      for (let pass = 0; pass < 5; pass++) {
        const wall = this.phys.ray(from, dir, s.weapon.maxRange * 1.5 - travelled)
        let best = wall?.t ?? Infinity
        let hit: { o: MatchPlayer; part: HitPart } | null = null
        for (const { o, pose } of others) {
          const h = rayHitPlayer(from, dir, pose)
          if (h && h.t < best) { best = h.t; hit = { o, part: h.part } }
        }
        let tgt = -1, tpart = 'torso' as HitPart
        this.map.targets.forEach((d, k) => {
          if (this.targetDown[k] || !targetUp(d, this.time)) return
          const h = rayHitTarget(from, dir, d, vt)
          if (h && h.t < best) { best = h.t; tgt = k; tpart = h.part; hit = null }
        })
        if (best === Infinity) {
          const f = 90
          impacts.push([r2(from.x + dir.x * f), r2(from.y + dir.y * f), r2(from.z + dir.z * f), 0, 0, 0, -3])
          break
        }
        const at = { x: from.x + dir.x * best, y: from.y + dir.y * best, z: from.z + dir.z * best }
        const d = travelled + best
        if (hit) {
          const h = hit as { o: MatchPlayer; part: HitPart }
          impacts.push([r2(at.x), r2(at.y), r2(at.z), r2(-dir.x), r2(-dir.y), r2(-dir.z), -1])
          if (this.settings.friendlyFire || this.enemies(p, h.o)) {
            const tot = totals.get(h.o) ?? { dmg: 0, part: h.part, at }
            tot.dmg += damageAt(s.weapon, d, h.part)
            if (h.part === 'head') tot.part = 'head'
            totals.set(h.o, tot)
          }
        } else if (tgt >= 0) {
          impacts.push([r2(at.x), r2(at.y), r2(at.z), r2(-dir.x), r2(-dir.y), r2(-dir.z), -2])
          anyHit = true
          if (this.map.targets[tgt]!.kind !== 'static') this.targetDown[tgt] = this.time + TARGET_DOWN
          if (tpart === 'head') p.headshots++
          p.score += tpart === 'head' ? 2 : 1
          this.emit({ e: 'target', i: tgt, part: tpart, d: r2(d) })
          this.emit({ e: 'hit', part: tpart, dmg: 0, kill: 0, x: at.x, y: at.y, z: at.z }, p)
        } else if (wall) {
          impacts.push([r2(at.x), r2(at.y), r2(at.z), r2(wall.nx), r2(wall.ny), r2(wall.nz), MAT_IDS.indexOf(wall.mat)])
          if (wall.glass >= 0 && travelled < s.weapon.maxRange) {
            this.breakGlass(wall.glass)
            travelled += best
            from = at
            continue
          }
        }
        break
      }
    }
    const sup = s.weapon.loudness < 25 ? 1 : 0
    this.emit({ e: 'shot', n: p.nid, w: WEAPON_IDS.indexOf(s.weapon.id), sup, o: [r2(s.origin.x), r2(s.origin.y), r2(s.origin.z)], h: impacts })
    this.noise(p, s.weapon.loudness)
    for (const [o, t] of totals) { anyHit = true; this.damage(o, p, t.dmg, t.part, WEAPON_IDS.indexOf(s.weapon.id), t.at) }
    if (anyHit) p.hits++
  }

  damage(v: MatchPlayer, by: MatchPlayer | null, amount: number, part: HitPart, weapon: number, at: Vec3) {
    if (!v.ps.alive || this.rules.phase === 'ended' || (by && this.time < v.protectedUntil)) return
    const dealt = Math.min(v.ps.hp, amount)
    v.ps.hp = Math.max(0, v.ps.hp - amount)
    if (v.ps.hp < 0.5) v.ps.hp = 0
    v.hurtAt = this.time
    const kill = v.ps.hp <= 0
    if (by && by !== v) {
      by.damage += dealt
      v.hurtBy.set(by.nid, (v.hurtBy.get(by.nid) ?? 0) + dealt)
      this.emit({ e: 'hit', part, dmg: Math.round(dealt), kill: kill ? 1 : 0, x: at.x, y: at.y, z: at.z }, by)
      if (part === 'head') by.headshots++
      v.bot?.onHurt(by)
    }
    const src = by && by !== v ? by.ps : at
    this.emit({ e: 'hurt', x: src.x, z: src.z, dmg: Math.round(dealt) }, v)
    if (!kill) return

    v.ps.alive = false
    v.ps.vx = v.ps.vy = v.ps.vz = 0
    v.deaths++
    let assist = 0, most = 24
    for (const [n, d] of v.hurtBy) if (n !== by?.nid && d > most && this.players.has(n)) { most = d; assist = n }
    const a = this.players.get(assist)
    if (a) { a.assists++; a.score += 50 }
    if (by && by !== v) {
      if (this.enemies(by, v)) { by.kills++; by.score += part === 'head' ? 125 : 100 } else { by.kills--; by.score -= 100 }
    }
    const dx = v.ps.x - src.x, dz = v.ps.z - src.z, l = Math.hypot(dx, dz) || 1
    this.emit({ e: 'kill', k: by?.nid ?? 0, v: v.nid, w: weapon, hs: part === 'head' ? 1 : 0, a: assist, dx: r2(dx / l), dz: r2(dz / l) })
    v.respawnAt = this.rules.respawnDelay === null ? Infinity : this.time + this.rules.respawnDelay
    v.useProgress = 0
    this.rosterDirty = true
    this.rules.onKill(v, by)
    if (by && this.rules.teams && this.enemies(by, v)) for (const o of this.players.values()) if (o.bot && o !== v && o.team === v.team && o.ps.alive) o.bot.onMateDown(by, v)
  }

  private stepGrenades() {
    for (const g of this.grenades) {
      g.left -= TICK_DT
      let rest = TICK_DT
      g.vy -= 14 * TICK_DT
      for (let i = 0; i < 3 && rest > 1e-4; i++) {
        const sp = Math.hypot(g.vx, g.vy, g.vz)
        if (sp < 0.15) break
        const d = { x: g.vx / sp, y: g.vy / sp, z: g.vz / sp }
        const h = this.phys.ray(g, d, sp * rest + 0.06)
        if (!h) { g.x += g.vx * rest; g.y += g.vy * rest; g.z += g.vz * rest; break }
        if (h.glass >= 0 && sp > 5) { this.breakGlass(h.glass); continue }
        const go = Math.max(0, h.t - 0.06)
        g.x += d.x * go; g.y += d.y * go; g.z += d.z * go
        rest -= go / sp
        const vn = g.vx * h.nx + g.vy * h.ny + g.vz * h.nz
        g.vx = (g.vx - vn * h.nx) * 0.72 - vn * h.nx * 0.38
        g.vy = (g.vy - vn * h.ny) * 0.72 - vn * h.ny * 0.38
        g.vz = (g.vz - vn * h.nz) * 0.72 - vn * h.nz * 0.38
      }
      if (g.left <= 0) this.explode(g, GRENADE.radius, GRENADE.damage, this.players.get(g.owner) ?? null, WPN_GRENADE, 0)
    }
    this.grenades = this.grenades.filter((g) => g.left > 0)
  }
  explode(at: Vec3, radius: number, dmg: number, by: MatchPlayer | null, weapon: number, big: number) {
    const o = { x: at.x, y: at.y + 0.12, z: at.z }
    this.emit({ e: 'boom', x: r2(at.x), y: r2(at.y), z: r2(at.z), big })
    this.map.glass.forEach((g, i) => { if (!this.phys.glassBroken[i] && dist(g, o) < radius * 1.2) this.breakGlass(i) })
    for (const p of this.players.values()) {
      if (!p.ps.alive || (by && p !== by && !this.settings.friendlyFire && !this.enemies(by, p))) continue
      const chest = { x: p.ps.x, y: p.ps.y + p.ps.h * 0.6, z: p.ps.z }
      const d = dist(o, chest)
      if (d > radius || (!this.phys.los(o, chest) && !this.phys.los(o, eyePos(p.ps)))) continue
      this.damage(p, by, dmg * (1 - d / radius) ** 1.2, 'torso', weapon, o)
    }
    if (by) this.noise({ ...by, ps: { ...by.ps, ...o } }, 60)
  }
  private breakGlass(i: number) {
    if (this.phys.glassBroken[i]) return
    this.phys.breakGlass(i)
    this.emit({ e: 'glass', i })
  }

  // ---- Interaction ----------------------------------------------------------------------------
  private use(p: MatchPlayer) {
    if (this.rules.wantsUse(p)) return
    const eye = eyePos(p.ps), f = dirFromAngles(p.ps.yaw, 0)
    let best = USE_RANGE, act: (() => void) | null = null
    const consider = (x: number, z: number, y: number, fn: () => void) => {
      const dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz)
      if (d < best && Math.abs(y - eye.y) < 1.6 && (d < 0.7 || (dx * f.x + dz * f.z) / d > 0.35)) { best = d; act = fn }
    }
    this.map.doors.forEach((d, i) => consider(d.x, d.z, d.y + 1.1, () => this.toggleDoor(i)))
    this.map.switches.forEach((s) => consider(s.x, s.z, s.y, () => {
      const on = this.lightsOff.delete(s.group)
      if (!on) this.lightsOff.add(s.group)
      this.emit({ e: 'light', g: s.group, on: on ? 1 : 0 })
    }))
    if (act) (act as () => void)()
  }
  toggleDoor(i: number, open = !this.phys.doorOpen[i]) {
    const d = this.map.doors[i]!
    if (this.phys.doorOpen[i] === open) return
    // Never close a door on somebody.
    if (!open) for (const p of this.players.values()) if (p.ps.alive && distXZ(p.ps, d) < d.w / 2 + 0.35 && Math.abs(p.ps.y - d.y) < 1.8) return
    this.phys.setDoor(i, open)
    this.emit({ e: 'door', i, o: open ? 1 : 0 })
  }
  private stepPickups() {
    this.map.pickups.forEach((k, i) => {
      if (this.pickupBack[i]! > this.time) return
      for (const p of this.players.values()) {
        if (!p.ps.alive || distXZ(p.ps, k) > 0.95 || Math.abs(p.ps.y - k.y) > 1.2) continue
        if (k.kind === 'med') {
          if (p.ps.hp >= MAX_HP) continue
          p.ps.hp = Math.min(MAX_HP, p.ps.hp + 50)
        } else {
          const nades = this.rules.weaponFor(p) ? 0 : GRENADE.count
          let need = p.ps.nades < nades
          for (const s of p.ps.slots) { const w = resolveWeapon(s.id, s.attach); if (s.reserve < w.reserve) { s.reserve = w.reserve; need = true } }
          p.ps.nades = nades
          if (!need) continue
        }
        const back = this.settings.mode === 'training' ? 2 : 25
        this.pickupBack[i] = this.time + back
        this.emit({ e: 'pickup', i, n: p.nid, back })
        break
      }
    })
  }

  // ---- Spawning -------------------------------------------------------------------------------
  spawn(p: MatchPlayer) {
    const list = this.rules.spawnPoints(p)
    const foes = [...this.players.values()].filter((o) => o.ps.alive && this.enemies(o, p))
    let best = list[0]!, bs = -Infinity
    for (const s of list) {
      let score = Math.random() * 6
      let near = Infinity
      const eye = { x: s.x, y: s.y + 1.5, z: s.z }
      for (const f of foes) {
        const d = distXZ(s, f.ps)
        near = Math.min(near, d)
        if (d < 60 && this.phys.los(eye, eyePos(f.ps))) score -= 45
      }
      score += Math.min(near, 40)
      for (const o of this.players.values()) if (o.ps.alive && distXZ(s, o.ps) < 1.1) score -= 80
      if (score > bs) { bs = score; best = s }
    }
    Object.assign(p.ps, this.freshState(p.loadout, this.rules.weaponFor(p)), { x: best.x, y: best.y, z: best.z, yaw: best.yaw, prev: p.ps.prev, frozen: this.rules.phase !== 'live' })
    p.hurtBy.clear()
    p.history = []
    p.protectedUntil = this.time + 1.5
    p.respawnAt = Infinity
    p.bot?.onSpawn()
    this.emit({ e: 'spawn', n: p.nid })
  }
  /** Doors shut, glass whole, lights on, everyone alive. Between rounds. */
  resetWorld() {
    this.phys.doorOpen.forEach((o, i) => { if (o) this.phys.setDoor(i, false) })
    this.phys.resetGlass()
    this.lightsOff.clear()
    this.pickupBack.fill(0)
    this.grenades = []
    this.emit({ e: 'reset' })
    for (const p of this.players.values()) this.spawn(p)
  }
  finish(winner: number) {
    if (this.result) return
    const n = Math.max(1, this.time)
    this.result = {
      winner, score: this.rules.score, seconds: Math.round(n), mode: this.settings.mode, map: this.settings.map,
      rows: [...this.players.values()].sort((a, b) => b.score - a.score).map((p) => [p.nid, p.name, p.team, p.kills, p.deaths, p.assists, p.shots ? r3(Math.min(1, p.hits / p.shots)) : 0, p.score, p.headshots, Math.round(p.damage)]),
    }
    this.rosterDirty = true
  }

  // ---- Output ---------------------------------------------------------------------------------
  private roster(): RosterRow[] {
    return [...this.players.values()].map((p) => [p.nid, p.name, p.team, p.bot ? 1 : 0, p.kills, p.deaths, p.assists, p.ping, p.loadout.uniform, p.loadout.skin, p.level, p.connected ? 1 : 0, p.loadout.costume])
  }
  private rowOf(p: MatchPlayer, mate: boolean): RemoteRow {
    const s = p.ps, w = s.slots[s.cur as 0 | 1]
    const f = (s.alive ? RF.ALIVE : 0) | (s.sprint > 0.5 ? RF.SPRINT : 0) | (s.grounded ? RF.GROUND : 0) | (s.light ? RF.LIGHT : 0) | (s.ads > 0.5 ? RF.ADS : 0) | (s.magOut ? RF.MAGOUT : 0) | (p.useProgress > 0 ? RF.BUSY : 0) | (s.slide > 0 ? RF.SLIDE : 0)
    return [p.nid, r3(s.x), r3(s.y), r3(s.z), r3(s.yaw), r3(s.pitch + s.rp), r2(s.h), r2(s.lean), r2(s.vx), r2(s.vz), f, WEAPON_IDS.indexOf(w.id), attachMask(w.attach), s.act, r2(Math.min(1, s.actT / s.actDur)), mate ? Math.round(s.hp) : -1, p.loadout.skin]
  }
  /** Interest management: an enemy is only sent while he could plausibly be seen or heard. */
  private updateRelevance() {
    const all = [...this.players.values()]
    for (const a of all) {
      if (a.bot) continue
      const views = a.ps.alive || !this.rules.teams ? [a] : all.filter((m) => m.team === a.team && (m.ps.alive || m === a))
      for (const b of all) {
        // Renewed well before it runs out, or everybody in view would drop out of a snapshot or two each time
        if (a === b || (a.relevant.get(b.nid) ?? 0) > this.time + 0.25) continue
        if (!this.enemies(a, b) || views.some((v) => this.mightSee(v.ps, b.ps))) a.relevant.set(b.nid, this.time + 0.5)
      }
    }
  }
  private mightSee(a: PlayerState, b: PlayerState): boolean {
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz)
    if (d < 14) return true
    const sx = -dz / d, sz = dx / d
    const ay = a.y + eyeHeight(a.h), by = b.y + b.h - 0.15
    // Generous side steps on both ends, so nobody pops in when peeking a corner.
    for (const o of [0, 1.3, -1.3]) for (const q of [0, 1, -1])
      if (this.phys.los({ x: a.x + sx * o, y: ay, z: a.z + sz * o }, { x: b.x + sx * q, y: by, z: b.z + sz * q })) return true
    return false
  }
  snapshot(nid: number): Snapshot {
    const me = this.players.get(nid)!
    const p: RemoteRow[] = []
    for (const o of this.players.values()) {
      if (o === me) continue
      const mate = this.rules.teams && o.team === me.team
      if (mate || (me.relevant.get(o.nid) ?? 0) > this.time) p.push(this.rowOf(o, mate))
    }
    const s: Snapshot = {
      t: this.time, ack: me.ack, me: packPlayer(me.ps), p, g: this.grenades.map((g) => [g.id, r2(g.x), r2(g.y), r2(g.z)]),
      ev: [...this.broadcast, ...me.events], m: this.rules.state(me), use: r2(me.useProgress),
      resp: me.ps.alive || !Number.isFinite(me.respawnAt) ? -1 : Math.max(0, me.respawnAt - this.time),
    }
    if (this.map.targets.length) s.tgt = this.targetDown.map((t) => (t ? 1 : 0))
    if (this.rosterRows) s.roster = this.rosterRows
    if (me.needWorld) {
      me.needWorld = false
      s.roster = this.roster()
      s.world = {
        doors: this.phys.doorOpen.flatMap((o, i) => (o ? [i] : [])), glass: this.phys.glassBroken.flatMap((o, i) => (o ? [i] : [])),
        lightsOff: [...this.lightsOff], pickups: this.pickupBack.flatMap((t, i) => (t > this.time ? [i] : [])),
      }
    }
    if (this.result) s.result = this.result
    return s
  }
  dispose() { this.phys.dispose(); this.nav?.dispose() }
}
