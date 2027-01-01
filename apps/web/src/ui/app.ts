import { DEFAULT_SETTINGS, type LobbyEntry, type MatchResult, type MatchSettings, initPhysics } from '@lowcam/shared'
import { audio } from '../audio/AudioEngine'
import { Store } from '../core/store'
import { answerInvite, joinWithCode, lastSeat, PhoneHost, type Joining } from '../networking/phone'
import { allowGyro } from '../input/gyro'
import type { OpenMatch } from '../networking/directory'
import { LocalSession, NetRoom, type Session } from '../networking/session'
import { applyResult, type Reward } from '../settings/progress'
import { isTouch, levelOf, profile, settings } from '../settings/settings'

export type Screen = 'home' | 'play' | 'multiplayer' | 'lobby' | 'loadout' | 'settings' | 'profile' | 'stats' | 'credits' | 'game'
interface AppState {
  screen: Screen; busy: string; error: string; session: Session | null; room: NetRoom | null; run: number; joinCode: string
  /** The match with `joinCode` is the one this device just dropped out of. */
  rejoin: boolean
  /** An invitation from a phone that hosts, and the reply to show it. */
  invite: string; reply: string
  outcome: { result: MatchResult; nid: number; reward: Reward | null } | null
  setup: MatchSettings
  /** The range opens with the guide. */
  guide: boolean
}
export const app = new Store<AppState>({
  screen: 'home', busy: '', error: '', session: null, room: null, run: 0, joinCode: new URLSearchParams(location.search).get('join')?.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) ?? '',
  rejoin: false, invite: '', reply: '', outcome: null, setup: { ...DEFAULT_SETTINGS, bots: 7 }, guide: false,
})
if (app.value.joinCode) app.value.screen = 'multiplayer'
/** A link with a match code: #c=ABC234. */
const readCode = () => {
  const m = /[#&]c=([A-Za-z0-9]{6})(?![A-Za-z0-9])/.exec(location.hash)
  if (!m) return
  history.replaceState(null, '', location.pathname + location.search + location.hash.replace(/&?c=[A-Za-z0-9]+/, '').replace(/^#&?$/, ''))
  if (app.value.session || app.value.room) return
  app.set({ joinCode: m[1]!.toUpperCase(), rejoin: false, invite: '', error: '', screen: 'multiplayer' })
}
/** Invitations travel behind the # of the address, so they never reach the web server. */
const readInvite = () => {
  const m = /[#&]j=([\w-]+)/.exec(location.hash)
  if (!m) return
  history.replaceState(null, '', location.pathname + location.search + location.hash.replace(/&?j=[\w-]+/, '').replace(/^#$/, ''))
  if (app.value.session || app.value.room) return
  app.set({ invite: m[1]!, reply: '', error: '', screen: 'multiplayer' })
}
const readLink = () => { readCode(); readInvite() }
readLink()
window.addEventListener('hashchange', readLink)
// The page was closed or reloaded in the middle of a match: one tap brings the player back
void lastSeat().then((code) => { if (code && app.value.screen === 'home') app.set({ joinCode: code, rejoin: true, screen: 'multiplayer' }) })

export const go = (screen: Screen) => { audio.ui('ui_click', 0.5); app.set({ screen, error: '' }) }
const fail = (e: unknown) => app.set({ busy: '', error: e instanceof Error ? e.message : 'Something went wrong.' })

/** Phones: hide the browser bars and hold the picture sideways where that is allowed. */
export const goFullscreen = async () => {
  // iPhones only ask for the motion sensors after a tap, and every time the game is opened
  if (settings.value.touch.gyro !== 'off') void allowGyro()
  if (!isTouch || document.fullscreenElement) return
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape')
  } catch { /* Safari on iPhone has neither */ }
}
const launch = (session: Session) => { app.set({ screen: 'game', session, busy: '', error: '', outcome: null, run: app.value.run + 1 }) }

export const startLocal = async (s: MatchSettings) => {
  audio.unlock()
  void goFullscreen()
  app.set({ busy: 'Setting up', error: '' })
  try {
    await initPhysics()
    const p = profile.value
    launch(await LocalSession.start(s, p.name, p.loadout, levelOf(p.xp)))
  } catch (e) { console.error(e); fail(e) }
}
export const startTraining = (guide = false) => { app.set({ guide }); return startLocal({ ...DEFAULT_SETTINGS, mode: 'training', map: 'range', bots: 0, maxPlayers: 2 }) }

const enter = (room: NetRoom) => {
  room.onStart = () => launch(room)
  room.onEnded = () => { if (app.value.room === room) app.set({ screen: 'lobby', session: null, outcome: null }) }
  room.onGone = (why) => { if (app.value.room === room) app.set({ screen: 'multiplayer', session: null, room: null, outcome: null, busy: '', error: why }) }
  app.set({ room, busy: '', error: '', screen: 'lobby', joinCode: '', rejoin: false, invite: '', reply: '' })
  if (location.search) history.replaceState(null, '', location.pathname + location.hash)
  if (room.nid) launch(room)
}
const net = async (what: string, open: (name: string, level: number) => Promise<NetRoom>) => {
  audio.unlock()
  void goFullscreen()
  app.set({ busy: what, error: '' })
  try { const p = profile.value; enter(await open(p.name, levelOf(p.xp))) } catch (e) { fail(e) }
}
export const hostMatch = (s: MatchSettings) => net('Opening the match', (n, l) => NetRoom.create(n, profile.value.loadout, l, s))
export const joinMatch = (e: LobbyEntry) => net('Joining', (n, l) => NetRoom.join(e.roomId, n, profile.value.loadout, l))
export const joinByCode = (c: string) => net('Joining', (n, l) => NetRoom.joinCode(c, n, profile.value.loadout, l))

export const hostOnPhone = (s: MatchSettings) => net('Opening the match', (name, level) => PhoneHost.create(s, { name, loadout: profile.value.loadout, level }))
export const joinOnline = (code: string) => net('Connecting to the host', (name, level) => joinWithCode(code, { name, loadout: profile.value.loadout, level }))
/** Takes the first match that lets this device in. Some networks cannot reach each other, so a few are tried. */
export const quickMatch = (list: readonly OpenMatch[]) => net('Finding a match', async (name, level) => {
  let last: unknown = new Error('No public match has a free place right now.')
  for (const m of list.filter((x) => x.players < x.max).slice(0, 3)) {
    try { return await joinWithCode(m.code, { name, loadout: profile.value.loadout, level }) } catch (e) { last = e }
  }
  throw last
})
let joining: Joining | null = null
export const joinInvite = async (text: string) => {
  audio.unlock()
  app.set({ busy: 'Preparing the reply', error: '' })
  let mine: Joining | null = null
  try {
    joining?.cancel()
    const p = profile.value
    mine = joining = await answerInvite(text, { name: p.name, loadout: p.loadout, level: levelOf(p.xp) })
    app.set({ busy: '', invite: '', reply: mine.reply })
    const room = await mine.room
    if (joining !== mine) { room.leave(); return }
    joining = null
    enter(room)
  } catch (e) { if (joining === mine) { joining = null; app.set({ reply: '', invite: '' }); fail(e) } }
}
export const cancelJoin = () => { joining?.cancel(); joining = null; app.set({ invite: '', reply: '', busy: '', error: '', screen: 'home' }) }

// A phone that hosts or plays must not switch its screen off
let lock: WakeLockSentinel | null = null
const holdScreen = async () => {
  const want = !!(app.value.session || app.value.room || app.value.reply) && !document.hidden
  if (!want) { void lock?.release().catch(() => {}); lock = null; return }
  if (lock && !lock.released) return
  try { lock = await navigator.wakeLock?.request('screen') ?? null } catch { lock = null }
}
app.subscribe(() => void holdScreen())
document.addEventListener('visibilitychange', () => void holdScreen())

export const onResult = (result: MatchResult, nid: number) => app.set({ outcome: { result, nid, reward: applyResult(result, nid) } })
/** Leaves the running match, and the lobby with it when playing online. */
export const leaveMatch = () => {
  const { session, room } = app.value
  session?.leave()
  app.set({ session: null, room: null, outcome: null, screen: room ? 'multiplayer' : 'home' })
}
export const leaveLobby = () => { app.value.room?.leave(); app.set({ room: null, session: null, screen: 'multiplayer' }) }
export const rematch = () => { const s = app.value.session; if (!s || s.kind !== 'local') return; s.leave(); void startLocal(s.settings) }
export const crash = (msg: string) => { const { session } = app.value; session?.leave(); app.set({ session: null, room: null, outcome: null, screen: 'home', error: msg }) }
