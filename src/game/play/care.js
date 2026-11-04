// Caring for the creatures beside her as PocketGame events (design/pocket/systems/respect.md, Your creatures; 00-requirements Creatures and difficulty): feeding a food it likes raises its Respect by 1 every time, talking to it by 1 once per in-world hour. Both are open from the game's start, anywhere outside a fight. Three-free.
//
// Events (`CARE_EVENTS`): creature-feed {id, item}, creature-talk {id}, creature-lead {ids}, creature-release {id}; the enchanter's creature-retune is town.js's. The hour is the world clock's `elapsed`. `careOffers` lists what the panel can offer.

import { spotOf } from '../../pocket/egg-book.js'
import { FORMS } from '../../pocket/stats.js'
import { ITEMS } from '../../pocket/items/index.js'
import { give } from '../../v2/shops/economy.js'
import { SIX } from '../../pocket/pocket.js'
import { remedyFor } from './shop.js'
import { townOffers } from './town.js'

/** The egg kinds a food item feeds, or [] for an item that is not a creature food. */
const kindsOf = (item) => ITEMS[item].use?.effects.find((e) => e.k === 'feed')?.kinds ?? []

/** Whether creature `c` (a Party record) likes `item`. */
export const likes = (c, item) => kindsOf(item).includes(spotOf(FORMS[c.form].family))

function walker(game, id) {
  if (game.fight.on) throw new Error('care: no feeding or talking mid-fight')
  if (!game.party.pocket.walking.has(id)) throw new Error(`care: ${id} is not walking beside her`)
  return game.party.get(id)
}

export const CARE_EVENTS = {
  'creature-feed'(game, ev) {
    const c = walker(game, ev.id)
    if (!likes(c, ev.item)) throw new Error(`care: ${c.form} does not like ${ev.item}`)
    if ((game.purse.items[ev.item] ?? 0) < 1) throw new Error(`care: no ${ev.item} held`)
    game.purse = give(game.purse, { [ev.item]: -1 })
    game.party.feed(ev.id)
    return c.respect
  },

  'creature-talk'(game, ev) {
    walker(game, ev.id)
    game.party.talk(ev.id, game.clock.elapsed)
    return game.party.get(ev.id).respect
  },

  'creature-lead'(game, ev) {
    if (game.fight.on) throw new Error('care: no changing who walks mid-fight')
    game.party.setLead(ev.ids)
  },

  'creature-release'(game, ev) {
    if (game.fight.on) throw new Error('care: no releasing mid-fight')
    if (game.party.creatures.size < 2) throw new Error('care: she will not release her last creature')
    game.party.release(ev.id)
  },
}

/**
 * What she can do for her creatures now: `[{ id, label, detail, enabled, event, say(result) }]` (`say` is the line the panel shows once the event has applied) -- a talk (disabled until the hour is up) and a feed for each liked food she holds for each walker, a call to walk first for each of the six in the Fold, a release for each creature while she holds two or more, and at the enchanter's table a retune to the best six and a swap of each of the three best waiting creatures for the lowest-level one of the six.
 */
export function careOffers(game) {
  const out = []
  for (const id of game.party.pocket.walking) {
    const c = game.party.get(id)
    const ready = game.party.canTalk(id, game.clock.elapsed)
    out.push({ id: `talk:${id}`, label: `Talk to ${c.form}`, detail: ready ? '' : 'in a while', enabled: ready, event: { type: 'creature-talk', id }, say: (r) => `${c.form}'s Respect is ${r} now.` })
    for (const [item, n] of Object.entries(game.purse.items)) {
      if (likes(c, item)) out.push({ id: `feed:${id}:${item}`, label: `Feed ${c.form} ${ITEMS[item].name}`, detail: `${n} held`, enabled: true, event: { type: 'creature-feed', id, item }, say: (r) => `${c.form}'s Respect is ${r} now.` })
    }
  }
  const { party } = game
  for (const id of party.pocket.six) {
    const c = party.get(id), item = remedyFor(game, c)
    if (item !== null) out.push({ id: `use:${id}:${item}`, label: `Give ${c.form} ${ITEMS[item].name}`, detail: `${c.hp} of ${c.maxHp} HP`, enabled: true, event: { type: 'use-item', item, id }, say: () => `${c.form} has ${c.hp} of ${c.maxHp} HP now.` })
    if (!party.pocket.walking.has(id)) out.push({ id: `lead:${id}`, label: `Walk with ${party.get(id).form}`, detail: `level ${party.get(id).level}`, enabled: party.fit(party.get(id)), event: { type: 'creature-lead', ids: [id, ...party.lead.filter((l) => l !== id)] }, say: () => `${party.get(id).form} walks beside you now.` })
  }
  if (party.creatures.size > 1) for (const c of party.creatures.values()) out.push({ id: `release:${c.id}`, label: `Release ${c.form}`, detail: `level ${c.level}`, enabled: true, event: { type: 'creature-release', id: c.id }, say: () => `${c.form} goes free.` })
  retuneOffers(game, out)
  return out
}

// At the enchanter's table: the best-levelled six, or the best waiting creature in for the lowest-level one of the six.
function retuneOffers(game, out) {
  const { party } = game, offers = townOffers(game)
  if (!offers.reach.enchanter || party.creatures.size <= party.pocket.six.size) return
  const fee = offers.retune.fee, detail = fee === 0 ? 'free' : `${fee} coins`, enabled = game.purse.coins >= fee
  const byLevel = [...party.creatures.values()].sort((a, b) => b.level - a.level)
  const best = byLevel.slice(0, SIX).map((c) => c.id)
  out.push({ id: 'retune:best', label: 'Retune to my best six', detail, enabled, event: { type: 'creature-retune', ids: best }, say: () => 'Your six are the best of your creatures now.' })
  const six = [...party.pocket.six].map((id) => party.get(id)).sort((a, b) => a.level - b.level)
  for (const c of byLevel.filter((q) => !party.pocket.six.has(q.id)).slice(0, 3)) {
    const ids = [...party.pocket.six].map((id) => (id === six[0].id ? c.id : id))
    out.push({ id: `retune:in:${c.id}`, label: `Tune in ${c.form} for ${six[0].form}`, detail: `level ${c.level}, ${detail}`, enabled, event: { type: 'creature-retune', ids }, say: () => `${c.form} is one of your six now.` })
  }
}
