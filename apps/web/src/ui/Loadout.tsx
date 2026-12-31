import { useEffect, useRef, useState } from 'react'
import { AmbientLight, Box3, Color, DirectionalLight, PerspectiveCamera, PMREMGenerator, Scene, SRGBColorSpace, Vector3, WebGLRenderer, NeutralToneMapping } from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { ATTACHMENTS, ATTACH_IDS, PRIMARIES, resolveWeapon, sanitizeAttachments, WEAPONS, type AttachId, type AttachSlot, type Loadout, type WeaponId } from '@lowcam/shared'
import { loadModels } from '../core/assets'
import { useStore } from '../core/store'
import { MaterialLib } from '../rendering/materials'
import { levelOf, profile, SKINS, UNIFORMS } from '../settings/settings'
import { WeaponModel } from '../weapons/ViewModel'
import { Page } from './controls'

const SLOT: Record<AttachSlot, string> = { optic: 'Optic', muzzle: 'Muzzle', grip: 'Grip', stock: 'Stock', mag: 'Magazine', light: 'Light' }

const Preview = ({ id, attach, skin }: { id: WeaponId; attach: AttachId[]; skin: number }) => {
  const box = useRef<HTMLDivElement>(null)
  const show = useRef<((id: WeaponId, a: AttachId[], s: number) => void) | null>(null)
  const want = useRef({ id, attach, skin })
  useEffect(() => { want.current = { id, attach, skin }; show.current?.(id, attach, skin) }, [id, attach, skin])
  useEffect(() => {
    const el = box.current!
    let gl: WebGLRenderer
    try { gl = new WebGLRenderer({ antialias: true, alpha: true }) } catch { return }
    gl.setPixelRatio(Math.min(2, devicePixelRatio)); gl.outputColorSpace = SRGBColorSpace; gl.toneMapping = NeutralToneMapping
    el.append(gl.domElement)
    const scene = new Scene(), cam = new PerspectiveCamera(28, 1, 0.05, 10), mats = new MaterialLib(true, 4), probe = { value: new Color(0.85, 0.85, 0.82) }
    const pm = new PMREMGenerator(gl), room = new RoomEnvironment()
    scene.environment = pm.fromScene(room, 0.04).texture
    scene.environmentIntensity = 0.7
    const key = new DirectionalLight(0xfff0dc, 2.6), rim = new DirectionalLight(0xbcd2e6, 1.8)
    key.position.set(2, 3, 2); rim.position.set(-3, 1.5, -2)
    scene.add(key, rim, new AmbientLight(0xffffff, 0.2))
    let model: WeaponModel | null = null, raf = 0, yaw = -1.25, pitch = 0.12, drag = false, idle = 0, dead = false
    const mid = new Vector3(), size = new Vector3()
    void loadModels().then((m) => {
      if (dead) return
      show.current = (i, a, s) => {
        model?.dispose()
        model = new WeaponModel(m, mats, i, a, s, probe)
        scene.add(model.root)
        const b = new Box3().setFromObject(model.root)
        b.getCenter(mid); b.getSize(size)
      }
      const w = want.current
      show.current(w.id, w.attach, w.skin)
    })
    const frame = () => {
      raf = requestAnimationFrame(frame)
      const w = el.clientWidth, h = el.clientHeight
      if (!w || !h) return
      const pr = gl.getPixelRatio()
      if (gl.domElement.width !== Math.floor(w * pr) || gl.domElement.height !== Math.floor(h * pr)) { gl.setSize(w, h); cam.aspect = w / h; cam.updateProjectionMatrix() }
      if (!drag && ++idle > 90) yaw += 0.002
      const d = (Math.max(size.z, size.y * cam.aspect, 0.35) / 2 / Math.tan((cam.fov * Math.PI) / 360) / Math.min(cam.aspect, 3)) * 1.5
      cam.position.set(mid.x + Math.sin(yaw) * Math.cos(pitch) * -d, mid.y + Math.sin(pitch) * d, mid.z + Math.cos(yaw) * Math.cos(pitch) * d)
      cam.lookAt(mid)
      gl.render(scene, cam)
    }
    frame()
    const down = (e: PointerEvent) => { drag = true; idle = 0; el.setPointerCapture(e.pointerId) }
    const move = (e: PointerEvent) => { if (drag) { yaw += e.movementX * 0.008; pitch = Math.max(-0.9, Math.min(0.9, pitch + e.movementY * 0.006)) } }
    const up = () => { drag = false }
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    return () => {
      dead = true
      cancelAnimationFrame(raf)
      show.current = null
      model?.dispose(); mats.dispose(); room.dispose(); scene.environment?.dispose(); pm.dispose(); gl.dispose(); gl.forceContextLoss(); gl.domElement.remove()
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up)
    }
  }, [])
  return <div className="preview" ref={box} aria-label={`${WEAPONS[id].name}, drag to turn`} />
}

const Bar = ({ label, value, base }: { label: string; value: number; base: number }) => (
  <div className="bar"><span>{label}</span><i style={{ '--f': `${value * 100}%`, '--b': `${base * 100}%` } as React.CSSProperties} /></div>
)
/** `onChange` also tells a running match. */
export const LoadoutEditor = ({ onChange }: { onChange?: (l: Loadout) => void }) => {
  const p = useStore(profile, (v) => v), l = p.loadout, lvl = levelOf(p.xp)
  const [id, setId] = useState<WeaponId>(l.primary)
  const attach = useStore(profile, (v) => v.loadout.attach[id]) ?? NONE
  const change = (fn: (l: Loadout) => void) => { profile.update((d) => fn(d.loadout)); onChange?.(profile.value.loadout) }
  const pick = (w: WeaponId) => { setId(w); if (w !== 'c17') change((d) => { d.primary = w }) }
  const base = WEAPONS[id], w = resolveWeapon(id, sanitizeAttachments(id, attach))
  const f = (g: (c: typeof w) => number) => [Math.min(1, Math.max(0.03, g(w))), Math.min(1, Math.max(0.03, g(base)))] as const
  const bars: [string, readonly [number, number]][] = [['Damage', f((c) => (c.damage * c.pellets) / 135)], ['Fire rate', f((c) => c.rpm / 900)], ['Control', f((c) => 1 - (c.recoilUp * 0.6 + c.recoilSide) / 3.4)], ['Range', f((c) => c.range / 95)], ['Handling', f((c) => 1 - (c.adsTime - 0.1) / 0.55)], ['Mobility', f((c) => (c.speed - 0.78) / 0.24)]]
  return (
    <div className="loadout">
      <div className="weapons">
        {[...PRIMARIES, 'c17' as const].map((x) => <button type="button" key={x} className={x === id ? 'on' : ''} onClick={() => pick(x)}><b>{WEAPONS[x].name}</b><span>{WEAPONS[x].cls}</span>{x === l.primary && <em>Primary</em>}{x === 'c17' && <em>Sidearm</em>}</button>)}
      </div>
      <div className="weapon-view">
        <Preview id={id} attach={attach} skin={l.skin} />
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
        <div className="attach-slot"><h3>Uniform</h3><div className="swatches">{UNIFORMS.map((s, i) => <button type="button" key={s.name} disabled={lvl < s.level} title={lvl < s.level ? `${s.name}, unlocks at level ${s.level}` : s.name} aria-label={s.name} className={l.uniform === i ? 'on' : ''} style={{ '--a': '#' + (s.c ?? 0x4d5346).toString(16).padStart(6, '0'), '--b': '#' + (s.c ?? 0x4d5346).toString(16).padStart(6, '0') } as React.CSSProperties} onClick={() => change((d) => { d.uniform = i })}>{lvl < s.level ? s.level : ''}</button>)}</div><p>Seen in Free For All. Team modes use team colours. Numbers show the level that unlocks a colour.</p></div>
      </div>
    </div>
  )
}
const NONE: AttachId[] = []
export const LoadoutPage = () => <Page title="Loadout" wide><LoadoutEditor /></Page>
