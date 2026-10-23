// The town shops at the counter (design/pocket/systems/economy.md §Shops): opens the shop panel when she stands before a keeper's counter indoors, keeps her purse, Pocket slots, each shop's day stock and the inn's mail, and turns a press on the panel into economy.js's rules. main.js feeds it the room each frame and saves `save()`.
//
// Hooks main.js fills (all functions, all optional unless noted):
//   sleep()           required: put her to bed so the clock skips to morning; returns false when no bed is free.
//   healCreatures()   the handler's tending of the creatures she holds; the row reads unavailable until set.
//   retune()          the enchanter's retune of her six; unavailable until set.
//   swapCreatures()   the enchanter's table where creatures swap with the Pocket (E7); unavailable until set.
//   hatch(form), slotsFree()   the alchemist's egg rows (eggs.md): hand her a level-1 hatchling and say whether the Pocket has room for one; unavailable until set.
import THREE from '../../three-instance.js'
import { ITEMS, INN, MIX } from '../../pocket/items/index.js'
import { Pocket } from '../../pocket/pocket.js'
import { hash32 } from '../../sim/score.js'
import { checkBook, collect, deposit, eggName, emptyBook, pickUp } from '../../pocket/egg-book.js'
import { caretaker } from '../../pocket/eggs.js'
import { ShopPanel, PANEL } from './panel.js'
import { START_COINS, TEND_FEE, createPurse, openShop, buy, sell, sellOffers, craftOffers, craftAt, brewables, brewAt, flaskShort, receive, rest, tend, createEnchanter, slotOffer, buySlot, retuneOffer, give, savePurse, loadPurse } from './economy.js'

const REACH = 1.9, LEAVE = 3.2, PAD = 0.8
const TITLE = { innkeeper: 'The inn', alchemist: 'The alchemist', enchanter: 'The enchanter', handler: 'The creature handler', trader: 'The trading post', camp: 'Camp kettle' }
const unavailable = (what) => `${what} is not yet set up here`

export class ShopHost {
  /** `state` is the doc of a previous save() or null for a new game; `health` is her Health; `trust(key)` gives 0-100. */
  constructor(scene, { upload, health, hooks, state = null, trust }) {
    if (typeof hooks.sleep !== 'function') throw new Error('ShopHost: hooks.sleep is required')
    this.health = health
    this.hooks = hooks
    this.trust = trust
    this.panel = new ShopPanel(scene, upload)
    this.restore(state)
    this.shops = new Map()
    this.at = null
    this.tab = 0
    this.page = 0
    this.message = ''
    this.dismissed = false
  }

  /** A saved game's purse, Pocket slots, enchanter counts and mail, or a new game's. */
  restore(state) {
    if (state === null) {
      this.purse = createPurse(START_COINS)
      this.pocket = new Pocket()
      this.sold = {}
      this.mail = []
      this.known = new Set()
      this.eggs = emptyBook()
    } else {
      const { purse, pocket, sold } = loadPurse(state)
      if (!Array.isArray(state.known)) throw new Error('ShopHost.restore: a shop doc carries `known` recipe ids')
      Object.assign(this, { purse, pocket, sold, mail: state.mail.map((m) => ({ ...m })), known: new Set(state.known), eggs: checkBook(state.eggs) })
    }
    this.enchanters = new Map()
    // The item ids chosen at the alchemist's bench for the next brew.
    this.mix = []
  }

  save() {
    return { ...savePurse(this.purse, this.pocket, this.enchanters), mail: this.mail, known: [...this.known], eggs: this.eggs }
  }

  /** Found `[{ item, n }]` (a gather or a loot roll) into the purse: the one item inventory. */
  receive(found) {
    this.purse = receive(this.purse, found)
  }

  /** An egg picked up in the wild, `{ form, seed }`: carried until she leaves it with a keeper. */
  pickUpEgg(egg) {
    this.eggs = pickUp(this.eggs, egg)
  }

  /** The alchemist's egg rows (eggs.md): leave each carried egg for the caretaker's fee, and ask after each egg left here once it is due. */
  eggRows(row) {
    const { key, seed, day } = this.at, h = this.hooks
    const rows = []
    this.eggs.carried.forEach((egg, i) => {
      const keeper = { key, kind: 'alchemist', seed: hash32(seed, 6317) }
      rows.push(row(`Leave the ${eggName(egg)}`, caretaker(keeper.kind, keeper.seed).fee, true, () => {
        const { book, left } = deposit(this.eggs, i, keeper, this.trust(key), day)
        this.eggs = book
        this.purse = give(this.purse, {}, -left.fee)
        this.message = `The alchemist reads it: a ${egg.form} egg, ready on day ${left.due}.`
      }))
    })
    this.eggs.left.forEach((l, i) => {
      if (l.keeper !== key) return
      const ready = day >= l.due
      const room = h.hatch && h.slotsFree ? (l.outcome === 'kept' || l.outcome === 'failed' || h.slotsFree() >= 1 ? true : 'no room in your Pocket') : 'not yet'
      rows.push(row(`Ask after the ${eggName(l.egg)}`, 0, ready ? room : `due day ${l.due}`, () => {
        const got = collect(this.eggs, i, day)
        this.eggs = got.book
        if (got.hatchling !== null) h.hatch(got.hatchling)
        this.message = got.outcome === 'hatched' ? `A ${got.hatchling} hatchling, waiting.` : got.outcome === 'swapped' ? `A ${got.hatchling} hatchling, handed over as yours.` : got.outcome === 'kept' ? 'They will not give it back.' : 'It never hatched.'
      }))
    })
    return rows
  }

  /** A letter for the inn's mail table (the quest engine's `letter-given`): { from, text }. */
  deliver(letter) {
    this.mail.push({ from: letter.from, text: letter.text })
  }

  get open() {
    return this.panel.open
  }

  get mesh() {
    return this.panel.mesh
  }

  get role() {
    return this.at.role
  }

  /** The shop stock of the counter she is at today. */
  shop() {
    const { key, role, biome, day } = this.at
    const have = this.shops.get(key)
    if (have && have.day === day) return have.shop
    const shop = openShop(role, { seed: hash32(this.at.seed, 6311), day, trust: this.trust(key), biome })
    this.shops.set(key, { day, shop })
    return shop
  }

  enchanter() {
    const { key, seed } = this.at
    if (!this.enchanters.has(key)) {
      const e = createEnchanter(seed)
      e.sold = this.sold[key] ?? 0
      this.enchanters.set(key, e)
    }
    return this.enchanters.get(key)
  }

  /**
   * Once a frame. `at` is null outdoors or in a house without a counter; else `{ key, role, seed, biome, day, counter: {x, z, hx}, toward: {x, z} }` in world metres, `toward` the unit vector from the counter to the customer's side. `feet`, `head` (Vector3) and `scale` are hers; `held` is true while sleep or death has her.
   */
  update(at, feet, head, scale, held) {
    if (at === null || held) {
      this.at = null
      this.mix = []
      this.dismissed = false
      if (this.open) this.panel.hide()
      return
    }
    const same = this.at !== null && this.at.key === at.key
    this.at = at
    const dx = feet.x - at.counter.x, dz = feet.z - at.counter.z
    const along = (dx * at.toward.x + dz * at.toward.z) / scale
    const across = Math.abs(dx * at.toward.z - dz * at.toward.x) / scale
    const near = along > 0 && along < REACH && across < at.counter.hx + PAD
    if (this.open) {
      if (!near && (along > LEAVE || along < 0 || across > at.counter.hx + PAD + 1)) this.panel.hide()
      return
    }
    if (!near) {
      this.dismissed = false
      return
    }
    if (this.dismissed) return
    if (!same) { this.tab = 0; this.page = 0; this.message = '' }
    const dir = new THREE.Vector3(at.toward.x, 0, at.toward.z)
    const pos = new THREE.Vector3(at.counter.x, head.y - 0.2 * scale, at.counter.z).addScaledVector(dir, 0.35 * scale)
    this.panel.show(this.model(), pos, new THREE.Vector3(head.x, pos.y, head.z), scale)
  }

  tabs() {
    if (this.role === 'camp') return ['Brew']
    const t = ['Buy', 'Sell']
    if (this.role !== 'trader') t.push('Services')
    if (this.role === 'innkeeper') t.push(`Mail${this.mail.length ? ` ${this.mail.length}` : ''}`)
    if (this.role === 'alchemist') t.push('Brew')
    return t
  }

  /** Every row of the current tab: { label, detail, price, enabled, act }, `act` run when pressed (it throws only on a bug; refusals set the message). */
  allRows() {
    const p = this.purse, tab = this.tabs()[this.tab].split(' ')[0]
    if (tab === 'Brew') return this.brewRows()
    const s = this.shop()
    if (tab === 'Buy') return s.stock.map((e) => ({ icon: e.id, label: ITEMS[e.id].name, detail: `x${e.n}`, price: e.price, enabled: e.price <= p.coins, act: () => this.set(buy(p, s, e.id), `Bought ${ITEMS[e.id].name}.`) }))
    if (tab === 'Sell') return sellOffers(p, s).map((o) => ({ icon: o.id, label: ITEMS[o.id].name, detail: `x${o.n}`, price: o.price, enabled: true, act: () => this.set(sell(p, s, o.id), `Sold ${ITEMS[o.id].name}.`) }))
    if (tab === 'Mail') return this.mail.map((m, i) => ({ label: `From ${m.from}`, detail: 'read', price: null, enabled: true, act: () => { this.message = m.text; this.mail.splice(i, 1) } }))
    return this.serviceRows()
  }

  /** The alchemist's bench (brewing.md): the first row brews the chosen mix, the second empties it, the rest add one more of a brewable she holds. */
  brewRows() {
    const p = this.purse, mix = this.mix
    const names = mix.map((id) => ITEMS[id].name).join(', ')
    const ready = mix.length >= MIX.min
    const rows = [
      { icon: null, label: mix.length === 0 ? 'Brew: pick 2-4 ingredients below' : `Brew: ${names}`, detail: ready ? '' : `needs ${MIX.min}-${MIX.max}`, price: null, enabled: ready, act: () => this.brewNow() },
      { icon: null, label: 'Empty the mix', detail: '', price: null, enabled: mix.length > 0, act: () => { this.mix = []; this.message = 'The bench is clear.' } },
    ]
    for (const id of brewables(p)) {
      const left = p.items[id] - mix.filter((m) => m === id).length
      if (left > 0) rows.push({ icon: id, label: ITEMS[id].name, detail: `x${left}`, price: null, enabled: mix.length < MIX.max, act: () => { this.mix.push(id); this.message = '' } })
    }
    return rows
  }

  brewNow() {
    const mix = this.mix
    if (flaskShort(this.purse, mix, this.known)) {
      this.message = 'A liquid brew needs a flask.'
      return
    }
    const { purse, known, result } = brewAt(this.purse, mix, this.known)
    this.purse = purse
    this.known = known
    this.mix = []
    if (result.ok) this.message = `Brewed ${ITEMS[result.product].name}${result.discovered ? ' -- a new recipe' : ''}.`
    else if (result.reason === 'untaught') this.message = `The mix is right, but nobody has shown you how. ${result.hint}.`
    else this.message = `Sludge. It smells of ${result.smell.join(' and ')}.`
  }

  serviceRows() {
    const p = this.purse, h = this.hooks
    const row = (label, fee, ok, act) => ({ label, detail: ok === true ? '' : ok, price: fee, enabled: ok === true && fee <= p.coins, act })
    if (this.role === 'innkeeper') return [row('Rent a room, sleep to morning', INN.room, true, () => this.rentRoom())]
    if (this.role === 'handler') return [row('Tend your creatures to full health', TEND_FEE, h.healCreatures ? true : 'not yet', () => { this.purse = tend(p); h.healCreatures(); this.message = 'Your creatures are tended.' })]
    if (this.role === 'alchemist') return [...craftOffers(p).map((o) => row(`Craft ${ITEMS[o.product].name}`, o.fee, o.missing.length === 0 ? true : `needs ${o.missing.map((i) => ITEMS[i].name).join(', ')}`, () => { this.purse = craftAt(p, o.id); this.message = `Crafted ${ITEMS[o.product].name}.` })), ...this.eggRows(row)]
    const en = this.enchanter(), slot = slotOffer(this.pocket, en), retune = retuneOffer(en)
    return [
      row(`Add a Pocket slot (${this.pocket.slots} now)`, slot.fee, slot.left ? true : 'none left here', () => { this.purse = buySlot(p, this.pocket, en); this.sold[this.at.key] = en.sold; this.message = 'Your Pocket has another slot.' }),
      row('Retune your six', retune, h.retune ? true : 'not yet', () => { this.purse = give(p, {}, -retune); h.retune(); this.message = 'Retuned.' }),
      row('Swap creatures with your Pocket', 0, h.swapCreatures ? true : 'not yet', () => h.swapCreatures()),
    ]
  }

  rentRoom() {
    if (!this.hooks.sleep()) {
      this.message = 'Every bed is taken.'
      return
    }
    this.purse = rest(this.purse, this.health)
    if (this.hooks.healCreatures) this.hooks.healCreatures()
    this.message = 'You sleep till morning.'
    this.panel.hide()
    this.dismissed = true
  }

  set({ purse, shop }, message) {
    this.purse = purse
    this.shops.get(this.at.key).shop = shop
    this.message = message
  }

  model() {
    const all = this.allRows()
    const pages = Math.max(1, Math.ceil(all.length / PANEL.rows))
    this.page = Math.min(this.page, pages - 1)
    this.rows = all.slice(this.page * PANEL.rows, (this.page + 1) * PANEL.rows)
    return { title: TITLE[this.role], coins: this.purse.coins, tabs: this.tabs(), tab: this.tab, rows: this.rows, page: this.page, pages, message: this.message }
  }

  redraw() {
    this.panel.draw(this.model())
  }

  /** A press on the panel by a ray `hit`; true when the panel took it. */
  press(hit) {
    const target = this.panel.at(hit)
    if (target === null) return false
    if (target.kind === 'close') {
      this.panel.hide()
      this.dismissed = true
      return true
    }
    if (target.kind === 'tab') { this.tab = target.i; this.page = 0; this.message = '' }
    else if (target.kind === 'prev') this.page = Math.max(0, this.page - 1)
    else if (target.kind === 'next') this.page++
    else if (target.kind === 'row' && this.rows[target.i].enabled) this.rows[target.i].act()
    if (this.open) this.redraw()
    return true
  }

  dispose() {
    this.panel.dispose()
  }
}
