// far.mesh as the coarsest rung of the room tiles: cut by tile, drawn only where no room chunk is (design/pocket/systems/v5-client.md).
import { TILE } from '../../world/format.js'

const SNAP_M = 0.5 // under the 16 m lattice step, over any quantisation error on a tile edge
// Below every room edge: the lattice stands up to 26 m off the room surface, and a far tile's edge above its room neighbour's is a slit of sea and sky.
const SKIRT_M = 30

/** A copy of `data` (the merged far buffers) with a sunk vertex under each tile-edge vertex and room for every wall, plus { tiles, latticeVerts, latticeTris }. `tiles` maps 'i,j' to { tris, walls: [{ against: 'i,j', list }] }; composeFar draws them into `index`. A triangle belongs to the tile holding its minimum x and z, which is its lattice cell's origin. */
export function cutFar(data) {
  const p = data.position, V = p.length / 3, source = data.index
  const tiles = new Map(), lower = new Map()
  const sunk = (v) => { if (!lower.has(v)) lower.set(v, V + lower.size); return lower.get(v) }
  const near = (a, b) => Math.abs(a - b) < SNAP_M
  const low = (axis, t) => Math.min(p[source[t] * 3 + axis], p[source[t + 1] * 3 + axis], p[source[t + 2] * 3 + axis])
  for (let t = 0; t < source.length; t += 3) {
    const i = Math.floor((low(0, t) + SNAP_M) / TILE), j = Math.floor((low(2, t) + SNAP_M) / TILE), k = `${i},${j}`
    if (!tiles.has(k)) tiles.set(k, { tris: [], walls: [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]].map(([a, b]) => ({ against: `${a},${b}`, list: [] })) })
    const tile = tiles.get(k), corners = [source[t], source[t + 1], source[t + 2]]
    tile.tris.push(...corners)
    corners.forEach((u, c) => {
      const v = corners[(c + 1) % 3], x = p[u * 3], z = p[u * 3 + 2], x2 = p[v * 3], z2 = p[v * 3 + 2]
      const onEdge = (a, a2, edge) => near(a, edge) && near(a2, edge)
      const side = onEdge(x, x2, i * TILE) ? 0 : onEdge(x, x2, (i + 1) * TILE) ? 1 : onEdge(z, z2, j * TILE) ? 2 : onEdge(z, z2, (j + 1) * TILE) ? 3 : -1
      if (side >= 0) tile.walls[side].list.push(v, u, sunk(u), v, sunk(u), sunk(v)) // reversed from the surface's u, v, so it faces out of the tile
    })
  }
  let capacity = 0
  for (const tile of tiles.values()) {
    tile.tris = Uint32Array.from(tile.tris)
    tile.walls = tile.walls.filter((w) => w.list.length > 0).map((w) => ({ against: w.against, list: Uint32Array.from(w.list) }))
    capacity += tile.tris.length + tile.walls.reduce((s, w) => s + w.list.length, 0)
  }
  const grown = (a, stride) => {
    const out = new a.constructor(a.length + lower.size * stride)
    out.set(a)
    for (const [v, under] of lower) out.set(a.subarray(v * stride, (v + 1) * stride), under * stride)
    return out
  }
  const position = grown(p, 3)
  for (const under of lower.values()) position[under * 3 + 1] -= SKIRT_M
  return { position, normal: grown(data.normal, 3), color: grown(data.color, 3), ground: grown(data.ground, 4), index: new Uint32Array(capacity), tiles, latticeVerts: V, latticeTris: source.length / 3 }
}

/** Writes into `out` the triangles of every tile outside `drawn` and their walls facing a tile in it, and returns how many indices it wrote. */
export function composeFar(tiles, drawn, out) {
  let n = 0
  const put = (list) => { out.set(list, n); n += list.length }
  for (const [k, tile] of tiles) {
    if (drawn.has(k)) continue
    put(tile.tris)
    for (const w of tile.walls) if (drawn.has(w.against)) put(w.list)
  }
  return n
}
