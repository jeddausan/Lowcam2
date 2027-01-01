import { useCallback, useEffect, useRef, useState } from 'react'
import { BUILD_TEAM_NAMES, MAP_INFO, MODE_INFO } from '@lowcam/shared'
import { audio } from '../audio/AudioEngine'
import { loadModels } from '../core/assets'
import { useStore } from '../core/store'
import { Game } from '../gameplay/Game'
import { hud } from '../gameplay/hud'
import { guide, Tutorial } from '../gameplay/tutorial'
import { Input } from '../input/Input'
import { isTouch, profile, settings } from '../settings/settings'
import { app, crash, goFullscreen, leaveMatch, onResult, rematch } from './app'
import { Button } from './controls'
import { GuideCard } from './Guide'
import { HudLayer } from './Hud'
import { LoadoutEditor } from './Loadout'
import { Invite } from './Phones'
import { hosting, People } from './Remove'
import { SettingsPanel } from './Settings'
import { TouchControls, TouchEditor, TouchTop } from './Touch'

const guided = () => { if (!profile.value.guided) profile.update((d) => { d.guided = true }) }

export const GameView = () => {
  const session = useStore(app, (a) => a.session), outcome = useStore(app, (a) => a.outcome)
  const phone = useStore(app, (a) => a.room?.phone), room = useStore(app, (a) => a.room)
  const canvas = useRef<HTMLCanvasElement>(null)
  const game = useRef<Game | null>(null)
  const [input, setInput] = useState<Input | null>(null)
  const [load, setLoad] = useState<{ f: number; what: string } | null>({ f: 0, what: 'Loading models' })
  const [menu, setMenu] = useState<'none' | 'pause' | 'loadout' | 'settings' | 'controls' | 'invite' | 'people'>('none')
  const open = useCallback(() => setMenu((m) => (m === 'none' ? 'pause' : m)), [])

  useEffect(() => {
    if (!session) return
    let dead = false
    const inp = new Input(canvas.current!)
    inp.usingTouch = isTouch
    inp.onPause = open
    inp.onLockLost = open
    const run = async () => {
      const models = await loadModels()
      if (dead) return
      const g = await Game.create(canvas.current!, session, inp, models, { result: onResult, fatal: crash }, (f, what) => { if (!dead) setLoad({ f, what }) })
      if (dead) { g.dispose(); return }
      game.current = g
      if (app.value.guide && session.settings.mode === 'training') g.tutorial = new Tutorial(guided)
      if (import.meta.env.DEV || location.hash.includes('debug')) Object.assign(window, { lowcam: { game: g, input: inp, session, hud, settings } })
      g.start()
      setInput(inp)
      setLoad(null)
      inp.enabled = true
      inp.lock()
    }
    run().catch((e: unknown) => { console.error(e); if (!dead) crash(e instanceof Error && /webgl/i.test(e.message) ? 'This browser could not start 3D graphics (WebGL 2).' : 'The match could not be loaded. Check the connection and try again.') })
    const unsub = settings.subscribe(() => game.current?.applySettings())
    const hide = () => { if (document.hidden && session.kind === 'local') open() }
    document.addEventListener('visibilitychange', hide)
    return () => { dead = true; unsub(); document.removeEventListener('visibilitychange', hide); game.current?.dispose(); game.current = null; inp.dispose() }
  }, [session, open])

  const teaching = useStore(guide, (g) => !!g.v)
  const endGuide = () => { guided(); game.current?.tutorial?.end() }
  const busy = menu !== 'none' || !!outcome
  useEffect(() => {
    if (!input) return
    input.enabled = !busy
    game.current?.pause(menu !== 'none')
    if (busy) { input.release(); input.unlock() }
  }, [busy, menu, input])
  const resume = () => { setMenu('none'); if (input) input.enabled = true; input?.lock(); void goFullscreen() }
  if (!session) return null
  const training = session.settings.mode === 'training'
  return (
    <div className="game">
      <canvas ref={canvas} />
      {load ? <div className="loading"><b>{MAP_INFO[session.settings.map].name}</b><span>{MODE_INFO[session.settings.mode].name}</span><i style={{ '--f': `${load.f * 100}%` } as React.CSSProperties} /><small>{load.what}</small></div> : <HudLayer />}
      {!load && input && isTouch && !busy && <TouchControls input={input} />}
      {!load && input && isTouch && !busy && <TouchTop input={input} scores={!training} onMenu={open} />}
      {!load && !busy && <GuideCard {...(isTouch ? { onSkip: endGuide } : {})} />}
      {!outcome && menu === 'pause' && (
        <div className="overlay pause">
          <h1>{session.kind === 'local' ? 'Paused' : 'Menu'}</h1>
          {session.kind === 'net' && <p className="note">The match goes on while this is open.</p>}
          <Button kind="main" onClick={resume}>Continue</Button>
          <Button onClick={() => setMenu('loadout')}>Loadout</Button>
          {isTouch && <Button onClick={() => setMenu('controls')}>Edit controls</Button>}
          <Button onClick={() => setMenu('settings')}>Settings</Button>
          {phone && <Button onClick={() => setMenu('invite')}>Add players</Button>}
          {room && hosting(room, room.lobby.value.state) && <Button onClick={() => setMenu('people')}>Players</Button>}
          {training && teaching && <Button onClick={() => { endGuide(); resume() }}>End the guide</Button>}
          {training && <Button onClick={() => { game.current?.resetRange(); resume() }}>Reset range score</Button>}
          <Button kind="danger" onClick={leaveMatch}>{training ? 'Leave the range' : 'Leave match'}</Button>
        </div>
      )}
      {!outcome && (menu === 'loadout' || menu === 'settings') && (
        <div className="overlay sheet"><header><button type="button" className="back" onClick={() => { audio.ui('ui_click', 0.5); setMenu('pause') }}>Back</button><h1>{menu === 'loadout' ? 'Loadout' : 'Settings'}</h1>{menu === 'loadout' && !training && <p className="note">Changes apply when you next spawn.</p>}</header>
          <div className="page-body">{menu === 'loadout' ? <LoadoutEditor onChange={(l) => session.setLoadout(l)} /> : <SettingsPanel inGame />}</div></div>
      )}
      {!outcome && menu === 'controls' && <TouchEditor live onDone={resume} />}
      {!outcome && menu === 'invite' && phone && <Invite host={phone} onClose={() => setMenu('pause')} />}
      {!outcome && menu === 'people' && room && <People room={room} onClose={() => setMenu('pause')} />}
      {outcome && <Results />}
    </div>
  )
}

const Results = () => {
  const o = useStore(app, (a) => a.outcome)!, session = useStore(app, (a) => a.session)
  const { result: r, nid, reward: w } = o
  const teams = MODE_INFO[r.mode].teams, me = r.rows.find((x) => x[0] === nid)
  const winner = r.winner === -1 ? 'Draw' : teams ? `${BUILD_TEAM_NAMES[r.winner as 0 | 1]} wins` : `${r.rows.find((x) => x[0] === r.winner)?.[1] ?? 'Nobody'} wins`
  return (
    <div className="overlay results">
      <header><h1 className={w?.won ? 'won' : ''}>{winner}</h1><p>{teams && <span className="num">{r.score[0]} : {r.score[1]}</span>}<span>{MODE_INFO[r.mode].name}</span><span>{MAP_INFO[r.map].name}</span><span className="num">{Math.floor(r.seconds / 60)}:{String(r.seconds % 60).padStart(2, '0')}</span></p></header>
      <div className="results-body">
        <table><thead><tr><th>Name</th><th>Kills</th><th>Deaths</th><th>Assists</th><th>Accuracy</th><th>Score</th></tr></thead>
          <tbody>{r.rows.map((x) => <tr key={x[0]} className={x[0] === nid ? 'me' : ''}><td className={teams ? `t${x[2]}` : ''}>{x[1]}</td><td>{x[3]}</td><td>{x[4]}</td><td>{x[5]}</td><td>{Math.round(x[6] * 100)}%</td><td>{x[7]}</td></tr>)}</tbody></table>
        {me && w && <aside><strong>+{w.xp} XP</strong><p>{w.to > w.from ? `You reached level ${w.to}.` : `Level ${w.to}`}</p>{w.unlocked.length > 0 && <><h2>Unlocked</h2><ul>{w.unlocked.map((u) => <li key={u}>{u}</li>)}</ul></>}</aside>}
      </div>
      <footer>{session?.kind === 'local' ? <><Button kind="main" onClick={rematch}>Play again</Button><Button onClick={leaveMatch}>Main menu</Button></> : <><p className="note">Everyone returns to the lobby in a few seconds.</p><Button kind="danger" onClick={leaveMatch}>Leave</Button></>}</footer>
    </div>
  )
}
