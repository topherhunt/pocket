// What the content planning page stands on v19's bake: trees of their own biome off the paths, banyans apart, open rooms and wooded ones, the desert in stands, giants in the swamp's deep water, palms along the coast, and boulders of 2 to 10 m, the same ones whatever order the packs are settled in, baked as they stand, and never over 5,000 trees drawn.
//
//   node scripts/check-content-planning.mjs
import { readFileSync } from 'node:fs'
import { decodePlaced, encodePlaced, stampOf } from '../src/content/placed.js'
import { BOULDER, GIANT, settle } from '../src/content/scatter.js'
import { BOULDER_CULL } from '../src/game/world/boulders.js'
import { SHAPES, groupTrees, layPicture, metres, woodOf } from '../src/game/world/tree-swap.js'
import { BIOME_TREES, TREE_SCALE } from '../src/props/nature.js'
import { STONE_GAIN } from '../src/props/rock-bank.js'
import { clumpStems } from '../src/props/tree-photo.js'
import { BIOMES } from '../src/v19/world.js'
import { file, placeContent, sectorAt, toWrite } from './lib/content-placement.mjs'

let failures = 0
const check = (ok, label, detail = '') => { if (!ok) failures++; console.log(`${ok ? '  ok  ' : '  FAIL '} ${label}${detail ? `   ${detail}` : ''}`) }
const placed = await placeContent(), { packs, trees, boulders, sizes, peak } = placed, crown = Object.fromEntries(Object.entries(sizes).map(([id, s]) => [id, s.crown])), ids = [...new Set(Object.values(BIOME_TREES).flat())]
const groundAt = new Map(packs.flatMap((p) => p.list.map((o) => [o, p.ground]))), count = (list, f) => { const n = {}; for (const o of list) n[f(o)] = (n[f(o)] ?? 0) + 1; return n }
const nearest = (list, others) => list.map((a) => Math.min(...others.filter((b) => b !== a).map((b) => Math.hypot(a.x - b.x, a.z - b.z)))).sort((a, b) => a - b)

check(trees.every((t) => BIOME_TREES[t.biome].includes(t.id)), "every tree is one of its own biome's")
const used = new Set(trees.map((t) => t.id)), missing = ids.filter((id) => !used.has(id))
check(missing.length === 0, 'every picked tree stands somewhere', missing.join(', '))
const range = (t) => (t.giant ? GIANT : TREE_SCALE)[t.id]
check(trees.every((t) => t.scale >= range(t)[0] && t.scale <= range(t)[1]), 'every tree is within its sizes')

// Trees a hectare of each biome's open floor: how wooded it is, whatever share of the island it holds.
const area = {}
const owned = (g, x, z) => (sectorAt(x, z) === packs.findIndex((p) => p.ground === g) ? g.at(x, z) : null)
for (const { ground: g } of packs) for (let z = g.z0; z < g.z1; z += 4) for (let x = g.x0; x < g.x1; x += 4) { const p = owned(g, x, z); if (p) area[BIOMES[p.biome].name] = (area[BIOMES[p.biome].name] ?? 0) + 0.0016 }
const each = count(trees, (t) => t.biome), dense = Object.fromEntries(Object.keys(area).map((b) => [b, each[b] / area[b]]))
check(Object.entries({ forest: 80, jungle: 30, desert: 8, canyon: 40, swamp: 45, snow: 100 }).every(([b, least]) => dense[b] >= least), 'every biome is well wooded', Object.entries(dense).map(([b, d]) => `${b} ${d.toFixed(0)}/ha`).join(', '))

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
const claws = desert.filter((t) => t.id === 'dead-claw-mossy').length / desert.length
check(claws > 0.1 && claws < 0.35 && dense.desert < 16, 'the desert is thinly wooded, mostly with cactuses', `${(100 * claws).toFixed(0)}% claws`)
const swamp = inland.filter((t) => t.biome === 'swamp'), pool = (id) => { const d = swamp.filter((t) => t.id === id).map((t) => plan(t).pool).sort((a, b) => a - b); return d[d.length >> 1] }
check(pool('mangrove-stilt') * 1.5 < pool('dead-claw-mossy'), 'mangroves keep to the water and claws away from it', `half within ${pool('mangrove-stilt').toFixed(1)} m and ${pool('dead-claw-mossy').toFixed(1)} m`)
const shore = (t) => groundAt.get(t).shore(t.x, t.z), kinds = count(giants, (t) => t.id)
check(giants.length > 100 && Object.keys(GIANT).every((id) => kinds[id] > 30) && giants.every((t) => shore(t).water - groundAt.get(t).height(t.x, t.z) >= 1), 'giant mangroves and claws stand deep in the swamp water', JSON.stringify(kinds))
check(palms.length > 500 && palms.every((t) => shore(t).sea <= 10 && BIOMES[shore(t).biome].name !== 'snow'), 'palms line the coast within 10 m of the sea, none on the snow', JSON.stringify(count(palms, (t) => BIOMES[shore(t).biome].name)))
check(trees.filter((t) => !t.oasis).every((t) => groundAt.get(t).wayFrom(t.x, t.z) >= 2.9), 'no tree stands on a way')
check(inland.every((t) => t.biome === 'swamp' ? t.y >= plan(t).water - 0.75 : t.y > plan(t).water), 'only swamp trees stand in water, and all but the giants only in the shallows')
check(inland.every((t) => Math.abs(groundAt.get(t).height(t.x, t.z) - t.y) < 1e-6), 'every tree stands on the drawn ground')

const climbed = trees.filter((t) => t.biome === 'snow').map((t) => peak(t.x, t.z, t.y)), upTo = (a, b) => climbed.filter((c) => c >= a && c < b).length, floor = [0, 0, 0]
for (const { ground: g } of packs) for (let z = g.z0; z < g.z1; z += 6) for (let x = g.x0; x < g.x1; x += 6) if (owned(g, x, z)?.biome === BIOMES.findIndex((b) => b.name === 'snow')) { const y = g.height(x, z), c = peak(x, z, y); if (Number.isFinite(y)) floor[c < 0.8 ? 0 : c < 0.95 ? 1 : 2]++ }
const lush = [upTo(0, 0.8), upTo(0.8, 0.95), upTo(0.95, 2)].map((n, k) => (n / (floor[k] * 0.0036)))
check(lush[1] < lush[0] * 0.8 && lush[2] < lush[0] * 0.15 && floor[2] > 0, 'the snow\'s trees thin out up its peaks to none', `${lush.map((n) => n.toFixed(0)).join(', ')} a hectare below 80%, to 95% and over it, on ${floor.map((n) => (n * 0.0036).toFixed(1)).join(', ')} ha`)

const stones = boulders.filter((b) => b.biome === 'desert'), beside = stones.map((b) => stones.filter((o) => o !== b && Math.hypot(o.x - b.x, o.z - b.z) < 12).length)
check(beside.filter((n) => n > 0).length > stones.length * 0.85 && beside.reduce((s, n) => s + n, 0) > stones.length * 2, 'the desert\'s boulders lie in heaps', `${stones.length}, with ${(beside.reduce((s, n) => s + n, 0) / stones.length).toFixed(1)} others within 12 m of each`)
const walled = boulders.filter((b) => b.wall), widths = boulders.map((b) => b.size)
check(widths.every((w) => w >= BOULDER[0] && w <= BOULDER[1]) && Math.max(...widths) > 9 && Math.min(...widths) < 2.5, 'boulders run from 2 to 10 m', `${Math.min(...widths).toFixed(1)} to ${Math.max(...widths).toFixed(1)}`)
check(boulders.length > 2000 && walled.length > 20 && widths.filter((w) => w > 5).length > boulders.length * 0.4, 'boulders are common, many over 5 m, and some cut into a wall', `${boulders.length - walled.length} and ${walled.length}`)
check(boulders.every((b) => groundAt.get(b).wayFrom(b.x, b.z) >= b.size * 0.5 + 1), 'no boulder reaches a way')
check(boulders.every((b) => STONE_GAIN[b.biome]?.length > 0), 'every boulder has a stone of its biome to be')
check(JSON.stringify(settle([...packs].reverse().flatMap((p) => p.list))) === JSON.stringify({ trees, boulders }), 'the same things stand whatever order the packs are settled in')
const baked = file('content.bin')
check(Buffer.from(encodePlaced(toWrite(placed))).equals(Buffer.from(baked)), 'the baked trees and boulders are the ones the rule places now', 'if not: node scripts/bake-content.mjs')
const read = decodePlaced(baked), back = [...read.values()]
check(back.flatMap((p) => p.trees).length === trees.length && back.flatMap((p) => p.boulders).length === boulders.length && back.flatMap((p) => p.trees).filter((t) => t.giant).length === giants.length && packs.every((p) => read.get(p.name).stamp === p.stamp), 'they read back whole')
const flat = stampOf({ map: {}, tiles: [], water: [] }), sunk = stampOf({ map: {}, tiles: [{ y0: 1 }], water: [] })
check(flat !== sunk, 'ground baked again has another stamp')

// What is drawn from all over the island and off it, low and high: at rest, before her or behind.
const stems = trees.map((t) => ({ x: t.x, y: t.y, z: t.z, r: (crown[t.id] * t.scale) / 2, tall: 1, wood: woodOf(t) })), wood = groupTrees(stems), holder = new Int32Array(trees.length + wood.length).fill(-1)
wood.forEach((g, k) => { for (const m of g.members) holder[m] = k })
// How wide each clump's card stands beside the trees it is for, crowns included.
const wide = wood.map((g) => {
  const of = g.trees.map((i) => stems[i]), id = trees[g.trees[0]].id, scale = (TREE_SCALE[id][0] + TREE_SCALE[id][1]) / 2
  const { picture, axes } = layPicture(SHAPES[g.level].map((s) => ({ stems: clumpStems(Array(s.n).fill(id), s, () => ({ scale, crown: crown[id] * scale }), 1).map((t) => ({ ...t, tall: 1 })) })), of, g), xs = picture.stems.flatMap((t) => [t.x - t.r, t.x + t.r])
  return ((Math.max(...xs) - Math.min(...xs)) * Math.hypot(axes.x.x, axes.x.z)) / (2 * g.u)
}).sort((a, b) => a - b), share = (f) => wide[Math.floor(f * (wide.length - 1))]
check(share(0.05) > 0.8 && share(0.95) < 1.2, 'a clump card is as wide as its trees stand', `nine in ten from ${share(0.05).toFixed(2)} to ${share(0.95).toFixed(2)} times`)
const heads = []
for (const y of [2, 100, 200, 400]) for (let x = -1800; x <= 1800; x += 300) for (let z = -1800; z <= 1800; z += 300) heads.push({ x, y, z })
for (const y of [2, 1500]) for (const r of [2600, 3500]) for (let a = 0; a < 6; a++) heads.push({ x: r * Math.cos(a), y, z: r * Math.sin(a) })
let most = { n: 0 }, rocks = 0
for (const head of heads) {
  const on = wood.map((g) => metres(g, head) - g.reach > g.at), drawn = (m) => holder[m] < 0 || !on[holder[m]]
  const clumps = wood.filter((_, k) => on[k] && drawn(trees.length + k)).length, lone = trees.filter((_, i) => drawn(i)).length
  if (clumps + lone > most.n) most = { n: clumps + lone, clumps, lone, head }
  rocks = Math.max(rocks, boulders.filter((b) => metres(b, head) < b.size * BOULDER_CULL).length)
}
check(most.n > 1000 && most.n <= 5000, 'never over 5,000 trees and clumps drawn at once', `${most.n} at most, ${most.clumps} clumps and ${most.lone} trees, from ${Object.values(most.head).join(', ')}; ${rocks} boulders at most`)
check(!readFileSync(new URL('../content-planning.html', import.meta.url), 'utf8').includes('class="qa-'), "the page's parts are v19.html's own, not a copy that can fall behind view.js")
console.log(`  ${trees.length} trees (${Object.entries(each).map(([b, n]) => `${b} ${n}`).join(', ')}), ${boulders.length} boulders (${Object.entries(count(boulders, (b) => b.biome)).map(([b, n]) => `${b} ${n}`).join(', ')})`)
if (failures) { console.error(`${failures} failed`); process.exit(1) }
