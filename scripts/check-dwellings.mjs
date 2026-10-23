// Node-side gate for the nonhuman peoples' settlements (src/v2/layers/settlements.js, src/v2/render/dwellings; design/pocket/peoples/dwellings.md): deterministic siting on the island, clear of roads, towns, other sites and water, and dwellings that stay in their discs and inside the draw budget.
//
//   node scripts/check-dwellings.mjs     (after npm run bake:v3)

import { SEED } from '../src/v2/config.js'
import { planWorld } from '../src/v2/layers/world-plan.js'
import { townsOccupyAt } from '../src/v2/layers/towns.js'
import { SETTLEMENTS, hiddenSites } from '../src/v2/layers/settlements.js'
import { buildSettlement } from '../src/v2/render/dwellings/index.js'
import { loadIslandField } from './lib/island-field.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

// planWorld lays its roads into `layers`, so each plan takes a fresh island.
async function plan() {
  const w = await loadIslandField(SEED)
  const surface = (x, z) => field.heightAt(x, z)
  const { heightmap: hm, layers, field, coast, biome } = w
  return { w, plan: planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface, layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome }) }
}
const { w: { layers, field }, plan: first } = await plan()
const surface = (x, z) => field.heightAt(x, z)
const { settlements, townPlan, roadPlan, trailPlan, labyrinthPlan, shorePlan, sites } = first
const wet = (x, z) => {
  const level = layers.waterLevelAt(x, z)
  return level !== null && surface(x, z) < level + 0.3
}

// --- siting ---
check(JSON.stringify((await plan()).plan.settlements) === JSON.stringify(settlements), 'a second plan sites the same settlements', `${settlements.length} sites`)
for (const [people, S] of Object.entries(SETTLEMENTS)) {
  const mine = settlements.filter((s) => s.people === people)
  const want = Object.values(S.biomes).reduce((n, k) => n + k, 0)
  check(mine.length >= 2, `${people}: at least two settlements sited`, `${mine.length} of ${want} wanted`)
  for (const [b, k] of Object.entries(S.biomes)) check(mine.filter((s) => s.biome === b).length <= k, `${people}: no more than ${k} in ${b}`)
  for (const a of mine) for (const o of mine) if (a !== o) check(Math.hypot(a.x - o.x, a.z - o.z) >= S.spacing, `${people}: ${a.id} and ${o.id} stand ${S.spacing} m apart`)
}
const ways = [...roadPlan.ways.filter((w) => w.pts).flatMap((w) => w.pts), ...[trailPlan, labyrinthPlan, shorePlan].flatMap((p) => p.records.flatMap((r) => r.pts))]
const registered = sites.filter((s) => !settlements.some((t) => t.id === s.id))
for (const s of settlements) {
  const d = (p) => Math.hypot(p[0] - s.x, p[2] - s.z)
  check(ways.every((p) => d(p) > s.r), `${s.id} has no road or trail point inside its ${s.r} m disc`)
  check(!townsOccupyAt(townPlan.towns, s.x, s.z, s.r), `${s.id} stands clear of every town`)
  check(registered.every((o) => Math.hypot(o.x - s.x, o.z - s.z) >= s.r + o.r), `${s.id} stands clear of every other registered site`)
  const ring = Array.from({ length: 8 }, (_, k) => [s.x + Math.cos((k / 8) * 2 * Math.PI) * s.r, s.z + Math.sin((k / 8) * 2 * Math.PI) * s.r])
  if (s.people === 'mirefolk') check(wet(s.x, s.z) || ring.some(([x, z]) => wet(x, z)), `${s.id} stands in the shallows`)
  else check(!wet(s.x, s.z) && ring.every(([x, z]) => !wet(x, z)), `${s.id} stands on dry ground`)
  check(sites.some((o) => o.id === s.id), `${s.id} is in the site registry`)
}

// --- dwellings (a hidden people's glade is drawn by no settlement; scripts/check-leafkin-glades.mjs) ---
const ctx = { ground: surface, level: (x, z) => layers.waterLevelAt(x, z) }
let draws = 0
const drawn = settlements.filter((s) => !hiddenSites(settlements).includes(s))
for (const s of drawn) {
  const a = buildSettlement(s, ctx)
  const b = buildSettlement(s, ctx)
  check(a.triangles === b.triangles && JSON.stringify(a.folk) === JSON.stringify(b.folk), `${s.id} builds the same twice`, `${a.triangles} triangles`)
  check(a.triangles <= 30000, `${s.id} is within 30k triangles`, `${a.triangles}`)
  const calls = 1 + (a.glow === null ? 0 : 1)
  draws = Math.max(draws, calls)
  check(calls <= 2, `${s.id} draws in at most two calls`, `${calls}`)
  check(a.footprints.length > 0 && a.footprints.every((f) => Math.hypot(f.x - s.x, f.z - s.z) + f.r <= s.r + 0.5), `${s.id}'s footprints stay inside its disc`, a.footprints.map((f) => (Math.hypot(f.x - s.x, f.z - s.z) + f.r).toFixed(1)).join(' '))
  check(a.folk.length >= 3 && a.folk.every((f) => f.people === s.people && typeof f.role === 'string' && Number.isFinite(f.x + f.y + f.z + f.yaw)), `${s.id} holds at least three inhabitants with a role and a pose`, `${a.folk.length}`)
  check(a.stones.length > 0, `${s.id} gives the walker stone to meet`, `${a.stones.length} boxes`)
}
// The most settlements any one site sees inside their culls, two draws each, against the frame's 25.
const seen = Math.max(...drawn.map((s) => drawn.filter((o) => Math.hypot(o.x - s.x, o.z - s.z) - o.r < SETTLEMENTS[o.people].cull).length))
check(seen * 2 <= 25, 'no viewpoint at a settlement draws more than 25 settlement calls', `${seen} settlements in range, ${seen * 2} calls worst case`)

console.log(failures ? `\n${failures} failed` : '\nall ok')
process.exit(failures ? 1 : 0)
