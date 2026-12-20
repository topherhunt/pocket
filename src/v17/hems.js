// The skirts on the sides of v17's tiles: how deep each must hang to close the seam against every other level it may meet, and whether it does (design/pocket/23-terrain-v17.md, Triangles). Three-free.
import { clamp } from '../v16/noise.js'

const BIN = 4, REACH = 24, MARGIN = 0.1 // segments are filed by this many metres; the deepest a skirt hangs (m); and how far past the other level's rock it goes (m)
const FINE = 0.04 // and how far apart what is still open is measured, to be filled (m)
const EVERY = 0.4 // how far apart along an edge its depth is found (m)

/** A level's outline where the plane of a tile side cuts it: segments [u0, y0, u1, y1] with the rock on one side, filed by u. */
const outline = () => ({ bins: new Map(), seen: new Set() })
function file(o, s) {
  for (let b = Math.floor(Math.min(s[0], s[2]) / BIN); b <= Math.floor(Math.max(s[0], s[2]) / BIN); b++) { const l = o.bins.get(b); if (l) l.push(s); else o.bins.set(b, [s]) }
}
/** Files a skirt's triangle [u, y, u, y, u, y] as the edges are. */
function drape(skirts, T) {
  for (let b = Math.floor(Math.min(T[0], T[2], T[4]) / BIN); b <= Math.floor(Math.max(T[0], T[2], T[4]) / BIN); b++) { const l = skirts.get(b); if (l) l.push(T); else skirts.set(b, [T]) }
}
/** The heights at which a vertical line at u meets the outline, highest first: rock under the first, air under the second, and so on. */
function column(o, u) {
  const out = []
  for (const s of o.bins.get(Math.floor(u / BIN)) ?? []) if (s[0] <= u !== s[2] <= u) out.push(s[1] + ((s[3] - s[1]) * (u - s[0])) / (s[2] - s[0]))
  return out.sort((a, b) => b - a)
}
const inside = (ys, y) => { let n = 0; while (n < ys.length && ys[n] > y) n++; return n % 2 === 1 }
/** The distances at which a ray from (u, y) along (du, dy) meets the outline within REACH, nearest first. */
function meets(o, u, y, du, dy) {
  const out = new Set(), end = u + du * REACH
  for (let b = Math.floor(Math.min(u, end) / BIN); b <= Math.floor(Math.max(u, end) / BIN); b++) for (const s of o.bins.get(b) ?? []) {
    const eu = s[2] - s[0], ey = s[3] - s[1], det = du * ey - dy * eu
    if (Math.abs(det) < 1e-12) continue
    const au = s[0] - u, ay = s[1] - y, t = (au * ey - ay * eu) / det, q = (au * dy - ay * du) / det
    if (t > 1e-4 && t < REACH && q >= 0 && q < 1) out.add(t)
  }
  return [...out].sort((a, b) => a - b)
}

/** Gives every tile `hem`: for each of its sides (tiles.js SIDES) a Map from a vertex on it to [along the side, up], where its skirt ends. It runs in the side's own plane into the tile's rock, as deep as any other level cut by that plane has air there; no entry: none needs it. And `fill`: for each side, quads [u, high, low, u, high, low] over what the skirts leave open where they fan apart at a fold. levels: each level's tiles, finest first; sizes: their metres. */
export function hang(levels, sizes, sides) {
  const planes = new Map(), point = (u, y) => `${Math.round(u * 1e4)},${Math.round(y * 1e4)}`
  levels.forEach((tiles, l) => tiles.forEach((t) => {
    const size = sizes[l]
    t.hem = sides.map(() => new Map()); t.fill = sides.map(() => [])
    const own = sides.map(() => [])
    // Only the mesh's open edges, as tiles.js pack finds them: one between two faces of the tile that lies in the plane gets no skirt.
    const open = new Map()
    for (let i = 0; i < t.idx.length; i++) { const a = t.idx[i], b = t.idx[i % 3 === 2 ? i - 2 : i + 1], g = t.geo[a], h = t.geo[b], k = g < h ? `${g},${h}` : `${h},${g}`; open.set(k, open.has(k) ? null : [a, b]) }
    for (const e of open.values()) {
      if (!e) continue
      const [a, b] = e
      sides.forEach(([ax, far], k) => { const c = (ax ? t.z : t.x) + far * size; if (Math.abs(t.pos[a * 3 + ax] - c) < 1e-3 && Math.abs(t.pos[b * 3 + ax] - c) < 1e-3) own[k].push([a, b]) })
    }
    sides.forEach(([ax, far], k) => {
      const c = (ax ? t.z : t.x) + far * size, key = `${ax},${c}`, w = 2 - ax
      let L = planes.get(key)
      if (!L) planes.set(key, L = { levels: levels.map(() => null) })
      const o = L.levels[l] ??= { ...outline(), turn: new Map(), deep: new Map(), hems: [], tiles: [] }, side = { u: ax ? t.x : t.z, far, size, fill: t.fill[k], skirts: new Map() }
      o.tiles.push(side)
      for (const [a, b] of own[k]) {
        // An edge of one tile runs the other way in its neighbour; it is kept as the tile on the plane's greater side has it.
        const [p, q] = far ? [b, a] : [a, b], s = [t.pos[p * 3 + w], t.pos[p * 3 + 1], t.pos[q * 3 + w], t.pos[q * 3 + 1]], from = point(s[0], s[1]), to = point(s[2], s[3]), id = `${from},${to}`
        o.hems.push([side, t.hem[k], a, from === to ? null : far ? to : from, b, from === to ? null : far ? from : to])
        if (from === to || o.seen.has(id)) continue
        o.seen.add(id); file(o, s)
        // Into the rock: the edge turned a quarter, which way round depends on the axis. The longer edge at a point counts for more, so a tiny fold does not turn its skirt.
        const n = ax ? [s[1] - s[3], s[2] - s[0]] : [s[3] - s[1], s[0] - s[2]]
        for (const e of [from, to]) { const r = o.turn.get(e) ?? [0, 0]; r[0] += n[0]; r[1] += n[1]; o.turn.set(e, r) }
      }
    })
  }))
  for (const { levels: L } of planes.values()) for (const o of L) {
    if (!o) continue
    for (const r of o.turn.values()) { const m = Math.hypot(...r); if (m > 1e-6) { r[0] /= m; r[1] /= m } }
    const others = L.filter((p) => p && p !== o && p.seen.size)
    if (others.length) for (const id of o.seen) {
      const [u0, y0, u1, y1] = id.split(',').map((v) => v / 1e4), from = point(u0, y0), to = point(u1, y1), A = o.turn.get(from), B = o.turn.get(to)
      const n = Math.max(3, Math.ceil(Math.hypot(u1 - u0, y1 - y0) / EVERY))
      let need = 0
      for (let i = 0; i <= n; i++) {
        const t = clamp(i / n, 0.02, 0.98)
        let du = A[0] + (B[0] - A[0]) * t, dy = A[1] + (B[1] - A[1]) * t
        const m = Math.hypot(du, dy); if (m < 1e-6) continue
        du /= m; dy /= m
        const u = u0 + (u1 - u0) * t, y = y0 + (y1 - y0) * t, out = meets(o, u, y, du, dy)[0] ?? REACH
        for (const p of others) {
          const ys = column(p, u + du * 0.002); if (!ys.length) continue
          let rock = inside(ys, y + dy * 0.002)
          for (const d of [...meets(p, u, y, du, dy).filter((d) => d < out), out]) { if (!rock) need = Math.max(need, Math.min(out, d + MARGIN) / Math.max(m, 0.6)); rock = !rock }
        }
      }
      if (need) for (const e of [from, to]) o.deep.set(e, Math.max(o.deep.get(e) ?? 0, need))
    }
    // An end is held to the eighth of its tile's size past its sides that a packed position can reach (tiles.js pack).
    for (const [{ u, size, skirts }, hem, ...ends] of o.hems) {
      const P = []
      for (let i = 0; i < 4; i += 2) { const key = ends[i + 1]; if (!key) break; const d = o.deep.get(key) ?? 0, r = o.turn.get(key), [x, y] = key.split(',').map((v) => v / 1e4), h = [clamp(x + r[0] * d, u - size / 8, u + size * 1.125) - x, r[1] * d]; if (d) hem.set(ends[i], h); P.push([x, y], [x + h[0], y + h[1]]) }
      if (P.length) { drape(skirts, [...P[2], ...P[0], ...P[1]]); drape(skirts, [...P[2], ...P[1], ...P[3]]) }
    }
  }
  // What is open still, each side of each tile with only its own skirts: its neighbour splits the same quad the other way.
  for (const { levels: L } of planes.values()) for (const o of L) for (const p of L) if (o && p && o !== p) for (const a of o.tiles) for (const b of p.tiles) {
    const u0 = Math.max(a.u, b.u), u1 = Math.min(a.u + a.size, b.u + b.size), open = []
    if (a.far === b.far || u0 >= u1) continue
    gaps({ o, skirts: a.skirts }, { o: p, skirts: b.skirts }, u0, u1, FINE, () => true, (u, top, low, mine) => { if (mine) open.push([u, top, low]) })
    for (const [u, top, low] of open) {
      const l = u - FINE / 2, r = u + FINE / 2
      a.fill.push([l, top, low, r, top, low]); drape(a.skirts, [l, top, l, low, r, top]); drape(a.skirts, [r, top, l, low, r, low])
    }
  }
}

/** What can be seen through of the seam between two levels, where a plane cuts both: rock in one and air in the other, with neither's skirt over it. { m2, worst: { tall, u, y } }. a, b: { o: an outline, skirts: triangles [u, y, u, y, u, y], filed as its edges are }; open(u, high, low, whether the rock is a's) hears of each. */
function gaps(a, b, u0, u1, step, looked, open) {
  const worst = { tall: 0, u: 0, y: 0 }
  let m2 = 0
  for (let u = u0 + step / 2; u < u1; u += step) {
    if (!looked(u)) continue
    const A = column(a.o, u), B = column(b.o, u)
    if (!A.length || !B.length) continue
    const over = []
    for (const k of [a, b]) for (const t of k.skirts.get(Math.floor(u / BIN)) ?? []) {
      let lo = Infinity, hi = -Infinity
      for (let q = 0; q < 6; q += 2) { const r = (q + 2) % 6, p = t[q], s = t[r]; if (p <= u !== s <= u) { const y = t[q + 1] + ((t[r + 1] - t[q + 1]) * (u - p)) / (s - p); lo = Math.min(lo, y); hi = Math.max(hi, y) } }
      if (hi > lo) over.push([lo, hi])
    }
    over.sort((p, q) => q[1] - p[1])
    const ys = [...A, ...B].sort((p, q) => q - p)
    for (let i = 0; i + 1 < ys.length; i++) {
      const mid = (ys[i] + ys[i + 1]) / 2
      if (ys[i] - ys[i + 1] < 1e-6 || inside(A, mid) === inside(B, mid)) continue
      let top = ys[i]
      const bare = (to) => { const h = top - Math.max(to, ys[i + 1]); if (h > 0.02) { open?.(u, top, top - h, inside(A, mid)); m2 += h * step; if (h > worst.tall) Object.assign(worst, { tall: h, u, y: top - h / 2 }) } }
      for (const [lo, hi] of over) { if (hi < ys[i + 1]) break; if (hi < top) bare(hi); top = Math.min(top, lo) }
      if (top > ys[i + 1]) bare(ys[i + 1])
    }
  }
  return { m2, worst }
}

/** The seams of a pack's tiles as they are drawn: every stretch where two levels may meet, each pair as the tiles on either side have it. { m2, list: [{ m2, tall, at: [x, y, z], l, m }] }, tallest first. held(x, z): the ground looked at. */
export function seams({ tiles, levels }, land, sides, held, step = 0.25) {
  const planes = new Map(), list = []
  for (const t of tiles) {
    const p = new Uint16Array(land, t.at, t.nv * 4), idx = new Uint16Array(land, t.at + t.nv * 20, t.ni), wide = t.s * 1.25, unit = wide / 65535, runs = [0, ...t.is, t.ni]
    const at = (v, ax) => (ax === 1 ? t.y0 + (p[v * 4 + 1] / 65535) * Math.max(t.y1 - t.y0, 0.01) : (ax ? t.z : t.x) - t.s / 8 + p[v * 4 + ax] * unit), id = (v) => p[v * 4] + p[v * 4 + 1] * 65536 + p[v * 4 + 2] * 2 ** 32
    const open = new Map()
    for (let i = runs[2]; i < runs[3]; i++) { const a = idx[i], b = idx[i % 3 === 2 ? i - 2 : i + 1], g = id(a), h = id(b); if (g === h) continue; const k = g < h ? `${g},${h}` : `${h},${g}`; if (open.has(k)) open.delete(k); else open.set(k, [a, b]) }
    sides.forEach(([ax, far], k) => {
      const c = (ax ? t.z : t.x) + far * t.s, key = `${ax},${c}`, w = 2 - ax, run = k < 2 ? k : k + 2
      let L = planes.get(key); if (!L) planes.set(key, L = { ax, c, at: [[], []] })
      const o = L.at[far][t.l] ??= { o: outline(), skirts: new Map(), u0: Infinity, u1: -Infinity }, u = ax ? t.x : t.z
      o.u0 = Math.min(o.u0, u); o.u1 = Math.max(o.u1, u + t.s)
      for (const [a, b] of open.values()) if (Math.abs(at(a, ax) - c) <= unit * 1.01 && Math.abs(at(b, ax) - c) <= unit * 1.01) file(o.o, [at(a, w), at(a, 1), at(b, w), at(b, 1)])
      for (let i = runs[run]; i < runs[run + 1]; i += 3) { drape(o.skirts, [0, 1, 2].flatMap((q) => [at(idx[i + q], w), at(idx[i + q], 1)])) }
    })
  }
  for (const { ax, c, at } of planes.values()) for (let l = 0; l < levels.length; l++) for (let m = 0; m < levels.length; m++) {
    const a = at[1][l], b = at[0][m]; if (l === m || !a || !b) continue
    const g = gaps(a, b, Math.max(a.u0, b.u0), Math.min(a.u1, b.u1), step, (u) => (ax ? held(u, c) : held(c, u)))
    if (g.m2) list.push({ m2: g.m2, tall: g.worst.tall, at: ax ? [g.worst.u, g.worst.y, c] : [c, g.worst.y, g.worst.u], l, m })
  }
  list.sort((a, b) => b.tall - a.tall)
  return { m2: list.reduce((s, g) => s + g.m2, 0), list }
}
