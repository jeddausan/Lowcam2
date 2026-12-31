import { expect, hud, lowQuality, open, playing, test, watch } from './kit'

test('two browsers meet in a lobby and play the same match', async ({ page, browser }) => {
  const other = await (await browser.newContext({ viewport: { width: 640, height: 360 } })).newPage()
  const errors = watch(other)
  await Promise.all([open(page).then(() => lowQuality(page)), open(other).then(() => lowQuality(other))])
  await page.getByRole('button', { name: 'Multiplayer' }).click()
  await page.getByRole('button', { name: 'New match' }).click()
  await page.getByRole('radio', { name: /Underground/ }).click()
  await page.getByRole('button', { name: 'Bots: less' }).click({ clickCount: 1 })
  for (let i = 0; i < 12 && await page.getByRole('button', { name: 'Bots: less' }).isEnabled(); i++) await page.getByRole('button', { name: 'Bots: less' }).click()
  await page.getByRole('button', { name: 'Open lobby' }).click()
  await expect(page.locator('.invite img')).toBeVisible()
  await expect(page.locator('.invite small')).toContainText('http://192.168.7.7:2577/?join=')
  const code = (await page.locator('.invite strong').textContent())!

  // Joins through the invite link, exactly like scanning the QR code
  await other.goto(`/?join=${code}#debug`)
  await other.getByRole('button', { name: 'Join with code' }).click()
  await expect(other.locator('.person')).toHaveCount(2)
  await other.getByRole('button', { name: 'Ready', exact: true }).click()
  await expect(page.locator('.person', { hasText: 'Ready' })).toHaveCount(1)
  await page.getByRole('button', { name: 'Start match' }).click()
  await Promise.all([playing(page), playing(other)])
  expect((await hud(page, 'roster')).length).toBe(2)

  // A grenade at the own feet: the damage is dealt by the host and comes back over the network
  await other.evaluate(() => { window.lowcam.input.pitch = -1.45 })
  await other.keyboard.press('KeyG', { delay: 600 })
  await expect.poll(() => hud(other, 'nades'), { timeout: 10_000 }).toBe(0)
  await expect.poll(async () => await hud(other, 'hp') < 100 || !await hud(other, 'alive'), { timeout: 15_000 }).toBe(true)
  await playing(other)
  // Movement on one screen arrives on the host and is echoed back
  const at = () => other.evaluate(() => { const p = window.lowcam.game.pred; return [p.x, p.z] as const })
  const [x, z] = await at()
  await other.keyboard.down('KeyW')
  await other.waitForTimeout(2500)
  await other.keyboard.up('KeyW')
  await other.waitForTimeout(800)
  const [x2, z2] = await at()
  expect(Math.hypot(x2 - x, z2 - z)).toBeGreaterThan(0.5)
  expect((await hud(other, 'perf')).ping).toBeGreaterThan(0)

  await other.evaluate(() => { document.exitPointerLock(); window.lowcam.input.onLockLost?.() })
  await other.getByRole('button', { name: 'Leave match' }).click()
  await expect(other.getByRole('heading', { name: 'Multiplayer' })).toBeVisible()
  await expect.poll(async () => (await hud(page, 'roster')).length, { timeout: 10_000 }).toBe(1)
  expect(errors).toEqual([])
})
