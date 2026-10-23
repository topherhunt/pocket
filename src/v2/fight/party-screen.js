// The enchanter's table in the Pocket (design/pocket/systems/pocket.md): every creature she holds as a button, two taps swap one of the six with one that waits in the Pocket, and a tapped creature takes a heal or revive potion from her purse. Drawn by FightPanel from view(); renderer-free.
import { POTIONS } from '../../pocket/items/data.js'

const PAGE = 7
// Potions that work on a held creature outside a fight (Party.use applies them).
const TABLE_ITEMS = POTIONS.filter((p) => p.use.where !== 'fight' && p.use.on === 'creature' && p.use.effects.every((e) => e.k === 'heal' || e.k === 'revive'))

export class PartyScreen {
  /** `party` her Party; `stock` { count(id), take(id) } her potions; `enterFold()` or null; `close()` ends the screen. */
  constructor(party, { stock, enterFold, close }) {
    this.party = party
    this.stock = stock
    this.items = false // the potion page for the selected creature
    this.enterFold = enterFold
    this.close = close
    this.selected = null
    this.page = 0
    this.note = 'Tap a creature, then one to swap it with.'
  }

  #held() {
    return [...this.party.creatures.values()]
  }

  #role(c) {
    const p = this.party.pocket
    return p.six.has(c.id) ? (p.walking.has(c.id) ? 'six, walks' : 'six') : 'Pocket'
  }

  /** The potions in her purse that would do something for the selected creature now. */
  #usable() {
    if (this.selected === null) return []
    const c = this.party.get(this.selected)
    return TABLE_ITEMS.filter((p) => this.stock.count(p.id) > 0 && (p.use.effects[0].k === 'revive' ? c.hp === 0 : c.hp > 0 && c.hp < c.maxHp))
  }

  view() {
    const held = this.#held()
    if (this.items) {
      const c = this.party.get(this.selected)
      const buttons = this.#usable().map((p) => ({ id: `use:${p.id}`, label: p.name, detail: `x${this.stock.count(p.id)}`, enabled: true }))
      buttons.push({ id: 'back', label: 'Back', detail: '', enabled: true })
      return { title: `${c.form}  ${Math.round(c.hp)}/${c.maxHp}`, lines: [], notes: [this.note], buttons }
    }
    const pages = Math.max(1, Math.ceil(held.length / PAGE))
    const buttons = held.slice(this.page * PAGE, (this.page + 1) * PAGE).map((c) => ({ id: `c:${c.id}`, label: `${this.selected === c.id ? '> ' : ''}${c.form} L${c.level}`, detail: `${this.#role(c)}  ${Math.round(c.hp)}/${c.maxHp}`, enabled: true }))
    if (pages > 1) buttons.push({ id: 'more', label: 'More', detail: `${this.page + 1}/${pages}`, enabled: true })
    if (this.#usable().length > 0) buttons.push({ id: 'items', label: 'Items', detail: this.party.get(this.selected).form, enabled: true })
    if (this.enterFold) buttons.push({ id: 'fold', label: 'Visit the Fold', detail: '', enabled: true })
    buttons.push({ id: 'close', label: 'Close', detail: '', enabled: true })
    const lines = held.slice(0, 7).map((c) => ({ text: `${c.form}  L${c.level}   ${Math.round(c.hp)}/${c.maxHp}   R ${Math.round(c.respect)}`, frac: c.hp / c.maxHp, side: 'own' }))
    return { title: `Your Pocket (${held.length}/${this.party.pocket.slots})`, lines, notes: [this.note], buttons }
  }

  press(id) {
    if (!this.view().buttons.some((b) => b.id === id)) throw new Error(`PartyScreen.press: ${id} is not on offer`)
    if (id === 'close') return this.close()
    if (id === 'items') { this.items = true; return }
    if (id === 'back') { this.items = false; return }
    if (id.startsWith('use:')) {
      const p = TABLE_ITEMS.find((x) => x.id === id.slice(4))
      const c = this.party.get(this.selected)
      if (!this.party.use(c.id, p.use.effects[0])) throw new Error(`PartyScreen.press: ${p.id} does nothing for ${c.form}`)
      this.stock.take(p.id)
      this.note = `${c.form} ${p.use.effects[0].k === 'revive' ? 'is back on its feet' : 'is mended'}.`
      this.items = false
      return
    }
    if (id === 'fold') return this.enterFold()
    if (id === 'more') { this.page = (this.page + 1) % Math.ceil(this.#held().length / PAGE); return }
    const to = id.slice(2)
    const six = this.party.pocket.six
    if (this.selected === null || this.selected === to) { this.selected = this.selected === to ? null : to; return }
    const from = this.selected
    if (six.has(from) === six.has(to)) { this.selected = to; return }
    const [out, inn] = six.has(from) ? [from, to] : [to, from]
    this.party.swapIn(out, inn)
    this.selected = null
    this.note = `${this.party.get(inn).form} joins the six; ${this.party.get(out).form} rests in the Pocket.`
  }
}
