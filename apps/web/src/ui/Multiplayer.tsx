import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { BUILD_TEAM_NAMES, MAP_INFO, MODE_INFO, type LobbyEntry, type LobbyState } from '@lowcam/shared'
import { useStore } from '../core/store'
import { CODE_LENGTH } from '../networking/rendezvous'
import { findHost, listMatches, type HostInfo } from '../networking/session'
import { profile } from '../settings/settings'
import { app, hostMatch, joinByCode, joinMatch, leaveLobby } from './app'
import { Button, Page } from './controls'
import { Invite, PhoneMultiplayer, Share } from './Phones'
import { Remove } from './Remove'
import { MatchForm } from './Setup'

const local = () => /^(localhost|127\.|\[::1\])/.test(location.host)
/** True when the host computer has no network address, so nobody else can reach it. */
const alone = (h: HostInfo | null) => local() && !h?.addresses.length
/** The address other devices should open. */
const shareBase = (h: HostInfo | null) => (local() && h?.addresses[0] ? `http://${h.addresses[0]}:${h.port}/` : new URL('.', location.href.split('?')[0]).href)

export const NameField = () => {
  const name = useStore(profile, (p) => p.name)
  const [v, set] = useState(name)
  return <label className="field"><span>Your name</span><input value={v} maxLength={16} spellCheck={false} autoComplete="off" onChange={(e) => { const t = e.target.value.replace(/[^\p{L}\p{N} _.-]/gu, ''); set(t); if (t.trim()) profile.update((p) => { p.name = t.trim() }) }} onBlur={() => set(profile.value.name)} /></label>
}

export const Multiplayer = () => {
  const [host, setHost] = useState<HostInfo | null | undefined>(undefined)
  const [list, setList] = useState<LobbyEntry[]>([])
  const [create, setCreate] = useState(false)
  const setup = useStore(app, (a) => a.setup), link = useStore(app, (a) => a.joinCode)
  const [code, setCode] = useState(link)
  useEffect(() => {
    let on = true
    const poll = async () => {
      const h = await findHost()
      if (!on) return
      setHost(h)
      if (h) { const l = await listMatches().catch(() => []); if (on) setList(l) }
    }
    void poll()
    const t = setInterval(() => void poll(), 2500)
    return () => { on = false; clearInterval(t) }
  }, [])
  if (host === undefined) return <Page title="Multiplayer"><p className="note">Looking for the host…</p></Page>
  if (!host) return <PhoneMultiplayer />
  if (create) return <Page title="New match" wide onBack={() => setCreate(false)} aside={<Button kind="main" onClick={() => void hostMatch({ ...setup, bots: Math.min(setup.bots, setup.maxPlayers - 1), maxPlayers: Math.min(setup.maxPlayers, host.maxPlayers) })}>Open lobby</Button>}><MatchForm online value={{ ...setup, maxPlayers: Math.min(setup.maxPlayers, host.maxPlayers) }} max={host.maxPlayers} onChange={(s) => app.set({ setup: s })} /></Page>
  return (
    <Page title="Multiplayer" aside={<Button kind="main" onClick={() => setCreate(true)}>New match</Button>}>
      <div className="mp">
        <div className="mp-side">
          <NameField />
          <form onSubmit={(e) => { e.preventDefault(); if (code.length === 4) void joinByCode(code) }}>
            <label className="field"><span>Match code</span><input className="code" value={code} maxLength={4} placeholder="ABCD" autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} /></label>
            <button type="submit" className={`btn ${link ? 'main' : 'plain'}`} disabled={code.length !== 4}>Join with code</button>
          </form>
          {alone(host) ? <p className="note">This computer is not connected to a network, so other devices cannot join yet.</p> : <p className="note">Others on this Wi-Fi open<br /><b>{shareBase(host)}</b></p>}
        </div>
        <div className="mp-list">
          <h2>Open matches</h2>
          {!list.length && <p className="note">No open matches yet. Start one and it appears here on every device.</p>}
          {list.map((m) => (
            <button type="button" key={m.roomId} className="match" disabled={m.players >= m.max} onClick={() => void joinMatch(m)}>
              <b>{MAP_INFO[m.map].name}</b><span>{MODE_INFO[m.mode].name}</span><span>{m.host}</span><span className="num">{m.players >= m.max ? 'Full' : `${m.players}/${m.max}`}</span>
            </button>
          ))}
        </div>
      </div>
    </Page>
  )
}

export const Lobby = () => {
  const room = useStore(app, (a) => a.room)
  return room ? <LobbyRoom key={room.sessionId} /> : null
}
const empty = { state: null as LobbyState | null }
const none = { subscribe: () => () => {}, get: () => empty }
const LobbyRoom = () => {
  const room = useStore(app, (a) => a.room), l = useStore(room?.lobby ?? none, (v) => v.state)
  const [qr, setQr] = useState(''), [url, setUrl] = useState(''), [host, setHost] = useState<HostInfo | null>(null)
  const [inviting, setInviting] = useState(false)
  const code = l?.code
  useEffect(() => {
    if (!code) return
    void (async () => {
      // Six characters: a match on a phone that others join over the internet. Four: a computer on this Wi-Fi
      const online = code.length === CODE_LENGTH, h = online ? null : await findHost()
      setHost(h)
      const u = online ? `${location.href.split(/[?#]/)[0]}#c=${code}` : `${shareBase(h)}?join=${code}`
      setUrl(u)
      setQr(await QRCode.toDataURL(u, { margin: 1, width: 320, color: { dark: '#0c0d0d', light: '#e9e6dc' } }))
    })()
  }, [code])
  if (!room || !l) return <Page title="Lobby" onBack={leaveLobby}><p className="note">Waiting for the host…</p></Page>
  const me = l.players.find((p) => p.id === room.sessionId), isHost = !!me?.host
  const waiting = l.players.filter((p) => !p.host && !p.ready && p.online).length
  const groups = l.teams ? [0, 1].map((t) => ({ t, name: BUILD_TEAM_NAMES[t as 0 | 1], list: l.players.filter((p) => p.team === t) })) : [{ t: -1, name: 'Players', list: l.players }]
  return (
    <Page title={isHost ? 'Your lobby' : 'Lobby'} wide onBack={leaveLobby} aside={<>
      {!isHost && <Button kind={me?.ready ? 'plain' : 'main'} onClick={() => room.ready(!me?.ready)}>{me?.ready ? 'Not ready' : 'Ready'}</Button>}
      {isHost && <Button kind="main" onClick={() => room.start()}>{waiting ? `Start without ${waiting} waiting` : 'Start match'}</Button>}
    </>}>
      <div className="lobby">
        <div className="lobby-people">
          {groups.map((g) => (
            <div key={g.t} className={`team t${g.t}`}>
              <h2>{g.name}{l.teams && me?.team !== g.t && <button type="button" className="link" onClick={() => room.team(g.t)}>Switch to this team</button>}</h2>
              {g.list.map((p) => <div key={p.id} className={`person${p.id === room.sessionId ? ' me' : ''}`}><b>{p.name}</b><span className="num">Lv {p.level}</span><span className={p.host || p.ready ? 'ok' : ''}>{!p.online ? 'Reconnecting' : p.host ? 'Host' : p.ready ? 'Ready' : 'Not ready'}</span>{isHost && !p.host && <Remove name={p.name} onRemove={() => room.remove(p.id)} />}</div>)}
              {!g.list.length && <p className="note">Nobody yet</p>}
            </div>
          ))}
          {l.settings.bots > 0 && <p className="note">Up to {l.settings.bots} bots fill the free places.</p>}
        </div>
        {code ? <div className="invite">
          {qr && (code.length === CODE_LENGTH || !alone(host)) && <img src={qr} alt={`QR code for ${url}`} width={160} height={160} />}
          <div><span>Match code</span><strong>{l.code}</strong>{code.length === CODE_LENGTH ? <><Share text={url} link label="Send link" />{room.phone && <button type="button" className="link" onClick={() => setInviting(true)}>Add without internet</button>}</> : <small>{alone(host) ? 'This computer is not connected to a network, so only this computer can join.' : url}</small>}</div>
        </div> : room.phone ? (
          <div className="invite phone-invite"><div><span>No internet: same Wi-Fi only</span><Button kind="main" onClick={() => setInviting(true)}>Add players</Button><small>Keep this phone’s screen on. If it leaves the page, the match stops for everyone.</small></div></div>
        ) : null}
        <MatchForm online web={!!room.phone} value={l.settings} locked={!isHost} max={host?.maxPlayers ?? 8} onChange={(s) => room.configure(s)} />
      </div>
      {inviting && room.phone && <Invite host={room.phone} onClose={() => setInviting(false)} />}
    </Page>
  )
}
