// What the panel shows at a keeper's counter: tabs Buy, Sell and, at the alchemist, Brew. Three-free, so a gate can press it. mount.js draws `stallView` and hands rows to `stallPress`.

import { ITEMS } from '../../pocket/items/index.js'
import { MIX } from '../../pocket/items/recipes.js'
import { brewables, sellOffers } from '../../v2/shops/economy.js'

const ROWS = 4
const TABS = { alchemist: ['buy', 'sell', 'brew'], trader: ['buy', 'sell'], handler: ['buy', 'sell'] }
const NAMES = { alchemist: 'The alchemist', trader: 'The trading post', handler: 'The handler' }
const name = (id) => ITEMS[id].name

export const openStall = (role) => ({ role, tab: 'buy', page: 0, mix: [], said: '' })

function rowsOf(game, st) {
  const { purse } = game
  const shop = game.trade.stall(st.role)
  if (st.tab === 'buy') return shop.stock.map((e) => ({ id: `buy:${e.id}`, label: name(e.id), detail: `${e.price} coins, ${e.n} left`, enabled: purse.coins >= e.price }))
  if (st.tab === 'sell') return sellOffers(purse, shop).map((o) => ({ id: `sell:${o.id}`, label: name(o.id), detail: `${o.price} coins, ${o.n} held`, enabled: true }))
  return brewables(purse).map((id) => {
    const left = purse.items[id] - st.mix.filter((m) => m === id).length
    return { id: `add:${id}`, label: name(id), detail: `${left} left`, enabled: left > 0 && st.mix.length < MIX.max }
  })
}

/** `{ title, lines, options }` for the panel. */
export function stallView(game, st) {
  const all = rowsOf(game, st), pages = Math.max(1, Math.ceil(all.length / ROWS))
  if (st.page >= pages) st.page = 0
  const options = all.slice(st.page * ROWS, (st.page + 1) * ROWS)
  if (pages > 1) options.push({ id: 'more', label: 'More', detail: `${st.page + 1} of ${pages}`, enabled: true })
  const lines = st.said === '' ? [] : [st.said]
  if (st.tab === 'brew') {
    lines.push(`Mix: ${st.mix.map(name).join(' + ') || 'nothing yet'}. ${game.purse.items.flask ?? 0} flasks.`)
    options.push({ id: 'brew', label: 'Brew', detail: '', enabled: st.mix.length >= MIX.min }, { id: 'clear', label: 'Clear the mix', detail: '', enabled: st.mix.length > 0 })
  }
  const tabs = TABS[st.role]
  if (tabs.length > 1) {
    const next = tabs[(tabs.indexOf(st.tab) + 1) % tabs.length]
    options.push({ id: `tab:${next}`, label: next[0].toUpperCase() + next.slice(1), detail: '', enabled: true })
  }
  options.push({ id: 'close', label: 'Leave', detail: '', enabled: true })
  return { title: `${NAMES[st.role]}   ${game.purse.coins} coins`, lines, options }
}

function brewed(game, st) {
  const r = game.apply({ type: 'brew', mix: st.mix })
  if (r.ok) {
    st.mix = []
    return `You brew ${name(r.product)}${r.discovered ? ', a recipe of your own now' : ''}.`
  }
  if (r.reason === 'untaught') return `You don't know this one yet: ${r.hint}.`
  st.mix = []
  return `Sludge, smelling of ${r.smell.join(' and ')}.`
}

/** A row pressed; returns false once she leaves the counter. */
export function stallPress(game, st, id) {
  const [verb, arg] = id.split(':')
  st.said = ''
  if (verb === 'close') return false
  if (verb === 'more') st.page++
  else if (verb === 'tab') { st.tab = arg; st.page = 0 }
  else if (verb === 'add') st.mix.push(arg)
  else if (verb === 'clear') st.mix = []
  else if (verb === 'brew') st.said = brewed(game, st)
  else if (verb === 'buy') game.apply({ type: 'shop-buy', role: st.role, item: arg })
  else if (verb === 'sell') game.apply({ type: 'shop-sell', role: st.role, item: arg })
  else throw new Error(`stall: unknown row ${id}`)
  return true
}
