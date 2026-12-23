// v19's mesh shaded, cut into tiles and packed (design/pocket/23-terrain-v17.md, The pack). Three-free.
import { clamp } from '../v16/noise.js'
import { RES } from './relief.js'
import { FIRST } from './simplify.js'

export const LEVELS = [{ size: 32, err: FIRST, near: 0 }, { size: 64, err: 0.4, near: 24, cap: 2400 }, { size: 128, err: 0.8, near: 48, cap: 2400 }, { size: 256, err: 2, near: 128, cap: 2200 }, { size: 512, err: 4, near: 320 }, { size: 1024, err: 7, near: 800 }]
export const CAPS = [1.3, 1.6, 2, 2.5] // a coarser tile that holds over its level's `cap` of triangles is let go by this many times its error to get there
const CREASE = Math.cos((60 * Math.PI) / 180) // level ground and rock that meet more sharply than this are shaded apart; all other faces are shaded smooth, or triangles show
const FLAT = 0.8 // a face this level (the normal's y) lying on the plan's floor is a floor
const LIP = 0.3 // a step lower than this (m) between two floors is coloured as floor, where bare rock would be a dark sliver
const TILT = 0.6 // and so is one no steeper than this (the normal's y) and lower than twice the level's error: a sliver of floor its simplifying tipped up, where a real ledge stands nearly upright
const NICK = [0.9, 7, 0.45, 12] // a step lower than this (m) that comes and goes within this far (m), or lower than this on average within this far, is coloured as the floor round it: bare rock there reads as a splinter lying on the ground
const CUT = 4 // how deep (m) the skirt hangs where the sector's own mesh ends

/** Marks as floor each face near the plan's ground that climbs under LIP, or is a tipped sliver (TILT), and has floor across two of its sides, and each face of a NICK. area: twice each face's own. */
function lips({ pos, idx }, err, floor, near, fn, area) {
  const T = floor.length, n = pos.length / 3, half = new Map(), todo = [], side = (a, b) => Math.hypot(pos[a * 3] - pos[b * 3], pos[a * 3 + 1] - pos[b * 3 + 1], pos[a * 3 + 2] - pos[b * 3 + 2])
  for (let t = 0; t < T; t++) {
    for (let q = 0; q < 3; q++) half.set(idx[t * 3 + q] * n + idx[t * 3 + ((q + 1) % 3)], t)
    const [a, b, c] = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]]
    if (near[t] && !floor[t] && fn[t * 3 + 1] > 0 && (area[t] / Math.max(side(a, b), side(b, c), side(c, a))) * Math.sqrt(1 - fn[t * 3 + 1] ** 2) < (fn[t * 3 + 1] > TILT ? Math.max(LIP, 2 * err) : LIP)) todo.push(t)
  }
  for (let more = true; more; ) {
    more = false
    for (const t of todo) if (!floor[t] && [0, 1, 2].filter((q) => floor[half.get(idx[t * 3 + ((q + 1) % 3)] * n + idx[t * 3 + q])]).length > 1) { floor[t] = 1; more = true }
  }
  // Nicks: whole patches of face between floors, each small enough.
  const seen = new Uint8Array(T)
  for (let s = 0; s < T; s++) {
    if (seen[s] || floor[s]) continue
    const patch = [s], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
    let ok = true, face = 0
    seen[s] = 1
    for (let i = 0; i < patch.length; i++) {
      const t = patch[i]
      ok &&= near[t] > 0
      face += area[t] / 2
      for (let q = 0; q < 3; q++) {
        const a = idx[t * 3 + q], u = half.get(idx[t * 3 + ((q + 1) % 3)] * n + a)
        for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], pos[a * 3 + c]); hi[c] = Math.max(hi[c], pos[a * 3 + c]) }
        if (u === undefined) ok = false
        else if (!floor[u] && !seen[u]) { seen[u] = 1; patch.push(u) }
      }
    }
    const long = Math.hypot(hi[0] - lo[0], hi[2] - lo[2])
    if (ok && ((hi[1] - lo[1] < NICK[0] && long < NICK[1]) || (face < NICK[2] * long && long < NICK[3]))) for (const t of patch) floor[t] = 1
  }
}

/** The mesh with its normals, creased only round level ground: { pos, nor, geo, fl, idx }. geo: the mesh's own vertex under each; fl: 1 on a floor, which lies level on the plan's ground D. */
export function shade(m, err, D) {
  const T = m.idx.length / 3, pos = m.pos, nv = pos.length / 3, fn = new Float32Array(T * 3), area = new Float32Array(T), floor = new Uint8Array(T), level = new Uint8Array(T), near = new Uint8Array(T), at = new Int32Array(nv + 1), corner = new Int32Array(T * 3)
  for (let t = 0; t < T; t++) {
    const [a, b, c] = [m.idx[t * 3] * 3, m.idx[t * 3 + 1] * 3, m.idx[t * 3 + 2] * 3], ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz) || 1
    fn[t * 3] = nx / len; fn[t * 3 + 1] = ny / len; fn[t * 3 + 2] = nz / len; area[t] = len
    if (D) { const k = Math.round(((pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3 - D.z0) / RES) * D.w + Math.round(((pos[a] + pos[b] + pos[c]) / 3 - D.x0) / RES); near[t] = Math.abs((pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3 - D.y[k]) < err + 0.45 ? 1 : 0; floor[t] = near[t] && ny / len > FLAT ? 1 : 0 }
    for (let q = 0; q < 3; q++) at[m.idx[t * 3 + q] + 1]++
  }
  if (D) lips(m, err, floor, near, fn, area)
  for (let t = 0; t < T; t++) level[t] = floor[t] || fn[t * 3 + 1] > FLAT ? 1 : 0
  for (let v = 0; v < nv; v++) at[v + 1] += at[v]
  const over = (t, v) => pos[m.idx[t * 3] * 3 + 1] + pos[m.idx[t * 3 + 1] * 3 + 1] + pos[m.idx[t * 3 + 2] * 3 + 1] > 3 * pos[v * 3 + 1]
  const fill = at.slice(), P = [], N = [], geo = [], fl = [], idx = new Uint32Array(T * 3), made = new Map()
  for (let i = 0; i < T * 3; i++) corner[fill[m.idx[i]]++] = Math.floor(i / 3)
  // Each corner takes the mean normal of the faces that meet smoothly there; corners alike share a vertex. On a ledge the rock above and the rock below have one each, for edges.js to tell a wall's foot from the rim of the next.
  for (let t = 0; t < T; t++) for (let q = 0; q < 3; q++) {
    const v = m.idx[t * 3 + q], on = floor[t]
    let nx = 0, ny = 0, nz = 0, ledge = 0
    for (let p = at[v]; p < at[v + 1]; p++) { const f = corner[p]; ledge |= floor[f]; if (level[f] !== level[t] && fn[f * 3] * fn[t * 3] + fn[f * 3 + 1] * fn[t * 3 + 1] + fn[f * 3 + 2] * fn[t * 3 + 2] < CREASE) continue; nx += fn[f * 3] * area[f]; ny += fn[f * 3 + 1] * area[f]; nz += fn[f * 3 + 2] * area[f] }
    const len = Math.hypot(nx, ny, nz) || 1
    nx /= len; ny /= len; nz /= len
    const key = (((v * 64 + Math.round(nx * 31) + 31) * 64 + Math.round(ny * 31) + 31) * 64 + Math.round(nz * 31) + 31) * 3 + (on || (ledge && over(t, v) ? 2 : 0))
    let o = made.get(key)
    if (o === undefined) { o = geo.length; made.set(key, o); P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); N.push(nx, ny, nz); geo.push(v); fl.push(on) }
    idx[t * 3 + q] = o
  }
  return { pos: P, nor: N, geo, fl, idx }
}

/** A shaded mesh cut along the lines of a grid of `s` metres from x0, z0: a list of tiles { x, z, pos, nor, geo, fl, idx }. Neighbours cut a shared edge at the same point, so no crack opens between them. */
export function cut(m, s, x0, z0) {
  const { pos, nor, geo, fl } = m, made = new Map(), points = new Map()
  let next = 0
  for (const g of geo) if (g >= next) next = g + 1
  // A point all but on a line is put on it, or one face at an edge is cut there and the next one not.
  const onto = (v, ax, o0) => { const line = o0 + Math.round((pos[v * 3 + ax] - o0) / s) * s; if (Math.abs(pos[v * 3 + ax] - line) < 1e-3) pos[v * 3 + ax] = line }
  for (let v = 0; v < geo.length; v++) { onto(v, 0, x0); onto(v, 2, z0) }
  const mid = (a, b, line, ax) => {
    if (geo[a] > geo[b]) [a, b] = [b, a]
    const key = `${a},${b},${line}`
    let o = made.get(key)
    if (o !== undefined) return o
    const t = (line - pos[a * 3 + ax]) / (pos[b * 3 + ax] - pos[a * 3 + ax]), g = `${geo[a]},${geo[b]},${line}`
    o = geo.length; made.set(key, o)
    for (let q = 0; q < 3; q++) pos.push(q === ax ? line : pos[a * 3 + q] + (pos[b * 3 + q] - pos[a * 3 + q]) * t)
    if (!ax) onto(o, 2, z0)
    const n = [0, 1, 2].map((q) => nor[a * 3 + q] + (nor[b * 3 + q] - nor[a * 3 + q]) * t), l = Math.hypot(...n) || 1
    nor.push(n[0] / l, n[1] / l, n[2] / l); fl.push(fl[a])
    if (!points.has(g)) points.set(g, next++)
    geo.push(points.get(g))
    return o
  }
  const halve = (list, ax, o0) => {
    const out = []
    for (const poly of list) {
      let rest = poly
      for (;;) {
        let lo = Infinity, hi = -Infinity
        for (const v of rest) { const c = pos[v * 3 + ax]; if (c < lo) lo = c; if (c > hi) hi = c }
        const line = o0 + (Math.floor((lo - o0) / s + 1e-6) + 1) * s
        if (hi <= line + 1e-4) { out.push(rest); break }
        const near = [], far = []
        rest.forEach((v, i) => { const u = rest[(i + 1) % rest.length], c = pos[v * 3 + ax] - line, d = pos[u * 3 + ax] - line; if (c <= 0) near.push(v); if (c >= 0) far.push(v); if (c * d < 0) { const p = mid(v, u, line, ax); near.push(p); far.push(p) } })
        if (near.length > 2) out.push(near)
        rest = far
      }
    }
    return out
  }
  const whole = []
  for (let t = 0; t < m.idx.length; t += 3) whole.push([m.idx[t], m.idx[t + 1], m.idx[t + 2]])
  const tiles = new Map()
  for (const poly of halve(halve(whole, 0, x0), 2, z0)) {
    let cx = 0, cz = 0
    for (const v of poly) { cx += pos[v * 3] / poly.length; cz += pos[v * 3 + 2] / poly.length }
    const x = x0 + Math.floor((cx - x0) / s) * s, z = z0 + Math.floor((cz - z0) / s) * s, key = `${x},${z}`
    let T = tiles.get(key)
    if (!T) { T = { x, z, pos: [], nor: [], geo: [], fl: [], idx: [], to: new Map() }; tiles.set(key, T) }
    const ids = poly.map((v) => { let o = T.to.get(v); if (o === undefined) { o = T.geo.length; T.to.set(v, o); T.pos.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); T.nor.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]); T.geo.push(geo[v]); T.fl.push(fl[v]) } return o })
    for (let i = 1; i + 1 < ids.length; i++) T.idx.push(ids[0], ids[i], ids[i + 1])
  }
  return [...tiles.values()].map(({ to, ...t }) => t)
}

/** A tile's sides in the order their skirts are packed: the axis each lies across, and whether at its far end. */
export const SIDES = [[0, 0], [2, 0], [0, 1], [2, 1]]

/** A cut tile skirted, painted and packed: { head, data }. hem, fill: how its side skirts hang, and the quads that fill what they leave open (hems.js); none without them. */
export function pack({ x, z, pos: P, nor: N, geo, fl, idx, fill }, { l, s }, paint) {
  // Skirts: into the rock along the tile's own sides, over the cracks between unlike levels, and straight down where the mesh ends.
  const edges = new Map(), from = geo.map((_, v) => v)
  for (let t = 0; t < idx.length; t += 3) for (let q = 0; q < 3; q++) { const a = idx[t + q], b = idx[t + (q + 1) % 3], g = geo[a], h = geo[b], k = g < h ? `${g},${h}` : `${h},${g}`; if (edges.has(k)) edges.set(k, null); else edges.set(k, [a, b]) }
  const on = (v, ax, c) => Math.abs(P[v * 3 + ax] - c) < 1e-3, made = new Map()
  const point = (f, px, py, pz) => { const key = `${f},${px},${py},${pz}`; let o = made.get(key); if (o === undefined) { o = from.length; made.set(key, o); from.push(f); P.push(px, py, pz) } return o }
  // Two sides' skirts, the ground with those where the mesh ends, and the other two sides'. A side's is drawn only beside an unlike level, and a tile is one run of its indices (pick.js).
  const own = geo.length, hung = [[], [], [], [], []], ground = idx
  for (const e of edges.values()) {
    if (!e || SIDES.some(([ax, far]) => { const c = (ax ? z : x) + far * s; return on(e[0], ax, c) && on(e[1], ax, c) })) continue
    const [a, b] = e, [c, d] = e.map((v) => point(v, P[v * 3], P[v * 3 + 1] - CUT, P[v * 3 + 2]))
    hung[4].push(b, a, c, b, c, d)
  }
  fill?.forEach((quads, i) => {
    const [ax, far] = SIDES[i], c = (ax ? z : x) + far * s, w = 2 - ax, flip = (ax === 2) === !!far
    for (const quad of quads) {
      const [p, q, r, t] = quad.map(([u, y, f]) => (Math.abs(P[f * 3 + w] - u) < 1e-4 && Math.abs(P[f * 3 + 1] - y) < 1e-4 ? f : point(f, ax ? u : c, y, ax ? c : u)))
      const face = (a, b, d) => { if (a !== b && b !== d && d !== a) hung[i].push(...(flip ? [a, b, d] : [a, d, b])) }
      face(p, q, r); face(r, q, t)
    }
  })
  const runs = [hung[0], hung[1], ground, hung[4], hung[2], hung[3]], is = []
  idx = []
  for (const r of runs) { is.push(idx.length); for (const i of r) idx.push(i) }
  const n = from.length
  if (n > 65535) throw new Error(`v19 tile ${l} at ${x},${z}: ${n} vertices, more than 16-bit indices reach`)
  let y0 = Infinity, y1 = -Infinity
  for (let v = 0; v < n; v++) { y0 = Math.min(y0, P[v * 3 + 1]); y1 = Math.max(y1, P[v * 3 + 1]) }
  const ni = idx.length, data = new ArrayBuffer(n * 20 + Math.ceil(ni / 2) * 4), pq = new Uint16Array(data, 0, n * 4), nq = new Int8Array(data, n * 8, n * 4), cq = new Uint8Array(data, n * 12, n * 4), aq = new Uint8Array(data, n * 16, n * 4), out = new Float32Array(8), wide = s * 1.25, tall = Math.max(y1 - y0, 0.01)
  for (let v = 0; v < n; v++) {
    const f = from[v]
    // To the nearest step, so a point hems.js has already snapped stays where it is.
    pq[v * 4] = clamp(Math.round(((P[v * 3] - x + s / 8) / wide) * 65535), 0, 65535); pq[v * 4 + 1] = Math.round(((P[v * 3 + 1] - y0) / tall) * 65535); pq[v * 4 + 2] = clamp(Math.round(((P[v * 3 + 2] - z + s / 8) / wide) * 65535), 0, 65535)
    if (v >= own) { pq[v * 4 + 3] = pq[f * 4 + 3]; for (let q = 0; q < 4; q++) { nq[v * 4 + q] = nq[f * 4 + q]; cq[v * 4 + q] = cq[f * 4 + q]; aq[v * 4 + q] = aq[f * 4 + q] } continue }
    paint(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], N[v * 3], N[v * 3 + 1], N[v * 3 + 2], out)
    pq[v * 4 + 3] = out[7] * 65535
    for (let q = 0; q < 3; q++) { nq[v * 4 + q] = N[v * 3 + q] * 127; aq[v * 4 + q] = out[4 + q] * 255 }
    for (let q = 0; q < 4; q++) cq[v * 4 + q] = out[q] * 255
    aq[v * 4 + 3] = fl[v] ? 255 : 0
  }
  new Uint16Array(data, n * 20, ni).set(idx)
  return { head: { l, x, z, s, y0: +y0.toFixed(3), y1: +y1.toFixed(3), nv: n, ni, is: is.slice(1) }, data }
}
