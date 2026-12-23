// Grid tools the v19 relief is built from: windows of square cells, distances, labels. Three-free.

/** Exact squared distances (in cells) from every cell to the nearest cell where on[k] is 1, with that cell's index in near. Cells further than `far` cells may come back Infinity. Two passes of Felzenszwalb's lower envelope. */
export function distances(on, w, h) {
  const d = new Float32Array(w * h), near = new Int32Array(w * h).fill(-1), n = Math.max(w, h)
  const f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1), col = new Int32Array(n)
  // Columns: steps to the nearest marked cell above or below.
  for (let i = 0; i < w; i++) {
    let last = -1
    for (let j = 0; j < h; j++) { const k = j * w + i; if (on[k]) last = j; near[k] = last }
    last = -1
    for (let j = h - 1; j >= 0; j--) { const k = j * w + i; if (on[k]) last = j; const a = near[k]; near[k] = a < 0 ? last : last < 0 ? a : j - a <= last - j ? a : last }
  }
  for (let j = 0; j < h; j++) {
    const o = j * w
    let q = -1
    for (let i = 0; i < w; i++) {
      const y = near[o + i]
      col[i] = y
      if (y < 0) continue
      f[i] = (y - j) ** 2
      let s = -Infinity
      while (q >= 0) { const p = v[q]; s = (f[i] + i * i - f[p] - p * p) / (2 * (i - p)); if (s > z[q]) break; q--; s = -Infinity }
      v[++q] = i; z[q] = s
    }
    if (q < 0) { for (let i = 0; i < w; i++) { d[o + i] = Infinity; near[o + i] = -1 } continue }
    z[q + 1] = Infinity
    for (let i = 0, p = 0; i < w; i++) { while (z[p + 1] < i) p++; const c = v[p]; d[o + i] = (i - c) ** 2 + f[c]; near[o + i] = col[c] * w + c }
  }
  return { d, near }
}

/** Connected pieces (four ways) of the cells where same(k, l) holds between neighbours and ok(k) holds: { of, size } */
export function pieces(w, h, ok, same) {
  const of = new Int32Array(w * h).fill(-1), size = [], stack = new Int32Array(w * h)
  for (let s = 0; s < w * h; s++) {
    if (of[s] >= 0 || !ok(s)) continue
    const id = size.length
    let n = 1, m = 0
    stack[0] = s; of[s] = id
    while (n) {
      const k = stack[--n], i = k % w
      m++
      for (const l of [i > 0 ? k - 1 : -1, i < w - 1 ? k + 1 : -1, k - w, k + w]) if (l >= 0 && l < w * h && of[l] < 0 && ok(l) && same(k, l)) { of[l] = id; stack[n++] = l }
    }
    size.push(m)
  }
  return { of, size }
}
