// Node-side gate for the opening wreck (src/v2/layers/wrecks.js on the island's opening cove; design/pocket/workstreams/shipwrecks.md deliverable 1).
//
//   node scripts/check-wrecks.mjs     (after npm run bake:v3)

import { SEED } from '../src/v2/config.js'
import { WRECK, WRECK_KIT, layoutOpeningWreck } from '../src/v2/layers/wrecks.js'
import { OPENING, planWorld } from '../src/v2/layers/world-plan.js'
import { TOWN_PROPS } from '../src/v2/render/town-props.js'
import { readShippedAsset } from './lib/gen-prop-node.mjs'
import { loadIslandField } from './lib/island-field.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const { heightmap: hm, layers, field, coast, biome } = await loadIslandField(SEED)
const surface = (x, z) => field.heightAt(x, z)
const { spawn } = planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface, layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome })
const wet = (x, z) => {
  const level = layers.waterLevelAt(x, z)
  return level !== null && surface(x, z) < level + 0.3
}

// Each kind's half extents as render/wrecks.js loads it: longest side to its size, long axis on x.
const half = {}
for (const [id, { size, tiers }] of Object.entries({ ...WRECK_KIT, ...Object.fromEntries(['crate', 'barrel', 'rope-coil', 'grain-sack'].map((id) => [id, TOWN_PROPS[id]])) })) {
  check(tiers >= 2, `${id} ships a coarse tier`, `${tiers} tiers`)
  const p = readShippedAsset(`public/gen-props/${id}-lod1.glb`).pos
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[i + k]); mx[k] = Math.max(mx[k], p[i + k]) }
  const ext = mx.map((v, k) => v - mn[k])
  const s = size / Math.max(...ext)
  const [a, b] = ext[2] > ext[0] ? [ext[2], ext[0]] : [ext[0], ext[2]]
  half[id] = { hx: (a * s) / 2, hz: (b * s) / 2 }
}

const { pieces, anchors } = layoutOpeningWreck(spawn, { half, wet })
const from = (p) => Math.hypot(p.x - spawn.x, p.z - spawn.z)
const far = Math.max(...pieces.map((p) => from(p) + p.r))
check(far <= OPENING.clear, `every piece inside the opening's ${OPENING.clear} m clearing`, `furthest reaches ${far.toFixed(1)} m`)

// --- the hull: two halves butted on the tideline, deck to the cove ---
const bow = pieces.find((p) => p.id === 'hull-bow'), stern = pieces.find((p) => p.id === 'hull-stern')
const gap = Math.hypot(bow.x - stern.x, bow.z - stern.z)
const want = half['hull-bow'].hx + half['hull-stern'].hx - WRECK.overlap
check(Math.abs(gap - want) < 0.05, 'the hull halves butt at their broken ends', `${gap.toFixed(2)} m apart, want ${want.toFixed(2)}`)
for (const p of [bow, stern]) {
  const h = surface(p.x, p.z)
  check(h > -2 && h < 1, `the ${p.id} lies on the tideline`, `ground ${h.toFixed(2)} m`)
  // Local +y turned by roll about x, then yaw about y (three's rotateX, rotateY).
  const dn = Math.sin(p.roll) * Math.sin(p.yaw) * spawn.nx + Math.sin(p.roll) * Math.cos(p.yaw) * spawn.nz
  check(dn > 0.5, `the ${p.id}'s deck faces inland`, `deck . inland ${dn.toFixed(2)}`)
}

// --- the cargo: dry, apart, clear of the spawn ---
const cargo = pieces.filter((p) => !p.id.startsWith('hull-') && p.id !== 'mast-broken' && p.id !== 'yard-sail')
const survivorCrate = cargo.at(-1)
const dryCargo = cargo.filter((p) => p !== survivorCrate)
const soaked = dryCargo.filter((p) => wet(p.x, p.z))
check(soaked.length === 0, 'the cargo up the shingle is dry', `${soaked.length} of ${dryCargo.length} wet${soaked.length ? `, first ${soaked[0].id}` : ''}`)
let clash = null
for (let i = 0; i < cargo.length && !clash; i++) for (let j = i + 1; j < cargo.length; j++) {
  if (Math.hypot(cargo[i].x - cargo[j].x, cargo[i].z - cargo[j].z) < cargo[i].r + cargo[j].r) { clash = `${cargo[i].id} on ${cargo[j].id}`; break }
}
check(clash === null, 'no two cargo pieces overlap', clash ?? `${cargo.length} pieces`)
const nearest = Math.min(...cargo.map((p) => from(p) - p.r))
check(nearest > WRECK.keep, `the cargo keeps ${WRECK.keep} m off the spawn`, `nearest edge ${nearest.toFixed(1)} m`)
const loot = pieces.filter((p) => p.loot).length
check(loot >= 6, 'the wreck holds salvage', `${loot} loot pieces`)

// --- the beats' anchors ---
for (const name of ['hull', 'survivor', 'sailcloth']) check(anchors[name] !== undefined, `the ${name} anchor is laid`)
check(!wet(anchors.survivor.x, anchors.survivor.z), 'the survivor stands on dry ground', `ground ${surface(anchors.survivor.x, anchors.survivor.z).toFixed(2)} m`)
check(pieces.some((p) => p.id === 'sailcloth-heap' && Math.hypot(p.x - anchors.sailcloth.x, p.z - anchors.sailcloth.z) < 0.5), 'the sailcloth anchor is on the sailcloth heap')

console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
