// Caring for the creatures beside her as PocketGame events (design/pocket/systems/respect.md, Your creatures; 00-requirements Creatures and difficulty): feeding a food it likes raises its Respect by 1 every time, talking to it by 1 once per in-world hour. Both are open from the game's start, anywhere outside a fight. Three-free.
//
// Events (`CARE_EVENTS`): creature-feed {id, item}, creature-talk {id}. The hour is the world clock's `elapsed`. `careOffers` lists what the panel can offer.

import { spotOf } from '../../pocket/egg-book.js'
import { FORMS } from '../../pocket/stats.js'
import { ITEMS } from '../../pocket/items/index.js'
import { give } from '../../v2/shops/economy.js'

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
 * What she can do for her creatures now: `[{ id, label, detail, enabled, event }]` -- a talk (disabled until the hour is up) and a feed for each liked food she holds for each walker, a call to walk first for each of the six in the Fold, a release for each creature while she holds two or more.
 */
export function careOffers(game) {
  const out = []
  for (const id of game.party.pocket.walking) {
    const c = game.party.get(id)
    const ready = game.party.canTalk(id, game.clock.elapsed)
    out.push({ id: `talk:${id}`, label: `Talk to ${c.form}`, detail: ready ? '' : 'in a while', enabled: ready, event: { type: 'creature-talk', id } })
    for (const [item, n] of Object.entries(game.purse.items)) {
      if (likes(c, item)) out.push({ id: `feed:${id}:${item}`, label: `Feed ${c.form} ${ITEMS[item].name}`, detail: `${n} held`, enabled: true, event: { type: 'creature-feed', id, item } })
    }
  }
  const { party } = game
  for (const id of party.pocket.six) {
    if (!party.pocket.walking.has(id)) out.push({ id: `lead:${id}`, label: `Walk with ${party.get(id).form}`, detail: `level ${party.get(id).level}`, enabled: party.fit(party.get(id)), event: { type: 'creature-lead', ids: [id, ...party.lead.filter((l) => l !== id)] } })
  }
  if (party.creatures.size > 1) for (const c of party.creatures.values()) out.push({ id: `release:${c.id}`, label: `Release ${c.form}`, detail: `level ${c.level}`, enabled: true, event: { type: 'creature-release', id: c.id } })
  return out
}
