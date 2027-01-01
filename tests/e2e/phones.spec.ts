import type { BrowserContext, Page, WebSocketRoute } from '@playwright/test'
import { expect, hud, lowQuality, open, playing, test, watch } from './kit'

/** Replaces the camera by a picture that the test chooses, so that the real scanner reads the real QR code. */
const fakeCamera = (page: Page) => page.addInitScript(() => {
  const c = document.createElement('canvas'); c.width = 960; c.height = 640
  const g = c.getContext('2d')!, img = new Image()
  setInterval(() => { g.fillStyle = '#777'; g.fillRect(0, 0, 960, 640); if (img.src) g.drawImage(img, 230, 70, 500, 500) }, 100)
  Object.assign(window, { showCamera: (src: string) => { img.src = src } })
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => Promise.resolve(c.captureStream(10)) } })
})

/** Stands in for the online meeting place, so that the tests need no internet. */
const meetingPlace = (drop: (note: Record<string, unknown>) => boolean = () => false) => {
  const rooms = new Map<string, Set<WebSocketRoute>>()
  return (context: BrowserContext) => context.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => {
    ws.onMessage((raw) => {
      const m = JSON.parse(String(raw)) as { topic: string; event: string; ref: string; payload: unknown }, all = rooms.get(m.topic) ?? new Set()
      rooms.set(m.topic, all)
      if (m.event === 'phx_join') { all.add(ws); ws.send(JSON.stringify({ topic: m.topic, event: 'phx_reply', ref: m.ref, payload: { status: 'ok', response: {} } })) }
      if (m.event === 'broadcast' && !drop((m.payload as { payload: Record<string, unknown> }).payload)) for (const o of all) if (o !== ws) o.send(JSON.stringify({ topic: m.topic, event: 'broadcast', ref: null, payload: m.payload }))
    })
  })
}
const noInternet = (context: BrowserContext) => context.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => ws.close())

test('others join from anywhere with the match code', async ({ page, context, browser }) => {
  const meet = meetingPlace(), other = await browser.newContext({ viewport: { width: 740, height: 360 }, hasTouch: true })
  await meet(context); await meet(other)
  const [byCode, byLink] = [await other.newPage(), await other.newPage()], errors = [...[byCode, byLink].map(watch)]
  await Promise.all([page, byCode].map((p) => open(p).then(() => lowQuality(p))))
  await page.getByRole('button', { name: 'Multiplayer' }).click()
  await page.getByRole('button', { name: /^Host/ }).click()
  await page.getByRole('radio', { name: /Underground/ }).click()
  for (const less = page.getByRole('button', { name: 'Bots: less' }); await less.isEnabled();) await less.click()
  await page.getByRole('button', { name: 'Open lobby' }).click()
  const code = (await page.locator('.invite strong').textContent())!
  expect(code).toMatch(/^[A-Z2-9]{6}$/)

  await expect(page.locator('.invite img')).toBeVisible()
  // One types the code in lower case, the other opens the link
  await byCode.getByRole('button', { name: 'Multiplayer' }).click()
  await byCode.getByLabel('Match code').fill(code.toLowerCase())
  await byCode.getByRole('button', { name: 'Join', exact: true }).click()
  await byLink.goto(`${new URL(page.url()).origin}/#debug&c=${code}`)
  await expect(byLink.getByLabel('Match code')).toHaveValue(code)
  await byLink.getByRole('button', { name: 'Join', exact: true }).click()
  await expect(page.locator('.person')).toHaveCount(3, { timeout: 25_000 })
  await byLink.close()

  await page.getByRole('button', { name: /^Start/ }).click()
  await Promise.all([playing(page), playing(byCode)])
  const at = () => byCode.evaluate(() => { const p = window.lowcam.game.pred; return [p.x, p.z] as const })
  const [x, z] = await at()
  await byCode.keyboard.down('KeyW')
  await expect.poll(async () => { const [a, b] = await at(); return Math.hypot(a - x, b - z) }, { timeout: 15_000 }).toBeGreaterThan(0.5)
  expect(errors.flat()).toEqual([])
})

test('a public match is found and joined without a code', async ({ page, context, browser }) => {
  const meet = meetingPlace(), other = await browser.newContext({ viewport: { width: 740, height: 360 }, hasTouch: true })
  await meet(context); await meet(other)
  const guest = await other.newPage(), errors = watch(guest)
  await Promise.all([page, guest].map((p) => open(p).then(() => lowQuality(p))))
  await guest.getByRole('button', { name: 'Multiplayer' }).click()
  await guest.getByRole('button', { name: 'Quick match' }).click()
  await expect(guest.getByText('No public matches right now.')).toBeVisible()
  await expect(guest.getByRole('button', { name: 'Play now' })).toBeDisabled()

  // A normal match stays private: nobody sees it
  await page.getByRole('button', { name: 'Multiplayer' }).click()
  await page.getByRole('button', { name: /^Host/ }).click()
  await expect(page.getByRole('switch', { name: 'Public match' })).toHaveAttribute('aria-checked', 'false')
  await page.getByRole('radio', { name: /Underground/ }).click()
  await page.getByRole('button', { name: 'Open lobby' }).click()
  await expect(page.locator('.invite strong')).toBeVisible()
  await guest.waitForTimeout(3000)
  await expect(guest.locator('.match')).toHaveCount(0)

  // Made public in the lobby it appears, made private it goes, and it follows the settings
  const pub = page.getByRole('switch', { name: 'Public match' })
  await pub.click()
  await expect(guest.locator('.match', { hasText: 'Underground' })).toHaveText(/in the lobby1\/8/, { timeout: 10_000 })
  await pub.click()
  await expect(guest.locator('.match')).toHaveCount(0, { timeout: 10_000 })
  await pub.click()
  for (const less = page.getByRole('button', { name: 'Players: less' }); await less.isEnabled();) await less.click()
  await expect(guest.locator('.match')).toHaveText(/1\/2/, { timeout: 10_000 })

  await guest.getByRole('button', { name: 'Play now' }).click()
  await expect(page.locator('.person')).toHaveCount(2, { timeout: 25_000 })
  const late = await other.newPage()
  await open(late)
  await late.getByRole('button', { name: 'Multiplayer' }).click()
  await late.getByRole('button', { name: 'Quick match' }).click()
  await expect(late.locator('.match')).toHaveText(/Full/, { timeout: 10_000 })
  await expect(late.getByRole('button', { name: 'Play now' })).toBeDisabled()

  await page.getByRole('button', { name: /^Start/ }).click()
  await Promise.all([playing(page), playing(guest)])
  await expect(late.locator('.match')).toHaveText(/playing/, { timeout: 15_000 })
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Leave match' }).click()
  await expect(late.locator('.match')).toHaveCount(0, { timeout: 10_000 })
  expect(errors).toEqual([])
})

test('the host removes a player, who cannot come back', async ({ page, context, browser }) => {
  const meet = meetingPlace(), other = await browser.newContext({ viewport: { width: 740, height: 360 }, hasTouch: true })
  await meet(context); await meet(other)
  const guest = await other.newPage(), errors = watch(guest)
  await Promise.all([page, guest].map((p) => open(p).then(() => lowQuality(p))))
  await page.getByRole('button', { name: 'Multiplayer' }).click()
  await page.getByRole('button', { name: /^Host/ }).click()
  await page.getByRole('button', { name: 'Open lobby' }).click()
  const code = (await page.locator('.invite strong').textContent())!
  await guest.getByRole('button', { name: 'Multiplayer' }).click()
  const join = async () => { await guest.getByLabel('Match code').fill(code); await guest.getByRole('button', { name: 'Join', exact: true }).click() }
  await join()
  await expect(page.locator('.person')).toHaveCount(2, { timeout: 25_000 })
  await expect(guest.locator('.remove')).toHaveCount(0)
  await page.getByRole('button', { name: /^Start/ }).click()
  await Promise.all([playing(page), playing(guest)])
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Players', exact: true }).click()
  await page.locator('.remove').click()
  await page.getByRole('button', { name: /^Really remove/ }).click()
  await expect(page.getByText('Nobody else is connected.')).toBeVisible()
  await expect(guest.getByText('The host removed you from the match.')).toBeVisible({ timeout: 10_000 })
  await guest.getByRole('button', { name: 'Back' }).click()
  await guest.getByRole('button', { name: 'Multiplayer' }).click()
  await expect(guest.getByText('The host removed you from the match.')).toHaveCount(0)
  await join()
  await expect(guest.getByText('The host removed you from the match.')).toBeVisible()
  await guest.waitForTimeout(1500)
  await expect.poll(() => page.evaluate(() => window.lowcam.hud.value.roster.filter((r) => !r[3]).length)).toBe(1)
  expect(errors).toEqual([])
})

test('joining starts over by itself when the first connection leads nowhere', async ({ page, context, browser }) => {
  // The first guest id is never answered back to the host, as if the two networks had missed each other
  const guests: unknown[] = [], meet = meetingPlace((n) => { if (n.t === 'hi' && !guests.includes(n.from)) guests.push(n.from); return n.t === 'answer' && n.from === guests[0] })
  const other = await browser.newContext({ viewport: { width: 740, height: 360 }, hasTouch: true })
  await meet(context); await meet(other)
  const guest = await other.newPage(), errors = watch(guest)
  await Promise.all([page, guest].map((p) => open(p)))
  await page.getByRole('button', { name: 'Multiplayer' }).click()
  await page.getByRole('button', { name: /^Host/ }).click()
  await page.getByRole('button', { name: 'Open lobby' }).click()
  const code = (await page.locator('.invite strong').textContent())!
  await guest.getByRole('button', { name: 'Multiplayer' }).click()
  await guest.getByLabel('Match code').fill(code)
  await guest.getByRole('button', { name: 'Join', exact: true }).click()
  await expect(page.locator('.person')).toHaveCount(2, { timeout: 30_000 })
  expect(guests).toHaveLength(2)
  expect(errors).toEqual([])
})

test('a dropped player comes back into the same match', async ({ page, context, browser }) => {
  const meet = meetingPlace(), other = await browser.newContext({ viewport: { width: 740, height: 360 }, hasTouch: true })
  await meet(context); await meet(other)
  const guest = await other.newPage(), errors = watch(guest)
  await Promise.all([page, guest].map((p) => open(p).then(() => lowQuality(p))))
  await page.getByRole('button', { name: 'Multiplayer' }).click()
  await page.getByRole('button', { name: /^Host/ }).click()
  await page.getByRole('radio', { name: /Underground/ }).click()
  for (const less = page.getByRole('button', { name: 'Bots: less' }); await less.isEnabled();) await less.click()
  await page.getByRole('button', { name: 'Open lobby' }).click()
  const code = (await page.locator('.invite strong').textContent())!
  await guest.getByRole('button', { name: 'Multiplayer' }).click()
  await guest.getByLabel('Match code').fill(code)
  await guest.getByRole('button', { name: 'Join', exact: true }).click()
  await expect(page.locator('.person')).toHaveCount(2, { timeout: 25_000 })
  await page.getByRole('button', { name: /^Start/ }).click()
  await Promise.all([playing(page), playing(guest)])
  interface Inside { phone: { live: Map<string, { pc: RTCPeerConnection }>; lobby: { match: { players: Map<number, { kills: number; bot: unknown; connected: boolean }> } } } }
  const nid = await hud(guest, 'nid')
  await page.evaluate((n) => { (window.lowcam.session as unknown as Inside).phone.lobby.match.players.get(n)!.kills = 7 }, nid)
  const humans = () => page.evaluate(() => [...(window.lowcam.session as unknown as Inside).phone.lobby.match.players.values()].filter((p) => p.connected).map((p) => p.kills).sort())

  // The connection breaks: the game goes on by itself, in the same page and seat
  // It takes about a second, too short to rely on seeing the message, so the connection itself keeps a record
  await guest.evaluate(() => {
    const w = window as unknown as { states: string[] }, link = (window.lowcam.session as unknown as { room: { onState: (s: string, why?: string) => void } }).room, was = link.onState
    w.states = []
    link.onState = (s, why) => { if (w.states.at(-1) !== s) w.states.push(s); was(s, why) }
  })
  await page.evaluate(() => { for (const c of (window.lowcam.session as unknown as Inside).phone.live.values()) c.pc.close() })
  await expect.poll(() => guest.evaluate(() => (window as unknown as { states?: string[] }).states), { timeout: 30_000 }).toEqual(['reconnecting', 'ok'])
  await playing(guest)
  await expect(guest.getByText('Connection dropped. Reconnecting…')).toBeHidden()
  expect([await hud(guest, 'nid'), await humans()]).toEqual([nid, [0, 7]])

  // The page is reloaded: one tap leads back to the same seat
  await guest.goto('about:blank')
  await expect.poll(humans, { timeout: 15_000 }).toEqual([0])
  await guest.goto(`${new URL(page.url()).origin}/#debug`)
  await guest.getByRole('button', { name: 'Rejoin' }).click()
  await playing(guest)
  expect([await hud(guest, 'nid'), await humans()]).toEqual([nid, [0, 7]])

  // Leaving on purpose gives the seat up at once
  await guest.getByRole('button', { name: 'Menu' }).click()
  await guest.getByRole('button', { name: 'Leave match' }).click()
  await expect.poll(() => page.evaluate(() => (window.lowcam.session as unknown as Inside).phone.lobby.match.players.size), { timeout: 10_000 }).toBe(1)
  await guest.reload()
  await expect(guest.getByRole('button', { name: 'Training' })).toBeVisible()
  expect(errors).toEqual([])
})

test('a wrong code and a missing internet connection are explained', async ({ page, context }) => {
  await meetingPlace()(context)
  await open(page)
  await page.getByRole('button', { name: 'Multiplayer' }).click()
  await expect(page.getByRole('button', { name: 'Join', exact: true })).toBeDisabled()
  await page.getByLabel('Match code').fill('ABC234')
  await page.getByRole('button', { name: 'Join', exact: true }).click()
  await expect(page.getByText('No match with that code.')).toBeVisible({ timeout: 20_000 })
  await noInternet(context)
  await page.getByRole('button', { name: 'Join', exact: true }).click()
  await expect(page.getByText('The internet connection is not working.')).toBeVisible()
})

test('two phones play without a computer or internet', async ({ page, context, browser }) => {
  const other = await browser.newContext({ viewport: { width: 740, height: 360 }, hasTouch: true }), guest = await other.newPage()
  await noInternet(context); await noInternet(other)
  const errors = watch(guest)
  await fakeCamera(page)
  await Promise.all([page, guest].map((p) => open(p).then(() => lowQuality(p))))

  await page.getByRole('button', { name: 'Multiplayer' }).click()
  await page.getByRole('button', { name: /^Host/ }).click()
  await page.getByRole('radio', { name: /Underground/ }).click()
  for (const less = page.getByRole('button', { name: 'Bots: less' }); await less.isEnabled();) await less.click()
  await page.getByRole('button', { name: 'Open lobby' }).click()
  await page.getByRole('button', { name: 'Add players' }).click()
  const link = (await page.getByAltText('Invitation code').getAttribute('data-code'))!

  // The guest's camera app opens the link; the page is already open here, which must work as well
  await guest.goto(link.replace('#', '#debug&'))
  await guest.getByRole('button', { name: 'Join', exact: true }).click()
  const reply = (await guest.getByAltText('Reply code').getAttribute('src'))!
  await page.evaluate((src) => (window as unknown as { showCamera(s: string): void }).showCamera(src), reply)
  await expect(guest.locator('.person')).toHaveCount(2, { timeout: 20_000 })
  await expect(page.locator('.pair header .note')).toContainText('is in')
  // The next person gets a different code
  await expect(page.getByAltText('Invitation code')).not.toHaveAttribute('data-code', link)
  await page.getByRole('button', { name: 'Done' }).click()

  await guest.getByRole('button', { name: 'Ready', exact: true }).click()
  await expect(page.locator('.person', { hasText: 'Ready' })).toHaveCount(1)
  await page.getByRole('button', { name: 'Start match' }).click()
  await Promise.all([playing(page), playing(guest)])
  expect((await hud(guest, 'roster')).length).toBe(2)

  const at = () => guest.evaluate(() => { const p = window.lowcam.game.pred; return [p.x, p.z] as const })
  const [x, z] = await at()
  await guest.keyboard.down('KeyW')
  await expect.poll(async () => { const [a, b] = await at(); return Math.hypot(a - x, b - z) }, { timeout: 15_000 }).toBeGreaterThan(0.5)
  await guest.keyboard.up('KeyW')

  // The host closes: the guest is told and gets back to the menu
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Leave match' }).click()
  await expect(guest.getByText('The host closed the match.')).toBeVisible()
  expect(errors).toEqual([])
})

test('starts without internet after the first visit', async ({ page, context }) => {
  await open(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await context.setOffline(true)
  await page.reload()
  await page.getByRole('button', { name: 'Training' }).click()
  await page.locator('.hud').waitFor({ timeout: 40_000 })
})
