// Placeholder forest creatures for simulating fights: forms, elements and stages from design/pocket/creatures/roster.md,
// moves and stat profiles invented here until the creatures stream sets them. scripts/check-pocket-play.mjs holds the
// forms to the roster. A world use's battle effect follows combat.md, Moves.

import { BASIC, HP_PER_STAT, statsAt } from '../combat.js'

const m = (name, element, power, cost, target = 'foe', extra = {}) => ({ name, element, power, cost, target, ...extra })

export const MOVES = Object.fromEntries([
  m('bite', 'Sinew', BASIC, 0), m('gore', 'Sinew', 70, 20), m('maul', 'Sinew', 110, 30, 'foe', { slow: true }),
  m('track', 'Sinew', 30, 10, 'foe', { effect: 'mark' }), m('root out', 'Sinew', 60, 15), m('uproot', 'Sinew', 100, 30, 'foe', { slow: true }),
  m('vine', 'Flora', BASIC, 0), m('browse', 'Flora', 60, 15), m('spore puff', 'Flora', 0, 10, 'foe', { effect: 'blind' }),
  m('sap', 'Flora', 30, 15, 'foe', { effect: 'root' }), m('mend', 'Flora', 0, 15, 'self', { effect: 'heal' }),
  m('thistledown', 'Flora', 30, 15, 'foes'),
  m('gust', 'Wind', BASIC, 0), m('dive', 'Wind', 80, 25), m('scout', 'Wind', 30, 10, 'foe', { effect: 'mark' }),
  m('wing-dust', 'Wind', 0, 10, 'foe', { effect: 'blind' }),
  m('shade', 'Gloom', BASIC, 0), m('howl', 'Gloom', 20, 10, 'foe', { effect: 'fear' }), m('night sight', 'Gloom', 30, 10, 'foe', { effect: 'mark' }),
  m('sting', 'Venom', BASIC, 0), m('toxin', 'Venom', 75, 20),
  m('ember', 'Fire', BASIC, 0), m('lights a path', 'Fire', 70, 20),
  m('splash', 'Water', BASIC, 0), m('surge', 'Water', 80, 25), m('dam', 'Water', 0, 15, 'self', { effect: 'shield' }),
  m('slam', 'Stone', BASIC, 0), m('stonehide', 'Stone', 0, 15, 'self', { effect: 'shield' }), m('quake', 'Stone', 60, 25, 'foes'),
].map((x) => [x.name, x]))

const f = (form, family, tier, elements, moves, { profile = {}, temperament = 'cautious', wildness = 0, pack = 1, into = null, by = null } = {}) =>
  ({ form, family, tier, elements, moves, profile: { hp: 1, might: 1, guard: 1, speed: 1, ...profile }, temperament, wildness, pack, into, by, egg: family in EGGS ? EGGS[family] : null })

// The roster's Egg column by family; a family left out has live young.
const EGGS = { Puffcap: 'Indifference', Bladewing: 'Shadow', Foxmoth: 'Shadow', Emberwick: 'Indifference', Stumpowl: 'Grief', Sapweaver: 'Siege', Rootcrawler: 'Rage' }

// `pack` is how many of the family a wild encounter can hold (combat.md, Packs join); `into` is the next stage and
// `by` the kind of its condition (evolution.md's forest table).
export const FORMS = Object.fromEntries([
  f('Sproutfawn', 'Bowerstag', 'H', ['Flora'], ['vine', 'browse', 'gust', 'mend'], { profile: { speed: 1.2, guard: 0.8 }, pack: 3, into: 'Bowerstag', by: 'time' }),
  f('Bowerstag', 'Bowerstag', 'S', ['Flora', 'Wind'], ['vine', 'gore', 'browse', 'gust'], { profile: { speed: 1.2 }, pack: 3, into: 'Thornking', by: 'place' }),
  f('Thornking', 'Bowerstag', 'F', ['Flora', 'Sinew'], ['vine', 'gore', 'maul', 'mend'], { profile: { hp: 1.2, might: 1.1 }, temperament: 'fierce' }),
  f('Puffcap', 'Puffcap', 'H', ['Flora', 'Venom'], ['vine', 'sting', 'spore puff', 'mend'], { profile: { speed: 0.7, hp: 1.1 }, pack: 2, into: 'Capstalker', by: 'time' }),
  f('Capstalker', 'Puffcap', 'C', ['Flora', 'Gloom'], ['shade', 'spore puff', 'browse', 'howl'], { temperament: 'cunning', into: 'Rotcrown', by: 'place' }),
  f('Rotcrown', 'Puffcap', 'F', ['Venom', 'Gloom'], ['toxin', 'spore puff', 'shade', 'howl'], { temperament: 'cunning' }),
  f('Bristlet', 'Bristleback', 'H', ['Sinew'], ['bite', 'root out', 'gore', 'slam'], { profile: { guard: 1.2, speed: 0.8 }, pack: 3, into: 'Ironhide', by: 'item' }),
  f('Ironhide', 'Bristleback', 'F', ['Stone', 'Sinew'], ['slam', 'gore', 'stonehide', 'quake'], { profile: { guard: 1.4, speed: 0.6 }, temperament: 'fierce' }),
  f('Greypup', 'Greymane', 'H', ['Sinew'], ['bite', 'track', 'gore', 'howl'], { profile: { speed: 1.2 }, temperament: 'fierce', pack: 3, into: 'Duskmane', by: 'bonded' }),
  f('Duskmane', 'Greymane', 'S', ['Gloom', 'Sinew'], ['bite', 'track', 'howl', 'maul'], { profile: { speed: 1.2, might: 1.1 }, temperament: 'fierce', pack: 3, wildness: 10 }),
  f('Downling', 'Bladewing', 'H', ['Wind'], ['gust', 'scout', 'dive', 'bite'], { profile: { speed: 1.4, hp: 0.8 }, into: 'Bladewing', by: 'time' }),
  f('Bladewing', 'Bladewing', 'S', ['Wind', 'Sinew'], ['gust', 'scout', 'dive', 'gore'], { profile: { speed: 1.5, hp: 0.8 }, temperament: 'fierce' }),
  f('Foxmoth', 'Foxmoth', 'C', ['Wind', 'Flora'], ['gust', 'wing-dust', 'vine', 'mend'], { profile: { speed: 1.3, hp: 0.8 }, pack: 2, into: 'Nightvane', by: 'time' }),
  f('Nightvane', 'Foxmoth', 'F', ['Gloom', 'Venom'], ['shade', 'wing-dust', 'toxin', 'howl'], { profile: { speed: 1.3 }, temperament: 'cunning' }),
  f('Brookrunner', 'Weirwright', 'C', ['Water'], ['splash', 'surge', 'bite', 'dam'], { profile: { speed: 1.2 }, into: 'Weirwright', by: 'ritual' }),
  f('Weirwright', 'Weirwright', 'S', ['Water', 'Flora'], ['splash', 'surge', 'dam', 'vine'], { profile: { guard: 1.3, speed: 0.8 } }),
  f('Emberwick', 'Emberwick', 'C', ['Fire', 'Wind'], ['ember', 'lights a path', 'gust', 'dive'], { profile: { speed: 1.3, hp: 0.7 }, pack: 3 }),
  f('Stumpowl', 'Stumpowl', 'C', ['Wind', 'Gloom'], ['gust', 'night sight', 'shade', 'dive'], { profile: { guard: 1.2 }, temperament: 'cunning' }),
  f('Sapweaver', 'Sapweaver', 'S', ['Flora', 'Venom'], ['sap', 'sting', 'toxin', 'vine'], { temperament: 'cunning', wildness: 10 }),
  f('Rootcrawler', 'Rootcrawler', 'F', ['Sinew', 'Flora'], ['bite', 'uproot', 'browse', 'gore'], { profile: { hp: 1.3, speed: 0.7 }, temperament: 'fierce', wildness: 20 }),
  f('Thistlehog', 'Thistlehog', 'C', ['Flora', 'Venom'], ['vine', 'sting', 'thistledown', 'mend'], { profile: { guard: 1.3, speed: 0.8 } }),
].map((x) => [x.form, x]))

// Every stat of a form scaled by its tier, a sim tunable (danger.md, XP) until the roster has stats; 1 is statsAt alone.
export const TIER_STATS = { H: 1, C: 1, S: 1, F: 1, A: 1 }

/** statsAt for `form` at `level`, scaled by TIER_STATS. */
export function formStats(form, level) {
  const F = FORMS[form]
  if (!F) throw new Error(`formStats: no forest form ${form}`)
  const s = statsAt(level, F.profile), k = TIER_STATS[F.tier]
  return { maxHp: Math.round(s.maxHp * k), might: s.might * k, guard: s.guard * k, speed: s.speed * k }
}

/** What beating a fighter is worth: the mean of its stats, HP counted in stat units. Linear in level. */
export const worth = (f) => (f.might + f.guard + f.speed + f.maxHp / HP_PER_STAT) / 4

/** A fighter of `form` at `level`, at full health, for combat.js. */
export function fighter(id, form, level, extra = {}) {
  const F = FORMS[form]
  if (!F) throw new Error(`fighter: no forest form ${form}`)
  const s = formStats(form, level)
  return { id, form, family: F.family, tier: F.tier, elements: F.elements, level, ...s, hp: s.maxHp, moves: F.moves.map((n) => MOVES[n]), temperament: F.temperament, wildness: F.wildness, ...extra }
}
