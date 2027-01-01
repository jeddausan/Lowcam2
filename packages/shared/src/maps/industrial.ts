import { MapBuilder, door, gap, hole, win } from './builder'

export const industrial = () => {
  const b = new MapBuilder('industrial', 'Industrial Complex', 'Freight warehouse, two-storey office and a container yard', [-40, -30, 40, 30], {
    skyTop: 0x3f78b4, skyHorizon: 0xc9dae2, sun: 0xffe2b4, sunPower: 4.8, sunDir: [-0.55, 0.62, 0.42], ambient: 0xb0c6de, ambientPower: 1.35,
    fog: 0xaec2d0, fogDensity: 0.0055, rain: false, wind: 0.5, ambience: 'yard',
  })
  b.slab(-42, -32, 42, 32, 0, 'asphalt', 1).perimeter(4.6, 'corrugated')

  // Main warehouse
  b.building(-18, -14, 18, 14, {
    h: 7.5, mat: 'corrugated', roof: 'roof', floor: 'concrete', reverb: 'hall',
    w: [gap(8, 4.2, 4), door(22), hole(15, 4, 5.2, 6.6)], e: [gap(20, 4.2, 4), door(6), hole(13, 4, 5.2, 6.6)],
    n: [door(6), gap(27, 3, 2.9), hole(17, 5, 5.2, 6.6)], s: [gap(9, 3, 2.9), door(30), hole(20, 7, 5.2, 6.6)],
  })
  for (const x of [-9, 0, 9]) for (const z of [-3.5, 13.6]) b.box(x, 0, z, 0.45, 7.5, 0.45, 'rust')
  for (const x of [-12, -6, 0, 6, 12]) b.box(x, 7.05, 0, 0.25, 0.4, 27.6, 'rust', { collide: false })
  // Office block, two floors, north-west corner
  b.building(-17.8, -13.8, -8, -5, { h: 3, t: 0.18, mat: 'plaster', roof: 'planks', floor: 'tile', n: null, w: null, e: [door(6.8), win(2.6, 1.8)], s: [door(2.4), win(6.4, 2.4)] })
  b.wall(-13, -13.8, -13, -5, { h: 3, t: 0.16, mat: 'plaster', open: [door(7)] })
  b.building(-17.8, -13.8, -8, -5, { y: 3.22, h: 2.8, t: 0.18, mat: 'plaster', roof: 'plaster', floor: null, n: null, w: null, e: [door(4.4)], s: [win(3, 2.8, 0.9, 2), win(7, 2.8, 0.9, 2)] })
  b.slab(-7.9, -13.85, -6, -1.5, 3.22, 'grate', 0.12).slab(-6, -13.85, 10, -12.2, 3.22, 'grate', 0.12)
  b.stairs(-6.95, 0, 4, 0, 1.7, 3.22, 5.5, 'grate').stairs(15.5, 0, -13, Math.PI / 2, 1.5, 3.22, 5.5, 'grate')
  b.rail(-6, -12.2, -6, -1.5, 3.22).rail(-6, -12.2, 10, -12.2, 3.22)
  b.props('desk', [[-15.6, -12.6, 0], [-10.4, -7, 90], [-15.4, -6.6, 180, 3.22], [-10.2, -12.6, 0, 3.22]])
  b.props('chair', [[-15.6, -11.7, 170], [-11.4, -7, 80], [-15.2, -7.6, 10, 3.22], [-10.4, -11.8, 200, 3.22]])
  b.props('locker', [[-9.1, -13.2, 0], [-17.3, -9.2, 90, 3.22]])
  // Warehouse floor
  for (const z of [0.6, 5, 9.4]) for (const x of [3, 5.9, 11.4, 14.3]) b.prop('shelf', x, z)
  b.props('crate', [[-3, -2, 8], [-3, -0.7, 0], [-12.5, 5.5, 20], [-13.6, 6.5, 0], [6, -6.5, 12], [7.3, -6.4, -4], [6.6, -6.4, 9, 1.2], [15.5, -7, 0], [-2, 10.5, 30]])
  b.props('crate_small', [[-2, -2.9, 30], [-3, -1.4, 10, 1.2], [14.3, -6.4, 22], [-12.4, 6.9, 8], [-3.2, 11.3, 5], [1.5, -10, 15]])
  b.props('pallet', [[1, -8, 5], [-15, 10.5, 0], [-15, 10.5, 4, 0.16], [9, 11.8, 90], [-7.6, 8.5, 10]])
  b.props('boxes', [[-15, 10.5, 4, 0.32], [1, -8, 5, 0.16], [16.4, 2.8, 90], [-10.5, 12.6, 0]])
  b.prop('forklift', -7.4, 11, 35).prop('generator', 12.2, -10.2, 0).props('barrel', [[17.2, -10.9], [16.6, -10.4], [-17, 13, 0], [-16.3, 13.2, 0], [0.2, 13, 0]])
  b.props('pipes', [[17.6, -2, 90, 4.4], [17.6, 3.4, 90, 4.4], [-4, 13.7, 0, 4.6]]).props('duct', [[0, -10, 0, 6.3], [6, -10, 0, 6.3], [-6, 8, 0, 6.3]])
  b.light(-13, 6.3, 6, 0xffe6c2, 26, 15).light(0, 6.3, -4, 0xffe6c2, 26, 15, 1).light(9, 6.3, 3, 0xffe6c2, 26, 15, 1).light(9, 6.3, 11, 0xffe6c2, 22, 14, 1)
  b.light(-15.4, 2.9, -9.5, 0xe9f2ff, 8, 7).light(-10.5, 2.9, -9.5, 0xe9f2ff, 8, 7).light(-13, 5.9, -9.5, 0xe9f2ff, 10, 9)
  b.switch(-7.85, 1.35, -4.8, Math.PI / 2, 1)

  // South annex
  b.building(-6, 18, 10, 27, { h: 3.2, mat: 'brick', roof: 'roof', n: [door(3), win(8, 2), gap(13, 2)], e: [door(4.5)], w: [gap(5, 1.8), win(1.9, 1.2)], s: [win(5, 2), win(11, 2)] })
  b.wall(2, 18, 2, 27, { h: 3.2, t: 0.18, mat: 'plaster', open: [gap(6.4, 1.6)] })
  b.props('shelf', [[-3.4, 26.3], [6, 26.3]]).props('crate', [[-0.2, 21.2, 10], [7.6, 21.6, 0]]).props('crate_small', [[0.6, 22.4, 40], [8.7, 22.6, 12]])
  b.prop('desk', -4.6, 20, 90).prop('boxes', 4, 25.4, 20).prop('barrel', 9.3, 26.3)
  b.light(-2, 3, 22.5, 0xffd9a0, 11, 9).light(6, 3, 22.5, 0xffd9a0, 11, 9)
  // North-east gatehouse
  b.building(23, -26, 31, -19, { h: 3, mat: 'concrete', roof: 'concrete', s: [door(2), win(5.6, 2)], w: [win(3.5, 2)], e: [door(3.5)] })
  b.prop('desk', 24.2, -22.4, 90).prop('locker', 29.6, -25.4).light(27, 2.8, -22.5, 0xe9f2ff, 9, 8)

  // Yards
  b.props('container', [[-29, -8, 90], [-29, 0.8, 90], [-25, 13, 0], [-25, 13, 0, 2.6], [-33, 20, 90], [28, 7, 90], [28, -2, 90], [24, 18, 0], [33.5, -13, 90], [22, 24.5, 0], [22, 24.5, 0, 2.6], [-22, -24, 0], [-14.8, -24, 0], [4, -25, 0], [-14, 23, 90]])
  b.prop('truck', -22.5, -1.6, 180).prop('truck', 22.6, 9.5, 90).prop('tank', 14.5, -19).prop('tank', 16.6, -19).prop('dumpster', -10.4, 16, 0).prop('dumpster', 20, -8, 90)
  b.props('jersey', [[-30, -17, 0], [-27.5, -17, 4], [31, 14.5, 0], [33.6, 14.6, 3], [-2, -18.5, 0], [0.4, -18.6, 5], [14, 18.5, 90]])
  b.props('crate', [[-20.2, 7.2, 14], [20.2, -3.6, 0], [20.4, -2.3, 12], [-7, -17.6, 0], [15.8, 24.5, 30], [-34.4, 5, 0], [35, 0, 0]])
  b.props('barrel', [[-19.2, -9.8], [-19.3, -10.6], [19.2, 1.2], [12.8, -16.3], [-36.8, 12]]).props('tires', [[-19.6, 16.2], [30, 22, 0], [-36, -4, 0]]).props('pallet', [[21, -16, 12], [-19.8, 21, 40]])
  b.props('debris', [[-22, 8, 0], [18.9, -17, 80], [2, 16, 30], [-31, 14, 120], [30, 0, 40]]).props('streetlamp', [[-20.6, -16.5, 0], [20.6, 15.6, 180], [-37, 26, 90]])

  b.spawns(0, [[-36.5, -26], [-34.5, -23.5], [-36.8, -21], [-33.5, -26.5], [-31.2, -24], [-36.6, -17.4]], -20, -20)
  b.spawns(1, [[36.5, 26], [34.5, 23.5], [36.8, 21], [33.5, 26.5], [30.8, 26], [36.6, 17.4]], 20, 20)
  b.spawns(-1, [[0, -21], [36, -25], [-36, 25], [0, 16.2], [-16, -9.5, 3.25], [14, -4], [-10, 9]], 0, 0)
  b.site('A', 0, 7.5, 2.8).site('B', 6, 23.4, 2.6)
  b.pickup('ammo', -10, -3.4).pickup('med', 12.6, 12.9).pickup('ammo', -4.2, 22.4).pickup('med', 27, -20.6).pickup('ammo', -16.6, -12.8, 3.25)
  return b.def
}
