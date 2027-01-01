import { expect, test as base, type Page } from '@playwright/test'
import type { Game } from '../../apps/web/src/gameplay/Game'
import type { Hud } from '../../apps/web/src/gameplay/hud'
import type { Input } from '../../apps/web/src/input/Input'
import type { LocalSession } from '../../apps/web/src/networking/session'
import type { settings } from '../../apps/web/src/settings/settings'

declare global { interface Window { lowcam: { game: Game; input: Input; session: LocalSession; hud: { value: Hud; subscribe(f: () => void): () => void }; settings: typeof settings } } }

/** Fails the test if the page logs an error or throws. */
export const watch = (page: Page) => {
  const errors: string[] = []
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('pageerror', (e) => errors.push(e.message))
  return errors
}
export const test = base.extend<{ errors: string[] }>({
  errors: [async ({ page }, use) => { const e = watch(page); await use(e); expect(e, 'console errors').toEqual([]) }, { auto: true }],
})
/** Software rendering in CI is slow: use the cheapest picture. */
export const open = async (page: Page, query = '') => {
  await page.goto(`/${query}#debug`)
  await page.getByRole('button', { name: 'Settings' }).or(page.getByRole('heading', { name: 'Multiplayer' })).first().waitFor()
}
export const lowQuality = async (page: Page) => {
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('radio', { name: 'Low' }).click()
  await page.getByRole('switch', { name: 'Shadows' }).click()
  await page.getByRole('switch', { name: 'Smooth edges' }).click()
  await page.getByRole('slider', { name: 'Resolution' }).fill('0.5')
  await page.waitForTimeout(300)
  await page.getByRole('button', { name: 'Back' }).click()
}
export const playing = (page: Page) => page.waitForFunction(() => window.lowcam?.hud.value.phase === 'live' && window.lowcam.hud.value.alive, null, { timeout: 60_000 })
export const hud = <K extends keyof Hud>(page: Page, k: K) => page.evaluate((k) => window.lowcam.hud.value[k], k) as Promise<Hud[K]>
export { expect }
