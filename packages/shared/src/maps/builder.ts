import type { MatId } from '../world/materials'
import type { PropType } from '../world/props'
import type { Atmosphere, MapDef, MapId, Reverb, Solid } from './types'

export interface Opening {
  /** Distance along the wall to the middle of the opening. */
  at: number; w: number; top?: number; sill?: number; fill?: 'door' | 'glass'
}
export interface WallOpts { h?: number; y?: number; t?: number; mat?: MatId; open?: Opening[]; tint?: number }
export interface BuildingOpts {
  y?: number; h?: number; t?: number; mat?: MatId; tint?: number
  floor?: MatId | null; roof?: MatId | null
  /** n = low z, s = high z (both run west to east); w = low x, e = high x (both run north to south). */
  n?: Opening[] | null; s?: Opening[] | null; w?: Opening[] | null; e?: Opening[] | null
  roofHole?: [number, number, number, number]
  reverb?: Reverb
}

export const door = (at: number, w = 1.15): Opening => ({ at, w, fill: 'door', top: 2.15 })
export const gap = (at: number, w = 1.6, top = 2.3): Opening => ({ at, w, top })
export const win = (at: number, w = 1.5, sill = 0.95, top = 2.1): Opening => ({ at, w, sill, top, fill: 'glass' })
export const hole = (at: number, w = 1.5, sill = 0.95, top = 2.1): Opening => ({ at, w, sill, top })

/** Declarative helper that turns architectural calls into the flat lists of a MapDef. */
export class MapBuilder {
  readonly def: MapDef
  private groundFn: (x: number, z: number) => number = () => 0

  constructor(id: MapId, name: string, blurb: string, bounds: [number, number, number, number], atmosphere: Atmosphere) {
    this.def = {
      id, name, blurb, bounds: { x0: bounds[0], z0: bounds[1], x1: bounds[2], z1: bounds[3] }, atmosphere,
      solids: [], props: [], doors: [], glass: [], lights: [], switches: [], pickups: [], spawns: [], sites: [], zones: [], targets: [], terrain: null,
    }
  }

  /** Box by horizontal centre, bottom height and full size. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, mat: MatId, o: Partial<Solid> = {}) {
    if (w < 0.005 || h < 0.005 || d < 0.005) return this
    this.def.solids.push({ shape: 'box', x, y: y + h / 2, z, hx: w / 2, hy: h / 2, hz: d / 2, ry: 0, rx: 0, mat, visible: true, collide: true, ...o })
    return this
  }
  cyl(x: number, y: number, z: number, r: number, h: number, mat: MatId) {
    this.def.solids.push({ shape: 'cyl', x, y: y + h / 2, z, hx: r, hy: h / 2, hz: r, ry: 0, rx: 0, mat, visible: true, collide: true })
    return this
  }
  /** Flat slab between two corners whose top surface is at `y`. */
  slab(x0: number, z0: number, x1: number, z1: number, y: number, mat: MatId, thick = 0.25, holeRect?: [number, number, number, number]) {
    const put = (a: number, b: number, c: number, d: number) => this.box((a + c) / 2, y - thick, (b + d) / 2, c - a, thick, d - b, mat)
    if (!holeRect) return put(x0, z0, x1, z1)
    const [hx0, hz0, hx1, hz1] = holeRect
    put(x0, z0, x1, hz0); put(x0, hz1, x1, z1); put(x0, hz0, hx0, hz1); put(hx1, hz0, x1, hz1)
    return this
  }
  wall(x0: number, z0: number, x1: number, z1: number, o: WallOpts = {}) {
    const { h = 3, y = 0, t = 0.25, mat = 'concrete', open = [], tint } = o
    const len = Math.hypot(x1 - x0, z1 - z0)
    const ux = (x1 - x0) / len, uz = (z1 - z0) / len
    const ry = Math.atan2(-uz, ux)
    const piece = (a: number, b: number, lo: number, hi: number) => {
      const m = (a + b) / 2
      this.box(x0 + ux * m, y + lo, z0 + uz * m, b - a, hi - lo, t, mat, { ry, tint })
    }
    let cur = 0
    for (const op of [...open].sort((a, b) => a.at - b.at)) {
      const a = op.at - op.w / 2, b = op.at + op.w / 2, sill = op.sill ?? 0, top = Math.min(op.top ?? 2.3, h)
      piece(cur, a, 0, h)
      piece(a, b, 0, sill)
      piece(a, b, top, h)
      const cx = x0 + ux * op.at, cz = z0 + uz * op.at
      if (op.fill === 'door') this.def.doors.push({ x: cx, y, z: cz, w: op.w, h: top, ry })
      if (op.fill === 'glass') this.def.glass.push({ x: cx, y: y + (sill + top) / 2, z: cz, w: op.w, h: top - sill, ry })
      cur = b
    }
    piece(cur, len, 0, h)
    return this
  }
  building(x0: number, z0: number, x1: number, z1: number, o: BuildingOpts = {}) {
    const { y = 0, h = 3, t = 0.25, mat = 'concrete', tint, floor = 'concrete', roof = 'concrete', reverb = 'room' } = o
    const e = t / 2
    const shift = (l: Opening[] | undefined, by: number) => (l ?? []).map((q) => ({ ...q, at: q.at + by }))
    if (o.n !== null) this.wall(x0 - e, z0, x1 + e, z0, { h, y, t, mat, tint, open: shift(o.n, e) })
    if (o.s !== null) this.wall(x0 - e, z1, x1 + e, z1, { h, y, t, mat, tint, open: shift(o.s, e) })
    if (o.w !== null) this.wall(x0, z0 + e, x0, z1 - e, { h, y, t, mat, tint, open: shift(o.w, -e) })
    if (o.e !== null) this.wall(x1, z0 + e, x1, z1 - e, { h, y, t, mat, tint, open: shift(o.e, -e) })
    if (floor) this.slab(x0 + e, z0 + e, x1 - e, z1 - e, y + 0.03, floor, 0.05)
    if (roof) this.slab(x0 - e, z0 - e, x1 + e, z1 + e, y + h + 0.22, roof, 0.22, o.roofHole)
    this.zone(x0, z0, x1, z1, y - 0.5, y + h, reverb)
    return this
  }
  /** Straight stairs: walkable ramp collider plus visual steps. Climbs from (x,z) along `dir` (radians, 0 = -z). */
  stairs(x: number, y: number, z: number, dir: number, width: number, rise: number, run: number, mat: MatId = 'concrete') {
    const fx = -Math.sin(dir), fz = -Math.cos(dir)
    const ang = Math.atan2(rise, run), len = Math.hypot(rise, run), t = 0.2
    this.def.solids.push({
      shape: 'box', x: x + (fx * run) / 2 + fx * Math.sin(ang) * t / 2, y: y + rise / 2 - (Math.cos(ang) * t) / 2, z: z + (fz * run) / 2 + fz * Math.sin(ang) * t / 2,
      hx: width / 2, hy: t / 2, hz: len / 2, ry: dir, rx: ang, mat, visible: false, collide: true,
    })
    const n = Math.max(2, Math.round(rise / 0.19)), sr = run / n, sh = rise / n
    for (let i = 0; i < n; i++) {
      const d = sr * (i + 0.5)
      this.box(x + fx * d, y + Math.max(0, sh * i - 0.12), z + fz * d, width, sh + (i ? 0.12 : 0), sr, mat, { ry: dir, collide: false })
    }
    return this
  }
  ramp(x: number, y: number, z: number, dir: number, width: number, rise: number, run: number, mat: MatId = 'concrete') {
    this.stairs(x, y, z, dir, width, rise, run, mat)
    // Replace the visual steps with the ramp itself.
    const s = this.def.solids
    while (!s[s.length - 1]!.collide) s.pop()
    s[s.length - 1]!.visible = true
    return this
  }
  rail(x0: number, z0: number, x1: number, z1: number, y: number) {
    this.wall(x0, z0, x1, z1, { y: y + 0.95, h: 0.06, t: 0.06, mat: 'metal' })
    this.wall(x0, z0, x1, z1, { y: y + 0.5, h: 0.04, t: 0.04, mat: 'metal' })
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.5))
    for (let i = 0; i <= n; i++) this.box(x0 + ((x1 - x0) * i) / n, y, z0 + ((z1 - z0) * i) / n, 0.05, 0.98, 0.05, 'metal')
    // Invisible collider so nobody slips between the bars.
    const last = this.def.solids.length
    this.wall(x0, z0, x1, z1, { y, h: 1, t: 0.08, mat: 'grate' })
    for (let i = last; i < this.def.solids.length; i++) this.def.solids[i]!.visible = false
    return this
  }
  setGround(f: (x: number, z: number) => number) { this.groundFn = f; return this }
  ground(x: number, z: number) { return this.groundFn(x, z) }
  terrain(size: number, n: number, mat: MatId) {
    const heights = new Float32Array((n + 1) * (n + 1))
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) heights[j * (n + 1) + i] = this.groundFn((i / n - 0.5) * size, (j / n - 0.5) * size)
    this.def.terrain = { size, n, heights, mat }
    return this
  }
  prop(type: PropType, x: number, z: number, deg = 0, y?: number, s = 1) {
    this.def.props.push({ type, x, y: y ?? this.groundFn(x, z), z, ry: (deg * Math.PI) / 180, s })
    return this
  }
  props(type: PropType, list: [number, number, number?, number?][]) {
    for (const [x, z, d, y] of list) this.prop(type, x, z, d ?? 0, y)
    return this
  }
  /** Light with its fixture hanging right above it. */
  light(x: number, y: number, z: number, color = 0xffe2b8, power = 9, range = 11, group = 0, fixture = true) {
    this.def.lights.push({ x, y, z, color, power, range, group })
    if (fixture) this.prop('lamp', x, z, 0, y)
    return this
  }
  switch(x: number, y: number, z: number, ry: number, group: number) { this.def.switches.push({ x, y, z, ry, group }); return this }
  pickup(kind: 'ammo' | 'med', x: number, z: number, y?: number) { this.def.pickups.push({ kind, x, y: y ?? this.groundFn(x, z), z }); return this }
  /** Spawns facing the given point. */
  spawns(team: 0 | 1 | -1, list: [number, number, number?][], fx: number, fz: number) {
    for (const [x, z, y] of list) this.def.spawns.push({ x, z, y: (y ?? this.groundFn(x, z)) + 0.05, team, yaw: Math.atan2(x - fx, z - fz) })
    return this
  }
  site(name: 'A' | 'B', x: number, z: number, r = 2.6, y?: number) { this.def.sites.push({ name, x, y: y ?? this.groundFn(x, z), z, r }); return this }
  zone(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, reverb: Reverb) { this.def.zones.push({ x0, z0, x1, z1, y0, y1, reverb }); return this }
  perimeter(h: number, mat: MatId, t = 0.4) {
    const { x0, z0, x1, z1 } = this.def.bounds
    this.building(x0, z0, x1, z1, { h, mat, t, floor: null, roof: null })
    this.def.zones.pop()
    return this
  }
  /** Runs `fn`, then repeats everything it added rotated 180° about the origin with the teams swapped. */
  mirror(fn: () => void) {
    const d = this.def
    const lists = [d.solids, d.props, d.doors, d.glass, d.lights, d.switches, d.pickups, d.spawns, d.zones] as object[][]
    const from = lists.map((l) => l.length)
    fn()
    lists.forEach((l, i) => {
      for (const it of l.slice(from[i])) {
        const c = { ...it } as Record<string, number>
        if ('x' in it) { c.x = -c.x!; c.z = -c.z! }
        if ('ry' in it) c.ry = c.ry! + Math.PI
        if ('yaw' in it) c.yaw = c.yaw! + Math.PI
        if ('team' in it && c.team! >= 0) c.team = 1 - c.team!
        if ('group' in it && c.group! > 0) c.group = c.group! + 10
        if ('x0' in it) { const z = it as { x0: number; z0: number; x1: number; z1: number }; c.x0 = -z.x1; c.x1 = -z.x0; c.z0 = -z.z1; c.z1 = -z.z0 }
        if (this.def.terrain && (l === d.props || l === d.spawns || l === d.pickups)) { const q = it as { x: number; y: number; z: number }; c.y = this.groundFn(c.x!, c.z!) + q.y - this.groundFn(q.x, q.z) }
        l.push(c)
      }
    })
    return this
  }
}
