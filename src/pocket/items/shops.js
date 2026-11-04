// Shop stock, prices and services, design/pocket/systems/economy.md §Shops.
// Buy and sell prices derive from an item's base value and the shopkeeper's trust in you (0-100); stock is seeded by (shop seed, day).

import { rand, pickWeighted, intIn } from './rng.js'
import { START_SLOTS, slotPrice, retuneFee } from '../pocket.js'
import { CRAFT } from './recipes.js'
import { ITEMS } from './catalog.js'
import { INGREDIENTS } from './ingredients.js'

export const BUY_X = [1.25, 0.9] // x value at trust 0 and 100
export const SELL_X = [0.35, 0.5]
const lerp = ([a, b], trust) => {
  if (!(trust >= 0 && trust <= 100)) throw new Error(`price: trust ${trust}`)
  return a + (b - a) * (trust / 100)
}

function valueOf(id) {
  const it = ITEMS[id]
  if (!it) throw new Error(`price: no item ${id}`)
  if (it.value === null) throw new Error(`price: ${id} is never traded`)
  return it.value
}

/** Coin a shopkeeper asks for one `id`: the value times 1.25 at trust 0 down to 0.9 at trust 100, rounded up. */
export const buyPrice = (id, trust = 0) => Math.max(1, Math.ceil(valueOf(id) * lerp(BUY_X, trust) - 1e-9))
/** Coin a shopkeeper pays for one `id`: 0.35 of value at trust 0 up to 0.5 at trust 100, rounded down, at least 1. */
export const sellPrice = (id, trust = 0) => Math.max(1, Math.floor(valueOf(id) * lerp(SELL_X, trust) + 1e-9))

export const INN = { room: 8, meal: 3 }
export const RELEARN_MOVE = { H: 10, C: 20, S: 40, F: 80, A: 150 }

// core: always stocked [id, n]; rotating: [id, weight] drawn `pick` at a time, 1-3 each. buys: item kinds the shop takes.
export const SHOPS = {
  'trading-post': {
    core: [['backpack', 3], ['rope', 6], ['food', 12], ['lantern-oil', 6], ['flint-and-steel', 4], ['flask', 12], ['pickaxe', 2]],
    rotating: [['climbing-picks', 3], ['flint', 4], ['field-alembic', 1], ['curry-comb', 2]],
    pick: 2,
    buys: ['valuable', 'gear'],
  },
  alchemist: {
    core: [['flask', 12], ['potion-lesser', 6], ['potion', 4], ['stamina-tonic', 4], ['eyebright-wash', 3], ['sapsolve', 3], ['antivenom', 3]],
    rotating: [['potion-greater', 1], ['rouse-tonic', 3], ['warming-draught', 3], ['cooling-draught', 3], ['night-sight-drops', 3], ['ironbark-tonic', 2], ['gill-draught', 2], ['calming-draught', 3], ['ward-fire', 2], ['ward-water', 2], ['ward-flora', 2], ['ward-stone', 2], ['ward-wind', 2], ['ward-frost', 2], ['ward-venom', 2], ['ward-gloom', 2], ['ward-sinew', 2]],
    pick: 4,
    ingredients: 6,
    buys: ['ingredient', 'potion'],
  },
  enchanter: {
    core: [['egg-glass', 1], ['keepers-seal', 3]],
    rotating: [['egg-cradle', 2], ['hearth-brick', 2], ['glowstone', 1], ['seeker-needle', 1]],
    pick: 2,
    buys: ['valuable', 'pocket'],
  },
  handler: {
    core: [['smoked-jerky', 6], ['salt-lick', 6], ['seed-cake', 6], ['grub-string', 6], ['honey-wafer', 6], ['smoked-smelt', 6], ['leaf-mould-cake', 6], ['mineral-grit', 6], ['potion-lesser', 4], ['potion', 3], ['trail-salve', 3]],
    rotating: [['curry-comb', 2], ['rouse-tonic', 2], ['hearth-brick', 1], ['egg-cradle', 1]],
    pick: 2,
    buys: ['creature'],
  },
  inn: {
    core: [['food', 8]],
    rotating: [],
    pick: 0,
    buys: [],
  },
}

/** Services, priced in coin. The enchanter's come from pocket.js; craft fees from recipes.js. */
export function services(shop, { enchanterSeed = 0, slotsBought = START_SLOTS } = {}) {
  if (shop === 'inn') return [{ id: 'room', fee: INN.room }, { id: 'meal', fee: INN.meal }]
  if (shop === 'handler') return Object.entries(RELEARN_MOVE).map(([tier, fee]) => ({ id: `relearn-${tier}`, fee }))
  if (shop === 'enchanter') return [{ id: 'slot', fee: slotPrice(slotsBought + 1) }, { id: 'retune', fee: retuneFee(enchanterSeed) }]
  if (shop === 'alchemist') return Object.entries(CRAFT).filter(([, c]) => c.fee > 0).map(([id, c]) => ({ id: `craft-${id}`, fee: c.fee }))
  return []
}

/** What a shop sells on `day`: [{ id, n, price }]. `biome` flavours an alchemist's wild ingredients (those of that biome). */
export function shopStock(shop, seed, day, { trust = 0, biome = null } = {}) {
  const s = SHOPS[shop]
  if (!s) throw new Error(`shopStock: no shop ${shop}`)
  const r = rand(seed, day, 6311)
  const out = new Map()
  const add = (id, n) => out.set(id, (out.get(id) ?? 0) + n)
  for (const [id, n] of s.core) add(id, n)
  const pool = s.rotating.slice()
  for (let i = 0; i < s.pick && pool.length; i++) {
    const id = pickWeighted(pool, r())
    pool.splice(pool.findIndex((e) => e[0] === id), 1)
    add(id, intIn(r(), [1, 3]))
  }
  if (s.ingredients) {
    const here = INGREDIENTS.filter((i) => i.biomes.includes(biome))
    if (here.length === 0) throw new Error(`shopStock: no ingredients for ${biome}`)
    for (let i = 0; i < s.ingredients; i++) add(here[Math.floor(r() * here.length)].id, intIn(r(), [1, 3]))
  }
  return [...out].map(([id, n]) => ({ id, n, price: buyPrice(id, trust) }))
}
