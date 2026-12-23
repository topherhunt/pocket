// Ways up on foot to the high ground nothing else reaches, a mesa top above all: a path of slabs climbing round its sides, leaning on the cliff or cut into it (design/pocket/23-terrain-v17.md). Laid on the solved ground, whose ledges are then read and settled again. Three-free.
import { hash2, clamp, lerp, noise2 } from '../v16/noise.js'
import { RES, clean, pinches } from './relief.js'

const LEAST = 100 // the smallest high place (m2) worth a path
const STEP = 3, RISE = 0.5, CLIMB = [2, 2] // the search: its cell and its bin of height (m), and the most bins climbed over one cell, straight and aslant
const GRADE = 0.36 // the steepest a path climbs (rise over run), its slabs' tilt and the steps between them together
const COST = { reach: 320, lean: 0.03, stand: 0.35, notch: 0.06, trench: 0.5, ground: 0.6, top: 0.4 } // the most a path may cost (m); per metre walked and metre of height: rock built up against a cliff, and free-standing; cut off an edge, and through the middle; per metre walked on ground already joined, and over another top
const MEET = { far: 1.5, cells: 5 } // an end stands no further (m) off the ground it meets, along at least so many cells
const SPAN = 80 // how far (m) round a place its path may run
const SLAB = { long: [5.5, 9.5], half: [2.1, 3.2], tilt: 0.3, step: 0.5, warp: [0.7, 0.35] } // the slabs: length, half width, steepest, the step between two, and how far their borders wander, by octave (m)
const SCRAP = 48 // a path may cut off a corner of fewer cells than this: iron() and join() see to it
const PEG = { tall: 4.7, cost: 10, fits: [4, 5.6] } // a ladder at the top of a path: its height (m), its cost, and the steps it can stand against

/** A min-heap of states by cost. */
function heap() {
  const c = [], v = []
  return {
    get n() { return c.length },
    push(k, x) { let i = c.length; c.push(k); v.push(x); while (i) { const p = (i - 1) >> 1; if (c[p] <= k) break; c[i] = c[p]; v[i] = v[p]; i = p } c[i] = k; v[i] = x },
    pop() { const out = [c[0], v[0]], k = c.pop(), x = v.pop(), n = c.length; if (n) { let i = 0; for (;;) { let q = 2 * i + 1; if (q >= n) break; if (q + 1 < n && c[q + 1] < c[q]) q++; if (c[q] >= k) break; c[i] = c[q]; v[i] = v[q]; i = q } c[i] = k; v[i] = x } return out },
  }
}

/** The cheapest way from place t down to ground already joined, as points [x, y, z] in cells from the top down, or null. shut(k): whether cell k may not be touched. at.peg: it may start at the foot of a ladder off t. */
function search(G, Z, t, done, shut, at) {
  const { w, h, y } = G, C = STEP / RES, pad = Math.ceil(SPAN / STEP), i0 = Math.max(4, at.i0 - pad * C), j0 = Math.max(4, at.j0 - pad * C), cw = Math.floor((Math.min(w - 5, at.i1 + pad * C) - i0) / C), ch = Math.floor((Math.min(h - 5, at.j1 + pad * C) - j0) / C), n = cw * ch
  const mean = new Float32Array(n), bad = new Uint8Array(n), zone = new Int32Array(n), mid = (c) => (j0 + Math.floor(c / cw) * C + C / 2) * w + i0 + (c % cw) * C + C / 2
  let low = Infinity, high = -Infinity
  for (let c = 0; c < n; c++) {
    const k = mid(c)
    let s = 0, of = Z.of[k]
    for (let b = -2; b <= 2; b += 2) for (let a = -2; a <= 2; a += 2) { const l = k + b * w + a; if (shut(l) || shut(l + (b * w + a))) bad[c] = 1; s += y[l] / 9; if (Z.of[l] !== of) of = -1 }
    mean[c] = s; zone[c] = of
    if (!bad[c]) { low = Math.min(low, s); high = Math.max(high, s) }
  }
  if (low > at.top + 2) return null // no free ground about it but what stands over it
  const L = Math.ceil((Math.min(high, at.top + 2) - low) / RISE) + 2, cost = new Float64Array(n * L).fill(Infinity), prev = new Int32Array(n * L).fill(-1), H = heap()
  for (let c = 0; c < n; c++) if (zone[c] === t && !bad[c]) { const s = c * L + clamp(Math.round((mean[c] - low) / RISE), 0, L - 1); cost[s] = 0; H.push(0, s) }
  if (at.peg) for (let c = cw; c < n - cw; c++) if (zone[c] !== t && !bad[c]) for (const d of [c - 1, c + 1, c - cw, c + cw]) {
    const s = c * L + Math.round((mean[d] - PEG.tall - low) / RISE)
    if (zone[d] === t && !bad[d] && s >= c * L && cost[s] > PEG.cost) { cost[s] = PEG.cost; H.push(PEG.cost, s) }
  }
  while (H.n) {
    const [v, s] = H.pop(), c = Math.floor(s / L), lv = s % L
    if (v > cost[s] || v > COST.reach) continue
    if (zone[c] >= 0 && done(zone[c]) && Math.abs(mean[c] - low - lv * RISE) <= RISE) { const out = []; for (let q = s; q >= 0; q = prev[q]) { const k = mid(Math.floor(q / L)); out.push([k % w, (q % L) * RISE + low, Math.floor(k / w)]) } return { cost: v, pts: out.reverse() } }
    // Never over, or close beside, its own way down so far.
    const own = []
    for (let q = prev[s], m = 0; q >= 0 && m < 70; q = prev[q], m++) if (m > 1) { const p = Math.floor(q / L); own.push(p % cw, Math.floor(p / cw)) }
    const ci = c % cw, cj = Math.floor(c / cw)
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const i = ci + a, j = cj + b, d = c + b * cw + a
      if ((!a && !b) || i < 1 || j < 1 || i >= cw - 1 || j >= ch - 1 || bad[d]) continue
      let near = false
      for (let q = 0; q < own.length && !near; q += 2) near = (own[q] - i) ** 2 + (own[q + 1] - j) ** 2 < 4
      if (near) continue
      let top = -Infinity, foot = Infinity
      for (const o of [-1, 1, -cw, cw]) { top = Math.max(top, mean[d + o]); foot = Math.min(foot, mean[d + o]) }
      const len = a && b ? STEP * Math.SQRT2 : STEP, most = CLIMB[a && b ? 1 : 0]
      // Smoothing cuts a corner's length and not its climb, so two steps climb no more than the way straight across them carries.
      const q = prev[s], o = Math.floor(q / L), was = q < 0 ? lv : q % L, bins = q < 0 ? most : Math.floor((GRADE * STEP * Math.hypot(i - (o % cw), j - Math.floor(o / cw))) / RISE)
      for (let u = -most; u <= most; u++) {
        const l = lv + u
        if (l < 0 || l >= L || Math.abs(l - was) > bins) continue
        const at = low + l * RISE, off = at - mean[d], z = zone[d]
        const rate = Math.abs(off) <= RISE ? (z === t ? 0.1 : z >= 0 && !done(z) ? COST.top : 1) : off > 0 ? 1 + off * (top >= at - 1 ? COST.lean : COST.stand) + (z >= 0 && done(z) ? COST.ground : 0) : 1 - off * (foot <= at + 1 ? COST.notch : COST.trench), to = v + len * rate, p = d * L + l
        if (to < cost[p]) { cost[p] = to; prev[p] = s; H.push(to, p) }
      }
    }
  }
  return null
}

/** Cuts the line into slabs and reads off which cells each takes and how high: { cells: [k, slab, y], slabs, mids }, or null where it crosses shut ground. */
function slabs(G, line, shut, salt) {
  const { w, S } = G, rnd = (q) => (hash2(salt & 65535, q, S + 91) >>> 8) / 16777216
  let pts = line.map((p) => [...p])
  for (let it = 0; it < 2; it++) pts = pts.map((p, q) => (q && q < pts.length - 1 ? p.map((v, a) => (pts[q - 1][a] + 2 * v + pts[q + 1][a]) / 4) : p))
  const at = [0]
  for (let q = 1; q < pts.length; q++) at.push(at[q - 1] + Math.hypot(pts[q][0] - pts[q - 1][0], pts[q][2] - pts[q - 1][2]) * RES)
  const all = at[at.length - 1], on = (s) => { let q = 1; while (q < at.length - 1 && at[q] < s) q++; const t = clamp((s - at[q - 1]) / (at[q] - at[q - 1]), 0, 1); return pts[q].map((v, a) => lerp(pts[q - 1][a], v, t)) }
  const cut = [0]
  for (let q = 0; ; q++) { const next = cut[q] + lerp(...SLAB.long, rnd(q)); if (next > all - SLAB.long[0] * 0.7) break; cut.push(next) }
  cut.push(all)
  const list = cut.slice(1).map((s1, q) => {
    const s0 = cut[q], a = on(s0), b = on(s1), len = Math.hypot(b[0] - a[0], b[2] - a[2]) * RES || 1, g = (b[1] - a[1]) / len, tilt = Math.sign(g) * Math.min(SLAB.tilt, Math.max(Math.abs(g) * lerp(0.6, 1, rnd(200 + q)), Math.abs(g) - SLAB.step / len))
    return { x: (a[0] + b[0]) / 2, z: (a[2] + b[2]) / 2, y: (a[1] + b[1]) / 2, ux: ((b[0] - a[0]) * RES) / len, uz: ((b[2] - a[2]) * RES) / len, tilt, roll: (rnd(300 + q) - 0.5) * 0.14, left: lerp(...SLAB.half, rnd(400 + q)), right: lerp(...SLAB.half, rnd(500 + q)), skew: (rnd(600 + q) - 0.5) * 1.1 }
  })
  const best = new Map(), R = Math.ceil((SLAB.half[1] + 1.5) / RES)
  for (let q = 1; q < pts.length; q++) {
    const [ax, , az] = pts[q - 1], [bx, , bz] = pts[q], dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz)
    for (let j = Math.floor(Math.min(az, bz)) - R; j <= Math.max(az, bz) + R; j++) for (let i = Math.floor(Math.min(ax, bx)) - R; i <= Math.max(ax, bx) + R; i++) {
      const x = G.x0 + i * RES, z = G.z0 + j * RES, [p, r] = SLAB.warp, px = i + (p * noise2(x / 4.2, z / 4.2, S + 92) + r * noise2(x / 1.7, z / 1.7, S + 93)) / RES, pz = j + (p * noise2(x / 4.2, z / 4.2, S + 94) + r * noise2(x / 1.7, z / 1.7, S + 95)) / RES
      const t = clamp(((px - ax) * dx + (pz - az) * dz) / (len * len), 0, 1), ox = px - ax - dx * t, oz = pz - az - dz * t, off = Math.hypot(ox, oz) * RES, k = j * w + i
      if (off > SLAB.half[1] || (best.has(k) && best.get(k).off <= off)) continue
      best.set(k, { off, side: ox * dz - oz * dx > 0 ? off : -off, s: lerp(at[q - 1], at[q], t) })
    }
  }
  const cells = []
  for (const [k, { off, side, s }] of best) {
    let q = 0
    while (q < list.length - 1 && s + side * list[q].skew > cut[q + 1]) q++
    const c = list[q]
    if (off > (side > 0 ? c.right : c.left)) continue
    if (shut(k)) { if (off < 1.4) return null; continue }
    const i = ((k % w) - c.x) * RES, j = (Math.floor(k / w) - c.z) * RES
    cells.push([k, q, c.y + c.tilt * (i * c.ux + j * c.uz) + c.roll * (i * c.uz - j * c.ux)])
  }
  return { cells, n: list.length, joints: cut.map(on), all }
}

/**
 * Lays a path up to every high place of LEAST or more that Z and R leave apart and a path can climb to, cheapest for its size first; each place joined is ground for the next to start from. firm: cells nothing may move.
 * peg: a path may end in a ladder. walked(k): whether cell k is ground no path may part.
 * Returns the gates to hold, as planGates() takes them, what was laid, and the slabs a ladder goes up from.
 */
export function ascents(G, Z, R, firm, { peg = false, walked = (k) => Z.of[k] >= 0 && R.kept[Z.of[k]] === 1 } = {}) {
  const { w, n, room, y, wl } = G, box = new Map(), got = new Set(), gates = [], made = [], pegs = new Set(), near = new Uint8Array(n), was = [room.slice(), y.slice()], aside = new Uint8Array(n)
  for (const s of G.slides) { const r = s.wide / RES; for (let b = -Math.ceil(r); b <= r; b++) for (let a = -Math.ceil(r); a <= r; a++) if (a * a + b * b < r * r) aside[(s.cz + b) * w + s.cx + a] = 1 }
  for (let k = 0; k < n; k++) {
    const z = Z.of[k]
    if (z < 0 || R.kept[z] || Z.size[z] < LEAST || wl[k] > 0) continue
    const i = k % w, j = Math.floor(k / w), o = box.get(z)
    if (!o) box.set(z, { z, i0: i, i1: i, j0: j, j1: j, top: y[k], tries: 0, stale: true, peg }); else { o.i0 = Math.min(o.i0, i); o.i1 = Math.max(o.i1, i); o.j1 = j; o.top = Math.max(o.top, y[k]) }
  }
  const laid = new Uint8Array(n), spare = new Uint8Array(n), shut = (k) => room[k] < 0 || wl[k] > 0 || firm[k] === 1 || aside[k] === 1 || laid[k] === 1 || spare[k] === 1, done = (z) => R.kept[z] === 1 || got.has(z)
  let todo = [...box.values()]
  // What changes within a box is looked at afresh by the places whose window takes it in.
  const pad = SPAN / RES, touch = (i0, j0, i1, j1) => { for (const t of todo) if (i1 > t.i0 - pad && i0 < t.i1 + pad && j1 > t.j0 - pad && j0 < t.j1 + pad) t.stale = true }
  while (todo.length) {
    for (const o of todo) if (o.stale) { o.way = search(G, Z, o.z, done, shut, o); o.stale = false }
    const found = todo.filter((o) => o.way).map((o) => ({ o, way: o.way })).sort((a, b) => a.way.cost - b.way.cost)
    let any = false
    for (const { o, way } of found) {
      if (way.pts.some(([i, , j]) => laid[Math.round(j) * w + Math.round(i)])) continue
      // From where it leaves the top to the first point on joined ground.
      const off = way.pts.findIndex(([i, v, j]) => Z.of[j * w + i] !== o.z || Math.abs(y[j * w + i] - v) > 2 * RISE), from = Math.max(0, off - 1)
      const P = way.pts.length - from < 3 ? null : slabs(G, way.pts.slice(from), shut, way.pts[0][2] * w + way.pts[0][0])
      // One that a path laid this round stands in the way of looks again in the next.
      if (!P && any) continue
      todo = todo.filter((t) => t !== o)
      if (!P || P.cells.length < 40) continue
      const xs = P.cells.map(([k]) => k % w), zs = P.cells.map(([k]) => Math.floor(k / w)), lo = [Math.min(...xs), Math.min(...zs)], hi = [Math.max(...xs), Math.max(...zs)], cx = (lo[0] + hi[0]) >> 1, cz = (lo[1] + hi[1]) >> 1, half = Math.max(hi[0] - lo[0], hi[1] - lo[1]) / 2 + 12
      if (cx < half + 2 || cz < half + 2 || cx > w - half - 3 || cz > G.h - half - 3) continue
      const last = way.pts[way.pts.length - 1], on = room[way.pts[from][2] * w + way.pts[from][0]]
      const again = () => { if (o.tries++ < 6) { todo.push(o); touch(...lo, ...hi); any = true } }
      // Where a slab lies level with the ground there, it bars nobody.
      const bars = P.cells.filter(([k, , v]) => Math.abs(v - y[k]) > 0.9)
      if (pinches(G, bars, cx, cz, Math.ceil(half), walked, SCRAP)) {
        // Round another way: not over the walked ground it would have parted.
        for (const [k] of bars) if (walked(k) && Math.hypot((k % w) - last[0], Math.floor(k / w) - last[2]) > 8) spare[k] = 1
        again(); continue
      }
      // An end on a scrap its own slab would cover whole meets nothing: it looks for another place to end.
      const rung = Z.of[way.pts[from][2] * w + way.pts[from][0]] !== o.z
      const mine = new Set(P.cells.map(([k]) => k)), blind = [0, P.n - 1].filter((q) => P.cells.reduce((c, [k, p, v]) => c + (p === q && [k - 1, k + 1, k - w, k + w].some((l) => !mine.has(l) && Z.of[l] >= 0 && (q ? done(Z.of[l]) : Z.of[l] === o.z) && (rung && !q ? y[l] - v > PEG.fits[0] && y[l] - v < PEG.fits[1] : Math.abs(y[l] - v) < MEET.far))), 0) < MEET.cells)
      if (blind.length) {
        for (const q of blind) { const [i, , j] = q ? last : way.pts[from]; for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) spare[(j + b) * w + i + a] = 1 }
        again(); continue
      }
      const first = G.count
      G.count += P.n; G.biome = Uint8Array.from([...G.biome, ...Array(P.n).fill(G.biome[on < 0 ? room[last[2] * w + last[0]] : on])])
      for (const [k, q, v] of P.cells) { room[k] = first + q; y[k] = v; laid[k] = 1; for (let b = -8; b <= 8; b++) for (let a = -8; a <= 8; a++) near[k + b * w + a] = 1 }
      const path = new Set(Array.from({ length: P.n }, (_, q) => first + q))
      if (rung) pegs.add(first)
      P.joints.forEach(([i, , j], q) => { if (rung && !q) return; const x = G.x0 + i * RES, z = G.z0 + j * RES; gates.push({ a: q ? first + q - 1 : -1, b: q < P.n ? first + q : -1, path, ax: x, az: z, bx: x, bz: z }) })
      got.add(o.z); any = true; touch(Math.min(lo[0], o.i0), Math.min(lo[1], o.j0), Math.max(hi[0], o.i1), Math.max(hi[1], o.j1))
      made.push({ ladder: rung, up: Math.round(way.pts[from][1] - way.pts[way.pts.length - 1][1]), long: Math.round(P.all), slabs: P.n, area: Math.round(Z.size[o.z]), x: Math.round(G.x0 + way.pts[from][0] * RES), z: Math.round(G.z0 + way.pts[from][2] * RES) })
    }
    if (!any) break
  }
  // The slots and fins left between a path and a cliff go to the ground beside them, near the paths alone. A slab too narrow to outlast that is put back: the path would end in the air. So is a slide's every cell, its kerb too narrow for a room.
  if (made.length) {
    const none = new Int32Array(n * 2).fill(-1), own = room.slice(), at = y.slice(), kept = new Int32Array(G.count), all = new Int32Array(G.count)
    const slid = new Set(); for (let k = 0; k < n; k++) if (G.slide[k]) slid.add(room[k])
    clean(G, none, none)
    for (let k = 0; k < n; k++) if (room[k] !== own[k] && (G.slide[k] || slid.has(room[k]))) { room[k] = own[k]; y[k] = at[k] }
    for (let k = 0; k < n; k++) if (!near[k]) { room[k] = was[0][k]; y[k] = was[1][k] } else if (laid[k]) { all[own[k]]++; if (room[k] === own[k]) kept[own[k]]++ }
    for (let k = 0; k < n; k++) if (laid[k] && kept[own[k]] < 0.6 * all[own[k]]) { room[k] = own[k]; y[k] = at[k] }
  }
  // Each end meets the room that stands beside it at its own height once all is laid, be it another path's slab.
  for (const g of gates) if (g.a < 0 || g.b < 0) {
    const slab = Math.max(g.a, g.b), ci = Math.round((g.ax - G.x0) / RES), cj = Math.round((g.az - G.z0) / RES), R0 = 14, met = new Map()
    for (let b = -R0; b <= R0; b++) for (let a = -R0; a <= R0; a++) {
      const k = (cj + b) * w + ci + a
      if (room[k] !== slab) continue
      for (const l of [k - 1, k + 1, k - w, k + w]) if (room[l] >= 0 && room[l] !== slab && !g.path.has(room[l]) && Math.abs(y[l] - y[k]) < MEET.far) met.set(room[l], (met.get(room[l]) ?? 0) + 1 / (1 + Math.hypot(a, b)))
    }
    const best = [...met].sort((p, q) => q[1] - p[1])[0]?.[0] ?? -1
    if (g.a < 0) g.a = best; else g.b = best
  }
  return { gates: gates.filter((g) => g.a >= 0 && g.b >= 0), made, pegs, left: box.size - got.size }
}

const CLIFF = { apart: 70, near: 24 } // a cliff the plan would cross: how far (m) one crossing stands from the next, and how far (m) round it its two rooms count
/**
 * Paths up the cliffs the plan joins two rooms across and the ground does not, where the walk round is long. list: { hi, lo }, a cell at the top and the foot of each, the one that matters most first. Laid as ascents() lays them, with a ladder at the top where that is shorter.
 */
export function crossings(G, Z, R, firm, list) {
  const { n, w, room } = G, of = new Int32Array(n).fill(-1), kept = [0], size = [0], taken = []
  for (let k = 0; k < n; k++) if (Z.of[k] >= 0) of[k] = 0
  for (const { hi, lo } of list) {
    const x = hi % w, z = Math.floor(hi / w), r = CLIFF.near / RES
    if (taken.some((t) => Math.hypot(t[0] - x, t[1] - z) * RES < CLIFF.apart)) continue
    taken.push([x, z])
    const up = kept.length, down = up + 1
    kept.push(0, 1); size.push(0, 0)
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const k = hi + b * w + a; if (x + a < 0 || x + a >= w || k < 0 || k >= n || a * a + b * b > r * r || of[k] < 0) continue; if (room[k] === room[hi]) { of[k] = up; size[up] = LEAST } else if (room[k] === room[lo]) of[k] = down }
  }
  if (!taken.length) return { gates: [], made: [], pegs: new Set(), left: 0 }
  return ascents(G, { of, size }, { kept }, firm, { peg: true, walked: (k) => Z.of[k] >= 0 && R.kept[Z.of[k]] === 1 })
}
