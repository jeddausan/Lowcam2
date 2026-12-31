import { expect, hud, lowQuality, open, playing, test } from './kit'

test('range: move, shoot a target, reload, switch, pause', async ({ page }) => {
  await open(page)
  await lowQuality(page)
  await page.getByRole('button', { name: 'Training' }).click()
  await playing(page)
  // Headless Chromium reports a jump to the page corner before every simulated click while the pointer is locked,
  // so buttons are sent to the canvas directly. They still pass through the game's own handlers.
  const button = (type: 'mousedown' | 'mouseup', button: number) => page.locator('canvas').first().dispatchEvent(type, { button, bubbles: true })
  await button('mousedown', 2)
  await expect.poll(() => page.evaluate(() => window.lowcam.game.pred.ads), { timeout: 20_000 }).toBeGreaterThan(0.95)
  // Single aimed shots at a target, letting the recoil settle in between
  await expect(async () => {
    await page.evaluate(() => {
      const { game, input } = window.lowcam, p = game.pred
      // The spawn point is random and booth walls block some lanes: take the nearest target in plain view
      const t = game.map.targets.filter((t) => t.kind === 'static' && game.phys.los({ x: p.x, y: p.y + 1.58, z: p.z }, { x: t.x, y: 1.05, z: t.z })).sort((a, b) => b.z - a.z)[0]!
      input.yaw = Math.atan2(-(t.x - p.x), -(t.z - p.z))
      input.pitch = Math.atan2(1.05 - (p.y + 1.58), Math.hypot(t.x - p.x, t.z - p.z))
    })
    await button('mousedown', 0)
    await page.waitForTimeout(250)
    await button('mouseup', 0)
    await page.waitForTimeout(700)
    expect((await hud(page, 'range')).hits).toBeGreaterThan(0)
  }).toPass({ timeout: 30_000 })
  await button('mouseup', 2)
  expect(await hud(page, 'mag')).toBeLessThan(30)
  const res = await hud(page, 'reserve')
  await page.keyboard.press('KeyR', { delay: 400 })
  await expect.poll(() => hud(page, 'reserve'), { timeout: 25_000 }).toBeLessThan(res)
  await page.keyboard.press('Digit2', { delay: 300 })
  await expect.poll(() => hud(page, 'weapon'), { timeout: 20_000 }).toContain('C17')
  const z = await page.evaluate(() => window.lowcam.game.pred.z)
  await page.keyboard.down('KeyS')
  await expect.poll(() => page.evaluate(() => window.lowcam.game.pred.z), { timeout: 15_000 }).toBeGreaterThan(z + 0.5)
  await page.keyboard.up('KeyS')
  // Leaving pointer lock pauses, and time stands still
  await page.evaluate(() => { document.exitPointerLock(); window.lowcam.input.onLockLost?.() })
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible()
  const t = await page.evaluate(() => window.lowcam.game.renderTime)
  await page.waitForTimeout(700)
  expect(await page.evaluate(() => window.lowcam.game.renderTime)).toBeCloseTo(t, 1)
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Leave the range' }).click()
  await expect(page.getByRole('heading', { name: 'LOWCAM' })).toBeVisible()
})

test('a match against bots ends with results, experience and statistics', async ({ page }) => {
  await open(page)
  await lowQuality(page)
  await page.getByRole('button', { name: /^Play/ }).click()
  await page.getByRole('radio', { name: /Underground/ }).click()
  await page.getByRole('button', { name: 'Start match' }).click()
  await playing(page)
  expect((await hud(page, 'roster')).length).toBe(8)
  // Die by the match's own damage code, wait for the respawn, then let the clock run out
  await page.evaluate(() => { const m = (window.lowcam.session as unknown as { match: import('@lowcam/shared').Match }).match, me = m.players.get(window.lowcam.session.nid)!; m.damage(me, [...m.players.values()].find((p) => m.enemies(p, me))!, 500, 'head', 0, me.ps) })
  await expect(page.getByText('Killed by')).toBeVisible()
  await playing(page)
  await page.evaluate(() => { (window.lowcam.session as unknown as { match: import('@lowcam/shared').Match }).match.rules.left = 0.05 })
  await expect(page.locator('.results h1')).toBeVisible({ timeout: 20_000 })
  await expect(page.locator('.results tbody tr')).toHaveCount(8)
  await expect(page.locator('.results aside')).toContainText('XP')
  await page.getByRole('button', { name: 'Main menu' }).click()
  await page.getByRole('button', { name: 'Statistics' }).click()
  await expect(page.locator('.stats div', { hasText: 'Matches' }).locator('dd')).toHaveText('1')
})
