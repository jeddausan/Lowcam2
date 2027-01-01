import { expect, open, playing, test } from './kit'

test('every menu entry leads somewhere and back', async ({ page }) => {
  await open(page)
  for (const [button, title] of [['Play', 'Play against bots'], ['Multiplayer', 'Multiplayer'], ['Loadout', 'Loadout'], ['Settings', 'Settings'], ['Profile', 'Profile'], ['Statistics', 'Statistics'], ['Credits', 'Credits']] as const) {
    await page.locator('.home nav button, .home-small button').filter({ hasText: button }).first().click()
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
    await page.getByRole('button', { name: 'Back' }).click()
    await expect(page.getByRole('heading', { name: 'LOWCAM' })).toBeVisible()
  }
})

test('settings, key bindings and loadout survive a reload', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('slider', { name: 'Field of view' }).fill('91')
  for (const t of ['Bodycam', 'Touch', 'Sound', 'Network', 'Controls']) await page.getByRole('tab', { name: t }).click()
  const row = page.locator('.row', { hasText: 'Reload' }).getByRole('button')
  await row.click()
  await page.keyboard.press('KeyF')
  await expect(row).toHaveText('F')
  // The action that used F now has the freed key
  await expect(page.locator('.row', { hasText: 'Use / plant / defuse' }).getByRole('button')).toHaveText('R')
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Loadout' }).click()
  await page.locator('.weapons button', { hasText: 'Longbow' }).click()
  await page.getByRole('button', { name: 'Suppressor' }).click()
  await page.waitForTimeout(500)
  await page.reload()
  await page.getByRole('button', { name: 'Loadout' }).click()
  await expect(page.locator('.weapons .on')).toContainText('Longbow')
  await expect(page.getByRole('button', { name: 'Suppressor' })).toHaveClass(/on/)
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByRole('slider', { name: 'Field of view' })).toHaveValue('91')
})

test('the picture style is clear by default and can be switched during a match', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('slider', { name: 'Resolution' }).fill('0.5')
  await expect(page.getByRole('radio', { name: 'Clear', exact: true })).toBeChecked()
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Training' }).click()
  await playing(page)
  const clear = () => page.evaluate(() => (window.lowcam.game.r.pass as unknown as { mat: { uniforms: { uClear: { value: number } } } }).mat.uniforms.uClear.value)
  await expect.poll(clear).toBe(1)
  await page.evaluate(() => window.lowcam.settings.update((s) => { s.graphics.look = 'bodycam' }))
  await expect.poll(clear).toBe(0)
})
