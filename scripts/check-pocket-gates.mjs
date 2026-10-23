// Holds the road gates in src/pocket/danger.js to design/pocket/systems/danger.md "Gates": a few per border between
// regions, each on a road, danger there a tier above both roads either side, the cove's approaches and every village
// clear, metered outward from the cove, and the same on every run.
//
//   node scripts/check-pocket-gates.mjs     (after npm run bake:v3)

import { SEED } from '../src/v2/config.js'
import { planWorld } from '../src/v2/layers/world-plan.js'
import { BiomeQuery } from '../src/v3/query.js'
import { BIOMES } from '../src/v3/biomes.js'
import { DANGER, GATE, GATE_JOIN_M, TierField, dangerAt, findGates, gateAt, safeThreads } from '../src/pocket/danger.js'
import { loadIslandField } from './lib/island-field.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const { island, heightmap: hm, layers, field, coast, biome } = await loadIslandField(SEED)
const plan = planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface: (x, z) => field.heightAt(x, z), layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome })
const towns = plan.townPlan.towns, spawn = plan.spawn
const roads = plan.roadPlan.ways.filter((w) => w.pts).flatMap((w) => w.pts)
const tiers = new TierField(new BiomeQuery(island.ground, island.n, island.cell), BIOMES.map((b) => b.id))
const threads = safeThreads({ roads, towns })
const tier = (x, z) => tiers.at(x, z)
const gates = findGates({ roads, towns, tier, origin: spawn })
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const onRoad = ([x, , z]) => ({ x, z, tier: tier(x, z), roadM: 0, townM: threads.townM(x, z), coastM: coast.at(x, z) })
const dangerOn = (p) => dangerAt(p)

const per = (f) => gates.filter((g) => g.from === f).length
check(per(1) >= 2 && per(2) >= 2, 'a few gates sit on each border that roads cross, forest-swamp and swamp-jungle', `forest to swamp ${per(1)}, swamp to jungle ${per(2)}, jungle to snow ${per(3)}`)
check(gates.length <= 20, 'gates stay a few, not a wall across every road', `${gates.length} on ${plan.roadPlan.ways.length} road ways`)

const farFromRoad = gates.filter((g) => threads.roadM(g.x, g.z) > GATE.roadM[1])
check(farFromRoad.length === 0, 'every gate sits on a road', `${gates.length} gates, ${farFromRoad.length} over ${GATE.roadM[1]} m from one`)

const gatePts = roads.map(onRoad).filter((p) => gateAt(p) >= 0.5)
const gateLow = Math.min(...gatePts.map(dangerOn))
check(gateLow >= 1 / DANGER.top + dangerAt({ tier: 1, coastM: 1e4, roadM: 0, townM: 1e4 }), 'a gate is at least a tier harder than the road it blocks', `least ${gateLow.toFixed(2)}`)
const lowestSides = gates.map((g) => {
  const side = roads.map(onRoad).filter((p) => gateAt(p) === 0 && dist(p, g) > GATE_JOIN_M && dist(p, g) < 700 && p.townM > 0 && (Math.abs(p.tier - g.from) < 0.2 || Math.abs(p.tier - g.to) < 0.2))
  const near = gatePts.filter((p) => dist(p, g) < 200)
  return { g, over: Math.max(...near.map(dangerOn)) - Math.max(...side.map(dangerOn)), n: side.length }
}).filter((r) => r.n > 0)
check(lowestSides.length > 0 && lowestSides.every((r) => r.over >= 1 / DANGER.top - 1e-9), 'danger at the peak of a gate beats the road in either region within 700 m by a tier or more', `least margin ${Math.min(...lowestSides.map((r) => r.over)).toFixed(2)} over ${lowestSides.length} gates`)
check(gatePts.every((p) => dangerOn(p) > dangerAt({ ...p, townM: 0 })), 'a gate lifts danger above what the same spot reads inside a village')

const cove = towns.reduce((a, b) => (dist(b, spawn) < dist(a, spawn) ? b : a))
const nearCove = roads.map(onRoad).filter((p) => dist(p, spawn) < 1200)
check(nearCove.length > 0 && nearCove.every((p) => gateAt(p) === 0), 'the cove and its first town\'s approaches hold no gate', `${nearCove.length} road points within 1200 m of the cove, first town ${Math.round(dist(cove, spawn))} m away`)
check(gates.every((g) => dist(g, spawn) > 1200), 'the nearest gate is beyond 1200 m of the cove', `nearest ${Math.round(Math.min(...gates.map((g) => dist(g, spawn))))} m`)
const atTowns = towns.flatMap((t) => [0, 1, 2, 3].map((k) => ({ x: t.x + (t.radius + 20) * Math.cos(k * 1.57), z: t.z + (t.radius + 20) * Math.sin(k * 1.57) })))
check(atTowns.every((p) => gateAt({ tier: tier(p.x, p.z), roadM: 0, townM: threads.townM(p.x, p.z) }) < 0.05), 'every village\'s edge is clear of gates, so each stays reachable', `${towns.length} villages`)
check(gates.every((g) => threads.townM(g.x, g.z) > GATE.townClearM[0]), 'no gate sits inside a village')

const firstOf = (f) => Math.min(...gates.filter((g) => g.from === f).map((g) => dist(g, spawn)))
check(firstOf(1) < firstOf(2), 'the first gate out of the forest is nearer the cove than the first out of the swamp', `${Math.round(firstOf(1))} m, ${Math.round(firstOf(2))} m`)

const again = findGates({ roads: [...roads], towns, tier, origin: spawn })
check(JSON.stringify(again) === JSON.stringify(gates), 'the gates are the same on every run')
const farPlain = dangerAt({ tier: 2, coastM: 1e4, roadM: 1e4, townM: 1e4 })
check(farPlain === 1 / DANGER.top + DANGER.wildSteps / DANGER.top && dangerAt({ tier: 1.5, coastM: 1e4, roadM: 0, townM: 1e4 }) > dangerAt({ tier: 1.5, coastM: 1e4, roadM: 400, townM: 1e4 }), 'dangerAt is unchanged off roads, and a road on a border is harder than ground 400 m off it')

console.log(failures ? `\n${failures} failing` : '\nall ok')
process.exit(failures ? 1 : 0)
