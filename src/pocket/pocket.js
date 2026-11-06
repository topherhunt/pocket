// The Pocket's rules, design/pocket/systems/pocket.md: slots, the enchanter's prices, the six, and who walks beside you.
// scripts/check-pocket-pocket.mjs holds them to the doc.

export const START_SLOTS = 2
export const SLOT = { first: 10, step: 5, perEnchanter: 5, perRelic: 5 }
export const SIX = 6
export const WALKING = 3
export const FOLD_HEAL_PER_HOUR = 0.02 // of max HP
export const RETUNE = { charging: 0.5, min: 5, max: 10 }

/** HP after `hours` sealed: it heals, never past its maximum. A spent creature stays at 0: lifted off it, a spent party would never count as spent and could walk on for ever. */
export const foldHeal = (hp, maxHp, hours) => (hp === 0 ? 0 : Math.min(maxHp, hp + FOLD_HEAL_PER_HOUR * maxHp * hours))

/** The coin this enchanter asks per retune, 0 for those who don't: fixed per enchanter by its uint32 seed. */
export function retuneFee(seed) {
  if (!Number.isInteger(seed) || seed < 0) throw new Error(`retuneFee: an enchanter is its uint32 seed, got ${seed}`)
  const h = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0
  const r = ((h ^ (h >>> 15)) >>> 0) / 2 ** 32
  if (r >= RETUNE.charging) return 0
  return RETUNE.min + Math.floor((r / RETUNE.charging) * (RETUNE.max - RETUNE.min + 1))
}

/** Coin for slot `n` (3 is the first one bought). */
export function slotPrice(n) {
  if (!Number.isInteger(n) || n <= START_SLOTS) throw new Error(`slotPrice: slot ${n}`)
  return SLOT.first + SLOT.step * (n - START_SLOTS - 1)
}

/** How many slots one enchanter can add in all, given the relics you've brought them. */
export const enchanterCap = (relics) => SLOT.perEnchanter + SLOT.perRelic * relics

export class Pocket {
  constructor() {
    this.slots = START_SLOTS
    this.tamed = new Map() // id -> the forms it has been while yours
    this.six = new Set()
    this.walking = new Set()
  }

  /** Every form held, for the archive: each creature counts for all it has been while yours. */
  held() {
    const forms = new Set()
    for (const been of this.tamed.values()) for (const f of been) forms.add(f)
    return forms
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
  seal(id, form) {
    if (typeof form !== 'string') throw new Error(`seal: ${id} needs its form`)
    if (this.free < 1) throw new Error('seal: no free slot (taming should have refused before the roll)')
    if (this.tamed.has(id)) throw new Error(`seal: ${id} is already tamed`)
    this.tamed.set(id, new Set([form]))
    if (this.six.size < SIX) this.six.add(id)
  }

  /** It changed into `form`; it still counts for every form before. */
  evolved(id, form) {
    const been = this.tamed.get(id)
    if (!been) throw new Error(`evolved: ${id} isn't tamed`)
    been.add(form)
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
