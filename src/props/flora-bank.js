import THREE from '../three-instance.js'
import { FLORA_LAYERS } from '../textures.js'
import { bakeImpostor } from './impostor.js'
import { CARD_EXPOSURE } from './tree-bank.js'

// The biome flora (design/pocket/flora/species.md) as prop-material geometry, one mesh per species, plus
// a far card per species for the shared LitterCards pool. public/flora/ is written by
// tools/trees/flora-export.mjs; its layers are registered in textures.js FLORA_LAYERS.

/**
 * Every species' geometry, metres with its foot on the origin, each `{ id, biome, geometry, height, radius }`.
 * Attributes are the prop material's: position, normal, uvProj, color, texLayer (shared layer) and a zero
 * `hem`, so the tree arena's frayed material compiles against it.
 */
export async function loadFloraBank() {
  const meta = await (await fetch('flora/flora.json')).json()
  return Promise.all(Object.entries(meta).map(async ([id, m]) => {
    const layers = FLORA_LAYERS[id]
    if (!layers) throw new Error(`flora-bank: ${id} is in flora.json but has no FLORA_LAYERS entry`)
    if (layers.length !== m.layers.length) throw new Error(`flora-bank: ${id} exports ${m.layers.length} layers, FLORA_LAYERS has ${layers.length}`)
    const res = await fetch(`flora/${id}.bin`)
    if (!res.ok) throw new Error(`flora-bank: ${id}.bin: ${res.status}`)
    return { id, biome: m.biome, height: m.height, radius: m.radius, geometry: decode(await res.arrayBuffer(), m, layers) }
  }))
}

// The bin, in order: position f32x3, uv f32x2, index u16 (u32 when `wideIndex`), normal i8x3, color u8x3, texLayer u8.
function decode(buf, { vertices: v, indices: n, wideIndex }, layers) {
  let at = 0
  const take = (Type, count) => { const a = new Type(buf, at, count); at += a.byteLength; return a }
  const position = take(Float32Array, v * 3)
  const uv = take(Float32Array, v * 2)
  const index = take(wideIndex ? Uint32Array : Uint16Array, n)
  const normal = take(Int8Array, v * 3)
  const color = take(Uint8Array, v * 3)
  const local = take(Uint8Array, v)
  if (at !== buf.byteLength) throw new Error(`flora-bank: bin is ${buf.byteLength} bytes, flora.json describes ${at}`)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(normal, (x) => x / 127), 3))
  g.setAttribute('uvProj', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(color, (x) => x / 255), 3))
  g.setAttribute('texLayer', new THREE.BufferAttribute(Float32Array.from(local, (k) => layers[k]), 1))
  g.setAttribute('hem', new THREE.BufferAttribute(new Float32Array(v), 1))
  g.setIndex(new THREE.BufferAttribute(index, 1))
  g.computeBoundingSphere()
  return g
}

/**
 * Each species photographed as one far card, lit the way the tree cards are, after the flora layers
 * have reached `texArray`. Returns per species `{ id, card, pixels }`: `card` is the LitterCards
 * `addPicture` box for a spun canopy card standing on the foot (the caller adds its tilt), `pixels` the
 * picture, top row first.
 */
export function bakeFloraCards(renderer, texArray, bank) {
  return bank.map(({ id, geometry, height, radius }) => {
    const ext = bakeImpostor(renderer, geometry, texArray, null, { width: radius * 2, height, vertexColors: true, exposure: CARD_EXPOSURE })
    return { id, card: { kind: 'spun', canopy: true, cx: 0, cy: ext.height / 2 - ext.sink, hw: ext.width / 2, hh: ext.height / 2 }, pixels: ext.pixels }
  })
}
