// Swamp water gate (design/pocket/09-terrain-v5.md "Swamp water"): every swamp room has water within reach of its walkable ground, divots, a wadeable route between its exits, spawnable pools for hatchlings and mangroves at the water; non-swamp rooms do not change with the flag.
import { planGraph } from '../src/v4/graph.js'
import { ROOM5 } from '../src/v5/room-lab.js'
import { terraRoom } from '../src/v5/terra.js'
import { KIND, dist2 } from '../src/v5/sculpt.js'
import { MOVE, hop } from '../src/v5/move.js'
import { SWAMP_WATER, SW, swampFields, waterSampler, waterTerms } from '../src/v5/swamp-water.js'
import { scatter } from '../src/v5/scatter.js'
import { planContent } from '../src/v5/content.js'
import { roomWild } from '../src/v5/wild.js'
import { HABITATS, TIER_ORDER } from '../src/pocket/habitat.js'
import { fitOf } from '../src/pocket/spawn.js'
import { loadMacroNode } from './lib/v4-macro.mjs'

let failed = 0
const check = (ok, what) => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) failed++ }
const macro = await loadMacroNode(), graph = planGraph(macro, { seed: 1, rooms: 42, minExits: ROOM5.minExits, shares: ROOM5.shares })
const only = process.argv[2] ? new Set(process.argv.slice(2).map(Number)) : null
const content = planContent(graph, { seed: 1 })
const swamps = graph.rooms.filter((r) => r.biome === 'swamp' && (!only || only.has(r.id)))

const G = { reach: 15, share: 0.9, mangrove: 20, divots: 4, density: 1 / 40000, spawn: 60 }
const swimmers = Object.entries(HABITATS).filter(([, h]) => h.biomes.includes('swamp') && h.ground.every((g) => g === 'still' || g === 'stream') && Object.values(h.forms).includes('H')).map(([f]) => f)

// Walk the floor 4-connected with the movement rule, wading when `wet`.
function reachFrom(f, k0, wet) {
  const { n, N, F, kind, swamp } = f, floor = (k) => kind[k] === KIND.FLOOR
  const span = (k) => ({ top: F[k], water: wet && swamp.W[k] === swamp.W[k] ? swamp.W[k] : null }), seen = new Uint8Array(N), ctx = { parasail: false, swim: false }, st = [k0]
  seen[k0] = 1
  while (st.length) {
    const k = st.pop(), x = k % n
    for (const q of [x < n - 1 ? k + 1 : -1, x > 0 ? k - 1 : -1, k + n, k - n]) if (q >= 0 && q < N && !seen[q] && floor(q) && hop(span(k), span(q), ctx).ok) { seen[q] = 1; st.push(q) }
  }
  return seen
}

let groupsIn = 0, roomsWith = 0
for (const r of swamps) {
  const f = terraRoom(graph, macro, r.id).field, { n, N, F, kind, swamp } = f, id = r.id
  console.log(`room ${id}`)
  const own = (k) => kind[k] === KIND.FLOOR, w = swampFields(f)
  let walk = 0
  for (let k = 0; k < N; k++) if (own(k)) walk++
  const near = Float32Array.from(dist2(Array.from(w.depth, (v, k) => (v >= 0.15 || kind[k] === KIND.WATER ? 1 : 0)), n), Math.sqrt)
  let withWater = 0
  for (let k = 0; k < N; k++) if (own(k) && near[k] <= G.reach) withWater++
  check(withWater / walk >= G.share, `${(100 * withWater / walk).toFixed(1)}% of ${walk} walkable px have water (or the sea) within ${G.reach} m (>= ${100 * G.share}%)`)
  const pools = swamp.bodies.filter((b) => b.kind === 1).length, chans = swamp.bodies.filter((b) => b.kind === 2).length
  check(pools >= G.divots && pools / walk >= G.density, `${pools} divots (${(1e4 * pools / walk).toFixed(1)} per 10k px), ${chans} channels`)
  let deep = 0, shallow = 0, wetPx = 0, bad = 0
  for (let k = 0; k < N; k++) if (own(k) && w.depth[k] > 0) { wetPx++; if (w.depth[k] > MOVE.wade) deep++; else shallow++; if (F[k] < 0.4) bad++ }
  check(deep > 0 && shallow > deep, `${wetPx} wet px: ${shallow} wadeable, ${deep} deeper than ${MOVE.wade} m`)
  check(bad === 0, `no bed under 0.4 m (above the sea)`)
  const exits = f.lab.nodes.filter((d) => d.kind === 'exit').map((d) => Math.round(d.at[1]) * n + Math.round(d.at[0]))
  let broken = 0, pairs = 0
  for (const a of exits) {
    const dry = reachFrom(f, a, false), wet = reachFrom(f, a, true)
    for (const b of exits) if (a !== b) { pairs++; if (dry[b] && !wet[b]) broken++ }
  }
  check(exits.length > 1 && broken === 0, `wadeable route between ${pairs} exit pairs (${broken} cut by deep water)`)
  let spawnable = 0, fits = 0
  for (let k = 0; k < N; k++) {
    if (!own(k) || !(w.depth[k] > 0)) continue
    const t = waterTerms({ depth: w.depth[k], kind: swamp.K[k] === 2 ? 'stream' : 'still', wide: w.wide[k] === 1, dist: 0 })
    const site = { biome: 'swamp', cave: false, cover: 0, steep: 0, high: 0, far: 1, ...t }
    if (swimmers.some((fam) => fitOf(fam, site) > 0)) spawnable++
    else if (t.water) fits++
  }
  check(spawnable >= G.spawn, `${spawnable} px spawn a water hatchling (${swimmers.join(', ')}) (>= ${G.spawn})`)
  const fl = scatter(f, f.fillGrid()), mg = fl.mangroves, M = mg.length / 4
  const mset = new Uint8Array(N)
  for (let t = 0; t < M; t++) mset[Math.round(mg[t * 4 + 2]) * n + Math.round(mg[t * 4])] = 1
  const nm = Float32Array.from(dist2(mset, n), Math.sqrt)
  let near20 = 0
  for (let k = 0; k < N; k++) if (own(k) && nm[k] <= G.mangrove) near20++
  check(M > 0 && near20 / walk >= G.share, `${M} mangroves; ${(100 * near20 / walk).toFixed(1)}% of walkable px within ${G.mangrove} m of one (>= ${100 * G.share}%)`)
  // roomWild over the room's pixels: water-ground groups stand in water of hatchling depth, over a week of days and hours.
  const water = waterSampler(f), standable = (x, z) => { const k = Math.round(z) * n + Math.round(x); return x < 0 || z < 0 || x >= n || z >= n || !own(k) ? null : F[k] }
  // No discs reads as wholly safe, so a town room gets one at the middle, as its town has in the client.
  const townDisc = content.rooms.find((r) => r.id === id).safe ? [{ x: n / 2, z: n / 2, r: 40 }] : []
  let inWater = 0, wrong = 0
  for (let day = 0; day < 7; day++) for (const hour of [4, 12, 20]) {
    const { groups } = roomWild({ content, roomId: id, seed: 1, day, hour, field: () => 0.5, standable, bounds: [0, 0, n, n], water, safe: townDisc, doors: f.lab.nodes.filter((d) => d.kind === 'exit').map((d) => ({ to: d.to, at: d.door.at, y: d.door.y })) })
    for (const g of groups) if (swimmers.includes(g.family)) { inWater++; const d = w.depth[Math.round(g.z) * n + Math.round(g.x)]; if (d < SW.hatch[0]) wrong++ }
  }
  groupsIn += inWater; roomsWith += inWater > 0 ? 1 : 0
  check(wrong === 0, `${inWater} water-family groups over 7 days, ${wrong} in under ${SW.hatch[0]} m of water`)
  check(fl.trees.length / 4 <= 1000, `${fl.trees.length / 4} trees incl. mangroves (<= 1000 cards)`)
}

console.log(`${roomsWith} of ${swamps.length} swamp rooms spawn water-family groups (${groupsIn} in all)`)
check(roomsWith >= Math.ceil(swamps.length / 2), `water-family groups spawn in at least half the swamp rooms`)

// The flag leaves other rooms untouched.
const other = graph.rooms.find((r) => r.biome !== 'swamp' && r.exits.length)
const cmp = (a, b) => a.length === b.length && a.every((v, i) => v === b[i] || (v !== v && b[i] !== b[i]))
const snap = () => { const f = terraRoom(graph, macro, other.id).field; return { g: f.fillGrid(), F: f.F, kind: f.kind } }
SWAMP_WATER.on = true; const on = snap(); SWAMP_WATER.on = false; const off = snap(); SWAMP_WATER.on = true
check(cmp(on.g, off.g) && cmp(on.F, off.F) && cmp(on.kind, off.kind), `room ${other.id} (${other.biome}) identical with the flag on and off`)
if (swamps.length) {
  const s = swamps[0].id
  SWAMP_WATER.on = false
  const f = terraRoom(graph, macro, s).field
  SWAMP_WATER.on = true
  check(f.swamp === null, `flag off: swamp room ${s} has no swamp field`)
}
console.log(failed ? `\n${failed} FAILED` : '\nall ok')
process.exit(failed ? 1 : 0)
