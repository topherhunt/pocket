// v12 layer 4c: the brush (design/pocket/17-paths-v11.md "Sculpting"). Each bought walk becomes a smoothed line with a target profile held to 18 degrees along; a stamp per metre pulls the ground's broad shape toward the target across the way's width and lets it go over a bank chosen side by side. The result is Δ on a 1 m lattice in 32 m blocks (src/v12/lift.js).
import { BLOCK, key } from '../src/v12/lift.js'
import { bil, cellAt, Heap, profile, lineOf } from './v12-net.mjs'
export { lineOf }
import { smoothstep } from '../src/v12/noise.js'
import { SNOW } from '../src/v12/world.js'

const TAN = (d) => Math.tan((d * Math.PI) / 180), G = TAN(18), T20 = TAN(20), T45 = TAN(45), T60 = TAN(60), T25 = TAN(25), T15 = TAN(15), TILT = TAN(6)

/** The target profile along line (net.profile) over the full-detail ground. */
export function profileOf(line, ground) {
  const h = line.map(([x, z]) => ground(x, z))
  return { h, t: profile(h, 1).t }
}

/**
 * Δ for the given ways ({ cells } each) over the ground `ground(x, z)` (full detail) with the 2 m grid L for slopes. Returns a Map key -> Float32Array(BLOCK²) in metres, and { stamps, blocks }.
 */
export function sculpt(ways, ground, L) {
  const acc = new Map(), get = (bx, bz) => {
    const k = key(bx, bz)
    let a = acc.get(k)
    if (!a) { a = { bx, bz, w: new Float32Array(BLOCK * BLOCK), wt: new Float32Array(BLOCK * BLOCK), top: new Float32Array(BLOCK * BLOCK), tread: new Int32Array(BLOCK * BLOCK).fill(-1), nd: new Float32Array(BLOCK * BLOCK).fill(1e9), nt: new Float32Array(BLOCK * BLOCK), held: new Uint8Array(BLOCK * BLOCK) }; acc.set(k, a) }
    return a
  }
  let stamps = 0
  for (const way of ways) {
    const line = lineOf(way.cells), { h, t } = profileOf(line, ground)
    line.forEach(([x, z, ux, uz], m) => {
      const gx = bil(L.gx, x, z), gz = bil(L.gz, x, z), cross = gx * uz - gz * ux, slope = Math.hypot(gx, gz)
      // Where the ground already serves, the tread is only held: its points keep the ground's height, and another way's bank cannot carve them.
      if (slope < T15 && Math.abs(t[m] - h[m]) < 0.15) {
        const r = 1.2, i0 = Math.floor(x - r), i1 = Math.ceil(x + r), j0 = Math.floor(z - r), j1 = Math.ceil(z + r)
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const d = Math.hypot(i - x, j - z)
          if (d > r) continue
          const bx = Math.floor(i / BLOCK), bz = Math.floor(j / BLOCK), a = get(bx, bz), o = (j - bz * BLOCK) * BLOCK + i - bx * BLOCK
          a.tread[o] = 0
          if (d < a.nd[o]) { a.nd[o] = d; a.nt[o] = ground(i, j); a.held[o] = 1 }
        }
        return
      }
      stamps++
      const half = Math.min(5, Math.max(1.2, 1 / Math.max(Math.abs(cross), 1e-3))), tilt = -Math.sign(cross) * Math.min(Math.abs(cross), TILT)
      // Each side's bank: wide and gentle (20 degrees at its steepest) where the land beyond is gentle and the fall small, else short and steep, the break a wall's foot or a lip makes: 60 degrees, or 45 in snow, whose paths are bordered by cliffside at 45 (00-requirements "The snow is natural mountains"). Snow at 60 stacks switchbacks into benches.
      const bank = [-1, 1].map((s) => {
        const ox = x - uz * s * (half + 3), oz = z + ux * s * (half + 3), fall = Math.abs(t[m] + tilt * s * half - bil(L.H, ox, oz))
        const gentle = Math.hypot(bil(L.gx, ox, oz), bil(L.gz, ox, oz)) < T25 && (1.5 * fall) / T20 <= 10
        return gentle ? Math.max(1.5, (1.5 * fall) / T20) : Math.max(0.8, (1.5 * fall) / (L.biome[cellAt(ox, oz)] === SNOW ? T45 : T60))
      })
      const R = half + Math.max(bank[0], bank[1]), i0 = Math.floor(x - R), i1 = Math.ceil(x + R), j0 = Math.floor(z - R), j1 = Math.ceil(z + R)
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = i - x, pz = j - z, lat = -px * uz + pz * ux, d = Math.hypot(px, pz), b = bank[lat < 0 ? 0 : 1]
        if (d > half + b) continue
        const wgt = d <= half ? 1 : 1 - smoothstep(half, half + b, d)
        if (wgt <= 0) continue
        // Where ways overlap, a tread outweighs another way's bank five to one; a tread point takes the target of the nearest centreline alone, since averaging two ways at different levels makes a ledge on both.
        const pull = d <= half ? 1 : 0.2 * wgt, bx = Math.floor(i / BLOCK), bz = Math.floor(j / BLOCK), a = get(bx, bz), o = (j - bz * BLOCK) * BLOCK + i - bx * BLOCK
        a.w[o] += pull; a.wt[o] += pull * (t[m] + tilt * Math.max(-half, Math.min(half, lat))); a.top[o] = Math.max(a.top[o], wgt)
        if (d <= half) { a.tread[o] = 0; const tg = t[m] + tilt * Math.max(-half, Math.min(half, lat)); if (d < a.nd[o]) { a.nd[o] = d; a.nt[o] = tg; a.held[o] = 0 } }
      }
    })
  }
  const tread = relax(acc)
  // Per block: the ground at 1 m with a 3 m apron, its broad shape (a 5 m box), and Δ = top·(target − broad − k·fine), k up to 0.8 where the fine relief alone would make the tread steep.
  const out = new Map(), hOf = new Map(), P = 3, W = BLOCK + 2 * P, hb = new Float64Array(W * W), tmp = new Float64Array(W * W), br = new Float64Array(W * W)
  for (const [k, a] of acc) {
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) hb[j * W + i] = ground(a.bx * BLOCK + i - P, a.bz * BLOCK + j - P)
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { let s = 0, n = 0; for (let d = -2; d <= 2; d++) { const q = i + d; if (q >= 0 && q < W) { s += hb[j * W + q]; n++ } } tmp[j * W + i] = s / n }
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) { let s = 0, n = 0; for (let d = -2; d <= 2; d++) { const q = j + d; if (q >= 0 && q < W) { s += tmp[q * W + i]; n++ } } br[j * W + i] = s / n }
    const D = new Float32Array(BLOCK * BLOCK)
    let any = false
    for (let j = 0; j < BLOCK; j++) for (let i = 0; i < BLOCK; i++) {
      const o = j * BLOCK + i, q = (j + P) * W + i + P, h = hb[q]
      if ((!a.w[o] && a.tread[o] < 0) || h <= 0) continue
      if (a.held[o]) { const d = Math.max(tread[a.tread[o]] - h, 0.1 - h); if (Math.abs(d) >= 0.005) { D[o] = d; any = true } continue }
      const fine = h - br[q], fs = Math.hypot(hb[q + 1] - hb[q - 1], hb[q + W] - hb[q - W]) / 2, kk = 0.8 * smoothstep(T15, T25, fs)
      let d = a.top[o] * ((a.tread[o] >= 0 ? tread[a.tread[o]] : a.wt[o] / a.w[o]) - br[q] - kk * fine)
      d = Math.max(d, 0.1 - h)
      if (Math.abs(d) >= 0.005) { D[o] = d; any = true }
    }
    if (any) { out.set(k, D); hOf.set(k, Float32Array.from({ length: BLOCK * BLOCK }, (_, o) => hb[(Math.floor(o / BLOCK) + P) * W + (o % BLOCK) + P])) }
  }
  settle(out, hOf)
  return { delta: out, stamps, blocks: out.size }
}

/**
 * Each tread point takes its nearest way's target, so two ways side by side at different levels meet in a step one lattice point wide, a cube in plan and section. Every step the brush made between two brushed points that stands steeper than 50 degrees is settled to 50, half from each side; ground the coast layer already had steeper keeps its pitch.
 */
function settle(out, hOf) {
  const C = TAN(50), pairs = [[1, 0], [0, 1]]
  for (let pass = 0, moved = 1; pass < 80 && moved; pass++) {
    moved = 0
    for (const [k, D] of out) {
      const H = hOf.get(k), bx = Math.floor(k / 65536) - 32768, bz = (k % 65536) - 32768
      for (let o = 0; o < BLOCK * BLOCK; o++) {
        if (!D[o]) continue
        const i = o % BLOCK, j = Math.floor(o / BLOCK)
        for (const [di, dj] of pairs) {
          const ni = i + di, nj = j + dj, nk = ni === BLOCK ? key(bx + 1, bz) : nj === BLOCK ? key(bx, bz + 1) : k, D2 = out.get(nk)
          if (!D2) continue
          const q = (nj % BLOCK) * BLOCK + (ni % BLOCK), H2 = hOf.get(nk)
          if (!D2[q]) continue
          const diff = H[o] + D[o] - H2[q] - D2[q], ex = Math.abs(diff) - Math.max(C, Math.abs(H[o] - H2[q]))
          if (ex <= 0.02) continue
          const s = 0.5 * Math.sign(diff) * ex
          D[o] -= s; D2[q] += s; moved++
        }
      }
    }
  }
  for (const [k, D] of out) { const H = hOf.get(k); for (let o = 0; o < D.length; o++) if (D[o]) D[o] = Math.max(D[o], 0.1 - H[o]) }
}

/**
 * The tread as one surface: where ways meet, cross or run side by side, their blended targets can step more steeply between them than either way does along itself. Over every lattice point on any way's tread, the target becomes the midpoint of its two 18 degree envelopes (the highest surface held to 18 degrees under it and the lowest over it, by distance across the tread), which leaves a target already held to 18 degrees as it was. Neighbours more than 45 degrees apart are separate levels (a way on a cliff top beside one at its foot) and the envelopes do not cross between them: across that jump they would lift or sink every tread within 90 m. Returns the targets, indexed by each block's tread[].
 */
function relax(acc) {
  const at = [], gi = [], gj = []
  for (const a of acc.values()) for (let o = 0; o < BLOCK * BLOCK; o++) if (a.tread[o] >= 0) { a.tread[o] = at.length; at.push(a.nt[o]); gi.push(a.bx * BLOCK + (o % BLOCK)); gj.push(a.bz * BLOCK + Math.floor(o / BLOCK)) }
  const n = at.length, idx = (i, j) => { const bx = Math.floor(i / BLOCK), bz = Math.floor(j / BLOCK), a = acc.get(key(bx, bz)); return a ? a.tread[(j - bz * BLOCK) * BLOCK + i - bx * BLOCK] : -1 }
  const nb = new Int32Array(n * 8)
  for (let v = 0; v < n; v++) { let c = 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (di || dj) { const u = idx(gi[v] + di, gj[v] + dj); nb[v * 8 + c++] = u >= 0 && Math.abs(at[u] - at[v]) <= Math.hypot(di, dj) ? u : -1 } }
  const env = (sign) => {
    const d = Float64Array.from(at, (t) => sign * t), H = new Heap()
    for (let v = 0; v < n; v++) H.push(d[v], v)
    while (H.n) {
      const v = H.pop()
      if (H.top > d[v]) continue
      for (let c = 0; c < 8; c++) { const u = nb[v * 8 + c]; if (u < 0) continue; const l = c === 0 || c === 2 || c === 5 || c === 7 ? Math.SQRT2 : 1, nd = d[v] + G * l; if (nd < d[u]) { d[u] = nd; H.push(nd, u) } }
    }
    return d
  }
  const lo = env(1), hi = env(-1)
  return Float64Array.from(lo, (u, v) => 0.5 * (u - hi[v]))
}
