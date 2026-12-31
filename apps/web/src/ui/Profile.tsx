import { useStore } from '../core/store'
import { ACHIEVEMENTS } from '../settings/progress'
import { levelOf, profile, xpForLevel } from '../settings/settings'
import { Page } from './controls'
import { NameField } from './Multiplayer'

const time = (s: number) => (s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1)} h`)
export const ProfilePage = () => {
  const p = useStore(profile, (v) => v), l = levelOf(p.xp), a = xpForLevel(l), b = xpForLevel(l + 1)
  return (
    <Page title="Profile">
      <div className="profile">
        <NameField />
        <div className="level"><strong>{l}</strong><div><span>Level {l}</span><i style={{ '--f': `${((p.xp - a) / (b - a)) * 100}%` } as React.CSSProperties} /><span className="num">{p.xp - a} / {b - a} XP</span></div></div>
        <p className="note">Your profile is stored in this browser only, since {new Date(p.created).toLocaleDateString()}. Levels unlock finishes and uniforms, never stronger weapons.</p>
        <h2>Achievements</h2>
        <ul className="achievements">{ACHIEVEMENTS.map((x) => <li key={x.id} className={p.achievements.includes(x.id) ? 'got' : ''}><b>{x.name}</b><span>{x.text}</span></li>)}</ul>
      </div>
    </Page>
  )
}
export const StatsPage = () => {
  const s = useStore(profile, (v) => v.stats)
  const rows: [string, string | number][] = [
    ['Matches', s.matches], ['Won', s.wins], ['Lost', s.losses], ['Kills', s.kills], ['Deaths', s.deaths], ['Assists', s.assists], ['Kills per death', s.deaths ? (s.kills / s.deaths).toFixed(2) : s.kills ? s.kills.toFixed(2) : '–'],
    ['Accuracy', s.accuracyN ? `${Math.round((s.accuracySum / s.accuracyN) * 100)}%` : '–'], ['Headshots', s.headshots], ['Damage', s.damage.toLocaleString()], ['Most kills in a match', s.bestKills], ['Time played', time(s.seconds)],
  ]
  return <Page title="Statistics"><dl className="stats">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>{!s.matches && <p className="note">Finish a match to fill this in.</p>}</Page>
}
