import { Color, Euler, Group, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, Quaternion, Vector3, type MeshStandardMaterial, type Object3D, type Scene } from 'three'
import { Act, clamp, lerp, type AttachId, type PlayerState, type WeaponConfig, type WeaponId } from '@lowcam/shared'
import type { BodycamRig } from '../camera/BodycamRig'
import { nodeOf, type ModelSet } from '../core/assets'
import type { MaterialLib, Probe } from '../rendering/materials'
import { SKINS } from '../settings/settings'

/** A weapon assembled from the Blender parts and its attachments. Also used by third-person operators and the loadout screen. */
export class WeaponModel {
  readonly root = new Group()
  readonly mag: Object3D
  readonly bolt: Object3D
  readonly magHome = new Vector3()
  readonly boltHome = new Vector3()
  readonly socket: Record<'muzzle' | 'eject' | 'sight' | 'gripr' | 'gripl' | 'light' | 'bolttravel', Vector3>
  readonly shell: boolean
  private readonly free: () => void

  constructor(models: ModelSet, mats: MaterialLib, readonly id: WeaponId, attach: readonly AttachId[], skin: number, probe: Probe) {
    const src = nodeOf(models.weapons, id)
    const body = src.clone()
    body.position.set(0, 0, 0)
    this.root.add(body)
    const at = (n: string) => nodeOf(src, `${id}_${n}`).position.clone()
    this.socket = { muzzle: at('muzzle'), eject: at('eject'), sight: at('sight'), gripr: at('gripr'), gripl: at('gripl'), light: at('light'), bolttravel: at('bolttravel') }
    this.mag = nodeOf(body, `${id}_mag`)
    this.bolt = nodeOf(body, `${id}_bolt`)
    this.magHome.copy(this.mag.position)
    this.boltHome.copy(this.bolt.position)
    this.shell = id === 'mauler'
    if (this.shell) this.mag.visible = false

    const mount = (name: string, p: Vector3) => {
      const o = nodeOf(models.weapons, name).clone()
      o.position.copy(p)
      this.root.add(o)
      return o
    }
    for (const a of attach) {
      if (a === 'reddot' || a === 'scope4') {
        mount('att_' + a, at('optic'))
        this.socket.sight = at('optic').add(nodeOf(models.weapons, `att_${a}_axis`).position)
      } else if (a === 'suppressor') { mount('att_suppressor', at('muzzle')); this.socket.muzzle.z -= 0.165 } else if (a === 'vgrip') { mount('att_vgrip', at('under')); this.socket.gripl.copy(at('under')).add(new Vector3(0, -0.055, 0.004)) } else if (a === 'flashlight') mount('att_flashlight', at('light'))
      else if (a === 'heavystock' || a === 'lightstock') { nodeOf(body, `${id}_stock`).visible = false; mount('att_' + a, at('stockat')) } else if (a === 'extmag') this.mag.scale.y = 1.35
    }
    const s = SKINS[skin] ?? SKINS[0]
    this.free = mats.dress(this.root, probe, (f) => (f === 'skin' ? s.a : f === 'poly' ? s.b : null))
    // A reflex sight is looked through, unlike the mirrored front of a scope
    if (attach.includes('reddot')) this.root.traverse((o) => { const m = (o as Mesh).material as MeshStandardMaterial | undefined; if (m?.name?.endsWith(':lens')) { m.transparent = true; m.opacity = 0.13; m.depthWrite = false } })
  }
  /** `travel` 0-1 moves bolt, slide or pump back. */
  setBolt(travel: number) { this.bolt.position.copy(this.boltHome).addScaledVector(this.socket.bolttravel, travel) }
  dispose() { this.free(); this.root.removeFromParent() }
}

const ease = (t: number) => t * t * (3 - 2 * t)
/** 0 → 1 → 0 between a and d with a plateau from b to c. */
const pulse = (t: number, a: number, b: number, c: number, d: number) => (t <= a || t >= d ? 0 : t < b ? ease((t - a) / (b - a)) : t > c ? 1 - ease((t - c) / (d - c)) : 1)
const seg = (t: number, a: number, b: number) => ease(clamp((t - a) / (b - a), 0, 1))

/** First-person weapon and arms. Purely visual: reads the predicted player state and never changes it. */
export class ViewModel {
  weapon: WeaponModel | null = null
  readonly group = new Group()
  readonly muzzleWorld = new Vector3()
  readonly ejectWorld = new Vector3()
  readonly ejectDir = new Vector3()
  private key = ''
  private readonly hands: { hand: Object3D; fore: Object3D; side: 1 | -1 }[] = []
  private readonly dot: Mesh
  private readonly flash: Mesh[] = []
  private readonly grenade: Object3D
  private flashT = 0
  private kick = new Vector3()
  private kickV = new Vector3()
  private sprintPose = 0
  private slidePose = 0
  /** Weight of the weapon: it trails behind every change of speed. Right, up, back. */
  private readonly vel = new Vector3()
  private readonly carry = new Vector3()
  private readonly carryV = new Vector3()
  private airPose = 0
  private stanceV = 0
  private lastH = 0
  private boltT = 9
  private wall = 0
  private readonly free: (() => void)[] = []

  constructor(scene: Scene, private readonly models: ModelSet, private readonly mats: MaterialLib, private readonly probe: Probe, uniform: number | null) {
    scene.add(this.group)
    for (const side of [1, -1] as const) {
      const hand = nodeOf(models.weapons, 'fp_hand').clone(), fore = nodeOf(models.weapons, 'fp_forearm').clone()
      for (const o of [hand, fore]) { o.position.set(0, 0, 0); this.free.push(mats.dress(o, probe)) }
      if (uniform != null) fore.traverse((o) => { const m = o as Mesh; if (m.isMesh && (m.userData.spec as string).startsWith('cloth:4d5346')) m.material = mats.get('cloth:' + uniform.toString(16).padStart(6, '0'), 'probe', probe) })
      if (side < 0) hand.scale.x = -1
      const wrap = new Group()
      wrap.add(hand)
      fore.scale.set(0.82, 0.82, 1)
      this.group.add(wrap, fore)
      this.hands.push({ hand: wrap, fore, side })
    }
    this.grenade = nodeOf(models.weapons, 'grenade').clone()
    this.free.push(mats.dress(this.grenade, probe))
    this.group.add(this.grenade)
    this.dot = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: new Color(9, 0.7, 0.4), transparent: true, depthTest: false, depthWrite: false, fog: false }))
    this.dot.renderOrder = 5
    scene.add(this.dot)
    const fm = new MeshBasicMaterial({ color: new Color(14, 7.5, 2.6), transparent: true, opacity: 0.9, depthWrite: false, side: 2, fog: false, blending: 2 })
    for (let i = 0; i < 3; i++) {
      const m = new Mesh(flashGeo, fm)
      m.visible = false
      scene.add(m)
      this.flash.push(m)
    }
  }
  setWeapon(id: WeaponId, attach: readonly AttachId[], skin: number) {
    const key = `${id}|${attach.join()}|${skin}`
    if (key === this.key) return
    this.key = key
    this.weapon?.dispose()
    this.weapon = new WeaponModel(this.models, this.mats, id, attach, skin, this.probe)
    this.group.add(this.weapon.root)
    this.boltT = 9
  }
  fire(w: WeaponConfig, suppressed: boolean) {
    this.kickV.z += 1.5 + w.recoilUp * 0.75
    this.kickV.x += 2 + w.recoilUp * 2.2
    this.kickV.y += (Math.random() - 0.5) * (2 + w.recoilSide * 7)
    this.flashT = suppressed ? 0 : 0.045
    if (!w.bolt) this.boltT = 0
  }

  update(p: PlayerState, w: WeaponConfig, rig: BodycamRig, aim: { yaw: number; pitch: number }, dt: number, time: number, scoped: boolean, wallDist: number, sway: number) {
    const m = this.weapon
    if (!m) return
    // Recoil spring (metres and radians)
    const c = Math.min(dt, 1 / 30)
    this.kickV.addScaledVector(this.kick, -260 * c).multiplyScalar(Math.exp(-21 * c))
    this.kick.addScaledVector(this.kickV, c)
    this.sprintPose += ((p.sprint > 0.3 && p.act !== Act.RELOAD ? 1 : 0) - this.sprintPose) * Math.min(1, dt * 9)
    this.wall += ((wallDist < 0.75 ? 1 - wallDist / 0.75 : 0) * (1 - p.ads) - this.wall) * Math.min(1, dt * 10)
    this.boltT += dt

    const ads = ease(p.ads), t = p.act === Act.READY ? 0 : clamp(p.actT / p.actDur, 0, 1), pistol = w.cls === 'Pistol'
    const s = m.socket
    // Weapon space is the aim direction; all offsets below are right / up / back of it.
    const q = qAim.setFromEuler(eul.set(aim.pitch, aim.yaw, -p.lean * 0.06 * (1 - ads), 'YXZ'))
    const speed = Math.hypot(p.vx, p.vz), ph = p.bob * 2.35, amp = (p.grounded ? Math.min(1.3, speed / 4.4) : 0.3) * (1 - ads * 0.88) * (0.4 + sway)
    const pos = hip.set(pistol ? 0.09 : 0.125, pistol ? -0.13 : -0.15, pistol ? -0.4 : -0.31)
    // Aiming puts the sight on the line from the camera along the aim direction
    pos.lerp(adsP.set(-s.sight.x, -s.sight.y, -(pistol ? 0.42 : 0.27) - s.sight.z), ads)
    pos.x += Math.sin(ph) * 0.011 * amp + Math.sin(time * 1.1) * 0.0012
    pos.y += -Math.abs(Math.cos(ph)) * 0.015 * amp + Math.sin(time * 1.7) * 0.0016 * (1 - ads * 0.8) - (p.airTime > 0.1 ? 0.02 : 0)
    pos.z += this.kick.z * 0.045 + this.wall * 0.13
    let rx = this.kick.x * 0.014 * (1 - ads * 0.55), ry = this.kick.y * 0.01 * (1 - ads * 0.6), rz = Math.sin(ph) * 0.02 * amp + this.kick.y * 0.008
    rx += this.wall * 0.7

    // The weapon trails when the body starts, stops, strafes, jumps or lands
    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw)
    const now = tmp.set(p.vx * cy - p.vz * sy, p.grounded ? 0 : p.vy, p.vx * sy + p.vz * cy)
    this.carryV.addScaledVector(tmp2.copy(now).sub(this.vel).clampLength(0, 5), -0.11)
    this.vel.copy(now)
    this.carryV.addScaledVector(this.carry, -130 * c).multiplyScalar(Math.exp(-13 * c))
    this.carry.addScaledVector(this.carryV, c)
    const loose = (1 - ads * 0.8) * (0.4 + sway * 0.6)
    pos.x += this.carry.x * 0.75 * loose; pos.y += this.carry.y * 0.55 * loose; pos.z += this.carry.z * 0.6 * loose
    rz += this.carry.x * 1.5 * loose; rx -= this.carry.y * 1.1 * loose - this.carry.z * 0.5 * loose
    this.airPose += ((p.airTime > 0.06 ? clamp(0.5 - p.vy * 0.12, 0, 1) : 0) - this.airPose) * Math.min(1, dt * 8)
    rx += this.airPose * 0.12 * loose; pos.y += this.airPose * 0.018 * loose
    // Going down or getting up tips it for a moment
    const dh = this.lastH ? (p.h - this.lastH) / Math.max(dt, 1e-3) : 0
    this.lastH = p.h
    this.stanceV += (clamp(dh, -3.4, 3.4) - this.stanceV) * Math.min(1, dt * 10)
    rz -= this.stanceV * 0.045 * loose; rx += this.stanceV * 0.022 * loose

    // Slide: weapon turned in and close to the chest, rattling with the ground
    this.slidePose += ((p.slide > 0 ? 1 : 0) - this.slidePose) * Math.min(1, dt * (p.slide > 0 ? 12 : 7))
    const sl = this.slidePose * (1 - ads * 0.85)
    if (sl > 0.001) {
      const rub = Math.min(1, speed / 6) * sl
      pos.x -= 0.035 * sl; pos.y += 0.022 * sl + Math.sin(time * 53) * 0.0022 * rub; pos.z += 0.035 * sl
      rz += 0.42 * sl + Math.sin(time * 41) * 0.008 * rub; ry += 0.1 * sl; rx += 0.05 * sl + Math.sin(time * 47 + 1) * 0.006 * rub
    }

    // Sprint: weapon across the chest
    const sp = this.sprintPose
    if (sp > 0.001) {
      const swing = Math.sin(p.bob * 2)
      pos.x += (pistol ? -0.02 : -0.06) * sp + swing * 0.022 * sp; pos.y += (pistol ? -0.05 : 0.005) * sp - Math.abs(swing) * 0.022 * sp; pos.z += 0.05 * sp
      rx += (pistol ? 0.85 : -0.42) * sp; ry += (pistol ? 0.1 : 0.95) * sp; rz += (pistol ? 0 : 0.35) * sp + swing * 0.05 * sp
    }
    // Lower and raise while switching
    if (p.act === Act.SWITCH) { const d = pulse(t, -0.01, 0.4, 0.5, 1); pos.y -= d * 0.28; rx -= d * 0.8; rz += d * 0.3 }

    // --- Reload: the left hand really carries the magazine ---
    const left = lp.copy(s.gripl)
    let leftRot = pistol ? 1 : 0, magHeld = false
    m.mag.position.copy(m.magHome)
    m.mag.rotation.set(0, 0, 0)
    if (!m.shell) m.mag.visible = true
    let bolt = p.slots[p.cur as 0 | 1].mag === 0 && !w.bolt && !(p.act === Act.RELOAD && p.empty && t > 0.82) ? 1 : 0
    if (this.boltT < 0.07) bolt = Math.max(bolt, Math.sin((this.boltT / 0.07) * Math.PI))
    if (p.act === Act.RELOAD) {
      if (m.shell) {
        const tilt = 1
        rx += 0.32 * tilt; rz -= 0.55 * tilt; pos.y += 0.03; pos.x -= 0.02
        const reach = pulse(t, 0, 0.5, 0.75, 1)
        left.lerp(tmp.copy(m.magHome).add(tmp2.set(-0.01, -0.03, 0.05)), 0.35 + 0.65 * reach)
        left.y -= (1 - reach) * 0.12
        m.mag.visible = t > 0.12 && t < 0.86
        m.mag.position.copy(left).add(tmp.set(0.01, 0.035, -0.03))
        leftRot = 1
      } else {
        const e = p.empty ? { out: 0.22, back: 0.4, into: 0.58, end: 0.66 } : { out: 0.22, back: 0.48, into: 0.72, end: 0.82 }
        const work = pulse(t, 0, 0.14, e.end, Math.min(1, e.end + 0.16))
        rx += 0.3 * work; rz += (pistol ? 0.35 : -0.38) * work; ry += 0.14 * work; pos.y += 0.035 * work; pos.x -= 0.035 * work; pos.z += 0.02 * work
        const magAt = tmp.copy(m.magHome).add(tmp2.set(0, pistol ? -0.1 : -0.12, pistol ? 0.03 : -0.01))
        const away = tmp3.set(-0.13, -0.34, 0.16)
        const grab = seg(t, 0.04, e.out - 0.04) * (1 - seg(t, e.into + 0.02, e.end + 0.06))
        const gone = pulse(t, e.out, e.back - 0.05, e.back + 0.02, e.into)
        left.lerp(magAt, grab).addScaledVector(away, gone)
        leftRot = Math.max(leftRot, grab)
        if (t > e.out && t < e.into) {
          m.mag.position.addScaledVector(away, gone)
          m.mag.rotation.x = 0.5 * gone
          magHeld = true
          m.mag.visible = gone < 0.97
        }
        const seat = pulse(t, e.into - 0.03, e.into + 0.005, e.into + 0.01, e.into + 0.08)
        pos.y += seat * 0.016; rx += seat * 0.06
        if (p.empty) {
          // Work the action
          const rk = pulse(t, 0.7, 0.79, 0.81, 0.86), go = pulse(t, 0.66, 0.73, 0.83, 0.96)
          left.lerp(tmp.copy(m.boltHome).add(tmp2.set(pistol ? -0.02 : -0.045, 0.035, 0.02)).addScaledVector(s.bolttravel, rk), go)
          bolt = Math.max(rk, t < 0.8 ? bolt : 0)
          rz -= go * 0.25
        }
      }
    }
    const right = rp.copy(s.gripr)
    let rightRot = 0
    if (p.act === Act.CYCLE) {
      if (m.shell || w.cls === 'Shotgun') { bolt = pulse(t, 0.12, 0.42, 0.5, 0.82); left.addScaledVector(s.bolttravel, bolt); rx += bolt * 0.07 } else {
        // Bolt action: the right hand leaves the grip
        const go = pulse(t, 0.05, 0.22, 0.78, 0.96)
        bolt = pulse(t, 0.24, 0.46, 0.54, 0.76)
        right.lerp(tmp.copy(m.boltHome).add(tmp2.set(0.05, -0.02, 0.05)).addScaledVector(s.bolttravel, bolt), go)
        rightRot = go; rz += go * 0.14; rx += bolt * 0.05
      }
    } else if (m.shell) { /* pump rests forward */ }
    m.setBolt(bolt)
    if (m.shell) left.z = p.act === Act.CYCLE ? left.z : left.z

    this.grenade.visible = false
    if (p.act === Act.THROW) {
      const d = pulse(t, 0, 0.18, 0.8, 1)
      pos.y -= 0.1 * d; rx -= 0.25 * d; rz -= 0.3 * d
      const wind = seg(t, 0.12, 0.42), rel = seg(t, 0.46, 0.62)
      left.lerp(tmp.set(-0.24, 0.02 + wind * 0.2 - rel * 0.1, 0.12 + wind * 0.2 - rel * 0.75), d)
      this.grenade.visible = t < 0.55
      this.grenade.position.copy(left).add(tmp2.set(0.02, 0.05, -0.02))
      leftRot = 1
    }

    m.root.position.set(0, 0, 0)
    this.group.quaternion.copy(q).multiply(qLoc.setFromEuler(eul.set(rx, ry, rz, 'YXZ')))
    this.group.position.copy(rig.position).add(pos.applyQuaternion(q))
    this.group.updateMatrixWorld(true)
    this.group.visible = !scoped

    // Hands follow the weapon; elbows stay with the body
    this.placeHand(0, right, eul.set(-0.3 + rightRot * 0.4, 0, rightRot * 0.9), tmp.set(0.26, -0.36, 0.2), rig)
    const lr = leftRot
    this.placeHand(1, left, pistol ? eul.set(-0.35, 0.25, 0) : eul.set(lerp(-1.45, -0.3, lr), lerp(0.15, 0.4, lr), lerp(0.25, 0.1, lr)), tmp.set(-0.27, -0.5, -0.2), rig)
    void magHeld

    this.muzzleWorld.copy(s.muzzle).applyMatrix4(this.group.matrixWorld)
    this.ejectWorld.copy(s.eject).applyMatrix4(this.group.matrixWorld)
    this.ejectDir.set(1, 0.55, 0.15).applyQuaternion(this.group.quaternion)

    this.flashT -= dt
    this.flash.forEach((f, i) => {
      f.visible = this.flashT > 0 && !scoped
      if (!f.visible) return
      f.position.copy(this.muzzleWorld)
      f.quaternion.copy(this.group.quaternion)
      f.rotateZ((i * Math.PI) / 3 + Math.random() * 0.8)
      f.scale.setScalar((pistol ? 0.7 : 1) * (0.75 + Math.random() * 0.6))
    })
    // Collimated dot: always on the aim ray, visible when the eye is behind the sight
    const has = p.slots[p.cur as 0 | 1].attach.includes('reddot')
    this.dot.visible = has && p.ads > 0.75
    if (this.dot.visible) {
      this.dot.position.copy(rig.position).add(tmp.set(0, 0, -1).applyQuaternion(q))
      this.dot.quaternion.copy(q)
      this.dot.scale.setScalar(0.0075)
    }
  }
  private placeHand(i: number, local: Vector3, rot: Euler, elbow: Vector3, rig: BodycamRig) {
    const { hand, fore } = this.hands[i]!
    hand.position.copy(local)
    hand.quaternion.setFromEuler(rot)
    hand.updateMatrix()
    const wrist = tmp2.set(i ? -0.026 : 0.026, -0.006, 0.062).applyMatrix4(hand.matrix)
    // Elbow in camera space → weapon space
    const eb = elbow.applyQuaternion(rig.quat).add(rig.position).applyMatrix4(inv.copy(this.group.matrixWorld).invert())
    fore.position.copy(wrist)
    fore.quaternion.setFromUnitVectors(back, eb.sub(wrist).normalize())
  }
  hide(on: boolean) { this.group.visible = !on; if (on) { this.dot.visible = false; this.flash.forEach((f) => { f.visible = false }) } }
  dispose() {
    this.weapon?.dispose()
    this.free.forEach((f) => f())
    this.dot.geometry.dispose();
    (this.dot.material as MeshBasicMaterial).dispose();
    (this.flash[0]!.material as MeshBasicMaterial).dispose()
  }
}
const back = new Vector3(0, 0, 1), inv = new Matrix4(), eul = new Euler(), qAim = new Quaternion(), qLoc = new Quaternion()
const hip = new Vector3(), adsP = new Vector3(), lp = new Vector3(), rp = new Vector3(), tmp = new Vector3(), tmp2 = new Vector3(), tmp3 = new Vector3()

/** Flat tapered flame lying along the barrel. */
const flashGeo = (() => {
  const g = new PlaneGeometry(1, 1, 1, 1)
  const p = g.attributes.position!
  const pts = [[-0.012, -0.0], [0.012, -0.0], [-0.055, -0.16], [0.055, -0.16]] as const
  pts.forEach(([x, z], i) => p.setXYZ(i, x, 0, z))
  return g
})()
export { flashGeo }
