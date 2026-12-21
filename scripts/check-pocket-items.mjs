// Holds src/pocket/items/ to design/pocket/systems/economy.md and brewing.md.
//
//   node scripts/check-pocket-items.mjs

import { readFileSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ITEMS, ALL, MESH, MODEL, INGREDIENTS, RECIPES, CRAFT, TRAITS, TRAIT_OF, MIX, FLASK_VALUE, REGROW, SHOPS, LOOT, TRADES, WRECK_ITEMS,
  brew, craft, teacher, gather, candidates, siteKinds, rollLoot, plinthTable, shopStock, services, buyPrice, sellPrice, INN, RELEARN_MOVE, foundWhere, applyToCreature, EFFECTS,
} from '../src/pocket/items/index.js'
import { HEAL } from '../src/pocket/combat.js'
import { WILD } from '../src/pocket/respect.js'
import { SPOTS } from '../src/pocket/eggs.js'
import { ELEMENTS } from '../src/pocket/elements.js'
import { slotPrice, retuneFee } from '../src/pocket/pocket.js'
import { SALVAGE } from '../src/v2/layers/wrecks.js'
import { buildManifests } from '../tools/concept/items-manifest.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8')

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const throws = (fn) => {
  try { fn() } catch { return true }
  return false
}

// -- the catalog is well-formed
const FIELDS = ['id', 'name', 'kind', 'value', 'slot', 'lore', 'icon', 'use']
const KINDS = ['valuable', 'gear', 'creature', 'egg', 'pocket', 'potion', 'ingredient']
const bad = ALL.filter((i) => FIELDS.some((f) => !(f in i)) || !/^[a-z][a-z-]*[a-z]$|^[a-z]+$/.test(i.id) || !KINDS.includes(i.kind) || !['small', 'large'].includes(i.slot) || !i.lore || !i.icon || !i.name)
check(bad.length === 0, 'every item has an id, name, kind, value, slot, lore, icon and use', bad.map((i) => i.id).join())
check(ALL.every((i) => i.value === null ? ['egg', 'pocket'].includes(i.kind) : Number.isInteger(i.value) && i.value >= 1), 'only eggs and Pocket items go untraded; every other item has an integer base value')
check(ALL.every((i) => !/[\u2014\u2013]/.test(JSON.stringify(i)) && !/dragon|magic|spell/i.test(i.lore + i.icon)), 'no item text has an em dash, a dragon, or magic (alchemists wield none; the bible has no dragons)')
check(ALL.every((i) => i.use.effects.every((e) => e.k in EFFECTS)), 'every item effect is in the effect vocabulary')
const lightItems = ALL.filter((i) => i.use.effects.some((e) => ['light', 'flare'].includes(e.k) || (e.k === 'tool' && ['fire', 'flare'].includes(e.name))))
check(lightItems.length >= 5 && lightItems.every((i) => i.offends?.includes('rememberers')), 'every light and fire item offends the Rememberers', lightItems.map((i) => i.id).join())
check(ALL.length >= 100, 'the catalog holds at least 100 items', `${ALL.length}`)

// -- consistency with the rules it feeds
const potion = ITEMS.potion.use.effects[0]
check(potion.k === 'heal' && Math.abs(potion.frac - HEAL * 2) < 1e-9, 'the plain potion heals HEAL*2 of max HP, as combat.js applies', `${potion.frac}`)
check(ITEMS['calming-draught'].use.effects[0].respect > WILD.gift, 'a calming draught is a bigger gift than the bare WILD.gift', `${ITEMS['calming-draught'].use.effects[0].respect} vs ${WILD.gift}`)
const treatKinds = ALL.filter((i) => i.use.effects.some((e) => e.k === 'feed')).flatMap((i) => i.use.effects.flatMap((e) => e.kinds))
check(Object.keys(SPOTS).every((k) => treatKinds.includes(k)) && treatKinds.every((k) => k in SPOTS), 'every egg kind has a liked food, and every treat names a real egg kind')
check(Object.keys(SPOTS).every((k) => ALL.some((i) => i.kind === 'creature' && i.use.effects.some((e) => e.k === 'feed' && e.kinds.length === 1 && e.kinds[0] === k))), 'every egg kind has its own treat')
const charges = Number(read('src/v2/flaregun.js').match(/export const CHARGES = (\d+)/)[1])
check(ITEMS['flare-charge-pack'].use.effects[0].charges === charges, 'a flare charge pack refills the flare gun\'s full CHARGES', `${charges}`)
check(SALVAGE.basics.every(([id]) => WRECK_ITEMS.includes(id)) && SALVAGE.precious.every(([id]) => WRECK_ITEMS.includes(id)) && WRECK_ITEMS.every((id) => id in ITEMS), 'every wreck salvage id is a catalog item, and WRECK_ITEMS lists no more')
const flora = read('src/v2/render/flora.js')
const sourced = INGREDIENTS.filter((i) => /-(\d+|proc)$/.test(i.source))
check(sourced.length >= 15 && sourced.every((i) => flora.includes(`'${i.source}'`) || flora.includes(`${i.source}:`) || flora.includes(i.source)), 'every ingredient drawn from an island plant names a flora id that exists', sourced.filter((i) => !flora.includes(i.source)).map((i) => i.id).join())
check(['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow', 'caverns', 'coast'].every((b) => INGREDIENTS.filter((i) => i.biomes.includes(b)).length >= 4), 'every biome, the caverns and the coast each offer at least four ingredients')
const fx = applyToCreature({ k: 'revive', frac: 0.5, respect: 0 }, { hp: 0, maxHp: 80, spent: true })
check(fx.hp === 40 && !fx.spent, 'a rouse tonic lifts a spent creature to half its max HP', `${fx.hp}`)
check(throws(() => applyToCreature({ k: 'heal', frac: 0.5 }, { hp: 0, maxHp: 80, spent: true })), 'a plain potion cannot heal a spent creature')
const hearth = ITEMS['hearthwake-elixir'].use.effects[0]
check(hearth.frac === 1 && hearth.respect === 5, 'a hearthwake elixir revives to full and refunds the spent Respect of 5')

// -- gathering
check(INGREDIENTS.every((i) => i.biomes.every((b) => candidates(b, i.site).includes(i))), 'every ingredient is a candidate at every site kind and biome it names')
const seen = new Set()
for (const i of INGREDIENTS) for (const b of i.biomes) {
  let got = false
  for (let s = 0; s < 400 && !got; s++) for (const g of gather({ seed: s, key: [1, 2], biome: b, kind: i.site }, 0)) if (g.item === i.id) got = true
  if (got) seen.add(`${i.id}@${b}`)
}
check(INGREDIENTS.every((i) => i.biomes.every((b) => seen.has(`${i.id}@${b}`))), 'every ingredient can actually be gathered, in every biome it names', INGREDIENTS.filter((i) => i.biomes.some((b) => !seen.has(`${i.id}@${b}`))).map((i) => i.id).join())
const site = { seed: 7, key: [10, 20], biome: 'forest', kind: 'plant' }
const j = (x) => JSON.stringify(x)
check(j(gather(site, 4)) === j(gather(site, 4)), 'gathering the same site on the same day gives the same result')
check(j(gather(site, 3)) === j(gather(site, 5)), `a site holds the same ingredients through its ${REGROW}-day window`)
let varies = false
for (let d = 0; d < 60; d += REGROW) if (j(gather(site, d)) !== j(gather(site, 0))) varies = true
check(varies, 'a site restocks differently after its window')
check(gather(site, 0).every((g) => ITEMS[g.item].kind === 'ingredient') && gather(site, 0).reduce((s, g) => s + g.n, 0) <= 3, 'a gather yields at most three ingredients, all in the catalog')
check(throws(() => gather({ seed: 1, key: [1], biome: 'desert', kind: 'water' }, 0)), 'gathering a site kind the biome lacks throws')
check(siteKinds('coast').includes('wreck') && siteKinds('caverns').includes('cave'), 'the coast has wrecks to pick and the caverns have caves')

// -- brewing: every recipe is reachable by a mix of gatherable ingredients, and nothing profits
const pool = Object.keys(TRAIT_OF)
const everything = new Set(RECIPES.map((r) => r.id))
const cheapest = new Map()
let mixes = 0, throwsCount = 0
const walk = (start, mix) => {
  if (mix.length >= MIX.min) {
    mixes++
    let r
    try { r = brew(mix, everything) } catch { throwsCount++ }
    if (r?.ok) {
      const cost = mix.reduce((s, id) => s + buyPrice(id, 100), 0) + (RECIPES.find((x) => x.id === r.recipe).vessel ? buyPrice('flask', 100) : 0)
      const c = cheapest.get(r.recipe)
      if (!c || cost < c.cost) cheapest.set(r.recipe, { cost, mix: [...mix] })
    }
  }
  if (mix.length === MIX.max) return
  for (let i = start; i < pool.length; i++) { mix.push(pool[i]); walk(i, mix); mix.pop() }
}
walk(0, [])
check(throwsCount === 0 && mixes > 100000, 'brew answers every 2-4 mix of every brewable without throwing', `${mixes} mixes`)
const BREW_OTHER = { jade: 1, ruby: 1, sapphire: 1, firestone: 1, lodestone: 1 }
check(pool.every((id) => ITEMS[id] && (ITEMS[id].kind === 'ingredient' || id in BREW_OTHER)) && pool.every((id) => foundWhere()[id].length > 0), 'every brewable is an ingredient or a valuable that can be found')
check(RECIPES.every((r) => ITEMS[r.product]), 'every recipe makes a catalog item')
check(RECIPES.every((r) => cheapest.has(r.id)), 'every recipe can be brewed from obtainable ingredients', RECIPES.filter((r) => !cheapest.has(r.id)).map((r) => r.id).join())
check(RECIPES.every((r) => r.with === null || (r.with in ITEMS && r.with in BREW_OTHER)), 'a recipe\'s catalyst is a brewable valuable')
const loops = RECIPES.filter((r) => cheapest.has(r.id) && sellPrice(r.product, 100) > cheapest.get(r.id).cost)
check(loops.length === 0, 'buying a recipe\'s cheapest ingredients and selling the brew never profits', loops.map((r) => `${r.id} sells ${sellPrice(r.product, 100)} > ${cheapest.get(r.id).cost}`).join('; '))
const craftLoops = Object.entries(CRAFT).filter(([, c]) => sellPrice(c.product, 100) > c.ingredients.reduce((s, id) => s + buyPrice(id, 100), 0) + c.fee)
check(craftLoops.length === 0, 'buying a craft\'s ingredients and fee and selling the product never profits', craftLoops.map(([id]) => id).join())
check(Object.values(CRAFT).every((c) => c.ingredients.every((id) => id in ITEMS && foundWhere()[id].length) && c.product in ITEMS), 'every craft ingredient and product exists and is obtainable')
const taught = RECIPES.filter((r) => r.learn === 'taught')
check(taught.length >= 4 && RECIPES.filter((r) => r.learn === 'experiment').length >= 10 && RECIPES.filter((r) => r.learn === 'start').length >= 2, 'recipes come three ways: known from the start, found by experiment, taught')
check(taught.every((r) => teacher(5, r.id) === teacher(5, r.id)) && new Set(taught.map((r) => teacher(5, r.id))).size >= 2 && taught.some((r) => teacher(5, r.id) !== teacher(6, r.id)), 'teachers are fixed by the world seed and differ between worlds')
const sap = cheapest.get('sapsolve').mix
const first = brew(sap, new Set())
check(first.ok && first.recipe === 'sapsolve' && first.discovered === true && brew(sap, new Set(['sapsolve'])).discovered === false, 'an experiment recipe is flagged discovered the first time only')
const gp = cheapest.get('rouse-tonic').mix
const blocked = brew(gp, new Set())
check(!blocked.ok && blocked.reason === 'untaught' && typeof blocked.hint === 'string' && brew(gp, new Set(['rouse-tonic'])).product === 'rouse-tonic', 'a taught recipe gives only a hint until someone has taught it')
const sludge = brew(['agaric-cap', 'kelp-ribbon', 'candelabra-resin', 'frostbell'])
check(!sludge.ok && sludge.reason === 'sludge' && sludge.smell.length === 2, 'a muddled mix is sludge and still smells of its top traits')
check(throws(() => brew(['moonbell'])) && throws(() => brew(['moonbell', 'moonbell', 'moonbell', 'moonbell', 'moonbell'])) && throws(() => brew(['moonbell', 'rock'])), 'a mix of one, five, or an unknown ingredient throws')
check(j(brew(sap)) === j(brew([...sap])) && j(brew(sap, everything)) === j(brew(sap, everything)), 'brewing the same mix twice gives the same result')
check(ELEMENTS.every((e) => RECIPES.some((r) => r.id === `ward-${e.toLowerCase()}`)), 'every element has a ward recipe')
check(['potion', 'rouse-tonic', 'hearthwake-elixir', 'stamina-tonic'].every((id) => ITEMS[id]), 'the healing, revive and stamina potions exist')

// -- the flare gun, whose ids the quest side references
const flare = CRAFT['flare-gun']
check(j(flare.ingredients) === j(['wreck-brass', 'pine-pitch', 'nitre-crust']) && flare.fee === 15 && flare.product === 'flare-gun', 'the flare gun is made from wreck-brass, pine-pitch and nitre-crust for 15 coin')
check(craft('flare-gun', ['nitre-crust', 'wreck-brass', 'pine-pitch']).fee === 15 && throws(() => craft('flare-gun', ['wreck-brass', 'pine-pitch', 'pine-pitch'])), 'the alchemist crafts the flare gun from the exact list in any order and refuses a wrong one')
check(flare.ingredients.every((id) => INGREDIENTS.find((i) => i.id === id).biomes.some((b) => ['forest', 'coast'].includes(b))), 'the flare gun\'s ingredients all come from the forest or the coast')
const brewing = read('design/pocket/systems/brewing.md')
check(['wreck-brass', 'pine-pitch', 'nitre-crust', 'flare-gun', 'flare-charge-pack'].every((id) => brewing.includes(id)), 'brewing.md documents the flare gun ids')
check(INGREDIENTS.every((i) => brewing.includes(`\`${i.id}\``)) && RECIPES.every((r) => brewing.includes(`\`${r.id}\``)), 'brewing.md lists every ingredient and every recipe')

// -- prices and shops
const traded = ALL.filter((i) => i.value !== null && i.id !== 'coin')
check(traded.every((i) => sellPrice(i.id, 100) < buyPrice(i.id, 100) && sellPrice(i.id, 100) <= buyPrice(i.id, 0)), 'no shop pays as much as another asks for any item', traded.filter((i) => sellPrice(i.id, 100) >= buyPrice(i.id, 100)).map((i) => i.id).join())
check(traded.every((i) => buyPrice(i.id, 0) >= buyPrice(i.id, 100) && sellPrice(i.id, 0) <= sellPrice(i.id, 100)), 'trust makes shops cheaper to buy from and pay more')
check(throws(() => buyPrice('egg')) && throws(() => sellPrice('builder-relic')) && throws(() => buyPrice('nothing')), 'an untraded or unknown item has no price')
let unpriced = []
for (const shop of Object.keys(SHOPS)) for (const day of [0, 1, 2, 7]) for (const s of shopStock(shop, 99, day, { biome: 'forest' })) if (!(Number.isInteger(s.price) && s.price >= 1) || !(s.id in ITEMS) || s.n < 1) unpriced.push(`${shop}:${s.id}`)
check(unpriced.length === 0, 'every item any shop stocks exists and has a price', unpriced.join())
const allStock = new Set(Object.values(SHOPS).flatMap((s) => [...s.core, ...s.rotating].map(([id]) => id)))
check([...allStock].every((id) => ITEMS[id].value !== null && buyPrice(id, 0) >= 1), 'every item a shop can ever stock has a price')
check(j(shopStock('alchemist', 3, 4, { biome: 'swamp' })) === j(shopStock('alchemist', 3, 4, { biome: 'swamp' })) && j(shopStock('alchemist', 3, 4, { biome: 'swamp' })) !== j(shopStock('alchemist', 3, 5, { biome: 'swamp' })), 'a shop\'s stock is fixed per day and changes from one day to the next')
check(['backpack', 'pickaxe'].every((id) => shopStock('trading-post', 1, 0).some((s) => s.id === id)), 'the trading post always sells a backpack and a pickaxe')
check(['smoked-jerky', 'salt-lick', 'seed-cake', 'grub-string', 'honey-wafer', 'smoked-smelt', 'leaf-mould-cake', 'mineral-grit'].every((id) => shopStock('handler', 1, 0).some((s) => s.id === id)), 'the creature handler always sells all eight treats')
check(shopStock('alchemist', 1, 0, { biome: 'swamp' }).some((s) => ITEMS[s.id].kind === 'ingredient' && ITEMS[s.id].biomes.includes('swamp')), 'an alchemist also sells wild ingredients of their own biome')
check(['trading-post', 'enchanter', 'handler', 'inn'].every((s) => shopStock(s, 1, 0).every((x) => ITEMS[x.id].kind !== 'ingredient')), 'only alchemists trade in wild ingredients')
check(SHOPS.alchemist.core.concat(SHOPS.alchemist.rotating).every(([id]) => ITEMS[id].kind === 'potion' || id === 'flask'), 'alchemists stock herbal and chemical brews, never gems or relics')
check(!Object.values(SHOPS).some((s) => [...s.core, ...s.rotating].some(([id]) => ITEMS[id].kind === 'valuable' && id !== 'flint')), 'no human shop sells gems or metals (design/42-valuables.md)')
const sv = services('enchanter', { enchanterSeed: 12345, slotsBought: 2 })
check(sv[0].fee === slotPrice(3) && sv[1].fee === retuneFee(12345), 'the enchanter\'s slot and retune fees come from pocket.js')
check(services('inn')[0].fee === INN.room && INN.room > INN.meal && INN.meal === ITEMS.food.value, 'an inn room costs more than a meal, and a meal costs the ship ration\'s value')
check(Object.keys(RELEARN_MOVE).join() === 'H,C,S,F,A' && RELEARN_MOVE.H < RELEARN_MOVE.C && RELEARN_MOVE.F < RELEARN_MOVE.A, 'the handler\'s relearn fees rise with the creature\'s tier')
check(services('alchemist').some((s) => s.id === 'craft-flare-gun' && s.fee === 15), 'the alchemist lists the flare gun craft at 15 coin')
check(shopStock('trading-post', 4, 0).concat(shopStock('alchemist', 4, 0, { biome: 'forest' })).every((s) => ITEMS[s.id].value * 1.25 > s.price - 1), 'a stocked item costs at most its value at the worst trust, rounded up')

// -- loot and trades
check(Object.keys(LOOT).every((t) => LOOT[t].entries.every(([id, w, [lo, hi]]) => id in ITEMS && w > 0 && lo >= 1 && hi >= lo)), 'every loot table entry is a catalog item with a weight and a count')
check(j(rollLoot('ruin-cache', 3, [1, 2], 5)) === j(rollLoot('ruin-cache', 3, [1, 2], 5)), 'a loot roll is fixed by seed, key and day')
const diamonds = (t) => { let n = 0; for (let s = 0; s < 300; s++) for (const g of rollLoot(t, s, [1], 0)) if (g.item === 'diamond') n++; return n }
check(diamonds('plinth-small') === 0 && diamonds('plinth-mid') === 0 && diamonds('plinth-large') > 0, 'diamonds come only from the largest labyrinth plinths')
check(plinthTable(1) === 'plinth-small' && plinthTable(3) === 'plinth-mid' && plinthTable(6) === 'plinth-large', 'a labyrinth\'s ring count picks its plinth table')
check(Object.values(TRADES).every((t) => t.wants.every((id) => id in ITEMS) && t.gives.every(([id]) => id in ITEMS)) && TRADES.leafkin.wants.includes('jade') && TRADES.leafkin.gives.some(([id]) => id === 'bog-iron') && TRADES.leafkin.gives.some(([id]) => id === 'lodestone'), 'Leafkin take jade and shinies and give bog iron and lodestone')
const found = foundWhere()
check(ALL.every((i) => found[i.id].length > 0), 'every item is found somewhere: a shop, loot, wreck, trade, craft, brew or gather', ALL.filter((i) => !found[i.id].length).map((i) => i.id).join())
check(['jade', 'ruby', 'sapphire', 'diamond', 'lodestone', 'firestone', 'rimesilver', 'bog-iron', 'flint'].every((id) => found[id].length > 0) && !found.diamond.some((f) => f.startsWith('shop:')), 'every gem and metal is found, and none of them is sold')

// -- the art manifests
const { icons, mesh } = buildManifests()
const onDisk = (f) => (existsSync(resolve(ROOT, f)) ? JSON.parse(read(f)) : null)
check(j(onDisk('tools/concept/items.json')) === j(icons) && icons.images.length === ALL.length, 'tools/concept/items.json is the builder\'s output, one icon per item', `${icons.images.length}`)
check(j(onDisk('tools/concept/items-mesh.json')) === j(mesh) && mesh.images.length === Object.keys(MESH).length, 'tools/concept/items-mesh.json is the builder\'s output', `${mesh.images.length}`)
check(Object.keys(MESH).every((id) => id in ITEMS || Object.values(MODEL).some((m) => m.mesh === id)), 'every mesh source is a catalog item or a mesh that items share')
check(Object.values(MESH).every(({ prompt: p }) => !/smoke|spray|steam|mist|fog|flame|fire burns|liquid pour/i.test(p)), 'no mesh prompt asks for smoke, spray or other non-solid effects')
check(existsSync(resolve(ROOT, 'design/pocket/systems/economy.md')), 'economy.md exists')

console.log(`\n${failures === 0 ? 'all item checks pass' : `${failures} FAILED`}`)
process.exit(failures === 0 ? 0 : 1)
