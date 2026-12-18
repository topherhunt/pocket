/**
 * Builds every shipping species (flora-species.js) exactly as tmp/flora-review.html does and lays it out
 * for the engine's prop material: metres, foot on the origin, welded, camera-facing cards (strangler
 * vines, lanternfruit) turned into static crossed pairs, since the prop material has no `offset` path.
 * Sets window.FLORA_EXPORT to { species: { id: { meta, bin (base64) } }, layers: { `<id>-<k>`: png data url } };
 * tools/trees/flora-export.mjs drives this page and writes public/flora/. The bin layout is in
 * src/props/flora-bank.js.
 */

import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { paintTier, LAYER_PX } from './flora-paint.js'
import { fruitCards } from './flora-fruit.js'
import { strangler, palm, joshua, joshuaTiles } from './flora-proc.js'
import { oak } from './flora-oak.js'
import { FLORA, PLANT_PAGES, floraLayers } from './flora-species.js'

const tileUrl = (id) => `/design/pocket/art/flora-tiles/${id}-128.png`
const meshUrl = (id) => `/tools/creatures/work/flora-${id}/meshes/0-adaptive.glb`
const PROC_SEED = { 'palm-proc': 5, 'strangler-proc': 3, 'joshua-proc': 7, 'oak-proc': 1 }
// The tile painters of the `painted` proc species, by build.
const PAINTED = { joshua: joshuaTiles }
// The band above the lowest vertex whose centre is the foot.
const FOOT_BAND = 0.03

const tex = new THREE.TextureLoader()

async function build(id) {
  const s = FLORA[id]
  if (s.method === 'proc') {
    const painted = s.painted && PAINTED[s.build]()
    const map = async (t) => {
      if (!painted) return tex.loadAsync(s.trees ? `/trees/${t}.png` : tileUrl(t))
      if (!painted[t]) throw new Error(`${id}: ${s.build}Tiles paints no ${t}`)
      return painted[t]
    }
    const maps = Object.fromEntries(await Promise.all(Object.entries(s.tiles).map(async ([k, t]) => [k, await map(t)])))
    const r = { strangler, palm, joshua, oak }[s.build]({ ...maps, seed: PROC_SEED[id] })
    const cutout = new Set(s.cutout ?? [])
    return { geometry: r.object.children[0].geometry, sources: Object.keys(s.tiles).map((k) => maps[k].image), cutout: Object.keys(s.tiles).map((k) => cutout.has(k)), toMetres: 1 }
  }
  const gltf = await new GLTFLoader().loadAsync(meshUrl(id)), scene = gltf.scene
  const fruit = s.fruit ? fruitCards(scene, { heightM: s.heightM, count: s.fruit.count }) : null
  const [bark, leaf] = await Promise.all([s.bark ? tex.loadAsync(tileUrl(s.bark[0])) : null, s.leaf ? tex.loadAsync(tileUrl(s.leaf[0])) : null])
  const r = paintTier(scene, {
    heightM: s.heightM, bark: s.bark ? { map: bark, tileMetres: s.barkTile } : { pages: PLANT_PAGES },
    leaf: leaf && { map: leaf, tileMetres: s.leafTile }, foliage: s.foliage ?? null, fruit, ...(s.leafTest && { leafTest: s.leafTest }),
  })
  const mesh = gltf.parser.json.asset.extras?.mesh
  if (!mesh) throw new Error(`${id}: its build has no stamp -- build it with node tools/mesh/adaptive/build.mjs ${id}`)
  return { geometry: r.object.children[0].geometry, sources: r.sources, cutout: [], toMetres: r.toMetres, mesh }
}

/** Non-indexed geometry in model units to welded metres, foot on the origin, cards crossed. */
function layout(geometry, toMetres) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry
  const P = g.attributes.position.array, N = g.attributes.normal.array, U = g.attributes.uv.array
  const C = g.attributes.color.array, L = g.attributes.texLayer.array, O = g.attributes.offset?.array ?? null
  const v = P.length / 3
  let minY = Infinity, maxY = -Infinity
  for (let i = 0; i < v; i++) { minY = Math.min(minY, P[i * 3 + 1]); maxY = Math.max(maxY, P[i * 3 + 1]) }
  const band = minY + (maxY - minY) * FOOT_BAND
  let fx = 0, fz = 0, fn = 0
  for (let i = 0; i < v; i++) if (P[i * 3 + 1] <= band && !(O && O[i])) { fx += P[i * 3]; fz += P[i * 3 + 2]; fn++ }
  if (!fn) throw new Error('flora-export: no solid vertex in the foot band')
  fx /= fn; fz /= fn

  const card = (t) => O && (O[t * 3] || O[t * 3 + 1] || O[t * 3 + 2])
  const faces = v / 3
  let out = 0
  for (let t = 0; t < faces; t++) out += card(t) ? 2 : 1
  const pos = new Float32Array(out * 9), nrm = new Float32Array(out * 9), uv = new Float32Array(out * 6)
  const col = new Float32Array(out * 9), lay = new Float32Array(out * 3)
  let w = 0
  const put = (i, dx, dz, n) => {
    pos[w * 3] = (P[i * 3] - fx) * toMetres + dx
    pos[w * 3 + 1] = (P[i * 3 + 1] - minY) * toMetres
    pos[w * 3 + 2] = (P[i * 3 + 2] - fz) * toMetres + dz
    nrm.set(n ?? N.subarray(i * 3, i * 3 + 3), w * 3)
    uv.set(U.subarray(i * 2, i * 2 + 2), w * 2)
    col.set(C.subarray(i * 3, i * 3 + 3), w * 3)
    lay[w++] = L[i]
  }
  for (let t = 0; t < faces; t++) {
    if (!card(t)) { for (let j = 0; j < 3; j++) put(t * 3 + j, 0, 0); continue }
    // `offset` is in the same units as position; the card's two planes face +z and +x.
    for (let j = 0; j < 3; j++) put(t * 3 + j, O[t * 3 + j] * toMetres, 0, [0, 0, 1])
    for (let j = 0; j < 3; j++) put(t * 3 + j, 0, O[t * 3 + j] * toMetres, [1, 0, 0])
  }
  const flat = new THREE.BufferGeometry()
  flat.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  flat.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
  flat.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  flat.setAttribute('color', new THREE.BufferAttribute(col, 3))
  flat.setAttribute('texLayer', new THREE.BufferAttribute(lay, 1))
  const welded = mergeVertices(flat, 1e-4)
  welded.computeBoundingBox()
  return welded
}

/** The bin: position f32x3, uv f32x2, index u16|u32, normal i8x3, color u8x3, texLayer u8, in that order. */
function pack(g) {
  const v = g.attributes.position.count, idx = g.index.array, wide = v > 65535
  const parts = [
    new Float32Array(g.attributes.position.array),
    new Float32Array(g.attributes.uv.array),
    wide ? new Uint32Array(idx) : new Uint16Array(idx),
    Int8Array.from(g.attributes.normal.array, (x) => Math.round(Math.max(-1, Math.min(1, x)) * 127)),
    Uint8Array.from(g.attributes.color.array, (x) => Math.round(Math.max(0, Math.min(1, x)) * 255)),
    Uint8Array.from(g.attributes.texLayer.array),
  ]
  const bytes = new Uint8Array(parts.reduce((s, p) => s + p.byteLength, 0))
  let at = 0
  for (const p of parts) { bytes.set(new Uint8Array(p.buffer, p.byteOffset, p.byteLength), at); at += p.byteLength }
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { b64: btoa(bin), vertices: v, indices: idx.length, wide }
}

/** A layer as a 128 px png (flora-export.mjs encodes it to ship), opaque unless `cutout`: the prop material alpha-tests, and most layers are solid surfaces. */
function layerPng(src, cutout) {
  const c = document.createElement('canvas')
  c.width = c.height = LAYER_PX
  const ctx = c.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(src, 0, 0, LAYER_PX, LAYER_PX)
  const img = ctx.getImageData(0, 0, LAYER_PX, LAYER_PX)
  if (!cutout) for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255
  ctx.putImageData(img, 0, 0)
  return c.toDataURL('image/png')
}

async function run() {
  const species = {}, layers = {}
  for (const id of Object.keys(FLORA)) {
    const { geometry, sources, cutout, toMetres, mesh } = await build(id)
    const names = floraLayers(id).map((l) => l.name)
    if (names.length !== sources.length) throw new Error(`${id}: ${sources.length} layers built, manifest lists ${names.length}`)
    const g = layout(geometry, toMetres)
    const { min, max } = g.boundingBox
    const packed = pack(g)
    species[id] = {
      bin: packed.b64,
      meta: { biome: FLORA[id].biome, layers: names, vertices: packed.vertices, indices: packed.indices, wideIndex: packed.wide,
        height: +max.y.toFixed(3), radius: +Math.max(-min.x, max.x, -min.z, max.z).toFixed(3), ...(mesh && { mesh }) },
    }
    sources.forEach((src, k) => { layers[`${id}-${k}`] = layerPng(src, cutout[k]) })
  }
  return { species, layers }
}

window.FLORA_EXPORT_STATE = 'running'
run().then((r) => { window.FLORA_EXPORT = r; window.FLORA_EXPORT_STATE = 'done' },
  (e) => { window.FLORA_EXPORT_ERR = String(e?.stack ?? e); window.FLORA_EXPORT_STATE = 'error'; throw e })
