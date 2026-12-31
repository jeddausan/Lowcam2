import type { ReactNode } from 'react'
import { audio } from '../audio/AudioEngine'
import { useStore } from '../core/store'
import { app, go, type Screen } from './app'

const hover = () => audio.ui('ui_hover', 0.35)
const click = () => audio.ui('ui_click', 0.5)

export const Button = ({ children, onClick, kind = 'plain', disabled, title }: { children: ReactNode; onClick: () => void; kind?: 'plain' | 'main' | 'quiet' | 'danger'; disabled?: boolean; title?: string }) => (
  <button type="button" className={`btn ${kind}`} disabled={disabled} title={title} onPointerEnter={hover} onClick={() => { audio.unlock(); click(); onClick() }}>{children}</button>
)
export const Row = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <div className="row"><div className="row-label"><span>{label}</span>{hint && <small>{hint}</small>}</div><div className="row-control">{children}</div></div>
)
export const Slider = ({ label, hint, value, min = 0, max = 1, step = 0.05, format = (v) => `${Math.round(v * 100)}%`, onChange }: { label: string; hint?: string; value: number; min?: number; max?: number; step?: number; format?: (v: number) => string; onChange: (v: number) => void }) => (
  <Row label={label} hint={hint}>
    <input type="range" aria-label={label} min={min} max={max} step={step} value={value} style={{ '--f': `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties} onChange={(e) => onChange(Number(e.target.value))} />
    <output>{format(value)}</output>
  </Row>
)
export const Toggle = ({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) => (
  <Row label={label} hint={hint}><button type="button" role="switch" aria-checked={value} aria-label={label} className="switch" onClick={() => { click(); onChange(!value) }}><i /><span>{value ? 'On' : 'Off'}</span></button></Row>
)
export const Choice = <T extends string | number>({ label, hint, value, options, onChange, disabled }: { label: string; hint?: string; value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; disabled?: boolean }) => (
  <Row label={label} hint={hint}><div className="choice" role="radiogroup" aria-label={label}>{options.map(([v, t]) => <button type="button" key={v} role="radio" aria-checked={v === value} disabled={disabled} className={v === value ? 'on' : ''} onClick={() => { click(); onChange(v) }}>{t}</button>)}</div></Row>
)
export const Stepper = ({ label, hint, value, min, max, step = 1, onChange, disabled, format = String }: { label: string; hint?: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; disabled?: boolean; format?: (v: number) => string }) => (
  <Row label={label} hint={hint}><div className="stepper">
    <button type="button" aria-label={`${label}: less`} disabled={disabled || value <= min} onClick={() => { click(); onChange(Math.max(min, value - step)) }}>−</button><output>{format(value)}</output>
    <button type="button" aria-label={`${label}: more`} disabled={disabled || value >= max} onClick={() => { click(); onChange(Math.min(max, value + step)) }}>+</button></div></Row>
)
export const Page = ({ title, back = 'home', onBack, aside, wide, children }: { title: string; back?: Screen; onBack?: () => void; aside?: ReactNode; wide?: boolean; children: ReactNode }) => {
  const error = useStore(app, (a) => a.error)
  return (
    <section className={`page${wide ? ' wide' : ''}`}>
      <header><button type="button" className="back" onClick={() => { click(); if (onBack) onBack(); else go(back) }}>Back</button><h1>{title}</h1>{aside}</header>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="page-body">{children}</div>
    </section>
  )
}
