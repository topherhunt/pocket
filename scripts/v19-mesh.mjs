// The v19 mesh as a walker meets it: floors per column read off the level-0 triangles, and the moves between them. The bake (scripts/v19-bake.mjs) walks its mesh before it packs it; the gate (scripts/check-v19-walk.mjs) walks the tiles that shipped.
import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'

export const CLIMB = 1, SAFE = 2.5, LIVE = 4.15, SLOPE = 0.577, HEAD = 2, WADE = 1 // climbed (m), surely survived, perhaps survived, steepest ground stood on, headroom, deepest water waded
export const RES = 0.5
const OFF = [0.13, 0.17] // columns stand off the lattice the mesh and its tiles are cut on, so none runs down an edge
const SLIP = 1.05 // ground less steep than this is slid down, not fallen down

/** The pack's level-0 triangles, skirts left out: { index, P (x, y, z per vertex), I (vertex indices) }. */
function readPack(dir, level = 0) {
  const index = JSON.parse(readFileSync(`${dir}/index.json`)), b = readFileSync(`${dir}/land.bin`), buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.length)
  const tiles = index.tiles.filter((t) => t.l === level), P = new Float32Array(3 * tiles.reduce((a, t) => a + t.nv, 0)), I = new Uint32Array(tiles.reduce((a, t) => a + t.is[2] - t.is[1], 0))
  let v0 = 0, i0 = 0
  for (const t of tiles) {
    const q = new Uint16Array(buf, t.at, t.nv * 4), ix = new Uint16Array(buf, t.at + t.nv * 20, t.ni), w = t.s * 1.25
    for (let v = 0; v < t.nv; v++) { P[(v0 + v) * 3] = t.x - t.s / 8 + (q[v * 4] / 65535) * w; P[(v0 + v) * 3 + 1] = t.y0 + (q[v * 4 + 1] / 65535) * (t.y1 - t.y0); P[(v0 + v) * 3 + 2] = t.z - t.s / 8 + (q[v * 4 + 2] / 65535) * w }
    for (let i = t.is[1]; i < t.is[2]; i++) I[i0++] = v0 + ix[i]
    v0 += t.nv
  }
  return { index, P, I }
}

/** The ground of a baked pack: what walker() returns, with the pack's { index, walk }. */
export function makeGround(dir) {
  const { index, P, I } = readPack(dir), n = index.map.w * index.map.h, plan = inflateRawSync(readFileSync(`${dir}/walk.bin`)), b = readFileSync(`${dir}/water.bin`), water = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))
  const of = new Int16Array(plan.buffer.slice(plan.byteOffset, plan.byteOffset + n * 2)), kind = new Uint8Array(plan.buffer.slice(plan.byteOffset + n * 2, plan.byteOffset + n * 3))
  return { index, walk: JSON.parse(readFileSync(`${dir}/walk.json`)), of, ...walker({ P, I, map: index.map, kind, water }), WL: levels(still(water, index.water), index.map) }
}
/** The water that stands or runs level, of a pack's sheets and their kinds: a fall and its lip cover no rock behind them. */
export const still = (sheets, kinds) => Float32Array.from(kinds.filter(({ kind }) => kind !== 'lip' && kind !== 'fall').flatMap(({ at, n }) => Array.from(sheets.slice(at / 4, at / 4 + n))))

/**
 * The floors of every column of a mesh { P, I }, top down, and how a walker moves over them.
 * The floors of column g are FIRST[g] up to FIRST[g + 1], top down, and floor id stands in column COL[id]: under a tall cliff's ledges there are ten and more.
 * H: height. CEIL: the rock over it. FLAG: 1 stood on, 2 too deep to wade, 3 past the plan, 0 too steep. kind: as walk.bin has it (v19-bake.mjs). A hollow's bottom is stood on however steep its sides.
 */
export function walker({ P, I, map, kind, water: W }) {
  const { x0: mx, z0: mz, w: N, h: NZ } = map, n = N * NZ, x0 = mx + OFF[0], z0 = mz + OFF[1], FIRST = new Int32Array(n + 1)
  let H, CEIL, COL
  const lines = new Map() // slabs of rock thinner than 1 m with air under them: column -> thickness
  {
    // Every crossing of every column, up faces and down faces, chained per column.
    let cap = 1 << 23, used = 0, Y = new Float32Array(cap), next = new Int32Array(cap), up = new Uint8Array(cap)
    const head = new Int32Array(n).fill(-1)
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ax = P[a], az = P[a + 2], bx = P[b] - ax, bz = P[b + 2] - az, cx = P[c] - ax, cz = P[c + 2] - az, det = bz * cx - bx * cz // over 0 where the face looks up
      if (Math.abs(det) < 1e-9) continue
      const i0 = Math.max(0, Math.ceil((ax + Math.min(0, bx, cx) - x0) / RES)), i1 = Math.min(N - 1, Math.floor((ax + Math.max(0, bx, cx) - x0) / RES)), j0 = Math.max(0, Math.ceil((az + Math.min(0, bz, cz) - z0) / RES)), j1 = Math.min(NZ - 1, Math.floor((az + Math.max(0, bz, cz) - z0) / RES))
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = x0 + i * RES - ax, pz = z0 + j * RES - az, u = (pz * cx - px * cz) / det, v = (bz * px - bx * pz) / det
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue
        if (used === cap) { cap *= 2; const y = new Float32Array(cap), q = new Int32Array(cap), f = new Uint8Array(cap); y.set(Y); q.set(next); f.set(up); Y = y; next = q; up = f }
        const g = j * N + i
        Y[used] = P[a + 1] + u * (P[b + 1] - P[a + 1]) + v * (P[c + 1] - P[a + 1]); up[used] = det > 0 ? 1 : 0; next[used] = head[g]; head[g] = used++
      }
    }
    const list = []
    let m = 0
    H = new Float32Array(used); CEIL = new Float32Array(used); COL = new Int32Array(used)
    for (let g = 0; g < n; g++) {
      FIRST[g] = m; list.length = 0
      for (let h = head[g]; h >= 0; h = next[h]) list.push(h)
      list.sort((a, b) => Y[b] - Y[a])
      let ceil = Infinity, top = NaN
      for (const h of list) {
        if (up[h]) { if (ceil - Y[h] >= HEAD) { H[m] = Y[h]; CEIL[m] = ceil; COL[m++] = g } top = Y[h]; ceil = Y[h] }
        else { ceil = Y[h]; if (top - Y[h] < 1 && top - Y[h] > 0.02) lines.set(g, top - Y[h]) }
      }
    }
    FIRST[n] = m; H = H.slice(0, m); CEIL = CEIL.slice(0, m); COL = COL.slice(0, m)
  }
  const M = H.length, FLAG = new Uint8Array(M)
  const WL = levels(W, { x0, z0, w: N, h: NZ })

  const near = (g, h, tol) => { let best = -1, bd = tol; for (let id = FIRST[g]; id < FIRST[g + 1]; id++) { const d = Math.abs(H[id] - h); if (d <= bd) { bd = d; best = id } } return best }
  const inside = (g) => { const i = g % N; return i > 2 && i < N - 3 && g > 3 * N && g < n - 3 * N }
  for (let id = 0; id < M; id++) {
    const g = COL[id], h = H[id]
    if (!inside(g)) continue
    if (h < WL[g] - WADE) { FLAG[id] = 2; continue }
    if (kind[g] === 3 || kind[g] === 5) { FLAG[id] = 3; continue }
    const rise = (o) => { const q = near(o, h, 3 * RES); return q >= 0 ? (H[q] - h) / RES : Infinity }, ex = [rise(g - 1), rise(g + 1)], ez = [rise(g - N), rise(g + N)]
    for (let a = 0; a < 2 && !FLAG[id]; a++) for (let b = 0; b < 2 && !FLAG[id]; b++) if (ex[a] * ex[a] + ez[b] * ez[b] <= SLOPE * SLOPE && Math.abs(rise(g + (a ? 1 : -1) + (b ? N : -N)) - ex[a] - ez[b]) <= 0.6) FLAG[id] = 1
    if (!FLAG[id]) { let low = true; for (const o of [1, -1, N, -N, N + 1, N - 1, 1 - N, -1 - N]) for (let id2 = FIRST[g + o]; id2 < FIRST[g + o + 1]; id2++) { if (H[id2] < h - 0.02 && CEIL[id2] > h + 1) low = false } if (low) FLAG[id] = 1 }
  }

  // Steps from a stood-on floor to another within two columns: each { o: column offset, d: m, via: the columns between }.
  const steps = []
  for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (a || b) { if (Math.max(Math.abs(a), Math.abs(b)) === 2 && Math.abs(a) + Math.abs(b) > 3) continue; steps.push({ o: b * N + a, d: Math.hypot(a, b) * RES, via: Math.max(Math.abs(a), Math.abs(b)) === 1 ? [] : [Math.round(b / 2 + 1e-6) * N + Math.round(a / 2 + 1e-6), Math.round(b / 2 - 1e-6) * N + Math.round(a / 2 - 1e-6)] }) }
  const ring = steps.filter((s) => !s.via.length)
  const links = new Map(), join = (a, b) => { for (const [u, v] of [[a, b], [b, a]]) { if (!links.has(u)) links.set(u, []); links.get(u).push(v) } }
  /** Calls f on each floor walked to from a and back again. */
  const beside = (a, f) => {
    const g = COL[a], h = H[a]
    for (const s of steps) for (let b = FIRST[g + s.o]; b < FIRST[g + s.o + 1]; b++) {
      const d = H[b] - h
      if (FLAG[b] !== 1 || Math.abs(d) > CLIMB + 0.3 * s.d || CEIL[a] < H[b] + HEAD - 0.5 || CEIL[b] < h + HEAD - 0.5) continue
      if (s.via.length && !s.via.some((m) => { for (let q = FIRST[g + m]; q < FIRST[g + m + 1]; q++) { const y = H[q]; if (y <= Math.max(h, H[b]) + 0.35 && y >= Math.min(h, H[b]) - CLIMB) return true } return false })) continue
      f(b)
    }
    const far = links.get(a)
    if (far) for (const b of far) f(b)
  }
  const fell = new Float32Array(M)
  /** Every floor reached from those given, or (back) that reaches them, drops up to `most` taken. only: a mask over columns the flood keeps to. A steep floor passed on the way carries the fall so far; a slope slid down carries none. */
  const flood = (from, most, back = false) => spread(from, most, back, null, -1, new Uint8Array(M))
  const marks = new Uint8Array(M)
  /** Whether floor b is reached from floor a over the columns only(g) allows. */
  const gets = (a, b, most, only) => { const got = [], ok = spread([a], most, false, only, b, marks, got); for (const k of got) marks[k] = 0; return ok }
  /** Every floor reached from floor a over the columns only(g) allows. */
  const over = (a, most, only) => { const got = []; spread([a], most, false, only, -1, marks, got); for (const k of got) marks[k] = 0; return got }
  /** The columns passed on a shortest way from floor a to floor b, over the columns only(g) allows; slid: slopes too steep to stand on may be slid down on the way, as gets() has it. */
  const path = (a, b, only = null, slid = false) => {
    const from = new Map([[a, -1]]), q = [a], out = []
    for (let i = 0; i < q.length && !from.has(b); i++) {
      const c = q[i], g = COL[c], add = (to) => { if (!from.has(to) && (!only || only(COL[to]))) { from.set(to, c); q.push(to) } }
      if (FLAG[c] === 1) beside(c, add)
      if (slid) for (const s of ring) for (let to = FIRST[g + s.o]; to < FIRST[g + s.o + 1]; to++) { const d = H[c] - H[to]; if (d >= 0 && d <= SLIP * s.d && FLAG[to] <= 1 && CEIL[to] >= H[c] + 1) add(to) }
    }
    for (let k = from.has(b) ? b : -1; k >= 0; k = from.get(k)) out.push(COL[k])
    return out
  }
  const spread = (from, most, back, only, goal, seen, got = null) => {
    const st = [...from]
    for (const a of st) { seen[a] = 1; fell[a] = 0; got?.push(a) }
    while (st.length) {
      const a = st.pop(), g = COL[a], h = H[a], had = fell[a]
      if (a === goal) return true
      if (FLAG[a] === 1 && had === 0) beside(a, (b) => { if ((!seen[b] || fell[b] > 0) && (!only || only(COL[b]))) { if (!seen[b]) got?.push(b); seen[b] = 1; fell[b] = 0; st.push(b) } })
      for (const s of ring) {
        const q = g + s.o
        if (only && !only(q)) continue
        for (let b = FIRST[q]; b < FIRST[q + 1]; b++) {
          const d = back ? H[b] - h : h - H[b]
          if (d < 0 || FLAG[b] > 1 || (back ? CEIL[a] < H[b] + 1 : CEIL[b] < h + 1)) continue
          const sum = d <= SLIP * s.d ? 0 : had + d
          if (sum > most) continue
          const v = FLAG[b] === 1 ? 0 : sum
          if (!seen[b] || fell[b] > v + 0.01) { if (!seen[b]) got?.push(b); seen[b] = 1; fell[b] = v; st.push(b) }
        }
      }
    }
    return goal < 0 ? seen : false
  }
  /** The pieces of stood-on ground walked freely both ways: { of (per floor, -1), size (m2) }. */
  const pieces = () => {
    const id = new Int32Array(M).fill(-1), size = [], st = []
    for (let s = 0; s < M; s++) {
      if (FLAG[s] !== 1 || id[s] >= 0) continue
      const c = size.length
      let k = 0
      id[s] = c; st.push(s)
      while (st.length) { const a = st.pop(); k++; beside(a, (b) => { if (id[b] < 0) { id[b] = c; st.push(b) } }) }
      size.push(k * RES * RES)
    }
    return { of: id, size }
  }
  /** The stood-on floor nearest a point, or -1. */
  const at = (x, y, z, r = 3, tol = 1.3) => {
    const i = Math.round((x - x0) / RES), j = Math.round((z - z0) / RES)
    let best = -1, bd = Infinity
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const g = (j + b) * N + i + a; if (g < 0 || g >= n) continue; for (let id = FIRST[g]; id < FIRST[g + 1]; id++) { const d = Math.abs(H[id] - y); if (FLAG[id] === 1 && d <= tol && d + Math.hypot(a, b) * 0.4 < bd) { bd = d + Math.hypot(a, b) * 0.4; best = id } } }
    return best
  }
  const pos = (id) => { const g = COL[id]; return [x0 + (g % N) * RES, H[id], z0 + Math.floor(g / N) * RES] }
  return { P, I, N, NZ, n, M, x0, z0, kind, H, CEIL, FLAG, FIRST, COL, WL, thin: lines, join, beside, flood, gets, over, path, pieces, at, pos, near, inside }
}

const ONWARD = 3 // how far (m) a body runs on once off a slide
const SKIM = 0.6 // the most (m) the slide's floor lies over or under one that is on it still
const RISE = 0.5 // how far (m) over its start a body may stand on its way down, higher being a kerb it climbed, and how far under it is still the top
/** The worst fall (m) a body can take off a slide: by its foot, by its side, or running on from either: { fall, at, cells }. leg: its line, the top first. */
export function spill(G, leg) {
  const { N, H, FLAG, CEIL, FIRST, COL, kind, x0, z0 } = G, [ax, ay, az, bx, , bz] = [...leg.slice(0, 3), ...leg.slice(-3)], far = Math.hypot(bx - ax, bz - az), nx = (bx - ax) / far, nz = (bz - az) / far
  const worst = { fall: 0, at: [ax, ay, az], cells: [] }, top = G.at(ax, ay, az, 4)
  if (top < 0) return worst // told as a slide with no ground at its top
  const lip = (g) => Math.hypot(x0 + (g % N) * RES - ax, z0 + Math.floor(g / N) * RES - az) < 3.5
  // The floor met on stepping from height h into column g: null where rock stands in the way. low: the lowest a body has been since it last stood, as nobody climbs on from a face too steep to stand on.
  const next = (g, h, low) => { for (let b = FIRST[g]; b < FIRST[g + 1]; b++) if (H[b] <= low + CLIMB) return CEIL[b] > h + 1 ? b : null; return null }
  // Whether the slide's own floor lies beside floor b: whoever skims its jagged side is still on it, and falls no further than it does.
  const skims = (b) => { for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const g = COL[b] + v * N + u; if (kind[g] === 2) for (let q = FIRST[g]; q < FIRST[g + 1]; q++) if (Math.abs(H[q] - H[b]) < SKIM) return true } return false }
  const under = (g) => { for (let b = FIRST[g]; b < FIRST[g + 1]; b++) if (H[b] <= H[top] + RISE) return true; return false }
  for (const a of G.over(top, SAFE, (g) => (kind[g] === 2 || lip(g)) && under(g))) {
    const g = COL[a]
    if (kind[g] !== 2 || (FLAG[a] === 1 && H[a] > H[top] - RISE)) continue // whoever still stands level with the top has not set off
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
      if ((!u && !v) || kind[g + v * N + u] === 2) continue
      let c = g, h = H[a], low = h, fall = 0
      const step = (to) => { const b = next(to, h, low); if (b === null) return false; const d = h - H[b], s = Math.hypot((to % N) - (c % N), Math.floor(to / N) - Math.floor(c / N)) * RES; fall = d <= SLIP * s ? 0 : fall + d; c = to; h = H[b]; if (fall > worst.fall) Object.assign(worst, { fall, at: [x0 + (g % N) * RES, H[a], z0 + Math.floor(g / N) * RES], cells: [g, c] }); low = FLAG[b] === 1 ? h : Math.min(low, h); if (FLAG[b] === 1 || skims(b)) fall = 0; return FLAG[b] === 1 ? 1 : 2 }
      // A run that drops back onto the slide ends there.
      const back = (to) => { const b = next(to, h, low); return b !== null && h - H[b] > SLIP * RES && skims(b) }
      let on = step(g + v * N + u)
      for (let q = 0; on === 2 && q < 8; q++) on = step(c + v * N + u)
      if (!on) continue
      const c0 = c
      for (let r = 1; r <= ONWARD / RES && on; r++) { const to = c0 + Math.round(nx * r) + Math.round(nz * r) * N; if (kind[to] === 2 || back(to)) break; on = step(to) }
    }
  }
  return worst
}

/** Whether any of these columns is ground this pack draws. */
const ours = (kind, cells) => cells.some((k) => kind[k] < 4)

/**
 * Ground that a fall perhaps survived leads to from the start, and that no climb, crossing or sure drop leads back from, as places { m2, at (a floor), cells (columns) }, the largest first.
 * Joins the bridges and ladders among links on G first; off holds those with an end in the air. beyond: points of ground as good as the start: that which leads back to it by way of a neighbouring sector, and islands with a landing of their own.
 */
export function traps(G, links, start, beyond) {
  const { FLAG, FIRST, COL, H, N, kind } = G, off = []
  for (const l of links) { if (l.kind === 'arch' || l.kind === 'tunnel') continue; const a = G.at(l.ax, l.ay, l.az, 4), b = G.at(l.bx, l.by, l.bz, 4); if (a < 0 || b < 0) off.push(l); else G.join(a, b) }
  const s = G.at(...start, 6, 3)
  if (s < 0) throw new Error('the start is not on the mesh')
  for (const p of beyond) { const b = G.at(...p); if (b >= 0) G.join(s, b) } // a room that is not on the mesh is a dispute
  const out = G.flood([s], LIVE), home = G.flood([s], SAFE, true), left = new Uint8Array(G.M), places = []
  let ground = 0, reached = 0, held = 0
  for (let k = 0; k < G.M; k++) if (FLAG[k] === 1) { ground++; if (out[k]) reached++; if (out[k] && !home[k]) { left[k] = 1; held++ } }
  for (let k = 0; k < G.M; k++) {
    if (!left[k]) continue
    const st = [k], cells = []; left[k] = 0
    while (st.length) { const a = st.pop(), g = COL[a]; cells.push(g); for (let b = -2; b <= 2; b++) for (let c = -2; c <= 2; c++) for (let o = g + b * N + c, q = FIRST[o]; q < FIRST[o + 1]; q++) { if (left[q] && Math.abs(H[q] - H[a]) < 1.5) { left[q] = 0; st.push(q) } } }
    places.push({ m2: cells.length * RES * RES, at: k, cells })
  }
  return { out, off, places: places.filter((t) => ours(kind, t.cells)).sort((a, b) => b.m2 - a.m2), ground, reached, held }
}

/** Where ground G and the pathability graph { nodes, ways, drops, slides, built } disagree: { at: the floor each room stands on, A: the ground's pieces, holds: piece -> graph pieces on it }, and lists of { what, at: [x, y, z], cells: the columns to blame, and for `unsaid` pairs: the rooms passed between }. */
export function disputes(G, { nodes, ways, drops, slides, built }, links, of) {
  const { N, n } = G, at = nodes.map(([x, y, z]) => G.at(x, y, z)), A = G.pieces(), solid = (i) => links[i].kind === 'arch' || links[i].kind === 'tunnel', joined = [...ways, ...built.filter((_, i) => solid(i))]
  const spot = ([x, y, z]) => Math.round((z - G.z0) / RES) * N + Math.round((x - G.x0) / RES), mask = new Int32Array(n), rb = Math.ceil(BROAD / RES)
  let tag = 0
  const line = (p, f) => { for (let i = 0; i + 5 < p.length; i += 3) { const l = Math.hypot(p[i + 3] - p[i], p[i + 5] - p[i + 2]), s = Math.max(1, Math.ceil(l / 2)); for (let q = 0; q <= s; q++) f(Math.round((p[i] + ((p[i + 3] - p[i]) * q) / s - G.x0) / RES), Math.round((p[i + 2] + ((p[i + 5] - p[i + 2]) * q) / s - G.z0) / RES)) } }
  const strip = (p) => { const t = ++tag; line(p, (a, b) => { for (let v = -rb; v <= rb; v++) mask.fill(t, (b + v) * N + a - rb, (b + v) * N + a + rb + 1) }); return (g) => mask[g] === t }
  const under = (p) => { const c = []; line(p, (a, b) => { for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) c.push((b + v) * N + a + u) }); return c }
  const lost = at.flatMap((f, i) => (f < 0 ? [{ what: `room ${i}, ${nodes[i][5]} m2`, at: nodes[i], cells: under([...nodes[i].slice(0, 3), ...nodes[i].slice(0, 3)]) }] : []))
  // Pieces of ground before anything built joins them: an arch and a tunnel are ground.
  const root = nodes.map((_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i }, holds = new Map(), unsaid = [], shut = [], flat = []
  for (const [a, b] of joined) root[find(a)] = find(b)
  at.forEach((f, i) => { if (f < 0) return; const p = A.of[f]; if (!holds.has(p)) holds.set(p, new Map()); const m = holds.get(p); if (!m.has(find(i))) m.set(find(i), i) })
  // Where the walk passes from ground the graph joins to one room into ground it joins to the other.
  for (const m of holds.values()) if (m.size > 1) { const r = [...m.values()]; for (const b of r.slice(1)) {
    const cells = G.path(at[r[0]], at[b]), over = [], pairs = []
    let last = -1
    cells.forEach((k, q) => { if (of[k] < 0) return; if (last >= 0 && find(of[cells[last]]) !== find(of[k])) { over.push(...cells.slice(last, q + 1)); pairs.push([of[cells[last]], of[k]]) } last = q })
    const k = over[0] ?? cells[0], i = k % N
    unsaid.push({ what: `rooms ${over.length ? `${of[k]}, ${of[over[over.length - 1]]}` : `${r[0]}, ${b}`}`, pairs, at: over.length ? [G.x0 + i * RES, nodes[of[k]][1], G.z0 + Math.floor(k / N) * RES] : nodes[b], cells: over.length ? over : cells })
  } }
  for (const [a, b, p] of joined) {
    if (at[a] < 0 || at[b] < 0) continue
    const what = `rooms ${a} and ${b}`, c = Math.floor(p.length / 6) * 3
    if (A.of[at[a]] !== A.of[at[b]]) shut.push({ what, at: nodes[a], cells: under(p) })
    else if (!G.gets(at[a], at[b], 0.01, strip(p))) flat.push({ what, at: p.slice(c, c + 3), cells: under(p) })
  }
  const one = (what, list) => {
    const no = [], both = [], loose = [], spilt = []
    list.forEach(([a, b, p, leg], i) => {
      const name = `${what} ${i}, rooms ${a} to ${b}`
      if (a < 0 || b < 0 || a === b) { loose.push({ what: name, at: p, cells: [] }); return }
      if (at[a] < 0 || at[b] < 0) return
      if (leg) { const s = spill(G, leg); if (s.fall > SAFE) spilt.push({ what: `${name}, a fall of ${s.fall.toFixed(1)} m off it`, at: s.at, cells: s.cells }) }
      if (!G.gets(at[a], at[b], LIVE, strip(p))) no.push({ what: `${name}, not taken`, at: p, cells: under(leg ?? p) })
      // A slide's rooms may meet elsewhere: it is the slide, and the ground each side of it, that nobody climbs.
      const foot = leg ? G.at(...leg.slice(-3), 4) : at[b], top = leg ? G.at(...leg.slice(0, 3), 4) : at[a]
      if (foot < 0 || top < 0) both.push({ what: `${name} (no ground at its ${foot < 0 ? 'foot' : 'top'})`, at: p, cells: under(leg ?? p) })
      else { const only = strip(leg ?? p); if (G.gets(foot, top, 0.01, only)) both.push({ what: `${name}, climbed`, at: p, cells: G.path(foot, top, only, true) }) }
    })
    return { loose, no: own(no), both: own(both), spilt: own(spilt) }
  }
  const own = (list) => list.filter((d) => !d.cells.length || ours(G.kind, d.cells))
  return { at, A, holds, lost: own(lost), unsaid: own(unsaid), shut: own(shut), flat: own(flat), drop: one('drop', drops), slide: one('slide', slides) }
}

export const PATCH = 30 // the least ground (m2) the graph must know of
/** Places of PATCH m2 or more reached on foot, by out of traps(), that the graph has no room on: { m2, what, at, cells: the steep faces a body comes down there }. A and holds as disputes() gives them. */
export function strays({ FLAG, FIRST, COL, H, N, M, kind, pos }, { A, holds }, out) {
  const seen = new Set(), list = []
  for (let k = 0; k < M; k++) {
    const p = A.of[k]
    if (FLAG[k] !== 1 || !out[k] || kind[COL[k]] === 4 || seen.has(p) || holds.has(p) || A.size[p] < PATCH) continue
    seen.add(p)
    const st = [], way = new Set(), cells = new Set()
    for (let q = k; q < M; q++) if (A.of[q] === p) st.push(q)
    while (st.length) { const a = st.pop(), g = COL[a]; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) for (let c = g + v * N + u, b = FIRST[c]; b < FIRST[c + 1]; b++) { const d = H[b] - H[a]; if (!(d >= 0 && d <= LIVE) || !out[b] || A.of[b] === p) continue; cells.add(c); if (FLAG[b] === 0 && !way.has(b)) { way.add(b); st.push(b) } } }
    list.push({ m2: A.size[p], what: `unknown ground of ${A.size[p].toFixed(0)} m2`, at: pos(k), cells: [...cells] })
  }
  return list
}

export const BROAD = 5 // how far (m) off its drawn line a way may run
export const ALONG = { run: 12, off: 0.2, every: 2 }, UP = { run: 6, rms: 0.15, every: 4 } // a wall is straight along if a level cut of it keeps within `off` of a line for `run`, and straight up if an upright cut does
const THIN = 0.05 // a face narrower than this (m) ends no wall, whichever way it looks
const FALLS = 0.87 // the least a face of a waterfall drops (m)
/** The water's level by cell as the sheets W are drawn: the sea, or an inland sheet. A fall is no standing water, and counts for none; a river's sliver on the inside of a bend may be as steep, but never drops FALLS. The plan's own level runs on into the banks, where none is. Shared, for workers. */
export function levels(W, { x0, z0, w, h }) {
  const L = new Float32Array(new SharedArrayBuffer(w * h * 4))
  for (let q = 0; q < W.length; q += 9) {
    const ax = W[q], az = W[q + 2], bx = W[q + 3] - ax, bz = W[q + 5] - az, cx = W[q + 6] - ax, cz = W[q + 8] - az, by = W[q + 4] - W[q + 1], cy = W[q + 7] - W[q + 1], det = bz * cx - bx * cz
    if (Math.abs(det) < 1e-9 || Math.hypot(by * cz - bz * cy, bx * cy - by * cx) > 0.5 * Math.abs(det) && Math.max(0, by, cy) - Math.min(0, by, cy) > FALLS) continue
    for (let j = Math.max(0, Math.ceil((az + Math.min(0, bz, cz) - z0) / RES)); j < h && z0 + j * RES <= az + Math.max(0, bz, cz); j++) for (let i = Math.max(0, Math.ceil((ax + Math.min(0, bx, cx) - x0) / RES)); i < w && x0 + i * RES <= ax + Math.max(0, bx, cx); i++) {
      const px = x0 + i * RES - ax, pz = z0 + j * RES - az, u = (pz * cx - px * cz) / det, v = (bz * px - bx * pz) / det
      if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) L[j * w + i] = Math.max(L[j * w + i], W[q + 1] + u * (W[q + 4] - W[q + 1]) + v * (W[q + 7] - W[q + 1]))
    }
  }
  return L
}

/** Ground the shape rules hold to nothing: past the plan, and slides with a metre and a half round them. x0, z0: the map's own corner. WL: as levels() has it. { free: 1 per such cell, held(x, z, y): whether ground there is held, and, given y, not deep under water }. */
export function unheld({ kind, N, NZ, n, x0, z0, WL }) {
  const free = new Uint8Array(n)
  for (let k = 3 * N; k < n - 3 * N; k++) if (kind[k] > 2) free[k] = 1; else if (kind[k] === 2) for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) free[k + b * N + a] = 1
  const wet = (k) => Math.max(WL[k], WL[k - 1], WL[k + 1], WL[k - N], WL[k + N], WL[k - N - 1], WL[k - N + 1], WL[k + N - 1], WL[k + N + 1]) // a sheet stops at its bank's own face
  return { free, held: (x, z, y = Infinity) => { const i = Math.round((x - x0) / RES), j = Math.round((z - z0) / RES); return i >= 3 && j >= 3 && i < N - 3 && j < NZ - 3 && !free[j * N + i] && (y === Infinity || y > wet(j * N + i) - 1) } }
}

const BED = -11 // the mesh ends under the sea, below this (m)
const MET = new WeakMap() // what same() gave for the last few meshes
/** The point each point of a mesh is one with: those 5 mm apart are one, as two tiles round a shared one differently. */
function same(P) {
  if (MET.has(P)) return MET.get(P)
  const V = P.length / 3, NEAR = 0.005, S = 0.02, id = new Int32Array(V), grid = new Map(), key = (a, b, c) => ((a + 5e5) * 1e6 + c + 5e5) * 64 + (b & 63), far = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2])
  const find = (v) => { while (id[v] !== v) v = id[v] = id[id[v]]; return v }, cell = (v, c, d) => Math.floor((P[v * 3 + c] + d) / S)
  for (let v = 0; v < V; v++) {
    const a = cell(v, 0, -NEAR), A = cell(v, 0, NEAR), b = cell(v, 1, -NEAR), B = cell(v, 1, NEAR), c = cell(v, 2, -NEAR), C = cell(v, 2, NEAR)
    id[v] = v
    for (let i = a; i <= A; i++) for (let j = b; j <= B; j++) for (let k = c; k <= C; k++) for (const u of grid.get(key(i, j, k)) ?? []) if (far(u, v) < NEAR) id[find(u)] = find(v)
    const k = key(cell(v, 0, 0), cell(v, 1, 0), cell(v, 2, 0)), l = grid.get(k); if (l) l.push(v); else grid.set(k, [v])
  }
  for (let v = 0; v < V; v++) id[v] = find(v)
  MET.set(P, id)
  return id
}
/** The edges of a mesh with a face on one side only, on ground held and over BED: [{ at, m: length }]. */
export function holes({ P, I }, held) {
  const V = P.length / 3, id = same(P), E = new Map(), out = [], far = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2])
  for (let t = 0; t < I.length; t++) { const a = id[I[t]], b = id[I[t % 3 === 2 ? t - 2 : t + 1]], k = a < b ? a * V + b : b * V + a; if (a !== b) E.set(k, (E.get(k) ?? 0) + (a < b ? 1 : -1)) }
  for (const [k, c] of E) if (c) { const a = Math.floor(k / V), b = k % V, at = [0, 1, 2].map((q) => (P[a * 3 + q] + P[b * 3 + q]) / 2); if (at[1] > BED && held(at[0], at[2])) out.push({ at, m: far(a, b) }) }
  return out
}

export const SLAB = 0.5 // the thinnest sheet of rock (m)
/** Sheets of rock thinner than SLAB with air under them, wider than a lip: [{ m2, at, cells }]. free: cells not looked at. */
export function sheets({ thin, N, FIRST, pos }, free) {
  const sheet = (k) => thin.get(k) < SLAB, seen = new Set(), out = []
  for (const k of thin.keys()) {
    if (seen.has(k) || free[k] || ![0, 1, -1, N, -N, N + 1, N - 1, 1 - N, -1 - N].every((o) => sheet(k + o))) continue
    const cells = [k]
    seen.add(k)
    for (const c of cells) for (const o of [1, -1, N, -N]) if (sheet(c + o) && !seen.has(c + o)) { seen.add(c + o); cells.push(c + o) }
    out.push({ m2: cells.length * RES * RES, at: pos(FIRST[k]), cells })
  }
  return out
}

export const SLANT = [27, 43], DISC = 1.13 // slopes nobody can read (degrees), and the radius (m) of the smallest patch of one stood on (4 m2)
/** Patches of slope in the SLANT band that hold a body: { list: [{ m2, at, cells }], share: how much of the columns has such a face at all }. free: cells not looked at. */
export function slants({ P, I, N, NZ, n, x0, z0, FLAG, near }, free) {
  const on = new Uint8Array(n), yy = new Float32Array(n), hi = Math.cos(SLANT[0] * Math.PI / 180), lo = Math.cos(SLANT[1] * Math.PI / 180)
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ax = P[a], az = P[a + 2], bx = P[b] - ax, by = P[b + 1] - P[a + 1], bz = P[b + 2] - az, cx = P[c] - ax, cy = P[c + 1] - P[a + 1], cz = P[c + 2] - az, det = bz * cx - bx * cz, up = det / (Math.hypot(by * cz - bz * cy, det, bx * cy - by * cx) || 1)
    if (up < lo || up > hi || P[a + 1] < -1 || det < 1e-9) continue
    const i0 = Math.max(0, Math.ceil((ax + Math.min(0, bx, cx) - x0) / RES)), i1 = Math.min(N - 1, Math.floor((ax + Math.max(0, bx, cx) - x0) / RES)), j0 = Math.max(0, Math.ceil((az + Math.min(0, bz, cz) - z0) / RES)), j1 = Math.min(NZ - 1, Math.floor((az + Math.max(0, bz, cz) - z0) / RES))
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const px = x0 + i * RES - ax, pz = z0 + j * RES - az, u = (pz * cx - px * cz) / det, v = (bz * px - bx * pz) / det, k = j * N + i; if (u >= 0 && v >= 0 && u + v <= 1 && !free[k]) { const y = P[a + 1] + u * by + v * cy, f = near(k, y, 0.4); if (f >= 0 && FLAG[f] === 2) continue; on[k] = 1; yy[k] = y } }
  }
  const R = DISC / RES, disc = [], seen = new Uint8Array(n), list = []
  for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (a * a + b * b <= R * R) disc.push(b * N + a)
  for (let k = 4 * N; k < n - 4 * N; k++) {
    if (seen[k] || !on[k] || !disc.every((o) => on[k + o])) continue
    const cells = [k]
    seen[k] = 1
    for (const c of cells) for (const o of [1, -1, N, -N]) if (on[c + o] && !seen[c + o]) { seen[c + o] = 1; cells.push(c + o) }
    list.push({ m2: cells.length * RES * RES, at: [x0 + (k % N) * RES, yy[k], z0 + Math.floor(k / N) * RES], cells })
  }
  return { list: list.sort((a, b) => b.m2 - a.m2), share: on.reduce((a, v) => a + v, 0) / n }
}

export const NECK = 2 // the least a pillar's waist may be (m2)
/** Waists: level cuts of rock, closed and under NECK, with one twice as wide right over them: [{ m2, at, cells }]. held: as unheld() has it. */
export function waists(G, held) {
  const { P, I, N, x0, z0 } = G, rings = new Map(), thin = [], out = []
  cuts(G, new Uint8Array(I.length / 3).fill(1), 1, 1, (line, h) => {
    const end = line.indexOf(line[0], 1), [ox, , oz] = line[0]
    if (end < 3 || end > 400) return
    let s = 0, x = 0, z = 0
    for (let i = 1; i < end - 1; i++) { const p = line[i], q = line[i + 1], d = ((p[0] - ox) * (q[2] - oz) - (q[0] - ox) * (p[2] - oz)) / 2; s += d; x += (d * (p[0] + q[0] - 2 * ox)) / 3; z += (d * (p[2] + q[2] - 2 * oz)) / 3 }
    if (!s) return
    x = ox + x / s; z = oz + z / s
    if (Math.abs(s) < 60) { if (!rings.has(h)) rings.set(h, []); rings.get(h).push({ s: Math.abs(s), x, z }) }
  })
  for (const [h, list] of rings) for (const r of list) if (r.s < NECK && held(r.x, r.z) && (rings.get(h + 1) ?? []).some((u) => u.s > 2 * r.s && u.s > 1 && Math.hypot(u.x - r.x, u.z - r.z) < 2)) thin.push({ ...r, h, over: 0, air: false })
  // A waist has rock in its middle from a metre under it to a metre and a half over it; a ring round air, and the tip of an overhang, do not.
  for (let t = 0; thin.length && t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, x0 = Math.min(P[a], P[b], P[c]), x1 = Math.max(P[a], P[b], P[c]), z0 = Math.min(P[a + 2], P[b + 2], P[c + 2]), z1 = Math.max(P[a + 2], P[b + 2], P[c + 2])
    for (const r of thin) {
      if (r.x < x0 || r.x > x1 || r.z < z0 || r.z > z1) continue
      const bx = P[b] - P[a], bz = P[b + 2] - P[a + 2], cx = P[c] - P[a], cz = P[c + 2] - P[a + 2], det = bz * cx - bx * cz, px = r.x - P[a], pz = r.z - P[a + 2], u = (pz * cx - px * cz) / det, v = (bz * px - bx * pz) / det
      if (!det || u < 0 || v < 0 || u + v > 1) continue
      const y = P[a + 1] + u * (P[b + 1] - P[a + 1]) + v * (P[c + 1] - P[a + 1])
      if (y > r.h) r.over++
      if (y > r.h - 1 && y < r.h + 1.5) r.air = true
    }
  }
  for (const r of thin) if (r.over & 1 && !r.air) out.push({ m2: r.s, at: [r.x, r.h, r.z], cells: [Math.round((r.z - z0) / RES) * N + Math.round((r.x - x0) / RES)] })
  return out
}

/** A closed line with its first stretch again at its end, so a run over the place it starts at is whole. */
const lap = (p) => { const out = [...p, p[0]]; for (let i = 1, l = 0; i < p.length && l < ALONG.run + 1; i++) { l += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]); out.push(p[i]) } return out }
/** The lines a family of planes cuts from the triangles with on[t] set, 2 for one too thin to have a side. axis 0, 1, 2: across x, y or z, `every` metres apart. f(points as [x, y, z], plane). side(t): whether triangle t is seen square enough on. short: a line runs on over any other face it crosses in this many metres or less. */
function cuts({ P, I }, on, axis, every, f, side = () => true, short = 0) {
  const fits = (t) => on[t] === 2 || (on[t] === 1 && side(t)) // 3: too level to be wall
  const V = P.length / 3, by = new Map(), one = same(P) // shading and tiling repeat a point; a line must run on through it
  for (let t = 0; t < I.length / 3; t++) {
    if (!on[t] || (!short && !fits(t))) continue
    const a = P[I[t * 3] * 3 + axis], b = P[I[t * 3 + 1] * 3 + axis], c = P[I[t * 3 + 2] * 3 + axis], hi = Math.max(a, b, c)
    for (let q = Math.floor((Math.min(a, b, c) - 0.37) / every) + 1; q * every + 0.37 <= hi; q++) { if (axis === 1 && q < 0) continue; let l = by.get(q); if (!l) by.set(q, (l = [])); l.push(t) }
  }
  for (const [q, list] of by) {
    const h = q * every + 0.37, at = new Map(), ends = new Map()
    for (const t of list) {
      const e = []
      for (let s = 0; s < 3; s++) {
        const u = one[I[t * 3 + s]], v = one[I[t * 3 + (s + 1) % 3]], a = P[u * 3 + axis], b = P[v * 3 + axis]
        if (a > h === b > h) continue
        const id = u < v ? u * V + v : v * V + u
        e.push(id)
        if (!at.has(id)) { const w = (h - a) / (b - a); at.set(id, [0, 1, 2].map((c) => P[u * 3 + c] + w * (P[v * 3 + c] - P[u * 3 + c]))) }
      }
      if (e.length === 2 && short && !fits(t) && Math.hypot(...at.get(e[0]).map((v, c) => v - at.get(e[1])[c])) > short) continue
      if (e.length === 2) for (const [u, v] of [e, [e[1], e[0]]]) { if (!ends.has(u)) ends.set(u, []); ends.get(u).push(v) }
    }
    // Where more than two faces share an edge, the line runs on the straightest way.
    const turn = (a, b, c) => { const u = [0, 1, 2].map((i) => b[i] - a[i]), v = [0, 1, 2].map((i) => c[i] - b[i]); return (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v) || 1) }
    const next = (out, k, free) => (free.length < 2 || out.length < 2 ? free[0] : free.reduce((p, q) => (turn(out[out.length - 2], at.get(k), at.get(q)) > turn(out[out.length - 2], at.get(k), at.get(p)) ? q : p)))
    const done = new Set(), trace = (s) => { const out = [at.get(s)]; let k = s; done.add(s); for (;;) { const g = next(out, k, ends.get(k).filter((v) => !done.has(v))); if (g === undefined) return out; done.add(g); out.push(at.get(g)); k = g } }
    for (const [s, e] of ends) if (e.length === 1 && !done.has(s)) f(trace(s), h)
    for (const s of ends.keys()) if (!done.has(s)) f(lap(trace(s)), h)
  }
}
/** A line's points every `d` metres along it, the first `from` metres in. */
const even = (p, d, from = 0) => { const out = []; let left = from; for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i], l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (!l) continue; let t = left; for (; t <= l; t += d) out.push(a.map((v, c) => v + (b[c] - v) * (t / l))); left = t - l } return out }

/** Straight stretches of wall: { along, up: lists of { at, nx, nz, dir: the way it runs }, km: the length of level and of upright cuts looked at }. fine: how many times closer the cuts lie, and closer along them, phases: from how many starts a cut is sampled, as a wall near the limit may pass or fail by where its cut began, and strict: how many times less straight a wall may be to count than the gate has it; it may be a fifth of that shorter and less upright, as tiling moves a point a little, and a face crossed for less than THIN metres does not end it, as tiling may cut one that thin. */
export function straights(mesh, held, { fine = 1, strict = 1, phases = 1 } = {}) {
  const { P, I } = mesh, nt = I.length / 3, on = new Uint8Array(nt), NX = new Float32Array(nt), NZ = new Float32Array(nt), along = [], up = [], km = [0, 0]
  const slack = 1 + (strict - 1) / 5, RUN = [ALONG.run, UP.run].map((r) => r / slack), SIDE = 0.7 / slack, short = strict > 1 ? THIN : 0
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1
    NX[t] = x / l; NZ[t] = z / l; on[t] = l < THIN * Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) ? 2 : Math.abs(y) < 0.64 * slack * l ? 1 : short ? 3 : 0
  }
  { const S = 0.5, m = Math.round(RUN[0] / S), off = ALONG.off * strict
    cuts(mesh, on, 1, ALONG.every / fine, (line) => { const first = [along.length, up.length]; for (let f = 0; f < phases; f++) {
      const p = even(line, S, (f * S) / phases), was = along.length
      if (!f) km[0] += (p.length * S) / 1000
      for (let i = 0; i + m < p.length; i++) {
        const a = p[i], b = p[i + m], l = Math.hypot(b[0] - a[0], b[2] - a[2])
        if (l < m * S * 0.97) continue
        let lo = 0, hi = 0
        for (let j = i; j <= i + m && hi - lo <= 2 * off; j++) { const d = ((p[j][0] - a[0]) * (b[2] - a[2]) - (p[j][2] - a[2]) * (b[0] - a[0])) / l; lo = Math.min(lo, d); hi = Math.max(hi, d) }
        const at = p[i + (m >> 1)]
        if (hi - lo <= 2 * off && held(at[0], at[2], at[1]) && !along.slice(first[0], was).some((w) => Math.hypot(w.at[0] - at[0], w.at[1] - at[1], w.at[2] - at[2]) < RUN[0] / 2)) { along.push({ at, nx: (b[2] - a[2]) / l, nz: -(b[0] - a[0]) / l, dir: [(b[0] - a[0]) / l, 0, (b[2] - a[2]) / l] }); i += m }
      }
    } }) }
  for (const axis of [0, 2]) { const S = 0.25, m = Math.round(RUN[1] / S), o = 2 - axis
    cuts(mesh, on, axis, UP.every / fine, (line) => { const first = [along.length, up.length]; for (let f = 0; f < phases; f++) {
      const p = even(line, S, (f * S) / phases), was = up.length
      if (!f) km[1] += (p.length * S) / 1000
      for (let i = 0; i + m < p.length; i++) {
        // Down or up the whole run, and its offsets from the best line through it, against height.
        let sy = 0, so = 0, yy = 0, yo = 0, oo = 0, c = 0, j = i
        for (; j < p.length && Math.abs(p[j][1] - p[i][1]) < RUN[1]; j++) { const y = p[j][1] - p[i][1], u = p[j][o] - p[i][o]; sy += y; so += u; yy += y * y; yo += y * u; oo += u * u; c++ }
        if (j >= p.length) continue // a line may run up one wall and down the next, so a later start can still have the whole height
        const vy = yy - sy * sy / c, vo = oo - so * so / c, vx = yo - sy * so / c, rms = Math.sqrt(Math.max(0, vo - vx * vx / vy) / c), at = p[(i + j) >> 1]
        if (rms < UP.rms * strict && held(at[0], at[2], at[1]) && !up.slice(first[1], was).some((w) => Math.hypot(w.at[0] - at[0], w.at[1] - at[1], w.at[2] - at[2]) < RUN[1] / 2)) { up.push({ at, nx: axis ? 0.9 : 0.4, nz: axis ? 0.4 : 0.9, dir: [0, 1, 0] }); i = j }
      }
    } }, (t) => Math.abs(axis ? NX[t] : NZ[t]) >= SIDE, short) }
  return { along, up, km }
}

const NUDGE = 0.001, NUDGES = 3 // a pack rounds each point by up to about this (m): a mesh is sound only if this many copies of it, moved so, are too
/** The copies of a mesh with each point moved by up to NUDGE, unlike in each. A point's move hangs on where it is alone, so a place that is left as it was is moved as it was. */
export const nudged = ({ pos, idx }) => Array.from({ length: NUDGES }, (_, r) => ({ idx, pos: pos.map((v, i) => { const o = i - (i % 3), h = Math.sin(pos[o] * 12.9898 + pos[o + 1] * 78.233 + pos[o + 2] * 37.719 + (i % 3) * 4.581 + r * 9.151) * 43758.5453; return v + (h - Math.floor(h) - 0.5) * 2 * NUDGE }) }))
