// The group source WildWorld streams from (design/pocket/systems/v5-client.md §C Wild): roomWild per room, cached per room per game hour, cut into WILD.cell cells, the room's `stock` saying how many of a roll's groups stand. Three-free.

import { dangerOf, roomWild, WILD } from '../../v5/wild.js'
import { wayField, waysOf } from './sites.js'

// Wild creatures within `m` of a safe disc stand `cut` lower: a town's door, so a player stuck above their strength has easy fights there, and the hut's wider one, so a starter can win its first fights (design/pocket/systems/danger.md, Doors).
export const DOORS = { town: { m: 100, cut: 0.2 }, hut: { m: 160, cut: 0.6 } }
/** `(x, z) -> cut` over `world`'s doors: 0 outside them. */
export const doorCut = (world) => {
  const discs = Object.values(world.places.safe).flat().filter((d) => d.kind in DOORS)
  return (x, z) => Math.max(0, ...discs.filter((d) => Math.hypot(x - d.x, z - d.z) - d.r <= DOORS[d.kind].m).map((d) => DOORS[d.kind].cut))
}

/**
 * `{ groups(i, j, time), cell }` for WildWorld. `world` is world.json; `ground.bounds(roomId)` is `[x0, z0, x1, z1]` (cheap) and `ground.standable(roomId)` the room's `(x, z) -> floor y | null` (loaded on first ask).
 * `cover(x, z)` is tree cover 0..1 (the cover raster; null: the biome's mean); `stock` a stock.js Stock of groups. Each group carries its spot's `danger`, which WildWorld prices rewards by, and its `room` and `share` of a group per member, which the stock counts; groups within TOWN_DOOR.m of a town's safe disc have every member's level cut. A room is computed once per `(day, floor(hour))`; only the latest result is kept.
 */
export function wildSource({ world, ground, cover = null, woken, stock }) {
  const { content, seed } = world
  const cutAt = doorCut(world)
  const fields = new Map() // room id -> its wayField
  const fieldOf = (roomId) => {
    if (!fields.has(roomId)) fields.set(roomId, wayField(world, roomId))
    return fields.get(roomId)
  }
  const cache = new Map() // room id -> { stamp, of, roll, cells: Map<'i,j', group[]> }

  const doorsOf = (roomId) => world.places.guardians.filter((g) => g.room === roomId).map((g) => ({ to: content.guardians.find((c) => c.id === g.id).beyond, at: [g.door.x, g.door.z], y: g.door.y }))

  const cellsOf = (roomId, day, hour) => {
    const stamp = `${day},${hour}`
    const hit = cache.get(roomId)
    if (hit !== undefined && hit.stamp === stamp) return hit
    const { groups } = roomWild({ content, roomId, seed, day, hour, field: fieldOf(roomId), standable: ground.standable(roomId), swimOnly: ground.swimOnly(roomId), water: ground.water(roomId), bounds: ground.bounds(roomId), ways: waysOf(world, roomId), safe: world.places.safe[roomId] ?? [], cover, doors: doorsOf(roomId) })
    const room = content.rooms[roomId], base = dangerOf(room), rise = (room.level.hi - room.level.lo) / WILD.levelPerDanger
    const cells = new Map()
    const fixed = (g) => g.lair || g.blocker
    const ranked = groups.filter((g) => !fixed(g)).sort((a, b) => a.rank - b.rank)
    ranked.forEach((g, k) => { g.order = k })
    for (const g of groups) {
      const cut = g.blocker ? 0 : cutAt(g.x, g.z)
      if (cut > 0) for (const m of g.members) { m.level = Math.max(1, Math.round(m.level * (1 - cut))); m.baseLevel = Math.max(1, Math.round(m.baseLevel * (1 - cut))) }
      const k = `${Math.floor(g.x / WILD.cell)},${Math.floor(g.z / WILD.cell)}`
      if (!cells.has(k)) cells.set(k, [])
      cells.get(k).push({ ...g, danger: base + rise * g.far, room: roomId, share: fixed(g) ? 0 : 1 / g.members.length })
    }
    const out = { stamp, of: ranked.length, roll: ranked.length > 0 ? ranked[0].roll : 0, cells }
    cache.set(roomId, out)
    return out
  }

  return {
    cell: WILD.cell,
    /** The six apex lairs as `{ room, form, level, x, z, pool }`: a lair stands whatever the day, but a pool lair's apex sleeps out of the world until `woken()` (rite.js). */
    lairs: () => content.rooms.filter((r) => r.apex.length > 0).map((r) => {
      const g = [...cellsOf(r.id, 0, 12).cells.values()].flat().find((q) => q.lair)
      if (g === undefined) throw new Error(`wild-source: apex room ${r.id} has no lair`)
      const [m] = g.members
      return { room: r.id, form: m.form, level: m.level, x: g.x, z: g.z, pool: g.pool }
    }),
    groups(i, j, time) {
      const C = WILD.cell, out = []
      for (const { id } of world.graph.rooms) {
        const [x0, z0, x1, z1] = ground.bounds(id)
        if (x1 < i * C || x0 > (i + 1) * C || z1 < j * C || z0 > (j + 1) * C) continue
        const { cells, of, roll } = cellsOf(id, time.day, time.hour), stand = stock.standing(id, roll, of)
        out.push(...(cells.get(`${i},${j}`) ?? []).filter((g) => (g.lair || g.blocker || g.order < stand) && (!g.pool || woken())))
      }
      return out
    },
  }
}
