// When a tree is a mesh, its own card, part of a clump's card or not drawn at all, with nothing drawn here, so node can test it. Trees (trees.js) draws what this decides. Design: design/pocket/flora/ragged-trees.md "What the game draws".

/** Metres at which a 6 m wide crown swaps to its card; a wider one swaps farther out, by the square root. */
export const SWAP_M = 24
const SWAP_CROWN_M = 6
/** Coming back, a swap waits until this share of its distance, so a head at the line does not flicker it. */
export const BACK = 0.9
/** Metres from a tight group's nearest tree past which it is one clump card: none stands within 100 m, coming or going. A looser group's distance grows with its reach. */
export const CLUMP_M = 101 / BACK
/** The trees in one clump, and the farthest one stands from the first in a tight group. */
export const CLUMP_COUNT = 4, CLUMP_REACH = 8
/** Past THIN_FROM metres a wood thins: at `d` metres `(THIN_FROM / d) ** power` of what stands there is drawn, but never under `least`, for lone trees and for clump cards. What is left grows (shared-cards.js GROW). */
export const THIN_FROM = 200, THIN = { tree: { power: 1.5, least: 0.1 }, clump: { power: 0.7, least: 0.33 } }

/** How far off something is last drawn, by `rank`, its even share from 0 to 1 of what stands: half of a wood is gone where half are to be drawn. `thin` is one of THIN. */
export const cullDistance = (rank, { power, least }) => (rank <= least ? Infinity : THIN_FROM * rank ** (-1 / power))
/** Where a tree whose crown is drawn `crown` metres wide swaps. */
export const swapDistance = (crown) => SWAP_M * Math.sqrt(crown / SWAP_CROWN_M)

/** Metres between two places, as the swaps measure them: height counts. */
export const metres = (a, b) => { const x = a.x - b.x, y = a.y - b.y, z = a.z - b.z; return Math.sqrt(x * x + y * y + z * z) }

/** Whether something `d` metres off that is `far` now should be, for a swap at `at`. */
export const isFar = (d, at, far) => d > (far ? at * BACK : at)

/** An even 0 to 1 draw from a place alone. */
export const rankAt = (x, z) => { const v = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return v - Math.floor(v) }

/** How far (m) each biome's groups reach, tight ones first. Only the thick woods clump near by. */
export const REACHES = { forest: [CLUMP_REACH, 14, 20], snow: [CLUMP_REACH, 14, 20], canyon: [14, 20], desert: [14, 20], swamp: [14, 20], coast: [14, 20], jungle: [22] }

/** The wood a planted tree clumps with, or null: a banyan and a giant stand alone. */
export const woodOf = ({ id, biome, giant }) => (REACHES[biome] && !giant && id !== 'jungle-banyan' ? biome : null)

/** Groups `trees` ({ x, z, wood }) into clumps of CLUMP_COUNT near neighbours of one wood: `[{ x, z, r, at, members }]`, `members` indices, `r` how far the outermost stands from the middle and `at` how far off its nearest tree is when it becomes a card. `reaches` maps a wood to how far its groups may reach, tight ones first. A tree of no such wood, or with too few neighbours free, is in none. */
export function groupTrees(trees, reaches) {
  const taken = new Uint8Array(trees.length)
  return Object.entries(reaches).flatMap(([wood, list]) => list.flatMap((reach) => gather(trees, wood, reach, taken)))
}

function gather(trees, wood, reach, taken) {
  const groups = [], cells = new Map(), key = (i, j) => `${i},${j}`
  trees.forEach((t, k) => {
    if (t.wood !== wood || taken[k]) return
    const c = key(Math.floor(t.x / reach), Math.floor(t.z / reach))
    cells.has(c) ? cells.get(c).push(k) : cells.set(c, [k])
  })
  trees.forEach((t, k) => {
    if (t.wood !== wood || taken[k]) return
    const i = Math.floor(t.x / reach), j = Math.floor(t.z / reach), near = []
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const o of cells.get(key(a, b)) ?? []) {
      const d = Math.hypot(trees[o].x - t.x, trees[o].z - t.z)
      if (!taken[o] && o !== k && d <= reach) near.push([d, o])
    }
    if (near.length < CLUMP_COUNT - 1) return
    const members = [k, ...near.sort((p, q) => p[0] - q[0] || p[1] - q[1]).slice(0, CLUMP_COUNT - 1).map((n) => n[1])]
    for (const m of members) taken[m] = 1
    const mean = (f) => members.reduce((s, m) => s + trees[m][f], 0) / members.length
    const x = mean('x'), z = mean('z')
    groups.push({ x, z, r: Math.max(...members.map((m) => Math.hypot(trees[m].x - x, trees[m].z - z))), at: (CLUMP_M * reach) / CLUMP_REACH, members })
  })
  return groups
}
