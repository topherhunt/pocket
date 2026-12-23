// The skirts on the sides of v19's tiles: how deep each must hang to close the seam against every other level it may meet, and whether it does (design/pocket/23-terrain-v17.md, Triangles). Three-free.

const BIN = 4 // segments are filed by this many metres
const TALL = 1 // a skirt over this (m) is cliff, and takes its colour from the side's nearest rock
const MARGIN = 0.1, LEAST = 0.01 // how far past the other level's air a skirt goes into the rock, and the thinnest air it is drawn for (m)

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
/** Gives every tile `fill`: for each of its sides (tiles.js SIDES) its skirt, quads of [along the side, up, the vertex it is coloured as], high and low at one end and then at the other. A skirt is the tile's own rock where the side cuts it, so it never stands out of the land, and only as much of it as any other level cut by that plane has air before. levels: each level's tiles, finest first; sizes: their metres. */
export function hang(levels, sizes, sides) {
  const planes = new Map(), point = (u, y) => `${Math.round(u * 1e4)},${Math.round(y * 1e4)}`
  levels.forEach((tiles, l) => tiles.forEach((t) => {
    t.fill = sides.map(() => [])
    const own = sides.map(() => []), open = new Map()
    // An edge an odd number of the tile's faces meet at bounds its rock; one between two faces that lie in the plane does not.
    for (let i = 0; i < t.idx.length; i++) { const a = t.idx[i], b = t.idx[i % 3 === 2 ? i - 2 : i + 1], g = t.geo[a], h = t.geo[b], k = g < h ? `${g},${h}` : `${h},${g}`; if (open.has(k)) open.delete(k); else open.set(k, [a, b]) }
    for (const e of open.values()) sides.forEach(([ax, far], k) => { const c = (ax ? t.z : t.x) + far * sizes[l]; if (e.every((v) => Math.abs(t.pos[v * 3 + ax] - c) < 1e-3)) own[k].push(e) })
    sides.forEach(([ax, far], k) => {
      if (!own[k].length) return
      const key = `${ax},${(ax ? t.z : t.x) + far * sizes[l]}`, w = 2 - ax, wide = sizes[l] * 1.25, from = (ax ? t.x : t.z) - sizes[l] / 8
      // A point as the pack's 16 bits hold it (tiles.js), up to 1 cm off on the coarsest tiles.
      const u = (v) => from + (Math.round(((t.pos[v * 3 + w] - from) / wide) * 65535) / 65535) * wide
      let L = planes.get(key)
      if (!L) planes.set(key, L = { levels: levels.map(() => null), tiles: [] })
      const o = L.levels[l] ??= { ...outline(), us: new Map() }, edges = []
      for (let [a, b] of own[k]) {
        if (u(a) > u(b)) [a, b] = [b, a]
        const s = [u(a), t.pos[a * 3 + 1], u(b), t.pos[b * 3 + 1], a, b], id = `${point(s[0], s[1])},${point(s[2], s[3])}`
        if (s[2] - s[0] > 1e-5) edges.push(s)
        if (o.seen.has(id)) continue
        o.seen.add(id); file(o, s)
        for (const u of [s[0], s[2]]) { const b = Math.floor(u / BIN), q = o.us.get(b); if (q) q.push(u); else o.us.set(b, [u]) }
      }
      // The side's rock: [along the side, up, the vertex].
      const rock = [...new Set(own[k].flat())].filter((v) => !t.fl[v] && Math.abs(t.nor[v * 3 + 1]) < 0.7).map((v) => [t.pos[v * 3 + w], t.pos[v * 3 + 1], v])
      L.tiles.push({ o, edges, rock, fill: t.fill[k] })
    })
  }))
  const on = (s, u) => s[1] + ((s[3] - s[1]) * (u - s[0])) / (s[2] - s[0])
  for (const { levels: L, tiles } of planes.values()) for (const { o, edges, rock, fill } of tiles) {
    const others = L.filter((p) => p && p !== o), us = [...new Set(edges.flatMap((s) => [s[0], s[2]]))].sort((a, b) => a - b)
    if (!others.length) continue
    edges.sort((a, b) => a[0] - b[0])
    // The outline of a simplified mesh may cross itself here and there.
    for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length && edges[j][0] < edges[i][2]; j++) { const p = edges[i], q = edges[j], l = q[0], r = Math.min(p[2], q[2]), a = on(p, l) - on(q, l), b = on(p, r) - on(q, r); if (a * b < -1e-9) us.push(l + ((r - l) * a) / (a - b)) }
    us.sort((a, b) => a - b)
    let live = [], at = 0, last = [] // the edges over this stretch, and the pieces of the one before it
    for (let i = 0; i + 1 < us.length; i++) {
      const u0 = us[i], u1 = us[i + 1], mid = (u0 + u1) / 2
      live = live.filter((s) => s[2] > mid); while (at < edges.length && edges[at][0] < mid) { if (edges[at][2] > mid) live.push(edges[at]); at++ }
      if (u1 - u0 < 1e-4) continue
      const rows = live.map((s) => [on(s, mid), s]).sort((a, b) => b[0] - a[0]).map((r) => r[1]), cuts = [u0, u1]
      for (const p of others) for (let b = Math.floor(u0 / BIN); b <= Math.floor(u1 / BIN); b++) for (const u of p.us.get(b) ?? []) if (u > u0 && u < u1) cuts.push(u)
      cuts.sort((a, b) => a - b)
      // Every outline is straight between two cuts, so the air before this rock is looked at by their ends and midway.
      const seen = [], now = []
      for (let c = 0; c + 1 < cuts.length; c++) { const d = cuts[c + 1] - cuts[c]; if (d > 1e-5) for (const p of others) { const at = [0.01, 0.5, 0.99].map((t) => { const u = cuts[c] + d * t; return [u, column(p, u)] }); if (at[1][1].length) seen.push(at) } }
      for (let r = 0; r < rows.length; r += 2) {
        const top = rows[r], under = rows[r + 1]
        // How far down from the rock's top, and how far up from its foot, that air reaches.
        let down = 0, up = 0
        for (const at of seen) for (let q = 0; q <= at[1][1].length; q += 2) {
          const airs = at.map(([u, ys]) => { const a = on(top, u), b = under ? on(under, u) : -Infinity, h = Math.min(a, q ? ys[q - 1] ?? -Infinity : Infinity), l = Math.max(b, ys[q] ?? -Infinity); return [h - l, a - l, h - b] })
          if (Math.max(...airs.map((t) => t[0])) > LEAST) for (const [tall, d, u] of airs) if (tall > 0 && d < Infinity) { down = Math.max(down, d); up = Math.max(up, u) }
        }
        if (!down) continue
        // The skirt runs along the one or the other as deep as that, or over all of the rock where it is no deeper. Where two outlines cross, one may be a rock's foot over this stretch and the top of the next rock over the one after.
        const edge = down <= up ? top : under, room = under ? Math.min(on(top, u0) - on(under, u0), on(top, u1) - on(under, u1)) : Infinity, deep = Math.min(down, up) + MARGIN, whole = deep >= room
        const same = last.find((p) => p.whole === whole && p.edge === edge && (p.edge === p.top) === (edge === top) && (whole ? p.top === top && p.under === under : Math.max(p.deep, deep) < Math.min(p.room, room)))
        if (same) { Object.assign(same, { u1, deep: Math.max(same.deep, deep), room: Math.min(same.room, room) }); now.push(same) } else { const p = { u0, u1, top, under, edge, whole, deep, room }; now.push(p); fill.push(p) }
      }
      last = now
    }
    const end = (s, u) => (u - s[0] < s[2] - u ? s[4] : s[5])
    const cliff = (quad) => { if (rock.length && Math.max(quad[0][1] - quad[1][1], quad[2][1] - quad[3][1]) > TALL) for (const p of quad) p[2] = rock.reduce((a, b) => (Math.hypot(b[0] - p[0], b[1] - p[1]) < Math.hypot(a[0] - p[0], a[1] - p[1]) ? b : a))[2]; return quad }
    fill.forEach(({ u0, u1, top, under, edge, whole, deep }, i) => { fill[i] = cliff([u0, u1].flatMap((u) => { const f = end(edge, u); return whole ? [[u, on(top, u), end(top, u)], [u, on(under, u), end(under, u)]] : edge === top ? [[u, on(top, u), f], [u, on(top, u) - deep, f]] : [[u, on(under, u) + deep, f], [u, on(under, u), f]] })) })
  }
}

/** The heights [low, high] each skirt triangle covers at u. */
function spans({ skirts }, u) {
  const out = []
  for (const t of skirts.get(Math.floor(u / BIN)) ?? []) {
    let lo = Infinity, hi = -Infinity
    for (let q = 0; q < 6; q += 2) { const r = (q + 2) % 6, p = t[q], s = t[r]; if (p <= u !== s <= u) { const y = t[q + 1] + ((t[r + 1] - t[q + 1]) * (u - p)) / (s - p); lo = Math.min(lo, y); hi = Math.max(hi, y) } }
    if (hi > lo) out.push([lo, hi])
  }
  return out
}

/** What can be seen through of the seam between two levels, where a plane cuts both: rock in one and air in the other, with neither's skirt over it. { m2, worst: { tall, u, y } }. a, b: { o: an outline, skirts: triangles [u, y, u, y, u, y], filed as its edges are }. */
function gaps(a, b, u0, u1, step, looked) {
  const worst = { tall: 0, u: 0, y: 0 }
  let m2 = 0
  for (let u = u0 + step / 2; u < u1; u += step) {
    if (!looked(u)) continue
    const A = column(a.o, u), B = column(b.o, u)
    if (!A.length || !B.length) continue
    const over = [...spans(a, u), ...spans(b, u)]
    over.sort((p, q) => q[1] - p[1])
    const ys = [...A, ...B].sort((p, q) => q - p)
    for (let i = 0; i + 1 < ys.length; i++) {
      const mid = (ys[i] + ys[i + 1]) / 2
      if (ys[i] - ys[i + 1] < 1e-6 || inside(A, mid) === inside(B, mid)) continue
      let top = ys[i]
      const bare = (to) => { const h = top - Math.max(to, ys[i + 1]); if (h > 0.02) { m2 += h * step; if (h > worst.tall) Object.assign(worst, { tall: h, u, y: top - h / 2 }) } }
      for (const [lo, hi] of over) { if (hi < ys[i + 1]) break; if (hi < top) bare(hi); top = Math.min(top, lo) }
      if (top > ys[i + 1]) bare(ys[i + 1])
    }
  }
  return { m2, worst }
}

/** How far a side's skirts stand out of the rock they should lie in: as gaps. */
function strays(a, u0, u1, step, looked) {
  const worst = { tall: 0, u: 0, y: 0 }
  let m2 = 0
  for (let u = u0 + step / 2; u < u1; u += step) {
    if (!looked(u)) continue
    const ys = column(a.o, u)
    for (const [lo, hi] of spans(a, u)) for (let q = 0; q <= ys.length; q += 2) {
      const h = Math.min(hi, q ? ys[q - 1] : Infinity), l = Math.max(lo, ys[q] ?? -Infinity)
      if (h - l < 0.02) continue
      m2 += (h - l) * step
      if (h - l > worst.tall) Object.assign(worst, { tall: h - l, u, y: (h + l) / 2 })
    }
  }
  return { m2, worst }
}

/** The seams of a pack's tiles as they are drawn: every stretch where two levels may meet, each pair as the tiles on either side have it. { list: [{ m2, tall, at: [x, y, z], l, m }], out: the same of skirts that stand out of their own rock }, tallest first. held(x, z): the ground looked at. */
export function seams({ tiles, levels }, land, sides, held, step = 0.25) {
  const planes = new Map(), list = [], out = []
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
  const told = (ax, c, { m2, worst }, l, m) => ({ m2, tall: worst.tall, at: ax ? [worst.u, worst.y, c] : [c, worst.y, worst.u], l, m }), by = (a, b) => b.tall - a.tall
  for (const { ax, c, at } of planes.values()) for (const side of at) side.forEach((a, l) => { const g = strays(a, a.u0, a.u1, step, (u) => (ax ? held(u, c) : held(c, u))); if (g.m2) out.push(told(ax, c, g, l, l)) })
  for (const { ax, c, at } of planes.values()) for (let l = 0; l < levels.length; l++) for (let m = 0; m < levels.length; m++) {
    const a = at[1][l], b = at[0][m]; if (l === m || !a || !b) continue
    const g = gaps(a, b, Math.max(a.u0, b.u0), Math.min(a.u1, b.u1), step, (u) => (ax ? held(u, c) : held(c, u)))
    if (g.m2) list.push(told(ax, c, g, l, m))
  }
  return { list: list.sort(by), out: out.sort(by) }
}
