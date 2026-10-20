// Node-side gate for the world plan on the v3 island (src/v2/layers/world-plan.js against src/v3/generate.js; design/pocket/workstreams/world-map.md deliverable 1). The client does not boot the island with a plan yet, so this is the only place the plan stands on it.
//
//   node scripts/check-world-island.mjs
//
// About 32 s, most of it generate(); 1.3 GB peak.

import { SEED, SPAWN } from '../src/v2/config.js'
import { Heightmap } from '../src/v2/height/heightmap.js'
import { V2Height } from '../src/v2/height/field.js'
import { RELIEF_DEFAULTS } from '../src/v2/height/relief.js'
import { Layers } from '../src/v2/layers/layers.js'
import { TOWN } from '../src/v2/layers/towns.js'
import { planWorld } from '../src/v2/layers/world-plan.js'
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
const { townPlan: { towns }, roadPlan, mouths, trailPlan, labyrinthPlan } = planWorld({ heightmap: hm, ground, field, surface: (x, z) => field.heightAt(x, z), layers, seed: SEED, spawn: SPAWN, coast: (x, z) => coast.at(x, z), biome })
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

// --- every river crossing bridged: no road or trail point stands in water ---
const roadPts = roadPlan.ways.filter((w) => w.pts).flatMap((w) => w.pts)
const trailPts = [...trailPlan.records, ...labyrinthPlan.records].flatMap((r) => r.pts)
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
const trails = [...trailPlan.trails.map((t, k) => ({ ...t, rec: trailPlan.records[k] })), ...labyrinthPlan.trails.map((t, k) => ({ ...t, rec: labyrinthPlan.records[k] }))]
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
const ladders = [...trailPlan.trails, ...labyrinthPlan.trails].flatMap((t) => t.ladders)
console.log(`         ${ladders.length} trail ladders on ${[...trailPlan.trails, ...labyrinthPlan.trails].filter((t) => t.ladders.length).length} trails`)

console.log(failures ? `\n${failures} check(s) failed` : '\nall island world-plan checks pass')
process.exit(failures ? 1 : 0)
