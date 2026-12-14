// The sculpted land (design/pocket/16-terrain-v11.md, Sculpt): the land's own surface with every slope made either walkable or a face. Three-free.
import { noise2 } from './noise.js'
import { HALF } from './world.js'

export const SR = 3 // metres per node of the sculpt's grid
// Per biome (world.js order). rock [from, sure]: the land's fall (rise over run, read over about 12 m) where ground may be rock and where it surely is. walk: the steepest walked ground. face [least, most]: a face's fall. sheer: the steepest anything stands.
// bed: a face's beds, each a cliff band over a slope band, the two together falling as the face does. [thick m, how far the bands part (0: one even face, 1: a slope of LAY under a cliff of sheer), dip (rise over run), warp m, warp's span m].
const CUT = [
  { rock: [0.4, 0.58], walk: 0.27, face: [1.0, 2.6], sheer: 5, bed: [13, 0.5, 0.25, 4, 37] },
  { rock: [0.36, 0.52], walk: 0.22, face: [1.0, 3.2], sheer: 7, bed: [15, 0.85, 0.02, 1.2, 80] },
  { rock: [0.42, 0.6], walk: 0.27, face: [1.1, 3.2], sheer: 6, bed: [15, 0.6, 0.08, 3, 50] },
  { rock: [0.42, 0.6], walk: 0.22, face: [1.0, 3], sheer: 7, bed: [9, 0.8, 0.02, 1, 80] },
  { rock: [0.5, 0.7], walk: 0.12, face: [1.0, 2.5], sheer: 4, bed: [9, 0, 0, 0, 50] },
  { rock: [0.4, 0.56], walk: 0.3, face: [1.1, 2.4], sheer: 4.5, bed: [17, 0.35, 0.35, 5, 45] },
]
const LAY = 1.2 // the least a bed's slope band falls: 50 degrees, clear of the band
const LEAST = { walk: 40, rock: 8 } // nodes: a smaller stretch of walked ground in the rock is rock, and of rock in the walked ground is walked
const DEEP = 4 // m the land stands over (under) every gentle reach of the walked ground about it before it is a peak (a ravine)

const smoothstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const lerp = (a, b, t) => a + (b - a) * t

/** The sculpt of a world: { n, H, kind, at }. H: height per node; kind: 0 walked, 1 rock, 2 sea; at(x, z): the height anywhere. */
export function makeSculpt(world, seed) {
  const S = seed * 1000 + 900, n = Math.round((2 * HALF) / SR) + 1, M = n * n
  const N = new Float32Array(M), bio = new Uint8Array(M), kind = new Uint8Array(M)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const c = j * n + i, x = -HALF + i * SR, z = -HALF + j * SR
    N[c] = world.T(x, z)
    if (world.coast(x, z) < 1.5) kind[c] = 2; else bio[c] = world.biomeAt(x, z, N[c])
  }
  // The land read broadly: two passes of a 15 m box.
  const Ns = N.slice(), tmp = new Float32Array(M)
  for (let pass = 0; pass < 2; pass++) {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let s = 0; for (let d = -2; d <= 2; d++) s += Ns[j * n + Math.min(n - 1, Math.max(0, i + d))]; tmp[j * n + i] = s / 5 }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let s = 0; for (let d = -2; d <= 2; d++) s += tmp[Math.min(n - 1, Math.max(0, j + d)) * n + i]; Ns[j * n + i] = s / 5 }
  }
  // And narrowly, for what a face keeps of the land's own detail.
  const N1 = new Float32Array(M)
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const c = j * n + i; N1[c] = (4 * N[c] + 2 * (N[c - 1] + N[c + 1] + N[c - n] + N[c + n]) + N[c - n - 1] + N[c - n + 1] + N[c + n - 1] + N[c + n + 1]) / 16 }
  const fall = new Float32Array(M)
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const c = j * n + i; fall[c] = Math.hypot(Ns[c + 1] - Ns[c - 1], Ns[c + n] - Ns[c - n]) / (2 * SR) }

  // Rock: land surely too steep, and the land about it that may be.
  const STEP = [[1, SR], [-1, SR], [n, SR], [-n, SR], [n + 1, SR * Math.SQRT2], [n - 1, SR * Math.SQRT2], [-n + 1, SR * Math.SQRT2], [-n - 1, SR * Math.SQRT2]]
  const inside = (c) => { const i = c % n; return i > 0 && i < n - 1 && c >= n && c < M - n }
  const queue = new Int32Array(M)
  {
    let head = 0, tail = 0
    for (let c = 0; c < M; c++) if (!kind[c] && inside(c) && fall[c] > CUT[bio[c]].rock[1]) { kind[c] = 1; queue[tail++] = c }
    while (head < tail) { const c = queue[head++]; for (let q = 0; q < 4; q++) { const d = c + STEP[q][0]; if (inside(d) && !kind[d] && fall[d] > CUT[bio[d]].rock[0]) { kind[d] = 1; queue[tail++] = d } } }
    const seen = new Uint8Array(M)
    for (const [k, least] of [[0, LEAST.walk], [1, LEAST.rock]]) {
      seen.fill(0)
      for (let c0 = 0; c0 < M; c0++) {
        if (seen[c0] || kind[c0] !== k) continue
        let tail = 0, sea = false
        queue[tail++] = c0; seen[c0] = 1
        for (let head = 0; head < tail && tail <= least; head++) for (let q = 0; q < 4; q++) { const d = queue[head] + STEP[q][0]; if (d < 0 || d >= M) continue; if (kind[d] === 2) sea = true; else if (kind[d] === k && !seen[d]) { seen[d] = 1; queue[tail++] = d } }
        if (tail <= least && !(k === 0 && sea)) for (let q = 0; q < tail; q++) kind[queue[q]] = 1 - k
      }
    }
  }

  // Walked ground is the land eased until no step of it is steeper than its biome walks.
  const H = N.slice()
  {
    const walked = []
    for (let c = 0; c < M; c++) if (!kind[c] && inside(c)) walked.push(c)
    for (let sweep = 0; sweep < 70; sweep++) for (let w = 0; w < walked.length; w++) {
      const c = sweep & 1 ? walked[walked.length - 1 - w] : walked[w], g = CUT[bio[c]].walk
      for (let q = 0; q < 8; q++) {
        const d = c + STEP[q][0]
        if (kind[d]) continue
        const over = Math.abs(H[c] - H[d]) - Math.min(g, CUT[bio[d]].walk) * STEP[q][1]
        if (over > 0) { const m = (H[c] > H[d] ? -0.25 : 0.25) * over; H[c] += m; H[d] -= m }
      }
    }
  }

  // How much of the step from ground c to rock d is rock: the rock's edge lies where the land's fall crosses the least a rock has, so a face's rim follows the land and not the grid.
  const part = (c, d) => { const least = CUT[bio[d]].rock[0]; return fall[d] > least && fall[c] < least ? Math.max(0.2, (fall[d] - least) / (fall[d] - fall[c])) : 0.6 }
  // march(sign, rate): over the rock, the lowest (sign 1) or highest (sign -1) surface that leaves the ground about it at rate (rise over run per node, or one number).
  const hk = [], hv = []
  const push = (k, v) => { let i = hk.length; hk.push(k); hv.push(v); while (i > 0) { const u = (i - 1) >> 1; if (hk[u] <= k) break; hk[i] = hk[u]; hv[i] = hv[u]; i = u } hk[i] = k; hv[i] = v }
  const pop = () => { const top = hv[0], k = hk.pop(), v = hv.pop(), m = hk.length; if (m) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= m) break; if (c + 1 < m && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[i] = hk[c]; hv[i] = hv[c]; i = c } hk[i] = k; hv[i] = v } return top }
  const march = (sign, rate, from = H, all = false) => {
    const out = new Float64Array(M).fill(Infinity)
    for (let c = 0; c < M; c++) if (all || kind[c] !== 1) { out[c] = sign * from[c]; if (inside(c)) push(out[c], c) }
    while (hk.length) {
      const k = hk[0], c = pop()
      if (k > out[c]) continue
      for (let q = 0; q < 8; q++) {
        const d = c + STEP[q][0]
        if (d < 0 || d >= M || kind[d] !== 1) continue
        const v = k + (rate.length ? rate[d] : rate) * STEP[q][1] * (all || kind[c] === 1 ? 1 : part(c, d))
        if (v < out[d]) { out[d] = v; push(v, d) }
      }
    }
    if (sign < 0) for (let c = 0; c < M; c++) out[c] = -out[c]
    return out
  }
  const steep = new Float32Array(M), sheer = new Float32Array(M), gentle = new Float32Array(M)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const c = j * n + i, x = -HALF + i * SR, z = -HALF + j * SR, P = CUT[bio[c]]
    const t = Math.min(1, Math.max(0, 0.5 + 0.75 * noise2(x / 140, z / 140, S + 1) + 0.3 * noise2(x / 45, z / 45, S + 2)))
    steep[c] = P.face[0] * (P.face[1] / P.face[0]) ** t; sheer[c] = P.sheer; gentle[c] = 0.8 * P.walk
  }
  const up = march(1, steep), down = march(-1, steep), over = march(-1, gentle), under = march(1, gentle)
  // A face stands where the land itself falls: the land's broad shape drawn out about a pivot until it falls as a face does, held between the gentle shoulder that reaches down from the walked ground above (over) and the gentle apron that reaches up from the walked ground below (under). Land over every such reach is a peak, held only under the steep roof off the ground about it (up); land under every one is a ravine, held over the steep cut (down).
  // The face is kept in its parts (drawn: the land drawn out, lo and hi: what holds it) and put together where it is read, so a rim or a foot is a crisp line wherever the parts cross and not a row of grid nodes. On ground that is no rock all three are the ground.
  const drawn = H.slice(), lo_ = H.slice(), hi_ = H.slice(), pv = new Float32Array(M), dr = new Float32Array(M)
  for (let c = 0; c < M; c++) {
    if (kind[c] !== 1) continue
    const i = c % n, j = (c - i) / n, x = -HALF + i * SR, z = -HALF + j * SR
    const mn = Math.min(over[c], under[c]), mx = Math.max(over[c], under[c]), peak = smoothstep(0, DEEP, N1[c] - mx), pit = smoothstep(0, DEEP, mn - N1[c])
    const lo = lerp(lerp(mn, mx, peak), down[c], pit), hi = lerp(lerp(mx, up[c], peak), mn, pit)
    const tau = Math.min(1, Math.max(0, 0.5 + 0.9 * noise2(x / 170, z / 170, S + 3))), pivot = lerp(lerp(lerp(mn, mx, tau), mx, peak), mn, pit)
    const draw = Math.min(7, Math.max(1, steep[c] / Math.max(fall[c], 0.25)))
    pv[c] = pivot; dr[c] = draw
    drawn[c] = pivot + draw * (Ns[c] - pivot) + 3 * Math.tanh((N1[c] - Ns[c]) / 3)
    lo_[c] = Math.max(down[c], Math.min(up[c], lo)); hi_[c] = Math.max(lo_[c], Math.min(up[c], hi))
    H[c] = Math.max(lo_[c], Math.min(hi_[c], drawn[c]))
  }
  // Ground beside rock carries the rock's drawing on past the rock's edge, so the rim or foot falls where the drawn land crosses what holds it and not on the edge's own grid nodes.
  for (let c = 0; c < M; c++) {
    if (kind[c] === 1 || !inside(c)) continue
    let m = 0, p = 0, d = 0, rise = 0
    for (let q = 0; q < 8; q++) { const r = c + STEP[q][0]; if (kind[r] === 1) { m++; p += pv[r]; d += dr[r]; rise += H[r] - H[c] } }
    if (!m) continue
    const v = p / m + (d / m) * (Ns[c] - p / m) + 3 * Math.tanh((N1[c] - Ns[c]) / 3)
    drawn[c] = rise < 0 ? Math.max(H[c], v) : Math.min(H[c], v)
  }
  // Nothing stands steeper than sheer.
  const held = march(1, sheer, H, true)
  for (let c = 0; c < M; c++) if (kind[c] === 1 && held[c] < H[c]) { H[c] = held[c]; drawn[c] = Math.min(drawn[c], held[c]); lo_[c] = Math.min(lo_[c], held[c]); hi_[c] = Math.min(hi_[c], held[c]) }
  // near: cells whose reading takes in rock.
  const near = new Uint8Array(M)
  for (let j = 1; j < n - 2; j++) for (let i = 1; i < n - 2; i++) { let any = 0; for (let b = -1; b <= 2 && !any; b++) for (let a = -1; a <= 2; a++) if (kind[(j + b) * n + i + a] === 1) { any = 1; break } near[j * n + i] = any }
  // A node's beds: bedK is how much less the slope band falls than the face (as a share of the face's fall), bedF the cliff band's share of the bed before the beds are cut. No beds on walked ground, nor on a face that falls under LAY.
  const bedK = new Float32Array(M), bedF = new Float32Array(M)
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const c = j * n + i
    if (kind[c] !== 1) continue
    let rock = 0
    for (let q = 0; q < 8; q++) rock += kind[c + STEP[q][0]] === 1 ? 1 : 0
    const g = Math.hypot(H[c + 1] - H[c - 1], H[c + n] - H[c - n]) / (2 * SR), P = CUT[bio[c]]
    if (g <= LAY || g >= P.sheer) continue
    const slope = g - P.bed[1] * (g - LAY), cliff = g + P.bed[1] * (P.sheer - g)
    if (cliff - slope < 0.05) continue
    bedK[c] = (rock / 8) * (1 - slope / g); bedF[c] = (g - slope) / (cliff - slope)
  }
  // A bed's push on the height at h: falling at 1 through its gentle band and climbing back through its steep one, so no push ever turns a face over.
  const bed = (b, x, z, h, share) => {
    const [thick, , dip, warp, span] = CUT[b].bed
    const u = (h + dip * (0.8 * x + 0.6 * z) + warp * noise2(x / span, z / span, S + 10 + b)) / thick, t = u - Math.floor(u)
    return thick * (t < 1 - share ? (1 - share) / 2 - t : (1 - share) * ((t - 1 + share) / share - 0.5))
  }

  // A cubic through p1..p2 that never overshoots them, so a face's rim has no lip and its foot no trench.
  const curve = (p0, p1, p2, p3, t) => {
    const a = p1 - p0, b = p2 - p1, c = p3 - p2, m1 = a * b > 0 ? (2 * a * b) / (a + b) : 0, m2 = b * c > 0 ? (2 * b * c) / (b + c) : 0
    return p1 + t * (m1 + t * (3 * b - 2 * m1 - m2 + t * (m1 + m2 - 2 * b)))
  }
  const read = (A, c, u, v) => curve(curve(A[c - n - 1], A[c - n], A[c - n + 1], A[c - n + 2], u), curve(A[c - 1], A[c], A[c + 1], A[c + 2], u), curve(A[c + n - 1], A[c + n], A[c + n + 1], A[c + n + 2], u), curve(A[c + 2 * n - 1], A[c + 2 * n], A[c + 2 * n + 1], A[c + 2 * n + 2], u), v)
  /** The sculpted height at (x, z). */
  function at(x, z) {
    const fx = Math.min(n - 2.001, Math.max(1, (x + HALF) / SR)), fz = Math.min(n - 2.001, Math.max(1, (z + HALF) / SR)), i = Math.floor(fx), j = Math.floor(fz), c = j * n + i, u = fx - i, v = fz - j
    if (!near[c]) return read(H, c, u, v)
    const low = read(lo_, c, u, v), h = Math.max(low, Math.min(Math.max(low, read(hi_, c, u, v)), read(drawn, c, u, v)))
    const k0 = bedK[c] * (1 - u) * (1 - v), k1 = bedK[c + 1] * u * (1 - v), k2 = bedK[c + n] * (1 - u) * v, k3 = bedK[c + n + 1] * u * v
    const k = k0 + k1 + k2 + k3
    if (k === 0) return h
    const b0 = bio[c], b1 = bio[c + 1], b2 = bio[c + n], b3 = bio[c + n + 1], share = (k0 * bedF[c] + k1 * bedF[c + 1] + k2 * bedF[c + n] + k3 * bedF[c + n + 1]) / k
    if (b0 === b1 && b0 === b2 && b0 === b3) return h + k * bed(b0, x, z, h, share)
    return h + k0 * bed(b0, x, z, h, share) + k1 * bed(b1, x, z, h, share) + k2 * bed(b2, x, z, h, share) + k3 * bed(b3, x, z, h, share)
  }
  /** The sculpt read coarsely and without its beds, for what casts a shadow. */
  function coarse(x, z) {
    const fx = Math.min(n - 1.001, Math.max(0, (x + HALF) / SR)), fz = Math.min(n - 1.001, Math.max(0, (z + HALF) / SR)), i = Math.floor(fx), j = Math.floor(fz), c = j * n + i, u = fx - i
    return lerp(lerp(H[c], H[c + 1], u), lerp(H[c + n], H[c + n + 1], u), fz - j)
  }
  return { n, H, N, kind, bio, at, coarse }
}
