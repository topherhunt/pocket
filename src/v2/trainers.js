// The travelling trainers in the running game (design/pocket/systems/trainers.md): walks src/pocket/trainers.js's roster along its roads, draws the people as townsfolk guests and their creatures as wild-creature extras, and opens the offer panel when she walks up. Three-free.
//
// A trainer's place is a function of the world clock, the same on every client. Talking or fighting holds it locally where she met it; on release it walks back onto its schedule at CATCH_MPS.

import { TRAINERS, afterWin, chatOf, counterOf, encounterOf, has, spoilsOf, tipOf, walkAt } from '../pocket/trainers.js'

// Metres within which a trainer and its party are handed to the renderers, and the pace at which a released one rejoins its schedule.
const NEAR_M = 170
const CATCH_MPS = 3
// Metres she may walk from a trainer she is talking to before the panel closes, and from a trader before the trade ends.
const LEAVE_M = TRAINERS.talkM + 4
const TRADE_LEAVE_M = 7
// Where a party member walks behind its trainer: metres back and across.
const BEHIND = [[1.5, 0.5], [2.6, -0.6], [3.7, 0.5]]
const WRAP = 38

function wrap(text) {
  const out = []
  let line = ''
  for (const w of text.split(' ')) {
    if (line.length > 0 && line.length + 1 + w.length > WRAP) { out.push(line); line = w } else line = line.length > 0 ? `${line} ${w}` : w
  }
  if (line.length > 0) out.push(line)
  return out
}

/** The offer panel of one trainer: a fight/controller.js screen (`view()` and `press(id)`). */
export class TrainerScreen {
  constructor(trainers, t) {
    this.trainers = trainers
    this.t = t
    this.n = 0
    this.notes = wrap(trainers.greeting(t))
  }

  view() {
    const { t } = this
    const tr = this.trainers
    const buttons = []
    if (has(t, 'challenger') && !tr.beaten(t)) buttons.push({ id: 'fight', label: 'Fight', detail: `${t.party.length} creatures`, enabled: true })
    if (has(t, 'chatter')) buttons.push({ id: 'chat', label: 'Chat', detail: '', enabled: true })
    if (has(t, 'tipster')) buttons.push({ id: 'tip', label: 'Ask for a tip', detail: '', enabled: true })
    if (has(t, 'trader')) buttons.push({ id: 'trade', label: 'Trade', detail: '', enabled: true })
    buttons.push({ id: 'leave', label: 'Leave', detail: '', enabled: true })
    const lines = has(t, 'challenger') ? t.party.map((p) => ({ text: `${p.form}  L${p.level}`, frac: 1, side: 'wild' })) : []
    return { title: t.name, lines, notes: this.notes, buttons }
  }

  press(id) {
    if (!this.view().buttons.some((b) => b.id === id)) throw new Error(`TrainerScreen.press: ${id} is not on offer`)
    const tr = this.trainers
    if (id === 'fight') return tr.fight(this.t)
    if (id === 'trade') return tr.startTrade(this.t)
    if (id === 'leave') return tr.leave(this.t)
    this.notes = wrap(id === 'chat' ? chatOf(tr.seed, this.t, tr.host.day(), this.n++, tr.ctx) : tipOf(tr.seed, this.t, tr.host.day(), this.n++, tr.ctx).text)
  }
}

const _at = { x: 0, z: 0, dx: 0, dz: 0, moving: false, heading: 0 }

export class Trainers {
  /**
   * @param seed    the world seed
   * @param roster  src/pocket/trainers.js rosterOf
   * @param ctx     { towns: [{ name }], nestsNear(x, z, r, day) } for chats and tips
   * @param state   a save() doc, or null for a new game
   * @param host    { day(), busy(), fight(enc), open(screen), close(), screen(), receive(found) }: `busy()` is true while a fight, a cave, a house or the Fold has her
   */
  constructor({ seed, roster, ctx, state = null, host }) {
    this.seed = seed
    this.roster = roster
    this.ctx = ctx
    this.host = host
    this.byId = new Map(roster.map((t) => [t.id, t]))
    this.beatenOn = new Map(state === null ? [] : Object.entries(state.beaten))
    this.standings = new Map(state === null ? [] : Object.entries(state.standing))
    for (const id of [...this.beatenOn.keys(), ...this.standings.keys()]) if (!this.byId.has(id)) throw new Error(`Trainers: saved trainer ${id} is not in this world's roster`)
    // id -> { x, z, heading, moving, ox, oz }: the drawn place, its offset from the schedule while held or catching up.
    this.pos = new Map(roster.map((t) => [t.id, { x: 0, z: 0, heading: 0, moving: false, ox: 0, oz: 0 }]))
    this.hold = null // the trainer she is talking to or fighting
    this.screen = null
    this.trade = null
    this.cool = new Map() // id -> world seconds before which it does not offer a fight again
    this.feet = { x: 0, z: 0 }
    this.now = 0
  }

  save() {
    return { beaten: Object.fromEntries(this.beatenOn), standing: Object.fromEntries(this.standings) }
  }

  /** A loaded save over the running world. */
  restore(state) {
    this.beatenOn = new Map(state === null ? [] : Object.entries(state.beaten))
    this.standings = new Map(state === null ? [] : Object.entries(state.standing))
  }

  beaten(t) {
    return this.beatenOn.has(t.id)
  }

  standing(id) {
    return this.standings.has(id) ? this.standings.get(id) : TRAINERS.standing.start
  }

  /** The shop host's trust(key): a trader's prices follow her standing with it; a town shop's key is not ours. */
  trust(key) {
    return key.startsWith('trainer:') ? this.standing(key.slice(8)) : 0
  }

  greeting(t) {
    if (has(t, 'challenger')) return this.beaten(t) ? `${t.name}: You beat me fair. Go well.` : `${t.name}: Your creatures against mine?`
    if (has(t, 'trader')) return `${t.name}: Looking to trade?`
    return `${t.name}: Well met, traveller.`
  }

  /** The trainer's drawn place now. */
  at(t) {
    return this.pos.get(t.id)
  }

  /** Once a frame with her feet and the room's clock. */
  update(feet, seconds, dt) {
    this.feet.x = feet.x
    this.feet.z = feet.z
    this.now = seconds
    for (const t of this.roster) {
      const p = this.pos.get(t.id)
      walkAt(t, seconds, _at)
      if (this.hold !== null && this.hold.id === t.id) {
        p.ox = this.hold.x - _at.x
        p.oz = this.hold.z - _at.z
        p.moving = false
        p.heading = Math.atan2(feet.x - this.hold.x, feet.z - this.hold.z)
      } else {
        const d = Math.hypot(p.ox, p.oz)
        const k = d > 1e-6 ? Math.min(1, (CATCH_MPS * dt) / d) : 1
        p.ox -= p.ox * k
        p.oz -= p.oz * k
        p.moving = _at.moving || d > 0.05
        p.heading = d > 0.05 ? Math.atan2(-p.ox, -p.oz) : _at.heading
      }
      p.x = _at.x + p.ox
      p.z = _at.z + p.oz
    }
    this.#talk(feet, seconds)
  }

  #talk(feet, seconds) {
    const open = this.screen !== null && this.host.screen() === this.screen
    if (this.screen !== null && !open) this.#drop(seconds)
    if (this.host.busy()) {
      if (this.screen !== null) { this.host.close(); this.#drop(seconds) }
      if (this.trade !== null) this.#release()
      return
    }
    if (this.trade !== null) {
      const p = this.pos.get(this.trade.id)
      if (Math.hypot(feet.x - p.x, feet.z - p.z) > TRADE_LEAVE_M) this.#release()
      return
    }
    if (this.screen !== null) {
      const p = this.pos.get(this.hold.id)
      if (Math.hypot(feet.x - p.x, feet.z - p.z) > LEAVE_M) { this.host.close(); this.#drop(seconds) }
      return
    }
    if (this.hold !== null) return
    let best = null, bestD = TRAINERS.talkM
    for (const t of this.roster) {
      if (this.cool.has(t.id) && seconds < this.cool.get(t.id)) continue
      const p = this.pos.get(t.id)
      const d = Math.hypot(feet.x - p.x, feet.z - p.z)
      if (d < bestD) { best = t; bestD = d }
    }
    if (best !== null) this.#offer(best)
  }

  #offer(t) {
    const p = this.pos.get(t.id)
    this.hold = { id: t.id, x: p.x, z: p.z }
    this.screen = new TrainerScreen(this, t)
    this.host.open(this.screen)
  }

  /** The panel is gone without a choice: the trainer walks on and does not stop her again for a while. */
  #drop(seconds) {
    if (this.hold !== null) this.cool.set(this.hold.id, seconds + TRAINERS.coolS)
    this.screen = null
    this.hold = null
  }

  #release() {
    this.screen = null
    this.hold = null
    this.trade = null
  }

  leave(t) {
    this.host.close()
    this.#drop(this.now)
    this.cool.set(t.id, this.now + TRAINERS.coolS)
  }

  /** The Fight button: its party come out as the pack. */
  fight(t) {
    const p = this.pos.get(t.id)
    this.host.close()
    this.screen = null
    this.host.fight(encounterOf(t, p.x, p.z))
  }

  startTrade(t) {
    this.host.close()
    this.screen = null
    this.trade = t
  }

  /** The shop counter while she trades with a trainer, else null (shops/host.js update). */
  counter() {
    if (this.trade === null || this.host.busy()) return null
    const p = this.pos.get(this.trade.id)
    return counterOf(this.seed, this.trade, this.host.day(), p.x, p.z, this.feet)
  }

  /** A trainer fight is written back (fight host `done`): a win is remembered, moves her standing by the stance she fought in and pays the spoils; any end lets the trainer walk on. */
  fightDone(result, enc) {
    const t = this.byId.get(enc.trainer)
    if (t === undefined) throw new Error(`Trainers.fightDone: no trainer ${enc.trainer}`)
    const won = result.winner === 'players' && !result.fled
    this.hold = null
    if (!won) {
      this.cool.set(t.id, this.now + TRAINERS.coolS)
      return
    }
    const day = this.host.day()
    this.beatenOn.set(t.id, day)
    this.standings.set(t.id, afterWin(this.standing(t.id), result.stance))
    const spoils = spoilsOf(this.seed, t, day)
    this.host.receive(spoils)
    const noun = (s) => `${s.n} ${s.item}`
    const note = spoils.length > 0 ? `${t.name} pays up: ${spoils.map(noun).join(', ')}.` : `${t.name} has nothing to pay with.`
    this.screen = new TrainerScreen(this, t)
    this.screen.notes = wrap(note)
    this.hold = { id: t.id, x: this.pos.get(t.id).x, z: this.pos.get(t.id).z }
    this.host.open(this.screen)
  }

  /** The wild-creature renderer's provider: the party of every trainer near her, trailing it. */
  list(out = []) {
    out.length = 0
    for (const t of this.roster) {
      const p = this.pos.get(t.id)
      if (Math.hypot(p.x - this.feet.x, p.z - this.feet.z) > NEAR_M) continue
      const fx = Math.sin(p.heading), fz = Math.cos(p.heading)
      t.party.forEach((m, i) => {
        const [back, side] = BEHIND[i]
        out.push({
          id: `${t.id}:${i}`, species: m.form, tier: m.tier, level: m.level,
          x: p.x - fx * back + fz * side, z: p.z - fz * back - fx * side, heading: p.heading,
          state: this.hold !== null && this.hold.id === t.id ? 'noticed' : p.moving ? 'patrol' : 'idle',
        })
      })
    }
    return out
  }

  /** The townsfolk renderer's provider: { id, body, x, z, heading, moving, speed } of each trainer near her, `heading` in the folk's own convention. */
  guests(out = []) {
    out.length = 0
    for (const t of this.roster) {
      const p = this.pos.get(t.id)
      if (Math.hypot(p.x - this.feet.x, p.z - this.feet.z) > NEAR_M) continue
      out.push({ id: t.id, body: t.body, x: p.x, z: p.z, heading: p.heading - Math.PI / 2, moving: p.moving, speed: t.speed })
    }
    return out
  }
}
