// The roads of v19's island: which villages are joined, along which of the walk graph's ways, where the roads fork, and the signposts there. Works on what groundPacks() says; writes nothing. Design: design/pocket/27-placing-content.md "Roads".
import { HALF_WIDTH, RoadLines } from '../../src/content/road-lines.js'
import { joinGraph } from './land-survey.mjs'
import { rounded } from './round-line.mjs'

const STEEP = 0.25 // a rise of this much a metre doubles what a metre costs
const BUILT = 60 // what a plank, bridge, ladder or tunnel costs besides its length
const LAID = 0.45 // what a metre costs where a road already runs, so that roads merge and fork
const DETOUR = 1.6 // two villages already joined by road within this many times the shortest walk get none of their own
const SPARE = 1.3 // a stretch whose ends are joined without it within this many times its length is taken up
const STEP = 1.5, STRAY = 1.1, HOLD = 0.35, ROUNDS = 24 // smoothing: metres between a road's points, how far one may leave the way it follows, in the country and in a village, and how often each is drawn toward its neighbours' middle
const ROUND = { country: { radius: 14, off: 8 }, town: { radius: 4, off: 3 } } // the tightest a road should turn (m), and how far a corner may leave its way for that
const GAP = 3 // what a metre costs between a way's end and the middle of its room: a pack's margin has its own middles for its neighbour's rooms
const TOWN = 60, EXIT = 42, NEXT = 25 // m round a plaza that are its village's; how far out the signpost on a road that leaves it stands, and how near that a fork's does instead
const POST = 0.6 // half a signpost's foot (m)

/** Cheapest way from node `from` over `next[a] = [[b, cost, edge]]` to each node: `{ far, by }`, by the edge each was reached over. */
function cheapest(next, from) {
  const far = new Float64Array(next.length).fill(Infinity), by = new Int32Array(next.length).fill(-1), heap = [[0, from]]
  far[from] = 0
  while (heap.length) {
    const [d, a] = heap[0], last = heap.pop()
    if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c } heap[i] = last }
    if (d > far[a]) continue
    for (const [b, cost, e] of next[a]) if (d + cost < far[b]) {
      far[b] = d + cost; by[b] = e
      let i = heap.length
      heap.push(null)
      while (i && heap[(i - 1) >> 1][0] > d + cost) { heap[i] = heap[(i - 1) >> 1]; i = (i - 1) >> 1 }
      heap[i] = [d + cost, b]
    }
  }
  return { far, by }
}

/** Every way of the island as an edge `{ a, b, pts, long, cost, built }` between the rooms of `graph` (joinGraph's), the cheapest of each pair; pts run from a to b. */
function edgesOf(packs, graph) {
  const best = new Map()
  packs.forEach(({ walk }, s) => [walk.ways, walk.built].forEach((list, built) => list.forEach(([n, l, pts]) => {
    let a = graph.global(s, n), b = graph.global(s, l), line = []
    if (a < 0 || b < 0 || a === b || !graph.rooms[a].home || !graph.rooms[b].home || (graph.rooms[a].sector !== s && graph.rooms[b].sector !== s)) return
    for (let i = 0; i < pts.length; i += 3) line.push([pts[i], pts[i + 1], pts[i + 2]])
    if (a > b) { [a, b] = [b, a]; line.reverse() }
    let long = 0, cost = built * BUILT
    for (let i = 1; i < line.length; i++) { const d = Math.hypot(line[i][0] - line[i - 1][0], line[i][2] - line[i - 1][2]), up = Math.abs(line[i][1] - line[i - 1][1]); long += Math.hypot(d, up); cost += Math.hypot(d, up) * (1 + (up / Math.max(d, 0.5) / STEEP) ** 2) }
    for (const [n, p] of [[a, line[0]], [b, line.at(-1)]]) { const d = Math.hypot(p[0] - graph.rooms[n].x, p[2] - graph.rooms[n].z); long += d; cost += d * GAP }
    const key = a * graph.rooms.length + b
    if (!(best.get(key)?.cost <= cost)) best.set(key, { a, b, pts: line, long, cost, built: built === 1 })
  })))
  return [...best.values()]
}

/** Gives each village a node of its own where a way passes nearest its plaza, cutting that way in two. Returns the villages' nodes. */
function joinTowns(edges, villages, first) {
  return villages.map((v, t) => {
    let best = null
    for (const e of edges) for (let i = 1; i < e.pts.length; i++) {
      const p = e.pts[i - 1], q = e.pts[i], [dx, dz] = [q[0] - p[0], q[2] - p[2]], f = Math.max(0, Math.min(1, ((v.x - p[0]) * dx + (v.z - p[2]) * dz) / (dx * dx + dz * dz || 1))), at = p.map((c, k) => c + (q[k] - c) * f), far = Math.hypot(at[0] - v.x, at[2] - v.z)
      if (!e.built && Math.abs(at[1] - v.y) < 3 && (!best || far < best.far)) best = { e, i, at, far }
    }
    if (!best || best.far > v.plaza.r + 3) throw new Error(`roads: no way passes ${v.id}'s plaza`)
    const { e, i, at } = best, part = (pts, share) => ({ pts, long: e.long * share, cost: e.cost * share, built: false }), [m, n] = [e.pts.slice(0, i), e.pts.slice(i)], run = (l) => l.reduce((s, p, k) => (k ? s + Math.hypot(p[0] - l[k - 1][0], p[2] - l[k - 1][2]) : 0), 0), head = run([...m, at]), share = head / ((head + run([at, ...n])) || 1)
    edges.splice(edges.indexOf(e), 1, { a: e.a, b: first + t, ...part([...m, at], share) }, { a: first + t, b: e.b, ...part([at, ...n], 1 - share) })
    return first + t
  })
}

/** The pairs of villages worth a road, nearest first: those with no third village nearer to both. */
function pairsOf(villages) {
  const far = (a, b) => Math.hypot(villages[a].x - villages[b].x, villages[a].z - villages[b].z), out = []
  villages.forEach((_, a) => villages.forEach((__, b) => { if (a < b && !villages.some((___, c) => c !== a && c !== b && Math.max(far(a, c), far(b, c)) < far(a, b))) out.push([a, b, far(a, b)]) }))
  return out.sort((p, q) => p[2] - q[2])
}

/** The laid edges run together between forks, villages and dead ends: `[{ a, b, edges: [[edge, forward]], long }]`. */
function stretches(edges, laid, towns) {
  const at = new Map(), done = new Set(), out = []
  for (const e of laid) for (const n of [edges[e].a, edges[e].b]) at.set(n, [...(at.get(n) ?? []), e])
  const stop = (n) => towns.has(n) || at.get(n).length !== 2
  for (const [n, list] of at) if (stop(n)) for (const first of list) {
    if (done.has(first)) continue
    const run = []
    let a = n, e = first
    for (;;) {
      const fore = edges[e].a === a
      done.add(e); run.push([e, fore]); a = fore ? edges[e].b : edges[e].a
      if (stop(a)) break
      e = at.get(a).find((o) => o !== e)
    }
    out.push({ a: n, b: a, edges: run, long: run.reduce((s, [o]) => s + edges[o].long, 0) })
  }
  return out
}

/** The way over the floor from `from` to `to`, [x, y, z] both, a metre at a time: both ends and the points between. `floorAt(x, z)` is null off dry floor, `rough(x, z)` how many times dearer a metre is there. */
function walked(from, to, floorAt, rough) {
  const R = 60, w = 2 * R + 1, at = (i) => [from[0] + (i % w) - R, from[2] + Math.floor(i / w) - R], tops = new Map(), top = (i) => { if (!tops.has(i)) tops.set(i, floorAt(...at(i))); return tops.get(i) }
  const next = (i) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([u, v]) => { const x = (i % w) + u, z = Math.floor(i / w) + v; return x < 0 || z < 0 || x >= w || z >= w ? [] : [[z * w + x, Math.hypot(u, v)]] })
  const start = R * w + R, far = new Map([[start, 0]]), by = new Map(), done = new Set(), open = new Set([start])
  while (open.size) {
    let i = -1
    for (const o of open) if (i < 0 || far.get(o) < far.get(i)) i = o
    open.delete(i); done.add(i)
    if (Math.hypot(at(i)[0] - to[0], at(i)[1] - to[2]) < 1) { const line = [to]; for (let k = i; k !== start; k = by.get(k)) line.unshift([at(k)[0], top(k), at(k)[1]]); return [from, ...line] }
    const y = i === start ? from[1] : top(i)
    for (const [k, d] of next(i)) {
      if (done.has(k) || top(k) === null || Math.abs(top(k) - y) > 0.8 * d) continue
      const cost = far.get(i) + d * (1 + ((top(k) - y) / d / STEEP) ** 2) * rough(...at(k))
      if (cost < (far.get(k) ?? Infinity)) { far.set(k, cost); by.set(k, i); open.add(k) }
    }
  }
  throw new Error(`roads: no walk over the floor from ${from} to ${to}`)
}

/** A stretch's line smoothed: points STEP apart drawn toward their neighbours' middle where `may(x, z, home)` lets them, home being where each started. The ends stay. */
function smoothed(pts, may) {
  const line = [pts[0]]
  let left = STEP
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], d = Math.hypot(q[0] - p[0], q[2] - p[2])
    let at = left
    for (; at < d; at += STEP) line.push(p.map((c, k) => c + ((q[k] - c) * at) / d))
    left = at - d
  }
  const end = pts.at(-1)
  if (line.length > 1 && Math.hypot(line.at(-1)[0] - end[0], line.at(-1)[2] - end[2]) < STEP / 2) line.pop()
  line.push(end)
  const now = line.map(([x, , z]) => [x, z])
  for (let r = 0; r < ROUNDS; r++) for (let i = 1; i < now.length - 1; i++) {
    const x = (now[i - 1][0] + 2 * now[i][0] + now[i + 1][0]) / 4, z = (now[i - 1][1] + 2 * now[i][1] + now[i + 1][1]) / 4
    if (may(x, z, line[i])) now[i] = [x, z]
  }
  return now.map(([x, z], i) => [x, line[i][1], z])
}

/** `packs` groundPacks()'s, `villages` laid out, `sectorAt(x, z)` the pack that draws a place, `free` villageRoom's. Returns `{ roads: [{ from, to, long, pts: [x, y, z, …] }], signs: [{ x, y, z, seed, to: [{ village, metres, angle }, …] }] }`: from and to a village's id, or a fork's number; a sign's `to` holds the nearest village down each road from there, nearest first, and which way that road sets out, as atan2(z, x). */
export function planRoads(packs, villages, sectorAt, free) {
  const graph = joinGraph(packs), edges = edgesOf(packs, graph), first = graph.rooms.length, towns = joinTowns(edges, villages, first), laid = new Set(), size = first + villages.length
  const net = (cost) => { const next = Array.from({ length: size }, () => []); edges.forEach((e, i) => { const c = cost(e, i); if (c < Infinity) { next[e.a].push([e.b, c, i]); next[e.b].push([e.a, c, i]) } }); return next }
  const walks = net((e) => e.long), byRoad = () => net((e, i) => (laid.has(i) ? e.long : Infinity))
  for (const [a, b] of pairsOf(villages)) {
    const walk = cheapest(walks, towns[a]).far[towns[b]]
    if (walk === Infinity) throw new Error(`roads: ${villages[b].id} cannot be walked to from ${villages[a].id}`)
    if (cheapest(byRoad(), towns[a]).far[towns[b]] <= DETOUR * walk) continue
    const { by } = cheapest(net((e, i) => e.cost * (laid.has(i) ? LAID : 1)), towns[a])
    for (let n = towns[b]; n !== towns[a]; ) { const e = by[n]; laid.add(e); n = edges[e].a === n ? edges[e].b : edges[e].a }
  }
  // A stretch hardly shorter than the way round without it goes, the most needless first.
  for (;;) {
    let worst = null
    for (const s of stretches(edges, laid, new Set(towns))) {
      const own = new Set(s.edges.map(([e]) => e)), round = cheapest(net((e, i) => (laid.has(i) && !own.has(i) ? e.long : Infinity)), s.a).far[s.b], waste = round / s.long
      if (waste <= SPARE && (!worst || waste < worst.waste)) worst = { waste, own }
    }
    if (!worst) break
    for (const e of worst.own) laid.delete(e)
  }

  const floorAt = (x, z) => { const g = packs[sectorAt(x, z)]?.ground; if (!g) return null; const { plan: p } = g, k = Math.round((z - g.z0) / p.res) * p.w + Math.round((x - g.x0) / p.res); return p.floor(k) && !(p.wet[k] > p.top[k] + 0.1) ? p.top[k] : null }
  const rough = (x, z) => (free(x, z, HALF_WIDTH + 0.5) ? 1 : 8) * ([[2, 0], [-2, 0], [0, 2], [0, -2]].every(([u, v]) => floorAt(x + u, z + v) !== null) ? 1 : 3)
  const inTown = (x, z) => villages.some((v) => Math.hypot(v.x - x, v.z - z) < TOWN)
  const may = (x, z, [hx, hy, hz]) => { const stray = inTown(hx, hz) ? HOLD : STRAY, y = Math.hypot(x - hx, z - hz) <= stray ? floorAt(x, z) : null; return y !== null && Math.abs(y - hy) < 1.2 && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([u, v]) => floorAt(x + u, z + v) !== null) }
  const wide = (x, z, [hx, , hz], y) => { const top = Math.hypot(x - hx, z - hz) <= ROUND[inTown(hx, hz) ? 'town' : 'country'].off ? floorAt(x, z) : null; return top !== null && Math.abs(top - y) < 0.5 && free(x, z, HALF_WIDTH + 0.4) && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([u, v]) => floorAt(x + u, z + v) !== null) ? top : null }
  // Wide bends first, then whatever they left tighter than any road should turn.
  const eased = (line) => [([x, , z]) => ROUND[inTown(x, z) ? 'town' : 'country'].radius, () => ROUND.town.radius].reduce((l, radius) => rounded(l, { radius, step: STEP, may: wide }), line)
  const forks = new Map(), label = (n) => { if (n >= first) return villages[n - first].id; if (!forks.has(n)) forks.set(n, forks.size); return forks.get(n) }
  const runs = stretches(edges, laid, new Set(towns)), roads = runs.map((s) => {
    const line = []
    for (const [e, fore] of s.edges) { const p = fore ? edges[e].pts : [...edges[e].pts].reverse(), last = line.at(-1); if (last) line.push(...(Math.hypot(last[0] - p[0][0], last[2] - p[0][2]) > 1 ? walked(last, p[0], floorAt, rough) : [p[0]]).slice(1)); line.push(...p.slice(last ? 1 : 0)) }
    return { from: label(s.a), to: label(s.b), long: s.long, built: s.edges.filter(([e]) => edges[e].built).length, pts: eased(smoothed(line, may).map(([x, y, z]) => { const top = floorAt(x, z); return [x, top !== null && Math.abs(top - y) < 1.2 ? top : y, z] })).flat() }
  })

  // A signpost at each fork, and where each road leaves a village, off the roads and on floor.
  const lines = new RoadLines({ roads, plazas: [] }), signs = [], home = (n) => (n >= first ? villages[n - first] : null)
  const post = (x, y, z, to) => {
    let spot = null
    for (let r = 2.2; r < 8 && !spot; r += 0.3) for (let q = 0; q < 24; q++) {
      const a = (q * Math.PI) / 12, px = x + r * Math.sin(a), pz = z + r * Math.cos(a), top = floorAt(px, pz), off = lines.nearest(px, y, pz, 9)?.off ?? 9
      if (top === null || Math.abs(top - y) > 0.8 || off < HALF_WIDTH + POST || !free(px, pz, POST)) continue
      if (!spot || off > spot.off) spot = { x: px, y: top, z: pz, off }
    }
    if (!spot) throw new Error(`roads: no room for a signpost at ${x}, ${z}`)
    signs.push({ x: spot.x, y: spot.y, z: spot.z, seed: 1 + signs.length, to: to.sort((a, b) => a.metres - b.metres) })
  }
  /** The nearest village down run `s` from its end `n`, without coming back through there. */
  const down = (s, n) => {
    const end = s.a === n ? s.b : s.a
    if (home(end)) return { village: home(end).id, metres: Math.round(s.long) }
    const { far } = cheapest(net((e, i) => (laid.has(i) && e.a !== n && e.b !== n ? e.long : Infinity)), end), i = villages.reduce((m, _, k) => (far[towns[k]] < far[towns[m]] ? k : m), 0)
    return far[towns[i]] < Infinity ? { village: villages[i].id, metres: Math.round(s.long + far[towns[i]]) } : null
  }
  const ends = runs.flatMap((s, i) => { const line = Array.from({ length: roads[i].pts.length / 3 }, (_, k) => roads[i].pts.slice(k * 3, k * 3 + 3)); return [{ s, n: s.a, line }, { s, n: s.b, line: [...line].reverse() }] })
  /** Which way `line` runs from its point `k`, seen `d` m off. */
  const heading = (line, k, d = 8) => { const [x, , z] = line[k], p = line.slice(k).find((o) => Math.hypot(o[0] - x, o[2] - z) > d) ?? line.at(-1); return Math.atan2(p[2] - z, p[0] - x) }
  for (const n of forks.keys()) {
    const out = ends.filter((e) => e.n === n)
    if (out.length > 2) post(...out[0].line[0], out.flatMap(({ s, line }) => { const to = down(s, n); return to ? [{ ...to, angle: heading(line, 0) }] : [] }))
  }
  for (const { s, n, line } of ends) {
    const v = home(n), k = v ? line.findIndex(([x, , z]) => Math.hypot(x - v.plaza.x, z - v.plaza.z) > EXIT) : -1, to = k > 0 ? down(s, n) : null
    if (!to || signs.some((o) => Math.hypot(o.x - line[k][0], o.z - line[k][2]) < NEXT)) continue
    const back = [...line].reverse()
    post(...line[k], [{ village: v.id, metres: EXIT, angle: heading(back, line.length - 1 - k) }, { ...to, metres: Math.max(EXIT, to.metres - EXIT), angle: heading(line, k) }])
  }
  return { roads, signs }
}
