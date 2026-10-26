// Grid helpers for room planning: the exact Euclidean distance transform and rasterising lines and discs. Three-free.

const INF = 1e20

/** Distance in cells from each node to the nearest node where `feature` is set (Felzenszwalb and Huttenlocher's separable transform). */
export function edt(feature, w, h) {
  const g = new Float64Array(w * h)
  for (let k = 0; k < w * h; k++) g[k] = feature[k] ? 0 : INF
  const n = Math.max(w, h)
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1)
  const pass = (len, get, set) => {
    for (let q = 0; q < len; q++) f[q] = get(q)
    let k = 0
    v[0] = 0; z[0] = -INF; z[1] = INF
    for (let q = 1; q < len; q++) {
      let s
      for (;;) {
        s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
        if (s <= z[k]) { k--; if (k < 0) { k = 0; break } } else break
      }
      if (s <= z[k] && k === 0) { v[0] = q; z[0] = -INF; z[1] = INF; continue }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF
    }
    k = 0
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++
      d[q] = (q - v[k]) ** 2 + f[v[k]]
    }
    for (let q = 0; q < len; q++) set(q, d[q])
  }
  for (let x = 0; x < w; x++) pass(h, (y) => g[y * w + x], (y, val) => { g[y * w + x] = val })
  for (let y = 0; y < h; y++) pass(w, (x) => g[y * w + x], (x, val) => { g[y * w + x] = val })
  const out = new Float32Array(w * h)
  for (let k = 0; k < w * h; k++) out[k] = Math.sqrt(g[k])
  return out
}

/** Sets every node within `r` cells of the segment (ax, az)-(bx, bz), in grid coordinates. */
export function stampSegment(mask, w, h, ax, az, bx, bz, r = 0.75, value = 1) {
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r)), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx) + r))
  const z0 = Math.max(0, Math.floor(Math.min(az, bz) - r)), z1 = Math.min(h - 1, Math.ceil(Math.max(az, bz) + r))
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      const t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)) : 0
      if (Math.hypot(x - ax - t * dx, z - az - t * dz) <= r) mask[z * w + x] = value
    }
  }
}

export function stampDisc(mask, w, h, cx, cz, r, value = 1) {
  stampSegment(mask, w, h, cx, cz, cx, cz, r, value)
}
