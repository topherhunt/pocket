// Main-line routing for the bot: which rooms she may enter (the graph, gated as the sim's room-world gates it) and the cheapest walk over world.walk inside them.

import { deepGround } from '../play/sites.js'

const OPEN_KINDS = new Set(['path', 'bridge', 'ladder', 'door', 'drop'])
/** A metre walked in a `hard` room (every tier rolls there, v5/wild.js) costs this many anywhere else. */
const HARD_COST = 4
/** A metre within SHUN_M of where she saw something far past her costs this many: she walks round it, and through only when no way round exists. */
const SHUN_COST = 40
const SHUN_M = 60
/** A metre of a hard room's far ground, until she can stand up to what lives there: its roads stay open and its corners do not. */
const DEEP_COST = 40

/** The walk node id nearest (x, z), among `room`'s nodes when `room` is not null. Throws when none. */
export function nearestNode(world, x, z, room = null) {
  let best = null, bd = Infinity
  for (const n of world.walk.nodes) {
    if (room !== null && n.room !== room) continue
    const d = Math.hypot(n.x - x, n.z - z)
    if (d < bd) { bd = d; best = n }
  }
  if (best === null) throw new Error(`nearestNode: no walk node near ${x.toFixed(1)}, ${z.toFixed(1)}${room === null ? '' : ` in room ${room}`}`)
  return best.id
}

/**
 * The room graph's gates: a oneWay edge runs a to b only, a wholly corrupted room is shut until the finale, a guardian's door opens once it is beaten, an ability lock by `opens(lock)`, and a quest gate's door by `shut(edge)`: live play passes the game's Locks and quest gates; the defaults, for planning, count a lock open once its key room is known and no quest gate shut.
 * `beaten(id)` is whether guardian `id` is beaten.
 */
/** The clean guardians a beeline must beat: the lowest door in reach until every room of `targets` is known, then each one not needed dropped, highest first, keeping at least `least`. */
export function beeline(world, targets, least) {
  const beaten = new Set(), gates = new Gates(world, (id) => beaten.has(id))
  // A one-way drop can strand her from a target `known` still lists, so every room she can stand in must reach every target.
  const opens = () => {
    gates.refresh()
    const calm = gates.calmReach(world.graph.start)
    if (!targets.every((room) => calm.has(room) && gates.known.has(room))) return false
    return [...gates.known].every((from) => { const out = gates.reach(from); return targets.every((room) => out.has(room)) })
  }
  const doors = world.places.guardians.filter((g) => !g.corrupt && !gates.wholly.has(g.room) && !gates.wholly.has(g.beyond)).sort((a, b) => a.level - b.level)
  while (!opens()) {
    const next = doors.find((g) => !beaten.has(g.id) && (gates.known.has(g.room) || gates.known.has(g.beyond)))
    if (next === undefined) throw new Error(`beeline: rooms ${targets.filter((r) => !gates.known.has(r)).join(', ')} stay shut with every clean door beaten`)
    beaten.add(next.id)
  }
  for (const g of doors.toReversed()) {
    if (beaten.size <= least) break
    if (!beaten.delete(g.id)) continue
    if (!opens()) beaten.add(g.id)
  }
  return doors.filter((g) => beaten.has(g.id))
}

export class Gates {
  constructor(world, beaten, opens = (l) => this.known.has(l.key), shut = () => false) {
    this.world = world
    this.beaten = beaten
    this.opens = opens
    this.shut = shut
    this.edges = world.graph.edges
    this.locks = world.content.locks
    this.guardOf = new Map(world.content.guardians.map((g) => [g.edge, g]))
    this.wholly = new Set(world.corruption.rooms)
    this.hard = new Set(world.content.rooms.filter((r) => r.hard).map((r) => r.id))
    this.byPair = new Map(this.edges.map((e) => [pair(e.a, e.b), e]))
    const deep = deepGround(world)
    this.deep = new Set(world.walk.nodes.filter((n) => deep(n.room, n.x, n.z)).map((n) => n.id))
    this.fearsDeep = true
    this.bold = false // she may cross a hard room on the way somewhere else
    this.shunned = new Map() // walk node id -> the threat she is steering clear of there
    this.homing = false // on her way to a bed: the nearest bed by real distance, since a shun that outlasts its stalker can send a spent party to a far town
    this.refresh()
  }

  /** Re-reads what is beaten: the rooms she can know now, and `back`, those she can walk to a bed from (the hut's room or a town's; a one-way drop can lead into rooms that are not). */
  refresh() {
    const { start } = this.world.graph
    this.known = new Set([start])
    for (let grew = true; grew; ) {
      grew = false
      for (const id of [...this.known]) for (const { to } of this.steps(id)) if (!this.known.has(to)) { this.known.add(to); grew = true }
    }
    this.back = new Set([start, ...this.world.places.towns.map((t) => t.room).filter((r) => this.known.has(r) && !this.wholly.has(r))])
    for (let grew = true; grew; ) {
      grew = false
      for (const id of this.known) if (!this.back.has(id) && this.steps(id).some(({ to }) => this.back.has(to))) { this.back.add(id); grew = true }
    }
  }

  /** Marks the walk nodes round (x, z) as holding something of `threat`. Returns how many she had not marked that high. */
  shun(x, z, threat) {
    let fresh = 0
    for (const n of this.world.walk.nodes) {
      if (Math.hypot(n.x - x, n.z - z) > SHUN_M || this.shunned.get(n.id) >= threat) continue
      this.shunned.set(n.id, threat)
      fresh++
    }
    return fresh
  }

  /** Forgets what stands under `threat`: she has outgrown it. */
  outgrow(threat) {
    for (const [id, at] of this.shunned) if (at < threat) this.shunned.delete(id)
  }

  /** What a metre into node `n` costs. */
  costAt(n) {
    return (this.hard.has(n.room) ? HARD_COST : 1) * (this.shunned.has(n.id) && !this.homing ? SHUN_COST : 1) * (this.fearsDeep && this.deep.has(n.id) ? DEEP_COST : 1)
  }

  /** Whether she may cross graph edge `e` out of room `from`; `through` is a guardian she is going to meet at that door, or a Set of them. */
  crosses(e, from, through = null) {
    if (e.a !== from && e.b !== from) throw new Error(`Gates: edge ${e.id} does not touch room ${from}`)
    if (e.oneWay && e.a !== from) return false
    if (this.wholly.has(e.a === from ? e.b : e.a) || this.shut(e)) return false
    const g = this.guardOf.get(e.id)
    const meets = g !== undefined && (through instanceof Set ? through.has(g.id) : g.id === through)
    if (g !== undefined && !this.beaten(g.id) && !meets) return false
    if (e.lock === null) return true
    const l = this.locks[e.lock]
    if (l.kind === 'guardian') return g !== undefined && (this.beaten(g.id) || meets)
    return l.kind !== 'ability' || this.opens(l)
  }

  /** The rooms she can walk to from `from` without crossing a hard room: she can end in one, not walk on through it. */
  calmReach(from) {
    const out = new Set([from]), todo = [from]
    while (todo.length > 0) {
      const id = todo.pop()
      if (id !== from && this.hard.has(id)) continue
      for (const { to } of this.steps(id)) if (!out.has(to)) { out.add(to); todo.push(to) }
    }
    return out
  }

  /** The rooms she can walk to from room `from` now, or with guardian `through` beaten. */
  reach(from, through = null) {
    const out = new Set([from]), todo = [from]
    while (todo.length > 0) for (const { to } of this.steps(todo.pop(), through)) if (!out.has(to)) { out.add(to); todo.push(to) }
    return out
  }

  /** The unbeaten guardians on the fewest-rooms way from room `from` to room `to` when she may fight the guardians in `able`, or null with no such way. A way can take several: no single one of them need open it. */
  doors(from, to, able) {
    const came = new Map([[from, null]]), todo = [from]
    for (let i = 0; i < todo.length && !came.has(to); i++) for (const { e, to: next } of this.steps(todo[i], able)) if (!came.has(next)) { came.set(next, { room: todo[i], e }); todo.push(next) }
    if (!came.has(to)) return null
    const out = new Set()
    for (let step = came.get(to); step !== null; step = came.get(step.room)) {
      const g = this.guardOf.get(step.e.id)
      if (g !== undefined && !this.beaten(g.id)) out.add(g.id)
    }
    return out
  }

  steps(id, through = null) {
    return this.edges.filter((e) => (e.a === id || e.b === id) && this.crosses(e, id, through)).map((e) => ({ e, to: e.a === id ? e.b : e.a }))
  }

  /** The graph edge a walk door edge stands for. */
  edgeOf(ra, rb) {
    const e = this.byPair.get(pair(ra, rb))
    if (e === undefined) throw new Error(`Gates: no graph edge between rooms ${ra} and ${rb}`)
    return e
  }
}

const pair = (a, b) => (a < b ? `${a}-${b}` : `${b}-${a}`)

/** World.walk as adjacency, built once per world: node id -> [{ to, w, kind }]; a 'drop' runs a to b only. */
export function walkGraph(world) {
  const nodes = new Map(world.walk.nodes.map((n) => [n.id, n]))
  const adj = new Map(world.walk.nodes.map((n) => [n.id, []]))
  for (const e of world.walk.edges) {
    if (!OPEN_KINDS.has(e.kind)) continue
    adj.get(e.a).push({ to: e.b, w: e.w, kind: e.kind })
    if (e.kind !== 'drop') adj.get(e.b).push({ to: e.a, w: e.w, kind: e.kind })
  }
  return { nodes, adj }
}

/**
 * The node ids from `from` to `to` (inclusive), cheapest by Dijkstra over open links (a hard room's at HARD_COST); a door link crosses only where `gates` allows (`through` the guardian she is going to meet), never out of `gates.back` into a room she could not walk back from, and into a hard room only unless `gates.bold`, unless `to` is a node there.
 * `to` is a node id or a predicate on nodes (the nearest match wins). Returns null when it is out of reach.
 */
export function route(walk, gates, from, to, through = null) {
  const { nodes, adj } = walk
  const goal = typeof to === 'function' ? (id) => to(nodes.get(id)) : (id) => id === to
  const sink = typeof to === 'function' ? null : nodes.get(to).room
  const dist = new Map([[from, 0]]), prev = new Map(), heap = [[0, from]]
  let end = null
  while (heap.length > 0) {
    const [d, cur] = pop(heap)
    if (d > dist.get(cur)) continue
    if (goal(cur)) { end = cur; break }
    const ra = nodes.get(cur).room
    for (const { to: nx, w, kind } of adj.get(cur)) {
      if (kind === 'door') {
        const rb = nodes.get(nx).room
        if (!gates.crosses(gates.edgeOf(ra, rb), ra, through)) continue
        if (gates.back.has(ra) && !gates.back.has(rb) && rb !== sink) continue
        if (!gates.bold && gates.hard.has(rb) && !gates.hard.has(ra) && rb !== sink) continue
      }
      const nd = d + w * gates.costAt(nodes.get(nx))
      if (!dist.has(nx) || nd < dist.get(nx)) { dist.set(nx, nd); prev.set(nx, cur); push(heap, [nd, nx]) }
    }
  }
  if (end === null) return null
  const out = [end]
  while (out[0] !== from) out.unshift(prev.get(out[0]))
  return out
}

/** What route's Dijkstra paid for the node ids `ids`. */
export function pathCost(walk, gates, ids) {
  let cost = 0
  for (let i = 1; i < ids.length; i++) {
    const link = walk.adj.get(ids[i - 1]).filter((l) => l.to === ids[i]).reduce((b, l) => (l.w < b.w ? l : b))
    cost += link.w * gates.costAt(walk.nodes.get(ids[i]))
  }
  return cost
}

// A binary min-heap of [cost, id]; ties break on id so the order never depends on insertion.
const less = (a, b) => a[0] < b[0] || (a[0] === b[0] && a[1] < b[1])
function push(h, v) {
  h.push(v)
  for (let i = h.length - 1; i > 0; ) {
    const p = (i - 1) >> 1
    if (!less(h[i], h[p])) break
    ;[h[i], h[p]] = [h[p], h[i]]
    i = p
  }
}
function pop(h) {
  const top = h[0], last = h.pop()
  if (h.length > 0) {
    h[0] = last
    for (let i = 0; ; ) {
      const l = 2 * i + 1, r = l + 1
      let m = i
      if (l < h.length && less(h[l], h[m])) m = l
      if (r < h.length && less(h[r], h[m])) m = r
      if (m === i) break
      ;[h[i], h[m]] = [h[m], h[i]]
      i = m
    }
  }
  return top
}
