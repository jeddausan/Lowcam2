/** Tick cost of a full match: 12 bots (they cost more than humans) on every map. Budget per tick is 33.3 ms. */
import { COMBAT_MAPS, DEFAULT_SETTINGS, initNav, initPhysics, Match, TICK_RATE } from '../../packages/shared/src/index'

const main = async () => {
  await initPhysics()
  await initNav()
  console.log('map          build ms   mean ms   p99 ms   max ms   snapshot kB/s per client')
  for (const map of COMBAT_MAPS) {
    const t0 = performance.now()
    const m = new Match({ ...DEFAULT_SETTINGS, map, bots: 11, maxPlayers: 12, scoreLimit: 100, minutes: 30 })
    const me = m.addPlayer({ name: 'probe' })
    const build = performance.now() - t0, times: number[] = []
    let bytes = 0
    for (let i = 0; i < 90 * TICK_RATE && !m.result; i++) {
      const a = performance.now()
      m.tick()
      const s = m.snapshot(me.nid)
      times.push(performance.now() - a)
      bytes += JSON.stringify(s).length
      m.endTick()
    }
    times.sort((a, b) => a - b)
    const f = (v: number, n = 9) => v.toFixed(2).padStart(n)
    console.log(map.padEnd(12), f(build, 8), f(times.reduce((a, b) => a + b, 0) / times.length), f(times[Math.floor(times.length * 0.99)]!, 8), f(times.at(-1)!, 8), f(((bytes / times.length) * TICK_RATE) / 1024, 8))
    m.dispose()
  }
}
void main()
