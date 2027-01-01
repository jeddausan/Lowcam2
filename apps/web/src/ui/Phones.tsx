import { useCallback, useEffect, useRef, useState } from 'react'
import QRCode from 'qrcode'
import { audio } from '../audio/AudioEngine'
import { useStore } from '../core/store'
import { MAP_INFO, MODE_INFO } from '@lowcam/shared'
import { browse, type OpenMatch } from '../networking/directory'
import { removedFrom } from '../networking/phone'
import type { PhoneHost } from '../networking/phone'
import { decodeSignal } from '../networking/signal'
import { cleanCode, isCode } from '../networking/rendezvous'
import { app, cancelJoin, hostOnPhone, joinInvite, joinOnline, quickMatch } from './app'
import { isTouch } from '../settings/settings'
import { Button, Page } from './controls'
import { NameField } from './Multiplayer'
import { MatchForm } from './Setup'

const PHONE_LIMIT = 8
const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.')

const Code = ({ text, label }: { text: string; label: string }) => {
  const [src, setSrc] = useState('')
  useEffect(() => { let on = true; void QRCode.toDataURL(text, { margin: 2, width: 640, errorCorrectionLevel: 'L', color: { dark: '#0c0d0d', light: '#ffffff' } }).then((u) => { if (on) setSrc(u) }); return () => { on = false } }, [text])
  return src ? <img className="code-img" src={src} alt={label} data-code={text} /> : <div className="code-img" />
}

type Camera = 'asking' | 'on' | 'off'
/** Camera picture that reports every code it reads. `onReady` tells whether the camera may be used. */
const Scanner = ({ onCode, onReady }: { onCode: (t: string) => void; onReady?: (on: boolean) => void }) => {
  const video = useRef<HTMLVideoElement>(null)
  const [cam, setCam] = useState<Camera>('asking')
  const cb = useRef({ onCode, onReady })
  useEffect(() => { cb.current = { onCode, onReady } })
  useEffect(() => {
    let stop = false, stream: MediaStream | null = null, timer = 0, seen = '', seenAt = 0
    const run = async () => {
      try {
        if (!navigator.mediaDevices) throw new Error('no camera')
        const [s, { default: jsQR }] = await Promise.all([navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false }), import('jsqr')])
        stream = s
        if (stop) { s.getTracks().forEach((t) => t.stop()); return }
        const v = video.current!, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!
        v.srcObject = s
        await v.play()
        setCam('on')
        cb.current.onReady?.(true)
        const look = () => {
          if (stop) return
          if (v.videoWidth) {
            const k = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight))
            c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k)
            g.drawImage(v, 0, 0, c.width, c.height)
            const r = jsQR(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' })
            if (r?.data && (r.data !== seen || performance.now() - seenAt > 3000)) { seen = r.data; seenAt = performance.now(); cb.current.onCode(r.data) }
          }
          timer = window.setTimeout(look, 160)
        }
        look()
      } catch { if (!stop) { setCam('off'); cb.current.onReady?.(false) } }
    }
    void run()
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()) }
  }, [])
  return <div className={`scanner ${cam}`}><video ref={video} muted playsInline />{cam !== 'on' && <p>{cam === 'asking' ? 'Allow the camera to scan the other phone.' : 'The camera is not available. Allow it in the browser settings, or paste the code below.'}</p>}</div>
}

const Paste = ({ label, onText }: { label: string; onText: (t: string) => void }) => {
  const [v, set] = useState('')
  return <form className="paste" onSubmit={(e) => { e.preventDefault(); if (v.trim()) { onText(v); set('') } }}><label className="field"><span>{label}</span><input value={v} spellCheck={false} autoComplete="off" autoCapitalize="off" onChange={(e) => set(e.target.value)} /></label><button type="submit" className="btn plain" disabled={!v.trim()}>Use</button></form>
}
export const Share = ({ text, link, label = 'Send as text' }: { text: string; link?: boolean; label?: string }) => {
  const [done, setDone] = useState(false)
  const share = async () => {
    try {
      if (navigator.share) await navigator.share(link ? { title: 'LOWCAM', url: text } : { text })
      else { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1500) }
    } catch { /* closed without sharing */ }
  }
  return <Button onClick={() => void share()}>{done ? 'Copied' : label}</Button>
}

/** Shown on the hosting phone: its code on the left, its camera on the right. */
export const Invite = ({ host, onClose }: { host: PhoneHost; onClose: () => void }) => {
  const names = useStore(host.joined, (j) => j.names)
  const [code, setCode] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const make = useCallback(() => { setCode(''); host.invite().then((c) => { setCode(c); setBusy(false) }, (e: unknown) => { setBusy(false); setError(message(e)) }) }, [host])
  // The next person gets a new code as soon as somebody is in
  const count = names.length, first = useRef(count), ready = useRef(false)
  useEffect(() => { if (count > first.current && ready.current) { audio.ui('ui_click', 0.6); setError(''); make() } }, [count, make])
  const accept = (t: string) => {
    const s = decodeSignal(t)
    if (s?.kind !== 'answer') { setError('That is not a reply code. Scan the code on the other phone.'); return }
    setError('')
    setBusy(true)
    host.accept(t).then(() => { setTimeout(() => setBusy((b) => { if (b) setError('Still no connection. Check that both phones are on the same Wi-Fi.'); return false }), 12000) }, (e: unknown) => { setBusy(false); setError(message(e)) })
  }
  const url = code && `${location.href.split(/[?#]/)[0]}#j=${code}`
  return (
    <div className="overlay sheet pair" role="dialog" aria-label="Add players">
      <header><button type="button" className="back" onClick={onClose}>Back</button><h1>Add players</h1><p className="note" role="status">{error || (busy ? 'Connecting…' : names.length > first.current ? `${names.at(-1)} is in. Next one can scan.` : '')}</p><Button kind="main" onClick={onClose}>Done</Button></header>
      <div className="page-body pair-body">
        <section><h2>1. They scan this</h2>{url ? <Code text={url} label="Invitation code" /> : <div className="code-img" />}{url && <Share text={url} link />}</section>
        {/* The camera is asked for first: with it allowed, the browser also tells the phone's real network address, which connects more reliably */}
        <section><h2>2. Point this phone at their reply</h2><Scanner onCode={accept} onReady={() => { ready.current = true; make() }} /><Paste label="Or paste the reply" onText={accept} /></section>
      </div>
    </div>
  )
}

/** Shown on a phone that joins, after it has read an invitation. */
const Reply = ({ reply }: { reply: string }) => (
  <Page title="Show this to the host" onBack={cancelJoin}>
    <div className="reply"><Code text={reply} label="Reply code" /><div><p>Hold this screen in front of the host’s camera. The match opens by itself.</p><p className="note">Stay on this page, and keep both phones on the same Wi-Fi.</p><Share text={reply} /></div></div>
  </Page>
)

/** Public matches, without a code. */
const QuickMatch = ({ onBack, onHost }: { onBack: () => void; onHost: () => void }) => {
  const [list, setList] = useState<OpenMatch[] | null>(null), [bad, setBad] = useState(''), [waited, setWaited] = useState(false)
  useEffect(() => {
    const stop = browse((l) => { const out = removedFrom(); setBad(''); setList(l.filter((m) => !out.includes(m.code))) }, (e) => setBad(e.message)), t = setTimeout(() => setWaited(true), 3000)
    return () => { stop(); clearTimeout(t) }
  }, [])
  const free = list?.some((m) => m.players < m.max)
  return (
    <Page title="Quick match" onBack={onBack} aside={<Button kind="main" disabled={!free} onClick={() => void quickMatch(list!)}>Play now</Button>}>
      <div className="mp-list quick">
        {list?.map((m) => (
          <button type="button" key={m.code} className="match" disabled={m.players >= m.max} onClick={() => void joinOnline(m.code)}>
            <b>{MAP_INFO[m.map].name}</b><span>{MODE_INFO[m.mode].name}</span><span>{m.host}, {m.playing ? 'playing' : 'in the lobby'}</span><span className="num">{m.players >= m.max ? 'Full' : `${m.players}/${m.max}`}</span>
          </button>
        ))}
        {!list?.length && <p className="note" role="status">{bad || (waited && list ? 'No public matches right now. Host one and others will find it here.' : 'Looking for public matches…')}</p>}
        <div className="phone-choice"><Button onClick={onHost}>Host a public match</Button></div>
        <p className="note">You play with people you may not know. Players in a match can see each other’s internet address.</p>
      </div>
    </Page>
  )
}

/** Multiplayer without a computer. */
export const PhoneMultiplayer = () => {
  const invite = useStore(app, (a) => a.invite), reply = useStore(app, (a) => a.reply), setup = useStore(app, (a) => a.setup)
  const [view, setView] = useState<'start' | 'create' | 'scan' | 'quick'>('start')
  const link = useStore(app, (a) => a.joinCode), rejoin = useStore(app, (a) => a.rejoin)
  const [code, setCode] = useState(link), [bad, setBad] = useState('')
  useEffect(() => { if (link) { setCode(link); setView('start') } }, [link])
  if (reply) return <Reply reply={reply} />
  if (invite) return <Page title="Join a match" onBack={cancelJoin} aside={<Button kind="main" onClick={() => void joinInvite(invite)}>Join</Button>}><div className="prose"><NameField /><p>You were invited to a match on this Wi-Fi. After you press Join, a reply code appears for the host to scan.</p></div></Page>
  if (view === 'create') return <Page title="New match" wide onBack={() => setView('start')} aside={<Button kind="main" onClick={() => void hostOnPhone({ ...setup, maxPlayers: Math.min(setup.maxPlayers, PHONE_LIMIT) })}>Open lobby</Button>}><MatchForm online web value={{ ...setup, maxPlayers: Math.min(setup.maxPlayers, PHONE_LIMIT) }} max={PHONE_LIMIT} onChange={(s) => app.set({ setup: s })} /></Page>
  // Private unless the player says otherwise, whatever the last match was
  const host = (open: boolean) => { app.set({ setup: { ...setup, open }, error: '' }); setView('create') }
  const home = () => { app.set({ error: '' }); setView('start') }
  if (view === 'quick') return <QuickMatch onBack={home} onHost={() => host(true)} />
  if (view === 'scan') {
    const read = (t: string) => { if (decodeSignal(t)?.kind === 'offer') void joinInvite(t); else setBad('That is not a LOWCAM invitation.') }
    return <Page title="Scan the host’s code" onBack={() => setView('start')}><div className="scan-page"><Scanner onCode={read} /><div>{bad && <p role="alert">{bad}</p>}<Paste label="Or paste the invitation" onText={read} /></div></div></Page>
  }
  return (
    <Page title="Multiplayer">
      <div className="phones">
        <NameField />
        <form className="join-code" onSubmit={(e) => { e.preventDefault(); if (isCode(code)) void joinOnline(code) }}>
          <label className="field"><span>Match code</span><input className="code" value={code} placeholder="ABC234" autoComplete="off" autoCapitalize="characters" spellCheck={false} onChange={(e) => setCode(cleanCode(e.target.value))} /></label>
          <button type="submit" className="btn main" disabled={!isCode(code)}>{rejoin && code === link ? 'Rejoin' : 'Join'}</button>
        </form>
        <p className="note">{rejoin && code === link ? 'You dropped out of this match. Your place and score are kept for two minutes.' : 'Works from any Wi-Fi or mobile data.'}</p>
        <div className="phone-choice"><Button kind={link ? 'plain' : 'main'} onClick={() => { app.set({ error: '' }); setView('quick') }}>Quick match</Button><Button onClick={() => host(false)}>{isTouch ? 'Host on this phone' : 'Host in this browser'}</Button><Button onClick={() => { setBad(''); setView('scan') }}>Join without internet</Button></div>
        <p className="note">The hosting device runs the match, so use the fastest one with the best connection and keep its screen on.</p>
      </div>
    </Page>
  )
}
