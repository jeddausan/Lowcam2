import { expect, hud, lowQuality, open, playing, test } from './kit'

test('the guide goes through every step and is remembered', async ({ page }) => {
  await open(page)
  await lowQuality(page)
  await page.locator('.home nav button').first().click()
  await playing(page)
  const card = page.locator('.guide'), at = (n: number, title: string) => expect(card).toContainText(`${n} of 7${title}`, { timeout: 30_000 })
  const button = (type: 'mousedown' | 'mouseup', button: number) => page.locator('canvas').first().dispatchEvent(type, { button, bubbles: true })
  // Simulated keys can arrive seconds late on a busy computer. These go straight to the game's own handlers.
  const key = (type: 'keydown' | 'keyup', code: string) => page.locator('body').dispatchEvent(type, { code, bubbles: true })
  const press = async (code: string, ms: number) => { await key('keydown', code); await page.waitForTimeout(ms); await key('keyup', code) }
  await at(1, 'Look around')
  for (let i = 0; i < 5; i++) { await page.evaluate(() => { window.lowcam.input.yaw += 0.7 }); await page.waitForTimeout(120) }
  await at(2, 'Walk')
  // Along the firing line, where there is room
  await page.evaluate(() => { const { game, input } = window.lowcam; input.yaw = game.pred.x > 0 ? Math.PI / 2 : -Math.PI / 2; input.pitch = 0 })
  await key('keydown', 'KeyW')
  await at(3, 'Sprint and slide')
  await key('keyup', 'KeyW')
  await key('keydown', 'KeyW'); await key('keydown', 'ShiftLeft')
  // The run may end at the wall before the key goes down: turn round and try again
  await expect(async () => {
    await page.evaluate(() => { const { game, input } = window.lowcam; input.yaw = game.pred.x > 0 ? Math.PI / 2 : -Math.PI / 2 })
    await expect.poll(() => hud(page, 'slide'), { timeout: 5000, intervals: [30] }).toBe(1)
    await press('KeyC', 120)
    await expect(card).toContainText('Hit 3 targets', { timeout: 2500 })
  }).toPass({ timeout: 40_000 })
  await at(4, 'Hit 3 targets')
  await key('keyup', 'KeyW'); await key('keyup', 'ShiftLeft')
  await button('mousedown', 2)
  await expect(async () => {
    await page.evaluate(() => {
      const { game, input } = window.lowcam, p = game.pred, y = p.y + p.h - 0.2
      const t = game.map.targets.filter((t) => t.kind === 'static' && game.phys.los({ x: p.x, y, z: p.z }, { x: t.x, y: 1.05, z: t.z })).sort((a, b) => b.z - a.z)[0]!
      input.yaw = Math.atan2(-(t.x - p.x), -(t.z - p.z))
      input.pitch = Math.atan2(1.05 - y, Math.hypot(t.x - p.x, t.z - p.z))
    })
    await button('mousedown', 0); await page.waitForTimeout(150); await button('mouseup', 0)
    await page.waitForTimeout(500)
    await expect(card).not.toContainText('Hit 3 targets', { timeout: 50 })
  }).toPass({ timeout: 60_000 })
  await button('mouseup', 2)
  await at(5, 'Reload')
  await press('KeyR', 300)
  await at(6, 'Throw a grenade')
  await page.evaluate(() => { window.lowcam.input.yaw = 0; window.lowcam.input.pitch = 0.3 })
  await press('KeyG', 300)
  await at(7, 'Plant the charge')
  await page.evaluate(() => { const { game, input } = window.lowcam, s = game.map.sites[0]!; input.pitch = 0; input.yaw = Math.atan2(-(s.x - game.pred.x), -(s.z - game.pred.z)) })
  await expect(page.locator('.marker.site').first()).toBeAttached()
  // Put on the spot: the way there is ordinary walking
  await page.evaluate(() => { const { session, game } = window.lowcam, m = (session as unknown as { match: { players: Map<number, { ps: { x: number; z: number } }> } }).match, s = game.map.sites[0]!; Object.assign(m.players.get(session.nid)!.ps, { x: s.x, z: s.z }) })
  await expect.poll(() => hud(page, 'prompt'), { timeout: 15_000 }).toBe('Hold to plant')
  await key('keydown', 'KeyF')
  await expect(card).toContainText('You are ready', { timeout: 30_000 })
  await key('keyup', 'KeyF')
  await page.evaluate(() => { document.exitPointerLock(); window.lowcam.input.onLockLost?.() })
  await page.getByRole('button', { name: 'Leave the range' }).click()
  await expect(page.locator('.home nav button').first()).toContainText('Play')
  await expect(page.locator('.home-small')).toContainText('Basics')
})
