// Treasure chests as PocketGame state and events (design/pocket/systems/economy.md §Treasure chests). Three-free.
//
// Events (`CHEST_EVENTS`): open-chest {key}, take-from-chest {key, slot}. What a chest holds is rolled as it opens and stays in it until she takes it, one thing at a time. An opened chest shuts and fills again at an hour of its own.
// The first chest of each room (its remotest) also holds one builder relic, there each time it is opened until she has taken it, and never again after.

import { hash32 } from '../../sim/score.js'
import { SLOT_RELIC, rollLoot } from '../../pocket/items/index.js'
import { receive } from '../../v2/shops/economy.js'
import { regrowHours } from './shop.js'
import { chestsOf } from './sites.js'

/** How near a chest she must stand to open it or take from it, metres. */
export const CHEST_REACH_M = 2

const relicOf = (chest) => chest.key[2] === 0

export class Chests {
  constructor(game) {
    this.game = game
    this.list = chestsOf(game.world)
    this.byKey = new Map(this.list.map((c) => [c.key.join(), c]))
    this.opened = new Map() // chest key -> { back: the elapsed hour it shuts and fills again, units: [{ item, n, taken }] }
    this.relics = new Set() // the rooms whose builder relic she has taken
  }

  #due() {
    const now = this.game.clock.elapsed
    for (const [key, o] of this.opened) if (o.back <= now) this.opened.delete(key)
  }

  /** The chests within `m` of (x, z), nearest first. */
  near(x, z, m) {
    const d = (c) => Math.hypot(c.x - x, c.z - z)
    return this.list.filter((c) => d(c) <= m).sort((a, b) => d(a) - d(b))
  }

  /** What lies in chest `chest` as `[{ slot, item, n }]`, or null while it is shut. */
  holds(chest) {
    this.#due()
    const open = this.opened.get(chest.key.join())
    return open === undefined ? null : open.units.map((u, slot) => ({ ...u, slot })).filter((u) => !u.taken).map(({ slot, item, n }) => ({ slot, item, n }))
  }

  /** Every thing opened chest `chest` held as it opened, taken or not, so each keeps its place: [{ item, n, taken }]. */
  units(chest) {
    return this.opened.get(chest.key.join()).units
  }

  /** The chest `key` names, where she can reach it and no fight is on. */
  reach(key) {
    const { game } = this, chest = this.byKey.get(key.join())
    if (chest === undefined) throw new Error(`chests: no chest ${key}`)
    if (game.fight.on) throw new Error('chests: not mid-fight')
    if (Math.hypot(chest.x - game.player.x, chest.z - game.player.z) > CHEST_REACH_M) throw new Error(`chests: chest ${key} is over ${CHEST_REACH_M} m away`)
    return chest
  }

  /** What `chest` would hold if opened now. Coins lie as one pile; everything else lies singly. */
  fill(chest) {
    const { game } = this
    const loot = rollLoot(chest.table, game.world.seed, chest.key, Math.floor(game.clock.elapsed))
    if (relicOf(chest) && !this.relics.has(chest.room)) loot.push({ item: SLOT_RELIC, n: 1 })
    return loot.flatMap(({ item, n }) => (item === 'coin' ? [{ item, n, taken: false }] : Array.from({ length: n }, () => ({ item, n: 1, taken: false }))))
  }

  save() {
    return { opened: [...this.opened], relics: [...this.relics] }
  }

  restore(doc) {
    this.opened = new Map(structuredClone(doc.opened))
    this.relics = new Set(doc.relics)
  }
}

export const CHEST_EVENTS = {
  /** Answers what lies in it. */
  'open-chest'(game, { key }) {
    const { chests } = game, chest = chests.reach(key)
    if (chests.holds(chest) !== null) throw new Error(`chests: chest ${key} is open`)
    const now = game.clock.elapsed
    chests.opened.set(key.join(), { back: now + regrowHours(game, key), units: chests.fill(chest) })
    return chests.holds(chest)
  },

  /** Puts one thing in her backpack; answers it. */
  'take-from-chest'(game, { key, slot }) {
    const { chests } = game, chest = chests.reach(key)
    const unit = (chests.holds(chest) ?? []).find((u) => u.slot === slot)
    if (unit === undefined) throw new Error(`chests: nothing in place ${slot} of chest ${key}`)
    const { item, n } = unit
    chests.units(chest)[slot].taken = true
    if (item === SLOT_RELIC) chests.relics.add(chest.room)
    game.purse = receive(game.purse, [{ item, n }])
    return { item, n }
  },
}
