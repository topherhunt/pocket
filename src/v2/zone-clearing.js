// The corruption zones she has healed (src/pocket/clearing.js holds the rules): the saved state, and the room's agreement on which zones are clear. Three-free.
//
// A healed zone is announced to the room's `taken` registry (taken.js) as `cleared` at its seed's position; `poll` picks up a peer's entries, since hands-net.js records an entry no source evicts.

import { allCleared, createClearing, deposit, isCleared, learnCleared, load, save } from '../pocket/clearing.js'

export const CLEARED_KIND = 'cleared'

export class ZoneClearing {
  constructor({ taken }) {
    this.taken = taken
    this.c = createClearing()
    this.zones = null
    // A save read before the plan exists, validated by `attach`.
    this.pending = null
    this.told = new Set()
    // Called with (zoneId, mine) when a zone is healed, by her or a peer.
    this.onCleared = null
  }

  /** The island's planned zones: a pending save is checked against them, and healed zones are announced. */
  attach(zones) {
    this.zones = zones
    if (this.pending !== null) {
      this.c = load(this.pending, zones)
      this.pending = null
    }
    this.announce()
  }

  carried() { return [...this.c.carried] }
  zoneCount() { return this.zones === null ? 0 : this.zones.length }
  healedCount() { return this.c.cleared.length }
  isCleared(id) { return isCleared(this.c, id) }
  allCleared() { return allCleared(this.c, this.zones) }

  /** She pours zone `id`'s seed into the Vault's well: returns how many zones are left. */
  heal(id) {
    deposit(this.c, id)
    this.announce()
    if (this.onCleared) this.onCleared(id, true)
    return this.zones.length - this.c.cleared.length
  }

  /** Once a second or so: zones a peer healed become healed here. */
  poll() {
    if (this.zones === null) return
    for (const z of this.zones) {
      if (isCleared(this.c, z.id) || !this.taken.has(CLEARED_KIND, z.seed.x, z.seed.z)) continue
      learnCleared(this.c, z.id)
      this.told.add(z.id)
      if (this.onCleared) this.onCleared(z.id, false)
    }
  }

  /** Tell the registry of every healed zone it has not heard of. */
  announce() {
    if (this.zones === null) return
    for (const id of this.c.cleared) {
      if (this.told.has(id)) continue
      const z = this.zones.find((o) => o.id === id)
      this.told.add(id)
      if (!this.taken.has(CLEARED_KIND, z.seed.x, z.seed.z)) this.taken.add(CLEARED_KIND, z.seed.x, z.seed.z)
    }
  }

  save() { return this.pending !== null ? this.pending : save(this.c) }

  /** Replace the state with a save's `text`; null starts afresh. */
  load(text) {
    this.told.clear()
    if (text === null) { this.pending = null; this.c = createClearing(); return }
    if (this.zones === null) { this.pending = text; return }
    this.c = load(text, this.zones)
    this.announce()
  }
}
