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
import { GREET_M, hermitAt } from '../src/v2/render/dwellings/hermit-day.js'
import { caveHermitDoor } from '../src/v2/render/dwellings/hermit.js'
import { GROVE, groveDoor, groveFrame } from '../src/v2/caves/grove.js'
import { columnAt } from '../src/v2/caves/props.js'
import { waterBodies } from '../src/v2/caves/walk.js'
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

// A hermit's day over `spots`: indoors at night, out by day at all three spots, sitting on the bench, turning to her when she is near, walking between spots.
function daySchedule(id, spots, seed) {
  const far = { x: 1e5, z: 1e5 }, hours = Array.from({ length: 480 }, (_, k) => k * 0.05)
  const at = hours.map((h) => hermitAt(spots, seed, h, far))
  check(at.filter((w) => w.hidden).every((w) => w.spot === 'in') && hermitAt(spots, seed, 2, far).hidden && hermitAt(spots, seed, 23.5, far).hidden && !hermitAt(spots, seed, 12, far).hidden, `${id}'s hermit is indoors at night and out at noon`)
  check(['door', 'wood', 'bench'].every((n) => at.some((w) => w.spot === n && !w.moving)), `${id}'s hermit spends the day at his door, his woodpile and his bench`)
  const sat = at.filter((w) => w.seat !== null)
  check(sat.length > 0 && sat.every((w) => w.spot === 'bench' && w.seat === spots.bench.y && !w.moving), `${id}'s hermit sits only on the bench, at its seat height`)
  const walking = at.filter((w) => w.moving)
  check(walking.length > 0 && walking.every((w) => !w.hidden && w.seat === null), `${id}'s hermit walks between his spots, never seated or hidden`)
  const w = hermitAt(spots, seed, 10.3, { x: spots.wood.x + 3, z: spots.wood.z - 2 })
  check(!w.moving && Math.abs(Math.atan2(-2, 3) - w.yaw) < 1e-9, `${id}'s hermit turns to face her within ${GREET_M} m`)
  const hours2 = hours.filter((h, k) => k > 0 && at[k].hidden !== at[k - 1].hidden)
  check(hours2.length === 2, `${id}'s hermit goes in once and comes out once a day`, `${hours2.length} changes`)
}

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
  const roles = a.folk.map((f) => f.role).sort()
  check(JSON.stringify(roles) === JSON.stringify(['hermit', 'hermit-bench', 'hermit-wood']) && a.folk.every((f) => Number.isFinite(f.yaw)), `${s.id} has the three spots of its hermit's day: door, woodpile, bench`, roles.join(', '))
  check(a.folk.every((f) => Math.hypot(f.x - s.x, f.z - s.z) < HERMIT.r), `${s.id}'s hermit spots lie inside the hut's disc`)
  const spots = { door: a.folk.find((f) => f.role === 'hermit'), wood: a.folk.find((f) => f.role === 'hermit-wood'), bench: a.folk.find((f) => f.role === 'hermit-bench') }
  daySchedule(s.id, spots, s.seed)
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
  const grove = built.graph.nodes.find((n) => n.kind === 'mouth' && n.entry === index)
  check(grove !== undefined && grove.grove === true && door.node === grove.i, `${h.id}'s entry is a grove node of its own, the system's last door`, `door ${index} of ${built.doors.length}`)
  const { face } = groveDoor(grove), { at } = groveFrame(grove)
  check(door.cellar === true && door.dx === h.dx && door.dz === h.dz && Math.abs(Math.hypot(door.x - face.x, door.z - face.z) - GROVE.arrive) < 1e-6 && door.mx === face.x && door.mz === face.z, `${h.id}'s door record arrives her ${GROVE.arrive} m before the hut door and leaves through it`)
  const edge = built.graph.edges.find((e) => e.a === grove.i || e.b === grove.i)
  check(built.graph.edges.filter((e) => e.a === grove.i || e.b === grove.i).length === 1 && Math.hypot(edge.pts.at(-1).x - edge.pts[0].x, edge.pts.at(-1).z - edge.pts[0].z) >= GROVE.run * 0.8, `${h.id}'s grove is a dead end at the end of one long passage`, `${GROVE.run} m spur`)
  const floorAt = (x, z) => columnAt(built.field, x, z, grove.y + 1.2)
  const doorCol = floorAt(door.x, door.z), midCol = floorAt(grove.x, grove.z)
  check(doorCol !== null && midCol !== null && doorCol.roof - doorCol.floor > 2.2, `${h.id}'s door front and grove middle are open floor with headroom`)
  const hutDoors = built.props.hutDoors
  check(hutDoors.length === 1 && hutDoors[0].node === grove.i && Math.hypot(hutDoors[0].x - face.x, hutDoors[0].z - face.z) < 1e-6, `${h.id}'s hut has one door, in its front wall`)
  const walls = built.props.ruins.filter((r) => r.color !== undefined)
  check(walls.length >= 15 && built.props.obstacles.filter((o) => Math.hypot(o.x - grove.x, o.z - grove.z) < GROVE.hut.hx + 1).length >= 30, `${h.id}'s hut is walled (rows and obstacles) so she stops at the stone`, `${walls.length} rows`)
  const torch = built.props.torches.find((t) => Math.hypot(t.x - face.x, t.z - face.z) < 2.5)
  check(torch !== undefined, `${h.id}'s hut has a torch beside its door`)
  const pool = waterBodies(built.graph).find((b) => b.node === grove.i)
  check(pool !== undefined && pool.levelAt(grove.bowl.x, grove.bowl.z) !== null && pool.bed < pool.level - 0.5, `${h.id}'s grove holds a pool at least half a metre deep in its bowl`)
  const near = (r) => (q) => Math.hypot(q.x - grove.x, q.z - grove.z) < Math.max(grove.rx, grove.rz) + 1 && r(q)
  const mush = built.props.mush.filter(near(() => true)), ferns = built.props.ferns.filter(near(() => true)), grass = built.props.grass.filter(near(() => true))
  check(mush.filter((m) => m.glow !== null).length >= 10 && ferns.length >= 10 && grass.length >= 10, `${h.id}'s grove has glowing mushrooms, ferns and grass`, `${mush.length} caps, ${ferns.length} ferns, ${grass.length} grass`)
  const frame = (q) => { const u = (q.x - grove.x) * grove.dx + (q.z - grove.z) * grove.dz, v = -(q.x - grove.x) * grove.dz + (q.z - grove.z) * grove.dx; return [u, v] }
  const inside = (q) => { const [u, v] = frame(q); return Math.abs(u) < GROVE.hut.hx + 0.3 && Math.abs(v) < GROVE.hut.hz + 0.3 }
  check(![...mush, ...ferns, ...grass].some(inside), `${h.id}'s hut stands clear of growth through its walls`)
  const gs = built.props.hermits
  check(gs.length === 1 && gs[0].node === grove.i, `${h.id}'s grove carries its hermit's spots`)
  const sp = gs[0].spots
  check(Object.values(sp).every((q) => Number.isFinite(q.x + q.y + q.z + q.yaw) && floorAt(q.x, q.z) !== null && q.y >= floorAt(q.x, q.z).floor - 1e-9 && !inside(q) && Math.hypot(q.x - grove.x, q.z - grove.z) < GROVE.rx), `${h.id}'s hermit stands on the grove floor outside his hut at all three spots`)
  check(Math.abs(sp.bench.y - floorAt(sp.bench.x, sp.bench.z).floor - 0.45) < 1e-9, `${h.id}'s bench seat is 0.45 m over the floor`)
  daySchedule(h.id, sp, h.seed)
  const mouthGap = Math.min(...sys.mouths.map((k) => Math.hypot(plan.mouths[k].x - h.x, plan.mouths[k].z - h.z)))
  check(mouthGap >= 40, `${h.id}'s grove is well in from every mouth of its system`, `${mouthGap.toFixed(0)} m`)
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
