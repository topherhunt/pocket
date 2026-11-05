import { mulberry32 } from '../sim/mathx.js'
import { hash32 } from '../sim/score.js'
import { HABITATS } from '../pocket/habitat.js'

// What each v5 room holds (design/pocket/systems/room-content.md "Content plan"): points of interest, level bands, guardians, blockers, the opening. Pure, three-free, deterministic per seed. Reads the room graph and returns a plan; the graph is never mutated. Every quota is a share of the room count and every rule reads graph relations, never a room id, so rerolls and room-count changes keep it whole (00-requirements.md "Built to survive re-rolls").

export const CONTENT = {
  // Wild level range of each biome tier (danger.md "What turns up").
  tierBand: { 1: [1, 12], 2: [13, 24], 3: [25, 36], 4: [37, 48] },
  hopStep: 1.5, // levels per hop inside a tier, from the tier's entry rooms
  half: 2, // a room is at most this far over the lowest open room that can enter it
  rise: [5, 10], // a room's band runs from its level on the roads up this many levels to its far corners (danger.md, The gradient)
  slack: 4, // across an open edge a room is at most this far over its neighbour
  ringLevel: 2, // the opening pair's wild ceiling
  // The guardian ladder: clean guardians are met in order of difficulty and rise from `first` to `last`, steep early and flattening by `bow` (the party's own curve in the sim, flat near the level cap), at most `step` apart; the rooms a guardian opens start at its level and climb `hopStep` per hop up to `span` over it; the opening region climbs `startStep` per hop to `startTop`. The levels she needs to beat the next guardian are always on offer in the rooms already open.
  ladder: { first: 22, last: 52, step: 18, bow: 2.2, startTop: 16, startStep: 5, span: 2 },
  // `visibleJump`: a far side starting this far over the near top gets a guardian seen from afar. `formidableFrom`: levels from here are the formidable tier.
  guard: { visibleJump: 8, seasonedFrom: 25, formidableFrom: 42 },
  poi: { min: 2, max: 3, mediumMax: 3 }, // major plus medium per room: wanted range (the cap binds optional kinds only), and mediums alone
  portalsPerBiome: 3,
  settlements: [2, 3], // per people, seeded (C17)
  swimShare: 0.36, // share of the clean guardians beaten before the swim quest opens: ledger Movement and water, 50-75% of the way to the Vault, tuned on check-v5-play
  vaultClimb: 3, // the vault's room is at most this far under the top snow level
  hermitsPerBiome: 2, hermitApart: 2, // hops between a biome's two hermit huts
  corrupt: { share: 0.3, biomeMax: 0.5, zoneOdds: [0.35, 0.25], glades: [1, 3] }, // wholly corrupted rooms as a share of rooms and at most `biomeMax` of any biome's; odds a clean wild room holds a first, then a second zone
  hard: { share: 0.15 }, // rooms per biome where formidable and apex creatures spawn (at least 1)
  homestead: { townOdds: 0.5, wildShare: 0.07 },
  trainerShare: 0.12,
  shipwreckOdds: 0.4, // per beach room
  dockCounts: [[0.3, 0], [0.7, 1], [1, 2]], // cumulative odds of 0, 1, 2 docks in a coastal room: mean 1
  minor: { count: [4, 6], nestShare: 0.4, chestShare: 0.4 },
  blockers: { path: [1, 2], patrolShare: 0.5, over: 1, nestOdds: 0.7, caveOdds: 0.75, chestOdds: 0.6, guardOver: [2, 4] },
}

/** The tier of a guardian or blocker at `level`: the tier a party of that level can answer one creature to one (room-content.md, Guardians). */
export const guardTier = (level) => (level >= CONTENT.guard.formidableFrom ? 'formidable' : level >= CONTENT.guard.seasonedFrom ? 'seasoned' : 'common')

const PEOPLE_OF = { forest: 'leafkin', canyon: 'windsworn', swamp: 'mirefolk', snow: 'bonewardens' }
const COAST_HERMITS = new Set(['swamp', 'desert'])
const BIOMES = ['forest', 'swamp', 'canyon', 'jungle', 'desert', 'snow']

// Size of each point of interest. `fort` is reserved: no plan places it.
export const POI_SIZE = {
  town: 'major', settlement: 'major', ruin: 'major',
  vault: 'major',
  wreck: 'medium', portal: 'medium', hut: 'medium', hermitage: 'medium', homestead: 'medium', cave: 'medium', labyrinth: 'medium', corruption: 'medium', swimquest: 'medium', trainer: 'medium', shipwreck: 'medium', dock: 'medium', fort: 'medium',
  loot: 'minor', nest: 'minor', survivor: 'none',
}
// The kinds src/v5/places.js sites; the rest are planned counts only.
const SITED = new Set(['wreck', 'survivor', 'hut', 'town', 'settlement', 'ruin', 'vault', 'labyrinth', 'cave', 'hermitage'])
const APEX = Object.entries(HABITATS).filter(([, H]) => Object.values(H.forms).includes('A') && !H.ground.every((g) => ['stream', 'still', 'cave', 'depths'].includes(g))).map(([family, H]) => ({ family, biomes: H.biomes })).sort((a, b) => (a.family < b.family ? -1 : 1))

/** Ids of the edges the room labs wall off: `lostBy` maps a room id to the neighbour ids whose exits that room lost; an exit lost at either end blocks the edge. */
export function lostEdges(graph, lostBy) {
  return new Set(graph.edges.filter((e) => (lostBy.get(e.a) ?? []).includes(e.b) || (lostBy.get(e.b) ?? []).includes(e.a)).map((e) => e.id))
}

/** The plan treats the edges in `lost` (ids) as absent: no guardian stands on one, levels and reachability ignore it. */
export function planContent(fullGraph, { seed = 1, lost = new Set() } = {}) {
  const graph = lost.size ? { ...fullGraph, edges: fullGraph.edges.filter((e) => !lost.has(e.id)) } : fullGraph
  const { rooms, edges, locks, start } = graph
  const N = rooms.length
  const rr = (id, tag) => mulberry32(hash32(seed, id, tag))()
  const adj = rooms.map(() => [])
  for (const e of edges) { adj[e.a].push(e.b); adj[e.b].push(e.a) }
  const shortfalls = []

  const opening = planOpening(graph, adj)
  const ring = new Set([opening.wreckRoom, opening.townRoom])
  const raw = rawLevels(graph, adj, opening)
  const cut = cutRooms(adj, start)
  const pois = rooms.map(() => [])
  const shore = (r) => (r.coast > 0 ? (r.id === start || r.flatness > 0.5 ? 'beach' : 'rocky') : null)
  const count = (id, sizes) => pois[id].filter((p) => sizes.includes(POI_SIZE[p.kind])).length
  const total = (id) => count(id, ['major', 'medium'])
  const room = (id) => rooms[id]
  const major = (id) => pois[id].some((p) => POI_SIZE[p.kind] === 'major')
  const safeRoom = (id) => pois[id].some((p) => p.kind === 'town' || p.kind === 'settlement')
  const has = (id, kind) => pois[id].some((p) => p.kind === kind)
  // Optional medium kinds respect both caps; forced kinds (opening, graph places, caves, hermits) do not.
  const canAdd = (id) => count(id, ['medium']) < CONTENT.poi.mediumMax && total(id) < CONTENT.poi.max
  const add = (id, p) => { pois[id].push(p); return p }
  const glades = (id, k = 0) => CONTENT.corrupt.glades[0] + Math.floor(rr(id, 0x61a + k) * (CONTENT.corrupt.glades[1] - CONTENT.corrupt.glades[0] + 1))
  const seedGuard = (band) => ({ level: band.lo, tier: guardTier(band.lo) })

  // Opening: the wreck room holds wreck, survivor, hut (and a corruption zone, added once levels are known); the first town is a room away.
  add(opening.wreckRoom, { kind: 'wreck' }); add(opening.wreckRoom, { kind: 'survivor' }); add(opening.wreckRoom, { kind: 'hut' })
  add(opening.townRoom, { kind: 'town', first: true, people: 'human' })

  // Graph places, caves and hermit huts are sited first, on raw levels, so corruption works around them.
  const rawBands = rooms.map((r) => ({ lo: Math.max(1, raw[r.id] - CONTENT.half), hi: raw[r.id] + CONTENT.half }))
  const vaultRoom = placeGraphPlaces(graph, adj, pois, add, raw, opening, new Set(), rr, shortfalls, cut)
  placeCaves(graph, add, rawBands)
  placeHermits(graph, adj, pois, add, rawBands, ring, has, rr, shortfalls)

  const hard = pickHard(graph, adj, ring, raw, cut, new Set(), vaultRoom, major, (id) => has(id, 'hermitage'), shortfalls)
  const corrupt = pickCorrupt(graph, adj, ring, raw, pois, hard, rr)
  const { guards, level } = planGuards(graph, raw, ring, corrupt, opening)
  const riseOf = (id) => CONTENT.rise[0] + Math.floor(rr(id, 0x715e) * (CONTENT.rise[1] - CONTENT.rise[0] + 1))
  const bands = rooms.map((r) => (ring.has(r.id) ? { lo: 1, hi: CONTENT.ringLevel } : { lo: Math.max(1, level[r.id]), hi: Math.max(1, level[r.id]) + riseOf(r.id) }))
  const guardians = guardRecords(graph, bands, guards)
  const outLocks = [...locks, ...guardians.map((g, i) => ({ id: locks.length + i, edge: g.edge, kind: 'guardian', guardian: g.id, what: `a level ${g.level} ${g.tier} creature stands guard`, key: null, order: null }))]
  checkReach(graph, guardians)
  add(opening.wreckRoom, { kind: 'corruption', glades: glades(opening.wreckRoom), guard: seedGuard(bands[opening.wreckRoom]) })
  for (const id of corrupt) add(id, { kind: 'corruption', whole: true, glades: 0 })

  const apex = assignApex(graph, hard, shortfalls)

  // Corruption zones: medium points of 1-3 glades, each with one guardian on its seed. The wreck room's is added above.
  const zoneOk = (id) => !ring.has(id) && !safeRoom(id) && !corrupt.has(id) && canAdd(id)
  for (const r of rooms) for (let k = 0; k < CONTENT.corrupt.zoneOdds.length && zoneOk(r.id) && rr(r.id, 0x20e + k) < CONTENT.corrupt.zoneOdds[k]; k++) add(r.id, { kind: 'corruption', glades: glades(r.id, k), guard: seedGuard(bands[r.id]) })

  // The swimming questline (C9): one medium point in the swamp's highest clean room that has space. The swamp is tier 2, so by room level alone it sits in the first third of the ladder; the quest instead opens after `after` clean guardians are beaten (`swimShare` of them, any order), so the unlock lands mid-game wherever the room is.
  const clean = guardians.filter((g) => !g.corrupt && !corrupt.has(g.room) && !corrupt.has(g.beyond))
  const swampHome = rooms.filter((r) => r.biome === 'swamp' && !corrupt.has(r.id) && !ring.has(r.id) && count(r.id, ['medium']) < CONTENT.poi.mediumMax).sort((a, b) => hard.has(a.id) - hard.has(b.id) || safeRoom(a.id) - safeRoom(b.id) || bands[b.id].hi - bands[a.id].hi || a.id - b.id)[0]
  if (swampHome) add(swampHome.id, { kind: 'swimquest', after: Math.round(CONTENT.swimShare * clean.length) })
  else shortfalls.push({ rule: 'swimquest', biome: 'swamp' })

  // Portals: three per biome in three different rooms, settlement rooms first, then any clean room that has space.
  for (const biome of BIOMES) {
    const free = rooms.filter((r) => r.biome === biome && !ring.has(r.id) && !corrupt.has(r.id) && canAdd(r.id)).sort((a, b) => safeRoom(b.id) - safeRoom(a.id) || !!shore(a) - !!shore(b) || hard.has(a.id) - hard.has(b.id) || rr(a.id, 0x907) - rr(b.id, 0x907) || a.id - b.id)
    if (!rooms.some((r) => r.biome === biome)) continue
    for (const r of free.slice(0, CONTENT.portalsPerBiome)) add(r.id, { kind: 'portal' })
    if (free.length < CONTENT.portalsPerBiome) shortfalls.push({ rule: 'portals', biome, want: CONTENT.portalsPerBiome, have: free.length })
  }

  // Homesteads: often with a human town, sometimes alone in the gentler wilds.
  for (const r of rooms) if (has(r.id, 'town') && canAdd(r.id) && rr(r.id, 0x4e5) < CONTENT.homestead.townOdds) add(r.id, { kind: 'homestead' })
  const homesteadFree = (r) => !ring.has(r.id) && !major(r.id) && !corrupt.has(r.id) && !hard.has(r.id) && r.tier <= 2 && canAdd(r.id)
  const alone = rooms.filter(homesteadFree).sort((a, b) => rr(a.id, 0x4e6) - rr(b.id, 0x4e6) || a.id - b.id)
  for (const r of alone.slice(0, Math.max(1, Math.round(CONTENT.homestead.wildShare * N)))) add(r.id, { kind: 'homestead' })

  const beaches = rooms.filter((r) => shore(r) === 'beach' && !ring.has(r.id) && !corrupt.has(r.id) && canAdd(r.id))
  for (const r of beaches) if (rr(r.id, 0x5a1) < CONTENT.shipwreckOdds) add(r.id, { kind: 'shipwreck' })
  if (beaches.length && !rooms.some((r) => has(r.id, 'shipwreck'))) add(beaches.reduce((m, r) => (rr(r.id, 0x5a1) < rr(m.id, 0x5a1) ? r : m)).id, { kind: 'shipwreck' })

  const trainerFree = (r) => !ring.has(r.id) && !safeRoom(r.id) && !corrupt.has(r.id) && canAdd(r.id)
  const trainers = rooms.filter(trainerFree).sort((a, b) => rr(a.id, 0x7a1) - rr(b.id, 0x7a1) || a.id - b.id)
  for (const r of trainers.slice(0, Math.round(CONTENT.trainerShare * N))) add(r.id, { kind: 'trainer' })

  for (const r of rooms) {
    if (!shore(r) || ring.has(r.id)) continue
    const u = rr(r.id, 0xd0c)
    const n = Math.max(safeRoom(r.id) ? 1 : 0, CONTENT.dockCounts.findIndex(([cum]) => u < cum)) // a coastal town or settlement keeps a dock
    for (let k = 0; k < n && canAdd(r.id); k++) add(r.id, { kind: 'dock' })
  }

  // Fill to the minimum: a dock on the coast, else a homestead in gentle biomes, else a trainer.
  for (const r of rooms) {
    while (total(r.id) < CONTENT.poi.min) {
      const kind = shore(r) && !has(r.id, 'dock') ? 'dock' : r.tier <= 2 && !has(r.id, 'homestead') && !has(r.id, 'settlement') && !has(r.id, 'ruin') ? 'homestead' : 'trainer'
      add(r.id, { kind })
    }
  }

  for (const r of rooms) planMinor(r, pois[r.id], ring, safeRoom(r.id), bands[r.id], rr)
  const blockers = rooms.map((r) => planBlockers(r, pois[r.id], ring, safeRoom(r.id), bands[r.id], rr))

  const out = rooms.map((r) => {
    const places = pois[r.id].filter((p) => SITED.has(p.kind))
    return {
      id: r.id, biome: r.biome, tier: r.tier, sphere: r.sphere, level: bands[r.id], coast: r.coast > 0, shore: shore(r),
      safe: safeRoom(r.id), corrupt: corrupt.has(r.id), hard: hard.has(r.id), apex: apex.get(r.id) ?? [],
      places, pois: pois[r.id].map((p) => ({ size: POI_SIZE[p.kind], ...p })), blockers: blockers[r.id],
    }
  })
  return { opening, rooms: out, guardians, locks: outLocks, shortfalls }
}

/** The wreck room and the town one hop away over a plain two-way path edge, into a room the graph left bare. */
function planOpening(graph, adj) {
  const { rooms, edges, start } = graph
  const cands = edges.filter((e) => (e.a === start || e.b === start) && e.kind === 'path' && !e.oneWay && e.lock === null && rooms[e.a === start ? e.b : e.a].place === null)
  if (!cands.length) throw new Error(`content: the wreck room ${start} has no clean path edge to a bare room for the first town`)
  const score = (e) => {
    const r = rooms[e.a === start ? e.b : e.a]
    const crowd = adj[r.id].filter((n) => rooms[n].place).length
    return (r.biome === 'forest' ? 4 : 0) + (r.coast > 0 ? 2 : 0) - crowd + r.exits.length * 0.1
  }
  const edge = cands.reduce((m, e) => (score(e) > score(m) ? e : m))
  return { wreckRoom: start, townRoom: edge.a === start ? edge.b : edge.a, edge: edge.id }
}

/** A room's level before guardians: the tier's floor plus hops from the tier's entry rooms. */
function rawLevels(graph, adj, opening) {
  const { rooms, start } = graph
  const raw = new Array(rooms.length).fill(null)
  const dist = new Array(rooms.length).fill(Infinity)
  const queue = []
  const fromWreck = hopsOf(adj, start)
  const lowest = rooms.map((r) => r.id).sort((a, b) => fromWreck[a] - fromWreck[b] || a - b)
  const seed = (id) => { dist[id] = 0; queue.push(id) }
  seed(start)
  for (const r of rooms) if (r.id !== start && adj[r.id].some((n) => rooms[n].tier < r.tier)) seed(r.id)
  const flood = () => {
    for (let q = 0; q < queue.length; q++) for (const n of adj[queue[q]]) if (rooms[n].tier === rooms[queue[q]].tier && dist[n] === Infinity) { dist[n] = dist[queue[q]] + 1; queue.push(n) }
  }
  flood()
  // A same-tier pocket with no lower neighbour starts at its nearest room to the wreck.
  for (const id of lowest) if (dist[id] === Infinity) { seed(id); flood() }
  for (const r of rooms) {
    const [lo, hi] = CONTENT.tierBand[r.tier]
    const base = r.tier === 1 ? lo : lo + CONTENT.half
    raw[r.id] = Math.min(hi - CONTENT.half, Math.round(base + dist[r.id] * CONTENT.hopStep))
  }
  raw[opening.wreckRoom] = raw[opening.townRoom] = 1
  return raw
}

function hopsOf(adj, from) {
  const d = new Array(adj.length).fill(Infinity)
  d[from] = 0
  const queue = [from]
  for (let q = 0; q < queue.length; q++) for (const b of adj[queue[q]]) if (d[b] === Infinity) { d[b] = d[queue[q]] + 1; queue.push(b) }
  return d
}

/** Rooms whose removal disconnects the rest of the island (undirected). */
function cutRooms(adj, start) {
  const cut = new Set()
  adj.forEach((_, v) => {
    const root = v === start ? (v + 1) % adj.length : start
    const seen = new Set([root, v])
    const queue = [root]
    for (let q = 0; q < queue.length; q++) for (const b of adj[queue[q]]) if (!seen.has(b)) { seen.add(b); queue.push(b) }
    if (seen.size < adj.length) cut.add(v)
  })
  return cut
}

/** Rooms that are corrupted throughout: holding at most a labyrinth or a cave mouth once the places, hermit huts and hard rooms are sited, not the ring or beside it, spread over biomes, deeper rooms first. The rooms left clean stay reachable from the wreck without crossing corruption (one-way edges and locks counted), so the route to the first town, the guardian ladder and the hermits never need a corrupted room. */
function pickCorrupt(graph, adj, ring, raw, pois, hard, rr) {
  const { rooms } = graph
  const want = Math.round(CONTENT.corrupt.share * rooms.length)
  const eligible = (r) => !ring.has(r.id) && !hard.has(r.id) && pois[r.id].every((p) => (p.kind === 'cave' && !p.rememberers) || p.kind === 'labyrinth') && perBiomeLeft(r) && !adj[r.id].some((n) => ring.has(n))
  const size = Object.fromEntries(BIOMES.map((b) => [b, rooms.filter((r) => r.biome === b).length]))
  const picked = new Set(), tried = new Set()
  const perBiome = Object.fromEntries(BIOMES.map((b) => [b, 0]))
  const perBiomeLeft = (r) => perBiome[r.biome] < Math.floor(CONTENT.corrupt.biomeMax * size[r.biome])
  const stillOpen = (id) => { const gone = new Set([...picked, id]); return reachable(graph, gone).size === rooms.length - gone.size }
  while (picked.size < want) {
    const pool = rooms.filter((r) => eligible(r) && !picked.has(r.id) && !tried.has(r.id))
    if (!pool.length) break
    const fewest = Math.min(...[...new Set(pool.map((r) => r.biome))].map((b) => perBiome[b]))
    const best = pool.filter((r) => perBiome[r.biome] === fewest).reduce((m, r) => (raw[r.id] + 4 * rr(r.id, 0xc0a) > raw[m.id] + 4 * rr(m.id, 0xc0a) ? r : m))
    if (!stillOpen(best.id)) { tried.add(best.id); continue }
    picked.add(best.id)
    perBiome[best.biome]++
  }
  return picked
}

/** Levels once the gated edges (locks and `shut` guardian edges) stop passing difficulty to their far side: a room is at most `slack` over any neighbour it can walk in from. */
function relaxLevels(graph, raw, shut) {
  const level = [...raw]
  for (let changed = true; changed; ) {
    changed = false
    for (const e of graph.edges) {
      if (e.lock !== null || shut.has(e.id)) continue
      const pairs = e.oneWay ? [[e.a, e.b]] : [[e.a, e.b], [e.b, e.a]]
      for (const [from, to] of pairs) if (level[to] > level[from] + CONTENT.slack) { level[to] = level[from] + CONTENT.slack; changed = true }
    }
  }
  return level
}

/** A guardian on every unlocked door (one-way drops included, entered from `a`) between different biomes, and on every such door into a wholly corrupted room (that one is corrupted too). The wreck-to-town door joins two forest rooms, so it is never held. */
function planGuards(graph, raw, ring, corrupt, opening) {
  const { rooms, edges } = graph
  const guards = []
  for (const e of edges) {
    if (e.lock !== null) continue
    const biomeDoor = rooms[e.a].biome !== rooms[e.b].biome, corruptDoor = corrupt.has(e.a) !== corrupt.has(e.b)
    if (!biomeDoor && !corruptDoor) continue
    let near, beyond
    if (e.oneWay) [near, beyond] = [e.a, e.b]
    else if (corruptDoor) [near, beyond] = corrupt.has(e.a) ? [e.b, e.a] : [e.a, e.b]
    else [near, beyond] = raw[e.a] <= raw[e.b] ? [e.a, e.b] : [e.b, e.a]
    guards.push({ edge: e.id, near, beyond, corrupt: corruptDoor })
  }
  const level = ladderLevels(graph, raw, guards, corrupt, opening)
  return { guards, level }
}

// Only guardians that open a new room step the ladder, and which do is fixed by the graph, so a first pass counts them.
const ladderLevels = (graph, raw, guards, corrupt, opening) => ladderPass(graph, raw, guards, corrupt, opening, ladderPass(graph, raw, guards, corrupt, opening, guards.length).rungs).level

/** Room levels and clean-guardian levels on the guardian ladder (CONTENT.ladder). Guardians are taken in order of raw difficulty among those with a side already open; the first stands at `first`, each later one at an even share of the climb left to `last`, at least one over the open side's band top. Rooms behind the first guardian to open them climb from its level. A wholly corrupted room, and at the end any room no clean guardian opens, takes its level from an open neighbour. Returns `opens`, the Map of each clean guardian's edge id to the room it opens. */
function ladderPass(graph, raw, guards, corrupt, opening, rungs) {
  const L = CONTENT.ladder, { rooms, edges, start } = graph
  const relaxed = relaxLevels(graph, raw, new Set(guards.map((g) => g.edge)))
  const shut = new Set(guards.map((g) => g.edge))
  const clean = guards.filter((g) => !g.corrupt)
  const edgeOf = new Map(edges.map((e) => [e.id, e]))
  const level = new Array(rooms.length).fill(null)
  const flood = (entries, base, cap, step = CONTENT.hopStep) => {
    const dist = new Map(entries.map((id) => [id, 0]))
    const queue = [...entries]
    for (let q = 0; q < queue.length; q++) {
      const from = queue[q]
      level[from] = Math.min(cap, Math.round(base + dist.get(from) * step))
      for (const e of edges) {
        if (shut.has(e.id) || e.lock !== null) continue
        const to = e.a === from ? e.b : e.b === from && !e.oneWay ? e.a : null
        if (to === null || level[to] !== null || dist.has(to)) continue
        dist.set(to, dist.get(from) + 1)
        queue.push(to)
      }
    }
  }
  flood([start], 1, L.startTop, L.startStep)
  // A room stands `half` over the lowest open room that can enter it; behind a lock it stands no lower than the key's room. Clean guardian doors pass nothing.
  const cleanDoor = new Set(clean.map((g) => g.edge))
  const spread = (only = corrupt) => {
    let changed = false
    for (const r of rooms) {
      if (level[r.id] !== null || !only.has(r.id)) continue
      const from = edges.filter((e) => !cleanDoor.has(e.id) && (e.b === r.id || (e.a === r.id && !e.oneWay))).map((e) => ({ n: e.a === r.id ? e.b : e.a, key: e.lock === null ? null : graph.locks[e.lock].key })).filter((x) => level[x.n] !== null && (x.key === null || level[x.key] !== null))
      if (from.length) { level[r.id] = Math.min(...from.map((x) => Math.max(level[x.n], x.key === null ? 0 : level[x.key]))) + CONTENT.half; changed = true }
    }
    return changed
  }
  let prev = L.first, risen = 0
  const todo = new Set(clean)
  while (todo.size) {
    const open = [...todo].filter((g) => {
      const e = edgeOf.get(g.edge)
      return level[e.a] !== null || (!e.oneWay && level[e.b] !== null)
    })
    if (!open.length) { if (spread()) continue; break }
    const key = (g) => Math.max(raw[edgeOf.get(g.edge).a], raw[edgeOf.get(g.edge).b])
    const g = open.reduce((m, c) => (key(c) < key(m) || (key(c) === key(m) && c.edge < m.edge) ? c : m))
    todo.delete(g)
    const e = edgeOf.get(g.edge)
    const [from, to] = level[e.a] !== null ? [e.a, e.b] : [e.b, e.a]
    const want = Math.min(prev + L.step, Math.round(L.first + (L.last - L.first) * (1 - (1 - Math.min(1, risen / Math.max(1, rungs - 1))) ** L.bow)))
    const top = level[from] + CONTENT.half
    const at = Math.min(L.last, Math.max(want, top + 1))
    if (level[to] === null) { prev = at; risen++; flood([to], at, at + L.span) }
  }
  const all = new Set(rooms.map((r) => r.id))
  while (spread(all));
  for (const r of rooms) if (level[r.id] === null) level[r.id] = relaxed[r.id]
  level[opening.wreckRoom] = level[opening.townRoom] = 1
  return { level, rungs: risen }
}

// A guardian stands at the baseline of the room it opens, so beating it says she can hold the main path there, not master the corners. A clean door opens upward, whichever side she came from.
function guardRecords(graph, bands, guards) {
  const G = CONTENT.guard
  return guards.map((g, id) => {
    const near = bands[g.near], beyond = bands[g.beyond]
    const level = g.corrupt ? beyond.lo : Math.max(near.lo, beyond.lo)
    return { id, edge: g.edge, room: g.near, beyond: g.beyond, level, tier: guardTier(level), biome: graph.rooms[g.near].biome, corrupt: g.corrupt, visible: beyond.lo - near.hi >= G.visibleJump }
  })
}

/** The rooms reachable from the start with every guardian beaten: a one-way edge only a to b, a lock only once its key room is reached, never through a room in `gone`. */
function reachable(graph, gone = new Set()) {
  const { edges, locks, start } = graph
  const reach = new Set([start])
  for (let changed = true; changed; ) {
    changed = false
    for (const e of edges) {
      if (e.lock !== null && !reach.has(locks[e.lock].key)) continue
      for (const [from, to] of e.oneWay ? [[e.a, e.b]] : [[e.a, e.b], [e.b, e.a]]) if (reach.has(from) && !reach.has(to) && !gone.has(to)) { reach.add(to); changed = true }
    }
  }
  return reach
}

/** Every room must open: locks by their key rooms, guardians by being beaten. */
function checkReach(graph, guardians) {
  const { rooms } = graph
  const reach = reachable(graph)
  if (reach.size !== rooms.length) throw new Error(`content: locks and guardians leave ${rooms.length - reach.size} of ${rooms.length} rooms unreachable (${guardians.length} guardians)`)
}

/** Graph places kept where graph.js put them. The vault (major) takes the snow room farthest from the wreck (in rooms) among those within `vaultClimb` levels of the snow top, never a town or ruin room; a people's settlement graph.js put there is dropped. Then each people gets 2-3 settlements (C17). Returns the vault's room. */
function placeGraphPlaces(graph, adj, pois, add, level, opening, corrupt, rr, shortfalls, cut) {
  const { rooms } = graph
  const snow = rooms.filter((r) => r.biome === 'snow' && !corrupt.has(r.id) && !(r.place && (r.place.kind === 'town' || (r.place.kind === 'settlement' && (r.place.people === 'caravan' || r.place.people === 'ruin')))))
  if (!snow.length) throw new Error('content: no snow room for the vault')
  const fromStart = hopsOf(adj, opening.wreckRoom)
  const top = Math.max(...snow.map((r) => level[r.id]))
  const deep = snow.filter((r) => level[r.id] >= top - CONTENT.vaultClimb)
  const vault = deep.reduce((m, r) => ((fromStart[r.id] - fromStart[m.id] || level[r.id] - level[m.id] || r.height.mean - m.height.mean) > 0 ? r : m))
  for (const r of rooms) {
    const p = r.place
    if (!p || p.kind === 'wreck' || p.kind === 'vault') continue
    if (r.id === vault.id && p.kind === 'settlement') continue
    if (p.kind === 'town') {
      if (r.id !== opening.townRoom) add(r.id, { kind: 'town', people: 'human' })
    } else if (p.kind === 'settlement') {
      if (p.people === 'caravan') add(r.id, { kind: 'town', people: 'human', caravan: true })
      else if (p.people === 'ruin') add(r.id, { kind: 'ruin', builders: true })
      else add(r.id, { kind: 'settlement', people: p.people })
    } else if (p.kind === 'labyrinth') add(r.id, { kind: 'labyrinth' })
    else throw new Error(`content: unknown graph place ${p.kind} in room ${r.id}`)
  }
  add(vault.id, { kind: 'vault' })
  placeSettlements(rooms, adj, pois, add, opening, corrupt, rr, shortfalls, cut)
  return vault.id
}

/** C17: each people has 2 or 3 settlements (seeded), in rooms of its biome holding no major point, never two of one people in the same or neighbouring rooms. Bare rooms first, then rooms corruption can never take (chokepoints, rooms beside the opening pair) so settlements do not starve its quota, then inland, then farthest in hops from the people's others. Under space pressure (no such room left) a people gets fewer; fewer than 2, even none (small islands), is a `settlements` shortfall. */
function placeSettlements(rooms, adj, pois, add, opening, corrupt, rr, shortfalls, cut) {
  const ring = [opening.wreckRoom, opening.townRoom]
  const uncorruptible = (r) => ring.includes(r.id) || cut.has(r.id) || adj[r.id].some((n) => ring.includes(n))
  Object.entries(PEOPLE_OF).forEach(([biome, people], k) => {
    const inBiome = rooms.filter((r) => r.biome === biome)
    const want = CONTENT.settlements[0] + Math.floor(rr(k, 0x5e7) * (CONTENT.settlements[1] - CONTENT.settlements[0] + 1))
    const homes = () => inBiome.filter((r) => pois[r.id].some((p) => p.kind === 'settlement' && p.people === people)).map((r) => r.id)
    for (let have = homes(); have.length < want; have = homes()) {
      const near = new Set(have.flatMap((id) => [id, ...adj[id]]))
      const hops = have.map((id) => hopsOf(adj, id))
      const apart = (r) => (hops.length ? Math.min(...hops.map((d) => d[r.id])) : 0)
      const cands = inBiome.filter((r) => !near.has(r.id) && !corrupt.has(r.id) && r.id !== opening.wreckRoom && !pois[r.id].some((p) => POI_SIZE[p.kind] === 'major'))
      if (!cands.length) break
      const home = cands.sort((a, b) => !!pois[a.id].length - !!pois[b.id].length || uncorruptible(b) - uncorruptible(a) || (a.coast > 0) - (b.coast > 0) || apart(b) - apart(a) || b.biomeShare - a.biomeShare || a.id - b.id)[0]
      add(home.id, { kind: 'settlement', people })
    }
    const have = homes().length
    if (have < CONTENT.settlements[0]) shortfalls.push({ rule: 'settlements', biome, people, want, have })
  })
}

/** Every cave mouth is a place; the cave with the highest mouth leads to the Rememberers. */
function placeCaves(graph, add, bands) {
  const { caves } = graph
  if (!caves.length) throw new Error('content: the graph has no caves for the Rememberers')
  const deepest = caves.reduce((m, c) => (Math.max(...c.mouths.map((r) => bands[r].hi)) > Math.max(...m.mouths.map((r) => bands[r].hi)) ? c : m))
  const door = deepest.mouths.reduce((m, r) => (bands[r].hi > bands[m].hi ? r : m))
  for (const c of caves) {
    c.mouths.forEach((room, mouth) => {
      const p = { kind: 'cave', cave: c.id, mouth, comesOut: c.mouths.filter((r) => r !== room) }
      if (c.id === deepest.id && room === door) p.rememberers = true
      add(room, p)
    })
  }
}

/** Hard rooms per biome: no major place, not wholly corrupted, not a chokepoint, deep and inland first; a room holding a hermit hut is taken only when the biome has no other (the swamp's coastal huts). */
function pickHard(graph, adj, ring, raw, cut, corrupt, vaultRoom, major, hermit, shortfalls) {
  const { rooms, start } = graph
  const fromStart = hopsOf(adj, start)
  const hard = new Set()
  for (const biome of BIOMES) {
    const inBiome = rooms.filter((r) => r.biome === biome)
    if (!inBiome.length) continue
    const want = Math.max(1, Math.round(CONTENT.hard.share * inBiome.length))
    const base = (r) => !ring.has(r.id) && !major(r.id) && !corrupt.has(r.id) && r.id !== vaultRoom
    const score = (r) => raw[r.id] + 0.3 * fromStart[r.id] - (r.coast > 0 ? 2 : 0) - (hermit(r.id) ? 100 : 0)
    const open = inBiome.filter((r) => base(r) && !cut.has(r.id)).sort((a, b) => score(b) - score(a) || a.id - b.id)
    const pool = open.length >= want ? open : [...open, ...inBiome.filter((r) => base(r) && cut.has(r.id)).sort((a, b) => score(b) - score(a) || a.id - b.id)]
    for (const r of pool.slice(0, want)) hard.add(r.id)
    if (pool.length < want) shortfalls.push({ rule: 'hard-rooms', biome, want, have: pool.length })
    if (open.length < want) shortfalls.push({ rule: 'hard-rooms-chokepoint', biome, want, have: open.length })
  }
  return hard
}

/** Each apex family lairs in a hard room of its biome, the least-loaded first. */
function assignApex(graph, hard, shortfalls) {
  const lairs = new Map()
  for (const { family, biomes } of APEX) {
    const homes = [...hard].filter((id) => biomes.includes(graph.rooms[id].biome)).sort((a, b) => (lairs.get(a)?.length ?? 0) - (lairs.get(b)?.length ?? 0) || a - b)
    if (!homes.length) { shortfalls.push({ rule: 'apex-lair', family, biomes }); continue }
    lairs.set(homes[0], [...(lairs.get(homes[0]) ?? []), family])
  }
  return lairs
}

/** Two hermit huts per biome, in two different inland rooms (no coast texel) that hold no town or ruin; a settlement room may host one. The one who speaks for the Rememberers sits 2-4 hops from their cave. Swamp and desert (C14) fall back to the coastal room with the least shore (`hermit-coastal`); any other biome short of inland rooms reports a `hermits` shortfall with its inland count. */
function placeHermits(graph, adj, pois, add, bands, ring, has, rr, shortfalls) {
  const { rooms } = graph
  const used = new Set()
  const ok = (r) => !ring.has(r.id) && !used.has(r.id) && !pois[r.id].some((p) => p.kind === 'town' || p.kind === 'ruin')
  const door = pois.findIndex((list) => list.some((p) => p.rememberers))
  const dist = hopsOf(adj, door)
  const speaker = rooms.filter((r) => ok(r) && r.coast === 0 && dist[r.id] >= 2 && dist[r.id] <= 4 && bands[r.id].hi <= bands[door].hi).sort((a, b) => dist[a.id] - dist[b.id] || a.id - b.id)[0]
  if (!speaker) throw new Error('content: no free inland room near the Rememberer cave for its hermit')
  add(speaker.id, { kind: 'hermitage', hermit: true, speaks: 'rememberers' })
  used.add(speaker.id)
  for (const biome of BIOMES) {
    const inBiome = rooms.filter((r) => r.biome === biome)
    const placed = () => inBiome.filter((r) => has(r.id, 'hermitage'))
    while (placed().length < CONTENT.hermitsPerBiome) {
      const inland = inBiome.filter((r) => ok(r) && r.coast === 0)
      // C14: only these biomes may fall back to the coastal room with the least shore (a hut glade far from the sea).
      const coastal = COAST_HERMITS.has(biome) ? inBiome.filter(ok).sort((a, b) => a.coast / a.texels - b.coast / b.texels || a.id - b.id).slice(0, 1) : []
      const pool = inland.length ? inland : coastal
      if (!pool.length) { shortfalls.push({ rule: 'hermits', biome, want: CONTENT.hermitsPerBiome, have: placed().length, inland: inBiome.filter((r) => r.coast === 0).length }); break }
      if (!inland.length) shortfalls.push({ rule: 'hermit-coastal', biome, room: pool[0].id })
      const have = placed().map((r) => hopsOf(adj, r.id))
      const apart = pool.filter((r) => have.every((d) => d[r.id] >= CONTENT.hermitApart))
      // A settlement room is never corrupted, so a hut there leaves a bare room free for corruption.
      const score = (r) => (r.place?.kind === 'vault' ? 1 : 0) + (has(r.id, 'settlement') ? 2 : 0) - pois[r.id].length * 0.6 + rr(r.id, 0x4e2)
      const pick = (apart.length ? apart : pool).reduce((m, r) => (score(r) > score(m) ? r : m))
      add(pick.id, { kind: 'hermitage', hermit: true })
      used.add(pick.id)
    }
  }
}

/** Minor points: loot and nests, a count per room; nests stay out of safe rooms. */
function planMinor(r, list, ring, safe, band, rr) {
  const M = CONTENT.minor
  const n = M.count[0] + Math.floor(rr(r.id, 0x31d) * (M.count[1] - M.count[0] + 1))
  const nests = safe || ring.has(r.id) ? 0 : Math.round(M.nestShare * n)
  for (let k = 0; k < n; k++) list.push({ size: 'minor', kind: k < nests ? 'nest' : 'loot' })
}

/** Blockers: creatures on a room's paths and glades, and the guards on nests, cave mouths and chests. Levels sit over the band top; the opening pair has none. */
function planBlockers(r, list, ring, safe, band, rr) {
  if (ring.has(r.id)) return []
  const B = CONTENT.blockers, out = []
  const guardLevel = (k) => band.hi + B.guardOver[0] + Math.floor(rr(r.id, 0x9a0 + k) * (B.guardOver[1] - B.guardOver[0] + 1))
  let k = 0
  if (!safe) {
    const n = B.path[0] + Math.floor(rr(r.id, 0x9b0) * (B.path[1] - B.path[0] + 1))
    for (let i = 0; i < n; i++, k++) { const level = band.hi + B.over; out.push({ kind: rr(r.id, 0x9c0 + i) < B.patrolShare ? 'patrol' : 'block', level, tier: guardTier(level) }) }
  }
  let chests = 0
  for (const p of list) {
    if (p.kind === 'loot' && chests++ < Math.round(CONTENT.minor.chestShare * list.filter((q) => q.kind === 'loot').length) && rr(r.id, 0x9d0 + k) < B.chestOdds) { const level = guardLevel(k++); out.push({ kind: 'chest', level, tier: guardTier(level) }) }
    else if (p.kind === 'nest' && rr(r.id, 0x9e0 + k) < B.nestOdds) { const level = guardLevel(k++); out.push({ kind: 'nest', level, tier: guardTier(level) }) }
    else if (p.kind === 'cave' && rr(r.id, 0x9f0 + k) < B.caveOdds) { const level = guardLevel(k++); out.push({ kind: 'cave', level, tier: guardTier(level) }) }
  }
  return out
}
