// The group source WildWorld streams from (design/pocket/systems/v5-client.md §C Wild): roomWild per room, cached per room per game hour, cut into WILD.cell cells. Deterministic from the seed and the clock, so netplay sends nothing. Three-free.

import { roomWild, WILD } from '../../v5/wild.js'
import { waysOf } from './sites.js'

// Wild creatures within `m` of a town's safe disc (its door) are `cut` lower level (design/pocket/systems/danger.md, Town doors).
export const TOWN_DOOR = { m: 100, cut: 0.2 }

// The level test (design/pocket/systems/danger.md): on the safest way through a room nothing stands more than `above` levels over its band; terrors keep to the rest of it.
export const SAFE_WAY = { m: 40, above: 2 }

// wild.js keeps dangerOf private; this is its formula.
const dangerOf = (room) => {
  const d = Math.min(1, (room.level.lo + room.level.hi) / 2 / WILD.levelPerDanger + WILD.biomeTier * (room.tier - 1) + (room.corrupt ? WILD.corruptDanger : 0))
  return room.hard ? Math.max(d, WILD.hardDanger) : d
}

/**
 * `{ groups(i, j, time), cell }` for WildWorld. `world` is world.json; `ground.bounds(roomId)` is `[x0, z0, x1, z1]` (cheap) and `ground.standable(roomId)` the room's `(x, z) -> floor y | null` (loaded on first ask).
 * `cover(x, z)` is tree cover 0..1 (the cover raster; null: the biome's mean). Each group carries its room's `danger`, which WildWorld prices rewards by; groups within TOWN_DOOR.m of a town's safe disc have every member's level cut. A room is computed once per `(day, floor(hour))`; only the latest result is kept.
 */
export function wildSource({ world, ground, cover = null, woken }) {
  const { content, seed } = world
  const towns = Object.values(world.places.safe).flat().filter((d) => d.kind === 'town')
  const atDoor = (g) => towns.some((t) => Math.hypot(g.x - t.x, g.z - t.z) - t.r <= TOWN_DOOR.m)
  const ways = new Map() // room id -> its waysOf
  const onWay = (roomId, g) => {
    if (!ways.has(roomId)) ways.set(roomId, waysOf(world, roomId))
    return ways.get(roomId).some((p) => Math.hypot(p.x - g.x, p.z - g.z) <= SAFE_WAY.m)
  }
  const blocksWay = (roomId, g) => !g.lair && Math.max(...g.members.map((m) => m.level)) > content.rooms[roomId].level.hi + SAFE_WAY.above && onWay(roomId, g)
  const cache = new Map() // room id -> { stamp, cells: Map<'i,j', group[]> }

  const doorsOf = (roomId) => world.places.guardians.filter((g) => g.room === roomId).map((g) => ({ to: content.guardians.find((c) => c.id === g.id).beyond, at: [g.door.x, g.door.z], y: g.door.y }))

  const cellsOf = (roomId, day, hour) => {
    const stamp = `${day},${hour}`
    const hit = cache.get(roomId)
    if (hit !== undefined && hit.stamp === stamp) return hit.cells
    const { groups } = roomWild({ content, roomId, seed, day, hour, standable: ground.standable(roomId), swimOnly: ground.swimOnly(roomId), water: ground.water(roomId), bounds: ground.bounds(roomId), safe: world.places.safe[roomId] ?? [], cover, doors: doorsOf(roomId) })
    const danger = dangerOf(content.rooms[roomId])
    const cells = new Map()
    for (const g of groups) {
      if (blocksWay(roomId, g)) continue
      if (atDoor(g)) for (const m of g.members) { m.level = Math.max(1, Math.round(m.level * (1 - TOWN_DOOR.cut))); m.baseLevel = Math.max(1, Math.round(m.baseLevel * (1 - TOWN_DOOR.cut))) }
      const k = `${Math.floor(g.x / WILD.cell)},${Math.floor(g.z / WILD.cell)}`
      if (!cells.has(k)) cells.set(k, [])
      cells.get(k).push({ ...g, danger })
    }
    cache.set(roomId, { stamp, cells })
    return cells
  }

  return {
    cell: WILD.cell,
    /** The six apex lairs as `{ room, form, level, x, z, pool }`: a lair stands whatever the day, but a pool lair's apex sleeps out of the world until `woken()` (rite.js). */
    lairs: () => content.rooms.filter((r) => r.apex.length > 0).map((r) => {
      const g = [...cellsOf(r.id, 0, 12).values()].flat().find((q) => q.lair)
      if (g === undefined) throw new Error(`wild-source: apex room ${r.id} has no lair`)
      const [m] = g.members
      return { room: r.id, form: m.form, level: m.level, x: g.x, z: g.z, pool: g.pool }
    }),
    groups(i, j, time) {
      const C = WILD.cell, out = []
      for (const { id } of world.graph.rooms) {
        const [x0, z0, x1, z1] = ground.bounds(id)
        if (x1 < i * C || x0 > (i + 1) * C || z1 < j * C || z0 > (j + 1) * C) continue
        out.push(...(cellsOf(id, time.day, time.hour).get(`${i},${j}`) ?? []).filter((g) => !g.pool || woken()))
      }
      return out
    },
  }
}
