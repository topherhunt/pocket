// Medals (design/pocket/quests/gates.md, Medals): what earns one, and how many each trainer at a door asks to see. Pure, derived from the world at boot.

import { DEEP_LEVEL, deepGround } from '../game/play/sites.js'

/** A door asks for medals from sites at least this far under it, so nothing it asks is harder than itself. */
const UNDER_DOOR = 3
/** The share of those a door asks for, from the lowest keeper's door to the highest. */
const SHARE = [0.5, 0.75]

/** Everything that earns a medal: `{ id, kind, room, level, danger, x, z, biome }`, `n` too on a quest. `danger` is what stands round it: a site in a hard room's far ground is held at `level` but ringed by formidable packs. */
export function medalSources(world, plan) {
  const { forts, labyrinths } = world.places
  const deep = deepGround(world)
  const danger = (s, level) => (deep(s.room, s.x, s.z) ? Math.max(level, DEEP_LEVEL) : level)
  const site = (s) => ({ id: s.id, kind: s.people, room: s.room, level: s.level, danger: danger(s, s.level), x: s.x, z: s.z, biome: s.biome })
  return [
    ...[...forts, ...labyrinths].filter((s) => s.level !== null).map(site),
    ...plan.gates.flatMap((g) => g.quests.filter((q) => q.medal).map((q) => ({ id: `quest:${q.n}`, kind: 'quest', n: q.n, room: q.keeper.room, level: g.level, danger: danger(q.keeper, g.level), x: q.keeper.x, z: q.keeper.z, biome: q.keeper.biome }))),
  ]
}

/** The rooms open from the start with doors `open(guardian)` passable and every quest gate done that the rooms so far can finish, as `all`, and as `near` those she can walk to from `room`. A one-way drop can put the rest behind her. */
function roomsOpen(world, plan, open, room) {
  const guards = new Map(world.content.guardians.map((g) => [g.edge, g])), wholly = new Set(world.corruption.rooms)
  const gateOf = new Map(plan.gates.flatMap((g) => g.doors.map((d) => [d.edge, g])))
  const out = new Set([world.graph.start])
  const steps = (e) => (e.oneWay ? [[e.a, e.b]] : [[e.a, e.b], [e.b, e.a]])
  const finished = (g) => g.quests.every((q) => out.has(q.keeper.room) && q.steps.every((s) => s.at.every((a) => out.has(a.room))))
  for (let grew = true; grew; ) {
    grew = false
    for (const e of world.graph.edges) {
      const g = guards.get(e.id), gate = gateOf.get(e.id)
      if ((g !== undefined && !open(g)) || (gate !== undefined && !finished(gate))) continue
      for (const [from, to] of steps(e)) if (out.has(from) && !out.has(to) && !wholly.has(to)) { out.add(to); grew = true }
    }
  }
  const near = new Set([room])
  for (let grew = true; grew; ) {
    grew = false
    for (const e of world.graph.edges) {
      const g = guards.get(e.id), gate = gateOf.get(e.id)
      if ((g !== undefined && !open(g)) || (gate !== undefined && !finished(gate))) continue
      for (const [from, to] of steps(e)) if (near.has(from) && out.has(to) && !near.has(to)) { near.add(to); grew = true }
    }
  }
  return { near: out.has(room) ? near : out, all: out }
}

/**
 * `{ sources, doors }`: `doors` maps each kept door's guardian id to `{ need, rooms }`, the medals it asks for and the rooms open before it, where they can be earned. `kept` is those guardians' ids. Doors are asked in level order and each asks only for medals to be had without it, so no plan can lock itself; a world where that fails to open every clean room throws.
 */
export function planMedals(world, plan, kept) {
  const sources = medalSources(world, plan)
  const clean = world.content.guardians.filter((g) => !g.corrupt)
  const asked = clean.filter((g) => kept.has(g.id)).sort((a, b) => a.level - b.level || a.id - b.id)
  const lo = asked[0].level, hi = asked.at(-1).level
  const doors = new Map(), guards = new Map(clean.map((g) => [g.edge, g]))
  let last = 0
  // A door asks only for what she must hold on reaching it: what its own side can earn, plus what the door of any drop she came down had already asked.
  const earnable = (g, near, carried) => sources.filter((s) => near.has(s.room) && s.danger <= g.level - UNDER_DOOR).length + carried
  for (const g of asked) {
    const { near, all } = roomsOpen(world, plan, (o) => o.corrupt === false && o !== g && o.level <= g.level, g.room)
    const drops = world.graph.edges.filter((e) => e.oneWay && near.has(e.b) && !near.has(e.a) && all.has(e.a))
    const carried = drops.length === 0 ? 0 : Math.min(...drops.map((e) => doors.get(guards.get(e.id)?.id)?.need ?? 0))
    const to = earnable(g, near, carried)
    const share = SHARE[0] + ((SHARE[1] - SHARE[0]) * (g.level - lo)) / Math.max(1, hi - lo)
    last = Math.min(to, Math.max(last, Math.round(share * to)))
    doors.set(g.id, { need: last, rooms: near, carried })
  }
  let open = new Set(clean.filter((g) => !kept.has(g.id)).map((g) => g.id))
  for (let grew = true; grew; ) {
    const more = asked.filter((g) => !open.has(g.id) && doors.get(g.id).need <= earnable(g, roomsOpen(world, plan, (o) => open.has(o.id), g.room).near, doors.get(g.id).carried))
    grew = more.length > 0
    open = new Set([...open, ...more.map((g) => g.id)])
  }
  const shut = asked.filter((g) => !open.has(g.id))
  if (shut.length > 0) throw new Error(`medals: doors ${shut.map((g) => g.id).join(', ')} can never be shown enough`)
  return { sources, doors }
}
