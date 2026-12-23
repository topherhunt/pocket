// The ragged trees keep the rules of design/pocket/flora/ragged-trees.md: `node scripts/check-ragged-trees.mjs`
import assert from 'node:assert/strict'
import { RAGGED_TREES } from '../src/props/ragged/index.js'

const TRIANGLES = 1000, GIANT = 1500, PIECES = 60, SLIVER = 0.06, LEAF_FLOOR = 2, SKIRT = 0.75
const LEAF = 2, WOOD = 0, SNOW = 4
let failed = 0
assert.equal(new Set(RAGGED_TREES.map((t) => t.id)).size, RAGGED_TREES.length, 'every tree has its own id')

/** The rules a built tree breaks, as sentences. */
export function faults(tree, g, again) {
  const p = g.attributes.position.array, at = g.index.array, { part } = g.userData, out = [], snow = at.filter((i) => part[i] === SNOW).length / 3, tris = at.length / 3 - snow, most = tree.giant ? GIANT : TRIANGLES
  if (tris > most) out.push(`${tris} triangles, most ${most}`)
  if (p.length !== again.attributes.position.array.length || p.some((x, i) => x !== again.attributes.position.array[i])) out.push('two builds differ')
  if (g.boundingBox.min.y > 0) out.push(`it floats ${g.boundingBox.min.y.toFixed(2)} m up`)
  const low = Math.min(...part.map((k, i) => (k === LEAF ? p[i * 3 + 1] : 1e9)))
  if (!tree.low && low < LEAF_FLOOR) out.push(`a leaf hangs to ${low.toFixed(2)} m, lowest ${LEAF_FLOOR}`)
  if ((snow > 0) !== !!tree.snow) out.push(tree.snow ? 'no snow on a snow tree' : 'snow on a tree that has none')
  if (snow > tris * 0.75) out.push(`${snow} triangles of snow on ${tris}`)
  // Leaf triangles by height on their longest side, and the connected pieces they make.
  const root = part.map((_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i }
  let slivers = 0
  for (let t = 0; t < at.length; t += 3) {
    const v = [at[t], at[t + 1], at[t + 2]]
    if (v.some((i) => part[i] !== part[v[0]])) { out.push('a triangle joins two kinds of part'); break }
    root[find(v[1])] = find(v[0]); root[find(v[2])] = find(v[0])
    if (part[v[0]] !== LEAF) continue
    const q = v.map((i) => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]]), side = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), [a, b, c] = [side(q[0], q[1]), side(q[1], q[2]), side(q[2], q[0])], s = (a + b + c) / 2
    if ((2 * Math.sqrt(Math.max(0, s * (s - a) * (s - b) * (s - c)))) / Math.max(a, b, c) < SLIVER) slivers++
  }
  if (slivers) out.push(`${slivers} leaf triangles thinner than ${SLIVER * 100} cm`)
  const pieces = new Set(part.flatMap((k, i) => (k === LEAF ? [find(i)] : []))).size
  if (pieces > PIECES) out.push(`${pieces} leaf sheets, most ${PIECES}`)
  if (!part.includes(WOOD) && !tree.low) out.push('no solid trunk')
  // A root is part of its trunk's mesh, never a piece of its own, and runs on under the ground so a slope shows no end.
  const lowest = new Map()
  part.forEach((k, i) => { if (k === WOOD) lowest.set(find(i), Math.min(p[i * 3 + 1], lowest.get(find(i)) ?? 1e9)) })
  const feet = [...lowest.values()].filter((y) => y < 0.3), wanted = tree.feet ?? 1
  if (!tree.low && feet.length !== wanted) out.push(`${feet.length} pieces of solid wood reach the ground, not ${wanted}`)
  const short = Math.max(...feet)
  if (feet.length && short > -SKIRT) out.push(`a foot ends ${(-short).toFixed(2)} m under the ground, least ${SKIRT}`)
  return { out, tris, snow, pieces }
}

for (const tree of RAGGED_TREES) {
  const { out, tris, snow, pieces } = faults(tree, tree.build(), tree.build())
  console.log(`${out.length ? '  FAIL' : '  ok  '} ${tree.id.padEnd(20)} ${String(tris).padStart(5)} triangles${snow ? ` + ${snow} of snow` : ''}, ${pieces} leaf sheets${out.length ? `: ${out.join('; ')}` : ''}`)
  failed += out.length ? 1 : 0
}
// A pine's lower tiers: the same tree, each in fewer triangles, none past the full one's outline by more than 0.3 m, which Aurora's fitted facades use at the tip.
for (const tree of RAGGED_TREES.filter((t) => t.tiers)) {
  const full = tree.build(), b = full.boundingBox, counts = [full.index.count / 3], out = []
  for (const [i, build] of tree.tiers.entries()) {
    const g = build(), c = g.boundingBox
    counts.push(g.index.count / 3)
    if (counts[i + 1] >= counts[i] * 0.6) out.push(`LOD${i + 1} has ${counts[i + 1]} triangles to LOD${i}'s ${counts[i]}`)
    if (Math.abs(c.max.y - b.max.y) > 0.3 || c.min.x < b.min.x - 0.3 || c.max.x > b.max.x + 0.3) out.push(`LOD${i + 1} does not fill the outline of LOD0`)
  }
  console.log(`${out.length ? '  FAIL' : '  ok  '} ${tree.id.padEnd(20)} tiers of ${counts.join(', ')} triangles${out.length ? `: ${out.join('; ')}` : ''}`)
  failed += out.length ? 1 : 0
}
// A tree that breaks a rule is caught: the same oak, asked to pass as one built from another seed.
const oak = RAGGED_TREES.find((t) => t.id === 'oak-ragged'), other = RAGGED_TREES.find((t) => t.id === 'oak-copper')
assert.ok(faults(oak, oak.build(), other.build()).out.includes('two builds differ'), 'the check sees two builds that differ')
assert.ok(faults({ ...oak, feet: 0 }, oak.build(), oak.build()).out.some((s) => s.startsWith('1 pieces of solid wood')), 'the check counts the wood that reaches the ground')
process.exit(failed ? 1 : 0)
