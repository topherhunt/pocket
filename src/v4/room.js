import { mulberry32 } from '../sim/mathx.js'
import { hash32 } from '../sim/score.js'
import { Noise } from '../sim/noise.js'
import { blur, edt, segDist, smoothstep, stampSegment } from './fields.js'
import { Heap } from './graph.js'

// One room (bible §8): the room's macro region shrunk about its centroid to a target area, on a grid of three bands -- low (drops, rivers, water, ravines, hollows), floor, high (the border wall, rock walls, ledges) -- picked by the scalar V, plus a height per band. The macro places the border, exits, rivers and the land beyond; the floor inside is the biome's own relief. A path graph of at most 30 nodes links exits, landmark, feature and hidden spots; barrier strokes and blobs then break the open floor into lobes without cutting a path. Three-free.

export const ROOM = {
  cell: 2, margin: 80,
  area: { forest: [3, 6], jungle: [2.5, 5], swamp: [4, 8], snow: [4, 7], canyon: [3, 6], desert: [7, 12] }, // ha
  placeArea: { town: 10, settlement: 7, labyrinth: 6, vault: 5, wreck: 5 },
  // Floor relief inside: amplitude (m) and scale (m), and the share of the macro slope it keeps.
  relief: { forest: [2.5, 45], jungle: [2.2, 35], swamp: [0.6, 40], snow: [3, 55], canyon: [1.2, 50], desert: [1.6, 90] },
  tilt: { forest: 0.5, jungle: 0.4, swamp: 0.15, snow: 0.6, canyon: 0.3, desert: 0 },
  // Outside the border the surface eases back to the macro height so it tucks under the backdrop; nothing is meshed past `keep`.
  fadeIn: 15, fadeOut: 50, keep: 70,
  border: [4, 9], wall: [5, 12], mesa: [4.5, 8], ledge: [3.4, 4.6], pit: [4, 7], drop: 8, trench: 3.5, waterBed: 2.4, waterBelow: 1.2,
  dropStep: 12, // a neighbour this much lower than the room along their border is a cliff edge, not a wall
  minStep: 3.2, minBank: 2.2, // sheer minimum from floor to any wall, ledge, pit or drop, and to a river or pond bed
  maxNodes: 30, spacing: [38, 55], labyrinthSpacing: 24,
  pathHalf: [1.6, 2.6], exitHalf: 3.5, clearance: [2, 5], // clearance: labyrinth walls from the path
  loopOdds: [0.2, 0.5], gladeOdds: 0.25, glade: [8, 14],
  clearing: { town: 32, settlement: 22, wreck: 18, vault: 16, tree: 12, skeleton: 16, stones: 10, treasure: 5, lair: 11, landing: 8 },
  feature: {
    forest: { tree: 3, lake: 2, stones: 1, skeleton: 0.5 }, jungle: { tree: 3, stones: 1.5, lake: 1.5 }, swamp: { tree: 2, lake: 1, stones: 1, skeleton: 1 },
    snow: { skeleton: 2, stones: 2, lake: 1, tree: 1 }, canyon: { skeleton: 2, stones: 2, tree: 0.5, lake: 0.5 }, desert: { skeleton: 3, stones: 2, lake: 0.5 },
  },
  lake: [12, 22],
  // Barrier strokes per ha of floor and the odds of each kind; ledges and hollows per ha. Hedges and tumbles are props on the floor band, the rest are bands.
  barrier: {
    forest: { perHa: 3.2, kinds: { hedge: 3, tumble: 2, ravine: 1, water: 1, wall: 0.3 }, ledges: 0.5, hollows: 0.25 },
    jungle: { perHa: 3.6, kinds: { hedge: 4, water: 1.5, tumble: 1, ravine: 1, wall: 0.25 }, ledges: 0.4, hollows: 0.25 },
    swamp: { perHa: 2.8, kinds: { water: 4, hedge: 1.5, tumble: 0.5, ravine: 0.3 }, ledges: 0.15, hollows: 0.4 },
    snow: { perHa: 2.6, kinds: { tumble: 3, ravine: 2, wall: 0.5, hedge: 0.5, water: 0.5 }, ledges: 0.5, hollows: 0.3 },
    canyon: { perHa: 3, kinds: { ravine: 3, tumble: 2.5, wall: 0.8, water: 0.5 }, ledges: 0.8, hollows: 0.3 },
    desert: { perHa: 0.9, kinds: { tumble: 2, ravine: 1.5, wall: 0.6, hedge: 0.3 }, ledges: 0.4, hollows: 0.15 },
  },
  half: { hedge: [1.8, 3], tumble: [3, 5], ravine: [3.5, 6], water: [4, 7], wall: [2.5, 4.5] },
  strokeLen: [40, 100], blobR: [6, 12], gap: 2.5, // gap: barrier edge to any path, spur or clearing
  treeHeight: { forest: 9, jungle: 12, swamp: 7, snow: 8, canyon: 5, desert: 3 },
}
export const HI = { border: 1, wall: 2, ledge: 3 }
export const LO = { drop: 1, river: 2, water: 3, ravine: 4, hollow: 5 }
/** walk: 0 not standable, else the level you stand on; the teleport arc may hop between levels only up or down a ledge or hollow. */
export const WALK = { floor: 1, ledge: 2, hollow: 3 }

const lerp = (a, b, t) => a + (b - a) * t
const range = ([a, b], t) => a + (b - a) * t
const N8 = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]]

export function planRoom(graph, macro, id, { cell = ROOM.cell } = {}) {
  const t0 = performance.now()
  const room = graph.rooms[id]
  const rand = mulberry32(room.seed)
  const noise = new Noise(hash32(room.seed, 0x2001))
  const n01 = (x, z, s, o = 0, oct = 2) => 0.5 + 0.5 * noise.fbm(x / s + o, z / s - o, oct)
  const pickW = (weights) => {
    const e = Object.entries(weights)
    let t = rand() * e.reduce((s, [, v]) => s + v, 0)
    for (const [k, v] of e) if ((t -= v) < 0) return k
    return e.at(-1)[0]
  }
  const g = cell
  const M = macro.n, mc = macro.cell
  const labyrinth = room.place?.kind === 'labyrinth'
  const corridor = !room.place

  // Room point p stands for macro point c + (p - c) / s, and heights scale about the room's mean the same way, so the skyline keeps its angle from the centre.
  const want = (corridor ? range(ROOM.area[room.biome], rand()) : ROOM.placeArea[room.place.kind]) * 1e4
  if (!want) throw new Error(`room ${id}: no area for ${room.place?.kind}`)
  const s = Math.min(1, Math.max(0.2, Math.sqrt(want / room.area)))
  const [cx, cz] = room.centroid, base = room.height.mean
  const toMacro = (x, z) => [cx + (x - cx) / s, cz + (z - cz) / s]
  const toRoom = (x, z) => [cx + (x - cx) * s, cz + (z - cz) * s]

  let i0 = M, i1 = -1, j0 = M, j1 = -1
  for (let k = 0; k < M * M; k++) {
    if (graph.label[k] !== id) continue
    const i = k % M, j = (k / M) | 0
    i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j)
  }
  const [bx0, bz0] = toRoom(macro.x(i0) - mc / 2, macro.z(j0) - mc / 2), [bx1, bz1] = toRoom(macro.x(i1) + mc / 2, macro.z(j1) + mc / 2)
  const x0 = bx0 - ROOM.margin, z0 = bz0 - ROOM.margin
  const w = Math.ceil((bx1 + ROOM.margin - x0) / g) + 1
  const h = Math.ceil((bz1 + ROOM.margin - z0) / g) + 1
  const N = w * h
  const X = (k) => x0 + (k % w) * g, Z = (k) => z0 + ((k / w) | 0) * g
  const nodeAt = (x, z) => Math.min(h - 1, Math.max(0, Math.round((z - z0) / g))) * w + Math.min(w - 1, Math.max(0, Math.round((x - x0) / g)))
  const labelAt = (x, z) => graph.label[macro.texel(...toMacro(x, z))]
  const mine = (i, j) => (i >= 0 && j >= 0 && i < M && j < M && graph.label[j * M + i] === id ? 1 : 0)
  const indicator = (x, z) => {
    const [mx, mz] = toMacro(x, z)
    const fx = (mx - macro.origin) / mc, fz = (mz - macro.origin) / mc
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j
    return (mine(i, j) * (1 - u) + mine(i + 1, j) * u) * (1 - v) + (mine(i, j + 1) * (1 - u) + mine(i + 1, j + 1) * u) * v
  }

  // Inside, and the signed distance to the border (positive inside).
  const inside = new Uint8Array(N), outside = new Uint8Array(N)
  for (let k = 0; k < N; k++) {
    const x = X(k), z = Z(k)
    inside[k] = indicator(x, z) + 0.18 * noise.fbm(x / 45, z / 45, 2) > 0.5 ? 1 : 0
  }
  // Shrinking can pinch a narrow neck shut: specks go, and each larger piece is joined to the main one by a new neck.
  const piece = new Int32Array(N).fill(-1), sizes = []
  for (let k0 = 0; k0 < N; k0++) {
    if (!inside[k0] || piece[k0] >= 0) continue
    const q = [k0]
    piece[k0] = sizes.length
    let n = 0
    while (q.length) {
      const k = q.pop(), i = k % w
      n++
      for (const n2 of [i > 0 ? k - 1 : -1, i < w - 1 ? k + 1 : -1, k - w, k + w]) if (n2 >= 0 && n2 < N && inside[n2] && piece[n2] < 0) { piece[n2] = sizes.length; q.push(n2) }
    }
    sizes.push(n)
  }
  const main = sizes.indexOf(Math.max(...sizes))
  const isMain = new Uint8Array(N)
  for (let k = 0; k < N; k++) isMain[k] = piece[k] === main ? 1 : 0
  const toMain = edt(isMain, w, h)
  for (let p = 0; p < sizes.length; p++) {
    if (p === main) continue
    if (sizes[p] * g * g < 600) { for (let k = 0; k < N; k++) if (piece[k] === p) inside[k] = 0; continue }
    let best = -1
    for (let k = 0; k < N; k++) if (piece[k] === p && (best < 0 || toMain.dist[k] < toMain.dist[best])) best = k
    const m = toMain.near[best]
    stampSegment(inside, w, h, best % w, (best / w) | 0, m % w, (m / w) | 0, 6 / g)
  }
  for (let k = 0; k < N; k++) outside[k] = 1 - inside[k]
  const toOut = edt(outside, w, h), toIn = edt(inside, w, h)
  const sd = new Float32Array(N)
  for (let k = 0; k < N; k++) sd[k] = inside[k] ? toOut.dist[k] * g : -toIn.dist[k] * g
  let floorCells = 0
  for (let k = 0; k < N; k++) floorCells += inside[k]
  const floorHa = (floorCells * g * g) / 1e4

  // Floor: the scaled macro height outside, the biome's relief (keeping some of the macro slope) inside.
  const F = new Float32Array(N)
  for (let k = 0; k < N; k++) F[k] = base + (macro.heightAt(...toMacro(X(k), Z(k))) - base) * s
  const raw = F.slice()
  blur(F, w, h, Math.round(8 / g))
  // The far margin goes back to the raw macro height, under the backdrop: the blur rides above it on steep ground and pokes through as shards.
  for (let k = 0; k < N; k++) F[k] = lerp(F[k], raw[k], smoothstep(ROOM.fadeIn, ROOM.fadeOut, -sd[k]))
  const [amp, wave] = ROOM.relief[room.biome], tilt = ROOM.tilt[room.biome]
  for (let k = 0; k < N; k++) F[k] = lerp(F[k], base + tilt * (F[k] - base) + amp * noise.fbm(X(k) / wave, Z(k) / wave, 3), smoothstep(-ROOM.fadeIn, ROOM.fadeIn, sd[k]))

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
    const c = nodeAt(x, z), R = Math.ceil(120 / g)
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
    const p0 = nearestInside(...toRoom(...e.at))
    const p1 = climbIn(p0, bandMax + 6)
    const ux = X(p0) - X(p1), uz = Z(p0) - Z(p1), ul = Math.hypot(ux, uz) || 1
    const out = [X(p0) + (ux / ul) * 40, Z(p0) + (uz / ul) * 40]
    return { edge: eid, kind: e.kind, to, dir, lock: e.lock, door: [X(p0), Z(p0)], inner: [X(p1), Z(p1)], out, p0, p1 }
  })
  // A drop exit is a cliff edge whatever the neighbour's height.
  for (const ex of exits) if (ex.dir === 'down') for (let k = 0; k < N; k++) if (outside[k] && Math.hypot(X(k) - ex.door[0], Z(k) - ex.door[1]) < 16) isDrop[k] = 1
  for (let k = 0; k < N; k++) if (inside[k]) isDrop[k] = isDrop[toOut.near[k]]

  // Rivers: centrelines (scaled, widths kept) with their half-widths, and where each crosses the border.
  const riverLine = new Uint8Array(N), riverHalf = new Float32Array(N)
  const crossings = []
  for (const raw of macro.rivers) {
    const pts = raw.map(([x, z, rw]) => [...toRoom(x, z), rw])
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

  // The path graph: exits, the landmark, a cave mouth, a corridor's feature, then waypoints up to the node cap less the hidden spots to come.
  const nodes = []
  const addNode = (k, kind, extra = {}) => { nodes.push({ k, kind, ...extra }); return nodes.length - 1 }
  for (const [ei, ex] of exits.entries()) ex.node = addNode(ex.p1, 'exit', { exit: ei })
  const exitFar = (k) => Math.min(...exits.map((ex) => Math.hypot(X(k) - ex.door[0], Z(k) - ex.door[1])))
  const bestCell = (ok, score) => {
    let best = -1, top = -Infinity
    for (let k = 0; k < N; k++) {
      if (!ok(k)) continue
      const v = score(k)
      if (v > top) { top = v; best = k }
    }
    return best
  }
  let place = null
  if (room.place) {
    const best = bestCell((k) => sd[k] >= bandMax + 6 && R[k] === 0, (k) => (room.place.kind === 'wreck' ? (isDrop[k] && dropTo.has(-1) && sd[k] < bandMax + 16 ? 100 : 0) + rand() : sd[k] + 0.05 * exitFar(k)))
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
  const lake = new Float32Array(N)
  let feature = null
  if (corridor) {
    const kind = pickW(ROOM.feature[room.biome])
    const c = bestCell((k) => sd[k] >= bandMax + 10 && R[k] === 0, (k) => sd[k] * (0.7 + 0.6 * rand()))
    if (c < 0) throw new Error(`room ${id}: no ground for its ${kind}`)
    let at = c, radius = ROOM.clearing[kind]
    if (kind === 'lake') {
      radius = Math.max(8, Math.min(range(ROOM.lake, rand()), sd[c] - bandMax - 10))
      for (let k = 0; k < N; k++) lake[k] = 1 - smoothstep(radius - 1.5, radius + 1.5, Math.hypot(X(k) - X(c), Z(k) - Z(c)) + 2.5 * noise.simplex2(X(k) / 14, Z(k) / 14))
      // The lake's node stands on its shore.
      const a0 = rand() * Math.PI * 2
      at = -1
      for (let t = 0; t < 12 && at < 0; t++) {
        const k = nodeAt(X(c) + Math.cos(a0 + t * 0.52) * (radius + 6), Z(c) + Math.sin(a0 + t * 0.52) * (radius + 6))
        if (sd[k] > bandMax + 4 && R[k] === 0 && lake[k] === 0) at = k
      }
      if (at < 0) throw new Error(`room ${id}: no shore for its lake`)
    }
    feature = { kind, at: [X(c), Z(c)], radius, node: addNode(at, 'feature') }
  }
  const hiddenCount = corridor ? 3 + (rand() < 0.4 ? 1 : 0) : 1 // treasures, plus a corridor's lair
  const spacing = labyrinth ? ROOM.labyrinthSpacing : range(ROOM.spacing, rand())
  const pathHalf = labyrinth ? ROOM.pathHalf[0] : range(ROOM.pathHalf, rand() * (1 - 0.6 * room.overgrowth))
  const loopOdds = range(ROOM.loopOdds, 1 - room.overgrowth)
  const wayMin = bandMax + pathHalf + 6
  const occupied = nodes.map((nd) => nd.k)
  for (let tries = 0; tries < 4000 && nodes.length < ROOM.maxNodes - hiddenCount; tries++) {
    const k = (rand() * N) | 0
    if (sd[k] < wayMin || R[k] > 0 || lake[k] > 0) continue
    if (occupied.some((q) => Math.hypot(X(q) - X(k), Z(q) - Z(k)) < spacing)) continue
    occupied.push(k)
    addNode(k, 'way', { glade: rand() < ROOM.gladeOdds ? range(ROOM.glade, rand()) : 0 })
  }

  // Links: the shortest tree over straight-line lengths, jittered, plus some short loops.
  const pairs = []
  for (let a = 0; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) pairs.push([Math.hypot(X(nodes[a].k) - X(nodes[b].k), Z(nodes[a].k) - Z(nodes[b].k)) * (0.8 + 0.4 * rand()), a, b])
  pairs.sort((p, q) => p[0] - q[0])
  const parent = nodes.map((_, i) => i)
  const find = (x) => (parent[x] === x ? x : (parent[x] = find(parent[x])))
  const links = []
  for (const [d, a, b] of pairs) {
    if (find(a) !== find(b)) { parent[find(a)] = find(b); links.push([a, b, false]) } else if (d < 1.5 * spacing && rand() < loopOdds) links.push([a, b, true])
  }

  // Each link is routed over the floor: noisy costs make paths wander, walking an existing path is cheaper so they share trunks, and rivers and lakes are crossed only when they must be.
  const cost = new Float32Array(N)
  for (let k = 0; k < N; k++) cost[k] = sd[k] < 0.5 ? Infinity : 1 + 2.2 * n01(X(k), Z(k), 30, 3) + (sd[k] < bandMax + 2 ? 25 : 0) + R[k] * 400 + lake[k] * 400
  for (const ex of exits) for (const k of [ex.p0, ex.p1]) cost[k] = 1
  const dist = new Float32Array(N), prev = new Int32Array(N)
  const route = (src, isDst, hx, hz) => {
    dist.fill(Infinity); prev.fill(-1)
    const heap = new Heap()
    dist[src] = 0; heap.push(0, src)
    while (heap.size) {
      const [, k] = heap.pop()
      if (isDst(k)) {
        const back = [k]
        while (back.at(-1) !== src) back.push(prev[back.at(-1)])
        // A diagonal step gets its cheaper corner, so a path's cells join edge to edge: a corner-only join pinches shut between a bank and a wall.
        const cells = []
        for (const c of back.reverse()) {
          const b = cells.at(-1)
          if (b !== undefined && b % w !== c % w && ((b / w) | 0) !== ((c / w) | 0)) {
            const p1 = ((b / w) | 0) * w + (c % w), p2 = ((c / w) | 0) * w + (b % w)
            cells.push(cost[p1] <= cost[p2] ? p1 : p2)
          }
          cells.push(c)
        }
        return cells
      }
      const i = k % w, j = (k / w) | 0
      for (const [di, dj, len] of N8) {
        const a2 = i + di, b2 = j + dj
        if (a2 < 0 || b2 < 0 || a2 >= w || b2 >= h) continue
        const q = b2 * w + a2
        const nd = dist[k] + len * cost[q]
        if (nd < dist[q]) { dist[q] = nd; prev[q] = k; heap.push(nd + (hx === undefined ? 0 : (0.5 * Math.hypot(X(q) - hx, Z(q) - hz)) / g), q) }
      }
    }
    throw new Error(`room ${id}: no floor route from (${X(src).toFixed(0)}, ${Z(src).toFixed(0)})`)
  }
  const stampPts = (mask, pts, half) => { for (let s = 1; s < pts.length; s++) stampSegment(mask, w, h, (pts[s - 1][0] - x0) / g, (pts[s - 1][1] - z0) / g, (pts[s][0] - x0) / g, (pts[s][1] - z0) / g, half / g) }
  const paths = []
  for (const [a, b, loop] of links) {
    const dst = nodes[b].k
    const cells = route(nodes[a].k, (k) => k === dst, X(dst), Z(dst))
    for (const k of cells) cost[k] = Math.min(cost[k], 0.6)
    paths.push({ a, b, loop, spur: false, cells, pts: chaikin(cells.map((k) => [X(k), Z(k)]), 2) })
  }
  const pathMask = new Uint8Array(N)
  for (const p of paths) { stampPts(pathMask, p.pts, pathHalf); for (const k of p.cells) pathMask[k] = 1 }
  for (const ex of exits) {
    if (ex.dir === 'up') continue
    stampPts(pathMask, [ex.inner, ex.door], pathHalf)
    if (ex.dir === 'both') stampPts(pathMask, [ex.door, ex.out], pathHalf)
  }
  if (cave) stampPts(pathMask, [cave.inner, cave.mouth], 1.5)
  const dPath = edt(pathMask, w, h).dist
  for (let k = 0; k < N; k++) dPath[k] *= g

  // Hidden spots, as far off the paths as the room allows, each reached by an unmarked spur: treasures (a nest or a chest) and a corridor's lair, a hard fight.
  const treasures = []
  let lair = null
  for (let t = 0; t < hiddenCount; t++) {
    const k = bestCell((k) => sd[k] >= bandMax + 6 && R[k] === 0 && lake[k] === 0 && nodes.every((nd) => Math.hypot(X(nd.k) - X(k), Z(nd.k) - Z(k)) > 30), (k) => dPath[k] * (0.6 + 0.8 * rand()))
    if (k < 0) throw new Error(`room ${id}: no room for hidden spot ${t}`)
    const isLair = corridor && t === 0
    const node = addNode(k, isLair ? 'lair' : 'treasure')
    if (isLair) lair = { at: [X(k), Z(k)], node }
    else treasures.push({ what: rand() < 0.5 ? 'nest' : 'chest', at: [X(k), Z(k)], node })
    const cells = route(k, (q) => pathMask[q] === 1)
    paths.push({ a: node, b: null, loop: false, spur: true, cells, pts: chaikin(cells.map((q) => [X(q), Z(q)]), 2) })
  }
  const openMask = pathMask.slice()
  for (const p of paths) if (p.spur) { stampPts(openMask, p.pts, 1.2); for (const k of p.cells) openMask[k] = 1 }
  const dOpen = edt(openMask, w, h).dist
  for (let k = 0; k < N; k++) dOpen[k] *= g

  // Clearings keep barriers and trees back from landmarks, features, hidden spots, glades and landings.
  const discs = []
  if (place?.radius) discs.push([...place.at, place.radius])
  if (feature) discs.push([...feature.at, feature.kind === 'lake' ? feature.radius + 4 : feature.radius])
  for (const t of treasures) discs.push([...t.at, ROOM.clearing.treasure])
  if (lair) discs.push([...lair.at, ROOM.clearing.lair])
  for (const nd of nodes) if (nd.glade) discs.push([X(nd.k), Z(nd.k), nd.glade])
  for (const ex of exits) discs.push([...ex.inner, ROOM.clearing.landing])
  const clear = new Float32Array(N)
  for (let k = 0; k < N; k++) for (const [dx, dz, r] of discs) clear[k] = Math.max(clear[k], 1 - smoothstep(r - 4, r + 4, Math.hypot(X(k) - dx, Z(k) - dz)))

  // Barriers: strokes that start far from any path, follow its contour with a wander (some bending out to the border, which closes off a lobe), and stop short of a path, a clearing or another barrier; then ledges and hollows as blobs.
  const S = { hedge: new Float32Array(N), tumble: new Float32Array(N), ravine: new Float32Array(N), water: new Float32Array(N), wall: new Float32Array(N), ledge: new Float32Array(N), hollow: new Float32Array(N) }
  const ledgeTop = new Float32Array(N), hollowDepth = new Float32Array(N)
  const waterY = new Float32Array(N)
  for (let k = 0; k < N; k++) waterY[k] = F[k] - ROOM.waterBelow
  const taken = new Uint8Array(N)
  const strokes = [], blobs = []
  const grad = (f, k) => {
    const i = Math.min(w - 2, Math.max(1, k % w)), j = Math.min(h - 2, Math.max(1, (k / w) | 0)), c = j * w + i
    const gx = f[c + 1] - f[c - 1], gz = f[c + w] - f[c - w], l = Math.hypot(gx, gz) || 1
    return [gx / l, gz / l]
  }
  const free = (k, need) => sd[k] > 0 && dOpen[k] >= need && clear[k] === 0 && !taken[k] && R[k] === 0 && lake[k] === 0
  const startAt = (need, minSd) => {
    let best = -1, top = -Infinity
    for (let t = 0; t < 300; t++) {
      const k = (rand() * N) | 0
      if (sd[k] < minSd || !free(k, need)) continue
      const v = dOpen[k] * (0.5 + rand())
      if (v > top) { top = v; best = k }
    }
    return best
  }
  const trace = (k0, heading, half, outward, maxLen) => {
    let x = X(k0), z = Z(k0), [hx, hz] = heading
    const pts = []
    const o = rand() * 100
    for (let len = 0; len <= maxLen; len += 3) {
      const k = nodeAt(x, z)
      if (dOpen[k] < half + ROOM.gap || clear[k] > 0 || R[k] > 0 || lake[k] > 0) break
      pts.push([x, z])
      if (sd[k] < bandMax * 0.5 || taken[k]) break // joined the border or another barrier
      let [tx, tz] = grad(dOpen, k)
      ;[tx, tz] = [-tz, tx]
      if (tx * hx + tz * hz < 0) { tx = -tx; tz = -tz }
      const [sx, sz] = grad(sd, k)
      const turn = 0.6 * noise.simplex2(x / 25 + o, z / 25)
      let nx = 0.55 * hx + 0.45 * (1 - outward) * tx - outward * sx, nz = 0.55 * hz + 0.45 * (1 - outward) * tz - outward * sz
      ;[nx, nz] = [nx * Math.cos(turn) - nz * Math.sin(turn), nx * Math.sin(turn) + nz * Math.cos(turn)]
      const nl = Math.hypot(nx, nz) || 1
      hx = nx / nl; hz = nz / nl
      x += hx * 3; z += hz * 3
    }
    return pts
  }
  const paint = (field, footprint, wob, set) => {
    let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity
    for (const [px, pz, r] of footprint) { a = Math.min(a, px - r - 3); b = Math.max(b, px + r + 3); c = Math.min(c, pz - r - 3); d = Math.max(d, pz + r + 3) }
    const ia = Math.max(0, Math.floor((a - x0) / g)), ib = Math.min(w - 1, Math.ceil((b - x0) / g)), ja = Math.max(0, Math.floor((c - z0) / g)), jb = Math.min(h - 1, Math.ceil((d - z0) / g))
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) {
      const k = j * w + i, x = X(k), z = Z(k)
      let e = Infinity
      for (let p = 0; p < footprint.length; p++) {
        const [px, pz, r] = footprint[p], [qx, qz] = footprint[Math.min(footprint.length - 1, p + 1)]
        e = Math.min(e, segDist(x, z, px, pz, qx, qz) - r)
      }
      const v = 1 - smoothstep(-1, 1, e + wob * noise.simplex2(x / 7 + 40, z / 7))
      if (v > field[k]) { field[k] = v; set?.(k) }
    }
  }
  const waterLevel = (field, from) => {
    let lo = Infinity
    for (let k = 0; k < N; k++) if (field[k] > 0.5 && from[k]) lo = Math.min(lo, F[k])
    return lo - ROOM.waterBelow
  }
  if (feature?.kind === 'lake') {
    const level = waterLevel(lake, lake)
    for (let k = 0; k < N; k++) if (lake[k] > 0) waterY[k] = Math.min(waterY[k], level)
  }
  if (!labyrinth) {
    const B = ROOM.barrier[room.biome]
    const count = Math.round(floorHa * B.perHa * (0.7 + 0.6 * rand()))
    for (let t = 0; t < count; t++) {
      const kind = pickW(B.kinds)
      const half = range(ROOM.half[kind], rand())
      const k0 = startAt(half + ROOM.gap + 6, bandMax + 4)
      if (k0 < 0) break
      const [tx, tz] = grad(dOpen, k0)
      const outward = rand() < 0.5 ? 0 : range([0.3, 0.7], rand())
      const ahead = trace(k0, [-tz, tx], half, outward, range(ROOM.strokeLen, rand()))
      const back = trace(k0, [tz, -tx], half, 0, range(ROOM.strokeLen, rand()))
      const pts = [...back.reverse(), ...ahead.slice(1)]
      if (pts.length < 5) continue
      // Ends taper so a barrier stops in a rounded tip, not a slab.
      const foot = pts.map(([x, z], i) => [x, z, half * Math.min(1, 0.45 + 0.2 * Math.min(i, pts.length - 1 - i))])
      const wet = new Uint8Array(kind === 'water' ? N : 0)
      paint(S[kind], foot, kind === 'hedge' ? 0.6 : 1.4, kind === 'water' ? (k) => { wet[k] = 1 } : null)
      if (kind === 'water') {
        const level = waterLevel(S.water, wet)
        for (let k = 0; k < N; k++) if (wet[k]) waterY[k] = Math.min(waterY[k], level)
      }
      stampPts(taken, pts, half + ROOM.gap)
      strokes.push({ kind, half, pts })
    }
    for (const [kind, perHa] of [['ledge', B.ledges], ['hollow', B.hollows]]) {
      const n = Math.round(floorHa * perHa * (0.6 + 0.8 * rand()))
      for (let t = 0; t < n; t++) {
        const k0 = startAt(ROOM.blobR[0] + ROOM.gap, bandMax + 6)
        if (k0 < 0) break
        const r = Math.min(range(ROOM.blobR, rand()), dOpen[k0] - ROOM.gap - 2)
        const y = range(ROOM.ledge, rand()) // a ledge's height, or a hollow's depth
        paint(S[kind], [[X(k0), Z(k0), r]], 3, (k) => { if (kind === 'ledge') ledgeTop[k] = y; else hollowDepth[k] = y })
        stampPts(taken, [[X(k0), Z(k0)], [X(k0), Z(k0)]], r + ROOM.gap)
        blobs.push({ kind, at: [X(k0), Z(k0)], r, y })
      }
    }
  }

  // The bands. V = 1 + hi or 1 - lo, whichever source is stronger, so a wall meeting a trench leaves no floor node between them.
  const clearance = range(ROOM.clearance, rand())
  const V = new Float32Array(N), Hh = new Float32Array(N), Hl = new Float32Array(N), hiKind = new Uint8Array(N), loKind = new Uint8Array(N)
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
    // A path squeezed through the border band (a narrow neck) notches it rather than being walled over.
    const keep = sd[k] > 0 ? smoothstep(0.5, 2.5, dOpen[k]) : 1
    let hiB = 0, loB = 0
    if (isDrop[k]) loB = Math.max(0, Math.min(1, (1.5 - sd[k]) / 2 + 0.5)) * (1 - carve) * keep
    else hiB = Math.max(0, Math.min(1, (bw - sd[k]) / 3 + 0.5)) * (1 - carveHi) * (1 - r) * keep
    let wall = S.wall[k]
    if (labyrinth) {
      const c0 = clearance + 2 * n01(x, z, 40, 5)
      wall = smoothstep(c0, c0 + 4, dPath[k]) * (1 - clear[k]) * (1 - r) * (sd[k] > 0 ? 1 : 0)
    }
    const water = Math.max(S.water[k], lake[k])
    const his = [hiB, wall, S.ledge[k]], los = [loB, r, water, S.ravine[k], S.hollow[k]]
    const hi = Math.max(...his), lo = Math.max(...los)
    V[k] = hi >= lo ? 1 + hi : 1 - lo
    hiKind[k] = hi > 0 ? his.indexOf(hi) + 1 : 0
    loKind[k] = lo > 0 ? los.indexOf(lo) + 1 : 0

    const fade = 1 - smoothstep(ROOM.fadeIn, ROOM.fadeOut, -sd[k])
    const Fin = sd[k] < 0 ? F[toIn.near[k]] : F[k]
    const wallTop = lerp(-0.5, Math.max(F[k], Fin) - F[k] + range(ROOM.wall, n01(x, z, 50, 13)), fade)
    const mesaTop = range(ROOM.mesa, n01(x, z, 35, 17))
    const hs = hiB + wall + S.ledge[k]
    Hh[k] = F[k] + (hs > 0 ? (hiB * wallTop + wall * mesaTop + S.ledge[k] * ledgeTop[k]) / hs : mesaTop)
    const dropBot = lerp(0.5, F[k] - Math.min(F[k] - 0.5, Fin - ROOM.drop), fade)
    const pitBot = range(ROOM.pit, n01(x, z, 30, 19))
    const ls = loB + r + water + S.ravine[k] + S.hollow[k]
    Hl[k] = F[k] - (ls > 0 ? (loB * dropBot + r * ROOM.trench + water * ROOM.waterBed + S.ravine[k] * pitBot + S.hollow[k] * hollowDepth[k]) / ls : pitBot)
    if (loKind[k] === LO.water) Hl[k] = Math.min(Hl[k], waterY[k] - 1.2)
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
    else Hl[k] = Math.min(Hl0[k], fMin - (loKind[k] === LO.river || loKind[k] === LO.water ? ROOM.minBank : ROOM.minStep))
  }

  // Standable: open floor inside (hedges and tumbles block it), ledge tops, hollow floors, and bridges where paths cross a river.
  const walk = new Uint8Array(N)
  for (let k = 0; k < N; k++) {
    if (sd[k] <= -45) continue
    if (V[k] > 0.5 && V[k] < 1.5) walk[k] = S.hedge[k] > 0.4 || S.tumble[k] > 0.4 ? 0 : WALK.floor
    else if (V[k] > 1.5 && hiKind[k] === HI.ledge) walk[k] = WALK.ledge
    else if (V[k] < 0.5 && loKind[k] === LO.hollow) walk[k] = WALK.hollow
  }
  const bridges = []
  for (const p of paths) {
    let run = null
    for (let s = 0; s < p.cells.length; s++) {
      const k = p.cells[s]
      if (V[k] < 0.5 && loKind[k] === LO.river) { run ??= s } else if (run !== null) {
        const a = p.cells[Math.max(0, run - 2)], b = p.cells[Math.min(p.cells.length - 1, s + 1)]
        const mid = [(X(a) + X(b)) / 2, (Z(a) + Z(b)) / 2]
        // Paths that share a trunk share its bridge.
        if (p.cells.slice(run, s).some((q) => !walk[q])) {
          bridges.push({ from: [X(a), F[a], Z(a)], to: [X(b), F[b], Z(b)], mid, width: Math.max(2.4, pathHalf * 1.4) })
          for (let t = Math.max(1, run - 1); t <= Math.min(p.cells.length - 1, s + 1); t++) {
            const c0 = p.cells[t - 1], c1 = p.cells[t]
            stampSegment(walk, w, h, c0 % w, (c0 / w) | 0, c1 % w, (c1 / w) | 0, 1, WALK.floor)
          }
        }
        run = null
      }
    }
  }

  const props = placeProps(room, { w, h, g, X, Z, V, F, Hh, sd, dOpen, clear, S, strokes, nodeAt, rand, noise })
  const plan = {
    id, seed: room.seed, biome: room.biome, overgrowth: room.overgrowth, level: room.level, place, cave, feature, treasures, lair,
    scale: s, centre: [cx, cz], base,
    g, w, h, x0, z0, sd, F, V, Hh, Hl, hiKind, loKind, waterY, dPath, walk,
    exits, nodes: nodes.map((nd) => ({ ...nd, at: [X(nd.k), Z(nd.k)] })), paths, bridges, falls, strokes, blobs, ...props,
    params: { floorHa, spacing, pathHalf, loopOdds },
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

/** Trees by overgrowth on the floor and on high tops, hedge bushes and tumble boulders along their strokes, loose boulders, and the canopy each tree throws over the floor. */
function placeProps(room, { w, h, g, X, Z, V, F, Hh, sd, dOpen, clear, S, strokes, nodeAt, rand, noise }) {
  const N = w * h
  const og = room.overgrowth
  const spacing = lerp(16, 3.2, og)
  const height = ROOM.treeHeight[room.biome]
  const trees = [], rocks = [], hedges = []
  const canopy = new Float32Array(N)
  const xs = X(0), zs = Z(0), W = (w - 1) * g, H = (h - 1) * g
  for (let z = 0; z < H; z += spacing) {
    for (let x = 0; x < W; x += spacing) {
      const px = xs + x + rand() * spacing, pz = zs + z + rand() * spacing
      const k = nodeAt(px, pz)
      if (sd[k] < -40 || S.hedge[k] > 0.2 || S.tumble[k] > 0.2) continue
      const thick = 0.5 + 0.5 * noise.fbm(px / 60 + 3, pz / 60, 2)
      let y
      if (V[k] > 0.6 && V[k] < 1.4) {
        if (dOpen[k] < 1.5 || rand() > 0.9 * (1 - clear[k] * 0.85) * (0.4 + 0.6 * thick)) continue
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
  for (const st of strokes) {
    if (st.kind !== 'hedge' && st.kind !== 'tumble') continue
    const step = st.kind === 'hedge' ? 1.6 : 2.2
    for (let p = 1; p < st.pts.length; p++) {
      const [ax, az] = st.pts[p - 1], [bx, bz] = st.pts[p]
      const len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len, nz = (bx - ax) / len
      for (let d = 0; d < len; d += step) {
        const t = d / len, lx = lerp(ax, bx, t), lz = lerp(az, bz, t)
        const rows = st.kind === 'hedge' ? (st.half > 1.8 ? [-0.45, 0.45] : [0]) : [(rand() - 0.5) * 1.4]
        for (const o of rows) {
          const px = lx + nx * o * st.half + (rand() - 0.5), pz = lz + nz * o * st.half + (rand() - 0.5)
          const k = nodeAt(px, pz)
          if (V[k] < 0.6 || V[k] > 1.4) continue
          if (st.kind === 'hedge') hedges.push(px, F[k], pz, 0.9 + 0.4 * rand())
          else rocks.push(px, F[k], pz, 1 + (st.half * 0.8 - 1) * rand())
        }
      }
    }
  }
  for (let z = 0; z < H; z += 11) {
    for (let x = 0; x < W; x += 11) {
      const px = xs + x + rand() * 11, pz = zs + z + rand() * 11
      const k = nodeAt(px, pz)
      if (sd[k] < 0 || !(V[k] > 0.6 && V[k] < 1.4) || dOpen[k] < 1 || clear[k] > 0.5 || rand() > 0.22) continue
      rocks.push(px, F[k], pz, 0.4 + 1.6 * rand() ** 2)
    }
  }
  return { trees: Float32Array.from(trees), rocks: Float32Array.from(rocks), hedges: Float32Array.from(hedges), canopy, treeHeight: height }
}
