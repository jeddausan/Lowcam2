import {
  AmbientLight, BackSide, Color, DirectionalLight, FogExp2, Mesh, PCFShadowMap, PerspectiveCamera, PMREMGenerator, PointLight, Scene, ShaderMaterial, SphereGeometry, SpotLight, Vector3, WebGLRenderer, type Texture,
} from 'three'
import type { Atmosphere } from '@lowcam/shared'
import type { Settings } from '../settings/settings'
import { BodycamPass } from './BodycamPass'
import { sunHaze } from './materials'

const sky = (a: Atmosphere) => new ShaderMaterial({
  side: BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new Color(a.skyTop) }, hor: { value: new Color(a.skyHorizon) }, sun: { value: new Color(a.sun).multiplyScalar(a.sunPower) }, dir: { value: new Vector3(...a.sunDir).normalize() }, cover: { value: a.rain ? 0.95 : a.ambience === 'forest' ? 0.7 : 0.45 } },
  vertexShader: 'varying vec3 d; void main() { d = position; vec4 p = projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0); gl_Position = p.xyww; }',
  fragmentShader: `varying vec3 d; uniform vec3 top, hor, sun, dir; uniform float cover;
    float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
    float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
    void main() { vec3 v = normalize(d); float y = max(v.y, 0.0);
      vec3 c = mix(hor, top, pow(y, 0.55));
      vec2 q = v.xz / (y + 0.18) * 1.3; float f = n(q) * 0.5 + n(q * 2.1) * 0.27 + n(q * 4.3) * 0.15 + n(q * 9.0) * 0.08;
      float s = max(dot(v, dir), 0.0), m = smoothstep(0.92 - cover, 1.2 - cover * 0.6, f) * smoothstep(0.0, 0.22, y);
      // Clouds: bright where thin and near the sun, darker in the middle
      vec3 lit = hor * 1.15 + sun * (0.035 + 0.1 * pow(s, 5.0)), body = mix(top, hor, 0.45) * 0.9;
      c = mix(c, mix(lit, body, smoothstep(0.45, 0.95, f)), m * 0.9); c += sun * (pow(s, 900.0) * 3.0 + pow(s, 60.0) * 0.12 + pow(s, 8.0) * 0.06) * (1.0 - cover * 0.7);
      gl_FragColor = vec4(c, 1.0); }`,
})

/** Owns the WebGL context, the world scene, the viewmodel scene and all real lights. */
export class Renderer {
  readonly gl: WebGLRenderer
  readonly scene = new Scene()
  readonly view = new Scene()
  readonly camera = new PerspectiveCamera(78, 1, 0.05, 260)
  readonly pass: BodycamPass
  readonly sun: DirectionalLight
  readonly viewSun: DirectionalLight
  readonly torches: SpotLight[] = []
  readonly flashes: PointLight[] = []
  readonly viewFlash = new PointLight(0xffb066, 0, 3, 1.5)
  /** Resolution factor chosen by the adaptive governor. */
  dynamic = 1
  /** Highest factor that has not proved too slow on this device. */
  private ceiling = 1
  private env: Texture | null = null
  private readonly skyMesh: Mesh
  private slow = 0
  private frameNo = 0
  private fast = 0
  private readonly onResize = () => this.resize()

  constructor(canvas: HTMLCanvasElement, atm: Atmosphere, private s: Settings) {
    const q = s.graphics.quality
    this.gl = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false })
    this.gl.info.autoReset = false
    this.gl.shadowMap.enabled = s.graphics.shadows && atm.sunPower > 0
    this.gl.shadowMap.type = PCFShadowMap
    this.gl.shadowMap.autoUpdate = false
    this.pass = new BodycamPass(s.graphics.antialias ? (q === 'high' ? 4 : q === 'medium' ? 4 : 2) : 0, q)

    this.skyMesh = new Mesh(new SphereGeometry(1, 24, 12), sky(atm))
    this.skyMesh.frustumCulled = false
    this.skyMesh.renderOrder = 10
    this.scene.add(this.skyMesh)
    sunHaze.color.value.set(atm.sun).multiplyScalar(atm.rain ? 0 : atm.sunPower * 0.13)
    this.scene.fog = new FogExp2(atm.fog, atm.fogDensity)

    this.sun = new DirectionalLight(atm.sun, atm.sunPower)
    const size = q === 'high' ? 34 : q === 'medium' ? 28 : 20
    const c = this.sun.shadow.camera
    c.left = c.bottom = -size; c.right = c.top = size; c.near = 1; c.far = 120
    this.sun.shadow.mapSize.setScalar(q === 'high' ? 2048 : q === 'medium' ? 1536 : 1024)
    this.sun.shadow.bias = -0.0006
    this.sun.shadow.normalBias = 0.035
    this.sun.castShadow = this.gl.shadowMap.enabled
    this.sunDir.set(...atm.sunDir).normalize()
    this.scene.add(this.sun, this.sun.target)
    this.viewSun = new DirectionalLight(atm.sun, atm.sunPower)
    this.view.add(this.viewSun, this.viewSun.target, new AmbientLight(0xffffff, 0.1), this.viewFlash)

    // A fixed set of lights: changing the number would force shader rebuilds in the middle of a fight.
    for (let i = 0; i < (q === 'low' ? 1 : 3); i++) {
      const t = new SpotLight(0xf4f1e6, 0, 26, 0.36, 0.7, 1.4)
      this.torches.push(t)
      this.scene.add(t, t.target)
    }
    for (let i = 0; i < (q === 'low' ? 1 : 2); i++) { const p = new PointLight(0xffa860, 0, 11, 1.6); this.flashes.push(p); this.scene.add(p) }

    const pm = new PMREMGenerator(this.gl), es = new Scene(), m = new Mesh(new SphereGeometry(10, 24, 12), sky(atm))
    es.add(m)
    this.env = pm.fromScene(es, 0.02, 0.1, 50).texture
    this.scene.environment = this.view.environment = this.env
    this.scene.environmentIntensity = this.view.environmentIntensity = 0.5
    m.geometry.dispose(); m.material.dispose(); pm.dispose()

    // Phones start in the middle and rise within seconds if they keep up
    if (q === 'low' && s.graphics.adaptive) this.dynamic = 0.8
    window.addEventListener('resize', this.onResize)
    window.visualViewport?.addEventListener('resize', this.onResize)
    this.resize()
  }
  private readonly sunDir = new Vector3()

  get pixelRatio() {
    const q = this.s.graphics.quality, cap = q === 'high' ? 2 : q === 'medium' ? 1.75 : 1.5
    return Math.min(window.devicePixelRatio || 1, cap) * this.s.graphics.scale * (q === 'low' ? 0.9 : 1) * this.dynamic
  }
  applySettings(s: Settings) { this.s = s; this.resize() }
  resize() {
    const w = window.innerWidth, h = window.innerHeight, pr = this.pixelRatio
    this.gl.setPixelRatio(pr)
    this.gl.setSize(w, h, false)
    this.pass.resize(Math.max(2, Math.floor(w * pr)), Math.max(2, Math.floor(h * pr)))
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }
  /** Lowers the resolution when frames take too long and raises it again when there is room. */
  govern(dt: number) {
    if (!this.s.graphics.adaptive) { if (this.dynamic !== 1) { this.dynamic = 1; this.resize() } return }
    const target = this.s.graphics.quality === 'low' ? 1 / 42 : 1 / 52
    if (dt > target) { this.slow += dt; this.fast = 0 } else { this.fast += dt; this.slow = Math.max(0, this.slow - dt * 2) }
    // Slow phones may go as low as they did before the base resolution was raised
    const floor = this.s.graphics.quality === 'low' ? 0.3 : 0.45
    if (this.slow > 1 && this.dynamic > floor) { this.dynamic = Math.max(floor, this.dynamic - (dt > target * 1.6 ? 0.2 : 0.1)); this.slow = 0; this.ceiling = this.dynamic + 0.05; this.resize() }
    if (this.fast > 30) this.ceiling = 1
    if (this.fast > 3 && this.dynamic < this.ceiling) { this.dynamic = Math.min(this.ceiling, this.dynamic + 0.1); this.fast = 0; this.resize() }
  }
  render(time: number, viewVisible: boolean, sunlit: number) {
    const cam = this.camera, gl = this.gl
    // Shadow frustum follows the player in texel steps, so edges do not crawl
    const step = 0.5
    const x = Math.round((cam.position.x - Math.sin(cam.rotation.y) * 10) / step) * step, z = Math.round((cam.position.z - Math.cos(cam.rotation.y) * 10) / step) * step
    this.sun.target.position.set(x, 0, z)
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir, 60)
    this.viewSun.position.copy(this.sunDir).multiplyScalar(5).add(cam.position)
    this.viewSun.target.position.copy(cam.position)
    this.viewSun.intensity = this.sun.intensity * sunlit
    cam.updateMatrixWorld()
    sunHaze.dir.value.copy(this.sunDir).transformDirection(cam.matrixWorldInverse)
    this.skyMesh.position.copy(cam.position)
    // Drawing every shadow caster again is expensive, and nobody sees that shadows move a little less often
    const every = { low: 3, medium: 2, high: 1 }[this.s.graphics.quality]
    if (this.frameNo++ % every === 0) gl.shadowMap.needsUpdate = true
    gl.info.reset()
    gl.setRenderTarget(this.pass.target)
    gl.autoClear = true
    gl.render(this.scene, cam)
    if (viewVisible) {
      gl.autoClear = false
      gl.clearDepth()
      const near = cam.near
      cam.near = 0.01
      cam.updateProjectionMatrix()
      gl.render(this.view, cam)
      cam.near = near
      cam.updateProjectionMatrix()
      gl.autoClear = true
    }
    this.pass.render(gl, time, this.s)
  }
  dispose() {
    window.removeEventListener('resize', this.onResize)
    window.visualViewport?.removeEventListener('resize', this.onResize)
    this.pass.dispose()
    this.env?.dispose()
    this.skyMesh.geometry.dispose();
    (this.skyMesh.material as ShaderMaterial).dispose()
    this.sun.dispose()
    this.gl.dispose()
    this.gl.forceContextLoss()
  }
}
