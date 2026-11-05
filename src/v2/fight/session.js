// One fight from the wrist: what the panel shows and what each button does, over src/pocket's FieldFight (combat.md, Where a
// fight happens). Renderer-free: the panel draws `view()` and sends a hit button's id to `press()`; the controller moves the
// bodies and feeds `update()` while she kneels or runs. scripts/check-fight.mjs plays it headless.

import { joinWild, sendNext, startFight, trainerPotion } from '../../pocket/combat.js'
import { FieldFight, menu } from '../../pocket/field.js'
import { SIDE_MAX, joiner } from '../../pocket/gather.js'
import { POTIONS } from '../../pocket/items/data.js'
import { allyFighter, wildFighter } from '../../pocket/stats.js'

export const COIN_PER_WIN = 6 // coins for a win at danger 0; the encounter's rewardMul scales it
export const BUTTONS = 12 // two columns of six on the panel

const FIGHT_ITEMS = POTIONS.filter((p) => (p.use.where === 'fight' || p.use.where === 'both') && (p.use.on === 'creature' || p.use.on === 'wild') && p.use.effects.every((e) => e.k !== 'revive' && e.k !== 'stamina'))
const ELEMENT_NOTE = (x) => (x > 1 ? ' (strong)' : x < 1 ? ' (weak)' : '')
// The statuses a move's rider inflicts (combat.js), as they read in the notes.
const STATUSES = { burn: 'burning', poison: 'poisoned', chill: 'chilled', sunder: 'sundered', blind: 'blinded', root: 'rooted', soaked: 'soaked' }
const STATUS_NOTE = (k) => {
  if (!(k in STATUSES)) throw new Error(`fight notes: no status ${k}`)
  return STATUSES[k]
}

/** Her six, as the roster a shared fight's start or join event carries: a creature is (id, form, level) with its HP, Respect and its four moves' names. `cap` is how many to send out. */
export function rosterOf(party, playerHp, cap = 3) {
  return {
    six: party.six().map((c) => ({ id: c.id, form: c.form, level: c.level, hp: Math.floor(c.hp), respect: c.respect, moves: c.moves.map((m) => m.name) })),
    out: party.out(cap), freeSlot: party.free > 0, hp: Math.floor(playerHp),
  }
}

export class FightSession {
  /**
   * `party` her Party; `enc` the encounter event (pack of { id, form, level }, rewardMul, x, z); `seed` the fight's; `day` the in-world day; `playerHp` her HP now;
   * `stock` { count(id), take(id) } her potions; `you` her { x, z }; `callbacks` { events(list), hurt(n), nearby(), joined(c) } (`nearby` the strangers near the fight, nearest first, `joined` one came). `shared`, for a fight the relay holds:
   * { sf, pid, publish(pick), kneel(on), leave() } -- the SharedFight she is in (its fight already has her), her id in it, and the wire; her rounds then land in `landed()`.
   */
  constructor({ party, enc, seed, day, playerHp, stock, you, callbacks, shared = null }) {
    this.party = party
    this.enc = enc
    this.stock = stock
    this.cb = callbacks
    this.shared = shared
    this.potions = enc.potions ?? 0
    this.pid = shared ? shared.pid : 'you'
    party.rotate(day)
    if (shared) this.fight = shared.sf.fight
    else {
      this.fight = startFight({
        seed,
        players: [{ id: 'you', side: 'A', stance: 'noble', freeSlot: party.free > 0 && !enc.corrupt, six: party.six(), out: party.out(enc.pack.filter((p) => !p.reserve).length) }],
        wild: enc.pack.filter((p) => !p.reserve).map(wildFighter),
        reserve: enc.pack.filter((p) => p.reserve).map(wildFighter),
        allies: (enc.allies ?? []).map(allyFighter),
        pinned: enc.pinned === true,
        corrupt: !!enc.corrupt,
        sharp: enc.gate === true || enc.trainerN !== undefined,
      })
      this.fight.players.get('you').hp = playerHp
    }
    this.ff = new FieldFight({ fight: this.fight, pid: this.pid, at: you, resolve: shared ? (pid, pick) => shared.publish(pick) : null })
    this.stance = 'noble'
    this.mode = 'root' // root | target | swap | call | item | itemTarget | kneel | chase | over | done
    this.cursor = 0
    this.actions = {}
    this.calls = []
    this.pending = null
    this.notes = [enc.line ?? 'A fight begins.']
    this.result = null
    if (shared === null && party.creatures.size > 0 && party.out(1).length === 0) this.#sentHome()
  }

  // Creatures but none not fainted: she has nothing to fight with, and the fight ends as it opens in a blackout.
  #sentHome() {
    const you = this.fight.players.get(this.pid)
    you.hp = 0
    you.present = false
    this.#take([{ type: 'blackout', player: this.pid }])
    this.ff.phase = 'over'
    this.#over()
  }

  /** Every wild creature the fight has held, drawn in or not. */
  get wild() {
    return [...this.fight.creatures.values()].filter((c) => c.side === 'wild')
  }

  get phase() {
    return this.ff.phase
  }

  get done() {
    return this.mode === 'done'
  }

  name(id) {
    const c = this.fight.creatures.get(id)
    if (!c) throw new Error(`FightSession: no creature ${id}`)
    return c.form
  }

  #menu() {
    return menu(this.fight, this.pid)
  }

  #note(text) {
    this.notes.push(text)
    if (this.notes.length > 4) this.notes.shift()
  }

  #say(e) {
    const n = (id) => this.name(id)
    switch (e.type) {
      case 'hit': return `${n(e.id)} uses ${e.move} on ${n(e.target)}: ${e.damage}${e.crit ? ', a telling blow' : ''}${ELEMENT_NOTE(e.x)}`
      case 'status': return `${n(e.target)} is ${STATUS_NOTE(e.status)}${e.stacks > 1 ? ` (x${e.stacks})` : ''}`
      case 'shatter': return `${n(e.id)}'s ${e.move} shatters the chilled ${n(e.target)}`
      case 'douse': return `${n(e.id)}'s ${e.move} douses the burn on ${n(e.target)}`
      case 'fan': return `${n(e.id)}'s gust fans the flames on ${n(e.target)}: ${e.damage}`
      case 'reflect': return `${n(e.id)}'s ward turns the blow back on ${n(e.target)}: ${e.damage}`
      case 'exposed': return `${n(e.id)}'s ${e.move} finds the marked gap, a telling blow`
      case 'stage': return e.to === e.from ? `${n(e.target)}'s ${e.stat === 'atk' ? 'attack' : 'defence'} can't go ${e.to > 0 ? 'higher' : 'lower'}` : `${n(e.target)}'s ${e.stat === 'atk' ? 'attack' : 'defence'} ${e.to > e.from ? 'rises' : 'falls'} (${e.to > 0 ? '+' : ''}${e.to})`
      case 'dread': return `${n(e.target)} is blind and shaking`
      case 'dot': return `${n(e.id)} suffers the ${e.status}: ${e.damage}`
      case 'disobey': return `${n(e.id)} ignores you`
      case 'miss': return `${n(e.id)} misses`
      case 'fizzle': return `${n(e.id)}'s ${e.move} fizzles`
      case 'effect': return e.effect === 'sleep' ? `${n(e.id)} uses ${e.move}` : `${n(e.id)}'s ${e.move} takes hold`
      case 'sleep': return `${n(e.target)} drifts off to sleep`
      case 'resist': return `${n(e.target)} is wide awake and shrugs off ${e.move}`
      case 'asleep': return `${n(e.id)} sleeps on`
      case 'wake': return e.cause === 'hit' ? `${n(e.id)} jolts awake` : `${n(e.id)} wakes up`
      case 'hold': return `${n(e.id)} holds back`
      case 'swap': return `${n(e.in)} steps in for ${n(e.id)}`
      case 'item': return `${e.item} on ${n(e.target)}`
      case 'spent': return `${n(e.id)} is spent`
      case 'sent-out': return `${n(e.id)} comes out next`
      case 'joined': return `${n(e.id)} joins the fight`
      case 'potion': return `${n(e.id)} is given a potion`
      case 'called': return `${n(e.id)} comes out`
      case 'fled': return `${n(e.id)} runs off`
      case 'feared': return `${n(e.id)} is too frightened to fight`
      case 'tamed': return e.player === this.pid ? `${n(e.id)} joins you (${Math.round(e.chance * 100)}%)` : `${n(e.id)} is tamed by another`
      case 'tame-failed': return e.player === this.pid ? `${n(e.id)} breaks away and strikes you` : `${n(e.id)} breaks away from another`
      case 'tame-refused': return e.player === this.pid ? (e.why === 'corrupt' ? "The corruption won't let go of it" : 'Your Pocket has no free slot') : null
      case 'tame-missed': return e.player === this.pid ? 'It slipped away' : null
      case 'hit-player': return e.player === this.pid ? `${n(e.id)} strikes you: ${e.damage}` : `${n(e.id)} strikes another: ${e.damage}`
      case 'hit-you': return `${n(e.id)} catches you: ${e.damage}`
      case 'blackout': return e.player === this.pid ? 'You black out' : 'Another blacks out'
      case 'player-fled': return e.player === this.pid ? 'You run' : 'Another runs'
      case 'escaped': return `${n(e.id)} loses you`
      case 'over': return e.winner === 'players' ? 'The fight is won' : 'The fight is lost'
      default: return null
    }
  }

  #take(events) {
    const you = this.fight.players.get(this.pid)
    for (const e of events) {
      const s = this.#say(e)
      if (s !== null) this.#note(s)
      if (e.type === 'hit-you') you.hp = Math.max(0, you.hp - e.damage)
      if ((e.type === 'hit-player' && e.player === this.pid) || e.type === 'hit-you') this.cb.hurt(e.damage)
    }
    this.cb.events(events)
  }

  /** She left the place (a door, a cave, the Fold): the fight ends as a flight, whatever the phase. */
  retreat() {
    if (this.mode === 'over' || this.mode === 'done') return
    if (this.shared) this.shared.leave()
    else this.fight.players.get(this.pid).fled = true
    this.ff.phase = 'over'
    this.#over(this.shared !== null)
    this.mode = 'done'
  }

  /**
   * A shared fight's events reached this client: her creatures' news in the notes, and if a round resolved (or she is out of it) the wrist
   * comes back. `resolved` is SharedFight.apply's.
   */
  landed(events, resolved) {
    this.#take(events)
    if (this.mode === 'over' || this.mode === 'done') return
    if (!resolved && this.fight.players.get(this.pid).present) return
    this.ff.landed(events)
    this.#sync()
  }

  /** Mode follows the field fight's phase after anything that can end a round. */
  #sync() {
    const p = this.ff.phase
    if (p === 'over') return this.#over()
    const was = this.mode
    this.mode = p === 'kneel' ? 'kneel' : p === 'chase' ? 'chase' : p === 'wait' ? 'wait' : 'root'
    if (this.shared && (was === 'kneel') !== (this.mode === 'kneel') && this.mode !== 'wait') this.shared.kneel(this.mode === 'kneel')
    this.cursor = 0
    this.actions = {}
    this.calls = []
    this.pending = null
  }

  // After a round of a local fight: a trainer sends more to a field they are outnumbered on; the wild may draw a stranger. A quest's foe comes alone.
  #gather() {
    if (this.shared !== null || this.ff.phase !== 'pick' || this.enc.quest !== undefined) return
    const creatures = [...this.fight.creatures.values()]
    const mine = creatures.filter((c) => c.owner === this.pid && c.out), foes = creatures.filter((c) => c.side === 'wild' && c.out)
    if (mine.length === 0) return
    if (this.enc.trainerN !== undefined || this.enc.gate === true) {
      const sent = mine.length > foes.length ? sendNext(this.fight) : null
      if (sent !== null) this.#take([sent])
      const potion = this.potions > 0 ? trainerPotion(this.fight) : null
      if (potion !== null) { this.potions--; this.#take([potion]) }
      return
    }
    const top = Math.max(...mine.map((c) => c.level))
    const c = joiner(this.fight.seed, this.fight.round, this.cb.nearby().filter((q) => !this.fight.creatures.has(q.id)), top, mine.length, foes.length, creatures.filter((c) => c.side === 'wild').length)
    if (c === null) return
    const joined = joinWild(this.fight, wildFighter(c))
    this.cb.joined(c)
    this.#take([joined])
  }

  // `fled` says she left a shared fight that goes on without her: it is a flight, whatever combat.js has her down as yet.
  #over(fled = false) {
    const res = { ...this.ff.result(), ...(fled ? { fled: true } : {}) }
    const settled = this.party.settle(this.fight, res, this.wild, this.pid, this.enc.xpMul)
    const won = res.winner === 'players' && !res.fled
    const coins = won ? Math.round(COIN_PER_WIN * this.enc.rewardMul) : 0
    this.result = { ...res, ...settled, coins, hp: this.fight.players.get(this.pid).hp, stance: this.fight.players.get(this.pid).stance }
    if (settled.tamed !== null) this.#note(`${this.party.get(settled.tamed).form} is yours`)
    for (const l of settled.levels) this.#note(`${this.party.get(l.id).form} reaches level ${l.to}`)
    if (coins > 0) this.#note(`${coins} coin`)
    this.mode = 'over'
  }

  #submit() {
    const used = Object.values(this.actions).filter((a) => a.kind === 'item')
    for (const a of used) this.stock.take(a.item)
    const events = this.ff.choose({ stance: this.stance, actions: this.actions, calls: this.calls })
    this.#take(events)
    this.#gather()
    this.#sync()
  }

  #advance() {
    this.cursor++
    this.pending = null
    this.mode = 'root'
    if (this.cursor >= this.#menu().creatures.length) this.#submit()
  }

  /** One frame of kneeling or running: see FieldFight.update. */
  update(dt, ctx) {
    if (this.ff.phase !== 'kneel' && this.ff.phase !== 'chase') return
    this.#take(this.ff.update(dt, ctx))
    this.#sync()
  }

  /** The panel's model: { title, lines: [{ text, frac, side }], notes, buttons: [{ id, label, detail, enabled }] }. */
  view() {
    const f = this.fight
    const lines = []
    for (const c of f.creatures.values()) {
      if (!c.out) continue
      const r = c.side === 'wild' ? f.wildRespect.get(c.id).get(this.pid) : c.respect
      lines.push({ text: `${c.form}  L${c.level}   ${c.hp}/${c.maxHp}   R ${Math.round(r)}`, frac: c.hp / c.maxHp, side: c.side === 'wild' ? 'wild' : 'own' })
    }
    const you = f.players.get(this.pid)
    const base = { lines, notes: [...this.notes], hp: you.hp }
    if (this.mode === 'over') return { ...base, title: this.result.fled ? 'You got away' : this.result.winner === 'players' ? 'Won' : 'Lost', buttons: [{ id: 'done', label: 'Continue', detail: '', enabled: true }] }
    if (this.mode === 'kneel') return { ...base, title: 'Taming', notes: [`Walk up to the ${this.name(this.ff.target)} and kneel`], buttons: [{ id: 'cancel', label: 'Not yet', detail: '', enabled: true }] }
    if (this.mode === 'chase') return { ...base, title: 'Run', buttons: [] }
    if (this.mode === 'wait') return { ...base, title: 'Waiting', notes: [...this.notes, 'The others are choosing'], buttons: [] }
    return { ...base, ...this.#picking() }
  }

  #picking() {
    const m = this.#menu()
    const btn = (id, label, detail = '', enabled = true) => ({ id, label, detail, enabled })
    const back = btn('back', 'Back')
    if (this.mode === 'target') return { title: 'Target', buttons: [...m.foes.map((id) => btn(`tgt:${id}`, this.name(id))), back] }
    if (this.mode === 'call') return { title: 'Call out', buttons: [...this.#callable(m).map((id) => btn(`call:${id}`, this.name(id), `${this.fight.creatures.get(id).hp} HP`)), back] }
    if (this.mode === 'swap') return { title: 'Send in', buttons: [...this.#bench().map((id) => btn(`in:${id}`, this.name(id), `${this.fight.creatures.get(id).hp} HP`)), back] }
    if (this.mode === 'item') return { title: 'Item', buttons: [...FIGHT_ITEMS.filter((p) => this.stock.count(p.id) > 0).map((p) => btn(`item:${p.id}`, p.name, `x${this.stock.count(p.id)}`)), back] }
    if (this.mode === 'itemTarget') {
      const ids = this.pending.on === 'wild' ? m.foes : m.creatures.map((c) => c.id)
      return { title: 'On whom', buttons: [...ids.map((id) => btn(`tgt:${id}`, this.name(id))), back] }
    }
    const cur = m.creatures[this.cursor]
    const buttons = []
    if (cur) {
      for (const mv of cur.moves) {
        const aimed = mv.target === 'ally' ? m.creatures.length > 1 : m.foes.length > 0
        buttons.push(btn(`move:${mv.name}`, mv.name, `${mv.element}  ${mv.cost}`, mv.legal && (mv.target === 'self' || aimed)))
      }
      buttons.push(btn('hold', 'Hold', 'rest'))
      buttons.push(btn('swap', 'Swap', cur.swap.length ? '' : 'none', this.#bench().length > 0 && cur.swap.length > 0))
      buttons.push(btn('item', 'Item', '', FIGHT_ITEMS.some((p) => this.stock.count(p.id) > 0)))
      if (this.cursor === 0) buttons.push(btn('call', 'Call out', this.calls.length ? `+${this.calls.length}` : '', this.#callable(m).length > 0))
      else buttons.push(btn('back', 'Back'))
    } else buttons.push(btn('brace', 'Brace', 'nothing is out'))
    if (m.refill.length > 0 && this.#bench().length > 0 && !(m.refill[0] in this.actions)) buttons.push(btn('fill', 'Fill the gap'))
    buttons.push(btn('stance', this.stance === 'noble' ? 'Noble' : 'Ruthless', 'stance'))
    buttons.push(this.enc.trainer !== undefined ? btn('tame', 'Tame', 'not theirs', false) : m.tame.legal ? btn('tame', 'Tame', `${Math.round(m.tame.chance * 100)}%`) : btn('tame', 'Tame', m.tame.why, false))
    buttons.push(m.flee.legal ? btn('flee', 'Flee') : btn('flee', 'Flee', m.flee.why, false))
    return { title: cur ? `${this.name(cur.id)}: your order` : 'Your move', buttons }
  }

  #callable(m) {
    const out = [...this.fight.creatures.values()].filter((c) => c.side === this.fight.players.get(this.pid).side && c.out).length
    return out + this.calls.length < SIDE_MAX ? this.#bench().filter((id) => m.call.includes(id)) : []
  }

  #bench() {
    const spoken = new Set([...Object.values(this.actions).filter((a) => a.kind === 'swap').map((a) => a.in), ...this.calls])
    return [...this.fight.creatures.values()].filter((c) => c.owner === this.pid && !c.out && !c.gone && c.hp >= 1 && !spoken.has(c.id)).map((c) => c.id)
  }

  /** A button of `view()` pressed. Throws on an id the view did not offer. */
  press(id) {
    const offered = this.view().buttons.find((b) => b.id === id)
    if (!offered || !offered.enabled) throw new Error(`FightSession.press: ${id} is not on offer`)
    const m = this.#menu()
    const cur = m.creatures[this.cursor]
    if (id === 'done') { this.mode = 'done'; return }
    if (id === 'cancel') { this.ff.cancelTame(); this.#sync(); return }
    if (id === 'back') {
      if (this.mode === 'root') { this.cursor--; delete this.actions[m.creatures[this.cursor].id] } else this.mode = this.mode === 'itemTarget' ? 'item' : 'root'
      return
    }
    if (id === 'stance') { this.stance = this.stance === 'noble' ? 'ruthless' : 'noble'; return }
    if (id === 'tame') { this.#take(this.ff.choose({ tame: m.tame.target })); this.#sync(); return }
    if (id === 'flee') { this.#take(this.ff.choose({ flee: true })); this.#sync(); return }
    if (id === 'brace') { this.#submit(); return }
    if (id === 'hold') { this.actions[cur.id] = { kind: 'hold' }; this.#advance(); return }
    if (id === 'swap' || id === 'fill') { this.pending = { swap: id === 'fill' ? m.refill[0] : cur.id }; this.mode = 'swap'; return }
    if (id === 'item') { this.mode = 'item'; return }
    if (id === 'call') { this.mode = 'call'; return }
    if (id.startsWith('call:')) { this.calls.push(id.slice(5)); this.mode = 'root'; return }
    if (id.startsWith('in:')) {
      this.actions[this.pending.swap] = { kind: 'swap', in: id.slice(3) }
      if (this.pending.swap === cur?.id) this.#advance()
      else { this.pending = null; this.mode = 'root' }
      return
    }
    if (id.startsWith('item:')) {
      const p = FIGHT_ITEMS.find((x) => x.id === id.slice(5))
      this.pending = { item: p.id, on: p.use.on }
      this.mode = 'itemTarget'
      return
    }
    if (id.startsWith('move:')) {
      const mv = cur.moves.find((x) => x.name === id.slice(5))
      const foes = m.foes
      const allies = m.creatures.map((c) => c.id).filter((c) => c !== cur.id)
      if (mv.target === 'self') this.actions[cur.id] = { kind: 'move', move: mv.name, target: cur.id }
      else if (mv.target === 'foes') this.actions[cur.id] = { kind: 'move', move: mv.name, target: foes[0] }
      else {
        const pool = mv.target === 'ally' ? allies : foes
        if (pool.length === 0) throw new Error(`FightSession.press: ${mv.name} has no target`)
        if (pool.length > 1) { this.pending = { move: mv.name }; this.mode = 'target'; return }
        this.actions[cur.id] = { kind: 'move', move: mv.name, target: pool[0] }
      }
      this.#advance()
      return
    }
    if (id.startsWith('tgt:')) {
      const t = id.slice(4)
      this.actions[cur.id] = this.pending.item ? { kind: 'item', item: this.pending.item, target: t } : { kind: 'move', move: this.pending.move, target: t }
      this.#advance()
      return
    }
    throw new Error(`FightSession.press: unknown button ${id}`)
  }
}
