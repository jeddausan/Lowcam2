import { Color } from 'three'
import type { MapDef, PhysicsWorld, Vec3 } from '@lowcam/shared'

export const BAKE_VERSION = 8
/** Fixed cosine-weighted hemisphere directions (z = normal). */
const HEMI = (n: number) => Array.from({ length: n }, (_, i) => {
  const r = Math.sqrt((i + 0.5) / n), a = i * 2.399963
  return [Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - r * r)] as const
})

/**
 * Offline-style lighting on the CPU: sky visibility with one approximate bounce, plus all lamps with shadows.
 * Baking into vertices costs nothing per frame, so maps can have dozens of lamps even on phones.
 */
export class LightBaker {
  private readonly amb: Color
  private readonly sun: Color
  private readonly dir: Vec3
  private readonly lamps
  private readonly hemi
  constructor(private readonly map: MapDef, private readonly phys: PhysicsWorld, rays: number) {
    const a = map.atmosphere
    this.amb = new Color(a.ambient).multiplyScalar(a.ambientPower * 1.5)
    this.lamps = map.lights.map((l) => ({ ...l, c: new Color(l.color).multiplyScalar(l.power * 1.9) }))
    // Light surfaces throw about a third of the sunlight back
    this.sun = new Color(a.sun).multiplyScalar(a.sunPower * 0.34)
    const [x, y, z] = a.sunDir, l = Math.hypot(x, y, z)
    this.dir = { x: x / l, y: y / l, z: z / l }
    this.hemi = HEMI(rays)
  }

  /** Writes irradiance at p into out[o..o+2] and the switchable part into lamp[o..o+2]. */
  sample(p: Vec3, n: Vec3, out: { [i: number]: number }, lamp: { [i: number]: number }, o: number) {
    const q = { x: p.x + n.x * 0.04, y: p.y + n.y * 0.04, z: p.z + n.z * 0.04 }
    // Tangent frame
    const ux = Math.abs(n.y) < 0.9 ? { x: n.z, y: 0, z: -n.x } : { x: 0, y: -n.z, z: n.y }
    const l = Math.hypot(ux.x, ux.y, ux.z) || 1
    ux.x /= l; ux.y /= l; ux.z /= l
    const v = { x: n.y * ux.z - n.z * ux.y, y: n.z * ux.x - n.x * ux.z, z: n.x * ux.y - n.y * ux.x }
    let sky = 0, near = 0, sun = 0
    const outdoorBounce = 0.3
    for (const [i, [a, b, c]] of this.hemi.entries()) {
      const d = { x: ux.x * a + v.x * b + n.x * c, y: ux.y * a + v.y * b + n.y * c, z: ux.z * a + v.z * b + n.z * c }
      const h = this.phys.ray(q, d, 30, true)
      if (!h) sky += d.y > 0 ? 1 : 0.35
      else {
        near += Math.min(1, h.t / 2.5)
        // Every other ray also asks whether the sun shines on what it hit
        const face = h.nx * this.dir.x + h.ny * this.dir.y + h.nz * this.dir.z
        if (!(i & 1) && face > 0.05 && this.sun.r > 0 && !this.phys.blocked({ x: q.x + d.x * h.t + h.nx * 0.05, y: q.y + d.y * h.t + h.ny * 0.05, z: q.z + d.z * h.t + h.nz * 0.05 }, this.dir, 60)) sun += face
      }
    }
    const k = this.hemi.length
    const e = sky / k + (near / k) * (0.32 + outdoorBounce * (sky / k))
    const s = (sun * 2) / k
    let r = this.amb.r * e + this.sun.r * s, g = this.amb.g * e + this.sun.g * s, b = this.amb.b * e + this.sun.b * s
    let sr = 0, sg = 0, sb = 0
    for (const L of this.lamps) {
      const dx = L.x - q.x, dy = L.y - 0.08 - q.y, dz = L.z - q.z, d = Math.hypot(dx, dy, dz)
      if (d > L.range) continue
      const cos = (dx * n.x + dy * n.y + dz * n.z) / d
      const win = (1 - (d / L.range) ** 4) ** 2
      const seen = d < 0.15 || !this.phys.blocked(q, { x: dx / d, y: dy / d, z: dz / d }, d - 0.12)
      const f = ((seen ? Math.max(0, cos) : 0) + 0.12 * (seen ? 1 : 0.35) * (near / k + 0.3)) * win / (d * d * 0.5 + 0.9)
      if (L.group) { sr += L.c.r * f; sg += L.c.g * f; sb += L.c.b * f } else { r += L.c.r * f; g += L.c.g * f; b += L.c.b * f }
    }
    out[o] = r; out[o + 1] = g; out[o + 2] = b
    lamp[o] = sr; lamp[o + 1] = sg; lamp[o + 2] = sb
  }

  private readonly t = [0, 0, 0]
  private readonly tl = [0, 0, 0]
  /** Average light at a point, for characters, weapons and props. */
  probe(p: Vec3, out: Color, switched: number): Color {
    let r = 0, g = 0, b = 0
    for (const n of [{ x: 0, y: 1, z: 0 }, { x: 0.8, y: 0.2, z: 0.56 }, { x: -0.8, y: 0.2, z: -0.56 }]) {
      this.sample(p, n, this.t, this.tl, 0)
      r += this.t[0]! + this.tl[0]! * switched; g += this.t[1]! + this.tl[1]! * switched; b += this.t[2]! + this.tl[2]! * switched
    }
    return out.setRGB(r / 3, g / 3, b / 3)
  }
  /** Whether direct sunlight reaches the point. */
  sunlit(p: Vec3) {
    const [x, y, z] = this.map.atmosphere.sunDir, l = Math.hypot(x, y, z)
    return this.map.atmosphere.sunPower > 0 && !this.phys.blocked(p, { x: x / l, y: y / l, z: z / l }, 60)
  }
}
