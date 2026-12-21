// Loot tables and people's trades, design/pocket/systems/economy.md §Where things are found.
// A table is { draws: [lo, hi], entries: [[itemId, weight, [nLo, nHi]]] }. Wrecks keep their own SALVAGE (src/v2/layers/wrecks.js); WRECK_ITEMS lists its ids.

import { rand, pickWeighted, intIn } from './rng.js'

export const WRECK_ITEMS = ['rope', 'food', 'lantern-oil', 'coin', 'empty-pocket', 'sealed-pocket', 'egg']

/** What an enchanter works into her Pocket for a slot. No table holds one: each room has one, in the first of its chests, until she takes it (src/game/play/chests.js). */
export const SLOT_RELIC = 'builder-relic'

const one = [1, 1]
export const LOOT = {
  // Labyrinth plinths by ring count: diamond only at the heart of the largest.
  'plinth-small': { draws: [1, 2], entries: [['coin', 6, [3, 8]], ['flint', 4, one], ['jade', 2, one], ['shiny-trinket', 3, one]] },
  'plinth-mid': { draws: [1, 2], entries: [['coin', 4, [5, 12]], ['jade', 4, one], ['ruby', 2, one], ['sapphire', 2, one], ['lodestone', 2, one]] },
  'plinth-large': { draws: [2, 3], entries: [['coin', 3, [10, 25]], ['ruby', 4, one], ['sapphire', 4, one], ['diamond', 2, one], ['wayward-sigil', 2, one]] },
  'cave-vein': { draws: [1, 3], entries: [['flint', 6, [1, 3]], ['bog-iron', 4, one], ['lodestone', 2, one], ['jade', 1, one], ['firestone', 1, one]] },
  'ice-seam': { draws: [1, 2], entries: [['flint', 3, one], ['rimesilver', 2, one], ['sapphire', 1, one]] },
  'swamp-mud': { draws: [1, 2], entries: [['bog-iron', 6, [1, 2]], ['flint', 2, one]] },
  'nest-hoard': { draws: [1, 3], entries: [['firestone', 4, one], ['shiny-trinket', 4, one], ['coin', 4, [2, 9]], ['ruby', 1, one]] },
  'ruin-cache': { draws: [1, 3], entries: [['coin', 6, [2, 10]], ['wayward-sigil', 2, one], ['rope', 2, one], ['lodestone', 1, one], ['shiny-trinket', 3, one], ['empty-pocket', 1, one]] },
  scree: { draws: [1, 2], entries: [['flint', 8, [1, 3]], ['coin', 1, one]] },
  // A treasure chest shows each thing it holds as a mesh (catalog.js MODEL) and has room for only so many: scripts/check-game-chests.mjs holds these to both.
  'chest-H': { draws: [2, 3], entries: [['coin', 5, [3, 10]], ['potion-lesser', 4, one], ['eyebright-wash', 1.5, one], ['sapsolve', 1.5, one], ['rope', 1, one], ['flint', 2, [1, 2]]] },
  'chest-C': { draws: [2, 3], entries: [['coin', 5, [8, 24]], ['potion', 4, one], ['rouse-tonic', 2, one], ['ward-fire', 1, one], ['ward-water', 1, one], ['ward-flora', 1, one], ['flint', 2, [1, 2]], ['jade', 1, one]] },
  'chest-S': { draws: [3, 4], entries: [['coin', 5, [15, 45]], ['potion', 4, [1, 2]], ['rouse-tonic', 2, one], ['ward-fire', 1, one], ['ward-water', 1, one], ['ward-flora', 1, one], ['lodestone', 1, one], ['firestone', 1, one], ['jade', 2, one], ['ruby', 1, one]] },
  'chest-F': { draws: [3, 4], entries: [['coin', 5, [30, 90]], ['potion-greater', 3, one], ['hearthwake-elixir', 2, one], ['ruby', 2, one], ['sapphire', 2, one], ['firestone', 1, one], ['rimesilver', 1, one], ['diamond', 1, one]] },
  'traveler-H': { draws: [1, 1], entries: [['coin', 1, [1, 4]]] },
  'traveler-C': { draws: [1, 1], entries: [['coin', 1, [3, 10]]] },
  'traveler-S': { draws: [1, 2], entries: [['coin', 3, [6, 16]], ['shiny-trinket', 1, one]] },
  'traveler-F': { draws: [1, 2], entries: [['coin', 3, [12, 30]], ['jade', 1, one]] },
  'traveler-A': { draws: [2, 3], entries: [['coin', 3, [25, 60]], ['ruby', 1, one], ['sapphire', 1, one]] },
}

/** The plinth table for a labyrinth of this many rings. */
export const plinthTable = (rings) => (rings <= 2 ? 'plinth-small' : rings <= 4 ? 'plinth-mid' : 'plinth-large')

/** What a drop yields: [{ item, n }], fixed by (seed, key, day). Takes the table id. */
export function rollLoot(tableId, seed, key, day) {
  const t = LOOT[tableId]
  if (!t) throw new Error(`rollLoot: no table ${tableId}`)
  const r = rand(seed, ...key, day, 9137)
  const got = new Map()
  const n = intIn(r(), t.draws)
  const table = t.entries.map(([id, w]) => [id, w])
  for (let i = 0; i < n; i++) {
    const id = pickWeighted(table, r())
    const range = t.entries.find((e) => e[0] === id)[2]
    got.set(id, (got.get(id) ?? 0) + intIn(r(), range))
  }
  return [...got].map(([item, n]) => ({ item, n }))
}

// What a people gives for what they like (design/pocket/peoples). `gives` is the pool; `wants` the gift.
export const TRADES = {
  leafkin: { wants: ['shiny-trinket', 'jade'], gives: [['bog-iron', 4], ['lodestone', 2], ['sleep-powder', 2], ['moonbell', 3], ['agaric-cap', 3]] },
  bonewardens: { wants: ['frostbell-posy'], gives: [['rimesilver', 1], ['glacier-lichen', 3]] },
}

/** The set of item ids any table, trade or chest can yield. */
export function lootItems() {
  const s = new Set([...WRECK_ITEMS, SLOT_RELIC])
  for (const t of Object.values(LOOT)) for (const [id] of t.entries) s.add(id)
  for (const t of Object.values(TRADES)) for (const [id] of t.gives) s.add(id)
  return s
}
