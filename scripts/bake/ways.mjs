// What the ground shader needs to know about roads and paths (design/07-terrain-material.md). rasterWays writes a tile's distance mask; carveWays cuts a mesh along a way's band so only its ragged edge needs blending; splitTriangles sorts a mesh so the triangles that take one fetch come first. A way is [kind (0 road, 1 path), ax, az, bx, bz] in island metres.
import { TILE } from '../../src/world/format.js'
import { dequantize } from '../../src/world/mesh.js'
import { pathOf, LAYER, WAY_BAND, WAY_RANGE_M, WAY_TEXELS, CLIFF_FLAT, CLIFF_FULL } from '../../src/world/ground-layers.js'

// Cuts fall this far inside the band's promise: a cut vertex sits on a chord of a curved distance field, and a cut this close to a corner is skipped as a sliver.
const SLACK_M = 0.05
// Half a corridor's margin past a band. It must leave the corridor wider than any L0 edge (under 2 m), so no triangle crosses a band without a corner showing it.
const CORRIDOR_M = 0.5
const CORE_LAYER = [LAYER.cobble, LAYER.path]

function ptSeg(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz
  const s = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2))
  return Math.hypot(x - ax - s * dx, z - az - s * dz)
}
const segDist = (w, x, z) => ptSeg(x, z, w[1], w[2], w[3], w[4])
const side = (ax, az, bx, bz, x, z) => (bx - ax) * (z - az) - (bz - az) * (x - ax)

/** Metres between a way and the triangle with xz corners T = [ax, az, bx, bz, cx, cz]; 0 when they overlap. */
function triDist(w, T) {
  const [, px, pz, qx, qz] = w
  let inside = 0, best = Infinity
  for (let e = 0; e < 3; e++) {
    const ax = T[e * 2], az = T[e * 2 + 1], bx = T[(e * 2 + 2) % 6], bz = T[(e * 2 + 3) % 6]
    const sp = side(ax, az, bx, bz, px, pz), sq = side(ax, az, bx, bz, qx, qz)
    if (sp * sq < 0 && side(px, pz, qx, qz, ax, az) * side(px, pz, qx, qz, bx, bz) < 0) return 0
    inside += Math.sign(sp)
    best = Math.min(best, ptSeg(px, pz, ax, az, bx, bz), ptSeg(qx, qz, ax, az, bx, bz), ptSeg(ax, az, px, pz, qx, qz))
  }
  return Math.abs(inside) === 3 ? 0 : best
}

/** A tile's .ways bytes (WAY_TEXELS square, road then path per texel, 255 on the way falling to 0 at WAY_RANGE_M), or null when no way comes within range. */
export function rasterWays(ways, x0, z0) {
  const out = new Uint8Array(WAY_TEXELS * WAY_TEXELS * 2), step = TILE / WAY_TEXELS
  let any = false
  for (let q = 0; q < WAY_TEXELS; q++) for (let p = 0; p < WAY_TEXELS; p++) {
    const x = x0 + (p + 0.5) * step, z = z0 + (q + 0.5) * step
    const near = [WAY_RANGE_M, WAY_RANGE_M]
    for (const w of ways) near[w[0]] = Math.min(near[w[0]], segDist(w, x, z))
    for (const kind of [0, 1]) {
      const b = Math.round(255 * (1 - near[kind] / WAY_RANGE_M))
      out[(q * WAY_TEXELS + p) * 2 + kind] = b
      if (b > 0) any = true
    }
  }
  return any ? out : null
}

// Replaces s.index, splitting each edge where at(lo, hi) gives a parameter from vertex lo to hi (lo < hi). Keyed by edge, so the two triangles on one edge agree and no T-junction opens; a triangle is fanned from its first new vertex, which keeps an iso line's two crossings joined by an edge.
function splitEdges(s, at) {
  const mids = new Map(), out = []
  const lerp = (a, b, t) => {
    const v = s.position.length / 3, near = t < 0.5 ? a : b
    for (let c = 0; c < 3; c++) {
      s.position.push(s.position[a * 3 + c] + t * (s.position[b * 3 + c] - s.position[a * 3 + c]))
      s.normal.push(s.normal[a * 3 + c] + t * (s.normal[b * 3 + c] - s.normal[a * 3 + c]))
      s.color.push(s.color[a * 3 + c] + t * (s.color[b * 3 + c] - s.color[a * 3 + c]))
    }
    const sameLayers = s.ground[a * 4] === s.ground[b * 4] && s.ground[a * 4 + 1] === s.ground[b * 4 + 1]
    const w = sameLayers ? s.ground[a * 4 + 2] + t * (s.ground[b * 4 + 2] - s.ground[a * 4 + 2]) : s.ground[near * 4 + 2]
    s.ground.push(s.ground[near * 4], s.ground[near * 4 + 1], w, s.ground[a * 4 + 3] + t * (s.ground[b * 4 + 3] - s.ground[a * 4 + 3]))
    return v
  }
  for (let f = 0; f < s.index.length; f += 3) {
    const poly = []
    let first = -1
    for (let e = 0; e < 3; e++) {
      const u = s.index[f + e], v = s.index[f + (e + 1) % 3], lo = Math.min(u, v), hi = Math.max(u, v), key = lo * 2 ** 26 + hi
      let m = mids.get(key)
      if (m === undefined) {
        const t = at(lo, hi)
        m = t === null ? -1 : lerp(lo, hi, t)
        mids.set(key, m)
      }
      poly.push(u)
      if (m >= 0) { if (first < 0) first = poly.length; poly.push(m) }
    }
    if (first < 0) { out.push(poly[0], poly[1], poly[2]); continue }
    const n = poly.length
    for (let k = 1; k + 1 < n; k++) out.push(poly[first], poly[(first + k) % n], poly[(first + k + 1) % n])
  }
  s.index = out
}

/** A vertex mask for simplify: those near enough to a way that carveWays needs them kept. */
export function wayCorridor(position, ways) {
  const near = new Uint8Array(position.length / 3)
  for (let v = 0; v < near.length; v++) near[v] = ways.some((w) => segDist(w, position[v * 3], position[v * 3 + 2]) < WAY_BAND[w[0]].outer + CORRIDOR_M) ? 1 : 0
  return near
}

/**
 * The mesh cut along each way's band, so the ragged edge is its own run of triangles. Triangles in a way's solid core get cloned corners naming the way's own layer, which the one-fetch program draws. Rock is left whole: ways do not paint cliffs. No way, same mesh.
 * `m` { position, normal (Int8), color, ground, index } as simplify and weld produce it, at L0 resolution along ways (wayCorridor); returns the same shape. On a simplified mesh's long triangles the corners would not show the band, and needles fanned across it would shatter.
 */
export function carveWays(m, ways) {
  if (ways.length === 0) return m
  const s = { position: Array.from(m.position), normal: Array.from(m.normal), color: Array.from(m.color), ground: Array.from(m.ground), index: Array.from(m.index) }
  const ny = (v) => s.normal[v * 3 + 1] / Math.hypot(s.normal[v * 3], s.normal[v * 3 + 1], s.normal[v * 3 + 2])

  const byKind = [0, 1].map((kind) => ways.filter((w) => w[0] === kind))
  const fields = [new Map(), new Map()]
  const dist = (kind, v) => {
    let d = fields[kind].get(v)
    if (d === undefined) {
      d = Infinity
      for (const w of byKind[kind]) d = Math.min(d, segDist(w, s.position[v * 3], s.position[v * 3 + 2]))
      fields[kind].set(v, d)
    }
    return d
  }
  for (const kind of [0, 1]) for (const iso of [WAY_BAND[kind].inner - SLACK_M, WAY_BAND[kind].outer + SLACK_M]) {
    if (byKind[kind].length === 0) continue
    splitEdges(s, (lo, hi) => {
      if (ny(lo) <= CLIFF_FULL && ny(hi) <= CLIFF_FULL) return null
      const a = dist(kind, lo) - iso, b = dist(kind, hi) - iso
      return a < 0 === b < 0 || Math.min(Math.abs(a), Math.abs(b)) < SLACK_M / 2 ? null : a / (a - b)
    })
  }

  const clones = [new Map(), new Map()]
  const clone = (kind, v) => {
    let c = clones[kind].get(v)
    if (c === undefined) {
      c = s.position.length / 3
      for (let i = 0; i < 3; i++) { s.position.push(s.position[v * 3 + i]); s.normal.push(s.normal[v * 3 + i]); s.color.push(s.color[v * 3 + i]) }
      s.ground.push(CORE_LAYER[kind], CORE_LAYER[kind], 0, s.ground[v * 4 + 3])
      clones[kind].set(v, c)
    }
    return c
  }
  for (let f = 0; f < s.index.length; f += 3) {
    const tri = [s.index[f], s.index[f + 1], s.index[f + 2]]
    if (tri.some((v) => ny(v) <= CLIFF_FLAT)) continue
    const inCore = (kind) => byKind[kind].length > 0 && tri.every((v) => dist(kind, v) <= WAY_BAND[kind].inner)
    const clearOfRoad = byKind[0].length === 0 || tri.every((v) => dist(0, v) >= WAY_BAND[0].outer)
    const kind = inCore(0) ? 0 : inCore(1) && clearOfRoad ? 1 : -1
    if (kind >= 0) tri.forEach((v, e) => { s.index[f + e] = clone(kind, v) })
  }
  return { ...m, position: Float32Array.from(s.position), normal: Int8Array.from(s.normal, Math.round), color: Uint8Array.from(s.color, Math.round), ground: Uint8Array.from(s.ground, Math.round), index: Uint32Array.from(s.index) }
}

/** `index` reordered so the triangles that take one fetch come first, with blendStart: where the others begin. Full rock takes one fetch even under a way, because ways do not paint cliffs, and so does a way's core; other single-layer ground does unless a way can reach it. Reads the quantized normals, as the client does. */
export function splitTriangles(q, index, ways) {
  const { position: P, normal } = dequantize(q)
  const cheap = [], blend = []
  for (let f = 0; f < index.length; f += 3) {
    const a = index[f], b = index[f + 1], c = index[f + 2]
    const kind = pathOf(q.ground, normal, a, b, c)
    let one = kind === 'rock'
    if (kind === 'ground') {
      const T = [P[a * 3], P[a * 3 + 2], P[b * 3], P[b * 3 + 2], P[c * 3], P[c * 3 + 2]]
      one = CORE_LAYER.includes(q.ground[a * 4]) || !ways.some((w) => triDist(w, T) < WAY_BAND[w[0]].outer)
    }
    (one ? cheap : blend).push(a, b, c)
  }
  return { index: cheap.concat(blend), blendStart: cheap.length }
}
