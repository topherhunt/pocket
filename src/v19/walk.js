// Who can walk where on the v19 relief: zones of ground walked freely both ways, the drops and links between them, and the repairs that leave no trap. Three-free.
import { pieces, distances } from './grid.js'
import { OUT, RES, SAFE, SPLIT, WADE, walls, deal, pinches, ledges, classify, vote, relax, giveWay, pairOf, rules, changed } from './relief.js'

const UP = 0.95 // the highest step counted as climbed (m)
const FALL = 4.15 // a drop under this (m) may be survived, so nothing may be trapped below it
const PLACE = 12 // the least ground (m2) that counts as a place
const LOOSE = [0.3, 1.4] // a border a walker might still climb once the rock is dressed is brought down and climbed for sure: the step (m) across it within two cells, less this much per metre of reach, under this
const RISE = 1.15 // the most (m) the ground may rise from a metre before a step to a metre after it
const ASIDE = 4 // how much higher (m) a step beside a slide is reckoned, when one is to be brought down
const BROAD = 4 // the ledges side by side that make a way
const TRIES = [4, 8] // the gates tried between two rooms before they are left apart, and where one holds a trap
const REACH = [6, 8], WIDE = 250 // the highest step (m) a gate brings down, and down to a place over WIDE (m2)

/** { of, size, deep }: the zone of every cell (-1 under deep water, past the plan or in a wall) and each zone's area (m2). */
export function zones(G) {
  const { w, h, room, y, wl, band, slide } = G
  const ok = (k) => room[k] >= 0 && wl[k] - y[k] <= WADE && !(band && band[k]) && !(slide && slide[k])
  const P = pieces(w, h, ok, (a, b) => { const d = y[b] - y[a]; return d <= UP && d >= -UP })
  return { of: P.of, size: P.size.map((s) => s * RES * RES) }
}

/** The ways one zone leads to another without coming back: Map from zone to the Set of zones below it, over drops and slides; and back, over those surely survived. */
export function falls(G, Z) {
  const { w, h, y } = G, down = Z.size.map(() => new Set()), sure = Z.size.map(() => new Set())
  const see = (a, b) => { // both walked, in different zones
    const p = Z.of[a], q = Z.of[b]
    if (p < 0 || q < 0 || p === q) return
    const d = y[a] - y[b]
    if (d > 0) { if (d <= FALL) down[p].add(q); if (d <= SAFE) sure[p].add(q) } else { if (-d <= FALL) down[q].add(p); if (-d <= SAFE) sure[q].add(p) }
  }
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) { if (Z.of[k] < 0) continue; if (i < w - 1) see(k, k + 1); if (j < h - 1) see(k, k + w) }
  // Off the side of a slide.
  if (G.slides?.length) { const top = new Map(G.slides.flatMap((s) => Array.from({ length: s.slabs }, (_, i) => [s.first + i, Z.of[s.top]]))), off = (a, b) => { const p = top.get(G.room[a]), q = Z.of[b], d = y[a] - y[b]; if (p >= 0 && q >= 0 && p !== q && d > 0 && d <= FALL) down[p].add(q) }; for (let k = 0; k < G.n - w; k++) for (const l of [k + 1, k + w]) if (G.slide[k] !== G.slide[l]) { if (G.slide[k]) off(k, l); else off(l, k) } }
  for (const s of G.slides ?? []) { const p = Z.of[s.top], q = Z.of[s.foot]; if (p >= 0 && q >= 0 && p !== q) { down[p].add(q); sure[p].add(q) } }
  return { down, sure }
}

/** What the roots reach and what comes back to the root it was reached from. home: the zones the start (the first root) reaches and returns from; kept: those any root does; trap: those some root reaches that may not come back to it. */
export function reach(G, Z, F, roots, links = []) {
  const m = Z.size.length, go = F.down.map((s) => new Set(s)), back = Array.from({ length: m }, () => new Set())
  F.sure.forEach((s, p) => { for (const q of s) back[q].add(p) })
  for (const l of links) { const p = Z.of[l.ka], q = Z.of[l.kb]; if (p < 0 || q < 0) throw new Error(`v19 walk: a ${l.kind} ends off the ground at ${l.ax | 0},${l.az | 0}`); go[p].add(q); go[q].add(p); back[p].add(q); back[q].add(p) }
  const flood = (e, s) => { const seen = new Uint8Array(m), st = [s]; seen[s] = 1; while (st.length) for (const q of e[st.pop()]) if (!seen[q]) { seen[q] = 1; st.push(q) } return seen }
  const kept = new Uint8Array(m), trap = new Uint8Array(m), root = new Int32Array(m).fill(-1)
  let home = null
  for (const c of roots) {
    const s = Z.of[c]
    if (s < 0) throw new Error('v19 walk: a root is not on walked ground')
    if (kept[s]) continue
    const out = flood(go, s), ret = flood(back, s)
    home ??= out.map((v, i) => v & ret[i])
    for (let i = 0; i < m; i++) { if (out[i] && ret[i]) { kept[i] = 1; root[i] = s } else if (out[i]) trap[i] = 1 }
  }
  for (let i = 0; i < m; i++) if (kept[i]) trap[i] = 0
  return { home, kept, trap, root }
}

const edge = (G, a, b) => Math.min(a, b) * 2 + (Math.abs(a - b) === G.w ? 1 : 0)
/** The ledges read afresh after cells changed rooms, the pins of those that still stand carried over. A climb held between floors that now lie further apart than SAFE is let go: it was another floor's, and would drag this one to it. */
export function reread(G, E) {
  const N = ledges(G), pin = new Map()
  for (let e = 0; e < E.n; e++) if (E.pin[e]) pin.set(edge(G, E.a[e], E.b[e]), E.q[e] * (E.a[e] < E.b[e] ? 1 : -1))
  for (let e = 0; e < N.n; e++) { const q = pin.get(edge(G, N.a[e], N.b[e])); if (q !== undefined && (q || Math.abs(G.y[N.a[e]] - G.y[N.b[e]]) < SAFE)) { N.q[e] = q * (N.a[e] < N.b[e] ? 1 : -1); N.pin[e] = 1 } }
  return N
}

/**
 * Shifts every shelf and pit the start cannot reach, yet that lies under ground it does, level with whichever such neighbour is nearest in height: however a player gets down there, they walk off it. One with a sure drop off it is left, and none sinks under the river it is a bank of (G.brim). Riverbed at its edge does not rise with it, which would dam the river, but sinks too deep to stand on.
 * Returns the ledges to go on with and how many were shifted.
 */
export function fill(G, E, Z, F, R, firm) {
  const { w, n, y, wl, room } = G, sinks = (k, s) => G.stream[k] && y[k] + s.d > wl[k], near = new Map(), wide = new Set(), least = new Map()
  G.brim.at.forEach((k, i) => { const p = Z.of[k]; if (p >= 0) least.set(p, Math.max(least.get(p) ?? -Infinity, G.brim.least[i] - y[k])) })
  for (let e = 0; e < E.n; e++) for (const [a, b] of [[E.a[e], E.b[e]], [E.b[e], E.a[e]]]) {
    const p = Z.of[a], q = Z.of[b]
    if (p < 0 || q < 0 || p === q || R.kept[p] || !R.kept[q]) continue
    const d = y[b] - y[a], s = near.get(p) ?? { up: false, d: Infinity, a, b }
    if (d > 0) s.up = true
    if (Math.abs(d) < Math.abs(s.d) && !(d < Math.min(0, least.get(p)))) { s.d = d; s.a = a; s.b = b }
    near.set(p, s)
  }
  for (const [p, s] of near) if (s.d === Infinity) near.delete(p)
  for (const [p, s] of near) if (!s.up || [...F.sure[p]].some((q) => R.kept[q])) near.delete(p)
  if (!near.size) return { E, shifted: 0 }
  // A shelf that is part of a wider room becomes a room of its own.
  const of = new Map()
  for (let k = 0; k < n; k++) if (room[k] >= 0) { const s = near.get(Z.of[k]); if (!s || sinks(k, s)) wide.add(room[k]) }
  const bio = []
  for (let k = 0; k < n; k++) {
    const p = Z.of[k], s = p < 0 ? undefined : near.get(p)
    if (!s) continue
    if (sinks(k, s)) { y[k] = Math.min(y[k], wl[k] - WADE - 0.5); continue }
    y[k] += s.d
    if (!wide.has(room[k])) continue
    const id = `${p}:${room[k]}`
    if (!of.has(id)) { of.set(id, G.count + bio.length); bio.push(G.biome[room[k]]) }
    room[k] = of.get(id)
  }
  G.biome = Uint8Array.from([...G.biome, ...bio]); G.count += bio.length
  const N = reread(G, E), join = new Set([...near.values()].map((s) => edge(G, s.a, s.b)))
  for (let e = 0; e < N.n; e++) if (join.has(edge(G, N.a[e], N.b[e]))) gateAt(G, N, e)
  classify(G, N); relax(G, N, firm); classify(G, N, 2); relax(G, N, firm)
  return { E: N, shifted: near.size }
}

/** Levels each trap too small to be a place, such as one cell of a floor squeezed too steep, with the kept ground beside it nearest in height, whose room it joins, and nothing settles after it. Returns the ledges to go on with and how many cells moved. */
export function iron(G, E, Z, R) {
  const { w, n, y, room, wl } = G, to = new Map(), cells = []
  for (let k = 0; k < n; k++) {
    const p = Z.of[k]
    if (p < 0 || !R.trap[p] || Z.size[p] >= PLACE) continue
    cells.push(k)
    for (const l of [k - 1, k + 1, k - w, k + w]) if (Z.of[l] >= 0 && R.kept[Z.of[l]] && !(Math.abs(y[l] - y[k]) >= to.get(p)?.d)) to.set(p, { d: Math.abs(y[l] - y[k]), y: y[l], room: room[l], wl: wl[l], slide: G.slide[l] })
  }
  for (const k of cells) { const t = to.get(Z.of[k]); if (t) { y[k] = t.y; room[k] = t.room; wl[k] = t.wl; G.slide[k] = t.slide } }
  const N = reread(G, E)
  classify(G, N, 2)
  return { E: N, moved: cells.length }
}

const CLEAR = 1.95, EASE = 0.2 // a step (m) the mesh cannot make a climb of, even with one point of a leaning face between its two floors, and how steeply (m per m) the ground beside one is eased to it
/** Notes in `by` the move of cell k by d, fading over the ground of its room round about. */
function ease({ w, room }, firm, by, k, d) {
  const R = Math.ceil(Math.abs(d) / EASE / RES)
  for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const l = k + b * w + a, v = Math.abs(d) - Math.hypot(a, b) * RES * EASE; if (v > 0 && room[l] === room[k] && !firm[l] && v > Math.abs(by.get(l) ?? 0)) by.set(l, Math.sign(d) * v) }
}
/** Widens what the mesh, which follows the floors within a hand's breadth, could make a way of between places the walk keeps apart: a slot a stride crosses, by a cell each side, and a step just over a climb, half from each side, or where both are firm and no slide, as if neither were. Returns the ledges to go on with and how many. */
export function part(G, E, Z, firm) {
  const { w, n, y, room, wl } = G, by = new Map(), sunk = new Map()
  for (let k = 2 * w; k < n - 2 * w; k++) if (Z.of[k] >= 0) for (const [o, ...mid] of [[2, 1], [2 * w, w], [w + 2, 1, w + 1], [2 - w, 1, 1 - w], [2 * w + 1, w, w + 1], [2 * w - 1, w, w - 1]]) {
    const l = k + o
    if (Z.of[l] < 0 || Z.of[l] === Z.of[k] || Math.abs(y[l] - y[k]) > CLEAR) continue
    for (const m of mid) if (room[k + m] !== OUT && Math.min(y[k], y[l]) - y[k + m] > UP) for (const c of [k, l]) if (!firm[c] && !(y[sunk.get(c)] <= y[k + m])) sunk.set(c, k + m)
  }
  for (const [c, m] of sunk) { room[c] = room[m]; y[c] = y[m]; wl[c] = wl[m]; G.slide[c] = G.slide[m]; if (G.slide[m]) firm[c] = 1 } // beside a slide it is the slide's
  if (sunk.size) { E = reread(G, E); classify(G, E, 2); return { E, count: sunk.size } }
  let count = 0
  for (let k = 0; k < n - w; k++) for (const l of [k + 1, k + w]) {
    const d = Math.abs(y[k] - y[l]), need = CLEAR - d, p = Z.of[k], q = Z.of[l]
    if (p < 0 || q < 0 || p === q || d < UP || need <= 0.01) continue
    const [hi, lo] = y[k] > y[l] ? [k, l] : [l, k], still = firm[k] && firm[l] ? G.slide : firm
    if (still[hi] && still[lo]) continue
    count++
    if (!still[hi]) ease(G, still, by, hi, still[lo] ? need : need / 2)
    if (!still[lo]) ease(G, still, by, lo, still[hi] ? -need : -need / 2)
  }
  for (const [k, d] of by) y[k] += d
  return { E, count }
}

const TIGHT = { clear: 1, climb: 0.75, most: 1.9, long: 3.5, wide: 2.5, over: 2, part: 14 } // a way whose low steps all lie this near (m) to a wall or drop is too narrow: the steps beside them under `most` come down to `climb`, and where those make less than `long` metres of border, the ground within `wide` that lies over `over` higher or lower goes to its two rooms
/** Where the widest way between two parts of a room, each of some size or with one of the cells `ends` where a way comes in, still runs nearer than TIGHT.clear to a wall: [its narrowest cell, the room]. D: the squared cells from each to a wall. */
function necks(G, Z, D, ends) {
  const { w, h, n, y, room } = G, r = (TIGHT.clear / RES) ** 2, P = pieces(w, h, (k) => D[k] >= r, (a, b) => room[a] === room[b]), m = P.size.length, up = new Int32Array(m + n), big = new Uint8Array(m + n), out = [], thin = []
  for (let i = 0; i < m + n; i++) up[i] = i
  for (let p = 0; p < m; p++) big[p] = P.size[p] * RES * RES >= TIGHT.part ? 1 : 0
  for (const k of ends) if (P.of[k] >= 0) big[P.of[k]] = 1
  for (let k = w; k < n - w; k++) if (Z.of[k] >= 0 && P.of[k] < 0) thin.push(k)
  const top = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i }, of = (k) => top(P.of[k] >= 0 ? P.of[k] : m + k)
  // The widest ground first, so two parts meet at the narrowest place of the widest way between them.
  thin.sort((a, b) => D[b] - D[a] || a - b)
  for (const k of thin) for (const l of [k - 1, k + 1, k - w, k + w]) {
    if (room[l] !== room[k] || D[l] < D[k] || Z.of[l] < 0 || Math.abs(y[l] - y[k]) > UP) continue
    const p = of(k), q = of(l)
    if (p === q) continue
    if (big[p] && big[q]) out.push([k, room[k]])
    up[q] = p; big[p] |= big[q]
  }
  return out
}
/** Opens every way between two nodes of the graph, each a room's ground as far as it is joined, and between two parts of one, too narrow to walk for sure. Returns the ledges to go on with and how many ways. */
export function broaden(G, E, Z, firm) {
  const { w, h, y } = G, { d: D } = distances(walls(G), w, h), best = new Map(), step = (e) => y[E.a[e]] - y[E.b[e]], N = pieces(w, h, (k) => Z.of[k] >= 0, (a, b) => G.room[a] === G.room[b] && Math.abs(y[a] - y[b]) <= UP)
  for (let e = 0; e < E.n; e++) {
    const a = E.a[e], b = E.b[e]
    if (E.slide[e] || Z.of[a] < 0 || Z.of[a] !== Z.of[b] || Math.abs(step(e)) > UP) continue
    const id = Math.min(N.of[a], N.of[b]) * N.size.length + Math.max(N.of[a], N.of[b]), c = Math.min(D[a], D[b])
    if (!(best.get(id)?.c >= c)) best.set(id, { c, e })
  }
  const by = new Map(), R = TIGHT.wide / RES, given = []
  let count = 0
  const give = (k0, p, q, least = -1) => {
    const disc = []
    for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const k = k0 + v * w + u; if (u * u + v * v <= R * R && G.room[k] >= least && G.room[k] !== p && G.room[k] !== q && !firm[k] && !G.slide[k] && !(G.wl[k] > 0) && Math.abs(y[k] - y[k0]) > TIGHT.over) disc.push(k) }
    if (disc.length > 3 && !pinches(G, disc.map((k) => [k]), k0 % w, Math.floor(k0 / w), R + 12, (k) => G.room[k] !== p && G.room[k] !== q)) { given.push([disc, p, q]); return true }
  }
  for (const [k, p] of necks(G, Z, D, [...best.values()].flatMap(({ e }) => [E.a[e], E.b[e]]))) if (!give(k, p, p, 0)) give(k, p, p) // the sea gives way only where no land can
  for (const { c, e } of best.values()) {
    if (c * RES * RES >= TIGHT.clear ** 2) continue
    const beside = [...E.near.list.slice(E.near.at[e], E.near.at[e + 1])].filter((f) => !E.slide[f] && Math.abs(step(f)) < TIGHT.most), high = beside.filter((f) => Math.abs(step(f)) > TIGHT.climb && !(firm[E.a[f]] && firm[E.b[f]]))
    if ((beside.length + 1) * RES < TIGHT.long) give(E.a[e], G.room[E.a[e]], G.room[E.b[e]])
    if (high.length) count++
    for (const f of high) {
      const a = E.a[f], b = E.b[f], d = step(f) - Math.sign(step(f)) * TIGHT.climb
      if (!firm[a]) ease(G, firm, by, a, firm[b] ? -d : -d / 2)
      if (!firm[b]) ease(G, firm, by, b, firm[a] ? d : d / 2)
    }
  }
  for (const [k, d] of by) y[k] += d
  if (!given.length) return { E, count }
  for (const g of given) deal(G, ...g)
  const made = reread(G, E)
  classify(G, made, 2)
  return { E: made, count: count + given.length }
}

export const cellAt = (G, x, z) => Math.round((z - G.z0) / RES) * G.w + Math.round((x - G.x0) / RES)

/** Pins the ledges of one border near ledge e to class 0. */
function gateAt(G, E, e) {
  const near = E.near, hold = (f) => { if (E.pin[f] && E.q[f]) return; E.q[f] = 0; E.pin[f] = 1 } // a slide's walls stay
  hold(e)
  for (let p = near.at[e]; p < near.at[e + 1]; p++) hold(near.list[p])
}
/** Whether ledge e is climbed along ground wide enough to walk through, its floors not adding a steep rise of their own. */
function broad(G, E, e) {
  const { y, room } = G, past = (k, d) => { for (let i = 0; i < 2 && room[k + d] === room[k]; i++) k += d; return y[k] }
  const low = (f) => { const a = E.a[f], b = E.b[f]; return Math.abs(y[a] - y[b]) <= UP && Math.abs(past(a, a - b) - past(b, b - a)) <= RISE }
  if (!low(e)) return false
  let c = 1
  for (let p = E.near.at[e]; p < E.near.at[e + 1]; p++) if (low(E.near.list[p])) c++
  return c >= BROAD
}
/** The easiest step from the room of cell a to that of cell b within two cells, as LOOSE counts it. */
function least(G, Z, a, b) {
  const { w, y, room } = G, p = room[a], q = room[b]
  let best = Math.abs(y[a] - y[b]) - LOOSE[0] * RES
  for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
    const k = a + v * w + u
    if (room[k] !== p || Z.of[k] < 0) continue
    for (let t = -1; t <= 1; t++) for (let s = -1; s <= 1; s++) {
      const l = b + t * w + s
      if (room[l] !== q || Z.of[l] < 0) continue
      const di = (l % w) - (k % w), dj = Math.floor(l / w) - Math.floor(k / w)
      if (Math.max(Math.abs(di), Math.abs(dj)) <= 2) best = Math.min(best, Math.abs(y[k] - y[l]) - LOOSE[0] * RES * Math.hypot(di, dj))
    }
  }
  return best
}

/** Holds every gate the plan levelled its rooms for. One whose floors stand a wall apart is none: the plan reads its planes, and the shore's bank cuts a room far below its own. */
export function planGates(G, E, links) {
  const at = new Map()
  for (let e = 0; e < E.n; e++) { const k = `${G.room[E.a[e]]}:${G.room[E.b[e]]}`; if (!at.has(k)) at.set(k, []); at.get(k).push(e) }
  let held = 0
  for (const l of links) {
    const list = at.get(`${Math.min(l.a, l.b)}:${Math.max(l.a, l.b)}`)
    if (!list) continue
    let best = -1, bd = Infinity
    for (const e of list) { const k = E.a[e]; if (G.wl[k] - G.y[k] > WADE) continue; const d = Math.hypot((k % G.w) * RES + G.x0 - l.ax, Math.floor(k / G.w) * RES + G.z0 - l.az); if (d < bd) { bd = d; best = e } }
    if (best >= 0 && bd < 8 && Math.abs(G.y[E.b[best]] - G.y[E.a[best]]) < SPLIT[1]) { gateAt(G, E, best); held++ }
  }
  return held
}

/** The walked cell of root c's room nearest to it: settling the floors may have put the cell itself under water. */
function seat(G, Z, c) {
  if (Z.of[c] >= 0) return c
  let best = -1, bd = Infinity
  for (let k = 0; k < G.n; k++) if (Z.of[k] >= 0 && G.room[k] === G.room[c]) { const d = (k % G.w - c % G.w) ** 2 + (Math.floor(k / G.w) - Math.floor(c / G.w)) ** 2; if (d < bd) { bd = d; best = k } }
  if (best < 0) throw new Error('v19 walk: a root room has no walked ground left')
  return best
}

/**
 * Brings borders down until nothing the start can fall into keeps it, and every place beside home with a step under REACH is joined to it. Each round joins zones cheapest border first, then lets the floors settle.
 * shy: borders (pairOf) given up for the steep floors their gates made, joined again only to free a trap. Returns a line of figures per round; the last has no trap.
 */
export function join(G, E, firm, roots, { rounds = 14, log = () => {}, links = [], shy = new Set() } = {}) {
  const { y, w } = G, tried = new Map(), pairs = new Map(), scraps = new Map(), aside = new Uint8Array(G.n)
  for (const s of G.slides) { const r = s.wide / RES; for (let b = -Math.ceil(r); b <= r; b++) for (let a = -Math.ceil(r); a <= r; a++) if (a * a + b * b < r * r) aside[(s.cz + b) * w + s.cx + a] = 1 }
  for (let round = 0; ; round++) {
    const Z = zones(G), F = falls(G, Z), R = reach(G, Z, F, roots.map((c) => seat(G, Z, c)), links)
    // Borders between zones, at their lowest few metres.
    const cand = new Map(), loose = new Map()
    for (let e = 0; e < E.n; e++) {
      const p = Z.of[E.a[e]], q = Z.of[E.b[e]]
      if (E.slide[e] || p < 0 || q < 0 || (firm[E.a[e]] && firm[E.b[e]])) continue
      const d = least(G, Z, E.a[e], E.b[e]), both = pairOf(G, E, e)
      if (broad(G, E, e)) loose.set(both, null)
      else if (d < LOOSE[1] && !E.pin[e] && loose.get(both) !== null && !(loose.get(both)?.d < d)) loose.set(both, { d, e })
      if (p === q || (shy.has(both) && !R.trap[p] && !R.trap[q])) continue
      if ((R.root[p] >= 0 && R.root[p] === R.root[q]) || (E.pin[e] && E.q[e])) continue
      let c = Math.abs(y[E.b[e]] - y[E.a[e]]), n = 1
      for (let u = E.near.at[e]; u < E.near.at[e + 1]; u++) { const f = E.near.list[u]; c += Math.abs(y[E.b[f]] - y[E.a[f]]); n++ }
      c = c / n + Math.max(0, 12 - n) * 0.12 + (tried.get(e) ?? 0)
      // Anywhere rather than beside a slide, which would be walked round.
      if (aside[E.a[e]]) c += ASIDE
      const id = p < q ? p * Z.size.length + q : q * Z.size.length + p, was = cand.get(id)
      if ((!was || c < was.c) && (pairs.get(both) ?? 0) < TRIES[R.trap[p] || R.trap[q] ? 1 : 0]) cand.set(id, { c, e, p, q, both })
    }
    const root = Z.size.map((_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i }
    for (let i = 0; i < Z.size.length; i++) if (R.root[i] >= 0) root[find(i)] = find(R.root[i])
    const made = []
    let gates = 0, high = 0
    const trapArea = Z.size.reduce((a, v, i) => a + (R.trap[i] ? v : 0), 0)
    for (const c of [...cand.values()].sort((a, b) => a.c - b.c)) {
      const trapped = R.trap[c.p] || R.trap[c.q], size = Math.min(Z.size[c.p], Z.size[c.q])
      // A scrap of a trap that two gates did not free is left to fill().
      const k = E.a[c.e], spot = Math.floor(k / G.w / 8) * G.w + Math.floor((k % G.w) / 8)
      if (c.c - (aside[k] ? ASIDE : 0) > (trapped ? 12 : REACH[size < WIDE ? 0 : 1]) || (size < PLACE && (!trapped || scraps.get(spot) >= 2))) continue
      const a = find(c.p), b = find(c.q)
      if (a === b) continue
      root[a] = b
      if (size < PLACE) scraps.set(spot, (scraps.get(spot) ?? 0) + 1)
      made.push(c.e); pairs.set(c.both, (pairs.get(c.both) ?? 0) + 1); tried.set(c.e, (tried.get(c.e) ?? 0) + 0.8); gates++; high = Math.max(high, c.c)
    }
    for (const c of loose.values()) if (c) { made.push(c.e); gates++ }
    const homeArea = Z.size.reduce((a, v, i) => a + (R.home[i] ? v : 0), 0), all = Z.size.reduce((a, b) => a + b, 0), kept = Z.size.reduce((a, v, i) => a + (R.kept[i] ? v : 0), 0)
    const line = { zones: Z.size.length, home: +(homeArea / all * 100).toFixed(2), kept: +(kept / all * 100).toFixed(2), traps: R.trap.reduce((a, b) => a + b, 0), trapArea: trapArea | 0, gates, high: +high.toFixed(1) }
    log(line)
    if (!gates || round >= rounds) return { Z, F, R, line }
    // Settled only where a rule changed, so that a round costs what it mends.
    const a = rules(E)
    for (const e of made) gateAt(G, E, e)
    vote(G, E, 2); relax(G, E, firm, { only: changed(G, E, a) })
    const b = rules(E)
    classify(G, E, 2); relax(G, E, firm, { only: changed(G, E, b) })
    giveWay(G, E, firm, 2)
  }
}
