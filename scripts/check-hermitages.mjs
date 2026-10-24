// Node-side gate for the lone hermit huts (src/v2/layers/hermitages.js, and the two cave doors of caves/sites.js siteCaveHermits; design/pocket/peoples/dwellings.md, Hermitages): two in every surface biome, none in or near corrupted ground, each on level dry ground well off every other place and way, at the end of a footpath that forks off a road, built as the hermit's hut with an interior, one resident, a bed that heals and seats, inside the draw and triangle budgets.
//
//   node scripts/check-hermitages.mjs     (after npm run bake:v3)

import { SEED } from '../src/v2/config.js'
import { applyWorldPlan, planWorld, packWorldPlan, unpackWorldPlan } from '../src/v2/layers/world-plan.js'
import { HERMITAGE } from '../src/v2/layers/hermitages.js'
import { townsOccupyAt } from '../src/v2/layers/towns.js'
import { HERMIT } from '../src/v2/layers/settlements.js'
import { buildSettlement } from '../src/v2/render/dwellings/index.js'
import { rollDwelling } from '../src/v2/rooms/dwelling-interior.js'
import { Health, MAX_HP, Sleep, liesOn } from '../src/v2/vitals.js'
import { corruptionNear, planIslandCorruption } from '../src/pocket/corruption.js'
import { WORLD_HALF } from '../src/v2/config.js'
import { SURFACE } from '../src/pocket/habitat.js'
import { CAVE_HERMITS, caveEntries, groupSystems, siteCaveHermits, siteCellars } from '../src/v2/caves/sites.js'
import { planCave } from '../src/v2/caves/build.js'
import { planCavernZones } from '../src/pocket/corruption.js'
import { caveHermitDoor } from '../src/v2/render/dwellings/hermit.js'
import { BiomeQuery } from '../src/v3/query.js'
import { CavernQuery } from '../src/v3/caverns.js'
import { loadIslandField } from './lib/island-field.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const { island, heightmap: hm, layers, field, coast, biome } = await loadIslandField(SEED)
const surface = (x, z) => field.heightAt(x, z)
const plan = planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface, layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome })
const { hermitages: { sites, records, trails, failed }, roadPlan, sites: registered, townPlan: { towns } } = plan
const wetAt = (x, z) => { const l = layers.waterLevelAt(x, z); return l !== null && l > surface(x, z) }
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

const perBiome = SURFACE.map((b) => sites.filter((s) => s.biome === b).length)
check(perBiome.every((k) => k === HERMITAGE.perBiome) && sites.length === SURFACE.length * HERMITAGE.perBiome, `every surface biome holds exactly ${HERMITAGE.perBiome} lone huts`, SURFACE.map((b, i) => `${b} ${perBiome[i]}`).join(', '))
check(failed.length === 0 && trails.length === sites.length && records.length === sites.length, 'every hut has a footpath of its own and none failed to route', `${records.length} paths, ${failed.length} failed`)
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
  check(t.length >= HERMITAGE.off[0] * 0.3 && t.length <= HERMITAGE.off[1] * 5, `${s.id}'s path is a walk, not a step or a trek`, `${t.length.toFixed(0)} m`)
  check(Math.max(...rec.pts.map((p) => Math.abs(p[1] - surface(p[0], p[2])))) < 12, `${s.id}'s path height stays on the ground`)
  const road = roadGap(s.x, s.z)
  check(road >= HERMITAGE.off[0] * 0.5, `${s.id} stands well off every road`, `${road.toFixed(0)} m`)
})

// --- the siting: apart from towns, places and each other, on level dry ground ---
for (const s of sites) {
  check(!townsOccupyAt(towns, s.x, s.z, HERMIT.r + HERMITAGE.clear), `${s.id} is outside every town's footprint and its margin`)
  const others = registered.filter((o) => o.kind !== 'hermitage' && o.kind !== 'town')
  const tight = others.find((o) => dist2(o, s) < o.r + HERMIT.r + HERMITAGE.clear * 0.5)
  check(tight === undefined, `${s.id} is clear of every settlement, wreck, mouth, labyrinth and the cove`, tight === undefined ? '' : `${tight.kind} ${tight.id}`)
  const ring = [[0, 0], ...Array.from({ length: 16 }, (_, k) => [Math.cos(k * Math.PI / 8) * 5, Math.sin(k * Math.PI / 8) * 5])].map(([a, b]) => [s.x + a, s.z + b])
  const hs = ring.map(([x, z]) => surface(x, z))
  check(ring.every(([x, z]) => !wetAt(x, z)) && Math.max(...hs) - Math.min(...hs) <= (s.biome === 'snow' ? HERMITAGE.levelSnow : HERMITAGE.level), `${s.id} stands on dry, level ground`, `${(Math.max(...hs) - Math.min(...hs)).toFixed(2)} m`)
  check(Math.abs(s.y - surface(s.x, s.z)) < 1e-6, `${s.id}'s height is the ground's`)
}
const gaps = sites.flatMap((a, i) => sites.slice(i + 1).map((b) => dist2(a, b)))
check(gaps.every((g) => g >= HERMITAGE.spacing), 'no two huts stand within the spacing of each other', gaps.length ? `nearest ${Math.min(...gaps).toFixed(0)} m` : '')
check(registered.filter((o) => o.kind === 'hermitage').length === sites.length, 'every hut is in the site registry')

// --- never in corrupted ground, on the boot's own plan (made after the world plan is applied to the layers) ---
applyWorldPlan(layers, plan)
const goo = planIslandCorruption({ seed: SEED, biome, coast, field, layers, towns, opening: plan.spawn, half: WORLD_HALF }).grid
for (const s of sites) check(!corruptionNear(goo, s.x, s.z, HERMITAGE.goo - 20), `${s.id} stands ${HERMITAGE.goo - 20} m or more clear of every corrupted cell`)
check(corruptionNear(goo, plan.hermitages.sites[0].x, plan.hermitages.sites[0].z, 1e5), 'the corruption probe sees the zones at all')

// Lies a hurt player on bed spot `spot`, sleeps her, wakes her, and reports whether the sleep healed her.
function healsOnBed(spot) {
  const bed = { x: spot.x, z: spot.z, top: spot.top, floor: spot.floor, yaw: spot.yaw, len: spot.len, wid: spot.wid }
  const head = { x: bed.x + Math.sin(bed.yaw) * (bed.len / 2 - 0.25), y: bed.top + 0.2, z: bed.z + Math.cos(bed.yaw) * (bed.len / 2 - 0.25) }
  const up = { x: 0, y: 1, z: 0 }
  const hp = new Health()
  hp.harm(MAX_HP - 5)
  const sleep = new Sleep()
  const lying = liesOn(bed, head, up, 1)
  let asleep = false, woke = false
  for (let t = 0; t < 120 && !asleep; t += 0.1) asleep = sleep.update(0.1, { lying, press: false, head, fwd: up, scale: 1 }) === 'asleep'
  if (asleep) woke = sleep.update(0.1, { lying, press: true, head, fwd: up, scale: 1 }) === 'woke'
  if (woke) hp.heal()
  return { lying, asleep, woke, hp: hp.hp }
}

// --- the build: the hermit's hut, its interior, one resident, inside the budgets ---
const ctx = { ground: surface, level: (x, z) => layers.waterLevelAt(x, z) }
for (const s of sites) {
  const a = buildSettlement(s, ctx), b = buildSettlement(s, ctx)
  check(a.triangles === b.triangles && a.triangles <= 2500, `${s.id} builds the same twice within 2.5k triangles`, `${a.triangles}`)
  check(1 + (a.glow === null ? 0 : 1) <= 2, `${s.id} draws in at most two calls`)
  check(a.doors.length === 1 && a.doors[0].kind === 'hermit', `${s.id} has one door, into the hermit's interior`)
  const room = rollDwelling(a.doors[0])
  check(room.folk.some((f) => f.role === 'hermit'), `${s.id}'s interior seats its hermit`)
  const beds = room.spots.filter((q) => q.kind === 'bed')
  check(beds.length >= 1 && beds.every((q) => room.inside(q.x, q.z) && room.items.some((it) => it.kind === 'bunk' && Math.hypot(it.x - q.x, it.z - q.z) < 0.1)), `${s.id}'s interior has a bed spot on its bunk`)
  const healed = healsOnBed(beds[0])
  check(healed.lying && healed.asleep && healed.woke && healed.hp === MAX_HP, `${s.id}: lying on its bed sleeps, wakes and heals to full`, `lying ${healed.lying}, asleep ${healed.asleep}, woke ${healed.woke}, ${healed.hp} HP`)
  const seats = room.spots.filter((q) => q.kind === 'seat')
  check(seats.length >= 2 && seats.every((q) => room.inside(q.x, q.z)), `${s.id}'s interior has at least two seats`, `${seats.length}`)
  check(a.folk.length === 1 && a.folk[0].role === 'hermit' && Number.isFinite(a.folk[0].yaw), `${s.id} has its one hermit at the door`)
  check(Math.hypot(a.folk[0].x - s.x, a.folk[0].z - s.z) < HERMIT.r, `${s.id}'s hermit stands inside the hut's disc`)
}

// --- the caverns: two hermits' doors in two different cliff systems, never in a corrupted cave, each with the surface room's bed and seats ---
const cellars = siteCellars(towns, SEED)
const systems = groupSystems(plan.mouths, SEED, cellars)
const cavern = new CavernQuery(new BiomeQuery(island.ground, island.n, island.cell), coast)
for (const sys of systems) sys.ground = cavern.at(sys.cx, sys.cz)
const cave = siteCaveHermits(systems, plan.mouths, SEED)
check(cave.length === CAVE_HERMITS && new Set(cave.map((h) => h.system)).size === CAVE_HERMITS && new Set(cave.map((h) => h.id)).size === CAVE_HERMITS, `${CAVE_HERMITS} cave hermits stand in ${CAVE_HERMITS} different systems with ids of their own`, cave.map((h) => `${h.id} in system ${h.system}`).join(', '))
const again = siteCaveHermits(groupSystems(plan.mouths, SEED, cellars), plan.mouths, SEED)
check(JSON.stringify(again) === JSON.stringify(cave), 'the cave hermits are the same on every run of the seed')
const zones = planCavernZones({ seed: SEED, systems, mouths: plan.mouths, opening: plan.spawn, used: planIslandCorruption({ seed: SEED, biome, coast, field, layers, towns, opening: plan.spawn, half: WORLD_HALF }).used })
check(zones.length > 0 && zones.every((z) => !cave.some((h) => h.system === z.system)), 'no corrupted cave system holds a hermit', `${zones.length} corrupted systems: ${zones.map((z) => z.system).join(', ')}`)
for (const h of cave) {
  const sys = systems[h.system]
  check(sys.mouths.length > 0 && sys.cellars.length === 0 && sys.hermits.length === 1 && sys.hermits[0] === h, `${h.id}'s system has a mouth on the surface to reach it by, and no town cellar`, `${sys.mouths.length} mouths`)
  const built = planCave({ seed: sys.seed, entries: caveEntries(sys, plan.mouths, cellars), ground: sys.ground })
  const index = sys.mouths.length + sys.cellars.length
  const door = built.doors[index]
  check(door !== undefined && door.cellar === true && Math.hypot(door.x - h.x, door.z - h.z) > 0 && door.dx === h.dx && door.dz === h.dz, `${h.id}'s door is the system's last, a door in the rock face she arrives in front of`, `door ${index} of ${built.doors.length}`)
  const mouthGap = Math.min(...sys.mouths.map((k) => Math.hypot(plan.mouths[k].x - h.x, plan.mouths[k].z - h.z)))
  check(mouthGap >= 40, `${h.id}'s door is well in from every mouth of its system`, `${mouthGap.toFixed(0)} m`)
  const room = rollDwelling(caveHermitDoor(h, 0))
  check(room.folk.some((f) => f.role === 'hermit') && room.spots.some((q) => q.kind === 'bed') && room.spots.filter((q) => q.kind === 'seat').length >= 2, `${h.id}'s room is the hermit's, with his bed and at least two seats`)
  const cured = healsOnBed(room.spots.find((q) => q.kind === 'bed'))
  check(cured.lying && cured.asleep && cured.woke && cured.hp === MAX_HP, `${h.id}: lying on its bed sleeps, wakes and heals to full`, `${cured.hp} HP`)
  const sur = rollDwelling(buildSettlement(sites[0], ctx).doors[0])
  check(JSON.stringify(room.spots.map((q) => q.kind)) === JSON.stringify(sur.spots.map((q) => q.kind)), `${h.id}'s room has the same bed and seats as a surface hermit's`)
}

// --- the plan travels ---
const back = unpackWorldPlan(JSON.parse(JSON.stringify(packWorldPlan(plan))))
check(JSON.stringify(back.hermitages) === JSON.stringify(plan.hermitages), 'the huts and their paths survive packing and unpacking')

console.log(failures === 0 ? '\nall ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
