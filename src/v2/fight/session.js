// One fight from the wrist: what the panel shows and what each button does, over src/pocket's FieldFight (combat.md, Where a
// fight happens). Renderer-free: the panel draws `view()` and sends a hit button's id to `press()`; the controller moves the
// bodies and feeds `update()` while she kneels or runs. scripts/check-fight.mjs plays it headless.

import { startFight } from '../../pocket/combat.js'
import { FieldFight, menu } from '../../pocket/field.js'
import { POTIONS } from '../../pocket/items/data.js'
import { fighter } from '../../pocket/stats.js'

export const COIN_PER_WIN = 6 // coins for a win at danger 0; the encounter's rewardMul scales it
export const BUTTONS = 12 // two columns of six on the panel

const FIGHT_ITEMS = POTIONS.filter((p) => (p.use.where === 'fight' || p.use.where === 'both') && (p.use.on === 'creature' || p.use.on === 'wild') && p.use.effects.every((e) => e.k !== 'revive' && e.k !== 'stamina'))
const ELEMENT_NOTE = (x) => (x > 1 ? ' (strong)' : x < 1 ? ' (weak)' : '')

export class FightSession {
  /**
   * `party` her Party; `enc` the encounter event (pack of { id, form, level }, rewardMul, x, z); `seed` the fight's; `day` the in-world day; `playerHp` her HP now;
   * `stock` { count(id), take(id) } her potions; `you` her { x, z }; `callbacks` { events(list), hurt(n) }.
   */
  constructor({ party, enc, seed, day, playerHp, stock, you, callbacks }) {
    this.party = party
    this.enc = enc
    this.stock = stock
    this.cb = callbacks
    party.rotate(day)
    this.wild = enc.pack.map((p) => fighter(p.id, p.form, p.level))
    const out = party.out(3)
    this.fight = startFight({
      seed,
      players: [{ id: 'you', side: 'A', stance: 'noble', freeSlot: party.free > 0, six: party.six(), out }],
      wild: this.wild,
    })
    this.fight.players.get('you').hp = playerHp
    this.ff = new FieldFight({ fight: this.fight, pid: 'you', at: you })
    this.stance = 'noble'
    this.mode = 'root' // root | target | swap | item | itemTarget | kneel | chase | over | done
    this.cursor = 0
    this.actions = {}
    this.pending = null
    this.notes = ['A fight begins.']
    this.result = null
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
    return menu(this.fight, 'you')
  }

  #note(text) {
    this.notes.push(text)
    if (this.notes.length > 4) this.notes.shift()
  }

  #say(e) {
    const n = (id) => this.name(id)
    switch (e.type) {
      case 'hit': return `${n(e.id)} uses ${e.move} on ${n(e.target)}: ${e.damage}${ELEMENT_NOTE(e.x)}`
      case 'disobey': return `${n(e.id)} ignores you`
      case 'miss': return `${n(e.id)} misses`
      case 'fizzle': return `${n(e.id)}'s ${e.move} fizzles`
      case 'effect': return `${n(e.id)}'s ${e.move} takes hold`
      case 'hold': return `${n(e.id)} holds back`
      case 'swap': return `${n(e.in)} steps in for ${n(e.id)}`
      case 'item': return `${e.item} on ${n(e.target)}`
      case 'spent': return `${n(e.id)} is spent`
      case 'fled': return `${n(e.id)} runs off`
      case 'feared': return `${n(e.id)} is too frightened to fight`
      case 'tamed': return `${n(e.id)} joins you (${Math.round(e.chance * 100)}%)`
      case 'tame-failed': return `${n(e.id)} breaks away and strikes you`
      case 'tame-refused': return 'Your Pocket has no free slot'
      case 'tame-missed': return 'It slipped away'
      case 'hit-player': return `${n(e.id)} strikes you: ${e.damage}`
      case 'hit-you': return `${n(e.id)} catches you: ${e.damage}`
      case 'blackout': return 'You black out'
      case 'player-fled': return 'You run'
      case 'escaped': return `${n(e.id)} loses you`
      case 'over': return e.winner === 'players' ? 'The fight is won' : 'The fight is lost'
      default: return null
    }
  }

  #take(events) {
    const you = this.fight.players.get('you')
    for (const e of events) {
      const s = this.#say(e)
      if (s !== null) this.#note(s)
      if (e.type === 'hit-you') you.hp = Math.max(0, you.hp - e.damage)
      if (e.type === 'hit-player' || e.type === 'hit-you') this.cb.hurt(e.damage)
    }
    this.cb.events(events)
  }

  /** She left the place (a door, a cave, the Fold): the fight ends as a flight, whatever the phase. */
  retreat() {
    if (this.mode === 'over' || this.mode === 'done') return
    this.fight.players.get('you').fled = true
    this.ff.phase = 'over'
    this.#over()
    this.mode = 'done'
  }

  /** Mode follows the field fight's phase after anything that can end a round. */
  #sync() {
    const p = this.ff.phase
    if (p === 'over') return this.#over()
    this.mode = p === 'kneel' ? 'kneel' : p === 'chase' ? 'chase' : 'root'
    this.cursor = 0
    this.actions = {}
    this.pending = null
  }

  #over() {
    const res = this.ff.result()
    const settled = this.party.settle(this.fight, res, this.wild)
    const won = res.winner === 'players' && !res.fled
    const coins = won ? Math.round(COIN_PER_WIN * this.enc.rewardMul) : 0
    this.result = { ...res, ...settled, coins, hp: this.fight.players.get('you').hp, stance: this.fight.players.get('you').stance }
    if (settled.tamed !== null) this.#note(`${this.party.get(settled.tamed).form} is yours`)
    for (const l of settled.levels) this.#note(`${this.party.get(l.id).form} reaches level ${l.to}`)
    if (coins > 0) this.#note(`${coins} coin`)
    this.mode = 'over'
  }

  #submit() {
    const used = Object.values(this.actions).filter((a) => a.kind === 'item')
    for (const a of used) this.stock.take(a.item)
    const events = this.ff.choose({ stance: this.stance, actions: this.actions })
    this.#take(events)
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
      const r = c.side === 'wild' ? f.wildRespect.get(c.id).get('you') : c.respect
      lines.push({ text: `${c.form}  L${c.level}   ${c.hp}/${c.maxHp}   R ${Math.round(r)}`, frac: c.hp / c.maxHp, side: c.side === 'wild' ? 'wild' : 'own' })
    }
    const you = f.players.get('you')
    const base = { lines, notes: [...this.notes], hp: you.hp }
    if (this.mode === 'over') return { ...base, title: this.result.fled ? 'You got away' : this.result.winner === 'players' ? 'Won' : 'Lost', buttons: [{ id: 'done', label: 'Continue', detail: '', enabled: true }] }
    if (this.mode === 'kneel') return { ...base, title: 'Taming', notes: [`Walk up to the ${this.name(this.ff.target)} and kneel`], buttons: [{ id: 'cancel', label: 'Not yet', detail: '', enabled: true }] }
    if (this.mode === 'chase') return { ...base, title: 'Run', buttons: [] }
    return { ...base, ...this.#picking() }
  }

  #picking() {
    const m = this.#menu()
    const btn = (id, label, detail = '', enabled = true) => ({ id, label, detail, enabled })
    const back = btn('back', 'Back')
    if (this.mode === 'target') return { title: 'Target', buttons: [...m.foes.map((id) => btn(`tgt:${id}`, this.name(id))), back] }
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
      if (this.cursor > 0) buttons.push(btn('back', 'Back'))
    } else buttons.push(btn('brace', 'Brace', 'nothing is out'))
    if (m.refill.length > 0 && this.#bench().length > 0 && !(m.refill[0] in this.actions)) buttons.push(btn('fill', 'Fill the gap'))
    buttons.push(btn('stance', this.stance === 'noble' ? 'Noble' : 'Ruthless', 'stance'))
    buttons.push(this.enc.trainer !== undefined ? btn('tame', 'Tame', 'not theirs', false) : m.tame.legal ? btn('tame', 'Tame', `${Math.round(m.tame.chance * 100)}%`) : btn('tame', 'Tame', m.tame.why, false))
    buttons.push(m.flee.legal ? btn('flee', 'Flee') : btn('flee', 'Flee', m.flee.why, false))
    return { title: cur ? `${this.name(cur.id)}: your order` : 'Your move', buttons }
  }

  #bench() {
    const spoken = new Set(Object.values(this.actions).filter((a) => a.kind === 'swap').map((a) => a.in))
    return [...this.fight.creatures.values()].filter((c) => c.owner === 'you' && !c.out && !c.gone && c.hp >= 1 && !spoken.has(c.id)).map((c) => c.id)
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
