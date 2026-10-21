// Node-side gate for the island's wrecks (src/v2/layers/wrecks.js; design/pocket/workstreams/shipwrecks.md): the opening wreck on its cove, the wrecks sited along the rocky coast, and their salvage.
//
//   node scripts/check-wrecks.mjs     (after npm run bake:v3)

import { SEED } from '../src/v2/config.js'
import { SALVAGE, SalvageLedger, WRECK, WRECK_KIT, WRECK_SITE, layoutOpeningWreck, layoutWreck, salvageRoll } from '../src/v2/layers/wrecks.js'
import { rockyShore } from '../src/v3/shore.js'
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
const { spawn, wrecks, roadPlan, trailPlan, labyrinthPlan, shorePlan, sites } = planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface, layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome })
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

// --- the coast's wrecks ---
const [promise, ...rest] = wrecks
const fromSpawn = Math.hypot(promise.x - spawn.x, promise.z - spawn.z)
check(fromSpawn >= WRECK_SITE.promise[0] && fromSpawn <= WRECK_SITE.promise[1], 'a wreck lies within sight of the opening', `${fromSpawn.toFixed(0)} m off, want ${WRECK_SITE.promise.join('-')}`)
check(wrecks.length >= 20, 'the coast holds a wreck every few hundred metres', `${wrecks.length} wrecks`)
const rocky = rockyShore(SEED)
const sandy = rest.filter((w) => w.rock < WRECK_SITE.rocky)
check(sandy.length === 0, 'every wreck but the promised one lies on the rocky coast', sandy.length ? `${sandy[0].id} rock ${sandy[0].rock.toFixed(2)}` : `${rest.length} wrecks`)
let close = null
for (let i = 0; i < wrecks.length && !close; i++) for (let j = i + 1; j < wrecks.length; j++) {
  const d = Math.hypot(wrecks[i].x - wrecks[j].x, wrecks[i].z - wrecks[j].z)
  if (d < (wrecks[i].spacing + wrecks[j].spacing) / 2) { close = `${wrecks[i].id} and ${wrecks[j].id} ${d.toFixed(0)} m apart`; break }
}
check(close === null, 'the wrecks keep their spacing', close ?? '')
const others = sites.filter((s) => s.kind !== 'wreck')
const crowded = wrecks.filter((w) => others.some((s) => s.kind !== 'town' && Math.hypot(s.x - w.x, s.z - w.z) < s.r + WRECK_SITE.r))
check(crowded.length === 0, 'no wreck lies on a sited place', crowded.length ? `${crowded[0].id}` : `${others.length} places`)
const ways = [...roadPlan.ways.filter((w) => w.pts).flatMap((w) => w.pts), ...[trailPlan, labyrinthPlan, shorePlan].flatMap((p) => p.records.flatMap((r) => r.pts))]
const onWay = wrecks.filter((w) => ways.some(([x, , z]) => Math.hypot(x - w.x, z - w.z) < WRECK_SITE.way))
check(onWay.length === 0, `no wreck within ${WRECK_SITE.way} m of a road or trail`, onWay.length ? onWay[0].id : `${ways.length} way points`)
// Windward density: wrecks per metre of rocky coastline, the coastline counted on a 40 m grid by the way its inland normal faces.
const shoreCells = { windward: 0, lee: 0 }
for (let z = -coast.half + 200; z < coast.half - 200; z += 40) for (let x = -coast.half + 200; x < coast.half - 200; x += 40) {
  if (Math.abs(coast.at(x, z)) > 20 || rocky(x, z) < WRECK_SITE.rocky) continue
  const gx = coast.at(x + 20, z) - coast.at(x - 20, z), g = Math.hypot(gx, coast.at(x, z + 20) - coast.at(x, z - 20))
  if (g > 0 && gx / g > 0.5) shoreCells.windward++
  else if (g > 0 && gx / g < -0.3) shoreCells.lee++
}
const rate = (side, test) => rest.filter((w) => test(w.nx)).length / shoreCells[side]
const windRate = rate('windward', (nx) => nx > 0.5), leeRate = rate('lee', (nx) => nx < -0.3)
check(windRate > 1.5 * leeRate, 'the windward coast is denser with wrecks', `${(windRate * 1000).toFixed(1)} vs ${(leeRate * 1000).toFixed(1)} per thousand coast cells`)

let laid = 0, bare = null, sunk = null, heap = null
for (const w of wrecks) {
  const { pieces } = layoutWreck(w, { half, surface })
  const again = layoutWreck(w, { half, surface }).pieces
  if (again.length !== pieces.length || again.some((p, i) => p.x !== pieces[i].x || p.id !== pieces[i].id)) throw new Error(`layoutWreck is not deterministic at ${w.id}`)
  laid++
  if (pieces.filter((p) => p.loot).length < 2 && !bare) bare = w.id
  const hulls = pieces.filter((p) => p.id.startsWith('hull-') || p.id === 'keel-ribs')
  for (const h of hulls) { const g = surface(h.x, h.z); if ((g < -3 || g > 3) && !sunk) sunk = `${w.id} ${h.id} on ${g.toFixed(1)} m` }
  const strewn = pieces.filter((p) => !hulls.includes(p) && p.id !== 'mast-broken' && p.id !== 'yard-sail')
  for (let i = 0; i < strewn.length && !heap; i++) for (let j = i + 1; j < strewn.length; j++) if (Math.hypot(strewn[i].x - strewn[j].x, strewn[i].z - strewn[j].z) < 0.5 * (strewn[i].r + strewn[j].r)) { heap = `${w.id}: ${strewn[i].id} on ${strewn[j].id}`; break }
}
check(laid === wrecks.length, 'every wreck lays out', `${laid} of ${wrecks.length}`)
check(bare === null, 'every wreck holds two or more salvage pieces', bare ?? '')
check(sunk === null, 'every hull lies on the tideline', sunk ?? '')
check(heap === null, 'no strewn piece lies on another', heap ?? '')

// --- the salvage ---
const precious = new Set(SALVAGE.precious.map(([id]) => id)), basics = new Set(SALVAGE.basics.map(([id]) => id))
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
check(same(salvageRoll(promise.id, 0, 'crate', 0), salvageRoll(promise.id, 0, 'crate', 0)), 'a stocking rolls the same every time')
let rare = 0, openingRare = 0, oddItem = null, badCoin = null
const N = 20000
for (let i = 0; i < N; i++) {
  for (const { item, n } of salvageRoll(`${i},${-i}`, i % 5, 'sea-chest', i % 3)) {
    if (precious.has(item)) rare++
    else if (!basics.has(item)) oddItem = item
    if (item === 'coin' && (n < SALVAGE.coin[0] || n > SALVAGE.coin[1] * SALVAGE.draws['sea-chest'][1])) badCoin = n
  }
  if (salvageRoll('opening', i, 'sea-chest', i % 7).some(({ item }) => precious.has(item))) openingRare++
}
check(Math.abs(rare / N - SALVAGE.rare['sea-chest']) < 0.01, 'precious finds are rare', `${((100 * rare) / N).toFixed(2)}% of sea chests, want ${100 * SALVAGE.rare['sea-chest']}%`)
check(openingRare === 0, 'the opening wreck never holds anything precious', `${openingRare} of ${N}`)
check(oddItem === null && badCoin === null, 'salvage holds only basics and precious finds', oddItem ?? (badCoin === null ? '' : `${badCoin} coin`))
const ledger = new SalvageLedger()
const first = ledger.take(promise.id, 0, 'crate', 10)
check(first !== null && first.length > 0, 'a full crate gives its salvage')
check(ledger.stock(promise.id, 0, 'crate', 10 + SALVAGE.restock - 0.01) === null && ledger.take(promise.id, 0, 'crate', 11) === null, `a taken crate stays empty for ${SALVAGE.restock} days`)
const refill = ledger.stock(promise.id, 0, 'crate', 10 + SALVAGE.restock)
check(refill !== null && refill.length > 0, `a taken crate fills again after ${SALVAGE.restock} days`)
check(ledger.stock(promise.id, 1, 'crate', 10) !== null, 'taking one piece leaves the next full')

console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
