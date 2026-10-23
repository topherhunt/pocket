// The town shops' pure rules (design/pocket/systems/economy.md §Shops): her purse, what a keeper sells, buys and does for coin. Every function takes the purse and shop it works on and returns new ones, throwing when the act is not allowed, so a host that offers only what `offers` lists never hits a throw. Prices come from src/pocket/items; this file adds none but TEND.

import { ITEMS, SHOPS, CRAFT, INN, buyPrice, sellPrice, shopStock, services } from '../../pocket/items/index.js'
import { RECIPES, TRAIT_OF, brew } from '../../pocket/items/recipes.js'
import { Pocket, enchanterCap, retuneFee } from '../../pocket/pocket.js'
import { SHOP_OF_ROLE, ROLES } from './roles.js'

/** Coin she starts with. */
export const START_COINS = 20
/** Coin the creature handler asks to tend every creature she holds back to full health. */
export const TEND_FEE = 5

export const createPurse = (coins = START_COINS) => ({ coins, items: {} })

export function checkPurse(p) {
  if (!Number.isInteger(p.coins) || p.coins < 0) throw new Error(`purse: ${p.coins} coins`)
  for (const [id, n] of Object.entries(p.items)) {
    if (!(id in ITEMS)) throw new Error(`purse: no item ${id}`)
    if (!Number.isInteger(n) || n <= 0) throw new Error(`purse: ${n} of ${id}`)
  }
}

const withItems = (p, delta, coins) => {
  const items = { ...p.items }
  for (const [id, n] of Object.entries(delta)) {
    items[id] = (items[id] ?? 0) + n
    if (items[id] < 0) throw new Error(`purse: ${-n} ${id} spent, ${(p.items[id] ?? 0)} held`)
    if (items[id] === 0) delete items[id]
  }
  if (p.coins + coins < 0) throw new Error(`purse: ${-coins} coin spent, ${p.coins} held`)
  return { ...p, coins: p.coins + coins, items }
}

/** `{ items }` added to the purse, as a loot find or a quest reward. */
export const give = (p, items, coins = 0) => withItems(p, items, coins)

/** Found `[{ item, n }]` (a gather or a loot roll) added to the purse; a `coin` item becomes purse coin. */
export function receive(p, found) {
  const delta = {}
  let coins = 0
  for (const { item, n } of found) {
    if (item === 'coin') coins += n
    else delta[item] = (delta[item] ?? 0) + n
  }
  return withItems(p, delta, coins)
}

/** The shop `role` keeps on `day`: its stock rolled from `seed` (a pure function of town, building and day), `trust` 0-100 and the town's `biome`. */
export function openShop(role, { seed, day, trust = 0, biome }) {
  if (!ROLES.includes(role)) throw new Error(`openShop: no role ${role}`)
  const shop = SHOP_OF_ROLE[role]
  return { role, shop, trust, stock: shopStock(shop, seed, day, { trust, biome }), buys: SHOPS[shop].buys }
}

/** Buys `n` of `id` from the keeper at the stock's price. */
export function buy(p, s, id, n = 1) {
  const at = s.stock.findIndex((e) => e.id === id)
  if (at < 0) throw new Error(`buy: the ${s.role} has no ${id}`)
  const e = s.stock[at]
  if (!Number.isInteger(n) || n < 1 || n > e.n) throw new Error(`buy: ${n} of ${id}, ${e.n} in stock`)
  const cost = e.price * n
  if (cost > p.coins) throw new Error(`buy: ${n} ${id} costs ${cost}, ${p.coins} held`)
  const stock = s.stock.map((x, i) => (i === at ? { ...x, n: x.n - n } : x)).filter((x) => x.n > 0)
  return { purse: withItems(p, { [id]: n }, -cost), shop: { ...s, stock } }
}

/** What the keeper would pay for each thing in the purse its shop buys: [{ id, n, price }]. */
export const sellOffers = (p, s) => Object.entries(p.items).filter(([id]) => s.buys.includes(ITEMS[id].kind) && ITEMS[id].value !== null).map(([id, n]) => ({ id, n, price: sellPrice(id, s.trust) }))

/** Sells `n` of `id` to the keeper; it joins their stock at their asking price. */
export function sell(p, s, id, n = 1) {
  const offer = sellOffers(p, s).find((o) => o.id === id)
  if (!offer) throw new Error(`sell: the ${s.role} does not buy ${id} from this purse`)
  if (!Number.isInteger(n) || n < 1 || n > offer.n) throw new Error(`sell: ${n} of ${id}, ${offer.n} held`)
  const had = s.stock.find((e) => e.id === id)
  const stock = had ? s.stock.map((e) => (e.id === id ? { ...e, n: e.n + n } : e)) : [...s.stock, { id, n, price: buyPrice(id, s.trust) }]
  return { purse: withItems(p, { [id]: -n }, offer.price * n), shop: { ...s, stock } }
}

/** The alchemist's crafts she can start now: [{ id, fee, product, missing }], `missing` the ingredient ids the purse lacks (with repeats). */
export function craftOffers(p) {
  return Object.entries(CRAFT).filter(([, c]) => c.fee > 0).map(([id, c]) => {
    const held = { ...p.items }
    const missing = []
    for (const ing of c.ingredients) { if (held[ing] > 0) held[ing]--; else missing.push(ing) }
    return { id, fee: c.fee, product: c.product, ingredients: c.ingredients, missing }
  })
}

/** Has the alchemist craft `id`: the fee paid, the ingredients consumed, the product in the purse. */
export function craftAt(p, id) {
  const o = craftOffers(p).find((c) => c.id === id)
  if (!o) throw new Error(`craftAt: the alchemist makes no ${id}`)
  if (o.missing.length) throw new Error(`craftAt: ${id} lacks ${o.missing.join(', ')}`)
  if (p.coins < o.fee) throw new Error(`craftAt: ${id} costs ${o.fee}, ${p.coins} held`)
  const spent = {}
  for (const ing of o.ingredients) spent[ing] = (spent[ing] ?? 0) - 1
  return withItems(p, { ...spent, [o.product]: 1 }, -o.fee)
}

/** The ids in the purse a brew can use: ingredients and the brewable valuables. */
export const brewables = (p) => Object.keys(p.items).filter((id) => id in TRAIT_OF)

/**
 * She brews the 2-4 item ids `mix` at the bench (brewing.md): `{ purse, known, result }`, `result` brew()'s answer. A mix she was not taught the recipe for is kept whole; sludge eats the mix; a success eats the mix and a flask for a liquid, puts the product in the purse and, when it was found by experiment, adds the recipe to `known` (a new Set). Throws without the ingredients or, for a success, the flask: the host checks `flaskShort` first.
 */
export function brewAt(p, mix, known) {
  const result = brew(mix, known)
  if (!result.ok && result.reason === 'untaught') return { purse: p, known, result }
  const spent = {}
  for (const id of mix) spent[id] = (spent[id] ?? 0) - 1
  if (!result.ok) return { purse: withItems(p, spent, 0), known, result }
  if (RECIPES.find((r) => r.id === result.recipe).vessel) spent.flask = (spent.flask ?? 0) - 1
  const learned = result.discovered ? new Set([...known, result.recipe]) : known
  return { purse: withItems(p, { ...spent, [result.product]: 1 }, 0), known: learned, result }
}

/** Whether a brew of `mix` would succeed but for the flask it needs. */
export function flaskShort(p, mix, known) {
  const result = brew(mix, known)
  return result.ok && RECIPES.find((r) => r.id === result.recipe).vessel && !(p.items.flask > 0)
}

/** The innkeeper's room: pays INN.room and heals `health` in full; the host then puts her to bed to skip to the morning. */
export function rest(p, health) {
  if (p.coins < INN.room) throw new Error(`rest: a room costs ${INN.room}, ${p.coins} held`)
  if (health.dead) throw new Error('rest: the dead take no room')
  health.heal()
  return withItems(p, {}, -INN.room)
}

/** The handler's tending of her creatures: pays TEND_FEE; the host heals them through its hook. */
export function tend(p) {
  if (p.coins < TEND_FEE) throw new Error(`tend: tending costs ${TEND_FEE}, ${p.coins} held`)
  return withItems(p, {}, -TEND_FEE)
}

/** One enchanter's Pocket-slot counter, keyed by town and building: `{ sold, relics }` as Pocket.buySlot takes it. */
export const createEnchanter = (seed) => ({ seed, sold: 0, relics: 0 })

/** Pocket slot price now and whether this enchanter can still add one. */
export function slotOffer(pocket, enchanter) {
  return { fee: services('enchanter', { enchanterSeed: enchanter.seed, slotsBought: pocket.slots }).find((x) => x.id === 'slot').fee, left: enchanter.sold < enchanterCap(enchanter.relics) }
}

/** Buys the next Pocket slot from `enchanter`. */
export function buySlot(p, pocket, enchanter) {
  const { fee, left } = slotOffer(pocket, enchanter)
  if (!left) throw new Error('buySlot: this enchanter has no more slots to add')
  if (p.coins < fee) throw new Error(`buySlot: a slot costs ${fee}, ${p.coins} held`)
  const price = pocket.buySlot(enchanter)
  if (price !== fee) throw new Error(`buySlot: Pocket charged ${price}, the offer said ${fee}`)
  return withItems(p, {}, -fee)
}

/** The enchanter's retune fee (0 for the half who charge nothing). */
export const retuneOffer = (enchanter) => retuneFee(enchanter.seed)

/** The save doc of the purse and the Pocket's slots. */
export const savePurse = (p, pocket, enchanters) => ({ coins: p.coins, items: p.items, slots: pocket.slots, sold: Object.fromEntries([...enchanters].map(([k, e]) => [k, e.sold])) })

/** Restores the doc `d` of savePurse: `{ purse, pocket, sold }`. */
export function loadPurse(d) {
  const purse = { coins: d.coins, items: { ...d.items } }
  checkPurse(purse)
  const pocket = new Pocket()
  pocket.slots = d.slots
  return { purse, pocket, sold: { ...d.sold } }
}
