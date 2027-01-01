import { beforeAll, describe, expect, it } from 'vitest'
import { Act, attachFromMask, attachMask, ATTACH_IDS, damageAt, MOVE, packPlayer, resolveWeapon, sanitizeAttachments, unpackPlayer, WEAPON_IDS, WEAPONS, type PhysicsWorld } from '@lowcam/shared'
import { Btn, flatWorld, init, player, run } from './helpers'

let w: PhysicsWorld
beforeAll(async () => { await init(); w = flatWorld() })

describe('movement', () => {
  it('walks forward along -Z and stops at walls', () => {
    const p = player()
    run(p, w, 1, { mz: 1 })
    expect(p.z).toBeLessThan(-3.4)
    expect(p.z).toBeGreaterThan(-MOVE.run)
    run(p, w, 4, { mz: 1 })
    expect(p.z).toBeGreaterThan(-9.76)
    expect(Math.abs(p.vz)).toBeLessThan(0.5)
  })
  it('is no faster diagonally', () => {
    const p = player()
    run(p, w, 0.5, { mz: 1, mx: 1 })
    expect(Math.hypot(p.vx, p.vz)).toBeLessThanOrEqual(MOVE.run + 0.01)
  })
  it('sprint costs stamina and forbids firing', () => {
    const p = player()
    run(p, w, 1, { mz: 1, b: Btn.SPRINT })
    expect(Math.hypot(p.vx, p.vz)).toBeGreaterThan(5)
    expect(p.stamina).toBeLessThan(0.95)
    let shots = 0
    run(p, w, 0.05, { mz: 1, b: Btn.SPRINT | Btn.FIRE }, { fire: () => shots++ })
    expect(shots).toBe(0)
  })
  const sprinting = (secs = 0.8) => { const p = player(); p.z = 15; run(p, w, secs, { mz: 1, b: Btn.SPRINT }); return p }
  it('slides when crouch is pressed in a sprint, then goes on', () => {
    const p = sprinting(), from = p.z, before = p.stamina
    let slides = 0
    run(p, w, 1 / 60, { mz: 1, b: Btn.SPRINT | Btn.CROUCH }, { slide: () => slides++ })
    expect(p.slide).toBeGreaterThan(0)
    expect(Math.hypot(p.vx, p.vz)).toBeGreaterThan(MOVE.sprint)
    expect(p.stamina).toBeLessThan(before)
    run(p, w, 0.4, { mz: 1, b: Btn.SPRINT })
    expect(p.h).toBeCloseTo(MOVE.slideHeight, 1)
    run(p, w, 0.5, { mz: 1, b: Btn.SPRINT }, { slide: () => slides++ })
    expect(p.slide).toBe(0)
    expect(from - p.z).toBeGreaterThan(3.5)
    expect(from - p.z).toBeLessThan(6.5)
    run(p, w, 0.8, { mz: 1, b: Btn.SPRINT })
    expect([slides, p.stance]).toEqual([1, 0])
    expect(Math.hypot(p.vx, p.vz)).toBeGreaterThan(5)
  })
  it('does not slide from walking, or again at once, or without stamina', () => {
    const walk = player()
    run(walk, w, 0.5, { mz: 1 }); run(walk, w, 0.1, { mz: 1, b: Btn.CROUCH })
    expect(walk.slide).toBe(0)
    const tired = sprinting()
    tired.stamina = 0.1
    run(tired, w, 1 / 60, { mz: 1, b: Btn.SPRINT | Btn.CROUCH })
    expect(tired.slide).toBe(0)
    // Mashing crouch is no faster than sprinting
    const a = player(), b = player()
    a.z = b.z = 15
    for (let i = 0; i < 60 * 3; i++) { run(a, w, 1 / 60, { mz: 1, b: Btn.SPRINT | (i % 2 ? Btn.CROUCH : 0) }); run(b, w, 1 / 60, { mz: 1, b: Btn.SPRINT }) }
    expect(b.z - a.z).toBeLessThan(1)
  })
  it('allows shooting and jumping out of a slide, but not through low ceilings', () => {
    const p = sprinting()
    run(p, w, 1 / 60, { mz: 1, b: Btn.SPRINT | Btn.CROUCH })
    let shots = 0
    run(p, w, 0.4, { mz: 1, b: Btn.FIRE }, { fire: () => shots++ })
    expect(shots).toBeGreaterThan(0)
    run(p, w, 1 / 60, { b: Btn.JUMP })
    expect([p.slide, p.vy > 3]).toEqual([0, true])
    // The ceiling over x 11-19, z -4-4 is 1.35 m high: a slide fits below it, standing up does not
    const low = player()
    low.x = 15; low.z = 9.5
    run(low, w, 0.8, { mz: 1, b: Btn.SPRINT })
    run(low, w, 1 / 60, { mz: 1, b: Btn.SPRINT | Btn.CROUCH })
    run(low, w, 0.8, { mz: 1, b: Btn.SPRINT })
    expect(low.z).toBeLessThan(4)
    run(low, w, 0.3, {}); run(low, w, 1 / 60, { b: Btn.JUMP })
    expect(low.h).toBeLessThan(1.35)
    expect(low.y).toBeLessThan(0.05)
  })
  it('jumps and lands', () => {
    const p = player()
    let top = 0, landed = 0
    run(p, w, 1 / 60, { b: Btn.JUMP })
    for (let i = 0; i < 60; i++) { run(p, w, 1 / 60, {}, { land: () => landed++ }); top = Math.max(top, p.y) }
    expect(top).toBeGreaterThan(0.6)
    expect(top).toBeLessThan(1)
    expect(landed).toBe(1)
    expect(p.y).toBeLessThan(0.05)
  })
  it('changes stance and cannot stand up under a low ceiling', () => {
    const p = player()
    p.x = 15; p.h = 0.68
    run(p, w, 1, { b: Btn.PRONE })
    expect(p.stance).toBe(2)
    run(p, w, 1.5, {})
    expect(p.h).toBeLessThan(1.36)
    p.x = 0
    run(p, w, 1.5, {})
    expect(p.stance).toBe(0)
  })
  it('leaning is limited by a wall', () => {
    const p = player()
    p.z = -9.4
    run(p, w, 1, { yaw: Math.PI / 2, b: Btn.LEAN_R })
    expect(p.lean).toBeLessThan(0.5)
    p.z = 0
    run(p, w, 1, { b: Btn.LEAN_R })
    expect(p.lean).toBe(1)
  })
})

describe('weapons', () => {
  it('automatic fire follows the fire rate and drains the magazine', () => {
    const p = player('mr7')
    let shots = 0
    run(p, w, 1, { b: Btn.FIRE }, { fire: () => shots++ })
    expect(shots).toBeGreaterThanOrEqual(12)
    expect(shots).toBeLessThanOrEqual(13)
    expect(p.slots[0].mag).toBe(30 - shots)
  })
  it('semi-automatic weapons need a new trigger pull', () => {
    const p = player('warden')
    let shots = 0
    run(p, w, 1, { b: Btn.FIRE }, { fire: () => shots++ })
    expect(shots).toBe(1)
  })
  it('tactical reload keeps the chambered round and conserves ammunition', () => {
    const p = player('mr7')
    p.slots[0].mag = 10
    run(p, w, 1 / 60, { b: Btn.RELOAD })
    expect(p.act).toBe(Act.RELOAD)
    run(p, w, 3)
    expect(p.slots[0].mag).toBe(31)
    expect(p.slots[0].reserve).toBe(120 - 21)
  })
  it('an empty reload takes longer and ends at magazine capacity', () => {
    const p = player('mr7')
    p.slots[0].mag = 0
    run(p, w, 1 / 60, { b: Btn.RELOAD })
    expect(p.actDur).toBe(WEAPONS.mr7.reloadEmpty)
    run(p, w, 3)
    expect(p.slots[0].mag).toBe(30)
  })
  it('switching interrupts a reload; with the magazine out only the chambered round is left', () => {
    const p = player('mr7')
    p.slots[0].mag = 10
    run(p, w, 1 / 60, { b: Btn.RELOAD })
    run(p, w, 0.8)
    expect(p.magOut).toBe(true)
    run(p, w, 1, { slot: 2 })
    expect(p.cur).toBe(1)
    expect(p.slots[0].mag).toBe(1)
    expect(p.slots[0].mag + p.slots[0].reserve).toBe(130)
  })
  it('loads the shotgun shell by shell and can interrupt it to fire', () => {
    const p = player('mauler')
    p.slots[0].mag = 2
    run(p, w, 1 / 60, { b: Btn.RELOAD })
    run(p, w, 1.3)
    expect(p.slots[0].mag).toBe(4)
    let shots = 0
    run(p, w, 0.8, { b: Btn.FIRE }, { fire: () => shots++ })
    expect(shots).toBe(0) // trigger was held through the reload: needs a fresh pull
    run(p, w, 1 / 60)
    run(p, w, 1 / 60, { b: Btn.FIRE }, { fire: () => shots++ })
    expect(shots).toBe(1)
  })
  it('does not fire while reloading or empty', () => {
    const p = player('mr7')
    p.slots[0].mag = 0; p.slots[0].reserve = 0
    let shots = 0, dry = 0
    run(p, w, 0.5, { b: Btn.FIRE }, { fire: () => shots++, dry: () => dry++ })
    expect(shots).toBe(0)
    expect(dry).toBe(1)
  })
  it('damage falls off with distance and depends on the body part', () => {
    for (const id of WEAPON_IDS) {
      const c = WEAPONS[id]
      expect(damageAt(c, 0, 'torso')).toBe(c.damage)
      expect(damageAt(c, 500, 'torso')).toBeCloseTo(c.minDamage)
      expect(damageAt(c, 5, 'head')).toBeGreaterThan(damageAt(c, 5, 'legs'))
    }
  })
  it('attachments change stats, are validated and survive the bit mask', () => {
    expect(resolveWeapon('mr7', ['extmag']).mag).toBe(40)
    expect(resolveWeapon('mr7', ['suppressor']).loudness).toBeLessThan(25)
    expect(WEAPONS.mr7.mag).toBe(30)
    expect(sanitizeAttachments('mr7', ['reddot', 'scope4', 'nonsense', '__proto__', 'vgrip'])).toEqual(['reddot', 'vgrip'])
    expect(sanitizeAttachments('mauler', ['suppressor'])).toEqual([])
    expect(attachFromMask(attachMask(ATTACH_IDS))).toEqual(ATTACH_IDS)
  })
})

it('packs and unpacks the complete player state', () => {
  const p = player('kd12', ['reddot'])
  run(p, w, 0.6, { mz: 1, mx: 0.3, yaw: 1, b: Btn.FIRE | Btn.CROUCH })
  const q = unpackPlayer(JSON.parse(JSON.stringify(packPlayer(p))), player())
  expect(q).toEqual(p)
})
it('prediction and server stay identical when replaying commands', () => {
  const w2 = flatWorld(), a = player(), b = player()
  const seqs = Array.from({ length: 240 }, (_, i) => ({ mz: Math.sin(i / 20), mx: Math.cos(i / 13), yaw: i / 30, b: i % 40 < 20 ? Btn.FIRE : i % 90 < 5 ? Btn.JUMP : 0 }))
  for (const s of seqs) run(a, w, 1 / 60, s)
  for (const s of seqs) run(b, w2, 1 / 60, s)
  expect(a.x).toBeCloseTo(b.x, 5)
  expect(a.z).toBeCloseTo(b.z, 5)
  expect(a.slots[0].mag).toBe(b.slots[0].mag)
})
