import { useEffect, useRef } from 'react'
import { BUILD_TEAM_NAMES, GUN_LADDER, gunStep, PLANT_TIME, WEAPONS, type RosterRow } from '@lowcam/shared'
import { useStore } from '../core/store'
import { hud, live, markers, type Hud as H } from '../gameplay/hud'
import { isTouch, settings } from '../settings/settings'
import { Clock } from './Menu'
import { MiniMap } from './MiniMap'

const useHud = <T,>(f: (h: H) => T) => useStore(hud, f)
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** Everything that moves every frame bypasses React and is written straight to the elements. */
const Overlay = () => {
  const cross = useRef<HTMLDivElement>(null), arcs = useRef<HTMLDivElement>(null), layer = useRef<HTMLDivElement>(null)
  const show = useStore(settings, (s) => s.hud.crosshair), ads = useHud((h) => h.ads), alive = useHud((h) => h.alive)
  useEffect(() => {
    let raf = 0
    const f = () => {
      raf = requestAnimationFrame(f)
      cross.current?.style.setProperty('--g', `${Math.max(4, live.spread * window.innerHeight)}px`)
      const a = arcs.current
      if (a) for (let i = 0; i < a.children.length; i++) {
        const el = a.children[i] as HTMLElement, h = live.hurt[i]
        el.style.opacity = h ? String(Math.min(1, h.t * 1.6)) : '0'
        if (h) el.style.transform = `rotate(${live.heading - h.angle}rad)`
      }
      const l = layer.current
      if (!l) return
      while (l.children.length < markers.length) { const d = document.createElement('div'); d.append(document.createElement('b'), document.createElement('span')); l.append(d) }
      for (let i = 0; i < l.children.length; i++) {
        const el = l.children[i] as HTMLElement, m = markers[i]
        el.hidden = !m?.show
        if (!m?.show) continue
        el.className = `marker ${m.kind}`
        el.style.left = `${m.x}%`; el.style.top = `${m.y}%`
        const [b, s] = el.children as unknown as [HTMLElement, HTMLElement], d = m.kind === 'mate' ? '' : `${Math.round(m.dist)} m`
        if (b.textContent !== m.text) b.textContent = m.text
        if (s.textContent !== d) s.textContent = d
      }
    }
    f()
    return () => cancelAnimationFrame(raf)
  }, [])
  return <>
    <div ref={layer} />
    <div ref={arcs} className="arcs">{[0, 1, 2, 3, 4].map((i) => <i key={i} />)}</div>
    {show && alive && !ads && <div ref={cross} className="cross"><i /><i /><i /><i /></div>}
  </>
}
const HitMark = () => {
  const h = useHud((v) => v.hit), on = useStore(settings, (s) => s.hud.hitmarker)
  return h.n > 0 && on ? <div key={h.n} className={`hitmark${h.kill ? ' kill' : ''}${h.head ? ' head' : ''}`}><i /><i /><i /><i /></div> : null
}
const Score = () => {
  const mode = useHud((h) => h.mode), s = useHud((h) => h.score), left = useHud((h) => h.left), phase = useHud((h) => h.phase), team = useHud((h) => h.team), teams = useHud((h) => h.teams), round = useHud((h) => h.round), bomb = useHud((h) => h.bomb), att = useHud((h) => h.attacking), limit = useHud((h) => h.limit), range = useHud((h) => h.range)
  if (mode === 'training') return <div className="score range"><span>Hits <b>{range.hits}</b></span><span>Accuracy <b>{range.shots ? Math.min(100, Math.round((range.hits / range.shots) * 100)) : 0}%</b></span><span>Heads <b>{range.heads}</b></span>{range.last > 0 && <span>Last <b>{range.last.toFixed(0)} m</b></span>}</div>
  const [a, b] = teams ? (team === 0 ? s : [s[1], s[0]]) : s
  const on = mode === 'gun' ? gunStep(a, limit) : 0, next = GUN_LADDER[on + 1]
  const mine = teams ? `t${team}` : 'me', other = teams ? `t${1 - team}` : ''
  return (
    <div className="score">
      <b className={mine}>{a}</b>
      <div><time className={bomb === 'planted' || (left <= 10 && phase === 'live') ? 'hot' : ''}>{mmss(left)}</time><span>{phase === 'countdown' ? 'Get ready' : mode === 'snd' ? `Round ${round}, ${att ? 'attacking' : 'defending'}` : mode === 'gun' ? next ? `Weapon ${on + 1} of ${GUN_LADDER.length}, next ${WEAPONS[next].name}` : 'Last weapon' : teams ? `First to ${limit}` : `You and the leader, to ${limit}`}</span></div>
      <b className={other}>{b}</b>
    </div>
  )
}
const Feed = () => <div className="feed">{useHud((h) => h.feed).map((f) => <div key={f.id} className={f.mine ? 'mine' : ''}>{f.killer && <b className={`t${f.kteam}`}>{f.killer}</b>}<span>{f.weapon}{f.head ? ', head' : ''}</span><b className={`t${f.vteam}`}>{f.victim}</b></div>)}</div>
const Vitals = () => {
  const hp = useHud((h) => h.hp), st = useHud((h) => h.stamina), stance = useHud((h) => h.stance), slide = useHud((h) => h.slide)
  return <div className={`vitals${hp < 35 ? ' low' : ''}`}><b>{hp}</b><div><i className="hp" style={{ '--f': `${hp}%` } as React.CSSProperties} /><i className="st" style={{ '--f': `${st * 100}%`, opacity: st > 0.99 ? 0.25 : 1 } as React.CSSProperties} /><span>{slide === 2 ? 'Sliding' : ['Standing', 'Crouched', 'Prone'][stance]}</span></div></div>
}
const Ammo = () => {
  const w = useHud((h) => h.weapon), mag = useHud((h) => h.mag), res = useHud((h) => h.reserve), cap = useHud((h) => h.cap), re = useHud((h) => h.reloading), n = useHud((h) => h.nades), light = useHud((h) => h.light), carry = useHud((h) => h.carrying)
  return (
    <div className={`ammo${mag <= cap * 0.25 ? ' low' : ''}`}>
      <div className="ammo-n"><b>{mag}</b><span>{res}</span></div>
      <i className={re ? 're' : ''} style={{ '--f': `${(re || Math.min(1, mag / cap)) * 100}%` } as React.CSSProperties} />
      <p>{re ? 'Reloading' : w}{n > 0 && <svg viewBox="0 0 24 24" role="img" aria-label="Grenade ready"><path d="M12 9a5.5 6 0 1 0 0 12 5.5 6 0 0 0 0-12M10 9V6h4v3M14 6l4-2v5" /></svg>}{light && <svg viewBox="0 0 24 24" role="img" aria-label="Light on"><path d="M5 9h5l4-3v12l-4-3H5zM17 12h3M17 7l2-2M17 17l2 2" /></svg>}{carry && <em className="charge">Charge</em>}</p>
    </div>
  )
}
const Prompt = () => {
  const t = useHud((h) => h.prompt), use = useHud((h) => h.use), key = useStore(settings, (s) => s.controls.keys.use)
  if (!t && !use) return null
  return <div className="prompt">{use > 0 ? <i style={{ '--f': `${use * 100}%` } as React.CSSProperties} aria-label={`${Math.round(use * PLANT_TIME)}`} /> : <>{!isTouch && <kbd>{key.replace('Key', '')}</kbd>}<span>{t}</span></>}</div>
}
const Empty = () => {
  const mag = useHud((h) => h.mag), res = useHud((h) => h.reserve), re = useHud((h) => h.reloading), prompt = useHud((h) => h.prompt), on = useHud((h) => h.alive && h.phase === 'live')
  return on && mag === 0 && !re && !prompt ? <div className="empty">{res > 0 ? 'Reload' : 'No ammunition'}</div> : null
}
const KillNotice = () => {
  const k = useHud((h) => h.notice), on = useStore(settings, (s) => s.hud.kills)
  return k && on ? <div key={k.n} className={`notice${k.head ? ' head' : ''}${k.points < 0 ? ' bad' : ''}`} role="status"><b>{k.title}</b><span>{k.sub}</span><em>{k.points > 0 ? '+' : '−'}{Math.abs(k.points)}</em></div> : null
}
const Banner = () => { const b = useHud((h) => h.banner); return b.n > 0 && b.title ? <div key={b.n} className="banner"><b>{b.title}</b>{b.sub && <span>{b.sub}</span>}</div> : null }
const Death = () => {
  const alive = useHud((h) => h.alive), k = useHud((h) => h.killer), r = useHud((h) => h.respawn), spec = useHud((h) => h.spectating), me = useHud((h) => h.roster.find((x) => x[0] === h.nid)), done = useHud((h) => h.phase === 'ended' || h.scores), mode = useHud((h) => h.mode)
  const rep = useHud((h) => h.replay)
  if (alive || done) return null
  if (rep) return <div className="spec replay"><span>Replay</span><b>{rep}</b><small>{isTouch ? 'Tap fire' : 'Click'} to skip{r > 0 ? `, back in ${r}` : ''}</small></div>
  if (spec) return <div className="spec"><span>Watching</span><b>{spec}</b><small>{isTouch ? 'Tap fire' : 'Click'} for the next team-mate</small></div>
  if (!k) return mode === 'snd' ? <div className="death"><h2>Waiting for the next round</h2></div> : null
  return (
    <div className="death">
      <h2>{k.name ? <>Killed by <b>{k.name}</b></> : 'You died'}</h2>
      <p>{k.weapon}{k.head ? ', headshot' : ''}</p>
      {me && <p className="num">Kills {me[4]}, deaths {me[5]}, assists {me[6]}</p>}
      <p className="wait">{r > 0 ? `Back in ${r}` : r === 0 ? 'Returning' : 'You are out until the next round'}</p>
    </div>
  )
}
export const Scoreboard = ({ rows }: { rows: RosterRow[] }) => {
  const teams = useHud((h) => h.teams), nid = useHud((h) => h.nid), s = useHud((h) => h.score)
  const groups = teams ? [0, 1] : [-1]
  return (
    <div className={`board${teams ? ' two' : ''}`}>{groups.map((t) => (
      <table key={t}><caption className={`t${t}`}>{t < 0 ? 'Players' : <>{BUILD_TEAM_NAMES[t as 0 | 1]} <b>{s[t as 0 | 1]}</b></>}</caption>
        <thead><tr><th>Name</th><th>K</th><th>D</th><th>A</th><th>Ping</th></tr></thead>
        <tbody>{rows.filter((r) => t < 0 || r[2] === t).sort((a, b) => b[4] - a[4] || a[5] - b[5]).map((r) => <tr key={r[0]} className={r[0] === nid ? 'me' : ''}><td>{r[1]}{!r[11] && ' (away)'}</td><td>{r[4]}</td><td>{r[5]}</td><td>{r[6]}</td><td>{r[3] ? 'Bot' : r[7] || '–'}</td></tr>)}</tbody></table>
    ))}</div>
  )
}
const Scores = () => { const on = useHud((h) => h.scores), rows = useHud((h) => h.roster); return on ? <Scoreboard rows={rows} /> : null }
const Perf = () => { const on = useStore(settings, (s) => s.graphics.fps), p = useHud((h) => h.perf); return on ? <div className="perf">{p.fps} fps, {p.ms} ms<br />{p.ping} ms ping, {p.late}% late<br />{p.res}, {p.calls} calls, {Math.round(p.tris / 1000)}k tris</div> : null }
const Osd = () => {
  const v = useStore(settings, (s) => s.bodycam.overlay), map = useHud((h) => h.map), name = useHud((h) => h.roster.find((r) => r[0] === h.nid)?.[1])
  return v > 0 ? <div className="osd" style={{ opacity: v }}><span className="rec">REC</span><span><Clock /></span><span>{name}</span><span>{map}</span></div> : null
}
const Scope = () => (useHud((h) => h.scoped) ? <div className="scope"><svg viewBox="-100 -100 200 200" aria-hidden="true"><circle r="99" className="ring" /><path d="M-99 0H-9M9 0H99M0 -99V-9M0 9V99" className="thick" /><path d="M-9 0H9M0 -9V9M-3 14H3M-4.5 24H4.5M-3 34H3" className="thin" /></svg></div> : null)
const Link = () => { const l = useHud((h) => h.link); return l === 'reconnecting' ? <div className="linkstate" role="status">Connection dropped. Reconnecting…</div> : null }

export const HudLayer = () => (
  <div className="hud">
    <Scope /><Osd /><Overlay /><HitMark /><Score /><Feed /><Perf /><Prompt /><Banner /><Death /><Scores /><Link />
    <Alive /><MiniMap /><KillNotice /><Empty />
  </div>
)
const Alive = () => (useHud((h) => h.alive) ? <><Vitals /><Ammo /></> : null)
