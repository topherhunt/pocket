// What a room has left (design/pocket/systems/danger.md, Restock): beaten content stays beaten, and each dusk or dawn brings back RESTOCK of what is missing. A roll is one dusk-to-dawn or dawn-to-dusk of a room; what stands in a roll is drawn at its start, so a win takes effect through `gone` at once and through the count at the next roll. Pure and JSON-able.

import { regimeAt } from './spawn.js'

export const RESTOCK = 0.25

/** The roll of room `room` at `day`, `hour`: rises by one at each dusk and dawn. */
export function rollOf(seed, room, day, hour) {
  const { regime, day: d } = regimeAt(seed, [room], day, hour)
  return 2 * d + (regime === 'night' ? 1 : 0)
}

export class Stock {
  constructor() {
    this.rooms = new Map() // room -> { base: missing at the start of `roll`, fresh: beaten since, roll }
  }

  #at(room, roll) {
    let r = this.rooms.get(room)
    if (r === undefined) { r = { base: 0, fresh: 0, roll }; this.rooms.set(room, r) }
    if (roll > r.roll) {
      r.base = (r.base + r.fresh) * (1 - RESTOCK) ** (roll - r.roll)
      r.fresh = 0
      r.roll = roll
    }
    return r
  }

  /** `n` of room `room`'s content was beaten in `roll`. */
  beaten(room, roll, n = 1) {
    this.#at(room, roll).fresh += n
  }

  /** How many of room `room`'s `of` stand in `roll`. */
  standing(room, roll, of) {
    return Math.max(0, of - Math.round(this.#at(room, roll).base))
  }

  save() {
    return [...this.rooms].map(([room, r]) => [room, { ...r }])
  }

  restore(doc) {
    this.rooms = new Map(doc.map(([room, r]) => [room, { ...r }]))
  }
}
