// The ragged trees keep the rules of design/pocket/flora/ragged-trees.md: `node scripts/check-ragged-trees.mjs`
import assert from 'node:assert/strict'
import THREE from '../src/three-instance.js'
import { RAGGED_TREES } from '../src/props/ragged/index.js'
import { MOSS_STATES, shownIndex } from '../src/props/ragged/moss.js'
import { BIOME_BUSHES, BIOME_TREES, BUSH_SCALE, CARD_GAIN, TREE_SCALE } from '../src/props/nature.js'
import { CULL_M, HIDE_M, Relief, outlook, worth } from '../src/game/world/far-cull.js'
import { CLUMPS, CLUMP_WIDTHS, SWAP_M, groupTrees, isFar, layOf, layPicture, swapDistance, BACK, metres, untilSwap } from '../src/game/world/tree-swap.js'
import { STEP_M, Wakes } from '../src/game/world/wakes.js'

const TRIANGLES = 1020, GIANT = 1500, PIECES = 60, SLIVER = 0.06, LEAF_FLOOR = 2, SKIRT = 0.75
const LEAF = 2, RIBBON = 1, WOOD = 0
let failed = 0
assert.equal(new Set(RAGGED_TREES.map((t) => t.id)).size, RAGGED_TREES.length, 'every tree has its own id')

/** The rules painted snow breaks on one mesh of `tree`: on leaves alone, with some of them bare and some white, every leaf's front its upper side. */
function painted(tree, g, sheet = true) {
  const s = g.attributes.aSnow?.array, { part } = g.userData, p = g.attributes.position.array, at = g.index.array, out = []
  if (!!s !== !!tree.snow) return [s ? 'painted snow on a tree without it' : 'no painted snow on a tree that has it']
  if (!s) return out
  if (s.some((k) => !(k >= 0 && k <= 1)) || !s.some((k) => k > 0.6) || !s.some((k) => k < 0.4)) out.push('its painted snow does not run from bare to white')
  if (!sheet) return out
  if (part.some((k, i) => k !== LEAF && s[i] > 0)) out.push('painted snow on its wood')
  for (let t = 0; t < at.length; t += 3) if (part[at[t]] === LEAF) {
    const [a, b, c] = [at[t] * 3, at[t + 1] * 3, at[t + 2] * 3]
    if ((p[b + 2] - p[a + 2]) * (p[c] - p[a]) < (p[b] - p[a]) * (p[c + 2] - p[a + 2]) - 1e-6) { out.push('a leaf whose front is its underside'); break }
  }
  return out
}

/** Whether any edge under the ground of the solid wood of `g` lacks a second face beside it, turned the same way out. */
function open(g) {
  const p = g.attributes.position, at = g.index.array, { part } = g.userData, name = (i) => [p.getX(i), p.getY(i), p.getZ(i)].map((v) => Math.round(v * 1e4)).join(), sides = new Map()
  for (let t = 0; t < at.length; t += 3) if (!part || part[at[t]] === WOOD) for (let k = 0; k < 3; k++) {
    const a = at[t + k], b = at[t + ((k + 1) % 3)], [m, n] = [name(a), name(b)]
    if (p.getY(a) >= -0.05 || p.getY(b) >= -0.05 || m === n) continue
    sides.set(m < n ? `${m} ${n}` : `${n} ${m}`, (sides.get(m < n ? `${m} ${n}` : `${n} ${m}`) ?? 0) + (m < n ? 1 : -1))
  }
  return !sides.size || [...sides.values()].some((n) => n !== 0)
}

/** The rules a built tree breaks, as sentences. */
export function faults(tree, g, again) {
  const p = g.attributes.position.array, at = g.index.array, { part } = g.userData, out = [], tris = at.length / 3, most = tree.giant ? GIANT : TRIANGLES
  if (tris > most) out.push(`${tris} triangles, most ${most}`)
  if (p.length !== again.attributes.position.array.length || p.some((x, i) => x !== again.attributes.position.array[i])) out.push('two builds differ')
  if (g.boundingBox.min.y > 0) out.push(`it floats ${g.boundingBox.min.y.toFixed(2)} m up`)
  const low = Math.min(...part.map((k, i) => (k === LEAF ? p[i * 3 + 1] : 1e9)))
  if (!tree.low && low < LEAF_FLOOR) out.push(`a leaf hangs to ${low.toFixed(2)} m, lowest ${LEAF_FLOOR}`)
  out.push(...painted(tree, g))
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
  const lowest = new Map(), used = new Set(at)
  part.forEach((k, i) => { if (k === WOOD && used.has(i)) lowest.set(find(i), Math.min(p[i * 3 + 1], lowest.get(find(i)) ?? 1e9)) })
  const feet = [...lowest.values()].filter((y) => y < 0.3), wanted = tree.feet ?? 1
  if (!tree.low && feet.length !== wanted) out.push(`${feet.length} pieces of solid wood reach the ground, not ${wanted}`)
  const short = Math.max(...feet)
  if (feet.length && short > -SKIRT) out.push(`a foot ends ${(-short).toFixed(2)} m under the ground, least ${SKIRT}`)
  if (feet.length && !tree.low && open(g)) out.push('its foot is open')
  return { out, tris, pieces }
}

for (const tree of RAGGED_TREES) {
  const { out, tris, pieces } = faults(tree, tree.build(), tree.build())
  console.log(`${out.length ? '  FAIL' : '  ok  '} ${tree.id.padEnd(20)} ${String(tris).padStart(5)} triangles, ${pieces} leaf sheets${out.length ? `: ${out.join('; ')}` : ''}`)
  failed += out.length ? 1 : 0
}
// A pine's lower tiers: the same tree, each in fewer triangles, none past the full one's outline by more than 0.3 m, which Aurora's fitted facades use at the tip.
for (const tree of RAGGED_TREES.filter((t) => t.tiers)) {
  const full = tree.build(), b = full.boundingBox, counts = [full.index.count / 3], out = []
  for (const [i, build] of tree.tiers.entries()) {
    const g = build(), c = g.boundingBox
    out.push(...painted(tree, g, i === 0))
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
// Painted snow adds nothing to the bare tree, and a leaf turned over is caught.
for (const [id, bare] of [['pine-ragged-white', 'pine-ragged'], ['pine-scots-white', 'pine-scots']]) {
  const [white, green] = [id, bare].map((k) => RAGGED_TREES.find((t) => t.id === k)), g = white.build()
  assert.equal(g.index.count, green.build().index.count, `${id} has ${bare}'s triangles`)
  const t = g.index.array.findIndex((i, k) => k % 3 === 0 && g.userData.part[i] === LEAF), at = g.index.array;[at[t], at[t + 1]] = [at[t + 1], at[t]]
  assert.ok(painted(white, g).includes('a leaf whose front is its underside'), 'the check sees a leaf turned over')
}
// The mossy claw's four states: each half is a fair share of the moss, no triangle is in both, and all hidden leaves the bare claw, triangle for triangle.
{
  const [mossy, bare] = ['dead-claw-mossy', 'dead-claw'].map((id) => RAGGED_TREES.find((t) => t.id === id).build()), half = mossy.attributes.aMoss.array, at = mossy.index.array
  assert.ok(mossy.userData.part.every((k, i) => (k === 3) === (half[i] > 0)), 'every moss vertex is in a half, and nothing else is')
  for (let t = 0; t < at.length; t += 3) assert.ok(half[at[t]] === half[at[t + 1]] && half[at[t]] === half[at[t + 2]], 'no triangle joins the halves')
  const corners = (g, index) => Array.from(index).flatMap((i) => [...g.attributes.position.array.slice(i * 3, i * 3 + 3)])
  const [full, noA, noB, none] = MOSS_STATES.map((s) => shownIndex(mossy, s.hide)), share = (full.length - noA.length) / (full.length - none.length)
  assert.equal(full.length, at.length, 'the full state shows it all')
  assert.ok(share > 0.4 && share < 0.6 && full.length - noA.length + full.length - noB.length === full.length - none.length, `the halves share the moss evenly: ${share.toFixed(2)}`)
  assert.deepEqual(corners(mossy, none), corners(bare, bare.index.array), 'with all moss hidden it is the bare claw')
  console.log(`  ok   dead-claw-mossy      states of ${[full, noA, noB, none].map((s) => s.length / 3).join(', ')} triangles`)
}
// The thorn knot's canes only climb from the ground they root in: under it are their butts, and a root from each to a point 1 m down.
{
  const g = RAGGED_TREES.find((t) => t.id === 'thorn-knot').build(), p = g.attributes.position, under = Array.from({ length: p.count }, (_, i) => i).filter((i) => p.getY(i) < 0), joined = new Set()
  g.index.array.forEach((i, k) => { if (k % 3 === 2) joined.add(i) })
  // Each ribbon is one run of joined vertices, two a point; its girth where another starts is the wider's to give.
  const ribbons = [], at = g.index.array, V = (i) => new THREE.Vector3().fromBufferAttribute(p, i), half = (i) => Math.abs(g.attributes.uvProj.getX(i))
  for (let t = 0; t < at.length; t += 3) {
    const last = ribbons.at(-1), c = [at[t], at[t + 1], at[t + 2]]
    if (last && c.some((i) => last.has(i))) c.forEach((i) => last.add(i)); else ribbons.push(new Set(c))
  }
  // A point's two vertices stand either side of it, a tip's one on it.
  const lines = ribbons.map((r) => Object.values(Object.groupBy(r, (i) => g.attributes.uvProj.getY(i))).map((pair) => ({ at: pair.reduce((sum, i) => sum.add(V(i)), new THREE.Vector3()).divideScalar(pair.length), half: half(pair[0]) })))
  let grown = 0
  lines.forEach((line, n) => {
    const from = line[0]
    if (from.at.y < 0) return
    const hosts = lines.slice(0, n).flatMap((host) => host.slice(1).map((b, i) => { const a = host[i], run = b.at.clone().sub(a.at), t = Math.min(1, Math.max(0, from.at.clone().sub(a.at).dot(run) / run.lengthSq())); return { off: a.at.clone().addScaledVector(run, t).distanceTo(from.at), half: a.half + (b.half - a.half) * t } })).filter((h) => h.off < 1e-3)
    assert.ok(hosts.length > 0, 'every thorn and fork starts on a cane')
    assert.ok(hosts.some((h) => from.half <= h.half + 1e-4), `a thorn or fork ${from.half.toFixed(3)} m in half width is no wider than its cane, ${hosts.map((h) => h.half.toFixed(3))}`)
    grown++
  })
  assert.ok(grown > 100, `thorns and forks were measured: ${grown}`)
  const roots = ribbons.filter((r) => [...r].every((i) => p.getY(i) < 0)), butts = under.filter((i) => !roots.some((r) => r.has(i)))
  assert.ok(roots.length > 0 && roots.length * 2 === butts.length && roots.every((r) => r.size === 3 && Math.min(...[...r].map((i) => p.getY(i))) < -0.95), 'every cane of the thorn knot has a root that ends in a point')
  assert.ok(butts.every((i) => !joined.has(i)), 'only the butts and roots of the thorn knot\'s canes are under the ground')
}
// The banyan's hanging roots all run as deep as its trunk, each to a point.
{
  const g = RAGGED_TREES.find((t) => t.id === 'jungle-banyan').build(), p = g.attributes.position, { part } = g.userData, at = g.index.array, foot = Math.min(...part.map((k, i) => (k === WOOD ? p.getY(i) : 1e9))), ribbons = []
  for (let t = 0; t < at.length; t += 3) if (part[at[t]] === RIBBON) {
    const last = ribbons.at(-1), c = [at[t], at[t + 1], at[t + 2]]
    if (last && c.some((i) => last.has(i))) c.forEach((i) => last.add(i)); else ribbons.push(new Set(c))
  }
  const lows = ribbons.map((r) => { const y = Math.min(...[...r].map((i) => p.getY(i))); return { y, ends: [...r].filter((i) => p.getY(i) < y + 0.01).length } }).filter((r) => r.y < 3)
  assert.ok(lows.length > 25 && lows.every((r) => Math.abs(r.y - foot) < 0.01 && r.ends === 1), `every root of the banyan ends in a point as deep as its trunk, ${foot.toFixed(2)}: ${lows.map((r) => `${r.y.toFixed(2)}/${r.ends}`).join(' ')}`)
  console.log(`  ok   jungle-banyan        ${lows.length} roots to a point at ${foot.toFixed(2)} m`)
}
// How the picks are planted and swapped (00-requirements.md "How large the trees are"; src/game/world/tree-swap.js).
{
  const picks = [...new Set(Object.values(BIOME_TREES).flat())].sort(), bushes = [...new Set(Object.values(BIOME_BUSHES).flat())], scales = { ...TREE_SCALE, ...BUSH_SCALE }, size = {}
  assert.deepEqual(Object.keys(TREE_SCALE).sort(), picks, 'every picked tree has a planting size, and nothing else does')
  assert.deepEqual(Object.keys(BUSH_SCALE), bushes, 'every bush has a planting size, and nothing else does')
  assert.ok(!picks.some((id) => bushes.includes(id)), 'no bush is planted as a tree')
  assert.deepEqual(Object.keys(CARD_GAIN).sort(), [...picks, ...bushes].sort(), 'every picked tree and bush has a card gain, and nothing else does')
  for (const { id, build } of RAGGED_TREES) if (scales[id]) {
    const g = build()
    g.computeBoundingBox()
    size[id] = scales[id].map((k) => k * g.boundingBox.max.y)
  }
  const mean = (id) => (size[id][0] + size[id][1]) / 2, pine = (mean('pine-ragged') + mean('pine-scots')) / 2, others = picks.filter((id) => size[id] && !['jungle-kapok', 'jungle-banyan'].includes(id)), usual = others.reduce((s, id) => s + mean(id), 0) / others.length
  assert.ok(mean('jungle-kapok') / usual >= 1.5 && mean('jungle-kapok') / usual <= 2.5, `the kapok is about twice the usual tree: ${(mean('jungle-kapok') / usual).toFixed(2)}`)
  assert.ok(size['thorn-knot'][1] < size['jungle-plantain'][0], 'the largest thorn knot is smaller than the smallest plantain')
  assert.ok(mean('oak-ragged') >= pine, 'oaks average at least a pine')
  assert.ok(mean('mangrove-stilt') < pine && size['mangrove-stilt'][1] > size['pine-ragged'][0] * 0.85, 'mangroves average under the pines')

  const wood = Array.from({ length: 400 }, (_, i) => { const x = (i % 20) * 7 + (i * 7) % 3, z = Math.floor(i / 20) * 7 + (i * 5) % 4; return { x, y: x * 0.2, z, r: 2.5, tall: 8, wood: i % 9 ? 'forest' : null } })
  const groups = groupTrees(wood), all = groups.flatMap((g) => g.members)
  assert.equal(new Set(all).size, all.length, 'nothing is in two clumps')
  assert.ok(groups.every((g) => g.trees.every((i) => wood[i].wood)) && new Set(groups.flatMap((g) => g.trees)).size > 320, 'nearly all of a wood gathers, and only trees that may')
  for (const g of groups) {
    const of = g.trees.map((i) => wood[i]), { most, wide } = CLUMPS[g.level]
    assert.ok(g.members.length >= 2 && g.members.length <= most && of.every((a) => of.every((b) => Math.hypot(a.x - b.x, a.z - b.z) <= wide)), 'a clump is a few near neighbours, no wider than its size allows')
    assert.ok(g.at >= CLUMP_WIDTHS * 2 * g.u && !isFar(100, g.at, true), 'nothing within 100 m, or nearer than five of its widths, is a clump')
    assert.ok(g.members.every((m) => m < wood.length || groups[m - wood.length].at <= g.at), 'a large clump gathers only once its small ones have')
  }
  assert.deepEqual(groupTrees([{ x: 0, y: 0, z: 0, r: 2, wood: 'forest' }, { x: 5, y: 9, z: 0, r: 2, wood: 'forest' }]).filter((g) => !g.level), [], 'trees on two ledges are in no small clump')
  const row = [-6, 0, 6].map((k) => ({ x: 50 + k * 0.6, y: 10 + k * 0.3, z: 20 + k * 0.8, r: 2, tall: 9 })), lay = layOf(row), shown = [{ stems: [-4, 0, 4].map((x) => ({ x, z: 0, r: 2, tall: 6 })) }]
  const { axes: { x: ax, y: up, at } } = layPicture(shown, row, lay), ends = [-6, 6].map((k) => ({ x: at.x + ax.x * k, y: at.y + ax.y * k, z: at.z + ax.z * k }))
  assert.ok(Math.abs(lay.u - 8) < 0.01 && Math.abs(Math.hypot(ends[0].x - ends[1].x, ends[0].z - ends[1].z) - 16) < 0.05, 'a clump card is as wide as its trees stand')
  assert.ok(Math.abs(Math.abs(ends[0].y - ends[1].y) - 4.8) < 0.2 && Math.abs(up - 1.5) < 1e-9, 'and climbs as their ground does, as tall as they are')
  assert.equal(swapDistance(6), SWAP_M)
  { // a flat island 20 m high with a 150 m ridge along x = 0, seen from the west
    const side = 250, half = 2000, data = Int16Array.from({ length: side * side }, (_, k) => (Math.abs(((k % side) + 0.5) * 16 - half) < 40 ? 1500 : 200)), relief = new Relief(data, half)
    const far = (x, y, head, gone = false) => { const o = { x, z: 0, top: y + 12 }; o.outlook = outlook(o, relief); return worth(o, head, Math.hypot(x - head.x, y - head.y), gone) }, low = { x: -1500, y: 21.6, z: 0 }, high = { x: -1500, y: 260, z: 0 }
    assert.ok(far(0, 150, low), 'a tree on a ridge, against the sky, is drawn however far off')
    assert.ok(!far(-200, 20, low), `a tree in front of a rise is left out past ${CULL_M} m`)
    assert.ok(!far(0, 150, high), 'and so is one on the ridge when she looks down on it')
    assert.ok(far(-900, 20, low) && far(-600, 20, low), 'a tree in plain view is drawn within that')
    assert.ok(!far(200, 20, { ...low, x: -700 }) && far(200, 20, { ...high, x: -200 }), `a tree behind a rise is left out past ${HIDE_M} m, and never nearer`)
    let between = 0
    for (const [x, top, off] of [[200, 32, 700], [0, 162, 1200]]) for (let y = 2; y < 1500; y++) {
      const o = { x, y: top, z: 0, top }, head = { x: x - off, y, z: 0 }, d = metres(o, head)
      o.outlook = outlook(o, relief)
      const drawn = worth(o, head, d, false), back = worth(o, head, d, true)
      assert.ok(drawn || !back, 'a card just left out is not at once wanted back')
      if (drawn && !back) between++
    }
    assert.ok(between > 3, `some views lie between coming and going: ${between}`)
  }
  { // 4,000 swaps over 3 km: only those she nears are looked at, yet each is always as a look at all of them every frame would have it
    const roll = (i, k) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v) }
    const things = Array.from({ length: 4000 }, (_, i) => ({ x: roll(i, 1) * 3000, y: roll(i, 2) * 60, z: roll(i, 3) * 3000, at: 20 + roll(i, 4) * 600, far: true })), wakes = new Wakes(things.length), head = { x: 100, y: 2, z: 100 }
    let asked = 0
    const ask = (i) => { const t = things[i], d = metres(t, head); asked++; t.far = isFar(d, t.at, t.far); wakes.sleep(i, untilSwap(d, t.at, t.far)) }
    const wrong = () => things.filter((t) => { const d = metres(t, head); return t.far ? d < t.at * BACK - 2 * STEP_M : d > t.at + 2 * STEP_M }).length
    const go = (frames, x, z, y = 0) => { asked = 0; let bad = 0; for (let f = 0; f < frames; f++) { head.x += x; head.z += z; head.y += y; wakes.wake(head, ask); bad += wrong() } assert.equal(bad, 0, 'nothing is late by more than a metre'); return asked / frames }
    wakes.wake(head, ask)
    things.forEach((_, i) => ask(i))
    assert.equal(wrong(), 0)
    const walk = go(3000, 0.05, 0.05), ride = go(1500, 0.15, 0.15, 0.02), back = go(1500, -0.1, 0.12), still = go(100, 0, 0), leap = go(1, 900, -400)
    assert.ok(walk < 8 && ride < 20 && back < 16, `few are looked at a frame: ${[walk, ride, back].map((n) => n.toFixed(1))} of 4000`)
    assert.ok(still === 0 && leap > 0, 'none while she stands still, and a leap wakes what it passes')
    console.log(`  ok   sleeping swaps       ${walk.toFixed(1)} of 4000 looked at a frame walking, ${ride.toFixed(1)} riding, none standing`)
  }
  assert.ok(isFar(SWAP_M * 0.95, SWAP_M, true) && !isFar(SWAP_M * 0.95, SWAP_M, false), 'a swap comes back nearer than it goes')
  console.log(`  ok   sizes and swaps      mean heights ${Object.keys(size).map((id) => `${id} ${mean(id).toFixed(1)}`).join(', ')}`)
}
process.exit(failed ? 1 : 0)
