// Which picked tree stands at each of a v19 pack's stand-in spots (trees.bin: x, y, z, height, kind each). Three-free, and a spot's tree is settled by its place alone, so a rebake that keeps the spot keeps the tree. Design: design/pocket/27-placing-content.md "Where to look at it".
import { hash2 } from '../v16/noise.js'
import { BIOMES } from '../v19/world.js'

const PALM = 6, BOULDERS = 8 // the kinds of src/v19/plant.js past the six biomes
const SUNK = 0.3 // how far (m) plant.js lowers a stand-in into the ground
const MOSSLESS = 3 // the index of MOSS_STATES (props/ragged/moss.js) with none
const MOSSES = 4

/** The trees of `spots` that `owns(x, z)`, as Trees.plant takes them. `picks` is BIOME_TREES and `scales` TREE_SCALE. */
export function treesAt(spots, owns, picks, scales) {
  const out = []
  for (let i = 0; i < spots.length; i += 5) {
    const x = spots[i], z = spots[i + 2], kind = spots[i + 4]
    if (kind >= BOULDERS || !owns(x, z)) continue
    const biome = kind === PALM ? 'coast' : BIOMES[kind].name
    const roll = (salt) => hash2(Math.round(x * 100), Math.round(z * 100), salt) / 4294967296
    const ids = picks[biome], id = ids[Math.floor(roll(1) * ids.length)], [least, most] = scales[id]
    out.push({ id, biome, x, y: spots[i + 1] + SUNK, z, yaw: roll(2) * Math.PI * 2, scale: least + (most - least) * roll(3), moss: biome === 'desert' ? MOSSLESS : Math.floor(roll(4) * MOSSES) })
  }
  return out
}
