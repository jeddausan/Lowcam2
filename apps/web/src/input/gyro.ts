/** Rotation of the device between two orientation events, in radians around its own axes (x to the right edge, y to the top, z to the viewer). */
export interface Turn { x: number; y: number; z: number }
type M = readonly number[]

/** Device to earth, from the angles browsers report: z, then x, then y. */
export const orientation = (alpha: number, beta: number, gamma: number): M => {
  const r = Math.PI / 180, ca = Math.cos(alpha * r), sa = Math.sin(alpha * r), cb = Math.cos(beta * r), sb = Math.sin(beta * r), cg = Math.cos(gamma * r), sg = Math.sin(gamma * r)
  return [ca * cg - sa * sb * sg, -sa * cb, ca * sg + sa * sb * cg, sa * cg + ca * sb * sg, ca * cb, sa * sg - ca * sb * cg, -cb * sg, sb, cb * cg]
}
/** Comparing whole orientations avoids the jumps the three angles make on their own. */
export const turnBetween = (a: M, b: M): Turn => {
  const d = (i: number, j: number) => a[i]! * b[j]! + a[i + 3]! * b[j + 3]! + a[i + 6]! * b[j + 6]!
  return { x: (d(2, 1) - d(1, 2)) / 2, y: (d(0, 2) - d(2, 0)) / 2, z: (d(1, 0) - d(0, 1)) / 2 }
}
/** Change of view for a screen that is rotated by `angle` degrees. Positive yaw is left, positive pitch is up. */
export const viewTurn = (t: Turn, angle: number) => {
  const c = Math.cos((angle * Math.PI) / 180), s = Math.sin((angle * Math.PI) / 180)
  return { yaw: t.x * s + t.y * c, pitch: t.x * c - t.y * s }
}

export const hasGyro = () => typeof DeviceOrientationEvent !== 'undefined' && window.isSecureContext
/** Must be called from a tap. */
export const allowGyro = async (): Promise<boolean> => {
  if (!hasGyro()) return false
  const ask = (DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission
  if (!ask) return true
  try { return (await ask.call(DeviceOrientationEvent)) === 'granted' } catch { return false }
}
/** Reports how far the device was turned since the last event. */
export const watchGyro = (onTurn: (yaw: number, pitch: number) => void) => {
  let last: M | null = null, at = 0
  const f = (e: DeviceOrientationEvent) => {
    if (e.alpha === null || e.beta === null || e.gamma === null) return
    const now = orientation(e.alpha, e.beta, e.gamma), fresh = last && e.timeStamp - at < 200
    if (fresh) {
      const t = viewTurn(turnBetween(last!, now), screen.orientation?.angle ?? (window.orientation as number | undefined) ?? 0)
      // A quarter radian within one event is a sensor glitch, not a hand
      if (Math.hypot(t.yaw, t.pitch) < 0.25) onTurn(t.yaw, t.pitch)
    }
    last = now; at = e.timeStamp
  }
  window.addEventListener('deviceorientation', f)
  return () => window.removeEventListener('deviceorientation', f)
}
