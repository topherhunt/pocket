// The ground PocketGame and WildWorld ask (design/pocket/systems/v5-client.md §C): world.json's rooms and the decoded .walk tiles' spans. Three-free.
//
// `tiles` is a Map of tile name to decoded WalkTile that the caller keeps filled. A tile the manifest lists but the map lacks throws (the caller loads a room's tiles before the game reads it, see `tilesOf`); a tile the manifest leaves out is open sea.
// A room's box is world.json's roomBounds entry: the extent of the columns the room owns. Only baked rooms have one; asking for another throws.

import { NONE, TILE, columnOf, tileName } from '../../world/format.js'
import { WILD } from '../../v5/wild.js'
import { MOVE } from '../../v5/move.js'

/** How far round a town site the layout samples the ground, metres. */
export const TOWN_M = 128
/** How far round every other place the host samples, metres. */
const SPOT_M = 4
const WATER_ROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.71, 0.71], [-0.71, 0.71], [0.71, -0.71], [-0.71, -0.71]]
const WATER_RINGS = [2, 4, 8, 16, 30]

/**
 * The manifest tiles `[{ i, j }]` that must be resident before a PocketGame is constructed (questWorld.js): those within TOWN_M of a town site, which the town layout probes, and the tile under every other place the host asks the room of (settlements, cave mouths, the hut, the spawn, the vault).
 * Construction throws on a tile that is not loaded.
 */
export function siteTiles(world, manifest) {
  const { places } = world
  const spots = (list, m) => list.filter((q) => q !== null).map((q) => ({ x: q.x, z: q.z, m }))
  const at = [
    ...spots(places.towns, TOWN_M),
    ...spots([...places.settlements, ...places.mouths, places.hut, places.spawn, places.vault, places.survivor], SPOT_M),
  ]
  return manifest.tiles.filter((t) => at.some((q) => q.x >= t.i * TILE - q.m && q.x < (t.i + 1) * TILE + q.m && q.z >= t.j * TILE - q.m && q.z < (t.j + 1) * TILE + q.m)).map((t) => ({ i: t.i, j: t.j }))
}

/**
 * `{ surface, roomAt, owns, roomIn, bounds, standable, coastM, waterLevel, tilesOf, roomsNear }` over `tiles` (see the header).
 * surface(x, z): the topmost floor, sea level where there is none. roomAt(x, z): the owning room id or null. bounds(room): the room's box. standable(room): `(x, z) -> floor y | null`, the dry, gentle, topmost ground the room owns (v5/wild.js bakeFloor's rule).
 * coastM(x, z): positive on land, negative at sea; its size is the metres of floor above or below sea level. waterLevel(x, z): the water surface over the column, null where dry.
 * tilesOf(room): the manifest tiles `[{ i, j }]` the room's box touches. roomsNear(x, z, r): ids of rooms whose box meets the disc.
 */
export function worldGround({ world, manifest, tiles }) {
  const known = new Set(manifest.tiles.map((t) => tileName(t.i, t.j)))
  const boxes = new Map(world.roomBounds.map((b) => [b.room, [b.x0, b.z0, b.x1, b.z1]]))
  const sea = world.sea
  let ti = NaN, tj = NaN, tile = null
  let c = 0

  // Leaves the tile in `tile` (null: open sea) and the column in `c`.
  const col = (x, z) => {
    const k = columnOf(x, z)
    c = k.c
    if (k.i !== ti || k.j !== tj) {
      const name = tileName(k.i, k.j)
      let t = tiles.get(name)
      if (t === undefined) {
        if (known.has(name)) throw new Error(`worldGround: tile ${name} is in the package but not loaded (asked at ${x.toFixed(1)}, ${z.toFixed(1)})`)
        t = null
      }
      ti = k.i; tj = k.j; tile = t
    }
  }
  // Index of the column's topmost span, or -1.
  const topSpan = () => {
    let best = -1
    for (let s = tile.start[c]; s < tile.start[c + 1]; s++) if (best < 0 || tile.top[s] > tile.top[best]) best = s
    return best
  }
  const floorOf = (x, z) => {
    col(x, z)
    if (tile === null) return null
    const s = topSpan()
    return s < 0 ? null : tile.top[s]
  }
  // Every walk column lies in its room's half-open box (check-world-package), so a point outside it is not the room's and its tile is never touched: roomWild samples up to a cell past the box.
  const inBox = ([x0, z0, x1, z1], x, z) => x >= x0 && x < x1 && z >= z0 && z < z1
  const ownedFloor = (room, x, z) => {
    if (!inBox(box(room), x, z)) return null
    col(x, z)
    if (tile === null || tile.region[c] !== room) return null
    const s = topSpan()
    return s < 0 ? null : tile.top[s]
  }

  const box = (room) => {
    const b = boxes.get(room)
    if (b === undefined) throw new Error(`worldGround: room ${room} is not baked`)
    return b
  }

  return {
    /** False while the tile under (x, z) is in the package but not streamed in: every other read there throws. */
    loaded(x, z) {
      const k = columnOf(x, z), name = tileName(k.i, k.j)
      return tiles.has(name) || !known.has(name)
    },
    surface(x, z) {
      const y = floorOf(x, z)
      return y === null ? sea : y
    },
    roomAt(x, z) {
      col(x, z)
      return tile === null || tile.region[c] === NONE ? null : tile.region[c]
    },
    /** Whether (x, z) is `room`'s ground. Unlike roomAt it never reads a tile outside the room's box. */
    owns(room, x, z) {
      if (!inBox(box(room), x, z)) return false
      col(x, z)
      return tile !== null && tile.region[c] === room
    },
    /** Whether every tile of `room` is in, so `owns` and `surface` can read anywhere on it. */
    roomIn(room) {
      return this.tilesOf(room).every((t) => { const name = tileName(t.i, t.j); return tiles.has(name) || !known.has(name) })
    },
    bounds: box,
    standable(room) {
      const own = box(room)
      return (x, z) => {
        const X = Math.round(x), Z = Math.round(z)
        if (!inBox(own, X, Z)) return null
        col(X, Z)
        if (tile === null || tile.region[c] !== room) return null
        const s = topSpan()
        if (s < 0 || tile.slide[s] !== 0) return null
        const y = tile.top[s]
        const w = tile.water[c]
        if (!(y > sea + WILD.sea) || (w !== NONE && tile.waters[w].y > y)) return null
        const a = ownedFloor(room, X - 1, Z), b = ownedFloor(room, X + 1, Z), d = ownedFloor(room, X, Z - 1), e = ownedFloor(room, X, Z + 1)
        if (a === null || b === null || d === null || e === null) return null
        return Math.hypot(b - a, e - d) / 2 <= WILD.slope ? y : null
      }
    },
    // The water surface where `room` owns a column too deep to wade, else null: what only a swimmer reaches.
    swimOnly(room) {
      const own = box(room)
      return (x, z) => {
        const X = Math.round(x), Z = Math.round(z)
        if (!inBox(own, X, Z)) return null
        col(X, Z)
        if (tile === null || tile.region[c] !== room) return null
        const w = tile.water[c], s = topSpan()
        if (w === NONE || s < 0) return null
        const y = tile.waters[w].y
        return y - tile.top[s] > MOVE.wade ? y : null
      }
    },
    // What spawn reads of the fresh water at a column (swamp-water.js waterTerms): `depth` 0 where dry, `y` the surface, `kind` as GROUND_FIT names it, `wide` when most of its 2 m neighbours are wet too, `dist` the nearest water by coarse rings. The sea is not spawn water.
    water(room) {
      const own = box(room)
      const wet = (x, z) => {
        const X = Math.round(x), Z = Math.round(z)
        if (!inBox(own, X, Z)) return null
        col(X, Z)
        if (tile === null || tile.region[c] !== room) return null
        const w = tile.water[c], s = topSpan()
        if (w === NONE || s < 0 || tile.waters[w].kind === 'sea') return null
        const { y, kind } = tile.waters[w], depth = y - tile.top[s]
        return depth > 0 ? { depth, y, kind: kind === 'river' || kind === 'channel' ? 'stream' : 'still' } : null
      }
      return (x, z) => {
        const here = wet(x, z)
        if (here !== null) return { ...here, dist: 0, wide: WATER_ROUND.filter(([a, b]) => wet(x + 2 * a, z + 2 * b) !== null).length >= 3 }
        const dist = WATER_RINGS.find((r) => WATER_ROUND.some(([a, b]) => wet(x + r * a, z + r * b) !== null)) ?? 1e9
        return { depth: 0, kind: 'still', wide: false, dist }
      }
    },
    coastM(x, z) {
      const y = floorOf(x, z)
      return y === null ? -1 : y - sea
    },
    waterLevel(x, z) {
      col(x, z)
      if (tile === null) return sea
      const w = tile.water[c]
      return w === NONE ? null : tile.waters[w].y
    },
    tilesOf(room) {
      const [x0, z0, x1, z1] = box(room)
      return manifest.tiles.filter((t) => t.i * TILE < x1 && (t.i + 1) * TILE > x0 && t.j * TILE < z1 && (t.j + 1) * TILE > z0).map((t) => ({ i: t.i, j: t.j }))
    },
    roomsNear(x, z, r) {
      const out = []
      boxes.forEach(([x0, z0, x1, z1], id) => {
        const dx = Math.max(x0 - x, 0, x - x1), dz = Math.max(z0 - z, 0, z - z1)
        if (Math.hypot(dx, dz) <= r) out.push(id)
      })
      return out
    },
  }
}
