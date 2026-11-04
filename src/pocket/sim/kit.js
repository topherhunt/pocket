// What the journey sim does with items on the real rules (src/pocket/items, src/v2/shops/economy.js): forage a ground, brew at the alchemist's bench, sell the spare, stock potions. Each takes the sim's state `S` ({ purse, known }) and changes it.

import { RECIPES, brew } from '../items/recipes.js'
import { gather, siteKinds } from '../items/index.js'
import { ITEMS } from '../items/catalog.js'
import { buy, brewAt, brewables, flaskShort, receive, sell, sellOffers } from '../../v2/shops/economy.js'

export const startKit = (purse) => ({ purse, flasks: 0, known: new Set(RECIPES.filter((r) => r.learn === 'start').map((r) => r.id)) })

/** Potions a player wants held, by what the sim's fights and rests use. */
export const STOCK = { 'potion-lesser': 3, potion: 2, sapsolve: 1 }
const WANT = ['potion', 'potion-lesser', 'sapsolve']
const SHORE_M = 150

/** One forage stop on `ground` on `day`: a site kind its biome holds, what it gave added to the purse. Returns [{ item, n }]. */
export function forage(S, { seed, ground, day, rand, key }) {
  const biomes = [ground.cave ? 'caverns' : ground.biome]
  if (!ground.cave && ground.coastM < SHORE_M) biomes.push('coast')
  const at = biomes[Math.floor(rand() * biomes.length)]
  const kinds = siteKinds(at)
  if (kinds.length === 0) throw new Error(`forage: nothing grows in the ${at}`)
  const found = gather({ seed, key, biome: at, kind: kinds[Math.floor(rand() * kinds.length)] }, day)
  S.purse = receive(S.purse, found)
  return found
}

// Every mix of 2-4 held ingredient ids (a held id as often as she holds it), at most `cap` of them.
export function mixes(ids, held, cap) {
  const out = []
  const walk = (from, mix) => {
    if (out.length >= cap) return
    if (mix.length >= 2) out.push([...mix])
    if (mix.length === 4) return
    for (let i = from; i < ids.length; i++) {
      if (mix.filter((m) => m === ids[i]).length >= held[ids[i]]) continue
      mix.push(ids[i])
      walk(i, mix)
      mix.pop()
    }
  }
  walk(0, [])
  return out
}

/**
 * She brews at the alchemist's bench, flasks bought off `supplier` (the trading post's shop, or null) when short: every mix of what she holds that makes a wanted potion she is below STOCK of, best first, until none does. Returns { supplier, brewed: [product] }.
 */
export function brewBench(S, supplier, { cap = 600 } = {}) {
  const brewed = []
  for (;;) {
    const held = Object.fromEntries(brewables(S.purse).map((id) => [id, S.purse.items[id]]))
    const need = (p) => (S.purse.items[p] ?? 0) < STOCK[p]
    let best = null
    for (const mix of mixes(Object.keys(held), held, cap)) {
      const r = brew(mix, S.known)
      if (!r.ok || !WANT.includes(r.product) || !need(r.product)) continue
      const rank = WANT.indexOf(r.product)
      if (best === null || rank < best.rank || (rank === best.rank && r.purity > best.purity)) best = { mix, rank, purity: r.purity }
    }
    if (best === null) return { supplier, brewed }
    if (flaskShort(S.purse, best.mix, S.known)) {
      const e = supplier?.stock.find((x) => x.id === 'flask')
      if (!e || S.purse.coins < e.price) return { supplier, brewed }
      S.flasks += e.price
      ;({ purse: S.purse, shop: supplier } = buy(S.purse, supplier, 'flask'))
    }
    const done = brewAt(S.purse, best.mix, S.known)
    S.purse = done.purse
    S.known = done.known
    brewed.push(done.result.product)
  }
}

/** Sells to `shop` everything its kinds take that she does not want: ingredients and valuables, never the potions she stocks. Returns { shop, coin }. */
export function sellSpare(S, shop, { keep = () => 0 } = {}) {
  let coin = 0
  for (const o of sellOffers(S.purse, shop)) {
    const n = o.n - keep(o.id)
    if (n <= 0 || ITEMS[o.id].kind === 'potion') continue
    const done = sell(S.purse, shop, o.id, n)
    S.purse = done.purse
    shop = done.shop
    coin += o.price * n
  }
  return { shop, coin }
}

/** Buys potions off `shop` up to STOCK while she keeps `reserve` coin. Returns { shop, bought: { id: n } }. */
export function stockUp(S, shop, reserve) {
  const bought = {}
  for (const [id, want] of Object.entries(STOCK)) {
    for (;;) {
      const e = shop.stock.find((x) => x.id === id)
      if ((S.purse.items[id] ?? 0) >= want || !e || S.purse.coins - e.price < reserve) break
      ;({ purse: S.purse, shop } = buy(S.purse, shop, id))
      bought[id] = (bought[id] ?? 0) + 1
    }
  }
  return { shop, bought }
}
