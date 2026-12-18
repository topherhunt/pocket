// The v14 brush layer (layer 4): the coast layer's land, sculpted by brushes and never raised over it bar small fills under a path. Rooms are the land gently flattened, paths are strokes routed over it with beds cut into it, and land too steep to walk that neither holds is broken into rock steps. buildSculpt analyses the island once (the bake); makeSculpt reads its result back as the ground. Design: design/pocket/20-terrain-v14.md. Three-free.
import { noise2, cell2, hash2, clamp, lerp, smoothstep } from './noise.js'
import { HALF, SWAMP, CANYON, DESERT } from './world.js'

const RES = 4, N = Math.round((2 * HALF) / RES) + 1 // the analysis lattice: N x N points RES m apart from (-HALF, -HALF)
const WALK = Math.tan((25 * Math.PI) / 180), MINROOM = 1500, ROOM = 100 // land under WALK (rise over run) is a room's, in pieces of at least MINROOM m2 cut into rooms about ROOM m across
const GRADE = 0.2, BED = 0.3, LINK = 900 // routing: a path climbs at GRADE before its cost grows, its bed at no more than BED; no link costs more than LINK
const BANK = Math.tan((25 * Math.PI) / 180), CUT = Math.tan((72 * Math.PI) / 180), FILL = 0.7 // the falloff beside a bed: a bank where it is shallow, a rock cut where it is deep, a fill under it
const STEPW = [1, 0, 1, 0.8, 0, 1] // how much of its steep land each biome breaks into rock steps
const BK = 16, REACH = 16 // path lookup buckets (m), and how far past its bed a path's brush reaches

// The lattice as a flat array, blurred by repeated box passes of radius r (three passes come near a Gaussian).
function blur(src, r, passes = 3) {
  let a = Float32Array.from(src), b = new Float32Array(a.length)
  for (let p = 0; p < passes; p++) for (const [step, len, lines, stride] of [[1, N, N, N], [N, N, N, 1]]) {
    for (let l = 0; l < lines; l++) {
      const o = l * stride
      let s = 0, c = 0
      for (let i = -r; i <= r; i++) if (i >= 0 && i < len) { s += a[o + i * step]; c++ }
      for (let i = 0; i < len; i++) {
        b[o + i * step] = s / c
        const out = i - r, inn = i + r + 1
        if (out >= 0) { s -= a[o + out * step]; c-- }
        if (inn < len) { s += a[o + inn * step]; c++ }
      }
      ;[a, b] = [b, a]
      for (let i = 0; i < len; i++) b[o + i * step] = a[o + i * step]
      ;[a, b] = [b, a]
    }
  }
  return a
}

/** The analysis, for the bake: returns { buf, stats }, buf an ArrayBuffer for makeSculpt. */
export function buildSculpt(world, log = () => {}) {
  const S = world.seed * 1000 + 500
  world.grain(RES)
  const n = N * N, h0 = new Float32Array(n), bio = new Uint8Array(n)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = -HALF + i * RES, z = -HALF + j * RES, k = j * N + i; h0[k] = world.T(x, z, 'coast'); bio[k] = world.biomeAt(x, z, h0[k]) }
  world.grain(0)
  log('land sampled')
  const hs = blur(h0, 1), slope = new Float32Array(n)
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; slope[k] = Math.hypot(hs[k + 1] - hs[k - 1], hs[k + N] - hs[k - N]) / (2 * RES) }
  const sea = (k) => h0[k] < 0.4

  // Rooms: land under WALK, closed then opened by one cell so a room has no pinholes and no hairs, in 8-connected pieces of at least MINROOM.
  let walk = new Uint8Array(n)
  for (let k = 0; k < n; k++) walk[k] = !sea(k) && (slope[k] < WALK || bio[k] === SWAMP) ? 1 : 0
  const morph = (m, grow) => { const o = new Uint8Array(n); for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const k = j * N + i; let v = m[k]; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const q = m[k + dj * N + di]; v = grow ? v | q : v & q } o[k] = v } return o }
  walk = morph(morph(walk, 1), 0); walk = morph(morph(walk, 0), 1)
  const room = new Int32Array(n).fill(-1), area = []
  for (let k0 = 0; k0 < n; k0++) {
    if (!walk[k0] || room[k0] >= 0) continue
    const id = area.length, cells = [k0]
    room[k0] = id
    for (let q = 0; q < cells.length; q++) { const k = cells[q], i = k % N; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const v = k + dj * N + di, iv = i + di; if (iv < 0 || iv >= N || v < 0 || v >= n || !walk[v] || room[v] >= 0) continue; room[v] = id; cells.push(v) } }
    area.push(cells.length * RES * RES)
    if (cells.length * RES * RES < MINROOM) for (const k of cells) room[k] = -2 - id // too small to be a room: walked over, not to
  }
  // A piece is cut into rooms about ROOM m across, grown from centres on a jittered lattice through the piece itself, so each room is one stretch of it; a piece no centre lands on is one room.
  const centre = [], had = new Uint8Array(area.length), rid = new Int32Array(n).fill(-1), front = []
  const seed = (k) => { rid[k] = centre.length; centre.push(k); front.push(k); had[room[k]] = 1 }
  for (let gj = 0; gj * ROOM < 2 * HALF; gj++) for (let gi = 0; gi * ROOM < 2 * HALF; gi++) {
    const h = hash2(gi, gj, S + 620), i = Math.round((gi + 0.2 + 0.6 * ((h & 1023) / 1023)) * (ROOM / RES)), j = Math.round((gj + 0.2 + 0.6 * (((h >>> 10) & 1023) / 1023)) * (ROOM / RES)), k = j * N + i
    if (i < N && j < N && room[k] >= 0) seed(k)
  }
  for (let k = 0; k < n; k++) if (room[k] >= 0 && !had[room[k]]) seed(k)
  for (let q = 0; q < front.length; q++) { const k = front[q], i = k % N; for (const dk of [1, -1, N, -N]) { const v = k + dk; if (v < 0 || v >= n || Math.abs((v % N) - i) > 1 || room[v] !== room[k] || rid[v] >= 0) continue; rid[v] = rid[k]; front.push(v) } }
  const NR = centre.length
  let land = 0, walkN = 0
  for (let k = 0; k < n; k++) if (!sea(k)) { land++; walkN += walk[k] }
  log(`${NR} rooms in ${area.filter((a) => a >= MINROOM).length} walkable pieces of ${MINROOM} m2 and over (${area.length} in all); ${((100 * walkN) / land).toFixed(0)}% of ${((land * RES * RES) / 1e6).toFixed(1)} km2 walkable`)

  // Flattening: a room's land is drawn toward its own blur over about 11 m, keeping the broad roll and damping the bumps. Never in a swamp, whose islets and shallows are its water's.
  const inRoom = new Float32Array(n)
  for (let k = 0; k < n; k++) inRoom[k] = room[k] >= 0 && bio[k] !== SWAMP ? 1 : 0
  const wr = blur(inRoom, 1), hb = blur(h0, 2), D = new Int16Array(n)
  for (let k = 0; k < n; k++) D[k] = Math.round(100 * clamp(-0.55 * wr[k] * (h0[k] - hb[k]), -3, 0.8))
  // Rock steps: land between WALK and about 50 degrees, by biome.
  const W = new Uint8Array(n), w0 = new Float32Array(n)
  for (let k = 0; k < n; k++) w0[k] = sea(k) ? 0 : STEPW[bio[k]] * smoothstep(WALK - 0.05, WALK + 0.15, slope[k]) * (1 - smoothstep(1.2, 1.7, slope[k]))
  const wb = blur(w0, 1, 2)
  for (let k = 0; k < n; k++) W[k] = Math.round(255 * clamp(wb[k] * (1 - wr[k]), 0, 1))
  // Cliff: the land's own slope over about 45 degrees, where the field lays crags (field.js). Read off the land and not the steps cut into it, whose risers would crag every tread.
  const cl = new Float32Array(n), CL = new Uint8Array(n)
  for (let k = 0; k < n; k++) cl[k] = smoothstep(0.95, 1.4, slope[k])
  blur(cl, 1, 1).forEach((v, k) => { CL[k] = Math.round(255 * v) })

  // Paths: one Dijkstra from every room's centre at once over the land, each step costed by its length, by how far its climb passes GRADE (so a path on a steep slope zigzags) and by cliff. Where two rooms' fronts meet, the two half-routes make a candidate link.
  const dist = new Float64Array(n).fill(Infinity), lab = new Int32Array(n).fill(-1), pred = new Int32Array(n).fill(-1)
  const hk = [], hv = []
  const push = (key, v) => { let i = hk.length; hk.push(key); hv.push(v); while (i > 0) { const p = (i - 1) >> 1; if (hk[p] <= key) break; hk[i] = hk[p]; hv[i] = hv[p]; i = p } hk[i] = key; hv[i] = v }
  const pop = () => { const top = hv[0], key = hk.pop(), v = hv.pop(); if (hk.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hk.length) break; if (c + 1 < hk.length && hk[c + 1] < hk[c]) c++; if (hk[c] >= key) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c } hk[i] = key; hv[i] = v } return top }
  for (const k of centre) { dist[k] = 0; lab[k] = rid[k]; push(0, k) }
  const NB = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]].map(([di, dj]) => [di, dj, dj * N + di, RES * Math.hypot(di, dj)])
  const stepCost = (u, v, len) => { const g = Math.abs(hs[v] - hs[u]) / len, e = Math.max(0, g - GRADE); return len * (1 + 30 * e * e + (bio[v] === CANYON ? 25 * smoothstep(0.9, 1.4, slope[v]) : 3 * smoothstep(1.1, 1.6, slope[v])) + (walk[v] ? 0 : 0.15)) }
  while (hk.length) {
    const key = hk[0], u = pop()
    if (key > dist[u]) continue
    if (key > LINK) break
    const iu = u % N, ju = (u - iu) / N
    for (const [di, dj, dk, len] of NB) {
      const i = iu + di, j = ju + dj
      if (i < 0 || j < 0 || i >= N || j >= N) continue
      const v = u + dk
      if (sea(v)) continue
      const d = key + stepCost(u, v, len)
      if (d < dist[v]) { dist[v] = d; lab[v] = lab[u]; pred[v] = u; push(d, v) }
    }
  }
  log('fronts met')
  const best = new Map()
  for (let u = 0; u < n; u++) {
    if (lab[u] < 0 || dist[u] === Infinity) continue
    const iu = u % N, ju = (u - iu) / N
    for (const [di, dj, dk, len] of NB.slice(0, 8)) {
      const i = iu + di, j = ju + dj
      if (i < 0 || j < 0 || i >= N || j >= N) continue
      const v = u + dk
      if (lab[v] < 0 || lab[v] <= lab[u] || dist[v] === Infinity) continue
      const c = dist[u] + stepCost(u, v, len) + dist[v], key = lab[u] * 1e6 + lab[v], b = best.get(key)
      if (c <= LINK && (!b || c < b.c)) best.set(key, { a: lab[u], b: lab[v], u, v, c })
    }
  }
  // The links: a spanning forest, cheapest first, then loops where the walk round is over three times the link and 250 m from another loop.
  const cand = [...best.values()].sort((p, q) => p.c - q.c), uf = new Int32Array(NR).map((_, i) => i)
  const find = (a) => { while (uf[a] !== a) a = uf[a] = uf[uf[a]]; return a }
  const adj = new Map(), links = [], loops = []
  const graphDist = (a, b, limit) => {
    const d = new Map([[a, 0]]), open = [[0, a]]
    while (open.length) {
      let m = 0
      for (let q = 1; q < open.length; q++) if (open[q][0] < open[m][0]) m = q
      const [k, r] = open.splice(m, 1)[0]
      if (r === b) return k
      if (k > limit) return Infinity
      for (const [s, c] of adj.get(r) ?? []) if (k + c < (d.get(s) ?? Infinity)) { d.set(s, k + c); open.push([k + c, s]) }
    }
    return Infinity
  }
  const take = (L) => { links.push(L); for (const [p, q] of [[L.a, L.b], [L.b, L.a]]) { if (!adj.has(p)) adj.set(p, []); adj.get(p).push([q, L.c]) } }
  for (const L of cand) { const fa = find(L.a), fb = find(L.b); if (fa !== fb) { uf[fa] = fb; take(L) } }
  for (const L of cand) {
    if (links.includes(L) || L.c > 400) continue
    const mx = (L.u % N) * RES - HALF, mz = Math.floor(L.u / N) * RES - HALF
    if (loops.some(([x, z]) => Math.hypot(x - mx, z - mz) < 250)) continue
    if (graphDist(L.a, L.b, 3 * L.c + 150) <= 3 * L.c + 150) continue
    take(L); loops.push([mx, mz])
  }
  log(`${links.length} links (${loops.length} loops) of ${cand.length} candidates`)

  // Each link's line: back from both sides of its meeting edge to the two rooms' centres, rounded off by corner cutting and resampled every 2 m. Its bed: the land along it benched into the slope across it, held under BED of climb by taking the lower envelope (so it is cut, never built up), then eased.
  const hAt = (arr, x, z) => { const fx = clamp((x + HALF) / RES, 0, N - 1.001), fz = clamp((z + HALF) / RES, 0, N - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * N + i; return lerp(lerp(arr[k], arr[k + 1], u), lerp(arr[k + N], arr[k + N + 1], u), v) }
  const pts = [], starts = [0]
  for (const [li, L] of links.entries()) {
    const back = (k) => { const out = []; for (; k >= 0; k = pred[k]) out.push(k); return out }
    const ka = back(L.u).reverse(), kb = back(L.v)
    let line = [...ka, ...kb].map((k) => [(k % N) * RES - HALF, Math.floor(k / N) * RES - HALF])
    for (let it = 0; it < 3; it++) { const o = [line[0]]; for (let q = 0; q < line.length - 1; q++) { const [ax, az] = line[q], [bx, bz] = line[q + 1]; o.push([0.75 * ax + 0.25 * bx, 0.75 * az + 0.25 * bz], [0.25 * ax + 0.75 * bx, 0.25 * az + 0.75 * bz]) } o.push(line[line.length - 1]); line = o }
    const rs = [line[0]]
    let carry = 0
    for (let q = 1; q < line.length; q++) {
      const [ax, az] = line[q - 1], [bx, bz] = line[q], l = Math.hypot(bx - ax, bz - az)
      for (let t = 2 - carry; t <= l; t += 2) rs.push([ax + ((bx - ax) * t) / l, az + ((bz - az) * t) / l])
      carry = (carry + l) % 2
    }
    const m = rs.length, bed = new Float64Array(m), hw = new Float64Array(m)
    for (let q = 0; q < m; q++) {
      const [x, z] = rs[q], p = rs[Math.max(0, q - 1)], r = rs[Math.min(m - 1, q + 1)], tx = r[0] - p[0], tz = r[1] - p[1], tl = Math.hypot(tx, tz) || 1
      hw[q] = 1 + 2 * (0.5 + 0.5 * noise2((q * 2) / 28, li * 1.37, S + 600))
      const across = (hAt(hs, x - (tz / tl) * 3, z + (tx / tl) * 3) - hAt(hs, x + (tz / tl) * 3, z - (tx / tl) * 3)) / 6
      bed[q] = hAt(h0, x, z) - 0.3 * hw[q] * Math.abs(across)
    }
    for (let q = 1; q < m; q++) bed[q] = Math.min(bed[q], bed[q - 1] + 2 * BED)
    for (let q = m - 2; q >= 0; q--) bed[q] = Math.min(bed[q], bed[q + 1] + 2 * BED)
    for (let pass = 0; pass < 2; pass++) { const c = bed.slice(); for (let q = 2; q < m - 2; q++) bed[q] = (c[q - 2] + c[q - 1] + c[q] + c[q + 1] + c[q + 2]) / 5 }
    for (let q = 0; q < m; q++) pts.push(rs[q][0], rs[q][1], bed[q], hw[q])
    starts.push(pts.length / 4)
  }
  log(`${pts.length / 4} path points`)

  const np = starts.length - 1, head = new Float32Array([N, RES, np, pts.length / 4, NR, 0, 0, 0]), cxz = new Float32Array(2 * NR)
  centre.forEach((k, r) => { cxz[2 * r] = (k % N) * RES - HALF; cxz[2 * r + 1] = Math.floor(k / N) * RES - HALF })
  const parts = [head, new Float32Array(pts), new Uint32Array(starts), cxz, D, W, CL]
  const buf = new Uint8Array(parts.reduce((s, a) => s + Math.ceil(a.byteLength / 4) * 4, 0))
  let o = 0
  for (const a of parts) { buf.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), o); o += Math.ceil(a.byteLength / 4) * 4 }
  return { buf: buf.buffer, stats: { rooms: NR, pieces: area.length, links: links.length, loops: loops.length, points: pts.length / 4, walkM2: walkN * RES * RES } }
}

/** The sculpted ground over world's coast layer, from buildSculpt's buf: { G(x, z), pathEdge(x, z), cliffAt(x, z) (0..1), lines: the paths' points (x, z, bed, half width) and where each path starts among them, centres: x, z per room }. */
export function makeSculpt(world, buf) {
  const S = world.seed * 1000 + 500
  const head = new Float32Array(buf, 0, 8), np = head[2], npt = head[3], NR = head[4]
  if (head[0] !== N || head[1] !== RES) throw new Error(`sculpt: lattice ${head[0]} x ${head[1]} m is not this build's ${N} x ${RES} m`)
  let o = 32
  const P = new Float32Array(buf, o, npt * 4); o += npt * 16
  const starts = new Uint32Array(buf, o, np + 1); o += (np + 1) * 4
  const centres = new Float32Array(buf, o, 2 * NR); o += 8 * NR
  const D = new Int16Array(buf, o, N * N); o += Math.ceil((N * N * 2) / 4) * 4
  const W = new Uint8Array(buf, o, N * N); o += Math.ceil((N * N) / 4) * 4
  const CL = new Uint8Array(buf, o, N * N)
  // Segment q runs from point q to q + 1; each bucket lists the segments whose reach overlaps it.
  const BN = Math.ceil((2 * HALF) / BK), bStart = new Uint32Array(BN * BN + 1), segPath = new Int32Array(npt)
  const lists = Array.from({ length: BN * BN }, () => null)
  for (let p = 0; p < np; p++) for (let q = starts[p]; q < starts[p + 1] - 1; q++) {
    segPath[q] = p
    const r = Math.max(P[q * 4 + 3], P[q * 4 + 7]) + REACH
    const i0 = Math.floor((Math.min(P[q * 4], P[q * 4 + 4]) - r + HALF) / BK), i1 = Math.floor((Math.max(P[q * 4], P[q * 4 + 4]) + r + HALF) / BK)
    const j0 = Math.floor((Math.min(P[q * 4 + 1], P[q * 4 + 5]) - r + HALF) / BK), j1 = Math.floor((Math.max(P[q * 4 + 1], P[q * 4 + 5]) + r + HALF) / BK)
    for (let j = Math.max(0, j0); j <= Math.min(BN - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(BN - 1, i1); i++) (lists[j * BN + i] ??= []).push(q)
  }
  const flat = []
  lists.forEach((l, b) => { if (l) flat.push(...l); bStart[b + 1] = flat.length })
  const segs = Uint32Array.from(flat)

  const at = (arr, x, z) => { const fx = clamp((x + HALF) / RES, 0, N - 1.001), fz = clamp((z + HALF) / RES, 0, N - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * N + i; return lerp(lerp(arr[k], arr[k + 1], u), lerp(arr[k + N], arr[k + N + 1], u), v) }
  // The paths near (x, z): per path its nearest point's distance d, bed b, half width hw and how far along s (m). nearN of them, nearest bed edge first in near[0].
  const MAXN = 8, nd = new Float64Array(MAXN), nb = new Float64Array(MAXN), nh = new Float64Array(MAXN), ns = new Float64Array(MAXN), npth = new Int32Array(MAXN)
  let nearN = 0
  function paths(x, z) {
    nearN = 0
    const bi = Math.floor((x + HALF) / BK), bj = Math.floor((z + HALF) / BK)
    if (bi < 0 || bj < 0 || bi >= BN || bj >= BN) return
    for (let e = bStart[bj * BN + bi], end = bStart[bj * BN + bi + 1]; e < end; e++) {
      const q = segs[e], ax = P[q * 4], az = P[q * 4 + 1], bx = P[q * 4 + 4], bz = P[q * 4 + 5], ux = bx - ax, uz = bz - az, l2 = ux * ux + uz * uz
      const t = l2 > 0 ? clamp(((x - ax) * ux + (z - az) * uz) / l2, 0, 1) : 0, d = Math.hypot(x - ax - ux * t, z - az - uz * t), hw = lerp(P[q * 4 + 3], P[q * 4 + 7], t)
      if (d > hw + REACH) continue
      const p = segPath[q]
      let s = 0
      while (s < nearN && npth[s] !== p) s++
      if (s === nearN) { if (nearN === MAXN) continue; nearN++; npth[s] = p; nd[s] = Infinity }
      if (d - hw < nd[s] - nh[s]) { nd[s] = d; nh[s] = hw; nb[s] = lerp(P[q * 4 + 2], P[q * 4 + 6], t); ns[s] = (q - starts[p] + t) * 2 }
    }
    for (let s = 1; s < nearN; s++) if (nd[s] - nh[s] < nd[0] - nh[0]) { for (const a of [nd, nb, nh, ns, npth]) { const v = a[0]; a[0] = a[s]; a[s] = v } }
  }
  // Rock steps: the land's height carried through a stair whose treads keep a third of its fall and whose risers take the rest. Each block of about 18 m sets its stair off on its own, so risers jog at block borders and never run far on a level line; steps under about 5 m fall within one or two 4 m tile samples and read as painted stripes.
  function steps(x, z, L) {
    const hsz = lerp(5, 11, 0.5 + 0.5 * noise2(x / 90, z / 90, S + 610)), c = cell2(x / 18, z / 18, S + 611), ob = ((c[2] >>> 8) & 255) / 255
    const off = hsz * (0.8 * ob + 0.6 * noise2(x / 47, z / 47, S + 612)), t = (L + off) / hsz, i = Math.floor(t), f = t - i, r = 0.38, a = 0.3
    const p = f < 1 - r ? (a * f) / (1 - r) : a + (1 - a) * smoothstep(0, 1, (f - 1 + r) / r)
    return (i + p) * hsz - off
  }
  /** The ground at (x, z). */
  function G(x, z) {
    let L = world.T(x, z, 'coast') + at(D, x, z) / 100
    paths(x, z)
    const w = (at(W, x, z) / 255) * smoothstep(-0.2, 0.25, noise2(x / 80, z / 80, S + 614)) * (nearN ? smoothstep(nh[0] + 2, nh[0] + 9, nd[0]) : 1)
    if (w > 0.01) L = lerp(L, steps(x, z, L), w)
    if (!nearN) return L
    // Every path near cuts its own falloff into the land: a bank where its bed lies a little under the land, a rock cut with a wandering lip where it lies deep.
    let g = L
    for (let s = 0; s < nearN; s++) {
      const dz = L - nb[s]
      if (dz <= 0) continue
      const deep = smoothstep(1.5, 4, dz), k = lerp(BANK, CUT, deep), f = Math.max(0, nd[s] - nh[s] - deep * 1.6 * (0.5 + 0.5 * noise2(ns[s] / 9, npth[s] * 3.1, S + 613)))
      g = Math.min(g, nb[s] + f * k + 0.05)
    }
    // The nearest path's bed, eased in over its last half metre; a fill under it where the land lies lower.
    const f = nd[0] - nh[0], b = nb[0]
    if (b > L) g = Math.max(g, b - Math.max(0, f) * FILL)
    return lerp(g, b, smoothstep(0.4, -0.4, f))
  }
  /** How far (m) (x, z) lies outside the nearest path's bed: negative on it, Infinity with none within REACH. */
  function pathEdge(x, z) { paths(x, z); return nearN ? nd[0] - nh[0] : Infinity }
  return { G, pathEdge, cliffAt: (x, z) => at(CL, x, z) / 255, lines: { P, starts }, centres }
}
