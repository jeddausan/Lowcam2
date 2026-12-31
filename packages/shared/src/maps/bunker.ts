import { MapBuilder, door, gap, win } from './builder'

export const bunker = () => {
  const b = new MapBuilder('bunker', 'Underground Facility', 'Close corridors around a control room, lit by failing lamps', [-33, -23, 33, 23], {
    skyTop: 0x050607, skyHorizon: 0x0a0b0c, sun: 0x000000, sunPower: 0, sunDir: [0, 1, 0], ambient: 0x6e7c86, ambientPower: 0.12,
    fog: 0x0d1012, fogDensity: 0.02, rain: false, wind: 0, ambience: 'bunker',
  })
  const H = 3.2
  b.slab(-34, -24, 34, 24, 0, 'concrete_dark', 1).slab(-34, -24, 34, 24, H + 0.4, 'concrete_dark', 0.4).perimeter(H, 'concrete', 0.6).zone(-33, -23, 33, 23, -1, H + 0.5, 'bunker')
  const w = { h: H, t: 0.4, mat: 'concrete' as const }
  // Control room
  b.building(-8, -6, 8, 6, { ...w, t: 0.3, floor: 'tile', roof: null, n: [door(3), win(9, 4, 0.9, 2.2)], s: [door(13), win(7, 4, 0.9, 2.2)], w: [gap(6, 1.8)], e: [gap(6, 1.8)] })
  b.mirror(() => {
    // Inner ring corridor runs x ±11 / z ±9; everything beyond is rooms
    b.wall(-11, -9, 11, -9, { ...w, open: [gap(4, 2), door(12.4), gap(19, 2)] }).wall(-11, -9, -11, 9, { ...w, open: [gap(3, 2.2), gap(14, 2.2)] })
    // North store, split in two
    b.wall(1, -23, 1, -9, { ...w, open: [gap(4, 2), door(11)] }).wall(-17, -23, -17, -13, { ...w, open: [door(6)] }).wall(17, -23, 17, -9, { ...w, open: [gap(4, 2), door(12)] })
    b.wall(-17, -13, -11, -9, { ...w, open: [gap(3.4, 2)] })
    b.props('shelf', [[-13, -21.6, 0], [-9.6, -21.6, 0], [-13, -17.6, 0], [-9.6, -17.6, 0], [-4, -14.4, 90], [-2, -20.4, 90]]).props('crate', [[-6.4, -11, 10], [4, -20.6, 0], [5.3, -20.4, 12], [9.6, -13, 0], [13, -20.6, 30]]).props('crate_small', [[4.6, -20.6, 20, 1.2], [9.8, -14.2, 30], [-15.8, -14.6, 0]])
    b.props('barrel', [[15.8, -10.4], [15.1, -10.2], [-0.4, -22], [2, -10.4]]).prop('generator', 8.6, -17.4, 90).prop('tank', 12.8, -16, 0, 0, 0.95)
    // West wing: quarters and approach
    b.wall(-22, -13, -22, 23, { ...w, open: [gap(4, 2.2), gap(17, 2), door(29)] }).wall(-22, -13, -17, -13, { ...w, open: [gap(2.5, 2)] }).wall(-22, 1, -11, 1, { ...w, open: [door(3), gap(8.4, 1.6)] }).wall(-33, -4, -22, -4, { ...w, open: [gap(3, 2), gap(8.6, 1.8)] })
    b.props('bunk', [[-20.8, 2.6, 0], [-18.6, 2.6, 0], [-31.8, 8, 0], [-31.8, 11, 0], [-31.8, 14, 0]]).props('locker', [[-13, 1.6, 0], [-31.9, -1, 90], [-22.6, 9, 90]]).props('desk', [[-15, -7.6, 0], [-29, 18, 90]]).props('chair', [[-15, -6.6, 170], [-28, 18, 80]])
    b.props('crate', [[-19.6, -3, 0], [-19.4, -4.4, 14], [-25, 2, 8], [-30, -8.6, 0], [-27.8, 5.4, 20]]).props('crate_small', [[-13, -1, 30], [-24.4, 3.2, 4], [-26, -11, 10]]).props('boxes', [[-20.6, -10.6, 0], [-32, 21.6, 0]]).props('barrel', [[-23.2, -2.6], [-12.2, 7.8]])
    b.props('pipes', [[-10, -8.6, 0, 2.7], [-4, -8.6, 0, 2.7], [4, -8.6, 0, 2.7], [-10.6, -4, 90, 2.7], [-10.6, 4, 90, 2.7], [-22.4, 6, 90, 2.7], [-22.4, 14, 90, 2.7]]).props('duct', [[-28, -8, 0, 2.65], [-6, -16, 0, 2.65], [10, -20, 0, 2.65], [-16, 5, 0, 2.65]])
    b.props('console', [[-5.4, -5.4, 0], [-2.8, -5.4, 0]]).prop('sandbags', -9.6, 0, 90).prop('jersey', -27, -15, 0).prop('jersey', 5.6, -7.6, 90)
    const warm = 0xffb765, cold = 0xcfe4ff, red = 0xff5136
    b.light(-6, 3, -7.4, warm, 9, 9).light(6, 3, -7.4, warm, 9, 9).light(-9.5, 3, 0, warm, 9, 9).light(-12, 3, -19.6, cold, 9, 9).light(-5, 3, -13, cold, 9, 9).light(9, 3, -20, warm, 9, 9).light(12.6, 3, -12, cold, 9, 9)
    b.light(-19.6, 3, -8.6, warm, 8, 8).light(-15.6, 3, -3.4, cold, 9, 9).light(-16.4, 3, 6, cold, 9, 9).light(-27.6, 3, -9, warm, 10, 10).light(-27.6, 3, -19, red, 8, 10).light(-26, 3, 1.4, warm, 10, 10).light(-27.6, 3, 13, cold, 10, 11).light(-4, 3, 0, cold, 11, 10, 1)
    b.spawns(0, [[-31.4, -21.4], [-29, -21.2], [-26.6, -21.4], [-31.4, -18.6], [-24.6, -19], [-20, -20.6]], -27, -8)
    b.spawns(-1, [[-29, 16], [-9, -13], [-14, 7.6], [7, -21.6]], 0, 0)
    b.pickup('ammo', -20.8, -1).pickup('med', -9, -20).pickup('ammo', 15, -21.4)
  })
  b.def.lights.forEach((l) => { if (l.group > 10) l.group = 1 })
  b.switch(-7.75, 1.35, -3.4, -Math.PI / 2, 1).prop('desk', 0, 0, 90)
  b.site('A', 3.4, 1.6, 2.5).site('B', 8, 15.4, 2.6)
  return b.def
}
