// Where chests and trainers stand: walk nodes away from doors and town discs, picked by hash (design/pocket/systems/trainers.md, economy.md). Derived here so the package's hash stays with the terrain. Three-free.

import { hash32 } from '../../sim/score.js'
import { wildBand } from '../../pocket/danger.js'
import { WILD } from '../../v5/wild.js'

const DOOR_CLEAR_M = 30
const SAFE_CLEAR_M = 15
const CHEST_APART_M = 25
const CHEST_SEED = 5519
const MIN_FAR_M = 60
const CORNER = 0.7 // share of the way out where a room's gradient tops out, so its corners stand at the top and not one point of them
const ROAD_STEP = 8
/** The key's first number, clear of every forage cell's: the two share the hash that says when each is back. */
const CHEST_CELL = 1e6

const TABLE_BY_LEVEL = [[16, 'chest-H'], [36, 'chest-C'], [56, 'chest-S'], [Infinity, 'chest-F']]

/** The ground of room `room` a careful walker keeps to, as [{ x, y, z }]: its roads and the shortest walks between its doors and exits. */
export function waysOf(world, room) {
  const { nodes, edges } = world.walk
  const here = new Map(nodes.filter((n) => n.room === room).map((n) => [n.id, n]))
  const links = new Map([...here.keys()].map((id) => [id, []]))
  for (const e of edges) {
    if (e.kind === 'door' || !here.has(e.a) || !here.has(e.b)) continue
    links.get(e.a).push([e.b, e.w])
    links.get(e.b).push([e.a, e.w])
  }
  const ends = [...here.values()].filter((n) => n.kind === 'door' || n.kind === 'exit')
  const on = new Set()
  for (const from of ends) {
    const dist = new Map([[from.id, 0]]), back = new Map(), open = [from.id]
    while (open.length > 0) {
      open.sort((a, b) => dist.get(b) - dist.get(a))
      const id = open.pop()
      for (const [to, w] of links.get(id)) {
        const d = dist.get(id) + w
        if (d < (dist.get(to) ?? Infinity)) {
          if (!dist.has(to)) open.push(to)
          dist.set(to, d)
          back.set(to, id)
        }
      }
    }
    for (const end of ends) for (let id = end.id; id !== undefined && !on.has(id); id = back.get(id)) on.add(id)
  }
  const { x0, z0, x1, z1 } = world.roomBounds.find((b) => b.room === room)
  const roads = world.roads.flatMap((r) => r.pts.filter((p, i) => i % ROAD_STEP === 0 && p[0] >= x0 && p[0] <= x1 && p[2] >= z0 && p[2] <= z1).map(([x, y, z]) => ({ x, y, z })))
  return [...[...on].map((id) => here.get(id)), ...roads]
}

/** The way from the wreck to the first town, as [{ x, z }] every ROAD_STEP or so metres: the shortest walk through the opening pair of rooms. */
export function openingRoad(world) {
  const { wreckRoom, townRoom } = world.content.opening
  const { nodes, edges } = world.walk
  const here = new Map(nodes.filter((n) => n.room === wreckRoom || n.room === townRoom).map((n) => [n.id, n]))
  const nearest = (p) => [...here.values()].reduce((b, n) => (Math.hypot(n.x - p.x, n.z - p.z) < Math.hypot(b.x - p.x, b.z - p.z) ? n : b))
  const from = nearest(world.places.spawn), to = nearest(world.places.safe[townRoom][0])
  const dist = new Map([[from.id, 0]]), back = new Map(), open = new Set([from.id])
  while (open.size > 0) {
    const id = [...open].reduce((b, k) => (dist.get(k) < dist.get(b) ? k : b))
    open.delete(id)
    if (id === to.id) break
    for (const e of edges) {
      const other = e.a === id ? e.b : e.b === id ? e.a : null
      if (other === null || !here.has(other)) continue
      const d = dist.get(id) + e.w
      if (d < (dist.get(other) ?? Infinity)) {
        dist.set(other, d)
        back.set(other, id)
        open.add(other)
      }
    }
  }
  if (!dist.has(to.id)) throw new Error('sites: no way from the wreck to the first town')
  const line = []
  for (let id = to.id; id !== undefined; id = back.get(id)) line.push(here.get(id))
  return line.slice(1).flatMap((b, k) => {
    const a = line[k], steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / ROAD_STEP)
    return Array.from({ length: steps + 1 }, (_, i) => ({ x: a.x + (b.x - a.x) * i / steps, z: a.z + (b.z - a.z) * i / steps }))
  })
}

/** How far (x, z) lies from room `room`'s ways, 0 on them to 1 at its remotest walk node: the room's danger gradient (danger.md, The gradient). */
export function wayField(world, room) {
  const ways = waysOf(world, room)
  if (ways.length === 0) throw new Error(`sites: room ${room} has no ways`)
  const off = (x, z) => Math.sqrt(ways.reduce((m, p) => Math.min(m, (p.x - x) ** 2 + (p.z - z) ** 2), Infinity))
  const far = Math.max(MIN_FAR_M, ...world.walk.nodes.filter((n) => n.room === room).map((n) => off(n.x, n.z)))
  return (x, z) => Math.min(1, off(x, z) / (far * CORNER))
}

/** The level of the formidable packs in a hard room's far ground: they stand here whatever the room's band says (wild.js tierMix). */
export const DEEP_LEVEL = wildBand('F')[0]

/** `(room, x, z) => bool`: whether the spot lies in a hard room's far ground. */
export function deepGround(world) {
  const fields = new Map(world.content.rooms.filter((r) => r.hard).map((r) => [r.id, wayField(world, r.id)]))
  return (room, x, z) => fields.has(room) && fields.get(room)(x, z) >= WILD.hardFar
}

/** The glades of room `room` clear of its doors and safe discs, each with its `degree` on the walk graph. */
export function quietNodes(world, room) {
  const { nodes, edges } = world.walk
  const here = nodes.filter((n) => n.room === room)
  const doors = here.filter((n) => n.kind === 'door' || n.kind === 'exit')
  const safe = world.places.safe[room] ?? []
  const degree = new Map()
  for (const e of edges) for (const id of [e.a, e.b]) degree.set(id, (degree.get(id) ?? 0) + 1)
  return here
    .filter((n) => n.kind === 'glade' && doors.every((d) => Math.hypot(d.x - n.x, d.z - n.z) >= DOOR_CLEAR_M) && safe.every((s) => Math.hypot(s.x - n.x, s.z - n.z) >= s.r + SAFE_CLEAR_M))
    .map((n) => ({ ...n, degree: degree.get(n.id) ?? 0 }))
}

/** `count` of `nodes` at least `apart` metres from each other, in hashed order under `rank`; fewer when the room cannot hold them. */
export function spread(nodes, count, apart, rank) {
  const out = []
  for (const n of [...nodes].sort((a, b) => rank(a) - rank(b) || a.id - b.id)) {
    if (out.length === count) break
    if (out.every((q) => Math.hypot(q.x - n.x, q.z - n.z) >= apart)) out.push(n)
  }
  return out
}

/** One chest per loot point of interest: the ground remotest from the roads first, as [{ key, room, x, y, z, table }]. */
export function chestsOf(world) {
  return world.content.rooms.flatMap((room) => {
    const count = room.pois.filter((p) => p.kind === 'loot').length
    const table = TABLE_BY_LEVEL.find(([top]) => room.level.hi < top)[1]
    const far = wayField(world, room.id)
    const rank = (n) => -far(n.x, n.z) - (n.degree === 1 ? 0.2 : 0) - hash32(world.seed, n.id, CHEST_SEED) / 2 ** 36
    return spread(quietNodes(world, room.id), count, CHEST_APART_M, rank).map((n, k) => ({ key: [CHEST_CELL, room.id, k], room: room.id, x: n.x, y: n.y, z: n.z, table }))
  })
}
