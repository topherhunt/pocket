// The move catalogue, design/pocket/systems/combat.md (Moves): every move a creature's kit is drawn from, as data.
// Each element has four attacks (basic, strike, heavy, spread) and a flavour of each battle effect, and each element
// plays its own way (ELEMENT_STYLE). Riders are plain fields that combat.js resolves once each: acc, crit, prio, hits,
// drain, recoil, inflict, amount, cure, reflect. scripts/gen-pocket-stats.mjs picks the four per form (stats-data.js).

import { ALERT_ROUNDS, BASIC, BLIND_MISS, DREAD_BELOW, FEAR_BELOW, HEAL, MARK_HITS, MARK_X, ROOT_X, SHIELD_X, SLEEP_ROUNDS, WAKE_HIT } from './combat.js'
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

// What makes each element's attacks its own, as overrides of the slot's default shape. `inflict` is { status, chance }.
const ELEMENT_STYLE = {
  Fire: { strike: { power: 76, cost: 22, inflict: { status: 'burn', chance: 0.35 } }, heavy: { power: 115, cost: 32, inflict: { status: 'burn', chance: 0.6 } }, spread: { inflict: { status: 'burn', chance: 0.25 } } },
  Water: { strike: { power: 66, cost: 14, inflict: { status: 'soaked', chance: 0.5 } }, heavy: { power: 105, cost: 26, inflict: { status: 'soaked', chance: 0.8 } }, spread: { cost: 14, inflict: { status: 'soaked', chance: 0.4 } } },
  Flora: { strike: { power: 64, drain: 0.35 }, heavy: { power: 95, drain: 0.3 }, spread: { power: 50, inflict: { status: 'blind', chance: 0.3 } } },
  Stone: { strike: { power: 82, cost: 24, acc: 0.9 }, heavy: { power: 120, cost: 34, acc: 0.85, inflict: { status: 'sunder', chance: 0.8 } }, spread: { power: 60, cost: 24, acc: 0.9, inflict: { status: 'sunder', chance: 0.3 } } },
  Wind: { strike: { power: 55, cost: 16, prio: true }, heavy: { power: 92, cost: 28, slow: false, acc: 0.85 }, spread: { power: 50, cost: 18, crit: 0.15 } },
  Frost: { strike: { power: 68, inflict: { status: 'chill', chance: 0.4 } }, heavy: { power: 105, cost: 30, inflict: { status: 'chill', chance: 0.7 } }, spread: { power: 52, inflict: { status: 'chill', chance: 0.25 } } },
  Venom: { strike: { power: 60, cost: 18, inflict: { status: 'poison', chance: 0.6 } }, heavy: { power: 95, cost: 28, inflict: { status: 'poison', chance: 1 } }, spread: { power: 48, inflict: { status: 'poison', chance: 0.4 } } },
  Gloom: { strike: { power: 78, acc: 0.9, crit: 0.2 }, heavy: { power: 118, cost: 32, acc: 0.9, crit: 0.2 }, spread: { inflict: { status: 'blind', chance: 0.3 } } },
  Sinew: { strike: { power: 72, recoil: 0.12 }, heavy: { power: 112, crit: 0.15 }, spread: { power: 58, cost: 22, recoil: 0.12 } },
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
  mark: { power: 40, cost: 10, target: 'foe' },
  root: { power: 40, cost: 15, target: 'foe' },
  shield: { power: 0, cost: 15, target: 'self' },
  heal: { power: 0, cost: 15, target: 'self' },
  fear: { power: 30, cost: 10, target: 'foe', stage: { stat: 'atk', by: -1 } },
}

// Per-element variations of an effect move, keyed `effect:Element`. `amount` is the heal fraction of max HP or the
// damage multiplier a shield leaves, `reflect` the share of a blow's damage a shield returns; `cure` clears the target's burn, poison, chill, sunder and blind.
const EFFECT_STYLE = {
  'blind:Wind': { cost: 8 },
  'blind:Gloom': { cost: 12, inflict: { status: 'sunder', chance: 1 } },
  'mark:Venom': { inflict: { status: 'poison', chance: 0.5 } },
  'mark:Wind': { cost: 8 },
  'root:Fire': { power: 40, inflict: { status: 'burn', chance: 1 } },
  'root:Frost': { inflict: { status: 'chill', chance: 1 } },
  'root:Flora': { cost: 12 },
  'root:Venom': { inflict: { status: 'poison', chance: 0.5 } },
  'shield:Stone': { cost: 20, amount: 0.7, reflect: 0.25, stage: { stat: 'def', by: 1 } },
  'shield:Wind': { cost: 10, amount: 0.85 },
  'shield:Fire': { cost: 10, amount: 0.85, stage: { stat: 'atk', by: 1 } },
  'shield:Sinew': { cost: 10, amount: 0.85, stage: { stat: 'atk', by: 1 } },
  'shield:Frost': { amount: 0.7, stage: { stat: 'def', by: 1 } },
  'heal:Fire': { cost: 10, amount: 0.224 },
  'heal:Water': { amount: 0.32, cure: true },
  'heal:Flora': { amount: 0.32 },
  'heal:Stone': { cost: 20, amount: 0.32 },
  'heal:Wind': { cost: 10, amount: 0.224 },
  'heal:Venom': { amount: 0.24, cure: true },
  'heal:Gloom': { cost: 25, amount: 0.36 },
  'heal:Sinew': { cost: 10, amount: 0.224 },
  'fear:Fire': { inflict: { status: 'burn', chance: 0.5 } },
  'fear:Gloom': { power: 35 },
  'fear:Stone': { power: 35 },
}

// Moves a form carries in place of a slot move (scripts/gen-pocket-stats.mjs SIGNATURE): each is a slot's idea
// pushed to an extreme.
const SIGNATURES = [
  { name: 'hot coals', element: 'Fire', power: 55, cost: 20, target: 'foe', inflict: { status: 'burn', chance: 1 } },
  { name: 'tidal crash', element: 'Water', power: 125, cost: 36, target: 'foe', slow: true, acc: 0.85 },
  { name: 'spore burst', element: 'Flora', power: 45, cost: 20, target: 'foes', inflict: { status: 'poison', chance: 0.5 } },
  { name: 'shatter', element: 'Stone', power: 70, cost: 20, target: 'foe', inflict: { status: 'sunder', chance: 1 } },
  { name: 'flurry', element: 'Wind', power: 28, cost: 20, target: 'foe', hits: 3, acc: 0.9 },
  { name: 'frostbite', element: 'Frost', power: 60, cost: 16, target: 'foe', inflict: { status: 'chill', chance: 1 } },
  { name: 'bog mire', element: 'Venom', power: 50, cost: 15, target: 'foe', inflict: { status: 'root', chance: 0.6 } },
  { name: 'siphon', element: 'Gloom', power: 55, cost: 20, target: 'foe', drain: 0.5 },
  { name: 'pounce', element: 'Sinew', power: 60, cost: 16, target: 'foe', prio: true, crit: 0.3 },
  { name: 'rend', element: 'Sinew', power: 45, cost: 24, target: 'foe', hits: 2, recoil: 0.1 },
  { name: 'bulwark', element: 'Stone', power: 0, cost: 25, target: 'self', effect: 'shield', amount: 0.5, reflect: 0.4, stage: { stat: 'def', by: 1 } },
  { name: 'overgrow', element: 'Flora', power: 0, cost: 30, target: 'self', effect: 'heal', amount: 0.4 },
  { name: 'ambush', element: 'Gloom', power: 100, cost: 28, target: 'foe', prio: true, acc: 0.8 },
  { name: 'hypnosis', element: 'Gloom', power: 0, cost: 20, target: 'foe', effect: 'sleep', acc: 0.75 },
  { name: 'lullaby', element: 'Water', power: 0, cost: 18, target: 'foe', effect: 'sleep', acc: 0.8 },
  { name: 'drowse spores', element: 'Flora', power: 0, cost: 18, target: 'foe', effect: 'sleep', acc: 0.8 },
  { name: 'smother', element: 'Venom', power: 75, cost: 26, target: 'foe', inflict: { status: 'poison', chance: 1 }, recoil: 0.1 },
  { name: 'scratch', element: 'Sinew', power: 30, cost: 0, target: 'foe', crit: 0.15 },
  { name: 'tackle', element: 'Sinew', power: 35, cost: 0, target: 'foe', acc: 0.9 },
]

const m = (name, element, power, cost, target, extra = {}) => ({ name, element, power, cost, target, ...extra })

export const MOVES = {}
const add = (mv) => {
  if (MOVES[mv.name]) throw new Error(`moves: ${mv.name} twice`)
  MOVES[mv.name] = { ...mv, desc: describe(mv) }
}

const STATUS_WORDS = { burn: 'burns', poison: 'poisons (stacks)', chill: 'chills (slows)', sunder: 'sunders (takes 25% more)', blind: 'blinds', root: 'roots', soaked: 'soaks' }
const pct = (x) => `${Math.round(x * 100)}%`

// What an element's moves do to a status on the foe (combat.js, combat.md Interactions), as the wrist reads it.
const COMBO = { Stone: 'shatters the chilled', Wind: 'fans burns', Water: 'douses burn' }

/** A one-line description built from a move's fields, for the wrist menu. */
function describe(mv) {
  const out = []
  if (mv.effect === 'heal') out.push(`heals ${pct(mv.amount || HEAL)}${mv.cure ? ', cures' : ''}`)
  else if (mv.effect === 'shield') out.push(`2 rounds: hits do ${pct(mv.amount || SHIELD_X)}${mv.reflect ? `, returns ${pct(mv.reflect)}` : ''}`)
  else if (mv.effect) out.push({ blind: `2 rounds: its moves miss ${pct(BLIND_MISS)} of the time`, mark: `3 rounds: next ${MARK_HITS} hits do ${MARK_X}x through shields, a heavy one crits`, root: `2 rounds: cannot swap, flee or dodge, deals ${pct(ROOT_X)} and acts last`, sleep: `sleeps it 1-${SLEEP_ROUNDS} rounds, skipping its turns: a hit of ${pct(WAKE_HIT)} of its HP wakes it, then it resists sleep ${ALERT_ROUNDS} rounds`, fear: `frightens a foe under ${pct(FEAR_BELOW)} HP (${pct(DREAD_BELOW)} if blind)` }[mv.effect])
  if (mv.stage) out.push(`${mv.stage.stat === 'atk' ? 'attack' : 'defence'} ${mv.stage.by > 0 ? '+' : ''}${mv.stage.by} for the fight${mv.target === 'foe' ? ' (its)' : ''}`)
  if (mv.power > 0) out.push(`${mv.hits ? `${mv.hits} x ` : ''}${mv.power} power${mv.target === 'foes' ? ', all foes' : ''}`)
  if (mv.slow) out.push('slow')
  if (mv.prio) out.push('first')
  if (mv.acc) out.push(`${pct(mv.acc)} accuracy`)
  if (mv.crit) out.push(`${pct(mv.crit)} crit`)
  if (mv.drain) out.push(`heals ${pct(mv.drain)} of damage`)
  if (mv.recoil) out.push(`${pct(mv.recoil)} recoil`)
  if (mv.inflict) out.push(`${mv.inflict.chance < 1 ? `${pct(mv.inflict.chance)} ` : ''}${STATUS_WORDS[mv.inflict.status]}`)
  if (mv.target !== 'self' && mv.target !== 'ally' && mv.element in COMBO && (mv.power > 0 || mv.element === 'Water')) out.push(COMBO[mv.element])
  if (mv.inflict && mv.inflict.status === 'chill') out.push('always on the soaked')
  if (mv.inflict && mv.inflict.status === 'burn') out.push('not the soaked')
  return out.join(', ')
}

ELEMENTS.forEach((el, i) => {
  const [basic, strike, heavy, spread] = ATTACKS[el]
  const style = ELEMENT_STYLE[el]
  add(m(basic, el, BASIC, 0, 'foe'))
  add(m(strike, el, 70, 20, 'foe', style.strike))
  add(m(heavy, el, 110, 30, 'foe', { slow: true, ...style.heavy }))
  add(m(spread, el, 55, 20, 'foes', style.spread))
  for (const [effect, names] of Object.entries(EFFECTS)) {
    const s = EFFECT_SHAPE[effect]
    add(m(names[i], el, s.power, s.cost, s.target, { effect, ...(s.stage && { stage: s.stage }), ...EFFECT_STYLE[`${effect}:${el}`] }))
  }
})
for (const s of SIGNATURES) add(s)

/** Strike: a plain attack. Afflict: an attack that can leave a status. Hinder: blind, mark, root, fear, sleep. Ward: shield, heal. */
export const typeOf = (m) => (m.effect === 'shield' || m.effect === 'heal' ? 'ward' : m.effect ? 'hinder' : m.inflict ? 'afflict' : 'strike')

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
