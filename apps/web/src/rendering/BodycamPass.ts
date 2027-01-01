import { GLSL3, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, PlaneGeometry, RawShaderMaterial, Scene, Vector2, WebGLRenderTarget, type WebGLRenderer } from 'three'
import type { Settings } from '../settings/settings'

const VERT = /* glsl */ `in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`
const FRAG = /* glsl */ `precision highp float;
in vec2 vUv; out vec4 outColor;
uniform sampler2D tScene; uniform vec2 uRes, uBlur; uniform float uTime, uExposure, uDistort, uChroma, uGrain, uVignette, uCompress, uHurt, uFlash, uDead, uGlow, uClear; uniform bool uFx;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// Filmic curve (Hill's ACES approximation), lifted so that mid-grey stays mid-grey
vec3 tone(vec3 c) { c *= 1.85; vec3 a = c * (c + 0.0245786) - 0.000090537; vec3 b = c * (0.983729 * c + 0.432951) + 0.238081; return clamp(a / b, 0.0, 1.0); }
vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
vec2 lens(vec2 uv, float k) {
  vec2 p = uv * 2.0 - 1.0; float asp = uRes.x / uRes.y; vec2 q = vec2(p.x * asp, p.y) / length(vec2(asp, 1.0));
  float r2 = dot(q, q);
  // Barrel distortion, scaled so that the corners stay inside the picture
  return (p * (1.0 + k * r2) / (1.0 + k)) * 0.5 + 0.5;
}
vec3 fetch(vec2 uv) { return texture(tScene, uv).rgb; }
// Clear picture: more contrast and colour, warm lights against cool shadows
vec3 grade(vec3 c) {
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.2 * uClear);
  // Deep shadows stay readable: nobody should be able to hide in plain black
  c += uClear * 0.006 * (1.0 - c) * (1.0 - c);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722)), sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = mix(vec3(l), c, 1.0 + uClear * 0.14 * (1.0 - sat));
  return max(c * mix(vec3(1.0), mix(vec3(0.94, 1.0, 1.07), vec3(1.045, 1.0, 0.95), smoothstep(0.08, 0.6, l)), uClear), 0.0);
}
// Edges regain what the lower resolution took; limited, so that bright edges do not get halos
vec3 sharp(vec2 uv, vec3 c) {
  vec2 d = 1.0 / uRes; vec3 a = fetch(uv + vec2(d.x, 0.0)), b = fetch(uv - vec2(d.x, 0.0)), e = fetch(uv + vec2(0.0, d.y)), f = fetch(uv - vec2(0.0, d.y));
  return clamp(c + (c - (a + b + e + f) * 0.25) * 0.55 * uClear, min(c, min(min(a, b), min(e, f))), max(c, max(max(a, b), max(e, f))));
}
void main() {
  if (!uFx) { outColor = vec4(srgb(grade(tone(sharp(vUv, fetch(vUv)) * uExposure))), 1.0); return; }
  float k = uDistort * 0.42;
  vec2 uv = lens(vUv, k), c = uv - 0.5;
  float edge = dot(c, c);
  // Compression: macroblocks that become visible in motion and in the dark
  vec2 px = floor(uv * uRes), blk = floor(px / 8.0);
  float n = hash(blk + floor(uTime * 12.0));
  float mot = clamp(length(uBlur) * 26.0, 0.0, 1.0);
  uv += (n > 1.0 - uCompress * (0.03 + 0.22 * mot) ? (hash(blk * 1.7 + floor(uTime * 12.0)) - 0.5) * 5.0 : 0.0) / uRes * vec2(1.0, 0.35);
  vec3 col = vec3(0.0);
  float ca = uChroma * (0.0012 + edge * 0.011);
  float j = hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5;
  for (int i = 0; i < SAMPLES; i++) {
    vec2 o = uBlur * ((float(i) + 0.5 + j) / float(SAMPLES) - 0.5);
    col += uChroma > 0.02 ? vec3(fetch(uv + o + c * ca).r, fetch(uv + o).g, fetch(uv + o - c * ca).b) : fetch(uv + o);
  }
  col /= float(SAMPLES);
  if (uClear > 0.0) col = sharp(uv, col);
  if (uGlow > 0.0) { vec3 g = textureLod(tScene, uv, 4.5).rgb * 0.6 + textureLod(tScene, uv, 6.0).rgb * 0.4; col += max(g - 0.9 / uExposure, 0.0) * uGlow; }
  // Chroma is stored at a quarter of the resolution, as in any cheap recorder
  vec3 low = textureLod(tScene, (floor(uv * uRes / 8.0) + 0.5) * 8.0 / uRes, 2.5).rgb;
  float ly = dot(low, vec3(0.299, 0.587, 0.114)), cy = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(col, max(vec3(0.0), vec3(cy) + (low - ly) * min(2.0, cy / (ly + 0.02))), uCompress * 0.45);
  col = tone(col * uExposure);
  col = grade(col);
  col = mix(vec3(dot(col, vec3(0.299, 0.587, 0.114))), col, mix(0.9, 1.0, uClear) - 0.5 * uDead);
  col = mix(col * vec3(1.0, 1.005, 0.975) + vec3(0.004, 0.006, 0.008), col, uClear);
  vec2 v = (vUv - 0.5) * vec2(1.0, 0.92);
  float r = length(v) * 1.42;
  col *= 1.0 - uVignette * smoothstep(0.45, 1.12, r) * 0.85;
  col = mix(col, vec3(0.32, 0.015, 0.01) * (0.5 + col), uHurt * smoothstep(0.25, 1.0, r));
  col = mix(col, vec3(1.0), uFlash);
  // Sensor noise and quantisation happen on the encoded picture, so shadows are not swamped by them
  col = srgb(col);
  float y = dot(col, vec3(0.333));
  float gr = hash(gl_FragCoord.xy + fract(uTime * 7.13) * 311.0) + hash(gl_FragCoord.yx + fract(uTime * 3.7) * 173.0) - 1.0;
  col += gr * uGrain * 0.085 * (1.0 - 0.6 * y);
  float q = mix(255.0, 52.0, uCompress * 0.6);
  col = floor(col * q + hash(px + 3.0)) / q;
  outColor = vec4(col, 1.0);
}`

/** Strength of the lens. Markers on the screen need it too. */
export const lensOf = (s: Settings) => (s.graphics.post ? s.bodycam.distortion * (s.graphics.look === 'clear' ? 0.45 : 1) : 0)

/** Draws the HDR scene to the screen through the simulated chest camera. */
export class BodycamPass {
  readonly target: WebGLRenderTarget
  private readonly scene = new Scene()
  private readonly cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly mat: RawShaderMaterial
  private readonly quad: Mesh
  readonly blur = new Vector2()
  hurt = 0
  flash = 0
  dead = 0
  exposure = 1

  constructor(samples: number, quality: Settings['graphics']['quality']) {
    this.target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples, depthBuffer: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true })
    const u = (value: unknown) => ({ value })
    this.mat = new RawShaderMaterial({
      glslVersion: GLSL3, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, defines: { SAMPLES: quality === 'high' ? 8 : quality === 'medium' ? 5 : 2 },
      uniforms: { tScene: u(this.target.texture), uRes: u(new Vector2(4, 4)), uBlur: u(this.blur), uTime: u(0), uExposure: u(1), uDistort: u(0), uChroma: u(0), uGrain: u(0), uVignette: u(0), uCompress: u(0), uHurt: u(0), uFlash: u(0), uDead: u(0), uGlow: u(0), uClear: u(0), uFx: u(true) },
    })
    this.quad = new Mesh(new PlaneGeometry(2, 2), this.mat)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
  }
  resize(w: number, h: number) {
    this.target.setSize(w, h);
    (this.mat.uniforms.uRes!.value as Vector2).set(w, h)
  }
  render(r: WebGLRenderer, time: number, s: Settings) {
    const u = this.mat.uniforms, b = s.bodycam, on = s.graphics.post, clear = s.graphics.look === 'clear'
    // The clear picture keeps a hint of the camera
    const k = clear ? 0.25 : 1
    const set = (k: string, v: unknown) => { u[k]!.value = v }
    set('uTime', time % 100); set('uExposure', this.exposure); set('uDistort', lensOf(s)); set('uChroma', clear ? 0 : b.chroma); set('uGrain', b.grain * k); set('uVignette', b.vignette * (clear ? 0.55 : 1)); set('uCompress', clear ? 0 : b.compression); set('uClear', clear ? 1 : 0)
    set('uHurt', this.hurt); set('uFlash', this.flash); set('uDead', this.dead); set('uGlow', clear ? 0.5 : s.graphics.quality === 'low' ? 0 : 0.35); set('uFx', on)
    r.setRenderTarget(null)
    r.render(this.scene, this.cam)
  }
  dispose() { this.target.dispose(); this.mat.dispose(); this.quad.geometry.dispose() }
}
