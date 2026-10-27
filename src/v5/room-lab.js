// A v5 room fitted to the macro terrain (bible §9 build step 3): one room of v4's graph stretched over the 256 m lab patch, its exits on the patch's edge toward the rooms they lead to, and a walk graph whose floors follow the macro slope. Heights scale about the room's mean with the plan, as v4's rooms do, so a slope keeps its grade. Three-free.
import { mulberry32 } from '../sim/mathx.js'
import { hash32 } from '../sim/score.js'
import { areas, sculpt } from './sculpt.js'

export const ROOM5 = {
  size: 256, spacing: 64, jitter: 13, // interior nodes on a jittered grid
  terrace: 9, ledge: 2.4, wobble: 0.15, // floors snap to terraces of the macro slope this tall, or a ledge above one, then spread this much (m): any two floors then differ by under 0.5, by a drop, or by a cliff, never by a forbidden step where three areas meet
  corner: 30, exitGap: 50, exitClear: 34, // exits stay this far from a corner and from each other; interior nodes this far from an exit
  path: 3, cliff: 6, // floor differences a path may climb and a ladder or rope needs; a ledge apart is also a drop
  touch: 8, clear: 9, // boundary pixels this far clear of any third area before two areas count as touching (a path's gap needs half its width plus 5 m)
  loopOdds: 0.45, ropeOdds: 0.8, dropOdds: 0.6, hiddenOdds: 0.5,
  minExits: 3, // planGraph's: a room with fewer takes any spare border as an exit
}

/** The lab (lab-graph.js's shape) for room `id` of `graph` on `macro`, with `room` describing the fit. */
export function roomLab(graph, macro, id) {
  const room = graph.rooms[id], R5 = ROOM5, size = R5.size, mid = size / 2
  const rand = mulberry32(hash32(room.seed, 0x5a0))
  const [cx, cz] = room.centroid
  let ext = 0
  for (let k = 0; k < graph.label.length; k++) {
    if (graph.label[k] !== id) continue
    ext = Math.max(ext, Math.abs(macro.x(k % macro.n) - cx), Math.abs(macro.z((k / macro.n) | 0) - cz))
  }
  const s = size / (2 * ext + macro.cell)
  const H = (x, z) => (macro.heightAt(cx + (x - mid) / s, cz + (z - mid) / s) - room.height.mean) * s
  const level = (at, wob) => {
    const t = H(...at) / R5.terrace, r = t - Math.floor(t)
    return R5.terrace * (Math.floor(t) + (r >= 2 / 3 ? 1 : 0)) + (r >= 1 / 3 && r < 2 / 3 ? R5.ledge : 0) + wob
  }

  // Exits: each v4 exit's bearing from the centroid, carried to the patch edge and spread along it.
  const side = size - 2 * R5.corner
  const exits = room.exits.map((eid) => {
    const e = graph.edges[eid], a = Math.atan2(e.at[1] - cz, e.at[0] - cx), dx = Math.cos(a), dz = Math.sin(a)
    const t = mid / Math.max(Math.abs(dx), Math.abs(dz)), x = mid + dx * t, z = mid + dz * t
    const along = (v) => Math.min(side, Math.max(0, v - R5.corner))
    const q = Math.abs(dz) >= Math.abs(dx) ? (dz < 0 ? along(x) : 2 * side + side - along(x)) : (dx > 0 ? side + along(z) : 3 * side + side - along(z))
    return { e, q, to: e.a === id ? e.b : e.a }
  }).sort((u, v) => u.q - v.q)
  // Spread forward, then back from where the last would lap the first, so a cluster opens both ways round the loop.
  const loop = 4 * side
  if (exits.length * R5.exitGap > loop) throw new Error(`room ${id}: ${exits.length} exits do not fit round the patch`)
  for (let p = 1; p < exits.length; p++) exits[p].q = Math.max(exits[p].q, exits[p - 1].q + R5.exitGap)
  for (let p = exits.length - 1; p >= 0; p--) exits[p].q = Math.min(exits[p].q, p === exits.length - 1 ? exits[0].q + loop - R5.exitGap : exits[p + 1].q - R5.exitGap)
  const nodes = exits.map(({ e, q, to }, p) => {
    const qq = ((q % loop) + loop) % loop, sd = Math.floor(qq / side), u = R5.corner + (qq % side)
    const at = [[u, 4], [size - 4, u], [size - u, size - 4], [4, size - u]][sd]
    return { id: `x${p}`, at, y: level(at, 0), kind: 'exit', to, via: e.kind }
  })
  const g = R5.spacing
  for (let j = 0; j < size / g; j++) {
    for (let i = 0; i < size / g; i++) {
      const at = [(i + 0.5) * g + R5.jitter * (2 * rand() - 1), (j + 0.5) * g + R5.jitter * (2 * rand() - 1)]
      const y = level(at, R5.wobble * (2 * rand() - 1))
      if (nodes.some((d) => d.kind === 'exit' && Math.hypot(d.at[0] - at[0], d.at[1] - at[1]) < R5.exitClear)) continue
      nodes.push({ id: `n${nodes.length}`, at, y, kind: 'glade' })
    }
  }

  // Which areas touch, along enough boundary clear of a third area for a gap, and how wide a gap that clearance allows. Two exits never join. An inner node whose area touches nothing goes; an exit that touches nothing gets a glade in front of it, in place of any inner node near there. Then the areas are drawn again.
  const n = size + 1
  let pairs
  for (;;) {
    const A = areas({ seed: room.seed, size, nodes }), touch = new Map()
    for (let k = 0; k < n * n; k++) {
      const i = k % n, j = (k / n) | 0
      if (A.S[k] >= 1 || A.S3[k] < R5.clear || i < 6 || j < 6 || i > n - 7 || j > n - 7) continue
      const a = Math.min(A.own[k], A.run[k]), b = Math.max(A.own[k], A.run[k]), key = a * 256 + b
      if (nodes[a].kind === 'exit' && nodes[b].kind === 'exit') continue
      const t = touch.get(key) ?? { c: 0, clear: 0 }
      t.c++; t.clear = Math.max(t.clear, A.S3[k])
      touch.set(key, t)
    }
    pairs = [...touch].filter(([, t]) => t.c >= R5.touch).map(([key, t]) => [key >> 8, key & 255, t.clear])
    const lone = nodes.findIndex((d, r) => !pairs.some(([a, b]) => a === r || b === r))
    if (lone < 0) break
    if (nodes[lone].kind !== 'exit') { nodes.splice(lone, 1); continue }
    const x = nodes[lone].at, l = Math.hypot(mid - x[0], mid - x[1]), at = [x[0] + ((mid - x[0]) * 40) / l, x[1] + ((mid - x[1]) * 40) / l]
    if (nodes.some((d) => d.id === `f${lone}`)) throw new Error(`room ${id}: exit ${nodes[lone].id} touches no area`)
    for (let r = nodes.length - 1; r >= 0; r--) if (nodes[r].kind === 'glade' && Math.hypot(nodes[r].at[0] - at[0], nodes[r].at[1] - at[1]) < 30) nodes.splice(r, 1)
    nodes.push({ id: `f${lone}`, at, y: level(at, 0), kind: 'glade' })
  }
  const gap = (a, b) => Math.abs(nodes[a].y - nodes[b].y)
  const band = (a, b) => (gap(a, b) <= R5.path ? 'path' : gap(a, b) >= R5.cliff ? 'cliff' : null)

  const parent = nodes.map((_, r) => r), find = (r) => (parent[r] === r ? r : (parent[r] = find(parent[r])))
  for (const [a, b] of pairs) if (band(a, b)) parent[find(a)] = find(b)
  if (nodes.some((_, r) => find(r) !== find(0))) throw new Error(`room ${id}: floors between the bands split the areas`)

  // A tree of paths and ladders (paths preferred), loops of path, ropes down cliffs, drops down ledges, hidden spurs to leaves.
  const edges = [], used = new Set(), adj = nodes.map(() => [])
  const add = (a, b, kind, w) => {
    edges.push(w === undefined ? { a: nodes[a].id, b: nodes[b].id, kind } : { a: nodes[a].id, b: nodes[b].id, kind, w })
    used.add(a * 256 + b); used.add(b * 256 + a); adj[a].push(b); adj[b].push(a)
  }
  const hi = (a, b) => (nodes[a].y >= nodes[b].y ? [a, b] : [b, a])
  const clearOf = new Map(pairs.map(([a, b, c]) => [a * 256 + b, c]))
  const width = (a, b) => Math.max(3, Math.min(Math.round(8 + 8 * rand()), Math.floor(2 * (clearOf.get(Math.min(a, b) * 256 + Math.max(a, b)) - 5.5))))
  parent.forEach((_, r) => { parent[r] = r })
  const ranked = pairs.filter(([a, b]) => band(a, b)).map(([a, b]) => ({ a, b, cost: band(a, b) === 'path' ? 1 + gap(a, b) / 4 + rand() : 4 + rand() })).sort((u, v) => u.cost - v.cost)
  for (const { a, b } of ranked) {
    if (find(a) === find(b)) continue
    parent[find(a)] = find(b)
    band(a, b) === 'path' ? add(a, b, 'path', width(a, b)) : add(a, b, 'ladder')
  }
  const hops = (from, to) => {
    const seen = new Map([[from, 0]]), q = [from]
    while (q.length) { const r = q.shift(); for (const m of adj[r]) if (!seen.has(m)) { seen.set(m, seen.get(r) + 1); q.push(m) } }
    return seen.get(to)
  }
  for (const [a, b] of pairs) {
    if (used.has(a * 256 + b)) continue
    const d = gap(a, b), kind = band(a, b)
    if (Math.abs(d - R5.ledge) < 0.6 && rand() < R5.dropOdds) add(...hi(a, b), 'drop', width(a, b))
    else if (kind === 'path' && hops(a, b) >= 3 && rand() < R5.loopOdds) add(a, b, 'path', width(a, b))
    else if (kind === 'cliff' && rand() < R5.ropeOdds) add(...hi(a, b), 'rope')
  }
  // A ladder becomes a rope down wherever some other way still climbs back, so a slope reads as one-way drops with a few ladders up it.
  for (const e of edges.filter((x) => x.kind === 'ladder').sort(() => rand() - 0.5)) {
    const [a, b] = hi(nodes.findIndex((d) => d.id === e.a), nodes.findIndex((d) => d.id === e.b))
    Object.assign(e, { a: nodes[a].id, b: nodes[b].id, kind: 'rope' })
    if (!strong(nodes, edges)) e.kind = 'ladder'
  }
  for (const [r, d] of nodes.entries()) {
    if (d.kind !== 'glade' || adj[r].length !== 1) continue
    const e = edges.find((x) => x.a === d.id || x.b === d.id)
    if (e.kind === 'path' && rand() < R5.hiddenOdds) { e.kind = 'hidden'; e.w = 2.4; d.kind = 'treasure' }
  }
  const inner = nodes.filter((d) => d.kind === 'glade')
  if (inner.length) inner.reduce((m, d) => (d.y > m.y ? d : m)).kind = 'feature'
  if (inner.length > 1) inner[Math.floor(rand() * inner.length)].kind = 'lair'

  return {
    seed: room.seed, size, biome: room.biome, nodes, edges, strokes: [], cave: null,
    room: { id, scale: s, relief: Math.max(...nodes.map((d) => d.y)) - Math.min(...nodes.map((d) => d.y)) },
  }
}

/** Sculpts a room's lab, dropping any loop, rope or drop whose seam the floors there do not honour (as sculpt reports it); a tree edge failing is a real fault and throws. Returns { lab, field, dropped }. */
export function sculptRoom(lab) {
  const dropped = []
  for (;;) {
    try {
      return { lab, field: sculpt(lab), dropped }
    } catch (err) {
      const m = /^edge (\S+)-(\S+) \((\w+)\)/.exec(err.message)
      const e = m && lab.edges.find((x) => x.a === m[1] && x.b === m[2])
      if (!e || !isSpare(lab, e)) throw err
      dropped.push(`${e.a}-${e.b} ${e.kind}: ${err.message.slice(m[0].length + 2)}`)
      lab = { ...lab, edges: lab.edges.filter((x) => x !== e) }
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
