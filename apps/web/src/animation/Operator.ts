import { AnimationMixer, Bone, Color, Group, Matrix4, Object3D, Quaternion, Sphere, Vector3, SkinnedMesh, type AnimationAction, type Skeleton } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { Act, ATTACH_IDS, lerpAngle, RF, WEAPONS, WEAPON_IDS, wrapAngle, type AttachId, type WeaponId } from '@lowcam/shared'
import type { ModelSet } from '../core/assets'
import type { MaterialLib, Probe } from '../rendering/materials'
import { COSTUMES } from '../settings/settings'
import { WeaponModel } from '../weapons/ViewModel'
import { lookKey, outfit, type Look } from './outfit'
import { Dropped, Ragdoll, type Push, type Ray } from './Ragdoll'

export interface OperatorState { x: number; y: number; z: number; yaw: number; pitch: number; h: number; lean: number; vx: number; vz: number; flags: number; weapon: number; attach: number; act: number; actT: number; skin: number }

/** Metres per cycle (two steps) and the speed each was made for. They share one clock, so the feet stay in step while blending. */
const GAIT = { walk: [1.5, 1.64], jog: [2.15, 3.04], run: [2.68, 4.29], sprint: [3.14, 5.8], crouch_walk: [1.3, 1.64] } as const
const UPRIGHT = ['walk', 'jog', 'run', 'sprint'] as const
/** Ground speed of the crawl. */
const CRAWL = 0.8
/** Clips that repeat although they do not follow the ground speed. */
const LOOPS = new Set(['idle', 'crouch_idle', 'prone_idle', 'prone_crawl', 'fall', 'step', 'slide', ...Object.keys(GAIT)])
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1)

/** A player as others see him: blended body animation, aim-driven spine, and arms that hold the weapon by inverse kinematics. */
export class Operator {
  readonly root = new Group()
  readonly probe: Probe = { value: new Color(0.6, 0.6, 0.6) }
  readonly muzzle = new Vector3()
  readonly aimDir = new Vector3()
  weapon: WeaponModel | null = null
  dead = false
  deadFor = 0
  private readonly body: Object3D
  private readonly mixer: AnimationMixer
  private readonly act = new Map<string, AnimationAction>()
  private readonly weight = new Map<string, number>()
  private readonly bone: Record<string, Bone> = {}
  private readonly hold = new Group()
  private key = ''
  private lower = 0
  private kick = 0
  private swing = 0
  private flinch = 0
  private landT = 0
  private landClip = 'land'
  /** Direction of the feet while standing. They follow a turning body with steps. */
  private feet = 0
  private stepping = false
  private readonly vel = new Vector3()
  private readonly lean = new Vector3()
  private wasAir = false
  private air = 0
  /** Cycles walked so far. The left foot comes down at whole numbers, the right one half way between. */
  private phase = 0
  private readonly skeleton: Skeleton
  private look = ''
  private free: () => void = () => {}

  constructor(private readonly models: ModelSet, private readonly mats: MaterialLib, look: Look) {
    this.body = clone(models.operator)
    this.root.add(this.body)
    const all: SkinnedMesh[] = []
    this.body.traverse((o) => {
      if ((o as Bone).isBone) this.bone[o.name] = o as Bone
      if ((o as SkinnedMesh).isSkinnedMesh) all.push(o as SkinnedMesh)
    })
    // The file holds every costume. Only the bones are kept, the chosen one is put together from shared geometry
    this.skeleton = all[0]!.skeleton
    for (const m of all) m.removeFromParent()
    this.setLook(look)
    this.mixer = new AnimationMixer(this.body)
    for (const c of models.clips) {
      const a = this.mixer.clipAction(c)
      if (!LOOPS.has(c.name)) { a.setLoop(2200, 1); a.clampWhenFinished = true }
      a.play().setEffectiveWeight(0)
      this.act.set(c.name, a)
      this.weight.set(c.name, 0)
    }
    this.root.add(this.hold)
  }
  setLook(l: Look) {
    if (lookKey(l) === this.look) return
    this.look = lookKey(l)
    this.free()
    const camo = (COSTUMES[l.costume] ?? COSTUMES[0]).camo
    const meshes = [...outfit(this.models.operator, l)].map(([kind, g]) => {
      const m = new SkinnedMesh(g, this.mats.soldier(kind, camo, this.probe))
      m.castShadow = m.receiveShadow = true
      // Wide enough for every pose, lying down included, so that nobody disappears at the edge of the picture
      m.boundingSphere = new Sphere(new Vector3(0, 0.9, 0), 2.4)
      m.bind(this.skeleton, new Matrix4())
      m.frustumCulled = !this.limp
      this.body.add(m)
      return m
    })
    this.skins = meshes
    this.free = () => { for (const m of meshes) { m.removeFromParent(); (m.material as { dispose(): void }).dispose() } }
  }
  /** Goes up by one with every foot that comes down. */
  get steps() { return Math.floor(this.phase * 2) }
  private setWeapon(id: WeaponId, attach: AttachId[], skin: number) {
    const key = `${id}|${attach.join()}|${skin}`
    if (key === this.key) return
    this.key = key
    this.weapon?.dispose()
    this.weapon = new WeaponModel(this.models, this.mats, id, attach, skin, this.probe)
    this.weapon.root.traverse((o) => { o.castShadow = this.mats.detailed })
    this.hold.add(this.weapon.root)
  }
  fire() { this.kick = 1 }
  hit() { this.flinch = 1 }
  private limp: Ragdoll | null = null
  private drop: Dropped | null = null
  private readonly pose = new Map<Bone, Quaternion>()
  private skins: SkinnedMesh[] = []
  /** With `ray` the body falls by physics, otherwise it plays one of two recorded falls. */
  die(dx: number, dz: number, yaw: number, ray?: Ray, how: { power: number; head: boolean; lift: number } = { power: 2, head: false, lift: 0 }) {
    if (this.dead) return
    this.dead = true
    this.deadFor = 0
    if (ray) {
      this.root.updateMatrixWorld(true)
      this.pose.clear()
      for (const b of Object.values(this.bone)) this.pose.set(b, b.quaternion.clone())
      const v = v1.copy(this.vel).clampLength(0, 6), push: Push = { dx, dz, ...how, vx: v.x, vy: 0, vz: v.z }
      this.limp = new Ragdoll(this.bone, ray, push)
      this.drop = new Dropped(this.hold, ray, push)
      // It may end up far from where it stood, for example down a staircase
      for (const m of this.skins) m.frustumCulled = false
      return
    }
    // Falls away from the shot
    const front = -Math.sin(yaw) * dx - Math.cos(yaw) * dz
    this.deathClip = front > 0.1 ? 'death_front' : 'death_back'
    this.fallYaw = dx || dz ? (front > 0.1 ? Math.atan2(-dx, -dz) : Math.atan2(dx, dz)) : yaw
    const a = this.act.get(this.deathClip)!
    a.reset().play()
  }
  revive() {
    if (this.limp) {
      this.limp.release()
      this.pose.forEach((q, b) => b.quaternion.copy(q))
      this.limp = this.drop = null
      for (const m of this.skins) m.frustumCulled = true
    }
    this.dead = false; this.hold.visible = true; for (const c of ['death_back', 'death_front']) this.act.get(c)!.setEffectiveWeight(0)
  }
  private deathClip = 'death_back'
  private fallYaw = 0

  update(s: OperatorState, dt: number) {
    this.setWeapon(WEAPON_IDS[s.weapon] ?? 'mr7', ATTACH_IDS.filter((_, i) => s.attach & (1 << i)), s.skin)
    const w = this.weapon!, cfg = WEAPONS[w.id]
    if (this.limp) {
      this.deadFor += dt
      if (!this.limp.done) { this.limp.step(dt); this.limp.apply() }
      this.drop!.step(Math.min(dt, 0.05), this.root.position)
      return
    }
    this.root.position.set(s.x, s.y, s.z)
    const speed = Math.hypot(s.vx, s.vz), slide = !!(s.flags & RF.SLIDE), prone = s.h < 0.95, crouch = !prone && s.h < 1.5, grounded = !!(s.flags & RF.GROUND)
    if (!grounded) this.air += dt
    else { if (this.air > 0.25) { const hard = this.air > 0.62; this.landClip = hard ? 'land_hard' : 'land'; this.landT = hard ? 0.55 : 0.3; this.act.get(this.landClip)!.reset().play() } this.air = 0 }
    this.landT -= dt
    const air = this.air > 0.12
    if (air && !this.wasAir) this.act.get('jump')!.reset().play()
    this.wasAir = air

    // Choose target weights
    const want: Record<string, number> = {}
    if (this.dead) { this.deadFor += dt; want[this.deathClip] = 1 } else if (slide) want.slide = 1
    else if (air && !prone) want[this.air > 0.42 ? 'fall' : 'jump'] = 1
    else if (prone) want[speed > 0.15 ? 'prone_crawl' : 'prone_idle'] = 1
    else if (crouch) { want.crouch_walk = speed < 0.25 ? 0 : Math.min(1, 0.3 + speed); want.crouch_idle = 1 - want.crouch_walk }
    else if (this.landT > 0 && speed < 2) want[this.landClip] = 1
    else if (speed < 0.25) want[this.stepping ? 'step' : 'idle'] = 1
    else {
      // Between two gaits both play, as much of each as the speed asks for
      const i = Math.max(0, UPRIGHT.findLastIndex((g) => speed >= GAIT[g][1])), a = UPRIGHT[i]!, b = UPRIGHT[i + 1]
      const k = b ? Math.min(1, Math.max(0, (speed - GAIT[a][1]) / (GAIT[b][1] - GAIT[a][1]))) : 0, go = Math.min(1, 0.35 + speed * 0.5)
      want[a] = (1 - k) * go
      if (b) want[b] = k
      want.idle = (1 - k) * (1 - go)
    }
    const rate = Math.min(1, dt * (this.dead || slide ? 14 : 9))
    // Legs run along the movement direction; walking backwards plays the cycle in reverse
    const f = -Math.sin(s.yaw) * s.vx - Math.cos(s.yaw) * s.vz, r = Math.cos(s.yaw) * s.vx - Math.sin(s.yaw) * s.vz
    const backwards = f < -0.2
    const legs = speed > 0.3 && !prone && !this.dead ? Math.max(-1, Math.min(1, Math.atan2(-r, Math.abs(f) + 0.001))) * (backwards ? -1 : 1) : 0
    if (speed <= 0.3 && !prone && !air && !this.dead) {
      // Standing: the feet stay where they are until the body has turned too far, then step after it
      let off = wrapAngle(this.feet - s.yaw)
      if (Math.abs(off) > 0.8) this.stepping = true
      if (this.stepping) { off -= Math.sign(off) * Math.min(Math.abs(off), dt * 3.6); if (Math.abs(off) < 0.06) this.stepping = false }
      this.lower = Math.max(-1.1, Math.min(1.1, off))
    } else { this.stepping = false; this.lower += wrapAngle(legs - this.lower) * Math.min(1, dt * 8) }
    this.feet = s.yaw + this.lower
    // The body leans into starts, stops and curves. Small, because hits are judged by the upright shape
    const k = Math.min(1, dt * 7), free = !prone && !air && !slide && !this.dead
    const push = v1.set(s.vx, 0, s.vz).sub(this.vel).multiplyScalar(1 / Math.max(dt, 1e-3)).clampLength(0, 14)
    this.vel.set(s.vx, 0, s.vz)
    this.lean.lerp(free ? push.multiplyScalar(0.011) : push.set(0, 0, 0), k).clampLength(0, 0.085)
    let stride = 0, sum = 0
    for (const g of Object.keys(GAIT) as (keyof typeof GAIT)[]) { const q = want[g] ?? 0; stride += GAIT[g][0] * q * q; sum += q }
    if (sum > 0) this.phase += (speed * dt * (backwards ? -1 : 1)) / Math.max(0.5, stride / sum)
    for (const [n, a] of this.act) {
      const v = this.weight.get(n)!, nv = v + ((want[n] ?? 0) - v) * rate
      this.weight.set(n, nv)
      a.setEffectiveWeight(nv < 0.01 ? 0 : nv)
      if (n in GAIT) { a.setEffectiveTimeScale(0); a.time = (this.phase - Math.floor(this.phase)) * a.getClip().duration } else if (n === 'prone_crawl') a.setEffectiveTimeScale((speed / CRAWL) * (backwards ? -1 : 1))
    }
    this.mixer.update(dt)
    // Falling bodies twist until they lie along the shot
    this.body.rotation.set(0, this.dead ? lerpAngle(s.yaw, this.fallYaw, Math.min(1, this.deadFor / 0.4)) : s.yaw + this.lower, 0)
    const tip = this.lean.length()
    if (tip > 0.002) this.body.quaternion.premultiply(qa.setFromAxisAngle(v1.set(this.lean.z, 0, -this.lean.x).divideScalar(tip), tip))
    if (this.dead) { this.hold.visible = this.deadFor < 0.12; this.root.updateMatrixWorld(true); return }

    // Upper body: undo the leg turn, follow the aim, lean and flinch
    this.kick = Math.max(0, this.kick - dt * 9)
    this.flinch = Math.max(0, this.flinch - dt * 5)
    this.root.updateMatrixWorld(true)
    const right = v1.set(Math.cos(s.yaw), 0, -Math.sin(s.yaw)), fwd = v2.set(-Math.sin(s.yaw), 0, -Math.cos(s.yaw))
    const sprint = !!(s.flags & RF.SPRINT)
    const pitch = prone ? s.pitch * 0.35 : s.pitch
    for (const [b, k] of [['spine', 0.45], ['chest', 0.55]] as const) {
      this.turn(this.bone[b]!, Y, -this.lower * k)
      this.turn(this.bone[b]!, right, pitch * k * 0.75 + this.flinch * 0.1 * k)
      this.turn(this.bone[b]!, fwd, s.lean * 0.42 * k)
    }
    this.turn(this.bone.head!, right, pitch * 0.35)
    this.root.updateMatrixWorld(true)

    // Weapon position relative to the chest
    const chest = v3.setFromMatrixPosition(this.bone.arm_r!.matrixWorld).add(v4.setFromMatrixPosition(this.bone.arm_l!.matrixWorld)).multiplyScalar(0.5)
    const pistol = cfg.slot === 'secondary', ads = !!(s.flags & RF.ADS)
    const q = qa.setFromAxisAngle(Y, s.yaw)
    q.multiply(qb.setFromAxisAngle(X, sprint && !pistol ? -0.55 : pitch + this.kick * 0.05))
    if (sprint && !pistol) q.multiply(qb.setFromAxisAngle(Y, 0.75))
    const busy = s.act === Act.RELOAD || s.act === Act.SWITCH
    if (busy) q.multiply(qb.setFromAxisAngle(X, -0.35)).multiply(qb.setFromAxisAngle(Z, -0.3))
    q.multiply(qb.setFromAxisAngle(Z, -s.lean * 0.3))
    // The weapon swings with the steps, most of all when carried in a sprint
    const swing = sum > 0 ? Math.min(1, speed / 5.5) * (ads ? 0.3 : 1) * (sprint ? 1.8 : 1) : 0, beat = this.phase * Math.PI * 2
    this.swing += (swing - this.swing) * Math.min(1, dt * 8)
    q.multiply(qb.setFromAxisAngle(Y, Math.cos(beat) * 0.045 * this.swing)).multiply(qb.setFromAxisAngle(Z, Math.sin(beat) * 0.05 * this.swing))
    const off = v5.set(pistol ? 0.03 : 0.1, pistol ? 0.03 : (ads ? 0.055 : -0.05) - (busy ? 0.08 : 0), (pistol ? -0.46 : -0.3) + this.kick * 0.03).applyQuaternion(q)
    off.addScaledVector(right, Math.cos(beat - 0.6) * 0.012 * this.swing).y -= Math.cos(beat * 2 - 1.9) * 0.011 * this.swing
    this.hold.position.copy(chest).add(off).sub(this.root.position)
    this.hold.quaternion.copy(q)
    // Magazine and bolt follow the networked action
    const t = s.actT
    w.mag.position.copy(w.magHome)
    let left = v6.copy(w.socket.gripl)
    if (s.act === Act.RELOAD && !w.shell) {
      const g = Math.sin(Math.min(1, Math.max(0, (t - 0.15) / 0.65)) * Math.PI)
      left = left.lerp(v5.copy(w.magHome).add(v4.set(0, -0.1, 0)), Math.min(1, g * 2)).add(v4.set(-0.06, -0.26, 0.12).multiplyScalar(s.flags & RF.MAGOUT ? g : 0))
      w.mag.visible = !(s.flags & RF.MAGOUT)
    } else if (!w.shell) w.mag.visible = true
    const cyc = s.act === Act.CYCLE ? Math.sin(Math.min(1, t) * Math.PI) : 0
    w.setBolt(cyc)
    if (w.shell) left.addScaledVector(w.socket.bolttravel, cyc)
    this.hold.updateMatrixWorld(true)
    this.reach('r', v5.copy(w.socket.gripr).add(v4.set(0.02, 0.02, 0.07)).applyMatrix4(this.hold.matrixWorld), right, fwd)
    this.reach('l', left.add(v4.set(-0.03, -0.045, 0.05)).applyMatrix4(this.hold.matrixWorld), right, fwd)
    this.muzzle.copy(w.socket.muzzle).applyMatrix4(this.hold.matrixWorld)
    this.aimDir.set(0, 0, -1).applyQuaternion(this.hold.quaternion)
  }

  /** Rotates a bone around an axis given in world space. */
  private turn(b: Object3D, axis: Vector3, angle: number) {
    b.parent!.getWorldQuaternion(qp)
    ax.copy(axis).applyQuaternion(qi.copy(qp).invert())
    b.quaternion.premultiply(qt.setFromAxisAngle(ax, angle))
  }
  /** Two-bone inverse kinematics with the elbow pointing down and outwards. */
  private reach(side: 'l' | 'r', target: Vector3, right: Vector3, fwd: Vector3) {
    const up = this.bone['arm_' + side]!, lo = this.bone['fore_' + side]!, hand = this.bone['hand_' + side]!
    const a = pa.setFromMatrixPosition(up.matrixWorld)
    const l1 = 0.283, l2 = 0.258
    const to = pb.copy(target).sub(a)
    const d = Math.min(l1 + l2 - 0.004, Math.max(0.12, to.length()))
    to.normalize()
    const pole = pc.set(0, -1, 0).addScaledVector(right, side === 'r' ? 0.75 : -0.55).addScaledVector(fwd, -0.1)
    pole.addScaledVector(to, -pole.dot(to)).normalize()
    const cos = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), sin = Math.sqrt(Math.max(0, 1 - cos * cos))
    const elbow = pd.copy(a).addScaledVector(to, l1 * cos).addScaledVector(pole, l1 * sin)
    const end = pe.copy(a).addScaledVector(to, d)
    this.point(up, a, elbow)
    this.point(lo, elbow, end)
    // Hand continues the forearm
    hand.quaternion.identity().slerp(hand.quaternion, 1)
  }
  /** Turns a bone (which extends along its local +Y) from `from` towards `to`. */
  private point(b: Bone, from: Vector3, to: Vector3) {
    b.updateWorldMatrix(true, false)
    const cur = cd.set(0, 1, 0).transformDirection(b.matrixWorld)
    const des = ce.copy(to).sub(from).normalize()
    qd.setFromUnitVectors(cur, des)
    b.parent!.getWorldQuaternion(qp)
    b.getWorldQuaternion(qw).premultiply(qd)
    b.quaternion.copy(qi.copy(qp).invert().multiply(qw))
    b.updateWorldMatrix(false, true)
  }
  dispose() {
    this.mixer.stopAllAction()
    this.mixer.uncacheRoot(this.body)
    this.weapon?.dispose()
    this.free()
    this.root.removeFromParent()
  }
}
const v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), v4 = new Vector3(), v5 = new Vector3(), v6 = new Vector3(), ax = new Vector3()
const pa = new Vector3(), pb = new Vector3(), pc = new Vector3(), pd = new Vector3(), pe = new Vector3(), cd = new Vector3(), ce = new Vector3()
const qa = new Quaternion(), qb = new Quaternion(), qp = new Quaternion(), qi = new Quaternion(), qt = new Quaternion(), qd = new Quaternion(), qw = new Quaternion()
