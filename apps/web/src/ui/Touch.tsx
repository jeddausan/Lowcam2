import { useEffect, useRef, useState } from 'react'
import { useStore } from '../core/store'
import { hud } from '../gameplay/hud'
import type { Input } from '../input/Input'
import { settings, TOUCH_PRESETS, touchSize, type TouchButton } from '../settings/settings'
import { Button, Slider } from './controls'

const ICON: Record<TouchButton, string> = {
  fire: 'M12 3v5M12 16v5M3 12h5M16 12h5M12 11v2', fire2: 'M12 3v5M12 16v5M3 12h5M16 12h5M12 11v2', aim: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14M12 11v2', reload: 'M19 12a7 7 0 1 1-2.5-5.4M17 3v4h-4', jump: 'M5 13l7-7 7 7M5 19l7-7 7 7', crouch: 'M5 6l7 7 7-7M5 12l7 7 7-7',
  sprint: 'M6 5l7 7-7 7M12 5l7 7-7 7', swap: 'M4 8h14l-3-3M20 16H6l3 3', use: 'M8 12V6.5a1.5 1.5 0 0 1 3 0V11V5a1.5 1.5 0 0 1 3 0v6V6.5a1.5 1.5 0 0 1 3 0V15c0 3-2 5-5 5s-4-1-6-4l-1.5-3', grenade: 'M12 9a5.5 6 0 1 0 0 12 5.5 6 0 0 0 0-12M10 9V6h4v3M14 6l4-2v5', light: 'M5 9h5l4-3v12l-4-3H5zM17 12h3M17 7l2-2M17 17l2 2',
}
const LABEL: Record<TouchButton, string> = { fire: 'Fire', fire2: 'Fire, left hand', aim: 'Aim', reload: 'Reload', jump: 'Jump', crouch: 'Crouch', sprint: 'Sprint', swap: 'Switch weapon', use: 'Use', grenade: 'Grenade', light: 'Weapon light' }
const place = (b: TouchButton) => {
  const s = settings.value.touch, p = s.layout[b], d = touchSize(b) * s.size * (p.s ?? 1) * 100
  return { right: `calc(${p.x * 100}vh - ${d / 2}vh + env(safe-area-inset-right) * 0.5)`, bottom: `${p.y * 100 - d / 2}vh`, width: `${d}vh`, height: `${d}vh`, opacity: s.opacity }
}
const Glyph = ({ b }: { b: TouchButton }) => <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICON[b]} /></svg>

/** Left thumb: floating stick. Right thumb: look anywhere; the fire button also turns the view. */
export const TouchControls = ({ input }: { input: Input }) => {
  const root = useRef<HTMLDivElement>(null), base = useRef<HTMLDivElement>(null), knob = useRef<HTMLDivElement>(null)
  useStore(settings, (s) => s.touch)
  const h = useStore(hud, (v) => v)
  useEffect(() => {
    const el = root.current!
    const look = new Map<number, { x: number; y: number }>(), held = new Map<number, TouchButton>()
    let stick: { id: number; x: number; y: number } | null = null
    const sens = () => (settings.value.controls.touchSens * 2.6) / window.innerHeight
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      e.preventDefault()
      el.setPointerCapture(e.pointerId)
      input.usingTouch = true
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-b]')?.dataset.b as TouchButton | 'prone' | undefined
      if (b === 'prone') { input.proneToggle(); return }
      if (b) {
        held.set(e.pointerId, b)
        input.touch.held.add(b)
        input.tap(b)
        if (b === 'fire' || b === 'aim') look.set(e.pointerId, { x: e.clientX, y: e.clientY })
        navigator.vibrate?.(8)
      } else if (e.clientX < window.innerWidth * 0.42 && !stick) {
        stick = { id: e.pointerId, x: e.clientX, y: e.clientY }
        const b0 = base.current!
        b0.style.left = `${e.clientX}px`; b0.style.top = `${e.clientY}px`; b0.classList.add('on')
      } else look.set(e.pointerId, { x: e.clientX, y: e.clientY })
      input.touch.looking = look.size > 0
    }
    const move = (e: PointerEvent) => {
      if (stick?.id === e.pointerId) {
        const r = window.innerHeight * 0.13 / settings.value.touch.stick
        let dx = (e.clientX - stick.x) / r, dy = (e.clientY - stick.y) / r
        const l = Math.hypot(dx, dy)
        if (l > 1) { dx /= l; dy /= l }
        input.touch.mx = Math.abs(dx) < 0.12 ? 0 : dx
        input.touch.mz = Math.abs(dy) < 0.12 ? 0 : -dy
        knob.current!.style.transform = `translate(${dx * 6}vh, ${dy * 6}vh)`
        return
      }
      const l = look.get(e.pointerId)
      if (!l) return
      const k = sens() * input.drag
      input.look((e.clientX - l.x) * k, (e.clientY - l.y) * k, 1)
      l.x = e.clientX; l.y = e.clientY
    }
    const up = (e: PointerEvent) => {
      if (stick?.id === e.pointerId) { stick = null; input.touch.mx = input.touch.mz = 0; base.current!.classList.remove('on'); knob.current!.style.transform = '' }
      look.delete(e.pointerId)
      input.touch.looking = look.size > 0
      const b = held.get(e.pointerId)
      if (b) { held.delete(e.pointerId); if (![...held.values()].includes(b)) input.touch.held.delete(b) }
    }
    // The browser must not turn several fingers into zooming or scrolling
    const stop = (e: Event) => e.preventDefault()
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    for (const t of ['touchstart', 'touchmove'] as const) el.addEventListener(t, stop, { passive: false }); document.addEventListener('gesturestart', stop); el.addEventListener('contextmenu', stop)
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('touchstart', stop); el.removeEventListener('touchmove', stop); document.removeEventListener('gesturestart', stop); el.removeEventListener('contextmenu', stop); input.touch.held.clear(); input.touch.looking = false; input.touch.mx = input.touch.mz = 0 }
  }, [input])
  const show = (b: TouchButton) => (b === 'use' ? !!h.prompt : b === 'light' ? h.hasLight : b === 'grenade' ? h.nades > 0 : true)
  const on = (b: TouchButton) => (b === 'aim' && h.ads) || (b === 'crouch' && h.stance > 0) || (b === 'light' && h.light)
  const need = (b: TouchButton) => b === 'reload' && !h.reloading && h.reserve > 0 && h.mag <= h.cap * 0.25
  return (
    <div className={`touch${h.scores || h.mapOpen ? ' behind' : ''}${h.alive ? '' : h.spectating ? ' out watch' : ' out'}`} ref={root}>
      <div className="stick" ref={base}><div ref={knob} /></div>
      {(Object.keys(ICON) as TouchButton[]).filter(show).map((b) => <div key={b} data-b={b} role="button" aria-label={LABEL[b]} className={`tb ${b}${on(b) ? ' on' : ''}${need(b) ? ' need' : ''}${b === 'crouch' && h.slide === 1 ? ' slide' : ''}`} style={place(b)}><Glyph b={b} /></div>)}
      {h.stance > 0 && h.slide !== 2 && <div data-b="prone" role="button" className="tb prone" style={{ ...place('crouch'), bottom: `${settings.value.touch.layout.crouch.y * 100 + 7.5}vh`, height: '7vh' }}>{h.stance === 2 ? 'Get up' : 'Prone'}</div>}
    </div>
  )
}

/** Menu icon, and the score at the top as a button for the full table. */
export const TouchTop = ({ input, scores, onMenu }: { input: Input; scores: boolean; onMenu: () => void }) => {
  const on = useStore(hud, (h) => h.scores), map = useStore(hud, (h) => h.mapOpen), alive = useStore(hud, (h) => h.alive), small = useStore(settings, (s) => s.hud.minimap)
  // A click only exists for a single finger, the pointer event for every one. Clicks without a pointer come from the keyboard.
  const press = (f: () => void) => ({ onPointerUp: f, onClick: (e: React.MouseEvent) => { if (e.detail === 0) f() } })
  return <>
    {scores && <button type="button" className="touch-score" aria-label="Scores" aria-pressed={on} {...press(() => { input.scoresOpen = !input.scoresOpen; input.mapOpen = false })} />}
    {scores && alive && (small || map) && <button type="button" className="touch-map" aria-label={map ? 'Close the map' : 'Open the map'} aria-pressed={map} {...press(() => { input.mapOpen = !input.mapOpen; input.scoresOpen = false })} />}
    <button type="button" className="touch-menu" aria-label="Menu" {...press(onMenu)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg></button>
  </>
}

export const LAYOUTS = [['default', '2 thumbs'], ['four', '4 fingers'], ['compact', 'Small hands']] as const
/** `live` shows the running game behind the buttons, so that they can be placed around what is on the screen. */
export const TouchEditor = ({ onDone, live }: { onDone: () => void; live?: boolean }) => {
  const t = useStore(settings, (s) => s.touch)
  // The panel covers a part of the screen, so it can go to the other side
  const [right, setRight] = useState(false)
  const [sel, setSel] = useState<TouchButton | null>(null)
  // Every finger may hold its own button. The distance to the centre is kept, so a tap only selects and never moves.
  const [drags, setDrags] = useState<ReadonlyMap<number, { b: TouchButton; dx: number; dy: number }>>(new Map())
  const at = (e: React.PointerEvent) => ({ x: (window.innerWidth - e.clientX) / window.innerHeight, y: 1 - e.clientY / window.innerHeight })
  const down = (e: React.PointerEvent, b: TouchButton) => {
    e.preventDefault()
    const p = at(e), l = t.layout[b]
    setSel(b)
    setDrags((m) => new Map(m).set(e.pointerId, { b, dx: l.x - p.x, dy: l.y - p.y }))
  }
  const move = (e: React.PointerEvent) => {
    const d = drags.get(e.pointerId)
    if (!d) return
    const p = at(e), snap = (v: number, max: number) => Math.round(Math.max(0.05, Math.min(max, v)) * 200) / 200
    settings.update((s) => { Object.assign(s.touch.layout[d.b], { x: snap(p.x + d.dx, window.innerWidth / window.innerHeight - 0.05), y: snap(p.y + d.dy, 0.95) }) })
  }
  const end = (e: React.PointerEvent) => setDrags((m) => { if (!m.has(e.pointerId)) return m; const n = new Map(m); n.delete(e.pointerId); return n })
  return (
    <div className={`touch-edit${live ? ' live' : ''}${drags.size ? ' dragging' : ''}`} role="dialog" aria-label="Edit controls" onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      <div className={`touch-panel${right ? ' right' : ''}`}>
        <p>{sel ? LABEL[sel] : 'Drag to move, tap to resize'}</p>
        {sel ? <Slider label="Size" value={t.layout[sel].s ?? 1} min={0.6} max={1.8} onChange={(v) => settings.update((s) => { s.touch.layout[sel].s = v })} />
          : <Slider label="All sizes" value={t.size} min={0.7} max={1.5} onChange={(v) => settings.update((s) => { s.touch.size = v })} />}
        <Slider label="Visibility" value={t.opacity} min={0.15} max={1} onChange={(v) => settings.update((s) => { s.touch.opacity = v })} />
        <div className="choice">{LAYOUTS.map(([k, n]) => <button type="button" key={k} className={JSON.stringify(TOUCH_PRESETS[k]) === JSON.stringify(t.layout) ? 'on' : ''} onClick={() => { setSel(null); settings.update((s) => { s.touch.layout = structuredClone(TOUCH_PRESETS[k]) }) }}>{n}</button>)}</div>
        <div className="touch-panel-end"><Button kind="main" onClick={onDone}>Done</Button><Button onClick={() => setRight(!right)}>Move panel</Button></div>
      </div>
      {(Object.keys(t.layout) as TouchButton[]).map((b) => <div key={b} role="button" className={`tb ${b}${sel === b ? ' sel' : ''}`} aria-label={LABEL[b]} style={{ ...place(b), opacity: Math.max(0.3, t.opacity) }} onPointerDown={(e) => down(e, b)}><Glyph b={b} /></div>)}
    </div>
  )
}
