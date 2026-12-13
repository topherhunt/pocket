// The v6 plan: the island as a mosaic of cells, each sea, rock, lake or part of a room (a gently tilted shelf), with the rooms joined into a walk graph. rasterize() paints any window of it as label, floor-height and border-distance rasters for the 3D field (field.js). Three-free.
import { makeWorld, BIOMES, HALF, CROWN, FEN, CANYON, KARST } from './world.js'
import { noise2, fbm2, ridged2, rng, clamp, lerp, smoothstep } from './noise.js'

export const SEA = 0, ROCK = 1 // label ids; rooms, lakes and trails are 2 + their index in plan.rooms
export const KIND = { SEA: 0, ROCK: 1, ROOM: 2, LAKE: 3, TRAIL: 4 }
export const RULES = { barrier: 6, hop: 2.2, softGap: 14, pull: 7, push: 9 } // metres: least cliff that bars the way; tallest step left open at a portal; largest level gap a portal may join; relaxation targets for joined and unjoined neighbours

const TRAIL = { step: 2, grade: 0.26, reach: 1400, over: 8, above: 0.16, below: 0.035 } // height bin (m); steepest climb; longest search; most a trail may stand above the mountain's surface; cost per metre above and below it

const BUCKET = 64

// A binary min-heap of (cost, value); pop() returns the value and leaves its cost in .cost.
function makeHeap() {
  const cs = [], vs = []
  const heap = {
    cost: 0,
    size: () => cs.length,
    push(c, v) {
      let i = cs.length
      cs.push(c); vs.push(v)
      while (i > 0) { const p = (i - 1) >> 1; if (cs[p] <= c) break; cs[i] = cs[p]; vs[i] = vs[p]; i = p }
      cs[i] = c; vs[i] = v
    },
    pop() {
      const top = vs[0], c = cs.pop(), v = vs.pop(), n = cs.length
      heap.cost = n ? cs[0] : c
      if (n) {
        let i = 0
        for (;;) { let k = 2 * i + 1; if (k >= n) break; if (k + 1 < n && cs[k + 1] < cs[k]) k++; if (cs[k] >= c) break; cs[i] = cs[k]; vs[i] = vs[k]; i = k }
        cs[i] = c; vs[i] = v
      }
      return top
    },
  }
  return heap
}

export function makePlan(seed = 1) {
  const world = makeWorld(seed), rand = rng(seed * 7919 + 13), S = seed * 1000 + 500
  const { landS, biomeAt, T } = world

  // ---- sites: dart-thrown, spaced by biome
  const sx = [], sz = [], G = Math.ceil((2 * HALF) / BUCKET), buckets = Array.from({ length: G * G }, () => [])
  const bk = (x, z) => clamp(Math.floor((z + HALF) / BUCKET), 0, G - 1) * G + clamp(Math.floor((x + HALF) / BUCKET), 0, G - 1)
  const spacingAt = (x, z) => (landS(x, z) < -0.012 ? 95 : BIOMES[biomeAt(x, z)].spacing)
  const spacing = []
  for (let t = 0; t < 90000; t++) {
    const x = (rand() * 2 - 1) * HALF, z = (rand() * 2 - 1) * HALF, r = spacingAt(x, z)
    const bi = Math.floor((x + HALF) / BUCKET), bj = Math.floor((z + HALF) / BUCKET)
    let ok = true
    for (let j = Math.max(0, bj - 2); j <= Math.min(G - 1, bj + 2) && ok; j++) for (let i = Math.max(0, bi - 2); i <= Math.min(G - 1, bi + 2) && ok; i++) {
      for (const q of buckets[j * G + i]) { const m = (r + spacing[q]) / 2; if ((sx[q] - x) ** 2 + (sz[q] - z) ** 2 < m * m) { ok = false; break } }
    }
    if (!ok) continue
    buckets[bk(x, z)].push(sx.length); sx.push(x); sz.push(z); spacing.push(r)
  }
  const NS = sx.length

  const warpX = (x, z) => x + 30 * noise2(x / 150, z / 150, S + 1) + 13 * noise2(x / 48, z / 48, S + 2) + 4 * noise2(x / 15, z / 15, S + 5)
  const warpZ = (x, z) => z + 30 * noise2(x / 150, z / 150, S + 3) + 13 * noise2(x / 48, z / 48, S + 4) + 4 * noise2(x / 15, z / 15, S + 6)
  // The three nearest sites to a (warped) point, into near/nearD.
  const near = new Int32Array(3), nearD = new Float64Array(3)
  function nearest(x, z) {
    const qx = warpX(x, z), qz = warpZ(x, z), bi = Math.floor((qx + HALF) / BUCKET), bj = Math.floor((qz + HALF) / BUCKET)
    near[0] = near[1] = near[2] = -1; nearD[0] = nearD[1] = nearD[2] = Infinity
    for (let j = Math.max(0, bj - 2); j <= Math.min(G - 1, bj + 2); j++) for (let i = Math.max(0, bi - 2); i <= Math.min(G - 1, bi + 2); i++) {
      const list = buckets[j * G + i]
      for (let n = 0; n < list.length; n++) {
        const q = list[n], d = (sx[q] - qx) ** 2 + (sz[q] - qz) ** 2
        if (d < nearD[0]) { near[2] = near[1]; nearD[2] = nearD[1]; near[1] = near[0]; nearD[1] = nearD[0]; near[0] = q; nearD[0] = d }
        else if (d < nearD[1]) { near[2] = near[1]; nearD[2] = nearD[1]; near[1] = q; nearD[1] = d }
        else if (d < nearD[2]) { near[2] = q; nearD[2] = d }
      }
    }
  }

  // ---- cell adjacency from a coarse raster of the warped cells
  const CR = 4, CN = Math.ceil((2 * HALF) / CR), coarse = new Int32Array(CN * CN)
  const rx = Float32Array.from(sx), rz = Float32Array.from(sz), rn = new Uint32Array(NS) // each cell's centre on the ground, which the warp carries off its site
  for (let j = 0; j < CN; j++) for (let i = 0; i < CN; i++) {
    const x = -HALF + i * CR, z = -HALF + j * CR
    nearest(x, z)
    const c = coarse[j * CN + i] = near[0]
    if (c < 0) continue
    if (!rn[c]++) rx[c] = rz[c] = 0
    rx[c] += x; rz[c] += z
  }
  for (let c = 0; c < NS; c++) if (rn[c]) { rx[c] /= rn[c]; rz[c] /= rn[c] }
  const cellAdj = new Map()
  const touch = (a, b, x, z) => {
    if (a === b) return
    const key = a < b ? a * NS + b : b * NS + a
    let e = cellAdj.get(key)
    if (!e) cellAdj.set(key, e = { a: Math.min(a, b), b: Math.max(a, b), len: 0, x: 0, z: 0 })
    e.len += CR; e.x += x; e.z += z
  }
  for (let j = 0; j < CN - 1; j++) for (let i = 0; i < CN - 1; i++) {
    const c = coarse[j * CN + i], x = -HALF + i * CR, z = -HALF + j * CR
    touch(c, coarse[j * CN + i + 1], x + CR / 2, z); touch(c, coarse[(j + 1) * CN + i], x, z + CR / 2)
  }
  const nbrs = Array.from({ length: NS }, () => [])
  for (const e of cellAdj.values()) { e.x /= e.len / CR; e.z /= e.len / CR; if (e.len >= 8) { nbrs[e.a].push(e.b); nbrs[e.b].push(e.a) } }

  // ---- classify cells
  const CSEA = 0, CROCK = 1, CFLOOR = 2, CLAKE = 3
  const sBiome = new Uint8Array(NS), sT = new Float32Array(NS), sGx = new Float32Array(NS), sGz = new Float32Array(NS), sKind = new Uint8Array(NS)
  for (let q = 0; q < NS; q++) {
    const x = sx[q], z = sz[q], s = landS(x, z), b = biomeAt(x, z), P = BIOMES[b]
    sBiome[q] = b; sT[q] = T(x, z)
    if (s < 0) { sKind[q] = s > -0.07 && rand() < 0.07 ? CROCK : CSEA; continue }
    let steep = 0
    for (let a = 0; a < 8; a++) steep = Math.max(steep, Math.abs(T(x + 30 * Math.cos(a * 0.785), z + 30 * Math.sin(a * 0.785)) - sT[q]) / 30)
    sGx[q] = (T(x + 40, z) - T(x - 40, z)) / 80; sGz[q] = (T(x, z + 40) - T(x, z - 40)) / 80
    const cluster = fbm2(x / P.rock[1], z / P.rock[1], S + 20 + b, 2)
    if (steep > 0.3 || cluster > P.rock[0] || rand() < P.rock[2]) sKind[q] = CROCK
    else if (fbm2(x / P.lake[1], z / P.lake[1], S + 40 + b, 2) > P.lake[0] && s > 0.03) sKind[q] = CLAKE
    else sKind[q] = CFLOOR
  }

  // ---- rooms: grow floor cells of one biome and similar T into shelves; lakes likewise
  const sRoom = new Int32Array(NS).fill(-1), rooms = []
  const order = Array.from({ length: NS }, (_, i) => i)
  for (let i = NS - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [order[i], order[j]] = [order[j], order[i]] }
  for (const seedCell of order) {
    if (sRoom[seedCell] >= 0 || sKind[seedCell] < CFLOOR) continue
    const kind = sKind[seedCell], b = sBiome[seedCell], P = BIOMES[b]
    const want = kind === CLAKE ? 14 : Math.round(lerp(P.cells[0], P.cells[1], rand()))
    const cells = [seedCell], id = rooms.length
    sRoom[seedCell] = id
    for (let grown = true; grown && cells.length < want;) {
      grown = false
      const from = cells[Math.floor(rand() * cells.length)]
      for (const n of [from, ...cells]) {
        const c = nbrs[n].find((c) => sRoom[c] < 0 && sKind[c] === kind && sBiome[c] === b && Math.abs(sT[c] - sT[seedCell]) <= P.range)
        if (c === undefined) continue
        sRoom[c] = id; cells.push(c); grown = true
        break
      }
    }
    rooms.push({ id, label: id + 2, kind: kind === CLAKE ? KIND.LAKE : KIND.ROOM, biome: b, cells, portals: [] })
  }
  // A one-cell room joins a neighbouring room of its biome when their levels allow.
  for (const r of rooms) {
    if (r.kind !== KIND.ROOM || r.cells.length > 1) continue
    const c = r.cells[0], to = nbrs[c].find((n) => sRoom[n] >= 0 && sRoom[n] !== r.id && rooms[sRoom[n]].kind === KIND.ROOM && sBiome[n] === r.biome && Math.abs(sT[n] - sT[c]) <= BIOMES[r.biome].range * 1.5 && rooms[sRoom[n]].cells.length > 1)
    if (to === undefined) continue
    rooms[sRoom[to]].cells.push(c); sRoom[c] = sRoom[to]; r.cells = []
  }
  for (const r of rooms) {
    if (!r.cells.length) continue
    const P = BIOMES[r.biome], n = r.cells.length
    let cx = 0, cz = 0, e = 0, gx = 0, gz = 0
    for (const c of r.cells) { cx += sx[c]; cz += sz[c]; e += sT[c]; gx += sGx[c]; gz += sGz[c] }
    r.cx = cx / n; r.cz = cz / n; gx /= n; gz /= n
    const g = Math.hypot(gx, gz), k = g > P.tilt ? P.tilt / g : 1
    r.tx = gx * k; r.tz = gz * k
    r.e = Math.max(e / n + (rand() * 2 - 1) * P.shelf, r.kind === KIND.LAKE ? 0.4 : 1.2)
  }

  // ---- room adjacency
  const pairs = new Map()
  for (const e of cellAdj.values()) {
    const ra = sRoom[e.a], rb = sRoom[e.b]
    if (ra < 0 || rb < 0 || ra === rb || e.len < 8) continue
    const key = ra < rb ? ra * 65536 + rb : rb * 65536 + ra
    let p = pairs.get(key)
    if (!p) pairs.set(key, p = { a: Math.min(ra, rb), b: Math.max(ra, rb), borders: [], len: 0, joined: false, hard: false })
    p.borders.push(e); p.len += e.len
  }
  const pairOf = (ra, rb) => pairs.get(ra < rb ? ra * 65536 + rb : rb * 65536 + ra)

  const roll = (x, z) => 1.1 * noise2(x / 45, z / 45, S + 60) + 2.6 * noise2(x / 140, z / 140, S + 61)
  const rawFloor = (r, x, z) => r.e + r.tx * (x - r.cx) + r.tz * (z - r.cz) + roll(x, z)
  // Each room pair's portal: the stretch of shared border where the two raw floors come closest.
  function sitePortal(p) {
    const A = rooms[p.a], B = rooms[p.b]
    p.d = Infinity
    for (const e of p.borders) {
      if (e.len < 12) continue
      const d = rawFloor(A, e.x, e.z) - rawFloor(B, e.x, e.z)
      if (Math.abs(d) < Math.abs(p.d)) { p.d = d; p.x = e.x; p.z = e.z }
    }
  }
  const walk = [...pairs.values()].filter((p) => rooms[p.a].kind === KIND.ROOM && rooms[p.b].kind === KIND.ROOM)
  for (const p of walk) sitePortal(p)

  // ---- the walk graph: shelves of one biome joined where their levels meet, then biomes joined through a few hard gates
  const parent = rooms.map((_, i) => i)
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i }
  const join = (p, hard) => { p.joined = true; p.hard = hard; parent[find(p.a)] = find(p.b) }
  const same = walk.filter((p) => rooms[p.a].biome === rooms[p.b].biome && Number.isFinite(p.d)).map((p) => ({ p, cost: Math.abs(p.d) + rand() * 4 })).sort((u, v) => u.cost - v.cost)
  for (const { p } of same) {
    if (Math.abs(p.d) > RULES.softGap) continue
    if (find(p.a) !== find(p.b)) join(p, false)
    else if (Math.abs(p.d) < 4 && rand() < 0.3) { p.joined = true }
  }
  // Pull joined neighbours' levels together and push unjoined ones apart, so a border is either a walk or a cliff.
  for (let it = 0; it < 30; it++) {
    for (const p of walk) {
      if (!Number.isFinite(p.d)) continue
      const A = rooms[p.a], B = rooms[p.b], d = rawFloor(A, p.x, p.z) - rawFloor(B, p.x, p.z), ad = Math.abs(d), sg = d >= 0 ? 1 : -1
      if (p.joined && ad > RULES.pull) { const m = (ad - RULES.pull) * 0.25 * sg; A.e -= m; B.e += m }
      else if (!p.joined && ad < RULES.push) { const m = (RULES.push - ad) * 0.12 * sg; A.e += m; B.e -= m }
    }
    for (const r of rooms) if (r.cells.length && r.kind === KIND.ROOM) r.e = Math.max(r.e, 1.2)
  }
  for (const p of walk) sitePortal(p)
  const cross = walk.filter((p) => !p.joined && Number.isFinite(p.d) && Math.abs(p.d) <= RULES.softGap).map((p) => ({ p, cost: Math.abs(p.d) * 2 + (rooms[p.a].biome !== rooms[p.b].biome ? 60 : 0) + rand() * 5 })).sort((u, v) => u.cost - v.cost)
  for (const { p } of cross) if (find(p.a) !== find(p.b)) join(p, rooms[p.a].biome !== rooms[p.b].biome)
  for (const p of walk) {
    if (!p.joined) continue
    p.rho = p.hard ? 30 : clamp(Math.abs(p.d) * 6, 36, 70)
    p.gap = p.hard ? 5 + 3 * rand() : p.rho
    rooms[p.a].portals.push(p); rooms[p.b].portals.push(p)
  }

  // Lakes stand just under their lowest shore.
  for (const r of rooms) {
    if (r.kind !== KIND.LAKE || !r.cells.length) continue
    let low = Infinity
    for (const p of pairs.values()) if ((p.a === r.id || p.b === r.id)) { const o = rooms[p.a === r.id ? p.b : p.a]; if (o.kind === KIND.ROOM) for (const e of p.borders) low = Math.min(low, rawFloor(o, e.x, e.z)) }
    r.level = Number.isFinite(low) ? Math.max(0.3, low - 0.5) : r.e
  }

  const fall = (t) => 1 - smoothstep(0.35, 1, t)

  // ---- trails: where rock or water parts two groups of rooms, a path is searched across the cells between them, climbing no steeper than TRAIL.grade. It is cheapest on the mountain's surface (a ledge), dearer cut below it (a defile) and dearest raised above it; over a lake it runs level just above the water, as a bridge.
  const trails = [], segGrid = new Map()
  const edgeOf = (a, b) => cellAdj.get(a < b ? a * NS + b : b * NS + a)
  const NL = Math.ceil(460 / TRAIL.step), isRoomCell = (c) => sKind[c] === CFLOOR && sRoom[c] >= 0
  const passable = (c) => (sKind[c] === CROCK && landS(sx[c], sz[c]) > 0.004) || sKind[c] === CLAKE
  const aim = (c) => (sKind[c] === CLAKE ? rooms[sRoom[c]].level + 0.5 : sT[c])
  for (let round = 0; round < 10; round++) {
    const cost = new Float32Array(NS * NL).fill(Infinity), prev = new Int32Array(NS * NL).fill(-1), origin = new Int32Array(NS * NL).fill(-1)
    const entries = [], heap = makeHeap()
    for (let c = 0; c < NS; c++) {
      if (!passable(c)) continue
      for (const r of nbrs[c]) {
        if (!isRoomCell(r)) continue
        const e = edgeOf(c, r), R = rooms[sRoom[r]], h = roomFloor(R, e.x, e.z), hi = clamp(Math.round(h / TRAIL.step), 0, NL - 1)
        if (sKind[c] === CLAKE && Math.abs(h - aim(c)) > 3) continue
        const st = c * NL + hi, d = Math.hypot(rx[c] - e.x, rz[c] - e.z)
        if (d < cost[st]) { cost[st] = d; origin[st] = entries.length; prev[st] = -1; entries.push({ room: R.id, cell: r, x: e.x, z: e.z, h }); heap.push(d, st) }
      }
    }
    // Every origin floods outward at once; a trail is found where one flood reaches another group's room or another group's flood.
    const found = [], path = []
    while (heap.size()) {
      const st = heap.pop(), cst = heap.cost
      if (cst > cost[st] || cst > TRAIL.reach) continue
      const c = (st / NL) | 0, hi = st % NL, h = hi * TRAIL.step, from = find(entries[origin[st]].room)
      path.length = 0 // the cells crossed so far: a trail never returns to one, since it cannot be built stacked on itself
      for (let q = st; q >= 0; q = prev[q]) path.push((q / NL) | 0)
      for (const n of nbrs[c]) {
        if (isRoomCell(n)) {
          const R = rooms[sRoom[n]]
          if (find(R.id) === from) continue
          const e = edgeOf(c, n), hB = roomFloor(R, e.x, e.z), d = Math.hypot(rx[c] - e.x, rz[c] - e.z)
          if (Math.abs(hB - h) <= TRAIL.grade * d + 2) found.push({ cost: cst + d, st, st2: -1, end: { room: R.id, cell: n, x: e.x, z: e.z, h: hB } })
          continue
        }
        if (!passable(n) || path.includes(n)) continue
        const d = Math.hypot(rx[n] - rx[c], rz[n] - rz[c]), up = Math.floor((TRAIL.grade * d) / TRAIL.step), lake = sKind[n] === CLAKE
        for (let dh = -up; dh <= up; dh++) {
          const h2 = hi + dh
          if (h2 < 0 || h2 >= NL) continue
          const off = h2 * TRAIL.step - aim(n)
          if (lake ? Math.abs(off) > 2 : off > TRAIL.over) continue
          const nc = cst + d * (lake ? 1.6 : 1) * (1 + (off > 0 ? TRAIL.above : TRAIL.below) * Math.abs(off)), ns = n * NL + h2
          if (origin[ns] >= 0 && find(entries[origin[ns]].room) !== from) { found.push({ cost: nc + cost[ns], st, st2: ns, end: null }); continue }
          if (nc < cost[ns]) { cost[ns] = nc; prev[ns] = st; origin[ns] = origin[st]; heap.push(nc, ns) }
        }
      }
    }
    found.sort((u, v) => u.cost - v.cost)
    const chainOf = (st) => { const q = []; for (; st >= 0; st = prev[st]) q.push(st); return q } // from st back to its entry state
    const node = (st) => { const c = (st / NL) | 0; return { x: rx[c], z: rz[c], h: (st % NL) * TRAIL.step } }
    // Seat a line's first end on room R: cut it where it last leaves R's floor within its first 70 m, or carry it on into R's cell where it stops short, and take the floor's height there.
    const seat = (pts, R, cell) => {
      let cut = null, keep = 0
      for (let i = 0, run = 0; i + 1 < pts.length && run < 70; i++) {
        const u = pts[i], v = pts[i + 1], len = Math.hypot(v.x - u.x, v.z - u.z), steps = Math.max(1, Math.ceil(len / 1.5))
        for (let q = 0; q < steps; q++) { const x = lerp(u.x, v.x, q / steps), z = lerp(u.z, v.z, q / steps); if (cellLabel(x, z) === R.label) { cut = { x, z }; keep = i + 1 } }
        run += len
      }
      const p = pts[0], d = Math.hypot(rx[cell] - p.x, rz[cell] - p.z)
      for (let q = 2; !cut && q < d; q += 2) { const x = lerp(p.x, rx[cell], q / d), z = lerp(p.z, rz[cell], q / d); if (cellLabel(x, z) === R.label) cut = { x, z } }
      return cut && [{ x: cut.x, z: cut.z, h: floorAt(R, cut.x, cut.z) }, ...pts.slice(keep)]
    }
    let made = 0
    for (const f of found) {
      const ca = chainOf(f.st), cb = f.st2 >= 0 ? chainOf(f.st2) : []
      const en = entries[origin[ca[ca.length - 1]]], end = f.end ?? entries[origin[cb[cb.length - 1]]]
      if (find(en.room) === find(end.room)) continue
      const crossed = [...ca, ...cb].map((st) => (st / NL) | 0)
      if (new Set(crossed).size < crossed.length) continue
      const A = rooms[en.room], B = rooms[end.room]
      let pts = [{ x: en.x, z: en.z, h: en.h }, ...ca.reverse().map(node), ...cb.map(node), { x: end.x, z: end.z, h: end.h }]
      for (let it = 0; it < 2; it++) {
        const q = [pts[0]]
        for (let i = 0; i + 1 < pts.length; i++) {
          const u = pts[i], v = pts[i + 1]
          q.push({ x: lerp(u.x, v.x, 0.25), z: lerp(u.z, v.z, 0.25), h: lerp(u.h, v.h, 0.25) }, { x: lerp(u.x, v.x, 0.75), z: lerp(u.z, v.z, 0.75), h: lerp(u.h, v.h, 0.75) })
        }
        q.push(pts[pts.length - 1]); pts = q
      }
      pts = seat(pts, A, en.cell)
      pts = pts && seat(pts.reverse(), B, end.cell)
      if (!pts) continue
      pts.reverse()
      // Hold the line to the grade, working in from both seated ends; a line that cannot be held is no trail.
      const last = pts.length - 1, run = (i) => Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z), lim = (i) => (TRAIL.grade + 0.04) * run(i)
      for (let it = 0; it < 4; it++) {
        for (let i = 1; i < last; i++) pts[i].h = clamp(pts[i].h, pts[i - 1].h - lim(i), pts[i - 1].h + lim(i))
        for (let i = last - 1; i > 0; i--) pts[i].h = clamp(pts[i].h, pts[i + 1].h - lim(i + 1), pts[i + 1].h + lim(i + 1))
      }
      let len = 0, held = true
      for (let i = 1; i <= last; i++) { len += run(i); if (Math.abs(pts[i].h - pts[i - 1].h) > (TRAIL.grade + 0.1) * run(i) + 0.3) held = false }
      if (!held) continue
      parent[find(A.id)] = find(B.id); made++
      const id = rooms.length, trail = { id, label: id + 2, kind: KIND.TRAIL, biome: A.biome, cells: [0], portals: [], pts, len, from: A.id, to: B.id, cross: A.biome !== B.biome }
      rooms.push(trail); parent.push(find(A.id)); trails.push(trail)
      for (let i = 0; i + 1 < pts.length; i++) {
        const u = pts[i], v = pts[i + 1]
        for (let gj = Math.floor((Math.min(u.z, v.z) - 12) / 32); gj <= Math.floor((Math.max(u.z, v.z) + 12) / 32); gj++) for (let gi = Math.floor((Math.min(u.x, v.x) - 12) / 32); gi <= Math.floor((Math.max(u.x, v.x) + 12) / 32); gi++) {
          const key = gj * 4096 + gi
          if (!segGrid.has(key)) segGrid.set(key, [])
          segGrid.get(key).push(id, i)
        }
      }
    }
    if (!made) break
  }
  // The trail within 12 m of (x, z), if any: distance to its centreline and its height there.
  const hit = { trail: null, d: Infinity, h: 0 }
  function nearTrail(x, z) {
    hit.trail = null; hit.d = Infinity
    const list = segGrid.get(Math.floor(z / 32) * 4096 + Math.floor(x / 32))
    if (!list) return hit
    for (let n = 0; n < list.length; n += 2) {
      const tr = rooms[list[n]], u = tr.pts[list[n + 1]], v = tr.pts[list[n + 1] + 1]
      const ex = v.x - u.x, ez = v.z - u.z, t = clamp(((x - u.x) * ex + (z - u.z) * ez) / (ex * ex + ez * ez || 1), 0, 1), d = Math.hypot(x - u.x - ex * t, z - u.z - ez * t)
      if (d < hit.d) { hit.d = d; hit.trail = tr; hit.h = lerp(u.h, v.h, t) }
    }
    return hit
  }
  /** A trail at its nearest point to (x, z), however far: its height h there and the distance s along it from its start. Returns one shared object. */
  const spot = { h: 0, s: 0 }
  function trailAt(tr, x, z) {
    let best = Infinity, run = 0
    for (let i = 0; i + 1 < tr.pts.length; i++) {
      const u = tr.pts[i], v = tr.pts[i + 1], ex = v.x - u.x, ez = v.z - u.z, len = Math.hypot(ex, ez)
      const t = clamp(((x - u.x) * ex + (z - u.z) * ez) / (len * len || 1), 0, 1), d = (x - u.x - ex * t) ** 2 + (z - u.z - ez * t) ** 2
      if (d < best) { best = d; spot.h = lerp(u.h, v.h, t); spot.s = run + t * len }
      run += len
    }
    return spot
  }

  // The start is the lowest downs room; reach is every room walkable from it.
  const live = rooms.filter((r) => r.cells.length && r.kind === KIND.ROOM)
  const start = live.filter((r) => r.biome === 0).sort((u, v) => u.e - v.e)[0]
  const root = find(start.id)
  for (const r of rooms) r.reach = r.kind !== KIND.LAKE && r.cells.length > 0 && find(r.id) === root

  /** A room's floor at (x, z): its tilted plane with the shared roll, drawn to the mean of both floors round each portal so the two meet there. */
  function roomFloor(r, x, z) {
    let f = rawFloor(r, x, z)
    for (const p of r.portals) {
      const d2 = (x - p.x) ** 2 + (z - p.z) ** 2
      if (d2 >= p.rho * p.rho) continue
      const o = rooms[p.a === r.id ? p.b : p.a]
      f += fall(Math.sqrt(d2) / p.rho) * ((rawFloor(r, x, z) + rawFloor(o, x, z)) / 2 - f)
    }
    return f
  }

  /** A room's floor as built: roomFloor(), and where a neighbouring shelf of its own biome stands less than a barrier above or below, both are drawn to their mean along the border, so a scarp between them dies out into a slope. Valid on either side of that border. */
  function floorAt(r, x, z) {
    const f = roomFloor(r, x, z)
    nearest(x, z)
    const c = near[0]
    if (c < 0 || sKind[c] !== CFLOOR) return f
    const mine = sRoom[c] === r.id
    for (let n = 1; n < 3; n++) {
      const o = near[n]
      if (o < 0 || sKind[o] !== CFLOOR || (mine ? sRoom[o] === r.id : sRoom[o] !== r.id)) continue
      const B = rooms[sRoom[mine ? o : c]]
      if (B.biome !== r.biome || B.kind !== KIND.ROOM) return f
      const bis = (nearD[n] - nearD[0]) / (2 * Math.hypot(sx[o] - sx[c], sz[o] - sz[c])), g = f - roomFloor(B, x, z)
      return f - 0.5 * g * (1 - smoothstep(3.5, RULES.barrier + 0.5, Math.abs(g))) * (1 - smoothstep(0, 16, bis))
    }
    return f
  }

  /** Label at (x, z): a trail where one is cut through rock, otherwise the cell's. Over a lake a trail is a bridge (plan.bridges), not ground. */
  function labelAt(x, z) {
    const l = cellLabel(x, z)
    if (l !== ROCK) return l
    const q = nearTrail(x, z)
    return q.trail && q.d < 3.4 + 1.6 * noise2(x / 27, z / 27, S + 71) ? q.trail.label : l
  }

  function cellLabel(x, z) {
    nearest(x, z)
    const c = near[0], k = sKind[c]
    if (c < 0 || k === CSEA) return SEA // no site within reach: open sea beyond the island
    if (k === CROCK) return ROCK
    const A = rooms[sRoom[c]]
    if (A.kind !== KIND.ROOM) return A.label
    // Two biomes meet at a cliff or, where their floors come too close for one, a ridge of crags, open only at a gate. Shelves of one biome need no such ridge: floorAt() lets them run together.
    for (let n = 1; n < 3; n++) {
      const o = near[n]
      if (o < 0 || sKind[o] !== CFLOOR || sRoom[o] === A.id) continue
      const B = rooms[sRoom[o]], bis = (nearD[n] - nearD[0]) / (2 * Math.hypot(sx[o] - sx[c], sz[o] - sz[c]))
      if (B.biome === A.biome || bis > 16) break
      const half = 7 + 8 * (0.5 + 0.5 * noise2(x / 43, z / 43, S + 70))
      if (bis > half) break
      const p = pairOf(A.id, B.id), gap = Math.abs(roomFloor(A, x, z) - roomFloor(B, x, z))
      if (gap >= RULES.barrier) break
      const open = p && p.joined && gap <= RULES.hop && (x - p.x) ** 2 + (z - p.z) ** 2 < p.gap * p.gap
      if (!open) return ROCK
      break
    }
    return A.label
  }

  // Bridges: each stretch of a trail over lake water, from the last ground before it to the first after, as [x, z] ends and the lake's level.
  const bridges = []
  for (const tr of trails) {
    const line = []
    for (let i = 0; i + 1 < tr.pts.length; i++) {
      const u = tr.pts[i], v = tr.pts[i + 1], steps = Math.max(1, Math.ceil(Math.hypot(v.x - u.x, v.z - u.z)))
      for (let q = 0; q < steps; q++) line.push([lerp(u.x, v.x, q / steps), lerp(u.z, v.z, q / steps)])
    }
    const end = tr.pts[tr.pts.length - 1]
    line.push([end.x, end.z])
    let lake = 0, shore = line[0]
    for (const p of line) {
      const l = cellLabel(p[0], p[1]), wet = l >= 2 && rooms[l - 2].kind === KIND.LAKE
      if (wet) { lake = l; continue }
      if (lake) bridges.push({ trail: tr.id, level: rooms[lake - 2].level, a: shore, b: p })
      lake = 0; shore = p
    }
  }
  const plan = { seed, world, rooms, pairs: walk, trails, bridges, start, sites: { x: sx, z: sz, kind: sKind, room: sRoom, biome: sBiome }, roomFloor, floorAt, rawFloor, trailAt, labelAt, S }
  plan.rasterize = (rect) => rasterize(plan, rect)
  return plan
}

/** Nearest pixel carrying a different label, for every pixel: { dist (pixels, to the border between them), other (that label) }. */
export function borderTransform(label, nx, nz) {
  const INF = 1e12, n = nx * nz
  const seedOther = new Int32Array(n).fill(-1)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, l = label[k]
    if (i > 0 && label[k - 1] !== l) seedOther[k] = label[k - 1]
    else if (i + 1 < nx && label[k + 1] !== l) seedOther[k] = label[k + 1]
    else if (j > 0 && label[k - nx] !== l) seedOther[k] = label[k - nx]
    else if (j + 1 < nz && label[k + nx] !== l) seedOther[k] = label[k + nx]
  }
  // Felzenszwalb's lower-envelope transform, down the columns and then along the rows, carrying each pixel's source.
  const d2 = new Float64Array(n), src = new Int32Array(n)
  const m = Math.max(nx, nz), f = new Float64Array(m), v = new Int32Array(m), zed = new Float64Array(m + 1), from = new Int32Array(m)
  const pass = (len, get, set) => {
    let k = 0
    v[0] = 0; zed[0] = -INF; zed[1] = INF
    for (let q = 0; q < len; q++) f[q] = get(q)
    for (let q = 1; q < len; q++) {
      let s
      for (;;) { const p = v[k]; s = (f[q] + q * q - (f[p] + p * p)) / (2 * q - 2 * p); if (s <= zed[k] && k > 0) k--; else break }
      k++; v[k] = q; zed[k] = s; zed[k + 1] = INF
    }
    k = 0
    for (let q = 0; q < len; q++) { while (zed[k + 1] < q) k++; const p = v[k]; set(q, (q - p) * (q - p) + f[p], p) }
  }
  for (let i = 0; i < nx; i++) pass(nz, (j) => (seedOther[j * nx + i] >= 0 ? 0 : INF), (j, d, p) => { d2[j * nx + i] = d; from[j] = p; src[j * nx + i] = p * nx + i })
  const rowSrc = new Int32Array(nx), rowD = new Float64Array(nx)
  for (let j = 0; j < nz; j++) {
    const o = j * nx
    pass(nx, (i) => d2[o + i], (i, d, p) => { rowD[i] = d; rowSrc[i] = src[o + p] })
    for (let i = 0; i < nx; i++) { d2[o + i] = rowD[i]; src[o + i] = rowSrc[i] }
  }
  const dist = new Float32Array(n), other = new Int32Array(n)
  for (let k = 0; k < n; k++) {
    const s = src[k], d = Math.sqrt(Math.min(d2[k], 1e8))
    if (label[s] !== label[k]) { other[k] = label[s]; dist[k] = Math.max(0, d - 0.5) } else { other[k] = seedOther[s]; dist[k] = d + 0.5 }
  }
  return { dist, other }
}

/** Paint the window { x0, z0, nx, nz, res }: per lattice point its label, own floor F1, the nearest other label's floor F2 carried here, the distance b to the border between them, biome and water level (NaN where dry). */
function rasterize(plan, { x0, z0, nx, nz, res = 1 }) {
  const { world, rooms, S } = plan, n = nx * nz
  const label = new Uint16Array(n), biome = new Uint8Array(n)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = x0 + i * res, z = z0 + j * res
    label[j * nx + i] = plan.labelAt(x, z); biome[j * nx + i] = world.biomeAt(x, z)
  }
  const { dist, other } = borderTransform(label, nx, nz)
  const sea = new Uint16Array(n)
  for (let k = 0; k < n; k++) sea[k] = label[k] === SEA ? 0 : 1
  const seaDist = borderTransform(sea, nx, nz).dist

  // thick: how deep the rock near each point runs (m), so a thin rib stays an outcrop and only a massif stands tall.
  const reach = Math.max(2, Math.round(24 / res)), pass1 = new Float32Array(n), thick = new Float32Array(n)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    let m = 0
    for (let q = Math.max(0, i - reach); q <= Math.min(nx - 1, i + reach); q++) { const k = j * nx + q; if (label[k] === ROCK && dist[k] > m) m = dist[k] }
    pass1[j * nx + i] = m
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    let m = 0
    for (let q = Math.max(0, j - reach); q <= Math.min(nz - 1, j + reach); q++) m = Math.max(m, pass1[q * nx + i])
    thick[j * nx + i] = m * res
  }
  const kindOf = (l) => (l < 2 ? l : rooms[l - 2].kind)
  const lakeMask = new Uint16Array(n)
  for (let k = 0; k < n; k++) lakeMask[k] = kindOf(label[k]) === KIND.LAKE ? label[k] : 0
  const lakeNear = borderTransform(lakeMask, nx, nz)
  // Shores: near water a dry floor comes down to a beach, along a ramp that steepens inland until it clears the floor. Where the shore noise runs high the floor keeps its height and stands over the water as a cliff.
  const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
  const beach = (f, x, z, level, d, knee, coast, s) => {
    const c = coast * 2 - 1, t = Math.max(0, d - knee), ramp = 0.085 * d + 0.25 * (t < 80 ? (t * t) / 160 : t - 40)
    return lerp(smin(f, level + 0.5 + ramp, 4), f, smoothstep(c - 0.2, c + 0.3, noise2(x / 260, z / 260, S + s)))
  }
  const dry = (l, k, x, z) => {
    let f = plan.floorAt(rooms[l - 2], x, z)
    const d = sea[k] ? seaDist[k] * res : 0, wet = lakeMask[k], lake = wet || lakeNear.other[k], ld = wet ? 0 : lakeNear.dist[k] * res
    if (d < 400) f = beach(f, x, z, 0, d, 60, BIOMES[biome[k]].coast, 80)
    if (lake >= 2 && ld < 150) f = beach(f, x, z, rooms[lake - 2].level, ld, 30, biome[k] === FEN ? 0.75 : 0.5, 81)
    return f
  }
  // A trail's ends are seated on the plan's floors. Where a shore has brought the built floor down from that, the trail comes down with it, over a run long enough to stay a walk.
  const sinks = new Map()
  const sinkOf = (tr) => sinks.get(tr.id) ?? sinks.set(tr.id, [[tr.pts[0], tr.from], [tr.pts[tr.pts.length - 1], tr.to]].map(([p, room]) => {
    const i = Math.round((p.x - x0) / res), j = Math.round((p.z - z0) / res)
    return i < 0 || j < 0 || i >= nx || j >= nz ? 0 : dry(room + 2, j * nx + i, p.x, p.z) - p.h
  })).get(tr.id)
  const ease = (d, s) => d * (1 - smoothstep(0, Math.max(12, Math.abs(d) * 12), s))
  const trailFloor = (tr, x, z) => { const q = plan.trailAt(tr, x, z), sink = sinkOf(tr); return q.h + ease(sink[0], q.s) + ease(sink[1], tr.len - q.s) }
  // Rock's rise above the mountain's surface, c metres in from its edge: each biome's own skyline.
  const riseOf = (b, x, z, c) => {
    if (b === CANYON) return Math.min(c * 3.5, 16 + 30 * (0.5 + 0.5 * noise2(x / 190, z / 190, S + 90))) + 1.5 * noise2(x / 23, z / 23, S + 91) // mesa caps
    if (b === KARST) return (30 + 60 * (0.5 + 0.5 * noise2(x / 75, z / 75, S + 92))) * Math.min(1, c / 9) ** 0.6 * (0.8 + 0.25 * noise2(x / 19, z / 19, S + 93)) // towers
    if (b === CROWN) return (120 * (1 - Math.exp(-c / 70)) + 0.5 * Math.min(c, 60)) * (0.4 + 1.1 * ridged2(x / 170, z / 170, S + 94, 3)) // alps
    if (b === FEN) return Math.min(c * 3, 10 + 18 * (0.5 + 0.5 * noise2(x / 60, z / 60, S + 95))) + Math.min(Math.max(c - 20, 0) * 0.8, 60) * (0.3 + ridged2(x / 120, z / 120, S + 96, 3)) // stacks, then a crag wall
    return Math.min(c * (b === 3 ? 0.9 : 0.7), b === 3 ? 72 : 46) * (0.35 + 0.95 * ridged2(x / 190, z / 190, S + 96, 2)) // crags
  }
  const floorOf = (l, k, x, z, c) => {
    const kind = kindOf(l)
    if (kind === KIND.SEA) return -0.6 - 0.14 * Math.min(c, 250)
    if (kind === KIND.LAKE) return rooms[l - 2].level - 0.8 - 0.25 * Math.min(c, 12)
    if (kind === KIND.TRAIL) return trailFloor(rooms[l - 2], x, z)
    return dry(l, k, x, z)
  }
  // Rock stands on the target elevation T plus its biome's rise, and is pushed at least a wall's height above or below the walkable floor R beside it.
  const rockFloor = (k, x, z, R, c0) => {
    const b = biome[k], P = BIOMES[b], t = world.T(x, z), c = c0 + 6, th = thick[k], most = 4 + 1.2 * th + 0.12 * th * th
    // Skylines run into each other across a sector boundary and up into the crown, so one massif spanning two biomes has no seam.
    const q = world.sector(x, z), side = 0.5 * (1 - smoothstep(0, 50, q.edge)), up = smoothstep(-1.5, 1.5, q.crown), nb = q.nb
    let rise = riseOf(q.b, x, z, c)
    if (side > 0) rise = lerp(rise, riseOf(nb, x, z, c), side)
    if (up > 0) rise = lerp(rise, riseOf(CROWN, x, z, c), up)
    const m = Math.max(t, R > 0 ? -1e9 : -3) + rise, u = clamp(m - R, -most, most)
    const wall = Math.min(most, (P.wall[0] + P.wall[1] * (0.5 + 0.5 * noise2(x / 60, z / 60, S + 97)) ** 2) * (1 - smoothstep(4, 22, c0)))
    const s = smoothstep(-1.5, 1.5, u)
    return R + lerp(Math.min(u, -wall), Math.max(u, wall), s)
  }

  const F1 = new Float32Array(n), F2 = new Float32Array(n), b = new Float32Array(n), water = new Float32Array(n).fill(NaN)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i * res, z = z0 + j * res, l = label[k], o = other[k], c = dist[k] * res
    b[k] = Math.min(c, 80)
    if (o < 0) { F1[k] = F2[k] = l === ROCK ? world.T(x, z) : floorOf(l, k, x, z, c); continue }
    if (l === ROCK) { F2[k] = floorOf(o, k, x, z, 0); F1[k] = rockFloor(k, x, z, F2[k], c) }
    else { F1[k] = floorOf(l, k, x, z, c); F2[k] = o === ROCK ? rockFloor(k, x, z, F1[k], 0) : floorOf(o, k, x, z, 0) }
    const kind = kindOf(l)
    if (kind === KIND.SEA) water[k] = 0
    else if (kind === KIND.LAKE) water[k] = rooms[l - 2].level
  }
  return { x0, z0, nx, nz, res, label, other, F1, F2, b, biome, water }
}
