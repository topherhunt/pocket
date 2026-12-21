// Gate for the town shops (E5): who keeps which building, and the purse rules at the counter (design/pocket/systems/economy.md §Shops).
//
//   node scripts/check-shops.mjs     (after npm run bake:v3)

import { SEED } from '../src/v2/config.js'
import { planWorld } from '../src/v2/layers/world-plan.js'
import { BIOMES } from '../src/v3/biomes.js'
import { Health } from '../src/v2/vitals.js'
import { ROLES, SHOP_OF_ROLE, SPREAD_ROLES, TRADE_OF_ROLE, KEEPER_BODY, SIGN_OF_ROLE } from '../src/v2/shops/roles.js'
import { INN, CRAFT, ITEMS, SLOT_RELIC } from '../src/pocket/items/index.js'
import { START_COINS, TEND_FEE, createPurse, give, openShop, buy, sell, sellOffers, craftAt, craftOffers, rest, tend, slotOffer, buySlot, savePurse, loadPurse } from '../src/v2/shops/economy.js'
import { Pocket } from '../src/pocket/pocket.js'
import { loadIslandField } from './lib/island-field.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const throws = (fn) => { try { fn(); return false } catch { return true } }

// planWorld adds to its layers, so each plan loads the island afresh.
const plan = async () => {
  const { heightmap: hm, layers, field, coast, biome } = await loadIslandField(SEED)
  return planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface: (x, z) => field.heightAt(x, z), layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome }).townPlan.towns
}
const towns = await plan()
const rolesOf = (ts) => ts.map((t) => `${t.id}:${JSON.stringify(t.roles)}`).join('|')

// --- roles ---
check(towns.every((t) => 'innkeeper' in t.roles && 'trader' in t.roles), 'every town has an inn and a trading post', `${towns.length} towns`)
check(rolesOf(towns) === rolesOf(await plan()), 'the roles are the same on a second plan of the same seed')
for (const role of SPREAD_ROLES) {
  const missing = BIOMES.filter((b) => !towns.some((t) => t.biome === b.id && role in t.roles)).map((b) => b.id)
  check(missing.length === 0, `every biome has an ${role}`, missing.join(', '))
}
check(towns.every((t) => Object.entries(t.roles).every(([role, i]) => t.buildings[i].role === role && t.buildings[i].trade === TRADE_OF_ROLE[role])), 'each recorded role names a building that carries that role and trade')
check(towns.every((t) => Object.values(t.roles).every((i) => typeof t.buildings[i].sign === 'string' && t.buildings[i].sign.length > 0)), 'every role building wears a doorstep sign')
check(towns.every((t) => Object.keys(t.roles).every((role) => t.folk.some((f) => f.trade === TRADE_OF_ROLE[role] && f.body === KEEPER_BODY[role]))), 'every role has its keeper in the town folk')
check(ROLES.every((r) => SHOP_OF_ROLE[r] && KEEPER_BODY[r] && SIGN_OF_ROLE[r]), 'every role maps to a shop, a keeper body and a sign')

// --- the counter ---
const stockAt = (role, trust = 0) => openShop(role, { seed: 77, day: 3, trust, biome: 'forest' })
{
  const t = stockAt('trader')
  const e = t.stock.find((x) => x.id === 'rope')
  let p = createPurse(100)
  const r = buy(p, t, 'rope', 2)
  check(r.purse.coins === 100 - 2 * e.price && r.purse.items.rope === 2, 'buying 2 rope takes 2 asking prices and adds 2 rope', `${r.purse.coins} coin`)
  check(r.shop.stock.find((x) => x.id === 'rope').n === e.n - 2, 'a purchase leaves the keeper that much less')
  check(throws(() => buy(createPurse(1), t, 'rope', 1)), 'a purchase beyond the purse throws')
  check(throws(() => buy(p, t, 'rope', e.n + 1)), 'a purchase beyond the stock throws')
  const held = give(p, { rope: 1, 'wreck-brass': 1, potion: 1 })
  const kinds = (shop) => sellOffers(held, shop).map((o) => ITEMS[o.id].kind)
  check(kinds(t).every((k) => t.buys.includes(k)) && kinds(stockAt('alchemist')).every((k) => ['ingredient', 'potion'].includes(k)) && sellOffers(held, stockAt('alchemist')).some((o) => o.id === 'potion'), 'each shop offers to buy only the kinds it takes, and the alchemist takes a potion')
}
{
  const a = stockAt('alchemist', 50)
  const ing = a.stock.find((x) => x.id && sellOffers(give(createPurse(0), { [x.id]: 1 }), a).length)
  check(!!ing, 'the alchemist takes back an ingredient or potion it stocks')
  const p = give(createPurse(0), { [ing.id]: 3 })
  const offer = sellOffers(p, a).find((o) => o.id === ing.id)
  const r = sell(p, a, ing.id, 2)
  check(r.purse.coins === 2 * offer.price && r.purse.items[ing.id] === 1, 'selling 2 of 3 pays 2 offers and leaves 1', `${r.purse.coins} coin`)
  check(throws(() => sell(p, a, ing.id, 4)), 'selling more than held throws')
  check(throws(() => sell(p, a, 'rope', 1)), 'selling what the shop does not take throws')
}

// --- the alchemist's flare gun ---
{
  const f = CRAFT['flare-gun']
  const p = give(createPurse(40), Object.fromEntries(f.ingredients.map((i) => [i, 1])))
  check(f.fee === 15, 'the flare gun fee is 15')
  const r = craftAt(p, 'flare-gun')
  check(r.coins === 25 && f.ingredients.every((i) => !(i in r.items)) && r.items['flare-gun'] === 1, 'crafting the flare gun charges 15, eats wreck-brass, pine-pitch and nitre-crust and yields the gun', JSON.stringify(r))
  check(throws(() => craftAt(createPurse(40), 'flare-gun')), 'crafting without the ingredients throws')
  check(throws(() => craftAt(give(createPurse(14), Object.fromEntries(f.ingredients.map((i) => [i, 1]))), 'flare-gun')), 'crafting on 14 coin throws')
  check(craftOffers(p).find((o) => o.id === 'flare-gun').missing.length === 0, 'the offer list shows nothing missing when she holds all three')
}

// --- the inn, the handler, the enchanter ---
{
  const h = new Health()
  h.harm(70)
  const p = rest(createPurse(START_COINS), h)
  check(h.hp === 100 && p.coins === START_COINS - INN.room, `a night at the inn heals her to full for ${INN.room} coin`, `${h.hp} hp, ${p.coins} coin`)
  check(throws(() => rest(createPurse(INN.room - 1), h)), 'a room beyond the purse throws')
  check(tend(createPurse(10)).coins === 10 - TEND_FEE && throws(() => tend(createPurse(TEND_FEE - 1))), `the handler's tending costs ${TEND_FEE}`)
  const pocket = new Pocket()
  const start = pocket.slots
  const held = give(createPurse(100), { [SLOT_RELIC]: 1 })
  const offer = slotOffer(held, pocket)
  const q = buySlot(held, pocket)
  check(offer.relic && pocket.slots === start + 1 && q.coins === 100 - offer.fee && !(SLOT_RELIC in q.items), 'a slot takes one builder relic and its fee', `${offer.fee} coin`)
  check(!slotOffer(q, pocket).relic && slotOffer(q, pocket).fee === offer.fee + 10 && throws(() => buySlot(q, pocket)), 'the next costs ten more, and without a relic it throws')
  check(throws(() => buySlot(give(createPurse(0), { [SLOT_RELIC]: 1 }), new Pocket())), 'a slot beyond the purse throws')
  const doc = JSON.parse(JSON.stringify(savePurse(q, pocket)))
  const back = loadPurse(doc)
  check(back.purse.coins === q.coins && back.pocket.slots === start + 1, 'the purse and the Pocket slots survive a save round trip')
}

if (failures) {
  console.log(`\n${failures} failure(s)`)
  process.exit(1)
}
console.log('\nall shop checks passed')
