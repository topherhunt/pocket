// The wire side of shared fights, design/pocket/systems/netplay.md, Over the wire. Renderer-free: it sends this client's
// fight messages through Netplay, applies the relay's ordered events to a SharedFight per fight, and tells its handler what
// happened. Every client applies the same events in the same order, so the fights it holds are the room's.
// scripts/check-fight-net.mjs drives two of them through the real relay.

import { SharedFight, pidOf } from '../../pocket/shared-fight.js'
import { authority } from '../../pocket/netplay.js'

const PLAIN_RULES = { reserve: [], allies: [], sharp: false, pinned: false, corrupt: false, potions: 0 }

/**
 * `handler` is { start(sf, mine), join(sf, n), round(sf, { events, resolved }), gather(sf), end(sf), denied(ev, sf) }: a fight began (`mine` when this
 * client began it), a player joined it, events landed in it, this client is to say who the round drew in, it was closed on the relay, or the relay refused this client's start or join
 * (`sf` the fight that holds what it asked for, else null).
 */
export class FightNet {
  constructor(netplay, handler) {
    this.net = netplay
    this.handler = handler
    this.fights = new Map() // fight id -> SharedFight, every one the relay holds
    this.sent = new Set() // `${fight}:lock:${round}`, `${fight}:end` and `${fight}:leave` already sent
  }

  /** This client's number in the room's fights, or null while the relay has not said (or is one that predates them). */
  get n() {
    return this.net.n
  }

  get pid() {
    return pidOf(this.n)
  }

  /** The fight this client is playing in, or null. */
  get mine() {
    for (const sf of this.fights.values()) if (!sf.over && sf.members.has(this.n) && sf.present.includes(this.n)) return sf
    return null
  }

  /** The live fight holding wild creature `id`, or null. */
  claimOf(id) {
    for (const sf of this.fights.values()) if (!sf.over && sf.wild.has(id)) return sf
    return null
  }

  #send(fight) {
    return this.n !== null && this.net.sendFight(fight)
  }

  /** Begin a fight over `wild` ({ id, form, level, x, z }) at `at`. False when there is no relay: the fight is then this client's alone. */
  start({ seed, at, wild, roster, rules = PLAIN_RULES }) {
    return this.#send({ kind: 'start', seed, at, wild, roster, rules })
  }

  join(sf, roster, wild) {
    return this.#send({ kind: 'join', fight: sf.id, roster, wild })
  }

  publish(sf, pick) {
    this.#send({ kind: 'picks', fight: sf.id, round: sf.round, pick })
  }

  kneel(sf, on) {
    this.#send({ kind: on ? 'kneel' : 'unkneel', fight: sf.id })
  }

  leave(sf) {
    this.#send({ kind: 'leave', fight: sf.id })
  }

  /** The authority says who the round drew in (SharedFight.gathering). */
  gather(sf, wild) {
    this.#send({ kind: 'gather', fight: sf.id, round: sf.fight.round, wild })
  }

  /** One frame: the relay's events in order, then the round clocks. */
  update(dt) {
    for (const ev of this.net.fights.splice(0)) this.#apply(ev)
    for (const sf of this.fights.values()) {
      sf.tick(dt)
      const round = sf.due()
      if (round !== null && authority(sf.host, sf.present) === this.n) this.#once(`${sf.id}:lock:${round}`, { kind: 'lock', fight: sf.id, round })
    }
  }

  #once(key, fight) {
    if (this.sent.has(key)) return
    this.sent.add(key)
    this.#send(fight)
  }

  #apply(ev) {
    if (ev.kind === 'start') {
      const sf = new SharedFight(ev)
      this.fights.set(sf.id, sf)
      this.handler.start(sf, ev.n === this.n)
      return
    }
    if (ev.kind === 'denied') return this.handler.denied(ev, ev.claimed === null ? null : this.fights.get(ev.claimed) ?? null)
    const sf = this.fights.get(ev.fight)
    // A late joiner hears the end of a fight whose start the relay has already forgotten.
    if (!sf) {
      if (ev.kind === 'end') return
      throw new Error(`FightNet: ${ev.kind} for ${ev.fight}, which this client was never told of`)
    }
    const result = sf.apply(ev)
    if (ev.kind === 'end') {
      this.fights.delete(sf.id)
      this.handler.end(sf)
      return
    }
    if (ev.kind === 'join') this.handler.join(sf, ev.n)
    this.handler.round(sf, result)
    if (result.resolved && !sf.over && sf.present.length > 0 && authority(sf.host, sf.present) === this.n) this.handler.gather(sf)
    if (!sf.members.has(this.n)) return
    // Out of the fight (fled, blacked out) or the fight over: the relay forgets this client's place in it, and the last one out closes it.
    if (!sf.present.includes(this.n)) this.#once(`${sf.id}:leave`, { kind: 'leave', fight: sf.id })
    if (sf.over) this.#once(`${sf.id}:end`, { kind: 'end', fight: sf.id })
  }
}
