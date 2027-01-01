import { describe, expect, it } from 'vitest'
import { AimAssist, aimedAt, type AssistTarget } from '../../apps/web/src/input/assist'
import { orientation, turnBetween, viewTurn } from '../../apps/web/src/input/gyro'

const eye = { x: 0, y: 1.6, z: 0 }
const man = (id: number, x: number, z: number): AssistTarget => ({ id, at: { x, y: 1.2, z }, half: 0.8 })
const see = () => true

describe('aim help', () => {
  it('picks the visible target nearest to the middle and ignores the rest', () => {
    const list = [man(1, 0.2, -15), man(2, 0, -20), man(3, 8, -10), man(4, 0, 20)]
    expect(aimedAt(eye, 0, 0, list, see)?.id).toBe(2)
    expect(aimedAt(eye, 0, 0, list, (p) => p.z !== -20)?.id).toBe(1)
    expect(aimedAt(eye, 0, 0, list, () => false)).toBeNull()
    expect(aimedAt(eye, Math.PI, 0, list, see)?.id).toBe(4)
    expect(aimedAt(eye, 0.6, 0, list, see)).toBeNull()
    expect(aimedAt(eye, 0, 0, [man(1, 0, -80)], see)).toBeNull()
  })
  it('never moves the view by itself, and only follows part of the way', () => {
    const a = new AimAssist(), at = (x: number) => aimedAt(eye, 0, 0, [man(1, x, -12)], see)
    a.update(at(0), 1, true, 1 / 60)
    expect(a.drag).toBeLessThan(0.5)
    expect(a.update(at(0), 1, true, 1 / 60)).toEqual({ yaw: 0, pitch: 0 })
    const d = a.update(at(0.1), 1, true, 1 / 60), real = -Math.atan(0.1 / 12)
    expect(d.yaw).toBeLessThan(0)
    expect(d.yaw).toBeGreaterThan(real)
    expect(a.update(at(0), 1, false, 1 / 60).yaw).toBe(0)
    expect(a.update(at(0.1), 0, true, 1 / 60).yaw).toBeCloseTo(0)
    expect(a.drag).toBe(1)
    a.update(null, 1, true, 1 / 60)
    expect(a.drag).toBe(1)
  })
})

describe('tilt', () => {
  // Phone held sideways and upright, its right edge up: beta 0, gamma -90 looks at the horizon
  const held = (alpha: number, gamma: number) => orientation(alpha, 0, gamma)
  it('turning left and up in landscape turns the view the same way', () => {
    const left = viewTurn(turnBetween(held(40, -80), held(42, -80)), 90)
    expect(left.yaw).toBeGreaterThan(0.03)
    expect(Math.abs(left.pitch)).toBeLessThan(0.002)
    const tilt = viewTurn(turnBetween(held(40, -80), held(40, -82)), 90)
    expect(Math.abs(tilt.pitch)).toBeCloseTo((2 * Math.PI) / 180, 3)
    expect(Math.abs(tilt.yaw)).toBeLessThan(0.002)
  })
  it('agrees in portrait: raising the top edge towards the viewer looks up', () => {
    const up = viewTurn(turnBetween(orientation(0, 80, 0), orientation(0, 83, 0)), 0)
    expect(up.pitch).toBeCloseTo((3 * Math.PI) / 180, 3)
    expect(viewTurn(turnBetween(orientation(10, 88, 0), orientation(13, 88, 0)), 0).yaw).toBeGreaterThan(0.05)
  })
  it('has no jump where the angles wrap', () => {
    const t = turnBetween(orientation(359.5, 20, -89.5), orientation(0.5, 20, -89.5))
    expect(Math.hypot(t.x, t.y, t.z)).toBeCloseTo(Math.PI / 180, 3)
  })
})
