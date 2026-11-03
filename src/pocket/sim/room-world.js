// The v5 room graph as the journey sim walks it (design/pocket/systems/playtest-sim.md, v5 world): the same interface as world.js, over a room graph + planContent + roomWild, from planGraph or from a baked world.json (`planShape` and `worldShape` give each the rooms' discs and doors). The player walks the rooms along the graph, door to door; wild groups come from roomWild on a disc standing in for each room's floor; Guardians stand on the biome doors and are fought on the way through; wholly corrupted rooms wait for the finale; the swim unlock is entering the swamp's swimquest room. Pure and three-free.

import { WILD, dangerOf, guardianAt, roomWild } from '../../v5/wild.js'
import { CONTENT } from '../../v5/content.js'
import { ROOM5 } from '../../v5/room-lab.js'
import { BIOME_TIER } from '../danger.js'

// The sim player's own choices, not game rules. `ready`: she takes a Guardian on at this many levels under it (and one more for each time it beat her), 0 being at its level; `order`: of the Guardians she is ready for she takes the weakest first, and any within this many levels of it as the nearest; `doorCost`: metres a route would rather walk than cross a Guardian it has not beaten; `safeR`: the safe disc round a town; `bowl`: metres of rise from a room's middle to its rim, so the upper-ground signal has a spread.
export const ROOMS = { ready: 0, doorCost: 2000, safeR: 60, bowl: 8, coastM: 50, order: 3 }

const SEA_OFFSET = 5
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)

/** The discs and doors of planGraph's rooms at the island scale: `{ rooms: [{ x, z, rad }], doors: [{ x, z }] }` by room and edge id. */
export function planShape(graph) {
  const S = ROOM5.scale
  return {
    rooms: graph.rooms.map((g) => ({ x: g.centroid[0] * S, z: g.centroid[1] * S, rad: Math.sqrt((g.area * S * S) / Math.PI) })),
    doors: graph.edges.map((e) => ({ x: e.at[0] * S, z: e.at[1] * S })),
  }
}

/** The same shape from a baked world.json: a room's disc is its walk nodes' centre and farthest reach, a door the middle of its two exit nodes. */
export function worldShape(w) {
  const nodes = new Map(w.walk.nodes.map((n) => [n.id, n]))
  const rooms = w.graph.rooms.map((g) => {
    const ns = w.walk.nodes.filter((n) => n.room === g.id)
    if (!ns.length) throw new Error(`room-world: room ${g.id} has no walk nodes`)
    const x = ns.reduce((s, n) => s + n.x, 0) / ns.length, z = ns.reduce((s, n) => s + n.z, 0) / ns.length
    return { x, z, rad: Math.max(...ns.map((n) => Math.hypot(n.x - x, n.z - z))) }
  })
  const doors = w.graph.edges.map((e) => {
    const link = w.walk.edges.find((k) => k.kind === 'door' && [nodes.get(k.a).room, nodes.get(k.b).room].sort().join() === [e.a, e.b].sort().join())
    if (!link) throw new Error(`room-world: edge ${e.id} (${e.a}-${e.b}) has no door link in the walk graph`)
    const a = nodes.get(link.a), b = nodes.get(link.b)
    return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
  })
  return { rooms, doors }
}

/**
 * `graph` is planGraph's (or world.json's) with its edges, `content` planContent's for the same graph, `shape` planShape's or worldShape's. Throws when the plan lacks what the opening needs
 * (a first town, a second town, a vault).
 */
export function createRoomWorld({ graph, content, seed, shape }) {
  const { rooms: gr, edges, start } = graph
  const locks = content.locks
  if (content.rooms.length !== gr.length) throw new Error(`room-world: ${content.rooms.length} content rooms for ${gr.length} graph rooms`)
  if (shape.rooms.length !== gr.length || shape.doors.length !== edges.length) throw new Error(`room-world: shape has ${shape.rooms.length} rooms and ${shape.doors.length} doors for ${gr.length} rooms and ${edges.length} edges`)
  const R = gr.map((g, id) => {
    const c = content.rooms[id]
    return { id, ...shape.rooms[id], c, coastM: c.coast ? ROOMS.coastM : Infinity }
  })
  const door = (e) => shape.doors[e.id]

  // --- Guardians: one per door record, the creature roomWild's guardianAt picks for it.
  const guardians = content.guardians.map((g) => {
    const at = shape.doors[g.edge], near = R[g.room]
    const m = guardianAt(g, { x: at.x, z: at.z, y: SEA_OFFSET, inside: [near.x, near.z] }, { seed }).members[0]
    return { id: g.id, edge: g.edge, room: g.room, beyond: g.beyond, level: g.level, corrupt: g.corrupt, member: { form: m.form, level: m.level, tier: m.tier }, at: { x: m.x, z: m.z } }
  })
  const guardOf = new Map(guardians.map((g) => [g.edge, g]))
  const beatenSet = new Set(), fails = new Map()
  const wholly = (id) => R[id].c.corrupt

  // --- Wild groups: roomWild per room per game hour, looked up by cell.
  const bounds = (r) => [r.x - r.rad, r.z - r.rad, r.x + r.rad, r.z + r.rad]
  const standable = (r) => (x, z) => { const d = Math.hypot(x - r.x, z - r.z); return d <= r.rad ? SEA_OFFSET + (ROOMS.bowl * d) / r.rad : null }
  const doorsOf = (r) => edges.filter((e) => e.a === r.id || e.b === r.id).map((e) => ({ to: e.a === r.id ? e.b : e.a, at: [door(e).x, door(e).z], y: SEA_OFFSET }))
  const wildCache = new Map()
  const cellsOf = (r, day, hour) => {
    const key = `${r.id}:${day}:${hour}`
    let cells = wildCache.get(key)
    if (cells) return cells
    if (wildCache.size > 4000) wildCache.clear()
    const safe = r.c.safe ? [{ x: r.x, z: r.z, r: ROOMS.safeR }] : []
    const { groups } = roomWild({ content, roomId: r.id, seed, day, hour, standable: standable(r), bounds: bounds(r), safe, doors: doorsOf(r) })
    const danger = dangerOf(r.c)
    cells = new Map(groups.map((g) => [`${Math.floor(g.x / WILD.cell)},${Math.floor(g.z / WILD.cell)}`, { ...g, danger }]))
    wildCache.set(key, cells)
    return cells
  }
  const roomAt = (p) => R.reduce((b, r) => (dist(r, p) / r.rad < dist(b, p) / b.rad ? r : b), R[0])
  const cellRoom = new Map()
  const surfaceGroup = (i, j, time) => {
    const k = `${i},${j}`
    let r = cellRoom.get(k)
    if (r === undefined) {
      const p = { x: (i + 0.5) * WILD.cell, z: (j + 0.5) * WILD.cell }
      const q = roomAt(p)
      r = dist(q, p) <= q.rad ? q : null
      cellRoom.set(k, r)
    }
    return r === null ? null : cellsOf(r, time.day, Math.floor(time.hour)).get(k) ?? null
  }

  // --- Places
  const groundOf = (r) => ({ x: r.x, z: r.z, room: r.id, biome: r.c.biome, tier: BIOME_TIER[r.c.biome], cave: false, ring: r.id === content.opening.wreckRoom, danger: dangerOf(r.c), coastM: r.coastM })
  const grounds = R.map(groundOf)
  const poiRoom = (kind) => R.filter((r) => r.c.pois.some((p) => p.kind === kind))
  const town = (r) => ({ id: `town${r.id}`, x: r.x, z: r.z, room: r.id, biome: r.c.biome, buildings: ['inn', 'potions', 'enchanter', 'handler', 'trader'].map((trade) => ({ trade })) })
  const townsAll = R.filter((r) => r.c.pois.some((p) => p.kind === 'town')).map(town)
  const opening = { x: R[content.opening.wreckRoom].x, z: R[content.opening.wreckRoom].z }
  const near = [...townsAll].sort((a, b) => dist(a, opening) - dist(b, opening))
  if (near[0].room !== content.opening.townRoom) throw new Error(`room-world: the first town is not the opening's town room ${content.opening.townRoom}`)
  if (near.length < 2) throw new Error('room-world: the plan has one town; the hermit visit needs a second')
  const vaultRoom = poiRoom('vault')
  if (vaultRoom.length !== 1) throw new Error(`room-world: ${vaultRoom.length} vaults`)
  const swimRoom = poiRoom('swimquest')
  if (swimRoom.length > 1) throw new Error(`room-world: ${swimRoom.length} swimquest rooms`)
  // The quest opens once `after` clean guardians are beaten (content.js `swimShare`).
  const swimAfter = swimRoom.length ? swimRoom[0].c.pois.find((p) => p.kind === 'swimquest').after : null
  if (swimRoom.length && !Number.isInteger(swimAfter)) throw new Error('room-world: the swimquest has no `after` count')
  const swimOpen = () => guardians.filter((g) => beatenSet.has(g.id) && !g.corrupt && !wholly(g.room) && !wholly(g.beyond)).length >= swimAfter

  // --- Corruption zones the finale heals: every wholly corrupted room and every glade zone.
  const zones = []
  for (const r of R) r.c.pois.filter((p) => p.kind === 'corruption').forEach((p, k) => {
    const a = (r.id * 2.399 + k * 1.7), at = { x: r.x + Math.cos(a) * r.rad * 0.4, z: r.z + Math.sin(a) * r.rad * 0.4 }
    const level = p.whole ? r.c.level.hi + CONTENT.corrupt.zoneOver : p.guard.level
    const tier = p.whole ? (level >= CONTENT.guard.formidableFrom ? 'formidable' : 'seasoned') : p.guard.tier
    const id = p.whole ? `room${r.id}` : `glade${r.id}_${k}`
    const g = guardianAt({ id, tier, level, biome: r.c.biome }, { x: at.x + 5, z: at.z, y: SEA_OFFSET, inside: [at.x, at.z - 10] }, { seed }), m = g.members[0]
    zones.push({ id, room: r.id, whole: p.whole === true, biome: r.c.biome, seed: { x: at.x, z: at.z, room: r.id }, guardian: { form: m.form, family: g.family } })
  })

  // --- Progress: what the player has opened, and the routes through it.
  let all = false, lvl = 0, swum = false
  // Where she last stood in a room's own bounds: a door point sits on two rooms' discs, so a walk that stopped there must remember which side it was on.
  let here = null
  const startRoom = (p) => (here && dist(here, p) < 1 ? here.room : roomAt(p).id)
  // The room each Guardian's door was last walked up to from: a lost fight leaves her on that side, which is not always the Guardian's own room.
  const approach = new Map()
  const ready = (g) => beatenSet.has(g.id) || all || g.level - ROOMS.ready + (fails.get(g.id) ?? 0) <= lvl
  const lockOpen = (e, known) => e.lock === null || all || known.has(locks[e.lock].key)
  // Directed steps out of `id` the player may take: oneWay only a to b, wholly corrupted rooms only in the finale, a Guardian's door only `usable`, a lock only once its key room is known.
  const steps = (id, usable, known) => {
    const out = []
    for (const e of edges) {
      if (e.a !== id && (e.b !== id || e.oneWay)) continue
      const to = e.a === id ? e.b : e.a
      if (wholly(to) && !all) continue
      const g = guardOf.get(e.id)
      if ((g && !usable(g)) || !lockOpen(e, known)) continue
      out.push({ e, to, g })
    }
    return out
  }
  const explore = (usable) => {
    const known = new Set([start])
    for (let grew = true; grew; ) {
      grew = false
      const q = [...known]
      for (let k = 0; k < q.length; k++) for (const { to } of steps(q[k], usable, known)) if (!known.has(to)) { known.add(to); q.push(to); grew = true }
    }
    return known
  }
  const beatenOnly = (g) => beatenSet.has(g.id)
  /** The grounds she may seek at top level `level`: `ladder` is every room open through beaten doors, `goals` the rooms behind a Guardian she is ready for, and the swim room once it is in reach. */
  const groundsFor = (level) => {
    lvl = level
    const known = explore(beatenOnly)
    const goals = []
    for (const id of known) for (const { e, to, g } of steps(id, ready, known)) if (g && !beatenSet.has(g.id) && !wholly(to)) goals.push({ ...grounds[to], via: { from: id, e, g } })
    if (swimRoom.length && !swum) {
      const s = swimRoom[0]
      if (swimOpen() && (known.has(s.id) || goals.some((x) => x.room === s.id))) goals.push(grounds[s.id])
    }
    const weakest = Math.min(...goals.map((x) => (x.via ? x.via.g.level : 0)))
    return { goals: goals.filter((x) => (x.via ? x.via.g.level : 0) <= weakest + ROOMS.order), ladder: [...known].filter((id) => !wholly(id)).map((id) => grounds[id]).sort((a, b) => a.danger - b.danger) }
  }

  // The cheapest run of directed steps `{ from, e, g, to }` from room `a` to room `b` over doors she may use. When none does (a one-way drop left her where only Guardians she is not ready for lead out), over any Guardian's door.
  const route = (a, b) => routeBy(a, b, ready) ?? routeBy(a, b, () => true) ?? (() => { throw new Error(`room-world: no route from room ${a} to room ${b} at level ${lvl}`) })()
  const routeBy = (a, b, usable) => {
    const known = explore(all ? () => true : ready)
    const best = new Map([[a, { cost: 0, via: null }]]), done = new Set()
    for (;;) {
      let cur = null
      for (const [id, v] of best) if (!done.has(id) && (cur === null || v.cost < best.get(cur).cost)) cur = id
      if (cur === null) return null
      if (cur === b) break
      done.add(cur)
      for (const { e, to: nx, g } of steps(cur, usable, known)) {
        const d = door(e), cost = best.get(cur).cost + dist(R[cur], d) + dist(d, R[nx]) + (g && !beatenSet.has(g.id) ? ROOMS.doorCost : 0)
        if (!best.has(nx) || cost < best.get(nx).cost) best.set(nx, { cost, via: { from: cur, e, g, to: nx } })
      }
    }
    const path = []
    for (let id = b; best.get(id).via; id = best.get(id).via.from) path.unshift(best.get(id).via)
    return path
  }

  /** Door-to-door legs from `from` to `to`: each `{ x, z, door?, room }`, the last at `to`. A `to.via` is a Guardian's door she must cross on the way; otherwise routes avoid Guardians she has not beaten when they can. */
  const legs = (from, to) => {
    const a = startRoom(from), b = roomAt(to).id
    let path
    if (to.via) {
      const { from: src, e, g } = to.via, dest = e.a === src ? e.b : e.a
      path = [...route(a, src), { from: src, e, g, to: dest }, ...route(dest, b)]
    } else path = route(a, b)
    for (const { from: src, g } of path) if (g) approach.set(g.id, src)
    return [...path.map(({ e, g, to: room }) => ({ ...door(e), door: g, room })), { x: to.x, z: to.z, room: b }]
  }

  const roadDanger = (from, to) => ({ danger: (dangerOf(roomAt(from).c) + dangerOf(roomAt(to).c)) / 2, biome: roomAt(from).c.biome })
  const guarded = guardians.filter((g) => !g.corrupt && !wholly(g.room) && !wholly(g.beyond))

  return {
    cell: WILD.cell, opening, ring: groundOf(R[content.opening.wreckRoom]), near, vault: { x: R[vaultRoom[0].id].x, z: R[vaultRoom[0].id].z },
    get towns() { const k = explore(beatenOnly); return townsAll.filter((t) => k.has(t.room)) },
    get byDanger() { return groundsFor(lvl).ladder },
    zones, guardians, surfaceGroup, grounds: groundsFor, legs, roadDanger, dist,
    caveGroup: () => { throw new Error('room-world: v5 has no cave grounds yet') },
    site: (x, z) => groundOf(roomAt({ x, z })),
    nearestTown(p) { return this.towns.reduce((b, t) => (dist(t, p) < dist(b, p) ? t : b)) },
    walkable: (t) => explore(beatenOnly).has(t.room),
    beaten: (id) => beatenSet.has(id),
    beat: (id) => beatenSet.add(id),
    failed(id) {
      fails.set(id, (fails.get(id) ?? 0) + 1)
      const g = guardians.find((x) => x.id === id)
      if (!approach.has(id)) throw new Error(`room-world: Guardian ${id} failed without a walk up to its door`)
      here = { room: approach.get(id), ...shape.doors[g.edge] }
    },
    arrive(id, p) { here = { room: id, x: p.x, z: p.z }; if (swimRoom.length && swimRoom[0].id === id && !swum && swimOpen()) { swum = true; return ['swim'] } return [] },
    finale() { all = true },
    /** The ladder is done: every Guardian between clean rooms is beaten and the swim is unlocked (or the plan has no swamp quest, which `required` reports). */
    complete: () => guarded.every((g) => beatenSet.has(g.id)) && (swum || swimRoom.length === 0),
    required: guarded, rooms: R, swimRoom: swimRoom.length ? swimRoom[0].id : null, start,
  }
}
