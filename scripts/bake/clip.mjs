// Cuts an indexed triangle mesh along the 64 m tile planes (x = 64 i, z = 64 j) into one piece per tile. Cut vertices lie exactly on the plane and are shared by every triangle that meets it, so two tiles' borders carry the same points. Node only.
import { TILE } from '../../src/world/format.js'

const STRIDE = 13 // x y z, normal xyz, colour rgb (0-255), ground A B w light, per vertex while clipping

function clipPoly(poly, axis, value, keepAbove) {
  const out = []
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k], b = poly[(k + 1) % poly.length]
    const da = (a.v[axis] - value) * (keepAbove ? 1 : -1), db = (b.v[axis] - value) * (keepAbove ? 1 : -1)
    if (da >= 0) out.push(a)
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
      const t = da / (da - db), v = new Float64Array(STRIDE)
      for (let c = 0; c < STRIDE; c++) v[c] = a.v[c] + (b.v[c] - a.v[c]) * t
      // Layer ids do not interpolate: a cut vertex takes the nearer end's pair, so its weight stays a weight between those two layers.
      const near = t < 0.5 ? a.v : b.v
      v[9] = near[9]; v[10] = near[10]; v[11] = near[11]
      v[axis] = value
      out.push({ v, id: -1 })
    }
  }
  return out
}

/**
 * `mesh` { position, normal, color (0-1), ground (4 bytes a vertex), index }, `keep(cx, cz)` choosing triangles by centroid, positions shifted by (ox, oz) into island metres.
 * Returns Map "i,j" -> { i, j, position: Float32Array, normal: Int8Array (snorm), color: Uint8Array, ground: Uint8Array, index: Uint32Array }.
 */
export function clipToTiles(mesh, ox, oz, keep) {
  const { position: P, normal: N, color: C, ground: Gr, index: I } = mesh
  const tiles = new Map()
  const tile = (i, j) => {
    const key = `${i},${j}`
    let t = tiles.get(key)
    if (!t) { t = { i, j, verts: [], idx: [], byOrig: new Map(), byKey: new Map() }; tiles.set(key, t) }
    return t
  }
  const vert = (id) => {
    const v = new Float64Array(STRIDE), o = id * 3, g = id * 4
    v[0] = P[o] + ox; v[1] = P[o + 1]; v[2] = P[o + 2] + oz
    v[3] = N[o]; v[4] = N[o + 1]; v[5] = N[o + 2]
    v[6] = C[o] * 255; v[7] = C[o + 1] * 255; v[8] = C[o + 2] * 255
    v[9] = Gr[g]; v[10] = Gr[g + 1]; v[11] = Gr[g + 2]; v[12] = Gr[g + 3]
    return { v, id }
  }
  const slot = (t, pv) => {
    if (pv.id >= 0) {
      let s = t.byOrig.get(pv.id)
      if (s === undefined) { s = t.verts.length; t.verts.push(pv.v); t.byOrig.set(pv.id, s) }
      return s
    }
    const v = pv.v, key = `${Math.round(v[0] * 1e4)},${Math.round(v[1] * 1e4)},${Math.round(v[2] * 1e4)}`
    let s = t.byKey.get(key)
    if (s === undefined) { s = t.verts.length; t.verts.push(v); t.byKey.set(key, s) }
    return s
  }
  for (let f = 0; f < I.length; f += 3) {
    const a = I[f] * 3, b = I[f + 1] * 3, c = I[f + 2] * 3
    if (!keep((P[a] + P[b] + P[c]) / 3, (P[a + 2] + P[b + 2] + P[c + 2]) / 3)) continue
    const xs = [P[a] + ox, P[b] + ox, P[c] + ox], zs = [P[a + 2] + oz, P[b + 2] + oz, P[c + 2] + oz]
    const i0 = Math.floor(Math.min(...xs) / TILE), i1 = Math.floor(Math.max(...xs) / TILE), j0 = Math.floor(Math.min(...zs) / TILE), j1 = Math.floor(Math.max(...zs) / TILE)
    const corner = [vert(I[f]), vert(I[f + 1]), vert(I[f + 2])]
    if (i0 === i1 && j0 === j1) {
      const t = tile(i0, j0)
      t.idx.push(slot(t, corner[0]), slot(t, corner[1]), slot(t, corner[2]))
      continue
    }
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      let poly = corner
      poly = clipPoly(poly, 0, i * TILE, true); if (poly.length < 3) continue
      poly = clipPoly(poly, 0, (i + 1) * TILE, false); if (poly.length < 3) continue
      poly = clipPoly(poly, 2, j * TILE, true); if (poly.length < 3) continue
      poly = clipPoly(poly, 2, (j + 1) * TILE, false); if (poly.length < 3) continue
      let area = 0
      for (let k = 1; k + 1 < poly.length; k++) {
        const p = poly[0].v, q = poly[k].v, r = poly[k + 1].v
        const ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2]
        area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
      }
      if (area < 1e-6) continue
      const t = tile(i, j), s = poly.map((pv) => slot(t, pv))
      for (let k = 1; k + 1 < s.length; k++) t.idx.push(s[0], s[k], s[k + 1])
    }
  }
  const out = new Map()
  for (const [key, t] of tiles) {
    const V = t.verts.length, position = new Float32Array(V * 3), normal = new Int8Array(V * 3), color = new Uint8Array(V * 3), ground = new Uint8Array(V * 4)
    t.verts.forEach((v, s) => {
      position.set([v[0], v[1], v[2]], s * 3)
      const l = Math.hypot(v[3], v[4], v[5]) || 1
      ground.set([v[9], v[10], Math.round(v[11]), Math.round(v[12])], s * 4)
      for (let c = 0; c < 3; c++) { normal[s * 3 + c] = Math.round((v[3 + c] / l) * 127); color[s * 3 + c] = Math.max(0, Math.min(255, Math.round(v[6 + c]))) }
    })
    out.set(key, { i: t.i, j: t.j, position, normal, color, ground, index: Uint32Array.from(t.idx) })
  }
  return out
}
