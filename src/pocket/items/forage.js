// The wild pickups lying about the island, design/pocket/systems/brewing.md §Gathering and economy.md §Where things are found. Pure: a cell's spots are a function of (seed, cell, day) and the world's answer to `siteAt`, so every client lays the same ones.

import { gather, candidates, REGROW } from './gather.js'
import { rollLoot } from './loot.js'
import { rand } from './rng.js'

export const CELL_M = 8
// Candidate spots a cell rolls, on average; `siteAt` refuses the ones that fall in the sea or on a town.
export const PER_CELL = 0.6

/** The regrow period of in-game `day`: a spot is the same, and stays picked, for the whole of it. */
export const periodOf = (day) => {
  if (!Number.isInteger(day) || day < 0) throw new Error(`forage: day ${day}`)
  return Math.floor(day / REGROW)
}

// Metres inland the shore ingredients lie.
export const SHORE_M = 10
// Loot tables lying about a biome's open ground (loot.js); the labyrinths' surrounds hold 'ruin-cache'.
export const CACHE_BY_BIOME = { snow: 'ice-seam', swamp: 'swamp-mud', canyon: 'scree', desert: 'scree' }
const CACHE_ODDS = 0.1
const RUIN_ODDS = 0.5
const ROCK_ODDS = 0.35

/**
 * What a candidate at a place is, for spotsIn: `place` is { biome, coastM, wet, ruin } -- the biome id, signed metres to the coast (negative at sea), whether fresh water lies close, whether a labyrinth's surround -- and `u` the candidate's roll.
 */
export function siteFor(place, u) {
  const { biome, coastM, wet, ruin } = place
  if (coastM < 0) return null
  if (coastM < SHORE_M) return { biome: 'coast', kind: 'shore' }
  if (ruin && u < RUIN_ODDS) return { table: 'ruin-cache' }
  if (CACHE_BY_BIOME[biome] !== undefined && u < CACHE_ODDS) return { table: CACHE_BY_BIOME[biome] }
  if (wet && candidates(biome, 'water').length > 0) return { biome, kind: 'water' }
  if (u < ROCK_ODDS && candidates(biome, 'rock').length > 0) return { biome, kind: 'rock' }
  return { biome, kind: 'plant' }
}

/**
 * The spots of cell (cx, cz) on `day`: [{ x, z, key, kind, items }]. `siteAt(x, z, u)` answers where a candidate stands, null to refuse it, `{ biome, kind }` for a wild ingredient site (gather.js) or `{ table }` for a loot cache (loot.js); `u` is the candidate's own roll in [0, 1) for choosing among kinds. Every candidate draws the same randoms whether or not it survives, so one refusal never reshuffles the rest.
 */
export function spotsIn(seed, cx, cz, day, siteAt) {
  const period = periodOf(day)
  const r = rand(seed, cx, cz, 7741)
  const count = Math.floor(PER_CELL + r())
  const out = []
  for (let i = 0; i < count; i++) {
    const x = (cx + r()) * CELL_M
    const z = (cz + r()) * CELL_M
    const u = r()
    const site = siteAt(x, z, u)
    if (site === null) continue
    const key = [cx, cz, i]
    if (site.table !== undefined) out.push({ x, z, key, kind: 'cache', table: site.table, items: rollLoot(site.table, seed, key, period) })
    else out.push({ x, z, key, kind: site.kind, items: gather({ seed, key, biome: site.biome, kind: site.kind }, day) })
  }
  return out
}

/** What a cave vein holds on `day`: half of them are ore (loot.js 'cave-vein'), half crystal and glowcap (the caverns' 'cave' ingredients). `key` is [node, k] in the cave of `seed`. */
export function veinOf(seed, key, day) {
  const period = periodOf(day)
  if (rand(seed, ...key, 3319)() < 0.5) return { kind: 'ore', items: rollLoot('cave-vein', seed, key, period) }
  return { kind: 'crystal', items: gather({ seed, key, biome: 'caverns', kind: 'cave' }, day) }
}

const HOARD_ODDS = 0.5

/** The hoard lying at the nest of surface spawn cell (i, j) on `day`: [{ item, n }], or null when this nest keeps none. Nests move daily (spawn.js), so a hoard is fixed per day, not per regrow period. */
export function hoardOf(seed, i, j, day) {
  if (rand(seed, i, j, day, 6203)() >= HOARD_ODDS) return null
  return rollLoot('nest-hoard', seed, [i, j], day)
}

export const CAMP_M = 96
const CAMP_ODDS = 0.3

/** The camp of the CAMP_M square (i, j), or null: `{ x, z }` for the one kettle there, fixed for the world. The caller refuses a point that is in the sea or on a town. */
export function campIn(seed, i, j) {
  const r = rand(seed, i, j, 4417)
  if (r() >= CAMP_ODDS) return null
  return { x: (i + r()) * CAMP_M, z: (j + r()) * CAMP_M }
}
