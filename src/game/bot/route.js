// Main-line routing for the bot: the cheapest walk over world.walk between two nodes using only the links she can take with no unlock.

const OPEN_KINDS = new Set(['path', 'bridge', 'ladder', 'door', 'drop'])

/** The walk node id nearest (x, z), among `room`'s nodes when `room` is not null. Throws when none. */
export function nearestNode(world, x, z, room = null) {
  let best = null, bd = Infinity
  for (const n of world.walk.nodes) {
    if (room !== null && n.room !== room) continue
    const d = Math.hypot(n.x - x, n.z - z)
    if (d < bd) { bd = d; best = n }
  }
  if (best === null) throw new Error(`nearestNode: no walk node near ${x.toFixed(1)}, ${z.toFixed(1)}`)
  return best.id
}

/**
 * The node ids from `from` to `to` (inclusive) by Dijkstra over open links. Links are two-way except 'drop', which runs a to b only.
 * Throws when `to` is unreachable without an unlock.
 */
export function route(world, from, to) {
  const adj = new Map(world.walk.nodes.map((n) => [n.id, []]))
  for (const e of world.walk.edges) {
    if (!OPEN_KINDS.has(e.kind)) continue
    adj.get(e.a).push({ to: e.b, w: e.w })
    if (e.kind !== 'drop') adj.get(e.b).push({ to: e.a, w: e.w })
  }
  const dist = new Map([[from, 0]]), prev = new Map(), done = new Set()
  for (;;) {
    let cur = null
    for (const [id, d] of dist) if (!done.has(id) && (cur === null || d < dist.get(cur) || (d === dist.get(cur) && id < cur))) cur = id
    if (cur === null) throw new Error(`route: ${to} is not reachable from ${from} without an unlock`)
    if (cur === to) break
    done.add(cur)
    for (const { to: nx, w } of adj.get(cur)) {
      const nd = dist.get(cur) + w
      if (!dist.has(nx) || nd < dist.get(nx)) { dist.set(nx, nd); prev.set(nx, cur) }
    }
  }
  const out = [to]
  while (out[0] !== from) out.unshift(prev.get(out[0]))
  return out
}
