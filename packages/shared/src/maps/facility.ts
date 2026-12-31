import { MapBuilder, door, gap, hole, win } from './builder'

export const facility = () => {
  const b = new MapBuilder('facility', 'Military Facility', 'Command centre, barracks and a plywood kill house', [-38, -28, 38, 28], {
    skyTop: 0x6d92b8, skyHorizon: 0xd9d2bd, sun: 0xffe9c4, sunPower: 3.8, sunDir: [-0.35, 0.8, -0.45], ambient: 0xc7cbd0, ambientPower: 1.05,
    fog: 0xcabfa6, fogDensity: 0.007, rain: false, wind: 0.6, ambience: 'base',
  })
  b.slab(-40, -30, 40, 30, 0, 'gravel', 1).perimeter(4, 'concrete')
  // Command centre: ring of rooms around the operations room
  b.building(-13, -9, 13, 9, {
    h: 3.4, mat: 'concrete', roof: 'concrete', floor: 'tile', n: [door(4), win(9), gap(16, 1.8), win(22)], s: [win(4), gap(10, 1.8), win(17), door(22)],
    w: [gap(9, 2), win(3)], e: [gap(9, 2), win(15)],
  })
  b.building(-5.5, -4, 5.5, 4, { h: 3.4, t: 0.18, mat: 'plaster', floor: null, roof: null, n: [win(3, 2.4), door(8.4)], s: [door(2.6), win(8, 2.4)], w: [gap(4, 1.5)], e: [gap(4, 1.5)] })
  b.def.zones.pop()
  b.mirror(() => {
    b.wall(-13, -4, -8.2, -4, { h: 3.4, t: 0.18, mat: 'plaster', open: [door(2.4)] }).wall(-8.2, -9, -8.2, -4, { h: 3.4, t: 0.18, mat: 'plaster', open: [gap(3, 1.3)] })
    b.wall(0.6, -9, 0.6, -6.4, { h: 3.4, t: 0.18, mat: 'plaster' })
    b.props('desk', [[-11.8, -7.8, 90], [-9.4, 5.6, 0], [2.4, -7.9, 0]]).props('chair', [[-10.8, -7.6, 70], [-9.4, 6.4, 190], [2.4, -7, 170]]).props('console', [[-3.4, -3.4, 0], [-1.4, -3.4, 0]]).props('locker', [[-12.4, 2.2, 90], [10, -8.4, 0]]).props('crate_small', [[-6.8, 7.6, 20], [7.4, -5.2, 6]])
    b.light(-10.6, 3.2, -6.5, 0xe6f0ff, 9, 8).light(-2.6, 3.2, 0, 0xe6f0ff, 11, 9, 1).light(-9.4, 3.2, 3.5, 0xe6f0ff, 10, 9).light(4, 3.2, -6.4, 0xe6f0ff, 9, 8)

    // Barracks
    b.building(-32, -23, -16, -14.5, { h: 3, mat: 'plaster', tint: 0xb9b491, roof: 'roof', floor: 'planks', s: [door(3), win(7), gap(12.5, 1.6)], n: [win(4), win(12)], e: [door(4)], w: [door(5.6)] })
    b.wall(-24.5, -23, -24.5, -14.5, { h: 3, t: 0.16, mat: 'plaster', open: [gap(5.8, 1.5)] })
    b.props('bunk', [[-31, -21.6, 0], [-29, -21.6, 0], [-27, -21.6, 0], [-22.8, -21.6, 0], [-20.8, -21.6, 0], [-18.8, -21.6, 0], [-31, -17, 0]]).props('locker', [[-25.4, -15.1, 0], [-17.2, -22.4, 0]]).prop('crate', -21, -16, 8)
    b.light(-28, 2.8, -18.6, 0xfff0d0, 10, 9).light(-20, 2.8, -18.6, 0xfff0d0, 10, 9)

    // Kill house (roofless plywood)
    const k = { h: 2.6, t: 0.14, mat: 'planks' as const }
    b.building(15, -23, 30, -11, { ...k, floor: null, roof: null, w: [gap(3), hole(9)], s: [gap(4), gap(12), hole(8)], e: [gap(6)], n: [gap(10), hole(4)] })
    b.def.zones.pop()
    b.wall(20, -23, 20, -15.4, { ...k, open: [gap(4.4, 1.3)] }).wall(20, -15.4, 26, -15.4, { ...k, open: [gap(3, 1.3)] }).wall(25, -23, 25, -18.4, { ...k, open: [gap(2.2, 1.4)] }).wall(25, -18.4, 30, -18.4, { ...k, open: [hole(2.4)] })
    b.props('tires', [[17, -13], [28.6, -13], [22.4, -21.6], [27.6, -21.6]]).props('crate', [[23, -17, 10], [16.4, -20.8, 0]]).props('barrel', [[29, -16.6], [21, -12]])

    // Yard
    b.props('container', [[-22, -7, 0], [-32.6, -3, 90]]).prop('truck', -18.4, 1.5, 176).prop('generator', -15, -11.5, 0).prop('tank', 33.4, -23.6).prop('tank', 33.4, -21.6)
    b.props('sandbags', [[-15.6, 6, 90], [-7, -12, 0], [7, -11.8, 10], [16.6, -6.4, 90], [-25.6, 0.8, 90]]).props('jersey', [[-2, -13.5, 0], [0.6, -13.6, 4], [24, -7.6, 0], [26.4, -7.4, -5], [-35, -11, 0]])
    b.props('crate', [[-13.9, -19.8, 5], [11, -19, 0], [11.1, -17.7, 0], [4, -22.4, 15], [31.8, -6, 0]]).props('crate_small', [[11, -18.4, 20, 1.2], [-7.6, -20, 40]]).props('barrel', [[13.9, -10.6], [-33.6, -13.6], [3, -21.4]]).props('streetlamp', [[-14.4, -13.4, 0], [33, -9, 90]]).props('debris', [[-9, -16, 20], [20, -9, 70]])
    b.spawns(0, [[-35.6, -25.6], [-33.6, -25.8], [-35.8, -22.6], [-35.4, -19], [-30, -25.6], [-26.6, -25.6]], -14, -24)
    b.spawns(-1, [[0, -24], [22, -20], [-10.5, 7], [33.6, -14], [-22, -10]], 0, 0)
    b.pickup('ammo', -29, -15.6).pickup('med', 11.6, -7.6).pickup('ammo', 28.6, -20)
  })
  b.prop('desk', 0, 0, 0).prop('desk', 0, 0.9, 180).switch(-5.3, 1.35, -2.9, -Math.PI / 2, 1)
  b.def.lights.forEach((l) => { if (l.group > 10) l.group = 1 })
  b.site('A', 0, 2.2, 2.3).site('B', 21.6, 13.6, 2.5)
  return b.def
}
