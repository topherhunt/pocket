// The graph of v17's rooms, read off the solved ground it was solved for (design/pocket/23-terrain-v17.md): a node per room, a way wherever two rooms can be walked between, and every drop, slide and built crossing. Three-free.
import { distances, pieces } from './grid.js'
import { RES, walls } from './relief.js'

const LIFT = 0.6 // how far (m) over the floor a way is drawn
const LEAST = 12 // the smallest room (m2) with a node of its own accord
const ROOMY = 6 // a node stands where the ground runs this far (m) clear, or as far as it does
const STEP = 0.95, DROP = 2.5
const CLEAR = 1, SHIFT = 8, BY = 2.5 // a slide's end right against a wall, where the rock may leave no ground, or on a scrap with no node, moves up to SHIFT (m) along its room to the nearest ground CLEAR of walls and still within BY of the slide

/**
 * { nodes: [{ k, x, y, z, gx, gz, home, kept, area, room, zone }], ways: [{ a, b, pts }], corners: [{ a, b, pts }], drops: [{ a, b, pts }], slides: [{ a, b, pts }], built: [{ a, b, l }], of }.
 * a, b: node indices; pts: flat x, y, z from a to b. of: the node whose ground each cell is, or -1. corners: rooms that touch level at a corner alone, a way only if the mesh's smoothing leaves it one (scripts/v17-form.mjs).
 */
export function makeGraph({ G, Z, R, links }) {
  const { w, h, n, y, room, x0, z0 } = G
  const P = pieces(w, h, (k) => Z.of[k] >= 0, (a, b) => room[a] === room[b] && Math.abs(y[a] - y[b]) <= STEP), m = P.size.length
  const shut = walls(G)
  for (let k = 0; k < n; k++) if (G.scree[k]) shut[k] = 1 // a planned cliff's foot is kept off like its wall
  // A node keeps off a tunnel's mouth, which is open to the sky where the roof is thin.
  for (const l of links) if (l.kind === 'tunnel') {
    const r = l.half + 3, i = (x) => Math.round((x - x0) / RES), j = (z) => Math.round((z - z0) / RES)
    for (let b = j(Math.min(l.az, l.bz) - r); b <= j(Math.max(l.az, l.bz) + r); b++) for (let a = i(Math.min(l.ax, l.bx) - r); a <= i(Math.max(l.ax, l.bx) + r); a++) {
      const X = x0 + a * RES - l.ax, Q = z0 + b * RES - l.az, t = X * l.dx + Q * l.dz, up = y[b * w + a] - l.ay - ((l.by - l.ay) * t) / l.len
      if (t > 0 && t < l.len && Math.abs(Q * l.dx - X * l.dz) < r && up > 0.8 && up < l.tall + 2) shut[b * w + a] = 1
    }
  }
  const D = distances(shut, w, h).d
  // The node: the roomiest cell, and of those the one nearest the middle.
  const sx = new Float64Array(m), sz = new Float64Array(m), best = new Int32Array(m).fill(-1), score = new Float64Array(m).fill(-Infinity)
  for (let k = 0; k < n; k++) { const p = P.of[k]; if (p >= 0) { sx[p] += k % w; sz[p] += Math.floor(k / w) } }
  for (let k = 0; k < n; k++) {
    const p = P.of[k]
    if (p < 0) continue
    const s = Math.min(Math.sqrt(D[k]) * RES, ROOMY) - 0.02 * RES * Math.hypot((k % w) - sx[p] / P.size[p], Math.floor(k / w) - sz[p] / P.size[p])
    if (s > score[p]) { score[p] = s; best[p] = k }
  }
  // A scrap under LEAST has a node only where it is the way between two rooms.
  const touch = Array.from({ length: m }, () => new Set()), meets = (k, l) => { const a = P.of[k], b = P.of[l]; if (a < 0 || b < 0 || a === b || Math.abs(y[k] - y[l]) > STEP) return; touch[a].add(b); touch[b].add(a) }
  for (let k = 0; k < n - w; k++) { if ((k + 1) % w) meets(k, k + 1); meets(k, k + w) }
  const big = (p) => P.size[p] * RES * RES >= LEAST
  const id = new Int32Array(m).fill(-1), nodes = []
  const X = (k) => x0 + (k % w) * RES, Q = (k) => z0 + Math.floor(k / w) * RES
  for (let p = 0; p < m; p++) {
    const area = P.size[p] * RES * RES, k = best[p]
    if (area < LEAST && [...touch[p]].filter(big).length < 2) continue
    id[p] = nodes.length
    const zone = Z.of[k], flat = (d) => { const a = P.of[k + d] === p ? k + d : k, b = P.of[k - d] === p ? k - d : k; return a === b ? 0 : (y[a] - y[b]) / ((a - b) / d * RES) }
    nodes.push({ k, x: X(k), y: y[k], z: Q(k), gx: flat(1), gz: flat(w), home: R.home[zone] ? 1 : 0, kept: R.kept[zone] ? 1 : 0, area, room: room[k], zone })
  }
  const of = new Int32Array(n)
  for (let k = 0; k < n; k++) of[k] = P.of[k] < 0 ? -1 : id[P.of[k]]

  // The walk from each node to all its ground, keeping off the edges: a Dijkstra per room, in buckets of half a metre's cost.
  const cost = new Float32Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), ring = []
  const DX = [1, -1, w, -w, w + 1, w - 1, 1 - w, -1 - w]
  for (const nd of nodes) { cost[nd.k] = 0; (ring[0] ??= []).push(nd.k) }
  for (let b = 0; b < ring.length; b++) {
    const list = ring[b]
    if (!list) continue
    for (let t = 0; t < list.length; t++) {
      const k = list[t]
      if (Math.floor(cost[k] * 4) !== b) continue
      for (let q = 0; q < 8; q++) {
        const l = k + DX[q]
        if (P.of[l] !== P.of[k] || Math.abs(y[l] - y[k]) > STEP || (q > 3 && (P.of[k + (q === 4 || q === 6 ? 1 : -1)] !== P.of[k] || P.of[k + (q < 6 ? w : -w)] !== P.of[k]))) continue
        const c = cost[k] + (q < 4 ? RES : RES * 1.414) * (1 + 5 * Math.exp(-Math.sqrt(D[l]) * RES / 0.9))
        if (c < cost[l] - 1e-4) { cost[l] = c; from[l] = k; const e = Math.max(b, Math.floor(c * 4)); (ring[e] ??= []).push(l) }
      }
    }
    ring[b] = null
  }
  const line = (k) => { const out = [k]; while (from[k] >= 0) out.push((k = from[k])); return out.reverse() } // node first

  // The best crossing of each pair of rooms: on foot both ways, or down only.
  const both = new Map(), down = new Map(), nook = new Map()
  const meet = (k, l, level = both) => {
    const a = of[k], b = of[l]
    if (a < 0 || b < 0 || a === b) return
    const d = y[k] - y[l], c = cost[k] + cost[l] + 4 * Math.exp(-Math.sqrt(Math.min(D[k], D[l])) * RES)
    if (Math.abs(d) <= STEP) { const id = a < b ? a * nodes.length + b : b * nodes.length + a, was = level.get(id); if (!was || c < was.c) level.set(id, { c, k: a < b ? k : l, l: a < b ? l : k, a: Math.min(a, b), b: Math.max(a, b) }) }
    else if (Math.abs(d) <= DROP && level === both) { const [t, f] = d > 0 ? [k, l] : [l, k], id = of[t] * nodes.length + of[f], was = down.get(id); if (!was || c < was.c) down.set(id, { c, k: t, l: f, a: of[t], b: of[f] }) }
  }
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) { if (of[k] < 0) continue; if (i < w - 1) meet(k, k + 1); if (j < h - 1) meet(k, k + w); if (j < h - 1 && i < w - 1) meet(k, k + w + 1, nook); if (j < h - 1 && i) meet(k, k + w - 1, nook) }
  const pts = (cells) => thin(cells.flatMap((k) => [X(k), Math.max(y[k], G.wl[k]) + LIFT, Q(k)]))
  const way = (e) => ({ a: e.a, b: e.b, k: e.k, l: e.l, pts: pts([...line(e.k), ...line(e.l).reverse()]) })
  const ways = [...both.values()].map(way), corners = [...nook].filter(([id]) => !both.has(id)).map(([, e]) => way(e))
  const drops = [...down.values()].filter((e) => !both.has(Math.min(e.a, e.b) * nodes.length + Math.max(e.a, e.b)) && Z.of[e.k] !== Z.of[e.l]).map(way)
  const near = (k, r, f) => { const q = Math.ceil(r / RES); for (let b = -q; b <= q; b++) for (let a = -q; a <= q; a++) if (Math.hypot(a, b) * RES <= r) f(k + b * w + a, Math.hypot(a, b) * RES) }
  const end = (k) => { let to = k, least = Infinity; const lone = of[k] < 0; if (!D[k] || lone) near(k, SHIFT, (l, d) => { if (d >= least || (lone ? of[l] < 0 || room[l] !== room[k] : P.of[l] !== P.of[k]) || D[l] * RES * RES < CLEAR * CLEAR) return; let by = false; near(l, BY, (q) => { if (G.slide[q]) by = true }); if (by) { to = l; least = d } }); return to }
  const slides = G.slides.map((s) => { const k = end(s.top), l = end(s.foot); return { a: of[k], b: of[l], k, l, pts: pts([...(of[k] >= 0 ? line(k) : []), k, l, ...(of[l] >= 0 ? line(l).reverse() : [])]), leg: pts([k, l]) } })
  const built = links.map((l) => ({ a: of[l.ka], b: of[l.kb], l, pts: pts([...(of[l.ka] >= 0 ? line(l.ka) : [l.ka]), ...(of[l.kb] >= 0 ? line(l.kb).reverse() : [l.kb])]) }))
  return { nodes, ways, corners, drops, slides, built, of }
}

/** The line without the points that lie within 0.3 m of a straight run. */
function thin(p) {
  const n = p.length / 3, keep = new Uint8Array(n), st = [[0, n - 1]]
  keep[0] = keep[n - 1] = 1
  while (st.length) {
    const [a, b] = st.pop()
    let far = 0.3, at = -1
    for (let i = a + 1; i < b; i++) { const dx = p[b * 3] - p[a * 3], dy = p[b * 3 + 1] - p[a * 3 + 1], dz = p[b * 3 + 2] - p[a * 3 + 2], l = dx * dx + dy * dy + dz * dz || 1, t = Math.max(0, Math.min(1, ((p[i * 3] - p[a * 3]) * dx + (p[i * 3 + 1] - p[a * 3 + 1]) * dy + (p[i * 3 + 2] - p[a * 3 + 2]) * dz) / l)), d = Math.hypot(p[i * 3] - p[a * 3] - dx * t, p[i * 3 + 1] - p[a * 3 + 1] - dy * t, p[i * 3 + 2] - p[a * 3 + 2] - dz * t); if (d > far) { far = d; at = i } }
    if (at >= 0) { keep[at] = 1; st.push([a, at], [at, b]) }
  }
  const out = []
  for (let i = 0; i < n; i++) if (keep[i]) out.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2])
  return out
}

/** graph.bin, as the viewer's overlay reads it: counts, then rooms (x, y, z, gx, gz, home) and segments of ways home reaches, other ways, sector bounds, slides, one-way drops. */
export function packGraph(graph, bounds) {
  const seg = (p) => { const o = []; for (let i = 0; i + 5 < p.length; i += 3) o.push(p[i], p[i + 1], p[i + 2], p[i + 3], p[i + 4], p[i + 5]); return o }
  const { nodes } = graph, all = [...graph.ways, ...graph.built], home = (w) => w.a >= 0 && w.b >= 0 && nodes[w.a].home && nodes[w.b].home
  const parts = [nodes.flatMap((d) => [d.x, d.y, d.z, d.gx, d.gz, d.home]), all.filter(home).flatMap((w) => seg(w.pts)), all.filter((w) => !home(w)).flatMap((w) => seg(w.pts)), bounds, graph.slides.flatMap((s) => seg(s.leg)), graph.drops.flatMap((w) => seg(w.pts))]
  const out = new Float32Array(8 + parts.reduce((a, p) => a + p.length, 0))
  let o = 8
  parts.forEach((p, i) => { out[i] = p.length / 6; out.set(p, o); o += p.length })
  return out
}
