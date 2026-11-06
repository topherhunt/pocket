// What a room has left (design/pocket/systems/danger.md, Restock): beaten content stays beaten, and each dusk or dawn brings back RESTOCK of what is missing. A roll is one dusk-to-dawn or dawn-to-dusk of a room; what stands in a roll is drawn at its start, so a win takes effect through `gone` at once and through the count at the next roll. Pure and JSON-able.

import { regimeAt } from './spawn.js'

export const RESTOCK = 0.05

/** The roll of room `room` at `day`, `hour`: rises by one at each dusk and dawn. */
export function rollOf(seed, room, day, hour) {
  const { regime, day: d } = regimeAt(seed, [room], day, hour)
  return 2 * d + (regime === 'night' ? 1 : 0)
}

export class Stock {
  constructor() {
    this.rooms = new Map() // room -> { base: missing at the start of `roll`, fresh: beaten since, roll }
  }

  // What stands is a function of what was beaten: a read writes nothing, so a save never depends on which rooms have streamed in.
  #missing(r, roll) {
    return (r.base + r.fresh) * (1 - RESTOCK) ** (roll - r.roll)
  }

  /** `n` of room `room`'s content was beaten in `roll`. */
  beaten(room, roll, n = 1) {
    const r = this.rooms.get(room)
    if (r === undefined) this.rooms.set(room, { base: 0, fresh: n, roll })
    else if (roll > r.roll) this.rooms.set(room, { base: this.#missing(r, roll), fresh: n, roll })
    else r.fresh += n
  }

  /** How many of room `room`'s `of` stand in `roll`. */
  standing(room, roll, of) {
    const r = this.rooms.get(room)
    if (r === undefined) return of
    return Math.max(0, of - Math.round(roll > r.roll ? this.#missing(r, roll) : r.base))
  }

  save() {
    return [...this.rooms].map(([room, r]) => [room, { ...r }])
  }

  restore(doc) {
    this.rooms = new Map(doc.map(([room, r]) => [room, { ...r }]))
  }
}
