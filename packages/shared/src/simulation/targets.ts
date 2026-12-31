import type { TargetDef } from '../maps/types'
import { rayCapsule, type Vec3 } from '../utilities/math'

/** Seconds a target stays down after being hit. */
export const TARGET_DOWN = 1.6
export const targetPos = (d: TargetDef, t: number): Vec3 => ({ x: d.x + (d.kind === 'moving' ? Math.sin((t * d.speed) / Math.max(1, d.travel) + d.phase) * d.travel : 0), y: d.y, z: d.z })
/** Pop-up targets show for 2.4 of every 5 seconds. */
export const targetUp = (d: TargetDef, t: number) => d.kind !== 'popup' || (t + d.phase) % 5 < 2.4
export const rayHitTarget = (o: Vec3, dir: Vec3, d: TargetDef, t: number): { t: number; part: 'head' | 'torso' } | null => {
  const p = targetPos(d, t)
  const head = rayCapsule(o, dir, { x: p.x, y: 1.6, z: p.z }, { x: p.x, y: 1.68, z: p.z }, 0.13)
  const body = rayCapsule(o, dir, { x: p.x, y: 0.75, z: p.z }, { x: p.x, y: 1.27, z: p.z }, 0.23)
  if (head === Infinity && body === Infinity) return null
  return head <= body ? { t: head, part: 'head' } : { t: body, part: 'torso' }
}
