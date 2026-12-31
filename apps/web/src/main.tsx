import '@fontsource/barlow-condensed/400.css'
import '@fontsource/barlow-condensed/500.css'
import '@fontsource/barlow-condensed/600.css'
import '@fontsource/barlow-condensed/700.css'
import '@fontsource/b612-mono/400.css'
import './ui/styles.css'
import { Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { audio } from './audio/AudioEngine'
import { useStore } from './core/store'
import { loadStorage, settings } from './settings/settings'
import { app } from './ui/app'
import { GameView } from './ui/GameView'
import { LoadoutPage } from './ui/Loadout'
import { Credits, Home } from './ui/Menu'
import { Lobby, Multiplayer } from './ui/Multiplayer'
import { ProfilePage, StatsPage } from './ui/Profile'
import { SettingsPage } from './ui/Settings'
import { Play } from './ui/Setup'
import { assetUrl } from './core/assets'

const SCREENS = { home: Home, play: Play, multiplayer: Multiplayer, lobby: Lobby, loadout: LoadoutPage, settings: SettingsPage, profile: ProfilePage, stats: StatsPage, credits: Credits }
const App = () => {
  const screen = useStore(app, (a) => a.screen), run = useStore(app, (a) => a.run), busy = useStore(app, (a) => a.busy)
  const S = screen === 'game' ? null : SCREENS[screen]
  return <>
    {S ? <main className={`shell s-${screen}`} style={{ '--bg': `url(${assetUrl('maps/menu.webp')})` } as React.CSSProperties}><S /></main> : <GameView key={run} />}
    {busy && <div className="busy" role="status">{busy}…</div>}
    <div className="rotate"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7a1.5 1.5 0 0 1 1.5 1.5v6M5.500 9V4.500A1.500 1.500 0 0 1 7 3M20.500 13.500v5A1.500 1.500 0 0 1 19 20H8a1.500 1.500 0 0 1-1.500-1.500v-5A1.500 1.500 0 0 1 8 12h11a1.500 1.500 0 0 1 1.500 1.500" /></svg><b>Turn your phone sideways</b><span>LOWCAM is played in landscape.</span></div>
  </>
}
class Guard extends Component<{ children: ReactNode }, { bad: boolean }> {
  override state = { bad: false }
  static getDerivedStateFromError() { return { bad: true } }
  override render() { return this.state.bad ? <div className="busy">Something broke. <button type="button" className="btn main" onClick={() => location.reload()}>Reload</button></div> : this.props.children }
}
// Playing without internet after the first visit. Browsers only allow it over https and on localhost.
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) void navigator.serviceWorker.register('./sw.js').catch(() => {})
void loadStorage().then(() => {
  audio.setVolumes(settings.value.audio)
  const unlock = () => audio.unlock()
  window.addEventListener('pointerdown', unlock)
  window.addEventListener('keydown', unlock)
  createRoot(document.getElementById('root')!).render(<Guard><App /></Guard>)
})
