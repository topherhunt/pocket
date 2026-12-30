// Hangs a dark room behind each doorway of a built house, so it reads as one she could walk into (design/43-remesh.md "Touch-ups"). build.mjs runs it on a building whose
// manifest entry has `openings` (patches.py), whose hole the build left bare. Its mouth is wider than the hole, so its edge hides in the rim, and it opens out toward its
// back wall as far as the house's shell lets it. It wears one plain patch of the outside's paint, mirrored from tile to tile, that COLOR_0 darkens to black at the
// back wall's middle. The mesh stays one primitive, the insides last; its extras' `insides` is their [first index, count].
import { decodeMap } from './stamp.mjs'
import { writeShaded } from './shaded-mesh.mjs'
import { readGlbChunks, viewOf } from '../../tripo-pack.mjs'
import { readAccessor } from '../../props/gen/delight.mjs'

/** Rings from the mouth to the back wall: the share of the depth, and of the paint's brightness. The back wall goes on darkening, to black at its middle. */
const RINGS = [[0, 0.7], [0.06, 0.62], [0.16, 0.45], [0.5, 0.16], [1, 0.05]]
/** How far each ring stays inside the shell and the rooms already there, metres, and how much wider than its mouth a room may grow, or one round a perch. */
const CLEAR_M = [0.01, 0.1, 0.18, 0.12, 0.12], WIDEST = 4, WIDEST_PERCH = 1.3
/** How far the mouth lies in front of the hole's edge and runs into the rim past it, metres; and how far from a hole's ellipse, as a share of it, and from its plane its edge may lie. */
const MOUTH = { fore: 0.02, rim: 0.05 }, EDGE = { share: 1.12, torn: 1.5, off: 0.6 }
/** The share of a hole's ellipse inside which nothing of the outside belongs. */
const SCRAP = 0.92
/** Sides of a tunnel `r` metres wide: even, for the mirrored tiles to meet. */
const sidesOf = (r) => (r > 0.8 ? 12 : 8)
/** The patch's side in texels, and the texels it stays clear of a chart's edge. */
const PATCH = 40, CLEAR = 2

/** The box [u0, v0, u1, v1], in texels, of the plainest PATCH x PATCH square of the map that lies in one chart: the one whose texels are nearest the outside's middle colour. */
function plainPatch(uv, idx, { pam, start }, px, pages) {
  const parent = Array.from({ length: uv.length / 2 }, (_, i) => i), root = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i }
  const at = new Map()
  for (let i = 0; i < parent.length; i++) { const k = `${Math.round(uv[2 * i] * px * 64)},${Math.round(uv[2 * i + 1] * px * 64)}`; if (at.has(k)) parent[root(i)] = root(at.get(k)); else at.set(k, i) }
  for (let t = 0; t < idx.length; t += 3) for (const k of [1, 2]) parent[root(idx[t + k])] = root(idx[t])
  const chart = new Int32Array(px * px).fill(-1)
  for (let t = 0; t < idx.length; t += 3) {
    const [[ax, ay], [bx, by], [cx, cy]] = [0, 1, 2].map((k) => [uv[2 * idx[t + k]] * px, uv[2 * idx[t + k] + 1] * px]), area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay), id = root(idx[t])
    if (!area) continue
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y < Math.min(px, Math.max(ay, by, cy)); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x < Math.min(px, Math.max(ax, bx, cx)); x++) {
      const dx = x + 0.5 - ax, dy = y + 0.5 - ay, b = (dx * (cy - ay) - (cx - ax) * dy) / area, c = ((bx - ax) * dy - dx * (by - ay)) / area
      if (b >= -1e-6 && c >= -1e-6 && b + c <= 1 + 1e-6) chart[y * px + x] = id
    }
  }
  const drawn = [...chart.keys()].filter((i) => chart[i] >= 0)
  const middle = [0, 1, 2].map((n) => drawn.map((i) => pam[start + 4 * i + n]).sort((a, b) => a - b)[drawn.length >> 1])
  const off = new Float32Array(px * px)
  for (const i of drawn) off[i] = Math.hypot(...middle.map((m, n) => pam[start + 4 * i + n] - m))
  const page = px / pages
  let best = null
  for (let y = 0; y + PATCH <= px; y += 2) for (let x = 0; x + PATCH <= px; x += 2) {
    if (Math.floor(x / page) !== Math.floor((x + PATCH - 1) / page) || Math.floor(y / page) !== Math.floor((y + PATCH - 1) / page)) continue
    const id = chart[y * px + x]
    let sum = 0
    for (let j = y; sum < Infinity && j < y + PATCH; j++) for (let i = x; i < x + PATCH; i++) { if (id < 0 || chart[j * px + i] !== id) { sum = Infinity; break } sum += off[j * px + i] ** 4 }
    if (sum < (best?.sum ?? Infinity)) best = { sum, box: [x + CLEAR, y + CLEAR, x + PATCH - CLEAR, y + PATCH - CLEAR] }
  }
  if (!best) throw new Error(`insides: no chart holds a ${PATCH} texel patch`)
  return best.box
}

/** The points, in the file's units, along the bare edges of the mesh. */
function bareEdges(pos, idx) {
  const key = (i) => [0, 1, 2].map((d) => Math.round(pos[3 * i + d] * 1e5)).join(), edges = new Map()
  for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = idx[t + k], b = idx[t + (k + 1) % 3], back = `${key(b)} ${key(a)}`
    if (!edges.delete(back)) edges.set(`${key(a)} ${key(b)}`, [a, b])
  }
  return [...edges.values()].flatMap(([a, b]) => [0, 0.25, 0.5, 0.75].map((s) => [0, 1, 2].map((d) => pos[3 * a + d] * (1 - s) + pos[3 * b + d] * s)))
}

/** An opening's middle and axes: across, up and out of the wall. */
function frameOf({ at, to }) {
  const l = Math.hypot(...to), z = to.map((v) => v / l), w = Math.hypot(z[2], z[0]), x = [z[2] / w, 0, -z[0] / w]
  return { at, x, y: [z[1] * x[2], z[2] * x[0] - z[0] * x[2], -z[1] * x[0]], z }
}
const dot = (p, q) => p.reduce((s, v, d) => s + v * q[d], 0)

/** The triangles without the scraps of what hung in a doorway, which the plug left joined to its rim: those centred well inside a hole that has no perch. */
function withoutScraps(game, idx, openings) {
  const frames = openings.filter((o) => !o.perch).map((o) => ({ ...frameOf(o), r: o.r }))
  const scrap = (t) => {
    const middle = [0, 1, 2].map((d) => (game[idx[t]][d] + game[idx[t + 1]][d] + game[idx[t + 2]][d]) / 3)
    return frames.some(({ at, x, y, z, r }) => { const p = middle.map((v, d) => v - at[d]); return Math.hypot(dot(p, x) / r[0], dot(p, y) / r[1]) < SCRAP && Math.abs(dot(p, z)) < EDGE.off })
  }
  return idx.filter((_, i) => !scrap(i - i % 3))
}

/** How far a ray from `p` along the unit `d` goes before it leaves the solid the triangles `tris` ([corner, edge, edge]) bound. */
function wayOut(tris, p, d) {
  let far = Infinity
  for (const [a, e, f] of tris) {
    const h = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]], det = dot(e, h)
    if (det > -1e-9) continue // it enters here
    const s = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], u = dot(s, h) / det
    if (u < 0 || u > 1) continue
    const q = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]], v = dot(d, q) / det
    if (v < 0 || u + v > 1) continue
    const t = dot(f, q) / det
    if (t > 0 && t < far) far = t
  }
  return far
}

/** Writes the built `file` to `dest` with an inside behind each of `openings`; `frame` { unit, origin } takes the manifest's game metres into the file, the last `curtain` triangles are its curtain (both still.py), and the map is `pages` x `pages` texture-array layers. */
export function insides(file, dest, openings, { unit, origin }, curtain, pages) {
  const { json, bin } = readGlbChunks(file)
  if (json.meshes[0].extras?.insides) throw new Error(`insides: ${file} has its insides already`)
  const prim = json.meshes[0].primitives[0], read = (k) => Array.from(readAccessor(json, bin, k))
  const out = { pos: read(prim.attributes.POSITION), nrm: read(prim.attributes.NORMAL), uv: read(prim.attributes.TEXCOORD_0), idx: read(prim.indices) }
  const game = Array.from({ length: out.pos.length / 3 }, (_, i) => origin.map((o, d) => (out.pos[3 * i + d] - o) / unit)), whole = out.idx.length
  const cloth = out.idx.splice(whole - 3 * curtain)
  out.idx = withoutScraps(game, out.idx, openings)
  out.shade = Array(out.pos.length / 3).fill(1)
  const map = decodeMap(viewOf(json, bin, json.images[0].bufferView)), px = Math.sqrt((map.pam.length - map.start) / 4)
  const [u0, v0, u1, v1] = plainPatch(out.uv, out.idx, map, px, pages)
  const bare = bareEdges(out.pos, out.idx).map((p) => p.map((v, d) => (v - origin[d]) / unit))
  const solid = (a, b, c) => [a, b.map((v, d) => v - a[d]), c.map((v, d) => v - a[d])]
  const shell = Array.from({ length: out.idx.length / 3 }, (_, t) => solid(...[0, 1, 2].map((k) => game[out.idx[3 * t + k]])))
  out.idx.push(...cloth)
  const from = out.idx.length
  const tile = (a, b) => [(u0 + (u1 - u0) * a) / px, (v0 + (v1 - v0) * b) / px]
  const push = (p, n, uv, shade) => { game.push(p); out.pos.push(...p.map((v, d) => origin[d] + v * unit)); out.nrm.push(...n); out.uv.push(...uv); out.shade.push(shade); return out.pos.length / 3 - 1 }
  let shut = 0 // the insides' triangles already in `shell`
  const rooms = [] // each back wall's width over its mouth's
  // The perches' rooms come first, being the smaller: the door's then grows round them.
  for (const opening of openings.toSorted((a, b) => Boolean(b.perch) - Boolean(a.perch))) {
    const { r, deep } = opening, { at, x, y, z } = frameOf(opening)
    const n = sidesOf(r[0]), point = (a, b, c) => at.map((v, d) => v + x[d] * a + y[d] * b + z[d] * c)
    // The hole's edge as [angle, radius, depth], the radius in units of its ellipse: the mouth follows it and clears it on every side.
    const edge = bare.map((p) => p.map((v, d) => v - at[d])).filter((p) => Math.abs(dot(p, z)) < EDGE.off).map((p) => [dot(p, x) / r[0], dot(p, y) / r[1], dot(p, z)]).map(([a, b, c]) => [Math.atan2(b, a), Math.hypot(a, b), c]).filter(([, far]) => far < EDGE.torn)
    if (!edge.length) throw new Error(`insides: ${file} has no hole at ${at}`)
    const mouth = Array.from({ length: n }, (_, i) => {
      const t = (i + 0.5) / n * 2 * Math.PI, side = edge.filter(([a, far]) => far > 0.8 && Math.cos(a - t) > Math.cos(2 * Math.PI / n)), close = side.filter(([, far]) => far < EDGE.share)
      const near = close.length ? close : side // a ragged perch hole's edge can lie further out
      if (!near.length) throw new Error(`insides: ${file}'s hole at ${at} has a side with no edge`)
      return { reach: Math.max(1, ...near.map(([, far]) => far)) / Math.cos(Math.PI / n), c: near.reduce((s, [, , c]) => s + c, 0) / near.length + MOUTH.fore }
    })
    // Each ring as metres from the axis at its angles: the mouth's, then what a straight wall from there to the widest back would have, wherever the shell leaves room for it.
    const wide = Array.from({ length: n }, (_, i) => Math.hypot(Math.cos((i + 0.5) / n * 2 * Math.PI) * (r[0] * mouth[i].reach + MOUTH.rim), Math.sin((i + 0.5) / n * 2 * Math.PI) * (r[1] * mouth[i].reach + MOUTH.rim)))
    const way = Array.from({ length: n }, (_, i) => { const a = Math.cos((i + 0.5) / n * 2 * Math.PI) * r[0], b = Math.sin((i + 0.5) / n * 2 * Math.PI) * r[1], l = Math.hypot(a, b); return [a / l, b / l] })
    const depth = (share, i) => mouth[i].c * (1 - share) - share * deep
    const room = (k, i) => Math.min(...[-0.5, -0.25, 0, 0.25, 0.5].map((s) => {
      const j = (i + Math.sign(s) + n) % n, [a, b] = way[i].map((v, k) => v * (1 - Math.abs(s)) + way[j][k] * Math.abs(s)), l = Math.hypot(a, b)
      return wayOut(shell, point(0, 0, depth(RINGS[k][0], i)), x.map((v, d) => (v * a + y[d] * b) / l))
    })) - CLEAR_M[k]
    const back = wide.map((w, i) => Math.min(w * (opening.perch ? WIDEST_PERCH : WIDEST), room(RINGS.length - 1, i)))
    rooms.push(+(back.reduce((s, v) => s + v, 0) / wide.reduce((s, v) => s + v, 0)).toFixed(2))
    const rings = RINGS.map(([share, shade], k) => Array.from({ length: n }, (_, i) => {
      const straight = wide[i] + (back[i] - wide[i]) * share, far = Math.min(straight, room(k, i))
      if (!(far > 0)) throw new Error(`insides: ${file}'s shell leaves no room ${share * deep} m behind its hole at ${at}`)
      const [a, b] = way[i]
      return push(point(a * far, b * far, depth(share, i)), x.map((v, d) => -(v * a + y[d] * b)), tile(i % 2, k % 2), shade)
    }))
    for (let k = 1; k < rings.length; k++) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, [a, b] = [rings[k - 1], rings[k]]
      out.idx.push(a[i], b[j], b[i], a[i], a[j], b[j])
    }
    const last = rings.at(-1), middle = push(point(0, 0, -deep), z, tile(0, 0), 0)
    for (let i = 0; i < n; i++) out.idx.push(middle, last[i], last[(i + 1) % n])
    for (let t = from + 3 * shut; t < out.idx.length; t += 3, shut++) shell.push(solid(...[0, 1, 2].map((k) => game[out.idx[t + k]])))
  }
  writeShaded(dest, { json, bin }, out, { insides: [from, out.idx.length - from] })
  return { tris: (out.idx.length - from) / 3, scraps: (whole - from) / 3, wide: rooms, patch: [u0, v0, u1, v1] }
}
