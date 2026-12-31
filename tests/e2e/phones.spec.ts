import type { Page } from '@playwright/test'
import { expect, hud, lowQuality, open, playing, test, watch } from './kit'

/** Replaces the camera by a picture that the test chooses, so that the real scanner reads the real QR code. */
const fakeCamera = (page: Page) => page.addInitScript(() => {
  const c = document.createElement('canvas'); c.width = 960; c.height = 640
  const g = c.getContext('2d')!, img = new Image()
  setInterval(() => { g.fillStyle = '#777'; g.fillRect(0, 0, 960, 640); if (img.src) g.drawImage(img, 230, 70, 500, 500) }, 100)
  Object.assign(window, { showCamera: (src: string) => { img.src = src } })
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: () => Promise.resolve(c.captureStream(10)) } })
})

test('two phones play without a computer', async ({ page, browser }) => {
  const guest = await (await browser.newContext({ viewport: { width: 740, height: 360 }, hasTouch: true })).newPage()
  const errors = watch(guest)
  await fakeCamera(page)
  await Promise.all([page, guest].map((p) => open(p).then(() => lowQuality(p))))

  await page.getByRole('button', { name: 'Multiplayer' }).click()
  await page.getByRole('button', { name: 'Host on this phone' }).click()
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
