// Node-side gate for the opening's hut and the town in reach (design/pocket/quests/opening.md): the nearest town is within a kilometre of the cove by the route she walks, the abandoned hut stands on dry level ground by the cove with its door to the shore and clear of the trail, and it builds as a hermit's hut with two beds, a cold hearth, a chair and the diary inside the draw and triangle budgets with a doorway the walker can climb through.
//
//   node scripts/check-opening-hut.mjs     (after npm run bake:v3)

import { SEED } from '../src/v2/config.js'
import { planWorld } from '../src/v2/layers/world-plan.js'
import { siteHut, hutLayout, hutAt, HUT, INSIDE, PLAN } from '../src/v2/layers/hut.js'
import { buildSettlement } from '../src/v2/render/dwellings/index.js'
import { loadIslandField } from './lib/island-field.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const { heightmap: hm, layers, field, coast, biome } = await loadIslandField(SEED)
const surface = (x, z) => field.heightAt(x, z)
const plan = planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface, layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome })
const wetAt = (x, z) => { const l = layers.waterLevelAt(x, z); return l !== null && l > surface(x, z) }
const { spawn, townPlan: { towns }, roadPlan, shorePlan } = plan
const dist = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2])

// --- the town in reach: the shore trail from the cove, then the road graph, to the nearest town's disc ---
const near = towns.map((t) => ({ t, d: Math.hypot(t.x - spawn.x, t.z - spawn.z) })).sort((a, b) => a.d - b.d)[0]
check(near.d <= 900, 'the nearest town is within 900 m of the cove in a straight line', `${near.d.toFixed(0)} m`)
const trail = shorePlan.records[0].pts
const trailLen = trail.slice(1).reduce((n, p, i) => n + dist(p, trail[i]), 0)
const nodes = [], adj = []
for (const w of roadPlan.ways) {
  if (w.crossing >= 0) continue
  let prev = -1
  for (const p of w.pts) { nodes.push(p); adj.push([]); const i = nodes.length - 1; if (prev >= 0) { const l = dist(nodes[prev], p); adj[prev].push([i, l]); adj[i].push([prev, l]) } prev = i }
}
const cell = new Map()
nodes.forEach((p, i) => { const k = `${Math.floor(p[0] / 10)},${Math.floor(p[2] / 10)}`; if (!cell.has(k)) cell.set(k, []); cell.get(k).push(i) })
nodes.forEach((p, i) => { for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const j of cell.get(`${Math.floor(p[0] / 10) + dx},${Math.floor(p[2] / 10) + dz}`) ?? []) if (j !== i && dist(p, nodes[j]) < 10) adj[i].push([j, dist(p, nodes[j])]) })
const end = trail.at(-1)
let src = 0, gap = Infinity
nodes.forEach((p, i) => { const d = dist(p, end); if (d < gap) { gap = d; src = i } })
const best = new Float64Array(nodes.length).fill(Infinity)
best[src] = 0
const open = [[0, src]]
while (open.length > 0) {
  open.sort((a, b) => a[0] - b[0])
  const [d, u] = open.shift()
  if (d > best[u]) continue
  for (const [v, l] of adj[u]) if (d + l < best[v]) { best[v] = d + l; open.push([d + l, v]) }
}
let route = Infinity
nodes.forEach((p, i) => { if (Math.hypot(p[0] - near.t.x, p[2] - near.t.z) <= near.t.radius) route = Math.min(route, best[i] + trailLen) })
check(gap < 12 && route <= 1000, 'the nearest town is within a kilometre of the cove by the shore trail and the road', `${route.toFixed(0)} m by route, trail ${trailLen.toFixed(0)} m, join gap ${gap.toFixed(1)} m`)

// --- the hut's site ---
const sites = plan.settlements
const site = siteHut({ seed: SEED, spawn, surface, wetAt, sites })
const again = siteHut({ seed: SEED, spawn, surface, wetAt, sites })
check(JSON.stringify(site) === JSON.stringify(again), 'siting the hut twice gives the same site')
const cove = Math.hypot(site.x - spawn.x, site.z - spawn.z)
check(cove >= 38 && cove <= 130, 'the hut stands inland of the cove within walking sight of it', `${cove.toFixed(0)} m`)
const inland = (site.x - spawn.x) * spawn.nx + (site.z - spawn.z) * spawn.nz
check(inland > 0, 'the hut stands on the inland side of the cove')
const toCove = Math.atan2(spawn.z - site.z, spawn.x - site.x)
check(Math.abs(Math.atan2(Math.sin(site.yaw - toCove), Math.cos(site.yaw - toCove))) < 1e-6, 'its door faces the cove')
const ring = [[0, 0], ...Array.from({ length: 16 }, (_, k) => [Math.cos(k * Math.PI / 8) * 3.8, Math.sin(k * Math.PI / 8) * 3.8])].map(([a, b]) => [site.x + a, site.z + b])
const hs = ring.map(([x, z]) => surface(x, z))
check(ring.every(([x, z]) => !wetAt(x, z)), 'the ground under the hut is dry')
check(Math.max(...hs) - Math.min(...hs) <= 1, 'the ground under the hut is level to a metre', `${(Math.max(...hs) - Math.min(...hs)).toFixed(2)} m`)
check(sites.every((o) => Math.hypot(o.x - site.x, o.z - site.z) >= o.r + HUT.r), 'the hut overlaps no other site')
check(towns.every((t) => Math.hypot(t.x - site.x, t.z - site.z) > t.radius + HUT.r), 'the hut is outside every town')
const trailGap = Math.min(...trail.map((p) => Math.hypot(p[0] - site.x, p[2] - site.z)))
check(trailGap > HUT.r, 'the hut stands clear of the shore trail', `${trailGap.toFixed(0)} m`)

// --- the layout ---
const lay = hutLayout(site)
check(lay.beds.length === 2 && INSIDE.beds.length === 2, 'the hut has two beds')
check(INSIDE.hearth[1] === PLAN.hz && Math.abs(INSIDE.hearth[0]) < PLAN.hx - PLAN.wall, 'the cold hearth stands in a side wall inside the hut')
const { bed: B } = INSIDE
check(INSIDE.beds.every(([u, v]) => Math.abs(v) + B.wid / 2 <= PLAN.hz - PLAN.wall + 1e-9 && u - B.len / 2 >= -PLAN.hx + PLAN.wall - 1e-9 && u + B.len / 2 <= PLAN.hx - PLAN.wall), 'every bed lies inside the walls')
const overlap = (a, b) => Math.abs(a[0] - b[0]) < INSIDE.bed.len && Math.abs(a[1] - b[1]) < INSIDE.bed.wid
check(INSIDE.beds.every((a, i) => INSIDE.beds.every((b, j) => i === j || !overlap(a, b))), 'no two beds overlap')
check(INSIDE.beds.every(([u, v]) => Math.abs(u - INSIDE.chair[0]) > INSIDE.bed.len / 2 + 0.2 || Math.abs(v - INSIDE.chair[1]) > INSIDE.bed.wid / 2 + 0.2), 'the chair stands clear of the beds')
check(lay.beds.every((b) => Math.abs(b.floor - site.floor) < 1e-9 && b.top > b.floor && b.free === true), 'each bed has a floor, a top above it and is free')
const pillow = (b) => [Math.sin(b.yaw), Math.cos(b.yaw)]
check(lay.beds.every((b) => pillow(b)[0] * Math.cos(site.yaw) + pillow(b)[1] * Math.sin(site.yaw) < -0.99), 'every pillow lies toward the back wall')
check(Math.abs(lay.chair.yaw - site.yaw) < 1e-9 && lay.chair.seat === site.floor, 'the chair faces the door')
check(lay.potter.every((p) => Math.hypot(p.x - site.x, p.z - site.z) < 8) && lay.potter.length >= 6, 'the potter route stays within eight metres of the hut')

// --- the build ---
const ctx = { ground: surface, level: (x, z) => layers.waterLevelAt(x, z) }
const a = buildSettlement(site, ctx)
const b = buildSettlement(site, ctx)
check(a.triangles === b.triangles, 'the hut builds the same twice', `${a.triangles} triangles`)
check(a.triangles <= 3000, 'the hut is within 3k triangles', `${a.triangles}`)
const calls = 1 + (a.glow === null ? 0 : 1)
check(calls <= 2, 'the hut draws in at most two calls', `${calls}`)
check(a.footprints.length > 0 && a.footprints.every((f) => Math.hypot(f.x - site.x, f.z - site.z) + f.r <= site.r + 0.5), 'the hut\'s footprints stay inside its disc')
const top = (x, z) => {
  let t = -Infinity
  for (const w of a.stones) {
    const dx = x - w.x, dz = z - w.z
    if (Math.abs(dx * w.c - dz * w.s) <= w.hx && Math.abs(dx * w.s + dz * w.c) <= w.hz) t = Math.max(t, w.y1)
  }
  return t
}
let prevTop = -Infinity, climb = 0, walkable = true
for (let u = PLAN.hx + 3; u >= 0; u -= 0.1) {
  const p = hutAt(site, u, 0)
  const t = top(p.x, p.z)
  if (t > -Infinity && prevTop > -Infinity) climb = Math.max(climb, t - prevTop)
  if (t > -Infinity) prevTop = t
  if (u < 1 && Math.abs(t - site.floor) > 0.01) walkable = false
}
check(walkable && climb <= 0.4, 'the doorway is walkable: the steps rise no more than 0.4 m and the floor is level inside', `largest rise ${climb.toFixed(2)} m`)
const wall = hutAt(site, 0, PLAN.hz - PLAN.wall / 2)
check(top(wall.x, wall.z) > site.floor + 2, 'the side walls stop the walker')
const back = hutAt(site, -(PLAN.hx - PLAN.wall / 2), 0)
check(top(back.x, back.z) > site.floor + 2, 'the back wall stops the walker')

console.log(failures === 0 ? '\nall ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
