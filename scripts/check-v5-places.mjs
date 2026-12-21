// The v5 quest places (design/pocket/systems/room-content.md "Quest places"): src/v5/places.js sites each place of the content plan on its room's walk graph and ground, in records the v2 quest engine reads. Grounds are sculpted live (terraRoom, 1-7 s a room), so the gate never reads a stale bake.
//
//   node scripts/check-v5-places.mjs [--seeds 1,2,3] [--rooms 42]
//
// Seed 1 sites every place room of the island; the other seeds site the opening pair only.

import { planGraph } from '../src/v4/graph.js'
import { ROOM5 } from '../src/v5/room-lab.js'
import { terraRoom } from '../src/v5/terra.js'
import { ownership, topSurface } from '../src/v5/island.js'
import { spans } from '../src/v5/verify.js'
import { planContent } from '../src/v5/content.js'
import { sitePlaces, PLACES } from '../src/v5/places.js'
import { TOWNS } from '../src/v5/towns.js'
import { scatter } from '../src/v5/scatter.js'
import { toWorld } from '../src/v2/layers/trades.js'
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
const argR = process.argv.indexOf('--rooms')
const ROOMS = argR > 0 ? Number(process.argv[argR + 1]) : 42
const macro = await loadMacroNode()
const outer = [] // towns whose cluster sits in the outer half of its room, over every seed

for (const seed of SEEDS) {
  console.log(`seed ${seed}, ${ROOMS} rooms`)
  const graph = planGraph(macro, { seed, rooms: ROOMS, minExits: ROOM5.minExits, shares: ROOM5.shares })
  const full = planContent(graph, { seed })
  const { wreckRoom, townRoom } = full.opening
  const content = seed === 1 ? full : { ...full, rooms: full.rooms.map((r) => (r.id === wreckRoom || r.id === townRoom ? r : { ...r, places: [], pois: [] })), guardians: [] }

  const cache = new Map()
  const ground = (id) => {
    if (!cache.has(id)) {
      const { lab, field } = terraRoom(graph, macro, id)
      const paths = field.links.map((L) => ({ a: L.e.a, b: L.e.b, kind: L.e.kind, w: L.e.w, pts: field.route(L).map(([x, , z]) => [x, z]) }))
      const grid = field.fillGrid(), top = topSurface(field, grid), sp = spans(field, grid), open = new Uint8Array(field.N)
      for (let k = 0; k < field.N; k++) for (let q = sp.start[k]; q < sp.start[k + 1]; q++) if (!sp.slide[q] && Math.abs(sp.top[q] - top[k]) <= 0.5) open[k] = 1
      const trees = id === wreckRoom ? scatter(field, field.fillGrid()).trees : undefined
      cache.set(id, { id, biome: lab.biome, origin: lab.room.origin, n: field.n, top, own: ownership(lab), open, nodes: lab.nodes, edges: lab.edges, paths, trees })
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
  const poiCount = (f) => content.rooms.reduce((n, r) => n + r.pois.filter(f).length, 0)
  check(P.portals.length === poiCount((p) => p.kind === 'portal'), `${P.portals.length} portals, one per portal poi, each on a glade of its own room`, P.portals.filter((q) => at(q).own !== 1).map((q) => q.id).join())
  check(P.zones.length === poiCount((p) => p.kind === 'corruption' && !p.whole) && P.zones.every((z) => z.glades.length >= 1 && z.glades.length <= 3 && z.r > 0 && at({ ...z.seed, room: z.room }).own === 1), `${P.zones.length} corruption zones, one per zone poi, each with a seed glade in its own room and 1-3 glades`)
  const shut = P.guardians.filter((q) => at(q).g.open[at(q).k] !== 1)
  check(shut.length === 0, 'every guardian stands on a pixel with a walkable span (not a thicket column)', shut.map((q) => q.id).join())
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

  // The hut's trees: 3-8 round it on floor that is no path.
  const pathDist = (g, x, z, hop = false) => { let m = Infinity; for (const p of g.paths) for (let t = 1; t < p.pts.length; t++) { const [ax, az] = p.pts[t - 1], [bx, bz] = p.pts[t], px = x - g.origin[0], pz = z - g.origin[1], dx = bx - ax, dz = bz - az, u = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1))); m = Math.min(m, Math.hypot(px - ax - u * dx, pz - az - u * dz) - (hop && p.kind !== 'path' && p.kind !== 'bridge' ? TOWNS.hop : p.w / 2)) } return m }
  const HT = P.hutTrees
  const flat = (g, x, z) => { const k = Math.round(z - g.origin[1]) * g.n + Math.round(x - g.origin[0]); return [k, k - 1, k + 1, k - g.n, k + g.n].every((q) => g.own[q] === 1 && g.top[q] > 0) }
  check(HT.length >= 3 && HT.length <= 8, 'the hut has 3-8 trees round it', `${HT.length} (${HT.filter((t) => t.existing).length} of the room's own cover, kinds ${[...new Set(HT.map((t) => t.kind))].join(',')})`)
  check(HT.every((t) => { const d = Math.hypot(t.x - P.hut.x, t.z - P.hut.z); return d >= 3 && d <= 12 }), 'every hut tree stands 3-12 m from the hut', HT.map((t) => Math.hypot(t.x - P.hut.x, t.z - P.hut.z).toFixed(1)).join(' '))
  check(HT.every((t) => pathDist(hg, t.x, t.z) > 0 && flat(hg, t.x, t.z)), 'no hut tree stands on a path corridor, in the sea or on a ledge', HT.map((t) => pathDist(hg, t.x, t.z).toFixed(1)).join(' '))
  check(HT.every((t, a) => HT.every((u, b) => a === b || Math.hypot(t.x - u.x, t.z - u.z) >= PLACES.trees.apart - 1e-6)), 'hut trees keep their distance from each other')
  const sea0 = sea(P.hut, 30)
  check(sea0 >= PLACES.hut.shore[0] - 1.5 && HT.length >= 3, 'the hut keeps its shore band with 3+ trees round it', `${sea0.toFixed(1)} m from the sea`)

  // Towns are fitted into their room's graph (src/v5/towns.js): rebuilt here from the footprints and the raw paths, not from towns.js's own masks.
  const foot = (b, m = 0, front = 0) => { const pts = [], [x0, x1, z0, z1] = b.box; for (let lz = z0 - m; lz <= z1 + front + 1e-6; lz += 0.5) for (let lx = x0 - m; lx <= x1 + m + 1e-6; lx += 0.5) pts.push(toWorld(b.x, b.z, b.yaw, lx, lz)); return pts }
  const inside = (b, [x, z], pad = 0) => { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw), lx = dx * c - dz * s, lz = dx * s + dz * c; return lx >= b.box[0] - pad && lx <= b.box[1] + pad && lz >= b.box[2] - pad && lz <= b.box[3] + pad }
  const px = (g, [x, z]) => Math.round(z - g.origin[1]) * g.n + Math.round(x - g.origin[0])
  const counts = []
  for (const t of P.towns) {
    const g = cache.get(t.room), B = t.buildings, tag = `${t.id}${t.first ? ' (the first)' : ''} room ${t.room}`
    counts.push(B.length)
    const trades = ['inn', 'potions', 'enchanter', 'handler']
    check(t.missing.length === 0 && trades.every((tr) => B.some((b) => b.trade === tr)), `${tag}: the inn, alchemist, enchanter and creature handler all fit`, `${B.length} buildings: ${B.map((b) => b.trade ?? b.kind[0]).join(' ')}${t.missing.length ? `; MISSING ${t.missing.join()}` : ''}`)
    check(B.length >= TOWNS.count[0] && B.length <= TOWNS.count[1], `${tag}: ${TOWNS.count.join('-')} buildings`, `${B.length}`)
    const bad = (what, f) => { const hit = B.map((b, i) => (f(b, i) ? i : -1)).filter((i) => i >= 0); check(hit.length === 0, `${tag}: no building ${what}`, hit.map((i) => `${B[i].trade ?? B[i].kind}#${i}`).join()); }
    bad('stands on a path corridor', (b) => foot(b).some(([x, z]) => pathDist(g, x, z) <= 0))
    bad('overlaps another building', (b, i) => B.some((o, j) => j !== i && foot(b).some((p) => inside(o, p))))
    bad('blocks an exit or its doorway', (b) => foot(b).some(([x, z]) => g.nodes.some((d) => d.kind === 'exit' && (Math.hypot(x - g.origin[0] - d.at[0], z - g.origin[1] - d.at[1]) < d.r || Math.hypot(x - g.origin[0] - d.door.at[0], z - g.origin[1] - d.door.at[1]) < 3))))
    bad('stands in the sea or off the walkable floor', (b) => foot(b).some((p) => { const k = px(g, p), n = g.n; return ![k, k - 1, k + 1, k - n, k + n].every((q) => g.own[q] === 1 && g.top[q] > 0 && Number.isFinite(g.top[q])) }))
    bad('overhangs a drop (ground 1.6 m round it falls more than a step)', (b) => foot(b, 1.6, 1.6).some((p) => !inside(b, p, 0) && ((q) => g.own[q] === 2 || g.top[q] < b.y - 1.8)(px(g, p))))
    bad('stands on ground varying more than the level rule', (b) => { const h = foot(b).map((p) => g.top[px(g, p)]); return Math.max(...h) - Math.min(...h) > TOWNS.spread + 0.01 || Math.abs(Math.max(...h) - b.y) > 0.01 })
    bad('has its door blocked (3 m in front of it is not clear walkable floor)', (b, i) => { const dx = Math.sin(b.yaw), dz = Math.cos(b.yaw); for (let d = 0.5; d <= 3; d += 0.5) { const p = [b.door.x + dx * d, b.door.z + dz * d]; if (g.own[px(g, p)] !== 1 || B.some((o, j) => j !== i && inside(o, p))) return true } return false })
    bad('faces away from every path (no path or junction within 12 m straight out of the door)', (b) => { const dx = Math.sin(b.yaw), dz = Math.cos(b.yaw); for (let d = 0; d <= 12; d += 0.5) { const x = b.door.x + dx * d, z = b.door.z + dz * d; if (pathDist(g, x, z, true) <= 0 || g.nodes.some((n) => Math.hypot(x - g.origin[0] - n.at[0], z - g.origin[1] - n.at[1]) <= (n.kind === 'exit' ? n.r : TOWNS.junction) + 1)) return false } return true })
    bad('has no floor under its pen or its pen overlaps a path', (b) => b.trade === 'handler' && b.pen !== null && [[-2, -2], [2, -2], [-2, 2], [2, 2], [0, 0]].some(([a, c]) => g.own[px(g, [b.pen.x + a, b.pen.z + c])] !== 1 || pathDist(g, b.pen.x + a, b.pen.z + c) <= 0))
    // Everything stays connected: walkable floor less the footprints still joins every node and every door.
    const n = g.n, walkable = (k) => g.own[k] === 1 && g.top[k] > 0 && [k - 1, k + 1, k - n, k + n].every((q) => g.own[q] === 1 && Math.abs(g.top[q] - g.top[k]) <= MOVE.step)
    const blocked = new Uint8Array(n * n)
    for (const b of B) for (const p of foot(b, 0.5)) blocked[px(g, p)] = 1
    const flood = (blocked) => {
      const seen = new Uint8Array(n * n), start = g.nodes.find((d) => d.kind === 'exit'), st = [Math.round(start.at[1]) * n + Math.round(start.at[0])]
      seen[st[0]] = 1
      while (st.length) { const k = st.pop(); for (const q of [k - 1, k + 1, k - n, k + n]) if (!seen[q] && !blocked[q] && walkable(q)) { seen[q] = 1; st.push(q) } }
      return seen
    }
    // A node the bare floor never joined (reached by a ladder or rope only) is not the town's doing.
    const joins = (seen) => g.nodes.filter((d) => [0, 1, -1, n, -n].some((o) => seen[Math.round(d.at[1]) * n + Math.round(d.at[0]) + o])).map((d) => d.id)
    const seen = flood(blocked), now = new Set(joins(seen)), cut = joins(flood(new Uint8Array(n * n))).filter((id) => !now.has(id))
    check(cut.length === 0, `${tag}: with the buildings standing, the floor still joins every node the bare floor joins`, cut.join())
    const lost = B.filter((b) => !seen[px(g, [b.door.x + Math.sin(b.yaw) * 1.5, b.door.z + Math.cos(b.yaw) * 1.5])]).length
    check(lost === 0, `${tag}: every door can be reached on foot from the room's exits`, `${lost} cut off`)
    const r = Math.max(...B.flatMap((b) => foot(b).map(([x, z]) => Math.hypot(x - t.disc.x, z - t.disc.z))))
    const ss = P.safe[t.room].find((s) => s.id === t.id)
    check(ss !== undefined && ss.r >= r && ss.r <= TOWNS.safeMax, `${tag}: the safe disc covers the cluster`, `cluster reaches ${r.toFixed(0)} m, disc ${ss?.r.toFixed(0)} m`)
    let sx = 0, sz = 0, m = 0
    for (let k = 0; k < n * n; k++) if (g.own[k] === 1) { sx += k % n; sz += (k / n) | 0; m++ }
    const mid = Math.hypot(t.disc.x - g.origin[0] - sx / m, t.disc.z - g.origin[1] - sz / m)
    const rEq = Math.sqrt(m / Math.PI)
    if (mid > 0.5 * rEq) outer.push(`seed ${seed} ${t.id}`)
    console.log(`  note: ${tag}: ${t.tucked ? 'tucked' : 'central'} anchor, cluster ${mid.toFixed(0)} m from the owned centre (room radius ${rEq.toFixed(0)} m), ${B.filter((b) => b.backed).length} of ${B.length} against a cliff, ${t.signposts.length} signposts, plaza glade ${t.plaza.node}, pens ${B.filter((b) => b.pen).length}`)
    check(t.signposts.every((s) => g.own[px(g, [s.x, s.z])] === 1 && !B.some((b) => inside(b, [s.x, s.z], 0.5)) && pathDist(g, s.x, s.z) > -TOWNS.trim), `${tag}: signposts stand on floor beside the paths, not in a building`)
  }
  if (counts.length) console.log(`  buildings per town: min ${Math.min(...counts)}, median ${[...counts].sort((a, b) => a - b)[counts.length >> 1]}, max ${Math.max(...counts)} over ${counts.length} towns`)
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

  // The quest engine takes the records: layout the towns where they stand, then the host and its facts.
  const g0 = cache.get(wreckRoom)
  const surfaceOf = (x, z) => { for (const g of cache.values()) { const i = Math.round(x - g.origin[0]), j = Math.round(z - g.origin[1]); if (i >= 0 && j >= 0 && i < g.n && j < g.n && g.own[j * g.n + i] === 1) return g.top[j * g.n + i] } return 5 }
  const layers = { paths: { riverLevelAt: () => null, nearest: () => null }, snow: { base: 1e9 }, lakes: { lakes: new Map() } }
  // PocketHost wants a cast across several towns (enchanter, alchemist, ...); a seed with fewer sited towns borrows stand-ins up to a 42-room island's ten (seed 4 draws no enchanter over six) on flat ground far from the island.
  const sites = P.towns.map((t) => ({ id: t.id, x: t.x, y: t.y, z: t.z, biome: t.biome })) // v2's layout stands in for the host's names and shops until the client reads the fitted buildings
  for (let k = sites.length; k < 10; k++) sites.push({ id: `town${k}`, x: 90000 + k * 600, y: 5, z: 90000, biome: 'forest' })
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
  const half = Object.fromEntries(Object.entries({ ...WRECK_KIT, ...Object.fromEntries(['crate', 'barrel', 'rope-coil', 'grain-sack', 'treasure-chest'].map((id) => [id, TOWN_PROPS[id]])) }).map(([id, { size }]) => [id, { hx: size / 2, hz: size / 5 }]))
  let wreckPieces = null, wreckErr = null
  try { wreckPieces = layoutOpeningWreck(P.spawn, { half, wet }) } catch (e) { wreckErr = e }
  check(wreckErr === null && wreckPieces !== null, 'layoutOpeningWreck accepts the spawn record', wreckErr ? String(wreckErr.message) : '')
  const facts = factsFromTalkWorld(world, { biomeOf, settlements: settlements.map((s) => ({ id: s.id, name: s.name, people: s.people, biome: s.biome, x: s.x, z: s.z, npcs: [] })), caves: P.mouths.map((m) => ({ id: m.id, x: m.x, z: m.z, name: `Cave ${m.id}`, near: null })), sites: [], creatures: [] })
  check(facts.settlements.length === laid.length + settlements.length && facts.caves.length === P.mouths.length, 'validateFacts accepts the towns, settlements and caves')
}

// Some towns are tucked toward their room's border (00-requirements.md "Towns are tucked into the room's graph").
check(outer.length > 0, 'over the seeds run, at least one town sits in the outer half of its room', outer.join(', '))
console.log(failed ? `\n${failed} FAIL` : '\nall ok')
process.exit(failed ? 1 : 0)
