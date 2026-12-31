import { Stance } from '../constants'
import { rayCapsule, type Vec3 } from '../utilities/math'
import type { HitPart } from '../weapons'
import { LEAN_OFFSET } from './player'

export interface Pose { x: number; y: number; z: number; yaw: number; h: number; lean: number }
export interface Capsule { a: Vec3; b: Vec3; r: number; part: HitPart }

/** Three capsules that follow the character model closely in every stance. */
export const hitCapsules = (p: Pose): Capsule[] => {
  const fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw), rx = Math.cos(p.yaw), rz = -Math.sin(p.yaw)
  const at = (f: number, y: number, r = 0): Vec3 => ({ x: p.x + fx * f + rx * r, y: p.y + y, z: p.z + fz * f + rz * r })
  if (p.h < 0.95) return [
    { a: at(0.62, 0.36), b: at(0.72, 0.4), r: 0.13, part: 'head' },
    { a: at(-0.1, 0.2), b: at(0.42, 0.24), r: 0.21, part: 'torso' },
    { a: at(-1.0, 0.13), b: at(-0.2, 0.16), r: 0.16, part: 'legs' },
  ]
  const l = p.lean * LEAN_OFFSET, hip = p.h * 0.52, f = p.h < 1.5 ? 0.12 : 0.04
  return [
    { a: at(f + 0.03, p.h - 0.17, l), b: at(f + 0.04, p.h - 0.1, l), r: 0.13, part: 'head' },
    { a: at(0, hip + 0.06, l * 0.25), b: at(f, p.h - 0.44, l * 0.8), r: 0.22, part: 'torso' },
    { a: at(0, 0.14), b: at(0, hip - 0.06, l * 0.15), r: 0.17, part: 'legs' },
  ]
}
export const rayHitPlayer = (o: Vec3, d: Vec3, pose: Pose): { t: number; part: HitPart } | null => {
  let best = Infinity, part: HitPart = 'torso'
  for (const c of hitCapsules(pose)) {
    const t = rayCapsule(o, d, c.a, c.b, c.r)
    if (t < best) { best = t; part = c.part }
  }
  return best < Infinity ? { t: best, part } : null
}
export const stanceOf = (h: number) => (h > 1.5 ? Stance.STAND : h > 0.95 ? Stance.CROUCH : Stance.PRONE)
