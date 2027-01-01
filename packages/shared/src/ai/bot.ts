import { Btn, MOVE } from '../constants'
import type { Match, MatchPlayer } from '../simulation/match'
import { Act, activeWeapon, canSlide, eyePos, type Cmd } from '../simulation/player'
import { anglesTo, clamp, dirFromAngles, dist, distXZ, wrapAngle, type Vec3 } from '../utilities/math'
import { lobAngle, type BotGoal } from './tactics'

export const BOT_NAMES = ['Kessler', 'Brandt', 'Ilves', 'Okoro', 'Novak', 'Reyes', 'Sato', 'Lindqvist', 'Marek', 'Dunne', 'Varga', 'Petrov', 'Amari', 'Costa', 'Holt', 'Yilmaz']

const SKILL = [
  { react: 0.6, err: 4.2, turn: 5, head: 0.04, fov: 0.95, settle: 1.1, comp: 0.3, nade: 0.25 },
  { react: 0.38, err: 2.5, turn: 7.5, head: 0.12, fov: 1.1, settle: 1.9, comp: 0.6, nade: 0.5 },
  { react: 0.22, err: 1.4, turn: 11, head: 0.28, fov: 1.25, settle: 3, comp: 0.85, nade: 0.75 },
] as const

export type BotState = 'patrol' | 'investigate' | 'engage' | 'cover' | 'search' | 'objective'
interface Contact { pos: Vec3; t: number; seen: boolean }
/** How long a bot that holds a post keeps watching the place where somebody was. */
const WATCH = 5

/** Perception plus state machine. Produces the same commands a human client would send. */
export class BotBrain {
  state: BotState = 'patrol'
  target = 0
  private m!: Match
  private me!: MatchPlayer
  private readonly k
  private awareness = new Map<number, number>()
  private contact: Contact | null = null
  private path: Vec3[] = []
  private wp = 0
  private goalAt = 0
  private think = Math.random() * 0.1
  private yaw = 0
  private pitch = 0
  private err = { y: 0, p: 0, scale: 1 }
  private visible = false
  private seenFor = 0
  private aimHead = false
  private burst = 0
  private pause = 0
  private strafe = 1
  private strafeT = 0
  private crouch = false
  private stuck = { x: 0, z: 0, t: 0, n: 0 }
  private scan = 0
  private heard = 0
  private useHold = false
  private seq = 0
  private goal: BotGoal | null = null
  /** A throw being lined up, and whether this contact has already been considered for one. */
  private lob: { yaw: number; pitch: number; until: number } | null = null
  private lobAsked = true

  constructor(skill: number) { this.k = SKILL[clamp(skill, 0, 2) as 0 | 1 | 2] }
  attach(m: Match, p: MatchPlayer) { this.m = m; this.me = p; this.onSpawn() }
  onSpawn() {
    this.state = 'patrol'
    this.target = 0
    this.awareness.clear()
    this.contact = null
    this.path = []
    this.goalAt = 0
    this.goal = null
    this.lob = null
    this.lobAsked = true
    if (this.me) { this.yaw = this.me.ps.yaw; this.pitch = 0 }
  }
  onHurt(by: MatchPlayer) {
    // Being shot reveals a rough direction, not an exact position.
    if (this.target) return
    const d = dist(by.ps, this.me.ps) * 0.18
    this.note({ x: by.ps.x + (Math.random() - 0.5) * d, y: by.ps.y, z: by.ps.z + (Math.random() - 0.5) * d }, false)
    this.state = this.me.ps.hp < 40 ? 'cover' : 'investigate'
    this.path = []
  }
  /** A team-mate close by was killed: the others know roughly from where. */
  onMateDown(by: MatchPlayer, mate: MatchPlayer) {
    const d = dist(mate.ps, this.me.ps)
    if (this.target || d > 26 || (this.contact?.seen && this.m.time - this.contact.t < 2)) return
    const e = 2 + d * 0.15
    this.note({ x: by.ps.x + (Math.random() - 0.5) * e, y: by.ps.y, z: by.ps.z + (Math.random() - 0.5) * e }, false)
  }
  private note(pos: Vec3, seen: boolean) { this.contact = { pos: { ...pos }, t: this.m.time, seen } }

  private perceive(dt: number) {
    const { m, me } = this, eye = eyePos(me.ps)
    let best: MatchPlayer | null = null, bd = Infinity
    // A bot with a task does not start duels across the map, unless it is shot at or has the rifle for it
    const far = !this.goal || activeWeapon(me.ps).range >= 50 || m.time - me.hurtAt < 3 ? 85 : 38
    for (const o of m.players.values()) {
      if (!o.ps.alive || !m.enemies(me, o)) { this.awareness.delete(o.nid); continue }
      const d = dist(o.ps, me.ps)
      const head = { x: o.ps.x, y: o.ps.y + o.ps.h - 0.15, z: o.ps.z }, chest = { x: o.ps.x, y: o.ps.y + o.ps.h * 0.6, z: o.ps.z }
      const off = Math.abs(wrapAngle(anglesTo(eye, chest).yaw - this.yaw))
      const inView = d < far && (off < this.k.fov || d < 2.5) && (m.phys.los(eye, head) || m.phys.los(eye, chest))
      let a = this.awareness.get(o.nid) ?? 0
      if (inView) {
        const vis = clamp(1.6 - d / 70, 0.35, 1.6) * (o.ps.stance === 0 ? 1 : 0.7) * (off < 0.45 ? 1 : 0.55) * (Math.hypot(o.ps.vx, o.ps.vz) > 2 ? 1.2 : 1)
        a = Math.min(1.5, a + (dt / this.k.react) * vis)
      } else a = Math.max(0, a - dt * 0.7)
      this.awareness.set(o.nid, a)
      if (inView && a >= 1 && d < bd) { bd = d; best = o }
    }
    const had = this.target
    this.visible = !!best
    if (best) {
      if (best.nid !== had) {
        this.target = best.nid
        this.seenFor = 0
        this.aimHead = Math.random() < this.k.head
        this.newError()
        this.lobAsked = false
        this.callOut(best)
      }
      this.note(best.ps, true)
    } else if (had && (!this.contact || m.time - this.contact.t > 0.6)) this.target = 0

    if (!this.target) for (const n of m.noises) {
      if (n.t <= this.heard || n.nid === me.nid || (m.rules.teams && n.team === me.team)) continue
      const d = dist(n, me.ps)
      if (d > n.r) continue
      const e = d * 0.12
      if (!this.contact || !this.contact.seen || m.time - this.contact.t > 2) this.note({ x: n.x + (Math.random() - 0.5) * e, y: n.y - 1, z: n.z + (Math.random() - 0.5) * e }, false)
    }
    this.heard = m.time
  }
  /** Tell nearby squad members. */
  private callOut(o: MatchPlayer) {
    if (!this.m.rules.teams) return
    for (const p of this.m.players.values()) if (p.bot && p !== this.me && p.team === this.me.team && p.ps.alive && !p.bot.target && dist(p.ps, this.me.ps) < 28) p.bot.note(o.ps, false)
  }
  private newError() {
    const a = Math.random() * Math.PI * 2
    this.err = { y: Math.cos(a), p: Math.sin(a) * 0.6, scale: 1 }
  }

  private go(to: Vec3): boolean {
    const p = this.m.nav?.path(this.me.ps, to)
    if (!p || p.length < 2) { this.path = []; return false }
    this.path = p
    this.wp = 1
    return true
  }
  private findCover(threat: Vec3) {
    let best: Vec3 | null = null, bs = Infinity
    for (let i = 0; i < 9; i++) {
      const c = this.m.nav?.around(this.me.ps, 11)
      if (!c || this.m.phys.los({ x: c.x, y: c.y + 1.3, z: c.z }, { x: threat.x, y: threat.y + 1.5, z: threat.z })) continue
      const s = distXZ(c, this.me.ps) - 0.35 * distXZ(c, threat)
      if (s < bs) { bs = s; best = c }
    }
    return !!best && this.go(best)
  }
  private get arrived() { return this.wp >= this.path.length }

  private decide() {
    const { m, me } = this, ps = me.ps
    const slot = ps.slots[ps.cur as 0 | 1]
    this.useHold = false
    const goal = (this.goal = m.rules.botGoal(me) ?? this.buddy())
    const onGoal = goal && distXZ(goal.pos, ps) < goal.radius && Math.abs(goal.pos.y - ps.y) < 1.8

    // With the charge on the site and somebody to cover, planting comes first
    if (goal?.use && onGoal && goal.covered && ps.hp > 32 && !(this.target && this.visible && dist(this.contact!.pos, ps) < 12)) { this.state = 'objective'; this.useHold = true; this.path = []; return }
    if (this.target && this.visible) {
      if ((ps.hp < 32 || slot.mag === 0) && this.state !== 'cover' && this.contact && this.findCover(this.contact.pos)) this.state = 'cover'
      else if (this.state !== 'cover' || this.arrived) this.state = 'engage'
      return
    }
    if (this.state === 'cover' && !this.arrived) return
    if (goal?.use && onGoal) { this.state = 'objective'; this.useHold = true; this.path = []; return }

    const c = this.contact, age = c ? m.time - c.t : Infinity
    if (c && !this.lobAsked && age > 0.7) { this.lobAsked = true; if (age < 3 && !goal?.use && Math.random() < this.k.nade) this.lineUp(c.pos) }
    // On a post the place itself is the advantage: watch, do not run after them
    if (goal?.hold && onGoal) { this.state = 'objective'; this.path = []; if (age > WATCH) this.contact = null; return }
    // With an objective, bots stay on it: they follow up sightings briefly and leave noises far from it alone.
    const chase = !goal ? 9 : goal.use ? 0.6 : c && distXZ(c.pos, goal.pos) < 14 ? 6 : 1.5
    if (c && age < chase) {
      const next: BotState = c.seen ? 'search' : 'investigate'
      if (this.state !== next || this.arrived) {
        // The second one comes from another side
        const side = me.nid % 2 && distXZ(c.pos, ps) > 9 ? m.nav?.around(c.pos, 6) : null
        if (distXZ(c.pos, ps) < 2.5 || !this.go(side ?? c.pos)) this.contact = null
        else this.state = next
      }
      return
    }
    this.contact = null
    if (goal && !onGoal) {
      if (this.state !== 'objective' || this.arrived || m.time > this.goalAt) {
        this.state = 'objective'
        this.goalAt = m.time + 2.5
        const spread = goal.radius > 2 ? m.nav?.around(goal.pos, goal.radius * 0.7) : null
        this.go(spread ?? goal.pos)
      }
      return
    }
    if (this.state !== 'patrol' || (this.arrived && m.time > this.goalAt)) {
      this.state = 'patrol'
      this.goalAt = m.time + (goal ? 3 + Math.random() * 5 : Math.random() * 2.5)
      if (goal) { const q = m.nav?.around(goal.pos, goal.radius); if (q) this.go(q); return }
      const pts = [...m.map.spawns, ...m.map.sites, ...m.map.pickups]
      this.go(pts[Math.floor(Math.random() * pts.length)]!)
    }
  }

  /** Without an objective, every second member of a team sticks to another one. People come first. */
  private buddy(): BotGoal | null {
    if (!this.m.rules.teams) return null
    const team = [...this.m.players.values()].filter((p) => p.team === this.me.team).sort((a, b) => Number(!!a.bot) - Number(!!b.bot) || a.nid - b.nid)
    const i = team.indexOf(this.me), mate = i % 2 ? team[i - 1] : undefined
    return mate?.ps.alive && mate.connected ? { pos: mate.ps, radius: 8, use: false } : null
  }
  /** Prepares a grenade for somebody who went into cover. */
  private lineUp(at: Vec3) {
    const { m, me } = this, ps = me.ps, d = distXZ(at, ps), slot = ps.slots[ps.cur as 0 | 1]
    if (ps.nades < 1 || ps.act !== Act.READY || d < 9 || slot.mag === 0) return
    for (const o of m.players.values()) if (o !== me && o.ps.alive && !m.enemies(me, o) && dist(o.ps, at) < 9) return
    const pitch = lobAngle(d * 0.94, at.y - ps.y)
    if (pitch === null) return
    const yaw = anglesTo(ps, at).yaw
    // Nothing in the way of the first metres
    if (m.phys.blocked(eyePos(ps), dirFromAngles(yaw, pitch + 0.14), 5)) return
    this.lob = { yaw, pitch, until: m.time + 1.6 }
  }

  update(dt: number): Cmd {
    const { m, me } = this, ps = me.ps
    const cmd: Cmd = { seq: ++this.seq, b: 0, mx: 0, mz: 0, yaw: this.yaw, pitch: this.pitch, slot: 0, vt: m.time }
    if (!ps.alive || m.rules.phase === 'ended') return cmd
    this.think -= dt
    if (this.think <= 0) {
      const step = 0.1
      this.think += step
      this.perceive(step)
      this.decide()
    }
    const w = activeWeapon(ps), slot = ps.slots[ps.cur as 0 | 1]
    const tgt = this.target ? m.players.get(this.target) : undefined
    let wishX = 0, wishZ = 0, lookYaw = this.yaw, lookPitch = 0

    // Follow the path
    const fight = this.state === 'engage' && !!tgt
    if (!this.arrived && !fight) {
      let n = this.path[this.wp]!
      while (distXZ(n, ps) < (this.wp === this.path.length - 1 ? 0.45 : 0.55) && Math.abs(n.y - ps.y) < 1.6) {
        this.wp++
        if (this.arrived) break
        n = this.path[this.wp]!
      }
      if (!this.arrived) {
        const d = distXZ(n, ps) || 1
        wishX = (n.x - ps.x) / d
        wishZ = (n.z - ps.z) / d
        lookYaw = Math.atan2(-wishX, -wishZ)
        lookPitch = clamp((n.y - ps.y) / Math.max(d, 2), -0.5, 0.5) * 0.7
        const alert = this.state === 'search' || this.state === 'investigate'
        if (this.state === 'cover' || (!alert && d > 4 && !(this.state === 'objective' && this.goal?.easy))) cmd.b |= Btn.SPRINT
        // Slides the last metres into cover
        if (this.state === 'cover' && this.wp === this.path.length - 1 && d > 2.5 && d < 5 && !(ps.prev & Btn.CROUCH) && canSlide(ps)) cmd.b |= Btn.CROUCH
        if (alert && this.path.length - this.wp <= 1 && d < 7) cmd.b |= Btn.WALK
        m.map.doors.forEach((o, i) => { if (!m.phys.doorOpen[i] && distXZ(o, ps) < 1.5 && Math.abs(o.y - ps.y) < 1.5 && (o.x - ps.x) * wishX + (o.z - ps.z) * wishZ > -0.1) m.toggleDoor(i, true) })
      }
    } else if (!fight) {
      // Standing around: keep looking over the area
      this.scan += dt
      const c = this.contact, post = this.state === 'objective' && this.goal?.hold, face = post ? this.goal?.face : undefined
      lookYaw = c ? anglesTo(ps, c.pos).yaw : face ? anglesTo(ps, face).yaw + Math.sin(this.scan * 0.5 + me.nid) * 0.55 : this.yaw + Math.sin(this.scan * 0.55 + me.nid) * 0.9 * dt
      if (c && post && distXZ(c.pos, ps) > 7) cmd.b |= Btn.AIM
      if ((this.state === 'patrol' || post) && me.nid % 3 === 0) cmd.b |= Btn.CROUCH
    }

    if (tgt && this.contact) {
      this.seenFor += this.visible ? dt : 0
      const eye = eyePos(ps)
      const lead = this.visible ? tgt.ps : this.contact.pos
      const at = { x: lead.x, y: lead.y + (this.aimHead ? tgt.ps.h - 0.14 : tgt.ps.h * 0.64), z: lead.z }
      const a = anglesTo(eye, at), d = dist(eye, at)
      // Aim error shrinks while tracking and grows with target speed.
      this.err.scale = Math.max(0.22, this.err.scale - dt * this.k.settle * 0.5)
      const e = ((this.k.err * Math.PI) / 180) * this.err.scale * (1 + Math.hypot(tgt.ps.vx, tgt.ps.vz) / 9)
      lookYaw = a.yaw + this.err.y * e - ps.ry * this.k.comp
      lookPitch = a.pitch + this.err.p * e - ps.rp * this.k.comp
      if (d > 7) cmd.b |= Btn.AIM

      if (fight) {
        this.strafeT -= dt
        if (this.strafeT <= 0) {
          this.strafeT = 0.5 + Math.random() * 1.1
          this.strafe = Math.random() < 0.25 ? 0 : Math.random() < 0.5 ? -1 : 1
          this.crouch = d > 14 && Math.random() < 0.35
        }
        const pref = w.cls === 'Shotgun' ? 5 : w.cls === 'Submachine gun' ? 9 : w.cls === 'Sniper rifle' ? 35 : 16
        const f = d > pref * 1.6 ? 1 : d < pref * 0.4 ? -0.7 : 0
        wishX = Math.cos(a.yaw) * this.strafe * 0.8 - Math.sin(a.yaw) * f
        wishZ = -Math.sin(a.yaw) * this.strafe * 0.8 - Math.cos(a.yaw) * f
        // Do not strafe off a roof.
        if (!m.phys.blocked({ x: ps.x + wishX * 0.8, y: ps.y + 0.5, z: ps.z + wishZ * 0.8 }, { x: 0, y: -1, z: 0 }, 1.6)) { wishX = 0; wishZ = 0 }
        if (this.crouch) cmd.b |= Btn.CROUCH
      }
      const offA = Math.hypot(wrapAngle(a.yaw - this.yaw - ps.ry), a.pitch - this.pitch - ps.rp)
      if (this.visible && offA < Math.max(0.045, 0.5 / d) && ps.act === Act.READY && (d < 7 || ps.ads > 0.7)) {
        if (this.pause > 0) this.pause -= dt
        else if (w.auto) {
          cmd.b |= Btn.FIRE
          this.burst += dt
          if (this.burst > (d < 9 ? 1.2 : d < 25 ? 0.4 : 0.22)) { this.burst = 0; this.pause = 0.18 + Math.random() * 0.3; this.newError(); this.err.scale = 0.7 }
        } else if (!(ps.prev & Btn.FIRE)) { cmd.b |= Btn.FIRE; this.pause = (60 / w.rpm) * 0.5 + Math.random() * 0.25 }
      }
      if (w.cls === 'Sniper rifle' && d < 7 && ps.slots[1].mag > 0) cmd.slot = 2
    } else if (ps.cur === 1 && ps.slots[0].mag + ps.slots[0].reserve > 0) cmd.slot = 1
    if (slot.mag === 0 && slot.reserve === 0) cmd.slot = ps.cur === 0 ? 2 : 1
    if (slot.mag === 0 || (!this.visible && slot.mag < w.mag * 0.5)) cmd.b |= Btn.RELOAD
    if (this.useHold) { cmd.b |= Btn.USE | Btn.CROUCH; wishX = wishZ = 0 }

    if (this.lob) {
      const l = this.lob
      if (this.visible || this.useHold || m.time > l.until) this.lob = null
      else {
        lookYaw = l.yaw - ps.ry
        lookPitch = l.pitch - ps.rp
        wishX = wishZ = 0
        cmd.b &= ~(Btn.SPRINT | Btn.RELOAD | Btn.FIRE | Btn.AIM)
        cmd.slot = 0
        if (Math.abs(wrapAngle(this.yaw - lookYaw)) < 0.05 && Math.abs(this.pitch - lookPitch) < 0.05 && ps.act === Act.READY && ps.nades > 0 && ps.sprint < 0.2) cmd.b |= Btn.GRENADE
        if (ps.nades < 1) this.lob = null
      }
    }

    // Keep apart from other people
    for (const o of m.players.values()) {
      if (o === me || !o.ps.alive) continue
      const dx = ps.x - o.ps.x, dz = ps.z - o.ps.z, d = Math.hypot(dx, dz)
      if (d < 0.95 && d > 0.01 && Math.abs(o.ps.y - ps.y) < 1.5 && !this.useHold) { wishX += (dx / d) * (1 - d) * 1.4; wishZ += (dz / d) * (1 - d) * 1.4 }
    }

    const max = this.k.turn * dt
    const dy = wrapAngle(lookYaw - this.yaw)
    this.yaw = wrapAngle(this.yaw + clamp(dy * Math.min(1, dt * 12), -max, max))
    this.pitch = clamp(this.pitch + clamp((lookPitch - this.pitch) * Math.min(1, dt * 12), -max, max), -1.4, 1.4)
    cmd.yaw = this.yaw
    cmd.pitch = this.pitch
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw)
    cmd.mx = clamp(wishX * c - wishZ * s, -1, 1)
    cmd.mz = clamp(-wishX * s - wishZ * c, -1, 1)

    // Unstick
    this.stuck.t += dt
    if (this.stuck.t > 0.8) {
      const moved = Math.hypot(ps.x - this.stuck.x, ps.z - this.stuck.z)
      if (!this.arrived && !fight && !ps.frozen && moved < 0.12 * MOVE.walk) {
        if (++this.stuck.n > 1) { this.path = []; this.goalAt = 0; this.stuck.n = 0; const q = m.nav?.around(ps, 5); if (q) this.go(q) } else cmd.b |= Btn.JUMP
      } else this.stuck.n = 0
      this.stuck = { x: ps.x, z: ps.z, t: 0, n: this.stuck.n }
    }
    return cmd
  }
}
