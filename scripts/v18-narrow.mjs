// The ways too narrow to promise (design/pocket/23-terrain-v17.md, The mesh mends itself).

const STEP = 0.95 // as graph.js has it

/** Takes out of graph.ways each way whose two rooms meet level along one cell alone, unless it is what joins them: the rest of the graph, or a narrow way kept before it, has to lead from one to the other. Returns those taken. */
export function narrow({ w, h, y }, graph) {
  const { nodes, ways, built, of } = graph, wide = new Map(), id = (a, b) => Math.min(a, b) * nodes.length + Math.max(a, b)
  const meet = (k, l) => { const a = of[k], b = of[l]; if (a >= 0 && b >= 0 && a !== b && Math.abs(y[k] - y[l]) <= STEP) wide.set(id(a, b), (wide.get(id(a, b)) ?? 0) + 1) }
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k++) { if (i < w - 1) meet(k, k + 1); if (j < h - 1) meet(k, k + w) }
  const root = nodes.map((_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i }, thin = new Set(ways.filter((e) => wide.get(id(e.a, e.b)) < 2))
  for (const e of [...ways, ...built]) if (!thin.has(e) && e.a >= 0 && e.b >= 0) root[find(e.a)] = find(e.b)
  for (const e of thin) if (find(e.a) !== find(e.b)) { root[find(e.a)] = find(e.b); thin.delete(e) }
  graph.ways = ways.filter((e) => !thin.has(e))
  return [...thin]
}
