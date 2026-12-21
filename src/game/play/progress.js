// What she has unlocked and beaten (design/pocket/systems/v5-client.md §C): the swim and parasail unlocks move.js reads, the portals opened, the guardians beaten, the locks open and how far each quest gate has gone. Three-free.

const UNLOCKS = ['swim', 'parasail', 'rite']

export class Progress {
  constructor() {
    this.unlocks = Object.fromEntries(UNLOCKS.map((k) => [k, false]))
    this.guardians = new Set()
    this.locks = new Set()
    this.touched = new Set() // the biomes whose apex has touched the Vault's door
    this.portals = new Set() // ids of the portals opened by casting at their seals (portals.js)
    this.medals = new Set() // forts and labyrinths cleared (medal-sites.js)
    this.gates = {} // quest number -> { step, got, wave } (gate-quests.js)
  }

  /** move.js's ctx. */
  get ctx() {
    return { parasail: this.unlocks.parasail, swim: this.unlocks.swim }
  }

  unlock(name) {
    if (!UNLOCKS.includes(name)) throw new Error(`Progress: no unlock ${name}`)
    this.unlocks[name] = true
  }

  /** Guardian `id` beaten: it opens the guardian locks (`content.locks`, kind 'guardian') on its door. */
  beat(id, content) {
    const g = content.guardians.find((x) => x.id === id)
    if (g === undefined) throw new Error(`Progress: no guardian ${id}`)
    this.guardians.add(id)
    for (const l of content.locks) if (l.kind === 'guardian' && l.edge === g.edge) this.locks.add(l.id)
  }

  /** The Vault's door: the parasail. */
  vaultOpened() {
    this.unlock('parasail')
  }

  isOpen(lockId) {
    return this.locks.has(lockId)
  }

  save() {
    return { unlocks: { ...this.unlocks }, guardians: [...this.guardians].sort((a, b) => a - b), locks: [...this.locks].sort((a, b) => a - b), touched: [...this.touched].sort(), portals: [...this.portals].sort(), medals: [...this.medals].sort(), gates: structuredClone(this.gates) }
  }

  restore({ unlocks, guardians, locks, touched, portals, medals, gates }) {
    for (const k of UNLOCKS) if (typeof unlocks[k] !== 'boolean') throw new Error(`Progress: save lacks unlock ${k}`)
    this.unlocks = { ...unlocks }
    this.guardians = new Set(guardians)
    this.locks = new Set(locks)
    this.touched = new Set(touched)
    this.portals = new Set(portals)
    this.medals = new Set(medals)
    this.gates = structuredClone(gates)
  }
}
