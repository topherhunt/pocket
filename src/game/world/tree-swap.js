// When a tree is a mesh, its own card or part of a clump's card, with nothing drawn here, so node can test it. Trees (trees.js) draws what this decides. Design: design/pocket/flora/ragged-trees.md "What the game draws".

/** Metres at which a 6 m wide crown swaps to its card; a wider one swaps farther out, by the square root. */
export const SWAP_M = 24
const SWAP_CROWN_M = 6
/** Coming back, a swap waits until this share of its distance, so a head at the line does not flicker it. */
export const BACK = 0.9
/** Metres from a group's nearest tree past which it is one clump card: none stands within 100 m, coming or going. */
export const CLUMP_M = 101 / BACK
/** The trees in one clump and the farthest one stands from the group's first: thinner woods do not clump. */
export const CLUMP_COUNT = 4, CLUMP_REACH = 8

/** Where a tree whose crown is drawn `crown` metres wide swaps. */
export const swapDistance = (crown) => SWAP_M * Math.sqrt(crown / SWAP_CROWN_M)

/** Whether something `d` metres off that is `far` now should be, for a swap at `at`. */
export const isFar = (d, at, far) => d > (far ? at * BACK : at)

/** Groups `trees` ({x, z, clumps}) of one wood into clumps of CLUMP_COUNT near neighbours: `[{ x, z, r, members }]`, `members` indices and `r` how far the outermost stands from the middle. A tree with `clumps` false, or with too few neighbours free, is in none. */
export function groupTrees(trees) {
  const taken = new Uint8Array(trees.length), groups = [], cells = new Map(), key = (i, j) => `${i},${j}`
  trees.forEach((t, k) => {
    if (!t.clumps) return
    const c = key(Math.floor(t.x / CLUMP_REACH), Math.floor(t.z / CLUMP_REACH))
    cells.has(c) ? cells.get(c).push(k) : cells.set(c, [k])
  })
  trees.forEach((t, k) => {
    if (!t.clumps || taken[k]) return
    const i = Math.floor(t.x / CLUMP_REACH), j = Math.floor(t.z / CLUMP_REACH), near = []
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const o of cells.get(key(a, b)) ?? []) {
      const d = Math.hypot(trees[o].x - t.x, trees[o].z - t.z)
      if (!taken[o] && o !== k && d <= CLUMP_REACH) near.push([d, o])
    }
    if (near.length < CLUMP_COUNT - 1) return
    const members = [k, ...near.sort((p, q) => p[0] - q[0] || p[1] - q[1]).slice(0, CLUMP_COUNT - 1).map((n) => n[1])]
    for (const m of members) taken[m] = 1
    const mean = (f) => members.reduce((s, m) => s + trees[m][f], 0) / members.length
    const x = mean('x'), z = mean('z')
    groups.push({ x, z, r: Math.max(...members.map((m) => Math.hypot(trees[m].x - x, trees[m].z - z))), members })
  })
  return groups
}
