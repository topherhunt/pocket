// What is built or cut to join v19's ground where feet alone do not (design/pocket/24-terrain-v18.md, Links): planks and logs across water, rope bridges and arches over gaps, ladders up walls, tunnels through rock. All of it is placed on the solved relief, so both ends always stand on real floors. Three-free.
import { hash2, clamp, lerp } from '../v16/noise.js'
import { distances } from './grid.js'
import { RES } from './relief.js'
import { section } from './built.js'

const SWAMP = 4
const HOP = 26, DRY = 0.2 // the widest water bridged (m), and how far (m) over it the ground stands at both ends
const LOG = 13 // the longest gap (m) a fallen tree lies over
const HIGHEST = 10, WIDEST = 70 // the highest ladder and the longest bridge over a gap (m)
const TILT = { most: 0.3, mild: 0.14, rope: 0.46 }, FAN = [0, 0.35, -0.35, 0.7, -0.7] // how steeply (m a metre) a bridge may climb from end to end, past what it counts against it and is a rope bridge, and how steep its sagging end may get; and the ways (radians off the wall's own) a bridge sets out from a wall
const ROOF = 0.8, BARE = 3 // the rock (m) left over a tunnel, and how much of it (m2) may be thinner, at its mouths
const NEAR = 20, FAR = 1200 // two shortcuts stand at least this far apart (m); the walk round one is followed this far
const INSTEAD = { len: 0.6, saves: 0.7, reach: 80 } // a bridge gives way to a link at most this part of its length that saves this part of its walk or more, within this far (m)
const ROUND = [130, 250] // how long (m) the walk round a cliff is for it to get a path up, where the plan joins the rooms and where it does not
const SHELF = 100 // the smallest high place (m2) worth a link
const BEYOND = [2, 5] // the fewest rooms on each side of a crossing: over a swamp's water, whose hummocks are islands, and anywhere else (00-requirements.md, C75 and C81)
/** The least walk (m) a crossing has to save, unless it is the only way between its ends (00-requirements.md, Crossings): a bridge 8 times its span, or 12 times past 50 m, and a taller ladder or a longer tunnel more. Swamp crossings are held to less. */
const SAVES = (kind, len) => (kind === 'log' || kind === 'plank' ? 100 : kind === 'ladder' ? 150 + 15 * Math.max(0, len - 4.5) : kind === 'tunnel' ? 150 + len : Math.max(150, len * (len > 50 ? 12 : 8)))

const px = (G, k) => [G.x0 + (k % G.w) * RES, G.z0 + Math.floor(k / G.w) * RES]
const noise = (G, k, s) => (hash2(k % G.w + Math.round(G.x0 / RES), Math.floor(k / G.w) + Math.round(G.z0 / RES), G.S + s) >>> 8) / 16777216

/** How many rooms of some size each zone holds. */
function roomsIn(G, Z) {
  const n = new Map()
  for (let k = 0; k < G.n; k++) { const z = Z.of[k]; if (z >= 0) { const id = z * G.count + G.room[k]; n.set(id, (n.get(id) ?? 0) + 1) } }
  const out = new Int32Array(Z.size.length)
  for (const [id, c] of n) if (c * RES * RES >= 30) out[Math.floor(id / G.count)]++
  return out
}

/**
 * Joins the zones deep water keeps apart, nearest first, by a plank walk or a fallen tree from dry ground to dry ground. Returns them. Nothing is built to a dead end of one room, so prune() leaves such an islet to itself.
 */
export function crossWater(G, Z, firm) {
  const { w, h, n, y, wl, room } = G, on = new Uint8Array(n)
  for (let k = 0; k < n; k++) on[k] = Z.of[k] >= 0 && Z.size[Z.of[k]] >= 30 && (wl[k] <= 0 || y[k] > wl[k] + DRY) ? 1 : 0
  const D = distances(on, w, h), best = new Map(), far = (HOP / RES / 2) ** 2
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    const k = j * w + i
    if (wl[k] <= 0 && room[k] >= 0 && !on[k]) continue // only over a swamp's water, never over a wall's rock
    if (on[k] || D.d[k] > far || (G.biome[Math.max(0, room[k])] !== SWAMP && !G.stream[k]) || room[k] < 0) continue
    for (const l of [k + 1, k + w]) {
      const a = D.near[k], b = D.near[l], p = Z.of[a], q = Z.of[b]
      if (p === q || p < 0 || q < 0) continue
      const len = Math.hypot((a % w) - (b % w), Math.floor(a / w) - Math.floor(b / w)) * RES
      if (len > HOP || len < 1.5 || Math.abs(y[a] - y[b]) > 0.2 * len) continue
      const id = Math.min(p, q) * Z.size.length + Math.max(p, q), was = best.get(id), v = len + 2 * noise(G, k, 1)
      if (!was || v < was.v) best.set(id, { v, len, a, b, p, q })
    }
  }
  // Every island pair side by side gets one: cull() takes back those that save too little.
  return [...best.values()].sort((u, v) => u.v - v.v).map((c) => {
    const [ax, az] = px(G, c.a), [bx, bz] = px(G, c.b), dx = (bx - ax) / c.len, dz = (bz - az) / c.len
    const back = (k, x, z, by) => { const c = Math.round((z + dz * by - G.z0) / RES) * w + Math.round((x + dx * by - G.x0) / RES); return Z.of[c] === Z.of[k] && on[c] ? by : 0 }, s = back(c.a, ax, az, -0.8), t = back(c.b, bx, bz, 0.8) // an end rests a little way in, where its bank is that wide
    const l = deck(G, c.len <= LOG && noise(G, c.a, 2) > 0.5 ? 'log' : 'plank', ax + dx * s, az + dz * s, bx + dx * t, bz + dz * t, c.a, c.b)
    pad(G, l, firm)
    return l
  })
}
const deck = (G, kind, ax, az, bx, bz, ka, kb, more = {}) => {
  const c = (x, z) => Math.round((z - G.z0) / RES) * G.w + Math.round((x - G.x0) / RES), A = c(ax, az), B = c(bx, bz), v = noise(G, ka, 5)
  return { kind, ax, ay: G.y[A], az, bx, by: G.y[B], bz, ka: A, kb: B, w: kind === 'log' ? 1.1 + 0.5 * v : kind === 'arch' ? 1.5 + 1.5 * v : 1.4 + 0.5 * v, low: G.wl[A] > 0, water: Math.max(G.wl[ka], G.wl[kb]), sag: 0, ...more }
}
/** What a link is judged by: a ladder's height, anything else's span (m). */
const sizeOf = (l) => (l.kind === 'ladder' ? Math.abs(l.by - l.ay) : Math.hypot(l.bx - l.ax, l.bz - l.az))
/** The ground under a link's ends stays as it is from here on. */
function pad(G, l, firm, r = 1.6) {
  for (const k of [l.ka, l.kb]) { const R = Math.ceil(r / RES); for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const c = k + b * G.w + a; if (a * a + b * b <= R * R && G.room[c] === G.room[k]) firm[c] = 1 } }
}

/** Takes away every crossing that ends in no room, or with fewer than BEYOND rooms on one side of it. Returns how many. */
export function prune(G, links, graph) {
  const { nodes, ways, built } = graph, to = nodes.map(() => [])
  for (const w of ways) { to[w.a].push(w.b); to[w.b].push(w.a) }
  /** Whether `least` rooms are walked to from room s with crossing i taken away. */
  const leads = (s, i, least) => {
    const seen = new Set([s]), q = [s]
    let n = 0
    while (q.length) {
      const c = q.pop(), on = (d) => { if (!seen.has(d)) { seen.add(d); q.push(d) } }
      if (nodes[c].area >= 30 && ++n >= least) return true
      to[c].forEach(on); built.forEach((l, j) => { if (j !== i && l.a >= 0 && l.b >= 0) { if (l.a === c) on(l.b); if (l.b === c) on(l.a) } })
    }
    return false
  }
  let cut = 0
  for (let more = true; more;) {
    more = false
    for (let i = links.length - 1; i >= 0; i--) {
      const { a, b } = built[i], wet = links[i].kind === 'log' || links[i].kind === 'plank', least = BEYOND[wet ? 0 : 1]
      if (a >= 0 && b >= 0 && leads(a, i, least) && leads(b, i, least)) continue
      links.splice(i, 1); built.splice(i, 1); cut++; more = true
    }
  }
  return cut
}

/** Takes away the crossing that falls furthest short of what it has to save (SAVES) while one does, and returns how many. What one saves: the walk between its ends by every other way, drop, slide and crossing, less its own, the longer way round of the two directions; none is taken that is the only way either way. */
export function cull(G, links, graph) {
  const { nodes, built } = graph, n = nodes.length, len = (p) => { let l = 0; for (let i = 3; i < p.length; i += 3) l += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]); return l }
  const fixed = nodes.map(() => [])
  for (const w of graph.ways) if (w.a >= 0 && w.b >= 0) { const l = len(w.pts); fixed[w.a].push(w.b, l); fixed[w.b].push(w.a, l) }
  for (const w of [...graph.drops, ...graph.slides]) if (w.a >= 0 && w.b >= 0) fixed[w.a].push(w.b, len(w.pts))
  const dist = new Float64Array(n), done = new Uint8Array(n)
  const walk = (from, to, skip) => {
    dist.fill(Infinity); done.fill(0); dist[from] = 0
    for (;;) {
      let u = -1
      for (let v = 0; v < n; v++) if (!done[v] && dist[v] < Infinity && (u < 0 || dist[v] < dist[u])) u = v
      if (u < 0 || u === to) return dist[to]
      done[u] = 1
      const go = (v, l) => { if (dist[u] + l < dist[v]) dist[v] = dist[u] + l }
      for (let i = 0; i < fixed[u].length; i += 2) go(fixed[u][i], fixed[u][i + 1])
      built.forEach((b, i) => { if (i !== skip && b.a >= 0 && b.b >= 0) { if (b.a === u) go(b.b, b.len); if (b.b === u) go(b.a, b.len) } })
    }
  }
  for (const b of built) b.len = len(b.pts)
  // What one saves only grows as others go, so the least known is the worst if it still is when looked at again.
  const spare = (i) => { const b = built[i]; return b.a < 0 || b.b < 0 ? Infinity : Math.max(walk(b.a, b.b, i), walk(b.b, b.a, i)) - b.len - SAVES(links[i].kind, sizeOf(links[i])) }, known = built.map((_, i) => spare(i))
  let cut = 0
  for (;;) {
    let worst = -1
    known.forEach((s, i) => { if (s < 0 && (worst < 0 || s < known[worst])) worst = i })
    if (worst < 0) return cut
    const now = spare(worst)
    if (now > known[worst]) { known[worst] = now; continue }
    for (const l of [links, built, known]) l.splice(worst, 1)
    cut++
  }
}

/** Walking distance (m, over a coarse net of home ground and the crossings on it) from cell `from` to cell `to`, or `most` where it is further. span(l) adds a crossing. */
function walker(G, Z, R) {
  const C = 4, cw = Math.ceil(G.w / C), ch = Math.ceil(G.h / C), n = cw * ch, dist = new Float32Array(n), seen = new Int32Array(n).fill(-1)
  // Coarse cells join where the fine cells between their centres are walked.
  const cen = (c) => { const i = (c % cw) * C + 2, j = Math.floor(c / cw) * C + 2; return i < G.w - 1 && j < G.h - 1 ? j * G.w + i : 0 }
  const zone = (k) => { const z = Z.of[k]; return z >= 0 && R.home[z] ? z : -1 }
  const open = (a, b, step) => { const ka = cen(a); for (let t = 0; t <= C; t++) if (Z.of[ka + t * step] !== Z.of[ka] || Math.abs(G.y[ka + t * step] - G.y[ka + Math.max(0, t - 1) * step]) > 0.95) return false; return zone(ka) >= 0 }
  const E = new Uint8Array(n), S = new Uint8Array(n)
  for (let j = 0; j < ch - 2; j++) for (let i = 0; i < cw - 2; i++) { const c = j * cw + i; E[c] = open(c, c + 1, 1) ? 1 : 0; S[c] = open(c, c + cw, G.w) ? 1 : 0 }
  let tag = 0
  const at = (k) => { const i = Math.floor((k % G.w) / C), j = Math.floor(Math.floor(k / G.w) / C); for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) { const c = (j + b) * cw + i + a; if (E[c] || S[c] || E[c - 1] || S[c - cw]) { const d = G.y[cen(c)] - G.y[k]; if (Math.abs(d) < 2.2) return c } } return -1 }
  const over = new Map(), walk = (from, to, most) => {
    const a = at(from), b = at(to)
    if (a < 0 || b < 0) return 0
    tag++
    const rings = [[a]], end = most / 0.85 / (C * RES)
    for (let d = 0; d < rings.length && d <= end; d++) for (const c of rings[d] ?? []) {
      if (seen[c] === tag) continue
      seen[c] = tag
      if (c === b) return d * C * RES * 0.85
      const next = (rings[d + 1] ??= [])
      if (E[c]) next.push(c + 1)
      if (E[c - 1]) next.push(c - 1)
      if (S[c]) next.push(c + cw)
      if (S[c - cw]) next.push(c - cw)
      for (const [q, steps] of over.get(c) ?? []) (rings[d + steps] ??= []).push(q)
    }
    return most
  }
  walk.span = (l) => { const a = at(l.ka), b = at(l.kb), steps = Math.max(1, Math.round(sizeOf(l) / (C * RES))); if (a < 0 || b < 0) return; for (const [p, q] of [[a, b], [b, a]]) { if (!over.has(p)) over.set(p, []); over.get(p).push([q, steps]) } }
  return walk
}

/** The cliffs worth a path up: between two rooms side by side, both reached from the start, a long walk from one to the other (ROUND: where the plan joins them, and where it does not). [{ hi, lo }], the longest walk first. */
export function unmade(G, E, Z, R, links) {
  const { w, y, room } = G, at = new Map(), walk = walker(G, Z, R), out = [], home = (k) => Z.of[k] >= 0 && R.home[Z.of[k]] === 1
  const look = (e, least) => {
    const [hi, lo] = y[E.a[e]] > y[E.b[e]] ? [E.a[e], E.b[e]] : [E.b[e], E.a[e]], step = hi - lo
    if (y[hi] - y[lo] < 4 || !home(hi) || !home(lo)) return
    const round = walk(hi + 4 * step, lo - 4 * step, 780)
    if (round >= least) out.push({ hi, lo, round })
  }
  for (let e = 0; e < E.n; e++) { const k = `${room[E.a[e]]}:${room[E.b[e]]}`; if (!at.has(k)) at.set(k, []); at.get(k).push(e) }
  for (const l of links) {
    let best = null, bd = 8
    for (const e of at.get(`${Math.min(l.a, l.b)}:${Math.max(l.a, l.b)}`) ?? []) { const [x, z] = px(G, E.a[e]), d = Math.hypot(x - l.ax, z - l.az); if (d < bd) { bd = d; best = e } }
    if (best !== null) look(best, ROUND[0])
  }
  for (const list of at.values()) if (list.length * RES >= 8) look(list[list.length >> 1], ROUND[1])
  return out.sort((a, b) => b.round - a.round)
}

/** The ladders up from the slabs of `pegs` (crossings), one to each that has a wall for it. */
export function rungs(G, E, pegs, firm, open) {
  const best = new Map()
  for (const c of spots(G, E, open, (a, b) => pegs.has(G.room[a]) || pegs.has(G.room[b]), HIGHEST)) { const s = pegs.has(G.room[c.a]) ? G.room[c.a] : G.room[c.b]; if (c.kind === 'ladder' && pegs.has(G.room[c.dn]) && (!best.has(s) || c.v < best.get(s).v)) best.set(s, c) }
  return [...best.values()].map((c) => build(G, c, firm))
}

/** What a tunnel between cells a and b is bored by (built.js). */
const bore = (G, a, b) => { const [ax, az] = px(G, a), [bx, bz] = px(G, b), len = Math.hypot(bx - ax, bz - az); return { ax, ay: G.y[a], az, bx, by: G.y[b], bz, len, dx: (bx - ax) / len, dz: (bz - az) / len, half: 1.8 + 0.7 * noise(G, a, 13), tall: 3.6 + 0.8 * noise(G, a, 14), seed: hash2(a % 4096, b % 4096, G.S) & 1023 } }
/** Whether rock holds all round a bore: it breaks through no floor over it, nor out into the open between its mouths. */
function holds(G, l) {
  let bare = 0
  for (let t = 0; t <= l.len; t += RES) {
    const [off, floor, wide, tall] = section(l, t)
    for (let s = -wide; s <= wide; s += RES) {
      const k = Math.round((l.az + l.dz * t + l.dx * (s + off) - G.z0) / RES) * G.w + Math.round((l.ax + l.dx * t - l.dz * (s + off) - G.x0) / RES), over = G.y[k] - floor
      if (over > 1 ? over < tall * Math.sqrt(1 - (s / wide) ** 2) + ROOF : over < -1.5 && t > 3 && t < l.len - 3) bare++
    }
  }
  return bare * RES * RES <= BARE
}
/** Every place a link could stand: ladders up walls, rope bridges and arches over gaps, tunnels through high ground. ok(a, b) says whether a link may join cells a and b. */
function spots(G, E, open, ok, highest) {
  const { w, h, y, wl, room } = G, out = [], stand = (k) => k >= 0 && open[k] >= 2.5 / RES
  const ray = (k, dx, dz, t) => { const i = Math.round((k % w) + (dx * t) / RES), j = Math.round(Math.floor(k / w) + (dz * t) / RES); return i > 2 && j > 2 && i < w - 3 && j < h - 3 ? j * w + i : -1 }
  const add = (c) => { if (stand(c.a) && stand(c.b) && ok(c.a, c.b)) out.push(c) }
  for (let e = 0; e < E.n; e++) {
    if (Math.abs(E.q[e]) !== 2 || E.free[e]) continue
    const up = y[E.a[e]] > y[E.b[e]] ? E.a[e] : E.b[e], dn = up === E.a[e] ? E.b[e] : E.a[e]
    // The wall's way out, from the ledges about this one.
    let nx = 0, nz = 0
    for (let p = E.near.at[e]; p < E.near.at[e + 1]; p++) { const f = E.near.list[p], s = y[E.a[f]] > y[E.b[f]] ? 1 : -1; nx += s * ((E.b[f] % w) - (E.a[f] % w)); nz += s * (Math.floor(E.b[f] / w) - Math.floor(E.a[f] / w)) }
    const l = Math.hypot(nx, nz)
    if (l < 4) continue
    nx /= l; nz /= l
    const tall = y[up] - y[dn], v = noise(G, up, 12)
    // A ladder: a plain wall, floor before it and behind.
    if (tall >= 4.3 && tall <= highest) { const a = ray(dn, nx, nz, 1.5), b = ray(up, -nx, -nz, 1.5); if (a >= 0 && b >= 0 && Math.abs(y[a] - y[dn]) < 0.8 && Math.abs(y[b] - y[up]) < 0.8) add({ kind: 'ladder', a, b, nx, nz, len: tall, v: v + tall / 30, up, dn }) }
    // Over the gap: the far side comes back up to this level.
    for (const turn of FAN) for (let t = 5, low = Infinity, dx = nx * Math.cos(turn) - nz * Math.sin(turn), dz = nx * Math.sin(turn) + nz * Math.cos(turn); t <= WIDEST; t += 0.5) {
      const k = ray(up, dx, dz, t)
      if (k < 0 || room[k] < 0) break
      if (y[k] < y[up] - 3) { low = Math.min(low, y[k] > wl[k] ? y[k] : wl[k]); continue }
      if (low === Infinity) break
      const a = ray(up, -dx, -dz, 1.2), b = ray(up, dx, dz, t + 1.2), clear = Math.min(y[up], y[k]) - low, tilt = Math.abs(y[k] - y[up]) / t, steep = Math.max(0, tilt - TILT.mild)
      if (t >= 8 && a >= 0 && b >= 0 && tilt < TILT.most && Math.abs(y[a] - y[up]) < 0.8 && Math.abs(y[b] - y[k]) < 0.8 && clear > 4.5 + t * 0.07) add({ kind: t <= 30 && clear > 7 && v > 0.55 && !steep ? 'arch' : 'rope', a, b, nx: dx, nz: dz, len: t + 2.4, v: v + t / 60 + 4 * steep, clear, tilt, steep })
      break
    }
    // Through the rock: in at this wall's foot, out where the ground comes down to the same level.
    if (tall >= 5.5) for (let t = 3, cover = 0; t <= 64; t += 0.5) {
      const k = ray(dn, -nx, -nz, t), lie = y[dn]
      if (k < 0 || room[k] < 0) break
      if (y[k] > lie + 5.2 - 0.02 * t) { cover++; continue }
      const a = ray(dn, nx, nz, 1.2), b = ray(dn, -nx, -nz, t + 1.2)
      if (t >= 14 && cover * 0.5 > t - 4 && Math.abs(y[k] - lie) < 0.16 * t && a >= 0 && b >= 0 && Math.abs(y[b] - y[k]) < 0.8 && holds(G, bore(G, a, b))) add({ kind: 'tunnel', a, b, nx: -nx, nz: -nz, len: t + 2.4, v: v + t / 90 })
      break
    }
  }
  // Over a river between low banks: straight across, from the first firm ground on each side.
  const p = G.inland.river?.pts ?? []
  for (let i = 8; i + 8 < p.length; i += 4) {
    const dx = p[i + 4] - p[i - 4], dz = p[i + 5] - p[i - 3], l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l, at = (s) => Math.round((p[i + 1] + nz * s - G.z0) / RES) * w + Math.round((p[i] + nx * s - G.x0) / RES)
    const bank = (side) => { for (let s = p[i + 3]; s <= p[i + 3] + 5; s += 0.5) { const k = at(side * s); if (y[k] > p[i + 2] + 4) return null; if (stand(k) && room[k] >= 0 && !G.stream[k] && y[k] > p[i + 2] + DRY) return { k, s } } return null }, a = bank(-1), b = bank(1)
    if (!a || !b) continue
    const len = a.s + b.s, v = noise(G, a.k, 12)
    if (len <= HOP && Math.abs(y[a.k] - y[b.k]) < 0.2 * len) add({ kind: len <= LOG + 2 ? 'log' : 'plank', a: a.k, b: b.k, nx, nz, len, v: v + len / 60 })
  }
  return out
}
function build(G, c, firm) {
  const { y } = G, [ax, az] = px(G, c.a), [bx, bz] = px(G, c.b), L = deck(G, c.kind, ax, az, bx, bz, c.a, c.b)
  if (c.kind === 'rope') L.sag = c.len * Math.min(lerp(0.03, 0.06, c.v % 1), (TILT.rope - c.tilt) / 4)
  if (c.kind === 'arch') L.rise = clamp(0.42 * c.len, 3, c.clear - 1.5)
  if (c.kind === 'ladder') { const [ux, uz] = px(G, c.up), [dx, dz] = px(G, c.dn); Object.assign(L, { x: (ux + dx) / 2, z: (uz + dz) / 2, nx: c.nx, nz: c.nz, y0: y[c.dn], y1: y[c.up] }) }
  if (c.kind === 'tunnel') { const { len, dx, dz, half, tall, seed } = bore(G, c.a, c.b); Object.assign(L, { len, dx, dz, half, tall, seed }) }
  pad(G, L, firm)
  return L
}

/**
 * Ways onto the mesa tops and other high ground feet alone do not reach, the shortest first, a metre of ladder counting as two of bridge or tunnel. A place of BEYOND rooms or more gets the cheapest link from ground already joined. A smaller one gets none, since that would be a dead end: ascents.js walks up to it, or it is left a lookout nobody climbs.
 */
export function climbs(G, Z, R, E, firm, open) {
  const rooms = roomsIn(G, Z), group = (z) => (R.root[z] >= 0 ? R.root[z] : z), worth = (z) => z >= 0 && (R.kept[z] || Z.size[z] >= SHELF)
  const cand = spots(G, E, open, (a, b) => { const p = Z.of[a], q = Z.of[b]; return worth(p) && worth(q) && group(p) !== group(q) }, HIGHEST)
  for (const c of cand) { c.p = group(Z.of[c.a]); c.q = group(Z.of[c.b]); c.cost = (c.kind === 'ladder' ? 2 * c.len : c.len + 40 * (c.steep ?? 0)) + 4 * noise(G, c.a, 15) }
  cand.sort((a, b) => a.cost - b.cost)
  const held = new Map()
  for (let z = 0; z < Z.size.length; z++) held.set(group(z), (held.get(group(z)) ?? 0) + rooms[z])
  const gone = new Set()
  let tree
  for (let more = true; more;) {
    // The cheapest links that leave nothing apart, less those with too few rooms on one side, over again without the places that fell away.
    more = false
    const root = new Map(), find = (i) => { while (root.has(i)) i = root.get(i); return i }
    tree = cand.filter((c) => { if (gone.has(c.p) || gone.has(c.q)) return false; const a = find(c.p), b = find(c.q); if (a === b) return false; root.set(a, b); return true })
    for (const c of tree) for (const s of [c.p, c.q]) {
      const seen = new Set([s]), q = [s]
      let n = 0
      while (q.length) { const g = q.pop(); n += held.get(g); for (const d of tree) if (d !== c) for (const [u, v] of [[d.p, d.q], [d.q, d.p]]) if (u === g && !seen.has(v)) { seen.add(v); q.push(v) } }
      if (n < BEYOND[1]) { for (const g of seen) gone.add(g); more = true }
    }
  }
  return tree.map((c) => build(G, c, firm))
}

/** Shortcuts between places the start already reaches, wherever near ground is far by path: the one that saves most for what it has to first, each counted by the next. A bridge gives way to a much shorter link that serves its ends nearly as well (INSTEAD). Both ends stand on home ground of two rooms or more, so none leads to a dead end. `had`: the links there are already. */
export function shortcuts(G, Z, R, E, firm, open, had = []) {
  const walk = walker(G, Z, R), rooms = roomsIn(G, Z), home = (k) => Z.of[k] >= 0 && R.home[Z.of[k]] && rooms[Z.of[k]] >= 2, made = []
  for (const l of had) walk.span(l)
  // Of those of a kind within a few metres of each other, one is tried.
  const best = new Map(), few = (c) => { const [x, z] = px(G, c.a); return `${c.kind}:${Math.floor(x / 6)}:${Math.floor(z / 6)}:${Math.round(Math.atan2(c.nz, c.nx) / 0.8)}` }
  for (const c of spots(G, E, open, (a, b) => home(a) && home(b), HIGHEST)) { const id = few(c); if (!best.has(id) || c.v < best.get(id).v) best.set(id, c) }
  const worth = (c) => walk(c.a, c.b, FAR) / (c.len + SAVES(c.kind, c.len) + 300 * (c.steep ?? 0))
  let cand = [...best.values()]
  const seen = cand.length
  for (const c of cand) c.gain = worth(c)
  cand = cand.filter((c) => c.gain >= 1).sort((p, q) => q.gain - p.gain || p.v - q.v)
  const mid = (c) => { const [ax, az] = px(G, c.a), [bx, bz] = px(G, c.b); return [(ax + bx) / 2, (az + bz) / 2] }
  const crowded = (c) => { const [mx, mz] = mid(c); return [...had, ...made].some((m) => Math.hypot((m.ax + m.bx) / 2 - mx, (m.az + m.bz) / 2 - mz) < NEAR) }
  const instead = (c) => {
    const [mx, mz] = mid(c), round = walk(c.a, c.b, FAR), via = (d) => d.len + Math.min(walk(c.a, d.a, round) + walk(d.b, c.b, round), walk(c.a, d.b, round) + walk(d.a, c.b, round))
    const near = cand.filter((d) => d.len <= INSTEAD.len * c.len && Math.hypot(mid(d)[0] - mx, mid(d)[1] - mz) < INSTEAD.reach).sort((p, q) => p.len - q.len)
    return near.find((d) => !crowded(d) && round - via(d) >= INSTEAD.saves * (round - c.len) && worth(d) >= 1)
  }
  // A gain only falls as crossings are added, so the first still as good as the next one's last known is the best.
  while (cand.length) {
    const c = cand.shift()
    if (crowded(c)) continue
    c.gain = worth(c)
    if (c.gain < 1) continue
    if (cand.length && c.gain < cand[0].gain) { let lo = 0, hi = cand.length; while (lo < hi) { const m = (lo + hi) >> 1; if (cand[m].gain >= c.gain) lo = m + 1; else hi = m } cand.splice(lo, 0, c); continue }
    const d = c.kind === 'rope' || c.kind === 'arch' ? instead(c) : null, l = build(G, d ?? c, firm)
    made.push(l); walk.span(l)
    if (d) cand.unshift(c) // looked at again, now that the shorter one stands
  }
  return { made, seen }
}
