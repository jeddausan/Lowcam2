import { expect, hud, lowQuality, open, playing, test } from './kit'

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

test('controls can be changed on the game screen', async ({ page }) => {
  await open(page, '')
  await page.getByRole('button', { name: 'Settings' }).tap()
  await page.getByRole('slider', { name: 'Resolution' }).fill('0.5')
  await page.getByRole('button', { name: 'Back' }).tap()
  await page.getByRole('button', { name: 'Training' }).tap()
  await playing(page)
  // The range figures stay clear of the menu icon, also with the distance of the last hit
  // Measured in the same step, because the game keeps writing its own figures
  const stats = await page.evaluate(() => { const e = document.querySelector('.score.range')!, c = e.cloneNode(true) as HTMLElement; c.innerHTML = '<span>Hits <b>128</b></span><span>Accuracy <b>100%</b></span><span>Heads <b>64</b></span><span>Last <b>100 m</b></span>'; e.after(c); const r = c.getBoundingClientRect(); c.remove(); return { x: r.x, width: r.width } }), icon = (await page.getByRole('button', { name: 'Menu' }).boundingBox())!, clock = (await page.locator('.osd').boundingBox())!
  expect(stats.x + stats.width).toBeLessThanOrEqual(icon.x)
  expect(stats.x).toBeGreaterThanOrEqual(clock.x + clock.width)
  const box = async () => (await page.locator('.tb.fire').boundingBox())!
  const before = await box()
  await page.getByRole('button', { name: 'Menu' }).tap()
  await page.getByRole('button', { name: 'Edit controls' }).tap()
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ id: 1, x, y }] })
  const x = before.x + before.width * 0.7, y = before.y + before.height * 0.3
  // A tap selects without moving
  await touch('touchStart', x, y); await touch('touchEnd')
  expect((await box()).x).toBeCloseTo(before.x, 0)
  await touch('touchStart', x, y); await touch('touchMove', x - 30, y - 20); await touch('touchMove', x - 60, y - 40); await touch('touchEnd')
  await page.getByRole('slider', { name: 'Size' }).fill('1.5')
  await page.getByRole('button', { name: 'Done' }).tap()
  // Back in the game at once, with the button at its new place and size
  await expect(page.locator('.touch .tb.fire')).toBeVisible()
  const after = await box()
  expect(after.width).toBeCloseTo(before.width * 1.5, 0)
  expect(Math.abs(after.x + after.width / 2 - (before.x + before.width / 2 - 60))).toBeLessThan(3)
  expect(Math.abs(after.y + after.height / 2 - (before.y + before.height / 2 - 40))).toBeLessThan(3)
  await touch('touchStart', after.x + after.width / 2, after.y + after.height / 2)
  await expect.poll(() => hud(page, 'mag'), { timeout: 15_000 }).toBeLessThan(30)
  await touch('touchEnd')
  await page.waitForTimeout(400)
  await page.reload()
  await page.getByRole('button', { name: 'Training' }).tap()
  await playing(page)
  expect((await box()).width).toBeCloseTo(after.width, 0)
})

test('four fingers work at the same time', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Settings' }).tap()
  await page.getByRole('slider', { name: 'Resolution' }).fill('0.5')
  await page.getByRole('tab', { name: 'Touch' }).tap()
  await page.getByRole('button', { name: '4 fingers' }).tap()
  await page.getByRole('button', { name: 'Back' }).tap()
  await page.getByRole('button', { name: 'Training' }).tap()
  await playing(page)
  const { width, height } = page.viewportSize()!
  const cdp = await page.context().newCDPSession(page)
  type P = [id: number, x: number, y: number]
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...pts: P[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([id, x, y]) => ({ id, x, y })) })
  const mid = async (id: number, sel: string): Promise<P> => { const b = (await page.locator(sel).boundingBox())!; return [id, b.x + b.width / 2, b.y + b.height / 2] }
  const state = () => page.evaluate(() => { const i = window.lowcam.input; return { held: [...i.touch.held].sort(), mz: i.touch.mz, yaw: i.yaw } })

  const stick: P = [1, width * 0.18, height * 0.6], look: P = [2, width * 0.55, height * 0.5]
  const fire = await mid(3, '.tb.fire2'), sprint = await mid(4, '.tb.sprint'), yaw = (await state()).yaw
  await touch('touchStart', stick); await touch('touchStart', stick, look); await touch('touchStart', stick, look, fire); await touch('touchStart', stick, look, fire, sprint)
  const back: P = [1, stick[1], stick[2] + height * 0.12], turned: P = [2, look[1] + 50, look[2]]
  await touch('touchMove', back, turned, fire, sprint)
  const s = await state()
  expect(s.held).toEqual(['fire2', 'sprint'])
  expect(s.mz).toBeLessThan(-0.5)
  expect(s.yaw).toBeLessThan(yaw - 0.1)
  await expect.poll(() => hud(page, 'mag'), { timeout: 15_000 }).toBeLessThan(30)
  // Lifting one finger leaves the others alone
  await touch('touchEnd', fire)
  expect(await state()).toMatchObject({ held: ['sprint'], mz: s.mz })
  // The menu opens although the left thumb stays on the stick
  await touch('touchEnd', turned, sprint)
  const menu = page.getByRole('button', { name: 'Menu' }), m = (await menu.boundingBox())!, tap: P = [5, m.x + m.width / 2, m.y + m.height / 2]
  await touch('touchStart', back, tap); await touch('touchEnd', tap)
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible()
  await touch('touchEnd')
})

test('tapping the score at the top opens and closes the table', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Settings' }).tap()
  await page.getByRole('slider', { name: 'Resolution' }).fill('0.5')
  await page.getByRole('button', { name: 'Back' }).tap()
  await page.getByRole('button', { name: /^Play/ }).tap()
  await page.getByRole('radio', { name: /Underground/ }).tap()
  await page.getByRole('button', { name: 'Start match' }).tap()
  await playing(page)
  await expect(page.getByRole('button', { name: 'Menu' })).toHaveText('')
  const score = page.getByRole('button', { name: 'Scores' }), board = page.locator('.board')
  await expect(board).toHaveCount(0)
  await score.tap()
  await expect(board).toBeVisible()
  await expect(board.locator('tbody tr').first()).toBeVisible()
  await page.waitForTimeout(500)
  await expect(board).toBeVisible()
  await score.tap()
  await expect(board).toHaveCount(0)
})

test('portrait asks to turn the phone', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 839 })
  await open(page)
  await expect(page.getByText('Turn your phone sideways')).toBeVisible()
})

test('the view slows down across a target, and not when the help is off', async ({ page }) => {
  await open(page)
  await lowQuality(page)
  await page.getByRole('button', { name: 'Training' }).click()
  await playing(page)
  // Look at a target, then drag the same distance with and without the help
  const swipe = async (assist: number) => {
    await page.evaluate((k) => {
      const { game: G, input, settings } = window.lowcam, p = G.pred
      settings.update((s) => { s.touch.assist = k })
      // The spawn point is random and booth walls hide some lanes: take the nearest target in plain view
      const t = G.map.targets.filter((t) => t.kind === 'static' && G.phys.los({ x: p.x, y: p.y + 1.58, z: p.z }, { x: t.x, y: 1.1, z: t.z })).sort((a, b) => b.z - a.z)[0]!
      input.yaw = Math.atan2(p.x - t.x, p.z - t.z)
      input.pitch = Math.atan2(1.1 - (p.y + 1.58), Math.hypot(t.x - p.x, t.z - p.z))
    }, assist)
    // The help is worked out once per drawn frame, and frames are slow on a busy machine
    await expect.poll(() => page.evaluate(() => window.lowcam.input.drag), { timeout: 15_000 })[assist ? 'toBeLessThan' : 'toBeGreaterThanOrEqual'](assist ? 0.7 : 1)
    const from = await page.evaluate(() => [window.lowcam.input.yaw, window.lowcam.input.drag] as const)
    await page.evaluate(() => {
      const el = document.querySelector('.touch')!, ev = (t: string, x: number) => el.dispatchEvent(new PointerEvent(t, { pointerId: 77, pointerType: 'touch', clientX: x, clientY: 150, bubbles: true, cancelable: true, button: 0 }))
      el.setPointerCapture = () => {}
      ev('pointerdown', 400); ev('pointermove', 403); ev('pointerup', 403)
    })
    return { drag: from[1], moved: Math.abs(from[0] - (await page.evaluate(() => window.lowcam.input.yaw))) }
  }
  const helped = await swipe(1), plain = await swipe(0)
  expect(plain.drag).toBe(1)
  expect(helped.drag).toBeLessThan(0.7)
  expect(helped.moved).toBeLessThan(plain.moved * 0.8)
})

test('a tap shorter than one frame still fires and reloads', async ({ page }) => {
  await open(page)
  await lowQuality(page)
  await page.getByRole('button', { name: 'Training' }).click()
  await playing(page)
  // Down and up in one go, so that no frame can be drawn in between
  const tap = (b: string) => page.evaluate((b) => {
    document.querySelector<HTMLElement>('.touch')!.setPointerCapture = () => {}
    for (const t of ['pointerdown', 'pointerup']) document.querySelector(`.tb.${b}`)!.dispatchEvent(new PointerEvent(t, { pointerId: 5, pointerType: 'touch', clientX: 600, clientY: 200, bubbles: true, cancelable: true }))
  }, b)
  const mag = await hud(page, 'mag')
  await tap('fire')
  await expect.poll(() => hud(page, 'mag'), { timeout: 10_000 }).toBe(mag - 1)
  const reserve = await hud(page, 'reserve')
  await page.evaluate(() => { for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code: 'KeyR', bubbles: true })) })
  await expect.poll(() => hud(page, 'reserve'), { timeout: 20_000 }).toBeLessThan(reserve)
})

test('mini map, kill message and a clear screen while dead', async ({ page }) => {
  await open(page)
  await lowQuality(page)
  await page.getByRole('button', { name: 'Play', exact: false }).first().click()
  await page.getByRole('button', { name: 'Start match' }).click()
  await playing(page)
  await expect(page.locator('.minimap')).toBeVisible()
  // Walls and the own arrow are drawn
  await expect.poll(() => page.locator('.minimap').evaluate((c: HTMLCanvasElement) => { const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i]! > 120) n++; return n })).toBeGreaterThan(40)
  // A tap opens the whole map, another one closes it
  await page.getByRole('button', { name: 'Open the map' }).tap()
  await expect(page.locator('.fullmap')).toBeVisible()
  await page.getByRole('button', { name: 'Close the map' }).tap()
  await expect(page.locator('.fullmap')).toHaveCount(0)
  // Through the rules of the match itself: the player takes one opponent out, then falls
  await page.evaluate(() => {
    const m = (window.lowcam.session as unknown as { match: import('@lowcam/shared').Match }).match, me = m.players.get(window.lowcam.hud.value.nid)!, foe = [...m.players.values()].find((p) => p.team !== me.team && p.ps.alive)!
    foe.protectedUntil = me.protectedUntil = 0
    m.damage(foe, me, 200, 'head', 0, foe.ps)
  })
  await expect(page.locator('.notice')).toContainText('+125')
  await page.evaluate(() => {
    const m = (window.lowcam.session as unknown as { match: import('@lowcam/shared').Match }).match, me = m.players.get(window.lowcam.hud.value.nid)!, foe = [...m.players.values()].find((p) => p.team !== me.team)!
    me.protectedUntil = 0
    m.damage(me, foe, 200, 'torso', 0, me.ps)
  })
  await expect(page.locator('.death')).toBeVisible()
  await expect(page.locator('.tb.fire')).toBeHidden()
  await expect(page.locator('.tb.fire')).toBeVisible({ timeout: 15_000 })
})

test('the crouch button slides during a sprint, and the sprint goes on', async ({ page }) => {
  await open(page)
  await lowQuality(page)
  await page.getByRole('button', { name: 'Training' }).tap()
  await playing(page)
  // Out on the range, where there is room to run
  await page.evaluate(() => {
    const L = window.lowcam, m = (L.session as unknown as { match: { players: Map<number, { bot: unknown; ps: { x: number; z: number } }> } }).match
    Object.assign([...m.players.values()].find((p) => !p.bot)!.ps, { x: 1, z: -8 })
    L.input.yaw = 0
    const w = window as unknown as { slides: number[] }
    w.slides = [L.hud.value.slide]
    L.hud.subscribe(() => { const v = L.hud.value.slide; if (w.slides.at(-1) !== v) w.slides.push(v) })
  })
  const { width, height } = page.viewportSize()!, cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', pts: [number, number, number][]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([id, x, y]) => ({ id, x, y })) })
  const x = width * 0.18, y = height * 0.6, c = (await page.locator('.tb.crouch').boundingBox())!, up: [number, number, number] = [1, x, y - height * 0.3]
  await touch('touchStart', [[1, x, y]]); await touch('touchMove', [up])
  await expect(page.locator('.tb.crouch.slide')).toBeVisible({ timeout: 15_000 })
  const tap: [number, number, number] = [2, c.x + c.width / 2, c.y + c.height / 2]
  await touch('touchStart', [up, tap])
  await touch('touchEnd', [tap])
  const slides = () => page.evaluate(() => (window as unknown as { slides: number[] }).slides.join())
  await expect.poll(slides, { timeout: 15_000 }).toMatch(/1,2,0/)
  await expect.poll(() => page.evaluate(() => window.lowcam.game.pred.sprint), { timeout: 15_000 }).toBeGreaterThan(0.5)
  expect(await hud(page, 'stance')).toBe(0)
  await touch('touchEnd', [])
})
