// The v5 island (bible §9 build step 4): what of a fitted room's patch the room draws, and its top surface as a heightfield for the far LODs. Three-free.

export const ISLAND = { coast: 30 } // how far out to sea a room draws its sea floor

/** Per patch pixel: 1 where the partition gives it to the room, 2 on sea whose nearest land within ISLAND.coast is the room's, else 0. */
export function ownership(lab) {
  const { label } = lab.bound, n = lab.size + 1, id = lab.room.id, own = new Uint8Array(n * n), from = new Int16Array(n * n).fill(-2), dist = new Float32Array(n * n).fill(Infinity)
  const queue = []
  for (let k = 0; k < n * n; k++) {
    if (label[k] === id) own[k] = 1
    if (label[k] >= 0) { from[k] = label[k]; dist[k] = 0; queue.push(k) }
  }
  // Breadth-first over the sea in 8 directions, each pixel taking the label it was first reached from.
  for (let h = 0; h < queue.length; h++) {
    const k = queue[h], i = k % n, j = (k / n) | 0
    if (dist[k] >= ISLAND.coast) continue
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const x = i + di, z = j + dj, q = z * n + x
      if (x < 0 || z < 0 || x >= n || z >= n || label[q] >= 0 || dist[q] !== Infinity) continue
      dist[q] = dist[k] + Math.hypot(di, dj); from[q] = from[k]; queue.push(q)
    }
  }
  for (let k = 0; k < n * n; k++) if (label[k] < 0 && from[k] === id) own[k] = 2
  return own
}

/** The topmost surface over each lattice column of the field, NaN where the column is all air. */
export function topSurface(field, grid) {
  const { n, ny, yMin } = field, top = new Float32Array(n * n).fill(NaN)
  for (let k = 0; k < n * n; k++) {
    for (let y = ny - 2; y >= 0; y--) {
      const g0 = grid[k * ny + y], g1 = grid[k * ny + y + 1]
      if (g0 >= 0 && g1 < 0) { top[k] = yMin + y + g0 / (g0 - g1); break }
    }
  }
  return top
}

/** Each lattice point's colour from the mesh vertex in the four cells round it nearest its top surface. */
export function topColour(field, top, mesh) {
  const n = field.n, best = new Int32Array(n * n).fill(-1), gap = new Float32Array(n * n).fill(Infinity), P = mesh.position
  for (let v = 0; v < P.length / 3; v++) {
    const ci = Math.floor(P[v * 3]), cj = Math.floor(P[v * 3 + 2]), y = P[v * 3 + 1]
    for (const [i, j] of [[ci, cj], [ci + 1, cj], [ci, cj + 1], [ci + 1, cj + 1]]) {
      if (i >= n || j >= n) continue
      const k = j * n + i, d = Math.abs(y - top[k])
      if (d < gap[k]) { gap[k] = d; best[k] = v }
    }
  }
  const rgb = new Uint8Array(n * n * 3)
  for (let k = 0; k < n * n; k++) {
    if (best[k] < 0) continue
    for (let c = 0; c < 3; c++) rgb[k * 3 + c] = Math.round(Math.min(1, Math.max(0, mesh.color[best[k] * 3 + c])) * 255)
  }
  return rgb
}
