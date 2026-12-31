import { expect, hud, open, playing, test } from './kit'

test('touch: stick, look, fire and layout editor', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Settings' }).tap()
  await page.getByRole('slider', { name: 'Resolution' }).fill('0.5')
  await page.getByRole('tab', { name: 'Touch' }).tap()
  await page.getByRole('button', { name: 'Move buttons' }).tap()
  await expect(page.locator('.touch-edit .tb')).toHaveCount(11)
  await page.getByRole('button', { name: 'Done' }).tap()
  await page.getByRole('button', { name: 'Back' }).tap()
  await page.getByRole('button', { name: 'Training' }).tap()
  await playing(page)
  await expect(page.locator('.touch .tb.fire')).toBeVisible()

  const { width, height } = page.viewportSize()!
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', pts: [number, number, number][]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([id, x, y]) => ({ id, x, y })) })
  // Two thumbs at once: walk backwards with the left, look with the right
  const z = await page.evaluate(() => window.lowcam.game.pred.z), yaw = await page.evaluate(() => window.lowcam.input.yaw)
  const l: [number, number, number] = [1, width * 0.18, height * 0.6], r: [number, number, number] = [2, width * 0.55, height * 0.45]
  await touch('touchStart', [l]); await touch('touchStart', [l, r])
  await touch('touchMove', [[1, l[1], l[2] + height * 0.12], [2, r[1] + 60, r[2]]])
  await expect.poll(() => page.evaluate(() => window.lowcam.game.pred.z), { timeout: 15_000 }).toBeGreaterThan(z + 0.4)
  expect(await page.evaluate(() => window.lowcam.input.yaw)).toBeLessThan(yaw - 0.1)
  await touch('touchEnd', [])
  await expect.poll(() => page.evaluate(() => window.lowcam.input.touch.mz)).toBe(0)

  const b = (await page.locator('.tb.fire').boundingBox())!
  await touch('touchStart', [[3, b.x + b.width / 2, b.y + b.height / 2]])
  await expect.poll(() => hud(page, 'mag'), { timeout: 15_000 }).toBeLessThan(30)
  await touch('touchEnd', [])
  await page.getByRole('button', { name: 'Menu' }).tap()
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible()
})

test('portrait asks to turn the phone', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 839 })
  await open(page)
  await expect(page.getByText('Turn your phone sideways')).toBeVisible()
})
