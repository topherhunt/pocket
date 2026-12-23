// Each wall's planned contour from rim to foot (design/pocket/23-terrain-v17.md, Cliff profiles): out-slopes most, plumb drops and hollows less, by stretches along the wall. The floor an out-slope takes keeps off every node, slide, crossing end and the place each way or drop crosses between rooms, never leaves floor that the graph's rooms cannot reach, and the graph is then drawn round it (graph.js). The field (field.js, faces.js) roughens what is planned here. Three-free.
import { cell2, noise2, hash2, lerp, smoothstep } from '../v16/noise.js'
import { distances, pieces } from './grid.js'
import { RES, OUT } from './relief.js'
import { makeGraph } from './graph.js'

export const WALL = 2.6 // a step over this (m) is a wall
export const KNOTS = 5 // a contour is its push (m, outward positive) at shares 0, 1/4, 1/2, 3/4 and 1 of the way down
const STRETCH = 26 // metres of wall to one profile, about
// The shares, by wall area, of out-slopes, plumb drops and hollows among the stretches under each mean height (m).
const KINDS = [[10, [0.55, 0.25, 0.2]], [18, [0.6, 0.2, 0.2]], [Infinity, [0.7, 0.12, 0.18]]]
const WANT = 0.5, CHANCE = 0.15 // the run per metre of drop that an out-slope is content with, and how far chance may outweigh floor in which stretches are one
const WISH = { least: 6, below: 0.45, above: 0.25, most: 16, share: 0.5 } // the floor asked of the graph before the profiles are drawn: beside walls over `least` m, this much per metre of drop below and above, up to `most` m below and half that above, and no more than `share` of the floor there is
const RUN = [0.4, 0.8] // an out-slope's run per metre of drop, before STEEPEST, which holds an even batter to 0.7 and a pile at the foot to 0.46
const STEEPEST = [0.7, 1] // the most a contour comes out, and draws in, per metre down: the roughening has the rest of OUTWARD and INWARD (faces.js)
const BROW = [0.1, 0.5] // the share of an out-slope's run cut back into the floor above, more where the floor below is short
const DEEP = [0.12, 0.3, 6, 4.5] // a hollow's depth as a share of the drop, its most (m), and the least drop (m) that has one
const UNDER = 3 // how much further (m) a hollow may reach in under the floor above than that floor's free edge
const CLEAR = { node: 1.5, line: 2, end: 5 } // how far (m) a profile's floor keeps off a node, off a slide or where a way or drop crosses between rooms, and off a crossing's end
const NECK = 1 // floor (m) beside a profile's that counts as no way through
const MARGIN = 1, REACH = 40 // floor (m) left before anything kept clear, and the furthest (m) floor is looked for
const PLUMB = [0, 0.3, -0.25, 0.15, 0.45] // m
// Shares of the run from rim to foot: batter, rubble apron under a steep face, rounded shoulder, stepped, jagged pile at the foot.
const OUTS = [[0, 0.25, 0.5, 0.75, 1], [0, 0.16, 0.34, 0.66, 1], [0, 0.34, 0.62, 0.84, 1], [0, 0.32, 0.42, 0.7, 1], [0, 0.1, 0.26, 0.62, 1]]
// Shares of the depth, inward negative: undercut foot, alcove, overhung rim.
const HOLLOWS = [[0, 0, -0.35, -0.85, -1], [0, -0.4, -1, -0.45, 0], [0.5, 0, -0.4, -0.6, -0.5]]

/** A share of 1 for the profile id, a different one for each q. */
const roll = (id, q, S) => hash2(id & 0xffffff, q, S + 500) / 4294967296

/** A wall's contour (m, into v) for the profile id of this kind (0 out-slope, 1 plumb, 2 hollow), T metres tall. Returns the kind it is given at that height. */
function contour(id, kind, T, S, v) {
  const r = (q) => roll(id, q, S)
  if (kind === 2 && T < DEEP[3]) kind = 1
  if (kind === 1) { for (let i = 0; i < KNOTS; i++) v[i] = PLUMB[i] * smoothstep(4, 12, T); return 1 }
  const f = kind ? HOLLOWS[Math.floor(r(1) * HOLLOWS.length)] : OUTS[Math.floor(r(1) * OUTS.length)]
  let up = 0, down = 0
  for (let i = 0; i + 1 < KNOTS; i++) { up = Math.max(up, f[i + 1] - f[i]); down = Math.max(down, f[i] - f[i + 1]) }
  // Every quarter of the way down keeps within STEEPEST.
  const most = (a) => Math.min(up ? (STEEPEST[0] * T) / 4 / up : Infinity, down ? (STEEPEST[1] * T) / 4 / down : Infinity, a)
  if (kind === 0) { const R = most(lerp(RUN[0], RUN[1], r(2)) * T), b = lerp(BROW[0], BROW[1], r(3)); for (let i = 0; i < KNOTS; i++) v[i] = R * (f[i] - b) }
  else { const D = most(Math.min(DEEP[2], lerp(DEEP[0], DEEP[1], r(2)) * T)); for (let i = 0; i < KNOTS; i++) v[i] = D * f[i] }
  return kind
}

/** A box blur of a over r cells each way. */
function blur(a, w, h, r) {
  const t = new Float32Array(w * h), o = new Float32Array(w * h)
  for (let j = 0; j < h; j++) { let s = 0, c = 0; for (let i = -r; i < w; i++) { if (i + r < w) { s += a[j * w + i + r]; c++ } if (i - r - 1 >= 0) { s -= a[j * w + i - r - 1]; c-- } if (i >= 0) t[j * w + i] = s / c } }
  for (let i = 0; i < w; i++) { let s = 0, c = 0; for (let j = -r; j < h; j++) { if (j + r < h) { s += t[(j + r) * w + i]; c++ } if (j - r - 1 >= 0) { s -= t[(j - r - 1) * w + i]; c-- } if (j >= 0) o[j * w + i] = s / c } }
  return o
}

/** The least of a over r cells each way. */
function least(a, w, h, r) {
  const t = new Float32Array(w * h), o = new Float32Array(w * h)
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let m = Infinity; for (let q = Math.max(0, i - r); q <= Math.min(w - 1, i + r); q++) m = Math.min(m, a[j * w + q]); t[j * w + i] = m }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { let m = Infinity; for (let q = Math.max(0, j - r); q <= Math.min(h - 1, j + r); q++) m = Math.min(m, t[q * w + i]); o[j * w + i] = m }
  return o
}

/** The floor beside tall walls that the graph is asked to leave them, 1 a cell. */
function wish(G) {
  const { w, h, n, y, room } = G, sm = blur(y, w, h, 6), on = new Uint8Array(n)
  const go = (k, nx, nz, want) => {
    const i0 = k % w, j0 = Math.floor(k / w), run = []
    let was = y[k]
    for (let q = 0; q * RES < want / WISH.share; q++) {
      const i = Math.round(i0 + nx * q), j = Math.round(j0 + nz * q), l = j * w + i
      if (i < 0 || j < 0 || i >= w || j >= h || room[l] === OUT || (room[l] < 0) !== (room[k] < 0) || Math.abs(y[l] - was) > 1) break
      was = y[l]; run.push(l)
    }
    for (let q = 0; q < Math.min(want / RES, run.length * WISH.share); q++) on[run[q]] = 1
  }
  for (let k = w; k < n - w; k++) for (const l of [k + 1, k + w]) {
    const d = Math.abs(y[k] - y[l])
    if (d < WISH.least || room[k] === OUT || room[l] === OUT || (room[k] < 0 && room[l] < 0)) continue
    const [u, f] = y[k] > y[l] ? [k, l] : [l, k], gx = sm[f - 1] - sm[f + 1], gz = sm[f - w] - sm[f + w], c = Math.hypot(gx, gz)
    if (c < 1e-3) continue
    go(f, gx / c, gz / c, Math.min(WISH.most, WISH.below * d)); go(u, -gx / c, -gz / c, Math.min(WISH.most / 2, WISH.above * d))
  }
  return on
}

/** What a solve (ground.js) leaves out: profiles() round a graph whose nodes and ways stand back from tall walls where there is room. */
export const cliffs = (J) => profiles(J.G, makeGraph({ ...J, G: { ...J.G, scree: wish(J.G) } }), J.links)

/**
 * The solved ground's walls, each given a contour. Returns { bend: KNOTS floats a cell, the contour of the wall whose foot it is; scree: 1 on the floor an out-slope stands on; stats }.
 * graph: makeGraph() of the same ground; links: its crossings.
 */
export function profiles(G, graph, links) {
  const { w, h, n, y, room, x0, z0, S } = G
  // What no profile's floor may reach.
  const lines = new Uint8Array(n), spots = new Uint8Array(n), ends = new Uint8Array(n)
  const mark = (on, x, z) => { const i = Math.round((x - x0) / RES), j = Math.round((z - z0) / RES); if (i >= 0 && j >= 0 && i < w && j < h) on[j * w + i] = 1 }
  const trace = (p) => { for (let i = 0; i + 5 < p.length; i += 3) { const m = Math.max(1, Math.ceil(Math.hypot(p[i + 3] - p[i], p[i + 5] - p[i + 2]) / RES)); for (let q = 0; q <= m; q++) mark(lines, p[i] + ((p[i + 3] - p[i]) * q) / m, p[i + 2] + ((p[i + 5] - p[i + 2]) * q) / m) } }
  for (const s of graph.slides) trace(s.leg)
  for (let k = 0; k < n; k++) if (G.slide[k]) lines[k] = 1
  for (const e of [...graph.ways, ...graph.drops]) lines[e.k] = lines[e.l] = 1
  for (const d of graph.nodes) spots[d.k] = 1
  for (const l of links) { ends[l.ka] = 1; ends[l.kb] = 1 }
  const dl = distances(lines, w, h).d, dn = distances(spots, w, h).d, de = distances(ends, w, h).d
  const kept = (k) => dl[k] < (CLEAR.line / RES) ** 2 || dn[k] < (CLEAR.node / RES) ** 2 || de[k] < (CLEAR.end / RES) ** 2

  // The walls: up, the cell on top; down, the one at the foot.
  const U = [], D = []
  const pair = (k, l) => { if (room[k] === OUT || room[l] === OUT || (room[k] < 0 && room[l] < 0) || G.slide[k] || G.slide[l]) return; const d = y[k] - y[l]; if (d > WALL) { U.push(k); D.push(l) } else if (-d > WALL) { U.push(l); D.push(k) } }
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const k = j * w + i; pair(k, k + 1); pair(k, k + w) }
  const m = U.length, NX = new Float32Array(m), NZ = new Float32Array(m), T = new Float32Array(m)
  const sm = blur(y, w, h, 6)
  for (let e = 0; e < m; e++) {
    const k = D[e], gx = sm[k + 1] - sm[k - 1], gz = sm[k + w] - sm[k - w], l = Math.hypot(gx, gz)
    T[e] = y[U[e]] - y[k]
    if (l > 1e-3) { NX[e] = -gx / l; NZ[e] = -gz / l } else { NX[e] = (k % w) - (U[e] % w); NZ[e] = Math.floor(k / w) - Math.floor(U[e] / w) }
  }

  // The floor each side, out from the wall to whatever is kept clear, a step or the shore; evened out along the wall.
  const level = (l, r, was) => (room[l] < 0) === (r < 0) && room[l] !== OUT && Math.abs(y[l] - was) <= 1
  const free = (k, nx, nz) => {
    if (kept(k)) return 0
    const i0 = k % w, j0 = Math.floor(k / w), r = room[k]
    let best = r < 0 ? 8 : REACH
    for (const t of [-0.45, 0, 0.45]) {
      const c = Math.cos(t), s = Math.sin(t), dx = nx * c - nz * s, dz = nx * s + nz * c
      let was = y[k]
      for (let q = 1; q * RES < best; q++) {
        const i = Math.round(i0 + dx * q), j = Math.round(j0 + dz * q)
        if (i < 0 || j < 0 || i >= w || j >= h) { best = q * RES; break }
        const l = j * w + i
        if (kept(l)) { best = q * RES; break }
        if (!level(l, r, was)) { if (!t) best = q * RES; break } // the footprint's sides stop at a step, as lay() does, without holding it back
        was = y[l]
      }
    }
    return Math.max(0, best - MARGIN)
  }
  const fo = new Float32Array(n).fill(Infinity), fi = new Float32Array(n).fill(Infinity)
  for (let e = 0; e < m; e++) { fo[D[e]] = Math.min(fo[D[e]], free(D[e], NX[e], NZ[e])); fi[U[e]] = Math.min(fi[U[e]], free(U[e], -NX[e], -NZ[e])) }
  const FO = least(fo, w, h, 2), FI = least(fi, w, h, 2)

  // A profile a stretch: the stretches with the most floor for it are the out-slopes.
  const at = new Float64Array(m * 3), all = new Map() // at: the two nearest profiles and how far the second is blended in
  for (let e = 0; e < m; e++) {
    const k = D[e], x = x0 + (k % w) * RES, z = z0 + Math.floor(k / w) * RES, c = cell2(x / STRETCH + 0.3 * noise2(x / 9, z / 9, S + 501), z / STRETCH, S + 502)
    at.set([c[2], c[3], 0.5 * smoothstep(0.2, 0, c[1] - c[0])], e * 3)
    if (!all.has(c[2])) all.set(c[2], { id: c[2], area: 0, tall: 0, fit: 0 })
    const s = all.get(c[2])
    s.area += T[e]; s.tall += T[e] * T[e]; s.fit += T[e] * Math.min(1, (FO[k] + Math.min(FI[U[e]], FO[k] + 4)) / (WANT * T[e]))
  }
  const kinds = new Map()
  for (const s of all.values()) { s.tall /= s.area; s.fit = s.fit / s.area + CHANCE * roll(s.id, 0, S) }
  KINDS.forEach(([under, [out, plumb, hollow]], i) => {
    const some = [...all.values()].filter((s) => s.tall < under && !(i && s.tall < KINDS[i - 1][0])).sort((p, q) => q.fit - p.fit), area = some.reduce((a, s) => a + s.area, 0)
    let sum = 0
    for (const s of some) { kinds.set(s.id, sum < out * area ? 0 : roll(s.id, 9, S) < plumb / (plumb + hollow) ? 1 : 2); sum += s.area }
  })

  // The two nearest are blended where they meet, and swell and shrink along the wall.
  const V = new Float32Array(m * KNOTS), kind = new Uint8Array(m), a = new Float32Array(KNOTS), b = new Float32Array(KNOTS)
  for (let e = 0; e < m; e++) {
    const k = D[e], x = x0 + (k % w) * RES, z = z0 + Math.floor(k / w) * RES, id1 = at[e * 3], id2 = at[e * 3 + 1], mix = at[e * 3 + 2]
    kind[e] = contour(id1, kinds.get(id1), T[e], S, a); contour(id2, kinds.get(id2) ?? kinds.get(id1), T[e], S, b)
    const swell = 0.92 + 0.08 * noise2(x / 13, z / 13, S + 503)
    let hi = 0, lo = 0, brow = 0
    for (let i = 0; i < KNOTS; i++) { const v = swell * lerp(a[i], b[i], mix); V[e * KNOTS + i] = v; hi = Math.max(hi, v); if (i) lo = Math.max(lo, -v); else brow = Math.max(0, -v) }
    const fi = FI[U[e]]
    // An out-slope too long for the floor below cuts further back into the floor above.
    const back = kind[e] === 0 ? Math.max(0, Math.min(hi - FO[k], fi - brow)) : 0
    if (back) { lo = 0; for (let i = 0; i < KNOTS; i++) { const v = (V[e * KNOTS + i] -= back); if (i) lo = Math.max(lo, -v) } hi -= back; brow += back }
    const sp = hi > FO[k] ? FO[k] / hi : 1, sn = Math.min(brow > fi ? fi / brow : 1, lo > fi + UNDER ? (fi + UNDER) / lo : 1)
    for (let i = 0; i < KNOTS; i++) { const q = e * KNOTS + i; V[q] *= V[q] > 0 ? sp : sn }
  }

  // The floor each profile takes; where that leaves floor off a node's piece, or only a neck to it, the end of each profile that does it is drawn in.
  const scree = new Uint8Array(n), by = new Int32Array(n) // by: whose floor it is, a wall + 1, negative at its rim
  const lay = () => {
    scree.fill(0); by.fill(0)
    for (let e = 0; e < m; e++) for (const [k, far, s] of [[D[e], V[e * KNOTS + KNOTS - 1], 1], [U[e], -V[e * KNOTS], -1]]) {
      if (far < RES) continue
      const i0 = k % w, j0 = Math.floor(k / w), r = room[k]
      for (const t of [-0.45, 0, 0.45]) {
        const co = Math.cos(t), si = Math.sin(t), dx = s * (NX[e] * co - NZ[e] * si), dz = s * (NX[e] * si + NZ[e] * co)
        let was = y[k]
        for (let q = 0; q * RES < far; q++) { const i = Math.round(i0 + dx * q), j = Math.round(j0 + dz * q); if (i < 0 || j < 0 || i >= w || j >= h) break; const l = j * w + i; if (!level(l, r, was)) break; was = y[l]; scree[l] = 1; by[l] = s * (e + 1) }
      }
    }
  }
  const hasNode = (P) => { const has = new Uint8Array(P.size.length); for (const d of graph.nodes) if (P.of[d.k] >= 0) has[P.of[d.k]] = 1; return has }
  /** Steps (d, -1 where there is no way) and the next cell (to) from every floor cell to a piece that has a node, over floor of the one room, profiles or no. */
  const homeward = (P, has) => {
    const d = new Int32Array(n).fill(-1), to = new Int32Array(n).fill(-1), q = []
    for (const s of graph.nodes) if (d[s.k] < 0) { d[s.k] = 0; q.push(s.k) }
    for (let k = 0; k < n; k++) if (P.of[k] >= 0 && has[P.of[k]] && d[k] < 0) { d[k] = 0; q.push(k) }
    for (let a = 0; a < q.length; a++) { const k = q[a]; for (const l of [k - 1, k + 1, k - w, k + w]) if (d[l] < 0 && graph.of[l] >= 0 && room[l] === room[k] && Math.abs(y[l] - y[k]) <= 0.95) { d[l] = d[k] + 1; to[l] = k; q.push(l) } }
    return { d, to }
  }
  let rounds = 0, pockets = 0
  for (; ; rounds++) {
    lay()
    const near = distances(scree, w, h), P = pieces(w, h, (k) => graph.of[k] >= 0 && near.d[k] > (NECK / RES) ** 2, (p, q) => room[p] === room[q] && Math.abs(y[p] - y[q]) <= 0.95), has = hasNode(P), shrink = new Set()
    // The shortest way from each piece of floor left without a node back to its room's node: only the profiles standing on it are drawn in.
    const back = homeward(P, has), first = new Map()
    for (let k = 0; k < n; k++) { const p = P.of[k]; if (p >= 0 && !has[p] && P.size[p] >= 4 && back.d[k] >= 0 && !(back.d[first.get(p)] <= back.d[k])) first.set(p, k) }
    for (let k of first.values()) for (; k >= 0; k = back.to[k]) if (near.d[k] <= (NECK / RES) ** 2) shrink.add(by[near.near[k]])
    if (!rounds) pockets = shrink.size
    if (!shrink.size) break
    const cut = rounds >= 10 ? 0 : 0.75
    for (const c of shrink) for (let i = 0, q = (Math.abs(c) - 1) * KNOTS; i < KNOTS; i++, q++) if (V[q] * c > 0) V[q] *= cut
  }

  const bend = new Float32Array(n * KNOTS)
  for (let e = 0; e < m; e++) for (let i = 0; i < KNOTS; i++) bend[D[e] * KNOTS + i] = V[e * KNOTS + i]
  const share = [0, 0, 0], run = []
  for (let e = 0; e < m; e++) { share[kind[e]]++; if (kind[e] === 0 && T[e] > 10) { let hi = -Infinity, lo = Infinity; for (let i = 0; i < KNOTS; i++) { hi = Math.max(hi, V[e * KNOTS + i]); lo = Math.min(lo, V[e * KNOTS + i]) } run.push((hi - lo) / T[e]) } }
  run.sort((p, q) => p - q)
  const pct = (v) => Math.round((100 * v) / m)
  return { bend, scree, stats: { walls: m, out: pct(share[0]), plumb: pct(share[1]), hollow: pct(share[2]), run: run.length ? [0.25, 0.5, 0.75].map((q) => +run[Math.floor(q * (run.length - 1))].toFixed(2)) : [], scree: Math.round(scree.reduce((s, v) => s + v, 0) * RES * RES), pockets, rounds } }
}
