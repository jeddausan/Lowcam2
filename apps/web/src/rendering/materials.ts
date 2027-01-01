import {
  Color, LinearMipmapLinearFilter, MeshBasicMaterial, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector2, Vector3, type Material, type Mesh, type Object3D, type Texture, type WebGLProgramParametersWithUniforms,
} from 'three'
import type { MatId } from '@lowcam/shared'
import { assetUrl } from '../core/assets'

/** Metres covered by one repetition, normal strength, metalness. */
const TEX: Record<MatId, [size: number, normal: number, metal: number]> = {
  concrete: [3.2, 0.7, 0], concrete_dark: [3.2, 0.7, 0], brick: [1.5, 1, 0], plaster: [3, 0.6, 0], tile: [2.4, 0.7, 0], asphalt: [4, 0.9, 0], gravel: [2.2, 1, 0], grass: [2.6, 1, 0], dirt: [2.6, 1, 0],
  sandbag: [0.6, 1, 0], metal: [1.4, 0.4, 0.55], corrugated: [2, 1, 0.45], rust: [1.8, 0.9, 0.3], grate: [0.8, 1, 0.55], roof: [2, 0.9, 0.35], wood: [0.9, 0.8, 0], planks: [1.7, 1, 0], cardboard: [0.8, 0.5, 0],
  foliage: [1.2, 1, 0], glass: [1, 0, 0], rubber: [0.7, 0.6, 0], cloth: [0.5, 0.8, 0],
}
/** Where baked light comes from: a vertex attribute, an instance attribute, or one probe uniform for moving things. */
export type LightSource = 'vertex' | 'instance' | 'probe'
export interface Probe { value: Color }

/** Light from behind traces the outline of people and weapons, so that they stand out from the background. */
const RIM = `\n float rim = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
 reflectedLight.indirectDiffuse += vBake * (0.25 + 0.75 * saturate(normal.y + 0.35)) * rim * rim * rim * 0.34;`

/** Shared by every material: lights that hang on a wall switch. */
export const switchedLights = { value: 1 }

/** Haze glows where one looks towards the sun. `dir` is in view space and set every frame. */
export const sunHaze = { dir: { value: new Vector3(0, 1, 0) }, color: { value: new Color(0, 0, 0) } }
const HAZE = `#ifdef USE_FOG
  float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
  float toSun = max(dot(-normalize(vViewPosition), uSunV), 0.0);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor + uSunC * (toSun * toSun * 0.35 + pow(toSun, 9.0) * 0.65), fogFactor);
#endif`

/** Large-scale stains in world space, so that repeated textures do not look repeated. */
const NOISE = `
  float hW(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float nW(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hW(i), hW(i + vec3(1, 0, 0)), f.x), mix(hW(i + vec3(0, 1, 0)), hW(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hW(i + vec3(0, 0, 1)), hW(i + vec3(1, 0, 1)), f.x), mix(hW(i + vec3(0, 1, 1)), hW(i + 1.0), f.x), f.y), f.z); }`
const STAINS = 'varying vec3 vW;' + NOISE
const patch = (m: MeshStandardMaterial, src: LightSource, probe?: Probe, splat?: Texture, stain: 'none' | 'cheap' | 'dirt' | 'rust' = 'none') => {
  m.onBeforeCompile = (s: WebGLProgramParametersWithUniforms) => {
    s.uniforms.uSwitched = switchedLights
    s.uniforms.uSunV = sunHaze.dir
    s.uniforms.uSunC = sunHaze.color
    const fine = stain === 'dirt' || stain === 'rust'
    if (probe) s.uniforms.uProbe = probe
    if (splat) s.uniforms.uSplat = { value: splat }
    const attr = src === 'probe' ? 'uniform vec3 uProbe;' : 'attribute vec3 aBake; attribute vec3 aLamp;'
    s.vertexShader = `uniform float uSwitched; ${fine ? 'varying vec3 vW;' : ''} ${stain === 'cheap' ? 'varying float vStain;' + NOISE : ''} ${attr} varying vec3 vBake; ${splat ? 'attribute float aSplat; varying float vSplat;' : ''}\n` + s.vertexShader.replace('#include <fog_vertex>', `#include <fog_vertex>
      ${src === 'probe' ? 'vBake = uProbe;' : 'vBake = aBake + aLamp * uSwitched;'}
      ${src === 'vertex' ? '' : 'vBake *= 0.78 + 0.22 * (transformedNormal * mat3(viewMatrix)).y;'}
      ${fine ? 'vW = position;' : ''} ${stain === 'cheap' ? 'vStain = 0.8 + 0.38 * (nW(position * vec3(0.45, 0.8, 0.45)) * 0.6 + nW(position * vec3(1.1, 0.9, 1.1) + 9.0) * 0.4);' : ''} ${splat ? 'vSplat = aSplat;' : ''}`)
    s.fragmentShader = `uniform vec3 uSunV, uSunC; ${fine ? STAINS : ''} ${stain === 'cheap' ? 'varying float vStain;' : ''} varying vec3 vBake; ${splat ? 'varying float vSplat; uniform sampler2D uSplat;' : ''}\n` + s.fragmentShader
      .replace('#include <map_fragment>', splat ? `vec4 tA = texture2D(map, vMapUv); vec4 tB = texture2D(uSplat, vMapUv);
        float k = clamp((vSplat - 0.5) * 2.4 + 0.5 + (tB.g - tA.g) * 1.6, 0.0, 1.0); diffuseColor *= mix(tA, tB, k);` : `#include <map_fragment>
        ${stain === 'cheap' ? 'diffuseColor.rgb *= vStain;' : ''}
        ${!fine ? '' : `float st = nW(vW * vec3(0.45, 0.8, 0.45)) * 0.6 + nW(vW * vec3(1.7, 1.1, 1.7) + 9.0) * 0.4; diffuseColor.rgb *= 0.78 + 0.42 * st;`}
        ${stain === 'rust' ? 'float ru = smoothstep(0.6, 0.76, nW(vW * vec3(1.9, 0.5, 1.9) + 31.0) * 0.55 + nW(vW * vec3(9.0, 1.6, 9.0)) * 0.27 + st * 0.22); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.1, 0.5, 0.27), ru * 0.85);' : ''}`)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.indirectDiffuse += vBake * BRDF_Lambert(material.diffuseColor);\n reflectedLight.indirectSpecular *= clamp(dot(vBake, vec3(0.6)), 0.05, 1.0);' + (src === 'probe' ? RIM : ''))
      .replace('#include <fog_fragment>', HAZE)
  }
  m.customProgramCacheKey = () => src + (splat ? 's' : '') + stain
}

export class MaterialLib {
  private readonly tex = new Map<string, Texture>()
  private readonly mats = new Map<string, Material>()
  private readonly loader = new TextureLoader()
  private pending: Promise<unknown>[] = []
  constructor(readonly detailed: boolean, private readonly anisotropy: number) {}

  private texture(id: string, kind: 'a' | 'n' | 'r'): Texture {
    const key = `${id}_${kind}`
    let t = this.tex.get(key)
    if (!t) {
      let done!: () => void
      this.pending.push(new Promise<void>((r) => { done = r }))
      t = this.loader.load(assetUrl(`textures/${key}.webp`), done, undefined, () => { console.error('Texture missing:', key); done() })
      t.wrapS = t.wrapT = RepeatWrapping
      t.minFilter = LinearMipmapLinearFilter
      t.anisotropy = this.anisotropy
      if (kind === 'a') t.colorSpace = SRGBColorSpace
      const size = TEX[id as MatId][0]
      t.repeat.set(1 / size, 1 / size)
      this.tex.set(key, t)
    }
    return t
  }
  /** Resolves when all textures requested so far have arrived. */
  async ready() { await Promise.all(this.pending); this.pending = [] }

  /** Same look with the tint as a vertex colour, so that surfaces of every tint can share one mesh. */
  tinted(spec: string, src: LightSource): { key: string; color: Color } {
    const [id = 'concrete', , flag = ''] = spec.split(':')
    if (flag === 'lamp' || flag === 'screen') return { key: spec, color: new Color(1, 1, 1) }
    const own = this.get(spec, src) as MeshStandardMaterial, key = `${id}:tinted:${flag}`
    if (!this.mats.has(`${key}|${src}`)) {
      const m = own.clone()
      m.onBeforeCompile = own.onBeforeCompile
      m.customProgramCacheKey = own.customProgramCacheKey
      m.color.set(1, 1, 1)
      m.vertexColors = true
      m.name = key
      this.mats.set(`${key}|${src}`, m)
    }
    return { key, color: own.color }
  }
  /** `spec` is `<texture>:<hex tint>[:flag]`, the naming used by the Blender scripts and the maps. */
  get(spec: string, src: LightSource, probe?: Probe): Material {
    const key = `${spec}|${src}`
    if (!probe) { const m = this.mats.get(key); if (m) return m }
    const [id = 'concrete', hex = 'ffffff', flag = ''] = spec.split(':') as [MatId, string, string]
    const color = new Color('#' + (hex || 'ffffff'))
    let m: Material
    if (flag === 'lamp') m = new MeshBasicMaterial({ color: color.multiplyScalar(4) })
    else if (flag === 'screen') m = new MeshBasicMaterial({ color: color.multiplyScalar(0.9) })
    else {
      const [, normal, metal] = TEX[id] ?? TEX.concrete
      const lens = flag === 'lens'
      const std = new MeshStandardMaterial({ color, metalness: lens ? 0.2 : flag === 'gun' || flag === 'skin' ? 0.62 : metal, roughness: lens ? 0.08 : 1, envMapIntensity: lens ? 1.6 : 1 })
      if (!lens) {
        std.map = this.texture(id, 'a')
        std.roughnessMap = this.texture(id, 'r')
        if (this.detailed) { std.normalMap = this.texture(id, 'n'); std.normalScale = new Vector2(normal, normal) }
        // Textures carry a mid-grey base; tints were chosen for the final colour.
        if (hex !== 'ffffff') std.color.multiplyScalar(id === 'metal' || id === 'cloth' ? 1.7 : id === 'rubber' ? 3.4 : 1.15)
      }
      if (flag === 'mesh') { std.transparent = true; std.opacity = 0.42; std.depthWrite = false }
      patch(std, src, probe, undefined, src !== 'vertex' ? 'none' : !this.detailed ? 'cheap' : id === 'corrugated' ? 'rust' : 'dirt')
      m = std
    }
    m.name = spec
    if (!probe) this.mats.set(key, m)
    return m
  }
  terrain(a: MatId, b: MatId): Material {
    const m = (this.get(a, 'vertex') as MeshStandardMaterial).clone()
    patch(m, 'vertex', undefined, this.texture(b, 'a'))
    this.mats.set('terrain', m)
    return m
  }
  /** Replaces the placeholder materials of an imported model. */
  dress(root: Object3D, probe: Probe, recolor?: (flag: string) => number | null | undefined) {
    const own = new Map<string, Material>()
    root.traverse((o) => {
      const mesh = o as Mesh
      if (!mesh.isMesh) return
      const src = mesh.userData.spec ??= Array.isArray(mesh.material) ? mesh.material.map((x) => x.name) : mesh.material.name
      const make = (spec: string) => {
        const c = recolor?.(spec.split(':')[2] ?? '')
        const full = c == null ? spec : `${spec.split(':')[0]}:${c.toString(16).padStart(6, '0')}:${spec.split(':')[2]}`
        let m = own.get(full)
        if (!m) own.set(full, (m = this.get(full, 'probe', probe)))
        return m
      }
      mesh.material = Array.isArray(src) ? src.map(make) : make(src)
    })
    return () => own.forEach((m) => m.dispose())
  }
  dispose() {
    this.tex.forEach((t) => t.dispose())
    this.mats.forEach((m) => m.dispose())
  }
}
