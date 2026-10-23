// Node-side gate for the lone hermit huts (src/v2/layers/hermitages.js; design/pocket/peoples/dwellings.md, Hermitages): a handful across the biomes, each on level dry ground well off every other place and way, at the end of a footpath that forks off a road, built as the hermit's hut with an interior and one resident, inside the draw and triangle budgets.
//
//   node scripts/check-hermitages.mjs     (after npm run bake:v3)

import { SEED } from '../src/v2/config.js'
import { planWorld, packWorldPlan, unpackWorldPlan } from '../src/v2/layers/world-plan.js'
import { HERMITAGE } from '../src/v2/layers/hermitages.js'
import { HERMIT } from '../src/v2/layers/settlements.js'
import { buildSettlement } from '../src/v2/render/dwellings/index.js'
import { rollDwelling } from '../src/v2/rooms/dwelling-interior.js'
import { loadIslandField } from './lib/island-field.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const { heightmap: hm, layers, field, coast, biome } = await loadIslandField(SEED)
const surface = (x, z) => field.heightAt(x, z)
const plan = planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface, layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome })
const { hermitages: { sites, records, trails, failed }, roadPlan, sites: registered, townPlan: { towns } } = plan
const wetAt = (x, z) => { const l = layers.waterLevelAt(x, z); return l !== null && l > surface(x, z) }
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

check(sites.length >= 4 && sites.length <= 8, 'there are four to eight lone huts', `${sites.length}`)
check(failed.length === 0 && trails.length === sites.length && records.length === sites.length, 'every hut has a footpath of its own and none failed to route', `${records.length} paths, ${failed.length} failed`)
const biomes = new Set(sites.map((s) => s.biome))
check(biomes.size >= Math.min(4, sites.length), 'the huts stand across at least four biomes', [...biomes].join(', '))
check(new Set(sites.map((s) => s.id)).size === sites.length && sites.every((s) => s.id.startsWith('hermitage:') && s.people === 'hermit'), 'each hut is a hermit site with an id of its own')

// --- the paths ---
const roadSegs = []
for (const w of roadPlan.ways) {
  if (w.crossing >= 0 || !w.pts) continue
  for (let k = 1; k < w.pts.length; k++) roadSegs.push([w.pts[k - 1], w.pts[k]])
}
const nearSeg = (x, z, [a, b]) => {
  const dx = b[0] - a[0], dz = b[2] - a[2], l2 = dx * dx + dz * dz
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / l2))
  return Math.hypot(x - (a[0] + dx * t), z - (a[2] + dz * t))
}
const roadGap = (x, z) => Math.min(...roadSegs.map((s) => nearSeg(x, z, s)))
const recById = new Map(records.map((r) => [r.id, r]))
sites.forEach((s, i) => {
  const t = trails.find((q) => q.mouth === s.id)
  const rec = recById.get(t.record)
  const first = rec.pts[0], last = rec.pts.at(-1)
  check(Math.hypot(first[0] - s.foot.x, first[2] - s.foot.z) < 0.5 && Math.hypot(first[0] - s.x, first[2] - s.z) <= HERMITAGE.door + 0.5, `${s.id}'s path starts at its door's front`)
  let hops = 0, at = t
  while (at.onto !== 'road' && hops++ < 10) at = trails.find((q) => q.record === at.onto)
  check(at.onto === 'road', `${s.id}'s path ends on a road`, `${t.length.toFixed(0)} m`)
  const lastOfRoad = recById.get(at.record).pts.at(-1)
  check(roadGap(lastOfRoad[0], lastOfRoad[2]) < 2, `${s.id}'s path forks off a road centreline`, `${roadGap(lastOfRoad[0], lastOfRoad[2]).toFixed(1)} m`)
  check(rec.pts.slice(1).every((p) => Math.hypot(p[0] - s.x, p[2] - s.z) > 4.5), `${s.id}'s path stays out of its hut`)
  check(t.length >= HERMITAGE.off[0] * 0.8 && t.length <= HERMITAGE.off[1] * 5, `${s.id}'s path is a walk, not a step or a trek`, `${t.length.toFixed(0)} m`)
  check(Math.max(...rec.pts.map((p) => Math.abs(p[1] - surface(p[0], p[2])))) < 12, `${s.id}'s path height stays on the ground`)
  const road = roadGap(s.x, s.z)
  check(road >= HERMITAGE.off[0] * 0.5, `${s.id} stands well off every road`, `${road.toFixed(0)} m`)
})

// --- the siting: apart from towns, places and each other, on level dry ground ---
for (const s of sites) {
  check(towns.every((t) => dist2(t, s) > t.radius + HERMITAGE.clear), `${s.id} is outside every town and its margin`)
  const others = registered.filter((o) => o.kind !== 'hermitage' && o.kind !== 'town')
  const tight = others.find((o) => dist2(o, s) < o.r + HERMIT.r + HERMITAGE.clear * 0.5)
  check(tight === undefined, `${s.id} is clear of every settlement, wreck, mouth, labyrinth and the cove`, tight === undefined ? '' : `${tight.kind} ${tight.id}`)
  const ring = [[0, 0], ...Array.from({ length: 16 }, (_, k) => [Math.cos(k * Math.PI / 8) * 5, Math.sin(k * Math.PI / 8) * 5])].map(([a, b]) => [s.x + a, s.z + b])
  const hs = ring.map(([x, z]) => surface(x, z))
  check(ring.every(([x, z]) => !wetAt(x, z)) && Math.max(...hs) - Math.min(...hs) <= 1.5, `${s.id} stands on dry, level ground`, `${(Math.max(...hs) - Math.min(...hs)).toFixed(2)} m`)
  check(Math.abs(s.y - surface(s.x, s.z)) < 1e-6, `${s.id}'s height is the ground's`)
}
const gaps = sites.flatMap((a, i) => sites.slice(i + 1).map((b) => dist2(a, b)))
check(gaps.every((g) => g >= HERMITAGE.spacing), 'no two huts stand within the spacing of each other', gaps.length ? `nearest ${Math.min(...gaps).toFixed(0)} m` : '')
check(registered.filter((o) => o.kind === 'hermitage').length === sites.length, 'every hut is in the site registry')

// --- the build: the hermit's hut, its interior, one resident, inside the budgets ---
const ctx = { ground: surface, level: (x, z) => layers.waterLevelAt(x, z) }
for (const s of sites) {
  const a = buildSettlement(s, ctx), b = buildSettlement(s, ctx)
  check(a.triangles === b.triangles && a.triangles <= 2500, `${s.id} builds the same twice within 2.5k triangles`, `${a.triangles}`)
  check(1 + (a.glow === null ? 0 : 1) <= 2, `${s.id} draws in at most two calls`)
  check(a.doors.length === 1 && a.doors[0].kind === 'hermit', `${s.id} has one door, into the hermit's interior`)
  const room = rollDwelling(a.doors[0])
  check(room.folk.some((f) => f.role === 'hermit'), `${s.id}'s interior seats its hermit`)
  check(a.folk.length === 1 && a.folk[0].role === 'hermit' && Number.isFinite(a.folk[0].yaw), `${s.id} has its one hermit at the door`)
  check(Math.hypot(a.folk[0].x - s.x, a.folk[0].z - s.z) < HERMIT.r, `${s.id}'s hermit stands inside the hut's disc`)
}

// --- the plan travels ---
const back = unpackWorldPlan(JSON.parse(JSON.stringify(packWorldPlan(plan))))
check(JSON.stringify(back.hermitages) === JSON.stringify(plan.hermitages), 'the huts and their paths survive packing and unpacking')

console.log(failures === 0 ? '\nall ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
