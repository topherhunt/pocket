// The ability locks at their doors (design/pocket/systems/v5-client.md §C Guardians and locks). Three-free. One is open while her party holds its element; until then a disc across the door is sealed, as a guardian's half disc is (guardians.js sealWalkGround, guardRule). Nothing renders the seal yet.

import { FORMS } from '../../pocket/stats.js'

/** Radius of the sealed disc: it spans a door's opening (terra.js door half-width 7), metres. */
export const LOCK_SEAL_M = 9
/** Keeps a lock's seal id apart from the guardian ids sharing the walk's `sealed` field. */
const SEAL_ID = 1000
const NOTICE_M = 14
const NOTICE_EVERY_S = 60

export class Locks {
  constructor(game) {
    const { world } = game
    this.game = game
    this.list = world.content.locks.filter((l) => l.kind === 'ability').map((l) => {
      const e = world.graph.edges[l.edge]
      const doors = world.walk.nodes.filter((n) => n.kind === 'door' && (n.id.startsWith(`r${e.a}:door${e.b}.`) || n.id.startsWith(`r${e.b}:door${e.a}.`)))
      if (doors.length === 0) throw new Error(`locks: lock ${l.id} has no door node on edge ${l.edge}`)
      return { ...l, x: doors.reduce((n, d) => n + d.x, 0) / doors.length, z: doors.reduce((n, d) => n + d.z, 0) / doors.length }
    })
    this.toldAt = new Map()
  }

  /** Whether lock `l` (a `content.locks` record) lets her through now. */
  open(l) {
    const { game } = this
    return [...game.party.creatures.values()].some((c) => FORMS[c.form].elements.includes(l.element))
  }

  /** The seal id of the shut lock whose disc holds (x, z), or -1. */
  sealedAt(x, z) {
    for (const l of this.list) if (Math.hypot(x - l.x, z - l.z) <= LOCK_SEAL_M && !this.open(l)) return SEAL_ID + l.id
    return -1
  }

  /** One frame: a shut lock she walks up to says what it wants. */
  update() {
    const { game } = this, { x, z } = game.player
    const now = game.clock.seconds
    for (const l of this.list) {
      if (Math.hypot(x - l.x, z - l.z) > NOTICE_M || now < (this.toldAt.get(l.id) ?? -Infinity) || this.open(l)) continue
      this.toldAt.set(l.id, now + NOTICE_EVERY_S)
      game.notices.push(`The way is shut. It needs ${l.what}.`)
    }
  }
}
