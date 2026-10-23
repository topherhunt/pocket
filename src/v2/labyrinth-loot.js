// The treasure at each labyrinth's core (design/41-palisade-labyrinths.md, "The treasure"): which labyrinths are looted, what each holds, and the room's agreement on both. Three-free.
//
// A labyrinth is looted by `loot(site)`, an explicit act at the altar. The looted set is what the save writes; the room's `taken` registry (taken.js) is its wire: every loot is added there as `treasure` at the site's centre, a peer's entry arrives through `evict` (hands-net.js) or is adopted from the registry on the next `has`.

import { plinthTable, rollLoot } from '../pocket/items/loot.js'
import { TOLERANCE_M } from './taken.js'

export const TREASURE_KIND = 'treasure'

/** Labyrinth `s`'s contents, [{ item, n }]: the plinth table for its rings, fixed by the world seed and its region. */
export function contentsOf(seed, s) {
  return rollLoot(plinthTable(s.rings), seed, [s.rx, s.rz], 0)
}

export class LabyrinthLoot {
  /** `taken` is the room's registry. The save fills the set before any world exists; `attach` gives it the world. */
  constructor({ taken }) {
    this.seed = null
    this.labyrinths = null
    this.taken = taken
    // 'rx,rz' of every looted labyrinth.
    this.looted = new Set()
    // The looted keys the registry has been told of.
    this.told = new Set()
    // Bumped whenever the looted set grows, for whatever draws it.
    this.version = 0
    // Called with (site, contents) when this client loots one; the inventory's seam.
    this.onLoot = null
  }

  static keyOf(s) { return `${s.rx},${s.rz}` }

  /** The world's labyrinths and seed: from here contents roll and the looted labyrinths are announced to the room. */
  attach({ seed, labyrinths }) {
    this.seed = seed
    this.labyrinths = labyrinths
    this.announce()
  }

  contentsOf(s) {
    if (this.seed === null) throw new Error('LabyrinthLoot: no world attached')
    return contentsOf(this.seed, s)
  }

  /** Whether labyrinth `s` is looted, here or by a peer whose entry is in the registry. */
  has(s) {
    const key = LabyrinthLoot.keyOf(s)
    if (this.looted.has(key)) return true
    if (!this.taken.has(TREASURE_KIND, s.cx, s.cz)) return false
    this._add(key, true)
    return true
  }

  /** She takes labyrinth `s`'s treasure: it is looted, the room is told, `onLoot` hears the contents, which are returned. */
  loot(s) {
    if (this.has(s)) throw new Error(`LabyrinthLoot.loot: labyrinth ${LabyrinthLoot.keyOf(s)} is already looted`)
    this._add(LabyrinthLoot.keyOf(s), true)
    this.taken.add(TREASURE_KIND, s.cx, s.cz)
    const contents = this.contentsOf(s)
    if (this.onLoot) this.onLoot(s, contents)
    return contents
  }

  /** A peer looted the labyrinth centred at (x, z): true when this world has that labyrinth, now looted. For hands-net.js. */
  evict(key, x, z) {
    if (key !== TREASURE_KIND) return false
    const s = this.labyrinths.siteAt(x, z)
    if (s === null || Math.abs(s.cx - x) >= TOLERANCE_M || Math.abs(s.cz - z) >= TOLERANCE_M) return false
    this._add(LabyrinthLoot.keyOf(s), true)
    return true
  }

  /** Tell the registry of every looted labyrinth it has not heard of: after a load, so a peer's world and a late joiner learn them. */
  announce() {
    if (this.labyrinths === null) return
    for (const key of this.looted) {
      if (this.told.has(key)) continue
      const [rx, rz] = key.split(',').map(Number)
      const s = this.labyrinths.siteOf(rx, rz)
      if (s === null) throw new Error(`LabyrinthLoot: looted labyrinth ${key} has no site in this world`)
      this.told.add(key)
      if (!this.taken.has(TREASURE_KIND, s.cx, s.cz)) this.taken.add(TREASURE_KIND, s.cx, s.cz)
    }
  }

  save() { return [...this.looted] }

  /** Replace the looted set with `keys` (a save's), and announce them. */
  load(keys) {
    this.clear()
    for (const key of keys) {
      if (!/^-?\d+,-?\d+$/.test(key)) throw new Error(`LabyrinthLoot.load: bad labyrinth key ${key}`)
      this.looted.add(key)
    }
    this.version++
    this.announce()
  }

  clear() {
    this.looted.clear()
    this.told.clear()
    this.version++
  }

  _add(key, told) {
    this.looted.add(key)
    if (told) this.told.add(key)
    this.version++
  }
}
