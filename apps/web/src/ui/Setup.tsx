import { COMBAT_MAPS, MAP_INFO, MODE_INFO, type MapId, type MatchSettings, type ModeId } from '@lowcam/shared'
import { assetUrl } from '../core/assets'
import { useStore } from '../core/store'
import { app, startLocal } from './app'
import { Button, Choice, Page, Stepper, Toggle } from './controls'

const LIMITS: Record<string, [number, number, number]> = { tdm: [10, 100, 5], ffa: [5, 50, 5], gun: [1, 5, 1], snd: [2, 9, 1] }
/** Every match option. Used offline, when hosting, and by the host inside the lobby. */
export const MatchForm = ({ value: s, onChange, locked, max, online, web }: { value: MatchSettings; onChange: (s: MatchSettings) => void; locked?: boolean; max: number; online?: boolean; /** Players come over the internet: public means strangers. */ web?: boolean }) => {
  const set = (p: Partial<MatchSettings>) => onChange({ ...s, ...p })
  const [lo, hi, st] = LIMITS[s.mode]!
  return (
    <div className="match-form">
      <div className="maps" role="radiogroup" aria-label="Map">
        {COMBAT_MAPS.map((m: MapId) => (
          <button type="button" key={m} role="radio" aria-checked={m === s.map} disabled={locked} className={m === s.map ? 'on' : ''} style={{ backgroundImage: `url(${assetUrl(`maps/${m}.webp`)})` }} onClick={() => set({ map: m })}>
            <b>{MAP_INFO[m].name}</b><span>{MAP_INFO[m].blurb}</span>
          </button>
        ))}
      </div>
      <div className="rows">
        <Choice label="Mode" hint={MODE_INFO[s.mode].blurb} value={s.mode} disabled={locked} options={(['tdm', 'ffa', 'gun', 'snd'] as ModeId[]).map((m) => [m, MODE_INFO[m].name] as const)} onChange={(mode) => set({ mode, scoreLimit: mode === 'tdm' ? 30 : mode === 'ffa' ? 20 : mode === 'gun' ? 2 : 4 })} />
        <Stepper label="Players" hint="Including bots" value={s.maxPlayers} min={2} max={max} disabled={locked} onChange={(maxPlayers) => set({ maxPlayers, bots: online ? Math.min(s.bots, maxPlayers - 1) : maxPlayers - 1 })} />
        {online && <Stepper label="Bots" hint="Leave as people join" value={s.bots} min={0} max={s.maxPlayers - 1} disabled={locked} onChange={(bots) => set({ bots })} />}
        <Choice label="Bot skill" value={s.botSkill} disabled={locked} options={[[0, 'Recruit'], [1, 'Regular'], [2, 'Veteran']]} onChange={(botSkill) => set({ botSkill })} />
        <Stepper label={s.mode === 'snd' ? 'Rounds to win' : s.mode === 'tdm' ? 'Team kills to win' : s.mode === 'gun' ? 'Kills per weapon' : 'Kills to win'} value={s.scoreLimit} min={lo} max={hi} step={st} disabled={locked} onChange={(scoreLimit) => set({ scoreLimit })} />
        {s.mode !== 'snd' && <Stepper label="Time limit" value={s.minutes} min={2} max={30} step={1} format={(v) => `${v} min`} disabled={locked} onChange={(minutes) => set({ minutes })} />}
        {MODE_INFO[s.mode].teams && !locked && <Toggle label="Friendly fire" value={s.friendlyFire} onChange={(friendlyFire) => set({ friendlyFire })} />}
        {online && !locked && <Toggle label={web ? 'Public match' : 'Show in match list'} hint={!web ? 'Off: only people with the code can join' : s.open ? 'Anyone can find and join it. Players in a match can see each other’s internet address' : 'Only people with the code can join'} value={s.open} onChange={(open) => set({ open })} />}
      </div>
    </div>
  )
}
export const Play = () => {
  const s = useStore(app, (a) => a.setup)
  return <Page title="Play against bots" wide aside={<Button kind="main" onClick={() => void startLocal({ ...s, bots: s.maxPlayers - 1 })}>Start match</Button>}><MatchForm value={s} max={12} onChange={(setup) => app.set({ setup })} /></Page>
}
