// What the content planning page stands on v19's bake: trees of their own biome on dry open ground, banyans apart, every biome wooded, and boulders of 2 to 10 m both alone and in walls, the same ones whatever order the packs load in.
//
//   node scripts/check-content-planning.mjs
import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { groundOf } from '../src/content/ground.js'
import { BOULDER, candidates, settle } from '../src/content/scatter.js'
import { treeSizes } from '../src/content/tree-sizes.js'
import { loadFloraBank } from '../src/props/flora-bank.js'
import { BIOME_TREES, TREE_SCALE, buildNature } from '../src/props/nature.js'
import { STONE_GAIN } from '../src/props/rock-bank.js'
import { BIOMES, HALF } from '../src/v19/world.js'

let failures = 0
const check = (ok, label, detail = '') => { if (!ok) failures++; console.log(`${ok ? '  ok  ' : '  FAIL '} ${label}${detail ? `   ${detail}` : ''}`) }
const bytes = (p) => readFileSync(new URL(`../public/${p}`, import.meta.url)), file = (p) => { const b = bytes(`world-v19/${p}`); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }
const json = (p) => JSON.parse(bytes(`world-v19/${p}`)), inflated = (p) => new Uint8Array(inflateRawSync(bytes(`world-v19/${p}`)))

globalThis.fetch = async (url) => new Response(bytes(String(url).replace(/^\//, '')))
const flora = await loadFloraBank(), ids = [...new Set(Object.values(BIOME_TREES).flat())]
const sizes = treeSizes(new Map(ids.map((id) => {
  const geometry = flora.find((s) => s.id === id)?.geometry ?? buildNature(id)
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox
  return [id, { geometry, crown: (max.x - min.x + max.z - min.z) / 2 }]
})))
const owner = new Uint8Array(file('sectors.bin')), side = Math.sqrt(owner.length), cell = (v) => Math.min(side - 1, Math.max(0, Math.floor(((v + HALF) / (2 * HALF)) * side)))
const packs = Array.from({ length: 10 }, (_, s) => {
  const walk = json(`s${s}/walk.json`), ground = groundOf({ index: json(`s${s}/index.json`), walk, land: file(`s${s}/land.bin`), waterBin: file(`s${s}/water.bin`), cells: inflated(`s${s}/walk.bin`), soil: inflated(`s${s}/soil.bin`) })
  return { ground, list: candidates(ground, (x, z) => owner[cell(z) * side + cell(x)] === s, { palms: new Float32Array(file(`s${s}/trees.bin`)), walls: walk.walls, picks: BIOME_TREES, scales: TREE_SCALE, sizes }) }
})
const { trees, boulders } = settle(packs.flatMap((p) => p.list))
const groundAt = new Map(packs.flatMap((p) => p.list.map((o) => [o, p.ground]))), count = (list, f) => { const n = {}; for (const o of list) n[f(o)] = (n[f(o)] ?? 0) + 1; return n }
const nearest = (list, others) => list.map((a) => Math.min(...others.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.z - b.z)))).sort((a, b) => a - b)

check(trees.every((t) => BIOME_TREES[t.biome].includes(t.id)), "every tree is one of its own biome's")
const used = new Set(trees.map((t) => t.id)), missing = ids.filter((id) => !used.has(id))
check(missing.length === 0, 'every picked tree stands somewhere', missing.join(', '))
check(trees.every((t) => t.scale >= TREE_SCALE[t.id][0] && t.scale <= TREE_SCALE[t.id][1]), 'every tree is within its sizes')

// Trees a hectare of each biome's open floor: how wooded it is, whatever share of the island it holds.
const area = {}
for (const { ground: g } of packs) for (let z = g.z0; z < g.z1; z += 4) for (let x = g.x0; x < g.x1; x += 4) { const p = g.at(x, z); if (p) area[BIOMES[p.biome].name] = (area[BIOMES[p.biome].name] ?? 0) + 0.0016 }
const each = count(trees, (t) => t.biome), dense = Object.fromEntries(Object.keys(area).map((b) => [b, each[b] / area[b]]))
check(Object.entries({ desert: 10, canyon: 12, swamp: 25, snow: 25 }).every(([b, least]) => dense[b] >= least), 'desert, canyon, swamp and snow are wooded', Object.entries(dense).map(([b, d]) => `${b} ${d.toFixed(0)}/ha`).join(', '))

const banyans = trees.filter((t) => t.id === 'jungle-banyan'), apart = nearest(banyans, banyans)
let touching = 0
for (const a of banyans) for (const b of banyans) if (a !== b && Math.hypot(a.x - b.x, a.z - b.z) < a.crown + b.crown) touching++
check(touching === 0, "no banyan's crown touches another's", `${banyans.length} of them, the nearest two ${apart[0].toFixed(1)} m apart, half within ${apart[apart.length >> 1].toFixed(0)} m`)
const spans = banyans.map((t) => t.scale)
check(Math.max(...spans) > 2 * Math.min(...spans), 'the largest banyan is over twice the smallest', `${Math.min(...spans).toFixed(2)} to ${Math.max(...spans).toFixed(2)}`)

const plan = (o) => groundAt.get(o).at(o.x, o.z), inland = trees.filter((t) => t.biome !== 'coast')
check(inland.every((t) => plan(t).way >= 2.6), 'no tree stands on a way')
check(inland.every((t) => t.biome === 'swamp' ? t.y >= plan(t).water - 0.75 : t.y > plan(t).water), 'only swamp trees stand in water, and only in the shallows')
check(inland.every((t) => Math.abs(groundAt.get(t).height(t.x, t.z) - t.y) < 1e-6), 'every tree stands on the drawn ground')

const walled = boulders.filter((b) => b.wall), widths = boulders.map((b) => b.size)
check(widths.every((w) => w >= BOULDER[0] && w <= BOULDER[1]) && Math.max(...widths) > 9 && Math.min(...widths) < 2.5, 'boulders run from 2 to 10 m', `${Math.min(...widths).toFixed(1)} to ${Math.max(...widths).toFixed(1)}`)
check(walled.length > 200 && boulders.length - walled.length > 200, 'some stand alone and some are set in walls', `${boulders.length - walled.length} and ${walled.length}`)
check(boulders.every((b) => groundAt.get(b).wayFrom(b.x, b.z) >= b.size * 0.5 + 1), 'no boulder reaches a way')
check(boulders.every((b) => STONE_GAIN[b.biome]?.length > 0), 'every boulder has a stone of its biome to be')
check(JSON.stringify(settle([...packs].reverse().flatMap((p) => p.list))) === JSON.stringify({ trees, boulders }), 'the same things stand whatever order the packs load in')
check(!readFileSync(new URL('../content-planning.html', import.meta.url), 'utf8').includes('class="qa-'), "the page's parts are v19.html's own, not a copy that can fall behind view.js")
console.log(`  ${trees.length} trees (${Object.entries(each).map(([b, n]) => `${b} ${n}`).join(', ')}), ${boulders.length} boulders (${Object.entries(count(boulders, (b) => b.biome)).map(([b, n]) => `${b} ${n}`).join(', ')})`)
if (failures) { console.error(`${failures} failed`); process.exit(1) }
