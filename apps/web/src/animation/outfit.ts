import { BufferAttribute, BufferGeometry, Color, type Mesh, type Object3D, type SkinnedMesh } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { tintOf } from '../rendering/materials'
import { COSTUMES, UNIFORMS } from '../settings/settings'

export interface Look { costume: number; uniform: number }
export const lookKey = (l: Look) => `${l.costume}|${l.uniform}`

/** Geometry per surface, shared by everybody who wears the same. Small, and only a handful per match. */
const cache = new Map<string, Map<string, BufferGeometry>>()

/** Body and gear of a costume as one mesh per surface (cloth, rubber, metal ...), with all tints as vertex colours. */
export const outfit = (model: Object3D, look: Look): Map<string, BufferGeometry> => {
  const set = COSTUMES[look.costume] ? look.costume : 0, paint = UNIFORMS[look.uniform]?.c ?? null, key = `${set}|${paint}`
  const old = cache.get(key)
  if (old) return old
  const parts = new Map<string, BufferGeometry[]>()
  model.traverse((o) => {
    const mesh = o as SkinnedMesh
    if (!mesh.isSkinnedMesh || ![mesh.name, mesh.parent?.name].some((n) => n === 'base' || n === `c${set}`)) return
    const spec = ((mesh as Mesh).material as { name: string }).name, [id = '', , flag = ''] = spec.split(':'), uniform = flag === 'uniform'
    const tint = uniform && paint !== null ? tintOf(`${id}:${paint.toString(16).padStart(6, '0')}`) : tintOf(spec), src = mesh.geometry, n = src.attributes.position!.count, ao = src.attributes.color
    const g = new BufferGeometry(), col = new Float32Array(n * 4), c = new Color()
    for (let i = 0; i < n; i++) { c.copy(tint).multiplyScalar(ao ? ao.getX(i) : 1); col.set([c.r, c.g, c.b, uniform ? 1 : 0], i * 4) }
    for (const a of ['position', 'normal', 'uv', 'skinIndex', 'skinWeight']) g.setAttribute(a, src.attributes[a]!)
    g.setAttribute('color', new BufferAttribute(col, 4))
    g.setIndex(src.index)
    const kind = uniform || !flag ? id : `${id}:${flag}`
    if (!parts.has(kind)) parts.set(kind, [])
    parts.get(kind)!.push(g)
  })
  const out = new Map([...parts].map(([k, list]) => [k, mergeGeometries(list)]))
  cache.set(key, out)
  return out
}
