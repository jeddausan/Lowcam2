import type { MapDef, PhysicsWorld, Reverb, Vec3 } from '@lowcam/shared'
import { assetUrl } from '../core/assets'
import type { Settings } from '../settings/settings'

export type Bus = 'weapons' | 'environment' | 'footsteps' | 'ui'
export const FILES = [
  'shot_mr7', 'shot_kd12', 'shot_wasp', 'shot_mauler', 'shot_warden', 'shot_longbow', 'shot_c17', 'shot_sup', 'shot_far', 'boom', 'boom_far', 'mag_out', 'mag_in', 'rack', 'bolt', 'pump', 'shell', 'dry', 'switch', 'pin', 'light_switch', 'bounce', 'casing',
  'foot_concrete0', 'foot_concrete1', 'foot_concrete2', 'foot_concrete3', 'foot_concrete4', 'foot_metal0', 'foot_metal1', 'foot_metal2', 'foot_metal3', 'foot_metal4', 'foot_wood0', 'foot_wood1', 'foot_wood2', 'foot_wood3', 'foot_wood4', 'foot_dirt0', 'foot_dirt1', 'foot_dirt2', 'foot_dirt3', 'foot_dirt4', 'land', 'slide', 'cloth',
  'hit_concrete0', 'hit_concrete1', 'hit_metal0', 'hit_metal1', 'hit_wood', 'hit_dirt', 'hit_flesh', 'glass', 'whiz', 'door', 'hitmark', 'headmark', 'killmark', 'beep', 'plant', 'radio', 'pickup', 'heart', 'hurt', 'breath', 'ui_hover', 'ui_click',
] as const
export type Sound = (typeof FILES)[number]
const SPACE: Record<Reverb, [seconds: number, damp: number, wet: number]> = { outdoor: [1.6, 1800, 0.1], room: [0.55, 4200, 0.3], hall: [2.1, 2800, 0.38], bunker: [1.5, 3600, 0.46] }

/** Web Audio graph: category buses, HRTF panning, wall occlusion and one convolution reverb per kind of space. */
class AudioEngine {
  private ctx: AudioContext | null = null
  private master!: GainNode
  private readonly bus = {} as Record<Bus, GainNode>
  private readonly send = {} as Record<Reverb, GainNode>
  private readonly buffers = new Map<string, AudioBuffer>()
  private loading: Promise<void> | null = null
  private amb: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode } | null = null
  private zone: Reverb = 'outdoor'
  private map: MapDef | null = null
  private phys: PhysicsWorld | null = null
  private settings: Settings['audio'] | null = null
  private readonly ear: Vec3 = { x: 0, y: 0, z: 0 }
  private active = 0
  private nextFar = 0

  /** Must be called from a click, key press or touch: browsers keep audio locked until then. */
  unlock() {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext({ latencyHint: 'interactive' }))
      const limit = ctx.createDynamicsCompressor()
      limit.threshold.value = -9; limit.ratio.value = 9; limit.attack.value = 0.002; limit.release.value = 0.16
      this.master = ctx.createGain()
      this.master.connect(limit).connect(ctx.destination)
      for (const b of ['weapons', 'environment', 'footsteps', 'ui'] as const) { const g = (this.bus[b] = ctx.createGain()); g.connect(this.master) }
      for (const [k, [sec, damp]] of Object.entries(SPACE) as [Reverb, [number, number, number]][]) {
        const c = ctx.createConvolver(), g = (this.send[k] = ctx.createGain())
        c.buffer = this.impulse(sec, damp)
        g.gain.value = 0
        g.connect(c).connect(this.master)
      }
      if (this.settings) this.setVolumes(this.settings)
      void this.load()
    }
    // iOS also has 'interrupted', after a call or in another app
    if (this.ctx.state !== 'running') void this.ctx.resume()
  }
  private impulse(sec: number, damp: number) {
    const ctx = this.ctx!, n = Math.floor(sec * ctx.sampleRate), b = ctx.createBuffer(2, n, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch)
      let lp = 0
      for (let i = 0; i < n; i++) {
        const t = i / n, a = 1 - Math.exp((-2 * Math.PI * damp * (1 - 0.75 * t)) / ctx.sampleRate)
        lp += a * ((Math.random() * 2 - 1) - lp)
        d[i] = lp * Math.pow(1 - t, 3.2) * (i < 500 ? i / 500 : 1)
      }
    }
    return b
  }
  private load() {
    return (this.loading ??= (async () => {
      await Promise.all(FILES.map(async (f) => this.fetch(f)))
    })())
  }
  private async fetch(f: string) {
    if (this.buffers.has(f)) return
    try { this.buffers.set(f, await this.ctx!.decodeAudioData(await (await fetch(assetUrl(`audio/${f}.mp3`))).arrayBuffer())) } catch (e) { console.warn('Sound failed to load:', f, e) }
  }
  setVolumes(s: Settings['audio']) {
    this.settings = s
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.master.gain.setTargetAtTime(s.master, t, 0.03)
    for (const b of ['weapons', 'environment', 'footsteps', 'ui'] as const) this.bus[b].gain.setTargetAtTime(s[b], t, 0.03)
  }
  /** Sets the acoustic world. Null silences ambience, e.g. in menus. */
  async enter(map: MapDef | null, phys: PhysicsWorld | null) {
    this.map = map
    this.phys = phys
    if (!this.ctx) return
    if (this.amb) { const a = this.amb; a.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2); a.src.stop(this.ctx.currentTime + 1); this.amb = null }
    if (!map) { for (const s of Object.values(this.send)) s.gain.value = 0; return }
    const name = 'amb_' + map.atmosphere.ambience
    await this.fetch(name)
    const buf = this.buffers.get(name)
    if (!buf || this.map !== map) return
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain(), filter = this.ctx.createBiquadFilter()
    // MP3 adds a little padding at both ends; loop inside of it
    src.buffer = buf; src.loop = true; src.loopStart = 0.06; src.loopEnd = buf.duration - 0.06
    filter.type = 'lowpass'; filter.frequency.value = 16000
    gain.gain.value = 0
    gain.gain.setTargetAtTime(0.34, this.ctx.currentTime, 0.8)
    src.connect(filter).connect(gain).connect(this.bus.environment)
    src.start()
    this.amb = { src, gain, filter }
  }
  private zoneAt(p: Vec3): Reverb {
    let best: Reverb = 'outdoor', size = Infinity
    for (const z of this.map?.zones ?? []) {
      const a = (z.x1 - z.x0) * (z.z1 - z.z0)
      if (a < size && p.x > z.x0 && p.x < z.x1 && p.z > z.z0 && p.z < z.z1 && p.y > z.y0 && p.y < z.y1) { best = z.reverb; size = a }
    }
    return best
  }
  listener(p: Vec3, f: Vec3, u: Vec3, dt: number) {
    const ctx = this.ctx
    if (!ctx) return
    this.ear.x = p.x; this.ear.y = p.y; this.ear.z = p.z
    const l = ctx.listener, t = ctx.currentTime + 0.02
    if (l.positionX) {
      for (const [a, v] of [[l.positionX, p.x], [l.positionY, p.y], [l.positionZ, p.z], [l.forwardX, f.x], [l.forwardY, f.y], [l.forwardZ, f.z], [l.upX, u.x], [l.upY, u.y], [l.upZ, u.z]] as const) a.linearRampToValueAtTime(v, t)
    } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, u.x, u.y, u.z) }
    const z = this.zoneAt(p)
    if (z !== this.zone) {
      this.zone = z
      // Weather is muffled indoors
      const inside = z !== 'outdoor'
      this.amb?.filter.frequency.setTargetAtTime(inside && this.map?.atmosphere.ambience !== 'bunker' ? 900 : 16000, t, 0.25)
      this.amb?.gain.gain.setTargetAtTime(inside ? 0.24 : 0.34, t, 0.25)
    }
    // Distant fighting beyond the map edge
    this.nextFar -= dt
    if (this.nextFar <= 0 && this.map && this.map.id !== 'range') {
      if (this.nextFar > -5) {
        const a = Math.random() * 6.28, n = 1 + Math.floor(Math.random() * 4)
        for (let i = 0; i < n; i++) this.play(Math.random() < 0.12 ? 'boom_far' : 'shot_far', { at: { x: p.x + Math.cos(a) * 90, y: p.y + 5, z: p.z + Math.sin(a) * 90 }, bus: 'environment', gain: 0.5, delay: i * (0.12 + Math.random() * 0.15), ref: 30, dry: true, rate: 0.85 + Math.random() * 0.3 })
      }
      this.nextFar = 14 + Math.random() * 26
    }
  }
  play(name: Sound, o: { at?: Vec3; bus?: Bus; gain?: number; rate?: number; delay?: number; ref?: number; dry?: boolean; vary?: number } = {}) {
    const ctx = this.ctx, buf = this.buffers.get(name)
    if (!ctx || !buf || ctx.state !== 'running') return
    const bus = o.bus ?? 'environment', imp = (o.gain ?? 1) >= 0.8 || bus === 'ui'
    if (this.active > 60 && !imp) return
    let g = o.gain ?? 1, cut = 20000, d = 0
    if (o.at) {
      d = Math.hypot(o.at.x - this.ear.x, o.at.y - this.ear.y, o.at.z - this.ear.z)
      if (d > 120) return
      cut = Math.max(1500, 19000 - d * 190)
      if (this.phys && !o.dry && d > 1.2 && !this.phys.los(this.ear, o.at)) {
        // Sound bends around thin cover, less so through solid rooms
        const over = this.phys.los({ x: this.ear.x, y: this.ear.y + 1.6, z: this.ear.z }, { x: o.at.x, y: o.at.y + 1.6, z: o.at.z })
        g *= over ? 0.75 : 0.45; cut = Math.min(cut, over ? 4200 : 1100)
      }
    }
    const t = ctx.currentTime + (o.delay ?? 0) + (o.at ? Math.min(0.25, d / 343) : 0)
    const src = ctx.createBufferSource(), gain = ctx.createGain()
    src.buffer = buf
    const v = o.vary ?? 0.05
    src.playbackRate.value = (o.rate ?? 1) * (1 - v + Math.random() * v * 2)
    gain.gain.value = g
    let node: AudioNode = src
    if (cut < 18000) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; node.connect(f); node = f }
    node.connect(gain)
    let out: AudioNode = gain
    if (o.at) {
      const p = ctx.createPanner()
      p.panningModel = d < 45 ? 'HRTF' : 'equalpower'
      p.distanceModel = 'inverse'; p.refDistance = o.ref ?? 2; p.rolloffFactor = 1.15; p.maxDistance = 140
      if (p.positionX) { p.positionX.value = o.at.x; p.positionY.value = o.at.y; p.positionZ.value = o.at.z } else p.setPosition(o.at.x, o.at.y, o.at.z)
      gain.connect(p)
      out = p
    }
    out.connect(this.bus[bus])
    if (bus !== 'ui') {
      const z = this.map ? (o.at ? this.zoneAt(o.at) : this.zone) : 'outdoor'
      const wet = ctx.createGain()
      wet.gain.value = SPACE[z][2] * (this.settings?.[bus] ?? 1)
      this.send[z].gain.value = 1
      out.connect(wet).connect(this.send[z])
    }
    this.active++
    src.onended = () => { this.active--; gain.disconnect(); out.disconnect() }
    src.start(t)
  }
  ui(name: Sound, gain = 1) { this.play(name, { bus: 'ui', gain, vary: 0 }) }
}
export const audio = new AudioEngine()
