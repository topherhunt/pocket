// The move catalogue, design/pocket/systems/combat.md (Moves): every move a creature's kit is drawn from, as data.
// Each element has four attacks (basic, strike, heavy, spread) and each battle effect a flavour per element, so a kit
// reads as its creature's. scripts/gen-pocket-stats.mjs picks the four per form (stats-data.js).

import { BASIC } from './combat.js'
import { ELEMENTS } from './elements.js'

const ATTACKS = {
  Fire: ['ember', 'blaze', 'inferno', 'flare burst'],
  Water: ['splash', 'surge', 'torrent', 'spray'],
  Flora: ['vine', 'thorn lash', 'overgrowth', 'thistledown'],
  Stone: ['slam', 'rockfall', 'avalanche', 'quake'],
  Wind: ['gust', 'dive', 'cyclone', 'squall'],
  Frost: ['rime', 'icicle', 'glacier', 'hailstorm'],
  Venom: ['sting', 'toxin', 'blight', 'miasma'],
  Gloom: ['shade', 'dread', 'eclipse', 'pall'],
  Sinew: ['bite', 'gore', 'maul', 'rampage'],
}

// Effect moves by element, in ELEMENTS order.
const EFFECTS = {
  blind: ['smoke screen', 'ink cloud', 'spore puff', 'dust cloud', 'wing-dust', 'snow flurry', 'stinging haze', 'darkness', 'mud kick'],
  mark: ['beacon', 'ripple sense', 'pollen tag', 'tremor sense', 'scout', 'frost-print', 'marking sting', 'night sight', 'track'],
  root: ['molten pool', 'undertow', 'sap', 'rubble snare', 'whirl bind', 'ice shackle', 'web', 'shadow grip', 'pin'],
  shield: ['heat haze', 'dam', 'bark skin', 'stonehide', 'windwall', 'frostcoat', 'toxic crust', 'veil', 'brace'],
  heal: ['warm ash', 'wellspring', 'mend', 'mineral drink', 'fresh air', 'cold rest', 'antivenin', 'rest in dark', 'lick wounds'],
  fear: ['roar of flame', 'wail', 'shriek bloom', 'rumble', 'screech', 'chill stare', 'warning rattle', 'howl', 'roar'],
}

// Power, cost and target of each effect move (heal and shield are self-targeted).
const EFFECT_SHAPE = {
  blind: { power: 0, cost: 10, target: 'foe' },
  mark: { power: 30, cost: 10, target: 'foe' },
  root: { power: 30, cost: 15, target: 'foe' },
  shield: { power: 0, cost: 15, target: 'self' },
  heal: { power: 0, cost: 15, target: 'self' },
  fear: { power: 20, cost: 10, target: 'foe' },
}

const m = (name, element, power, cost, target, extra = {}) => ({ name, element, power, cost, target, ...extra })

export const MOVES = {}
const add = (mv) => {
  if (MOVES[mv.name]) throw new Error(`moves: ${mv.name} twice`)
  MOVES[mv.name] = mv
}
ELEMENTS.forEach((el, i) => {
  const [basic, strike, heavy, spread] = ATTACKS[el]
  add(m(basic, el, BASIC, 0, 'foe'))
  add(m(strike, el, 70, 20, 'foe'))
  add(m(heavy, el, 110, 30, 'foe', { slow: true }))
  add(m(spread, el, 55, 20, 'foes'))
  for (const [effect, names] of Object.entries(EFFECTS)) add(m(names[i], el, EFFECT_SHAPE[effect].power, EFFECT_SHAPE[effect].cost, EFFECT_SHAPE[effect].target, { effect }))
})

/** The slots a kit is built from: attack slots and battle effects. */
export const SLOTS = ['basic', 'strike', 'heavy', 'spread', ...Object.keys(EFFECTS)]

/** The move name for `slot` in `element`. */
export function moveFor(slot, element) {
  const i = ELEMENTS.indexOf(element)
  if (i < 0) throw new Error(`moveFor: unknown element ${element}`)
  const a = ['basic', 'strike', 'heavy', 'spread'].indexOf(slot)
  if (a >= 0) return ATTACKS[element][a]
  if (!(slot in EFFECTS)) throw new Error(`moveFor: unknown slot ${slot}`)
  return EFFECTS[slot][i]
}
