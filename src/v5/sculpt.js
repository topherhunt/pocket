// The landform lab's sculptor (bible §9 pipeline steps 3-4): a walk graph to a 1 m intent raster, then to a 3D rock field that is rock where it is >= 0 and roughly a distance in metres. All CSG is hard min/max, so edges stay sharp. Three-free; runs in node.
// Every node owns an area, its cell in a domain-warped Voronoi, and that area is floor. Obstacles live only along the boundaries between areas: a bare cliff where the two floors differ by CLIFF or more, otherwise a thicket (level) or a rock ridge (not). An edge opens a gap in its boundary, or is a ladder or rope on its cliff, or a deck over a ravine.
import { Noise } from '../sim/noise.js'
import { hash32 } from '../sim/score.js'
import { styleOf } from './style.js'

export const KIND = { FLOOR: 0, WALL: 1, DROP: 2, RAVINE: 3, THICKET: 4, SLOPE: 5, WATER: 6, BEYOND: 7 }
// §9 Musts 6: what the body can do (`body`, `safe`) and the bands the generator keeps to (`step`, `ledge`, `death`).
export const MOVE = { step: 0.8, body: 1.5, ledge: 1.8, safe: 3, death: 5, head: 1.8 }
const CLIFF = MOVE.death + 0.5 // two floors this far apart meet at a bare cliff
const CLIFF_R = 10 // how far either side of a cliff its face is described
const GRADE = 0.12 // mean grade of the skirt a path's gap ramps its two floors over, up to a 6 m climb
const RAMP = 12 // the most a path may climb
export const PIN_GRADE = 0.25 // two ramp pins in an area may differ by this share of the floor between them
const NEAR = 10 // an obstacle stays out of the forbidden bands of every floor this close
const BESIDE = 6 // how far a floor pixel looks for the obstacle beside it (lean, lip)
const JOINT = 7 // joint cell spacing
const BAND = 3 // strata band height
const NONE = -60 // a wall distance meaning "no wall here"
const RAVINE_DEPTH = 20
const SEAM_RAVINE = 4 // half-width of the ravine a bridge makes of its own seam
const BOUND = 16 // width of the band round a room's territory, past which its neighbour's ground stands out of reach: at its narrowest, past a door on the cell line ROOM5.seam out
const GAPPED = new Set(['path', 'hidden', 'drop'])

const u01 = (...v) => (hash32(...v) >>> 0) / 4294967296
const pairKey = (a, b) => (a < b ? a * 256 + b : b * 256 + a)
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
// A peak's footprint at offset (dx, dz): a rounded triangle turned by `turn`, under 1 inside radius r.
const peakQ = (dx, dz, r, turn) => 0.6 * Math.max(...[0, 1, 2].map((c) => dx * Math.cos(turn + (c * 2 * Math.PI) / 3) + dz * Math.sin(turn + (c * 2 * Math.PI) / 3))) / (0.6 * r) + (0.4 * Math.hypot(dx, dz)) / r

// Separable square min or max over radius r, ignoring NaN; NaN where the window holds none.
function filter(src, n, r, pick) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length)
  const pass = (from, to, step, across) => {
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) {
        let m = NaN
        for (let d = Math.max(0, b - r); d <= Math.min(n - 1, b + r); d++) {
          const v = from[a * across + d * step]
          if (v === v && (m !== m || (pick > 0 ? v > m : v < m))) m = v
        }
        to[a * across + b * step] = m
      }
    }
  }
  pass(src, tmp, 1, n)
  pass(tmp, out, n, 1)
  return out
}

// Exact squared distance from each pixel to the nearest pixel in the set (Felzenszwalb-Huttenlocher, separable).
export function dist2(inSet, n) {
  const out = new Float64Array(n * n), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1)
  for (let k = 0; k < n * n; k++) out[k] = inSet[k] ? 0 : 1e20
  const line = (base, step) => {
    for (let q = 0; q < n; q++) f[q] = out[base + q * step]
    let h = 0
    v[0] = 0; z[0] = -Infinity; z[1] = Infinity
    for (let q = 1; q < n; q++) {
      let s = (f[q] + q * q - f[v[h]] - v[h] * v[h]) / (2 * (q - v[h]))
      while (s <= z[h]) { h--; s = (f[q] + q * q - f[v[h]] - v[h] * v[h]) / (2 * (q - v[h])) }
      h++; v[h] = q; z[h] = s; z[h + 1] = Infinity
    }
    h = 0
    for (let q = 0; q < n; q++) { while (z[h + 1] < q) h++; d[q] = (q - v[h]) ** 2 + f[v[h]] }
    for (let q = 0; q < n; q++) out[base + q * step] = d[q]
  }
  for (let i = 0; i < n; i++) line(i, n)
  for (let j = 0; j < n; j++) line(j * n, 1)
  return out
}

// Distance from (x, z) to a polyline.
function polyDist(pts, x, z) {
  let best = Infinity
  for (let p = 0; p + 1 < pts.length; p++) {
    const [ax, az] = pts[p], [bx, bz] = pts[p + 1], dx = bx - ax, dz = bz - az
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1)
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t))
  }
  return best
}

/** Each node's area, its cell in a warped Voronoi. own: the area a pixel is in; run: the area across its nearest boundary, S the distance to it; run3 and S3 the next, which matter where three areas meet. In a territory a cell can spill past a sea inlet or a gap in the edge into a piece its node cannot walk to; seam(k) is false on a boundary with such a piece on either side. */
export function areas(lab) {
  const n = lab.size + 1, N = n * n
  const noise = new Noise(hash32(lab.seed, 0x5c1))
  const nodes = lab.nodes, R = nodes.length
  if (R > 255) throw new Error('over 255 nodes')
  // The: Voronoi cells in warped space. The warp's octaves (80, 28, 9 m) give every boundary its meander; their summed slope stays under 1, so no cell folds into pieces.
  const W = [0, 0]
  const warp = (x, z) => {
    W[0] = x + 12 * noise.simplex2(x / 80, z / 80 + 11) + 4 * noise.simplex2(x / 28 + 5, z / 28) + 1.2 * noise.simplex2(x / 9, z / 9 - 3)
    W[1] = z + 12 * noise.simplex2(x / 80 - 7, z / 80) + 4 * noise.simplex2(x / 28, z / 28 + 9) + 1.2 * noise.simplex2(x / 9 + 4, z / 9)
    return W
  }
  const sx = new Float32Array(R), sz = new Float32Array(R)
  nodes.forEach((d, r) => { warp(d.at[0], d.at[1]); sx[r] = W[0]; sz[r] = W[1] })
  const own = new Uint8Array(N), run = new Uint8Array(N), run3 = new Uint8Array(N), S = new Float32Array(N), S3 = new Float32Array(N)
  for (let k = 0; k < N; k++) {
    warp(k % n, (k / n) | 0)
    let d1 = Infinity, d2 = Infinity, d3 = Infinity, r1 = 0, r2 = 0, r3 = 0
    for (let r = 0; r < R; r++) {
      const d = Math.hypot(W[0] - sx[r], W[1] - sz[r])
      if (d < d1) { d3 = d2; r3 = r2; d2 = d1; r2 = r1; d1 = d; r1 = r } else if (d < d2) { d3 = d2; r3 = r2; d2 = d; r2 = r } else if (d < d3) { d3 = d; r3 = r }
    }
    own[k] = r1; run[k] = r2; run3[k] = r3; S[k] = (d2 - d1) / 2; S3[k] = (d3 - d1) / 2
  }
  const home = new Uint8Array(N).fill(1), bound = lab.bound
  if (bound) {
    home.fill(0)
    const stack = nodes.map((d) => Math.round(d.at[1]) * n + Math.round(d.at[0]))
    for (const k of stack) home[k] = 1
    while (stack.length) {
      const k = stack.pop(), i = k % n
      for (const q of [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, k - n, k + n]) {
        if (q < 0 || q >= N || home[q] || own[q] !== own[k] || bound.d[q] > 0) continue
        home[q] = 1; stack.push(q)
      }
    }
  }
  const seam = (k) => {
    if (!bound) return true
    if (!home[k]) return false
    const i = k % n
    for (const q of [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, k - n, k + n, k - 2 * n, k + 2 * n, i > 1 ? k - 2 : -1, i < n - 2 ? k + 2 : -1]) if (q >= 0 && q < N && own[q] === run[k] && home[q]) return true
    return false
  }
  return { warp, W, sx, sz, own, run, run3, S, S3, seam }
}

// Edge e's gap between areas a and b of areas(lab) A: where its two areas' boundary passes nearest the midpoint of their nodes, clear of any third area if it can be (a junction's other boundaries would close it), with the boundary's normal from a to b. A ladder or rope also wants its own areas all the way out to 6 m either side along that normal, past its feet at 3 m, clear of the border wall: at a tongue of one area the normal crosses straight back out, leaving a foot in a slot cut off from its node. A path's way from the gap to each node likewise stays off their seam past the skirt, which keeps its ridge where the floors still differ.
export function gapOf(lab, A, a, b, e) {
  const nodes = lab.nodes, bound = lab.bound, n = lab.size + 1, N = n * n, { warp, W, sx, sz, own, run, S, S3, seam } = A, P = nodes[a].at, Q = nodes[b].at, mx = (P[0] + Q[0]) / 2, mz = (P[1] + Q[1]) / 2, key = pairKey(a, b), clear = (e.w ?? 4) / 2 + 5
  const g = (px, pz) => { warp(px, pz); return Math.hypot(W[0] - sx[a], W[1] - sz[a]) - Math.hypot(W[0] - sx[b], W[1] - sz[b]) }
  const normal = (x, z) => { const nx = g(x + 0.5, z) - g(x - 0.5, z), nz = g(x, z + 0.5) - g(x, z - 0.5), l = Math.hypot(nx, nz); return [nx / l, nz / l] }
  const feet = (x, z) => {
    const [nx, nz] = normal(x, z), at = (t) => {
      const fx = Math.round(x + nx * t), fz = Math.round(z + nz * t)
      return fx < 6 || fz < 6 || fx > n - 7 || fz > n - 7 || (bound && bound.d[fz * n + fx] > -1) ? -1 : own[fz * n + fx]
    }
    for (let t = 1; t <= 6; t++) if (at(-t) !== a || at(t) !== b) return false
    return true
  }
  const hops = e.kind === 'ladder' || e.kind === 'rope'
  const flat = ((e.w ?? 0) / 2) * 1.35 + 1
  const straight = (x, z) => [P, Q].every(([px, pz]) => {
    const len = Math.hypot(px - x, pz - z)
    for (let t = flat; t < len; t += 1) {
      const q = Math.round(z + ((pz - z) * t) / len) * n + Math.round(x + ((px - x) * t) / len)
      if (S[q] < 3 && pairKey(own[q], run[q]) === key) return false
    }
    return true
  })
  let best = Infinity, bk = -1
  for (let k = 0; k < N; k++) {
    if (S[k] >= 1 || pairKey(own[k], run[k]) !== key || (bound && bound.d[k] > -clear) || !seam(k)) continue
    let dd = (k % n - mx) ** 2 + (((k / n) | 0) - mz) ** 2 + (S3[k] < clear ? 1e6 : 0)
    if (dd >= best) continue
    if (hops ? !feet(k % n, (k / n) | 0) : (e.kind === 'path' || e.kind === 'hidden') && !straight(k % n, (k / n) | 0)) dd += 1e5
    if (dd < best) { best = dd; bk = k }
  }
  if (bk < 0) throw new Error(`edge ${e.a}-${e.b}: the two areas do not touch`)
  const x = bk % n, z = (bk / n) | 0, [nx, nz] = normal(x, z)
  return { x, z, nx, nz, half: e.w / 2, flat }
}

export function sculpt(lab) {
  const n = lab.size + 1, N = n * n, seed = lab.seed, st = styleOf(lab.biome)
  const noise = new Noise(hash32(seed, 0x5c1))
  const nodes = lab.nodes, bound = lab.bound
  if (bound === undefined) throw new Error('lab.bound: a room territory, or null for the bordered patch, is required')
  const byId = new Map(nodes.map((d) => [d.id, d])), rid = new Map(nodes.map((d, r) => [d.id, r]))
  const A = areas(lab), { warp, W, sx, sz, own, run, run3, S, S3, seam } = A

  const byPair = new Map()
  const links = lab.edges.map((e, i) => {
    const a = rid.get(e.a), b = rid.get(e.b)
    if (a === undefined || b === undefined) throw new Error(`edge ${e.a}-${e.b}: unknown node`)
    const L = { e, i, a, b, gap: null, deck: null, lo: Infinity, hi: -Infinity }
    if (byPair.has(pairKey(a, b))) throw new Error(`edge ${e.a}-${e.b}: a second edge between the same areas`)
    byPair.set(pairKey(a, b), L)
    return L
  })
  for (const L of links) if (L.e.kind !== 'bridge') L.gap = gapOf(lab, A, L.a, L.b, L.e)

  // An area's floor: its node's level, a swell shared by every area (so it never opens a step between two), and a skirt round each path gap that ramps it to meet the far side. Its octaves' peak grades (0.34 + 0.19 + 0.13, and hills up to 7 m add about 0.25) plus a skirt's 0.27 stay under the 0.8 m step band; steeper, and the gate finds forbidden steps mid-floor.
  if (typeof lab.hills !== 'number') throw new Error('lab.hills: the 180 m swell, in metres, is required')
  const swell = (x, z) => lab.hills * noise.fbm(x / 180 - 23, z / 180 + 41, 2) + 3.5 * noise.fbm(x / 70 + 17, z / 70 - 4, 2) + 0.6 * noise.fbm(x / 22 - 8, z / 22 + 3, 2) + 0.15 * noise.simplex2(x / 7 + 2, z / 7 - 11)
  // An area with a long ramp (over 6 m) can't take radial skirts, which overlap its other gaps and tilt them. It is pinned instead: each gap holds its meeting height (a ladder's or drop's its node's level) and the floor between blends them by inverse square distance, rise / (1 + (u / R)^2) alone, whose peak grade 0.65 rise / R stays near 0.2 under the skirt's 0.27, since pinned areas are many where floors cut and fill, faded out by 3R so the rest of the area stays level and its cliffs keep their height.
  const skirts = nodes.map(() => []), pins = nodes.map(() => [])
  for (const L of links) {
    const { e, a, b, gap } = L, dy = nodes[b].y - nodes[a].y
    if (e.kind === 'path' || e.kind === 'hidden') {
      if (Math.abs(dy) > RAMP) throw new Error(`edge ${e.a}-${e.b} (${e.kind}): a path climbs at most ${RAMP} m, not ${Math.abs(dy)}`)
      const flat = gap.flat, reach = Math.max(6, Math.min(3, Math.abs(dy) / 2) / GRADE)
      skirts[a].push([gap.x, gap.z, dy / 2, flat, reach]); skirts[b].push([gap.x, gap.z, -dy / 2, flat, reach])
    } else if (e.kind === 'drop' && (-dy < MOVE.ledge || -dy > MOVE.safe)) throw new Error(`edge ${e.a}-${e.b}: drops ${-dy} m, not ${MOVE.ledge}-${MOVE.safe}`)
    if (!gap) continue
    const ramp = e.kind === 'path' || e.kind === 'hidden', R = ramp ? Math.max(6, (3.2 * Math.abs(dy)) / 2) : 8
    pins[a].push([gap.x, gap.z, ramp ? dy / 2 : 0, gap.flat, R, L]); pins[b].push([gap.x, gap.z, ramp ? -dy / 2 : 0, gap.flat, R, L])
  }
  // Two pins closer than their heights allow at PIN_GRADE (give or take 0.1 m, as where two gaps overlap) would steepen the floor between past the step band, so the steeper ramp fails.
  for (const [r, list] of pins.entries()) {
    if (!list.some((p) => Math.abs(p[2]) > 3)) { pins[r] = null; continue }
    for (const p of list) for (const q of list) {
      const room = Math.max(0, Math.hypot(p[0] - q[0], p[1] - q[1]) - p[3] - q[3])
      if (p !== q && Math.abs(p[2]) >= Math.abs(q[2]) && Math.abs(p[2] - q[2]) > PIN_GRADE * room + 0.1) throw new Error(`edge ${p[5].e.a}-${p[5].e.b} (${p[5].e.kind}): its ramp climbs ${Math.abs(p[2] - q[2]).toFixed(1)} m in ${room.toFixed(0)} m to edge ${q[5].e.a}-${q[5].e.b}`)
    }
  }
  function areaF(r, x, z) {
    let f = nodes[r].y + swell(x, z)
    if (pins[r]) {
      let num = 0, den = 1
      for (const [gx, gz, rise, flat, R] of pins[r]) {
        const u = Math.hypot(x - gx, z - gz) - flat
        if (u <= 0) return f + rise
        const t = Math.min(1, u / (3 * R)), w = ((R * R) / (u * u)) * (1 - t * t * (3 - 2 * t))
        num += rise * w; den += w
      }
      return f + num / den
    }
    for (const [gx, gz, rise, flat, reach] of skirts[r]) {
      const t = clamp(1 - (Math.hypot(x - gx, z - gz) - flat) / reach, 0, 1)
      f += rise * t * t * (3 - 2 * t)
    }
    return f
  }

  const force = new Uint8Array(N)
  lab.strokes.forEach((st, si) => {
    const kind = KIND[st.kind.toUpperCase()]
    if (kind === undefined) throw new Error(`stroke ${si}: unknown kind ${st.kind}`)
    for (let k = 0; k < N; k++) {
      const i = k % n, j = (k / n) | 0
      if (polyDist(st.pts, i, j) < st.half * (1 + 0.25 * noise.simplex2(i / 9, j / 9 + si * 5))) force[k] = kind
    }
  })

  // Bridges: a deck along the line between the nodes over the ravine it crosses, 3 m onto the floor each side, bowed sideways and varying in width. With no ravine stroke on its line, its own two areas' seam becomes the ravine (`seam`, SEAM_RAVINE wide).
  const decks = [], seamRavine = new Set()
  const deckBend = (dk, u) => dk.bend * Math.sin(Math.PI * u) * (1 + 0.3 * noise.simplex2(u * 3, dk.i * 3.7))
  for (const L of links) {
    if (L.e.kind !== 'bridge') continue
    const A = nodes[L.a].at, B = nodes[L.b].at, dx = B[0] - A[0], dz = B[1] - A[1], len = Math.hypot(dx, dz)
    const key = pairKey(L.a, L.b)
    let first = -1, last = -1
    const scan = (hit) => {
      for (let t = 0; t <= 1; t += 0.25 / len) {
        const q = Math.round(A[1] + dz * t) * n + Math.round(A[0] + dx * t)
        if (!hit(q)) continue
        if (first < 0) first = t
        last = t
      }
    }
    scan((q) => force[q] === KIND.RAVINE)
    if (first < 0) { seamRavine.add(key); scan((q) => pairKey(own[q], run[q]) === key && S[q] < SEAM_RAVINE) }
    if (first < 0) throw new Error(`edge ${L.e.a}-${L.e.b} (bridge): crosses no ravine`)
    const t0 = first - 3 / len, t1 = last + 3 / len, span = (t1 - t0) * len
    const dk = { e: L.e, i: L.i, ax: A[0], az: A[1], dx, dz, len, t0, t1, span, hw: L.e.w / 2, bend: (u01(seed, L.i, 9) < 0.5 ? -1 : 1) * (0.08 + 0.08 * u01(seed, L.i, 10)) * span }
    dk.y0 = areaF(L.a, A[0] + dx * t0, A[1] + dz * t0)
    dk.y1 = areaF(L.b, A[0] + dx * t1, A[1] + dz * t1)
    if (Math.abs(dk.y1 - dk.y0) / span > 0.1) throw new Error(`edge ${L.e.a}-${L.e.b} (bridge): grade ${((dk.y1 - dk.y0) / span).toFixed(2)} is over 0.1`)
    decks.push(dk)
    L.deck = dk
  }
  // (x, z) in a deck's frame: u from 0 to 1 along it, e across from its bowed centreline, and its half-width and height there.
  const fr = { u: 0, e: 0, hw: 0, y: 0 }
  function frame(dk, x, z) {
    const t = ((x - dk.ax) * dk.dx + (z - dk.az) * dk.dz) / (dk.len * dk.len), u = (t - dk.t0) / (dk.t1 - dk.t0), uc = clamp(u, 0, 1)
    fr.u = u
    fr.e = ((x - dk.ax) * dk.dz - (z - dk.az) * dk.dx) / dk.len - deckBend(dk, uc)
    fr.hw = dk.hw * (1 + 0.3 * noise.simplex2(uc * 4 + 9, dk.i * 5.1))
    fr.y = dk.y0 + (dk.y1 - dk.y0) * uc
    return fr
  }
  /** The point at u (0-1) along a deck's centreline: [x, z, y]. */
  function deckPoint(dk, u) {
    const t = dk.t0 + (dk.t1 - dk.t0) * u, b = deckBend(dk, u)
    return [dk.ax + dk.dx * t + (b * dk.dz) / dk.len, dk.az + dk.dz * t - (b * dk.dx) / dk.len, dk.y0 + (dk.y1 - dk.y0) * u]
  }
  const deckY = new Float32Array(N).fill(NaN)
  for (const dk of decks) {
    for (let k = 0; k < N; k++) {
      const f = frame(dk, k % n, (k / n) | 0)
      if (f.u >= 0 && f.u <= 1 && Math.abs(f.e) < f.hw) deckY[k] = f.y
    }
  }

  // The worn trail: each edge's route through its gap (or across its deck), measured in warped space so it curves.
  const routes = links.map((L) => {
    const A = nodes[L.a].at, B = nodes[L.b].at
    const mid = L.deck ? [deckPoint(L.deck, 0), deckPoint(L.deck, 1)] : [[L.gap.x, L.gap.z]]
    return [A, ...mid, B].map(([x, z]) => [...warp(x, z)])
  })
  const trail = new Float32Array(N), trailOf = new Int16Array(N)
  for (let k = 0; k < N; k++) {
    warp(k % n, (k / n) | 0)
    let best = Infinity
    routes.forEach((pts, r) => { const d = polyDist(pts, W[0], W[1]); if (d < best) { best = d; trailOf[k] = r } })
    trail[k] = best
  }

  const cave = lab.cave ? (() => {
    const [x, z] = lab.cave.at, [dx, dz] = lab.cave.dir, dl = Math.hypot(dx, dz), k = Math.round(z) * n + Math.round(x)
    return { x, z, dx: dx / dl, dz: dz / dl, y: areaF(own[k], x, z), open: 1.5, len: 10, half: 2 }
  })() : null

  // Karsts: stone pillars standing in the open, kept clear of nodes, gaps, trails, the cave and the area's edge.
  const pillars = []
  const P = st.pillars
  for (let gz = 0; gz * P.grid < n; gz++) {
    for (let gx = 0; gx * P.grid < n; gx++) {
      if (u01(seed, gx, gz, 11) > P.odds) continue
      const x = (gx + 0.2 + 0.6 * u01(seed, gx, gz, 12)) * P.grid, z = (gz + 0.2 + 0.6 * u01(seed, gx, gz, 13)) * P.grid, r = P.r[0] + (P.r[1] - P.r[0]) * u01(seed, gx, gz, 14)
      if (x < 10 || z < 10 || x > n - 11 || z > n - 11) continue
      const k = Math.round(z) * n + Math.round(x)
      if (S[k] < r + 6 || trail[k] < r + 4 || force[k] || deckY[k] === deckY[k] || (bound && bound.d[k] > -r - 4)) continue
      if (nodes.some((d) => Math.hypot(x - d.at[0], z - d.at[1]) < r + 8)) continue
      if (links.some((L) => L.gap && Math.hypot(x - L.gap.x, z - L.gap.z) < L.gap.half * 1.4 + r + 5)) continue
      if (cave && Math.hypot(x - cave.x, z - cave.z) < cave.len + r + 6) continue
      pillars.push({ x, z, r, h: P.h[0] + (P.h[1] - P.h[0]) * u01(seed, gx, gz, 15), turn: (2 * Math.PI * u01(seed, gx, gz, 16)) / 3 })
    }
  }

  // Pass 1: each pixel's floor and kind.
  const F = new Float32Array(N), Fr = new Float32Array(N), kind = new Uint8Array(N), lift = new Float32Array(N), peak = new Uint8Array(N), back = new Float32Array(N), bulge = new Float32Array(N)
  const exits = nodes.filter((d) => d.kind === 'exit')
  // Distance to the nearest gap, deck end, node or ladder foot, where a thick ridge or a sloped cliff foot would block the way.
  const busy = (i, j) => Math.min(
    ...links.map((L) => (L.gap ? Math.hypot(i - L.gap.x, j - L.gap.z) - (L.gap.half || 2) : Math.min(...[0, 1].map((u) => { const [x, z] = deckPoint(L.deck, u); return Math.hypot(i - x, j - z) })))),
    ...nodes.map((d) => Math.hypot(i - d.at[0], j - d.at[1]) - 6))
  // A cliff's profile by region: its foot set out 1-10 m so the face slopes back, plumb with lean, or bulging well out. Each pixel takes the setback of the nearest boundary pixel of its pair, so it is constant across a slope and the slope's grade stays over 1.6 m per pixel, which the gate counts as too steep to stand on. (S is warped and can grow well under 1 m per pixel, hence gS, its least gradient over the slope's reach.)
  const atEdge = new Float32Array(N).fill(-1), cliffH = (k, x, z) => Math.abs(areaF(own[k], x, z) - areaF(run[k], x, z))
  const gradS = new Float32Array(N).fill(1)
  for (let k = n; k < N - n; k++) {
    const d = (q) => Math.abs(S[q] - S[k])
    if (k % n && k % n < n - 1) gradS[k] = Math.hypot((d(k + 1) + d(k - 1)) / 2, (d(k + n) + d(k - n)) / 2)
  }
  for (let k = n; k < N - n; k++) {
    const i = k % n, j = (k / n) | 0
    if (S[k] >= 0.75 || i === 0 || i === n - 1 || cliffH(k, i, j) < CLIFF) continue
    const p = noise.fbm(i / 90 + 7, j / 90 - 13, 2)
    let gS = gradS[k]
    const key = pairKey(own[k], run[k])
    for (let b = Math.max(1, j - 8); b <= Math.min(n - 2, j + 8); b += 2) {
      for (let a = Math.max(1, i - 8); a <= Math.min(n - 2, i + 8); a += 2) { const q = b * n + a; if (S[q] < 10 && pairKey(own[q], run[q]) === key) gS = Math.min(gS, gradS[q]) }
    }
    const want = (1 + 9 * clamp((st.slopeAt - p) / 0.2, 0, 1)) * (0.6 + 0.8 * clamp(0.5 + 0.7 * noise.simplex2(i / 6, j / 6 + 70), 0, 1))
    atEdge[k] = p < st.slopeAt ? clamp(Math.min(want, ((cliffH(k, i, j) - CLIFF - 2.5) * gS) / 1.6, (busy(i, j) - 6) / 2), 0, 10) : 0
  }
  for (let k = 0; k < N; k++) {
    const i = k % n, j = (k / n) | 0
    if (S[k] >= CLIFF_R + 10 || cliffH(k, i, j) < CLIFF) continue
    bulge[k] = clamp((noise.fbm(i / 90 + 7, j / 90 - 13, 2) - st.bulgeAt) / 0.2, 0, 1)
    let bd = Infinity, key = pairKey(own[k], run[k])
    for (let b = Math.max(0, j - 12); b <= Math.min(n - 1, j + 12); b++) {
      for (let a = Math.max(0, i - 12); a <= Math.min(n - 1, i + 12); a++) {
        const q = b * n + a, dd = (a - i) ** 2 + (b - j) ** 2
        if (atEdge[q] >= 0 && dd < bd && pairKey(own[q], run[q]) === key) { bd = dd; back[k] = atEdge[q] }
      }
    }
  }
  // Past a territory's edge (bound.d > 0): the sea, and on land a band BOUND wide that rises as a cliff where the neighbour's ground stands a cliff over the floor, falls away where it stands a cliff under, and is otherwise a thicket, ridge or ravine in runs of about 45 m; past the band, the neighbour's ground itself, out of reach. An exit's doorway stays floor: 7 m round it, or with a matched door, a corridor out to the door and 3 m on, walled past that (so the island, clipping at the cell line, keeps the cap's face out of the doorway), whose floor eases from the exit's area to the door's level across the band so it meets the room beyond's corridor there, unless the exit sits over 4 m off that level (then the doorway steps at the cell line).
  const doorway = (i, j) => exits.some((d) => Math.hypot(i - d.at[0], j - d.at[1]) < 7)
  const corridors = exits.filter((d) => d.door && d.door.match).map((d) => {
    const [ax, az] = d.at, [bx, bz] = d.door.at, len = Math.hypot(bx - ax, bz - az)
    return { r: rid.get(d.id), ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, ease: Math.abs(d.door.y - d.y) <= 4, y: d.door.y, reach: Math.max(1, bound.d[bz * n + bx]) }
  })
  // The corridor (i, j) lies in, 'end' in its cap past the door, 'near' within 10 m of one (where the band stays band, as a door can stand further out than BEYOND begins), or null.
  const corridor = (i, j) => {
    let near = null
    for (const c of corridors) {
      const t = (i - c.ax) * c.dx + (j - c.az) * c.dz, e = Math.abs((i - c.ax) * c.dz - (j - c.az) * c.dx)
      if (t < 0 || t > c.len + 8) continue
      if (e < 3.5 + 0.8 * noise.simplex2(t / 6 + c.r * 7, 3)) return t <= c.len + 3 ? c : 'end'
      if (e < 10) near = 'near'
    }
    return near
  }
  const edgeKind = (k, i, j, f, near) => {
    if (bound.sea[k]) return KIND.WATER
    if (!near && bound.d[k] > BOUND * (1 + 0.3 * noise.simplex2(i / 13 + 61, j / 13))) return KIND.BEYOND
    const dh = bound.ground[k] - f
    if (dh >= CLIFF) return KIND.WALL
    if (dh <= -CLIFF) return KIND.DROP
    const u = u01(seed, Math.floor((i + 15 * noise.simplex2(i / 30, j / 30 + 7)) / 45), Math.floor((j + 15 * noise.simplex2(i / 30 + 7, j / 30)) / 45), 19)
    return u < st.ravine[0] ? KIND.RAVINE : u < st.ravine[0] + (1 - st.ravine[0]) * st.thicket ? KIND.THICKET : KIND.WALL
  }
  for (let k = 0; k < N; k++) {
    const i = k % n, j = (k / n) | 0, a = own[k], fa = areaF(a, i, j)
    F[k] = fa; Fr[k] = areaF(run[k], i, j)
    if (bound && bound.d[k] > 0) {
      const c = corridor(i, j)
      if (c === 'end') { kind[k] = KIND.WALL; continue }
      if (c && c !== 'near') { const f = areaF(c.r, i, j), t = clamp(bound.d[k] / c.reach, 0, 1); F[k] = c.ease ? f + (c.y - f) * t * t * (3 - 2 * t) : f; continue }
      if (!doorway(i, j)) { kind[k] = edgeKind(k, i, j, fa, c); continue }
    }
    let kk = force[k]
    if (!kk && !bound && (i < 4 || j < 4 || i > n - 5 || j > n - 5) && !doorway(i, j)) kk = KIND.WALL
    if (!kk) {
      for (const p of pillars) {
        const dx = i - p.x, dz = j - p.z
        if (!P.taper) { if (Math.hypot(dx, dz) < p.r * (1 + 0.25 * noise.simplex2(i / 3, j / 3 + 50))) { kk = KIND.WALL; lift[k] = p.h }; continue }
        // A peak: a rounded triangle in plan, its height falling linearly from the summit to P.taper of it at the rim, lumped by noise.
        const q = peakQ(dx, dz, p.r, p.turn) * (1 + 0.15 * noise.simplex2(i / 6, j / 6 + 50))
        if (q < 1) { kk = KIND.WALL; peak[k] = 1; lift[k] = Math.max(lift[k], p.h * (P.taper + (1 - P.taper) * (1 - q)) * (1 + 0.12 * noise.simplex2(i / 4 + 20, j / 4))) }
      }
    }
    // A gap or a deck's landing clears every level pair's band there, since a third area's boundary can run through it. A pair that steps keeps its ridge, or the clearing would open a forbidden step or a one-way drop.
    const inGap = (L) => {
      if (!GAPPED.has(L.e.kind)) return false
      // Along the normal, a band's width is in S, which grows at as little as half the pixel rate where the nodes sit askew to their boundary.
      const { x, z, nx, nz, half } = L.gap, al = Math.abs((i - x) * nx + (j - z) * nz), along = Math.min(al, Math.max(S[k], al / 2)), across = (i - x) * nz - (j - z) * nx
      return Math.hypot(across / half, along / Math.max(half, 4)) < 1 + 0.3 * noise.simplex2(i / 7 + L.i * 13, j / 7)
    }
    const clearBy = links.find((L) => L.deck ? (frame(L.deck, i, j), fr.u > -0.3 && fr.u < 1.3 && Math.abs(fr.e) < fr.hw + 4) : inGap(L))
    const width = 1.4 * clamp(0.5 + 0.8 * noise.fbm(i / 20 + 31, j / 20, 3), 0, 1), room = busy(i, j)
    // A ridge's half-thickness: mostly 1.5-4 m with lumps out to 1.5 + st.ridge (forest 10), thinning to 1.5 by a gap or node.
    const ridge = Math.min(1.5 + st.ridge * clamp(0.5 + 1.1 * noise.fbm(i / 45 + 31, j / 45, 3), 0, 1) ** 2, 1.5 + Math.max(0, room - 4) / 2)
    if (back[k] && Fr[k] > fa && S[k] < back[k] && !kk) kk = KIND.SLOPE
    for (const [b, s] of [[run[k], S[k]], [run3[k], S3[k]]]) {
      if (s > 4) continue
      const fb = areaF(b, i, j), L = byPair.get(pairKey(a, b))
      // Measured only where the skirts lie flat: where a boundary curls back, inGap reaches further out along the normal than the way across.
      if (L && s < 1.5 && !L.deck && inGap(L) && Math.hypot(i - L.gap.x, j - L.gap.z) < L.gap.flat) { const d = L.a === a ? fa - fb : fb - fa; L.lo = Math.min(L.lo, d); L.hi = Math.max(L.hi, d) }
      // A path's own level seam also stays off its trail past the gap, where a thick ridge or thicket band would pinch the way shut. Cleared seams keep 0.3 m inside the step band, as the floors also shift from pixel to pixel.
      const onTrail = L && (L.e.kind === 'path' || L.e.kind === 'hidden') && trailOf[k] === L.i && trail[k] < L.gap.half
      const seam = seamRavine.has(pairKey(a, b)), clear = clearBy && !(seam && clearBy === L)
      if (kk || ((clear || onTrail) && Math.abs(fa - fb) <= MOVE.step - 0.3) || Math.abs(fa - fb) >= CLIFF) continue
      if (seam || u01(seed, pairKey(a, b), 17) < st.ravine[0]) { if (s < (seam ? SEAM_RAVINE : st.ravine[1]) * (1 + 0.3 * noise.simplex2(i / 11, j / 11 + 23))) kk = KIND.RAVINE; continue }
      const level = Math.abs(fa - fb) <= MOVE.step && u01(seed, pairKey(a, b), 16) < st.thicket
      if (s < (level ? 1.3 + width : ridge)) kk = level ? KIND.THICKET : KIND.WALL
    }
    kind[k] = kk
  }
  // Floor no node walks to becomes rock: a tongue of an area pinched off between its neighbours' cliffs and ridges, as cut-and-fill levels make often. Walked as verify walks (up a body's height, down a safe drop), but only through floor 2 m clear of rock or on a trail, since the faces either side lean over a narrower neck until it slides; the fringe within 2 px of walked floor is kept.
  {
    const seen = new Uint8Array(N), stack = nodes.map((d) => Math.round(d.at[1]) * n + Math.round(d.at[0]))
    const open = (k) => kind[k] === KIND.FLOOR || kind[k] === KIND.SLOPE, rock = dist2(kind.map((kk, k) => (open(k) ? 0 : 1)), n)
    const beside = (k) => { const i = k % n; return [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, k - n, k + n].filter((q) => q >= 0 && q < N) }
    for (const k of stack) seen[k] = 1
    while (stack.length) {
      const k = stack.pop()
      for (const q of beside(k)) {
        if (seen[q] || !open(q) || Math.max(rock[k], rock[q]) < 4 && trail[q] > 2 || F[q] - F[k] > MOVE.body || F[k] - F[q] > MOVE.safe) continue
        seen[q] = 1; stack.push(q)
      }
    }
    for (let pass = 0; pass < 2; pass++) {
      const was = seen.slice()
      for (let k = 0; k < N; k++) if (!was[k] && open(k) && beside(k).some((q) => was[q] && Math.abs(F[q] - F[k]) <= MOVE.body)) seen[k] = 1
    }
    for (let k = 0; k < N; k++) if (!seen[k] && open(k)) kind[k] = KIND.WALL
  }

  // Each edge against what the floors it joins actually do there.
  for (const L of links) {
    const { e } = L, at = (x, z) => Math.round(z) * n + Math.round(x)
    const bad = (m) => { throw new Error(`edge ${e.a}-${e.b} (${e.kind}): ${m}`) }
    if (e.kind === 'path' || e.kind === 'hidden') { if (!(Math.max(-L.lo, L.hi) <= MOVE.step)) bad(`its gap steps ${L.lo.toFixed(2)}..${L.hi.toFixed(2)} m`) }
    else if (e.kind === 'drop') { if (!(L.lo >= MOVE.ledge && L.hi <= MOVE.safe)) bad(`its gap drops ${L.lo.toFixed(2)}..${L.hi.toFixed(2)} m, not ${MOVE.ledge}-${MOVE.safe}`) }
    else if (e.kind === 'ladder' || e.kind === 'rope') {
      const k = at(L.gap.x, L.gap.z)
      if (Math.abs(F[k] - Fr[k]) < CLIFF) bad(`its cliff is ${Math.abs(F[k] - Fr[k]).toFixed(2)} m, under ${CLIFF}`)
    } else if (e.kind === 'bridge') {
      for (const u of [0, 1]) { const [x, z] = deckPoint(L.deck, u); if (kind[at(x, z)] !== KIND.FLOOR) bad(`its deck ends off the floor at ${x.toFixed(0)}, ${z.toFixed(0)}`) }
    } else bad('unknown kind')
  }

  // Signed distance to the floor's edge, negative on it. A cliff's sloped foot counts as floor here, so the floor beside it keeps the cliff's face.
  const isFloor = new Uint8Array(N)
  for (let k = 0; k < N; k++) isFloor[k] = kind[k] === KIND.FLOOR || kind[k] === KIND.SLOPE ? 1 : 0
  const toFloor = dist2(isFloor, n), toRest = dist2(isFloor.map((v) => 1 - v), n), D = new Float32Array(N)
  for (let k = 0; k < N; k++) D[k] = isFloor[k] ? 0.5 - Math.sqrt(toRest[k]) : Math.sqrt(toFloor[k]) - 0.5

  // The floor levels near each pixel, bridge decks included, so an obstacle can stay clear of all of them. A wall clears the top of any cliff near it too, since a bulging face's top reaches out over the floor below.
  const L0 = new Float32Array(N)
  for (let k = 0; k < N; k++) L0[k] = isFloor[k] ? F[k] : deckY[k]
  const lo = filter(L0, n, NEAR, -1), hi = filter(L0, n, NEAR, 1)
  for (let k = 0; k < N; k++) if (isFloor[k] && Math.abs(F[k] - Fr[k]) >= CLIFF && S[k] < CLIFF_R + back[k]) L0[k] = Math.max(F[k], Fr[k])
  const hiTop = filter(L0, n, NEAR, 1)

  // Pass 2: each obstacle's height, at least `death` above or below every floor near it, so no step to it is ambiguous.
  // The sea's surface: sea level, or under every floor within 12 m of the water if any sits lower. The neighbour's ground is held within 40 m of the floors, which keeps the lattice short.
  let waterY = Infinity, ground = null
  if (bound) {
    const toWater = dist2(kind.map((kk) => (kk === KIND.WATER ? 1 : 0)), n)
    waterY = bound.seaY
    for (let k = 0; k < N; k++) if (isFloor[k] && toWater[k] < 144) waterY = Math.min(waterY, F[k] - 1.5)
    const ys = nodes.map((d) => d.y)
    ground = bound.ground.map((g) => clamp(g, Math.min(...ys) - 40, Math.max(...ys) + 40))
  }
  // Wall tops rise into broad three-sided peaks on a jittered grid, where the biome has them.
  const peaksAt = (i, j) => {
    if (!st.peaks) return 0
    const { grid: G, h } = st.peaks, gx = Math.floor(i / G), gz = Math.floor(j / G)
    let top = 0
    for (let b = gz - 1; b <= gz + 1; b++) {
      for (let a = gx - 1; a <= gx + 1; a++) {
        const q = peakQ(i - (a + 0.2 + 0.6 * u01(seed, a, b, 21)) * G, j - (b + 0.2 + 0.6 * u01(seed, a, b, 22)) * G, 0.75 * G, (2 * Math.PI * u01(seed, a, b, 23)) / 3)
        top = Math.max(top, h * (0.5 + 0.5 * u01(seed, a, b, 24)) * (1 - Math.min(1, q)))
      }
    }
    return top * (1 + 0.12 * noise.simplex2(i / 4 + 20, j / 4))
  }
  const O = new Float32Array(N), wallD = filter(D.map((d, k) => (kind[k] === KIND.WALL ? d : NaN)), n, 4, 1)
  for (let k = 0; k < N; k++) {
    const i = k % n, j = (k / n) | 0, f = F[k], kk = kind[k], out = bound && bound.d[k] > 0
    const l = Math.min(lo[k] === lo[k] ? lo[k] : f, f), u = Math.max(hiTop[k] === hiTop[k] ? hiTop[k] : f, f)
    if (kk === KIND.WALL) O[k] = Math.max(out ? ground[k] : -Infinity, u + MOVE.death + 1 + (peak[k] ? lift[k] : Math.min(st.stature ? st.stature * wallD[k] : Infinity, Math.max(lift[k], st.wallTop * clamp(0.5 + 0.8 * noise.fbm(i / 38 + 3, j / 38 - 2, 2), 0, 1) ** 1.5 + 2 * noise.fbm(i / 23 - 5, j / 23 + 9, 2)) + peaksAt(i, j))))
    else if (kk === KIND.RAVINE) O[k] = l - RAVINE_DEPTH
    else if (kk === KIND.DROP) O[k] = Math.min(out ? ground[k] : Infinity, l - MOVE.death - 2)
    else if (kk === KIND.WATER) O[k] = Math.min(waterY - 3, l - MOVE.death - 2)
    else if (kk === KIND.BEYOND) O[k] = ground[k]
    else O[k] = f
  }

  // Pass 3: the field's per-pixel inputs. Ow is the top of the rock body beside or over a pixel and Dw the distance into it, Ol the low ground under it, lip how far a floor's edge overhangs the ravine beside it, foot the floor a face rises from (it is plumb below foot + 2.5), and mono 1 on a cliff, whose face only ever leans outward as it rises, so it holds no shelf.
  // girth is the half-thickness of the wall body a pixel's face belongs to (its deepest point nearby), which caps how far that face may flare and notch.
  const Ow = new Float32Array(N), Ol = new Float32Array(N), Dw = new Float32Array(N).fill(NONE), lip = new Float32Array(N), foot = new Float32Array(N), mono = new Float32Array(N), girth = new Float32Array(N)
  for (let k = 0; k < N; k++) {
    const kk = kind[k], i = k % n, j = (k / n) | 0
    foot[k] = hi[k] === hi[k] ? Math.max(hi[k], F[k]) : F[k]
    if (kk === KIND.WALL) { Ow[k] = O[k]; Ol[k] = F[k]; Dw[k] = D[k]; girth[k] = wallD[k]; continue }
    if (kk === KIND.THICKET) { Ow[k] = Ol[k] = F[k]; continue }
    if (kk !== KIND.FLOOR && kk !== KIND.SLOPE) { Ow[k] = Ol[k] = O[k]; continue }
    Ow[k] = Ol[k] = F[k] - 30
    const cliff = Math.abs(F[k] - Fr[k]) >= CLIFF && S[k] < CLIFF_R + back[k] ? S[k] - back[k] : Infinity
    if (cliff < -D[k]) {
      Ow[k] = Math.max(F[k], Fr[k]); Ol[k] = foot[k] = Math.min(F[k], Fr[k]); Dw[k] = F[k] > Fr[k] ? S[k] : -S[k]; mono[k] = 1; girth[k] = 99
      continue
    }
    if (D[k] < -BESIDE) continue
    let bd = Infinity, q = -1
    for (let b = Math.max(0, j - BESIDE); b <= Math.min(n - 1, j + BESIDE); b++) {
      for (let a = Math.max(0, i - BESIDE); a <= Math.min(n - 1, i + BESIDE); a++) {
        const m = b * n + a, dd = (a - i) ** 2 + (b - j) ** 2
        if (kind[m] !== KIND.FLOOR && dd < bd) { bd = dd; q = m }
      }
    }
    if (q < 0) continue
    if (kind[q] === KIND.WALL) { Ow[k] = O[q]; Dw[k] = D[k]; girth[k] = wallD[q] }
    else if (kind[q] === KIND.DROP || kind[q] === KIND.RAVINE || kind[q] === KIND.WATER) {
      Ow[k] = Ol[k] = O[q]
      lip[k] = 2.5 * clamp(0.5 + 0.9 * noise.simplex2(i / 17 + 40, j / 17), 0, 1)
    }
  }
  const ravF = new Float32Array(N)
  for (let k = 0; k < N; k++) ravF[k] = kind[k] === KIND.RAVINE ? 1 : NaN
  const rav = filter(ravF, n, 4, 1)

  let y0 = Infinity, y1 = -Infinity
  for (let k = 0; k < N; k++) {
    y0 = Math.min(y0, kind[k] === KIND.FLOOR ? F[k] : O[k])
    y1 = Math.max(y1, Ow[k], F[k])
  }
  const yMin = Math.floor(y0) - 3, yMax = Math.ceil(y1) + 8, ny = yMax - yMin + 1

  // Joint cells: a jittered grid whose cells each recess, lean and top out by their own amount, so walls break into blocks.
  const cell = { id: 0, lean: 0, recess: 0, top: 0 }
  function cellAt(x, z) {
    const gx = Math.floor(x / JOINT), gz = Math.floor(z / JOINT)
    let best = Infinity, id = 0
    for (let b = gz - 1; b <= gz + 1; b++) {
      for (let a = gx - 1; a <= gx + 1; a++) {
        const px = (a + 0.1 + 0.8 * u01(seed, a, b, 1)) * JOINT, pz = (b + 0.1 + 0.8 * u01(seed, a, b, 2)) * JOINT
        const dd = (x - px) ** 2 + (z - pz) ** 2
        if (dd < best) { best = dd; id = hash32(seed, a, b) }
      }
    }
    cell.id = id
    cell.lean = u01(id, 3) < 0.15 ? 0 : 1.2 + 3.3 * u01(id, 4)
    cell.recess = 1.2 * u01(id, 5)
    cell.top = st.jag * u01(id, 6)
    return cell
  }

  // The rock at height y over a column whose inputs are in c (one pixel's, or bilinear between four).
  function colV(c, y) {
    // The undercut starts over a metre down, or the 1 m lattice misses the shelf above it and the floor's edge reads low.
    const u = c.lip > 0 ? c.lip * clamp((c.F - 1.2 - y) / 4, 0, 1) : 0
    let v = Math.min(c.F - y, -c.D - u)
    // A face is plumb up to 2.5 m over its foot: a notch or ledge lower down would be a step in the forbidden band. Above that it flares out, reaching full lean 85% of the way up so the lip keeps a thickness rather than ending in a knife edge.
    // A body of half-thickness g keeps its neck at least half its widest: lean is capped at g/2 and the strata and recess (in -2.5..+1.3 m) scale by s, so g - 2.5s >= (g + 1.3s + g/2) / 2. Uncapped, a pinnacle's notch cuts clean through and its top floats.
    // A cliff with a setback instead slopes from its foot, set out by `back`, to a plumb crown CLIFF tall. A shorter crown leaves the lip a step in a forbidden band down to whichever face column under it is not a slide, as at a corner.
    // A body's faces batter back by st.batter per metre of rise, at most so far that its crest closes to an edge at its full height.
    const bat = st.batter ? (1 - c.mono) * Math.min(st.batter, (0.9 * c.girth) / Math.max(1, c.Ow - c.foot - 2.5)) : 0
    let face = c.mono * c.back * clamp((c.Ow - CLIFF - y) / Math.max(1, c.Ow - c.foot - CLIFF - 2.5), 0, 1)
    if (y >= c.foot + 2.5) {
      const b = Math.floor(y / BAND), r = clamp((y - c.foot - 2.5) / Math.max(2.5, 0.85 * (c.Ow - c.foot - 2.5)), 0, 1), sc = clamp(c.girth / 12.6, 0, 1)
      const lean = Math.min(cell.lean * (1 + 1.2 * c.bulge), c.girth / 2, 0.6 * (c.Ow - c.foot)) * clamp(1 - c.back, 0, 1)
      face += (1 - c.mono) * sc * ((u01(seed, b, 7) * 2 - 1) * 0.9 + (u01(cell.id, b, 8) * 2 - 1) * 0.4 - cell.recess) + lean * r ** (2 - 0.5 * c.bulge) - bat * (y - c.foot - 2.5)
    }
    v = Math.max(v, Math.min(c.Ow + cell.top * (1 - c.mono) - y, c.Dw + face))
    return Math.max(v, c.Ol - y)
  }

  function extra(v, x, y, z) {
    for (const dk of decks) {
      const f = frame(dk, x, z)
      if (f.u < -0.05 || f.u > 1.05) continue
      const q = f.u * 2 - 1
      const dv = Math.min(f.hw - Math.abs(f.e), f.y - y, y - (f.y - 1.6 - 9 * q * q), ((1.04 - Math.abs(q)) * dk.span) / 2)
      if (dv > v) v = dv
    }
    if (cave) {
      const rx = x - cave.x, rz = z - cave.z
      const a = rx * cave.dx + rz * cave.dz, e = Math.abs(rx * cave.dz - rz * cave.dx), hgt = y - cave.y
      const roof = 3 + 1.5 * Math.sqrt(Math.max(0, 1 - (e / cave.half) ** 2))
      const tv = Math.min(a + 1, cave.len - a, cave.half - e, roof - hgt, hgt)
      if (-tv < v) v = -tv
    }
    return v
  }

  const KEYS = ['F', 'D', 'Dw', 'Ow', 'Ol', 'lip', 'foot', 'mono', 'girth', 'back', 'bulge']
  const ARR = [F, D, Dw, Ow, Ol, lip, foot, mono, girth, back, bulge]
  const c = Object.fromEntries(KEYS.map((key) => [key, 0]))
  function sample(x, z) {
    const fx = clamp(x, 0, n - 1.001), fz = clamp(z, 0, n - 1.001)
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * n + i
    for (let a = 0; a < ARR.length; a++) {
      const A = ARR[a]
      c[KEYS[a]] = (A[k] * (1 - tx) + A[k + 1] * tx) * (1 - tz) + (A[k + n] * (1 - tx) + A[k + n + 1] * tx) * tz
    }
    cellAt(x, z)
  }

  /** The rock field at (x, y, z): >= 0 is rock. */
  function at(x, y, z) {
    sample(x, z)
    return extra(colV(c, y), x, y, z)
  }

  /** The field on the 1 m lattice, column-major: value at (i, yMin + y, j) is grid[(j * n + i) * ny + y]. */
  function fillGrid() {
    const grid = new Float32Array(N * ny)
    const box = (x, z) => decks.some((dk) => { const f = frame(dk, x, z); return f.u > -0.06 && f.u < 1.06 && Math.abs(f.e) < f.hw + 2 }) || (cave && Math.hypot(x - cave.x, z - cave.z) < cave.len + 3)
    for (let k = 0; k < N; k++) {
      const i = k % n, j = (k / n) | 0
      for (let a = 0; a < ARR.length; a++) c[KEYS[a]] = ARR[a][k]
      cellAt(i, j)
      const more = box(i, j), base = k * ny
      for (let y = 0; y < ny; y++) {
        const v = colV(c, yMin + y)
        grid[base + y] = more ? extra(v, i, yMin + y, j) : v
      }
    }
    dropCrumbs(grid)
    return grid
  }

  // A flare's tip or a jutting stratum beside a recessed joint cell can leave a few solid cells joined to the rock only below lattice scale, which mesh as floating crumbs. Clusters of up to 16 cells that the bottom layer cannot reach (6-connected) become air; anything bigger (an unnecked pinnacle's top is 24+) stays for the gate to fail.
  function dropCrumbs(grid) {
    const seen = new Uint8Array(grid.length), stack = []
    const flood = (from, mark) => {
      const got = [from]
      seen[from] = mark; stack.push(from)
      while (stack.length) {
        const q = stack.pop(), y = q % ny, k = (q - y) / ny, i = k % n
        for (const d of [y > 0 ? -1 : 0, y < ny - 1 ? 1 : 0, i > 0 ? -ny : 0, i < n - 1 ? ny : 0, k >= n ? -n * ny : 0, k < N - n ? n * ny : 0]) {
          if (d && !seen[q + d] && grid[q + d] >= 0) { seen[q + d] = mark; stack.push(q + d); if (mark === 2) got.push(q + d) }
        }
      }
      return got
    }
    for (let k = 0; k < N; k++) if (grid[k * ny] >= 0 && !seen[k * ny]) flood(k * ny, 1)
    for (let q = 0; q < grid.length; q++) {
      if (grid[q] < 0 || seen[q]) continue
      const got = flood(q, 2)
      if (got.length <= 16) for (const r of got) grid[r] = -0.01
    }
  }

  /** Whether (x, z) lies over the cave's tunnel. */
  function inCave(x, z) {
    if (!cave) return false
    const rx = x - cave.x, rz = z - cave.z, a = rx * cave.dx + rz * cave.dz
    return a > -1 && a < cave.len && Math.abs(rx * cave.dz - rz * cave.dx) < cave.half
  }

  /** An edge's route for drawing: [x, y, z] points from its a node through its gap or along its deck to its b node. */
  function route(L) {
    const A = nodes[L.a].at, B = nodes[L.b].at, pts = []
    const leg = (p, q, r) => {
      const len = Math.hypot(q[0] - p[0], q[1] - p[1])
      for (let s = 0; s <= len; s += 1) { const x = p[0] + ((q[0] - p[0]) * s) / len, z = p[1] + ((q[1] - p[1]) * s) / len; pts.push([x, areaF(r, x, z), z]) }
    }
    if (L.deck) {
      leg(A, deckPoint(L.deck, 0), L.a)
      for (let u = 0; u <= 1; u += 0.02) pts.push(((p) => [p[0], p[2], p[1]])(deckPoint(L.deck, u)))
      leg(deckPoint(L.deck, 1), B, L.b)
    } else { leg(A, [L.gap.x, L.gap.z], L.a); leg([L.gap.x, L.gap.z], B, L.b) }
    return pts
  }

  const look = st.look
  return { lab, n, N, ny, yMin, yMax, D, F, own, trail, kind, O, rav, deckY, decks, links, cave, waterY, byId, at, fillGrid, inCave, deckPoint, route, lookAt: () => look }
}
