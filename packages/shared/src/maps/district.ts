import { MapBuilder, door, gap, hole, win } from './builder'

export const district = () => {
  const b = new MapBuilder('district', 'Abandoned District', 'Rain-soaked crossroads, stairwells and connected rooftops', [-36, -30, 36, 30], {
    skyTop: 0x39434f, skyHorizon: 0x7f8584, sun: 0xb9c8d8, sunPower: 1.2, sunDir: [0.4, 0.75, -0.5], ambient: 0x93a3b4, ambientPower: 1.25,
    fog: 0x6b7477, fogDensity: 0.016, rain: true, wind: 0.9, ambience: 'city',
  })
  b.slab(-38, -32, 38, 32, 0, 'asphalt', 1).perimeter(8, 'brick')
  b.mirror(() => {
    // Apartment block: two floors and a roof, stairwell in the middle
    const x0 = -29, z0 = -23, x1 = -11, z1 = -7, h = 3.2, f = h + 0.22
    b.building(x0, z0, x1, z1, { h, mat: 'brick', floor: 'tile', roof: 'concrete', roofHole: [-21.2, -21.6, -19.2, -16], s: [door(3), win(7), gap(11, 1.8), win(15.4)], e: [door(12), hole(5)], w: [win(4), door(11)], n: [win(5), door(15)] })
    b.building(x0, z0, x1, z1, { y: f, h: 3, mat: 'brick', floor: null, roof: 'concrete', roofHole: [-21.2, -15, -19.2, -9.4], s: [win(3), hole(7), win(11), win(15.4)], e: [win(5), gap(13, 1.6)], w: [win(4), win(11)], n: [win(5), hole(13)] })
    b.stairs(-20.2, 0, -16, 0, 1.8, f, 5.4).stairs(-20.2, f, -15, Math.PI, 1.8, 3.22, 5.4)
    b.wall(-22, z0, -22, z1, { h, t: 0.18, mat: 'plaster', open: [gap(3, 1.3), door(12.5)] }).wall(-18.4, z0, -18.4, z1, { h, t: 0.18, mat: 'plaster', open: [door(4), gap(11.4, 1.4)] })
    b.wall(-22, z0, -22, z1, { y: f, h: 3, t: 0.18, mat: 'plaster', open: [door(4), gap(11, 1.4)] }).wall(-18.4, z0, -18.4, z1, { y: f, h: 3, t: 0.18, mat: 'plaster', open: [gap(3.4, 1.4), door(12)] })
    b.wall(x0, -15, -22, -15, { h, t: 0.18, mat: 'plaster', open: [gap(3.4, 1.4)] }).wall(-18.4, -14, x1, -14, { y: f, h: 3, t: 0.18, mat: 'plaster', open: [gap(3.6, 1.4)] })
    b.rail(-21.2, -21.6, -21.2, -16, f).rail(-21.2, -16, -19.2, -16, f)
    const ry = f + 3.22
    b.rail(-21.2, -15, -21.2, -9.4, ry).rail(-21.2, -15, -19.2, -15, ry)
    // Roof parapet with an opening to the plank bridge
    b.wall(x0, z0, x1, z0, { y: ry, h: 0.9, mat: 'brick' }).wall(x0, z1, x1, z1, { y: ry, h: 0.9, mat: 'brick' }).wall(x0, z0, x0, z1, { y: ry, h: 0.9, mat: 'brick' }).wall(x1, z0, x1, z1, { y: ry, h: 0.9, mat: 'brick' })
    b.prop('generator', -26, -18, 0, ry).prop('tank', -14, -20, 0, ry).props('duct', [[-25, -10, 90, ry + 0.4], [-14, -11, 0, ry + 0.4]])
    // Second-floor balcony down to the alley
    b.slab(-10.9, -12, -8.6, -7.6, f, 'grate', 0.12).rail(-8.6, -12, -8.6, -7.6, f).rail(-10.9, -7.6, -8.6, -7.6, f).stairs(-9.75, 0, -17.6, Math.PI, 1.7, f, 5.6, 'grate')
    b.props('sofa', [[-27.6, -9.2, 90], [-14, -8.2, 180, f]]).props('desk', [[-24.4, -21.8, 0], [-12.6, -20, 90], [-27, -20.6, 90, f]]).props('chair', [[-24.4, -20.8, 160], [-26, -20.6, 100, f], [-16, -9.4, 30, f]])
    b.props('locker', [[-12.2, -14.8, 90], [-28.4, -13, 90, f]]).props('boxes', [[-16.4, -21.9, 0], [-23.4, -8.4, 20, f], [-13, -22, 0, f]]).props('crate_small', [[-15.6, -10, 20], [-24, -13.6, 14]])
    b.light(-25.4, 3, -11, 0xffcf8a, 9, 8).light(-15, 3, -18, 0xffcf8a, 9, 8).light(-20.2, 6.3, -12, 0xdfe8ff, 8, 9).light(-25.4, 6.3, -19, 0xffcf8a, 8, 8)

    // Corner shop
    b.building(11, -22, 25, -9, { h: 3.6, mat: 'plaster', tint: 0xc9b79a, roof: 'roof', floor: 'tile', s: [win(3.6, 3.4, 0.6, 2.6), door(7.4), win(11, 3, 0.6, 2.6)], w: [gap(3, 1.6)], n: [door(10)], e: [door(9.5), win(4)] })
    b.wall(11, -17, 25, -17, { h: 3.6, t: 0.18, mat: 'plaster', open: [door(4), gap(11.4, 1.5)] })
    b.props('shelf', [[14.4, -13, 90], [17.4, -13, 90], [20.4, -13, 90]]).props('crate', [[22.6, -20.6, 6], [13, -21, 0]]).props('boxes', [[24, -15.8, 90], [16.6, -21.4, 0]]).prop('desk', 23, -10.8, 0)
    b.light(18, 3.3, -13, 0xd8f0ff, 12, 10).light(17, 3.3, -19.5, 0xffcf8a, 8, 8)

    // Street furniture
    b.prop('car', -6.5, -4, 78).prop('car', 8.4, -3.4, 12).prop('dumpster', -6.6, -21, 90).prop('dumpster', 27.4, -12, 90).prop('truck', 21, -3.8, 82)
    b.props('jersey', [[-1.5, -9, 10], [1, -9.3, -4], [-15, -3.6, 90], [31, -8, 0]]).props('crate', [[7.2, -14.5, 0], [7.4, -20, 18], [-31.6, -5, 10]]).props('barrel', [[9.8, -9.6], [-31.5, -20], [27, -18]])
    b.props('sandbags', [[-2.6, -20, 0], [28.6, -22.6, 90]]).props('streetlamp', [[-9.4, -5.8, 0], [10, -7.8, 0]]).props('debris', [[-3, -6, 0], [4, -16, 70], [-32, -12, 30], [14, -5, 160], [-5, -15, 200]])
    b.props('tires', [[2.8, -21.5], [-32.5, -26.6]]).prop('fence', 0, -25.6, 0).prop('fence', 29.5, -16, 0)
    b.light(-9, 4.8, -5.8, 0xffc27a, 24, 12, 0, false).light(10.4, 4.8, -7.8, 0xffc27a, 24, 12, 0, false)
    b.spawns(0, [[-33.6, -27.6], [-31, -27.8], [-28.4, -26.6], [-33.8, -24.6], [-25.4, -27.4], [-22, -26.4]], -20, -10)
    b.spawns(-1, [[13, -26.5], [-14, -9.4], [30, -27], [18, -20], [-24, -12, f]], 0, 0)
    b.pickup('ammo', -24.4, -17.6, f).pickup('med', 18.8, -20.8).pickup('ammo', 5.6, -10.5)
  })
  // Traffic island at the crossroads
  b.box(0, 0, 0, 5, 0.16, 5, 'concrete').props('jersey', [[0, -2, 0, 0.16], [0, 2, 0, 0.16]]).prop('container', 0, 0, 24, 0.16).props('sandbags', [[-4.6, 0.6, 90], [4.6, -0.6, 90]])
  b.site('A', 14.8, 14.6, 2.6).site('B', -14.8, 11, 2.6)
  return b.def
}
