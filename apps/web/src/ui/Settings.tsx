import { useEffect, useState } from 'react'
import { audio } from '../audio/AudioEngine'
import { useStore } from '../core/store'
import { ACTION_LABEL, DEFAULT_KEYS, defaults, isTouch, settings, TOUCH_PRESETS, type Action, type GyroMode, type Settings } from '../settings/settings'
import { allowGyro, hasGyro } from '../input/gyro'
import { app } from './app'
import { Button, Choice, Page, Row, Slider, Toggle } from './controls'
import { LAYOUTS, TouchEditor } from './Touch'

const TABS = ['Graphics', 'Bodycam', 'Controls', 'Touch', 'Sound', 'Network'] as const
const keyName = (c: string) => c.replace(/^Key|^Digit/, '').replace(/^Arrow/, 'Arrow ').replace(/(Left|Right)$/, (m) => ` ${m.toLowerCase()}`).trim()

const KeyBind = ({ a }: { a: Action }) => {
  const code = useStore(settings, (s) => s.controls.keys[a])
  const [wait, setWait] = useState(false)
  useEffect(() => {
    if (!wait) return
    const f = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopPropagation()
      setWait(false)
      if (e.code === 'Escape') return
      settings.update((s) => {
        // The action that had this key gets the old one, so nothing is left unbound.
        for (const k in s.controls.keys) if (s.controls.keys[k as Action] === e.code) s.controls.keys[k as Action] = s.controls.keys[a]
        s.controls.keys[a] = e.code
      })
    }
    window.addEventListener('keydown', f, true)
    return () => window.removeEventListener('keydown', f, true)
  }, [wait, a])
  return <Row label={ACTION_LABEL[a]}><button type="button" className={`key${wait ? ' wait' : ''}`} onClick={() => setWait(true)}>{wait ? 'Press a key' : keyName(code)}</button></Row>
}

export const SettingsPanel = ({ inGame }: { inGame?: boolean }) => {
  const s = useStore(settings, (v) => v)
  const [tab, setTab] = useState<(typeof TABS)[number]>('Graphics'), [edit, setEdit] = useState(false)
  const set = (f: (d: Settings) => void) => { settings.update(f); audio.setVolumes(settings.value.audio) }
  const [tilt, setTilt] = useState('')
  const pickTilt = async (v: GyroMode) => {
    setTilt('')
    if (v !== 'off' && !(await allowGyro())) { if (hasGyro()) setTilt('Allow motion access for this page, then try again'); return }
    set((d) => { d.touch.gyro = v })
  }
  const room = useStore(app, (a) => a.room)
  const [link, setLink] = useState({ state: 'ok', ping: 0, late: 0 })
  useEffect(() => { if (tab !== 'Network' || !room) return; const t = setInterval(() => setLink(room.link()), 500); return () => clearInterval(t) }, [tab, room])
  if (edit) return <TouchEditor live={inGame} onDone={() => setEdit(false)} />
  const cam: [keyof Settings['bodycam'], string, string][] = [
    ['inertia', 'Camera lag', 'How far the camera trails behind the weapon'], ['sway', 'Body movement', 'Steps, breathing and sprinting'], ['roll', 'Tilt', 'Leaning into turns and strafes'], ['shake', 'Impact shake', ''],
    ['distortion', 'Lens distortion', ''], ['chroma', 'Colour fringing', ''], ['blur', 'Motion blur', ''], ['vignette', 'Dark edges', ''], ['grain', 'Film grain', ''], ['compression', 'Compression artefacts', ''], ['exposure', 'Automatic exposure', 'Adapts between dark rooms and daylight'], ['overlay', 'Recording overlay', ''],
  ]
  return (
    <div className="settings">
      <div className="tabs" role="tablist">{TABS.map((t) => <button type="button" role="tab" key={t} aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => { audio.ui('ui_click', 0.5); setTab(t) }}>{t}</button>)}</div>
      <div className="rows" role="tabpanel">
        {tab === 'Graphics' && <>
          <Choice label="Quality" hint={inGame ? 'Applies to the next match' : undefined} value={s.graphics.quality} options={[['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]} onChange={(v) => set((d) => { d.graphics.quality = v })} />
          <Choice label="Picture" hint="Clear is sharp and colourful, Bodycam looks like a worn recorder" value={s.graphics.look} options={[['clear', 'Clear'], ['bodycam', 'Bodycam']]} onChange={(v) => set((d) => { d.graphics.look = v })} />
          <Slider label="Resolution" value={s.graphics.scale} min={0.5} max={1} onChange={(v) => set((d) => { d.graphics.scale = v })} />
          <Toggle label="Adapt resolution" hint="Lowers it when the game runs slowly" value={s.graphics.adaptive} onChange={(v) => set((d) => { d.graphics.adaptive = v })} />
          <Slider label="Field of view" value={s.graphics.fov} min={60} max={100} step={1} format={(v) => `${v}°`} onChange={(v) => set((d) => { d.graphics.fov = v })} />
          <Toggle label="Shadows" hint={inGame ? 'Applies to the next match' : undefined} value={s.graphics.shadows} onChange={(v) => set((d) => { d.graphics.shadows = v })} />
          <Toggle label="Smooth edges" hint={inGame ? 'Applies to the next match' : undefined} value={s.graphics.antialias} onChange={(v) => set((d) => { d.graphics.antialias = v })} />
          <Toggle label="Bodycam picture" hint="All lens and recording effects" value={s.graphics.post} onChange={(v) => set((d) => { d.graphics.post = v })} />
          <Toggle label="Crosshair" value={s.hud.crosshair} onChange={(v) => set((d) => { d.hud.crosshair = v })} />
          <Toggle label="Hit markers" value={s.hud.hitmarker} onChange={(v) => set((d) => { d.hud.hitmarker = v })} />
          <Toggle label="Mini map" hint="Opponents show on it when they fire without a suppressor" value={s.hud.minimap} onChange={(v) => set((d) => { d.hud.minimap = v })} />
          <Toggle label="Replay after a death" hint="Shows the kill again through the eyes of the one who fired" value={s.hud.replay} onChange={(v) => set((d) => { d.hud.replay = v })} />
          <Toggle label="Kill messages" value={s.hud.kills} onChange={(v) => set((d) => { d.hud.kills = v })} />
          <Toggle label="Performance display" hint="Frame rate, ping, late packets, resolution" value={s.graphics.fps} onChange={(v) => set((d) => { d.graphics.fps = v })} />
        </>}
        {tab === 'Bodycam' && <>{cam.map(([k, n, h]) => <Slider key={k} label={n} hint={h} value={s.bodycam[k]} onChange={(v) => set((d) => { d.bodycam[k] = v })} />)}<div className="row-end"><Button onClick={() => set((d) => { d.bodycam = { ...d.bodycam, distortion: 0.1, chroma: 0, grain: 0.1, vignette: 0.2, compression: 0, blur: 0, sway: 0.25, roll: 0.1, shake: 0.3, inertia: 0.3 } })}>Calm preset</Button><Button onClick={() => set((d) => { d.bodycam = defaults().bodycam })}>Default</Button></div></>}
        {tab === 'Controls' && <>
          <Slider label="Mouse sensitivity" value={s.controls.sens} min={0.1} max={4} format={(v) => v.toFixed(2)} onChange={(v) => set((d) => { d.controls.sens = v })} />
          <Slider label="While aiming" value={s.controls.aimSens} min={0.1} max={2} format={(v) => v.toFixed(2)} onChange={(v) => set((d) => { d.controls.aimSens = v })} />
          <Slider label="Gamepad sensitivity" value={s.controls.padSens} min={0.2} max={3} format={(v) => v.toFixed(2)} onChange={(v) => set((d) => { d.controls.padSens = v })} />
          <Toggle label="Invert vertical look" value={s.controls.invertY} onChange={(v) => set((d) => { d.controls.invertY = v })} />
          <Toggle label="Aim: press instead of hold" value={s.controls.toggleAim} onChange={(v) => set((d) => { d.controls.toggleAim = v })} />
          <Toggle label="Crouch: press instead of hold" hint="While sprinting, crouch makes you slide" value={s.controls.toggleCrouch} onChange={(v) => set((d) => { d.controls.toggleCrouch = v })} />
          {(Object.keys(DEFAULT_KEYS) as Action[]).map((a) => <KeyBind key={a} a={a} />)}
          <div className="row-end"><Button onClick={() => set((d) => { d.controls.keys = { ...DEFAULT_KEYS } })}>Reset keys</Button></div>
        </>}
        {tab === 'Touch' && <>
          <Slider label="Look sensitivity" value={s.controls.touchSens} min={0.2} max={3} format={(v) => v.toFixed(2)} onChange={(v) => set((d) => { d.controls.touchSens = v })} />
          <Slider label="Stick sensitivity" hint="Higher needs less thumb travel" value={s.touch.stick} min={0.6} max={1.8} format={(v) => v.toFixed(2)} onChange={(v) => set((d) => { d.touch.stick = v })} />
          <Slider label="Aim help" hint="Slows the view down across an opponent and follows a little. 0 turns it off" value={s.touch.assist} onChange={(v) => set((d) => { d.touch.assist = v })} />
          <Choice label="Tilt to aim" hint={!hasGyro() ? 'Not available in this browser' : tilt || 'Turn the phone itself for fine aiming'} value={s.touch.gyro} options={[['off', 'Off'], ['aim', 'While aiming'], ['always', 'Always']]} onChange={(v) => void pickTilt(v)} />
          {s.touch.gyro !== 'off' && <Slider label="Tilt sensitivity" value={s.touch.gyroSens} min={0.3} max={4} format={(v) => v.toFixed(2)} onChange={(v) => set((d) => { d.touch.gyroSens = v })} />}
          <Slider label="Button size" value={s.touch.size} min={0.7} max={1.5} onChange={(v) => set((d) => { d.touch.size = v })} />
          <Slider label="Button opacity" value={s.touch.opacity} min={0.15} max={1} onChange={(v) => set((d) => { d.touch.opacity = v })} />
          <Row label="Layout" hint="Start from a preset, then move single buttons"><div className="choice">{LAYOUTS.map(([k, n]) => <button type="button" key={k} className={JSON.stringify(TOUCH_PRESETS[k]) === JSON.stringify(s.touch.layout) ? 'on' : ''} onClick={() => set((d) => { d.touch.layout = structuredClone(TOUCH_PRESETS[k]) })}>{n}</button>)}</div></Row>
          <div className="row-end"><Button onClick={() => setEdit(true)}>Move buttons</Button></div>
          {!isTouch && <p className="note">These apply to phones and tablets.</p>}
        </>}
        {tab === 'Sound' && ([['master', 'Everything'], ['weapons', 'Weapons'], ['environment', 'Surroundings'], ['footsteps', 'Footsteps'], ['ui', 'Interface']] as const).map(([k, n]) => <Slider key={k} label={n} value={s.audio[k]} onChange={(v) => { audio.unlock(); set((d) => { d.audio[k] = v }); audio.play(k === 'weapons' ? 'shot_c17' : k === 'footsteps' ? 'foot_concrete1' : 'ui_click', { bus: k === 'master' || k === 'ui' ? 'ui' : k, gain: 0.5 }) }} />)}
        {tab === 'Network' && <>
          <Row label="Connection"><output>{!room ? 'Not in a match' : link.state === 'ok' ? 'Connected' : link.state === 'reconnecting' ? 'Reconnecting' : 'Lost'}</output></Row>
          <Row label="Host"><output>{location.host || 'This device'}</output></Row>
          <Row label="Ping"><output>{room ? `${link.ping} ms` : '–'}</output></Row>
          <Row label="Late packets" hint="Updates arriving more than 50 ms late"><output>{room ? `${Math.round(link.late * 100)}%` : '–'}</output></Row>
          <p className="note">One player’s device runs the match, so there are no server regions. A host close to everyone gives the best ping. After a dropped connection the game joins again by itself, with your score, for up to two minutes.</p>
        </>}
      </div>
    </div>
  )
}
export const SettingsPage = () => <Page title="Settings"><SettingsPanel /></Page>
