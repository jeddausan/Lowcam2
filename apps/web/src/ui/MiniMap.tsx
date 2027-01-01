import { useEffect, useRef } from 'react'
import { useStore } from '../core/store'
import { hud, mapView } from '../gameplay/hud'
import { settings } from '../settings/settings'

/** Metres from the centre of the small map to its edge, pixels per metre of the prepared plan, height of one plan. */
const RANGE = 30, PPM = 6, LEVEL = 1.5, EDGE = 2
const BLIP_SECONDS = 2.2
const COLORS = ['#8cc4e8', '#f0a45c'] as const

/** The map from above: open ground, floors of buildings, and everything that blocks the way at chest height. */
const plan = (level: number) => {
  const b = mapView.bounds, x0 = b.x0 - EDGE, z0 = b.z0 - EDGE, c = document.createElement('canvas')
  c.width = Math.ceil((b.x1 - b.x0 + EDGE * 2) * PPM); c.height = Math.ceil((b.z1 - b.z0 + EDGE * 2) * PPM)
  const g = c.getContext('2d')!, y = level * LEVEL + 0.9
  g.fillStyle = '#e9e6dc1c'
  g.fillRect(EDGE * PPM, EDGE * PPM, (b.x1 - b.x0) * PPM, (b.z1 - b.z0) * PPM)
  const draw = (only: 'floor' | 'wall') => {
    for (const s of mapView.solids) {
      const low = s.y - s.hy, top = s.y + s.hy, floor = s.hy < 0.2 && s.hx > 1.5 && s.hz > 1.5
      // On hilly ground there is no single chest height
      const hit = only === 'floor' ? floor && Math.abs(top - (y - 0.9)) < 0.8 : !floor && Math.abs(s.rx) < 0.05 && (mapView.hills ? s.hy > 0.35 && Math.abs(s.y - y) < 6 : low < y + 0.4 && top > y - 0.1)
      if (!hit) continue
      g.save()
      g.translate((s.x - x0) * PPM, (s.z - z0) * PPM)
      g.rotate(-s.ry)
      // Thin walls stay visible on a small screen
      const w = Math.max(PPM * 0.5, s.hx * 2 * PPM), d = Math.max(PPM * 0.5, (s.shape === 'cyl' ? s.hx : s.hz) * 2 * PPM)
      if (s.shape === 'cyl') { g.beginPath(); g.arc(0, 0, w / 2, 0, 7); g.fill() } else g.fillRect(-w / 2, -d / 2, w, d)
      g.restore()
    }
  }
  g.fillStyle = '#e9e6dc2b'; draw('floor')
  g.fillStyle = '#d9d6cc'; draw('wall')
  return { c, x0, z0 }
}

/** Opponents only show for a moment after firing without a suppressor. `full` is the whole map, which does not turn. */
const Map = ({ full }: { full: boolean }) => {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current!, g = cv.getContext('2d')!, dpr = Math.min(2, devicePixelRatio)
    const W = cv.width = Math.round(cv.clientWidth * dpr), H = cv.height = Math.round(cv.clientHeight * dpr)
    // u: one unit of symbol size
    const u = full ? Math.min(W, H) / 210 : W / 90
    let raf = 0, last = 0, level = NaN, map: ReturnType<typeof plan> | null = null
    const f = (t: number) => {
      raf = requestAnimationFrame(f)
      if (t - last < 48) return
      last = t
      const lv = Math.round(mapView.y / LEVEL)
      if (lv !== level) { level = lv; map = plan(lv) }
      const b = mapView.bounds, yaw = full ? 0 : mapView.yaw, c = Math.cos(yaw), s = Math.sin(yaw)
      const cx = full ? (b.x0 + b.x1) / 2 : mapView.x, cz = full ? (b.z0 + b.z1) / 2 : mapView.z
      const k = full ? Math.min(W / (b.x1 - b.x0 + EDGE * 2), H / (b.z1 - b.z0 + EDGE * 2)) : W / 2 / RANGE
      const at = (x: number, z: number, size: number): [number, number] => {
        let px = ((x - cx) * c - (z - cz) * s) * k, py = ((x - cx) * s + (z - cz) * c) * k
        // What lies outside the small map sits on its edge
        const l = Math.hypot(px, py), max = W / 2 - size
        if (!full && l > max) { px *= max / l; py *= max / l }
        return [W / 2 + px, H / 2 + py]
      }
      const dot = (x: number, z: number, color: string, size: number) => { const p = at(x, z, size); g.fillStyle = color; g.beginPath(); g.arc(...p, size, 0, 7); g.fill(); return p }
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.clearRect(0, 0, W, H)
      g.save()
      g.beginPath()
      if (full) g.rect(0, 0, W, H); else g.arc(W / 2, H / 2, W / 2, 0, 7)
      g.clip()
      g.fillStyle = full ? '#0c0d0de0' : '#0c0d0dc4'; g.fillRect(0, 0, W, H)
      g.translate(W / 2, H / 2); g.rotate(yaw); g.scale(k / PPM, k / PPM)
      g.drawImage(map!.c, (map!.x0 - cx) * PPM, (map!.z0 - cz) * PPM)
      g.restore()
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `600 ${9 * u}px sans-serif`
      for (const o of mapView.spots) { const p = dot(o.x, o.z, o.hot ? '#ee5a3f' : '#f5c22f', 5.5 * u); if (o.name) { g.fillStyle = '#0c0d0d'; g.fillText(o.name, p[0], p[1] + 0.5 * u) } }
      for (const m of mapView.mates) dot(m.x, m.z, COLORS[mapView.team] ?? COLORS[0], 3 * u)
      for (const e of mapView.blips.values()) { const a = 1 - (mapView.now - e.t) / BLIP_SECONDS; if (a > 0) { g.globalAlpha = Math.min(1, a * 1.6); dot(e.x, e.z, '#ee5a3f', 3.4 * u); g.globalAlpha = 1 } }
      g.save()
      g.translate(...at(mapView.x, mapView.z, 0)); g.rotate(yaw - mapView.yaw)
      g.fillStyle = '#fff'; g.strokeStyle = '#0c0d0d'; g.lineWidth = u
      g.beginPath(); g.moveTo(0, -6 * u); g.lineTo(4 * u, 4.2 * u); g.lineTo(0, 2 * u); g.lineTo(-4 * u, 4.2 * u); g.closePath(); g.stroke(); g.fill()
      g.restore()
    }
    raf = requestAnimationFrame(f)
    return () => cancelAnimationFrame(raf)
  }, [full])
  const b = mapView.bounds
  return <canvas ref={ref} className={full ? 'fullmap' : 'minimap'} role="img" aria-label={full ? 'Map' : 'Mini map'} style={full ? { aspectRatio: `${b.x1 - b.x0 + EDGE * 2} / ${b.z1 - b.z0 + EDGE * 2}` } : undefined} />
}
export const MiniMap = () => {
  const on = useStore(settings, (s) => s.hud.minimap), alive = useStore(hud, (h) => h.alive), training = useStore(hud, (h) => h.mode === 'training'), scoped = useStore(hud, (h) => h.scoped), open = useStore(hud, (h) => h.mapOpen)
  if (!alive || training) return null
  return <>{on && !scoped && <Map full={false} />}{open && <Map full />}</>
}
