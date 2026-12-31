import { useEffect, useRef, useState } from 'react'
import { useStore } from '../core/store'
import { hud } from '../gameplay/hud'
import type { Input } from '../input/Input'
import { settings, type TouchButton } from '../settings/settings'
import { Button } from './controls'

const ICON: Record<TouchButton, string> = {
  fire: 'M12 3v5M12 16v5M3 12h5M16 12h5M12 11v2', fire2: 'M12 3v5M12 16v5M3 12h5M16 12h5M12 11v2', aim: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14M12 11v2', reload: 'M19 12a7 7 0 1 1-2.5-5.4M17 3v4h-4', jump: 'M5 13l7-7 7 7M5 19l7-7 7 7', crouch: 'M5 6l7 7 7-7M5 12l7 7 7-7',
  sprint: 'M6 5l7 7-7 7M12 5l7 7-7 7', swap: 'M4 8h14l-3-3M20 16H6l3 3', use: 'M8 12V6.5a1.5 1.5 0 0 1 3 0V11V5a1.5 1.5 0 0 1 3 0v6V6.5a1.5 1.5 0 0 1 3 0V15c0 3-2 5-5 5s-4-1-6-4l-1.5-3', grenade: 'M12 9a5.5 6 0 1 0 0 12 5.5 6 0 0 0 0-12M10 9V6h4v3M14 6l4-2v5', light: 'M5 9h5l4-3v12l-4-3H5zM17 12h3M17 7l2-2M17 17l2 2',
}
const LABEL: Record<TouchButton, string> = { fire: 'Fire', fire2: 'Fire, left hand', aim: 'Aim', reload: 'Reload', jump: 'Jump', crouch: 'Crouch', sprint: 'Sprint', swap: 'Switch weapon', use: 'Use', grenade: 'Grenade', light: 'Weapon light' }
const BIG: Partial<Record<TouchButton, number>> = { fire: 0.21, aim: 0.155, use: 0.15, swap: 0.12 }
const place = (b: TouchButton) => {
  const s = settings.value.touch, p = s.layout[b], d = (BIG[b] ?? 0.13) * s.size * 100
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
      const k = sens()
      input.look((e.clientX - l.x) * k, (e.clientY - l.y) * k, 1)
      l.x = e.clientX; l.y = e.clientY
    }
    const up = (e: PointerEvent) => {
      if (stick?.id === e.pointerId) { stick = null; input.touch.mx = input.touch.mz = 0; base.current!.classList.remove('on'); knob.current!.style.transform = '' }
      look.delete(e.pointerId)
      const b = held.get(e.pointerId)
      if (b) { held.delete(e.pointerId); if (![...held.values()].includes(b)) input.touch.held.delete(b) }
    }
    const stop = (e: Event) => e.preventDefault()
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    el.addEventListener('touchmove', stop, { passive: false }); el.addEventListener('contextmenu', stop)
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('touchmove', stop); el.removeEventListener('contextmenu', stop); input.touch.held.clear(); input.touch.mx = input.touch.mz = 0 }
  }, [input])
  const show = (b: TouchButton) => (b === 'use' ? !!h.prompt : b === 'light' ? h.hasLight : b === 'grenade' ? h.nades > 0 : true)
  const on = (b: TouchButton) => (b === 'aim' && h.ads) || (b === 'crouch' && h.stance > 0) || (b === 'light' && h.light)
  return (
    <div className="touch" ref={root}>
      <div className="stick" ref={base}><div ref={knob} /></div>
      {(Object.keys(ICON) as TouchButton[]).filter(show).map((b) => <div key={b} data-b={b} role="button" aria-label={LABEL[b]} className={`tb ${b}${on(b) ? ' on' : ''}`} style={place(b)}><Glyph b={b} /></div>)}
      {h.stance > 0 && <div data-b="prone" role="button" className="tb prone" style={{ ...place('crouch'), bottom: `${settings.value.touch.layout.crouch.y * 100 + 7.5}vh`, height: '7vh' }}>{h.stance === 2 ? 'Get up' : 'Prone'}</div>}
    </div>
  )
}

export const TouchEditor = ({ onDone }: { onDone: () => void }) => {
  const t = useStore(settings, (s) => s.touch)
  const [drag, setDrag] = useState<TouchButton | null>(null)
  const move = (e: React.PointerEvent) => {
    if (!drag) return
    const h = window.innerHeight
    settings.update((s) => { s.touch.layout[drag] = { x: Math.round(Math.max(0.05, Math.min(window.innerWidth / h - 0.05, (window.innerWidth - e.clientX) / h)) * 200) / 200, y: Math.round(Math.max(0.05, Math.min(0.95, (h - e.clientY) / h)) * 200) / 200 } })
  }
  return (
    <div className="touch-edit" onPointerMove={move} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}>
      <p>Drag the buttons where your thumbs reach them.</p>
      {(Object.keys(t.layout) as TouchButton[]).map((b) => <div key={b} className={`tb ${b}${drag === b ? ' on' : ''}`} aria-label={LABEL[b]} style={{ ...place(b), opacity: Math.max(0.6, t.opacity) }} onPointerDown={(e) => { e.preventDefault(); setDrag(b) }}><Glyph b={b} /></div>)}
      <div className="touch-edit-done"><Button kind="main" onClick={onDone}>Done</Button></div>
    </div>
  )
}
