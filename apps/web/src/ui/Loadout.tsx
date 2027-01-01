import { useEffect, useRef, useState } from 'react'
import { AmbientLight, Box3, Color, DirectionalLight, PerspectiveCamera, PMREMGenerator, Scene, SRGBColorSpace, Vector3, WebGLRenderer, NeutralToneMapping, type Object3D } from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { attachMask, ATTACHMENTS, ATTACH_IDS, PRIMARIES, resolveWeapon, RF, sanitizeAttachments, WEAPONS, WEAPON_IDS, type AttachId, type AttachSlot, type Loadout, type WeaponId } from '@lowcam/shared'
import { Operator } from '../animation/Operator'
import { loadModels, type ModelSet } from '../core/assets'
import { useStore } from '../core/store'
import { MaterialLib, type Probe } from '../rendering/materials'
import { COSTUMES, levelOf, profile, SKINS, UNIFORMS } from '../settings/settings'
import { WeaponModel } from '../weapons/ViewModel'
import { Page } from './controls'

const SLOT: Record<AttachSlot, string> = { optic: 'Optic', muzzle: 'Muzzle', grip: 'Grip', stock: 'Stock', mag: 'Magazine', light: 'Light' }

const SIZE = new Vector3()
interface Shown { root: Object3D; update?: (dt: number) => void; dispose: () => void; mid: Vector3; size: Vector3 }
interface Tools { models: ModelSet; mats: MaterialLib; probe: Probe }

/** A lit turntable. `make` builds what stands on it and runs again whenever `id` changes; `tall` frames a person instead of a weapon. */
const Turntable = ({ id, label, tall = false, make }: { id: string; label: string; tall?: boolean; make: (t: Tools) => Shown }) => {
  const box = useRef<HTMLDivElement>(null)
  const show = useRef<(() => void) | null>(null)
  const want = useRef(make)
  useEffect(() => { want.current = make })
  useEffect(() => { show.current?.() }, [id])
  useEffect(() => {
    const el = box.current!
    let gl: WebGLRenderer
    try { gl = new WebGLRenderer({ antialias: true, alpha: true }) } catch { return }
    gl.setPixelRatio(Math.min(2, devicePixelRatio)); gl.outputColorSpace = SRGBColorSpace; gl.toneMapping = NeutralToneMapping
    el.append(gl.domElement)
    const scene = new Scene(), cam = new PerspectiveCamera(28, 1, 0.05, 30), mats = new MaterialLib(true, 4), probe = { value: new Color(0.85, 0.85, 0.82) }
    const pm = new PMREMGenerator(gl), room = new RoomEnvironment()
    scene.environment = pm.fromScene(room, 0.04).texture
    scene.environmentIntensity = 0.7
    const key = new DirectionalLight(0xfff0dc, 2.6), rim = new DirectionalLight(0xbcd2e6, 1.8)
    key.position.set(2, 3, tall ? -3 : 2); rim.position.set(-3, 1.5, tall ? 2 : -2)
    scene.add(key, rim, new AmbientLight(0xffffff, 0.2))
    let on: Shown | null = null, raf = 0, yaw = tall ? Math.PI + 0.45 : -1.25, pitch = tall ? 0.06 : 0.12, drag = false, idle = 0, dead = false, last = performance.now()
    void loadModels().then((models) => {
      if (dead) return
      show.current = () => {
        on?.root.removeFromParent()
        on?.dispose()
        on = want.current({ models, mats, probe })
        scene.add(on.root)
      }
      show.current()
    })
    const frame = () => {
      raf = requestAnimationFrame(frame)
      const now = performance.now(), dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const w = el.clientWidth, h = el.clientHeight
      if (!w || !h || !on) return
      const pr = gl.getPixelRatio()
      if (gl.domElement.width !== Math.floor(w * pr) || gl.domElement.height !== Math.floor(h * pr)) { gl.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix() }
      if (!drag && !tall && ++idle > 90) yaw += 0.002
      on.update?.(dt)
      const { mid, size } = on, half = Math.tan((cam.fov * Math.PI) / 360)
      const d = tall ? Math.max(size.y / 2 / half, size.x / 2 / half / cam.aspect) * 1.08 : (Math.max(size.z, size.y * cam.aspect, 0.35) / 2 / half / Math.min(cam.aspect, 3)) * 1.5
      cam.position.set(mid.x + Math.sin(yaw) * Math.cos(pitch) * -d, mid.y + Math.sin(pitch) * d, mid.z + Math.cos(yaw) * Math.cos(pitch) * d)
      cam.lookAt(mid)
      gl.render(scene, cam)
    }
    frame()
    const down = (e: PointerEvent) => { drag = true; idle = 0; el.setPointerCapture(e.pointerId) }
    const move = (e: PointerEvent) => { if (drag) { yaw += e.movementX * 0.008; pitch = Math.max(tall ? -0.15 : -0.9, Math.min(0.9, pitch + e.movementY * 0.006)) } }
    const up = () => { drag = false }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    return () => {
      dead = true
      cancelAnimationFrame(raf)
      show.current = null
      on?.dispose(); mats.dispose(); room.dispose(); scene.environment?.dispose(); pm.dispose(); gl.dispose(); gl.forceContextLoss(); gl.domElement.remove()
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up)
    }
  }, [tall])
  return <div className={`preview${tall ? ' tall' : ''}`} ref={box} role="img" aria-label={`${label}, drag to turn`} />
}

const WeaponView = ({ id, attach, skin }: { id: WeaponId; attach: AttachId[]; skin: number }) => (
  <Turntable id={`${id}|${attach.join()}|${skin}`} label={WEAPONS[id].name} make={({ models, mats, probe }) => {
    const m = new WeaponModel(models, mats, id, attach, skin, probe), b = new Box3().setFromObject(m.root)
    return { root: m.root, dispose: () => m.dispose(), mid: b.getCenter(new Vector3()), size: b.getSize(new Vector3()) }
  }} />
)
const PACE = { Stand: 0, Walk: 1.9, Run: 4.4, Sprint: 6 }
const SoldierView = ({ l, pace }: { l: Loadout; pace: keyof typeof PACE }) => {
  const speed = useRef(0)
  useEffect(() => { speed.current = PACE[pace] }, [pace])
  const attach = sanitizeAttachments(l.primary, l.attach[l.primary] ?? [])
  return <Turntable tall id={`${l.costume}|${l.uniform}|${l.primary}|${attach.join()}|${l.skin}`} label={`${COSTUMES[l.costume]?.name ?? ''} costume`} make={({ models, mats, probe }) => {
    const op = new Operator(models, mats, l)
    let v = speed.current
    const update = (dt: number) => {
      v += (speed.current - v) * Math.min(1, dt * 5)
      op.probe.value.copy(probe.value)
      op.update({ x: 0, y: 0, z: 0, yaw: 0, pitch: -0.08, h: 1.78, lean: 0, vx: 0, vz: v < 0.15 ? 0 : -v, flags: RF.ALIVE | RF.GROUND | (v > 5.2 ? RF.SPRINT : 0), weapon: WEAPON_IDS.indexOf(l.primary), attach: attachMask(attach), act: 0, actT: 0, skin: l.skin }, dt)
    }
    for (let i = 0; i < 30; i++) update(0.05)
    return { root: op.root, update, dispose: () => op.dispose(), mid: new Vector3(0, 0.92, -0.1), size: SIZE.set(1.3, 1.95, 1.3) }
  }} />
}

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0')
const Soldier = ({ l, lvl, change }: { l: Loadout; lvl: number; change: (fn: (l: Loadout) => void) => void }) => {
  const [pace, setPace] = useState<keyof typeof PACE>('Stand')
  return (
    <div className="loadout">
      <div className="weapons costumes" role="radiogroup" aria-label="Costume">
        {COSTUMES.map((c, i) => <button type="button" role="radio" aria-checked={l.costume === i} key={c.name} disabled={lvl < c.level} className={l.costume === i ? 'on' : ''} onClick={() => change((d) => { d.costume = i })}><b>{c.name}</b><span>{c.about}</span>{lvl < c.level && <em>Level {c.level}</em>}</button>)}
      </div>
      <div className="weapon-view">
        <SoldierView l={l} pace={pace} />
        <div className="attach-slot pace"><div>{(Object.keys(PACE) as (keyof typeof PACE)[]).map((k) => <button type="button" key={k} aria-pressed={pace === k} className={pace === k ? 'on' : ''} onClick={() => setPace(k)}>{k}</button>)}</div></div>
      </div>
      <div className="attach">
        <div className="attach-slot"><h3>Uniform colour</h3><div className="swatches">{UNIFORMS.map((s, i) => <button type="button" key={s.name} disabled={lvl < s.level} title={lvl < s.level ? `${s.name}, unlocks at level ${s.level}` : s.name} aria-label={s.name} className={l.uniform === i ? 'on' : ''} style={{ '--a': hex(s.c ?? 0x5a6150), '--b': hex(s.c ?? 0x5a6150) } as React.CSSProperties} onClick={() => change((d) => { d.uniform = i })}>{lvl < s.level ? s.level : ''}</button>)}</div><p>Numbers show the level that unlocks a colour. In team modes your costume stays, and your clothes take the colour of your team.</p></div>
        <div className="attach-slot"><p>Costumes change only how others see you. Every costume is equally easy to hit.</p></div>
      </div>
    </div>
  )
}

const Bar = ({ label, value, base }: { label: string; value: number; base: number }) => (
  <div className="bar"><span>{label}</span><i style={{ '--f': `${value * 100}%`, '--b': `${base * 100}%` } as React.CSSProperties} /></div>
)
/** `onChange` also tells a running match. */
export const LoadoutEditor = ({ onChange }: { onChange?: (l: Loadout) => void }) => {
  const p = useStore(profile, (v) => v), l = p.loadout, lvl = levelOf(p.xp)
  const [id, setId] = useState<WeaponId>(l.primary)
  const [tab, setTab] = useState<'Weapons' | 'Soldier'>('Weapons')
  const attach = useStore(profile, (v) => v.loadout.attach[id]) ?? NONE
  const change = (fn: (l: Loadout) => void) => { profile.update((d) => fn(d.loadout)); onChange?.(profile.value.loadout) }
  const pick = (w: WeaponId) => { setId(w); if (w !== 'c17') change((d) => { d.primary = w }) }
  const base = WEAPONS[id], w = resolveWeapon(id, sanitizeAttachments(id, attach))
  const f = (g: (c: typeof w) => number) => [Math.min(1, Math.max(0.03, g(w))), Math.min(1, Math.max(0.03, g(base)))] as const
  const bars: [string, readonly [number, number]][] = [['Damage', f((c) => (c.damage * c.pellets) / 135)], ['Fire rate', f((c) => c.rpm / 900)], ['Control', f((c) => 1 - (c.recoilUp * 0.6 + c.recoilSide) / 3.4)], ['Range', f((c) => c.range / 95)], ['Handling', f((c) => 1 - (c.adsTime - 0.1) / 0.55)], ['Mobility', f((c) => (c.speed - 0.78) / 0.24)]]
  const tabs = <div className="tabs" role="tablist">{(['Weapons', 'Soldier'] as const).map((t) => <button type="button" role="tab" key={t} aria-selected={t === tab} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</div>
  if (tab === 'Soldier') return <>{tabs}<Soldier l={l} lvl={lvl} change={change} /></>
  return <>{tabs}
    <div className="loadout">
      <div className="weapons">
        {[...PRIMARIES, 'c17' as const].map((x) => <button type="button" key={x} className={x === id ? 'on' : ''} onClick={() => pick(x)}><b>{WEAPONS[x].name}</b><span>{WEAPONS[x].cls}</span>{x === l.primary && <em>Primary</em>}{x === 'c17' && <em>Sidearm</em>}</button>)}
      </div>
      <div className="weapon-view">
        <WeaponView id={id} attach={attach} skin={l.skin} />
        <div className="bars">{bars.map(([n, [v, b]]) => <Bar key={n} label={n} value={v} base={b} />)}<p className="num">{w.mag} rounds, {w.reserve} spare, {w.shellReload ? 'one shell at a time' : `${w.reloadTac.toFixed(1)} s reload`}</p></div>
      </div>
      <div className="attach">
        {WEAPONS[id].attach.map((slot) => (
          <div key={slot} className="attach-slot"><h3>{SLOT[slot]}</h3><div>
            <button type="button" className={!attach.some((a) => ATTACHMENTS[a].slot === slot) ? 'on' : ''} onClick={() => change((d) => { d.attach[id] = attach.filter((a) => ATTACHMENTS[a].slot !== slot) })}>None</button>
            {ATTACH_IDS.filter((a) => ATTACHMENTS[a].slot === slot).map((a) => <button type="button" key={a} title={`${ATTACHMENTS[a].pro}. ${ATTACHMENTS[a].con}.`} className={attach.includes(a) ? 'on' : ''} onClick={() => change((d) => { d.attach[id] = sanitizeAttachments(id, [...attach.filter((x) => ATTACHMENTS[x].slot !== slot), a]) })}>{ATTACHMENTS[a].name}</button>)}
          </div>{attach.filter((a) => ATTACHMENTS[a].slot === slot).map((a) => <p key={a}>{ATTACHMENTS[a].pro}. {ATTACHMENTS[a].con}.</p>)}</div>
        ))}
        <div className="attach-slot"><h3>Finish</h3><div className="swatches">{SKINS.map((s, i) => <button type="button" key={s.name} disabled={lvl < s.level} title={lvl < s.level ? `${s.name}, unlocks at level ${s.level}` : s.name} aria-label={s.name} className={l.skin === i ? 'on' : ''} style={{ '--a': '#' + s.a.toString(16).padStart(6, '0'), '--b': '#' + (s.b ?? 0x1c1d1d).toString(16).padStart(6, '0') } as React.CSSProperties} onClick={() => change((d) => { d.skin = i })}>{lvl < s.level ? s.level : ''}</button>)}</div></div>
      </div>
    </div>
  </>
}
const NONE: AttachId[] = []
export const LoadoutPage = () => <Page title="Loadout" wide><LoadoutEditor /></Page>
