import { mulberry32 } from '../sim/mathx.js'
import { hash32 } from '../sim/score.js'

// What each v5 room holds (design/pocket/systems/room-content.md "Content plan"): places, level bands, guardians, the opening. Pure, three-free, deterministic per seed. Reads the room graph and returns a plan; the graph is never mutated.

export const CONTENT = {
  // Wild level range of each biome tier (danger.md "What turns up").
  tierBand: { 1: [1, 12], 2: [13, 24], 3: [25, 36], 4: [37, 48] },
  hopStep: 1.5, // levels per hop inside a tier, from the tier's entry rooms
  half: 2, // a room's band is its level +- this
  slack: 4, // across an open edge a room is at most this far over its neighbour
  ringLevel: 2, // the opening pair's wild ceiling
  guard: { minJump: 5, over: 2, formidableFrom: 25 },
  hermitEvery: 15,
}

const PEOPLE_OF = { forest: 'leafkin', canyon: 'windsworn', swamp: 'mirefolk', snow: 'bonewardens' }

export function planContent(graph, { seed = 1 } = {}) {
  const { rooms, edges, locks, start } = graph
  const rand = mulberry32(hash32(seed, 0xc07e))
  const adj = rooms.map(() => [])
  for (const e of edges) { adj[e.a].push(e.b); adj[e.b].push(e.a) }

  const opening = planOpening(graph, adj)
  const ring = new Set([opening.wreckRoom, opening.townRoom])
  const raw = rawLevels(graph, adj, opening)
  const { guards, level } = planGuards(graph, raw, ring)

  const bands = rooms.map((r) => (ring.has(r.id) ? { lo: 1, hi: CONTENT.ringLevel } : { lo: Math.max(1, level[r.id] - CONTENT.half), hi: level[r.id] + CONTENT.half }))
  const guardians = guardLevels(graph, bands, guards)
  const outLocks = [...locks, ...guardians.map((g, i) => ({ id: locks.length + i, edge: g.edge, kind: 'guardian', guardian: g.id, what: `a level ${g.level} ${g.tier} creature stands guard`, key: null, order: null }))]

  const places = rooms.map(() => [])
  placeOpening(places, opening)
  placeGraphPlaces(graph, places, level, opening)
  placeCavePlaces(graph, places, bands)
  placeHermitages(graph, adj, places, bands, ring, opening, rand)

  const out = rooms.map((r) => {
    const shore = r.coast > 0 ? (r.id === start || r.flatness > 0.5 ? 'beach' : 'rocky') : null
    return {
      id: r.id, biome: r.biome, tier: r.tier, sphere: r.sphere, level: bands[r.id], coast: r.coast > 0, shore,
      safe: places[r.id].some((p) => p.kind === 'town' || p.kind === 'settlement'), places: places[r.id],
    }
  })
  return { opening, rooms: out, guardians, locks: outLocks }
}

/** The wreck room and the town one hop away over a plain two-way path edge. */
function planOpening(graph, adj) {
  const { rooms, edges, start } = graph
  const cands = edges.filter((e) => (e.a === start || e.b === start) && e.kind === 'path' && !e.oneWay && e.lock === null)
  if (!cands.length) throw new Error(`content: the wreck room ${start} has no clean path edge for the first town`)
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

/** Plays the island in order: locks open as their key rooms are reached, and the weakest wanted guardian next to reached ground falls next. A guardian wants the level its far side starts at, but never more than 3 over the best wild level on ground reached without passing it, and always 2-3 over its own room's top. */
function guardLevels(graph, bands, guards) {
  const { rooms, edges, locks, start } = graph
  const want = (g) => Math.max(bands[g.near].hi + CONTENT.guard.over, bands[g.beyond].lo)
  const byEdge = new Map(guards.map((g) => [g.edge, { ...g, level: null }]))
  const reach = new Set([start])
  const flood = () => {
    for (let changed = true; changed; ) {
      changed = false
      for (const e of edges) {
        if (e.lock !== null && !reach.has(locks[e.lock].key)) continue
        const g = byEdge.get(e.id)
        if (g && g.level === null) continue
        if (reach.has(e.a) && !reach.has(e.b)) { reach.add(e.b); changed = true } else if (reach.has(e.b) && !reach.has(e.a) && !e.oneWay) { reach.add(e.a); changed = true }
      }
    }
  }
  flood()
  for (;;) {
    // A door reached from its far side first (the near room lies behind it) holds nothing.
    for (const g of byEdge.values()) if (g.level === null && reach.has(g.beyond) && !reach.has(g.near)) byEdge.delete(g.edge)
    const open = [...byEdge.values()].filter((g) => g.level === null && reach.has(g.near))
    if (!open.length) break
    const g = open.reduce((m, c) => (want(c) < want(m) || (want(c) === want(m) && c.edge < m.edge) ? c : m))
    const top = Math.max(...[...reach].map((id) => bands[id].hi))
    g.level = Math.max(bands[g.near].hi + CONTENT.guard.over, Math.min(want(g), top + 3))
    flood()
  }
  if (reach.size !== rooms.length) throw new Error(`content: locks and guardians leave ${rooms.length - reach.size} rooms unreachable`)
  return [...byEdge.values()].sort((a, b) => a.edge - b.edge).map((g, id) => ({ id, edge: g.edge, room: g.near, beyond: g.beyond, level: g.level, tier: g.level >= CONTENT.guard.formidableFrom ? 'formidable' : 'seasoned', biome: rooms[g.near].biome }))
}

/** A guardian at every unlocked, two-way door that climbs into a higher biome tier by at least `minJump` levels, outside the opening pair. Every such door is held, so no unguarded route skips the climb. */
function planGuards(graph, raw, ring) {
  const { rooms, edges } = graph
  const guards = []
  for (const e of edges) {
    if (e.lock !== null || e.oneWay || ring.has(e.a) || ring.has(e.b)) continue
    const [near, beyond] = raw[e.a] <= raw[e.b] ? [e.a, e.b] : [e.b, e.a]
    if (rooms[beyond].tier <= rooms[near].tier || raw[beyond] - raw[near] < CONTENT.guard.minJump) continue
    guards.push({ edge: e.id, near, beyond })
  }
  const level = relaxLevels(graph, raw, new Set(guards.map((g) => g.edge)))
  return { guards, level }
}

function placeOpening(places, { wreckRoom, townRoom }) {
  places[wreckRoom].push({ kind: 'wreck' }, { kind: 'survivor' }, { kind: 'hut' })
  places[townRoom].push({ kind: 'town', first: true, people: 'human' })
}

/** Graph places kept where graph.js put them; the vault moves to the highest snow room, and the room it left becomes a hermitage (a hermit's map can be a lock's item key there). */
function placeGraphPlaces(graph, places, level, opening) {
  const { rooms } = graph
  const snow = rooms.filter((r) => r.biome === 'snow')
  if (!snow.length) throw new Error('content: no snow room for the vault')
  const taken = (r) => rooms[r.id].place !== null && rooms[r.id].place.kind !== 'vault'
  const vault = snow.reduce((m, r) => {
    const better = level[r.id] - level[m.id] || (taken(m) ? 1 : 0) - (taken(r) ? 1 : 0) || r.height.mean - m.height.mean
    return better > 0 ? r : m
  })
  for (const r of rooms) {
    const p = r.place
    if (!p || p.kind === 'wreck') continue
    if (p.kind === 'vault') {
      if (r.id !== vault.id) places[r.id].push({ kind: 'hermitage', hermit: true })
    } else if (p.kind === 'town') {
      if (r.id !== opening.townRoom) places[r.id].push({ kind: 'town', people: 'human' })
    } else if (p.kind === 'settlement') {
      if (p.people === 'caravan') places[r.id].push({ kind: 'town', people: 'human', caravan: true })
      else if (p.people === 'ruin') places[r.id].push({ kind: 'ruin', builders: true })
      else places[r.id].push({ kind: 'settlement', people: p.people })
    } else if (p.kind === 'labyrinth') places[r.id].push({ kind: 'labyrinth' })
    else throw new Error(`content: unknown graph place ${p.kind} in room ${r.id}`)
  }
  places[vault.id].push({ kind: 'vault' })
  // graph.js skips a people when no free inland room of its biome sits two hops clear of other places.
  for (const [biome, people] of Object.entries(PEOPLE_OF)) {
    if (places.some((list) => list.some((p) => p.kind === 'settlement' && p.people === people))) continue
    const home = rooms.filter((r) => r.biome === biome && !places[r.id].length && r.id !== opening.wreckRoom).sort((a, b) => (a.coast > 0) - (b.coast > 0) || b.biomeShare - a.biomeShare || a.id - b.id)[0]
    if (!home) throw new Error(`content: no free ${biome} room for the ${people} settlement`)
    places[home.id].push({ kind: 'settlement', people })
  }
}

/** Every cave mouth is a place; the cave with the highest mouth leads to the Rememberers. */
function placeCavePlaces(graph, places, bands) {
  const { caves } = graph
  if (!caves.length) throw new Error('content: the graph has no caves for the Rememberers')
  const deepest = caves.reduce((m, c) => (Math.max(...c.mouths.map((r) => bands[r].hi)) > Math.max(...m.mouths.map((r) => bands[r].hi)) ? c : m))
  const door = deepest.mouths.reduce((m, r) => (bands[r].hi > bands[m].hi ? r : m))
  for (const c of caves) {
    c.mouths.forEach((room, mouth) => {
      const p = { kind: 'cave', cave: c.id, mouth, comesOut: c.mouths.filter((r) => r !== room) }
      if (c.id === deepest.id && room === door) p.rememberers = true
      places[room].push(p)
    })
  }
}

/** Hermitages spread over free rooms; the hermit who lived among the Rememberers sits a few hops from their cave. */
function placeHermitages(graph, adj, places, bands, ring, opening, rand) {
  const { rooms } = graph
  const want = Math.round(rooms.length / CONTENT.hermitEvery)
  const free = (r) => !ring.has(r.id) && !places[r.id].some((p) => p.kind !== 'cave') && !adj[r.id].includes(opening.townRoom)
  const door = places.findIndex((list) => list.some((p) => p.rememberers))
  const dist = hopsOf(adj, door)
  const near = rooms.filter((r) => free(r) && dist[r.id] >= 2 && dist[r.id] <= 4 && bands[r.id].hi <= bands[door].hi).sort((a, b) => dist[a.id] - dist[b.id] || a.id - b.id)
  if (!near.length) throw new Error('content: no free room near the Rememberer cave for its hermit')
  places[near[0].id].push({ kind: 'hermitage', hermit: true, speaks: 'rememberers' })
  const placed = () => rooms.filter((r) => places[r.id].some((p) => p.kind === 'hermitage'))
  for (let n = placed().length; n < want; n++) {
    const have = placed().map((r) => hopsOf(adj, r.id))
    const pool = rooms.filter((r) => free(r) && have.every((d) => d[r.id] >= 3))
    if (!pool.length) break
    const pick = pool.map((r) => [r.overgrowth + rand(), r]).sort((a, b) => b[0] - a[0] || a[1].id - b[1].id)[0][1]
    places[pick.id].push({ kind: 'hermitage', hermit: true })
  }
}
