// The walk tiles round her (v5-client.md §B Ground): each .walk tile and its .flora trunks go into the SpanWalk and into the tile map PocketGame's adapter reads, and Player's bounds are the resident rectangle about her tile. Tiles this module loaded leave the SpanWalk (with their trunks) once they lie more than DROP_RING tiles from her; the decoded tile stays in the shared map, which the play adapter reads as its own residency record.
import { decodeWalkTile, tileName, tileOf, TILE } from '../../world/format.js'
import { emptyWalkTile } from '../../world/ground.js'
import { EDGE_INSET_M } from './source.js'

const RING = 2 // tiles loaded round hers, Chebyshev
const SLACK = 1 // tiles beyond the ring that stay resident, against a head hovering on a tile edge

/** `source` is loadSource's result; its `tiles` map is shared with the play adapter. `world` is mountWorldView's result, whose floraTile is the one fetch path for .flora. `bounds` is the object Player holds, moved in place. */
export function createWalkTiles({ ground, bounds, source, world }) {
  const { base, manifest, tiles } = source
  const inPackage = new Set(manifest.tiles.map((t) => tileName(t.i, t.j)))
  const loads = new Map()
  const added = new Map() // tile name -> { i, j } of tiles this module put in the ground
  let error = null

  const bytes = async (path) => {
    const res = await fetch(`${base}${path}`)
    if (!res.ok) throw new Error(`${base}${path}: HTTP ${res.status}`)
    return new Uint8Array(await res.arrayBuffer())
  }

  /** Tile (i, j) resident in the ground (a tile the package leaves out is sea); resolves once its trunks are in too. */
  function load(i, j) {
    const name = tileName(i, j)
    if (loads.has(name)) return loads.get(name)
    const p = (async () => {
      if (!inPackage.has(name)) { ground.addTile(emptyWalkTile(i, j)); added.set(name, { i, j }); return }
      if (!tiles.has(name)) tiles.set(name, decodeWalkTile(await bytes(`tiles/${name}.walk`)))
      const flora = manifest.files[`tiles/${name}.flora`] === undefined ? null : await world.floraTile(i, j)
      ground.addTile(tiles.get(name))
      if (flora !== null) ground.addFlora({ i, j, trunks: flora.trunks })
      added.set(name, { i, j })
    })()
    p.catch((e) => { error = e })
    loads.set(name, p)
    return p
  }

  const resident = (i0, i1, j0, j1) => {
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (!ground.hasTile(i, j)) return false
    return true
  }

  /** Asks for the `ring` tiles round (x, z) and, once the tile under it is resident, sets bounds to the resident rectangle about it and returns true. Tiles more than ring + SLACK from it leave the ground. Throws what a failed load threw. */
  function update(x, z, ring = RING) {
    if (error !== null) throw error
    const h = tileOf(x, z)
    for (let dj = -ring; dj <= ring; dj++) for (let di = -ring; di <= ring; di++) load(h.i + di, h.j + dj)
    for (const [name, t] of added) {
      if (Math.max(Math.abs(t.i - h.i), Math.abs(t.j - h.j)) <= ring + SLACK) continue
      ground.dropTile(t.i, t.j); ground.dropFlora(t.i, t.j)
      added.delete(name); loads.delete(name)
    }
    if (!ground.hasTile(h.i, h.j)) return false
    let i0 = h.i, i1 = h.i, j0 = h.j, j1 = h.j
    for (let k = 0; k < ring; k++) {
      if (resident(i0 - 1, i0 - 1, j0, j1)) i0--
      if (resident(i1 + 1, i1 + 1, j0, j1)) i1++
      if (resident(i0, i1, j0 - 1, j0 - 1)) j0--
      if (resident(i0, i1, j1 + 1, j1 + 1)) j1++
    }
    Object.assign(bounds, { x0: i0 * TILE + EDGE_INSET_M, x1: (i1 + 1) * TILE - EDGE_INSET_M, z0: j0 * TILE + EDGE_INSET_M, z1: (j1 + 1) * TILE - EDGE_INSET_M })
    return true
  }

  return { load, update }
}
