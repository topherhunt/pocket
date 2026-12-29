// When a tree is a mesh, its own card or part of a clump's card, and which trees gather in one, with nothing drawn here, so node can test it. Trees (trees.js) draws what this decides. Design: design/pocket/flora/ragged-trees.md "What the game draws".

/** Metres at which a 6 m wide crown swaps to its card; a wider one swaps farther out, by the square root. */
export const SWAP_M = 24
const SWAP_CROWN_M = 6
/** Coming back, a swap waits until this share of its distance, so a head at the line does not flicker it. */
export const BACK = 0.9
/** Metres from a clump's nearest tree inside which it is never one card, coming or going. */
export const CLUMP_M = 101 / BACK
/** A clump also waits until it is this many times its own width off, so its one picture is not stretched past what it can show. */
export const CLUMP_WIDTHS = 5
/** The two sizes of clump: the most things in one, how far (m) each stands from the first and how wide they may be together. The first gathers trees; the second gathers those clumps and the trees they left. */
export const CLUMPS = [{ most: 4, reach: 14, wide: 26 }, { most: 10, reach: 44, wide: 66 }]
/** What each size's pictures show: `n` trees over an ellipse `u` by `v` mean crowns, crowns included. These are the middles of the shapes v19's groups fall into. */
export const SHAPES = [[{ n: 2, u: 1.1, v: 0.56 }, { n: 3, u: 1.35, v: 0.8 }, { n: 4, u: 1.5, v: 1 }], [{ n: 5, u: 2.9, v: 1.2 }, { n: 13, u: 4.35, v: 2.8 }]]
const STRETCH = [0.65, 1.5] // how far a picture is squeezed or stretched along either side to fit its trees
const STEEP = 3 // a metre up or down parts two trees as this many along the ground do, so a group keeps to its ledge

/** Where a tree whose crown is drawn `crown` metres wide swaps. */
export const swapDistance = (crown) => SWAP_M * Math.sqrt(crown / SWAP_CROWN_M)

/** Metres between two places, as the swaps measure them: height counts. */
export const metres = (a, b) => { const x = a.x - b.x, y = a.y - b.y, z = a.z - b.z; return Math.sqrt(x * x + y * y + z * z) }

/** Whether something `d` metres off that is `far` now should be, for a swap at `at`. */
export const isFar = (d, at, far) => d > (far ? at * BACK : at)
/** Metres she must go before isFar could change its answer; under 0 if it has. */
export const untilSwap = (d, at, far) => (far ? d - at * BACK : at - d)

/** The woods whose trees gather. */
export const WOODS = ['forest', 'snow', 'canyon', 'desert', 'swamp', 'coast', 'jungle']
/** The wood a planted tree clumps with, or null: a banyan and a giant stand alone. */
export const woodOf = ({ id, biome, giant }) => (WOODS.includes(biome) && !giant && id !== 'jungle-banyan' ? biome : null)

/** How `stems` ({ x, y, z, r }, `r` the crown's radius) lie: along (ux, uz) they reach `u` either side of the middle (x, z), crowns included, and `v` across it; the ground under them stands at `y` there and climbs `gu` and `gv` a metre along and across. */
export function layOf(stems) {
  const n = stems.length, mean = (f) => stems.reduce((s, t) => s + f(t), 0) / n, mx = mean((t) => t.x), my = mean((t) => t.y), mz = mean((t) => t.z)
  const turn = 0.5 * Math.atan2(2 * mean((t) => (t.x - mx) * (t.z - mz)), mean((t) => (t.x - mx) ** 2 - (t.z - mz) ** 2)), ux = Math.cos(turn), uz = Math.sin(turn)
  const along = (t) => (t.x - mx) * ux + (t.z - mz) * uz, across = (t) => (t.z - mz) * ux - (t.x - mx) * uz
  const span = (f) => { const lo = Math.min(...stems.map((t) => f(t) - t.r)), hi = Math.max(...stems.map((t) => f(t) + t.r)); return [(lo + hi) / 2, (hi - lo) / 2] }
  // The two axes are the spread's own, so each climbs by itself; the added metre keeps a row's flat side level.
  const climb = (f) => mean((t) => f(t) * (t.y - my)) / (mean((t) => f(t) ** 2) + 1)
  const [a, u] = span(along), [b, v] = span(across), gu = climb(along), gv = climb(across)
  return { x: mx + a * ux - b * uz, y: my + a * gu + b * gv, z: mz + a * uz + b * ux, ux, uz, u, v, gu, gv }
}

/** How to lay the one of `pictures` that shows `stems` best where they stand (`lay` is their layOf). A picture is `{ stems: [{ x, z, r, tall }] }` in metres, long along x; a stem is `{ x, z, r, tall }`. Returns `{ picture, axes }`, the axes as a matrix's: x, y and z are where a metre of the picture goes and `at` its middle. */
export function layPicture(pictures, stems, lay) {
  const clamp = (k) => Math.min(STRETCH[1], Math.max(STRETCH[0], k)), mean = (list) => list.reduce((s, t) => s + t.tall, 0) / list.length
  const spots = stems.map((t) => ({ u: (t.x - lay.x) * lay.ux + (t.z - lay.z) * lay.uz, v: (t.z - lay.z) * lay.ux - (t.x - lay.x) * lay.uz }))
  let best = null
  for (const picture of pictures) {
    const [x, z] = ['x', 'z'].map((f) => { const lo = Math.min(...picture.stems.map((t) => t[f] - t.r)), hi = Math.max(...picture.stems.map((t) => t[f] + t.r)); return { mid: (lo + hi) / 2, half: (hi - lo) / 2 } })
    const su = clamp(lay.u / x.half), sv = clamp(lay.v / z.half)
    for (const turn of [1, -1]) {
      const shown = picture.stems.map((t) => ({ u: turn * su * (t.x - x.mid), v: turn * sv * (t.z - z.mid) }))
      const off = (from, to) => from.reduce((s, a) => s + Math.min(...to.map((b) => (a.u - b.u) ** 2 + (a.v - b.v) ** 2)), 0) / from.length
      const miss = off(spots, shown) + off(shown, spots) + (lay.u * Math.log(picture.stems.length / stems.length)) ** 2
      if (!best || miss < best.miss) best = { miss, picture, su: turn * su, sv: turn * sv, x: x.mid, z: z.mid }
    }
  }
  const { picture, su, sv } = best, ax = { x: lay.ux * su, y: lay.gu * su, z: lay.uz * su }, az = { x: -lay.uz * sv, y: lay.gv * sv, z: lay.ux * sv }, from = (f) => lay[f] - best.x * ax[f] - best.z * az[f]
  return { picture, axes: { x: ax, y: mean(stems) / mean(picture.stems), z: az, at: { x: from('x'), y: from('y'), z: from('z') } } }
}

/** Gathers `trees` ({ x, y, z, r, wood }) into clumps of one wood, near neighbours first: `[{ level, wood, members, trees, reach, at, ...layOf }]`, small ones before the large ones that hold them. `members` are indices of trees and, past them, of the clumps in this list, each in at most one; `trees` every tree within; `reach` how far the outermost stands from the middle and `at` how far off the nearest is when the clump becomes a card. A tree of no wood is in none. */
export function groupTrees(trees) {
  const clumps = []
  let free = trees.flatMap((t, id) => (t.wood ? [{ id, x: t.x, y: t.y, z: t.z, r: t.r, wood: t.wood, trees: [id], reach: 0, at: 0 }] : []))
  CLUMPS.forEach((size, level) => {
    const made = gather(free, size).map((of) => {
      const ids = of.flatMap((o) => o.trees), lay = layOf(ids.map((i) => trees[i]))
      return { level, wood: of[0].wood, members: of.map((o) => o.id), trees: ids, reach: Math.max(...of.map((o) => metres(o, lay) + o.reach)), at: Math.max(CLUMP_M, CLUMP_WIDTHS * 2 * lay.u, ...of.map((o) => o.at)), ...lay }
    })
    const held = new Set(made.flatMap((c) => c.members)), first = trees.length + clumps.length
    clumps.push(...made)
    free = [...free.filter((o) => !held.has(o.id)), ...made.map((c, k) => ({ ...c, id: first + k, r: Math.max(c.u, c.v) }))]
  })
  return clumps
}

/** Sets of 2 to `most` of `free` near one another; those with the fewest neighbours choose first, so an edge is not stranded. */
function gather(free, { most, reach, wide }) {
  const cells = new Map(), key = (i, j) => `${i},${j}`, cell = (v) => Math.floor(v / reach), taken = new Set()
  for (const o of free) { const c = key(cell(o.x), cell(o.z)); cells.has(c) ? cells.get(c).push(o) : cells.set(c, [o]) }
  const near = new Map(free.map((o) => {
    const out = []
    for (let a = cell(o.x) - 1; a <= cell(o.x) + 1; a++) for (let b = cell(o.z) - 1; b <= cell(o.z) + 1; b++) for (const p of cells.get(key(a, b)) ?? []) {
      const d = Math.hypot(p.x - o.x, p.z - o.z, STEEP * (p.y - o.y))
      if (p !== o && p.wood === o.wood && d <= reach) out.push([d, p])
    }
    return [o, out.sort((p, q) => p[0] - q[0] || p[1].id - q[1].id)]
  }))
  return [...free].sort((a, b) => near.get(a).length - near.get(b).length || a.id - b.id).flatMap((o) => {
    if (taken.has(o)) return []
    const of = [o]
    for (const [, p] of near.get(o)) if (of.length < most && !taken.has(p) && of.every((q) => Math.hypot(q.x - p.x, q.z - p.z) + q.r + p.r <= wide)) of.push(p)
    if (of.length < 2) return []
    for (const p of of) taken.add(p)
    return [of]
  })
}
