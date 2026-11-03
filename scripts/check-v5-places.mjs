// The v5 quest places (design/pocket/systems/room-content.md "Quest places"): src/v5/places.js sites each place of the content plan on its room's walk graph and ground, in records the v2 quest engine reads. Grounds are sculpted live (terraRoom, 1-7 s a room), so the gate never reads a stale bake.
//
//   node scripts/check-v5-places.mjs [--seeds 1,2,3]
//
// Seed 1 sites every place room of the 90-room island; the other seeds site the opening pair only.

import { planGraph } from '../src/v4/graph.js'
import { ROOM5 } from '../src/v5/room-lab.js'
import { terraRoom } from '../src/v5/terra.js'
import { ownership, topSurface } from '../src/v5/island.js'
import { planContent } from '../src/v5/content.js'
import { sitePlaces, PLACES } from '../src/v5/places.js'
import { MOVE } from '../src/v5/sculpt.js'
import { loadMacroNode } from './lib/v4-macro.mjs'
import { layoutTowns } from '../src/v2/layers/towns.js'
import { nameTowns, nameSettlements } from '../src/v2/layers/names.js'
import { hutLayout, HUT } from '../src/v2/layers/hut.js'
import { layoutOpeningWreck, WRECK_KIT } from '../src/v2/layers/wrecks.js'
import { TOWN_PROPS } from '../src/v2/render/town-props.js'
import { TalkWorld } from '../src/v2/talk/world.js'
import { PocketHost, SURVIVOR_PACES } from '../src/v2/talk/pocket-host.js'
import { factsFromTalkWorld } from '../src/v2/talk/quests.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }

const arg = process.argv.indexOf('--seeds')
const SEEDS = arg > 0 ? process.argv[arg + 1].split(',').map(Number) : [1, 2]
const macro = await loadMacroNode()

for (const seed of SEEDS) {
  console.log(`seed ${seed}, 90 rooms`)
  const graph = planGraph(macro, { seed, rooms: 90, minExits: ROOM5.minExits, shares: ROOM5.shares })
  const full = planContent(graph, { seed })
  const { wreckRoom, townRoom } = full.opening
  const content = seed === 1 ? full : { ...full, rooms: full.rooms.map((r) => (r.id === wreckRoom || r.id === townRoom ? r : { ...r, places: [] })), guardians: [] }

  const cache = new Map()
  const ground = (id) => {
    if (!cache.has(id)) {
      const { lab, field } = terraRoom(graph, macro, id)
      cache.set(id, { id, biome: lab.biome, origin: lab.room.origin, n: field.n, top: topSurface(field, field.fillGrid()), own: ownership(lab), nodes: lab.nodes, edges: lab.edges })
    }
    return cache.get(id)
  }
  const t0 = Date.now()
  const P = sitePlaces({ graph, content, ground, seed })
  console.log(`  sited ${cache.size} rooms in ${((Date.now() - t0) / 1000).toFixed(0)} s`)
  const Q = sitePlaces({ graph, content, ground, seed })
  check(JSON.stringify(P) === JSON.stringify(Q), 'deterministic: the same sites twice')

  const at = (rec) => {
    const g = cache.get(rec.room), i = Math.round(rec.x - g.origin[0]), j = Math.round(rec.z - g.origin[1]), k = j * g.n + i
    return { g, i, j, k, own: g.own[k], y: g.top[k] }
  }
  const tag = (kind, list) => list.filter(Boolean).map((r) => ({ ...r, kind }))
  const all = [...tag('spawn', [P.spawn]), ...tag('wreck', [P.wreck]), ...tag('survivor', [P.survivor]), ...tag('hut', [P.hut]), ...tag('vault', [P.vault]), ...tag('town', P.towns), ...tag('settlement', P.settlements), ...tag('ruin', P.ruins), ...tag('hermitage', P.hermitages), ...tag('labyrinth', P.labyrinths), ...tag('mouth', P.mouths), ...tag('guardian', P.guardians)]
  const spots = all.filter((r) => r.room !== undefined)
  check(spots.length === all.length, 'every record names the room it stands in')
  check(spots.every((r) => at(r).own === 1), 'every place stands inside its own room\'s territory', spots.filter((r) => at(r).own !== 1).map((r) => r.id).join())
  const walkable = (r) => {
    const { g, i, j, k } = at(r)
    return [k, k - 1, k + 1, k - g.n, k + g.n].every((q) => g.own[q] === 1 && Number.isFinite(g.top[q])) && [k - 1, k + 1, k - g.n, k + g.n].every((q) => Math.abs(g.top[q] - g.top[k]) <= MOVE.step) && i > 0 && j > 0
  }
  const stray = spots.filter((r) => r.kind !== 'mouth' && !walkable(r))
  check(stray.length === 0, 'every place but a cave mouth (the foot of a wall) stands on walkable floor (land with four neighbours within the step rule)', stray.map((r) => `${r.kind}:${r.id}`).join())

  // The room-by-room kinds the plan asked for each got a record.
  const want = (kind) => content.rooms.reduce((n, r) => n + r.places.filter((p) => p.kind === kind).length, 0)
  check(P.towns.length === want('town') && P.settlements.length === want('settlement') && P.ruins.length === want('ruin') && P.hermitages.length === want('hermitage') && P.labyrinths.length === want('labyrinth') && P.mouths.length === want('cave') && (P.vault !== null) === (want('vault') === 1), `one record per planned place: ${P.towns.length} towns, ${P.settlements.length} settlements, ${P.ruins.length} ruins, ${P.hermitages.length} hermitages, ${P.labyrinths.length} labyrinths, ${P.mouths.length} cave mouths`)
  check(P.guardians.length === content.guardians.length && P.guardians.every((p, i) => p.id === content.guardians[i].id), `${P.guardians.length} guardians, one per content guardian, in order`)

  // The opening.
  const sea = (r, R = 8) => { const g = at(r).g, i = Math.round(r.x - g.origin[0]), j = Math.round(r.z - g.origin[1]); let d = Infinity; for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const q = (j + b) * g.n + i + a; if (g.own[q] === 2) d = Math.min(d, Math.hypot(a, b)) } return d }
  const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
  check(P.wreck.room === wreckRoom && P.survivor.room === wreckRoom && P.hut.room === wreckRoom && P.spawn.room === wreckRoom, `the wreck, survivor, hut and spawn stand in the wreck room ${wreckRoom}`)
  const ws = sea(P.wreck)
  check(ws <= 6 && at(P.wreck).y > 0 && at(P.wreck).y <= PLACES.cove.high, 'the wreck lies on the beach within a few metres of the waterline', `${ws.toFixed(1)} m from the sea, ${at(P.wreck).y.toFixed(1)} m up`)
  check(dist(P.survivor, P.wreck) <= 10 && sea(P.survivor) <= 12, 'the survivor sits within 10 m of the wreck and near the water', `${dist(P.survivor, P.wreck).toFixed(1)} m from the wreck, ${sea(P.survivor).toFixed(1)} m from the sea`)
  const sv = Math.hypot(P.survivor.x - P.spawn.x - P.spawn.nx * SURVIVOR_PACES, P.survivor.z - P.spawn.z - P.spawn.nz * SURVIVOR_PACES)
  check(sv < 0.01, 'the survivor stands where PocketHost puts him, SURVIVOR_PACES inland of the spawn', `${sv.toFixed(3)} m off`)
  const hd = dist(P.hut, P.wreck)
  check(hd <= 60 && hd >= 15, 'the hut stands within 60 m of the wreck', `${hd.toFixed(0)} m`)
  const hsea = sea(P.hut, 30)
  check(hsea >= PLACES.hut.shore[0] - 1.5 && hsea <= PLACES.hut.shore[1] + 1.5, `the hut stands ${PLACES.hut.shore.join('-')} m from the shore`, `${hsea.toFixed(1)} m from the sea`)
  const hg = at(P.hut).g, hs = []
  for (let a = 0; a < 16; a++) hs.push(hg.top[Math.round(P.hut.z + Math.sin(a * Math.PI / 8) * PLACES.level - hg.origin[1]) * hg.n + Math.round(P.hut.x + Math.cos(a * Math.PI / 8) * PLACES.level - hg.origin[0])])
  const spread = Math.max(...hs) - Math.min(...hs)
  check(spread <= PLACES.hut.level.at(-1) && P.hut.floor >= Math.max(...hs) && P.hut.floor - Math.max(...hs) < 0.2, 'the hut stands on near-level dry ground with its floor at the highest ground under it', `spread ${spread.toFixed(2)} m`)

  // The town sits at the most central large glade of its room.
  for (const t of P.towns) {
    const g = cache.get(t.room), nodes = g.nodes.filter((d) => d.kind !== 'exit' && d.kind !== 'lair'), big = Math.max(...nodes.map((d) => d.r))
    let sx = 0, sz = 0, m = 0
    for (let k = 0; k < g.n * g.n; k++) if (g.own[k] === 1) { sx += k % g.n; sz += (k / g.n) | 0; m++ }
    const centre = [g.origin[0] + sx / m, g.origin[1] + sz / m]
    const best = nodes.filter((d) => d.r >= PLACES.glade.large * big).map((d) => ({ d, c: Math.hypot(g.origin[0] + d.at[0] - centre[0], g.origin[1] + d.at[1] - centre[1]) })).sort((a, b) => a.c - b.c)[0].d
    check(t.glade === best.id && Math.abs(t.x - (g.origin[0] + best.at[0])) < 1e-6, `${t.id}${t.first ? ' (the first)' : ''} sits at the most central large glade of room ${t.room}`, `glade r ${best.r.toFixed(1)} m, town footprint ${PLACES.town} m`)
  }
  check(P.towns[0].first === true && P.towns[0].room === townRoom && P.towns.filter((t) => t.first).length === 1, 'town0 is the first town, in the town room')

  // Places in one room keep a blank glade between them.
  const crowded = []
  for (const [room, list] of Object.entries(P.safe)) {
    const g = cache.get(+room), glade = (r) => r.glade
    const on = [...P.towns, ...P.settlements, ...P.ruins, ...P.hermitages, ...P.labyrinths].filter((r) => r.room === +room && glade(r) !== undefined)
    for (const a of on) for (const b of on) if (a !== b && g.edges.some((e) => (e.a === a.glade && e.b === b.glade) || (e.b === a.glade && e.a === b.glade))) crowded.push(`${a.id}~${b.id}`)
  }
  console.log(`  note: ${crowded.length / 2} pairs of places in a room sit on adjacent glades${crowded.length ? ` (${crowded.slice(0, 4).join(', ')})` : ''}`)

  // Guardians stand at the near side of their door.
  const doorOk = P.guardians.every((p) => {
    const e = graph.edges[p.edge], g = cache.get(p.room), x = g.nodes.find((d) => d.kind === 'exit' && d.to === (e.a === p.room ? e.b : e.a))
    return Math.hypot(p.x - (g.origin[0] + x.at[0]), p.z - (g.origin[1] + x.at[1])) <= PLACES.doorStep + 8.01
  })
  check(doorOk, 'each guardian stands within 11 m of its exit node (3 m toward the door, then the nearest floor), in its near room')

  // Safe discs.
  const safes = Object.entries(P.safe).flatMap(([room, list]) => list.map((s) => ({ ...s, room: +room })))
  check(safes.length > 0 && safes.every((s) => s.r > 0 && Number.isFinite(s.x) && Number.isFinite(s.z)) && safes.some((s) => s.kind === 'town') && safes.some((s) => s.kind === 'opening'), `${safes.length} safe discs with a positive radius, including the opening and the town`)
  const short = P.towns.filter((t) => t.flat * 2 < PLACES.town)
  console.log(`  note: ${short.length} of ${P.towns.length} town glades are narrower than the ${PLACES.town} m footprint (largest ${Math.max(...P.towns.map((t) => t.flat)).toFixed(1)} m radius); the terrain glade must grow`)

  // The quest engine takes the records: layout the towns where they stand, then the host and its facts.
  const g0 = cache.get(wreckRoom)
  const surfaceOf = (x, z) => { for (const g of cache.values()) { const i = Math.round(x - g.origin[0]), j = Math.round(z - g.origin[1]); if (i >= 0 && j >= 0 && i < g.n && j < g.n && g.own[j * g.n + i] === 1) return g.top[j * g.n + i] } return 5 }
  const layers = { paths: { riverLevelAt: () => null, nearest: () => null }, snow: { base: 1e9 }, lakes: { lakes: new Map() } }
  // PocketHost wants a cast across several towns (enchanter, alchemist, ...); a seed with fewer sited towns borrows stand-ins on flat ground far from the island.
  const sites = P.towns.map((t) => ({ id: t.id, x: t.x, y: t.y, z: t.z, biome: t.biome }))
  for (let k = sites.length; k < 6; k++) sites.push({ id: `town${k}`, x: 90000 + k * 600, y: 5, z: 90000, biome: 'forest' })
  const laid = layoutTowns({ sites, roadPlan: { nodes: [], ways: [] }, surface: surfaceOf, layers, seed }).towns
  nameTowns(laid, { seed })
  const settlements = P.settlements.map((s) => ({ ...s }))
  nameSettlements(settlements, { seed, taken: laid.map((t) => t.name) })
  const world = new TalkWorld(seed, laid)
  const biomeOf = (p) => content.rooms[[...cache.values()].find((g) => { const i = Math.round(p.x - g.origin[0]), j = Math.round(p.z - g.origin[1]); return i >= 0 && j >= 0 && i < g.n && j < g.n && g.own[j * g.n + i] === 1 })?.id ?? wreckRoom].biome
  const host = new PocketHost(world, {
    biomeOf, settlements, caves: P.mouths.map((m) => ({ x: m.x, z: m.z })), hermit: null, recluses: [], sites: [], hut: P.hut, opening: P.spawn,
    vault: P.vault ? { x: P.vault.x, z: P.vault.z } : { x: g0.origin[0], z: g0.origin[1] },
    held: () => ({}), slots: () => 8, take: () => {}, deliver: () => {}, night: () => {},
  })
  const sp = host.survivorPlace()
  check(host.present().some((k) => k.id === 'survivor') && sp.mode === 'cove' && Math.hypot(sp.x - P.survivor.x, sp.z - P.survivor.z) < 0.01, 'the host puts the survivor at the cove at the sited spot')
  const lay = hutLayout(P.hut)
  check(lay.beds.length > 0 && host.hut.chair !== undefined && Math.hypot(host.hut.site.x - P.hut.x, host.hut.site.z - P.hut.z) < 0.01, 'the host takes the hut record and lays out its beds and chair')
  const wet = (x, z) => { for (const g of cache.values()) { const i = Math.round(x - g.origin[0]), j = Math.round(z - g.origin[1]); if (i >= 0 && j >= 0 && i < g.n && j < g.n && g.own[j * g.n + i] === 2) return true } return false }
  // Half extents from each kind's size, long axis on x (the exact meshes are not loaded here).
  const half = Object.fromEntries(Object.entries({ ...WRECK_KIT, ...Object.fromEntries(['crate', 'barrel', 'rope-coil', 'grain-sack'].map((id) => [id, TOWN_PROPS[id]])) }).map(([id, { size }]) => [id, { hx: size / 2, hz: size / 5 }]))
  let wreckPieces = null, wreckErr = null
  try { wreckPieces = layoutOpeningWreck(P.spawn, { half, wet }) } catch (e) { wreckErr = e }
  check(wreckErr === null && wreckPieces !== null, 'layoutOpeningWreck accepts the spawn record', wreckErr ? String(wreckErr.message) : '')
  const facts = factsFromTalkWorld(world, { biomeOf, settlements: settlements.map((s) => ({ id: s.id, name: s.name, people: s.people, biome: s.biome, x: s.x, z: s.z, npcs: [] })), caves: P.mouths.map((m) => ({ id: m.id, x: m.x, z: m.z, name: `Cave ${m.id}`, near: null })), sites: [], creatures: [] })
  check(facts.settlements.length === laid.length + settlements.length && facts.caves.length === P.mouths.length, 'validateFacts accepts the towns, settlements and caves')
}

console.log(failed ? `\n${failed} FAIL` : '\nall ok')
process.exit(failed ? 1 : 0)
