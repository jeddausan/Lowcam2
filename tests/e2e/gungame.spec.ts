import { expect, hud, lowQuality, open, playing, test } from './kit'

test('gun game hands out the next weapon, and a death is shown again', async ({ page }) => {
  await open(page)
  await lowQuality(page)
  await page.getByRole('button', { name: /^Play/ }).click()
  await page.getByRole('radio', { name: /Gun Game/ }).click()
  await page.getByRole('radio', { name: /Industrial/ }).click()
  await page.getByRole('button', { name: 'Start match' }).click()
  await playing(page)
  await expect(page.locator('.score')).toContainText('Weapon 1 of 7')
  const first = await hud(page, 'weapon')
  /** Kills go through the match, the way a hit would. `killer` true: the player scores, false: the player dies. */
  const kill = (mine: boolean) => page.evaluate(async (mine) => {
    interface P { nid: number; ps: { x: number; y: number; z: number; yaw: number; alive: boolean }; protectedUntil: number; bot: { update: () => unknown } | null }
    const s = window.lowcam.session as unknown as { nid: number; match: { players: Map<number, P>; damage(v: P, by: P, n: number, part: string, w: number, from: object): void } }
    const all = [...s.match.players.values()], me = s.match.players.get(s.nid)!, foe = all.find((p) => p !== me && p.ps.alive)!
    if (!mine) {
      // The opponent stands in front of the player long enough to be recorded
      me.protectedUntil = foe.protectedUntil = 1e9
      foe.bot!.update = () => ({ seq: 1, b: 0, mx: 0, mz: 0, yaw: me.ps.yaw + Math.PI, pitch: 0, slot: 0, vt: 0 })
      for (let i = 0; i < 30; i++) { Object.assign(foe.ps, { x: me.ps.x - Math.sin(me.ps.yaw) * 1.5, y: me.ps.y, z: me.ps.z - Math.cos(me.ps.yaw) * 1.5 }); await new Promise((r) => setTimeout(r, 70)) }
    }
    me.protectedUntil = foe.protectedUntil = 0
    const [v, by] = mine ? [foe, me] : [me, foe]
    s.match.damage(v, by, 500, 'torso', 0, by.ps)
  }, mine)
  await kill(true)
  await page.waitForTimeout(300)
  await kill(true)
  await expect(page.locator('.score')).toContainText('Weapon 2 of 7', { timeout: 15_000 })
  await expect.poll(() => hud(page, 'weapon'), { timeout: 15_000 }).not.toBe(first)
  await playing(page)
  await kill(false)
  await expect(page.locator('.replay')).toBeVisible({ timeout: 15_000 })
  await playing(page)
  await expect(page.locator('.replay')).toHaveCount(0)
})
