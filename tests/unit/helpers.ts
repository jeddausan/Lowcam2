import { Btn, CMD_DT, initNav, initPhysics, makePlayerState, makeSlot, MapBuilder, PhysicsWorld, stepPlayer, type AttachId, type Cmd, type MatchSettings, type PlayerState, type StepSink, type WeaponId, DEFAULT_SETTINGS } from '@lowcam/shared'

export const init = async () => { await initPhysics(); await initNav() }
const air = { skyTop: 0, skyHorizon: 0, sun: 0, sunPower: 0, sunDir: [0, 1, 0] as [number, number, number], ambient: 0, ambientPower: 0, fog: 0, fogDensity: 0, rain: false, wind: 0, ambience: 'yard' as const }
/** Flat 40 m floor with a wall at z = -10 and a low ceiling over x > 10. */
export const flatWorld = () => {
  const b = new MapBuilder('range', 't', 't', [-20, -20, 20, 20], air)
  b.slab(-20, -20, 20, 20, 0, 'concrete', 1).box(0, 0, -10, 20, 4, 0.5, 'concrete').box(15, 1.35, 0, 8, 0.3, 8, 'concrete')
  return new PhysicsWorld(b.def)
}
export const player = (id: WeaponId = 'mr7', attach: AttachId[] = []): PlayerState => {
  const p = makePlayerState(makeSlot(id, attach), makeSlot('c17', []))
  p.act = 0
  return p
}
let seq = 0
export const cmd = (o: Partial<Cmd> = {}): Cmd => ({ seq: ++seq, b: 0, mx: 0, mz: 0, yaw: 0, pitch: 0, slot: 0, vt: 0, ...o })
export const run = (p: PlayerState, w: PhysicsWorld, seconds: number, o: Partial<Cmd> = {}, sink: StepSink = {}) => {
  for (let i = 0; i < Math.round(seconds / CMD_DT); i++) stepPlayer(p, cmd(o), CMD_DT, w, sink)
}
export const settings = (o: Partial<MatchSettings> = {}): MatchSettings => ({ ...DEFAULT_SETTINGS, bots: 0, ...o })
export { Btn }
