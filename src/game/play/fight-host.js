// The fight, headless (design/pocket/systems/v5-client.md §C Fights and taming): the FightController's host contract over Party, Health, the purse and the WildWorld, without panels or bodies. A client draws `session.view()` and sends buttons to `press()`; `update()` feeds the kneel and the chase. Three-free.

import { FightSession } from '../../v2/fight/session.js'
import { hash32 } from '../../sim/score.js'

export class FightHost {
  /**
   * `party`, `health`, `wild` (WildWorld), `seed`; `day()` and `seconds()` the clock; `purse` { get(), set(p) } the coins and items; `speed` her walking m/s; `done(result, enc)` what the game does with a finished fight.
   * `harm(n)` is Health.harm; a fight never kills her (the blackout is the session's), so a hit leaves at least 1 hp.
   */
  constructor({ party, health, wild, seed, day, seconds, purse, speed, done }) {
    Object.assign(this, { party, health, wild, seed, day, seconds, purse, speed, done })
    this.session = null
    this.enc = null
    this.events = []
  }

  /** An encounter event (WildWorld.onEncounter) begins a fight; throws when one is on. */
  begin(enc, you) {
    if (this.session !== null) throw new Error('FightHost: a fight is already on')
    const { purse } = this
    const stock = { count: (id) => purse.get().items[id] ?? 0, take: (id) => purse.take(id) }
    this.enc = enc
    this.events = []
    this.session = new FightSession({
      party: this.party, enc, seed: hash32(this.seed, ...enc.id.split(',').map(Number)), day: this.day(), playerHp: this.health.hp, stock, you: { x: you.x, z: you.z },
      callbacks: { events: (list) => this.events.push(...list), hurt: (n) => this.health.harm(Math.min(n, this.health.hp - 1)) },
    })
    return this.session
  }

  get on() {
    return this.session !== null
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

  // The creatures go back to their day: tamed ones are gone, beaten or fleeing ones bolt away, the rest are released.
  #end() {
    const s = this.session, enc = this.enc, from = s.ff.at
    const tamed = new Set(), bolt = new Set()
    for (const e of this.events) {
      if (e.type === 'tamed') tamed.add(e.id)
      else if (e.type === 'spent' || e.type === 'fled') bolt.add(e.id)
    }
    const ids = enc.pack.map((p) => p.id)
    this.wild.remove(ids.filter((id) => tamed.has(id)), { faint: false })
    this.wild.bolt(ids.filter((id) => bolt.has(id) && !tamed.has(id)), from)
    this.wild.release(ids.filter((id) => !tamed.has(id) && !bolt.has(id)))
    this.session = null
    this.enc = null
    const { result } = s
    if (result.coins > 0) this.purse.pay(result.coins)
    this.done(result, enc)
  }
}
