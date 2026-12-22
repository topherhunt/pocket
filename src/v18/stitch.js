// Where neighbouring sectors, solved apart, meet (design/pocket/23-terrain-v17.md, The seams): one seam between them, run where their solves agree best, and every sector's margin laid over with its neighbours' own ground, so both build the same shape there. Three-free.
import { HALF } from '../v16/world.js'
import { distances, pieces } from './grid.js'
import { RES, WADE, OUT, ledges } from './relief.js'
import { zones, falls, reach } from './walk.js'
import { KNOTS } from './profiles.js'

export const CELL = 4 // metres a side the seams are drawn in
const REACH = 20 // how far (m) a seam may leave the sectors' plain border: slides keep further off it, and the margin runs twice as far
const STRIP = 41 // how far (m) into a sector a neighbour's margin can lie over it
const SAME = 0.25 // floors this near (m) are one
const BESIDE = 10 // how near (m) two crossings are one, each sector having laid its own
const COST = { m: 40, most: 20, built: 60 } // what a seam pays by the metre two floors disagree, up to `most`, and as metres for crossing anything built; 1 for each cell else
const W = Math.round((2 * HALF) / RES), N = Math.round((2 * HALF) / CELL), Q = CELL / RES // grid points and seam cells along the island, and points along one cell
const UP = 0.95, SAFE = 2.5, FALL = 4.15 // steps (m), as walk.js has them
const PLAY = 0.6 // how much lower (m) than its plan a drop may be drawn: ground a seam runs through may be fallen into from this much over FALL

const cellOf = (p) => Math.floor(Math.floor(p / W) / Q) * N + Math.floor((p % W) / Q)
const offset = (G) => Math.round((G.z0 + HALF) / RES) * W + Math.round((G.x0 + HALF) / RES)
/** The island's grid point of cell k of a solve, and back (-1 off its grid). */
const wide = (G, o, k) => o + Math.floor(k / G.w) * W + (k % G.w)
const local = (G, o, p) => { const i = (p % W) - (o % W), j = Math.floor(p / W) - Math.floor(o / W); return i < 0 || j < 0 || i >= G.w || j >= G.h ? -1 : j * G.w + i }
/** The cells a crossing stands over or under. */
function footprint(l) {
  const n = Math.ceil(Math.hypot(l.bx - l.ax, l.bz - l.az) / RES) + 1, out = new Set(), r = Math.ceil((l.kind === 'tunnel' ? l.half : l.w / 2) / RES) + 2
  for (let q = 0; q <= n; q++) { const i = Math.round((l.ax + ((l.bx - l.ax) * q) / n + HALF) / RES), j = Math.round((l.az + ((l.bz - l.az) * q) / n + HALF) / RES); for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) out.add((j + b) * W + i + a) }
  return out
}

/** What sector s's solve has within STRIP of any other sector, by grid point of the island. */
export function strip({ G, links }, s, world) {
  const { w, n, room } = G, o = offset(G), other = Uint8Array.from({ length: n }, (_, k) => (world.sectorAt(G.x0 + (k % w) * RES, G.z0 + Math.floor(k / w) * RES) === s ? 0 : 1)), { d } = distances(other, w, G.h), cells = []
  for (let k = 0; k < n; k++) if (room[k] !== OUT && d[k] <= (STRIP / RES) ** 2) cells.push(k)
  const take = (T, a, m = 1) => { const v = new T(cells.length * m); for (let q = 0; q < cells.length; q++) for (let i = 0; i < m; i++) v[q * m + i] = a[cells[q] * m + i]; return v }
  return {
    s, grid: { x0: G.x0, z0: G.z0, w, h: G.h }, count: G.count, at: Int32Array.from(cells, (k) => wide(G, o, k)), y: take(Float32Array, G.y), wl: take(Float32Array, G.wl), room: take(Int32Array, room), slide: take(Uint8Array, G.slide), scree: take(Uint8Array, G.scree), bend: take(Float32Array, G.bend, KNOTS), biome: G.biome,
    links: links.map((l) => ({ ...l, ka: wide(G, o, l.ka), kb: wide(G, o, l.kb) })), slides: G.slides.map((m) => ({ ...m, top: wide(G, o, m.top), foot: wide(G, o, m.foot) })),
  }
}

/** The cell a grid point p of the island is in. */
export const seamCell = cellOf
export const ACROSS = N
/** The sector each CELL of the island belongs to: a seam between each two, the cheapest cut by where their floors part. worse: Map of cell -> extra cost. Returns { owner, line: { m, apart, worst }, off: [{ d, a, b, x, z }] the places it crosses a difference }. */
export function seams(strips, world, worse = new Map()) {
  const base = new Uint8Array(N * N), S = strips.length
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) base[j * N + i] = world.sectorAt(-HALF + (i + 0.5) * CELL, -HALF + (j + 0.5) * CELL)
  // The cells each sector may have: its own, and those near it that its solve covers whole.
  const full = strips.map((t) => { const c = new Map(); for (const p of t.at) { const q = cellOf(p); c.set(q, (c.get(q) ?? 0) + 1) } return c }), near = strips.map(() => new Uint8Array(N * N)), r = Math.floor(REACH / CELL), at = new Map()
  for (let k = N; k < N * N - N; k++) { const s = base[k]; if (![k - 1, k + 1, k - N, k + N].some((l) => base[l] !== s)) continue; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (a * a + b * b <= r * r) { const l = k + b * N + a; if (full[s].get(l) === Q * Q) near[s][l] = 1 } }
  for (let k = 0; k < N * N; k++) { near[base[k]][k] = 1; let c = 0; for (let s = 0; s < S; s++) c += near[s][k]; if (c > 1) at.set(k, at.size) }
  const cells = [...at.keys()], M = cells.length, QQ = Q * Q
  const Y = strips.map((t, s) => {
    const y = new Float32Array(M * QQ).fill(NaN), kind = new Uint8Array(M * QQ), built = new Set()
    for (const l of t.links) for (const p of footprint(l)) built.add(p)
    t.at.forEach((p, q) => { const c = cellOf(p), m = at.get(c); if (m === undefined || !near[s][c]) return; const u = m * QQ + (Math.floor(p / W) % Q) * Q + ((p % W) % Q); y[u] = t.y[q]; kind[u] = (t.room[q] >= 0 ? 1 : 0) | (t.slide[q] || built.has(p) ? 2 : 0) })
    return { y, kind }
  })
  const beside = (m, u, da, db) => { let a = (u % Q) + da, b = Math.floor(u / Q) + db, k = cells[m]; if (a < 0) { a += Q; k-- } else if (a >= Q) { a -= Q; k++ } if (b < 0) { b += Q; k -= N } else if (b >= Q) { b -= Q; k += N } const l = k === cells[m] ? m : at.get(k); return l === undefined ? -1 : l * QQ + b * Q + a }
  // A wall drawn one cell aside is no difference.
  const least = (A, B, m, u) => { const v = A.y[m * QQ + u]; let d = Infinity; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const c = beside(m, u, a, b); if (c >= 0 && !Number.isNaN(B.y[c])) d = Math.min(d, Math.abs(B.y[c] - v)) } return d }
  const apart = new Map(), pay = new Map(), pairs = []
  for (let a = 0; a < S; a++) for (let b = a + 1; b < S; b++) {
    const o = new Float32Array(M), c = new Float32Array(M), A = Y[a], B = Y[b]
    let touch = false
    for (let m = 0; m < M; m++) {
      const k = cells[m]
      if (!near[a][k] || !near[b][k]) continue
      touch = true
      let v = 0, built = 0
      for (let u = 0; u < QQ; u++) { const p = m * QQ + u; if (!((A.kind[p] | B.kind[p]) & 1)) continue; if ((A.kind[p] | B.kind[p]) & 2) built = 1; let d = Math.abs(A.y[p] - B.y[p]); if (d > SAME) d = Math.max(least(A, B, m, u), least(B, A, m, u)); if (d > SAME) v = Math.max(v, d) }
      o[m] = v; c[m] = COST.m * Math.min(COST.most, v) + (built ? COST.m * COST.built : 0) + (worse.get(k) ?? 0)
    }
    apart.set(a * S + b, o); pay.set(a * S + b, c); if (touch) pairs.push([a, b])
  }
  const id = (a, b) => Math.min(a, b) * S + Math.max(a, b), cost = (a, b, k, l) => { if (a === b) return 0; const c = pay.get(id(a, b)); return 1 + Math.round(Math.max(c[at.get(k)] ?? 0, c[at.get(l)] ?? 0)) }
  const owner = Uint8Array.from(base)
  /** The cheapest border of sectors a and b, all others left alone: a least cut (Dinic) over the cells either may have. Returns the cells that changed hands. */
  const swap = (a, b) => {
    const ids = [], of = new Map()
    for (const k of cells) if ((owner[k] === a || owner[k] === b) && near[a][k] && near[b][k]) { of.set(k, ids.length); ids.push(k) }
    const n = ids.length + 2, s = n - 2, t = n - 1, head = new Int32Array(n).fill(-1), to = [], cap = [], next = []
    const add = (u, v, c, d) => { to.push(v); cap.push(c); next.push(head[u]); head[u] = to.length - 1; to.push(u); cap.push(d); next.push(head[v]); head[v] = to.length - 1 }
    ids.forEach((k, u) => { let ca = 0, cb = 0; for (const l of [k - 1, k + 1, k - N, k + N]) { const v = of.get(l); if (v !== undefined) { if (v > u) { const c = cost(a, b, k, l); add(u, v, c, c) } } else { ca += cost(a, owner[l], k, l); cb += cost(b, owner[l], k, l) } } add(s, u, cb, 0); add(u, t, ca, 0) })
    const level = new Int32Array(n), it = new Int32Array(n)
    for (;;) {
      level.fill(-1); level[s] = 0
      const q = [s]
      for (let h = 0; h < q.length; h++) for (let e = head[q[h]]; e >= 0; e = next[e]) if (cap[e] > 0 && level[to[e]] < 0) { level[to[e]] = level[q[h]] + 1; q.push(to[e]) }
      if (level[t] < 0) break
      it.set(head)
      const path = []
      for (let u = s; ;) {
        if (u === t) { let f = Infinity, cut = -1; for (const e of path) f = Math.min(f, cap[e]); path.forEach((e, i) => { cap[e] -= f; cap[e ^ 1] += f; if (!cap[e] && cut < 0) cut = i }); path.length = cut; u = cut ? to[path[cut - 1]] : s; continue }
        let e = it[u]
        while (e >= 0 && !(cap[e] > 0 && level[to[e]] === level[u] + 1)) e = next[e]
        it[u] = e
        if (e >= 0) { path.push(e); u = to[e] } else { if (u === s) break; level[u] = -1; u = to[path.pop() ^ 1] }
      }
    }
    let moved = 0
    ids.forEach((k, u) => { const v = level[u] >= 0 ? a : b; if (owner[k] !== v) { owner[k] = v; moved++ } })
    return moved
  }
  for (let i = 0, moved = 1; moved && i < 8; i++) { moved = 0; for (const [a, b] of pairs) moved += swap(a, b) }
  const off = [], line = { m: 0, apart: 0, worst: 0 }
  for (const k of cells) for (const l of [k + 1, k + N]) {
    const a = owner[k], b = owner[l]
    if (a === b || !at.has(l)) continue
    const o = apart.get(id(a, b)), d = Math.max(o[at.get(k)], o[at.get(l)])
    line.m += CELL
    if (d) { line.apart += CELL; line.worst = Math.max(line.worst, d); off.push({ d, a, b, x: -HALF + ((k % N) + 0.5) * CELL, z: -HALF + (Math.floor(k / N) + 0.5) * CELL, k, l }) }
  }
  return { owner, line, off: off.sort((p, q) => q.d - p.d) }
}

/** Rooms a solve added to the plan's `planned`, numbered on from all the sectors' before it, so a room has one number in every pack. */
const numbering = (strips, planned) => { const first = []; let n = planned; for (const t of strips) { first.push(n); n += t.count - planned } return { of: (s, r) => (r < planned ? r : r - planned + first[s]), n } }

/** What sector s's margin and seams are laid over with: its neighbours' ground, crossings and slides wherever the seams give it to them. */
export function patch(s, strips, owner, planned) {
  const num = numbering(strips, planned), biome = new Uint8Array(num.n)
  strips.forEach((t) => t.biome.forEach((b, r) => { biome[num.of(t.s, r)] = b }))
  const own = (p) => owner[cellOf(p)], whole = (t) => (l) => { for (const p of footprint(l)) if (own(p) !== t) return false; return own(l.ka) === t && own(l.kb) === t }
  // One the seam runs through stands all the same where its sector and the ground's owners have one floor under it, unless one that stands already is that near.
  const floor = strips.map((t) => new Map()), mid = (l) => [(l.ax + l.bx) / 2, (l.az + l.bz) / 2], links = strips.flatMap((t) => t.links.filter(whole(t.s)))
  const torn = strips.flatMap((t, i) => t.links.filter((l) => !whole(t.s)(l)).map((l) => ({ l, i })))
  if (torn.length) strips.forEach((t, i) => t.at.forEach((p, q) => floor[i].set(p, t.room[q] >= 0 ? t.y[q] : NaN)))
  const of = (p) => strips.findIndex((t) => t.s === own(p))
  let cut = 0
  for (const { l, i } of torn) {
    if (![l.ka, l.kb, ...footprint(l)].every((p) => { const a = floor[i].get(p), b = floor[of(p)]?.get(p); return a !== undefined && b !== undefined && (Number.isNaN(a) ? Number.isNaN(b) : Math.abs(a - b) <= SAME) })) { if (strips[i].s === s && own(l.ka) === s) cut++; continue }
    if (!links.some((m) => Math.hypot(mid(m)[0] - mid(l)[0], mid(m)[1] - mid(l)[1]) < BESIDE)) links.push(l)
  }
  const mine = strips.find((t) => t.s === s), g = mine.grid, o = offset(g), parts = strips.filter((t) => t.s !== s).map((t) => { const q = []; t.at.forEach((p, i) => { if (own(p) === t.s && local(g, o, p) >= 0) q.push(i) }); return { t, q } }), n = parts.reduce((a, { q }) => a + q.length, 0)
  const out = { at: new Int32Array(n), y: new Float32Array(n), wl: new Float32Array(n), room: new Int32Array(n), slide: new Uint8Array(n), scree: new Uint8Array(n), bend: new Float32Array(n * KNOTS) }
  let c = 0
  for (const { t, q } of parts) for (const i of q) { out.at[c] = t.at[i]; out.y[c] = t.y[i]; out.wl[c] = t.wl[i]; out.room[c] = t.room[i] < 0 ? t.room[i] : num.of(t.s, t.room[i]); out.slide[c] = t.slide[i]; out.scree[c] = t.scree[i]; for (let b = 0; b < KNOTS; b++) out.bend[c * KNOTS + b] = t.bend[i * KNOTS + b]; c++ }
  return {
    ...out, s, biome, planned, first: num.of(s, planned), count: num.n, owner,
    links, cut,
    slides: strips.flatMap((t) => t.slides.filter((m) => own(m.top) === t.s && own(m.foot) === t.s).map((m) => ({ ...m, first: num.of(t.s, m.first) }))),
  }
}

/** Sector s's solve with its patch laid over it, own 1 on the cells the seams give it. The solve's arrays are changed. */
export function lay(J, P) {
  const { G } = J, o = offset(G), { w, h, n, room } = G, own = new Uint8Array(n)
  for (let k = 0; k < n; k++) { own[k] = P.owner[cellOf(wide(G, o, k))] === P.s ? 1 : 0; if (room[k] >= P.planned) room[k] += P.first - P.planned }
  let bare = 0
  const laid = new Uint8Array(n)
  P.at.forEach((p, q) => {
    const k = local(G, o, p)
    if (k < 0 || room[k] === OUT) return
    laid[k] = 1; G.y[k] = P.y[q]; G.wl[k] = P.wl[q]; room[k] = P.room[q]; G.slide[k] = P.slide[q]; G.scree[k] = P.scree[q]
    for (let b = 0; b < KNOTS; b++) G.bend[k * KNOTS + b] = P.bend[q * KNOTS + b]
  })
  for (let k = 0; k < n; k++) if (room[k] !== OUT && !own[k] && !laid[k]) bare++
  G.biome = P.biome; G.count = P.count
  const here = (p) => { const k = local(G, o, p); return k >= 0 && room[k] !== OUT ? k : -1 }
  const links = P.links.map((l) => ({ ...l, ka: here(l.ka), kb: here(l.kb) })).filter((l) => l.ka >= 0 && l.kb >= 0)
  // A neighbour's slide that runs on past what is known of its ground is out in the margin's far side.
  const torn = new Set()
  for (let k = w; k < n - w; k++) if (laid[k] && G.slide[k]) for (const l of [k - 1, k + 1, k - w, k + w]) if (!own[l] && !laid[l]) torn.add(room[k])
  G.slides = P.slides.filter((m) => { for (let q = 0; q < m.slabs; q++) if (torn.has(m.first + q)) return false; return true }).map((m) => ({ ...m, top: here(m.top), foot: here(m.foot), cx: Math.round((m.x - G.x0) / RES), cz: Math.round((m.z - G.z0) / RES) })).filter((m) => m.top >= 0 && m.foot >= 0)
  return { ...J, G, E: ledges(G), links, own, bare }
}

/** One root on every piece of the sector's own land, the largest zone on it, the largest of all first. */
function roots(G, Z) {
  const P = pieces(G.w, G.h, (k) => G.room[k] >= 0 && G.y[k] > G.wl[k] - WADE, () => true), land = new Map()
  for (let k = 0; k < G.n; k++) { const z = Z.of[k], p = P.of[k]; if (z >= 0 && p >= 0 && Z.size[z] >= 60 && (!land.has(p) || Z.size[z] > Z.size[land.get(p)])) land.set(p, z) }
  return [...land.values()].sort((a, b) => Z.size[b] - Z.size[a])
}
const ownGround = ({ G, own }) => ({ ...G, room: Int32Array.from(G.room, (r, k) => (own[k] ? r : r === OUT ? OUT : -1)), slides: G.slides.filter((m) => own[m.top]) })
/** The walk of a laid sector's own ground alone, for the whole island's to be put together from: its zones, what falls between them, the crossings from it and the zones they end on (by grid point of the island), and the zone and height of the cells along its seams. */
export function ownWalk(L) {
  const { G, links, own } = L, { w, n } = G, o = offset(G), g = ownGround(L), Z = zones(g), F = falls(g, Z), rim = []
  for (let k = w; k < n - w; k++) if (own[k] && Z.of[k] >= 0 && (!own[k + 1] || !own[k - 1] || !own[k + w] || !own[k - w])) rim.push(wide(G, o, k), Z.of[k], G.y[k])
  const at = Z.size.map(() => null), cut = new Set(rim.filter((_, i) => i % 3 === 1))
  for (let k = w; k < n - w; k++) for (const l of [k + 1, k - 1, k + w, k - w]) { const p = Z.of[k], q = Z.of[l]; if (p >= 0 && q >= 0 && p !== q && cut.has(q) && G.y[k] - G.y[l] > FALL && G.y[k] - G.y[l] <= FALL + PLAY) F.down[p].add(q) }
  for (let k = 0; k < n; k++) { const z = Z.of[k]; if (z >= 0 && !at[z]) at[z] = [G.x0 + (k % w) * RES, G.y[k], G.z0 + Math.floor(k / w) * RES] }
  return { Z, size: Z.size, down: F.down, sure: F.sure, links: links.filter((l) => own[l.ka]).map((l) => [wide(G, o, l.ka), wide(G, o, l.kb), l.kind]), ends: links.flatMap((l) => [l.ka, l.kb]).filter((k) => own[k]).map((k) => [wide(G, o, k), Z.of[k]]), rim, roots: roots(g, Z), at }
}
/** The zone of each cell of sector s's strip that is its own, else -1. */
export function stripZones({ G, own }, Z, t) { const o = offset(G); return Int32Array.from(t.at, (p) => { const k = local(G, o, p); return own[k] ? Z.of[k] : -1 }) }
/**
 * What the bake is told of who walks where on a laid sector: start, a cell of the widest room of its own on the ground most of it calls home; Z, its zones; R, home and kept as the whole island has them; far: 1 on the zones the start reaches and comes back from only by way of a neighbour's ground.
 * flags: island()'s of the sector's own zones; at: the same of each cell of its patch.
 */
export function walked(L, P) {
  const { G, own, links } = L, o = offset(G), Z = zones(G), Zo = zones(ownGround(L)), flag = new Uint8Array(Z.size.length)
  for (let k = 0; k < G.n; k++) if (own[k] && Zo.of[k] >= 0) flag[Z.of[k]] |= P.flags[Zo.of[k]]
  P.at.forEach((p, q) => { const k = local(G, o, p); if (k >= 0 && !own[k] && Z.of[k] >= 0) flag[Z.of[k]] |= P.told[q] })
  const wide = new Map(), room = new Map(), most = (m) => [...m].reduce((a, b) => (b[1] > a[1] ? b : a))[0], more = (m, i) => m.set(i, (m.get(i) ?? 0) + 1)
  for (let k = 0; k < G.n; k++) if (own[k] && Z.of[k] >= 0 && flag[Z.of[k]] & 1) more(wide, Z.of[k])
  const main = most(wide)
  for (let k = 0; k < G.n; k++) if (own[k] && Z.of[k] === main) more(room, G.room[k])
  const r = most(room), start = Z.of.findIndex((z, k) => z === main && own[k] && G.room[k] === r), near = reach(G, Z, falls(G, Z), [start], links).home
  return { start, Z, R: { home: flag.map((f) => f & 1), kept: flag.map((f) => f >> 1) }, far: flag.map((f, z) => (f & 1 && !near[z] ? 1 : 0)) }
}
/** The island's walk, of every sector's own: { flags: per sector, 1 home and 2 kept for each of its zones; traps: [{ m2, at, s, z }] }, z the zone among its sector's own; apart: the places [{ m2, at, s, kept }] that are not home; home: the share that is. first: the sector a player starts in. */
export function island(walks, first) {
  const base = []; let m = 0
  for (const v of walks) { base.push(m); m += v.size.length }
  const down = Array.from({ length: m }, () => new Set()), sure = Array.from({ length: m }, () => new Set()), size = walks.flatMap((v) => v.size), rim = new Map(), ends = new Map(), links = []
  walks.forEach((v, s) => {
    const b = base[s]
    v.down.forEach((d, z) => { for (const q of d) down[b + z].add(b + q) }); v.sure.forEach((d, z) => { for (const q of d) sure[b + z].add(b + q) })
    for (const [p, z] of v.ends) if (z >= 0) ends.set(p, b + z)
    for (let i = 0; i < v.rim.length; i += 3) rim.set(v.rim[i], [b + v.rim[i + 1], v.rim[i + 2], s])
  })
  walks.forEach((v, s) => { for (const [p, q, kind] of v.links) { const ka = ends.get(p), kb = ends.get(q); if (ka === undefined || kb === undefined) throw new Error(`v18 stitch: a ${kind} of sector ${s} ends off its walked ground`); links.push({ ka, kb, kind }) } })
  for (const [p, [z, y, s]] of rim) for (const q of [p + 1, p + W]) {
    const u = rim.get(q)
    if (!u || u[2] === s) continue
    const d = y - u[1], [hi, lo] = d > 0 ? [z, u[0]] : [u[0], z], t = Math.abs(d)
    if (t <= FALL + PLAY) down[hi].add(lo)
    if (t <= SAFE) sure[hi].add(lo)
    if (t <= UP) { down[lo].add(hi); sure[lo].add(hi) }
  }
  const of = Int32Array.from({ length: m }, (_, z) => z), R = reach({}, { of, size }, { down, sure }, [base[first] + walks[first].roots[0], ...walks.flatMap((v, s) => v.roots.map((z) => base[s] + z))], links)
  const traps = []
  R.trap.forEach((t, z) => { if (!t) return; let s = walks.length - 1; while (base[s] > z) s--; traps.push({ m2: size[z], at: walks[s].at[z - base[s]], s, z: z - base[s] }) })
  return { flags: walks.map((v, s) => Uint8Array.from(v.size, (_, z) => R.home[base[s] + z] | (R.kept[base[s] + z] << 1))), traps: traps.sort((a, b) => b.m2 - a.m2), apart: walks.flatMap((v, s) => v.size.flatMap((m2, z) => (R.home[base[s] + z] ? [] : [{ m2, at: v.at[z], s, kept: R.kept[base[s] + z] }]))).sort((a, b) => b.m2 - a.m2), home: size.reduce((a, v, z) => a + (R.home[z] ? v : 0), 0) / size.reduce((a, v) => a + v, 0) }
}
