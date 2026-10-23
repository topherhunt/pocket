// Foraging, design/pocket/systems/brewing.md §Gathering. A site regrows every REGROW in-game days, like wreck salvage.

import { INGREDIENTS, RARITY, SITES } from './ingredients.js'
import { rand, pickWeighted, intIn } from './rng.js'

export const REGROW = 3
export const DRAWS = [1, 3]
export const BIOMES = ['snow', 'forest', 'jungle', 'swamp', 'canyon', 'desert', 'caverns', 'coast']

/** Ingredients a site of this biome and kind can hold. */
export function candidates(biome, kind) {
  if (!BIOMES.includes(biome)) throw new Error(`gather: unknown biome ${biome}`)
  if (!SITES.includes(kind)) throw new Error(`gather: unknown site kind ${kind}`)
  return INGREDIENTS.filter((i) => i.site === kind && i.biomes.includes(biome))
}

/** Site kinds that hold anything in `biome`. */
export const siteKinds = (biome) => SITES.filter((k) => candidates(biome, k).length > 0)

/**
 * What a site holds on `day`: [{ item, n }], 1-3 draws weighted by rarity, the same for every client.
 * `site` is { seed, key: [ints], biome, kind }; the key is the site's identity (its flora instance or ruin coordinates).
 */
export function gather(site, day) {
  if (!Number.isInteger(day) || day < 0) throw new Error(`gather: day ${day}`)
  const pool = candidates(site.biome, site.kind)
  if (pool.length === 0) throw new Error(`gather: a ${site.kind} in the ${site.biome} holds nothing`)
  const r = rand(site.seed, ...site.key, Math.floor(day / REGROW), 5521)
  const table = pool.map((i) => [i.id, RARITY[i.rarity].weight])
  const got = new Map()
  const n = intIn(r(), DRAWS)
  for (let i = 0; i < n; i++) {
    const id = pickWeighted(table, r())
    got.set(id, (got.get(id) ?? 0) + 1)
  }
  return [...got].map(([item, n]) => ({ item, n }))
}
