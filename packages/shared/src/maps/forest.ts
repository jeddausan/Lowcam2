import { rng } from '../utilities/math'
import { MapBuilder, door, gap, hole, win } from './builder'

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }

export const forest = () => {
  const b = new MapBuilder('forest', 'Forest Outpost', 'A radio outpost in a misty pine forest', [-44, -40, 44, 40], {
    skyTop: 0x5b91bd, skyHorizon: 0xe0dfca, sun: 0xffd99a, sunPower: 4.8, sunDir: [0.62, 0.46, 0.3], ambient: 0xa9c6d6, ambientPower: 1.1,
    fog: 0xb2c4c4, fogDensity: 0.0125, rain: false, wind: 0.8, ambience: 'forest',
  })
  const pads: [number, number, number][] = [[0, 0, 17], [-31, -27, 6], [31, 27, 6], [-26, 20, 6], [26, -20, 6]]
  const road = (x: number) => Math.sin(x * 0.07) * 5
  const h = (x: number, z: number) => {
    let v = 1.5 * Math.sin(x * 0.13 + 1) * Math.cos(z * 0.11) + 0.8 * Math.sin(x * 0.27 + z * 0.2) + 0.35 * Math.sin(z * 0.5 - x * 0.31)
    v *= smooth(3, 9, Math.abs(z - road(x)))
    for (const [px, pz, r] of pads) v *= smooth(r, r + 7, Math.hypot(x - px, z - pz))
    return v + 7 * smooth(38, 52, Math.max(Math.abs(x), Math.abs(z) + 4))
  }
  b.setGround(h).terrain(128, 96, 'grass')
  b.building(-44, -40, 44, 40, { y: -3, h: 18, t: 0.4, floor: null, roof: null })
  b.def.zones.pop()
  for (const s of b.def.solids) s.visible = false

  // Command post
  b.building(-6, -4.5, 6, 4.5, { h: 3, mat: 'concrete', roof: 'concrete', w: [door(4.5), hole(2, 1.4, 1.1, 1.8)], e: [door(4.5), hole(7, 1.4, 1.1, 1.8)], n: [hole(3, 2, 1.1, 1.8), gap(9, 1.5)], s: [gap(3, 1.5), hole(9, 2, 1.1, 1.8)] })
  b.wall(0, -4.4, 0, 4.4, { h: 3, t: 0.2, mat: 'concrete', open: [gap(1.6, 1.4), door(7)] })
  b.stairs(8.4, 0, 4.6, 0, 1.4, 3.22, 6, 'planks').slab(6.1, -3.4, 9.1, -1.4, 3.22, 'planks', 0.12).box(8.9, 0, -3.2, 0.2, 3.1, 0.2, 'wood')
  b.props('sandbags', [[-4.6, -4, 0, 3.22], [4.6, 4, 0, 3.22], [-5.4, 0, 90, 3.22]])
  b.prop('console', -4.6, -3.7).prop('console', 4.5, 3.8, 180).prop('desk', 4.8, -3, 90).prop('chair', 3.9, -3, 80).prop('locker', -5.3, 2.8, 90).prop('crate', -1, 3.4, 12)
  b.light(-3, 2.8, 0, 0xffd9a0, 10, 8).light(3, 2.8, 0, 0xffd9a0, 10, 8)

  b.mirror(() => {
    // Barracks hut and watchtower on each side
    b.building(-15, 6.5, -7.5, 13.5, { h: 2.8, t: 0.16, mat: 'planks', roof: 'roof', floor: 'planks', n: [door(2), win(5.4, 1.6)], e: [door(5)], w: [win(3.5, 1.8)], s: [hole(3.7, 1.8)] })
    b.props('bunk', [[-14, 8.5, 0], [-14, 12.2, 0], [-9, 8, 0]]).prop('crate_small', -11.4, 12.6, 15).light(-11.2, 2.6, 10, 0xffc98a, 9, 8)
    const tx = -14.5, tz = -11, ty = 4.6
    for (const [dx, dz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]] as const) b.box(tx + dx, 0, tz + dz, 0.22, ty + 3, 0.22, 'wood')
    b.slab(tx - 1.8, tz - 1.8, tx + 1.8, tz + 1.8, ty, 'planks', 0.15).slab(tx - 2, tz - 2, tx + 2, tz + 2, ty + 3.1, 'roof', 0.12)
    b.wall(tx - 1.8, tz - 1.8, tx + 1.8, tz - 1.8, { y: ty, h: 1, t: 0.1, mat: 'planks' }).wall(tx - 1.8, tz + 1.8, tx + 1.8, tz + 1.8, { y: ty, h: 1, t: 0.1, mat: 'planks' }).wall(tx - 1.8, tz - 1.8, tx - 1.8, tz + 1.8, { y: ty, h: 1, t: 0.1, mat: 'planks' }).wall(tx + 1.8, tz - 1.8, tx + 1.8, tz + 1.8, { y: ty, h: 1, t: 0.1, mat: 'planks', open: [{ at: 1.8, w: 1.3 }] })
    b.stairs(tx + 8.8, 0, tz, Math.PI / 2, 1.2, ty, 7, 'planks')
    // Forward position
    b.building(-29.5, 17, -22.5, 23, { h: 2.7, t: 0.3, mat: 'concrete_dark', roof: 'concrete_dark', e: [gap(3, 1.6)], n: [hole(3.5, 3, 1, 1.7)], w: [gap(4.6, 1.4)], s: [hole(3.5, 3, 1, 1.7)] })
    b.prop('crate', -28.4, 18.2, 4).light(-26, 2.5, 20, 0xffc98a, 7, 7)
    b.props('sandbags', [[-19.6, -3.4, 90], [-19.6, 2.4, 90], [-7, -14.5, 0], [-2, 16, 0], [-20.4, 21.5, 80]]).props('crate', [[-10, -6.6, 12], [-8.6, -6.4, 0], [-17.4, 5, 30]])
    b.props('barrel', [[-7.2, -6.2], [-16, 14.6], [-22, 24]]).prop('generator', -3.4, 9.4, 90).prop('truck', -24.5, -1.2 + road(-24.5) * 0.5, 74).props('tires', [[-13, 3.6], [-21, -5.4]])
    b.props('fence', [[-19.6, 8, 90], [-19.6, 12, 90], [-19.6, -8, 90], [-19.6, -12, 90], [-9, 18.4, 0], [-13, 18.4, 0]])
    b.spawns(0, [[-34, -29], [-31.5, -31], [-29, -28.5], [-33, -25.5], [-29.5, -25], [-27, -30]], 0, 0)
    b.spawns(-1, [[-26, 27], [-10.5, 11], [12, 30], [-38, 4]], 0, 0)
    b.pickup('ammo', -13, 7.6).pickup('med', -23.6, 21.8)
  })
  b.prop('jersey', -13, 0, 90).prop('jersey', 13, 0, 90)
  b.site('A', -3, -1.4, 2.4).site('B', 11, -8.6, 2.6)

  // Woodland, deterministic
  const r = rng(77)
  const busy = (x: number, z: number, pad: number) =>
    Math.abs(z - road(x)) < 3.6 || pads.some(([px, pz, pr], i) => Math.hypot(x - px, z - pz) < pr + (i ? 0 : 3) + pad) || b.def.props.some((p) => p.type !== 'grass_tuft' && Math.hypot(p.x - x, p.z - z) < 1.7 + pad)
  const scatter = (n: number, pad: number, put: (x: number, z: number) => void) => {
    for (let i = 0, tries = 0; i < n && tries < 4000; tries++) {
      const x = (r() - 0.5) * 100, z = (r() - 0.5) * 92
      if (!busy(x, z, pad)) { put(x, z); i++ }
    }
  }
  scatter(9, 1.4, (x, z) => b.prop('rock_big', x, z, r() * 360, h(x, z) - 0.25))
  scatter(9, 1.2, (x, z) => b.prop('log', x, z, r() * 360))
  scatter(150, 0.4, (x, z) => b.prop(r() < 0.6 ? 'tree' : 'tree_b', x, z, r() * 360, h(x, z) - 0.12, 0.85 + r() * 0.5))
  scatter(20, 0, (x, z) => b.prop('rock', x, z, r() * 360, h(x, z) - 0.2, 0.6 + r() * 0.6))
  scatter(8, 0, (x, z) => b.prop('stump', x, z, r() * 360))
  scatter(85, -0.6, (x, z) => b.prop('bush', x, z, r() * 360, h(x, z) - 0.05, 0.7 + r() * 0.6))
  for (let i = 0; i < 800; i++) {
    const x = (r() - 0.5) * 86, z = (r() - 0.5) * 78
    if (Math.abs(z - road(x)) > 2.6 && Math.hypot(x, z) > 9) b.prop('grass_tuft', x, z, r() * 360, h(x, z) - 0.02, 0.7 + r() * 0.8)
  }
  return b.def
}
