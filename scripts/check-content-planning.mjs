// What the content planning page stands on v19's bake: trees of their own biome off the paths, banyans apart, open rooms and wooded ones, the desert in stands, giants in the swamp's deep water, palms along the coast, and boulders of 2 to 10 m, the same ones whatever order the packs load in.
//
//   node scripts/check-content-planning.mjs
import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { groundOf } from '../src/content/ground.js'
import { BOULDER, GIANT, candidates, settle } from '../src/content/scatter.js'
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
  return { ground, list: candidates(ground, (x, z) => owner[cell(z) * side + cell(x)] === s, { palms: new Float32Array(file(`s${s}/trees.bin`)), picks: BIOME_TREES, scales: TREE_SCALE, sizes }) }
})
const { trees, boulders } = settle(packs.flatMap((p) => p.list))
const groundAt = new Map(packs.flatMap((p) => p.list.map((o) => [o, p.ground]))), count = (list, f) => { const n = {}; for (const o of list) n[f(o)] = (n[f(o)] ?? 0) + 1; return n }
const nearest = (list, others) => list.map((a) => Math.min(...others.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.z - b.z)))).sort((a, b) => a - b)

check(trees.every((t) => BIOME_TREES[t.biome].includes(t.id)), "every tree is one of its own biome's")
const used = new Set(trees.map((t) => t.id)), missing = ids.filter((id) => !used.has(id))
check(missing.length === 0, 'every picked tree stands somewhere', missing.join(', '))
const range = (t) => (t.giant ? GIANT : TREE_SCALE)[t.id]
check(trees.every((t) => t.scale >= range(t)[0] && t.scale <= range(t)[1]), 'every tree is within its sizes')

// Trees a hectare of each biome's open floor: how wooded it is, whatever share of the island it holds.
const area = {}
const owned = (g, x, z) => (owner[cell(z) * side + cell(x)] === packs.findIndex((p) => p.ground === g) ? g.at(x, z) : null)
for (const { ground: g } of packs) for (let z = g.z0; z < g.z1; z += 4) for (let x = g.x0; x < g.x1; x += 4) { const p = owned(g, x, z); if (p) area[BIOMES[p.biome].name] = (area[BIOMES[p.biome].name] ?? 0) + 0.0016 }
const each = count(trees, (t) => t.biome), dense = Object.fromEntries(Object.keys(area).map((b) => [b, each[b] / area[b]]))
check(Object.entries({ forest: 50, jungle: 30, desert: 16, canyon: 40, swamp: 45, snow: 70 }).every(([b, least]) => dense[b] >= least), 'every biome is well wooded', Object.entries(dense).map(([b, d]) => `${b} ${d.toFixed(0)}/ha`).join(', '))

const banyans = trees.filter((t) => t.id === 'jungle-banyan'), apart = nearest(banyans, banyans)
let touching = 0
for (const a of banyans) for (const b of banyans) if (a !== b && Math.hypot(a.x - b.x, a.z - b.z) < a.crown + b.crown) touching++
check(touching === 0, "no banyan's crown touches another's", `${banyans.length} of them, the nearest two ${apart[0].toFixed(1)} m apart, half within ${apart[apart.length >> 1].toFixed(0)} m`)
const spans = banyans.map((t) => t.scale)
check(Math.max(...spans) > 2 * Math.min(...spans), 'the largest banyan is over twice the smallest', `${Math.min(...spans).toFixed(2)} to ${Math.max(...spans).toFixed(2)}`)

const plan = (o) => groundAt.get(o).at(o.x, o.z), inland = trees.filter((t) => t.biome !== 'coast' && !t.giant), giants = trees.filter((t) => t.giant), palms = trees.filter((t) => t.biome === 'coast' && !t.oasis)
// Trees per hectare of each room of 400 m² or more, by biome.
const rooms = new Map(), key = (p) => `${p.biome} ${p.room}`
for (const { ground: g } of packs) for (let z = g.z0; z < g.z1; z += 4) for (let x = g.x0; x < g.x1; x += 4) { const p = owned(g, x, z); if (p) { const k = key(p); rooms.has(k) ? rooms.get(k).m2 += 16 : rooms.set(k, { biome: BIOMES[p.biome].name, m2: 16, n: 0 }) } }
for (const t of inland) { const r = rooms.get(key(plan(t))); if (r) r.n++ }
for (const biome of ['snow', 'forest']) {
  const per = [...rooms.values()].filter((r) => r.biome === biome && r.m2 >= 400).map((r) => (r.n / r.m2) * 1e4).sort((a, b) => a - b), q = (f) => per[Math.floor(per.length * f)]
  check(q(0.85) > 4 * Math.max(8, q(0.15)), `${biome}: some rooms are open and some deep in trees`, `${per.length} rooms: a sixth under ${q(0.15).toFixed(0)}/ha, half under ${q(0.5).toFixed(0)}, a sixth over ${q(0.85).toFixed(0)}`)
}
const desert = trees.filter((t) => t.biome === 'desert'), byTree = nearest(desert, desert)
let bare = 0, sand = 0
for (const { ground: g } of packs) for (let z = g.z0; z < g.z1; z += 12) for (let x = g.x0; x < g.x1; x += 12) if (owned(g, x, z)?.biome === BIOMES.findIndex((b) => b.name === 'desert')) { sand++; if (!desert.some((t) => Math.hypot(t.x - x, t.z - z) < 12)) bare++ }
check(byTree[byTree.length >> 1] < 6 && bare / sand > 0.4, 'the desert\'s trees stand in clusters with bare ground between', `half have a neighbour within ${byTree[byTree.length >> 1].toFixed(1)} m, ${((100 * bare) / sand).toFixed(0)}% of the sand is over 12 m from any`)
const swamp = inland.filter((t) => t.biome === 'swamp'), pool = (id) => { const d = swamp.filter((t) => t.id === id).map((t) => plan(t).pool).sort((a, b) => a - b); return d[d.length >> 1] }
check(pool('mangrove-stilt') * 1.5 < pool('dead-claw-mossy'), 'mangroves keep to the water and claws away from it', `half within ${pool('mangrove-stilt').toFixed(1)} m and ${pool('dead-claw-mossy').toFixed(1)} m`)
const shore = (t) => groundAt.get(t).shore(t.x, t.z), kinds = count(giants, (t) => t.id)
check(giants.length > 100 && Object.keys(GIANT).every((id) => kinds[id] > 30) && giants.every((t) => shore(t).water - groundAt.get(t).height(t.x, t.z) >= 1), 'giant mangroves and claws stand deep in the swamp water', JSON.stringify(kinds))
check(palms.length > 500 && palms.every((t) => shore(t).sea <= 10 && BIOMES[shore(t).biome].name !== 'snow'), 'palms line the coast within 10 m of the sea, none on the snow', JSON.stringify(count(palms, (t) => BIOMES[shore(t).biome].name)))
check(trees.filter((t) => !t.oasis).every((t) => groundAt.get(t).wayFrom(t.x, t.z) >= 2.9), 'no tree stands on a way')
check(inland.every((t) => t.biome === 'swamp' ? t.y >= plan(t).water - 0.75 : t.y > plan(t).water), 'only swamp trees stand in water, and all but the giants only in the shallows')
check(inland.every((t) => Math.abs(groundAt.get(t).height(t.x, t.z) - t.y) < 1e-6), 'every tree stands on the drawn ground')

const walled = boulders.filter((b) => b.wall), widths = boulders.map((b) => b.size)
check(widths.every((w) => w >= BOULDER[0] && w <= BOULDER[1]) && Math.max(...widths) > 9 && Math.min(...widths) < 2.5, 'boulders run from 2 to 10 m', `${Math.min(...widths).toFixed(1)} to ${Math.max(...widths).toFixed(1)}`)
check(boulders.length > 2000 && walled.length > 20 && widths.filter((w) => w > 5).length > boulders.length * 0.4, 'boulders are common, many over 5 m, and some cut into a wall', `${boulders.length - walled.length} and ${walled.length}`)
check(boulders.every((b) => groundAt.get(b).wayFrom(b.x, b.z) >= b.size * 0.5 + 1), 'no boulder reaches a way')
check(boulders.every((b) => STONE_GAIN[b.biome]?.length > 0), 'every boulder has a stone of its biome to be')
check(JSON.stringify(settle([...packs].reverse().flatMap((p) => p.list))) === JSON.stringify({ trees, boulders }), 'the same things stand whatever order the packs load in')
check(!readFileSync(new URL('../content-planning.html', import.meta.url), 'utf8').includes('class="qa-'), "the page's parts are v19.html's own, not a copy that can fall behind view.js")
console.log(`  ${trees.length} trees (${Object.entries(each).map(([b, n]) => `${b} ${n}`).join(', ')}), ${boulders.length} boulders (${Object.entries(count(boulders, (b) => b.biome)).map(([b, n]) => `${b} ${n}`).join(', ')})`)
if (failures) { console.error(`${failures} failed`); process.exit(1) }
