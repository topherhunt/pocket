// A v5 room fitted to the macro terrain (bible §9 build steps 3-4): one room of v4's graph at the island's one scale, on a patch round its cell of the island's partition (islandLabel), its exits at doors on its borders with the rooms they lead to, the sea and its neighbours' ground beyond, and a walk graph whose floors follow the macro slope. Heights are the macro's at ROOM5.relief times the scale, above sea level, so neighbours' terraces and doors agree. Three-free.
import { mulberry32 } from '../sim/mathx.js'
import { Noise } from '../sim/noise.js'
import { hash32 } from '../sim/score.js'
import { PIN_GRADE, areas, dist2, gapOf, sculpt } from './sculpt.js'
import { styleOf } from './style.js'

export const ROOM5 = {
  scale: 1 / 3, pad: 24, // island metres per macro metre; a patch reaches this far past its cell's macro texels
  spacing: 44, // interior nodes picked farthest-first over the territory until the next would sit under this from every node, so narrow arms get them too
  terrace: 9, ledge: 2.4, wobble: 0.15, // floors snap to terraces of the macro slope this tall, or a ledge above one, then spread this much (m): any two floors then differ by under 0.5, by a drop, or by a cliff, never by a forbidden step where three areas meet
  seam: 10, inset: 10, exitGap: 30, exitClear: 34, inner: 14, // a territory stops this far short of its neighbours' cells, so each side's band meets at the cell line; exits sit this far inside the territory's edge and at least this far apart; interior nodes this far from an exit and from the edge
  cliff: 6, // the floor difference a ladder or rope needs; a ledge apart is also a drop, and the biome's ramp sets what a path may climb
  touch: 8, clear: 7, rimClear: 7, // boundary pixels this far clear of any third area, and of the territory's edge, before two areas count as touching (a path's gap needs half its width plus 5 m)
  loopOdds: 0.45, ropeOdds: 0.8, dropOdds: 0.6, hiddenOdds: 0.5,
  relief: 0.5, // heights scale at this share of the island's scale: at 1 the summit stands 230 m and the steepest rooms stack 60-120 m of floors
  minExits: 3, // planGraph's: a room with fewer takes any spare border as an exit
  shares: { snow: [0.15, ['forest']], desert: [0.18, ['forest', 'jungle']] }, // planGraph's: snow and desert grow over neighbouring forest (and jungle) to these shares of land
}

/** The lab (lab-graph.js's shape) for room `id` of `graph` on `macro`, with `room` describing the fit: patch pixel (i, j) is island point (origin + i, origin + j), in metres. */
export function roomLab(graph, macro, id) {
  const room = graph.rooms[id], R5 = ROOM5, s = R5.scale, v = s * R5.relief, st = styleOf(room.biome)
  const rand = mulberry32(hash32(room.seed, 0x5a0))
  const [cx, cz] = room.centroid
  let ext = 0
  for (let k = 0; k < graph.label.length; k++) {
    if (graph.label[k] !== id) continue
    ext = Math.max(ext, Math.abs(macro.x(k % macro.n) - cx), Math.abs(macro.z((k / macro.n) | 0) - cz))
  }
  const size = 2 * Math.ceil((ext + macro.cell / 2) * s + R5.pad), mid = size / 2, ox = Math.round(cx * s) - mid, oz = Math.round(cz * s) - mid
  const world = ([x, z]) => [(ox + x) / s, (oz + z) / s], H = (x, z) => macro.heightAt(...world([x, z])) * v
  const level = (at, wob) => {
    const t = H(...at) / R5.terrace, r = t - Math.floor(t)
    return R5.terrace * (Math.floor(t) + (r >= 2 / 3 ? 1 : 0)) + (r >= 1 / 3 && r < 2 / 3 ? R5.ledge : 0) + wob
  }

  const n = size + 1, bound = territory(graph, macro, id, world, n)
  bound.ground = new Float32Array(n * n).map((_, k) => H(k % n, (k / n) | 0))
  bound.seaY = 0
  const d = (at) => {
    const i = Math.round(at[0]), j = Math.round(at[1])
    return i >= 0 && j >= 0 && i < n && j < n ? bound.d[j * n + i] : Infinity
  }

  // Exits: each v4 exit's door, the pixel of the cell line with the room it leads to nearest its place on the border, walked down the territory's distance field until it is R5.inset inside, then, if an exit already placed is under R5.exitGap away, moved to the nearest point that far inside clear of them all. Its level is the door's, which the room beyond computes alike; a move (or no shared line on the patch) leaves its door unmatched, door.match false.
  let rim
  const reshape = (inside) => {
    bound.d = shape(inside, n)
    rim = []
    for (let k = 0; k < n * n; k++) if (Math.abs(bound.d[k] + R5.inset) < 0.75) rim.push([k % n, (k / n) | 0])
  }
  reshape(bound.d.map((v) => (v <= 0 ? 1 : 0)))
  let nodes = []
  for (const [p, eid] of room.exits.entries()) {
    const e = graph.edges[eid], to = e.a === id ? e.b : e.a, L = bound.label
    let at = [e.at[0] * s - ox, e.at[1] * s - oz].map((v) => Math.min(n - 1, Math.max(0, Math.round(v))))
    let door = null
    for (let k = n; k < n * n - n; k++) {
      const i = k % n, j = (k / n) | 0
      if (L[k] !== id || i === 0 || i === n - 1 || !(L[k - 1] === to || L[k + 1] === to || L[k - n] === to || L[k + n] === to)) continue
      if (!door || Math.hypot(i - at[0], j - at[1]) < Math.hypot(door.at[0] - at[0], door.at[1] - at[1])) door = { at: [i, j], match: true }
    }
    if (door) { at = door.at; door.y = level(at, 0) }
    while (d(at) > -R5.inset) {
      let best = at
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const q = [at[0] + di, at[1] + dj]; if (d(q) < d(best)) best = q }
      if (best === at) throw new Error(`room ${id}: exit to room ${to} finds no way inside`)
      at = best
    }
    const far = (q) => nodes.every((x) => Math.hypot(x.at[0] - q[0], x.at[1] - q[1]) >= R5.exitGap)
    if (!far(at)) {
      const free = rim.filter(far)
      if (!free.length) throw new Error(`room ${id}: no room on the rim for the exit to room ${to}`)
      at = free.reduce((m, q) => (Math.hypot(q[0] - at[0], q[1] - at[1]) < Math.hypot(m[0] - at[0], m[1] - at[1]) ? q : m))
      if (door) door.match = false
    }
    nodes.push({ id: `x${p}`, at, y: door ? door.y : level(at, 0), kind: 'exit', to, via: e.kind, door })
  }
  const spots = []
  for (let j = 0; j < n; j += 2) for (let i = 0; i < n; i += 2) if (d([i, j]) <= -R5.inner) spots.push([i, j])
  const gapTo = spots.map((q) => Math.min(...nodes.map((x) => Math.hypot(x.at[0] - q[0], x.at[1] - q[1]) - (R5.exitClear - R5.spacing))))
  for (;;) {
    let best = -1
    for (let q = 0; q < spots.length; q++) if (best < 0 || gapTo[q] > gapTo[best]) best = q
    if (best < 0 || gapTo[best] < R5.spacing) break
    const at = spots[best]
    nodes.push({ id: `n${nodes.length}`, at, y: level(at, R5.wobble * (2 * rand() - 1)), kind: 'glade' })
    spots.forEach((q, o) => { gapTo[o] = Math.min(gapTo[o], Math.hypot(at[0] - q[0], at[1] - q[1])) })
  }

  // Which areas touch, along enough boundary clear of a third area for a gap, and how wide a gap that clearance allows. Two exits never join. An inner node whose area touches nothing goes; an exit that touches nothing gets a glade up to 40 m further into the territory, in place of any inner node near there. An exit still alone, or whose glade would crowd another's, or cut off from most of the nodes by gaps no band bridges, moves along the rim to beside the joined floors, up to 3 times, after which (or with no rim to move to) it goes, its door walled and listed in room.lost; inner nodes cut off go, and the land of every area cut off leaves the territory. Then the areas are drawn again.
  const gap = (a, b) => Math.abs(nodes[a].y - nodes[b].y)
  const band = (a, b) => (gap(a, b) <= st.ramp ? 'path' : gap(a, b) >= R5.cliff ? 'cliff' : null)
  const apart = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), moved = new Map(), lost = []
  const shift = (ex, joined) => {
    const lose = () => { lost.push(ex.to); nodes = nodes.filter((x) => x !== ex && x.id !== `f${ex.id}`) }
    moved.set(ex.id, (moved.get(ex.id) ?? 0) + 1)
    if (moved.get(ex.id) > 3) return lose()
    const by = nodes.filter((x) => x.kind === 'glade' && !x.id.startsWith('f') && joined(x))
    const near = (q) => Math.min(...by.map((x) => apart(x.at, q)))
    const free = rim.filter((q) => nodes.every((x) => x === ex || x.kind !== 'exit' || apart(x.at, q) >= R5.exitGap) && near(q) >= 20)
    if (!free.length) return lose()
    const cost = (q) => apart(q, ex.at) + 3 * Math.max(0, near(q) - 30)
    const at = free.reduce((m, q) => (cost(q) < cost(m) ? q : m))
    Object.assign(ex, { at, y: level(at, 0) })
    if (ex.door) ex.door.match = false
    nodes = nodes.filter((x) => x.id !== `f${ex.id}` && !(x.kind === 'glade' && apart(x.at, at) < 20))
  }
  let pairs, A
  for (;;) {
    A = areas({ seed: room.seed, size, nodes, bound })
    const touch = new Map()
    for (let k = 0; k < n * n; k++) {
      const i = k % n, j = (k / n) | 0
      if (A.S[k] >= 1 || A.S3[k] < R5.clear || bound.d[k] > -R5.rimClear || !A.seam(k)) continue
      const a = Math.min(A.own[k], A.run[k]), b = Math.max(A.own[k], A.run[k]), key = a * 256 + b
      if (nodes[a].kind === 'exit' && nodes[b].kind === 'exit') continue
      const t = touch.get(key) ?? { c: 0, clear: 0 }
      t.c++; t.clear = Math.max(t.clear, Math.min(A.S3[k], -bound.d[k]))
      touch.set(key, t)
    }
    pairs = [...touch].filter(([, t]) => t.c >= R5.touch).map(([key, t]) => [key >> 8, key & 255, t.clear])
    const lone = nodes.findIndex((d, r) => !pairs.some(([a, b]) => a === r || b === r))
    if (lone < 0) {
      const parent = nodes.map((_, r) => r), find = (r) => (parent[r] === r ? r : (parent[r] = find(parent[r])))
      for (const [a, b] of pairs) if (band(a, b)) parent[find(a)] = find(b)
      const roots = nodes.map((_, r) => find(r)), count = (c) => roots.filter((x) => x === c).length
      const home = roots.reduce((m, c) => (count(c) > count(m) ? c : m))
      if (roots.every((c) => c === home)) break
      const strays = nodes.filter((x, r) => x.kind === 'exit' && roots[r] !== home), joined = new Set(nodes.filter((_, r) => roots[r] === home))
      reshape(bound.d.map((v, k) => (v <= 0 && roots[A.own[k]] === home ? 1 : 0)))
      nodes = nodes.filter((x, r) => x.kind === 'exit' || roots[r] === home)
      for (const x of strays) shift(x, (q) => joined.has(q))
      continue
    }
    if (nodes[lone].kind !== 'exit') { nodes.splice(lone, 1); continue }
    let at = nodes[lone].at
    for (let t = 0; t < 40; t++) at = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([di, dj]) => [at[0] + di, at[1] + dj]).reduce((m, q) => (d(q) < d(m) ? q : m), at)
    const ex = nodes[lone]
    if (nodes.some((d) => d.id === `f${ex.id}` || (d.id.startsWith('f') && apart(d.at, at) < 30))) { const joined = new Set(nodes.filter((_, q) => pairs.some(([a, b]) => a === q || b === q))); shift(ex, (x) => joined.has(x)); continue }
    for (let r = nodes.length - 1; r >= 0; r--) if (nodes[r].kind === 'glade' && apart(nodes[r].at, at) < 30) nodes.splice(r, 1)
    nodes.push({ id: `f${ex.id}`, at, y: level(at, 0), kind: 'glade' })
  }

  // A tree of paths and ladders (paths preferred), loops of path, ropes down cliffs, drops down ledges, hidden spurs (narrow, so climbing at most 3 m) to leaves, every gap clear enough of the area's others that sculpt's ramps fit.
  const edges = [], used = new Set(), adj = nodes.map(() => [])
  const add = (a, b, kind, w) => {
    edges.push(w === undefined ? { a: nodes[a].id, b: nodes[b].id, kind } : { a: nodes[a].id, b: nodes[b].id, kind, w })
    used.add(a * 256 + b); used.add(b * 256 + a); adj[a].push(b); adj[b].push(a)
  }
  const hi = (a, b) => (nodes[a].y >= nodes[b].y ? [a, b] : [b, a])
  const clearOf = new Map(pairs.map(([a, b, c]) => [a * 256 + b, c]))
  const width = (a, b) => Math.max(3, Math.min(Math.round(8 + 8 * rand()), Math.floor(2 * (clearOf.get(Math.min(a, b) * 256 + Math.max(a, b)) - 5.5))))
  // Each gap's pin as sculpt sets it, and whether one more fits beside an area's others as sculpt's PIN_GRADE requires.
  const pinsAt = nodes.map(() => []), gaps = new Map(), lab = { nodes, bound, size }
  const gapAt = (a, b, kind, w) => {
    const key = `${a} ${b} ${kind} ${w}`
    if (!gaps.has(key)) { try { gaps.set(key, gapOf(lab, A, a, b, { a: nodes[a].id, b: nodes[b].id, kind, w })) } catch { gaps.set(key, null) } }
    return gaps.get(key)
  }
  const excess = (a, b, kind, w, rise) => {
    const g = gapAt(a, b, kind, w)
    if (!g) return Infinity
    return Math.max(0, ...[[a, rise], [b, -rise]].flatMap(([r, h]) => (Math.abs(h) <= 3 && !pinsAt[r].some((q) => Math.abs(q[2]) > 3) ? [] : pinsAt[r].map((q) => Math.abs(h - q[2]) - 0.1 - PIN_GRADE * Math.max(0, Math.hypot(g.x - q[0], g.z - q[1]) - g.flat - q[3])))))
  }
  const fits = (a, b, kind, w, rise) => excess(a, b, kind, w, rise) === 0
  const pin = (a, b, kind, w, rise) => { const g = gapAt(a, b, kind, w); pinsAt[a].push([g.x, g.z, rise, g.flat]); pinsAt[b].push([g.x, g.z, -rise, g.flat]) }
  const parent = nodes.map((_, r) => r), find = (r) => (parent[r] === r ? r : (parent[r] = find(parent[r])))
  if (Number.isFinite(st.ladders)) {
    // Floors follow the macro slope only as far as paths can climb it: a tree of the pairs nearest in macro height, from the median node out, each path climbing as near its far node's terrace as the pins allow, so floors cut and fill away from the macro terrain; the st.ladders steepest tree pairs past a path's reach, and exits (held to their doors' level), climb by ladder where a path falls short, while ladders last. Where no climb fits, a spare ladder takes it, else the path that crowds its pins least (sculptRoom then copes).
    const macro = nodes.map((x) => x.y), wob = nodes.map((x) => x.y - level(x.at, 0)), tree = nodes.map(() => [])
    for (const [a, b] of pairs.map(([a, b]) => [a, b, gap(a, b) + rand()]).sort((u, v) => u[2] - v[2])) {
      if (find(a) === find(b)) continue
      parent[find(a)] = find(b); tree[a].push(b); tree[b].push(a)
    }
    const steep = new Set(pairs.filter(([a, b]) => tree[a].includes(b) && gap(a, b) > st.ramp).sort((u, v) => gap(...v) - gap(...u)).slice(0, st.ladders).map(([a, b]) => a * 256 + b))
    const root = nodes.map((_, r) => r).sort((p, q) => macro[p] - macro[q])[nodes.length >> 1], done = new Set([root]), queue = [root]
    nodes[root].y = macro[root]
    while (queue.length) {
      const p = queue.shift(), base = nodes[p].y - wob[p]
      for (const c of tree[p]) {
        if (done.has(c)) continue
        done.add(c); queue.push(c)
        const want = macro[c] - wob[c], w = width(p, c), terraces = []
        for (let t = Math.floor((base - st.ramp) / R5.terrace) - 1; t * R5.terrace <= base + st.ramp; t++) terraces.push(t * R5.terrace, t * R5.terrace + R5.ledge)
        const near = terraces.filter((v) => Math.abs(v - base) <= st.ramp + 0.01).sort((u, v) => Math.abs(u - want) - Math.abs(v - want)), rise = (v) => (v + wob[c] - nodes[p].y) / 2
        let to = near.find((v) => fits(p, c, 'path', w, rise(v)))
        const ladders = edges.filter((x) => x.kind === 'ladder').length
        if ((to === undefined || Math.abs(to - want) > 0.5) && ladders < st.ladders && (((steep.has(Math.min(p, c) * 256 + Math.max(p, c)) || nodes[c].kind === 'exit') && Math.abs(want - base) >= R5.cliff) || to === undefined) && fits(p, c, 'ladder', undefined, 0)) {
          const v = Math.abs(want - base) >= R5.cliff ? want : terraces.filter((t) => Math.abs(t - base) >= R5.cliff).sort((u, t) => Math.abs(u - want) - Math.abs(t - want))[0]
          nodes[c].y = v + wob[c]; add(p, c, 'ladder'); pin(p, c, 'ladder', undefined, 0); continue
        }
        to ??= near.reduce((u, v) => (excess(p, c, 'path', w, rise(v)) < excess(p, c, 'path', w, rise(u)) ? v : u))
        nodes[c].y = to + wob[c]; add(p, c, 'path', w); pin(p, c, 'path', w, (nodes[c].y - nodes[p].y) / 2)
      }
    }
  } else {
    const ranked = pairs.filter(([a, b]) => band(a, b)).map(([a, b]) => ({ a, b, cost: band(a, b) === 'path' ? 1 + Math.min(3, gap(a, b)) / 4 + Math.max(0, gap(a, b) - 3) / 16 + rand() : 4 + rand() })).sort((u, v) => u.cost - v.cost)
    for (const { a, b } of ranked) {
      if (find(a) === find(b)) continue
      parent[find(a)] = find(b)
      band(a, b) === 'path' ? add(a, b, 'path', width(a, b)) : add(a, b, 'ladder')
    }
  }
  const ropes = () => edges.filter((x) => x.kind === 'rope').length
  const hops = (from, to) => {
    const seen = new Map([[from, 0]]), q = [from]
    while (q.length) { const r = q.shift(); for (const m of adj[r]) if (!seen.has(m)) { seen.set(m, seen.get(r) + 1); q.push(m) } }
    return seen.get(to)
  }
  for (const [a, b] of pairs) {
    if (used.has(a * 256 + b)) continue
    const d = gap(a, b), kind = band(a, b), w = width(a, b), rise = (nodes[b].y - nodes[a].y) / 2
    if (Math.abs(d - R5.ledge) < 0.6 && rand() < R5.dropOdds && fits(a, b, 'drop', w, 0)) { add(...hi(a, b), 'drop', w); pin(a, b, 'drop', w, 0) }
    else if (kind === 'path' && hops(a, b) >= 3 && rand() < R5.loopOdds && fits(a, b, 'path', w, rise)) { add(a, b, 'path', w); pin(a, b, 'path', w, rise) }
    else if (kind === 'cliff' && rand() < R5.ropeOdds && ropes() < st.ropes && fits(a, b, 'rope', undefined, 0)) { add(...hi(a, b), 'rope'); pin(a, b, 'rope', undefined, 0) }
  }
  // A ladder becomes a rope down wherever some other way still climbs back, up to the room's ropes.
  for (const e of edges.filter((x) => x.kind === 'ladder').sort(() => rand() - 0.5)) {
    if (ropes() >= st.ropes) break
    const [a, b] = hi(nodes.findIndex((d) => d.id === e.a), nodes.findIndex((d) => d.id === e.b))
    Object.assign(e, { a: nodes[a].id, b: nodes[b].id, kind: 'rope' })
    if (!strong(nodes, edges)) e.kind = 'ladder'
  }
  for (const [r, d] of nodes.entries()) {
    if (d.kind !== 'glade' || adj[r].length !== 1) continue
    const e = edges.find((x) => x.a === d.id || x.b === d.id)
    if (e.kind === 'path' && rand() < R5.hiddenOdds && gap(nodes.findIndex((x) => x.id === e.a), nodes.findIndex((x) => x.id === e.b)) <= 3) { e.kind = 'hidden'; e.w = 2.4; d.kind = 'treasure' }
  }
  // Stone arches: a level pair whose straight line between nodes crosses only their own seam, away from any third area, may be split by a ravine and bridged, whether a path joined them or not.
  const brand = mulberry32(hash32(room.seed, 0xb41))
  const arch = (a, b) => {
    if (gap(a, b) > 0.5 || nodes[a].kind === 'exit' || nodes[b].kind === 'exit') return false
    const [ax, az] = nodes[a].at, [bx, bz] = nodes[b].at, len = Math.hypot(bx - ax, bz - az)
    let crossings = 0, prev = a
    for (let t = 0; t <= len; t++) {
      const k = Math.round(az + ((bz - az) * t) / len) * n + Math.round(ax + ((bx - ax) * t) / len)
      if ((A.own[k] !== a && A.own[k] !== b) || bound.d[k] > -4) return false
      if (A.own[k] !== prev) { crossings++; prev = A.own[k]; if (A.S3[k] < 12) return false }
    }
    return crossings === 1
  }
  for (const [a, b] of pairs) {
    if (!(brand() < st.bridges) || !arch(a, b)) continue
    const e = edges.find((x) => (x.a === nodes[a].id && x.b === nodes[b].id) || (x.a === nodes[b].id && x.b === nodes[a].id))
    if (e && e.kind !== 'path') continue
    if (e) Object.assign(e, { kind: 'bridge', w: 4 + Math.round(3 * brand()) })
    else add(a, b, 'bridge', 4 + Math.round(3 * brand()))
  }
  const inner = nodes.filter((d) => d.kind === 'glade')
  if (inner.length) inner.reduce((m, d) => (d.y > m.y ? d : m)).kind = 'feature'
  if (inner.length > 1) inner[Math.floor(rand() * inner.length)].kind = 'lair'

  return {
    seed: room.seed, size, biome: room.biome, hills: st.hills, bound, nodes, edges, strokes: [], cave: null,
    room: { id, scale: s, origin: [ox, oz], lost, relief: Math.max(...nodes.map((d) => d.y)) - Math.min(...nodes.map((d) => d.y)) },
  }
}

const labelers = new WeakMap()
/** The island's partition: (x, z) on the macro map to the room whose cell holds it, or -1 for the sea. Of the labels on the four texels round it, the one whose share of them, wobbled by its own noise, is greatest; the same for every room's patch, so neighbouring cells meet on one line. */
export function islandLabel(graph, macro) {
  if (labelers.has(graph)) return labelers.get(graph)
  const noise = new Map([[-1, new Noise(0x5ea)], ...graph.rooms.map((r) => [r.id, new Noise(hash32(r.seed, 0x7e2))])]), m = ROOM5.scale
  const label = (x, z) => {
    const fx = Math.min(macro.n - 1.001, Math.max(0, (x - macro.origin) / macro.cell)), fz = Math.min(macro.n - 1.001, Math.max(0, (z - macro.origin) / macro.cell))
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * macro.n + i
    const at = [graph.label[k], graph.label[k + 1], graph.label[k + macro.n], graph.label[k + macro.n + 1]], w = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v]
    if (at.every((l) => l === at[0])) return at[0] < 0 ? -1 : at[0]
    let best = -2, top = -Infinity
    for (const l of new Set(at)) {
      const key = l < 0 ? -1 : l, score = at.reduce((t, q, c) => t + (q === l ? w[c] : 0), 0) + 0.22 * noise.get(key).fbm((x * m) / 24, (z * m) / 24, 2)
      if (score > top) { top = score; best = key }
    }
    return best
  }
  labelers.set(graph, label)
  return label
}

// The room's territory on the patch, `world` mapping a patch point to the macro map: its cell of the island's partition, R5.seam short of other rooms' cells, opened by 12 m (so no neck or spur under 24 m wide survives), kept to its largest piece with its holes filled and 6 m clear of the patch's edge; sea where the partition says. d is the signed distance to the territory's edge, negative inside; label the partition per pixel.
function territory(graph, macro, id, world, n) {
  const N = n * n, at = islandLabel(graph, macro), label = new Int16Array(N), inside = new Uint8Array(N), sea = new Uint8Array(N)
  for (let k = 0; k < N; k++) label[k] = at(...world([k % n, (k / n) | 0]))
  const grow = (set, r) => dist2(set, n).map((q) => (q <= r * r ? 1 : 0))
  const near = grow(label.map((l) => (l >= 0 && l !== id ? 1 : 0)), ROOM5.seam)
  for (let k = 0; k < N; k++) {
    const i = k % n, j = (k / n) | 0
    inside[k] = i >= 6 && j >= 6 && i <= n - 7 && j <= n - 7 && label[k] === id && !near[k] ? 1 : 0
    sea[k] = label[k] < 0 ? 1 : 0
  }
  inside.set(grow(grow(inside.map((v) => 1 - v), 12).map((v) => 1 - v), 12))
  const d = shape(inside, n)
  for (let k = 0; k < N; k++) if (d[k] <= 0) sea[k] = 0
  return { d, sea, label }
}

// A territory's signed distance to its edge (negative inside), once it is kept to its largest piece with its holes filled.
function shape(inside, n) {
  const N = n * n
  const pieces = (want) => {
    const comp = new Int32Array(N).fill(-1), sizes = []
    for (let k0 = 0; k0 < N; k0++) {
      if (inside[k0] !== want || comp[k0] >= 0) continue
      const c = sizes.length, stack = [k0]
      comp[k0] = c; sizes.push(0)
      while (stack.length) {
        const k = stack.pop(), i = k % n
        sizes[c]++
        for (const q of [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, k - n, k + n]) if (q >= 0 && q < N && inside[q] === want && comp[q] < 0) { comp[q] = c; stack.push(q) }
      }
    }
    return { comp, main: sizes.indexOf(Math.max(...sizes)) }
  }
  const keep = pieces(1)
  for (let k = 0; k < N; k++) if (inside[k] && keep.comp[k] !== keep.main) inside[k] = 0
  const out = pieces(0)
  for (let k = 0; k < N; k++) if (!inside[k] && out.comp[k] !== out.comp[0]) inside[k] = 1
  const toIn = dist2(inside, n), toOut = dist2(inside.map((v) => 1 - v), n), d = new Float32Array(N)
  for (let k = 0; k < N; k++) d[k] = inside[k] ? 0.5 - Math.sqrt(toOut[k]) : Math.sqrt(toIn[k]) - 0.5
  return d
}

/** Sculpts a room's lab, dropping any edge sculpt reports the floors there do not honour while the room stays connected without it. An edge it can't spare falls back: an arch to the path it was cut across, a ramp too crowded to sculpt to a ladder up its cliff while the biome allows one more; failing that, the edge a crowded ramp was measured against gets the same treatment; anything else throws. Returns { lab, field, dropped }. */
export function sculptRoom(lab) {
  const dropped = [], cap = styleOf(lab.biome).ladders
  for (;;) {
    try {
      return { lab, field: sculpt(lab), dropped }
    } catch (err) {
      const m = /^edge (\S+)-(\S+) \((\w+)\)/.exec(err.message), other = / to edge (\S+)-(\S+)$/.exec(err.message)
      const y = (id) => lab.nodes.find((d) => d.id === id).y, ladders = lab.edges.filter((x) => x.kind === 'ladder').length
      const fallback = (e) => (isSpare(lab, e) ? null : e.kind === 'bridge' ? 'path' : (e.kind === 'path' || e.kind === 'hidden') && Math.abs(y(e.a) - y(e.b)) >= ROOM5.cliff && ladders < cap ? 'ladder' : undefined)
      const e = [m, other].map((x) => x && lab.edges.find((q) => q.a === x[1] && q.b === x[2])).find((x) => x && fallback(x) !== undefined)
      if (!e) throw err
      const kind = fallback(e)
      dropped.push(`${e.a}-${e.b} ${e.kind}${kind ? ' to ' + kind : ''}: ${err.message.slice(m[0].length + 2)}`)
      lab = { ...lab, edges: kind ? lab.edges.map((x) => (x === e ? { ...e, kind } : x)) : lab.edges.filter((x) => x !== e) }
    }
  }
}

// Whether every node still reaches every other both ways without e.
function isSpare(lab, e) {
  return strong(lab.nodes, lab.edges.filter((x) => x !== e))
}

// Whether every node reaches every other along edges, walked as verify walks them.
function strong(nodes, edges) {
  const BOTH = new Set(['path', 'hidden', 'ladder', 'bridge']), ids = nodes.map((d) => d.id)
  const reach = (from, flip) => {
    const seen = new Set([from]), q = [from]
    while (q.length) {
      const r = q.pop()
      for (const x of edges) {
        const [p, t] = flip ? [x.b, x.a] : [x.a, x.b]
        if (p === r && !seen.has(t)) { seen.add(t); q.push(t) }
        if (BOTH.has(x.kind) && t === r && !seen.has(p)) { seen.add(p); q.push(p) }
      }
    }
    return seen.size
  }
  return reach(ids[0], false) === ids.length && reach(ids[0], true) === ids.length
}
