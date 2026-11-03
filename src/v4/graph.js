import { clamp01, mulberry32 } from '../sim/mathx.js'
import { hash32 } from '../sim/score.js'
import { Noise } from '../sim/noise.js'
import { BIOMES } from '../pocket/biomes.js'

// The room graph (bible §8): rooms are geodesic Voronoi cells of the macro map's land, joined by typed exits, with places, locks and keys, spheres and levels. Deterministic per seed. Three-free.

export const GRAPH = {
  rooms: 90,
  // Lloyd's density per biome: denser means smaller rooms. The noise spreads sizes within a biome.
  density: { snow: 0.9, forest: 1, jungle: 1.5, swamp: 0.55, canyon: 1.7, desert: 0.35 },
  sizeNoise: 0.7, sizeScale: 1600, lloyd: 3,
  // Geodesic distance: metres added per metre climbed, and per river texel entered, so borders settle on ridges and rivers.
  climb: 2.5, riverCost: 60,
  minBorder: 2, // shared texel pairs before two rooms may join
  loopOdds: 0.15, loopMinHops: 3, dropOdds: 0.25, dropStep: 16, maxDegree: 5,
  lockRate: 1 / 9, lockGatedMin: 3,
  ahead: 4, hopStep: 1.5, tierStep: 2,
}

export const TIER = { forest: 1, swamp: 2, canyon: 2, jungle: 3, desert: 3, snow: 4 }
// [mean, spread] of a room's overgrowth: 0 bare ground .. 1 dense dark wood.
export const OVERGROWTH = { forest: [0.6, 0.35], jungle: [0.8, 0.2], swamp: [0.5, 0.3], snow: [0.3, 0.25], canyon: [0.15, 0.15], desert: [0.05, 0.08] }
export const PEOPLE = { forest: 'leafkin', canyon: 'windsworn', swamp: 'mirefolk', snow: 'bonewardens', desert: 'caravan', jungle: 'ruin' }
// The elements each biome's creatures lean to (bible §2), so an ability key is tamed where it lives.
const BIOME_ELEMENTS = { forest: ['Flora', 'Sinew', 'Wind', 'Water'], swamp: ['Flora', 'Water', 'Venom', 'Gloom'], jungle: ['Flora', 'Venom', 'Water', 'Sinew'], desert: ['Fire', 'Venom', 'Stone'], canyon: ['Stone', 'Wind', 'Fire'], snow: ['Frost', 'Wind', 'Stone', 'Sinew'] }
const OBSTACLE = { Stone: 'a rockfall to break', Frost: 'rapids to freeze', Wind: 'a gap to glide', Fire: 'a thorn wall to burn', Water: 'a flooded passage to swim', Gloom: 'a lightless grove to see through', Sinew: 'a boulder to shove', Venom: 'a stinging hive to quiet', Flora: 'a vine wall to part' }
const ITEMS = [
  { what: 'rope ladder', for: ['climb'], giver: 'town' },
  { what: "ferryman's token", for: ['bridge'], giver: 'town' },
  { what: 'bridge timbers, from a carpenter quest', for: ['bridge'], giver: 'town' },
  { what: 'lantern and oil', for: ['path', 'pass'], giver: 'town' },
  { what: "a hermit's map of the old trail", for: ['path', 'pass', 'climb'], giver: 'any' },
  { what: 'a waystone song', for: ['path', 'pass'], giver: 'settlement' },
  { what: 'a guide hired at the inn', for: ['path', 'pass', 'climb', 'bridge'], giver: 'town' },
]

// minExits: a room with fewer exits takes any spare border as a loop, past the odds and the hop minimum.
export function planGraph(macro, { seed = 1, rooms = GRAPH.rooms, minExits = 0, shares = null } = {}) {
  const rand = mulberry32(hash32(seed, 0x40a7))
  const noise = new Noise(hash32(seed, 0x51e5))
  const { n, cell } = macro
  const landKs = []
  for (let k = 0; k < n * n; k++) if (macro.land[k]) landKs.push(k)
  const biomeId = (k) => BIOMES[macro.biome[k]].id
  const rho = new Float32Array(n * n)
  for (const k of landKs) rho[k] = GRAPH.density[biomeId(k)] * Math.exp(GRAPH.sizeNoise * noise.fbm(macro.x(k % n) / GRAPH.sizeScale, macro.z((k / n) | 0) / GRAPH.sizeScale, 3))

  let sites = seedSites(landKs, rho, rooms, rand, n, cell)
  let label
  for (let it = 0; it <= GRAPH.lloyd; it++) {
    label = assign(macro, sites)
    if (it < GRAPH.lloyd) sites = relax(macro, label, sites, rho)
  }

  const roomsOut = describeRooms(macro, label, sites, rand, noise)
  const borders = sharedBorders(macro, label)
  if (shares) rebalance(roomsOut, borders, shares)
  const edges = chooseEdges(roomsOut, borders, rand, minExits)
  for (const e of edges) { roomsOut[e.a].exits.push(e.id); roomsOut[e.b].exits.push(e.id) }
  const start = pickStart(roomsOut)
  const hops = hopsFrom(roomsOut, edges, start)
  placePlaces(roomsOut, edges, start, hops, macro, rand)
  const caves = placeCaves(roomsOut, edges, hops, rand)
  const locks = placeLocks(roomsOut, edges, start, rand)
  assignLevels(roomsOut, edges, start, locks)
  return { seed, n, cell, origin: macro.origin, label, start, rooms: roomsOut, edges, locks, caves }
}

function seedSites(landKs, rho, count, rand, n, cell) {
  let total = 0
  const cum = new Float64Array(landKs.length)
  for (let p = 0; p < landKs.length; p++) cum[p] = total += rho[landKs[p]]
  const minGap = 0.5 * Math.sqrt(landKs.length / count)
  const sites = []
  for (let tries = 0; sites.length < count && tries < count * 200; tries++) {
    const r = rand() * total
    let lo = 0, hi = cum.length - 1
    while (lo < hi) { const mid = (lo + hi) >> 1; if (cum[mid] < r) lo = mid + 1; else hi = mid }
    const k = landKs[lo]
    const i = k % n, j = (k / n) | 0
    if (sites.every((s) => Math.hypot((s % n) - i, ((s / n) | 0) - j) >= minGap)) sites.push(k)
  }
  if (sites.length < count) throw new Error(`graph: placed ${sites.length} of ${count} sites`)
  return sites
}

const NEIGHBOURS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]]

/** Multi-source Dijkstra over the land: each texel goes to the site nearest by walking, climbing and river crossings costing extra. Every cell is connected by construction. */
function assign(macro, sites) {
  const { n, cell, land, height, river } = macro
  const dist = new Float64Array(n * n).fill(Infinity)
  const label = new Int32Array(n * n).fill(-1)
  const heap = new Heap()
  sites.forEach((k, s) => { dist[k] = 0; label[k] = s; heap.push(0, k) })
  while (heap.size) {
    const [d, k] = heap.pop()
    if (d > dist[k]) continue
    const i = k % n, j = (k / n) | 0
    for (const [di, dj, len] of NEIGHBOURS) {
      const a = i + di, b = j + dj
      if (a < 0 || b < 0 || a >= n || b >= n) continue
      const q = b * n + a
      if (!land[q]) continue
      const nd = d + len * cell + GRAPH.climb * Math.abs(height[q] - height[k]) + (river[q] && !river[k] ? GRAPH.riverCost : 0)
      if (nd < dist[q]) { dist[q] = nd; label[q] = label[k]; heap.push(nd, q) }
    }
  }
  return label
}

function relax(macro, label, sites, rho) {
  const { n } = macro
  const sx = new Float64Array(sites.length), sz = new Float64Array(sites.length), sw = new Float64Array(sites.length)
  for (let k = 0; k < n * n; k++) {
    const s = label[k]
    if (s < 0) continue
    sx[s] += (k % n) * rho[k]; sz[s] += ((k / n) | 0) * rho[k]; sw[s] += rho[k]
  }
  // The weighted centroid can fall outside a bent cell; the cell's own texel nearest it is the new site.
  const best = sites.map(() => [Infinity, -1])
  for (let k = 0; k < n * n; k++) {
    const s = label[k]
    if (s < 0) continue
    const d = Math.hypot((k % n) - sx[s] / sw[s], ((k / n) | 0) - sz[s] / sw[s])
    if (d < best[s][0]) best[s] = [d, k]
  }
  return best.map(([, k], s) => (k < 0 ? sites[s] : k))
}

function describeRooms(macro, label, sites, rand, noise) {
  const { n, cell } = macro
  const rooms = sites.map((k, id) => ({
    id, site: [macro.x(k % n), macro.z((k / n) | 0)], texels: 0, area: 0, centroid: [0, 0],
    height: { mean: 0, min: Infinity, max: -Infinity }, relief: 0, coast: 0, river: 0,
    votes: new Array(BIOMES.length).fill(0), exits: [], keys: [], place: null,
  }))
  const sq = new Float64Array(sites.length)
  for (let k = 0; k < n * n; k++) {
    const s = label[k]
    if (s < 0) continue
    const r = rooms[s], h = macro.height[k], i = k % n, j = (k / n) | 0
    r.texels++; r.centroid[0] += macro.x(i); r.centroid[1] += macro.z(j)
    r.height.mean += h; sq[s] += h * h
    r.height.min = Math.min(r.height.min, h); r.height.max = Math.max(r.height.max, h)
    r.votes[macro.biome[k]]++
    if (macro.river[k]) r.river++
    if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([di, dj]) => !macro.land[(j + dj) * n + i + di])) r.coast++
  }
  for (const r of rooms) {
    if (!r.texels) throw new Error(`graph: room ${r.id} has no ground`)
    r.area = r.texels * cell * cell
    r.centroid = r.centroid.map((v) => v / r.texels)
    r.height.mean /= r.texels
    r.relief = Math.sqrt(Math.max(0, sq[r.id] / r.texels - r.height.mean ** 2))
    const top = r.votes.indexOf(Math.max(...r.votes))
    r.biome = BIOMES[top].id
    r.biomeShare = r.votes[top] / r.texels
    delete r.votes
    r.tier = TIER[r.biome]
    const [mean, spread] = OVERGROWTH[r.biome]
    r.overgrowth = clamp01(mean + spread * (2 * rand() - 1))
    r.flatness = clamp01(1 - r.relief / 45)
    r.seed = hash32(r.id, 0x7007, Math.round(r.site[0]), Math.round(r.site[1]))
  }
  return rooms
}

/** Grows each biome in `shares` ({ biome: [share of land, from biomes] }) to that share of land by converting neighbouring rooms of the `from` biomes, highest first for snow and lowest first otherwise, so the macro's own biomes stay as baked. */
function rebalance(rooms, borders, shares) {
  const land = rooms.reduce((a, r) => a + r.area, 0)
  for (const [biome, [share, from]] of Object.entries(shares)) {
    const near = (r) => borders.some((b) => (b.a === r.id || b.b === r.id) && rooms[b.a === r.id ? b.b : b.a].biome === biome)
    for (let got = rooms.reduce((a, r) => a + (r.biome === biome ? r.area : 0), 0); got < share * land; ) {
      const cands = rooms.filter((r) => from.includes(r.biome) && near(r)).sort((a, b) => (biome === 'snow' ? b.height.mean - a.height.mean : a.height.mean - b.height.mean))
      if (!cands.length) break
      const r = cands[0], [mean, spread] = OVERGROWTH[biome]
      r.biome = biome; r.tier = TIER[biome]; r.overgrowth = clamp01(mean + spread * (2 * ((hash32(r.seed, 0xb10e) >>> 0) / 4294967296) - 1))
      got += r.area
    }
  }
}

/** Every pair of rooms that touch, with the texel pairs along their border. */
function sharedBorders(macro, label) {
  const { n } = macro
  const map = new Map()
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i, a = label[k]
      if (a < 0) continue
      for (const [di, dj] of [[1, 0], [0, 1]]) {
        if (i + di >= n || j + dj >= n) continue
        const q = (j + dj) * n + i + di, b = label[q]
        if (b < 0 || b === a) continue
        const key = a < b ? `${a},${b}` : `${b},${a}`
        if (!map.has(key)) map.set(key, { a: Math.min(a, b), b: Math.max(a, b), pairs: [] })
        const [ka, kb] = a < b ? [k, q] : [q, k]
        map.get(key).pairs.push({ ka, kb, x: (macro.x(i) + macro.x(i + di)) / 2, z: (macro.z(j) + macro.z(j + dj)) / 2, step: macro.height[kb] - macro.height[ka], river: macro.river[ka] || macro.river[kb] })
      }
    }
  }
  return [...map.values()].filter((b) => b.pairs.length >= GRAPH.minBorder)
}

function chooseEdges(rooms, borders, rand, minExits) {
  const parent = rooms.map((r) => r.id)
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])))
  const cands = borders.map((b) => {
    const gentle = b.pairs.reduce((m, p) => (Math.abs(p.step) < Math.abs(m.step) ? p : m))
    const steep = b.pairs.reduce((m, p) => (Math.abs(p.step) > Math.abs(m.step) ? p : m))
    const pass = rooms[b.a].biome !== rooms[b.b].biome
    // Biome changes come through few doors: they cost the tree more.
    return { ...b, gentle, steep, pass, weight: rand() + (pass ? 1.5 : 0) + Math.abs(gentle.step) / 30 }
  })
  const edges = []
  const degree = rooms.map(() => 0)
  const add = (c, pick, kind, oneWay) => {
    // A one-way drop runs from the high room to the low one.
    const [a, b] = oneWay && pick.step > 0 ? [c.b, c.a] : [c.a, c.b]
    edges.push({ id: edges.length, a, b, kind, oneWay, loop: false, at: [pick.x, pick.z], step: Math.abs(pick.step), border: c.pairs.length, lock: null })
    degree[c.a]++; degree[c.b]++
  }
  const kindOf = (c, pick) => (pick.river ? 'bridge' : Math.abs(pick.step) > GRAPH.dropStep ? 'climb' : c.pass ? 'pass' : 'path')
  const rest = []
  for (const c of cands.sort((x, y) => x.weight - y.weight)) {
    const ra = find(c.a), rb = find(c.b)
    if (ra === rb) { rest.push(c); continue }
    parent[ra] = rb
    add(c, c.gentle, kindOf(c, c.gentle), false)
  }
  if (new Set(rooms.map((r) => find(r.id))).size !== 1) throw new Error('graph: the rooms do not join into one')
  for (const e of edges) e.tree = true
  const adj = () => {
    const out = rooms.map(() => [])
    for (const e of edges) { out[e.a].push(e.b); out[e.b].push(e.a) }
    return out
  }
  // A comparator that calls rand() sorts differently per engine, and co-op peers must build the same graph: shuffle instead.
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]] }
  for (const c of rest) {
    if (degree[c.a] >= GRAPH.maxDegree || degree[c.b] >= GRAPH.maxDegree) continue
    const drop = Math.abs(c.steep.step) > GRAPH.dropStep
    if (drop && rand() < GRAPH.dropOdds) { add(c, c.steep, 'drop', true); edges.at(-1).loop = true; continue }
    const short = Math.min(degree[c.a], degree[c.b]) < minExits
    if (!short && rand() >= GRAPH.loopOdds) continue
    if (!short && bfs(adj(), c.a)[c.b] < GRAPH.loopMinHops) continue
    add(c, c.gentle, kindOf(c, c.gentle), false)
    edges.at(-1).loop = true
  }
  for (const e of edges) e.tree = !!e.tree
  return edges
}

function bfs(adj, from) {
  const d = new Array(adj.length).fill(Infinity)
  d[from] = 0
  const queue = [from]
  for (let q = 0; q < queue.length; q++) for (const b of adj[queue[q]]) if (d[b] === Infinity) { d[b] = d[queue[q]] + 1; queue.push(b) }
  return d
}

function hopsFrom(rooms, edges, start) {
  const adj = rooms.map(() => [])
  for (const e of edges) { adj[e.a].push(e.b); adj[e.b].push(e.a) }
  return bfs(adj, start)
}

/** The opening cove: the westernmost (windward) coastal forest room. */
function pickStart(rooms) {
  const coastal = rooms.filter((r) => r.biome === 'forest' && r.coast > 0)
  if (!coastal.length) throw new Error('graph: no coastal forest room for the wreck')
  return coastal.reduce((m, r) => (r.centroid[0] < m.centroid[0] ? r : m)).id
}

/** The rooms reachable from `start`: drops only downhill, a locked edge only when `open(lock)`. */
export function reachable(rooms, edges, start, open = () => true) {
  const out = rooms.map(() => [])
  for (const e of edges) {
    if (e.lock && !open(e.lock)) continue
    out[e.a].push(e.b)
    if (!e.oneWay) out[e.b].push(e.a)
  }
  const seen = new Set([start])
  const queue = [start]
  for (let q = 0; q < queue.length; q++) for (const b of out[queue[q]]) if (!seen.has(b)) { seen.add(b); queue.push(b) }
  return seen
}

/** Landmarks, each kept at least two hops from the next so one or two plain rooms lie between. */
function placePlaces(rooms, edges, start, hops, macro, rand) {
  const adj = rooms.map(() => [])
  for (const e of edges) { adj[e.a].push(e.b); adj[e.b].push(e.a) }
  const taken = []
  const free = (id) => taken.every((t) => bfs(adj, t)[id] >= 2)
  const put = (id, place) => { rooms[id].place = place; taken.push(id) }
  put(start, { kind: 'wreck' })
  let summit = 0
  for (let k = 1; k < macro.height.length; k++) if (macro.land[k] && macro.height[k] > macro.height[summit]) summit = k
  const vault = rooms.reduce((m, r) => (Math.hypot(r.centroid[0] - macro.x(summit % macro.n), r.centroid[1] - macro.z((summit / macro.n) | 0)) < Math.hypot(m.centroid[0] - macro.x(summit % macro.n), m.centroid[1] - macro.z((summit / macro.n) | 0)) ? r : m))
  put(vault.id, { kind: 'vault' })
  const order = (list, score) => list.map((r) => [score(r) + rand() * 0.5, r]).sort((a, b) => b[0] - a[0]).map(([, r]) => r)
  // The first village: two or three rooms from the wreck along the coast.
  const first = order(rooms.filter((r) => r.coast && hops[r.id] >= 2 && hops[r.id] <= 3 && free(r.id)), (r) => -hops[r.id])[0]
  if (!first) throw new Error('graph: no coastal room two or three hops from the wreck for the first village')
  put(first.id, { kind: 'town', first: true })
  for (const biome of Object.keys(TIER)) {
    if (biome === 'snow') continue
    let towns = rooms.filter((r) => r.place?.kind === 'town' && r.biome === biome).length
    for (const r of order(rooms.filter((r) => r.biome === biome && r.coast), (r) => r.coast / 10)) {
      if (towns >= 2) break
      if (free(r.id)) { put(r.id, { kind: 'town' }); towns++ }
    }
  }
  for (const biome of Object.keys(PEOPLE)) {
    const r = order(rooms.filter((r) => r.biome === biome && !r.coast && free(r.id)), (r) => r.biomeShare)[0]
    if (r) put(r.id, { kind: 'settlement', people: PEOPLE[biome] })
  }
  for (const r of order(rooms.filter((r) => r.biome === 'forest' || r.biome === 'jungle' || r.biome === 'swamp'), (r) => r.overgrowth)) {
    if (rooms.filter((q) => q.place?.kind === 'labyrinth').length >= Math.round(rooms.length / 12)) break
    if (!r.place && free(r.id)) put(r.id, { kind: 'labyrinth' })
  }
}

/** Cave systems: each opens from one rugged room, and about half come out in a second room a few hops away, a shortcut found underground. */
function placeCaves(rooms, edges, hops, rand) {
  const adj = rooms.map(() => [])
  for (const e of edges) { adj[e.a].push(e.b); adj[e.b].push(e.a) }
  const caves = []
  const rugged = rooms.filter((r) => r.relief > 12 || r.biome === 'canyon').map((r) => [r.relief + rand() * 20, r]).sort((a, b) => b[0] - a[0]).map(([, r]) => r)
  for (const r of rugged) {
    if (caves.length >= Math.round(rooms.length / 10)) break
    if (caves.some((c) => c.mouths.includes(r.id))) continue
    const d = bfs(adj, r.id)
    const far = rooms.filter((q) => d[q.id] >= 3 && d[q.id] <= 6 && Math.hypot(q.centroid[0] - r.centroid[0], q.centroid[1] - r.centroid[1]) < 1100 && !caves.some((c) => c.mouths.includes(q.id)))
    const mouths = [r.id]
    if (far.length && rand() < 0.5) mouths.push(far[(rand() * far.length) | 0].id)
    caves.push({ id: caves.length, mouths, tier: Math.max(...mouths.map((m) => rooms[m].tier)) + 1 })
    for (const m of mouths) rooms[m].cave = caves.length - 1
  }
  return caves
}

function placeLocks(rooms, edges, start, rand) {
  const target = Math.round(rooms.length * GRAPH.lockRate)
  // A lock shuts a region: a subtree of the spanning tree, every edge into it locked, so no loop routes round. Regions nest or stay apart.
  const tree = rooms.map(() => [])
  for (const e of edges) if (e.tree) { tree[e.a].push(e.b); tree[e.b].push(e.a) }
  const depth = bfs(tree, start)
  const below = (child) => {
    const S = new Set([child])
    const stack = [child]
    while (stack.length) for (const w of tree[stack.pop()]) if (depth[w] > depth[child] && !S.has(w)) { S.add(w); stack.push(w) }
    return S
  }
  const cands = []
  for (const e of edges) {
    if (!e.tree) continue
    const child = depth[e.a] > depth[e.b] ? e.a : e.b
    const S = below(child)
    if (S.size < GRAPH.lockGatedMin || S.size > rooms.length * 0.5) continue
    const cut = edges.filter((x) => S.has(x.a) !== S.has(x.b))
    if (cut.length > 4 || cut.some((x) => x.oneWay && S.has(x.b))) continue
    const tierUp = Math.max(0, rooms[child].tier - rooms[depth[e.a] > depth[e.b] ? e.b : e.a].tier)
    cands.push({ S, cut, score: tierUp + (e.kind === 'pass' ? 1 : 0) + rand() })
  }
  cands.sort((x, y) => y.score - x.score)
  const regions = []
  const locked = new Set()
  for (const c of cands) {
    if (regions.length >= target) break
    const laminar = regions.every((R) => {
      const shared = [...c.S].filter((v) => R.has(v)).length
      return shared === 0 || (shared === c.S.size && R.size - c.S.size >= GRAPH.lockGatedMin) || (shared === R.size && c.S.size - R.size >= GRAPH.lockGatedMin)
    })
    if (!laminar || c.cut.some((x) => locked.has(x.id))) continue
    regions.push(c.S)
    for (const x of c.cut) locked.add(x.id)
  }
  const chosen = edges.filter((e) => locked.has(e.id))
  const locks = chosen.map((e, id) => { e.lock = id; return { id, edge: e.id, kind: null, what: null, key: null, order: null } })
  // Open them one at a time, the way a player would: each key is placed in ground already reachable, so the graph is solvable by construction.
  const open = new Set()
  let reach = reachable(rooms, edges, start, (l) => open.has(l))
  let lastKind = null
  for (let order = 0; open.size < locks.length; order++) {
    const frontier = locks.filter((l) => !open.has(l.id) && [edges[l.edge].a, edges[l.edge].b].some((v) => reach.has(v)))
    if (!frontier.length) throw new Error('graph: locks remain but none touches reachable ground')
    // Locks into new ground first, lowest tier first; a lock whose both sides are already open is a shortcut and waits.
    const rank = (l) => ([edges[l.edge].a, edges[l.edge].b].every((v) => reach.has(v)) ? 10 : 0) + lockTier(rooms, edges, l)
    const lock = frontier.reduce((m, l) => (rank(l) < rank(m) ? l : m))
    const e = edges[lock.edge]
    const beyond = reach.has(e.a) ? e.b : e.a
    const shortcut = reach.has(e.a) && reach.has(e.b)
    const key = keyFor(rooms, e, beyond, [...reach].filter((id) => id !== start), shortcut ? null : lastKind, rand)
    open.add(lock.id)
    const next = reachable(rooms, edges, start, (l) => open.has(l))
    Object.assign(lock, key, { order, opens: next.size - reach.size })
    rooms[lock.key].keys.push(lock.id)
    if (!shortcut) lastKind = lock.kind
    reach = next
  }
  return locks
}

const lockTier = (rooms, edges, l) => Math.max(rooms[edges[l.edge].a].tier, rooms[edges[l.edge].b].tier)

function keyFor(rooms, edge, beyond, reach, lastKind, rand) {
  const pick = (list) => list[(rand() * list.length) | 0]
  // `reach` is in breadth-first order from the wreck, so its far half is the ground most recently opened.
  const far = (list) => list.slice(-Math.max(1, Math.ceil(list.length / 2)))
  const options = []
  const people = PEOPLE[rooms[beyond].biome]
  const home = reach.find((id) => rooms[id].place?.kind === 'settlement' && rooms[id].place.people === people)
  if (home !== undefined && people !== 'ruin') options.push({ kind: 'people', what: `standing with the ${people}`, key: home })
  const elements = [...new Set(reach.flatMap((id) => BIOME_ELEMENTS[rooms[id].biome]))]
  if (elements.length) {
    const el = pick(elements)
    const homes = reach.filter((id) => BIOME_ELEMENTS[rooms[id].biome].includes(el))
    options.push({ kind: 'ability', what: `a ${el} creature: ${OBSTACLE[el]}`, element: el, key: pick(far(homes)) })
  }
  const giversOf = (it) => reach.filter((id) => (it.giver === 'any' ? rooms[id].place : rooms[id].place?.kind === it.giver))
  const items = ITEMS.filter((it) => it.for.includes(edge.kind) && giversOf(it).length)
  if (items.length) {
    const it = pick(items)
    options.push({ kind: 'item', what: it.what, key: pick(giversOf(it)) })
  }
  const fresh = options.filter((o) => o.kind !== lastKind)
  const chosen = pick(fresh.length ? fresh : options)
  if (!chosen) throw new Error(`graph: no key fits the lock on edge ${edge.id}`)
  return chosen
}

/** Spheres (what opens after each lock) and levels: each sphere starts `ahead` levels over the one before it, and climbs with hops and biome tier, so a new region is always a little too hard. */
function assignLevels(rooms, edges, start, locks) {
  const sorted = [...locks].sort((a, b) => a.order - b.order)
  const open = new Set()
  let prev = new Set()
  let base = 1
  for (let s = 0; s <= sorted.length; s++) {
    const reach = reachable(rooms, edges, start, (l) => open.has(l))
    const fresh = [...reach].filter((id) => !prev.has(id))
    const hop = sphereHops(rooms, edges, fresh, prev, start)
    const minTier = Math.min(...fresh.map((id) => rooms[id].tier))
    for (const id of fresh) {
      rooms[id].sphere = s
      rooms[id].level = Math.round(base + hop.get(id) * GRAPH.hopStep + (rooms[id].tier - minTier) * GRAPH.tierStep)
    }
    const levels = fresh.map((id) => rooms[id].level).sort((a, b) => a - b)
    if (levels.length) base = levels[levels.length >> 1] + GRAPH.ahead
    prev = reach
    if (s < sorted.length) open.add(sorted[s].id)
  }
  const missing = rooms.filter((r) => r.sphere === undefined)
  if (missing.length) throw new Error(`graph: rooms ${missing.map((r) => r.id).join(',')} are never reachable`)
}

function sphereHops(rooms, edges, fresh, prev, start) {
  const set = new Set(fresh)
  const d = new Map()
  const queue = []
  for (const id of fresh) {
    const touches = id === start || edges.some((e) => (e.a === id && prev.has(e.b)) || (e.b === id && prev.has(e.a)))
    if (touches) { d.set(id, 0); queue.push(id) }
  }
  for (let q = 0; q < queue.length; q++) {
    const v = queue[q]
    for (const e of edges) {
      const w = e.a === v ? e.b : e.b === v && !e.oneWay ? e.a : null
      if (w !== null && set.has(w) && !d.has(w)) { d.set(w, d.get(v) + 1); queue.push(w) }
    }
  }
  for (const id of fresh) if (!d.has(id)) d.set(id, 0)
  return d
}

export class Heap {
  constructor() { this.d = []; this.k = [] }
  get size() { return this.d.length }
  push(d, k) {
    const D = this.d, K = this.k
    let i = D.length
    D.push(d); K.push(k)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (D[p] <= d) break
      D[i] = D[p]; K[i] = K[p]; i = p
    }
    D[i] = d; K[i] = k
  }
  pop() {
    const D = this.d, K = this.k
    const top = [D[0], K[0]]
    const d = D.pop(), k = K.pop()
    if (D.length) {
      let i = 0
      for (;;) {
        const l = 2 * i + 1, r = l + 1
        let m = i, md = d
        if (l < D.length && D[l] < md) { m = l; md = D[l] }
        if (r < D.length && D[r] < md) { m = r; md = D[r] }
        if (m === i) break
        D[i] = D[m]; K[i] = K[m]; i = m
      }
      D[i] = d; K[i] = k
    }
    return top
  }
}
