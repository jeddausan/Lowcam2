import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { COMBAT_MAPS, loadMap, WEAPON_IDS } from '@lowcam/shared'
import { FILES } from '../../apps/web/src/audio/AudioEngine'

const DIR = 'apps/web/public/assets/audio'
describe('sounds', () => {
  it('exist for everything the game loads, and nothing is shipped unused', () => {
    const need = new Set<string>([...FILES, ...[...COMBAT_MAPS, 'range' as const].map((m) => 'amb_' + loadMap(m).atmosphere.ambience)])
    for (const w of WEAPON_IDS) expect(need.has(`shot_${w}`)).toBe(true)
    for (const n of need) expect(existsSync(`${DIR}/${n}.mp3`), n).toBe(true)
    expect(readdirSync(DIR).filter((f) => !need.has(f.replace('.mp3', '')))).toEqual([])
  })
  it('stay small enough for a phone to fetch', () => {
    expect(readdirSync(DIR).reduce((n, f) => n + statSync(`${DIR}/${f}`).size, 0)).toBeLessThan(2.5e6)
  })
  it('credit the recordings that require it', () => {
    for (const f of ['apps/web/src/ui/Menu.tsx', 'docs/assets/SOUND_CREDITS.md']) { const t = readFileSync(f, 'utf8'); expect(t).toContain('Oculus Audio Pack 01'); expect(t).toContain('creativecommons.org/licenses/by/4.0') }
  })
})
