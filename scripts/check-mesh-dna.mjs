// Every generated mesh that ships was built by the current method (design/43-remesh.md "Adaptive collapse and weighted texels"): triangles
// where the error is, and the warped, error-weighted texels of tools/mesh/adaptive/build.mjs. The stamp says who built it. The map's hash and
// the layout are then read off the shipped files themselves, because a step that resizes the map or encodes it twice, or lays the mesh out
// again, undoes the gain and leaves the stamp standing. A .glb anywhere in public/ that no rule below covers is a failure.
//
//   node scripts/check-mesh-dna.mjs [-v]
import fs from 'node:fs'
import path from 'node:path'
import { PROPS, shipTexPx } from '../tools/props/gen/prop-roster.mjs'
import { readGlbChunks, webpSize } from '../tools/tripo-pack.mjs'
import { readAccessor } from '../tools/props/gen/delight.mjs'
import { PAD, TILE } from '../tools/creatures/ship-roster.mjs'
import { AUTHORED, currentStamp, isLossless, mapHash } from '../tools/mesh/adaptive/stamp.mjs'
import { FLORA } from '../tools/trees/flora-species.js'

const ROOT = path.resolve(import.meta.dirname, '..')
const PEOPLE_PX = 256

/** Meshes the Blender prop kit models itself, on one shared atlas: not generated, so nothing to rebuild. */
const MODELLED = 'props/assets/'
/** Old-client fauna, which src/game never loads. Their sources are not in this repo. This list only shrinks. */
const OLD_FAUNA = ['frost-strider', 'leafkin', 'meadow-butterfly', 'meadow-grasshopper', 'moor-stag', 'red-fox', 'shore-crab', 'shore-crab-lod1', 'shore-crab-lod2', 'shore-crab-lod3', 'snow-hare']
/** Plants whose generated mesh is the older remesh tier, repainted with 128 px tiles and bark layers (flora-paint.js). This list only shrinks. */
const OLD_FLORA = ['mangrove-3', 'lanternfruit-4', 'juniper-2', 'bristlecone-1', 'drowned-1', 'candelabra-1', 'antlerbush-1', 'gulletwort-3', 'mistpuff-1', 'snapjaw-1', 'saltspire-4', 'wellbarrel-1', 'stonecup-1', 'snowcandle-1']

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  if (!ok || process.argv.includes('-v')) console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const stampOf = (id, json) => {
  try { return currentStamp(id, json) } catch (e) { check(false, e.message); return null }
}

/** The area the triangles cover, in the units of `uv`. */
function covered(uv, idx) {
  let area = 0
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t] * 2, idx[t + 1] * 2, idx[t + 2] * 2]
    area += Math.abs((uv[b] - uv[a]) * (uv[c + 1] - uv[a + 1]) - (uv[c] - uv[a]) * (uv[b + 1] - uv[a + 1])) / 2
  }
  return area
}
const checkFill = (id, fill, stamp) => check(Math.abs(fill - stamp.fill) < 0.01, `${id}: ships the layout the build solved`, `covers ${fill.toFixed(3)} of its map, built ${stamp.fill}`)

/** One .glb with its own map beside it. */
function checkFile(id, file, px) {
  const { json, bin } = readGlbChunks(file)
  const stamp = stampOf(id, json)
  if (!stamp) return
  const map = fs.readFileSync(path.join(path.dirname(file), json.images[0].uri)), { width, height } = webpSize(map)
  check(width === px && height === px, `${id}: its map is ${px}px`, `${width}x${height}`)
  check(mapHash(map) === stamp.map, `${id}: its map is the one the ship tool encoded, byte for byte`)
  check(!isLossless(map), `${id}: its map ships lossy`, `${(map.length / 1024).toFixed(0)} KB`)
  const prim = json.meshes[0].primitives[0]
  checkFill(id, covered(readAccessor(json, bin, prim.attributes.TEXCOORD_0), readAccessor(json, bin, prim.indices)), stamp)
}

// --- every .glb in public/ ---------------------------------------------------
const PUBLIC = path.join(ROOT, 'public')
const glbs = fs.readdirSync(PUBLIC, { recursive: true }).filter((f) => f.endsWith('.glb')).sort()
const counts = { props: 0, people: 0 }
for (const f of glbs) {
  const id = path.basename(f, '.glb'), file = path.join(PUBLIC, f)
  if (f.startsWith(MODELLED)) continue
  if (f === `gen-props/${id}.glb`) {
    if (id in AUTHORED) check(fs.existsSync(path.join(ROOT, AUTHORED[id])), `${id}: its author ${AUTHORED[id]} exists`)
    else { counts.props++; checkFile(id, file, shipTexPx(PROPS.find((p) => p.id === id) ?? { id })) }
  } else if (f === `creatures/${id}.glb`) {
    if (!OLD_FAUNA.includes(id)) { counts.people++; checkFile(id, file, PEOPLE_PX) }
  } else check(false, `${f}: no rule here says how this mesh was made -- build it with tools/mesh/adaptive/build.mjs and ship it with the tool for its kind`)
}
for (const f of [...Object.keys(AUTHORED).map((id) => `gen-props/${id}.glb`), ...OLD_FAUNA.map((id) => `creatures/${id}.glb`)]) check(glbs.includes(f), `${f}: exempted and still ships`)

// --- the roster: every wild creature, in one geometry file and one atlas --------
const ROSTER = path.join(PUBLIC, 'creatures/roster')
const { atlas, forms } = JSON.parse(fs.readFileSync(path.join(ROSTER, 'roster.json'), 'utf8'))
const geo = fs.readFileSync(path.join(ROSTER, 'geo.bin'))
const sheet = fs.readFileSync(path.join(ROSTER, 'atlas.webp'))
check(!isLossless(sheet), 'the creature atlas ships lossy', `${(sheet.length / 1024).toFixed(0)} KB`)
for (const [id, form] of Object.entries(forms)) {
  const stamp = stampOf(id, { asset: { extras: { mesh: form.mesh } } })
  if (!stamp) continue
  const lod = form.lods[0]
  const read = (Type, at, n) => new Type(geo.buffer.slice(geo.byteOffset + at, geo.byteOffset + at + n * Type.BYTES_PER_ELEMENT))
  const inAtlas = covered(read(Uint16Array, lod.uv, lod.verts * 2), read(Uint16Array, lod.idx, lod.tris * 3)) / 65535 ** 2
  checkFill(id, (inAtlas * atlas.w * atlas.h) / (TILE - 2 * PAD) ** 2, stamp)
}

// --- plants --------------------------------------------------------------------
const generated = Object.keys(FLORA).filter((id) => FLORA[id].method === 'paint')
for (const id of generated) check(OLD_FLORA.includes(id), `${id}: a generated plant is built by tools/mesh/adaptive/build.mjs`)
for (const id of OLD_FLORA) check(generated.includes(id), `${id}: exempted and still ships`)

console.log(`\n${counts.props} props, ${counts.people} people and ${Object.keys(forms).length} creatures checked; exempt: ${Object.keys(AUTHORED).length} authored prop, ${OLD_FAUNA.length} old-client fauna files, ${OLD_FLORA.length} plants`)
console.log(`${failures === 0 ? 'all mesh checks passed' : `${failures} FAILED`}\n`)
process.exit(failures === 0 ? 0 : 1)
