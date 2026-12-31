export interface Vec3 { x: number; y: number; z: number }
export const v3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z })
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const approach = (v: number, target: number, step: number) =>
  v < target ? Math.min(v + step, target) : Math.max(v - step, target)
export const wrapAngle = (a: number) => {
  a = (a + Math.PI) % (Math.PI * 2)
  return a < 0 ? a + Math.PI : a - Math.PI
}
export const lerpAngle = (a: number, b: number, t: number) => a + wrapAngle(b - a) * t
export const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
export const distXZ = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.z - b.z)

/** Yaw 0 looks along -Z, positive yaw turns left, positive pitch looks up (Three.js YXZ order). */
export const dirFromAngles = (yaw: number, pitch: number): Vec3 => {
  const c = Math.cos(pitch)
  return { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c }
}
export const anglesTo = (from: Vec3, to: Vec3) => {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) }
}

/** Small seeded PRNG (mulberry32). */
export const rng = (seed: number) => {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Distance along a unit ray to a capsule, or Infinity. */
export const rayCapsule = (o: Vec3, d: Vec3, a: Vec3, b: Vec3, r: number): number => {
  const bax = b.x - a.x, bay = b.y - a.y, baz = b.z - a.z
  const oax = o.x - a.x, oay = o.y - a.y, oaz = o.z - a.z
  const baba = bax * bax + bay * bay + baz * baz
  const bard = bax * d.x + bay * d.y + baz * d.z
  const baoa = bax * oax + bay * oay + baz * oaz
  const rdoa = d.x * oax + d.y * oay + d.z * oaz
  const oaoa = oax * oax + oay * oay + oaz * oaz
  const A = baba - bard * bard
  let B = baba * rdoa - baoa * bard
  let C = baba * oaoa - baoa * baoa - r * r * baba
  let h = B * B - A * C
  if (A > 1e-9 && h >= 0) {
    const t = (-B - Math.sqrt(h)) / A
    const y = baoa + t * bard
    if (y > 0 && y < baba) return t > 0 ? t : Infinity
  } else if (A > 1e-9) return Infinity
  let best = Infinity
  for (const c of [a, b]) {
    const x = o.x - c.x, y = o.y - c.y, z = o.z - c.z
    B = d.x * x + d.y * y + d.z * z
    C = x * x + y * y + z * z - r * r
    h = B * B - C
    if (h > 0) {
      const t = -B - Math.sqrt(h)
      if (t > 0 && t < best) best = t
    }
  }
  return best
}
