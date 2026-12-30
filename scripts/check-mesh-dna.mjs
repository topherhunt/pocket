// Every generated mesh that ships was built by the current method (design/43-remesh.md "Adaptive collapse and weighted texels"): triangles
// where the error is, and the warped, error-weighted texels of tools/mesh/adaptive/build.mjs. The stamp says who built it. The map's hash and
// the layout are then read off the shipped files themselves, because a step that resizes the map or encodes it twice, or lays the mesh out
// again, undoes the gain and leaves the stamp standing. A .glb anywhere in public/ that no rule below covers is a failure.
//
//   node scripts/check-mesh-dna.mjs [-v]
import fs from 'node:fs'
import path from 'node:path'
import { BUILDING_TEX_PX, shipTexPx } from '../tools/props/gen/prop-roster.mjs'
import { BUILDINGS, SPECS } from '../tools/props/gen/specs.mjs'
import { readGlbChunks, webpSize } from '../tools/tripo-pack.mjs'
import { readAccessor } from '../tools/props/gen/delight.mjs'
import { PAD, TILE } from '../tools/creatures/ship-roster.mjs'
import { currentStamp, glbJson, isLossless, mapHash } from '../tools/mesh/adaptive/stamp.mjs'
import { FLORA, PLANT_PAGES, PLANT_TEX } from '../tools/trees/flora-species.js'

const ROOT = path.resolve(import.meta.dirname, '..')
const PEOPLE_PX = 256
/** Every flora layer, and so each page of a generated plant's map (flora-paint.js LAYER_PX). */
const LAYER_PX = PLANT_TEX / PLANT_PAGES

/** Old-client placeholders through the old prop kit (tools/props/build.py): downloaded scans and tools/trees/generate.mjs trees, which src loads none of. */
const MODELLED = 'props/assets/'
/** Old-client fauna, which src/game never loads. Their sources are not in this repo. This list only shrinks. */
const OLD_FAUNA = ['frost-strider', 'leafkin', 'meadow-butterfly', 'meadow-grasshopper', 'moor-stag', 'red-fox', 'shore-crab', 'shore-crab-lod1', 'shore-crab-lod2', 'shore-crab-lod3', 'snow-hare']

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  if (!ok || process.argv.includes('-v')) console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const stampOf = (id, json) => {
  try { return currentStamp(id, json) } catch (e) { check(false, e.message); return null }
}

/** The area the triangles cover, in the units of `uv`. Triangles that share their texels (a mirrored sign's back) count once. */
function covered(uv, idx) {
  let area = 0
  const seen = new Set()
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t] * 2, idx[t + 1] * 2, idx[t + 2] * 2]
    const key = [a, b, c].map(i => `${uv[i]},${uv[i + 1]}`).sort().join(' ')
    if (seen.has(key)) continue
    seen.add(key)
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
  const prim = json.meshes[0].primitives[0], { hinge, insides } = json.meshes[0].extras ?? {}, idx = readAccessor(json, bin, prim.indices)
  // The inside a chest or a house was given borrows texels the build laid out for its outside, so only the outside is the build's layout.
  const borrowed = [...hinge?.inside ?? [], ...insides ? [insides] : []], inside = (i) => borrowed.some(([from, n]) => i >= from && i < from + n)
  checkFill(id, covered(readAccessor(json, bin, prim.attributes.TEXCOORD_0), borrowed.length ? idx.filter((_, i) => !inside(i)) : idx), stamp)
}

/** A building or lantern ships its windows' or light's glow mask exactly when tools/concept/night-lights.json has boxes for it. */
const checkGlow = (id, file, spec) => check(Boolean(glbJson(file).materials[0].extras?.windowGlow) === Boolean(spec?.lights), `${id}: ships a glow mask exactly when tools/concept/night-lights.json lists it`)

// --- every .glb in public/ ---------------------------------------------------
const PUBLIC = path.join(ROOT, 'public')
const glbs = fs.readdirSync(PUBLIC, { recursive: true }).filter((f) => f.endsWith('.glb')).sort()
const counts = { props: 0, buildings: 0, people: 0 }
for (const f of glbs) {
  const id = path.basename(f, '.glb'), file = path.join(PUBLIC, f)
  if (f.startsWith(MODELLED)) continue
  if (f === `gen-props/${id}.glb`) {
    counts.props++
    const spec = SPECS.get(id)
    check(spec, `${id}: in the prop roster or a concept manifest`)
    if (spec) { checkFile(id, file, shipTexPx(spec)); checkGlow(id, file, spec) }
  } else if (f === `gen-buildings/${id}.glb`) {
    counts.buildings++
    checkFile(id, file, BUILDING_TEX_PX)
    checkGlow(id, file, BUILDINGS.get(id))
    check(Boolean(glbJson(file).meshes[0].extras?.insides) === Boolean(BUILDINGS.get(id)?.openings), `${id}: ships a dark inside exactly when its manifest entry has "openings" (design/43-remesh.md "Repairs to the generated mesh")`)
  } else if (f === `creatures/${id}.glb`) {
    if (!OLD_FAUNA.includes(id)) { counts.people++; checkFile(id, file, PEOPLE_PX) }
  } else check(false, `${f}: no rule here says how this mesh was made -- build it with tools/mesh/adaptive/build.mjs and ship it with the tool for its kind`)
}
for (const f of OLD_FAUNA.map((id) => `creatures/${id}.glb`)) check(glbs.includes(f), `${f}: exempted and still ships`)

for (const [id, spec] of SPECS) if (id.endsWith('-well') && glbs.includes(`gen-props/${id}.glb`)) check(spec.shaft || spec.brimful, `${id}: a well goes dark over a black floor, or stands full to the brim ("shaft" or "brimful" in its manifest entry, design/43-remesh.md "Touch-ups")`)
for (const [id, spec] of SPECS) if (id.endsWith('-chest')) {
  const file = path.join(PUBLIC, `gen-props/${id}.glb`)
  check(spec.hinge && fs.existsSync(file) && glbJson(file).meshes[0].extras?.hinge, `${id}: a chest opens on an inside ("hinge" in its manifest entry, design/43-remesh.md "Touch-ups")`)
}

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

// --- plants: one bin per species and its 128 px layers -------------------------------
// A generated plant (TRELLIS, tools/concept/flora-mesh.json) is a flora-species.js `paint` species, shipped from its stamped build; a `proc`
// species and the ground flora of tools/trees/flora-ground.mjs are built in code and have no mesh to build.
const FLORA_DIR = path.join(PUBLIC, 'flora')
const rows = JSON.parse(fs.readFileSync(path.join(FLORA_DIR, 'flora.json'), 'utf8'))
const sources = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/concept/flora-mesh.json'), 'utf8')).images.map((i) => i.id))
const plants = { generated: 0, code: 0 }
for (const [id, row] of Object.entries(rows)) {
  const s = FLORA[id]
  if (s?.method === 'paint') {
    plants.generated++
    const stamp = stampOf(id, { asset: { extras: { mesh: row.mesh } } })
    const built = path.join(ROOT, `tools/creatures/work/flora-${id}/meshes/0-adaptive.glb`)
    if (stamp && fs.existsSync(built)) check(JSON.stringify(glbJson(built).asset.extras.mesh) === JSON.stringify(stamp), `${id}: ships its installed build -- export it again with node tools/trees/flora-export.mjs`)
    if (!s.bark) check(row.layers.length >= PLANT_PAGES ** 2, `${id}: its bark is the pages of its built map`, `${row.layers.length} layers`)
  } else {
    plants.code++
    check(!row.mesh && !sources.has(id) && (s?.method === 'proc' || !s), `${id}: a plant built in code`, s ? s.method : 'no flora-species.js entry')
  }
  row.layers.forEach((_, k) => {
    const file = path.join(FLORA_DIR, `${id}-${k}.webp`)
    if (!fs.existsSync(file)) return check(false, `${id}-${k}.webp: a layer of flora.json ships`)
    const map = fs.readFileSync(file), { width, height } = webpSize(map)
    check(width === LAYER_PX && height === LAYER_PX && !isLossless(map), `${id}-${k}.webp: ships lossy at ${LAYER_PX}px`, `${width}x${height}, ${isLossless(map) ? 'lossless' : 'lossy'}`)
  })
}
for (const id of Object.keys(FLORA)) check(id in rows, `${id}: in flora-species.js and shipped -- export it with node tools/trees/flora-export.mjs`)
const strays = fs.readdirSync(FLORA_DIR).filter((f) => !f.endsWith('.webp') && !f.endsWith('.bin') && f !== 'flora.json')
check(!strays.length, 'public/flora holds only bins, their WebP layers and flora.json', strays.join(', '))

console.log(`\n${counts.props} props, ${counts.buildings} buildings, ${counts.people} people, ${Object.keys(forms).length} creatures and ${plants.generated} generated plants checked, ${plants.code} plants built in code; exempt: ${OLD_FAUNA.length} old-client fauna files`)
console.log(`${failures === 0 ? 'all mesh checks passed' : `${failures} FAILED`}\n`)
process.exit(failures === 0 ? 0 : 1)
