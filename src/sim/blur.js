// Separable box blur over square float rasters, shared by the corruption and biome fields. Three-free.

const clampI = (i, n) => (i < 0 ? 0 : i >= n ? n - 1 : i)

/** Separable box blur of the `n` x `n` raster `H`, edge-clamped, radius `r` in texels. Two running sums, so a 256-texel radius costs the same as a 4. */
export function boxBlur(H, n, r) {
  const tmp = new Float32Array(n * n)
  const out = new Float32Array(n * n)
  const w = 2 * r + 1
  for (let j = 0; j < n; j++) {
    const row = j * n
    let s = 0
    for (let k = -r; k <= r; k++) s += H[row + clampI(k, n)]
    for (let i = 0; i < n; i++) {
      tmp[row + i] = s / w
      s += H[row + clampI(i + r + 1, n)] - H[row + clampI(i - r, n)]
    }
  }
  for (let i = 0; i < n; i++) {
    let s = 0
    for (let k = -r; k <= r; k++) s += tmp[clampI(k, n) * n + i]
    for (let j = 0; j < n; j++) {
      out[j * n + i] = s / w
      s += tmp[clampI(j + r + 1, n) * n + i] - tmp[clampI(j - r, n) * n + i]
    }
  }
  return out
}
