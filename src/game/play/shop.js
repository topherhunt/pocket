// Town trade and foraging as PocketGame events (design/pocket/systems/economy.md §Shops, brewing.md). Three-free.
//
// Events (`TRADE_EVENTS`): shop-buy {role, item, n}, shop-sell {role, item, n}, brew {mix} (at the alchemist's counter), use-item {item, id} (a heal or revive out of a fight), forage {key}. `game.trade` holds what these change besides the purse: the recipes she knows, each stall's stock for the day, what each enchanter has sold and the picked spots with the hour each comes back.

import { hash32 } from '../../sim/score.js'
import { ITEMS, rollLoot } from '../../pocket/items/index.js'
import { RECIPES } from '../../pocket/items/recipes.js'
import { CELL_M, periodOf, siteFor, spotsIn } from '../../pocket/items/forage.js'
import { brewAt, buy, flaskShort, openShop, receive, sell, give } from '../../v2/shops/economy.js'
import { buildingOf } from '../world/buildings.js'
import { chestsOf } from './sites.js'
import { near, townOf } from './town.js'

/** The building each keeper stands at. */
export const STALL_OF = { alchemist: 'potions', trader: 'trader', handler: 'handler' }
/** How near a spot she must stand to pick it, metres. */
export const PICK_REACH_M = 2
const SHIFT_SEED = 6311
/** Hours until a taken spot or chest is back, each on its own hashed tick so none can be farmed to a timetable. */
export const REGROW_HOURS = [48, 120]
const REGROW_SEED = 8123
// ground.coastM is metres of floor above the sea, not metres from it: floor this low is the tide line.
const SHORE_RISE_M = 1.2
const WET_NEAR_M = 4

const dayOf = (game) => Math.floor(game.clock.elapsed / 24)
const worldUse = (id, k) => {
  const { use } = ITEMS[id]
  return (use.where === 'world' || use.where === 'both') && use.on === 'creature' ? use.effects.find((e) => e.k === k) ?? null : null
}

/** The item she would give creature `c` (a Party record) now, or null: a revive when spent; else the weakest heal that covers its wound, else her strongest. */
export function remedyFor(game, c) {
  if (c.hp >= c.maxHp) return null
  const k = c.hp === 0 ? 'revive' : 'heal'
  const held = Object.keys(game.purse.items).filter((id) => worldUse(id, k) !== null).sort((a, b) => worldUse(a, k).frac - worldUse(b, k).frac || (a < b ? -1 : 1))
  return held.find((id) => worldUse(id, k).frac >= 1 - c.hp / c.maxHp) ?? held.at(-1) ?? null
}

export class Trade {
  constructor(game) {
    this.game = game
    this.known = new Set(RECIPES.filter((r) => r.learn === 'start').map((r) => r.id))
    this.stalls = new Map() // `${town id}:${role}` -> { day, shop }
    this.sold = new Map() // town id -> slots its enchanter has added
    this.picked = new Map() // spot key -> the elapsed hour it comes back
    this.chests = chestsOf(game.world)
  }

  /** What keeper `role` of `town` sells today; stock restocks at each new day and stays sold down until then. */
  stall(role, town = townOf(this.game)) {
    const { game } = this
    const key = `${town.id}:${role}`, day = dayOf(game), had = this.stalls.get(key)
    if (had !== undefined && had.day === day) return had.shop
    const at = buildingOf(town, STALL_OF[role])
    const shop = openShop(role, { seed: hash32(at.seed, SHIFT_SEED), day, biome: game.world.graph.rooms[town.room].biome })
    this.stalls.set(key, { day, shop })
    return shop
  }

  #site(x, z, u) {
    const { ground, world } = this.game
    const room = ground.roomAt(x, z)
    if (room === null || ground.standable(room)(x, z) === null || ground.waterLevel(x, z) !== null) return null
    if (world.places.towns.some((t) => Math.hypot(t.x - x, t.z - z) < t.disc.r)) return null
    const wet = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => ground.waterLevel(x + a * WET_NEAR_M, z + b * WET_NEAR_M) !== null)
    return siteFor({ biome: world.graph.rooms[room].biome, coastM: ground.coastM(x, z) < SHORE_RISE_M ? 0 : Infinity, wet, ruin: false }, u)
  }

  #fresh() {
    const now = this.game.clock.elapsed
    for (const [key, back] of this.picked) if (back <= now) this.picked.delete(key)
    return this.picked
  }

  /** Spot `spot` is taken: it comes back REGROW_HOURS later, by its own hash. */
  take(spot) {
    const { game } = this, now = game.clock.elapsed
    const [lo, hi] = REGROW_HOURS
    this.picked.set(spot.key.join(), now + lo + hash32(game.world.seed, ...spot.key, Math.floor(now), REGROW_SEED) % (hi - lo + 1))
  }

  /** The unpicked spots within `m` of (x, z), nearest first: [{ x, z, key, kind, items }]. */
  spots(x, z, m) {
    const { game } = this
    const taken = this.#fresh(), day = dayOf(game), out = []
    for (let cx = Math.floor((x - m) / CELL_M); cx <= Math.floor((x + m) / CELL_M); cx++) {
      for (let cz = Math.floor((z - m) / CELL_M); cz <= Math.floor((z + m) / CELL_M); cz++) {
        for (const s of spotsIn(game.world.seed, cx, cz, day, (a, b, u) => this.#site(a, b, u))) {
          if (Math.hypot(s.x - x, s.z - z) <= m && !taken.has(s.key.join())) out.push(s)
        }
      }
    }
    for (const c of this.chests) {
      if (Math.hypot(c.x - x, c.z - z) <= m && !taken.has(c.key.join())) out.push({ ...c, kind: 'chest', items: rollLoot(c.table, game.world.seed, c.key, periodOf(day)) })
    }
    return out.sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))
  }

  save() {
    return { known: [...this.known], stalls: [...this.stalls], sold: [...this.sold], picked: [...this.picked] }
  }

  restore(doc) {
    this.known = new Set(doc.known)
    this.stalls = new Map(doc.stalls)
    this.sold = new Map(doc.sold)
    this.picked = new Map(doc.picked)
  }
}

function keeper(game, role) {
  if (game.fight.on) throw new Error('shop: no trading mid-fight')
  if (!(role in STALL_OF)) throw new Error(`shop: no keeper ${role}`)
  near(game, STALL_OF[role])
  return game.trade.stall(role)
}

const restock = (game, role, shop) => { game.trade.stalls.get(`${townOf(game).id}:${role}`).shop = shop }

export const TRADE_EVENTS = {
  'shop-buy'(game, { role, item, n = 1 }) {
    const done = buy(game.purse, keeper(game, role), item, n)
    game.purse = done.purse
    restock(game, role, done.shop)
  },

  'shop-sell'(game, { role, item, n = 1 }) {
    const done = sell(game.purse, keeper(game, role), item, n)
    game.purse = done.purse
    restock(game, role, done.shop)
  },

  // The stand at the alchemist's counter, free to use: `result` is brew()'s answer, and an untaught mix stays in her purse.
  brew(game, { mix }) {
    keeper(game, 'alchemist')
    const { trade } = game
    if (flaskShort(game.purse, mix, trade.known)) throw new Error('shop: that brew needs a flask, she holds none')
    const done = brewAt(game.purse, mix, trade.known)
    game.purse = done.purse
    trade.known = done.known
    return done.result
  },

  'use-item'(game, { item, id }) {
    if (game.fight.on) throw new Error('shop: in a fight an item is the Item menu\'s')
    if ((game.purse.items[item] ?? 0) < 1) throw new Error(`shop: no ${item} held`)
    const effect = worldUse(item, 'heal') ?? worldUse(item, 'revive')
    if (effect === null) throw new Error(`shop: ${item} does nothing for a creature here`)
    if (!game.party.use(id, effect)) throw new Error(`shop: ${item} has nothing to do for ${id}`)
    game.purse = give(game.purse, { [item]: -1 })
  },

  forage(game, { key }) {
    if (game.fight.on) throw new Error('forage: no picking mid-fight')
    const { x, z } = game.player
    const spot = game.trade.spots(x, z, PICK_REACH_M).find((s) => s.key.join() === key.join())
    if (spot === undefined) throw new Error(`forage: no unpicked spot ${key} within ${PICK_REACH_M} m`)
    game.trade.take(spot)
    game.purse = receive(game.purse, spot.items)
    return spot.items
  },
}
