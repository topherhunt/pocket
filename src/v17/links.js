// What is built or cut to join v17's ground where feet alone do not (design/pocket/23-terrain-v17.md): fords, planks and logs across water, rope bridges and arches over gaps, ladders up walls, tunnels through rock. All of it is placed on the solved relief, so both ends always stand on real floors. Three-free.
import { hash2, clamp, lerp } from '../v16/noise.js'
import { distances } from './grid.js'
import { RES, WADE, BAR } from './relief.js'

const SWAMP = 4, DESERT = 3
const HOP = 26 // the widest water bridged (m)
const HIGHEST = [8, 6] // the highest ladder (m): to ground nothing else reaches, and for a shortcut
const LOOP = { gap: 70, far: 130 } // shortcuts stand this far apart (m), and each saves a walk of at least `far`
const SHELF = 100 // the smallest high place (m2) worth a link
const BEYOND = [2, 5] // the fewest rooms on each side of a crossing: over a swamp's water, whose hummocks are islands, and anywhere else (00-requirements.md, C75 and C81)
const PER = { rope: 4, arch: 2, ladder: 5, tunnel: 4 } // the most shortcuts of a kind per half square kilometre
const SAVES = 100 // the least walk (m) a crossing saves, unless it is the only way between its ends (00-requirements.md, Crossings)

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
 * Joins the zones water keeps apart, nearest first. A crossing is a plank or a log, but the last way onto a hummock of a single room is a ford instead: a bar of raised bed, since nothing is built to a dead end of one room.
 * Returns the bridges; fords are laid into the relief, and `firm` holds them.
 */
export function crossWater(G, Z, firm) {
  const { w, h, n, y, wl, room } = G, on = new Uint8Array(n)
  for (let k = 0; k < n; k++) on[k] = Z.of[k] >= 0 && Z.size[Z.of[k]] >= 30 ? 1 : 0
  const D = distances(on, w, h), best = new Map(), far = (HOP / RES / 2) ** 2
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    const k = j * w + i
    if (wl[k] <= 0 && room[k] >= 0 && !on[k]) continue // only over a swamp's water, never over a wall's rock
    if (on[k] || D.d[k] > far || G.biome[Math.max(0, room[k])] !== SWAMP || room[k] < 0) continue
    for (const l of [k + 1, k + w]) {
      const a = D.near[k], b = D.near[l], p = Z.of[a], q = Z.of[b]
      if (p === q || p < 0 || q < 0) continue
      const len = Math.hypot((a % w) - (b % w), Math.floor(a / w) - Math.floor(b / w)) * RES
      if (len > HOP || len < 1.5 || Math.abs(y[a] - y[b]) > 0.2 * len) continue
      const id = Math.min(p, q) * Z.size.length + Math.max(p, q), was = best.get(id), v = len + 2 * noise(G, k, 1)
      if (!was || v < was.v) best.set(id, { v, len, a, b, p, q })
    }
  }
  const root = Z.size.map((_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i }
  const picked = [], deg = new Int32Array(Z.size.length), all = [...best.values()].sort((u, v) => u.v - v.v)
  for (const c of all) { const a = find(c.p), b = find(c.q); if (a !== b) { root[a] = b; picked.push(c); deg[c.p]++; deg[c.q]++ } }
  // A second way onto a hummock, where one is near, makes a round of it.
  for (const c of all) if (!picked.includes(c) && c.len < 14 && (deg[c.p] === 1 || deg[c.q] === 1) && picked.length < all.length) { picked.push(c); deg[c.p]++; deg[c.q]++ }
  const rooms = roomsIn(G, Z), bridges = []
  for (const c of picked) {
    const dead = (deg[c.p] === 1 && rooms[c.p] < 2) || (deg[c.q] === 1 && rooms[c.q] < 2), v = noise(G, c.a, 2)
    if (dead || (c.len < 9 && v < 0.3)) { ford(G, c.a, c.b, firm); continue }
    const [ax, az] = px(G, c.a), [bx, bz] = px(G, c.b), dx = (bx - ax) / c.len, dz = (bz - az) / c.len
    const back = (k, x, z, by) => (Z.of[Math.round((z + dz * by - G.z0) / RES) * w + Math.round((x + dx * by - G.x0) / RES)] === Z.of[k] ? by : 0), s = back(c.a, ax, az, -0.8), t = back(c.b, bx, bz, 0.8) // an end rests a little way in, where its bank is that wide
    bridges.push(deck(G, c.len <= 11 && v > 0.55 ? 'log' : 'plank', ax + dx * s, az + dz * s, bx + dx * t, bz + dz * t, c.a, c.b))
  }
  for (const b of bridges) pad(G, b, firm)
  return bridges
}
/** A wandering bar between two cells, its crest a shallow wade under the water. */
function ford(G, a, b, firm) {
  const { w, y, wl, room } = G, [ax, az] = px(G, a), [bx, bz] = px(G, b), len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len, nz = (bx - ax) / len, side = (noise(G, a, 3) - 0.5) * 0.3 * len, R = 5
  const reach = len / 2 + R + Math.abs(side), mi = Math.round(((ax + bx) / 2 - G.x0) / RES), mj = Math.round(((az + bz) / 2 - G.z0) / RES), rc = Math.ceil(reach / RES)
  for (let j = mj - rc; j <= mj + rc; j++) for (let i = mi - rc; i <= mi + rc; i++) {
    const k = j * w + i, x = G.x0 + i * RES, z = G.z0 + j * RES, t = clamp(((x - ax) * (bx - ax) + (z - az) * (bz - az)) / (len * len), 0, 1)
    if (room[k] < 0 || wl[k] <= 0) continue
    const off = side * 4 * t * (1 - t), d = Math.hypot(x - lerp(ax, bx, t) - nx * off, z - lerp(az, bz, t) - nz * off), half = 1.6 + 1.1 * noise(G, Math.floor(j / 6) * 6 * w + Math.floor(i / 6) * 6, 4)
    const top = lerp(Math.min(y[a], wl[k] + 0.3), Math.min(y[b], wl[k] + 0.3), t), crest = Math.min(top, wl[k] - 0.45 * Math.sin(Math.PI * t)), bed = crest - Math.max(0, d - half) * 0.36, v = wl[k] - bed <= BAR[0] || wl[k] - bed >= BAR[1] ? bed : wl[k] - (wl[k] - bed < WADE ? BAR[0] : BAR[1])
    if (v > y[k]) { y[k] = v; if (d < half) firm[k] = 1 }
  }
}
const deck = (G, kind, ax, az, bx, bz, ka, kb, more = {}) => {
  const c = (x, z) => Math.round((z - G.z0) / RES) * G.w + Math.round((x - G.x0) / RES), A = c(ax, az), B = c(bx, bz), v = noise(G, ka, 5)
  return { kind, ax, ay: G.y[A], az, bx, by: G.y[B], bz, ka: A, kb: B, w: kind === 'log' ? 1.1 + 0.5 * v : kind === 'arch' ? 1.5 + 1.5 * v : 1.4 + 0.5 * v, low: G.wl[A] > 0, water: Math.max(G.wl[ka], G.wl[kb]), sag: 0, ...more }
}
/** The ground under a link's ends stays as it is from here on. */
function pad(G, l, firm, r = 1.6) {
  for (const k of [l.ka, l.kb]) { const R = Math.ceil(r / RES); for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const c = k + b * G.w + a; if (a * a + b * b <= R * R && G.room[c] === G.room[k]) firm[c] = 1 } }
}

/** Takes away every crossing that ends in no room, or with fewer than BEYOND rooms on one side of it, and lays a ford in place of one over a swamp's water. Returns how many. */
export function prune(G, links, graph, firm) {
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
      const [l] = links.splice(i, 1)
      built.splice(i, 1); cut++; more = true
      if (wet) ford(G, l.ka, l.kb, firm)
    }
  }
  return cut
}

/** Takes away the crossing that saves least while one saves under SAVES, and returns how many. What one saves: the walk between its ends by every other way, drop, slide and crossing, less its own, the longer way round of the two directions; none is taken that is the only way either way. A wet one taken leaves a ford, as in prune(). */
export function cull(G, links, graph, firm) {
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
  let cut = 0
  for (;;) {
    let worst = -1, least = SAVES
    built.forEach((b, i) => { if (b.a < 0 || b.b < 0) return; const s = Math.max(walk(b.a, b.b, i), walk(b.b, b.a, i)) - b.len; if (s < least) { least = s; worst = i } })
    if (worst < 0) return cut
    const [l] = links.splice(worst, 1)
    built.splice(worst, 1); cut++
    if (l.kind === 'log' || l.kind === 'plank') ford(G, l.ka, l.kb, firm)
  }
}

/** Walking distance (m, over a coarse net of home ground) from cell `from` to cell `to`, or Infinity past `most`. */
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
  return (from, to, most) => {
    const a = at(from), b = at(to)
    if (a < 0 || b < 0) return 0
    tag++
    let ring = [a], d = 0
    seen[a] = tag
    while (ring.length && d <= most) {
      const next = []
      for (const c of ring) { if (c === b) return d * 0.85; for (const [q, ok] of [[c + 1, E[c]], [c - 1, E[c - 1]], [c + cw, S[c]], [c - cw, S[c - cw]]]) if (ok && seen[q] !== tag) { seen[q] = tag; next.push(q) } }
      ring = next; d += C * RES
    }
    return Infinity
  }
}

/** The plan's links that the ground does not make: between two rooms side by side at a cliff, both reached from the start, with LOOP.far or more to walk from one to the other. [{ hi, lo }], the longest walk first. */
export function unmade(G, E, Z, R, links) {
  const { w, y, room } = G, at = new Map(), walk = walker(G, Z, R), out = [], home = (k) => Z.of[k] >= 0 && R.home[Z.of[k]] === 1
  for (let e = 0; e < E.n; e++) { const k = `${room[E.a[e]]}:${room[E.b[e]]}`; if (!at.has(k)) at.set(k, []); at.get(k).push(e) }
  for (const l of links) {
    let best = null, bd = 8
    for (const e of at.get(`${Math.min(l.a, l.b)}:${Math.max(l.a, l.b)}`) ?? []) { const [x, z] = px(G, E.a[e]), d = Math.hypot(x - l.ax, z - l.az); if (d < bd) { bd = d; best = e } }
    if (best === null) continue
    const [hi, lo] = y[E.a[best]] > y[E.b[best]] ? [E.a[best], E.b[best]] : [E.b[best], E.a[best]], step = hi - lo
    if (y[hi] - y[lo] < 4 || !home(hi) || !home(lo)) continue
    const round = walk(hi + 4 * step, lo - 4 * step, 6 * LOOP.far)
    if (round >= LOOP.far) out.push({ hi, lo, round })
  }
  return out.sort((a, b) => b.round - a.round)
}

/** The ladders up from the slabs of `pegs` (crossings), one to each that has a wall for it. */
export function rungs(G, E, pegs, firm, open) {
  const best = new Map()
  for (const c of spots(G, E, open, (a, b) => pegs.has(G.room[a]) || pegs.has(G.room[b]), 1, HIGHEST[1])) { const s = pegs.has(G.room[c.a]) ? G.room[c.a] : G.room[c.b]; if (c.kind === 'ladder' && pegs.has(G.room[c.dn]) && (!best.has(s) || c.v < best.get(s).v)) best.set(s, c) }
  return [...best.values()].map((c) => build(G, c, firm))
}

/** Every place a link could stand: ladders up walls, rope bridges and arches over gaps, tunnels through high ground. ok(a, b) says whether a link may join cells a and b. A share of the ledges is tried. */
function spots(G, E, open, ok, share, highest) {
  const { w, h, y, wl, room } = G, out = [], stand = (k) => k >= 0 && open[k] >= 2.5 / RES
  const ray = (k, dx, dz, t) => { const i = Math.round((k % w) + (dx * t) / RES), j = Math.round(Math.floor(k / w) + (dz * t) / RES); return i > 2 && j > 2 && i < w - 3 && j < h - 3 ? j * w + i : -1 }
  const add = (c) => { if (stand(c.a) && stand(c.b) && ok(c.a, c.b)) out.push(c) }
  for (let e = 0; e < E.n; e++) {
    if (Math.abs(E.q[e]) !== 2 || E.free[e] || noise(G, E.a[e], 11) > share) continue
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
    for (let t = 5, low = Infinity; t <= 46; t += 0.5) {
      const k = ray(up, nx, nz, t)
      if (k < 0 || room[k] < 0) break
      if (y[k] < y[up] - 3) { low = Math.min(low, y[k] > wl[k] ? y[k] : wl[k]); continue }
      if (low === Infinity) break
      const a = ray(up, -nx, -nz, 1.2), b = ray(up, nx, nz, t + 1.2), clear = Math.min(y[up], y[k]) - low
      if (t >= 8 && a >= 0 && b >= 0 && Math.abs(y[k] - y[up]) < 0.14 * t && Math.abs(y[a] - y[up]) < 0.8 && Math.abs(y[b] - y[k]) < 0.8 && clear > 4.5 + t * 0.07) add({ kind: t <= 30 && clear > 7 && v > 0.55 ? 'arch' : 'rope', a, b, nx, nz, len: t + 2.4, v: v + t / 60, clear })
      break
    }
    // Through the rock: in at this wall's foot, out where the ground comes down to the same level.
    if (tall >= 5.5) for (let t = 3, cover = 0; t <= 64; t += 0.5) {
      const k = ray(dn, -nx, -nz, t), lie = y[dn]
      if (k < 0 || room[k] < 0) break
      if (y[k] > lie + 5.2 - 0.02 * t) { cover++; continue }
      const a = ray(dn, nx, nz, 1.2), b = ray(dn, -nx, -nz, t + 1.2)
      if (t >= 14 && cover * 0.5 > t - 4 && Math.abs(y[k] - lie) < 0.16 * t && b >= 0 && Math.abs(y[b] - y[k]) < 0.8) add({ kind: 'tunnel', a, b, nx: -nx, nz: -nz, len: t + 2.4, v: v + t / 90 })
      break
    }
  }
  return out
}
function build(G, c, firm) {
  const { y } = G, [ax, az] = px(G, c.a), [bx, bz] = px(G, c.b), L = deck(G, c.kind, ax, az, bx, bz, c.a, c.b)
  if (c.kind === 'rope') L.sag = c.len * lerp(0.03, 0.06, c.v % 1)
  if (c.kind === 'arch') L.rise = clamp(0.42 * c.len, 3, c.clear - 1.5)
  if (c.kind === 'ladder') { const [ux, uz] = px(G, c.up), [dx, dz] = px(G, c.dn); Object.assign(L, { x: (ux + dx) / 2, z: (uz + dz) / 2, nx: c.nx, nz: c.nz, y0: y[c.dn], y1: y[c.up] }) }
  if (c.kind === 'tunnel') { const l = Math.hypot(bx - ax, bz - az); Object.assign(L, { len: l, dx: (bx - ax) / l, dz: (bz - az) / l, half: 1.8 + 0.7 * noise(G, c.a, 13), tall: 3.6 + 0.8 * noise(G, c.a, 14), seed: hash2(c.a % 4096, c.b % 4096, G.S) & 1023 }) }
  pad(G, L, firm)
  return L
}

/**
 * Ways onto the mesa tops and other high ground feet alone do not reach, a bridge before a ladder and a short ladder before a tall one. A place of BEYOND rooms or more gets the cheapest link from ground already joined. A smaller one gets none, since that would be a dead end: ascents.js walks up to it, or it is left a lookout nobody climbs.
 */
export function climbs(G, Z, R, E, firm, open) {
  const rooms = roomsIn(G, Z), group = (z) => (R.root[z] >= 0 ? R.root[z] : z), worth = (z) => z >= 0 && (R.kept[z] || Z.size[z] >= SHELF)
  const cand = spots(G, E, open, (a, b) => { const p = Z.of[a], q = Z.of[b]; return worth(p) && worth(q) && group(p) !== group(q) }, 1, HIGHEST[0])
  for (const c of cand) { c.p = group(Z.of[c.a]); c.q = group(Z.of[c.b]); c.cost = (c.kind === 'ladder' ? 6 + c.len : c.kind === 'tunnel' ? 8 + c.len / 3 : c.len / 3) + 4 * noise(G, c.a, 15) }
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

/** Shortcuts between places the start already reaches, each where the walk round is long. Both ends stand on home ground of two rooms or more, so none leads to a dead end. `had`: the links there are already. */
export function shortcuts(G, Z, R, E, firm, open, had = []) {
  const walk = walker(G, Z, R), rooms = roomsIn(G, Z), home = (k) => Z.of[k] >= 0 && R.home[Z.of[k]] && rooms[Z.of[k]] >= 2
  const cand = spots(G, E, open, (a, b) => home(a) && home(b), 0.25, HIGHEST[1])
  const area = Z.size.reduce((s, v, i) => s + (R.home[i] ? v : 0), 0) / 5e5, left = Object.fromEntries(Object.entries(PER).map(([k, v]) => [k, Math.max(1, Math.round(v * area))])), made = []
  for (const c of cand.sort((p, q) => p.v - q.v)) {
    if (!left[c.kind]) continue
    const [ax, az] = px(G, c.a), [bx, bz] = px(G, c.b), mx = (ax + bx) / 2, mz = (az + bz) / 2
    if ([...had, ...made].some((m) => Math.hypot((m.ax + m.bx) / 2 - mx, (m.az + m.bz) / 2 - mz) < LOOP.gap)) continue
    if (walk(c.a, c.b, LOOP.far) < LOOP.far) continue
    left[c.kind]--; made.push(build(G, c, firm))
  }
  return { made, seen: cand.length }
}
