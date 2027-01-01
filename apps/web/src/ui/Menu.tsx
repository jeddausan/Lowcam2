import { useEffect, useState } from 'react'
import { useStore } from '../core/store'
import { levelOf, profile, xpForLevel } from '../settings/settings'
import { app, go, startTraining } from './app'
import { audio } from '../audio/AudioEngine'
import { Page } from './controls'

export const Clock = () => {
  const [t, set] = useState(() => new Date())
  useEffect(() => { const i = setInterval(() => set(new Date()), 1000); return () => clearInterval(i) }, [])
  const p = (n: number) => String(n).padStart(2, '0')
  return <>{`${t.getFullYear()}-${p(t.getMonth() + 1)}-${p(t.getDate())} ${p(t.getHours())}:${p(t.getMinutes())}:${p(t.getSeconds())}`}</>
}
const ITEMS: [string, string, () => void][] = [
  ['Play', 'Against bots on this device', () => go('play')],
  ['Multiplayer', 'Quick match, or friends by code', () => go('multiplayer')],
  ['Training', 'Shooting range', () => void startTraining()],
  ['Loadout', 'Weapons and costumes', () => go('loadout')],
  ['Settings', '', () => go('settings')],
]
/** Offered first until it was done once, and among the small entries afterwards. */
const BASICS: (typeof ITEMS)[number] = ['Basics', 'New here? Learn it in a minute', () => void startTraining(true)]
const SMALL: [string, () => void][] = [['Profile', () => go('profile')], ['Statistics', () => go('stats')], ['Credits', () => go('credits')]]

export const Home = () => {
  const p = useStore(profile, (v) => v), error = useStore(app, (a) => a.error)
  const lvl = levelOf(p.xp), a = xpForLevel(lvl), b = xpForLevel(lvl + 1)
  return (
    <section className="home">
      <div className="osd-top"><span className="rec">REC</span><span><Clock /></span></div>
      <h1 className="logo">LOWCAM</h1>
      <nav>
        {(p.guided ? ITEMS : [BASICS, ...ITEMS]).map(([t, d, f]) => <button type="button" key={t} onPointerEnter={() => audio.ui('ui_hover', 0.35)} onClick={() => { audio.unlock(); f() }}><b>{t}</b>{d && <span>{d}</span>}</button>)}
      </nav>
      <div className="home-small">{(p.guided ? [...SMALL, [BASICS[0], BASICS[2]] as (typeof SMALL)[number]] : SMALL).map(([t, f]) => <button type="button" key={t} onClick={() => { audio.unlock(); f() }}>{t}</button>)}</div>
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="home-id" onClick={() => go('profile')}><b>{p.name}</b><span>Level {lvl}</span><i style={{ '--f': `${((p.xp - a) / (b - a)) * 100}%` } as React.CSSProperties} /></button>
    </section>
  )
}

export const Credits = () => (
  <Page title="Credits">
    <div className="prose">
      <p>LOWCAM is an original game. Its maps, weapons, characters and textures were made for it with scripts that ship in the source code. No assets from other games were used.</p>
      <h2>Recorded sounds</h2>
      <ul>
        <li>Gunshots and reloads: <a href="https://github.com/buddingmonkey/FreeFirearmsSFXLibrary" target="_blank" rel="noreferrer">Free Firearms SFX Library</a> by Ben Jaszczak (CC0)</li>
        <li>Footsteps, doors, shell casings, surroundings: “<a href="https://developers.meta.com/vr/downloads/package/oculus-audio-pack-1/" target="_blank" rel="noreferrer">Oculus Audio Pack 01</a>” by Oculus VR, LLC, licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Cut, mixed and converted for this game</li>
      </ul>
      <p>The remaining sounds were made for the game with scripts.</p>
      <h2>Built with</h2>
      <ul>
        <li>three.js (MIT)</li><li>Rapier physics (Apache 2.0)</li><li>Colyseus (MIT)</li><li>Recast Navigation (MIT and Zlib)</li><li>React (MIT)</li><li>Zod, idb-keyval, qrcode (MIT and Apache 2.0)</li>
        <li>Blender, for modelling and animation</li><li>Barlow Condensed and B612 Mono typefaces (SIL Open Font License)</li>
      </ul>
    </div>
  </Page>
)
