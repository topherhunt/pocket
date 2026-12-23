// The map of paths the viewer draws, thinned from a pack's walked graph (walk.json, which the gates keep whole): rooms a few steps apart are drawn as one, with the shortest way between each pair, so a hill of small rooms reads as one place and not as a second graph over the first. Three-free.
const REACH = 9 // how far (m) along the paths a room takes in the smaller ones round it
const CLIMB = 3 // and how far (m) up or down

/** walk: walk.json; owner(x, z) -> the sector a place is in. -> the shape packGraph (graph.js) takes, with no slope on the rooms. */
export function thin(walk, owner) {
  const { nodes, ways } = walk, long = (p) => { let s = 0; for (let i = 3; i < p.length; i += 3) s += Math.hypot(p[i] - p[i - 3], p[i + 2] - p[i - 1]); return s }
  const next = nodes.map(() => []), length = ways.map((w) => long(w[2]))
  ways.forEach(([a, b], i) => { if (a >= 0 && b >= 0 && a !== b) { next[a].push([b, i]); next[b].push([a, i]) } })
  const sector = nodes.map((d) => owner(d[0], d[2])), hub = nodes.map(() => -1), by = nodes.map(() => -1), far = nodes.map(() => 0)
  // The largest first, each takes the rooms in reach that none has taken; none taken passes it on.
  for (const h of nodes.map((_, i) => i).sort((a, b) => nodes[b][5] - nodes[a][5] || a - b)) if (hub[h] < 0) {
    hub[h] = h
    const open = [[0, h, -1]], seen = new Set()
    while (open.length) {
      let k = 0
      for (let i = 1; i < open.length; i++) if (open[i][0] < open[k][0]) k = i
      const [s, at, way] = open.splice(k, 1)[0]
      if (seen.has(at)) continue
      seen.add(at)
      if (at !== h) { hub[at] = h; by[at] = way; far[at] = s }
      for (const [to, i] of next[at]) if (hub[to] < 0 && sector[to] === sector[h] && !nodes[to][3] === !nodes[h][3] && Math.abs(nodes[to][1] - nodes[h][1]) < CLIMB && s + length[i] <= REACH) open.push([s + length[i], to, i])
    }
  }
  const drawn = new Set(), spur = (n) => { while (n >= 0 && by[n] >= 0 && !drawn.has(by[n])) { drawn.add(by[n]); const [a, b] = ways[by[n]]; n = a === n ? b : a } }
  const short = new Map()
  ways.forEach(([a, b], i) => {
    if (a < 0 || b < 0) { drawn.add(i); return }
    const p = hub[a], q = hub[b], key = p < q ? `${p},${q}` : `${q},${p}`, s = far[a] + length[i] + far[b]
    if (p !== q && !(short.get(key)?.[0] <= s)) short.set(key, [s, i])
  })
  for (const [, i] of short.values()) { drawn.add(i); spur(ways[i][0]); spur(ways[i][1]) }
  for (const [a, b] of [...walk.built, ...walk.drops]) { spur(a); spur(b) }
  const kept = nodes.map((_, i) => i).filter((i) => hub[i] === i), place = new Map(kept.map((n, i) => [n, i])), room = (n) => (n < 0 ? -1 : place.get(hub[n])), way = ([a, b, pts]) => ({ a: room(a), b: room(b), pts })
  return {
    nodes: kept.map((i) => ({ x: nodes[i][0], y: nodes[i][1], z: nodes[i][2], home: nodes[i][3] ? 1 : 0 })),
    ways: [...drawn].sort((a, b) => a - b).map((i) => way(ways[i])), built: walk.built.map(way), drops: walk.drops.map(way), slides: walk.slides.map((s) => ({ leg: s[3] })),
  }
}
