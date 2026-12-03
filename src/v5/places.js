// Concrete sites for the places planContent (content.js) puts in v5 rooms, in island metres on each room's own ground and walk graph, shaped as the records the v2 quest engine already reads (design/pocket/systems/room-content.md "Quest places"). Pure, three-free, deterministic from the seed.
import { hash32 } from '../sim/score.js'
import { mulberry32 } from '../sim/mathx.js'
import { MOVE, dist2 } from './sculpt.js'
import { HUT, PLAN } from '../v2/layers/hut.js'
import { SETTLEMENTS, HERMIT, VAULT, MEDAL_SITE } from '../v2/layers/settlements.js'
import { OPENING } from '../v2/layers/opening.js'
import { WRECK } from '../v2/layers/wrecks.js'
import { SURVIVOR_PACES } from '../v2/talk/pocket-host.js'
import { fitTown, corridors, TOWNS } from './towns.js'

export const PLACES = {
  cove: { shore: [1.2, 2.6], high: 4, open: 25 }, // the opening's tideline band (m from the first sea pixel), the most it stands above the sea, and the radius whose walkable share ranks beaches
  wreckAlong: 4, // the hull's metres along the shore from the spawn
  hut: { reach: [10, 58], level: [1, 1.6, 2.4], shore: [10, 30] }, // metres from the wreck, the ground spreads tried over LEVEL.r (hut.js), and the metres from the sea it stands in
  level: 3.8, // hut.js LEVEL.r
  log: 0.5, // survivor's seat above the ground
  hermitDoor: 6, // HERMITAGE.door
  doorStep: 3, // a guardian stands this far from its exit node toward the door
  glade: { large: 0.85 }, // a settlement or ruin takes a glade at least this share of the room's largest
  trees: { count: [4, 8], reach: [4.8, 12], apart: 3, path: 1.5, door: 0.6 }, // trees round the hut: how many, metres from its middle, from each other and from a path, and the half angle (rad) of the doorway left open
  portal: { ring: 3, slope: 0.75, share: 0.5 }, // a portal's glade keeps walkable ground no steeper than `slope` (wild.js WILD.slope) on at least `share` of the ring she lands on (game/play/portals.js LAND_M)
  tuck: { share: 0.5, out: 0.6, look: 24, room: 14, open: 0.35, apart: 40, tries: 3 }, // towns tucked toward the border: the share drawn, the least distance from the owned centre (in room radii), the metres a wall ray looks, the radius and least walkable share of floor round the anchor, the metres between anchors tried, and how many
}
const TAU = 2 * Math.PI
// The foliage generators' ids (v2 flora.js CLASSES) a biome's hut trees draw from, the commonest first.
const TREES = { forest: ['oak-proc', 'pine'], jungle: ['strangler-proc', 'lanternfruit-4'], swamp: ['mangrove-3', 'drowned-1'], snow: ['pine', 'bristlecone-1'], canyon: ['joshua-proc', 'juniper-2'], desert: ['candelabra-1'] }

/** The grids a room's siting reads: `land` (the room's own dry pixels), `walk` (land whose four neighbours are land within MOVE.step), `reach` (walk pixels connected to a graph node), `open` (pixels holding a walkable span, so no thicket), `shore` (metres to the sea), `nodes` in island metres with their degree, the owned area's `centre`. `g` is { origin, n, top, own, open, nodes, edges, paths, trees? }: decodeRoom's top and own, the `open` mask spans() leaves (1 where a non-slide span stands at the top), with the lab's nodes (patch pixels), edges and the routed `paths`. */
export function gridOf(g) {
  const { origin: [ox, oz], n, top, own, open } = g, N = n * n
  if (!(open instanceof Uint8Array) || open.length !== N) throw new Error(`places: room ${g.id} ground has no open mask`)
  const land = new Uint8Array(N), walk = new Uint8Array(N), reach = new Uint8Array(N), sea = new Uint8Array(N)
  for (let k = 0; k < N; k++) {
    land[k] = own[k] === 1 && top[k] > 0 ? 1 : 0
    sea[k] = own[k] === 2 ? 1 : 0
  }
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const k = j * n + i
    walk[k] = land[k] && [k - 1, k + 1, k - n, k + n].every((q) => land[q] && Math.abs(top[q] - top[k]) <= MOVE.step) ? 1 : 0
  }
  const nodes = g.nodes.map((d) => ({ id: d.id, kind: d.kind, i: d.at[0], j: d.at[1], x: ox + d.at[0], z: oz + d.at[1], y: d.y, r: d.r, to: d.to, door: d.door, deg: 0 }))
  const byId = new Map(nodes.map((d) => [d.id, d])), adj = new Map(nodes.map((d) => [d.id, new Set()]))
  for (const e of g.edges) { byId.get(e.a).deg++; byId.get(e.b).deg++; adj.get(e.a).add(e.b); adj.get(e.b).add(e.a) }
  const stack = []
  for (const d of nodes) {
    let seed = -1
    for (let r = 0; r <= 3 && seed < 0; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const k = Math.round(d.j + dz) * n + Math.round(d.i + dx)
      if (seed < 0 && walk[k]) seed = k
    }
    if (seed >= 0 && !reach[seed]) { reach[seed] = 1; stack.push(seed) }
  }
  while (stack.length) {
    const k = stack.pop()
    for (const q of [k - 1, k + 1, k - n, k + n]) if (walk[q] && !reach[q]) { reach[q] = 1; stack.push(q) }
  }
  const shore = Float32Array.from(dist2(sea, n), Math.sqrt)
  let sx = 0, sz = 0, m = 0
  for (let k = 0; k < N; k++) if (own[k] === 1) { sx += k % n; sz += (k / n) | 0; m++ }
  if (!m) throw new Error(`places: room ${g.id} owns no ground`)
  const acc = new Int32Array((n + 1) * (n + 1))
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) acc[(j + 1) * (n + 1) + i + 1] = reach[j * n + i] + acc[j * (n + 1) + i + 1] + acc[(j + 1) * (n + 1) + i] - acc[j * (n + 1) + i]
  const reachIn = (i, j, r) => {
    const a = Math.max(0, i - r), b = Math.max(0, j - r), c = Math.min(n, i + r + 1), d = Math.min(n, j + r + 1)
    return acc[d * (n + 1) + c] - acc[b * (n + 1) + c] - acc[d * (n + 1) + a] + acc[b * (n + 1) + a]
  }
  const G = { id: g.id, paths: g.paths, trees: g.trees, n, ox, oz, top, own, open, land, walk, reach, shore, nodes, byId, adj, centre: [ox + sx / m, oz + sz / m], reachIn }
  G.px = (x, z) => Math.round(z - oz) * n + Math.round(x - ox)
  G.ok = (x, z) => { const i = Math.round(x - ox), j = Math.round(z - oz); return i >= 0 && j >= 0 && i < n && j < n }
  G.y = (x, z) => top[G.px(x, z)]
  return G
}

// The unit pointing away from the sea at pixel (i, j), or null where the shore distance is flat.
function inland(G, i, j) {
  const { n, shore } = G, d = (a, b) => shore[Math.min(n - 1, Math.max(0, b)) * n + Math.min(n - 1, Math.max(0, a))]
  const gx = d(i + 3, j) - d(i - 3, j), gz = d(i, j + 3) - d(i, j - 3), l = Math.hypot(gx, gz)
  return l < 1 ? null : { nx: gx / l, nz: gz / l }
}

// True when every line inland across the shore the hull and its cargo fan cover (WRECK.offset +- WRECK.fan m along layoutOpeningWreck's +t) meets dry ground then the sea within the opening's clearing, as its tideAt asks.
function tidelines(G, x, z, u) {
  for (let l = WRECK.offset - WRECK.fan; l <= WRECK.offset + WRECK.fan; l += 2) {
    let dry = false, hit = false
    for (let s = OPENING.clear / 2; s > -OPENING.clear && !hit; s--) {
      const px = x + u.nx * s - u.nz * l, pz = z + u.nz * s + u.nx * l
      if (!G.ok(px, pz)) return false
      if (G.shore[G.px(px, pz)] > 0) dry = true
      else if (dry) hit = true
    }
    if (!hit) return false
  }
  return true
}

// A spot reachable on foot, or false.
const stand = (G, x, z) => G.ok(x, z) && G.reach[G.px(x, z)] === 1

/** The room's opening cove as { spawn, wreck, survivor }: the beach pixel in the tideline band where the walkable share of its surroundings is highest and a graph node is near, with the hull `PLACES.wreckAlong` m along the shore from the spawn and the survivor `SURVIVOR_PACES` inland of it (the spot PocketHost puts him). */
function siteCove(G, rand) {
  const C = PLACES.cove, { n } = G
  let best = null
  for (let j = 2; j < n - 2; j += 2) for (let i = 2; i < n - 2; i += 2) {
    const k = j * n + i
    if (!G.reach[k] || G.shore[k] < C.shore[0] || G.shore[k] > C.shore[1] || G.top[k] > C.high) continue
    const u = inland(G, i, j)
    if (u === null) continue
    const x = G.ox + i, z = G.oz + j, sx = x + u.nx * SURVIVOR_PACES, sz = z + u.nz * SURVIVOR_PACES
    if (!stand(G, sx, sz) || G.shore[G.px(sx, sz)] > 10 || G.shore[G.px(sx, sz)] < 3 || !tidelines(G, x, z, u)) continue
    for (const side of [1, -1]) {
      const wx = x - u.nz * side * PLACES.wreckAlong, wz = z + u.nx * side * PLACES.wreckAlong
      if (!stand(G, wx, wz) || G.shore[G.px(wx, wz)] > 4.5 || G.top[G.px(wx, wz)] > C.high) continue
      const open = G.reachIn(i, j, C.open) / (Math.PI * C.open * C.open), near = Math.min(...G.nodes.map((d) => Math.hypot(d.x - x, d.z - z)))
      const score = -open * 30 + near / 5 + Math.abs(G.top[k] - 1.6) * 2 + rand() * 0.01
      if (best === null || score < best.score) best = { score, x, z, u, side, wx, wz, sx, sz }
    }
  }
  if (best === null) throw new Error(`places: room ${G.id} has no beach for the opening cove (reachable ground ${C.shore[0]}-${C.shore[1]} m from the sea, under ${C.high} m, with room for the wreck and the survivor and a tideline along the hull)`)
  const { x, z, u, wx, wz, sx, sz, side } = best
  const spawn = { id: 'opening', x, z, nx: u.nx, nz: u.nz, y: G.y(x, z), room: G.id }
  const yaw = Math.atan2(-u.nx * side, -u.nz * side) // the log lies along the shore, the survivor facing the sea
  return {
    spawn,
    wreck: { id: `${Math.round(wx)},${Math.round(wz)}`, state: 'broken', setting: 'cove', x: wx, y: G.y(wx, wz), z: wz, nx: u.nx, nz: u.nz, room: G.id, opening: true },
    survivor: { id: 'survivor', x: sx, y: G.y(sx, sz), z: sz, yaw, seat: PLACES.log, room: G.id, log: { x: sx, y: G.y(sx, sz), z: sz, yaw: Math.atan2(u.nx * side, -u.nz * side) } },
  }
}

/** The opening hut: the flattest reachable ground within PLACES.hut.reach of the wreck and clear of the cove, nearer the sea scoring better, as hut.js siteHut's record. */
function siteOpeningHut(G, cove, seed) {
  const H = PLACES.hut, { n } = G, w = cove.wreck
  for (const spread of H.level) {
    let best = null
    for (let j = 10; j < n - 10; j += 2) for (let i = 10; i < n - 10; i += 2) {
      const k = j * n + i, x = G.ox + i, z = G.oz + j, d = Math.hypot(x - w.x, z - w.z)
      if (!G.reach[k] || d < H.reach[0] || d > H.reach[1] || G.shore[k] < H.shore[0] || G.shore[k] > H.shore[1] || Math.hypot(x - cove.spawn.x, z - cove.spawn.z) < HUT.r + 8) continue
      const hs = [G.top[k]]
      let bad = false
      for (let a = 0; a < 16 && !bad; a++) {
        const q = G.px(x + Math.cos((a / 16) * TAU) * PLACES.level, z + Math.sin((a / 16) * TAU) * PLACES.level)
        if (!G.reach[q]) bad = true
        hs.push(G.top[q])
      }
      if (bad) continue
      const s = Math.max(...hs) - Math.min(...hs)
      if (s > spread) continue
      const score = s + (d + G.shore[k]) / 150
      if (best === null || score < best.score) best = { score, x, z, y: G.top[k], high: Math.max(...hs) }
    }
    if (best !== null) {
      const { x, z, y, high } = best
      return { id: 'hut', people: 'hut', biome: G.biome, x, y, z, r: HUT.r, yaw: Math.atan2(cove.spawn.z - z, cove.spawn.x - x), floor: high + PLAN.step, seed: hash32(seed, Math.round(x), Math.round(z), 93) >>> 0, room: G.id }
    }
  }
  throw new Error(`places: no level reachable ground ${H.reach.join('-')} m from the wreck in room ${G.id} for the hut`)
}

/** The trees nestled round the hut as [{ x, z, y, kind, existing }]: the room's own cover (`G.trees`, [x, y, z, scale] in patch pixels) within PLACES.trees.reach of its middle, then planted ones, spread round it, on reachable floor off every path corridor, with its doorway left open. Throws when it cannot reach the least count. */
function siteHutTrees(G, hut, seed) {
  const T = PLACES.trees, rand = mulberry32(hash32(seed, G.id, 0x7ee5)), { cor, dCor } = corridors(G), kinds = TREES[G.biome]
  if (kinds === undefined) throw new Error(`places: no hut trees for biome ${G.biome}`)
  const kind = () => (kinds.length === 1 || rand() < 0.7 ? kinds[0] : kinds[1])
  const want = T.count[0] + Math.floor(rand() * (T.count[1] - T.count[0] + 1)), out = []
  const clear = (x, z) => {
    const d = Math.hypot(x - hut.x, z - hut.z), k = G.ok(x, z) ? G.px(x, z) : -1
    if (k < 0 || !G.reach[k] || cor[k] || dCor[k] < T.path || d < T.reach[0] || d > T.reach[1]) return false
    if (d < 10 && Math.abs(Math.atan2(Math.sin(Math.atan2(z - hut.z, x - hut.x) - hut.yaw), Math.cos(Math.atan2(z - hut.z, x - hut.x) - hut.yaw))) < T.door) return false
    return !out.some((o) => Math.hypot(o.x - x, o.z - z) < T.apart)
  }
  const T4 = G.trees ?? []
  for (let q = 0; q < T4.length && out.length < T.count[1]; q += 4) {
    const x = G.ox + T4[q], z = G.oz + T4[q + 2]
    if (clear(x, z)) out.push({ x, z, y: T4[q + 1], kind: kind(), existing: true })
  }
  const spots = []
  for (let t = 0; t < 1500; t++) {
    const a = rand() * TAU, d = T.reach[0] + rand() * (T.reach[1] - T.reach[0])
    spots.push({ x: hut.x + Math.cos(a) * d, z: hut.z + Math.sin(a) * d, rank: d + rand() * 4 })
  }
  for (const { x, z } of spots.sort((a, b) => a.rank - b.rank)) if (out.length < want && clear(x, z) && G.walk[G.px(x, z)]) out.push({ x, z, y: G.y(x, z), kind: kind(), existing: false })
  if (out.length < T.count[0]) throw new Error(`places: only ${out.length} of ${T.count[0]} trees fit round the hut of room ${G.id}`)
  return out
}

/** Anchors for a town tucked toward the room's border, best first: reachable floor at least PLACES.tuck.out room radii from the owned centre, ranked by how many of 16 rays meet a wall or the room's edge within `look` m (a corner shuts more) plus its open floor, each `apart` m from the last. */
function tuckAnchors(G) {
  const U = PLACES.tuck, { n } = G
  let owned = 0
  for (let k = 0; k < n * n; k++) if (G.own[k] === 1) owned++
  const rEq = Math.sqrt(owned / Math.PI), cands = []
  for (let j = 4; j < n - 4; j += 4) for (let i = 4; i < n - 4; i += 4) {
    const x = G.ox + i, z = G.oz + j
    if (!G.reach[j * n + i] || Math.hypot(x - G.centre[0], z - G.centre[1]) < U.out * rEq) continue
    const room = G.reachIn(i, j, U.room) / (Math.PI * U.room * U.room)
    if (room < U.open) continue
    let shut = 0
    for (let a = 0; a < 16; a++) {
      const c = Math.cos((a / 16) * TAU), s = Math.sin((a / 16) * TAU)
      for (let t = 2; t <= U.look; t++) if (!G.ok(x + c * t, z + s * t) || !G.walk[G.px(x + c * t, z + s * t)]) { shut++; break }
    }
    cands.push({ x, z, score: shut / 16 + room })
  }
  const out = []
  for (const c of cands.sort((a, b) => b.score - a.score)) if (out.length < U.tries && out.every(([x, z]) => Math.hypot(x - c.x, z - c.z) >= U.apart)) out.push([c.x, c.z])
  return out
}

// The glade nodes of G (not exits), by rule.
const glades = (G, taken) => G.nodes.filter((d) => d.kind !== 'exit' && !taken.has(d))
const dCentre = (G, d) => Math.hypot(d.x - G.centre[0], d.z - G.centre[1])
// Share of the ring PLACES.portal.ring round `d` that is walkable ground gentle enough to land on.
function footing(G, d) {
  const { ring, slope } = PLACES.portal
  let ok = 0
  for (let k = 0; k < 16; k++) {
    const x = d.x + ring * Math.cos((k * TAU) / 16), z = d.z + ring * Math.sin((k * TAU) / 16)
    if (G.ok(x, z) && G.walk[G.px(x, z)] && Math.hypot(G.y(x + 1, z) - G.y(x - 1, z), G.y(x, z + 1) - G.y(x, z - 1)) / 2 <= slope) ok++
  }
  return ok / 16
}
function takeGlade(G, taken, rule, what) {
  const pool = glades(G, taken)
  if (!pool.length) throw new Error(`places: room ${G.id} has no glade left for ${what}`)
  // Places keep a blank glade between them: a glade next to a taken one is chosen only when no other is left.
  const apart = pool.filter((d) => ![...taken].some((t) => G.adj.get(d.id).has(t.id)))
  const best = rule(apart.length ? apart : pool)
  taken.add(best)
  return best
}
const by = (f) => (pool) => pool.reduce((a, b) => (f(b) < f(a) ? b : a))
// Most central of the large glades; a lair is the wild's, so it only serves when nothing else is large.
const centralLarge = (G) => (pool) => {
  const live = pool.filter((d) => d.kind !== 'lair'), from = live.length ? live : pool, big = Math.max(...from.map((d) => d.r))
  return by((d) => dCentre(G, d))(from.filter((d) => d.r >= PLACES.glade.large * big))
}

// The yaw from a node toward the room's nearest exit node.
function yawToExit(G, d) {
  const exits = G.nodes.filter((e) => e.kind === 'exit')
  const e = by((o) => Math.hypot(o.x - d.x, o.z - d.z))(exits)
  return Math.atan2(e.z - d.z, e.x - d.x)
}

// A cave mouth on the wall nearest the glade's middle: the last walkable pixel before the ground climbs, its normal pointing back into the glade.
function siteMouth(G, d, id) {
  let best = null
  for (let a = 0; a < 24; a++) {
    const c = Math.cos((a / 24) * TAU), s = Math.sin((a / 24) * TAU)
    let t = 1
    while (t < d.r + 40 && G.ok(d.x + c * t, d.z + s * t) && G.walk[G.px(d.x + c * t, d.z + s * t)] && G.y(d.x + c * t, d.z + s * t) - d.y < 2.5) t++
    if (t >= 3 && (best === null || t < best.t)) best = { t, c, s }
  }
  if (best === null) throw new Error(`places: no wall near glade ${d.id} of room ${G.id} for a cave mouth`)
  const x = d.x + best.c * (best.t - 1), z = d.z + best.s * (best.t - 1)
  return { id, x, y: G.y(x, z), z, nx: -best.c, nz: -best.s, room: G.id }
}

/**
 * Every place of `content` (planContent's result) sited on its room's ground, plus the safe discs.
 *
 * `graph` is the v4 room graph. `ground(roomId)` returns that room's { id, biome, origin, n, top, own, open, nodes, edges }: decodeRoom's top and own (island heights, 1 m pixels) with the lab's nodes and edges (terraRoom's `lab`). It is asked only for rooms that hold a place or a guardian.
 *
 * Returns `{ spawn, wreck, survivor, hut, towns, settlements, hermitages, labyrinths, mouths, vault, portals, zones, guardians, safe }`, each record carrying its `room` and in the shape of the world plan's:
 * - `spawn` { id: 'opening', x, y, z, nx, nz } (nx, nz pointing inland); `survivor` { x, y, z, yaw, seat, log } at spawn + SURVIVOR_PACES inland; `hut` as hut.js siteHut returns it.
 * - `wreck` is the opening hull's record, as siteWrecks' { id, state, setting, x, z, nx, nz } without spacing or rock (content plans no other wreck); `ruins` { id, x, y, z, biome }.
 * - `towns` { id, x, y, z, biome, first, glade, tucked } as planTowns' sites (no layout or name), tucked when fitted toward the room's border; `settlements` as siteSettlements' records; `hermitages` as siteHermitages' with `foot`; `vault` as siteVaultRecord's.
 * - `labyrinths` { id, x, y, z, reach } and `mouths` { id, x, y, z, nx, nz } (nx, nz pointing out of the hill).
 * - `portals` { id, biome, x, y, z, room, glade, r } on the most central glade; `zones` { id, room, x, y, z, r, glades, seed: { node, x, y, z }, guard } one per corruption poi that is not a whole room: the seed glade (where its guardian stands), up to `glades` of them, and the disc round them.
 * - `guardians` each content guardian with { x, y, z, yaw, door } at the exit node of its edge toward the door, in `guardian.room`.
 * - `safe` { [roomId]: [{ id, kind, x, z, r }] } discs the wild spawner keeps clear.
 */
export function sitePlaces({ graph, content, ground, seed }) {
  const out = { spawn: null, hutTrees: [], wreck: null, survivor: null, hut: null, towns: [], settlements: [], ruins: [], hermitages: [], labyrinths: [], forts: [], mouths: [], vault: null, portals: [], zones: [], guardians: [], safe: {} }
  const grids = new Map()
  const grid = (id) => {
    if (!grids.has(id)) {
      const g = ground(id), G = gridOf(g)
      G.biome = g.biome
      grids.set(id, G)
    }
    return grids.get(id)
  }
  const safe = (G, id, kind, x, z, r) => (out.safe[G.id] ??= []).push({ id, kind, x, z, r })
  const ORDER = ['town', 'settlement', 'ruin', 'vault', 'labyrinth', 'fort', 'cave', 'hermitage']
  let townIx = 0, hermIx = 0
  const towns = []
  for (const room of [...content.rooms].sort((a, b) => a.id - b.id)) {
    const portals = room.pois.filter((p) => p.kind === 'portal'), zones = room.pois.filter((p) => p.kind === 'corruption' && !p.whole)
    if (!room.places.length && !portals.length && !zones.length) continue
    const G = grid(room.id), rand = mulberry32(hash32(seed, room.id, 0x91ac))
    const taken = new Set(), inTown = new Set(), kinds = room.places.map((p) => p.kind)
    if (kinds.includes('wreck')) {
      if (room.id === content.opening.wreckRoom) {
        const cove = siteCove(G, rand)
        Object.assign(out, { spawn: cove.spawn, wreck: cove.wreck, survivor: cove.survivor })
        safe(G, 'opening', 'opening', cove.spawn.x, cove.spawn.z, OPENING.clear)
        if (kinds.includes('hut')) {
          out.hut = siteOpeningHut(G, cove, seed)
          out.hutTrees = siteHutTrees(G, out.hut, seed)
          safe(G, 'hut', 'hut', out.hut.x, out.hut.z, HUT.r + 20)
        }
      } else throw new Error(`places: the wreck belongs in the wreck room ${content.opening.wreckRoom}, not ${room.id}`)
    }
    if (kinds.includes('hut') && room.id !== content.opening.wreckRoom) throw new Error(`places: the hut belongs in the wreck room ${content.opening.wreckRoom}, not ${room.id}`)
    for (const p of room.places) if (![...ORDER, 'wreck', 'survivor', 'hut'].includes(p.kind)) throw new Error(`places: room ${room.id} holds an unknown place ${p.kind}`)
    for (const kind of ORDER) for (const p of room.places.filter((q) => q.kind === kind)) {
      if (kind === 'town') {
        // A seeded share of towns tries the border anchors first, the rest the middle first; the first fit with every required trade and a compact disc wins, else the middle's fit stands (and fails the gate).
        const tuck = tuckAnchors(G).map((a) => ({ a, tucked: true })), mid0 = { a: G.centre, tucked: false }
        let fit = null, tucked = false, central = null
        for (const { a, tucked: tk } of mulberry32(hash32(seed, room.id, 0x70c6))() < PLACES.tuck.share ? [...tuck, mid0] : [mid0, ...tuck]) {
          const f = fitTown({ G, anchor: a, town: { biome: room.biome }, seed })
          if (!tk) central = f
          if (!f.missing.length && f.safe.r <= TOWNS.safeMax) { fit = f; tucked = tk; break }
        }
        if (fit === null) fit = central
        const mid = G.byId.get(fit.plaza.node), disc = fit.safe
        taken.add(mid)
        for (const d of glades(G, taken)) if (Math.hypot(d.x - disc.x, d.z - disc.z) < disc.r) { taken.add(d); inTown.add(d) }
        const { safe: _, ...rest } = fit
        const t = { id: `town${townIx++}`, x: mid.x, y: mid.y, z: mid.z, biome: room.biome, first: p.first === true, caravan: p.caravan === true, glade: mid.id, room: room.id, disc, tucked, ...rest }
        towns.push(t)
        safe(G, t.id, 'town', disc.x, disc.z, disc.r)
      } else if (kind === 'settlement') {
        const S = SETTLEMENTS[p.people]
        if (S === undefined) throw new Error(`places: room ${room.id} holds a settlement of unknown people ${p.people}`)
        const d = takeGlade(G, taken, centralLarge(G), `the ${p.people} settlement`)
        out.settlements.push({ id: `${p.people}:${Math.round(d.x)},${Math.round(d.z)}`, people: p.people, biome: room.biome, x: d.x, y: d.y, z: d.z, r: S.r, yaw: yawToExit(G, d), seed: hash32(seed, Math.round(d.x), Math.round(d.z), 77) >>> 0, room: room.id, glade: d.id, flat: d.r })
        safe(G, out.settlements.at(-1).id, 'settlement', d.x, d.z, S.r)
      } else if (kind === 'ruin') {
        const d = takeGlade(G, taken, centralLarge(G), 'a ruin')
        out.ruins.push({ id: `ruin${out.ruins.length}`, x: d.x, y: d.y, z: d.z, biome: room.biome, room: room.id, glade: d.id })
      } else if (kind === 'vault') {
        const d = takeGlade(G, taken, by((o) => -o.y), 'the Vault')
        out.vault = { id: 'vault', people: 'vault', biome: room.biome, x: d.x, y: d.y, z: d.z, r: VAULT.r, yaw: yawToExit(G, d), seed: hash32(seed, Math.round(d.x), Math.round(d.z), 97) >>> 0, room: room.id, glade: d.id }
        safe(G, 'vault', 'vault', d.x, d.z, VAULT.r)
      } else if (kind === 'labyrinth') {
        const d = takeGlade(G, taken, by((o) => (o.deg <= 1 ? 0 : 1e6) - dCentre(G, o)), 'a labyrinth')
        out.labyrinths.push({ id: `labyrinth${out.labyrinths.length}`, people: 'labyrinth', biome: room.biome, x: d.x, y: d.y, z: d.z, r: MEDAL_SITE.labyrinth.r, yaw: yawToExit(G, d), seed: hash32(seed, Math.round(d.x), Math.round(d.z), 93) >>> 0, reach: d.r, room: room.id, glade: d.id, level: p.level ?? null })
        safe(G, out.labyrinths.at(-1).id, 'labyrinth', d.x, d.z, MEDAL_SITE.labyrinth.r)
      } else if (kind === 'fort') {
        const d = takeGlade(G, taken, by((o) => dCentre(G, o)), 'a fort')
        out.forts.push({ id: `fort${out.forts.length}`, people: 'fort', biome: room.biome, x: d.x, y: d.y, z: d.z, r: MEDAL_SITE.fort.r, yaw: yawToExit(G, d), seed: hash32(seed, Math.round(d.x), Math.round(d.z), 94) >>> 0, room: room.id, glade: d.id, level: p.level })
        safe(G, out.forts.at(-1).id, 'fort', d.x, d.z, MEDAL_SITE.fort.r)
      } else if (kind === 'cave') {
        const d = takeGlade(G, taken, by((o) => -dCentre(G, o)), 'a cave mouth')
        out.mouths.push({ ...siteMouth(G, d, `cave${p.cave}.${p.mouth}`), cave: p.cave, mouth: p.mouth, comesOut: p.comesOut, rememberers: p.rememberers === true })
      } else {
        const d = takeGlade(G, taken, by((o) => o.deg * 1000 + o.r), 'a hermitage')
        const id = `hermitage${hermIx++}`, yaw = yawToExit(G, d), fx = d.x + Math.cos(yaw) * PLACES.hermitDoor, fz = d.z + Math.sin(yaw) * PLACES.hermitDoor
        out.hermitages.push({ id, people: 'hermit', speaks: p.speaks ?? null, biome: room.biome, x: d.x, y: d.y, z: d.z, r: HERMIT.r, yaw, seed: hash32(seed, Math.round(d.x), Math.round(d.z), 92) >>> 0, foot: { id, x: fx, z: fz, nx: Math.cos(yaw), nz: Math.sin(yaw), y: G.y(fx, fz) }, room: room.id, glade: d.id })
        safe(G, id, 'hermitage', d.x, d.z, HERMIT.r)
      }
    }
    // A town's disc can claim every glade of a small room: its portal then stands on one of the disc's outer glades.
    for (const p of portals) {
      if (!glades(G, taken).length) for (const d of inTown) taken.delete(d)
      const d = takeGlade(G, taken, by((o) => (o.kind === 'lair' ? 1e6 : 0) + (footing(G, o) < PLACES.portal.share ? 1e5 : 0) + dCentre(G, o)), 'a portal')
      out.portals.push({ id: `portal${out.portals.length}`, biome: room.biome, x: d.x, y: d.y, z: d.z, r: d.r, room: room.id, glade: d.id })
    }
    for (const p of zones) {
      const seedAt = takeGlade(G, taken, by((o) => (o.kind === 'lair' ? 0 : 1e6) + dCentre(G, o)), 'a corruption zone')
      const members = [seedAt]
      for (const d of glades(G, taken).sort((a, b) => Math.hypot(a.x - seedAt.x, a.z - seedAt.z) - Math.hypot(b.x - seedAt.x, b.z - seedAt.z))) {
        if (members.length >= p.glades) break
        members.push(d); taken.add(d)
      }
      const cx = members.reduce((s, d) => s + d.x, 0) / members.length, cz = members.reduce((s, d) => s + d.z, 0) / members.length
      out.zones.push({ id: `zone${out.zones.length}`, room: room.id, x: cx, y: G.y(cx, cz), z: cz, r: Math.max(...members.map((d) => Math.hypot(d.x - cx, d.z - cz) + d.r)), glades: members.map((d) => d.id), seed: { node: seedAt.id, x: seedAt.x, y: seedAt.y, z: seedAt.z }, guard: p.guard })
    }
  }
  out.towns = towns.sort((a, b) => b.first - a.first || a.room - b.room).map((t, i) => ({ ...t, id: `town${i}` }))
  for (const t of out.towns) out.safe[t.room].find((s) => s.kind === 'town' && s.x === t.disc.x && s.z === t.disc.z).id = t.id
  for (const g of content.guardians) {
    if (g.room === undefined || g.edge === undefined) throw new Error('places: a guardian needs the room it stands in and its edge')
    const G = grid(g.room), e = graph.edges[g.edge], to = e.a === g.room ? e.b : e.a
    const x = G.nodes.find((d) => d.kind === 'exit' && d.to === to)
    if (x === undefined) throw new Error(`places: room ${g.room} has no exit to ${to} for the guardian of edge ${g.edge}`)
    const dx = x.door.at[0] - x.i, dz = x.door.at[1] - x.j, l = Math.hypot(dx, dz)
    // Reachable open floor (a walkable span stands there) nearest PLACES.doorStep toward the door from the exit node, searched within 8 m.
    const wx = x.x + (dx / l) * PLACES.doorStep, wz = x.z + (dz / l) * PLACES.doorStep
    let gx, gz, bd = Infinity
    for (let oz = -8; oz <= 8; oz++) for (let ox = -8; ox <= 8; ox++) {
      const px = Math.round(wx) + ox, pz = Math.round(wz) + oz, d = Math.hypot(px - wx, pz - wz)
      if (d < bd && stand(G, px, pz) && G.walk[G.px(px, pz)] === 1 && G.open[G.px(px, pz)] === 1) { bd = d; gx = px; gz = pz }
    }
    if (bd === Infinity) throw new Error(`places: no walkable floor within 8 m of the door of edge ${g.edge} in room ${g.room}`)
    out.guardians.push({ ...g, x: gx, y: G.y(gx, gz), z: gz, yaw: Math.atan2(dz, dx), door: { x: G.ox + x.door.at[0], z: G.oz + x.door.at[1], y: x.door.y } })
  }
  return out
}
