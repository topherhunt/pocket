// Shared wild fights in a relay room (design/pocket/systems/netplay.md, Over the wire; v5-client.md Netplay step 4): FightHost's begin and join go to the relay through FightNet, its events come back as SharedFights, and the wild creatures of every fight the room holds are frozen, pinned and disposed of on this client whether or not she fights in it. Three-free; scripts/check-game-fights.mjs drives it.

import { FightNet } from '../../v2/fight/net.js'
import { rosterOf } from '../../v2/fight/session.js'
import { PER_SIDE, invited } from '../../pocket/netplay.js'

// Seconds a start or join may wait for the relay's answer; the relay itself drops a silent client after DROP_S (netplay.js).
const ANSWER_S = 10
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const wildOf = (c) => ({ id: c.id, form: c.form, level: c.level, corrupt: c.corrupt !== null, x: c.x, z: c.z })

export class FightShare {
  /**
   * `netplay` the room's Netplay; `host` the FightHost; `real` the WildWorld (the host's own `wild` may wrap it for guardians); `standingEnc(id)` the encounter of a guardian's, keeper's or trainer's fighter id, else null;
   * `refused(enc)` a fight the relay would not hold (the creatures are released first).
   */
  constructor({ netplay, host, real, standingEnc, refused }) {
    Object.assign(this, { host, real, standingEnc, refused })
    this.pending = null // { enc, you } this client's start or join, sent and not yet answered
    this.fn = new FightNet(netplay, {
      start: (sf, mine) => { if (mine) this.#seat(sf) },
      join: (sf, n) => { if (n === this.fn.n) this.#seat(sf) },
      round: (sf, r) => this.#round(sf, r),
      gather: (sf) => { const c = sf.gathering(this.#loose(sf.at)); if (c !== null) this.fn.gather(sf, c) },
      end: (sf) => this.#end(sf),
      denied: (ev, sf) => this.#denied(ev, sf),
    })
  }

  /** Whether the relay has welcomed this client: without it a fight is its own alone. */
  get ready() {
    return this.fn.n !== null
  }

  /** The fight this client's session plays in, or null. */
  get mine() {
    return this.fn.mine
  }

  /** Sends the start of a fight over `enc`'s pack; the session opens when the relay's start event comes back. */
  begin(enc, you) {
    const { host } = this
    const placed = (p) => { const at = host.wild.byId.get(p.id); return { id: p.id, form: p.form, level: p.level, corrupt: p.corrupt === true, x: at.x, z: at.z } }
    const wild = enc.pack.filter((p) => !p.reserve).map(placed)
    const rules = { reserve: enc.pack.filter((p) => p.reserve).map(placed), allies: (enc.allies ?? []).map((a) => ({ ...a, corrupt: false, x: enc.x, z: enc.z })), sharp: enc.gate === true || enc.trainerN !== undefined, pinned: enc.pinned === true, corrupt: !!enc.corrupt, potions: enc.potions ?? 0 }
    this.pending = { enc, you: { x: you.x, z: you.z }, age: 0 }
    if (!this.fn.start({ seed: host.seedOf(enc), at: this.pending.you, wild, roster: rosterOf(host.party, host.health.hp, wild.length), rules })) throw new Error('FightShare: start not sent on a welcomed client')
  }

  /** The peer fight she is invited to join (within INVITE_M of its place or any foe still standing, room on its side), or null. */
  invitation(you) {
    if (this.host.busy || !this.ready || this.host.spent) return null
    let best = null, bd = Infinity
    for (const sf of this.fn.fights.values()) {
      if (sf.over || sf.members.has(this.fn.n)) continue
      const d = Math.min(dist(you, sf.at), ...sf.scene().standing.map((w) => dist(you, w)))
      if (invited({ dist: d, inFight: false, declined: false, sideFull: sf.members.size >= PER_SIDE }) && d < bd) { best = sf; bd = d }
    }
    return best
  }

  /** She joins fight `id` (`from`: the encounter whose start the relay refused, to release if this is refused too): her roster, and the wild creature the seeded roll draws in from those near it, go to the relay. */
  join(id, you, from = null) {
    const sf = this.fn.fights.get(id)
    if (sf === undefined || sf.over) throw new Error(`FightShare: no live fight ${id}`)
    if (this.host.busy) throw new Error('FightShare: a fight is already on')
    const loose = this.#loose(sf.at)
    this.pending = { enc: null, you: { x: you.x, z: you.z }, from, age: 0 }
    this.fn.join(sf, rosterOf(this.host.party, this.host.health.hp, sf.outFor(3)), sf.drawnIn(loose))
  }

  // The strangers no fight of the room holds; `at` the fight's place, whose ground says who could come.
  #loose(at) {
    return this.real.strangers(at.x, at.z, Infinity).filter((c) => this.fn.claimOf(c.id) === null).map(wildOf)
  }

  /** One frame: the relay's events, the round clocks, and every fight's foes held where it stands. */
  update(dt) {
    this.fn.update(dt)
    if (this.pending !== null && (this.pending.age += dt) > ANSWER_S) throw new Error(`FightShare: the relay did not answer her ${this.pending.enc === null ? 'join' : 'start'} in ${ANSWER_S} s`)
    for (const sf of this.fn.fights.values()) {
      if (sf.over) continue
      const { standing, gone } = sf.scene()
      for (const w of standing) {
        const c = this.real.byId.get(w.id)
        if (c !== undefined && c.mode !== 'engaged' && c.mode !== 'gone' && c.dying === null) {
          this.real.freeze(w.id)
          this.real.pin(w.id, w.x, w.z, Math.atan2(sf.at.x - w.x, sf.at.z - w.z))
        }
      }
      for (const id of gone) this.#lose(sf, id)
    }
  }

  // A foe the fight has lost: tamed ones vanish, spent ones fall and then bolt, fled ones bolt at once, from where the fight began.
  #lose(sf, id) {
    const c = this.real.byId.get(id)
    if (c === undefined || this.real.gone.has(id)) return
    const had = (type) => sf.fight.log.some((e) => e.type === type && e.id === id)
    if (had('tamed')) this.real.remove([id])
    else if (had('spent')) this.real.fall([id], sf.at)
    else this.real.bolt([id], sf.at)
  }

  #seat(sf) {
    const p = this.pending
    if (p === null) throw new Error(`FightShare: fight ${sf.id} seats this client with no start or join sent`)
    this.pending = null
    this.host.attach(sf, p.enc ?? this.#encOf(sf), p.you)
  }

  // The encounter of a fight she joined: a guardian's, keeper's or trainer's, else the lead creature's own record from this client's world.
  #encOf(sf) {
    const [lead] = sf.wild.keys()
    const standing = this.standingEnc(lead)
    if (standing !== null) return standing
    const c = this.real.byId.get(lead)
    if (c === undefined) throw new Error(`FightShare: joined fight ${sf.id} over ${lead}, which this client's world lacks`)
    return { id: c.id, family: c.family, form: c.form, tier: c.tier, level: c.level, danger: c.danger, roadM: c.roadM, rewardMul: c.rewardMul, reaction: c.reaction, x: c.x, z: c.z, corrupt: c.corrupt, pack: [...sf.wild.values()].map((w) => ({ id: w.id, form: w.form, corrupt: w.corrupt, level: w.level })) }
  }

  #round(sf, r) {
    const s = this.host.session
    if (s !== null && s.shared !== null && s.shared.sf === sf) s.landed(r.events, r.resolved)
  }

  // Whatever the fight left standing goes back to its day; the lost ones are already gone.
  #end(sf) {
    for (const id of sf.wild.keys()) this.#lose(sf, id)
    const standing = [...sf.wild.keys()].filter((id) => this.real.byId.get(id)?.mode === 'engaged')
    for (const id of standing) this.real.unpin(id)
    this.real.release(standing)
  }

  // The relay would not hold this client's start or join: a start refused because a fight holds its creatures joins that fight, else the creatures it struck are released.
  #denied(ev, sf) {
    const p = this.pending
    if (p === null) throw new Error(`FightShare: ${ev.why} for a message this client did not send`)
    this.pending = null
    if (p.enc !== null && ev.why === 'claimed' && sf !== null && !sf.over && sf.members.size < PER_SIDE) return this.join(sf.id, p.you, p.enc)
    const enc = p.enc ?? p.from
    if (enc === null) return
    this.real.release(enc.pack.map((x) => x.id).filter((id) => this.real.byId.has(id) && this.fn.claimOf(id) === null))
    this.refused(enc)
  }
}
