// How far each point of v19's rock lies from the walkable ground at the top of its wall and at its foot, for the viewer to blend the two textures over (design/pocket/23-terrain-v17.md, The ground's texture). Three-free.
/** A floor is its biome's ground tile alone and any other face bare rock alone, but for rock this near (m) the ground at the top of its wall or at its foot, which blends from the one to the other. */
export const BLEND = [3, 1.5]
export const REACH = 16 // the furthest told (m), packed as a byte b: REACH * (b / 255)^2
const CELL = 4 // the grid the edges are looked up by (m)
const BESIDE = 0.5 // an edge within this height (m) of a point is level with it

/** Writes into packed tiles of one level, for every vertex of rock, its distance from the nearest edge where rock goes down from a floor (color.a) and from the nearest where it goes up from one (aux.b): its own wall's rim and foot, so never a rim below it nor a foot above it. tiles: [{ t: the tile's head, data: its bytes }]. */
export function edges(tiles) {
  const read = tiles.map(({ t, data }) => {
    const raw = new Uint16Array(data.buffer, data.byteOffset, t.nv * 4), wide = (t.s * 1.25) / 65535, tall = (t.y1 - t.y0) / 65535, P = new Float32Array(t.nv * 3)
    for (let v = 0; v < t.nv; v++) { P[v * 3] = t.x - t.s / 8 + raw[v * 4] * wide; P[v * 3 + 1] = t.y0 + raw[v * 4 + 1] * tall; P[v * 3 + 2] = t.z - t.s / 8 + raw[v * 4 + 2] * wide }
    return { P, raw, color: data.subarray(t.nv * 12, t.nv * 16), aux: data.subarray(t.nv * 16, t.nv * 20), idx: new Uint16Array(data.buffer, data.byteOffset + t.nv * 20, t.ni).subarray(t.is[1], t.is[2]) }
  })
  const grids = [new Map(), new Map()], at = (i, j) => i * 65536 + j
  for (const { P, raw, aux, idx } of read) {
    const floors = new Map(), point = (v) => raw[v * 4] + raw[v * 4 + 1] * 65536 + raw[v * 4 + 2] * 4294967296, floor = (i) => aux[idx[i] * 4 + 3] > 127
    for (let i = 0; i < idx.length; i += 3) if (floor(i)) for (let q = 0; q < 3; q++) floors.set(`${point(idx[i + q])},${point(idx[i + ((q + 1) % 3)])}`, true)
    for (let i = 0; i < idx.length; i += 3) if (!floor(i)) for (let q = 0; q < 3; q++) {
      const a = idx[i + q], b = idx[i + ((q + 1) % 3)], o = idx[i + ((q + 2) % 3)]
      if (!floors.has(`${point(b)},${point(a)}`)) continue
      const e = [...P.subarray(a * 3, a * 3 + 3), ...P.subarray(b * 3, b * 3 + 3)], grid = grids[P[o * 3 + 1] < (e[1] + e[4]) / 2 ? 0 : 1]
      for (let x = Math.floor(Math.min(e[0], e[3]) / CELL); x <= Math.floor(Math.max(e[0], e[3]) / CELL); x++) for (let z = Math.floor(Math.min(e[2], e[5]) / CELL); z <= Math.floor(Math.max(e[2], e[5]) / CELL); z++) { const k = at(x, z), l = grid.get(k); if (l) l.push(e); else grid.set(k, [e]) }
    }
  }
  const apart = ([ax, ay, az, bx, by, bz], x, y, z) => {
    const ux = bx - ax, uy = by - ay, uz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy + (z - az) * uz) / (ux * ux + uy * uy + uz * uz || 1)))
    return Math.hypot(x - ax - ux * t, y - ay - uy * t, z - az - uz * t)
  }
  const nearest = (grid, x, y, z, ok) => {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL)
    let best = REACH
    for (let r = 0; r <= REACH / CELL && (r - 1) * CELL < best; r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b += Math.abs(a) === r || !r ? 1 : 2 * r) for (const e of grid.get(at(i + a, j + b)) ?? []) if (ok(e)) best = Math.min(best, apart(e, x, y, z))
    return Math.round(Math.sqrt(best / REACH) * 255)
  }
  for (const { P, color, aux, idx } of read) {
    // 1: rock lies over the point, 2: under it. A point with one alone stands at the foot of its wall, or on its rim.
    const lies = new Uint8Array(P.length / 3)
    for (let i = 0; i < idx.length; i += 3) { const y = (P[idx[i] * 3 + 1] + P[idx[i + 1] * 3 + 1] + P[idx[i + 2] * 3 + 1]) / 3; for (let q = 0; q < 3; q++) lies[idx[i + q]] |= y > P[idx[i + q] * 3 + 1] ? 1 : 2 }
    for (let v = 0; v < lies.length; v++) {
      const rock = aux[v * 4 + 3] < 128, x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2], rim = y + (lies[v] === 1 ? BESIDE : -BESIDE), foot = y + (lies[v] === 2 ? -BESIDE : BESIDE)
      color[v * 4 + 3] = rock ? nearest(grids[0], x, y, z, (e) => Math.max(e[1], e[4]) > rim) : 0; aux[v * 4 + 2] = rock ? nearest(grids[1], x, y, z, (e) => Math.min(e[1], e[4]) < foot) : 0
    }
  }
}
