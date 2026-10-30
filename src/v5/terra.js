// A v5 room on the island's one continuous ground (design/pocket/09-terrain-v5.md "Continuous ground"). The base ground and every border between two rooms come from island coordinates alone, so neighbouring patches agree at their seam; each room adds its own ledges, trenches crossed by decks, and tors well inside its cell. Returns sculpt()'s shape, so mesh, verify, scatter and the island read it alike. Three-free.
import { mulberry32, smoothstep } from '../sim/mathx.js'
import { Noise } from '../sim/noise.js'
import { hash32 } from '../sim/score.js'
import { KIND, MOVE, dist2 } from './sculpt.js'
import { ROOM5, islandLabel } from './room-lab.js'
import { styleOf } from './style.js'
import { spans } from './verify.js'

export const TERRA = {
  grade: 0.2, // the base ground's steepest slope: the macro height's lower envelope at this grade
  shore: 1.5, seaFloor: -7, // land stands at least this far above the sea
  door: 7, // half-width of a door's opening through its border
  clear: 10, // features and tors keep this far from every border and shore
  spacing: 44, // glades go farthest-first until the next would sit under this from every node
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
// The macro height at the island's scale, lowered until no texel stands more than TERRA.grade per metre above a neighbour: mountains keep their place and bulk, but every slope is walkable. Sampled in island metres.
function baseOf(macro) {
  if (bases.has(macro)) return bases.get(macro)
  const m = macro.n, s = ROOM5.scale, B = Float64Array.from(macro.height, (h) => Math.max(h * s * ROOM5.relief, -2))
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

  // Per pixel, combined as solids: the ground, raised to Hr where Er > 0 (a drop's plateau); less a cut from Hi down to Lo where E < 0 (its rugged offset when rug; rug 2 where the cut's floor is never walked, so its foot may lean back too); plus an obstacle up to Ot where Ow > 0, rising from Ob with its offset held to Oc. Raises and cuts are separate layers because the nearest cut decides a pixel's cut, which must not decide its ground.
  const Lo = Float32Array.from(G0), Hi = Float32Array.from(G0), E = new Float32Array(N).fill(99), rug = new Float32Array(N), Hr = Float32Array.from(G0), Er = new Float32Array(N).fill(-99)
  const Ow = new Float32Array(N).fill(-99), Ot = new Float32Array(N).fill(-99), Ob = new Float32Array(N), Oc = new Float32Array(N), phi = new Float32Array(N)
  const cut = new Uint8Array(N), pre = new Uint8Array(N), deckY = new Float32Array(N).fill(NaN), deckOf = new Int8Array(N).fill(-1)
  const face = (k, e, lo, hi, r) => { if (e < E[k]) { E[k] = e; Lo[k] = lo; Hi[k] = hi; rug[k] = r } }
  const raise = (k, e, hi) => { if (hi > Hr[k]) { Hr[k] = hi; Er[k] = e } }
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
      else if (as < 3.5 && dd > TERRA.door) pre[k] = KIND.THICKET
    }
  }

  // Features, each on own ground TERRA.clear from every border and shore and clear of the others: trenches (a gully ramping down from one end to a cliff just past its deck: walk over the deck, or along the floor under it), drops (a ledge walked off one way, its top reached round the back), and tors.
  const occ = new Uint8Array(N), features = [], decks = []
  let relax = 0, clear = TERRA.clear, gap = 3
  const dirAt = (k) => {
    const i = k % n, j = (k / n) | 0, gx = G0[pix(i + 8, j)] - G0[pix(i - 8, j)], gz = G0[pix(i, j + 8)] - G0[pix(i, j - 8)]
    const a = (gx || gz ? Math.atan2(gz, gx) : rand() * 2 * Math.PI) + (rand() * 2 - 1) * (0.4 + 2.8 * relax)
    return [Math.cos(a), Math.sin(a)]
  }
  const spots = []
  for (let k = 0; k < N; k++) if (label[k] === id && near[k] >= TERRA.clear - 4) spots.push(k)
  const frameOf = (f) => {
    const mn = new Noise(hash32(room.seed, features.length, 0x3ea))
    f.mea = (t) => smoothstep(4, 20, Math.abs(t)) * (2.5 * mn.simplex2(t / 24, 0.5) + 0.7 * mn.simplex2(t / 9, 7.5))
    f.local = (x, z) => {
      const rx = x - f.c[0], rz = z - f.c[1], t = rx * f.u[0] + rz * f.u[1]
      return [t, rx * f.nv[0] + rz * f.nv[1] - f.mea(t)]
    }
    f.point = (t, e) => { const m = e + f.mea(t); return [f.c[0] + t * f.u[0] + m * f.nv[0], f.c[1] + t * f.u[1] + m * f.nv[1]] }
  }
  const place = (make, tries) => {
    for (let a = 0; a < tries; a++) {
      const k = spots[Math.floor(rand() * spots.length)], nv = dirAt(k), f = make(1 - ((0.5 + 0.3 * relax) * a) / tries)
      if (near[k] < clear + 5) continue
      Object.assign(f, { c: [k % n, (k / n) | 0], nv, u: [-nv[1], nv[0]] })
      frameOf(f)
      const pts = []
      let ok = true
      for (let t = f.t0; t <= f.tMax && ok; t += 2) for (let e = f.e0; e <= f.e1 && ok; e += 2) {
        const [x, z] = f.point(t, e), q = Math.round(z) * n + Math.round(x)
        if (x < 0 || z < 0 || x > n - 1 || z > n - 1 || label[q] !== id || near[q] < clear || occ[q]) ok = false
        else pts.push([x, z])
      }
      if (!ok) continue
      for (const [x, z] of pts) for (let dz = -gap; dz <= gap; dz++) for (let dx = -gap; dx <= gap; dx++) occ[pix(x + dx, z + dz)] = 1
      features.push(f)
      return f
    }
    return null
  }
  const deckKind = () => weighted(DECK_KINDS, st.decks, rand())
  // Each try that fails shrinks the next one's length; ramps stay long enough that floor plus base stays under MOVE.step a metre.
  const trench = (q) => {
    const J = 6.5 + rand(), hw = 4.5 + 1.5 * rand(), kind = deckKind(), Lr = J * (2.8 + 1.2 * q)
    const dhw = kind === 'stone' ? 2 + rand() : kind === 'log' ? 1.4 : kind === 'rope' ? 1.2 : 1.2 + 0.4 * rand()
    return { type: 'trench', J, hw, Lr, flat: dhw + 3, tMax: dhw + 3 + Lr, t0: -dhw - 12, e0: -(hw + 5), e1: hw + 5, deck: kind, dhw }
  }
  const drop = (q) => { const Lh = (10 + 6 * rand()) * q, P = (6 + 6 * rand()) * Math.max(q, 0.7); return { type: 'drop', J: 2.5, Lh, Lt: 12, P, tMax: Lh + 12, t0: -Lh - 12, e0: -6, e1: P + 12 } }
  const count = (type) => features.filter((f) => f.type === type).length
  // A small or narrow room relaxes over its retries: down to 6 m from its borders, in any direction.
  for (let a = 0; a < 12 && (count('trench') < 2 || count('drop') < 2); a++) {
    occ.fill(0); features.length = 0; relax = a / 11; clear = TERRA.clear - 4 * relax; gap = relax > 0.5 ? 1 : 3
    for (const make of a % 2 ? [drop, trench, drop, trench, drop, trench] : [trench, drop, trench, drop, trench, drop]) place(make, 300)
  }
  if (count('trench') < 2 || count('drop') < 2) throw new Error(`room ${id}: only ${count('trench')} trenches and ${count('drop')} drops fit`)
  // Where a profile p(t) (1 in the middle, 0 at the ends) times J lies within (lo, hi): the t range its ribs cover.
  const span = (p, J, lo, hi, tMax) => {
    let t1 = tMax, t2 = tMax
    for (let t = 0; t <= tMax; t += 0.05) { if (J * p(t) < hi && t1 === tMax) t1 = t; if (J * p(t) < lo) { t2 = t; break } }
    return [t1, t2]
  }
  for (const f of features) {
    if (f.type === 'trench') {
      f.lat = (t) => { const a = Math.abs(t) - f.flat; return a <= 0 ? 1 : 1 - smoothstep(0, f.Lr, a) }
      f.ribs = span(f.lat, f.J, 0.3, 5.8, f.tMax)
      const r = f.hw + 1.5, P0 = f.point(0, -r), P1 = f.point(0, r)
      f.deckAt = decks.length
      // A deck meets the ground at each rim and at each end of its 1.5 m overlap, tilted across its width with the ground there, so its corners meet the rim.
      const R0 = f.point(0, -f.hw), R1 = f.point(0, f.hw), len = Math.hypot(P1[0] - P0[0], P1[1] - P0[1]), px = (P1[1] - P0[1]) / len, pz = -(P1[0] - P0[0]) / len
      const tilt = [R0, R1].reduce((a, [x, z]) => a + (sample(G0, x + px, z + pz) - sample(G0, x - px, z - pz)) / 4, 0)
      decks.push({ kind: f.deck, P0, P1, y0: sample(G0, ...R0), y1: sample(G0, ...R1), e0: sample(G0, ...P0), e1: sample(G0, ...P1), tilt, hw: f.dhw, len, rim: 1.5 / len })
    } else {
      f.lat = (t) => (Math.abs(t) <= f.Lh ? 1 : 1 - smoothstep(0, f.Lt, Math.abs(t) - f.Lh))
      f.ribs = span(f.lat, f.J, 0.3, 2.25, f.tMax)
    }
  }
  const tors = []
  for (let c = 0; c < Math.round(st.pillars.odds * 4); c++) {
    for (let a = 0; a < 300; a++) {
      const k = spots[Math.floor(rand() * spots.length)], i = k % n, j = (k / n) | 0, r = st.pillars.r[0] + rand() * (st.pillars.r[1] - st.pillars.r[0]), R = Math.ceil(r + 4)
      let ok = near[k] >= TERRA.clear + r
      for (let dz = -R; dz <= R && ok; dz += 2) for (let dx = -R; dx <= R && ok; dx += 2) { const q = pix(i + dx, j + dz); if (occ[q] || label[q] !== id) ok = false }
      if (!ok) continue
      for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) occ[pix(i + dx, j + dz)] = 1
      tors.push({ c: [i, j], r, top: G0[k] + st.pillars.h[0] + rand() * (st.pillars.h[1] - st.pillars.h[0]), noise: new Noise(hash32(room.seed, c, 0x707)) })
      break
    }
  }
  for (const f of features) {
    const R = Math.max(f.tMax, -f.t0) + Math.max(-f.e0, f.e1) + 8, [t1, t2] = f.ribs
    for (let j = Math.max(0, Math.floor(f.c[1] - R)); j <= Math.min(n - 1, f.c[1] + R); j++) for (let i = Math.max(0, Math.floor(f.c[0] - R)); i <= Math.min(n - 1, f.c[0] + R); i++) {
      const k = j * n + i, [t, e] = f.local(i, j), at = Math.abs(t), g = G0[k], wb = 0.5 + 0.5 * wobble.simplex2((ox + i) / 9, (oz + j) / 9 + 50), box = f.type === 'trench' ? Math.min(t - t1, t2 - t) : Math.min(at - t1, t2 - at)
      if (t < f.t0 - 2 || t > f.tMax + 2) continue
      if (f.type === 'trench') {
        if (Math.abs(e) > f.hw + 8.5) continue
        const depth = f.J * f.lat(t)
        face(k, Math.max(Math.abs(e) - f.hw, -f.dhw - 6 - t), g - depth, g, at > f.dhw + 3 ? 1 : 0)
        for (const side of [1, -1]) obs(k, Math.min(3 - Math.abs(side * e - f.hw - 1.5), box), g + 5.5 + 2.5 * wb, g, 1.2)
      } else {
        if (e < -2 || e > f.e1 + 2) continue
        const lat = f.lat(t), rb = e <= f.P ? 1 : 1 - smoothstep(0, 12, e - f.P)
        raise(k, e, g + f.J * lat * rb)
        obs(k, Math.min(3 - Math.abs(e - 1.5), box), g + f.J * lat + 5.5 + 2.5 * wb, g + f.J * lat, 1.2)
      }
    }
  }
  for (const tr of tors) {
    const R = Math.ceil(tr.r * 1.3 + 4)
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const i = tr.c[0] + dx, j = tr.c[1] + dz
      if (i < 0 || j < 0 || i >= n || j >= n) continue
      const a = Math.atan2(dz, dx), rr = tr.r * (1 + 0.22 * tr.noise.simplex2(Math.cos(a) * 1.5, Math.sin(a) * 1.5)), k = j * n + i
      obs(k, rr - Math.hypot(dx, dz), tr.top + 3 * tr.noise.simplex2(i / 4, j / 4), G0[k], Math.min(1.2, tr.r / 2))
    }
  }

  // Decks: a log (a 1.4 m trunk planed flat on top), planks, a rope bridge sagging 0.8 m, or a stone arch thickening into the trench walls. A slab under 1 m thick can fall between lattice levels and vanish from the mesh.
  const frame = (dk, x, z) => {
    const dx = (dk.P1[0] - dk.P0[0]) / dk.len, dz = (dk.P1[1] - dk.P0[1]) / dk.len, rx = x - dk.P0[0], rz = z - dk.P0[1], u = (rx * dx + rz * dz) / dk.len
    const e = rx * dz - rz * dx
    const w = clamp((u - dk.rim) / (1 - 2 * dk.rim), 0, 1)
    const ends = u < dk.rim ? (dk.e0 - dk.y0) * (1 - Math.max(u, 0) / dk.rim) : u > 1 - dk.rim ? (dk.e1 - dk.y1) * (1 - (1 - Math.min(u, 1)) / dk.rim) : 0
    return { u, e, y: dk.y0 + (dk.y1 - dk.y0) * w + ends + dk.tilt * e - (dk.kind === 'rope' ? 0.8 * Math.sin(Math.PI * w) : 0) }
  }
  const deckPoint = (dk, u) => { const f = frame(dk, dk.P0[0] + (dk.P1[0] - dk.P0[0]) * u, dk.P0[1] + (dk.P1[1] - dk.P0[1]) * u); return [dk.P0[0] + (dk.P1[0] - dk.P0[0]) * u, dk.P0[1] + (dk.P1[1] - dk.P0[1]) * u, f.y] }
  const deckV = (dk, x, y, z) => {
    const f = frame(dk, x, z), ends = Math.min(f.u, 1 - f.u) * dk.len + 0.3
    if (dk.kind === 'log') return Math.min(1.4 - Math.hypot(f.e, y - (f.y - 0.5)), f.y - y, ends)
    if (dk.kind === 'stone') { const q = f.u * 2 - 1; return Math.min(dk.hw - Math.abs(f.e), f.y - y, y - (f.y - 1.6 - 9 * q * q), ((1.04 - Math.abs(q)) * dk.len) / 2) }
    return Math.min(dk.hw - Math.abs(f.e), f.y - y, y - (f.y - 1.1), ends)
  }
  for (const [d, dk] of decks.entries()) {
    const R = dk.len / 2 + dk.hw + 3, mx = (dk.P0[0] + dk.P1[0]) / 2, mz = (dk.P0[1] + dk.P1[1]) / 2
    for (let j = Math.max(0, Math.floor(mz - R)); j <= Math.min(n - 1, mz + R); j++) for (let i = Math.max(0, Math.floor(mx - R)); i <= Math.min(n - 1, mx + R); i++) {
      const f = frame(dk, i, j)
      if (f.u >= 0 && f.u <= 1 && Math.abs(f.e) < (dk.kind === 'log' ? 1.2 : dk.hw)) { deckY[j * n + i] = f.y; deckOf[j * n + i] = d }
    }
  }

  // The rock field: >= 0 is rock. fillGrid samples the same columns at the lattice, so the lattice and at() agree exactly.
  const ARR = [Lo, Hi, E, Ow, Ot, Ob, Oc, phi, rug, G0, Hr, Er], c = new Float64Array(ARR.length)
  const colV = (y) => {
    const fr = c[8] > 0 ? Math.min(c[8], 1) * clamp(c[1] - c[0] - 3.3, 0, 1) : 0
    const vf = Math.max(c[0] - y, Math.min(Math.max(c[9] - y, Math.min(c[10] - y, c[11])), c[2] + (fr > 0 ? fr * off(c[0], c[1], c[7], y, 2.4, c[1] - MOVE.death, 0.35, 2.5 * clamp(2 - c[8], 0, 1)) : 0)))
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

  // What the body walks: the spans verify sees, flooded by its rules from the room's deepest open ground; floor is the room's walked ground, D the signed distance to walked ground anywhere on the patch.
  const kind = pre, F = new Float32Array(N), D = new Float32Array(N)
  const field = { lab: null, n, N, ny, yMin, yMax, D, F, kind, trail: null, rav: null, deckY, decks, links: null, cave: null, waterY: 0, byId: null, at, fillGrid: () => grid, inCave: () => false, deckPoint, route: null, lookAt: null }
  const sp = spans(field, grid), S = sp.top.length, col = new Int32Array(S)
  for (let k = 0; k < N; k++) for (let q = sp.start[k]; q < sp.start[k + 1]; q++) col[q] = k
  let start = -1, bestK = -1
  for (let k = 0; k < N; k++) if (label[k] === id && !occ[k] && kind[k] !== KIND.THICKET && sp.start[k + 1] > sp.start[k] && (bestK < 0 || near[k] > near[bestK])) bestK = k
  if (bestK < 0) throw new Error(`room ${id}: no open ground to start the walk from`)
  for (let q = sp.start[bestK]; q < sp.start[bestK + 1]; q++) if (start < 0 || Math.abs(sp.top[q] - G0[bestK]) < Math.abs(sp.top[start] - G0[bestK])) start = q
  const NB = [1, -1, n, -n]
  const flood = (from, back) => {
    const seen = new Uint8Array(S), queue = [from]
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
    }
    return seen
  }
  const reached = flood(start, false), returns = flood(start, true)
  let traps = 0
  for (let q = 0; q < S; q++) if (reached[q] && !returns[q]) traps++
  const walked = new Uint8Array(N)
  for (let k = 0; k < N; k++) {
    let lo = Infinity, hi = -Infinity, top = -Infinity
    for (let q = sp.start[k]; q < sp.start[k + 1]; q++) { top = Math.max(top, sp.top[q]); if (reached[q]) { lo = Math.min(lo, sp.top[q]); hi = Math.max(hi, sp.top[q]) } }
    if (hi > -Infinity) walked[k] = 1
    const L = label[k]
    if (L < 0) { kind[k] = KIND.WATER; F[k] = 0 }
    else if (kind[k] === KIND.THICKET) F[k] = G0[k]
    else if (hi === -Infinity && cut[k]) { kind[k] = L === id ? KIND.RAVINE : KIND.BEYOND; F[k] = Hi[k] }
    else if (L !== id) { kind[k] = KIND.BEYOND; F[k] = hi > -Infinity ? hi : top > -Infinity ? top : Hi[k] }
    else if (hi > -Infinity) { kind[k] = KIND.FLOOR; F[k] = deckY[k] === deckY[k] ? lo : hi }
    else { kind[k] = KIND.WALL; F[k] = top > -Infinity ? top : Hi[k] }
  }
  const din = dist2(walked, n), dout = dist2(walked.map((v) => 1 - v), n)
  for (let k = 0; k < N; k++) D[k] = walked[k] ? 0.5 - Math.sqrt(dout[k]) : Math.sqrt(din[k]) - 0.5
  field.rav = filter(Float32Array.from(cut, (v) => (v ? 1 : NaN)), n, 4)

  // The room's floor in the pieces a path walks (8-neighbour, MOVE.step a metre, no cutting corners); nodes go only on the largest, since a pocket squeezed between borders may be reached only through a neighbour.
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]], floor = (k) => kind[k] === KIND.FLOOR
  const stepTo = (k, di, dj) => {
    const i = k % n + di, j = ((k / n) | 0) + dj, q = j * n + i
    return i < 0 || j < 0 || i >= n || j >= n || !floor(q) || Math.abs(F[q] - F[k]) > MOVE.step || (di && dj && (!floor(k + di) || !floor(k + dj * n))) ? -1 : q
  }
  const piece = new Int32Array(N).fill(-1), pieces = []
  for (let k0 = 0; k0 < N; k0++) {
    if (!floor(k0) || piece[k0] >= 0) continue
    const stack = [k0]
    let c = 0
    piece[k0] = pieces.length
    while (stack.length) { const k = stack.pop(); c++; for (const [di, dj] of DIRS) { const q = stepTo(k, di, dj); if (q >= 0 && piece[q] < 0) { piece[q] = pieces.length; stack.push(q) } } }
    pieces.push(c)
  }
  const main = pieces.indexOf(Math.max(...pieces)), onMain = (k) => piece[k] === main

  // The walk graph: exits beside their doors, way nodes either side of each drop and crossing, glades farthest-first; paths on the cheapest walk between them (a spanning tree plus a loop or two), then each drop and deck.
  const nodes = [], floorAt = (x, z) => F[pix(x, z)]
  const onFloor = (x, z, why) => {
    let best = -1
    for (let r = 0; r <= 4 && best < 0; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
      const i = Math.round(x) + dx, j = Math.round(z) + dz
      if (i < 0 || j < 0 || i >= n || j >= n || !onMain(j * n + i)) continue
      if (best < 0 || Math.hypot(dx, dz) < Math.hypot((best % n) - Math.round(x), ((best / n) | 0) - Math.round(z))) best = j * n + i
    }
    if (best < 0) throw new Error(`room ${id}: ${why} at ${x.toFixed(0)}, ${z.toFixed(0)} is off the walked floor`)
    return [best % n, (best / n) | 0]
  }
  const node = (at, kind, more) => { nodes.push({ id: `${kind[0]}${nodes.length}`, at, y: F[at[1] * n + at[0]], kind, ...more }); return nodes.length - 1 }
  for (const [p, eid] of room.exits.entries()) {
    const e = graph.edges[eid], to = e.a === id ? e.b : e.a, door = doors.find((q) => q.e === eid), dt = dist.get(to)
    let best = -1
    if (door) for (let k = 0; k < N; k++) {
      if (!onMain(k) || D[k] > -1 || dt[k] < 7 || dt[k] > 9) continue
      const d = Math.hypot((k % n) - door.at[0], ((k / n) | 0) - door.at[1])
      if (d < 16 && (best < 0 || d < Math.hypot((best % n) - door.at[0], ((best / n) | 0) - door.at[1]))) best = k
    }
    if (best < 0) { lost.push(to); continue }
    nodes.push({ id: `x${p}`, at: [best % n, (best / n) | 0], y: F[best], kind: 'exit', to, via: e.kind, door: { at: door.at, y: +G0[door.at[1] * n + door.at[0]].toFixed(2), match: true } })
  }
  const special = []
  for (const f of features) {
    if (f.type === 'drop') special.push([node(onFloor(...f.point(0, 4), 'a drop top'), 'way'), node(onFloor(...f.point(0, -4), 'a drop foot'), 'way'), 'drop', 4])
    else {
      const r = f.hw + 4.6
      special.push([node(onFloor(...f.point(0, -r), 'a deck end'), 'way'), node(onFloor(...f.point(0, r), 'a deck end'), 'way'), 'bridge', 2 * f.dhw, decks[f.deckAt]])
      special.push([node(onFloor(...f.point(-f.dhw - 2.5, 0), 'a trench floor'), 'way'), node(onFloor(...f.point(f.dhw + 5, 0), 'a trench floor'), 'way'), 'path', 4])
    }
  }
  const cand = []
  for (let j = 0; j < n; j += 2) for (let i = 0; i < n; i += 2) { const k = j * n + i; if (onMain(k) && D[k] <= -4 && near[k] >= 14) cand.push(k) }
  const gapTo = cand.map((k) => Math.min(Infinity, ...nodes.map((d) => Math.hypot((k % n) - d.at[0], ((k / n) | 0) - d.at[1]))))
  for (;;) {
    let b = -1
    for (let q = 0; q < cand.length; q++) if (b < 0 || gapTo[q] > gapTo[b]) b = q
    if (b < 0 || gapTo[b] < TERRA.spacing) break
    const at = [cand[b] % n, (cand[b] / n) | 0]
    node(at, 'glade')
    cand.forEach((k, q) => { gapTo[q] = Math.min(gapTo[q], Math.hypot((k % n) - at[0], ((k / n) | 0) - at[1])) })
  }
  const glades = nodes.filter((d) => d.kind === 'glade')
  if (glades.length) glades.reduce((m, d) => (d.y > m.y ? d : m)).kind = 'feature'
  if (glades.length > 1) glades.filter((d) => d.kind === 'glade')[Math.floor(rand() * (glades.length - 1))].kind = 'lair'
  nodes.forEach((d, r) => { if (d.kind !== 'exit') d.id = `${d.kind[0]}${r}` })

  const walks = nodes.map((d) => {
    const src = d.at[1] * n + d.at[0], cost = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), heap = []
    cost[src] = 0; hpush(heap, 0, src)
    while (heap.length) {
      const [cst, k] = hpop(heap)
      if (cst > cost[k]) continue
      for (const [di, dj] of DIRS) {
        const q = stepTo(k, di, dj)
        if (q < 0) continue
        const nc = cst + Math.hypot(di, dj) * (1 + Math.max(0, 3 + D[q]))
        if (nc < cost[q]) { cost[q] = nc; prev[q] = k; hpush(heap, nc, q) }
      }
    }
    return { cost, prev }
  })
  const far = (a, b) => walks[a].cost[nodes[b].at[1] * n + nodes[b].at[0]]
  const trace = (a, b) => { const out = []; for (let k = nodes[b].at[1] * n + nodes[b].at[0]; k >= 0; k = walks[a].prev[k]) out.push(k); return out.reverse() }
  const edges = [], links = [], adj = nodes.map(() => [])
  const link = (a, b, kind, w, extra) => {
    const e = { a: nodes[a].id, b: nodes[b].id, kind, w }
    edges.push(e); adj[a].push(b); adj[b].push(a)
    links.push({ e, i: edges.length - 1, a, b, gap: null, ...extra })
  }
  const inTree = new Set([0])
  while (inTree.size < nodes.length) {
    let best = null
    for (const a of inTree) for (let b = 0; b < nodes.length; b++) if (!inTree.has(b) && (!best || far(a, b) < best[2])) best = [a, b, far(a, b)]
    if (!(best[2] < Infinity)) throw new Error(`room ${id}: ${nodes.filter((_, r) => !inTree.has(r)).map((d) => d.id).join(' ')} cut off from the walk`)
    inTree.add(best[1]); link(best[0], best[1], 'path', 4, { pts: trace(best[0], best[1]) })
  }
  const hops = (a, b) => { const seen = new Map([[a, 0]]), q = [a]; while (q.length) { const r = q.shift(); for (const m of adj[r]) if (!seen.has(m)) { seen.set(m, seen.get(r) + 1); q.push(m) } } return seen.get(b) }
  const loops = []
  for (let a = 0; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) if (far(a, b) < 140 && !adj[a].includes(b)) loops.push([a, b, far(a, b)])
  let added = 0
  for (const [a, b] of loops.sort((u, v) => u[2] - v[2])) { if (added >= 2) break; if (hops(a, b) >= 3) { link(a, b, 'path', 4, { pts: trace(a, b) }); added++ } }
  for (const [a, b, kind, w, deck] of special) {
    if (kind === 'path') { if (!adj[a].includes(b)) link(a, b, 'path', w, { pts: trace(a, b) }) }
    else link(a, b, kind, w, deck ? { deck } : {})
  }

  function route(L) {
    const A = nodes[L.a].at, B = nodes[L.b].at, pts = []
    const leg = (p, q) => { const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; for (let t = 0; t <= len; t++) { const x = p[0] + ((q[0] - p[0]) * t) / len, z = p[1] + ((q[1] - p[1]) * t) / len; pts.push([x, floorAt(x, z), z]) } }
    if (L.deck) { leg(A, L.deck.P0); for (let u = 0; u <= 1.0001; u += 0.02) { const [x, z, y] = deckPoint(L.deck, u); pts.push([x, y, z]) } leg(L.deck.P1, B) }
    else if (L.pts) return L.pts.map((k) => [k % n, F[k], (k / n) | 0])
    else leg(A, B)
    return pts
  }
  const onTrail = new Uint8Array(N)
  for (const L of links) if (L.e.kind !== 'drop') for (const [x, , z] of route(L)) onTrail[pix(x, z)] = 1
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
  Object.assign(field, { lab, trail, links, route, byId: new Map(nodes.map((d) => [d.id, d])), terra: { label, doors, borders: [...used], features, tors, traps, near, pieces, G0 } })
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
