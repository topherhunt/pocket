// Which towns a road joins (DESIGN.md §35 The network), and the climb costs the roads share. Three-free.

export const LINK = {
  // Each town is paired with its `near.k` nearest within `near.r` m, and with every town no third is nearer to both.
  near: { k: 4, r: 2000 },
  // With climbs on (the island), a road step past roads.js ROAD.steep is a stair up to `stair.max` (45°, inside the walker's 50°) and a ladder past it, costing `cost` per metre climbed: above the steepest road step's ~30, so a road takes any grade it can and winds round unless that is several times longer.
  stair: { max: 1, cost: 40 },
  ladder: { cost: 80 },
}

// The pairs a road is tried between, shortest first: each town's `near.k` nearest within `near.r` m, and the relative-neighbourhood pairs (no third town nearer to both) that hold the web together.
export function neighbourPairs(towns) {
  const d = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
  const keys = new Set()
  const pairs = []
  const add = (a, b) => {
    const key = Math.min(a, b) * towns.length + Math.max(a, b)
    if (keys.has(key)) return
    keys.add(key)
    pairs.push({ a, b, len: d(towns[a], towns[b]) })
  }
  for (let a = 0; a < towns.length; a++) {
    towns.map((t, b) => [b, d(towns[a], t)]).filter(([b, ab]) => b !== a && ab < LINK.near.r).sort((p, q) => p[1] - q[1]).slice(0, LINK.near.k).forEach(([b]) => add(a, b))
    for (let b = a + 1; b < towns.length; b++) {
      const ab = d(towns[a], towns[b])
      if (!towns.some((t, c) => c !== a && c !== b && Math.max(d(towns[a], t), d(towns[b], t)) < ab)) add(a, b)
    }
  }
  return pairs.sort((p, q) => p.len - q.len)
}
