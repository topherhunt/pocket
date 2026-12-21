// Pocket items: catalog, brewing, foraging, loot and shops. Pure and seeded; design/pocket/systems/economy.md and brewing.md.

export { ITEMS, ALL, MESH, MODEL } from './catalog.js'
export { INGREDIENTS, TRAITS, RARITY } from './ingredients.js'
export { RECIPES, CRAFT, brew, craft, teacher, mixTraits, MIX, PURITY_MIN, FLASK_VALUE, TRAIT_OF } from './recipes.js'
export { gather, candidates, siteKinds, REGROW } from './gather.js'
export { LOOT, TRADES, rollLoot, plinthTable, lootItems, WRECK_ITEMS, SLOT_RELIC } from './loot.js'
export { SHOPS, buyPrice, sellPrice, shopStock, services, INN, RELEARN_MOVE } from './shops.js'
export { EFFECTS, applyToCreature } from './effects.js'

import { SHOPS } from './shops.js'
import { RECIPES, CRAFT } from './recipes.js'
import { INGREDIENTS } from './ingredients.js'
import { TRADES, LOOT, WRECK_ITEMS, SLOT_RELIC } from './loot.js'
import { ALL } from './catalog.js'

/** Where each item turns up: { id -> sorted list of 'shop:x' | 'loot:x' | 'gather' | 'brew:recipe' | 'craft:x' | 'trade:x' | 'wreck' | 'chest' }. */
export function foundWhere() {
  const m = new Map(ALL.map((i) => [i.id, new Set()]))
  const add = (id, tag) => {
    if (!m.has(id)) throw new Error(`foundWhere: ${tag} names unknown item ${id}`)
    m.get(id).add(tag)
  }
  for (const [shop, s] of Object.entries(SHOPS)) for (const [id] of [...s.core, ...s.rotating]) add(id, `shop:${shop}`)
  for (const i of INGREDIENTS) add(i.id, 'gather')
  for (const [id, t] of Object.entries(LOOT)) for (const [item] of t.entries) add(item, `loot:${id}`)
  for (const [p, t] of Object.entries(TRADES)) for (const [item] of t.gives) add(item, `trade:${p}`)
  for (const r of RECIPES) add(r.product, `brew:${r.id}`)
  for (const [id, c] of Object.entries(CRAFT)) add(c.product, `craft:${id}`)
  for (const id of WRECK_ITEMS) add(id, 'wreck')
  add(SLOT_RELIC, 'chest')
  return Object.fromEntries([...m].map(([id, s]) => [id, [...s].sort()]))
}
