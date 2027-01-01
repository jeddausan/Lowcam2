import { clamp, wrapAngle, type Vec3 } from '@lowcam/shared'

export interface AssistTarget { id: number; /** Middle of the body. */ at: Vec3; /** Half its height. */ half: number }
export interface Aimed { id: number; yaw: number; pitch: number; /** 1 in the middle of the target, 0 at the edge of the zone. */ near: number }
const MIN = 1.5, MAX = 45, HALF_WIDTH = 0.3, MARGIN = 0.022

/** The visible target closest to the middle of the screen, if the aim is on it or just beside it. */
export const aimedAt = (eye: Vec3, yaw: number, pitch: number, targets: readonly AssistTarget[], visible: (p: Vec3) => boolean): Aimed | null => {
  const found: { a: Aimed; at: Vec3 }[] = []
  for (const t of targets) {
    const dx = t.at.x - eye.x, dy = t.at.y - eye.y, dz = t.at.z - eye.z, flat = Math.hypot(dx, dz), d = Math.hypot(flat, dy)
    if (d < MIN || d > MAX) continue
    const ty = Math.atan2(-dx, -dz), tp = Math.atan2(dy, flat)
    const ex = Math.abs(wrapAngle(ty - yaw)) / (Math.atan(HALF_WIDTH / d) * 1.5 + MARGIN), ey = Math.abs(tp - pitch) / (Math.atan(t.half / d) + MARGIN), e = Math.max(ex, ey)
    if (e < 1) found.push({ a: { id: t.id, yaw: ty, pitch: tp, near: 1 - e }, at: t.at })
  }
  found.sort((a, b) => b.a.near - a.a.near)
  return found.find((f) => visible(f.at))?.a ?? null
}

/**
 * Light help for thumbs: the view turns slower across a target, and follows a part of its movement while the player is
 * steering. It never moves towards a target by itself, and damage is decided by the host as always.
 */
export class AimAssist {
  private last: Aimed | null = null
  /** Factor for the look speed. */
  drag = 1
  update(now: Aimed | null, strength: number, steering: boolean, dt: number): { yaw: number; pitch: number } {
    const was = this.last
    this.last = now
    this.drag = now ? 1 - 0.6 * strength * Math.min(1, now.near * 2.5) : 1
    if (!now || !was || was.id !== now.id || !steering || dt <= 0) return { yaw: 0, pitch: 0 }
    const k = 0.7 * strength * Math.min(1, now.near * 2.5), max = 1.4 * strength * dt
    return { yaw: clamp(wrapAngle(now.yaw - was.yaw) * k, -max, max), pitch: clamp((now.pitch - was.pitch) * k, -max, max) * 0.6 }
  }
}
