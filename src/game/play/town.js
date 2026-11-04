// The towns' services as PocketGame events (design/pocket/systems/v5-client.md §C Towns): the elder talks, the enchanter sells Pocket slots, the handler tends her creatures, the inn's beds heal and set the respawn. Every town has them all, the town meant being the nearest to her (`townOf`); keepers' stalls are shop.js. Three-free.
//
// Events (`TOWN_EVENTS`): town-talk {id}, buy-slot {}, tend {}, creature-retune {ids} (the enchanter's table: `ids` become the six for the enchanter's fee). Sleeping at the inn is the game's own `sleep` event with bed { place: <town id>, bed: <index> } (play/rest.js reads the beds from world/buildings.js). PocketGame.#run routes them; every sleep saves.
//
// The package's towns carry no people: the elder is the first town's mind in the v2 layout (host.world, a TalkWorld) -- its elder (the jarlsthane), else its healer, else its innkeeper -- standing at the plaza.

import { TEND_FEE, buySlot, createEnchanter, give, retuneOffer, slotOffer, tend } from '../../v2/shops/economy.js'
import { bedLayout, buildingOf, firstTownOf } from '../world/buildings.js'

/** How near a building's door or the elder she must stand to use it, metres. */
export const TOWN_REACH_M = 6
const ELDER_TITLES = ['elder', 'healer', 'innkeeper'] // TalkWorld TITLES: elder is the jarlsthane; every laid town has an innkeeper
/** The elder stands this far east of the plaza's middle, metres. */
const ELDER_ASIDE_M = 1.5

/** The first town's elder: `{ id, name, x, z, standIn, town }`; `standIn` is true when no jarlsthane lives there. */
export function elderOf(game) {
  const first = firstTownOf(game.world)
  const talk = game.host.world
  const entry = talk.towns.find((t) => t.town.id === first.id)
  if (entry === undefined) throw new Error(`town: the talk world has no town ${first.id}`)
  for (const [k, title] of ELDER_TITLES.entries()) {
    const mind = talk.titled(entry, title)
    if (mind !== null) return { id: mind.id, name: mind.name, x: first.x + ELDER_ASIDE_M, z: first.z, standIn: k > 0, town: entry.name }
  }
  throw new Error(`town: ${first.id} has neither a ${ELDER_TITLES.join(' nor a ')} to be its elder`)
}

/** The town nearest her. */
export function townOf(game) {
  const { x, z } = game.player
  return game.world.places.towns.reduce((b, t) => (Math.hypot(t.x - x, t.z - z) < Math.hypot(b.x - x, b.z - z) ? t : b))
}

/** Where each service of `town` stands: `[{ id, x, z }]` for the inn (between its beds), the doors' steps of the enchanter, handler, alchemist (`potions`) and trading post, and in the first town the elder. */
export function townStations(game, town = townOf(game)) {
  const at = (trade) => ({ id: trade, ...buildingOf(town, trade).door })
  const beds = bedLayout(buildingOf(town, 'inn'))
  const out = [
    { id: 'inn', x: beds.reduce((a, b) => a + b.x, 0) / beds.length, z: beds.reduce((a, b) => a + b.z, 0) / beds.length },
    at('enchanter'), at('handler'), at('potions'), at('trader'),
  ]
  if (town.first) {
    const elder = elderOf(game)
    out.unshift({ id: 'elder', x: elder.x, z: elder.z })
  }
  return out
}

/** Throws unless she stands within reach of the nearest town's service `id`. */
export function near(game, id) {
  const s = townStations(game).find((q) => q.id === id)
  if (s === undefined) throw new Error(`town: no ${id} in ${townOf(game).id}`)
  const d = Math.hypot(s.x - game.player.x, s.z - game.player.z)
  if (d > TOWN_REACH_M) throw new Error(`town: ${d.toFixed(1)} m from the ${id}, reach is ${TOWN_REACH_M}`)
}

function enchanterOf(game, town) {
  const e = createEnchanter(buildingOf(town, 'enchanter').seed)
  e.sold = game.trade.sold.get(town.id) ?? 0
  return e
}

/** What `town` offers her now: `{ slot: { fee, left }, tend: { fee }, retune: { fee }, reach: { <station id>: boolean } }`. */
export function townOffers(game, town = townOf(game)) {
  const reach = {}
  for (const s of townStations(game, town)) reach[s.id] = Math.hypot(s.x - game.player.x, s.z - game.player.z) <= TOWN_REACH_M
  return { slot: slotOffer(game.party.pocket, enchanterOf(game, town)), tend: { fee: TEND_FEE }, retune: { fee: retuneOffer(enchanterOf(game, town)) }, reach }
}

/** The inn bed nearest her, as the `bed` of a sleep event. */
export function innBed(game) {
  const town = townOf(game)
  const d = (b) => Math.hypot(b.x - game.player.x, b.z - game.player.z)
  const beds = bedLayout(buildingOf(town, 'inn'))
  return { place: town.id, bed: beds.reduce((best, b, i) => (d(b) < d(beds[best]) ? i : best), 0) }
}

export const TOWN_EVENTS = {
  'town-talk'(game, ev) {
    const elder = elderOf(game)
    if (ev.id !== elder.id) throw new Error(`town: ${ev.id} is not the elder (${elder.id})`)
    near(game, 'elder')
    const lines = game.host.lines(elder.id, game.clock.seconds, game.purse.coins)
    const text = lines.length > 0 ? lines.map((l) => l.text).join(' ') : `Welcome to ${elder.town}. Beds at the inn, Pocket slots at the enchanter, potions and a brewing stand at the alchemist's, tending for your creatures at the handler's.`
    return { name: elder.name, text, lines }
  },

  'buy-slot'(game) {
    near(game, 'enchanter')
    const town = townOf(game), enchanter = enchanterOf(game, town)
    game.purse = buySlot(game.purse, game.party.pocket, enchanter)
    game.trade.sold.set(town.id, enchanter.sold)
    game.host.questEvent('slot-bought')
    return game.party.pocket.slots
  },

  'creature-retune'(game, ev) {
    if (game.fight.on) throw new Error('town: no retuning mid-fight')
    near(game, 'enchanter')
    const fee = retuneOffer(enchanterOf(game, townOf(game)))
    if (game.purse.coins < fee) throw new Error(`town: the retune costs ${fee} coins, she has ${game.purse.coins}`)
    game.party.setSix(ev.ids)
    game.purse = give(game.purse, {}, -fee)
  },

  tend(game) {
    near(game, 'handler')
    game.purse = tend(game.purse)
    game.party.healAll()
  },
}
