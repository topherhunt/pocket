// Node-side gate for the world plan on the v3 island (src/v2/layers/world-plan.js against src/v3/generate.js; design/pocket/workstreams/world-map.md deliverable 1). The client does not boot the island with a plan yet, so this is the only place the plan stands on it.
//
//   node scripts/check-world-island.mjs
//
// About 32 s, most of it generate(); 1.3 GB peak.

import { SEED } from '../src/v2/config.js'
import { Heightmap } from '../src/v2/height/heightmap.js'
import { V2Height } from '../src/v2/height/field.js'
import { RELIEF_DEFAULTS } from '../src/v2/height/relief.js'
import { Layers } from '../src/v2/layers/layers.js'
import { TOWN, townsOccupyAt } from '../src/v2/layers/towns.js'
import { SiteRegistry } from '../src/v2/layers/site-registry.js'
import { TRAIL } from '../src/v2/layers/trails.js'
import { OPENING, planWorld } from '../src/v2/layers/world-plan.js'
import { generate } from '../src/v3/generate.js'
import { FineJitter } from '../src/v3/fine.js'
import { CoastDistance } from '../src/v3/coast.js'
import { BiomeQuery } from '../src/v3/query.js'
import { BIOMES } from '../src/v3/biomes.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

// Built as src/v3/main.js builds it.
const a = generate({ seed: SEED })
const hm = Heightmap.fromRaw({ width: a.n, height: a.n, data: a.height, meta: a.meta })
const layers = Layers.deserialize(a.doc)
const field = new V2Height({ heightmap: hm, layers: new Layers(), seed: SEED, relief: RELIEF_DEFAULTS, detail: new FineJitter({ seed: SEED, cell: a.cell }) })
field.setLayers(layers)
const coast = new CoastDistance(a.height, a.n, a.cell)
const ground = (x, z) => hm.sample(x, z)
const biomes = new BiomeQuery(a.ground, a.n, a.cell)
const biome = (x, z) => BIOMES[biomes.at(x, z)].id

const t0 = performance.now()
const { townPlan: { towns }, roadPlan, mouths, trailPlan, labyrinthPlan, spawn, shorePlan, sites } = planWorld({ heightmap: hm, ground, field, surface: (x, z) => field.heightAt(x, z), layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome })
check(performance.now() - t0 < 6000, 'the plan lays in under 6 s', `${(performance.now() - t0).toFixed(0)} ms`)

// --- towns (bible §2: villages within 1 km of the sea, but the snow's) ---
const [least, most] = TOWN.site.island.perBiome
const perBiome = BIOMES.map((b) => [b.id, towns.filter((t) => biome(t.x, t.z) === b.id).length])
check(perBiome.every(([, k]) => k >= least && k <= most), `every biome holds ${least} to ${most} towns`, perBiome.map(([id, k]) => `${id} ${k}`).join(', '))
const off = towns.filter((t) => !TOWN.site.island.inland.includes(biome(t.x, t.z))).map((t) => coast.at(t.x, t.z))
check(off.every((d) => d <= TOWN.site.coastMax), `every town centre but the inland biomes' within ${TOWN.site.coastMax} m of the sea`, `furthest ${Math.max(...off).toFixed(0)} m`)
const quads = new Set(towns.map((t) => Math.floor(((Math.atan2(t.z, t.x) + Math.PI) / (2 * Math.PI)) * 4) % 4))
check(quads.size === 4, 'towns stand on every side of the island', `${quads.size} of 4 quadrants`)

// --- nothing in the sea ---
const atSea = (label, pts) => {
  const wet = pts.filter(([x, z]) => coast.at(x, z) < 0)
  check(wet.length === 0, `no ${label} stands in the sea`, `${wet.length} of ${pts.length}${wet.length ? ` first at (${wet[0][0].toFixed(0)}, ${wet[0][1].toFixed(0)})` : ''}`)
}
atSea('town centre', towns.map((t) => [t.x, t.z]))
atSea('building', towns.flatMap((t) => t.buildings.map((b) => [b.x, b.z])))
atSea('cave mouth', mouths.map((m) => [m.x, m.z]))
atSea('labyrinth', labyrinthPlan.sites.map((s) => [s.cx, s.cz]))
check(mouths.length >= 40, 'the island has cave mouths at its cliff feet', `${mouths.length}`)
check(labyrinthPlan.sites.length >= 10, 'the island has labyrinths', `${labyrinthPlan.sites.length}`)

// --- the site registry: every place listed once, none on another's footprint ---
{
  const again = new SiteRegistry()
  const over = []
  for (const s of sites) {
    if (again.occupied(s.x, s.z, s.r)) over.push(`${s.kind} ${s.id}`)
    const t = s.kind === 'town' ? towns.find((q) => q.id === s.id) : null
    again.add(s.kind, s.id, s.x, s.z, s.r, t && ((x, z, pad) => townsOccupyAt([t], x, z, pad)))
  }
  const count = (kind) => sites.filter((s) => s.kind === kind).length
  check(count('town') === towns.length && count('opening') === 1 && count('mouth') === mouths.length && count('labyrinth') === labyrinthPlan.sites.length && new Set(sites.map((s) => `${s.kind}:${s.id}`)).size === sites.length, 'the registry lists every town, cave mouth and labyrinth and the opening once each', `${sites.length} sites`)
  check(over.length === 0, 'no site stands on the footprint of one sited before it', `${over.length}${over.length ? `: ${over.slice(0, 4).join(', ')}` : ''}`)
}

// --- every river crossing bridged: no road or trail point stands in water ---
const roadPts = roadPlan.ways.filter((w) => w.pts).flatMap((w) => w.pts)
const trailPts = [...trailPlan.records, ...labyrinthPlan.records, ...shorePlan.records].flatMap((r) => r.pts)
for (const [label, pts] of [['road', roadPts], ['trail', trailPts]]) {
  const wet = pts.filter(([x, , z]) => {
    const l = layers.waterLevelAt(x, z)
    return l !== null && ground(x, z) < l
  })
  check(wet.length === 0, `no ${label} point stands in a river, lake or the sea`, `${wet.length} of ${pts.length}`)
}

// --- one web: every town, mouth and labyrinth on it by road or trail ---
// Union-find over road nodes, then towns through their ports, then each trail onto the way (or earlier trail) its end lands on.
const { ways, nodes } = roadPlan
const trails = [trailPlan, labyrinthPlan, shorePlan].flatMap((p) => p.trails.map((t, k) => ({ ...t, rec: p.records[k] })))
const T0 = nodes.length, R0 = T0 + towns.length
const up = Array.from({ length: R0 + trails.length }, (_, i) => i)
const find = (i) => (up[i] === i ? i : (up[i] = find(up[i])))
const join = (i, j) => { up[find(i)] = find(j) }
for (const w of ways) join(w.a, w.b)
for (const n of nodes) if (n.town >= 0 && n.ways.length > 0) join(n.id, T0 + n.town)
const nearestWay = (x, z) => {
  let best = -1, bd = Infinity
  for (const w of ways) for (let k = 1; k < (w.pts?.length ?? 0); k++) {
    const [ax, , az] = w.pts[k - 1], [bx, , bz] = w.pts[k]
    const vx = bx - ax, vz = bz - az
    const t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1)))
    const d = Math.hypot(ax + vx * t - x, az + vz * t - z)
    if (d < bd) { bd = d; best = w }
  }
  return best
}
const byRecord = new Map(trails.map((t, k) => [t.rec.id, k]))
trails.forEach((t, k) => {
  const [x, , z] = t.rec.pts.at(-1)
  if (t.onto === 'road') join(R0 + k, nearestWay(x, z).a)
  else join(R0 + k, R0 + byRecord.get(t.onto))
})
const sizes = new Map()
towns.forEach((_, i) => sizes.set(find(T0 + i), (sizes.get(find(T0 + i)) ?? 0) + 1))
const web = [...sizes.entries()].sort((p, q) => q[1] - p[1])[0][0]
const cut = towns.filter((_, i) => find(T0 + i) !== web).map((t) => t.name)
check(cut.length === 0, 'one web joins every town', `${towns.length - cut.length} of ${towns.length}; cut off: ${cut.join(', ') || 'none'}; failed links: ${roadPlan.failed.join(', ') || 'none'}`)
const onWeb = (list, idOf) => {
  const k = new Map(trails.map((t, i) => [`${t.rec.id.startsWith('lane') ? 'lane' : 'trail'}:${t.mouth}`, i]))
  return list.filter((m) => { const i = k.get(idOf(m)); return i === undefined || find(R0 + i) !== web })
}
const lostMouths = onWeb(mouths, (m) => `trail:${m.id}`)
check(lostMouths.length === 0, 'every cave mouth is on the web by its trail', `${mouths.length - lostMouths.length} of ${mouths.length}`)
// A labyrinth no trail reaches, ladders and all, stands with none.
const laned = labyrinthPlan.sites.filter((s) => !labyrinthPlan.failed.includes(`${s.rx},${s.rz}`))
const lostLabs = onWeb(laned, (s) => `lane:${s.rx},${s.rz}`)
check(lostLabs.length === 0, 'every labyrinth with a trail is on the web by it', `${laned.length - lostLabs.length} of ${laned.length}; ${labyrinthPlan.sites.length - laned.length} of ${labyrinthPlan.sites.length} out of reach`)
// --- the opening cove (bible §7): dry shingle on the windward forest coast, a shore walk from its forest village, on the web ---
const first = towns.reduce((a, b) => (Math.hypot(a.x - spawn.x, a.z - spawn.z) < Math.hypot(b.x - spawn.x, b.z - spawn.z) ? a : b))
const walk = Math.hypot(first.x - spawn.x, first.z - spawn.z)
const shore = coast.at(spawn.x, spawn.z)
check(shore >= OPENING.coast[0] && shore <= OPENING.coast[1] && biome(spawn.x, spawn.z) === OPENING.biome && spawn.nx >= OPENING.windward, 'the spawn stands on dry shingle of the windward forest coast', `(${spawn.x.toFixed(0)}, ${spawn.z.toFixed(0)}), ${shore.toFixed(0)} m inland, facing ${spawn.nx.toFixed(2)} east`)
check(biome(first.x, first.z) === OPENING.biome && walk >= OPENING.village[0] && walk <= OPENING.village[1], 'the spawn\'s nearest town is a forest village a shore walk away', `${first.name}, ${walk.toFixed(0)} m`)
const shoreTrail = trails.findIndex((t) => t.mouth === 'opening')
check(shoreTrail >= 0 && find(R0 + shoreTrail) === web && towns.every((t) => Math.hypot(t.x - spawn.x, t.z - spawn.z) > t.radius + OPENING.clear) && mouths.every((m) => Math.hypot(m.x - spawn.x, m.z - spawn.z) >= OPENING.clear), 'the spawn is on the web by its trail and clear of towns and cave mouths', shoreTrail >= 0 ? `${trails[shoreTrail].length.toFixed(0)} m of trail` : 'no trail')
// --- trail climbs: rail ties where a walker could still climb, a ladder only where it could not ---
const allTrails = trails.map((t) => [t, t.rec])
const gradeOf = (pts, [i, j]) => {
  let run = 0, rise = 0
  for (let k = i + 1; k <= j; k++) { run += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][2] - pts[k - 1][2]); rise += Math.abs(pts[k][1] - pts[k - 1][1]) }
  return rise / run
}
const climbs = (key) => allTrails.flatMap(([t, rec]) => t[key].map((r) => ({ grade: gradeOf(rec.pts, r), rise: Math.abs(rec.pts[r[1]][1] - rec.pts[r[0]][1]) })))
const ties = climbs('ties'), ladders = climbs('ladders')
const fmt = (list) => list.length ? `grade ${Math.min(...list.map((c) => c.grade)).toFixed(2)}..${Math.max(...list.map((c) => c.grade)).toFixed(2)}, rise up to ${Math.max(...list.map((c) => c.rise)).toFixed(0)} m` : 'none'
check(ties.every((c) => c.grade <= TRAIL.ties.max + 1e-9) && ladders.every((c) => c.grade >= TRAIL.ties.max - 1e-9), `trails climb walkable grades on rail ties and only steeper ones on ladders (${TRAIL.ties.max})`, `${ties.length} tie runs, ${fmt(ties)}; ${ladders.length} ladders, ${fmt(ladders)}`)

console.log(failures ? `\n${failures} check(s) failed` : '\nall island world-plan checks pass')
process.exit(failures ? 1 : 0)
