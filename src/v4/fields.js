// Grid helpers for room planning: the exact Euclidean distance transform, box blur, rasterising lines. Three-free.

const INF = 1e20

/** Lower envelope of parabolas (Felzenszwalb and Huttenlocher): d[q] = min over p of (q - p)^2 + f[p], arg[q] = that p. */
function envelope(f, len, d, arg, v, z) {
  let k = 0
  v[0] = 0; z[0] = -INF; z[1] = INF
  for (let q = 1; q < len; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    while (s <= z[k]) {
      k--
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    }
    k++; v[k] = q; z[k] = s; z[k + 1] = INF
  }
  k = 0
  for (let q = 0; q < len; q++) {
    while (z[k + 1] < q) k++
    d[q] = (q - v[k]) ** 2 + f[v[k]]
    arg[q] = v[k]
  }
}

/** Distance in cells from each node to the nearest node where `feature` is set, and that node's index. */
export function edt(feature, w, h) {
  const g = new Float64Array(w * h), row = new Int32Array(w * h)
  const n = Math.max(w, h)
  const f = new Float64Array(n), d = new Float64Array(n), arg = new Int32Array(n), v = new Int32Array(n), z = new Float64Array(n + 1)
  let any = false
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) { f[y] = feature[y * w + x] ? 0 : INF; any ||= f[y] === 0 }
    envelope(f, h, d, arg, v, z)
    for (let y = 0; y < h; y++) { g[y * w + x] = d[y]; row[y * w + x] = arg[y] }
  }
  if (!any) throw new Error('edt: no feature nodes')
  const dist = new Float32Array(w * h), near = new Int32Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x]
    envelope(f, w, d, arg, v, z)
    for (let x = 0; x < w; x++) { dist[y * w + x] = Math.sqrt(d[x]); near[y * w + x] = row[y * w + arg[x]] * w + arg[x] }
  }
  return { dist, near }
}

/** In-place separable box blur of radius `r` nodes, `passes` times (two or three approach a Gaussian). */
export function blur(a, w, h, r, passes = 2) {
  const tmp = new Float32Array(Math.max(w, h))
  const line = (len, get, set) => {
    for (let q = 0; q < len; q++) tmp[q] = get(q)
    let sum = 0, cnt = 0
    for (let q = 0; q < Math.min(r, len); q++) { sum += tmp[q]; cnt++ }
    for (let q = 0; q < len; q++) {
      if (q + r < len) { sum += tmp[q + r]; cnt++ }
      if (q - r - 1 >= 0) { sum -= tmp[q - r - 1]; cnt-- }
      set(q, sum / cnt)
    }
  }
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) line(w, (x) => a[y * w + x], (x, val) => { a[y * w + x] = val })
    for (let x = 0; x < w; x++) line(h, (y) => a[y * w + x], (y, val) => { a[y * w + x] = val })
  }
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

/** Distance from (px, pz) to the segment (ax, az)-(bx, bz). */
export function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz
  const t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L)) : 0
  return Math.hypot(px - ax - t * dx, pz - az - t * dz)
}

export const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
