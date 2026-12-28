// The fight, headless (design/pocket/systems/v5-client.md §C Fights and taming): the FightController's host contract over Party, Health, the purse and the WildWorld, without panels or bodies. A client draws `session.view()` and sends buttons to `press()`; `update()` feeds the kneel and the chase. Three-free. In a relay room `share` (fight-share.js) holds the fights: `begin` asks the relay and the session opens when it answers (`attach`); without it the fight is local.

import { FightSession } from '../../v2/fight/session.js'
import { GATHER_M, openers } from '../../pocket/gather.js'
import { hash32 } from '../../sim/score.js'

export class FightHost {
  /**
   * `party`, `health`, `wild` (WildWorld), `seed`; `day()` and `seconds()` the clock; `purse` { get(), set(p) } the coins and items; `speed` her walking m/s; `done(result, enc)` what the game does with a finished fight; `result.fallen` the allies' creatures it cost them. `company(enc, you)` the creatures of whoever walks with her that stand beside her in `enc`.
   * `harm(n)` is Health.harm; a fight never kills her (the blackout is the session's), so a hit leaves at least 1 hp.
   */
  constructor({ party, health, wild, seed, day, seconds, purse, speed, done, company }) {
    Object.assign(this, { party, health, wild, seed, day, seconds, purse, speed, done, company })
    this.session = null
    this.enc = null
    this.events = []
    this.share = null
  }

  /** The fight's seed for encounter `enc`: the clock is in it, or a retry against the creature that beat her replays the same dice and loses the same way. */
  seedOf(enc) {
    return hash32(this.seed, Math.floor(this.seconds()), ...enc.id.split(',').map(Number))
  }

  /** An encounter event (WildWorld.onEncounter) begins a fight; throws when one is on. In a room the relay is asked and the session opens later (returns null). */
  begin(enc, you) {
    if (this.busy) throw new Error('FightHost: a fight is already on')
    this.#gang(enc, you)
    const beside = this.company(enc, you)
    if (beside.length > 0) enc.allies = [...(enc.allies ?? []), ...beside]
    if (this.share !== null && this.share.ready && enc.quest === undefined && !this.spent) {
      this.share.begin(enc, you)
      return null
    }
    return this.#open({ enc, you, seed: this.seedOf(enc), shared: null })
  }

  // Strangers near a wild fight gang up as it opens (gather.js). A guardian, a trainer and a quest's foe stand alone.
  #gang(enc, you) {
    if (enc.trainer !== undefined || enc.quest !== undefined) return
    const came = openers(this.seedOf(enc), this.#nearby(you, enc), this.party.top(), enc.pack.length)
    for (const c of came) this.#enlist(enc, c)
  }

  #nearby(at, enc) {
    return this.wild.strangers(at.x, at.z, GATHER_M).filter((c) => !enc.pack.some((p) => p.id === c.id))
  }

  #enlist(enc, c) {
    enc.pack.push({ id: c.id, form: c.form, tier: c.tier, level: c.level, corrupt: c.corrupt !== null })
    this.wild.freeze(c.id)
  }

  /** The relay seated her in `sf`: the session plays the shared fight. */
  attach(sf, enc, you) {
    const { fn } = this.share
    return this.#open({ enc, you, seed: sf.fight.seed, shared: { sf, pid: fn.pid, publish: (pick) => fn.publish(sf, pick), kneel: (on) => fn.kneel(sf, on), leave: () => fn.leave(sf) } })
  }

  #open({ enc, you, seed, shared }) {
    const { purse } = this
    const stock = { count: (id) => purse.get().items[id] ?? 0, take: (id) => purse.take(id) }
    this.enc = enc
    this.events = []
    this.session = new FightSession({
      party: this.party, enc, seed, day: this.day(), playerHp: this.health.hp, stock, you: { x: you.x, z: you.z }, shared,
      callbacks: {
        events: (list) => this.events.push(...list), hurt: (n) => this.health.harm(Math.min(n, this.health.hp - 1)),
        nearby: () => this.#nearby(you, enc), joined: (c) => this.#enlist(enc, c),
      },
    })
    return this.session
  }

  get on() {
    return this.session !== null
  }

  /** Every creature she owns has fainted: she has nothing to send, and the session sends her home at once, no relay in it. */
  get spent() {
    return this.party.creatures.size > 0 && this.party.out(1).length === 0
  }

  /** A fight is on or her start or join is waiting on the relay. */
  get busy() {
    return this.session !== null || (this.share !== null && this.share.pending !== null)
  }

  /** A button of the session's view. A finished fight ends when its Continue is pressed. */
  press(id) {
    this.session.press(id)
    if (this.session.done) this.#end()
  }

  /** One frame of kneeling or running; `you` is { x, z, headY, standY }. Wild creatures' places are read off the WildWorld. */
  update(dt, you) {
    const s = this.session
    if (s === null) return
    const at = (id) => this.wild.byId.get(id)
    const wildAt = new Map(s.wild.map((w) => [w.id, at(w.id)]))
    s.update(dt, { you, wildAt, sees: () => true, groundSpeed: (id) => at(id).runV, yourSpeed: this.speed })
    if (s.done) this.#end()
  }

  // A local fight's creatures go back to their day: tamed ones are gone, beaten ones fall and then bolt away, fleeing ones bolt at once, the rest are released. A shared fight's foes belong to the room: FightShare disposes of them as the fight loses them and ends.
  #end() {
    const s = this.session, enc = this.enc
    if (s.shared === null) {
      const tamed = new Set(), spent = new Set(), fled = new Set()
      for (const e of this.events) {
        if (e.type === 'tamed') tamed.add(e.id)
        else if (e.type === 'spent') spent.add(e.id)
        else if (e.type === 'fled') fled.add(e.id)
      }
      const ids = enc.pack.map((p) => p.id)
      this.wild.remove(ids.filter((id) => tamed.has(id)))
      this.wild.fall(ids.filter((id) => spent.has(id) && !tamed.has(id)), s.ff.at)
      this.wild.bolt(ids.filter((id) => fled.has(id) && !spent.has(id) && !tamed.has(id)), s.ff.at)
      this.wild.release(ids.filter((id) => !tamed.has(id) && !spent.has(id) && !fled.has(id)))
    }
    this.session = null
    this.enc = null
    const { result } = s
    if (result.coins > 0) this.purse.pay(result.coins)
    const fallen = (enc.allies ?? []).filter((a) => s.fight.creatures.get(a.id).hp === 0).map((a) => a.id)
    this.done({ ...result, fallen }, enc)
  }
}
