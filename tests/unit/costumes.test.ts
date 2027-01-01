import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEFAULT_LOADOUT, LoadoutSchema } from '@lowcam/shared'
import { COSTUMES } from '../../apps/web/src/settings/settings'

/** The JSON part of the binary model file. */
const model = () => { const b = readFileSync('apps/web/public/assets/models/operator.glb'); return JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as { nodes: { name: string }[]; animations: { name: string }[]; skins: unknown[] } }

describe('costumes', () => {
  it('travel with the loadout, and older pages without one still get in', () => {
    expect(LoadoutSchema.parse({ ...DEFAULT_LOADOUT, costume: 3 }).costume).toBe(3)
    const old: Partial<typeof DEFAULT_LOADOUT> = { ...DEFAULT_LOADOUT }
    delete old.costume
    expect(LoadoutSchema.parse(old).costume).toBe(0)
    expect(LoadoutSchema.safeParse({ ...DEFAULT_LOADOUT, costume: 99 }).success).toBe(false)
  })
  it('all exist in the model file, on one skeleton, with every gait', () => {
    const m = model(), nodes = m.nodes.map((n) => n.name)
    expect(nodes).toEqual(expect.arrayContaining(['base', ...COSTUMES.map((_, i) => `c${i}`)]))
    expect(m.skins).toHaveLength(1)
    expect(m.animations.map((a) => a.name)).toEqual(expect.arrayContaining(['walk', 'jog', 'run', 'sprint', 'crouch_walk', 'idle', 'slide']))
  })
})
