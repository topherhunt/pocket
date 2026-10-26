import { mulberry32 } from '../sim/mathx.js'
import { hash32 } from '../sim/score.js'
import { Noise } from '../sim/noise.js'
import { blur, edt, segDist, smoothstep, stampSegment } from './fields.js'
import { Heap } from './graph.js'

// One room (bible §8): a grid over the room's macro cells holding three bands -- low (drops, pits, river trench), floor, high (border walls, rock blocks) -- picked by the scalar V, plus a height per band. An interior graph of paths decides where the blocks go. Three-free.

export const ROOM = {
  cell: 2, margin: 96,
  // Outside the border the surface eases back to the macro height so it tucks under the backdrop; nothing is meshed past `keep`.
  fadeIn: 15, fadeOut: 50, keep: 70,
  border: [4, 9], wall: [5, 12], mesa: [3.5, 8], pit: [4, 7], drop: 8, trench: 3.5, waterBelow: 1.2,
  dropStep: 12, // a neighbour this much lower than the room along their border is a cliff edge, not a wall
  minStep: 3.2, minBank: 2.2, // sheer minimum from floor to any wall or drop top, and to a river bed
  spacing: [38, 70], labyrinthSpacing: 26,
  pathHalf: [1.6, 2.6], clearance: [2, 6], exitHalf: 3.5,
  loopOdds: [0.1, 0.35], gladeOdds: 0.25, glade: [8, 18],
  clearing: { town: 32, settlement: 22, wreck: 18, vault: 16 },
  walled: { forest: 0.75, jungle: 0.8, swamp: 0.55, snow: 0.7, canyon: 0.95, desert: 0.6 },
  pitOdds: { swamp: 0.35, jungle: 0.2, forest: 0.12, snow: 0.1, canyon: 0.25, desert: 0.08 },
  wet: { swamp: true, jungle: true, forest: true },
  treeHeight: { forest: 9, jungle: 12, swamp: 7, snow: 8, canyon: 5, desert: 3 },
}

const lerp = (a, b, t) => a + (b - a) * t
const range = ([a, b], t) => a + (b - a) * t
const N8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]]

export function planRoom(graph, macro, id, { cell = ROOM.cell } = {}) {
  const t0 = performance.now()
  const room = graph.rooms[id]
  const rand = mulberry32(room.seed)
  const noise = new Noise(hash32(room.seed, 0x2001))
  const n01 = (x, z, s, o = 0, oct = 2) => 0.5 + 0.5 * noise.fbm(x / s + o, z / s - o, oct)
  const g = cell
  const M = macro.n, mc = macro.cell

  let i0 = M, i1 = -1, j0 = M, j1 = -1
  for (let k = 0; k < M * M; k++) {
    if (graph.label[k] !== id) continue
    const i = k % M, j = (k / M) | 0
    i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j)
  }
  const x0 = macro.x(i0) - mc / 2 - ROOM.margin, z0 = macro.z(j0) - mc / 2 - ROOM.margin
  const w = Math.ceil((macro.x(i1) + mc / 2 + ROOM.margin - x0) / g) + 1
  const h = Math.ceil((macro.z(j1) + mc / 2 + ROOM.margin - z0) / g) + 1
  const N = w * h
  const X = (k) => x0 + (k % w) * g, Z = (k) => z0 + ((k / w) | 0) * g
  const nodeAt = (x, z) => Math.min(h - 1, Math.max(0, Math.round((z - z0) / g))) * w + Math.min(w - 1, Math.max(0, Math.round((x - x0) / g)))
  const labelAt = (x, z) => graph.label[macro.texel(x, z)]
  const mine = (i, j) => (i >= 0 && j >= 0 && i < M && j < M && graph.label[j * M + i] === id ? 1 : 0)
  const indicator = (x, z) => {
    const fx = (x - macro.origin) / mc, fz = (z - macro.origin) / mc
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j
    return (mine(i, j) * (1 - u) + mine(i + 1, j) * u) * (1 - v) + (mine(i, j + 1) * (1 - u) + mine(i + 1, j + 1) * u) * v
  }

  // Inside, and the signed distance to the border (positive inside).
  const inside = new Uint8Array(N), outside = new Uint8Array(N)
  for (let k = 0; k < N; k++) {
    const x = X(k), z = Z(k)
    inside[k] = indicator(x, z) + 0.18 * noise.fbm(x / 60, z / 60, 2) > 0.5 ? 1 : 0
    outside[k] = 1 - inside[k]
  }
  const toOut = edt(outside, w, h), toIn = edt(inside, w, h)
  const sd = new Float32Array(N)
  for (let k = 0; k < N; k++) sd[k] = inside[k] ? toOut.dist[k] * g : -toIn.dist[k] * g

  // Floor: the macro height, smoothed past its bilinear creases, with detail inside.
  const F = new Float32Array(N)
  for (let k = 0; k < N; k++) F[k] = macro.heightAt(X(k), Z(k))
  blur(F, w, h, Math.round(8 / g))
  const fadeIn = (k) => smoothstep(-ROOM.fadeIn, ROOM.fadeIn, sd[k])
  for (let k = 0; k < N; k++) F[k] += fadeIn(k) * 1.4 * noise.fbm(X(k) / 25, Z(k) / 25, 3)

  // Each neighbour (or the sea) is a wall or a cliff edge, by how far below the room it lies along the border.
  const along = new Map()
  for (let k = 0; k < M * M; k++) {
    if (graph.label[k] !== id) continue
    const i = k % M, j = (k / M) | 0
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const q = (j + dj) * M + i + di, L = graph.label[q]
      if (L === id) continue
      const a = along.get(L) ?? { mine: 0, theirs: 0, n: 0 }
      a.mine += macro.height[k]; a.theirs += macro.height[q]; a.n++
      along.set(L, a)
    }
  }
  const dropTo = new Set([...along].filter(([L, a]) => L < 0 || a.theirs / a.n < a.mine / a.n - ROOM.dropStep).map(([L]) => L))
  const isDrop = new Uint8Array(N)
  for (let k = 0; k < N; k++) if (outside[k]) isDrop[k] = dropTo.has(labelAt(X(k), Z(k))) ? 1 : 0

  // Exits: the door p0 on the border by the graph's crossing, and p1, climbed inward to clear the wall band.
  const climbIn = (k, want) => {
    for (let s = 0; s < 80 && sd[k] < want; s++) {
      let best = k
      for (const [dx, dz] of N8) {
        const x = (k % w) + dx, z = ((k / w) | 0) + dz
        if (x >= 0 && z >= 0 && x < w && z < h && sd[z * w + x] > sd[best]) best = z * w + x
      }
      if (best === k) break
      k = best
    }
    return k
  }
  const nearestInside = (x, z, minSd = 1) => {
    let best = -1, bd = Infinity
    const c = nodeAt(x, z), R = Math.ceil(60 / g)
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const i = (c % w) + dx, j = ((c / w) | 0) + dz
      if (i < 0 || j < 0 || i >= w || j >= h) continue
      const k = j * w + i
      if (sd[k] < minSd) continue
      const d = Math.hypot(X(k) - x, Z(k) - z)
      if (d < bd) { bd = d; best = k }
    }
    if (best < 0) throw new Error(`room ${id}: no floor near (${x.toFixed(0)}, ${z.toFixed(0)})`)
    return best
  }
  const bandMax = ROOM.border[1]
  const exits = room.exits.map((eid) => {
    const e = graph.edges[eid]
    const to = e.a === id ? e.b : e.a
    const dir = e.oneWay ? (e.a === id ? 'down' : 'up') : 'both'
    const p0 = nearestInside(e.at[0], e.at[1])
    const p1 = climbIn(p0, bandMax + 6)
    const ux = X(p0) - X(p1), uz = Z(p0) - Z(p1), ul = Math.hypot(ux, uz) || 1
    const out = [X(p0) + (ux / ul) * 40, Z(p0) + (uz / ul) * 40]
    return { edge: eid, kind: e.kind, to, dir, lock: e.lock, door: [X(p0), Z(p0)], inner: [X(p1), Z(p1)], out, p0, p1 }
  })
  // A drop exit is a cliff edge whatever the neighbour's height.
  for (const ex of exits) if (ex.dir === 'down') for (let k = 0; k < N; k++) if (outside[k] && Math.hypot(X(k) - ex.door[0], Z(k) - ex.door[1]) < 16) isDrop[k] = 1
  for (let k = 0; k < N; k++) if (inside[k]) isDrop[k] = isDrop[toOut.near[k]]

  // Rivers: centrelines with their half-widths, and where each crosses the border.
  const riverLine = new Uint8Array(N), riverHalf = new Float32Array(N)
  const crossings = []
  for (const pts of macro.rivers) {
    if (!pts.some(([x, z]) => x > x0 - 50 && z > z0 - 50 && x < x0 + w * g + 50 && z < z0 + h * g + 50)) continue
    let prevIn = null
    for (let p = 1; p < pts.length; p++) {
      const [ax, az, aw] = pts[p - 1], [bx, bz, bw] = pts[p]
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / g))
      for (let s = 0; s <= steps; s++) {
        const t = s / steps, x = lerp(ax, bx, t), z = lerp(az, bz, t)
        const i = Math.round((x - x0) / g), j = Math.round((z - z0) / g)
        if (i < 0 || j < 0 || i >= w || j >= h) { prevIn = null; continue }
        const k = j * w + i
        riverLine[k] = 1; riverHalf[k] = Math.min(8, Math.max(2, lerp(aw, bw, t) / 2))
        const isIn = inside[k] === 1
        if (prevIn !== null && isIn !== prevIn) crossings.push({ k, x, z, entry: isIn, half: riverHalf[k], dir: [bx - ax, bz - az] })
        prevIn = isIn
      }
    }
  }
  const R = new Float32Array(N)
  if (crossings.length || riverLine.some((v) => v)) {
    const toRiver = edt(riverLine, w, h)
    for (let k = 0; k < N; k++) R[k] = Math.max(0, Math.min(1, (riverHalf[toRiver.near[k]] + 0.5 - toRiver.dist[k] * g) / 1.5 + 0.5))
  }
  // An entry under a wall falls from its top instead of cutting a cleft.
  const falls = []
  for (const c of crossings) {
    const wallSide = !isDrop[c.entry ? toIn.near[c.k] : c.k]
    if (c.entry && wallSide && rand() < 0.5) {
      for (let k = 0; k < N; k++) if (R[k] && sd[k] < bandMax + 2 && Math.hypot(X(k) - c.x, Z(k) - c.z) < 30) R[k] = 0
      const fk = climbIn(nodeAt(c.x, c.z), bandMax + 2)
      falls.push({ kind: 'wall', at: [X(fk), Z(fk)], half: c.half, dir: c.dir, node: fk })
    } else if (!c.entry && !wallSide) falls.push({ kind: 'edge', at: [c.x, c.z], half: c.half, dir: c.dir, node: c.k })
  }

  // The interior graph: exits, the landmark, a cave mouth, and waypoints spread over the floor.
  const labyrinth = room.place?.kind === 'labyrinth'
  const spacing = labyrinth ? ROOM.labyrinthSpacing : range(ROOM.spacing, rand())
  const pathHalf = labyrinth ? ROOM.pathHalf[0] : range(ROOM.pathHalf, rand() * (1 - 0.6 * room.overgrowth))
  const clearance = range(ROOM.clearance, rand())
  const loopOdds = range(ROOM.loopOdds, 1 - room.overgrowth)
  const nodes = []
  const addNode = (k, kind, extra = {}) => { nodes.push({ k, kind, ...extra }); return nodes.length - 1 }
  for (const [ei, ex] of exits.entries()) ex.node = addNode(ex.p1, 'exit', { exit: ei })
  const exitFar = (k) => Math.min(...exits.map((ex) => Math.hypot(X(k) - ex.door[0], Z(k) - ex.door[1])))
  let place = null
  if (room.place) {
    let best = -1, score = -Infinity
    for (let k = 0; k < N; k++) {
      if (sd[k] < bandMax + 6 || R[k] > 0) continue
      const s = room.place.kind === 'wreck' ? (isDrop[k] && dropTo.has(-1) && sd[k] < bandMax + 16 ? 100 : 0) + rand() : sd[k] + 0.05 * exitFar(k)
      if (s > score) { score = s; best = k }
    }
    if (best < 0) throw new Error(`room ${id}: no ground for the ${room.place.kind}`)
    place = { ...room.place, at: [X(best), Z(best)], radius: ROOM.clearing[room.place.kind] ?? 0, node: addNode(best, 'place') }
  }
  let cave = null
  if (room.cave !== undefined) {
    const cands = []
    for (let k = 0; k < N; k++) if (inside[k] && !isDrop[k] && sd[k] > bandMax + 2 && sd[k] < bandMax + 4 && R[k] === 0) cands.push(k)
    const k = cands.reduce((m, q) => (exitFar(q) > exitFar(m) ? q : m), cands[0])
    if (k === undefined) throw new Error(`room ${id}: no wall for its cave mouth`)
    const back = toOut.near[k]
    const ux = X(back) - X(k), uz = Z(back) - Z(k), ul = Math.hypot(ux, uz)
    const depth = ROOM.border[0] - 1.5
    cave = { id: room.cave, inner: [X(k), Z(k)], mouth: [X(k) + (ux / ul) * (bandMax + 2 - depth), Z(k) + (uz / ul) * (bandMax + 2 - depth)], node: addNode(k, 'cave') }
  }
  const occupied = nodes.map((nd) => nd.k)
  const wayMin = bandMax + clearance + pathHalf + 2
  for (let tries = 0; tries < 4000; tries++) {
    const k = (rand() * N) | 0
    if (sd[k] < wayMin || R[k] > 0) continue
    if (occupied.some((q) => Math.hypot(X(q) - X(k), Z(q) - Z(k)) < spacing)) continue
    occupied.push(k)
    addNode(k, 'way', { glade: rand() < ROOM.gladeOdds ? range(ROOM.glade, rand()) : 0 })
  }

  // Edges: the shortest tree over straight-line lengths, jittered, plus some short loops.
  const pairs = []
  for (let a = 0; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) pairs.push([Math.hypot(X(nodes[a].k) - X(nodes[b].k), Z(nodes[a].k) - Z(nodes[b].k)) * (0.8 + 0.4 * rand()), a, b])
  pairs.sort((p, q) => p[0] - q[0])
  const parent = nodes.map((_, i) => i)
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])))
  const links = []
  for (const [d, a, b] of pairs) {
    if (find(a) !== find(b)) { parent[find(a)] = find(b); links.push([a, b, false]) } else if (d < 1.5 * spacing && rand() < loopOdds) links.push([a, b, true])
  }

  // Each link is routed over the floor: noisy costs make paths wander, walking an existing path is cheaper so they share trunks, and rivers are crossed only when they must be.
  const cost = new Float32Array(N)
  for (let k = 0; k < N; k++) cost[k] = sd[k] < 0.5 ? Infinity : 1 + 2.2 * n01(X(k), Z(k), 30, 3) + (sd[k] < bandMax + 2 ? 25 : 0) + R[k] * 400
  for (const ex of exits) for (const k of [ex.p0, ex.p1]) cost[k] = 1
  const pathMask = new Uint8Array(N)
  const paths = []
  const dist = new Float32Array(N), prev = new Int32Array(N)
  for (const [a, b, loop] of links) {
    const src = nodes[a].k, dst = nodes[b].k
    dist.fill(Infinity); prev.fill(-1)
    const heap = new Heap()
    const hx = X(dst), hz = Z(dst)
    dist[src] = 0; heap.push(0, src)
    while (heap.size) {
      const [, k] = heap.pop()
      if (k === dst) break
      const i = k % w, j = (k / w) | 0
      for (const [di, dj, len] of N8) {
        const a2 = i + di, b2 = j + dj
        if (a2 < 0 || b2 < 0 || a2 >= w || b2 >= h) continue
        const q = b2 * w + a2
        const nd = dist[k] + len * cost[q]
        if (nd < dist[q]) { dist[q] = nd; prev[q] = k; heap.push(nd + 0.5 * Math.hypot(X(q) - hx, Z(q) - hz) / g, q) }
      }
    }
    if (prev[dst] < 0 && src !== dst) throw new Error(`room ${id}: no floor route between path nodes ${a} and ${b}`)
    const cells = [dst]
    while (cells.at(-1) !== src) cells.push(prev[cells.at(-1)])
    cells.reverse()
    for (const k of cells) cost[k] = Math.min(cost[k], 0.6)
    paths.push({ a, b, loop, cells, pts: chaikin(cells.map((k) => [X(k), Z(k)]), 2) })
  }
  for (const p of paths) for (let s = 1; s < p.pts.length; s++) stampSegment(pathMask, w, h, (p.pts[s - 1][0] - x0) / g, (p.pts[s - 1][1] - z0) / g, (p.pts[s][0] - x0) / g, (p.pts[s][1] - z0) / g, pathHalf / g)
  for (const ex of exits) {
    if (ex.dir === 'up') continue
    stampSegment(pathMask, w, h, (ex.inner[0] - x0) / g, (ex.inner[1] - z0) / g, (ex.door[0] - x0) / g, (ex.door[1] - z0) / g, pathHalf / g)
    if (ex.dir === 'both') stampSegment(pathMask, w, h, (ex.door[0] - x0) / g, (ex.door[1] - z0) / g, (ex.out[0] - x0) / g, (ex.out[1] - z0) / g, pathHalf / g)
  }
  if (cave) stampSegment(pathMask, w, h, (cave.inner[0] - x0) / g, (cave.inner[1] - z0) / g, (cave.mouth[0] - x0) / g, (cave.mouth[1] - z0) / g, 1.5 / g)
  const dPath = edt(pathMask, w, h).dist
  for (let k = 0; k < N; k++) dPath[k] *= g

  // Clearings keep blocks away from landmarks, glades and landings.
  const discs = []
  if (place?.radius) discs.push([...place.at, place.radius])
  for (const nd of nodes) if (nd.glade) discs.push([X(nd.k), Z(nd.k), nd.glade])
  for (const ex of exits) discs.push([...ex.inner, 8])
  const clear = new Float32Array(N)
  for (let k = 0; k < N; k++) for (const [cx, cz, r] of discs) clear[k] = Math.max(clear[k], 1 - smoothstep(r - 4, r + 4, Math.hypot(X(k) - cx, Z(k) - cz)))

  // The bands. V = 1 + Hi or 1 - Lo, whichever source is stronger, so a wall meeting a trench leaves no floor node between them.
  const walled = labyrinth ? 1.1 : ROOM.walled[room.biome]
  const pitT = 0.5 - 1.1 * ROOM.pitOdds[room.biome]
  const V = new Float32Array(N), Hh = new Float32Array(N), Hl = new Float32Array(N), hiWall = new Float32Array(N), loRiver = new Float32Array(N)
  for (let k = 0; k < N; k++) {
    const x = X(k), z = Z(k)
    const bw = range(ROOM.border, n01(x, z, 80, 11))
    let carve = 0, carveHi = 0
    for (const ex of exits) {
      if (ex.dir === 'up') continue
      const d = Math.min(segDist(x, z, ...ex.inner, ...ex.door), ex.dir === 'both' ? segDist(x, z, ...ex.door, ...ex.out) : Infinity)
      const c = 1 - smoothstep(ROOM.exitHalf, ROOM.exitHalf + 3, d - 1.5 * noise.simplex2(x / 9, z / 9))
      if (ex.dir === 'both') carve = Math.max(carve, c)
      carveHi = Math.max(carveHi, c)
    }
    if (cave) carveHi = Math.max(carveHi, 1 - smoothstep(1.8, 3, segDist(x, z, ...cave.inner, ...cave.mouth)))
    const r = R[k]
    let hiB = 0, loB = 0
    if (isDrop[k]) loB = Math.max(0, Math.min(1, (1.5 - sd[k]) / 2 + 0.5)) * (1 - carve)
    else hiB = Math.max(0, Math.min(1, (bw - sd[k]) / 3 + 0.5)) * (1 - carveHi) * (1 - r)
    const c0 = clearance + 2 * n01(x, z, 40, 5)
    const block = smoothstep(c0, c0 + 4, dPath[k]) * smoothstep(-0.25, 0.15, noise.fbm(x / 90 + 7, z / 90, 2) + walled - 0.6) * (1 - clear[k]) * (1 - r) * (sd[k] > 0 ? 1 : 0)
    const p = smoothstep(pitT - 0.05, pitT + 0.05, noise.fbm(x / 70 + 31, z / 70, 2)) * smoothstep(bandMax + 8, bandMax + 16, sd[k])
    const hiO = block * (1 - p), loO = block * p
    const hi = Math.max(hiB, hiO), lo = Math.max(loB, loO, r)
    V[k] = hi >= lo ? 1 + hi : 1 - lo
    hiWall[k] = hiB >= hiO ? 1 : 0
    loRiver[k] = r >= Math.max(loB, loO) && r > 0 ? 1 : 0

    const fade = 1 - smoothstep(ROOM.fadeIn, ROOM.fadeOut, -sd[k])
    const Fin = sd[k] < 0 ? F[toIn.near[k]] : F[k]
    const wallTop = lerp(-0.5, Math.max(F[k], Fin) - F[k] + range(ROOM.wall, n01(x, z, 50, 13)), fade)
    const mesaTop = range(ROOM.mesa, n01(x, z, 35, 17))
    Hh[k] = F[k] + (hiB + hiO > 0 ? (hiB * wallTop + hiO * mesaTop) / (hiB + hiO) : mesaTop)
    const dropBot = lerp(0.5, F[k] - Math.min(F[k] - 0.5, Fin - ROOM.drop), fade)
    const pitBot = range(ROOM.pit, n01(x, z, 30, 19))
    const sum = loB + loO + r
    Hl[k] = F[k] - (sum > 0 ? (loB * dropBot + loO * pitBot + r * ROOM.trench) / sum : pitBot)
  }
  // Blend weights and floor slope can sag a step under the sheer minimum; measure it against the highest (lowest) neighbouring floor.
  const Hh0 = Hh.slice(), Hl0 = Hl.slice()
  for (let k = 0; k < N; k++) {
    if (sd[k] <= 0 || (V[k] >= 0.5 && V[k] <= 1.5)) continue
    const x = k % w, z = (k / w) | 0
    let fMax = F[k], fMin = F[k]
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = x + dx, b = z + dz
      if (a < 0 || b < 0 || a >= w || b >= h) continue
      fMax = Math.max(fMax, F[b * w + a]); fMin = Math.min(fMin, F[b * w + a])
    }
    if (V[k] > 1.5) Hh[k] = Math.max(Hh0[k], fMax + ROOM.minStep)
    else Hl[k] = Math.min(Hl0[k], fMin - (loRiver[k] ? ROOM.minBank : ROOM.minStep))
  }

  // Walkable: floor-band nodes inside, plus bridges where paths cross a river.
  const walk = new Uint8Array(N)
  for (let k = 0; k < N; k++) walk[k] = V[k] > 0.5 && V[k] < 1.5 && sd[k] > -45 ? 1 : 0
  const bridges = []
  for (const p of paths) {
    let run = null
    for (let s = 0; s < p.cells.length; s++) {
      const k = p.cells[s]
      if (V[k] < 0.5 && loRiver[k]) { run ??= s } else if (run !== null) {
        const a = p.cells[Math.max(0, run - 2)], b = p.cells[Math.min(p.cells.length - 1, s + 1)]
        const mid = [(X(a) + X(b)) / 2, (Z(a) + Z(b)) / 2]
        // Paths that share a trunk share its bridge.
        if (!bridges.some((br) => Math.hypot(br.mid[0] - mid[0], br.mid[1] - mid[1]) < 12)) {
          bridges.push({ from: [X(a), F[a], Z(a)], to: [X(b), F[b], Z(b)], mid, width: Math.max(2.4, pathHalf * 1.4) })
          stampSegment(walk, w, h, a % w, (a / w) | 0, b % w, (b / w) | 0, 1)
        }
        run = null
      }
    }
  }

  const props = placeProps(room, { w, h, g, X, Z, V, F, Hh, sd, dPath, clear, R, place, rand, noise })
  const plan = {
    id, seed: room.seed, biome: room.biome, overgrowth: room.overgrowth, level: room.level, place, cave,
    g, w, h, x0, z0, sd, F, V, Hh, Hl, hiWall, loRiver, dPath, walk, wet: !!ROOM.wet[room.biome],
    exits, nodes: nodes.map((nd) => ({ ...nd, at: [X(nd.k), Z(nd.k)] })), paths, bridges, falls, ...props,
    params: { spacing, pathHalf, clearance, loopOdds, walled },
  }
  plan.ms = performance.now() - t0
  return plan
}

function chaikin(pts, iterations) {
  for (let it = 0; it < iterations; it++) {
    if (pts.length < 3) return pts
    const out = [pts[0]]
    for (let p = 0; p < pts.length - 1; p++) {
      const [ax, az] = pts[p], [bx, bz] = pts[p + 1]
      out.push([0.75 * ax + 0.25 * bx, 0.75 * az + 0.25 * bz], [0.25 * ax + 0.75 * bx, 0.25 * az + 0.75 * bz])
    }
    out.push(pts.at(-1))
    pts = out
  }
  return pts
}

/** Trees by overgrowth on the floor and on block tops, boulders, and the canopy each tree throws over the floor. */
function placeProps(room, { w, h, g, X, Z, V, F, Hh, sd, dPath, clear, R, place, rand, noise }) {
  const N = w * h
  const og = room.overgrowth
  const spacing = lerp(16, 3.2, og)
  const height = ROOM.treeHeight[room.biome]
  const trees = [], rocks = []
  const canopy = new Float32Array(N)
  const xs = X(0), zs = Z(0), W = (w - 1) * g, H = (h - 1) * g
  for (let z = 0; z < H; z += spacing) {
    for (let x = 0; x < W; x += spacing) {
      const px = xs + x + rand() * spacing, pz = zs + z + rand() * spacing
      const k = Math.min(h - 1, Math.round((pz - zs) / g)) * w + Math.min(w - 1, Math.round((px - xs) / g))
      if (sd[k] < -40 || R[k] > 0) continue
      const thick = 0.5 + 0.5 * noise.fbm(px / 60 + 3, pz / 60, 2)
      let y
      if (V[k] > 0.6 && V[k] < 1.4) {
        if (dPath[k] < 1.5 || rand() > 0.9 * (1 - clear[k] * 0.85) * (0.4 + 0.6 * thick)) continue
        y = F[k]
      } else if (V[k] > 1.6) {
        if (rand() > 0.35 + 0.4 * og) continue
        y = Hh[k]
      } else continue
      const s = 0.7 + 0.7 * rand()
      trees.push(px, y, pz, s)
      const rc = (0.35 * height * s) / g, ci = Math.round((px - xs) / g), cj = Math.round((pz - zs) / g)
      for (let dj = -Math.ceil(rc); dj <= rc; dj++) for (let di = -Math.ceil(rc); di <= rc; di++) {
        const i = ci + di, j = cj + dj
        if (i >= 0 && j >= 0 && i < w && j < h && di * di + dj * dj <= rc * rc) canopy[j * w + i] += 0.6
      }
    }
  }
  for (let k = 0; k < N; k++) canopy[k] = Math.min(1, canopy[k])
  blur(canopy, w, h, 2)
  for (let z = 0; z < H; z += 11) {
    for (let x = 0; x < W; x += 11) {
      const px = xs + x + rand() * 11, pz = zs + z + rand() * 11
      const k = Math.min(h - 1, Math.round((pz - zs) / g)) * w + Math.min(w - 1, Math.round((px - xs) / g))
      if (sd[k] < 0 || !(V[k] > 0.6 && V[k] < 1.4) || dPath[k] < 1 || rand() > 0.22) continue
      if (place?.radius && Math.hypot(px - place.at[0], pz - place.at[1]) < place.radius) continue
      rocks.push(px, F[k], pz, 0.4 + 1.6 * rand() ** 2)
    }
  }
  return { trees: Float32Array.from(trees), rocks: Float32Array.from(rocks), canopy, treeHeight: height }
}
