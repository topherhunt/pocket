// The Pocket's rules, design/pocket/systems/pocket.md: slots, the enchanter's prices, the six, and who walks beside you.
// scripts/check-pocket-pocket.mjs holds them to the doc.

export const SLOT = { first: 10, step: 5, perEnchanter: 5, perRelic: 5 }
export const SIX = 6
export const WALKING = 3

/** Coin for slot `n` (2 is the first one bought). */
export function slotPrice(n) {
  if (!Number.isInteger(n) || n < 2) throw new Error(`slotPrice: slot ${n}`)
  return SLOT.first + SLOT.step * (n - 2)
}

/** How many slots one enchanter can add in all, given the relics you've brought them. */
export const enchanterCap = (relics) => SLOT.perEnchanter + SLOT.perRelic * relics

export class Pocket {
  constructor() {
    this.slots = 1
    this.tamed = new Set()
    this.six = new Set()
    this.walking = new Set()
  }

  get free() {
    return this.slots - this.tamed.size
  }

  /** Buy the next slot from `enchanter` ({ sold, relics }); returns its price. */
  buySlot(enchanter) {
    if (enchanter.sold >= enchanterCap(enchanter.relics)) throw new Error(`buySlot: this enchanter has added all ${enchanterCap(enchanter.relics)} they can`)
    const price = slotPrice(this.slots + 1)
    enchanter.sold++
    this.slots++
    return price
  }

  /** A creature that chose to join. It goes into the six if there's room. */
  seal(id) {
    if (this.free < 1) throw new Error('seal: no free slot (taming should have refused before the roll)')
    if (this.tamed.has(id)) throw new Error(`seal: ${id} is already tamed`)
    this.tamed.add(id)
    if (this.six.size < SIX) this.six.add(id)
  }

  /** Release it, or it left at 0 Respect: its slot is free again. */
  release(id) {
    if (!this.tamed.delete(id)) throw new Error(`release: ${id} isn't tamed`)
    this.six.delete(id)
    this.walking.delete(id)
  }

  /** At a town enchanter's table: the new six, every one tamed. */
  retune(ids) {
    if (ids.length > SIX) throw new Error(`retune: ${ids.length} is more than ${SIX}`)
    for (const id of ids) if (!this.tamed.has(id)) throw new Error(`retune: ${id} isn't tamed`)
    this.six = new Set(ids)
    for (const id of this.walking) if (!this.six.has(id)) this.walking.delete(id)
  }

  /** Call one of the six out to walk beside you; false when three already are. */
  callOut(id) {
    if (!this.six.has(id)) throw new Error(`callOut: ${id} isn't in your six`)
    if (this.walking.size >= WALKING && !this.walking.has(id)) return false
    this.walking.add(id)
    return true
  }

  recall(id) {
    if (!this.walking.delete(id)) throw new Error(`recall: ${id} isn't out`)
  }
}
