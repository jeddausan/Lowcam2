import { Group, type AnimationClip, type Object3D } from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'

const url = (p: string) => new URL(`assets/${p}`, document.baseURI).href
export const assetUrl = url

/** Geometry shared by the whole session. Loaded once, never disposed. */
export class Models {
  private static cache = new Map<string, Promise<GLTF>>()
  static load(name: 'props' | 'weapons' | 'operator'): Promise<GLTF> {
    let p = this.cache.get(name)
    if (!p) {
      p = new GLTFLoader().loadAsync(url(`models/${name}.glb`))
      // A failed download must not be remembered.
      p.catch(() => this.cache.delete(name))
      this.cache.set(name, p)
    }
    return p
  }
}
export interface ModelSet { props: Object3D; weapons: Object3D; operator: Group; clips: AnimationClip[] }
export const loadModels = async (): Promise<ModelSet> => {
  const [p, w, o] = await Promise.all([Models.load('props'), Models.load('weapons'), Models.load('operator')])
  return { props: p.scene, weapons: w.scene, operator: o.scene, clips: o.animations }
}
export const nodeOf = (root: Object3D, name: string): Object3D => {
  const n = root.getObjectByName(name)
  if (!n) throw new Error(`Model part "${name}" is missing`)
  return n
}
