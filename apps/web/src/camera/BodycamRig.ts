import { Euler, Quaternion, Vector2, Vector3, type PerspectiveCamera } from 'three'
import { clamp, eyePos, lerp, wrapAngle, type PlayerState, type WeaponConfig } from '@lowcam/shared'
import type { Settings } from '../settings/settings'

/** A camera strapped to the chest: it follows the aim a moment later, sways with each step and shakes when hit. */
export class BodycamRig {
  yaw = 0
  pitch = 0
  /** Smoothed correction after a server reconciliation. */
  readonly error = new Vector3()
  readonly position = new Vector3()
  private trauma = 0
  private dip = 0
  private dipV = 0
  private roll = 0
  private slide = 0
  private h = 1.58
  private stepY = 0
  private lastY = 0
  private readonly e = new Euler(0, 0, 0, 'YXZ')
  readonly quat = new Quaternion()

  shake(v: number) { this.trauma = Math.min(1, this.trauma + v) }
  land(speed: number) { this.dipV -= Math.min(2.2, speed * 0.22); this.shake(Math.min(0.5, speed * 0.04)) }
  snap(p: PlayerState) { this.yaw = p.yaw; this.pitch = p.pitch; this.error.set(0, 0, 0); this.lastY = p.y; this.stepY = 0; this.trauma = 0 }

  /** Continues from somebody else's place without a swing in between. */
  cutTo(r: readonly number[]) { this.yaw = r[4]!; this.pitch = r[5]!; this.error.set(0, 0, 0); this.lastY = r[2]!; this.stepY = this.trauma = this.dip = this.dipV = this.roll = this.slide = 0 }

  /** `aim` is where the weapon points. Returns the eye position used for the weapon too. */
  update(cam: PerspectiveCamera, p: PlayerState, aim: { yaw: number; pitch: number }, w: WeaponConfig, s: Settings, dt: number, time: number, blur: Vector2) {
    const b = s.bodycam
    const py = this.yaw, pp = this.pitch
    // Inertia: lags by up to ~8 degrees from the hip, almost locked while aiming
    const follow = lerp(lerp(45, 9, b.inertia), 40, p.ads)
    const k = 1 - Math.exp(-follow * dt), max = lerp(0.15, 0.03, p.ads)
    let dy = wrapAngle(aim.yaw - this.yaw), dp = aim.pitch - this.pitch
    dy = clamp(dy * (1 - k), -max, max)
    dp = clamp(dp * (1 - k), -max * 0.7, max * 0.7)
    this.yaw = wrapAngle(aim.yaw - dy)
    this.pitch = aim.pitch - dp

    const speed = Math.hypot(p.vx, p.vz), calm = 1 - p.ads * 0.8
    const ph = p.bob * (p.sprint > 0.5 ? 2.0 : p.stance === 2 ? 3 : 2.35)
    const amp = p.grounded ? Math.min(1.35, speed / 4.4) * b.sway * calm : 0
    // Weight shifts: one lateral sway per two steps, one dip per step
    const bx = Math.sin(ph) * 0.028 * amp, by = -Math.abs(Math.cos(ph)) * 0.04 * amp
    this.dipV += (-this.dip * 190 - this.dipV * 19) * dt
    this.dip += this.dipV * dt
    const eye = eyePos(p)
    this.h = eye.y
    // Stairs and kerbs raise the body in jumps; the torso smooths them out
    const jump = p.y - this.lastY
    if (p.grounded && Math.abs(jump) > 0.04 && Math.abs(jump) < 0.5) this.stepY = clamp(this.stepY - jump, -0.5, 0.5)
    this.lastY = p.y
    this.stepY *= Math.exp(-13 * dt)
    this.error.multiplyScalar(Math.exp(-12 * dt))

    this.trauma = Math.max(0, this.trauma - dt * 1.7)
    const t2 = this.trauma * this.trauma * b.shake
    const nz = (f: number, o: number) => Math.sin(time * f + o) * 0.6 + Math.sin(time * f * 2.3 + o * 3) * 0.4
    const breath = (0.0016 + (1 - p.stamina) * 0.006) * b.sway
    const right = p.vx * Math.cos(this.yaw) - p.vz * Math.sin(this.yaw)
    this.slide += ((p.slide > 0 ? 1 : 0) - this.slide) * Math.min(1, dt * (p.slide > 0 ? 11 : 6))
    const sl = this.slide * b.sway, rattle = sl * Math.min(1, speed / 6) * 0.004
    const roll = (-right * 0.0055 - p.lean * 0.13 + Math.sin(ph) * 0.007 * amp + wrapAngle(this.yaw - py) / Math.max(dt, 1e-3) * -0.0035 * calm) * b.roll
    this.roll += (clamp(roll, -0.2, 0.2) - this.roll) * Math.min(1, dt * 9)

    this.roll += sl * 0.055 * b.roll * Math.min(1, dt * 9)
    this.position.set(eye.x + Math.cos(this.yaw) * bx, this.h + by + this.dip * 0.16 + this.stepY, eye.z - Math.sin(this.yaw) * bx).add(this.error)
    this.e.set(this.pitch + Math.sin(ph * 2) * 0.0045 * amp + Math.sin(time * 1.5) * breath * calm + nz(31, 1) * t2 * 0.07 + this.dip * 0.05 + nz(47, 2) * rattle, this.yaw + Math.sin(ph) * 0.006 * amp + nz(27, 4) * t2 * 0.06, this.roll + nz(23, 7) * t2 * 0.09)
    this.quat.setFromEuler(this.e)
    cam.position.copy(this.position)
    cam.rotation.copy(this.e)
    const zoomed = s.graphics.fov * lerp(1, w.adsFov, p.ads * p.ads * (3 - 2 * p.ads))
    const fov = zoomed + (p.sprint * 4 + this.slide * 7) * b.sway
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix() }
    // Screen-space motion of the picture during a 1/50 s exposure
    const f = (0.02 / Math.max(dt, 0.004)) * b.blur * 0.55, vf = (cam.fov * Math.PI) / 180
    const lim = 0.035
    blur.set(clamp((wrapAngle(this.yaw - py) * f) / (vf * cam.aspect), -lim, lim), clamp((-(this.pitch - pp) * f) / vf, -lim, lim))
  }
}
