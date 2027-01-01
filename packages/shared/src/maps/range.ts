import { MapBuilder } from './builder'

export const range = () => {
  const b = new MapBuilder('range', 'Shooting Range', 'Static, moving and pop-up targets out to 75 metres', [-13, -82, 13, 8], {
    skyTop: 0x3f7cba, skyHorizon: 0xdcd9c8, sun: 0xffe0b0, sunPower: 4.8, sunDir: [0.5, 0.7, 0.45], ambient: 0xaac6e2, ambientPower: 1.1,
    fog: 0xc3c6c0, fogDensity: 0.004, rain: false, wind: 0.4, ambience: 'base',
  })
  b.slab(-15, -84, 15, -2, 0, 'dirt', 1).slab(-15, -2, 15, 10, 0.02, 'concrete', 1).perimeter(4.4, 'concrete')
  b.box(0, 0, -80.6, 26, 3.4, 2, 'sandbag')
  // Firing line
  b.slab(-13, -2.6, 13, 8, 3.3, 'roof', 0.15).zone(-13, -2.6, 13, 8, -1, 3.3, 'room')
  for (const x of [-9.8, -6.5, -3.2, 3.2, 6.5, 9.8]) b.box(x, 0, -1.6, 0.12, 2.2, 1.9, 'planks').box(x, 0, -2.4, 0.16, 3.2, 0.16, 'wood')
  for (const x of [-11.4, -8.1, -4.8, 4.8, 8.1, 11.4]) b.box(x, 0.86, -2.2, 3, 0.08, 0.6, 'wood').box(x, 0, -2.2, 3, 0.86, 0.1, 'planks')
  b.props('sandbags', [[-1.8, -6, 0], [6, -12, 0], [-7, -18, 0]]).props('crate', [[8.6, 6.4, 10], [9.9, 6.6, 0], [-10.8, 6.6, 0]]).props('locker', [[-6, 7.4, 180], [-4.7, 7.4, 180]]).prop('desk', 4, 6.8, 180).props('tires', [[-10, -30], [9.6, -41], [2, -58]]).props('barrel', [[11.6, -25], [-11.8, -52]]).props('jersey', [[5, -33, 0], [-4, -47, 0]])
  b.light(-7, 3.1, 3, 0xfff2dc, 10, 10).light(0, 3.1, 3, 0xfff2dc, 10, 10).light(7, 3.1, 3, 0xfff2dc, 10, 10)
  for (const d of [10, 25, 50, 75]) for (const x of [-12.6, 12.6]) b.box(x, 0, -d, 0.12, 1.1, 0.12, 'wood')
  const t = (kind: 'static' | 'moving' | 'popup', x: number, z: number, travel = 0, speed = 0, phase = 0) => b.def.targets.push({ kind, x, y: 0, z, yaw: Math.PI, travel, speed, phase })
  t('static', -8, -10); t('static', -5, -15); t('static', -9.5, -25); t('static', -3, -50); t('static', 0, -75); t('static', 4, -50)
  t('moving', 0, -20, 5, 1.6); t('moving', 1, -35, 7, 2.4, 1.5); t('moving', -2, -62, 6, 1.8, 3)
  t('popup', 7, -12, 0, 0, 0); t('popup', 10, -18, 0, 0, 1.4); t('popup', 5.4, -27, 0, 0, 2.6); t('popup', 9.4, -36, 0, 0, 0.7); t('popup', 3, -42, 0, 0, 3.3)
  b.spawns(-1, [[0, 2], [-3, 3], [3, 3], [-6, 3], [6, 3], [-9, 3], [9, 3], [0, 5]], 0, -40)
  // To practise planting
  b.site('A', -7.5, 4.6, 1.5)
  b.pickup('ammo', 1.6, 6.8).pickup('ammo', -2, 6.8)
  return b.def
}
