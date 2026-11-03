import { mulberry32 } from '../sim/mathx.js'
import { hash32 } from '../sim/score.js'
import { HABITATS } from '../pocket/habitat.js'

// What each v5 room holds (design/pocket/systems/room-content.md "Content plan"): points of interest, level bands, guardians, blockers, the opening. Pure, three-free, deterministic per seed. Reads the room graph and returns a plan; the graph is never mutated. Every quota is a share of the room count and every rule reads graph relations, never a room id, so rerolls and room-count changes keep it whole (00-requirements.md "Built to survive re-rolls").

export const CONTENT = {
  // Wild level range of each biome tier (danger.md "What turns up").
  tierBand: { 1: [1, 12], 2: [13, 24], 3: [25, 36], 4: [37, 48] },
  hopStep: 1.5, // levels per hop inside a tier, from the tier's entry rooms
  half: 2, // a room's band is its level +- this
  slack: 4, // across an open edge a room is at most this far over its neighbour
  ringLevel: 2, // the opening pair's wild ceiling
  // A guardian stands `over` levels over the higher band top of the two rooms it joins: 2, plus 1 per `overJump` levels the far side climbs, up to 4. A corrupted one is always +4. `visibleJump`: a far side starting this far over the near top gets a guardian seen from afar. `formidableFrom`: levels from here are the formidable tier.
  guard: { overMin: 2, overMax: 4, overJump: 6, corruptOver: 4, visibleJump: 8, formidableFrom: 25 },
  poi: { min: 2, max: 3, mediumMax: 3 }, // major plus medium per room: wanted range (the cap binds optional kinds only), and mediums alone
  hermitsPerBiome: 2, hermitApart: 2, // hops between a biome's two hermit huts
  corrupt: { share: 0.07, zoneShare: 0.4, glades: [1, 3] }, // wholly corrupted rooms as a share of rooms; zone-bearing rooms as a share of each biome's rooms
  hard: { share: 0.15 }, // rooms per biome where formidable and apex creatures spawn (at least 1)
  homestead: { townOdds: 0.5, wildShare: 0.07 },
  trainerShare: 0.12,
  shipwreckOdds: 0.4, // per beach room
  dockCounts: [[0.3, 0], [0.7, 1], [1, 2]], // cumulative odds of 0, 1, 2 docks in a coastal room: mean 1
  minor: { count: [4, 6], nestShare: 0.4, chestShare: 0.4 },
  blockers: { path: [1, 2], patrolShare: 0.5, over: 1, nestOdds: 0.7, caveOdds: 0.75, chestOdds: 0.6, guardOver: [2, 4] },
}

const PEOPLE_OF = { forest: 'leafkin', canyon: 'windsworn', swamp: 'mirefolk', snow: 'bonewardens' }
const BIOMES = ['forest', 'swamp', 'canyon', 'jungle', 'desert', 'snow']

// Size of each point of interest. `fort` is reserved: no plan places it.
export const POI_SIZE = {
  town: 'major', settlement: 'major', ruin: 'major',
  vault: 'medium', wreck: 'medium', hut: 'medium', hermitage: 'medium', homestead: 'medium', cave: 'medium', labyrinth: 'medium', corruption: 'medium', trainer: 'medium', shipwreck: 'medium', dock: 'medium', fort: 'medium',
  loot: 'minor', nest: 'minor', survivor: 'none',
}
// The kinds src/v5/places.js sites; the rest are planned counts only.
const SITED = new Set(['wreck', 'survivor', 'hut', 'town', 'settlement', 'ruin', 'vault', 'labyrinth', 'cave', 'hermitage'])
const APEX = Object.entries(HABITATS).filter(([, H]) => Object.values(H.forms).includes('A') && !H.ground.every((g) => ['stream', 'still', 'cave', 'depths'].includes(g))).map(([family, H]) => ({ family, biomes: H.biomes })).sort((a, b) => (a.family < b.family ? -1 : 1))

export function planContent(graph, { seed = 1 } = {}) {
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
  const corrupt = pickCorrupt(graph, adj, ring, raw, cut, rr, shortfalls)
  const { guards, level } = planGuards(graph, raw, ring, corrupt)

  const bands = rooms.map((r) => (ring.has(r.id) ? { lo: 1, hi: CONTENT.ringLevel } : { lo: Math.max(1, level[r.id] - CONTENT.half), hi: level[r.id] + CONTENT.half }))
  const guardians = guardRecords(graph, bands, guards)
  const outLocks = [...locks, ...guardians.map((g, i) => ({ id: locks.length + i, edge: g.edge, kind: 'guardian', guardian: g.id, what: `a level ${g.level} ${g.tier} creature stands guard`, key: null, order: null }))]
  checkReach(graph, guardians)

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
  const glades = (id) => CONTENT.corrupt.glades[0] + Math.floor(rr(id, 0x61a) * (CONTENT.corrupt.glades[1] - CONTENT.corrupt.glades[0] + 1))

  // Opening: the wreck room holds wreck, survivor, hut and a corruption zone; the first town is a room away.
  add(opening.wreckRoom, { kind: 'wreck' }); add(opening.wreckRoom, { kind: 'survivor' }); add(opening.wreckRoom, { kind: 'hut' })
  add(opening.wreckRoom, { kind: 'corruption', glades: glades(opening.wreckRoom) })
  add(opening.townRoom, { kind: 'town', first: true, people: 'human' })

  const vaultRoom = placeGraphPlaces(graph, pois, add, level, opening, corrupt)
  placeCaves(graph, add, bands)
  for (const id of corrupt) add(id, { kind: 'corruption', whole: true, glades: 0 })

  const hard = pickHard(graph, adj, ring, raw, cut, corrupt, vaultRoom, major, shortfalls)
  const apex = assignApex(graph, hard, shortfalls)
  placeHermits(graph, adj, pois, add, bands, ring, corrupt, hard, major, has, rr, shortfalls)

  const zoneOk = (id) => !ring.has(id) && !safeRoom(id) && !corrupt.has(id) && !has(id, 'corruption') && canAdd(id)
  for (const biome of BIOMES) {
    const inBiome = rooms.filter((r) => r.biome === biome)
    const want = Math.max(1, Math.round(CONTENT.corrupt.zoneShare * inBiome.length)) - inBiome.filter((r) => has(r.id, 'corruption')).length
    const pool = inBiome.filter((r) => zoneOk(r.id)).sort((a, b) => rr(b.id, 0x20e) - rr(a.id, 0x20e) || a.id - b.id)
    for (const r of pool.slice(0, Math.max(0, want))) add(r.id, { kind: 'corruption', glades: glades(r.id) })
    if (pool.length < want) shortfalls.push({ rule: 'zones', biome, want, have: pool.length })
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
    const n = CONTENT.dockCounts.findIndex(([cum]) => u < cum)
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

/** Rooms that are corrupted throughout: bare of graph places, not a chokepoint, not next to the opening pair or each other, spread over biomes, deeper rooms first. */
function pickCorrupt(graph, adj, ring, raw, cut, rr, shortfalls) {
  const { rooms } = graph
  const want = Math.round(CONTENT.corrupt.share * rooms.length)
  const snowTop = Math.max(...rooms.filter((r) => r.biome === 'snow').map((r) => raw[r.id]))
  const eligible = (r) => !ring.has(r.id) && r.place === null && !cut.has(r.id) && !adj[r.id].some((n) => ring.has(n)) && !(r.biome === 'snow' && raw[r.id] >= snowTop)
  const picked = new Set()
  const perBiome = Object.fromEntries(BIOMES.map((b) => [b, 0]))
  while (picked.size < want) {
    const pool = rooms.filter((r) => eligible(r) && !picked.has(r.id) && !adj[r.id].some((n) => picked.has(n)))
    if (!pool.length) { shortfalls.push({ rule: 'corrupt-rooms', want, have: picked.size }); break }
    const fewest = Math.min(...[...new Set(pool.map((r) => r.biome))].map((b) => perBiome[b]))
    const best = pool.filter((r) => perBiome[r.biome] === fewest).reduce((m, r) => (raw[r.id] + 4 * rr(r.id, 0xc0a) > raw[m.id] + 4 * rr(m.id, 0xc0a) ? r : m))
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
function planGuards(graph, raw, ring, corrupt) {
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
  const level = relaxLevels(graph, raw, new Set(guards.map((g) => g.edge)))
  return { guards, level }
}

function guardRecords(graph, bands, guards) {
  const G = CONTENT.guard
  return guards.map((g, id) => {
    const near = bands[g.near], beyond = bands[g.beyond]
    const over = g.corrupt ? G.corruptOver : Math.min(G.overMax, G.overMin + Math.floor(Math.max(0, beyond.hi - near.hi) / G.overJump))
    const level = Math.max(near.hi, beyond.hi) + over
    return { id, edge: g.edge, room: g.near, beyond: g.beyond, level, tier: level >= G.formidableFrom ? 'formidable' : 'seasoned', biome: graph.rooms[g.near].biome, corrupt: g.corrupt, visible: beyond.lo - near.hi >= G.visibleJump }
  })
}

/** Every room must open: locks by their key rooms, guardians by being beaten. */
function checkReach(graph, guardians) {
  const { rooms, edges, locks, start } = graph
  const reach = new Set([start])
  for (let changed = true; changed; ) {
    changed = false
    for (const e of edges) {
      if (e.lock !== null && !reach.has(locks[e.lock].key)) continue
      if (reach.has(e.a) && !reach.has(e.b)) { reach.add(e.b); changed = true } else if (reach.has(e.b) && !reach.has(e.a) && !e.oneWay) { reach.add(e.a); changed = true }
    }
  }
  if (reach.size !== rooms.length) throw new Error(`content: locks and guardians leave ${rooms.length - reach.size} of ${rooms.length} rooms unreachable (${guardians.length} guardians)`)
}

/** Graph places kept where graph.js put them; the vault moves to the highest-level snow room outside corruption. Returns the vault's room. */
function placeGraphPlaces(graph, pois, add, level, opening, corrupt) {
  const { rooms } = graph
  const snow = rooms.filter((r) => r.biome === 'snow' && !corrupt.has(r.id))
  if (!snow.length) throw new Error('content: no snow room for the vault')
  const taken = (r) => r.place !== null && r.place.kind !== 'vault'
  const vault = snow.reduce((m, r) => {
    const better = level[r.id] - level[m.id] || (taken(m) ? 1 : 0) - (taken(r) ? 1 : 0) || r.height.mean - m.height.mean
    return better > 0 ? r : m
  })
  for (const r of rooms) {
    const p = r.place
    if (!p || p.kind === 'wreck' || p.kind === 'vault') continue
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
  // graph.js skips a people when no free inland room of its biome sits two hops clear of other places.
  for (const [biome, people] of Object.entries(PEOPLE_OF)) {
    if (pois.some((list) => list.some((p) => p.kind === 'settlement' && p.people === people))) continue
    const home = rooms.filter((r) => r.biome === biome && !pois[r.id].length && !corrupt.has(r.id) && r.id !== opening.wreckRoom).sort((a, b) => (a.coast > 0) - (b.coast > 0) || b.biomeShare - a.biomeShare || a.id - b.id)[0]
    if (!home) throw new Error(`content: no free ${biome} room for the ${people} settlement`)
    add(home.id, { kind: 'settlement', people })
  }
  return vault.id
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

/** Hard rooms per biome: no major place, not wholly corrupted, not a chokepoint, deep and inland first. */
function pickHard(graph, adj, ring, raw, cut, corrupt, vaultRoom, major, shortfalls) {
  const { rooms, start } = graph
  const fromStart = hopsOf(adj, start)
  const hard = new Set()
  for (const biome of BIOMES) {
    const inBiome = rooms.filter((r) => r.biome === biome)
    if (!inBiome.length) continue
    const want = Math.max(1, Math.round(CONTENT.hard.share * inBiome.length))
    const base = (r) => !ring.has(r.id) && !major(r.id) && !corrupt.has(r.id) && r.id !== vaultRoom
    const score = (r) => raw[r.id] + 0.3 * fromStart[r.id] - (r.coast > 0 ? 2 : 0)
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

/** Two hermit huts per biome (the graph's own vault room, a "hermit's map" key giver, is preferred), in two inland rooms with no major place, apart from each other. The one who speaks for the Rememberers sits 2-4 hops from their cave. A biome short of inland rooms uses its least coastal ones. */
function placeHermits(graph, adj, pois, add, bands, ring, corrupt, hard, major, has, rr, shortfalls) {
  const { rooms } = graph
  const used = new Set()
  const coastShare = (r) => r.coast / r.texels
  const ok = (r) => !ring.has(r.id) && !major(r.id) && !corrupt.has(r.id) && !used.has(r.id)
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
      const have = placed().map((r) => hopsOf(adj, r.id))
      const pool = inBiome.filter(ok)
      if (!pool.length) { shortfalls.push({ rule: 'hermits', biome, want: CONTENT.hermitsPerBiome, have: placed().length }); break }
      const inland = pool.filter((r) => r.coast === 0)
      const field = inland.length ? inland : [...pool].sort((a, b) => coastShare(a) - coastShare(b) || a.id - b.id).slice(0, 3)
      if (!inland.length) shortfalls.push({ rule: 'hermit-inland', biome, room: field[0].id, coastShare: +coastShare(field[0]).toFixed(3) })
      const apart = field.filter((r) => have.every((d) => d[r.id] >= CONTENT.hermitApart))
      const score = (r) => (r.place?.kind === 'vault' ? 1 : 0) + (hard.has(r.id) ? -2 : 0) - pois[r.id].length * 0.6 + rr(r.id, 0x4e2)
      const pick = (apart.length ? apart : field).reduce((m, r) => (score(r) > score(m) ? r : m))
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
  const tier = (level) => (level >= CONTENT.guard.formidableFrom ? 'formidable' : 'seasoned')
  const guardLevel = (k) => band.hi + B.guardOver[0] + Math.floor(rr(r.id, 0x9a0 + k) * (B.guardOver[1] - B.guardOver[0] + 1))
  let k = 0
  if (!safe) {
    const n = B.path[0] + Math.floor(rr(r.id, 0x9b0) * (B.path[1] - B.path[0] + 1))
    for (let i = 0; i < n; i++, k++) { const level = band.hi + B.over; out.push({ kind: rr(r.id, 0x9c0 + i) < B.patrolShare ? 'patrol' : 'block', level, tier: tier(level) }) }
  }
  let chests = 0
  for (const p of list) {
    if (p.kind === 'loot' && chests++ < Math.round(CONTENT.minor.chestShare * list.filter((q) => q.kind === 'loot').length) && rr(r.id, 0x9d0 + k) < B.chestOdds) { const level = guardLevel(k++); out.push({ kind: 'chest', level, tier: tier(level) }) }
    else if (p.kind === 'nest' && rr(r.id, 0x9e0 + k) < B.nestOdds) { const level = guardLevel(k++); out.push({ kind: 'nest', level, tier: tier(level) }) }
    else if (p.kind === 'cave' && rr(r.id, 0x9f0 + k) < B.caveOdds) { const level = guardLevel(k++); out.push({ kind: 'cave', level, tier: tier(level) }) }
  }
  return out
}
