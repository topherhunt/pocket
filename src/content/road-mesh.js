// The ground's own triangles split finer beside a road, without moving the surface, so that the vertices can carry how far from its middle they are, as Aurora's do, and the ground shader (src/v19/view.js, ROADS) can cobble it. Three-free. Design: design/pocket/27-placing-content.md "Roads".
export const EDGE = [1.2, 1.5, 2, 3, 6] // the longest edge (m) beside a road on each level drawn, finest first, and half that beside a path; the levels past them carry no road
const PAINTED = 1.9 // how far from a road's middle its stones may reach, in RoadLines' own measure, which a path's half width fills as a road's does
const ON = 2 // numbers a vertex: how far off the road's middle with the side as its sign, and 1 more than that without it: FAR where no road is near, and 0 on ground that has none of these
const FAR = 1000

/** The road's numbers for vertices at world `xyz`, near = within `reach` m. */
export function roadAt(lines, xyz, reach) {
  const out = new Float32Array((xyz.length / 3) * ON)
  for (let i = 0, o = 0; i < xyz.length; i += 3, o += ON) { const r = lines.nearest(xyz[i], xyz[i + 1], xyz[i + 2], reach); out.set(r ? [r.side, 1 + r.off] : [0, FAR], o) }
  return out
}
export const reachOn = (level) => PAINTED + EDGE[level] * 1.5

/** Tile `t` of a pack (tiles.js) over its `land`, split: `{ pos, nor, color, aux, beds, road, idx, more }`, positions in the tile's own 0 to 1 and `more` the indices its ground (is[1] to is[2]) has gained; null where no road is near or the level carries none. */
export function pave(lines, t, land) {
  if (!(t.l < EDGE.length)) return null
  const longest = EDGE[t.l], w = t.s * 1.25, tall = Math.max(t.y1 - t.y0, 1e-3), x0 = t.x - t.s / 8, z0 = t.z - t.s / 8
  if (!lines.touches(x0 - PAINTED, z0 - PAINTED, x0 + w + PAINTED, z0 + w + PAINTED)) return null
  const n = t.nv, raw = new Uint16Array(land, t.at, n * 4), rn = new Int8Array(land, t.at + n * 8, n * 4), rc = new Uint8Array(land, t.at + n * 12, n * 4), ra = new Uint8Array(land, t.at + n * 16, n * 4), ri = new Uint16Array(land, t.at + n * 20, t.ni)
  const V = [] // x, y, z, beds, normal, color, aux: 15 numbers a vertex
  for (let i = 0; i < n; i++) { const a = i * 4; V.push(raw[a] / 65535, raw[a + 1] / 65535, raw[a + 2] / 65535, raw[a + 3] / 65535, rn[a] / 127, rn[a + 1] / 127, rn[a + 2] / 127, rc[a] / 255, rc[a + 1] / 255, rc[a + 2] / 255, rc[a + 3] / 255, ra[a] / 255, ra[a + 1] / 255, ra[a + 2] / 255, ra[a + 3] / 255) }
  // An edge is split at its middle by its own ends alone, so two triangles, or two tiles, that share it agree.
  const cut = new Map(), stride = n * 4096 // over any count of vertices a tile grows to
  const middle = (a, b) => {
    const key = Math.min(a, b) * stride + Math.max(a, b)
    if (cut.has(key)) return cut.get(key)
    const p = a * 15, q = b * 15, mx = (V[p] + V[q]) / 2, my = (V[p + 1] + V[q + 1]) / 2, mz = (V[p + 2] + V[q + 2]) / 2, long = Math.hypot((V[p] - V[q]) * w, (V[p + 1] - V[q + 1]) * tall, (V[p + 2] - V[q + 2]) * w)
    let m = -1
    if (long * 2 > longest && lines.splits(x0 + mx * w, t.y0 + my * tall, z0 + mz * w, long, longest, PAINTED)) { m = V.length / 15; for (let k = 0; k < 15; k++) V.push((V[p + k] + V[q + k]) / 2) }
    cut.set(key, m)
    return m
  }
  let todo = [...ri.subarray(t.is[1], t.is[2])]
  const ground = []
  while (todo.length) {
    const next = []
    for (let i = 0; i < todo.length; i += 3) {
      const v = [todo[i], todo[i + 1], todo[i + 2]], m = [middle(v[0], v[1]), middle(v[1], v[2]), middle(v[2], v[0])], cuts = m.filter((c) => c >= 0).length
      if (!cuts) { ground.push(...v); continue }
      if (cuts === 3) { next.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]); continue }
      // Turned so that with one cut it is the first edge's, and with two the last edge is whole.
      const r = cuts === 1 ? m.findIndex((c) => c >= 0) : (m.findIndex((c) => c < 0) + 1) % 3, [a, b, c] = [v[r], v[(r + 1) % 3], v[(r + 2) % 3]], p = m[r], q = m[(r + 1) % 3]
      if (cuts === 1) next.push(a, p, c, p, b, c)
      else next.push(p, b, q, a, p, q, a, q, c)
    }
    todo = next
  }
  const count = V.length / 15, take = (from, size) => { const out = new Float32Array(count * size); for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) out[i * size + k] = V[i * 15 + from + k]; return out }
  const pos = take(0, 3), xyz = pos.map((v, i) => (i % 3 === 1 ? t.y0 + v * tall : (i % 3 ? z0 : x0) + v * w)), road = roadAt(lines, xyz, reachOn(t.l))
  if (!road.some((v, i) => i % ON === 1 && v < FAR)) return null
  const more = ground.length - (t.is[2] - t.is[1]), idx = new (count > 65535 ? Uint32Array : Uint16Array)(t.ni + more)
  idx.set(ri.subarray(0, t.is[1])); idx.set(ground, t.is[1]); idx.set(ri.subarray(t.is[2]), t.is[1] + ground.length)
  return { pos, beds: take(3, 1), nor: take(4, 3), color: take(7, 4), aux: take(11, 4), road, idx, more }
}
