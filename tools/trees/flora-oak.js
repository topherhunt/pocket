/**
 * The forest oak for the flora bank: the oak lab's tree (src/oak-lab, design/pocket/flora/oak-lab.md) with its
 * strategy E cored cards, as one geometry in two layers: 0 bark, 1 the penta leaf photo. The prop material
 * alpha-tests every face, so the cards' opaque centres and rims share the one draw.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { buildOakSkeleton, buildOakWood, OAK_DEFAULTS } from '../../src/oak-lab/oak.js'
import { STRATEGIES } from '../../src/oak-lab/foliage.js'
import { tileRect } from '../../src/oak-lab/textures.js'

/** `{ object }`, a group of one mesh whose geometry carries position, normal, uv, color and texLayer. */
export function oak({ seed }) {
  // The lab roots its wood at -0.4 m; the exporter puts the lowest vertex on the ground and the engine sinks
  // trees 0.15 of their scale, so the wood here starts at -0.15 and the ground line lands on the ground.
  const skel = buildOakSkeleton({ seed, height: 10, woodHeights: OAK_DEFAULTS.woodHeights.filter((h) => h >= -0.15) })
  const wood = buildOakWood(skel)
  const { geometry: rim, opaque } = STRATEGIES.find((s) => s.id === 'E').build(skel, seed)

  const [u0, v0, u1, v1] = tileRect('penta')
  const leaves = (g) => {
    const n = g.attributes.position.count, uv = g.attributes.uv.array, out = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) { out[i * 2] = (uv[i * 2] - u0) / (u1 - u0); out[i * 2 + 1] = (uv[i * 2 + 1] - v0) / (v1 - v0) }
    const r = new THREE.BufferGeometry()
    r.setAttribute('position', g.attributes.position)
    r.setAttribute('normal', g.attributes.normal)
    r.setAttribute('uv', new THREE.BufferAttribute(out, 2))
    r.setAttribute('color', g.attributes.tint)
    r.setAttribute('texLayer', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1))
    r.setIndex(g.index)
    return r
  }
  wood.setAttribute('texLayer', new THREE.BufferAttribute(new Float32Array(wood.attributes.position.count), 1))
  const geometry = mergeGeometries([wood, leaves(opaque), leaves(rim)])
  if (!geometry) throw new Error('flora-oak: wood and foliage attributes do not match')
  const group = new THREE.Group()
  group.add(new THREE.Mesh(geometry))
  return { object: group }
}
