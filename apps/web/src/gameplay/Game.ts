import { Color, Matrix4, Object3D, Vector3 } from 'three'
import {
  Act, activeWeapon, attachMask, canSlide, aimAngles, clamp, CMD_DT, collisionSolids, currentSpread, dirFromAngles, dist, distXZ, eyePos, GUN_LADDER, gunStep, initPhysics, INTERP_DELAY, lerp, lerpAngle, loadMap, makePlayerState, makeSlot, MAP_INFO, MODE_INFO, PhysicsWorld, resolveWeapon, RF, stepPlayer, surfaceOf, targetPos, targetUp, unpackPlayer, USE_RANGE,
  WEAPON_IDS, WEAPONS, WPN_BOMB, WPN_FALL, WPN_GRENADE, type Cmd, type GameEvent, type MapDef, type MatchResult, type PlayerState, type RemoteRow, type RosterRow, type Snapshot, type StepSink, type Surface, type Vec3, type WeaponConfig,
} from '@lowcam/shared'
import { Operator } from '../animation/Operator'
import type { Ray } from '../animation/Ragdoll'
import { lookKey, type Look } from '../animation/outfit'
import { audio, type Sound } from '../audio/AudioEngine'
import { BodycamRig } from '../camera/BodycamRig'
import { nodeOf, type ModelSet } from '../core/assets'
import { Effects } from '../environment/Effects'
import { MapView } from '../environment/MapView'
import { aimedAt, AimAssist, type Aimed, type AssistTarget } from '../input/assist'
import type { Input } from '../input/Input'
import { NetRoom, type Session } from '../networking/session'
import { MaterialLib, switchedLights, type Probe } from '../rendering/materials'
import { lensOf } from '../rendering/BodycamPass'
import { Renderer } from '../rendering/Renderer'
import { COSTUMES, profile, settings, UNIFORMS, type Settings } from '../settings/settings'
import { ViewModel } from '../weapons/ViewModel'
import { hud, initialHud, live, markers, mapView, type FeedRow, type Marker } from './hud'
import { KillLog } from './kills'
import { PLANT_STEP, type Tutorial } from './tutorial'
import { Eyes, Recorder, REPLAY_DELAY, type Clip } from './replay'

interface Remote { op: Operator; buf: { t: number; r: RemoteRow }[]; step: number; probeAt: number; seen: number; row: RemoteRow | null; name: string; hp: number; look: string; reloading: boolean; sliding: boolean }
export interface GameHooks { result: (r: MatchResult, nid: number) => void; fatal: (msg: string) => void }

const weaponName = (w: number) => (w === WPN_GRENADE ? 'Grenade' : w === WPN_BOMB ? 'Charge' : w === WPN_FALL ? 'Fall' : (WEAPONS[WEAPON_IDS[w]!]?.name ?? ''))
/** How hard a body is pushed by what killed it. */
const fallOf = (ev: { w: number; hs: number }) => (ev.w === WPN_BOMB ? { power: 7, head: false, lift: 4 } : ev.w === WPN_GRENADE ? { power: 4.5, head: false, lift: 2.6 } : ev.w === WPN_FALL ? { power: 0, head: false, lift: 0 }
  : { power: { mauler: 3.6, longbow: 3.2, warden: 2.4 }[WEAPON_IDS[ev.w] as string] ?? 1.7, head: !!ev.hs, lift: 0 })
const DELAYED = new Set(['throw', 'boom'])

/** Presents a match: predicts the own player, interpolates everybody else and turns events into pictures and sound. */
export class Game {
  readonly map: MapDef
  readonly pred: PlayerState = makePlayerState(makeSlot('mr7', []), makeSlot('c17', []))
  /** Predicted state blended to the exact frame time. */
  private readonly view: PlayerState = { ...this.pred }
  private readonly prevPos = new Vector3()
  private readonly pending: Cmd[] = []
  private outbox: Cmd[] = []
  private seq = 0
  private acc = 0
  private now = 0
  private offset: number | null = null
  private readonly remotes = new Map<number, Remote>()
  private readonly late: { t: number; ev: GameEvent }[] = []
  private readonly rig = new BodycamRig()
  private readonly assist = new AimAssist()
  private cut = false
  private roster = new Map<number, RosterRow>()
  private grenadeBuf: { t: number; g: Snapshot['g'] }[] = []
  private last: Snapshot | null = null
  private team = 0
  private raf = 0
  private prevFrame = 0
  private uiAt = 0
  private fpsN = 0
  private fpsT = 0
  private feedId = 0
  private step = 0
  private deadAt = 0
  private readonly deadFrom = new Vector3()
  private deadYaw = 0
  private readonly kills = new KillLog()
  private spec = 0
  /** Set on the range for players who want to be shown the controls. */
  tutorial: Tutorial | null = null
  private readonly tape = new Recorder()
  /** The kill that is shown again: what to show, how far it is, and the eyes it is seen with. */
  private clip: (Clip & { at: number; eyes: Eyes }) | null = null
  /** Who killed this player and when, in the time of the host. Decides whether there is something to show. */
  private killedBy: { nid: number; t: number } | null = null
  private ghost: Operator | null = null
  private specHeld = false
  private exposure = 0
  private probeAt = 0
  private sunlit = 0
  private sunTarget = 0
  private readonly probeTarget = new Color(0.5, 0.5, 0.5)
  private readonly targets: { o: Object3D; fold: number; down: boolean }[] = []
  private readonly bomb: Object3D
  private nextBeep = 0
  private bombSpot: Vec3 | null = null
  private stop = false
  private finished = false
  private pausedAt = false
  private rangeStats = { hits: 0, shots: 0, heads: 0, last: 0 }
  private readonly free: (() => void)[] = []
  /** What falling bodies collide with. */
  private readonly falls: Ray = (o, d, max) => this.phys.ray(o, d, max)

  private constructor(private readonly session: Session, private readonly input: Input, readonly r: Renderer, private readonly mats: MaterialLib, readonly phys: PhysicsWorld, readonly world: MapView, private readonly fx: Effects, private readonly vm: ViewModel, private readonly viewProbe: Probe, private readonly models: ModelSet, private readonly hooks: GameHooks) {
    this.map = phys.map
    const lit: Probe = { value: new Color(0.6, 0.6, 0.6) }
    this.bomb = nodeOf(models.props, 'bomb').clone()
    this.free.push(mats.dress(this.bomb, lit))
    this.bomb.visible = false
    r.scene.add(this.bomb)
    for (const t of this.map.targets) {
      const o = nodeOf(models.props, 'target').clone()
      this.free.push(mats.dress(o, { value: world.baker.probe({ x: t.x, y: 1.2, z: t.z + 0.4 }, new Color(), 1) }))
      o.traverse((m) => { m.castShadow = true })
      const holder = new Object3D()
      holder.add(o)
      o.position.set(0, 0, 0)
      holder.position.set(t.x, t.y, t.z)
      holder.rotation.y = t.yaw + Math.PI
      r.scene.add(holder)
      this.targets.push({ o: holder, fold: 0, down: false })
    }
  }

  static async create(canvas: HTMLCanvasElement, session: Session, input: Input, models: ModelSet, hooks: GameHooks, progress: (f: number, what: string) => void): Promise<Game> {
    const s = settings.value, q = s.graphics.quality, detail = q === 'high' ? 2 : q === 'medium' ? 1 : 0
    await initPhysics()
    const map = loadMap(session.settings.map)
    const phys = new PhysicsWorld(map)
    const r = new Renderer(canvas, map.atmosphere, s)
    const mats = new MaterialLib(detail > 0, Math.min(r.gl.capabilities.getMaxAnisotropy(), detail > 1 ? 8 : detail ? 4 : 2))
    const world = new MapView(map, phys, mats, models.props, detail)
    try {
      progress(0.05, 'Lighting ' + MAP_INFO[map.id].name)
      await world.build((f) => progress(0.05 + f * 0.75, 'Lighting ' + MAP_INFO[map.id].name))
      r.scene.add(world.group)
      switchedLights.value = 1
      const viewProbe: Probe = { value: new Color(0.6, 0.6, 0.6) }
      const fxProbe: Probe = { value: new Color(0.6, 0.6, 0.6) }
      const col = new Color()
      const fx = new Effects(r.scene, map, phys, models, r.flashes, detail, {
        light: (p) => { world.baker.probe(p, col, switchedLights.value); if (r.sun.intensity) col.addScalar(world.baker.sunlit(p) ? r.sun.intensity * 0.35 : 0); return col },
        casing: (p) => audio.play('casing', { at: p, bus: 'weapons', gain: 0.35, vary: 0.15 }),
      }, (o) => { mats.dress(o, fxProbe) })
      const vm = new ViewModel(r.view, models, mats, viewProbe, UNIFORMS[profile.value.loadout.uniform]?.c ?? null)
      vm.setWeapon('mr7', [], 0)
      progress(0.85, 'Loading materials')
      await mats.ready()
      progress(0.93, 'Preparing shaders')
      const g = new Game(session, input, r, mats, phys, world, fx, vm, viewProbe, models, hooks)
      // Everything that can appear later is compiled now, so the first shot does not stutter.
      const warm = new Operator(models, mats, { costume: 1, uniform: 0 })
      warm.update({ x: 0, y: -50, z: 0, yaw: 0, pitch: 0, h: 1.78, lean: 0, vx: 0, vz: 0, flags: RF.ALIVE | RF.GROUND, weapon: 0, attach: 0, act: 0, actT: 0, skin: 0 }, 0)
      r.scene.add(warm.root)
      await Promise.all([r.gl.compileAsync(r.scene, r.camera), r.gl.compileAsync(r.view, r.camera)])
      warm.dispose()
      await audio.enter(map, phys)
      progress(1, 'Ready')
      return g
    } catch (e) { r.dispose(); mats.dispose(); phys.dispose(); throw e }
  }

  start() {
    hud.value = initialHud()
    const s = this.session.settings
    hud.set({ mode: s.mode, map: MAP_INFO[s.map].name, nid: this.session.nid, teams: MODE_INFO[s.mode].teams, limit: s.mode === 'snd' ? Math.min(9, s.scoreLimit) : s.scoreLimit })
    markers.length = 0
    live.hurt.length = 0
    Object.assign(mapView, { solids: collisionSolids(this.map), hills: !!this.map.terrain, bounds: this.map.bounds, mates: [], spots: [] })
    mapView.blips.clear()
    this.r.gl.domElement.addEventListener('webglcontextlost', this.onLost)
    const take = (snap: Snapshot) => this.onSnapshot(snap)
    if (this.session instanceof NetRoom) this.session.attach(take)
    else this.session.onSnapshot = take
    this.prevFrame = performance.now()
    const loop = (t: number) => {
      if (this.stop) return
      this.raf = requestAnimationFrame(loop)
      const dt = Math.max(0, (t - this.prevFrame) / 1000)
      this.prevFrame = t
      try { this.frame(dt) } catch (e) { this.stop = true; console.error(e); this.hooks.fatal('The game stopped because of an internal error.') }
    }
    this.raf = requestAnimationFrame(loop)
  }
  private readonly onLost = (e: Event) => { e.preventDefault(); this.stop = true; this.hooks.fatal('The browser took the graphics card away from the game. Reload the page to continue.') }
  /** Offline games really stop; online ones only ignore input. */
  pause(on: boolean) { this.pausedAt = on }
  get paused() { return this.pausedAt && this.session.kind === 'local' }
  applySettings() { this.r.applySettings(settings.value) }
  get renderTime() { return this.offset === null ? 0 : this.now - this.offset - INTERP_DELAY }

  // ---- Network ----------------------------------------------------------------------------------
  private onSnapshot(s: Snapshot) {
    const est = this.now - s.t
    if (this.offset === null || Math.abs(est - this.offset) > 0.3) this.offset = est
    else this.offset += (est - this.offset) * (est < this.offset ? 0.25 : 0.015)
    const first = !this.last
    this.last = s
    if (s.roster) this.setRoster(s.roster)
    if (s.world) {
      this.phys.doorOpen.forEach((_, i) => { const o = s.world!.doors.includes(i); this.phys.setDoor(i, o); this.world.setDoor(i, o, true) })
      for (const i of s.world.glass) { this.phys.breakGlass(i); this.world.setGlass(i, true) }
      switchedLights.value = s.world.lightsOff.includes(1) ? 0 : 1
      this.world.pickups.forEach((o, i) => { o.visible = !s.world!.pickups.includes(i) })
    }
    if (s.me) this.reconcile(s, first || s.ev.some((e) => e.e === 'spawn' && e.n === this.session.nid))
    for (const row of s.p) {
      let r = this.remotes.get(row[0]!)
      if (!r) {
        const info = this.roster.get(row[0]!)
        const op = new Operator(this.models, this.mats, this.lookOf(row[0]!))
        r = { op, buf: [], step: 0, probeAt: 0, seen: 0, row: null, name: info?.[1] ?? '', hp: 100, look: lookKey(this.lookOf(row[0]!)), reloading: false, sliding: false }
        this.remotes.set(row[0]!, r)
        this.r.scene.add(op.root)
      }
      r.buf.push({ t: s.t, r: row })
      if (r.buf.length > 24) r.buf.shift()
    }
    this.tape.add(s.t, s.p, s.me ? this.ownRow(s.me) : null, s.ev)
    const end = s.ev.find((e) => e.e === 'kill' && e.v === this.session.nid)
    if (end?.e === 'kill') this.killedBy = end.k && end.k !== end.v && end.w < WPN_BOMB ? { nid: end.k, t: s.t } : null
    this.grenadeBuf.push({ t: s.t, g: s.g })
    if (this.grenadeBuf.length > 12) this.grenadeBuf.shift()
    for (const ev of s.ev) {
      const mine = ('n' in ev && ev.n === this.session.nid) || (ev.e === 'kill' && ev.v === this.session.nid)
      if (DELAYED.has(ev.e) || (!mine && (ev.e === 'shot' || ev.e === 'kill' || ev.e === 'spawn'))) this.late.push({ t: s.t, ev })
      else this.event(ev)
    }
    if (s.tgt) s.tgt.forEach((d, i) => { const t = this.targets[i]; if (t) t.down = !!d })
    if (s.result && !this.finished) { this.finished = true; hud.set({ result: s.result }); this.hooks.result(s.result, this.session.nid) }
  }
  /** Side colours beat personal ones in team modes, so friend and foe differ at a glance. */
  private lookOf(nid: number): Look {
    const row = this.roster.get(nid)
    if (!row) return { costume: 0, uniform: 0 }
    return { costume: (row[12] ?? 0) % COSTUMES.length, uniform: hud.value.teams ? (row[2] === 0 ? 4 : 1) : row[3] ? nid % UNIFORMS.length : row[8] }
  }
  private setRoster(rows: RosterRow[]) {
    this.roster = new Map(rows.map((r) => [r[0], r]))
    this.team = this.roster.get(this.session.nid)?.[2] ?? 0
    for (const [n, r] of this.remotes) {
      const l = this.lookOf(n)
      if (lookKey(l) !== r.look) { r.look = lookKey(l); r.op.setLook(l) }
      r.name = this.roster.get(n)?.[1] ?? r.name
      if (!this.roster.has(n)) { r.op.dispose(); this.remotes.delete(n) }
    }
    this.ladder(rows)
    hud.set({ roster: rows, team: this.team })
  }
  /** This player in the form others see, for the recording. */
  private ownRow(d: NonNullable<Snapshot['me']>): RemoteRow {
    const p = unpackPlayer(d, this.packed), w = p.slots[p.cur as 0 | 1]
    const f = (p.alive ? RF.ALIVE : 0) | (p.sprint > 0.5 ? RF.SPRINT : 0) | (p.grounded ? RF.GROUND : 0) | (p.light ? RF.LIGHT : 0) | (p.ads > 0.5 ? RF.ADS : 0) | (p.magOut ? RF.MAGOUT : 0) | (p.slide > 0 ? RF.SLIDE : 0)
    return [this.session.nid, p.x, p.y, p.z, p.yaw, p.pitch + p.rp, p.h, p.lean, p.vx, p.vz, f, WEAPON_IDS.indexOf(w.id), attachMask(w.attach), p.act, Math.min(1, p.actT / p.actDur), -1, this.roster.get(this.session.nid)?.[9] ?? 0]
  }
  private readonly packed: PlayerState = makePlayerState(makeSlot('mr7', []), makeSlot('c17', []))
  private reconcile(s: Snapshot, spawned: boolean) {
    const p = this.pred, ox = p.x, oy = p.y, oz = p.z, wasAlive = p.alive
    while (this.pending.length && this.pending[0]!.seq <= s.ack) this.pending.shift()
    unpackPlayer(s.me!, p)
    if (spawned) {
      this.endReplay()
      this.killedBy = null
      this.input.yaw = p.yaw
      this.input.pitch = 0
      this.input.resetStance()
      this.pending.length = 0
      this.outbox = []
      this.prevPos.set(p.x, p.y, p.z)
      Object.assign(this.view, p)
      this.rig.snap(p)
      return
    }
    for (const c of this.pending) stepPlayer(p, c, CMD_DT, this.phys)
    if (wasAlive && !p.alive) this.pending.length = 0
    const ex = ox - p.x, ey = oy - p.y, ez = oz - p.z, e = Math.hypot(ex, ey, ez)
    if (e > 1e-3) {
      this.prevPos.x -= ex; this.prevPos.y -= ey; this.prevPos.z -= ez
      if (e < 1.5) this.rig.error.add(_v.set(ex, ey, ez))
      else { this.rig.error.set(0, 0, 0); this.prevPos.set(p.x, p.y, p.z) }
    }
  }

  // ---- Prediction -------------------------------------------------------------------------------
  private readonly sink: StepSink = {
    fire: (s) => {
      const sup = s.weapon.loudness < 25
      this.vm.fire(s.weapon, sup)
      this.rig.shake(clamp(0.05 + s.weapon.recoilUp * 0.055, 0.06, 0.3))
      audio.play(sup ? 'shot_sup' : (`shot_${s.weapon.id}` as Sound), { bus: 'weapons', gain: sup ? 0.6 : 0.9, vary: 0.025 })
      if (!sup) this.fx.light(this.vm.muzzleWorld, 9)
      if (!s.weapon.bolt) this.eject()
      this.rangeStats.shots++
    },
    dry: () => audio.play('dry', { bus: 'weapons', gain: 0.6 }),
    reload: (k) => {
      const m = { start: 'cloth', out: 'mag_out', in: 'mag_in', rack: 'rack', shell: 'shell' } as const
      audio.play(m[k], { bus: 'weapons', gain: 0.6 })
    },
    switch: () => audio.play('switch', { bus: 'weapons', gain: 0.5 }),
    cycle: () => { audio.play(activeWeapon(this.pred).cls === 'Shotgun' ? 'pump' : 'bolt', { bus: 'weapons', gain: 0.65, delay: 0.12 }); window.setTimeout(() => { if (!this.stop) this.eject() }, 380) },
    throw: () => audio.play('cloth', { bus: 'weapons', gain: 0.7 }),
    jump: () => audio.play('cloth', { bus: 'footsteps', gain: 0.5 }),
    slide: () => { this.rig.shake(0.16); audio.play('slide', { bus: 'footsteps', gain: 0.75, vary: 0.08 }) },
    land: (v) => { this.rig.land(v); audio.play('land', { bus: 'footsteps', gain: clamp(v / 9, 0.25, 1) }); this.footstep(this.pred, 0.7, true) },
  }
  private eject() {
    const d = this.vm.ejectDir, k = 1.8 + Math.random() * 0.8
    this.fx.casing(this.vm.ejectWorld, { x: d.x * k + this.pred.vx, y: d.y * k + 0.8, z: d.z * k + this.pred.vz })
  }
  private simulate(dt: number) {
    // Without a host nothing that is done here would count
    if (this.session.link().state !== 'ok') { this.cut = true; return }
    if (this.cut) { this.cut = false; this.acc = 0; this.pending.length = 0; this.outbox = [] }
    this.acc = Math.min(this.acc + dt, 0.12)
    while (this.acc >= CMD_DT) {
      this.acc -= CMD_DT
      const i = this.input.sample()
      const c: Cmd = { seq: ++this.seq, b: i.b, mx: Math.round(i.mx * 1000) / 1000, mz: Math.round(i.mz * 1000) / 1000, yaw: this.input.yaw, pitch: this.input.pitch, slot: i.slot, vt: Math.max(0, this.renderTime) }
      this.prevPos.set(this.pred.x, this.pred.y, this.pred.z)
      const act = this.pred.act
      stepPlayer(this.pred, c, CMD_DT, this.phys, this.sink)
      if (this.pred.act === Act.THROW && act !== Act.THROW) audio.play('pin', { bus: 'weapons', gain: 0.6 })
      if (this.pred.alive) this.pending.push(c)
      if (this.pending.length > 120) this.pending.shift()
      this.outbox.push(c)
    }
    if (this.outbox.length >= 2 || (this.outbox.length && this.session.kind === 'local')) { this.session.send(this.outbox.splice(0, 30)); this.outbox.length = 0 }
  }

  // ---- Events -----------------------------------------------------------------------------------
  private name(nid: number) { return this.roster.get(nid)?.[1] ?? '' }
  private banner(title: string, sub = '') { hud.set({ banner: { n: hud.value.banner.n + 1, title, sub } }) }
  private event(ev: GameEvent) {
    const me = this.session.nid
    // The recording has its own sounds and effects
    if (this.clip && (ev.e === 'shot' || ev.e === 'boom')) return
    switch (ev.e) {
      case 'shot': this.shot(ev); break
      case 'hit': {
        hud.set({ hit: { n: hud.value.hit.n + 1, kill: !!ev.kill, head: ev.part === 'head' } })
        audio.ui(ev.kill ? 'killmark' : ev.part === 'head' ? 'headmark' : 'hitmark', 0.7)
        if (this.map.id === 'range') { this.rangeStats.hits++; if (ev.part === 'head') this.rangeStats.heads++ }
        break
      }
      case 'hurt': {
        this.r.pass.hurt = Math.min(1, this.r.pass.hurt + 0.25 + ev.dmg / 70)
        this.rig.shake(0.25 + ev.dmg / 130)
        const a = Math.atan2(-(ev.x - this.pred.x), -(ev.z - this.pred.z))
        live.hurt.push({ angle: a, t: 1 })
        if (live.hurt.length > 5) live.hurt.shift()
        audio.play('hurt', { bus: 'environment', gain: 0.8 })
        break
      }
      case 'kill': {
        const row: FeedRow = { id: ++this.feedId, killer: ev.k && ev.k !== ev.v ? this.name(ev.k) : '', kteam: this.roster.get(ev.k)?.[2] ?? -1, victim: this.name(ev.v), vteam: this.roster.get(ev.v)?.[2] ?? -1, weapon: weaponName(ev.w), head: !!ev.hs, mine: ev.k === me || ev.v === me }
        hud.set({ feed: [...hud.value.feed, row].slice(-5) })
        window.setTimeout(() => hud.set({ feed: hud.value.feed.filter((f) => f.id !== row.id) }), 6000)
        const mate = hud.value.teams && ev.k !== ev.v && row.kteam === row.vteam, note = this.kills.add(ev, me, this.now, row.victim, mate)
        if (note) hud.set({ notice: { ...note, n: (hud.value.notice?.n ?? 0) + 1 } })
        mapView.blips.delete(ev.v)
        if (ev.v === me) {
          this.deadAt = this.now
          this.deadFrom.copy(this.rig.position)
          // Towards the one who fired; a fall has no direction
          this.deadYaw = ev.dx || ev.dz ? Math.atan2(ev.dx, ev.dz) : this.rig.yaw
          this.spec = 0
          const k = this.last?.p.find((p) => p[0] === ev.k)
          hud.set({ killer: { name: row.killer, weapon: row.weapon, head: row.head, hp: k?.[15] ?? -1 } })
          this.input.release()
          audio.play('radio', { bus: 'ui', gain: 0.5 })
        } else {
          const r = this.remotes.get(ev.v)
          if (r && !this.clip) { r.op.die(ev.dx, ev.dz, r.row?.[4] ?? 0, this.falls, fallOf(ev)); audio.play('land', { at: r.op.root.position, bus: 'environment', gain: 0.8, delay: 0.55 }) }
        }
        break
      }
      case 'spawn': if (ev.n === me) hud.set({ killer: null, spectating: '' }); else { const r = this.remotes.get(ev.n); if (r) { r.op.revive(); r.buf = r.buf.slice(-2) } } break
      case 'door': {
        const d = this.map.doors[ev.i]!
        this.phys.setDoor(ev.i, !!ev.o); this.world.setDoor(ev.i, !!ev.o)
        audio.play('door', { at: { x: d.x, y: d.y + 1, z: d.z }, gain: 0.9 })
        break
      }
      case 'glass': {
        const g = this.map.glass[ev.i]!
        this.phys.breakGlass(ev.i); this.world.setGlass(ev.i, true); this.fx.glass(ev.i)
        audio.play('glass', { at: g, gain: 1, ref: 3 })
        break
      }
      case 'light': {
        switchedLights.value = ev.on
        const s = this.map.switches.find((x) => x.group === ev.g)
        if (s) audio.play('light_switch', { at: s, gain: 0.8 })
        break
      }
      case 'pickup': {
        const o = this.world.pickups[ev.i]!
        o.visible = false
        window.setTimeout(() => { o.visible = true }, ev.back * 1000)
        audio.play('pickup', { at: this.map.pickups[ev.i]!, gain: 0.8 })
        break
      }
      case 'boom': this.boom(ev); break
      case 'throw': break
      case 'bomb': {
        if (ev.what === 'take' && ev.n === me) this.banner('You have the charge', 'Plant it at site A or B')
        if (ev.what === 'plant') { if (hud.value.mode !== 'training') this.banner('Charge planted', hud.value.attacking ? 'Protect it' : 'Find it and defuse it'); audio.ui('radio', 0.7) }
        if (ev.what === 'defuse') audio.ui('radio', 0.7)
        if (ev.what === 'plant' && this.last?.m.bomb) audio.play('plant', { at: this.last.m.bomb, gain: 0.9 })
        break
      }
      case 'round': this.banner(ev.win === this.team ? 'Round won' : 'Round lost', ev.why); audio.ui('radio', 0.7); break
      case 'phase':
        if (ev.p === 'live' && this.map.id !== 'range') this.banner(hud.value.mode === 'snd' ? `Round ${this.last?.m.round ?? 1}` : 'Go', hud.value.mode === 'snd' ? (this.last?.m.attackers === this.team ? 'Plant the charge' : 'Defend the sites') : '')
        break
      case 'reset':
        this.phys.doorOpen.forEach((o, i) => { if (o) { this.phys.setDoor(i, false); this.world.setDoor(i, false, true) } })
        this.phys.resetGlass()
        this.map.glass.forEach((_, i) => this.world.setGlass(i, false))
        switchedLights.value = 1
        this.world.pickups.forEach((o) => { o.visible = true })
        this.fx.clear()
        break
      case 'target': if (ev.i >= 0) { this.rangeStats.last = ev.d; audio.play('hit_metal0', { at: this.map.targets[ev.i], gain: 0.7, rate: 1.4 }) } break
    }
  }
  /** `viewer` is the one whose eyes the picture shows. */
  private shot(ev: Extract<GameEvent, { e: 'shot' }>, viewer = this.session.nid) {
    const mine = ev.n === viewer, o = new Vector3(...ev.o)
    const from = new Vector3()
    if (mine) from.copy(this.vm.muzzleWorld)
    else {
      if (!ev.sup && !this.clip && (!hud.value.teams || this.roster.get(ev.n)?.[2] !== this.team)) mapView.blips.set(ev.n, { x: o.x, z: o.z, t: this.now })
      const op = ev.n === this.session.nid ? this.ghost : this.remotes.get(ev.n)?.op, id = WEAPON_IDS[ev.w]!
      if (op?.root.visible) {
        from.copy(op.muzzle)
        op.fire()
        if (!ev.sup) { this.fx.flash(from, op.aimDir, id === 'c17' ? 0.8 : 1.2); this.fx.light(from, 8) }
      } else from.copy(o)
      const d = o.distanceTo(this.rig.position)
      audio.play(ev.sup ? 'shot_sup' : (`shot_${id}` as Sound), { at: o, bus: 'weapons', gain: ev.sup ? 0.7 : 1.1, ref: ev.sup ? 2.5 : 8, vary: 0.03 })
      if (d > 45 && !ev.sup) audio.play('shot_far', { at: o, bus: 'weapons', gain: 0.6, ref: 25 })
    }
    const said = new Set<string>()
    ev.h.forEach((h, i) => {
      const to = new Vector3(h[0], h[1], h[2])
      if (!ev.sup && (i === 0 || i % 4 === 0) && (mine ? Math.random() < 0.45 : true)) this.fx.tracer(from, to)
      const s = this.fx.impact(h)
      if (s && !said.has(s)) {
        said.add(s)
        const n = Math.random() < 0.5 ? 0 : 1
        const name = ({ concrete: `hit_concrete${n}`, metal: `hit_metal${n}`, wood: 'hit_wood', dirt: 'hit_dirt', glass: 'hit_concrete1', flesh: 'hit_flesh' } as Record<Surface, Sound>)[s]
        audio.play(name, { at: to, bus: 'weapons', gain: 0.55 })
      }
      if (!mine && i === 0) {
        // Crack of a round passing close by
        const e = this.rig.position, l = o.distanceTo(to), dir = _v.copy(to).sub(o).divideScalar(l || 1), along = _w.copy(e).sub(o).dot(dir)
        if (along > 3 && along < l + 1.5) { const near = _w.copy(o).addScaledVector(dir, along); if (near.distanceTo(e) < 1.8) { audio.play('whiz', { at: near, bus: 'weapons', gain: 0.8, vary: 0.2 }); this.rig.shake(0.1) } }
      }
    })
  }
  private boom(ev: Extract<GameEvent, { e: 'boom' }>) {
    this.fx.explosion(ev, !!ev.big)
    const d = dist(ev, this.rig.position)
    audio.play('boom', { at: { x: ev.x, y: ev.y + 0.3, z: ev.z }, bus: 'weapons', gain: 1.2, ref: 7 })
    if (d > 30) audio.play('boom_far', { at: ev, bus: 'weapons', gain: 0.7, ref: 25 })
    this.rig.shake(clamp(1.1 - d / (ev.big ? 40 : 18), 0, 1))
  }
  /** The last recording used. The next one always differs. */
  private foot = 0
  private footstep(p: Vec3, gain: number, mine: boolean) {
    const g = this.phys.ray({ x: p.x, y: p.y + 0.3, z: p.z }, { x: 0, y: -1, z: 0 }, 0.9)
    if (!g) return
    const s = surfaceOf(g.mat), k = s === 'metal' || s === 'wood' || s === 'dirt' ? s : 'concrete'
    audio.play(`foot_${k}${(this.foot = (this.foot + 1 + Math.floor(Math.random() * 4)) % 5)}` as Sound, { ...(mine ? {} : { at: { x: p.x, y: p.y + 0.1, z: p.z } }), bus: 'footsteps', gain: gain * (mine ? 0.4 : 1.15), vary: 0.12, ref: 2.4 })
  }

  private slideDust(dt: number, p: Vec3, vx: number, vz: number) {
    if (Math.random() > dt * 45) return
    const g = this.phys.ray({ x: p.x, y: p.y + 0.3, z: p.z }, { x: 0, y: -1, z: 0 }, 0.9)
    if (g) this.fx.scuff({ x: p.x + vx * 0.06, y: p.y + 0.05, z: p.z + vz * 0.06 }, vx, vz, surfaceOf(g.mat))
  }

  // ---- Frame ------------------------------------------------------------------------------------
  private frame(real: number) {
    const paused = this.paused, dt = Math.min(real, 0.1)
    if (!paused) this.now += real
    const p = this.pred, v = this.view, s = settings.value
    this.input.frame(dt)
    this.session.update(real, paused)
    if (this.stop) return
    if (!paused && this.last && !this.finished) this.simulate(dt)
    if (paused) { this.r.render(this.now, this.showGun, this.sunlit); this.perf(real); return }

    // View state between two commands
    Object.assign(v, p)
    const a = clamp(this.acc / CMD_DT, 0, 1)
    v.x = lerp(this.prevPos.x, p.x, a); v.y = lerp(this.prevPos.y, p.y, a); v.z = lerp(this.prevPos.z, p.z, a)
    v.yaw = this.input.yaw
    v.pitch = this.input.pitch
    const w = activeWeapon(v), slot = v.slots[v.cur as 0 | 1]
    const aim = aimAngles(v, w)
    this.input.ads = v.ads
    this.input.slotNow = v.act === Act.SWITCH ? v.next + 1 : v.cur + 1
    this.input.zoom = lerp(1, w.adsFov, v.ads)
    const scoped = v.alive && v.ads > 0.86 && slot.attach.includes('scope4')
    if (!this.clip) this.rig.update(this.r.camera, v, aim, w, s, dt, this.now, this.r.pass.blur)
    while (this.late.length && (this.late[0]!.t <= this.renderTime || this.late.length > 200)) this.event(this.late.shift()!.ev)
    if (this.clip) this.playReplay(dt, s)
    else this.updateRemotes(dt)
    this.help(dt, v, aim)
    if (!v.alive && !this.clip) { this.deathCam(dt); this.maybeReplay() }

    // Own footsteps, locked to the camera's step
    const ph = Math.floor((v.bob * (v.sprint > 0.5 ? 2 : v.stance === 2 ? 3 : 2.35)) / Math.PI)
    if (ph !== this.step) {
      const sp = Math.hypot(v.vx, v.vz)
      if (v.grounded && v.alive && sp > 0.4 && Math.abs(ph - this.step) < 3) {
        if (v.stance === 2) audio.play('cloth', { bus: 'footsteps', gain: 0.35 })
        else this.footstep(v, sp > 5 ? 1.1 : sp > 3.5 ? 0.8 : v.stance === 1 ? 0.25 : 0.35, true)
      }
      this.step = ph
    }

    if (v.slide > 0 && v.alive) this.slideDust(dt, v, v.vx, v.vz)

    const cam = this.r.camera, eye = eyePos(v)
    this.lighting(dt, cam.position)
    const dir = dirFromAngles(aim.yaw, aim.pitch)
    const wall = this.phys.ray(eye, dir, 1)
    if (v.alive) {
      const row = this.roster.get(this.session.nid)
      this.vm.setWeapon(slot.id, slot.attach, row?.[9] ?? 0)
      this.vm.update(v, w, this.rig, aim, dt, this.now, scoped, wall?.t ?? 9, s.bodycam.sway)
    }
    if (!this.clip) this.vm.hide(!v.alive || scoped)
    this.torches(v, dir)
    this.updateObjects(dt)
    this.fx.update(dt, cam.position, this.r.pass.target.height)
    this.world.update(dt, cam.position.x, cam.position.z)

    const f = _v.set(0, 0, -1).applyQuaternion(cam.quaternion), u = _w.set(0, 1, 0).applyQuaternion(cam.quaternion)
    audio.listener(cam.position, f, u, dt)
    const low = v.alive && v.hp < 35 ? 1 - v.hp / 35 : 0
    const pulse = low ? 0.25 * low + 0.12 * low * Math.sin(this.now * 7) : 0
    this.r.pass.hurt = Math.max(pulse, this.r.pass.hurt - dt * 1.1)
    this.r.pass.dead += ((v.alive || this.spec || this.clip ? 0 : 1) - this.r.pass.dead) * Math.min(1, dt * 3)
    if (low && Math.floor(this.now * 1.2) !== Math.floor((this.now - dt) * 1.2)) audio.play('heart', { bus: 'environment', gain: 0.5 + low * 0.4 })
    if (v.stamina < 0.25 && Math.floor(this.now / 2.2) !== Math.floor((this.now - dt) / 2.2)) audio.play('breath', { bus: 'footsteps', gain: 0.5 })
    this.r.govern(real)
    this.r.render(this.now, this.showGun, this.sunlit)
    this.tutorial?.update(dt, { p: this.pred, yaw: this.input.yaw, pitch: this.input.pitch, hits: this.rangeStats.hits, use: this.last?.use ?? 0, planted: this.last?.m.bomb?.state === 'planted' })
    this.updateHud(real, v, w, scoped || this.clipScoped, eye, dir)
    this.perf(real)
  }
  private get showGun() { return this.view.alive || !!this.clip }

  private perf(real: number) {
    this.fpsN++; this.fpsT += real
    if (this.fpsT < 0.5) return
    const i = this.r.gl.info.render, l = this.session.link(), t = this.r.pass.target
    hud.set({ perf: { fps: Math.round(this.fpsN / this.fpsT), ms: Math.round((this.fpsT / this.fpsN) * 10000) / 10, ping: l.ping, late: Math.round(l.late * 100), res: `${t.width}×${t.height}`, calls: i.calls, tris: i.triangles }, link: l.state })
    this.fpsN = 0; this.fpsT = 0
  }

  private rung = 0
  /** Gun Game: tells about the weapon that was just handed over. */
  private ladder(rows: RosterRow[]) {
    if (hud.value.mode !== 'gun') return
    const now = gunStep(rows.find((r) => r[0] === this.session.nid)?.[4] ?? 0, hud.value.limit)
    if (now > this.rung && now < GUN_LADDER.length) { this.banner(WEAPONS[GUN_LADDER[now]!].name, now === GUN_LADDER.length - 1 ? 'The last one' : `Weapon ${now + 1} of ${GUN_LADDER.length}`); audio.play('switch', { bus: 'weapons', gain: 0.6 }) }
    this.rung = now
  }

  private readonly lum = (c: Color) => c.r * 0.3 + c.g * 0.59 + c.b * 0.11
  private lighting(dt: number, at: Vector3) {
    if (this.now >= this.probeAt) {
      this.probeAt = this.now + 0.12
      this.world.baker.probe(at, this.probeTarget, switchedLights.value)
      this.sunTarget = this.world.baker.sunlit(at) ? 1 : 0
    }
    const k = Math.min(1, dt * 7)
    this.viewProbe.value.lerp(this.probeTarget, k)
    this.sunlit += (this.sunTarget - this.sunlit) * k
    // The recorder's automatic exposure: quick to darken, slow to open up
    const lum = this.lum(this.viewProbe.value) + this.sunlit * this.r.sun.intensity * 0.22
    const want = lerp(1.1, clamp(1.75 / Math.pow(lum + 0.1, 0.7), 0.7, 3.4), settings.value.bodycam.exposure) * (settings.value.graphics.look === 'clear' ? 1.12 : 1)
    if (!this.exposure) { this.exposure = want; this.viewProbe.value.copy(this.probeTarget); this.sunlit = this.sunTarget }
    this.exposure += (want - this.exposure) * Math.min(1, dt * (want < this.exposure ? 3.2 : 1.4))
    this.r.pass.exposure = this.exposure
  }

  private readonly sample = (r: Remote, t: number): RemoteRow | null => {
    const b = r.buf
    if (!b.length) return null
    const last = b[b.length - 1]!
    if (t > last.t + 0.35) return null
    if (t >= last.t) return last.r
    if (t < b[0]!.t) return b[0]!.r
    for (let i = b.length - 1; i > 0; i--) {
      const p = b[i - 1]!, n = b[i]!
      if (t < p.t) continue
      const k = (t - p.t) / (n.t - p.t), o = [...n.r]
      if (n.t - p.t > 0.4 || Math.hypot(n.r[1]! - p.r[1]!, n.r[3]! - p.r[3]!) > 2.5) return n.r
      // States change when their snapshot is reached, together with the events of it
      o[10] = p.r[10]!
      for (const j of [1, 2, 3, 6, 7, 8, 9]) o[j] = lerp(p.r[j]!, n.r[j]!, k)
      o[4] = lerpAngle(p.r[4]!, n.r[4]!, k)
      o[5] = lerp(p.r[5]!, n.r[5]!, k)
      if (p.r[13] === n.r[13] && n.r[14]! >= p.r[14]!) o[14] = lerp(p.r[14]!, n.r[14]!, k)
      return o
    }
    return b[0]!.r
  }
  private updateRemotes(dt: number) {
    const t = this.renderTime, eye = this.r.camera.position
    for (const r of this.remotes.values()) {
      const row = this.sample(r, t)
      r.op.root.visible = !!row
      r.row = row
      if (!row) continue
      const alive = !!(row[10]! & RF.ALIVE)
      if (!alive && !r.op.dead) r.op.die(Math.sin(row[4]!), Math.cos(row[4]!), row[4]!, this.falls)
      if (alive && r.op.dead) r.op.revive()
      if (row[15]! >= 0) r.hp = row[15]!
      const far = Math.hypot(row[1]! - eye.x, row[3]! - eye.z)
      r.op.update({ x: row[1]!, y: row[2]!, z: row[3]!, yaw: row[4]!, pitch: row[5]!, h: row[6]!, lean: row[7]!, vx: alive ? row[8]! : 0, vz: alive ? row[9]! : 0, flags: row[10]!, weapon: row[11]!, attach: row[12]!, act: row[13]!, actT: row[14]!, skin: row[16]! }, dt)
      if (this.now > r.probeAt) {
        r.probeAt = this.now + 0.15 + Math.random() * 0.1
        this.world.baker.probe({ x: row[1]!, y: row[2]! + (alive ? row[6]! * 0.7 : 0.3), z: row[3]! }, _c, switchedLights.value)
        r.op.probe.value.lerp(_c, 0.6)
      }
      const sp = Math.hypot(row[8]!, row[9]!)
      const sliding = alive && !!(row[10]! & RF.SLIDE)
      if (sliding && far < 40) {
        if (!r.sliding) audio.play('slide', { at: { x: row[1]!, y: row[2]! + 0.1, z: row[3]! }, bus: 'footsteps', gain: 1.1, vary: 0.08, ref: 3 })
        this.slideDust(dt, { x: row[1]!, y: row[2]!, z: row[3]! }, row[8]!, row[9]!)
      }
      r.sliding = sliding
      if (alive && !sliding && row[10]! & RF.GROUND && sp > 0.5 && far < 40) {
        if (r.op.steps !== r.step) this.footstep({ x: row[1]!, y: row[2]!, z: row[3]! }, sp > 5 ? 1.2 : sp > 3.4 ? 0.85 : 0.22, false)
      }
      r.step = r.op.steps
      if (row[13] === Act.RELOAD && far < 14 && !r.reloading) audio.play('mag_out', { at: r.op.muzzle, bus: 'weapons', gain: 0.5, delay: 0.4 });
      r.reloading = row[13] === Act.RELOAD
    }
  }

  private help(dt: number, v: PlayerState, aim: { yaw: number; pitch: number }) {
    const k = settings.value.touch.assist, t = this.input.touch
    let found: Aimed | null = null
    if (k > 0 && this.input.usingTouch && v.alive && v.sprint < 0.5) {
      const eye = eyePos(v), list: AssistTarget[] = []
      for (const [n, r] of this.remotes) {
        const q = r.row
        if (!q || !(q[10]! & RF.ALIVE) || (hud.value.teams && this.roster.get(n)?.[2] === this.team)) continue
        list.push({ id: n, at: { x: q[1]!, y: q[2]! + q[6]! * 0.55, z: q[3]! }, half: q[6]! * 0.45 })
      }
      this.targets.forEach((o, i) => { if (!o.down) list.push({ id: -1 - i, at: { x: o.o.position.x, y: o.o.position.y + 1.1, z: o.o.position.z }, half: 0.7 }) })
      found = aimedAt(eye, aim.yaw, aim.pitch, list, (p) => this.phys.los(eye, p))
    }
    const d = this.assist.update(found, k, t.looking || t.held.size > 0 || t.mx !== 0 || t.mz !== 0, dt)
    this.input.drag = this.assist.drag
    if (d.yaw || d.pitch) this.input.turn(d.yaw, d.pitch)
  }

  /** After the own fall: shows the kill again the way the other one saw it. */
  private maybeReplay() {
    // By the clock of the host, because the respawn does not wait for a device that draws slowly
    const k = this.killedBy, t = k ? (this.last?.t ?? 0) - k.t : 0
    if (!k || t < REPLAY_DELAY || !settings.value.hud.replay || this.finished || this.last?.m.phase === 'ended') return
    this.killedBy = null
    const resp = this.last?.resp ?? -1, c = this.tape.cut(k.nid, k.t, resp < 0 ? 4 : resp - 0.1)
    if (!c) return
    this.clip = { ...c, at: c.from, eyes: new Eyes() }
    this.ghost ??= new Operator(this.models, this.mats, this.lookOf(this.session.nid))
    this.ghost.setLook(this.lookOf(this.session.nid))
    this.r.scene.add(this.ghost.root)
    for (const r of this.remotes.values()) { r.op.root.visible = false; if (r.op.dead) r.op.revive() }
    this.rig.cutTo(this.tape.at(c.from).get(k.nid)!)
    this.input.release()
    this.skipHeld = true
    hud.set({ replay: this.name(k.nid) })
  }
  private skipHeld = true
  private clipScoped = false
  private endReplay() {
    if (!this.clip) return
    this.clip = null
    this.clipScoped = false
    this.ghost?.root.removeFromParent()
    if (this.ghost?.dead) this.ghost.revive()
    for (const r of this.remotes.values()) if (r.op.dead) r.op.revive()
    this.vm.hide(true)
    hud.set({ replay: '' })
  }
  private playReplay(dt: number, s: Settings) {
    const c = this.clip!, from = c.at, press = !!(this.input.sample().b & 1), me = this.session.nid
    if (press && !this.skipHeld) { this.endReplay(); return }
    this.skipHeld = press
    c.at += dt
    if (c.at >= c.to) { this.endReplay(); return }
    const rows = this.tape.at(c.at), eyes = rows.get(c.killer)
    if (!eyes) { this.endReplay(); return }
    const p = c.eyes.follow(eyes, dt), w = activeWeapon(p), aim = { yaw: p.yaw, pitch: p.pitch }, scoped = p.ads > 0.86 && p.slots[0].attach.includes('scope4')
    this.rig.update(this.r.camera, p, aim, w, s, dt, this.now, this.r.pass.blur)
    const body = (n: number) => (n === me ? this.ghost : this.remotes.get(n)?.op)
    for (const [n, r] of this.remotes) if (!rows.has(n)) r.op.root.visible = false
    for (const [n, r] of rows) {
      const op = body(n)
      if (!op) continue
      op.root.visible = n !== c.killer
      const alive = !!(r[10]! & RF.ALIVE)
      if (alive && op.dead) op.revive()
      op.update({ x: r[1]!, y: r[2]!, z: r[3]!, yaw: r[4]!, pitch: r[5]!, h: r[6]!, lean: r[7]!, vx: r[8]!, vz: r[9]!, flags: r[10]!, weapon: r[11]!, attach: r[12]!, act: r[13]!, actT: r[14]!, skin: r[16]! }, dt)
      if (n !== c.killer) { this.world.baker.probe({ x: r[1]!, y: r[2]! + 1, z: r[3]! }, _c, switchedLights.value); op.probe.value.lerp(_c, 0.3) }
    }
    const dir = dirFromAngles(aim.yaw, aim.pitch), wall = this.phys.ray(eyePos(p), dir, 1)
    this.vm.setWeapon(p.slots[0].id, p.slots[0].attach, eyes[16]!)
    this.vm.update(p, w, this.rig, aim, dt, this.now, scoped, wall?.t ?? 9, s.bodycam.sway)
    this.vm.hide(scoped)
    for (const ev of this.tape.between(from, c.at)) {
      if (ev.e === 'shot') {
        if (ev.n === c.killer) { this.vm.fire(w, !!ev.sup); this.rig.shake(0.12) }
        this.shot(ev, c.killer)
      } else if (ev.e === 'boom') this.boom(ev)
      else if (ev.e === 'kill') body(ev.v)?.die(ev.dx, ev.dz, rows.get(ev.v)?.[4] ?? 0, this.falls, fallOf(ev))
    }
    this.clipScoped = scoped
  }

  private deathCam(dt: number) {
    const cam = this.r.camera, t = this.now - this.deadAt
    this.r.pass.blur.set(0, 0)
    const mates = [...this.remotes.entries()].filter(([, r]) => r.row && r.row[10]! & RF.ALIVE && r.row[15]! >= 0)
    if (hud.value.mode === 'snd' && t > 2.4 && mates.length) {
      const press = !!(this.input.sample().b & 1)
      if (press && !this.specHeld) this.spec++
      this.specHeld = press
      const [, m] = mates[this.spec % mates.length]!
      if (!this.spec) this.spec = mates.length
      const row = m.row!, yaw = row[4]!, d = dirFromAngles(yaw, clamp(row[5]!, -0.6, 0.5))
      const head = { x: row[1]! + Math.cos(yaw) * 0.45, y: row[2]! + row[6]! - 0.05, z: row[3]! - Math.sin(yaw) * 0.45 }
      const hit = this.phys.ray(head, { x: -d.x, y: -d.y, z: -d.z }, 2.4)
      const back = hit ? Math.max(0.2, hit.t - 0.15) : 2.2
      cam.position.lerp(_v.set(head.x - d.x * back, head.y - d.y * back + 0.1, head.z - d.z * back), Math.min(1, dt * 14))
      cam.rotation.set(row[5]! * 0.9, yaw, 0, 'YXZ')
      if (hud.value.spectating !== m.name) hud.set({ spectating: m.name })
      return
    }
    // The camera goes down with its wearer and keeps recording.
    const k = 1 - Math.pow(1 - clamp(t / 0.75, 0, 1), 3), floor = this.phys.ray({ x: this.pred.x, y: this.pred.y + 0.8, z: this.pred.z }, { x: 0, y: -1, z: 0 }, 6)
    const y = (floor?.y ?? this.pred.y) + 0.2
    cam.position.set(this.deadFrom.x, lerp(this.deadFrom.y, y, k * k), this.deadFrom.z)
    const turn = clamp((t - 0.35) / 0.9, 0, 1)
    cam.rotation.set(lerp(this.rig.pitch, 0.1, k), lerpAngle(this.rig.yaw, this.deadYaw, turn * turn * (3 - 2 * turn)), k * 0.5 + Math.sin(t * 1.3) * 0.004, 'YXZ')
    if (Math.abs(cam.fov - settings.value.graphics.fov) > 0.5) { cam.fov = settings.value.graphics.fov; cam.updateProjectionMatrix() }
  }

  private torches(v: PlayerState, dir: Vec3) {
    const list = this.r.torches, on: { p: Vec3; d: Vec3 }[] = []
    if (v.light && v.alive) on.push({ p: this.vm.muzzleWorld, d: dir })
    for (const r of [...this.remotes.values()].filter((x) => x.row && x.row[10]! & RF.LIGHT && x.row[10]! & RF.ALIVE).sort((a, b) => a.op.root.position.distanceToSquared(this.rig.position) - b.op.root.position.distanceToSquared(this.rig.position))) on.push({ p: r.op.muzzle, d: r.op.aimDir })
    list.forEach((l, i) => {
      const o = on[i]
      l.intensity = o ? 26 : 0
      if (!o) return
      l.position.set(o.p.x, o.p.y, o.p.z)
      l.target.position.set(o.p.x + o.d.x * 5, o.p.y + o.d.y * 5, o.p.z + o.d.z * 5)
    })
  }

  private updateObjects(dt: number) {
    const t = Math.max(0, this.renderTime)
    this.map.targets.forEach((d, i) => {
      const o = this.targets[i]!, p = targetPos(d, t)
      const down = o.down || !targetUp(d, t)
      o.fold += ((down ? 1 : 0) - o.fold) * Math.min(1, dt * 14)
      o.o.position.set(p.x, p.y, p.z)
      o.o.rotation.x = -o.fold * 1.45
    })
    // Grenades
    const b = this.grenadeBuf
    let i = b.length - 1
    while (i > 0 && b[i - 1]!.t > t) i--
    const cur = b[i], prev = b[i - 1]
    const list = (cur?.g ?? []).map(([id, x, y, z]) => {
      const q = prev?.g.find((g) => g[0] === id), k = q && cur ? clamp((t - prev!.t) / (cur.t - prev!.t), 0, 1) : 1
      return [id, q ? { x: lerp(q[1], x, k), y: lerp(q[2], y, k), z: lerp(q[3], z, k) } : { x, y, z }] as const
    })
    this.fx.setGrenades(list, dt)
    // Charge
    const m = this.last?.m.bomb
    const lying = m && (m.state === 'planted' || (m.state === 'dropped' && (m.x || m.z)))
    this.bomb.visible = !!lying
    this.bombSpot = lying ? m : null
    if (lying) this.bomb.position.set(m.x, m.y, m.z)
    if (m?.state === 'planted' && this.now > this.nextBeep) { this.nextBeep = this.now + clamp(m.left / 32, 0.12, 1); audio.play('beep', { at: { x: m.x, y: m.y + 0.2, z: m.z }, gain: 0.9, ref: 4, vary: 0 }); this.fx.light({ x: m.x, y: m.y + 0.35, z: m.z }, 1, 0.09, 0xff3020) }
  }

  // ---- HUD --------------------------------------------------------------------------------------
  private prompt(eye: Vec3): string {
    const p = this.pred, m = this.last?.m
    if (!p.alive || !m) return ''
    if (m.bomb && m.phase === 'live') {
      if (m.bomb.state === 'carried' && m.bomb.carrier === this.session.nid && this.map.sites.some((s) => distXZ(s, p) < s.r && Math.abs(s.y - p.y) < 1.6)) return 'Hold to plant'
      if (m.bomb.state === 'planted' && m.attackers !== this.team && dist(p, m.bomb) < 1.8) return 'Hold to defuse'
    }
    const f = dirFromAngles(p.yaw, 0)
    let best = USE_RANGE, text = ''
    const look = (x: number, z: number, y: number, t: string) => { const dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz); if (d < best && Math.abs(y - eye.y) < 1.6 && (d < 0.7 || (dx * f.x + dz * f.z) / d > 0.35)) { best = d; text = t } }
    this.map.doors.forEach((d, i) => look(d.x, d.z, d.y + 1.1, this.phys.doorOpen[i] ? 'Close door' : 'Open door'))
    this.map.switches.forEach((s) => look(s.x, s.z, s.y, 'Lights'))
    return text
  }
  private updateHud(dt: number, v: PlayerState, w: WeaponConfig, scoped: boolean, eye: Vec3, dir: Vec3) {
    const cam = this.r.camera
    live.spread = (Math.tan((currentSpread(v, w) * Math.PI) / 180) / Math.tan((cam.fov * Math.PI) / 360)) * 0.5
    live.heading = this.rig.yaw
    for (const h of live.hurt) h.t -= dt * 0.8
    while (live.hurt.length && live.hurt[0]!.t <= 0) live.hurt.shift()
    this.placeMarkers(eye, dir)
    this.updateMap(v)
    this.uiAt -= dt
    if (this.uiAt > 0) return
    this.uiAt = 0.066
    const s = this.last, slot = v.slots[v.cur as 0 | 1]
    if (!s) return
    const mode = hud.value.mode, sc = s.m.score
    let score = sc
    if (mode === 'ffa' || mode === 'gun') { const mine = this.roster.get(this.session.nid)?.[4] ?? 0; score = [mine, Math.max(0, ...[...this.roster.values()].filter((r) => r[0] !== this.session.nid).map((r) => r[4]))] }
    const same = (a: readonly number[], b: readonly number[]) => a[0] === b[0] && a[1] === b[1]
    const ps = this.rangeStats, pr = hud.value.range
    hud.set({
      hp: Math.ceil(v.hp), alive: v.alive, stamina: Math.round(v.stamina * 50) / 50, stance: v.stance, slide: v.slide > 0 ? 2 : canSlide(v) ? 1 : 0, weapon: w.name, mag: slot.mag, reserve: slot.reserve, cap: resolveWeapon(slot.id, slot.attach).mag, nades: v.nades, light: v.light, hasLight: slot.attach.includes('flashlight'),
      reloading: v.act === Act.RELOAD ? Math.round(clamp(v.actT / v.actDur, 0.01, 1) * 40) / 40 : 0, shells: w.shellReload, slot: v.cur + 1,
      phase: s.m.phase, left: Math.max(0, Math.ceil(s.m.bomb?.state === 'planted' ? s.m.bomb.left : s.m.left)), ...(same(score, hud.value.score) ? {} : { score }), round: s.m.round, attacking: s.m.attackers === this.team, bomb: s.m.bomb?.state ?? 'none', carrying: mode === 'snd' && s.m.bomb?.carrier === this.session.nid && s.m.bomb.state === 'carried',
      use: s.use, prompt: this.prompt(eye), respawn: s.resp < 0 ? -1 : Math.ceil(s.resp), scoped, ads: v.ads > 0.5, scores: this.input.scores || this.input.scoresOpen, mapOpen: this.input.mapOpen,
      ...(ps.hits !== pr.hits || ps.shots !== pr.shots || ps.last !== pr.last ? { range: { ...ps } } : {}),
    })
  }
  private updateMap(v: PlayerState) {
    mapView.x = v.x; mapView.y = v.y; mapView.z = v.z; mapView.yaw = this.rig.yaw; mapView.now = this.now; mapView.team = this.team
    mapView.mates.length = 0
    // Health is only sent for team-mates
    for (const { row } of this.remotes.values()) if (row && row[15]! >= 0 && row[10]! & RF.ALIVE) mapView.mates.push({ x: row[1]!, z: row[3]! })
    mapView.spots.length = 0
    if (hud.value.mode !== 'snd') return
    const planted = this.last?.m.bomb?.state === 'planted'
    if (!planted) for (const s of this.map.sites) mapView.spots.push({ x: s.x, z: s.z, name: s.name, hot: false })
    if (this.bombSpot) mapView.spots.push({ x: this.bombSpot.x, z: this.bombSpot.z, name: '', hot: true })
  }
  resetRange() { this.rangeStats = { hits: 0, shots: 0, heads: 0, last: 0 }; hud.set({ range: { ...this.rangeStats } }) }

  private placeMarkers(eye: Vec3, dir: Vec3) {
    const cam = this.r.camera
    _m.multiplyMatrices(cam.projectionMatrix, _m2.copy(cam.matrixWorld).invert())
    const k = lensOf(settings.value) * 0.42, asp = cam.aspect, nn = asp * asp + 1
    let n = 0
    const put = (id: string, text: string, kind: Marker['kind'], x: number, y: number, z: number, show: boolean) => {
      const m = (markers[n] ??= { id, text, kind, x: 0, y: 0, dist: 0, show })
      n++
      m.id = id; m.text = text; m.kind = kind
      m.dist = Math.hypot(x - eye.x, y - eye.y, z - eye.z)
      _v.set(x, y, z).applyMatrix4(_m2)
      const front = _v.z < -0.2
      _v.applyMatrix4(cam.projectionMatrix)
      // Inverse of the lens: where on the distorted picture does this point end up
      let sx = _v.x, sy = _v.y
      for (let i = 0; i < 4 && k > 0; i++) { const f = (1 + k) / (1 + k * ((sx * sx * asp * asp + sy * sy) / nn)); sx = _v.x * f; sy = _v.y * f }
      m.x = (sx * 0.5 + 0.5) * 100; m.y = (0.5 - sy * 0.5) * 100
      m.show = show && front && Math.abs(sx) < 0.97 && Math.abs(sy) < 0.95
    }
    for (const [id, r] of this.remotes) {
      const row = r.row
      if (!row || row[15]! < 0 || !(row[10]! & RF.ALIVE)) continue
      const h = { x: row[1]!, y: row[2]! + row[6]! + 0.22, z: row[3]! }, d = dist(eye, h)
      const facing = ((h.x - eye.x) * dir.x + (h.y - eye.y) * dir.y + (h.z - eye.z) * dir.z) / d
      put('p' + id, r.name, 'mate', h.x, h.y, h.z, d < 45 && facing > 0.8 && !hud.value.spectating && !this.clip)
    }
    if (this.tutorial?.step === PLANT_STEP) for (const s of this.map.sites) put('s' + s.name, s.name, 'site', s.x, s.y + 1.7, s.z, this.last?.m.bomb?.state !== 'planted')
    if (hud.value.mode === 'snd') {
      const planted = this.last?.m.bomb?.state === 'planted'
      for (const s of this.map.sites) put('s' + s.name, s.name, 'site', s.x, s.y + 1.7, s.z, !planted)
      if (this.bombSpot) put('b', planted ? 'Charge' : 'Dropped charge', 'bomb', this.bombSpot.x, this.bombSpot.y + 0.6, this.bombSpot.z, true)
    }
    markers.length = n
  }

  dispose() {
    this.stop = true
    this.tutorial?.end()
    this.ghost?.dispose()
    cancelAnimationFrame(this.raf)
    this.r.gl.domElement.removeEventListener('webglcontextlost', this.onLost)
    this.session.onSnapshot = null
    void audio.enter(null, null)
    this.remotes.forEach((r) => r.op.dispose())
    this.fx.dispose()
    this.vm.dispose()
    this.free.forEach((f) => f())
    this.world.dispose()
    this.mats.dispose()
    this.phys.dispose()
    this.r.dispose()
  }
}
const _v = new Vector3(), _w = new Vector3(), _c = new Color(), _m = new Matrix4(), _m2 = new Matrix4()
