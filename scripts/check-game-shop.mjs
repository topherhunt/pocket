// Every town's keepers, the brewing stand, foraging and potions out of a fight, headless over the baked package (design/pocket/systems/economy.md, brewing.md).
//
//   node scripts/check-game-shop.mjs

import { readFileSync } from 'node:fs'
import { readPackage } from './lib/world-package.mjs'
import { decodeRaster, rasterAt } from '../src/world/raster.js'
import { WorldClock } from '../src/clock.js'
import * as rule from '../src/v5/move.js'
import { PocketGame } from '../src/game/play/game.js'
import { worldGround } from '../src/game/play/adapter.js'
import { PICK_REACH_M, REGROW_HOURS, STALL_OF } from '../src/game/play/shop.js'
import { SLOT_RELIC } from '../src/pocket/items/index.js'
import { openStall, stallPress, stallView } from '../src/game/play/stall.js'
import { townOf, townOffers, townStations } from '../src/game/play/town.js'

let failed = 0
const check = (ok, what, detail = '') => { console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `   ${detail}` : ''}`); if (!ok) failed++ }
const refused = (fn, re) => { try { fn() } catch (e) { return re.test(e.message) } return false }
const bodies = JSON.parse(readFileSync(new URL('../public/creatures/roster/roster.json', import.meta.url), 'utf8')).forms
const pkg = readPackage()
const { world, cover } = pkg
const ground = worldGround(pkg)
const corrupt = decodeRaster(new Uint8Array(readFileSync(`${pkg.base}/corrupt.bin`)))
const memory = () => { let text = null; return { read: () => text, write: (s) => { text = s } } }
const newGame = (save = memory()) => new PocketGame({ world, ground, rule, clock: new WorldClock(), save, bodies, cover: (x, z) => rasterAt(cover, x, z) / 255, corrupt })
const stand = (g, x, z) => g.teleport(x, ground.surface(x, z), z)
const stationAt = (g, town, id) => { const s = townStations(g, town).find((q) => q.id === id); stand(g, s.x, s.z); return s }

const game = newGame()
const towns = world.places.towns

// ---- every town keeps every stall
let open = 0
for (const t of towns) {
  for (const role of Object.keys(STALL_OF)) {
    stationAt(game, t, STALL_OF[role])
    if (townOf(game) === t && game.trade.stall(role).stock.length > 0) open++
  }
}
check(open === towns.length * 3, `all ${towns.length} towns stock their alchemist, trading post and handler`, `${open} stalls`)
check(towns.every((t) => townStations(game, t).filter((s) => s.id === 'elder').length === (t.first ? 1 : 0)), 'only the first town has the elder')

// ---- buying and selling
const town = towns.find((t) => !t.first)
game.purse = { coins: 500, items: {} }
stand(game, town.x + town.disc.r * 3, town.z)
check(refused(() => game.apply({ type: 'shop-buy', role: 'alchemist', item: 'potion-lesser' }), /./), 'a keeper out of reach refuses her')
stationAt(game, town, 'potions')
const offer = game.trade.stall('alchemist').stock.find((e) => e.id === 'potion-lesser')
game.apply({ type: 'shop-buy', role: 'alchemist', item: 'potion-lesser', n: 2 })
check(game.purse.items['potion-lesser'] === 2 && game.purse.coins === 500 - offer.price * 2, 'buying pays the listed price and fills the purse', `${offer.price} each`)
check(game.trade.stall('alchemist').stock.find((e) => e.id === 'potion-lesser').n === offer.n - 2, 'buying draws the stall down')
const sold = game.trade.stall('alchemist').stock.find((e) => e.id === 'potion-lesser').n
game.apply({ type: 'shop-sell', role: 'alchemist', item: 'potion-lesser' })
check(game.purse.items['potion-lesser'] === 1 && game.purse.coins > 500 - offer.price * 2, 'selling takes the item and pays')

// ---- a new day restocks
game.clock.elapsed += 24
check(game.trade.stall('alchemist').stock.find((e) => e.id === 'potion-lesser')?.n >= sold, 'a new day restocks the stall')
game.clock.elapsed -= 24

// ---- the brewing stand
game.purse = { coins: 0, items: { 'antler-bud': 8, flask: 1 } }
const twig = ['antler-bud', 'antler-bud']
const potion = game.apply({ type: 'brew', mix: twig })
check(potion.ok && game.purse.items.potion === 1 && game.purse.items.flask === undefined && game.purse.items['antler-bud'] === 6, 'two antler buds and a flask brew a potion', potion.product)
check(refused(() => game.apply({ type: 'brew', mix: twig }), /flask/) && game.purse.items['antler-bud'] === 6, 'with no flask the brew is refused and the mix kept')
game.purse = { coins: 0, items: { ...game.purse.items, flask: 3 } }
stand(game, town.x + town.disc.r * 3, town.z)
check(refused(() => game.apply({ type: 'brew', mix: twig }), /./), 'the stand is at the alchemist, not anywhere')
stationAt(game, town, 'potions')
game.purse = { coins: 0, items: { 'pine-pitch': 2, flask: 1 } }
const sludge = game.apply({ type: 'brew', mix: ['pine-pitch', 'pine-pitch'] })
check(!sludge.ok && sludge.reason === 'sludge' && game.purse.items['pine-pitch'] === undefined && game.purse.items.flask === 1, 'a bad mix is eaten as sludge and the flask kept')
game.purse = { coins: 0, items: { ironroot: 2, flask: 1 } }
const held = JSON.stringify(game.purse)
const untaught = game.apply({ type: 'brew', mix: ['ironroot', 'ironroot'] })
check(!untaught.ok && untaught.reason === 'untaught' && JSON.stringify(game.purse) === held, 'an untaught mix is kept whole')

// ---- the panel at the counter
game.purse = { coins: 200, items: { 'antler-bud': 2, flask: 1 } }
const st = openStall('alchemist')
const row = (id) => stallView(game, st).options.find((o) => o.id === id)
check(row('close') !== undefined && row('tab:sell') !== undefined, 'the counter opens on Buy with Sell next and a way out')
const first = stallView(game, st).options.find((o) => o.id.startsWith('buy:'))
stallPress(game, st, first.id)
check(game.purse.coins < 200, 'pressing a Buy row buys it')
stallPress(game, st, 'tab:sell'); stallPress(game, st, 'tab:brew')
stallPress(game, st, 'add:antler-bud'); stallPress(game, st, 'add:antler-bud')
check(row('add:antler-bud').enabled === false, 'a mix cannot hold more than she carries')
stallPress(game, st, 'brew')
check(game.purse.items.potion >= 1 && /brew/i.test(stallView(game, st).lines[0]), 'the Brew tab brews and says so')
check(stallPress(game, st, 'close') === false, 'Leave leaves')

// ---- foraging
const walker = newGame()
const wilds = world.places.towns.map((t) => ({ x: t.x + t.disc.r + 30, z: t.z }))
let spot = null
for (const p of wilds) { spot = walker.trade.spots(p.x, p.z, 30).find((s) => s.items.length > 0) ?? null; if (spot !== null) break }
check(spot !== null, 'the wild round a town has spots', spot === null ? '' : `${spot.kind} at ${spot.key}`)
stand(walker, spot.x + PICK_REACH_M + 2, spot.z)
check(refused(() => walker.apply({ type: 'forage', key: spot.key }), /no unpicked/), 'a spot out of reach cannot be picked')
stand(walker, spot.x, spot.z)
const before = JSON.stringify(walker.purse)
walker.apply({ type: 'forage', key: spot.key })
check(JSON.stringify(walker.purse) !== before, 'picking a spot fills the purse')
check(refused(() => walker.apply({ type: 'forage', key: spot.key }), /no unpicked/), 'a picked spot stays picked this period')
const due = walker.trade.picked.get(spot.key.join())
check(due >= walker.clock.elapsed + REGROW_HOURS[0] && due <= walker.clock.elapsed + REGROW_HOURS[1], `it comes back ${REGROW_HOURS[0]}-${REGROW_HOURS[1]} hours on, at an hour of its own`, `${(due - walker.clock.elapsed).toFixed(0)} h`)
const hours = walker.clock.elapsed
walker.clock.elapsed = due + 1
check(walker.trade.spots(spot.x, spot.z, 1).some((s) => s.key.join() === spot.key.join()), 'and is there to pick once that hour has passed')
walker.clock.elapsed = hours
check(towns.every((t) => walker.trade.spots(t.x, t.z, t.disc.r / 2).length === 0), 'nothing grows in a town')

// ---- potions out of a fight
const c = walker.party.get(walker.party.add('Saltdromad', 20, 50))
c.hp = Math.max(1, Math.floor(c.maxHp / 4))
walker.purse = { coins: 0, items: { potion: 1 } }
const was = c.hp
walker.apply({ type: 'use-item', item: 'potion', id: c.id })
check(c.hp > was && walker.purse.items.potion === undefined, 'a potion heals a creature on the road and is spent', `${was} -> ${c.hp}`)
check(refused(() => walker.apply({ type: 'use-item', item: 'potion', id: c.id }), /no potion/), 'with none held it is refused')

// ---- any enchanter adds a slot for a builder relic and the fee
const buyer = newGame()
buyer.purse = { coins: 100000, items: { [SLOT_RELIC]: 7 } }
const a = towns[0], b = towns[1]
stationAt(buyer, a, 'enchanter')
for (let k = 0; k < 6; k++) buyer.apply({ type: 'buy-slot' })
check(buyer.party.pocket.slots === 8 && buyer.purse.items[SLOT_RELIC] === 1 && buyer.purse.coins === 100000 - 210, 'one enchanter adds six slots for six relics and 210 coin')
stationAt(buyer, b, 'enchanter')
buyer.apply({ type: 'buy-slot' })
check(buyer.party.pocket.slots === 9 && !(SLOT_RELIC in buyer.purse.items), 'and an enchanter elsewhere adds the next')
check(refused(() => buyer.apply({ type: 'buy-slot' }), /relic/), 'with no relic left no enchanter can')

// ---- save round trip
const save = memory()
const g = newGame(save)
stationAt(g, town, 'potions')
g.purse = { coins: 300, items: {} }
g.apply({ type: 'shop-buy', role: 'alchemist', item: 'potion-lesser' })
const left = g.trade.stall('alchemist').stock.find((e) => e.id === 'potion-lesser').n
g.trade.known.add('marked')
g.save()
const back = newGame(save)
check(back.purse.coins === g.purse.coins && back.trade.known.has('marked'), 'the purse and the recipes she knows survive a save')
check(back.trade.stall('alchemist', town).stock.find((e) => e.id === 'potion-lesser').n === left, 'a sold-down stall stays sold down through a save')

console.log(failed ? `\n${failed} FAILED` : '\nall ok')
process.exit(failed ? 1 : 0)
