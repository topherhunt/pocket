// A v5 room on the island's one continuous ground (design/pocket/09-terrain-v5.md "Two sheets"). The base ground and every border between two rooms come from island coordinates alone, so neighbouring patches agree at their seam; each room draws its walk graph on two sheets and sculpts its ground to it, well inside its cell. Returns sculpt()'s shape, so mesh, verify, scatter and the island read it alike. Three-free.
import { mulberry32, smoothstep } from '../sim/mathx.js'
import { Noise } from '../sim/noise.js'
import { hash32 } from '../sim/score.js'
import { KIND, MOVE, dist2 } from './sculpt.js'
import { ROOM5, islandLabel } from './room-lab.js'
import { styleOf } from './style.js'
import { spans } from './verify.js'

export const TERRA = {
  grade: 0.27, // the base ground's steepest slope: the macro height's lower envelope at this grade
  climb: 12, lift: 0.12, // a high glade stands up to `climb` metres above Hs, uphill ones most, the high sheet climbing at most `lift` metres per metre between them
  shore: 1.5, seaFloor: -7, // land stands at least this far above the sea
  door: 7, // half-width of a door's opening through its border
  clear: 13, // the high sheet and rock walls keep this far from every border and shore, outside the seam both rooms must agree on
  inner: 20, // glades keep this far from every border and shore, low corridors 4 m less; the high sheet needs TERRA.clear + 2.5 more than its width (see Eh)
  spacing: 34, // glades go farthest-first until the next would sit under this from every node
  wide: 4.5, // the widest corridor's half-width
  high: [9.5, 12], // the high sheet's height above the low one: lethal to fall, headroom under a deck, and at least a metre of its face free to lean back (leaning starts 2.5 m up and stops death + 1 m below the top)
  walled: 0.8, // the share of faces between corridors walled off
  band: 1.8, lean: 0.58, // a rugged face turns every `band` metres of height, leaning back or out by up to `lean` (30 degrees)
}
export const BORDER_KINDS = ['ridge', 'ravine', 'river', 'thicket']
export const DECK_KINDS = ['log', 'planks', 'rope', 'stone']
const WOOD = [0.45, 0.32, 0.2], WATER = [0.16, 0.3, 0.38]

const swell = new Noise(0x7e40), wobble = new Noise(0x7e41), facet = new Noise(0x7e42), cells = new Noise(0x7e43)
const u01 = (...v) => (hash32(...v) >>> 0) / 4294967296
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const tri = (x) => 4 * Math.abs(x - Math.floor(x) - 0.5) - 1
const smax = (a, b) => 0.5 * (a + b + Math.sqrt((a - b) ** 2 + 1))
const weighted = (keys, w, u) => {
  const total = keys.reduce((t, k) => t + (w[k] ?? 0), 0)
  if (!(total > 0)) throw new Error(`no weight among ${keys.join(' ')}`)
  let acc = 0
  for (const k of keys) { acc += (w[k] ?? 0) / total; if (u < acc) return k }
  return keys.findLast((k) => w[k] > 0)
}

const bases = new WeakMap()
// The macro height at the island's scale plus a cone rising from nothing at the farthest land to the summit's own height at the summit, so the island climbs steadily to its centre; then lowered until no texel stands more than TERRA.grade per metre above a neighbour: mountains keep their place and bulk, but every slope is walkable. Sampled in island metres.
function baseOf(macro) {
  if (bases.has(macro)) return bases.get(macro)
  const m = macro.n, s = ROOM5.scale, v = s * ROOM5.relief
  let peak = -1, R = 0
  for (let k = 0; k < m * m; k++) if (macro.land[k] && (peak < 0 || macro.height[k] > macro.height[peak])) peak = k
  const fromPeak = (k) => Math.hypot(macro.x(k % m) - macro.x(peak % m), macro.z((k / m) | 0) - macro.z((peak / m) | 0))
  for (let k = 0; k < m * m; k++) if (macro.land[k]) R = Math.max(R, fromPeak(k))
  const B = Float64Array.from(macro.height, (h, k) => Math.max(h * v + (macro.land[k] ? macro.height[peak] * v * (1 - fromPeak(k) / R) : 0), -2))
  const ax = TERRA.grade * macro.cell * s, dg = ax * Math.SQRT2
  for (let changed = true; changed; ) {
    changed = false
    for (const d of [1, -1]) {
      for (let jj = 0; jj < m; jj++) for (let ii = 0; ii < m; ii++) {
        const i = d > 0 ? ii : m - 1 - ii, j = d > 0 ? jj : m - 1 - jj, k = j * m + i, bi = i - d >= 0 && i - d < m, ci = i + d >= 0 && i + d < m
        let b = B[k]
        if (bi) b = Math.min(b, B[k - d] + ax)
        if (j - d >= 0 && j - d < m) {
          const r = k - d * m
          b = Math.min(b, B[r] + ax)
          if (bi) b = Math.min(b, B[r - d] + dg)
          if (ci) b = Math.min(b, B[r + d] + dg)
        }
        if (b < B[k]) { B[k] = b; changed = true }
      }
    }
  }
  const at = (gx, gz) => {
    const fx = clamp((gx / s - macro.origin) / macro.cell, 0, m - 1.001), fz = clamp((gz / s - macro.origin) / macro.cell, 0, m - 1.001)
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * m + i
    return (B[k] * (1 - tx) + B[k + 1] * tx) * (1 - tz) + (B[k + m] * (1 - tx) + B[k + m + 1] * tx) * tz
  }
  bases.set(macro, at)
  return at
}

// A rugged face's horizontal offset at height y, for a face from lo to hi: leaning back (negative) or out by a slope that turns every TERRA.band metres, seldom near plumb, bouncing off +-cap rather than standing plumb there (phi, the slopes' phase, drifts slowly enough across the face that neighbouring columns lean together; a faster phase breaks a face into plumb flutes). Its first `footH` metres and everything above `lip` only lean out, held at cap: a lean-back band there exposes a ledge the body steps or drops onto into verify's forbidden bands. So the free bands between lean back more often than not, by `back`, to even out the face.
function off(lo, hi, phi, y, cap, lip, back, footH) {
  const top = Math.min(y, hi), foot = lo + footH
  let o = 0
  for (let a = lo; a < top; ) {
    const b = Math.floor(a / TERRA.band), free = a >= foot && a < lip, w = clamp(tri(phi + u01(0x7e5, b)) - (free ? back : 0), -1, 1), sl = TERRA.lean * Math.sign(w) * Math.sqrt(Math.abs(w))
    const end = Math.min(top, (b + 1) * TERRA.band, a < foot ? foot : Infinity, free ? lip : Infinity)
    if (free) { o += sl * (end - a); o = o < -cap ? -2 * cap - o : o > cap ? 2 * cap - o : o }
    else o = Math.min(cap, o + Math.max(0, a < foot ? sl : Math.abs(sl)) * (end - a))
    a = end
  }
  return o
}

function hpush(h, c, k) {
  h.push([c, k])
  for (let i = h.length - 1; i > 0; ) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p }
}
function hpop(h) {
  const top = h[0], last = h.pop()
  if (h.length) {
    h[0] = last
    for (let i = 0; ; ) {
      const l = 2 * i + 1, r = l + 1
      let m = i
      if (l < h.length && h[l][0] < h[m][0]) m = l
      if (r < h.length && h[r][0] < h[m][0]) m = r
      if (m === i) break
      ;[h[m], h[i]] = [h[i], h[m]]; i = m
    }
  }
  return top
}

/** Room `id` of `graph` on `macro`: { lab, field, dropped }. Patch pixel (i, j) is island point (origin + i, origin + j), in metres, on the same patch roomLab fits. */
export function terraRoom(graph, macro, id) {
  const room = graph.rooms[id], s = ROOM5.scale, st = styleOf(room.biome), rand = mulberry32(hash32(room.seed, 0x7e5))
  const [cx, cz] = room.centroid
  let ext = 0
  for (let k = 0; k < graph.label.length; k++) {
    if (graph.label[k] !== id) continue
    ext = Math.max(ext, Math.abs(macro.x(k % macro.n) - cx), Math.abs(macro.z((k / macro.n) | 0) - cz))
  }
  const size = 2 * Math.ceil((ext + macro.cell / 2) * s + ROOM5.pad), ox = Math.round(cx * s) - size / 2, oz = Math.round(cz * s) - size / 2
  const n = size + 1, N = n * n, base = baseOf(macro), labelAt = islandLabel(graph, macro)
  const label = new Int16Array(N), G0 = new Float32Array(N)
  for (let k = 0; k < N; k++) {
    const gx = ox + (k % n), gz = oz + ((k / n) | 0)
    label[k] = labelAt(gx / s, gz / s)
    G0[k] = smax(base(gx, gz) + 2 * swell.simplex2(gx / 70, gz / 70) + 0.5 * swell.simplex2(gx / 20 + 31.7, gz / 20 - 11.3), TERRA.shore)
  }
  const ids = [...new Set(label)], dist = new Map(), near = new Float32Array(N).fill(Infinity)
  for (const l of ids) dist.set(l, Float32Array.from(dist2(label.map((v) => (v === l ? 1 : 0)), n), Math.sqrt))
  for (const l of ids) { const d = dist.get(l); for (let k = 0; k < N; k++) if (label[k] !== l && d[k] < near[k]) near[k] = d[k] }
  const toLand = Float32Array.from(dist2(label.map((v) => (v >= 0 ? 1 : 0)), n), Math.sqrt)
  const biomeOf = (l) => graph.rooms[l].biome
  const sample = (A, x, z) => {
    const fx = clamp(x, 0, n - 1.001), fz = clamp(z, 0, n - 1.001), i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * n + i
    return (A[k] * (1 - tx) + A[k + 1] * tx) * (1 - tz) + (A[k + n] * (1 - tx) + A[k + n + 1] * tx) * tz
  }
  const pix = (x, z) => clamp(Math.round(z), 0, n - 1) * n + clamp(Math.round(x), 0, n - 1)

  // Doors: per graph edge between two rooms on the patch, the pixel of their shared line nearest the edge's place, kept off any third room, judged in island coordinates so both rooms pick the same one.
  const doors = [], lost = []
  for (const e of graph.edges) {
    if (!dist.has(e.a) || !dist.has(e.b)) continue
    let best = null
    for (let k = 0; k < N; k++) {
      const l = label[k]
      if (l !== e.a && l !== e.b) continue
      const o = l === e.a ? e.b : e.a, i = k % n, j = (k / n) | 0
      if (!((i > 0 && label[k - 1] === o) || (i < n - 1 && label[k + 1] === o) || (j > 0 && label[k - n] === o) || (j < n - 1 && label[k + n] === o))) continue
      let third = Infinity
      for (const q of ids) if (q !== e.a && q !== e.b) third = Math.min(third, dist.get(q)[k])
      const gx = ox + i, gz = oz + j, c = Math.hypot(gx - e.at[0] * s, gz - e.at[1] * s) + 3 * Math.max(0, 15 - third)
      if (!best || c < best.c || (c === best.c && (gz < best.gz || (gz === best.gz && gx < best.gx)))) best = { c, gx, gz, at: [i, j] }
    }
    if (best) doors.push({ e: e.id, a: Math.min(e.a, e.b), b: Math.max(e.a, e.b), at: best.at })
  }
  const dDoor = (a, b, i, j) => {
    let d = Infinity
    for (const q of doors) if (q.a === Math.min(a, b) && q.b === Math.max(a, b)) d = Math.min(d, Math.hypot(i - q.at[0], j - q.at[1]))
    return d
  }

  // Per pixel, combined as solids: the ground, raised to Hr where Er > 0 (the high sheet, its face rugged by RH); less a cut from Hi down to Lo where E < 0 (its rugged offset when rug; rug 2 where the cut's floor is never walked, so its foot may lean back too); plus an obstacle up to Ot where Ow > 0, rising from Ob with its offset held to Oc. Raises and cuts are separate layers because the nearest cut decides a pixel's cut, which must not decide its ground.
  const Lo = Float32Array.from(G0), Hi = Float32Array.from(G0), E = new Float32Array(N).fill(99), rug = new Float32Array(N), Hr = Float32Array.from(G0), Er = new Float32Array(N).fill(-99)
  const Ow = new Float32Array(N).fill(-99), Ot = new Float32Array(N).fill(-99), Ob = new Float32Array(N), Oc = new Float32Array(N), phi = new Float32Array(N)
  const cut = new Uint8Array(N), pre = new Uint8Array(N)
  const face = (k, e, lo, hi, r) => { if (e < E[k]) { E[k] = e; Lo[k] = lo; Hi[k] = hi; rug[k] = r } }
  const obs = (k, w, top, from, cap) => { if (w > Ow[k]) { Ow[k] = w; Ot[k] = top; Ob[k] = from; Oc[k] = cap } }
  const used = new Set()
  for (let k = 0; k < N; k++) {
    const i = k % n, j = (k / n) | 0, gx = ox + i, gz = oz + j, L = label[k], g = G0[k]
    phi[k] = facet.simplex2(gx / 120, gz / 120)
    if (L < 0) { face(k, -(toLand[k] - 0.5), TERRA.seaFloor, g, 2); continue }
    const sea = dist.get(-1)
    if (sea && sea[k] < 14) face(k, sea[k] - 0.5, TERRA.seaFloor, g, 2)
    for (const M of ids) {
      if (M < 0 || M === L || dist.get(M)[k] >= 14) continue
      // The border between L and M: a signed distance across their shared line, wobbled, and its kind, both from island coordinates alone.
      const sb = (L < M ? 1 : -1) * (dist.get(M)[k] - 0.5) - 1.5 * wobble.simplex2(gx / 20, gz / 20), as = Math.abs(sb), dd = dDoor(L, M, i, j)
      const wa = wobble.simplex2(gx / 30 + 5.3, gz / 30 - 2.1), wb = 0.5 + 0.5 * wobble.simplex2(gx / 9 - 7.7, gz / 9 + 3.9)
      const cxk = Math.floor((gx + 20 * cells.simplex2(gx / 60, gz / 60)) / 45), czk = Math.floor((gz + 20 * cells.simplex2(gx / 60 + 40, gz / 60 - 40)) / 45)
      const wsum = {}
      for (const b of [biomeOf(L), biomeOf(M)]) for (const [key, v] of Object.entries(styleOf(b).border)) wsum[key] = (wsum[key] ?? 0) + v
      const kind = weighted(BORDER_KINDS, wsum, u01(Math.min(L, M), Math.max(L, M), cxk, czk, 0xb0))
      used.add(kind)
      if (kind === 'ridge') { const hw = 3.5 + wa; if (as < hw + 4) obs(k, Math.min(hw - as, dd - TERRA.door), g + 7 + 7 * wb, g, Math.min(1.2, hw / 2)) }
      else if (kind === 'ravine') { const e = Math.max(as - (4 + wa), TERRA.door - dd); face(k, e, g - 20, g, 2); if (e < 0.5) cut[k] = 1 }
      else if (kind === 'river') { const e = Math.max(as - (5 + wa), TERRA.door - dd); face(k, e, g - 6.5, g, 2); if (e < 0.5) cut[k] = 2 }
      else if (as < 2.6 && dd > TERRA.door) pre[k] = KIND.THICKET
    }
  }

  // The walk graph comes first (09-terrain-v5.md "Two sheets"): exits beside their doors and glades spread evenly, on a low sheet (the base ground) and a high one Hs above it, joined only by a ladder and ropes; 2-3 high paths bridge low ones, and every crossed path is honest (see `honest`). The ground is then sculpted to that drawing.
  const Hs = TERRA.high[0] + (TERRA.high[1] - TERRA.high[0]) * rand(), nodes = []
  for (const [p, eid] of room.exits.entries()) {
    const e = graph.edges[eid], to = e.a === id ? e.b : e.a, door = doors.find((q) => q.e === eid), dt = dist.get(to)
    let best = -1, bd = 16
    if (door) for (let k = 0; k < N; k++) {
      if (label[k] !== id || dt[k] < 7 || dt[k] > 9 || E[k] < 2 || Ow[k] > -2 || pre[k] === KIND.THICKET) continue
      const d = Math.hypot((k % n) - door.at[0], ((k / n) | 0) - door.at[1])
      if (d < bd) { bd = d; best = k }
    }
    if (best < 0) { lost.push(to); continue }
    nodes.push({ id: `x${p}`, at: [best % n, (best / n) | 0], kind: 'exit', to, via: e.kind, door: { at: door.at, y: +G0[door.at[1] * n + door.at[0]].toFixed(2), match: true }, sheet: 0, r: 5 })
  }
  if (!nodes.length) throw new Error(`room ${id}: no exit has room beside its door`)
  // Glades farthest-first, the spacing (and under 26 m their size with it, leaving hops room for their cliffs) shrinking until at least 10 fit, then pushed apart until even.
  const inside = (x, z) => { const k = pix(x, z); return label[k] === id && near[k] >= TERRA.inner }
  const spots = []
  for (let j = 0; j < n; j += 2) for (let i = 0; i < n; i += 2) if (inside(i, j)) spots.push([i, j])
  if (spots.length < 20) throw new Error(`room ${id}: too small for a walk graph`)
  let d0 = TERRA.spacing, glades
  for (;;) {
    glades = []
    const gapTo = spots.map(([i, j]) => Math.min(...nodes.map((d) => Math.hypot(i - d.at[0], j - d.at[1]))))
    for (;;) {
      let b = 0
      for (let q = 1; q < spots.length; q++) if (gapTo[q] > gapTo[b]) b = q
      if (gapTo[b] < d0) break
      const at = spots[b]
      glades.push({ at: [...at], kind: 'glade', r: (5.5 + 3 * rand()) * Math.min(1, (d0 - 12) / 14) })
      spots.forEach(([i, j], q) => { gapTo[q] = Math.min(gapTo[q], Math.hypot(i - at[0], j - at[1])) })
    }
    if (glades.length >= 10 || d0 < 20) break
    d0 *= 0.9
  }
  nodes.push(...glades)
  for (let it = 0; it < 60; it++) for (const d of glades) {
    let fx = 0, fz = 0
    for (const o of nodes) {
      const dx = d.at[0] - o.at[0], dz = d.at[1] - o.at[1], l = Math.hypot(dx, dz)
      if (o !== d && l < 1.2 * d0) { const f = (1.2 * d0 - Math.max(l, 1)) / d0; fx += (dx / (l || 1)) * f; fz += (dz / (l || 1)) * f }
    }
    const m = Math.hypot(fx, fz), s2 = Math.min(1.5, 3 * m) / (m || 1), x = d.at[0] + fx * s2, z = d.at[1] + fz * s2
    if (inside(x, z)) d.at = [x, z]
  }
  for (const d of glades) d.at = d.at.map(Math.round)
  // A glade no corridor's ground reaches could never join a sheet.
  const open = (A, B) => { const L = Math.hypot(B[0] - A[0], B[1] - A[1]); for (let t = 0; t <= L; t += 2) { const k = pix(A[0] + ((B[0] - A[0]) * t) / L, A[1] + ((B[1] - A[1]) * t) / L); if (label[k] !== id || near[k] < TERRA.inner - 4) return false } return L <= 2 * d0 }
  for (const d of glades) if (!glades.some((o) => o !== d && open(d.at, o.at))) nodes.splice(nodes.indexOf(d), 1)
  const P =nodes.map((d) => d.at), V = nodes.length, isExit = (v) => nodes[v].kind === 'exit', inner = nodes.map((_, v) => v).filter((v) => !isExit(v))
  const len = (a, b) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]), pick = (A) => A[Math.floor(rand() * A.length)]
  // A corridor a-b of half-width up to TERRA.wide: on the room's ground, clear of the border band unless it is an exit's (low) spur, and 5 m clear of every other node (bar exits, for a spur) (3 m of the other-sheet nodes `by` a crossing, room for the high sheet's face, which may run longer).
  const segOK = (a, b, by = []) => {
    const L = len(a, b)
    if (L > (by.length ? 2.7 : isExit(a) || isExit(b) ? 3 : 2) * d0 || (isExit(a) && isExit(b))) return false
    for (let t = 0; t <= L; t += 2) {
      const k = pix(P[a][0] + ((P[b][0] - P[a][0]) * t) / L, P[a][1] + ((P[b][1] - P[a][1]) * t) / L)
      if (label[k] !== id || near[k] < (isExit(a) || isExit(b) ? 1 : TERRA.inner - 4)) return false
    }
    return nodes.every((o, c) => c === a || c === b || (o.kind === 'exit' && (isExit(a) || isExit(b))) || segD(o.at[0], o.at[1], P[a], P[b]) >= o.r + TERRA.wide + (by.includes(c) ? 3 : 5))
  }
  const dmap = new Map()
  for (const t of delaunay(P)) for (const [u, v] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) {
    const key = Math.min(u, v) * V + Math.max(u, v)
    if (!dmap.has(key)) dmap.set(key, { a: Math.min(u, v), b: Math.max(u, v) })
  }
  const dEdges = [...dmap.values()].filter((e) => !isExit(e.a) && !isExit(e.b))
  for (const e of dEdges) e.ok = segOK(e.a, e.b)
  const crosses = (e, f) => e.a !== f.a && e.a !== f.b && e.b !== f.a && e.b !== f.b && cross(P[e.a], P[e.b], P[f.a], P[f.b])
  // Crossings: two corridors between glades that cross squarely, clear of their four ends; one goes on each sheet, and the plan drops the other corridors they cut.
  const quads = [], pairs = []
  for (const u of inner) for (const v of inner) if (u < v && len(u, v) <= 2.7 * d0) pairs.push([u, v])
  for (const [x, A] of pairs.entries()) for (const B of pairs.slice(x + 1)) {
    if (B.some((v) => A.includes(v))) continue
    const X = cross(P[A[0]], P[A[1]], P[B[0]], P[B[1]])
    if (!X || Math.abs(Math.asin(clamp(X.sin, -1, 1))) < 0.9 || [...A, ...B].some((v) => Math.hypot(X.p[0] - P[v][0], X.p[1] - P[v][1]) < nodes[v].r + 8) || !segOK(...A, B) || !segOK(...B, A)) continue
    quads.push({ A, B, X: X.p, sin: Math.abs(X.sin) })
  }
  const okAdj = nodes.map(() => [])
  for (const e of dEdges) if (e.ok) { okAdj[e.a].push(e.b); okAdj[e.b].push(e.a) }
  const exitTo = nodes.map((_, x) => isExit(x) ? inner.filter((v) => segOK(x, v)).sort((u, v) => len(x, u) - len(x, v)) : [])
  // Where the high sheet stands: the border band clips it (Eh), so a high glade or corridor keeps further in than a low one, at least 2.5 m wide.
  const hiNode = nodes.map((d) => near[pix(...d.at)] >= TERRA.clear + 7), hiMemo = new Map()
  const hiSeg = (a, b) => {
    const key = Math.min(a, b) * V + Math.max(a, b)
    if (!hiMemo.has(key)) {
      let ok = hiNode[a] && hiNode[b]
      for (let t = 0, L = len(a, b); ok && t <= L; t += 2) ok = near[pix(P[a][0] + ((P[b][0] - P[a][0]) * t) / L, P[a][1] + ((P[b][1] - P[a][1]) * t) / L)] >= TERRA.clear + 5
      hiMemo.set(key, ok)
    }
    return hiMemo.get(key)
  }
  const tryPlan = (least, fewest) => {
    const chosen = [], most = 2 + (rand() < 0.5 ? 1 : 0), side = new Map()
    for (const c of shuffle(quads, rand)) {
      if (chosen.length === most || !chosen.every((o) => Math.hypot(o.X[0] - c.X[0], o.X[1] - c.X[1]) > 30 && [o.A, o.B].every((ab) => ![c.A, c.B].some((cd) => cd.includes(ab[0]) && cd.includes(ab[1]))))) continue
      const ups = [0, 1].filter((u) => hiSeg(...(u ? c.A : c.B)))
      if (!ups.length) continue
      const up = pick(ups), want = [...c.A.map((v) => [v, up]), ...c.B.map((v) => [v, 1 - up])]
      if (want.some(([v, s]) => side.has(v) && side.get(v) !== s)) continue
      for (const [v, s] of want) side.set(v, s)
      chosen.push({ ...c, over: up ? c.A : c.B, under: up ? c.B : c.A })
    }
    if (chosen.length < least) return null
    // Each exit's spur reaches the nearest glade that can stay low.
    const spurs = []
    for (const x of nodes.keys()) {
      if (!isExit(x)) continue
      const to = exitTo[x].find((v) => side.get(v) !== 1)
      if (to === undefined) return null
      side.set(to, 0); spurs.push({ a: x, b: to, sheet: 0 })
    }
    // The high sheet is one piece: join its pinned glades through unpinned ones, then grow it to 35-50% of the glades.
    const hi = new Set(inner.filter((v) => side.get(v) === 1))
    if (!hi.size) { const free = inner.filter((v) => hiNode[v] && !side.has(v)); if (!free.length) return null; hi.add(pick(free)) }
    const lowJoined = (also) => {
      const vs = inner.filter((v) => !hi.has(v) && v !== also), seen = new Set([vs[0]]), st = [vs[0]]
      while (st.length) { const v = st.pop(); for (const o of okAdj[v]) if (!isExit(o) && !hi.has(o) && o !== also && !seen.has(o)) { seen.add(o); st.push(o) } }
      return seen.size === vs.length
    }
    const links = (v) => [...okAdj[v].filter((o) => hiSeg(v, o)), ...chosen.flatMap((c) => (c.over[0] === v ? [c.over[1]] : c.over[1] === v ? [c.over[0]] : []))]
    for (;;) {
      const start = [...hi][0], seen = new Set([start]), st = [start]
      while (st.length) { const v = st.pop(); for (const o of links(v)) if (hi.has(o) && !seen.has(o)) { seen.add(o); st.push(o) } }
      if (seen.size === hi.size) break
      const prev = new Map([...seen].map((v) => [v, -1])), q = [...seen]
      let hit = -1
      for (let i = 0; i < q.length && hit < 0; i++) for (const o of okAdj[q[i]]) {
        if (prev.has(o) || isExit(o) || side.get(o) === 0 || !hiSeg(q[i], o) || !lowJoined(o)) continue
        prev.set(o, q[i])
        if (hi.has(o)) { hit = o; break }
        q.push(o)
      }
      if (hit < 0) return null
      for (let v = prev.get(hit); !seen.has(v); v = prev.get(v)) hi.add(v)
    }
    const want = Math.round(inner.length * (0.35 + 0.15 * rand()))
    while (hi.size < want) {
      const fr = dEdges.filter((e) => e.ok && hi.has(e.a) !== hi.has(e.b) && hiSeg(e.a, e.b)).map((e) => (hi.has(e.a) ? e.b : e.a)).filter((v) => !isExit(v) && !side.has(v) && lowJoined(v))
      if (!fr.length) break
      hi.add(pick(fr))
    }
    const sh = (v) => (hi.has(v) ? 1 : 0)
    const edges = dEdges.filter((e) => e.ok && sh(e.a) === sh(e.b) && (!sh(e.a) || hiSeg(e.a, e.b))).map((e) => ({ a: e.a, b: e.b, sheet: sh(e.a) }))
    const find = (a, b) => edges.find((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a))
    for (const c of chosen) {
      for (const [ab, s] of [[c.over, 1], [c.under, 0]]) { if (!find(...ab)) edges.push({ a: ab[0], b: ab[1], sheet: s }) }
      c.oe = find(...c.over); c.ue = find(...c.under)
      c.oe.cross = c.ue.cross = c; c.ue.under = true
      if (c.oe.a !== c.over[0]) [c.oe.a, c.oe.b] = [c.oe.b, c.oe.a]
    }
    const joined = (es, s) => {
      const vs = inner.filter((v) => sh(v) === s), seen = new Set([vs[0]]), st = [vs[0]]
      while (st.length) { const v = st.pop(); for (const e of es) { const o = e.a === v ? e.b : e.b === v ? e.a : -1; if (o >= 0 && !seen.has(o)) { seen.add(o); st.push(o) } } }
      return vs.every((v) => seen.has(v))
    }
    const drop = (e) => { const rest = edges.filter((f) => f !== e); if (!e.cross && !isExit(e.a) && joined(rest, e.sheet)) { edges.splice(edges.indexOf(e), 1); return true } return false }
    for (const c of chosen) for (const f of edges.filter((f) => f.cross !== c && (crosses(f, c.oe) || crosses(f, c.ue)))) if (!drop(f)) return null
    // No two corridors leave a node within 40 degrees of each other; then thin to a mean degree of 3.
    for (const v of inner) {
      for (let again = true; again; ) {
        again = false
        const inc = edges.filter((e) => e.a === v || e.b === v)
        for (let x = 0; x < inc.length && !again; x++) for (let y = x + 1; y < inc.length && !again; y++) {
          const o1 = inc[x].a === v ? inc[x].b : inc[x].a, o2 = inc[y].a === v ? inc[y].b : inc[y].a
          const a1 = Math.atan2(P[o1][1] - P[v][1], P[o1][0] - P[v][0]), a2 = Math.atan2(P[o2][1] - P[v][1], P[o2][0] - P[v][0])
          if (Math.abs(Math.atan2(Math.sin(a1 - a2), Math.cos(a1 - a2))) < 0.7) again = drop(len(v, o1) > len(v, o2) ? inc[x] : inc[y]) || drop(len(v, o1) > len(v, o2) ? inc[y] : inc[x])
        }
      }
    }
    const deg = (v) => edges.filter((e) => e.a === v || e.b === v).length
    for (let a = 0; a < 40 && (2 * edges.length) / inner.length > 3; a++) { const e = pick(edges); if (deg(e.a) >= 3 && deg(e.b) >= 3) drop(e) }
    if (!joined(edges, 0) || !joined(edges, 1)) return null
    for (const e of spurs) {
      for (const f of edges.filter((f) => crosses(e, f))) if (!drop(f)) return null
      edges.push(e)
    }
    for (let x = 0; x < edges.length; x++) for (let y = x + 1; y < edges.length; y++) if (crosses(edges[x], edges[y]) && !(edges[x].cross && edges[x].cross === edges[y].cross)) return null
    // One ladder and two or three ropes, each across a Delaunay edge between the sheets, its cliff midway between the two nodes' glades, 25 m (in a small room, a glade spacing) from the others and from crossings.
    const hops = [], kinds = ['ladder', 'rope', 'rope', ...(rand() < 0.4 ? ['rope'] : [])]
    for (const e of shuffle(dEdges.filter((e) => e.ok && sh(e.a) !== sh(e.b)), rand)) {
      if (hops.length === kinds.length || edges.some((f) => crosses(e, f))) continue
      const [H, L] = sh(e.a) ? [e.a, e.b] : [e.b, e.a], l = len(H, L), ux = (P[L][0] - P[H][0]) / l, uz = (P[L][1] - P[H][1]) / l, m = nodes[H].r + (l - nodes[H].r - nodes[L].r) / 2
      const M = [P[H][0] + ux * m, P[H][1] + uz * m]
      if (l - nodes[H].r - nodes[L].r < 10 || [...hops.map((h) => h.M), ...chosen.map((c) => c.X)].some((q) => Math.hypot(q[0] - M[0], q[1] - M[1]) < Math.min(25, d0))) continue
      hops.push({ a: H, b: L, kind: kinds[hops.length], M, gap: { x: M[0], z: M[1], nx: ux, nz: uz } })
    }
    if (hops.length < fewest) return null
    if (hops.length < kinds.length) kinds.length = hops.length
    const plan = { hi, sh, edges, hops, cross: chosen }
    return chosen.every((c) => honest(plan, c.oe, c.X) && honest(plan, c.ue, c.X)) ? plan : null
  }
  // A crossed path is honest if it lies on a loop, or each side of the crossing leads out of the room or runs on (its farthest walk from the crossing) at least as far as the other side came from its last junction.
  function honest(plan, e, X) {
    const adj = nodes.map(() => [])
    for (const f of [...plan.edges, ...plan.hops]) if (f !== e) { adj[f.a].push(f.b); adj[f.b].push(f.a) }
    const side = (s) => {
      const D = new Map([[s, Math.hypot(X[0] - P[s][0], X[1] - P[s][1])]]), heap = [[D.get(s), s]]
      while (heap.length) {
        const [c, v] = hpop(heap)
        if (c > D.get(v)) continue
        for (const o of adj[v]) if (!D.has(o) || c + len(v, o) < D.get(o)) { D.set(o, c + len(v, o)); hpush(heap, c + len(v, o), o) }
      }
      return D
    }
    const A = side(e.a)
    if (A.has(e.b)) return true
    const B = side(e.b), out = (S) => [...S.keys()].some(isExit), far = (S) => Math.max(...S.values())
    const came = (s, from) => {
      let c = Math.hypot(X[0] - P[s][0], X[1] - P[s][1]), prev = from
      for (let v = s, seen = new Set([s]); ; ) { const o = adj[v].filter((u) => u !== prev); if (o.length !== 1 || seen.has(o[0])) return c; c += len(v, o[0]); prev = v; v = o[0]; seen.add(v) }
    }
    return (out(A) || far(A) >= came(e.b, e.a)) && (out(B) || far(B) >= came(e.a, e.b))
  }
  // A room too small for two crossings 30 m apart settles for one, then none, and last for a ladder and one rope, keeping every other rule.
  let plan = null
  for (const [least, fewest] of [[2, 3], [1, 3], [0, 3], [0, 2]]) for (let a = 0; a < 800 && !plan; a++) plan = tryPlan(least, fewest)
  if (!plan) throw new Error(`room ${id}: no two-sheet walk graph with honest crossings fits its ${inner.length} glades`)
  nodes.forEach((d, v) => { d.sheet = plan.sh(v); d.lift = 0 })
  // The high sheet climbs over its glades (09-terrain-v5.md "Two sheets", lift), uphill toward the summit as the island does; HS (below) blends their lifts into ramps.
  const hiV = inner.filter((v) => nodes[v].sheet), gy = hiV.map((v) => G0[pix(...P[v])]), gLo = Math.min(...gy), gHi = Math.max(...gy)
  hiV.forEach((v, q) => { nodes[v].lift = TERRA.climb * (0.6 * (gHi > gLo ? (gy[q] - gLo) / (gHi - gLo) : 0.5) + 0.4 * rand()) })
  for (let again = true; again; ) {
    again = false
    for (const u of hiV) for (const v of hiV) if (nodes[v].lift > nodes[u].lift + TERRA.lift * len(u, v) + 1e-6) { nodes[v].lift = nodes[u].lift + TERRA.lift * len(u, v); again = true }
  }
  for (const e of plan.edges) e.w = 2.5 + 2 * rand()
  const deckKind = () => weighted(DECK_KINDS, st.decks, rand())
  for (const c of plan.cross) {
    c.kind = deckKind()
    c.dhw = c.kind === 'stone' ? 2 + rand() : c.kind === 'log' ? 1.4 : c.kind === 'rope' ? 1.2 : 1.2 + 0.4 * rand()
    c.oe.w = Math.max(c.oe.w, c.dhw + 1.5)
  }

  // Each corridor's centreline, every 3 m: a path bends under noise, then is pushed off other corridors and nodes so walkable space spreads evenly, straight only near its deck (09-terrain-v5.md "Two sheets", meander). A path that closes on another corridor or node more than 3 m nearer than it stood straight, and inside their clearance, eases back toward straight.
  const lines = []
  const addLine = (A, B, w, s, ends, e) => {
    const L = Math.hypot(B[0] - A[0], B[1] - A[1]), K = Math.max(1, Math.round(L / 3)), nx = -(B[1] - A[1]) / L, nz = (B[0] - A[0]) / L
    let sX = Infinity, q = 0
    if (e?.cross) { const c = e.cross; sX = ((c.X[0] - A[0]) * (B[0] - A[0]) + (c.X[1] - A[1]) * (B[1] - A[1])) / L; q = (Math.max(c.oe.w, c.ue.w) + 2) / c.sin + 6 }
    const amp = e ? Math.min(0.15 * L, 5) * (0.7 + 0.6 * rand()) : 0, f = Math.max(1, (L / 14) * (0.7 + 0.6 * rand())), ph = 2 * Math.PI * rand(), base = [], pin = []
    for (let t = 0; t <= K; t++) {
      base.push([A[0] + ((B[0] - A[0]) * t) / K, A[1] + ((B[1] - A[1]) * t) / K])
      pin.push(e ? Math.sin((Math.PI * t) / K) * smoothstep(q, q + 12, Math.abs((t / K) * L - sX)) : 0)
    }
    const pts = base.map(([x, z], t) => { const o = pin[t] * (amp * Math.sin((Math.PI * f * t) / K + ph) + 1.5 * wobble.simplex2((ox + x) / 9 + 61, (oz + z) / 9 - 13)); return [x + nx * o, z + nz * o] })
    lines.push({ base, pts, pin, w, s, ends, e, under: e?.under, room: ends.some((v) => v >= 0 && isExit(v)) ? 1 : s ? TERRA.clear + 5 : TERRA.inner - 4 })
    if (e) e.line = lines.at(-1)
  }
  for (const e of plan.edges) addLine(P[e.a], P[e.b], e.w, e.sheet, [e.a, e.b], e)
  for (const [v, d] of nodes.entries()) if (d.kind === 'exit') addLine(d.at, d.door.at, 4.5, 0, [v, -1])
  for (const h of plan.hops) addLine(P[h.a], h.M, 2.5, 1, [h.a, -1]), addLine(h.M, P[h.b], 2.5, 0, [-1, h.b])
  const roomFor = (ln, p, from) => { const k = pix(...p); return label[k] === id && (near[k] >= ln.room || near[k] >= near[pix(...from)]) }
  for (const ln of lines) ln.pts = ln.pts.map((p, t) => (roomFor(ln, p, ln.base[t]) ? p : ln.base[t]))
  const R = 0.45 * d0, bend = lines.map((ln) => ln.pts.map((p) => [...p]))
  for (let it = 0; it < 30; it++) for (const ln of lines) {
    if (!ln.e) continue
    for (let t = 1; t < ln.pts.length - 1; t++) {
      const [x, z] = ln.pts[t]
      let fx = 0, fz = 0
      for (const o of lines) if (o !== ln) for (const [px, pz] of o.pts) { const dx = x - px, dz = z - pz, l = Math.hypot(dx, dz); if (l < R && l > 0) { fx += ((R - l) / R) * (dx / l); fz += ((R - l) / R) * (dz / l) } }
      for (const [v, d] of nodes.entries()) if (!ln.ends.includes(v)) { const dx = x - d.at[0], dz = z - d.at[1], l = Math.hypot(dx, dz); if (l < R + d.r && l > 0) { fx += (2 * (R + d.r - l) / R) * (dx / l); fz += (2 * (R + d.r - l) / R) * (dz / l) } }
      const m = Math.hypot(fx, fz), st2 = (ln.pin[t] * Math.min(0.6, 0.3 * m)) / (m || 1)
      const B = bend[lines.indexOf(ln)], sm = (a) => 0.15 * ((ln.pts[t - 1][a] - B[t - 1][a] + ln.pts[t + 1][a] - B[t + 1][a]) / 2 - (ln.pts[t][a] - B[t][a]))
      const p = [x + fx * st2 + sm(0), z + fz * st2 + sm(1)]
      if (roomFor(ln, p, ln.pts[t])) ln.pts[t] = p
    }
  }
  const gapOf = (ln, o, use) => {
    let g = Infinity
    const shared = ln.ends.filter((v) => v >= 0 && o.ends.includes(v)), keep = (p) => shared.every((v) => Math.hypot(p[0] - P[v][0], p[1] - P[v][1]) > nodes[v].r + Math.max(ln.w, o.w) + 3)
    for (const p of use(ln)) if (keep(p)) for (const q of use(o)) if (keep(q)) g = Math.min(g, Math.hypot(p[0] - q[0], p[1] - q[1]))
    return g
  }
  const nodeGap = (ln, v, use) => Math.min(...use(ln).map((p) => Math.hypot(p[0] - P[v][0], p[1] - P[v][1])))
  const bent = lines.map((ln) => ln.pts)
  for (let pass = 0; pass < 6; pass++) {
    const bad = new Set()
    for (const [x, ln] of lines.entries()) {
      for (const o of lines.slice(x + 1)) if ((ln.e || o.e) && !(ln.e?.cross && ln.e.cross === o.e?.cross) && gapOf(ln, o, (l) => l.pts) < Math.min(gapOf(ln, o, (l) => l.base) - 3, ln.w + o.w + 6)) { bad.add(ln); bad.add(o) }
      if (ln.e) for (const v of nodes.keys()) if (!ln.ends.includes(v) && nodeGap(ln, v, (l) => l.pts) < Math.min(nodeGap(ln, v, (l) => l.base) - 3, nodes[v].r + ln.w + 5)) bad.add(ln)
    }
    if (!bad.size) break
    const k = pass < 5 ? 0.5 ** (pass + 1) : 0
    for (const ln of bad) if (ln.e) ln.pts = bent[lines.indexOf(ln)].map((p, t) => [ln.base[t][0] + k * (p[0] - ln.base[t][0]), ln.base[t][1] + k * (p[1] - ln.base[t][1])])
  }

  // The drawing as corridors (a node is a disc, an edge its bent centreline): a pixel's sheet is its nearest corridor's, except that a crossed low path keeps its whole width under the bridge. SD is a pixel's distance from a seam, where the regions nearest two corridors on the same sheet that do not touch meet (the high face already parts the sheets); walls stand only along seams, so floor fills the rest.
  const segs = [], G = lines.length + V, touch = Array.from({ length: G }, (_, g) => new Set([g]))
  lines.forEach((ln, g) => {
    for (let t = 0; t + 1 < ln.pts.length; t++) segs.push({ A: ln.pts[t], B: ln.pts[t + 1], w: ln.w, s: ln.s, under: ln.under, g })
    for (const v of ln.ends) if (v >= 0) { touch[g].add(lines.length + v); touch[lines.length + v].add(g) }
    if (ln.ends[1] === -1 && lines[g + 1]?.ends[0] === -1) { touch[g].add(g + 1); touch[g + 1].add(g) }
  })
  for (const [v, d] of nodes.entries()) segs.push({ A: d.at, B: d.at, w: d.r, s: d.sheet, g: lines.length + v })
  const sheetOf = [...lines.map((ln) => ln.s), ...nodes.map((d) => d.sheet)]
  const quiet = [...plan.cross.map((c) => [...c.X, (Math.max(c.oe.w, c.ue.w) + 2) / c.sin]), ...plan.hops.map((h) => [...h.M, 5])]
  const dm = new Float32Array(N).fill(-99), Eh = new Float32Array(N).fill(-99), HS = new Float32Array(N).fill(Hs), sig2 = (0.7 * d0) ** 2, RH = new Float32Array(N), TL = new Float32Array(N), S = new Uint8Array(N), NG = new Int16Array(N).fill(-1), gmin = new Float64Array(G)
  // HS blends the glades' lifts, then is lowered until it climbs at most TERRA.lift per metre, so a ramp between glades never tips the high floor past a walkable step.
  if (hiV.length) for (let k = 0; k < N; k++) if (label[k] === id) { const i = k % n, j = (k / n) | 0, d2 = hiV.map((v) => (i - P[v][0]) ** 2 + (j - P[v][1]) ** 2), d2m = Math.min(...d2); let ws = 0, wl = 0; hiV.forEach((v, q) => { const w = Math.exp(-(d2[q] - d2m) / sig2); ws += w; wl += w * nodes[v].lift }); HS[k] = Hs + wl / ws }
  for (let changed = true; changed; ) { changed = false; for (const d of [1, -1]) for (let t = 0; t < N; t++) { const k = d > 0 ? t : N - 1 - t; if (label[k] !== id) continue; for (const q of [(d > 0 ? k % n > 0 : k % n < n - 1) ? k - d : -1, k - d * n]) if (q >= 0 && q < N && label[q] === id && HS[q] + TERRA.lift + 1e-3 < HS[k]) { HS[k] = HS[q] + TERRA.lift; changed = true } } }
  for (let k = 0; k < N; k++) {
    if (label[k] !== id) continue
    const i = k % n, j = (k / n) | 0, gx = ox + i, gz = oz + j
    let lo = Infinity, hi = Infinity, un = Infinity
    gmin.fill(Infinity)
    for (const el of segs) {
      const d = segD(i, j, el.A, el.B) - el.w
      if (d < gmin[el.g]) gmin[el.g] = d
      if (el.s) hi = Math.min(hi, d)
      else { lo = Math.min(lo, d); if (el.under) un = Math.min(un, d) }
    }
    let g1 = 0
    for (let g = 1; g < G; g++) if (gmin[g] < gmin[g1]) g1 = g
    NG[k] = g1
    let calm = 1
    for (const [x, z, r] of quiet) calm = Math.min(calm, smoothstep(r, r + 8, Math.hypot(i - x, j - z)))
    dm[k] = Math.min(lo, hi) + 1.5 * calm * wobble.simplex2(gx / 13 + 17, gz / 13 - 9)
    Eh[k] = Math.min((lo - hi) / 2 + 0.8 * calm * wobble.simplex2(gx / 17 - 4, gz / 17 + 23), un, near[k] - TERRA.clear - 2.5)
    RH[k] = calm
    TL[k] = calm * Math.min(0.45 * TERRA.lean * smoothstep(-0.35, 0, wobble.simplex2(gx / 23 - 31, gz / 23 + 7)), Math.max(0, Math.min(lo, hi) - 1.5) / (HS[k] / 2))
    S[k] = Eh[k] > 0 ? 1 : 0
    Hr[k] = G0[k] + HS[k]; Er[k] = Eh[k]
  }
  const seam = new Uint8Array(N)
  for (let k = n; k < N - n; k++) if (label[k] === id) for (const q of [k + 1, k + n]) if (label[q] === id && !touch[NG[k]].has(NG[q]) && sheetOf[NG[k]] === sheetOf[NG[q]]) seam[k] = seam[q] = 1
  const SD = Float32Array.from(dist2(seam, n), Math.sqrt)
  // TL is a lean in metres of Er per metre of height; Er climbs slower than 1 m/m where the corridors meet at an angle, and there the same TL would lean further.
  for (let k = n; k < N - n; k++) if (TL[k] > 0) TL[k] *= Math.min(1, Math.hypot(Eh[k + 1] - Eh[k - 1], Eh[k + n] - Eh[k - n]) / 2)
  // Between corridors lie faces; TERRA.walled of them get a rock or thicket wall along their seam, clear of corridors and of the high sheet's face (further below it, where it overhangs), each wall running on through the border band as thicket. A thicket wall is about two bushes thick, now and then three.
  const fc = new Int32Array(N).fill(-1), faces = [], inFace = (k) => label[k] === id && near[k] >= TERRA.clear && dm[k] >= 0
  for (let k0 = 0; k0 < N; k0++) {
    if (!inFace(k0) || fc[k0] >= 0) continue
    const st2 = [k0]
    let px = 0
    fc[k0] = faces.length
    while (st2.length) {
      const k = st2.pop(), x = k % n
      px++
      for (const o of [x < n - 1 ? 1 : 0, x > 0 ? -1 : 0, n, -n]) { const q = k + o; if (o && q >= 0 && q < N && fc[q] < 0 && inFace(q)) { fc[q] = faces.length; st2.push(q) } }
    }
    faces.push({ px, wall: null })
  }
  const real = faces.filter((f) => f.px >= 40)
  shuffle(real, rand).forEach((f, q) => { f.wall = q < Math.round((1 - TERRA.walled) * real.length) ? null : rand() < 0.7 * st.thicket ? 'thicket' : 'rock' })
  const band = new Int32Array(N).fill(-1), queue = []
  for (let k = 0; k < N; k++) if (fc[k] >= 0 && faces[fc[k]].wall) { band[k] = fc[k]; queue.push(k) }
  for (let h = 0; h < queue.length; h++) {
    const k = queue[h], x = k % n
    for (const o of [x < n - 1 ? 1 : 0, x > 0 ? -1 : 0, n, -n]) { const q = k + o; if (o && q >= 0 && q < N && band[q] < 0 && label[q] === id && near[q] < TERRA.clear && dm[q] >= 0) { band[q] = band[k]; queue.push(q) } }
  }
  for (let k = 0; k < N; k++) {
    const f = band[k] >= 0 ? faces[band[k]] : null
    if (!f) continue
    const gx = ox + (k % n), gz = oz + ((k / n) | 0), wb = 0.5 + 0.5 * wobble.simplex2(gx / 9, gz / 9 + 50), wn = 0.5 + 0.5 * wobble.simplex2(gx / 7 + 3, gz / 7 - 8)
    const half = f.wall === 'rock' && fc[k] >= 0 ? 2.2 + 2 * wn : 1.2 + wn + 2.4 * Math.max(0, wobble.simplex2(gx / 11 - 40, gz / 11 + 2) - 0.6)
    const wd = Math.min(half - SD[k], dm[k] - 1.5, Math.abs(Eh[k]) - (S[k] ? 0 : 3.6 + TL[k] * HS[k] / 2) - 2.5)
    if (fc[k] >= 0 && f.wall === 'rock') obs(k, Math.min(wd, near[k] - TERRA.clear), G0[k] + HS[k] + 4 + 5 * wb, G0[k] + S[k] * HS[k], 1.2)
    else if (wd > 0 && E[k] > 0 && Ow[k] < -1) pre[k] = KIND.THICKET
  }

  // Decks: a log (a 1.4 m trunk planed flat on top), planks, a rope bridge sagging 0.8 m, or a stone arch thickening into the high ground, each laid along its high path across the low one and meeting the high ground 1.5 m past each rim. A slab must stay over 1 m thick plus its steepest rise per metre, or it falls between lattice levels, vanishing from the mesh or splitting where it climbs.
  const decks = [], deckY = new Float32Array(N).fill(NaN), deckOf = new Int8Array(N).fill(-1), top = (x, z) => sample(G0, x, z) + sample(HS, x, z)
  for (const c of plan.cross) {
    const [u, v] = c.over, l = len(u, v), t = [(P[v][0] - P[u][0]) / l, (P[v][1] - P[u][1]) / l], half = c.ue.w / c.sin, at = (s) => [c.X[0] + t[0] * s, c.X[1] + t[1] * s]
    const P0 = at(-half - 1.5), P1 = at(half + 1.5), R0 = at(-half), R1 = at(half), dl = 2 * half + 3
    const tilt = [R0, R1].reduce((a, [x, z]) => a + (sample(G0, x + t[1], z - t[0]) - sample(G0, x - t[1], z + t[0])) / 4, 0)
    c.deck = { kind: c.kind, P0, P1, y0: top(...R0), y1: top(...R1), e0: top(...P0), e1: top(...P1), tilt, hw: c.dhw, len: dl, rim: 1.5 / dl }
    decks.push(c.deck)
  }
  const frame = (dk, x, z) => {
    const dx = (dk.P1[0] - dk.P0[0]) / dk.len, dz = (dk.P1[1] - dk.P0[1]) / dk.len, rx = x - dk.P0[0], rz = z - dk.P0[1], u = (rx * dx + rz * dz) / dk.len
    const e = rx * dz - rz * dx
    const w = clamp((u - dk.rim) / (1 - 2 * dk.rim), 0, 1)
    const ends = u < dk.rim ? (dk.e0 - dk.y0) * (1 - Math.max(u, 0) / dk.rim) : u > 1 - dk.rim ? (dk.e1 - dk.y1) * (1 - (1 - Math.min(u, 1)) / dk.rim) : 0
    return { u, e, y: dk.y0 + (dk.y1 - dk.y0) * w + ends + dk.tilt * e - (dk.kind === 'rope' ? 0.8 * Math.sin(Math.PI * w) : 0) }
  }
  const deckPoint = (dk, u) => { const f = frame(dk, dk.P0[0] + (dk.P1[0] - dk.P0[0]) * u, dk.P0[1] + (dk.P1[1] - dk.P0[1]) * u); return [dk.P0[0] + (dk.P1[0] - dk.P0[0]) * u, dk.P0[1] + (dk.P1[1] - dk.P0[1]) * u, f.y] }
  for (const dk of decks) { dk.rise = 0; for (let s = 0; s < dk.len; s++) dk.rise = Math.max(dk.rise, Math.abs(deckPoint(dk, Math.min(1, (s + 1) / dk.len))[2] - deckPoint(dk, s / dk.len)[2])) }
  const deckV = (dk, x, y, z) => {
    const f = frame(dk, x, z), ends = Math.min(f.u, 1 - f.u) * dk.len + 0.3
    if (dk.kind === 'log') return Math.min(1.4 - Math.hypot(f.e, y - (f.y - 0.5)), f.y - y, ends)
    if (dk.kind === 'stone') { const q = f.u * 2 - 1; return Math.min(dk.hw - Math.abs(f.e), f.y - y, y - (f.y - 1.6 - 4 * q * q), ((1.04 - Math.abs(q)) * dk.len) / 2) }
    return Math.min(dk.hw - Math.abs(f.e), f.y - y, y - (f.y - 1.1 - dk.rise), ends)
  }
  for (const [d, dk] of decks.entries()) {
    const R = dk.len / 2 + dk.hw + 3, mx = (dk.P0[0] + dk.P1[0]) / 2, mz = (dk.P0[1] + dk.P1[1]) / 2
    for (let j = Math.max(0, Math.floor(mz - R)); j <= Math.min(n - 1, mz + R); j++) for (let i = Math.max(0, Math.floor(mx - R)); i <= Math.min(n - 1, mx + R); i++) {
      const f = frame(dk, i, j)
      if (f.u >= 0 && f.u <= 1 && Math.abs(f.e) < (dk.kind === 'log' ? 1.2 : dk.hw)) { deckY[j * n + i] = f.y; deckOf[j * n + i] = d }
    }
  }

  // The rock field: >= 0 is rock. fillGrid samples the same columns at the lattice, so the lattice and at() agree exactly.
  const ARR = [Lo, Hi, E, Ow, Ot, Ob, Oc, phi, rug, G0, Hr, Er, RH, TL], c = new Float64Array(ARR.length)
  const colV = (y) => {
    const fr = c[8] > 0 ? Math.min(c[8], 1) * clamp(c[1] - c[0] - 3.3, 0, 1) : 0
    // The high face leans back by TL, sheer for 2.5 m at its foot (the lattice would cut a slope's toe into a forbidden step), its rugged lean fading as it does below the lip, so it stays steeper than 70 degrees: a slide to verify, never a step. Both leans hold sheer within a metre past `death` of its top: the 1 m lattice lifts a leaning band's first column up to that far below the top, into a forbidden drop or a trap.
    const hv = Math.min(c[10] - y, c[11] - c[13] * (clamp(y - c[9], 2.5, c[10] - c[9] - MOVE.death - 1) - (c[10] - c[9]) / 2) + (c[12] > 0 && c[11] > -3 ? c[12] * (y > c[10] - MOVE.death - 1 ? 1 : 1 - c[13] / (0.45 * TERRA.lean)) * off(c[9], c[10], c[7], y, 2.4, c[10] - MOVE.death - 1, 0.5, 2.5) : 0))
    const vf = Math.max(c[0] - y, Math.min(Math.max(c[9] - y, hv), c[2] + (fr > 0 ? fr * off(c[0], c[1], c[7], y, 2.4, c[1] - MOVE.death, 0.35, 2.5 * clamp(2 - c[8], 0, 1)) : 0)))
    const vo = Math.min(c[4] - y, c[3] + (c[3] > -8 ? off(c[5], c[4], c[7], y, c[6], Infinity, 0.5, 2.5) : 0))
    return Math.max(vf, vo)
  }
  const extra = (v, x, y, z) => { for (const dk of decks) v = Math.max(v, deckV(dk, x, y, z)); return v }
  function at(x, y, z) {
    const fx = clamp(x, 0, n - 1.001), fz = clamp(z, 0, n - 1.001), i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * n + i
    for (let a = 0; a < ARR.length; a++) { const A = ARR[a]; c[a] = (A[k] * (1 - tx) + A[k + 1] * tx) * (1 - tz) + (A[k + n] * (1 - tx) + A[k + n + 1] * tx) * tz }
    return extra(colV(y), x, y, z)
  }
  let yLo = Infinity, yHi = -Infinity
  for (let k = 0; k < N; k++) { yLo = Math.min(yLo, Lo[k], Hi[k]); yHi = Math.max(yHi, Hi[k], Hr[k], Ow[k] > -3 ? Ot[k] + 3 : -Infinity) }
  for (const dk of decks) yHi = Math.max(yHi, dk.y0, dk.y1)
  const yMin = Math.floor(yLo) - 3, yMax = Math.ceil(yHi) + 8, ny = yMax - yMin + 1
  const grid = new Float32Array(N * ny)
  for (let k = 0; k < N; k++) {
    const i = k % n, j = (k / n) | 0, b = k * ny
    for (let a = 0; a < ARR.length; a++) c[a] = ARR[a][k]
    const more = decks.some((dk) => { const f = frame(dk, i, j); return f.u > -0.1 && f.u < 1.1 && Math.abs(f.e) < dk.hw + 2 })
    for (let y = 0; y < ny; y++) { const v = colV(yMin + y); grid[b + y] = more ? extra(v, i, yMin + y, j) : v }
  }
  dropCrumbs(grid, n, ny)

  // What the body walks: the spans verify sees, flooded by its rules (ladders and ropes included) from the first exit; floor is the room's walked ground, D the signed distance to walked ground anywhere on the patch.
  const kind = pre, F = new Float32Array(N), D = new Float32Array(N)
  const field = { lab: null, n, N, ny, yMin, yMax, D, F, kind, trail: null, rav: null, deckY, decks, links: null, cave: null, waterY: 0, byId: null, at, fillGrid: () => grid, inCave: () => false, deckPoint, route: null, lookAt: null }
  const sp = spans(field, grid), SN = sp.top.length, col = new Int32Array(SN)
  for (let k = 0; k < N; k++) for (let q = sp.start[k]; q < sp.start[k + 1]; q++) col[q] = k
  const spanAt = (x, z, y, why) => {
    const k = pix(x, z)
    let b = -1
    for (let q = sp.start[k]; q < sp.start[k + 1]; q++) if (Math.abs(sp.top[q] - y) < 1 && (b < 0 || Math.abs(sp.top[q] - y) < Math.abs(sp.top[b] - y))) b = q
    if (b < 0) throw new Error(`room ${id}: no standable ground at ${why} (${Math.round(x)}, ${Math.round(z)})`)
    return b
  }
  const hopTo = new Map(), hopBack = new Map(), add = (m, a, b) => { if (!m.has(a)) m.set(a, []); m.get(a).push(b) }
  for (const h of plan.hops) {
    const g = h.gap, hs = spanAt(g.x - 3 * g.nx, g.z - 3 * g.nz, top(g.x - 3 * g.nx, g.z - 3 * g.nz), `the top of a ${h.kind}`), ls = spanAt(g.x + 3 * g.nx, g.z + 3 * g.nz, sample(G0, g.x + 3 * g.nx, g.z + 3 * g.nz), `the foot of a ${h.kind}`)
    add(hopTo, hs, ls); add(hopBack, ls, hs)
    if (h.kind === 'ladder') { add(hopTo, ls, hs); add(hopBack, hs, ls) }
  }
  const NB = [1, -1, n, -n]
  const flood = (from, back) => {
    const seen = new Uint8Array(SN), queue = [from]
    seen[from] = 1
    while (queue.length) {
      const q0 = queue.pop(), k = col[q0], h = sp.top[q0], cl = sp.ceil[q0], x = k % n
      for (const o of NB) {
        const q = k + o
        if (q < 0 || q >= N || (o === 1 && x === n - 1) || (o === -1 && x === 0)) continue
        for (let t = sp.start[q]; t < sp.start[q + 1]; t++) {
          if (seen[t] || sp.slide[t]) continue
          const dh = back ? h - sp.top[t] : sp.top[t] - h
          if (dh > MOVE.body || dh < -MOVE.safe || Math.min(cl, sp.ceil[t]) - Math.max(h, sp.top[t]) < MOVE.head) continue
          seen[t] = 1; queue.push(t)
        }
      }
      for (const t of (back ? hopBack : hopTo).get(q0) ?? []) if (!seen[t]) { seen[t] = 1; queue.push(t) }
    }
    return seen
  }
  const start = spanAt(...nodes[0].at, G0[pix(...nodes[0].at)], `exit ${nodes[0].id}`), reached = flood(start, false), returns = flood(start, true)
  let traps = 0
  for (let q = 0; q < SN; q++) if (reached[q] && !returns[q]) traps++
  const walked = new Uint8Array(N)
  for (let k = 0; k < N; k++) {
    let lo = Infinity, hi = -Infinity, tp = -Infinity
    for (let q = sp.start[k]; q < sp.start[k + 1]; q++) { tp = Math.max(tp, sp.top[q]); if (reached[q]) { lo = Math.min(lo, sp.top[q]); hi = Math.max(hi, sp.top[q]) } }
    if (hi > -Infinity) walked[k] = 1
    const L = label[k]
    if (L < 0) { kind[k] = KIND.WATER; F[k] = 0 }
    else if (kind[k] === KIND.THICKET) F[k] = G0[k]
    else if (hi === -Infinity && cut[k]) { kind[k] = L === id ? KIND.RAVINE : KIND.BEYOND; F[k] = Hi[k] }
    else if (L !== id) { kind[k] = KIND.BEYOND; F[k] = hi > -Infinity ? hi : tp > -Infinity ? tp : Hi[k] }
    else if (hi > -Infinity) { kind[k] = KIND.FLOOR; F[k] = deckY[k] === deckY[k] ? lo : hi }
    else { kind[k] = KIND.WALL; F[k] = tp > -Infinity ? tp : Hi[k] }
  }
  const din = dist2(walked, n), dout = dist2(walked.map((v) => 1 - v), n)
  for (let k = 0; k < N; k++) D[k] = walked[k] ? 0.5 - Math.sqrt(dout[k]) : Math.sqrt(din[k]) - 0.5
  field.rav = filter(Float32Array.from(cut, (v) => (v ? 1 : NaN)), n, 4)

  // The room's floor in the pieces a body walks without a ladder or rope (8-neighbour, MOVE.step a metre, no cutting corners, a deck joining the ground at its ends): the sheets as built.
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], floor = (k) => kind[k] === KIND.FLOOR && label[k] === id
  const stepTo = (k, di, dj) => {
    const i = k % n + di, j = ((k / n) | 0) + dj, q = j * n + i
    return i < 0 || j < 0 || i >= n || j >= n || !floor(q) || Math.abs(F[q] - F[k]) > MOVE.step || (di && dj && (!floor(k + di) || !floor(k + dj * n))) ? -1 : q
  }
  const piece = new Int32Array(N).fill(-1), sizes = []
  for (let k0 = 0; k0 < N; k0++) {
    if (!floor(k0) || piece[k0] >= 0) continue
    const stack = [k0]
    let cnt = 0
    piece[k0] = sizes.length
    while (stack.length) { const k = stack.pop(); cnt++; for (const [di, dj] of DIRS) { const q = stepTo(k, di, dj); if (q >= 0 && piece[q] < 0) { piece[q] = sizes.length; stack.push(q) } } }
    sizes.push(cnt)
  }
  const root = sizes.map((_, p) => p), up = (p) => (root[p] === p ? p : (root[p] = up(root[p])))
  for (const dk of decks) {
    const a = piece[pix(...dk.P0)], b = piece[pix(...dk.P1)]
    if (a >= 0 && b >= 0) root[up(a)] = up(b)
  }
  const pieces = sizes.map(() => 0)
  sizes.forEach((s, p) => { pieces[up(p)] += s })

  for (const d of nodes) {
    const k = pix(...d.at)
    d.y = F[k]
    if (kind[k] !== KIND.FLOOR || Math.abs(F[k] - G0[k] - d.sheet * HS[k]) > 1) throw new Error(`room ${id}: node at ${d.at} is not on its ${d.sheet ? 'high' : 'low'} sheet`)
  }
  const glade = nodes.filter((d) => d.kind === 'glade')
  pick(glade.filter((d) => d.sheet)).kind = 'feature'
  pick(glade.filter((d) => d.kind === 'glade')).kind = 'lair'
  nodes.forEach((d, r) => { if (d.kind !== 'exit') d.id = `${d.kind[0]}${r}` })
  const edges = [], links = []
  const link = (a, b, kind, w, extra) => {
    const e = { a: nodes[a].id, b: nodes[b].id, kind, w }
    edges.push(e)
    links.push({ e, i: edges.length - 1, a, b, gap: null, ...extra })
  }
  for (const e of plan.edges) link(e.a, e.b, e.cross && !e.under ? 'bridge' : 'path', +(2 * e.w).toFixed(1), { line: e.line, ...(e.cross && !e.under ? { deck: e.cross.deck } : {}) })
  for (const h of plan.hops) link(h.a, h.b, h.kind, 2, { gap: h.gap })
  const crossings = plan.cross.map((c) => ({ over: plan.edges.indexOf(c.oe), under: plan.edges.indexOf(c.ue), at: c.X }))

  const floorAt = (x, z) => F[pix(x, z)]
  function route(L) {
    const pts = [], way = L.line ? L.line.pts : [nodes[L.a].at, nodes[L.b].at]
    const leg = (p, q) => { const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; for (let t = 0; t < len; t++) { const x = p[0] + ((q[0] - p[0]) * t) / len, z = p[1] + ((q[1] - p[1]) * t) / len; pts.push([x, floorAt(x, z), z]) } }
    const walk = (W) => { for (let t = 0; t + 1 < W.length; t++) leg(W[t], W[t + 1]) }
    if (L.deck) {
      // The bent line runs straight through its deck, so it splits cleanly at the deck's ends.
      const dk = L.deck, A = way[0], near0 = Math.hypot(A[0] - dk.P0[0], A[1] - dk.P0[1]) < Math.hypot(A[0] - dk.P1[0], A[1] - dk.P1[1]), [Q0, Q1] = near0 ? [dk.P0, dk.P1] : [dk.P1, dk.P0]
      const ax = [Q1[0] - Q0[0], Q1[1] - Q0[1]], u = (p) => (p[0] - Q0[0]) * ax[0] + (p[1] - Q0[1]) * ax[1]
      walk([...way.filter((p) => u(p) < 0), Q0])
      for (let s = 0; s <= 50; s++) { const [x, z, y] = deckPoint(dk, near0 ? s / 50 : 1 - s / 50); pts.push([x, y, z]) }
      walk([Q1, ...way.filter((p) => u(p) > dk.len * dk.len)])
    } else walk(way)
    const end = way.at(-1)
    pts.push([end[0], floorAt(...end), end[1]])
    return pts
  }
  const onTrail = new Uint8Array(N)
  for (const L of links) for (const [x, , z] of route(L)) onTrail[pix(x, z)] = 1
  for (const d of nodes) {
    if (d.kind !== 'exit') continue
    const [dx, dz] = d.door.at, len = Math.hypot(dx - d.at[0], dz - d.at[1]) || 1
    for (let t = 0; t <= len + 4; t++) onTrail[pix(d.at[0] + ((dx - d.at[0]) * t) / len, d.at[1] + ((dz - d.at[1]) * t) / len)] = 1
  }
  const trail = Float32Array.from(dist2(onTrail, n), Math.sqrt)

  // Each pixel's look: its room's biome, blended half way to the nearest other room's at their shared line, so colour crosses a border without a seam; wood on wooden decks, water in rivers.
  const looks = new Float32Array(N * 15), parts = ['grass', 'rock', 'rock2', 'path', 'sky']
  for (let k = 0; k < N; k++) {
    let L = label[k], dL = Infinity
    if (L < 0) for (const l of ids) if (l >= 0 && dist.get(l)[k] < dL) { dL = dist.get(l)[k]; L = l }
    let M = -1, dM = Infinity
    for (const l of ids) if (l >= 0 && l !== L && dist.get(l)[k] < dM) { dM = dist.get(l)[k]; M = l }
    const a = styleOf(biomeOf(L)).look, b = M >= 0 ? styleOf(biomeOf(M)).look : a, w = M >= 0 ? 0.5 * (1 - smoothstep(0, 20, dM)) : 0
    parts.forEach((p, o) => { const pa = a[p] ?? a.rock, pb = b[p] ?? b.rock; for (let ch = 0; ch < 3; ch++) looks[k * 15 + o * 3 + ch] = pa[ch] + (pb[ch] - pa[ch]) * w })
  }
  const look = Object.fromEntries(parts.map((p) => [p, [0, 0, 0]]))
  field.lookAt = (k, y) => {
    parts.forEach((p, o) => { for (let ch = 0; ch < 3; ch++) look[p][ch] = looks[k * 15 + o * 3 + ch] })
    const dk = deckOf[k] >= 0 ? decks[deckOf[k]] : null, paint = (rgb) => { for (const p of ['grass', 'rock', 'rock2']) for (let ch = 0; ch < 3; ch++) look[p][ch] = rgb[ch] }
    if (dk && dk.kind !== 'stone' && y <= deckY[k] + 0.2 && y >= deckY[k] - 1.6) paint(WOOD)
    else if (cut[k] === 2 && y < Lo[k] + 1.2) paint(WATER)
    return look
  }

  const lab = {
    seed: room.seed, size, biome: room.biome, hills: st.hills, bound: { label }, nodes, edges, strokes: [], cave: null,
    room: { id, scale: s, origin: [ox, oz], lost, relief: Math.max(...nodes.map((d) => d.y)) - Math.min(...nodes.map((d) => d.y)) },
  }
  Object.assign(field, { lab, trail, links, route, byId: new Map(nodes.map((d) => [d.id, d])), terra: { label, doors, borders: [...used], Hs, crossings, faces: { count: real.length, walled: real.filter((f) => f.wall).length }, traps, near, pieces, G0 } })
  return { lab, field, dropped: [] }
}

// Separable square max over radius r, ignoring NaN; NaN where the window holds none.
function filter(src, n, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length)
  const pass = (from, to, step, across) => {
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      let m = NaN
      for (let d = Math.max(0, b - r); d <= Math.min(n - 1, b + r); d++) { const v = from[a * across + d * step]; if (v === v && (m !== m || v > m)) m = v }
      to[a * across + b * step] = m
    }
  }
  pass(src, tmp, 1, n)
  pass(tmp, out, n, 1)
  return out
}

// Solid clusters of up to 16 cells the bottom layer cannot reach (6-connected) become air, so no crumb meshes floating.
function dropCrumbs(grid, n, ny) {
  const N = n * n, seen = new Uint8Array(grid.length), stack = []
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

// Distance from (x, z) to segment a-b (a point when a is b).
function segD(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz, t = L2 ? clamp(((x - a[0]) * dx + (z - a[1]) * dz) / L2, 0, 1) : 0
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz)
}
// Where segments a-b and c-d cross strictly inside both: the point and the sine of their angle; null if they do not.
function cross(a, b, c, d) {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1], den = rx * sz - rz * sx
  if (Math.abs(den) < 1e-9) return null
  const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / den, u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / den
  return t > 0 && t < 1 && u > 0 && u < 1 ? { p: [a[0] + t * rx, a[1] + t * rz], sin: den / Math.hypot(rx, rz) / Math.hypot(sx, sz) } : null
}
function shuffle(A, rand) {
  for (let i = A.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [A[i], A[j]] = [A[j], A[i]] }
  return A
}
// Bowyer-Watson: the triangles [i, j, k] of points P.
function delaunay(P) {
  const m = P.length, B = 1e5, V = [...P, [-B, -B], [B, -B], [0, B]]
  const circ = (a, b, c) => {
    const [ax, az] = V[a], [bx, bz] = V[b], [cx, cz] = V[c], d = 2 * (ax * (bz - cz) + bx * (cz - az) + cx * (az - bz)), a2 = ax * ax + az * az, b2 = bx * bx + bz * bz, c2 = cx * cx + cz * cz
    const ux = (a2 * (bz - cz) + b2 * (cz - az) + c2 * (az - bz)) / d, uz = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d
    return [a, b, c, ux, uz, (ax - ux) ** 2 + (az - uz) ** 2]
  }
  let T = [circ(m, m + 1, m + 2)]
  for (let p = 0; p < m; p++) {
    const [x, z] = V[p], rim = new Map(), keep = []
    for (const t of T) {
      if ((x - t[3]) ** 2 + (z - t[4]) ** 2 >= t[5]) { keep.push(t); continue }
      for (const [a, b] of [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]]) { const key = Math.min(a, b) * (m + 3) + Math.max(a, b); rim.set(key, rim.has(key) ? null : [a, b]) }
    }
    T = keep
    for (const e of rim.values()) if (e) T.push(circ(e[0], e[1], p))
  }
  return T.filter((t) => t[0] < m && t[1] < m && t[2] < m)
}
