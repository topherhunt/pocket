// Surface nets over a v16 field, one chunk at a time. Only the heights where a column's surface can lie are evaluated (field.js bot/top); outside that span a sample is plain ground or plain air. Three-free.

/** Mesh the chunk of N x N cells whose first lattice point is raster index (ci, cj). Returns { pos, nor, idx } as typed arrays, or null where there is no surface. pad: 2 where chunks must meet exactly: the lattice points kept past the chunk's own, so that the smoothing gives both sides of a seam the same values. */
export function meshChunk(F, ci, cj, N, pad = 0) {
  const { R, at, bot, top } = F, { nx, x0, z0, res } = R
  const W = N + 2 + 2 * pad, o0 = pad * W + pad, i0 = ci - 1 - pad, j0 = cj - 1 - pad, cb = new Int32Array(W * W), ct = new Int32Array(W * W)
  let m0 = Infinity, m1 = -Infinity
  for (let jj = 0; jj < W; jj++) for (let ii = 0; ii < W; ii++) {
    let b = Infinity, t = -Infinity
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const k = (j0 + jj + dj) * nx + i0 + ii + di
      if (bot[k] < b) b = bot[k]
      if (top[k] > t) t = top[k]
    }
    const c = jj * W + ii
    cb[c] = Math.floor(b / res) - 2; ct[c] = Math.ceil(t / res) + 2
    if (cb[c] < m0) m0 = cb[c]
    if (ct[c] > m1) m1 = ct[c]
  }
  const ny = m1 - m0 + 1, d = new Float32Array(W * W * ny)
  for (let jj = 0; jj < W; jj++) for (let ii = 0; ii < W; ii++) {
    const c = jj * W + ii, k = (j0 + jj) * nx + i0 + ii, x = x0 + (i0 + ii) * res, z = z0 + (j0 + jj) * res, o = c * ny - m0
    for (let m = m0; m <= m1; m++) d[o + m] = m < cb[c] ? -2 * res : m > ct[c] ? 2 * res : at(k, x, m * res, z)
  }

  // Where several kinds of relief are steep at once, a lone lattice point can land on the wrong side of the face and show as a hole or a peg one cell across. A point most of whose neighbours lie on the other side takes the mean of those beside it. Coarser cells are left alone: a bridge is one of them wide.
  for (let pass = 0; pass < (res <= 1 ? 2 : 0); pass++) {
    const was = d.slice(), X = ny, Z = W * ny
    for (let jj = 1; jj < W - 1; jj++) for (let ii = 1; ii < W - 1; ii++) {
      const c = jj * W + ii, o = c * ny - m0
      for (let m = Math.max(m0 + 1, cb[c]), hi = Math.min(m1 - 1, ct[c]); m <= hi; m++) {
        const k = o + m, s = was[k] < 0, beside = (s !== was[k - X] < 0) + (s !== was[k + X] < 0) + (s !== was[k - Z] < 0) + (s !== was[k + Z] < 0)
        if (beside >= 3 || beside + (s !== was[k - 1] < 0) + (s !== was[k + 1] < 0) >= 4) d[k] = (was[k - X] + was[k + X] + was[k - Z] + was[k + Z]) / 4
      }
    }
  }

  // One vertex per cell the surface crosses, at the mean of its edge crossings.
  const C = N + 1, vid = new Int32Array(C * C * ny).fill(-1), pos = [], nor = [], rim = []
  const corner = new Float32Array(8)
  for (let jj = 0; jj < C; jj++) for (let ii = 0; ii < C; ii++) {
    const c00 = o0 + jj * W + ii, c10 = c00 + 1, c01 = c00 + W, c11 = c01 + 1
    const lo = Math.max(m0, Math.min(cb[c00], cb[c10], cb[c01], cb[c11]) - 1), hi = Math.min(m1 - 1, Math.max(ct[c00], ct[c10], ct[c01], ct[c11]))
    for (let m = lo; m <= hi; m++) {
      const q = m - m0
      corner[0] = d[c00 * ny + q]; corner[1] = d[c10 * ny + q]; corner[2] = d[c01 * ny + q]; corner[3] = d[c11 * ny + q]
      corner[4] = d[c00 * ny + q + 1]; corner[5] = d[c10 * ny + q + 1]; corner[6] = d[c01 * ny + q + 1]; corner[7] = d[c11 * ny + q + 1]
      let mask = 0
      for (let v = 0; v < 8; v++) if (corner[v] < 0) mask |= 1 << v
      if (mask === 0 || mask === 255) continue
      let px = 0, py = 0, pz = 0, cnt = 0
      for (let e = 0; e < 12; e++) {
        const a = EDGE[e * 2], b = EDGE[e * 2 + 1], da = corner[a], db = corner[b]
        if (da < 0 === db < 0) continue
        const t = da / (da - db)
        px += (a & 1) + t * ((b & 1) - (a & 1)); pz += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1)); py += (a >> 2) + t * ((b >> 2) - (a >> 2)); cnt++
      }
      const gx = corner[1] + corner[3] + corner[5] + corner[7] - corner[0] - corner[2] - corner[4] - corner[6]
      const gz = corner[2] + corner[3] + corner[6] + corner[7] - corner[0] - corner[1] - corner[4] - corner[5]
      const gy = corner[4] + corner[5] + corner[6] + corner[7] - corner[0] - corner[1] - corner[2] - corner[3]
      const g = Math.hypot(gx, gy, gz) || 1
      vid[(jj * C + ii) * ny + q] = pos.length / 3
      pos.push(x0 + (ci - 1 + ii + px / cnt) * res, (m + py / cnt) * res, z0 + (cj - 1 + jj + pz / cnt) * res)
      nor.push(gx / g, gy / g, gz / g)
      rim.push(ii === 0 || jj === 0 || ii === N || jj === N)
    }
  }
  if (!pos.length) return null

  // One quad per lattice edge the surface crosses, owned by the chunk holding the edge's first point. It is wound by which end of the edge is ground: a winding judged from the vertex normals turns some quads on jagged rock, and a turned quad is culled, which shows as a hole.
  const idx = []
  const quad = (a, b, c, e, flip) => {
    if (a < 0 || b < 0 || c < 0 || e < 0) throw new Error('surface nets: a crossed edge has a cell without a vertex')
    if (flip) idx.push(a, e, c, a, c, b); else idx.push(a, b, c, a, c, e)
  }
  const V = (ii, jj, q) => vid[(jj * C + ii) * ny + q]
  for (let jj = 1; jj <= N; jj++) for (let ii = 1; ii <= N; ii++) {
    const c = o0 + jj * W + ii, lo = Math.max(m0 + 1, cb[c] - 1), hi = Math.min(m1 - 1, ct[c] + 1)
    for (let m = lo; m <= hi; m++) {
      const q = m - m0, s = d[c * ny + q] < 0
      if (s !== d[(c + 1) * ny + q] < 0) quad(V(ii, jj - 1, q - 1), V(ii, jj, q - 1), V(ii, jj, q), V(ii, jj - 1, q), s)
      if (s !== d[(c + W) * ny + q] < 0) quad(V(ii - 1, jj, q - 1), V(ii, jj, q - 1), V(ii, jj, q), V(ii - 1, jj, q), !s)
      if (s !== d[c * ny + q + 1] < 0) quad(V(ii - 1, jj - 1, q), V(ii, jj - 1, q), V(ii, jj, q), V(ii - 1, jj, q), s)
    }
  }
  return joined(pos, nor, idx, rim)
}

/** The mesh without its closed pieces: rock the relief left hanging in the air, and hollows inside the rock. The ground always runs out over the chunk's rim, so a piece that never reaches it is joined to nothing. A piece the rim cuts is kept, since it may be joined next door. */
function joined(pos, nor, idx, rim) {
  const up = Int32Array.from(rim, (_, v) => v), find = (a) => { while (up[a] !== a) a = up[a] = up[up[a]]; return a }
  for (let t = 0; t < idx.length; t += 3) { const a = find(idx[t]); up[find(idx[t + 1])] = a; up[find(idx[t + 2])] = a }
  const keep = new Uint8Array(rim.length), to = new Int32Array(rim.length), P = [], Q = []
  rim.forEach((r, v) => { if (r) keep[find(v)] = 1 })
  for (let v = 0; v < rim.length; v++) if (keep[find(v)]) { to[v] = P.length / 3; P.push(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]); Q.push(nor[v * 3], nor[v * 3 + 1], nor[v * 3 + 2]) }
  return { pos: new Float32Array(P), nor: new Float32Array(Q), idx: Uint32Array.from(idx.filter((v) => keep[find(v)]), (v) => to[v]) }
}

// Cell edges as corner pairs; a corner's bits are x, z, y.
const EDGE = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7]
