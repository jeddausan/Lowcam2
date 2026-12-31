import { describe, expect, it } from 'vitest'
import { TOUCH_PRESETS, touchSize, type TouchButton } from '../../apps/web/src/settings/settings'

describe('touch layouts', () => {
  it.each(Object.keys(TOUCH_PRESETS) as (keyof typeof TOUCH_PRESETS)[])('%s: every button is on the screen and none overlap', (k) => {
    const l = TOUCH_PRESETS[k], all = Object.keys(l) as TouchButton[], bad: string[] = []
    for (const aspect of [16 / 9, 2.05, 2.33]) for (const b of all) {
      const r = touchSize(b) / 2, p = l[b]
      if (p.x < r || p.y < r || p.x > aspect - r || p.y > 1 - r) bad.push(`${b} leaves the screen at ${aspect}`)
    }
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => { if (Math.hypot(l[a].x - l[b].x, l[a].y - l[b].y) < (touchSize(a) + touchSize(b)) / 2) bad.push(`${a} covers ${b}`) }))
    expect(bad).toEqual([])
  })
})
