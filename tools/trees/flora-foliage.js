/**
 * One closed, folded foliage blob wrapped over a tree's upper wood (design/pocket/flora/species.md,
 * "First mesh pass"). The surface blends a shell at a set distance from the wood with an ellipsoid
 * round all of it, and 3D noise pushes it in and out; a band round the wood is forced inside so no
 * branch tip pokes through. Plain arrays in and out, in metres.
 */

import { decimate } from '../../src/mesh/decimate.js'

function hash3(x, y, z, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

/** Smooth value noise in [-1, 1]. */
function valueNoise(x, y, z, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
  const s = (t) => t * t * (3 - 2 * t)
  const fx = s(x - xi), fy = s(y - yi), fz = s(z - zi)
  let out = 0
  for (let c = 0; c < 8; c++) {
    const dx = c & 1, dy = (c >> 1) & 1, dz = c >> 2
    const w = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz)
    out += w * hash3(xi + dx, yi + dy, zi + dz, seed)
  }
  return out * 2 - 1
}

/**
 * @param wood       unwelded wood positions in metres (Float32Array, 9 per face)
 * @param from       fraction of the wood's height above which the blob wraps it
 * @param radius     metres from the wood to the blob's mean surface
 * @param round      0 follows the limbs (a cross from below on a four-limbed tree), 1 is the ellipsoid
 * @param fold       metres the noise pushes the surface in and out; under `radius - cover` keeps it whole
 * @param foldScale  metres across one fold
 * @param cover      metres round the wood always inside, so every tip is covered; with `tipCover` it
 *                   grows from 0 at the trunk axis to `cover` at the farthest tip, leaving the trunk bare
 * @param dome       metres the underside rises at the trunk over its rim, so from below the canopy domes
 * @returns { inside(x, y, z), rawTris, mesh(tris) } -- mesh decimates the surface to a triangle budget
 */
export function foliageBlob(wood, { from = 0.45, radius = 2.6, fold = 1.6, foldScale = 2.4, cover = 0.9, tipCover = false, dome = 0, round = 0.5, cell = 0.3, seed = 7 } = {}) {
  let minY = Infinity, maxY = -Infinity
  for (let i = 1; i < wood.length; i += 3) { minY = Math.min(minY, wood[i]); maxY = Math.max(maxY, wood[i]) }
  const cutY = minY + from * (maxY - minY)
  const pts = []
  const seen = new Set()
  for (let i = 0; i < wood.length; i += 3) {
    if (wood[i + 1] < cutY) continue
    const key = `${wood[i].toFixed(3)},${wood[i + 1].toFixed(3)},${wood[i + 2].toFixed(3)}`
    if (seen.has(key)) continue
    seen.add(key)
    pts.push(wood[i], wood[i + 1], wood[i + 2])
  }
  if (!pts.length) throw new Error(`no wood above ${from} of the height to wrap`)

  // The trunk axis is the foot of the wood; spread is the farthest tip from it.
  const foot = [0, 0], footY = minY + 0.1 * (maxY - minY)
  let footN = 0
  for (let i = 0; i < wood.length; i += 3) if (wood[i + 1] < footY) { foot[0] += wood[i]; foot[1] += wood[i + 2]; footN++ }
  foot[0] /= footN; foot[1] /= footN
  let spread = 0
  for (let i = 0; i < pts.length; i += 3) spread = Math.max(spread, Math.hypot(pts[i] - foot[0], pts[i + 2] - foot[1]))

  // Grid with a margin wide enough that its boundary is always outside.
  const reach = radius + fold + 2 * cell
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < pts.length; i++) { lo[i % 3] = Math.min(lo[i % 3], pts[i]); hi[i % 3] = Math.max(hi[i % 3], pts[i]) }
  for (let k = 0; k < 3; k++) { lo[k] -= reach; hi[k] += reach }
  const [nx, ny, nz] = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k]) / cell) + 1)
  const N = nx * ny * nz
  const at = (i, j, k) => i + nx * (j + ny * k)

  // Distance to the nearest wood point, splatted within reach.
  const dist = new Float32Array(N).fill(Infinity)
  const r = Math.ceil(reach / cell)
  for (let p = 0; p < pts.length; p += 3) {
    const ci = Math.round((pts[p] - lo[0]) / cell), cj = Math.round((pts[p + 1] - lo[1]) / cell), ck = Math.round((pts[p + 2] - lo[2]) / cell)
    for (let k = Math.max(0, ck - r); k <= Math.min(nz - 1, ck + r); k++)
      for (let j = Math.max(0, cj - r); j <= Math.min(ny - 1, cj + r); j++)
        for (let i = Math.max(0, ci - r); i <= Math.min(nx - 1, ci + r); i++) {
          const d = Math.hypot(lo[0] + i * cell - pts[p], lo[1] + j * cell - pts[p + 1], lo[2] + k * cell - pts[p + 2])
          const c = at(i, j, k)
          if (d < dist[c]) dist[c] = d
        }
  }

  // Signed field, positive inside: metres inside the shell and the ellipsoid, blended, plus noise.
  const mid = [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2), half = [0, 1, 2].map((k) => (hi[k] - lo[k]) / 2 - reach + radius)
  const meanHalf = (half[0] + half[1] + half[2]) / 3
  const s = new Float32Array(N)
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = at(i, j, k)
    const px = lo[0] + i * cell, py = lo[1] + j * cell, pz = lo[2] + k * cell
    const nz2 = valueNoise(px / foldScale, py / foldScale, pz / foldScale, seed) * 0.7 + valueNoise(px / foldScale * 2.1, py / foldScale * 2.1, pz / foldScale * 2.1, seed + 1) * 0.3
    const shell = radius - Math.min(dist[c], reach)
    const ellipsoid = (1 - Math.hypot((px - mid[0]) / half[0], (py - mid[1]) / half[1], (pz - mid[2]) / half[2])) * meanHalf
    const rh = Math.min(1, Math.hypot(px - foot[0], pz - foot[1]) / spread)
    let body = shell + (ellipsoid - shell) * round + fold * nz2
    if (dome) body = Math.min(body, py - (cutY - radius + dome * (1 - rh * rh)) + fold * 0.5 * nz2)
    s[c] = Math.max(body, (tipCover ? cover * rh : cover) - dist[c])
  }

  // One body: keep the largest inside component, then fill every void the outside can't reach.
  const flood = (start, pass) => {
    const mark = new Int32Array(N).fill(-1)
    let best = -1, bestSize = 0, label = 0
    for (const seedCell of start) {
      if (mark[seedCell] >= 0 || !pass(seedCell)) continue
      const stack = [seedCell]
      mark[seedCell] = label
      let size = 0
      while (stack.length) {
        const c = stack.pop()
        size++
        const i = c % nx, j = Math.floor(c / nx) % ny, k = Math.floor(c / (nx * ny))
        for (const [di, dj, dk] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
          const a = i + di, b = j + dj, e = k + dk
          if (a < 0 || b < 0 || e < 0 || a >= nx || b >= ny || e >= nz) continue
          const d = at(a, b, e)
          if (mark[d] < 0 && pass(d)) { mark[d] = label; stack.push(d) }
        }
      }
      if (size > bestSize) { bestSize = size; best = label }
      label++
    }
    return { mark, best }
  }
  const all = { [Symbol.iterator]: function* () { for (let c = 0; c < N; c++) yield c } }
  const body = flood(all, (c) => s[c] > 0)
  for (let c = 0; c < N; c++) if (s[c] > 0 && body.mark[c] !== body.best) s[c] = -1e-3
  const outside = flood([0], (c) => s[c] <= 0)
  for (let c = 0; c < N; c++) if (s[c] <= 0 && outside.mark[c] < 0) s[c] = 1e-3

  // Surface nets: a vertex per sign-changing cell at its mean edge crossing, a quad per crossed edge.
  const cellVert = new Int32Array(N).fill(-1)
  const verts = []
  const corners = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]]
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = corners.map(([a, b, e]) => s[at(i + a, j + b, k + e)])
    if (v.every((x) => x > 0) || v.every((x) => x <= 0)) continue
    let px = 0, py = 0, pz = 0, m = 0
    for (const [a, b] of edges) {
      if ((v[a] > 0) === (v[b] > 0)) continue
      const t = v[a] / (v[a] - v[b])
      px += corners[a][0] + (corners[b][0] - corners[a][0]) * t
      py += corners[a][1] + (corners[b][1] - corners[a][1]) * t
      pz += corners[a][2] + (corners[b][2] - corners[a][2]) * t
      m++
    }
    cellVert[at(i, j, k)] = verts.length / 3
    verts.push(lo[0] + (i + px / m) * cell, lo[1] + (j + py / m) * cell, lo[2] + (k + pz / m) * cell)
  }
  const idx = []
  const tri = (a, b, c, out) => {
    // Wind so the face normal points along `out`, the inside-to-outside direction of the crossed edge.
    const ux = verts[b * 3] - verts[a * 3], uy = verts[b * 3 + 1] - verts[a * 3 + 1], uz = verts[b * 3 + 2] - verts[a * 3 + 2]
    const vx = verts[c * 3] - verts[a * 3], vy = verts[c * 3 + 1] - verts[a * 3 + 1], vz = verts[c * 3 + 2] - verts[a * 3 + 2]
    const d = (uy * vz - uz * vy) * out[0] + (uz * vx - ux * vz) * out[1] + (ux * vy - uy * vx) * out[2]
    d >= 0 ? idx.push(a, b, c) : idx.push(a, c, b)
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const here = s[at(i, j, k)] > 0
    for (let axis = 0; axis < 3; axis++) {
      const step = [[1, 0, 0], [0, 1, 0], [0, 0, 1]][axis]
      if ((s[at(i + step[0], j + step[1], k + step[2])] > 0) === here) continue
      // The four cells round this edge, in order round it.
      const ring = axis === 0 ? [[0, -1, -1], [0, 0, -1], [0, 0, 0], [0, -1, 0]]
        : axis === 1 ? [[-1, 0, -1], [0, 0, -1], [0, 0, 0], [-1, 0, 0]]
          : [[-1, -1, 0], [0, -1, 0], [0, 0, 0], [-1, 0, 0]]
      const q = ring.map(([a, b, e]) => cellVert[at(i + a, j + b, k + e)])
      if (q.some((x) => x < 0)) throw new Error('surface nets: crossed edge without its four cell vertices')
      const out = step.map((x) => (here ? x : -x))
      tri(q[0], q[1], q[2], out)
      tri(q[0], q[2], q[3], out)
    }
  }

  const inside = (x, y, z) => {
    const i = Math.round((x - lo[0]) / cell), j = Math.round((y - lo[1]) / cell), k = Math.round((z - lo[2]) / cell)
    return i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz && s[at(i, j, k)] > 0
  }
  const mesh = (tris) => {
    const dec = decimate({ positions: Float32Array.from(verts), indices: Uint32Array.from(idx) }, tris, { uvMode: 'drop' })
    return { positions: dec.positions, indices: dec.indices, tris: dec.indices.length / 3 }
  }
  return { inside, rawTris: idx.length / 3, mesh }
}
