import { Matrix4, Quaternion, Vector3, type Bone, type Object3D } from 'three'

export type Ray = (o: { x: number; y: number; z: number }, d: { x: number; y: number; z: number }, max: number) => { t: number; nx: number; ny: number; nz: number } | null
/** What knocked the body over. `power` is the push of the hit in metres per second. */
export interface Push { dx: number; dz: number; power: number; head: boolean; lift: number; vx: number; vy: number; vz: number }

const STEP = 1 / 60, GRAVITY = 15, LOOPS = 7
/** Longest time a body is simulated. Most lie still after one or two seconds. */
const LONGEST = 5
const enum P { pelvis, mid, neck, head, hipL, hipR, shL, shR, elL, elR, haL, haR, knL, knR, ftL, ftR, COUNT }
const RADIUS = [0.12, 0.13, 0.08, 0.11, 0.1, 0.1, 0.08, 0.08, 0.055, 0.055, 0.045, 0.045, 0.07, 0.07, 0.06, 0.06]
/** Kept at their length at all times. */
const STICKS: [P, P][] = [
  [P.pelvis, P.hipL], [P.pelvis, P.hipR], [P.hipL, P.hipR], [P.pelvis, P.mid], [P.mid, P.hipL], [P.mid, P.hipR],
  [P.mid, P.shL], [P.mid, P.shR], [P.shL, P.shR], [P.mid, P.neck], [P.neck, P.shL], [P.neck, P.shR], [P.neck, P.head],
  [P.shL, P.elL], [P.elL, P.haL], [P.shR, P.elR], [P.elR, P.haR], [P.hipL, P.knL], [P.knL, P.ftL], [P.hipR, P.knR], [P.knR, P.ftR],
]
/** Never closer than this: how far joints bend, and limbs that stay outside the body. */
const APART: [P, P, number][] = [
  [P.pelvis, P.neck, 0.45], [P.hipL, P.shL, 0.42], [P.hipR, P.shR, 0.42], [P.hipL, P.shR, 0.5], [P.hipR, P.shL, 0.5], [P.head, P.shL, 0.2], [P.head, P.shR, 0.2], [P.head, P.mid, 0.36],
  [P.hipL, P.ftL, 0.4], [P.hipR, P.ftR, 0.4], [P.shL, P.haL, 0.24], [P.shR, P.haR, 0.24], [P.knL, P.knR, 0.15], [P.ftL, P.ftR, 0.13], [P.ftL, P.knR, 0.13], [P.ftR, P.knL, 0.13], [P.mid, P.knL, 0.4], [P.mid, P.knR, 0.4],
  [P.elL, P.mid, 0.21], [P.elR, P.mid, 0.21], [P.haL, P.mid, 0.19], [P.haR, P.mid, 0.19], [P.haL, P.pelvis, 0.19], [P.haR, P.pelvis, 0.19], [P.haL, P.haR, 0.1], [P.haL, P.head, 0.17], [P.haR, P.head, 0.17],
]
const at = (b: Object3D) => new Vector3().setFromMatrixPosition(b.matrixWorld)
const up = new Vector3(0, 1, 0), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), m1 = new Matrix4(), q1 = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion()

/** A body without muscles: points joined by rods, pulled down, pushed out of floors and walls. Starts from the pose the soldier is in. */
export class Ragdoll {
  readonly p: Vector3[] = []
  private readonly old: Vector3[] = []
  /** Last place outside of everything solid. Movement is checked from here, so nobody is pulled through a floor. */
  private readonly safe: Vector3[] = []
  private readonly len: number[] = []
  private readonly rest = new Map<string, Quaternion>()
  private readonly hips0: Quaternion
  private readonly chest0: Quaternion
  private readonly hipsAt: Vector3
  private acc = 0
  private age = 0
  private calm = 0
  /** Lies still. Nothing is calculated any more. */
  done = false

  constructor(private readonly bone: Record<string, Bone>, private readonly ray: Ray, push: Push) {
    const b = (n: string) => at(bone[n]!)
    const q = this.p
    q[P.pelvis] = b('hips'); q[P.mid] = b('chest'); q[P.neck] = b('neck')
    q[P.head] = new Vector3(0, 0.11, 0).applyMatrix4(bone.head!.matrixWorld)
    q[P.hipL] = b('thigh_l'); q[P.hipR] = b('thigh_r'); q[P.shL] = b('arm_l'); q[P.shR] = b('arm_r')
    q[P.elL] = b('fore_l'); q[P.elR] = b('fore_r'); q[P.haL] = b('hand_l'); q[P.haR] = b('hand_r')
    q[P.knL] = b('shin_l'); q[P.knR] = b('shin_r'); q[P.ftL] = b('foot_l'); q[P.ftR] = b('foot_r')
    for (const [i, j] of STICKS) this.len.push(q[i]!.distanceTo(q[j]!))
    for (const n of Object.keys(bone)) this.rest.set(n, bone[n]!.getWorldQuaternion(new Quaternion()))
    this.hipsAt = bone.hips!.position.clone()
    this.hips0 = this.frame(P.hipL, P.hipR, P.pelvis, P.mid, new Quaternion()).invert()
    this.chest0 = this.frame(P.shL, P.shR, P.mid, P.neck, new Quaternion()).invert()
    const fwd = this.forward(new Vector3())
    for (let i = 0; i < P.COUNT; i++) {
      // The hit moves what is high up, the legs stay behind and give way
      const high = i === P.head ? (push.head ? 2.1 : 1) : i === P.neck || i === P.shL || i === P.shR ? 1 : i === P.mid ? 0.8 : i < P.shL ? 0.45 : i < P.knL ? 0.7 : 0.1
      const v = v1.set(push.vx + push.dx * push.power * high, push.vy + push.lift, push.vz + push.dz * push.power * high)
      if (i === P.knL || i === P.knR) v.addScaledVector(fwd, i === P.knL ? 1.3 : 0.9)
      // No two bodies fall alike
      v.x += (Math.random() - 0.5) * 0.5; v.z += (Math.random() - 0.5) * 0.5
      this.safe.push(q[i]!.clone())
      this.old.push(q[i]!.clone().addScaledVector(v, -STEP))
    }
  }
  /** Orientation of a part of the trunk from its left and right joint and its axis. */
  private frame(l: P, r: P, a: P, b: P, out: Quaternion) {
    const q = this.p, x = v1.copy(q[r]!).sub(q[l]!).normalize(), y = v2.copy(q[b]!).sub(q[a]!)
    y.addScaledVector(x, -x.dot(y)).normalize()
    return out.setFromRotationMatrix(m1.makeBasis(x, y, v3.crossVectors(x, y)))
  }
  private forward(out: Vector3) {
    const q = this.p
    return out.copy(q[P.hipR]!).sub(q[P.hipL]!).cross(v3.copy(q[P.mid]!).sub(q[P.pelvis]!)).normalize().negate()
  }

  step(dt: number) {
    if (this.done) return
    this.acc = Math.min(this.acc + dt, 0.1)
    while (this.acc >= STEP && !this.done) { this.acc -= STEP; this.once() }
  }
  private once() {
    const { p, old } = this
    this.age += STEP
    let fast = 0
    for (let i = 0; i < P.COUNT; i++) {
      const x = p[i]!, o = old[i]!, v = v1.copy(x).sub(o)
      fast = Math.max(fast, v.length() / STEP)
      // The longer it lasts, the sooner it may end: nobody twitches for ever
      v.multiplyScalar(this.age < 1.5 ? 0.985 : 0.9).clampLength(0, 14 * STEP)
      o.copy(x)
      x.add(v)
      x.y -= GRAVITY * STEP * STEP
    }
    for (let n = 0; n < LOOPS; n++) this.joints()
    for (let i = 0; i < P.COUNT; i++) this.collide(i)
    // Once more, so that a limb pressed against a wall does not stretch and nothing sinks in
    this.joints()
    for (let i = 0; i < P.COUNT; i++) { this.collide(i); this.safe[i]!.copy(p[i]!) }
    this.calm = fast < 0.35 ? this.calm + STEP : 0
    if (this.calm > 0.35 || this.age > LONGEST) this.done = true
  }
  private joints() {
    const { p } = this
    STICKS.forEach(([i, j], n) => this.pull(p[i]!, p[j]!, this.len[n]!))
    for (const [i, j, d] of APART) if (p[i]!.distanceToSquared(p[j]!) < d * d) this.pull(p[i]!, p[j]!, d)
    // Knees bend one way only
    const f = this.forward(v2)
    for (const [h, k, t] of [[P.hipL, P.knL, P.ftL], [P.hipR, P.knR, P.ftR]] as const) {
      const off = (p[k]!.x - (p[h]!.x + p[t]!.x) / 2) * f.x + (p[k]!.y - (p[h]!.y + p[t]!.y) / 2) * f.y + (p[k]!.z - (p[h]!.z + p[t]!.z) / 2) * f.z
      if (off < -0.01) { p[k]!.addScaledVector(f, -off * 0.5); p[h]!.addScaledVector(f, off * 0.2); p[t]!.addScaledVector(f, off * 0.3) }
    }
  }
  private pull(a: Vector3, b: Vector3, want: number) {
    const d = v1.copy(b).sub(a), l = d.length() || 1e-6
    d.multiplyScalar((0.5 * (l - want)) / l)
    a.add(d)
    b.sub(d)
  }
  private collide(i: number) {
    const x = this.p[i]!, o = this.safe[i]!, r = RADIUS[i]!
    const d = v1.copy(x).sub(o), l = d.length()
    if (l > 1e-5) {
      const h = this.ray(o, d.divideScalar(l), l + r)
      if (h && h.t > 0) {
        const hx = o.x + d.x * h.t, hy = o.y + d.y * h.t, hz = o.z + d.z * h.t, gap = (x.x - hx) * h.nx + (x.y - hy) * h.ny + (x.z - hz) * h.nz
        if (gap < r) this.stopAt(i, r - gap, h)
      }
    }
    const top = this.ray({ x: x.x, y: x.y + 0.25, z: x.z }, { x: 0, y: -1, z: 0 }, 0.25 + r)
    if (top && top.t > 0 && top.ny > 0.3) { const y = x.y + 0.25 - top.t + r; if (x.y < y) this.stopAt(i, y - x.y, { nx: 0, ny: 1, nz: 0 }) }
  }
  private stopAt(i: number, push: number, n: { nx: number; ny: number; nz: number }) {
    const x = this.p[i]!, o = this.old[i]!
    x.x += n.nx * push; x.y += n.ny * push; x.z += n.nz * push
    // Cloth on a floor: no bounce, and sliding ends soon
    const vx = x.x - o.x, vy = x.y - o.y, vz = x.z - o.z, vn = vx * n.nx + vy * n.ny + vz * n.nz
    const keep = 0.72
    o.set(x.x - (vx - vn * n.nx) * keep, x.y - (vy - vn * n.ny) * keep, x.z - (vz - vn * n.nz) * keep)
  }

  /** Writes the body into the bones. */
  apply() {
    const { p, bone } = this, hips = bone.hips!
    hips.parent!.updateWorldMatrix(true, false)
    hips.position.copy(hips.parent!.worldToLocal(v1.copy(p[P.pelvis]!)))
    const low = this.frame(P.hipL, P.hipR, P.pelvis, P.mid, new Quaternion()).multiply(this.hips0)
    const high = this.frame(P.shL, P.shR, P.mid, P.neck, new Quaternion()).multiply(this.chest0)
    this.set('hips', low)
    this.set('spine', q3.copy(low).slerp(high, 0.5))
    this.set('chest', high)
    const neck = this.swing('neck', high, P.neck, P.head)
    this.set('head', neck)
    for (const [s, sh, el, ha, hi, kn, ft] of [['l', P.shL, P.elL, P.haL, P.hipL, P.knL, P.ftL], ['r', P.shR, P.elR, P.haR, P.hipR, P.knR, P.ftR]] as const) {
      const arm = this.swing('arm_' + s, high, sh, el)
      this.set('hand_' + s, this.swing('fore_' + s, arm, el, ha))
      const leg = this.swing('thigh_' + s, low, hi, kn)
      this.set('foot_' + s, this.swing('shin_' + s, leg, kn, ft))
    }
  }
  /** `turn` is how far this part has turned since the hit, in world space. */
  private set(n: string, turn: Quaternion) {
    const b = this.bone[n]!
    b.parent!.getWorldQuaternion(q1)
    b.quaternion.copy(q1.invert()).multiply(q2.copy(turn).multiply(this.rest.get(n)!))
    b.updateWorldMatrix(false, false)
  }
  /** Carries a limb along with its parent, then points it along its rod. */
  private swing(n: string, parent: Quaternion, a: P, b: P) {
    const dir = v1.copy(this.p[b]!).sub(this.p[a]!).normalize()
    const from = v2.copy(up).applyQuaternion(q2.copy(parent).multiply(this.rest.get(n)!))
    const turn = new Quaternion().setFromUnitVectors(from, dir).multiply(parent)
    this.set(n, turn)
    return turn
  }
  /** Puts the hips back where the animations expect them. */
  release() { this.bone.hips!.position.copy(this.hipsAt) }
}

const LYING = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 2)
/** The weapon that slips out of the hands and ends up lying on its side. */
export class Dropped {
  private readonly v: Vector3
  private readonly end: Quaternion
  private down = false
  private rest = 0
  done = false
  constructor(private readonly o: Object3D, private readonly ray: Ray, push: Push) {
    this.v = new Vector3(push.vx * 0.7 + push.dx * push.power * 0.45 + (Math.random() - 0.5), 0.6 + push.lift, push.vz * 0.7 + push.dz * push.power * 0.45 + (Math.random() - 0.5))
    const f = v1.set(0, 0, -1).applyQuaternion(o.quaternion)
    this.end = new Quaternion().setFromAxisAngle(up, Math.atan2(-f.x, -f.z) + (Math.random() - 0.5)).multiply(LYING)
  }
  /** `base` is the world position of the parent, which is never rotated. */
  step(dt: number, base: Vector3) {
    if (this.done) return
    const w = v2.copy(this.o.position).add(base)
    this.v.y -= GRAVITY * dt
    const l = this.v.length() * dt, h = l > 1e-5 ? this.ray(w, v1.copy(this.v).normalize(), l + 0.05) : null
    if (h && h.t > 0) {
      const n = v3.set(h.nx, h.ny, h.nz), into = this.v.dot(n)
      if (into < 0) this.v.addScaledVector(n, -into * 1.25).multiplyScalar(0.55)
      if (h.ny > 0.5) { this.down = true; w.y += Math.max(0, h.t) * v1.y + 0.045 }
    } else w.addScaledVector(this.v, dt)
    this.o.position.copy(w).sub(base)
    this.o.quaternion.slerp(this.end, Math.min(1, dt * (this.down ? 16 : 4)))
    if (this.down) this.rest += dt
    if (this.rest > 0.8) { this.o.quaternion.copy(this.end); this.done = true }
  }
}
