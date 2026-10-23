// What people say of the Pocket layer, computed from its data so a tip cannot drift from the game: where each creature
// family lives, when it is out, what it is weak to, how it takes you and what its Respect costs (stats, habitat,
// elements, respect), taming, the elements, shops and services, the peoples and brewing. Each fact's `src` is what it
// was computed from; every false claim in `lies` is made by changing one true value. scripts/check-talk-pocket.mjs
// holds the tips to the data. lore.js merges `POCKET` in. Three-free.

import { f as fact } from './fact.js'
import { FORMS } from '../../pocket/stats.js'
import { HABITATS, ALL_DAY } from '../../pocket/habitat.js'
import { ELEMENTS, STRONG, RESISTS, matchup } from '../../pocket/elements.js'
import { TAME, WILD } from '../../pocket/respect.js'
import { STANCE, LIKES, TRADES, PEOPLES } from '../../pocket/trust.js'
import { SPOTS } from '../../pocket/eggs.js'
import { ITEMS, INGREDIENTS, RECIPES, SHOPS, INN, RELEARN_MOVE, buyPrice, services } from '../../pocket/items/index.js'

// A fact whose words name another topic's subject (check-talk NAMES) unlocks it: the telling is her follow-up.
const NAMED = { mushrooms: /mushroom|agaric|ink cap/i, caves: /\bcaves?\b/i, ores: /\bflint\b|\bores?\b|copper|firestone/i, gems: /\bgems?\b/i, curses: /\bcurse/i, flares: /\bflare/i, leafkin: /leafkin/i, eating: /\beat\b/i }
const f = (id, truth, o = {}) => {
  const unlocks = [...new Set([...(o.unlocks ?? []), ...Object.keys(NAMED).filter((t) => NAMED[t].test(truth))])]
  return fact(id, truth, { ...o, unlocks })
}

const hash = (s) => {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193)
  return h >>> 0
}
const pick = (list, key) => list[hash(key) % list.length]
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)

const SURFACE = [...new Set(Object.values(FORMS).map((F) => F.biome))]
// "snow" alone is the snowlands topic's word (check-talk NAMES), so the biome is spoken of as its fields.
const BIOME_WORD = { snow: 'snowfields', caverns: 'caverns', waters: 'waters' }
export const biomeWord = (b) => BIOME_WORD[b] ?? b
const the = (b) => `the ${biomeWord(b)}`
const a = (w) => (/^[aeiou]/i.test(w) ? `an ${w}` : `a ${w}`)

const GROUND = {
  open: 'out on open ground', edge: 'along the edges where the wood thins', wood: 'under the trees', bank: 'by fresh water', stream: 'in the streams',
  still: 'in still water', steep: 'on the cliffs and ledges', high: 'on the highest ground', far: 'in the farthest wilds', cave: 'near the cavern mouths', depths: 'deep under the massif',
}
const HOUR = { dawn: 'dawn', day: 'midday', dusk: 'dusk', night: 'night' }
const REACT = {
  flee: 'bolts the moment it sees you', stalk: 'stalks you from cover, so keep your guard up', ignore: 'ignores you unless you crowd it',
  display: 'puffs itself up and shows off before it will fight', defend: 'stands its ground and defends its patch',
}

/** Every family on the roster with a habitat: `{ family, biome, forms (by stage), lead (its last form), hab }`. */
function families() {
  const by = new Map()
  for (const F of Object.values(FORMS)) {
    if (HABITATS[F.family] === undefined) continue
    if (!by.has(F.family)) by.set(F.family, [])
    by.get(F.family).push(F)
  }
  return [...by].map(([family, forms]) => {
    forms.sort((a, b) => a.stage - b.stage)
    return { family, biome: forms[0].biome, forms, lead: forms.at(-1), hab: HABITATS[family] }
  })
}
export const FAMILIES = families()

/** The elements a creature of `elements` takes more than normal damage from. */
export const weakTo = (elements) => ELEMENTS.filter((e) => matchup(e, elements) > 1)

const reactOf = (fam) => (typeof fam.hab.reacts === 'string' ? fam.hab.reacts : fam.hab.reacts[fam.lead.form])

function beastFacts(fam) {
  const { family, lead, hab } = fam
  const id = family.toLowerCase()
  const out = []
  const homes = new Set([...hab.biomes, ...fam.forms.map((F) => F.biome)])
  const biomes = homes.has(fam.biome) && hab.biomes.length < 4 ? [...homes] : [fam.biome]
  const wrong = SURFACE.filter((b) => !homes.has(b))
  const grounds = list(hab.ground.slice(0, 2).map((g) => GROUND[g]))
  out.push(f(`${id}-home`, `Look for the ${family} in ${list(biomes.map(the))}, ${grounds}.`, {
    lies: [`Look for the ${family} in ${the(pick(wrong, id))}, ${grounds}.`],
    src: { family, kind: 'home', biomes, ground: hab.ground.slice(0, 2) },
  }))
  const weak = weakTo(lead.elements)
  if (weak.length > 0) {
    const notWeak = ELEMENTS.filter((e) => !weak.includes(e))
    const fake = [...notWeak].sort((a, b) => hash(id + a) - hash(id + b)).slice(0, weak.length)
    out.push(f(`${id}-weak`, `${cap(a(lead.form))} takes double damage from ${list(weak)}.`, {
      lies: [`${cap(a(lead.form))} takes double damage from ${list(fake)}.`, `${cap(a(lead.form))} shrugs off ${list(weak)}.`], unlocks: ['elements'],
      src: { family, kind: 'weak', form: lead.form, weak },
    }))
  }
  const hours = hab.hours
  const allDay = hours.length === ALL_DAY.length
  const lieHours = allDay ? ['only at night'] : [`at ${list(ALL_DAY.filter((h) => !hours.includes(h)).map((h) => HOUR[h]))}`]
  out.push(f(`${id}-hours`, `You will meet the ${family} ${allDay ? 'at any hour' : `at ${list(hours.map((h) => HOUR[h]))}`}.`, {
    lies: lieHours.map((t) => `You will meet the ${family} ${t}.`),
    src: { family, kind: 'hours', hours },
  }))
  const react = reactOf(fam)
  const others = Object.keys(REACT).filter((r) => r !== react)
  out.push(f(`${id}-react`, `${cap(a(lead.form))} ${REACT[react]}.`, {
    lies: [`${cap(a(lead.form))} ${REACT[pick(others, id)]}.`],
    src: { family, kind: 'react', form: lead.form, react },
  }))
  const [lo, hi] = hab.group
  out.push(f(`${id}-group`, hi === 1 ? `The ${family} always keeps to itself.` : `The ${family} goes about in groups of ${lo} to ${hi}${hab.led ? `, with a ${hab.led} leading` : ''}.`, {
    lies: [hi === 1 ? `The ${family} goes about in groups of 3 to 6.` : `The ${family} always keeps to itself.`],
    src: { family, kind: 'group', group: hab.group, led: hab.led ?? null },
  }))
  if (lead.tier !== 'A') {
    const need = TAME.respectFrom + lead.wildness
    out.push(f(`${id}-tame`, `${cap(a(lead.form))} will not join you until you hold more than ${need} Respect, and not until it is worn below half health.`, {
      lies: [`${cap(a(lead.form))} will join you as soon as it likes you, whatever its health.`, `${cap(a(lead.form))} will join you at ${need - 30} Respect.`],
      src: { family, kind: 'tame', form: lead.form, need },
    }))
  }
  return out
}

const BEASTS = {}
for (const fam of FAMILIES) (BEASTS[fam.biome] ??= []).push(...beastFacts(fam))

// The kinds of creature each biome holds: the open `beasts` topic opens that biome's own.
const beastIntro = Object.entries(BEASTS).map(([biome]) => {
  const n = FAMILIES.filter((x) => x.biome === biome).length
  return f(`kinds-${biome}`, `${cap(the(biome))} is home to ${n} kinds of creature, and every one has its ways.`, {
    lies: [`${cap(the(biome))} is home to ${n + 4} kinds of creature.`, `Nothing worth taming lives in ${the(biome)}.`],
    common: true, unlocks: [`${biome}beasts`], src: { kind: 'kinds', biome, n },
  })
})

const taming = [
  f('half', `A wild creature will only join you once it is worn below half health.`, { common: true, lies: ['A wild creature joins you the moment you ask, if it is hale enough.'], src: { kind: 'half', pct: TAME.healthBelow } }),
  f('respect', `It will not even think of joining you below ${TAME.respectFrom} Respect, and the wilder its kind, the more it wants.`, { common: true, lies: [`Respect is nothing. Any creature joins if you beat it.`, `Any creature joins you from ${TAME.respectFrom - 30} Respect.`], src: { kind: 'respect', from: TAME.respectFrom } }),
  f('noble', `Fight fair and every round earns the foe ${WILD.noble} Respect. Fight ruthless and you lose ${-WILD.ruthless} each round.`, { lies: [`Fight ruthless and the foe respects you more for it.`, `Fight fair and the foe loses ${WILD.noble} Respect each round.`], src: { kind: 'noble', noble: WILD.noble, ruthless: WILD.ruthless } }),
  f('hold', `A round spent holding your blow earns the foe ${WILD.hold} Respect more, on top of fighting fair.`, { lies: [`Holding your blow in a round costs you ${WILD.hold} Respect.`], src: { kind: 'hold', hold: WILD.hold } }),
  f('gift', `Give a creature a potion, or the food it likes, and it respects you ${WILD.gift} more.`, { lies: [`A gift only makes a wild creature bolder.`, `A gift is worth ${WILD.gift + 20} Respect.`], src: { kind: 'gift', gift: WILD.gift } }),
  f('never', `No creature joins for certain. Even one well worn down and fond of you joins ${Math.round(TAME.best * 100)} times in a hundred.`, { lies: [`A creature below a tenth of its health always joins.`], src: { kind: 'never', best: TAME.best } }),
]
const treats = Object.values(ITEMS).filter((i) => i.use?.effects?.some((e) => e.k === 'feed' && i.kind === 'creature'))
for (const item of treats) {
  const kind = item.use.effects.find((e) => e.k === 'feed').kinds[0]
  const other = Object.keys(SPOTS).filter((k) => k !== kind)
  taming.push(f(`treat-${item.id}`, `${cap(item.name === 'seed cake' ? 'seed cake' : item.name)} suits ${SPOTS[kind]}.`, {
    lies: [`${cap(item.name)} suits ${SPOTS[pick(other, item.id)]}.`], rare: false, unlocks: [],
    src: { kind: 'treat', item: item.id, spot: kind },
  }))
}

const elements = []
for (const e of ELEMENTS) {
  const other = ELEMENTS.filter((x) => x !== e && !STRONG[e].includes(x))
  elements.push(f(`strong-${e.toLowerCase()}`, `${e} hits ${list(STRONG[e])} for double.`, {
    common: true, lies: [`${e} hits ${list([...other].sort((a, b) => hash(e + a) - hash(e + b)).slice(0, STRONG[e].length))} for double.`], src: { kind: 'strong', attack: e, strong: STRONG[e] },
  }))
  if (RESISTS[e].length > 0) {
    const none = ELEMENTS.filter((x) => !RESISTS[e].includes(x))
    elements.push(f(`resist-${e.toLowerCase()}`, `A ${e} creature takes only half from ${list(RESISTS[e])}.`, {
      lies: [`A ${e} creature takes only half from ${pick(none, e)}.`], src: { kind: 'resist', defend: e, resists: RESISTS[e] },
    }))
  }
}

const traitWord = (traits) => list(Object.entries(traits).map(([t, n]) => `${t} ${n}`))
const brewing = []
for (const ing of INGREDIENTS) {
  const bs = ing.biomes
  if (bs.length === SURFACE.length) continue
  const wrong = SURFACE.filter((b) => !bs.includes(b))
  brewing.push(f(`find-${ing.id}`, `${cap(ing.name)} turns up in ${list(bs.map(the))}, and carries ${traitWord(ing.traits)}.`, {
    lies: [`${cap(ing.name)} turns up in ${the(pick(wrong, ing.id))}.`, `${cap(ing.name)} carries ${traitWord(Object.fromEntries(Object.entries(ing.traits).map(([t, n]) => [t, n + 2])))}.`],
    rare: ing.rarity === 'rare', src: { kind: 'ingredient', id: ing.id, biomes: bs, traits: ing.traits },
  }))
}
for (const r of RECIPES) {
  if (r.learn === 'taught') continue
  const prod = ITEMS[r.product]
  const traits = traitWord(r.needs)
  brewing.push(f(`mix-${r.id}`, `${cap(a(prod.name))} wants ${traits} in the mix.`, {
    lies: [`${cap(a(prod.name))} wants ${traitWord(Object.fromEntries(Object.entries(r.needs).map(([t, n]) => [t, n + 3])))} in the mix.`],
    src: { kind: 'recipe', id: r.id, needs: r.needs },
  }))
}

const wares = []
{
  const price = (id) => buyPrice(id)
  wares.push(f('inn', `A room at the inn is ${INN.room} coin, and a hot meal ${INN.meal}.`, { common: true, lies: [`A room at the inn is ${INN.room * 3} coin.`, `The inn gives a bed free to anyone who asks.`], src: { kind: 'inn', room: INN.room, meal: INN.meal } }))
  wares.push(f('post-sells', `The trading post sells rope, flint and steel, lantern oil and flasks, and buys valuables and gear.`, { common: true, lies: [`The trading post only buys. It never sells.`], src: { kind: 'sells', shop: 'trading-post', items: ['rope', 'flint-and-steel', 'lantern-oil', 'flask'], buys: SHOPS['trading-post'].buys } }))
  wares.push(f('alchemist-sells', `The alchemist sells potions, tonics and wards, and buys ingredients and potions.`, { common: true, lies: [`The alchemist buys nothing but gold.`], src: { kind: 'sells', shop: 'alchemist', items: ['potion', 'stamina-tonic', 'ward-fire'], buys: SHOPS.alchemist.buys } }))
  wares.push(f('alchemist-price', `A plain potion runs ${price('potion')} coin at the alchemist's, a lesser one ${price('potion-lesser')}.`, { lies: [`A plain potion runs ${price('potion') * 4} coin at the alchemist's.`], src: { kind: 'price', item: 'potion', price: price('potion') } }))
  wares.push(f('handler-sells', `The creature handler keeps a treat for every kind of beast, and buys creature goods.`, { common: true, lies: [`The creature handler sells weapons, nothing else.`], src: { kind: 'sells', shop: 'handler', items: ['smoked-jerky', 'salt-lick', 'seed-cake', 'grub-string', 'honey-wafer', 'smoked-smelt', 'leaf-mould-cake', 'mineral-grit'], buys: SHOPS.handler.buys } }))
  wares.push(f('handler-treat', `A treat from the creature handler is ${price('salt-lick')} coin or so.`, { lies: [`A treat from the creature handler is ${price('salt-lick') * 5} coin.`], src: { kind: 'price', item: 'salt-lick', price: price('salt-lick') } }))
  const relearn = services('handler').map((s) => s.fee)
  wares.push(f('handler-relearn', `The creature handler will teach a creature a move it has forgotten: ${RELEARN_MOVE.H} coin for a hatchling's, up to ${RELEARN_MOVE.A} for an apex's.`, { lies: [`The creature handler teaches moves free to anyone who owns a Pocket.`], src: { kind: 'relearn', from: RELEARN_MOVE.H, to: RELEARN_MOVE.A, fees: relearn } }))
  const slot = services('enchanter').find((s) => s.id === 'slot').fee
  wares.push(f('enchanter-slot', `The enchanter will tune your Pocket to hold one more creature, for ${slot} coin the first time, and more each time after.`, { rumour: true, lies: [`The enchanter tunes a Pocket for ${Math.max(1, slot - 10)} coin, no matter how many it holds.`], src: { kind: 'slot', fee: slot } }))
  wares.push(f('enchanter-eggs', `The enchanter sells egg glass and keeper's seals, for those who leave eggs with a caretaker.`, { rumour: true, lies: [`The enchanter sells nothing, only advice.`], src: { kind: 'sells', shop: 'enchanter', items: ['egg-glass', 'keepers-seal'], buys: SHOPS.enchanter.buys } }))
}

const peoples = []
for (const p of PEOPLES) {
  const s = STANCE[p]
  if (s.honours.length === 0 && s.hates.length === 0) continue
  const wrong = ELEMENTS.filter((e) => !s.honours.includes(e) && !s.hates.includes(e))
  const parts = [s.honours.length > 0 ? `honour ${list(s.honours)} creatures` : null, s.hates.length > 0 ? `cannot stand ${list(s.hates)} ones` : null].filter(Boolean)
  peoples.push(f(`stance-${p}`, `The ${p} ${parts.join(' and ')}.`, {
    lies: [`The ${p} honour ${pick(wrong, p)} creatures above all.`, `The ${p} love every creature alike.`], rumour: true,
    unlocks: p === 'leafkin' ? ['leafkin'] : [], src: { kind: 'stance', people: p, honours: s.honours, hates: s.hates },
  }))
}
const LIKE_WORD = { shiny: 'shiny things', flower: 'flowers' }
const likes = Object.entries(LIKES).map(([p, [what]]) => `${LIKE_WORD[what]} for the ${p}`)
peoples.push(f('likes', `A gift of what a people loves counts double: ${list(likes)}.`, { rumour: true, lies: [`The ${Object.keys(LIKES)[0]} want only ${LIKE_WORD[Object.values(LIKES)[1][0]]}.`], unlocks: ['leafkin'], src: { kind: 'likes', likes: LIKES } }))
const talkers = PEOPLES.filter((p) => TRADES[p].length > 0)
const quiet = PEOPLES.filter((p) => TRADES[p].length === 0 && p !== 'humans')
peoples.push(f('news', `News crosses only where folk trade: ${list(talkers)} trade with humans, but the ${list(quiet)} keep to themselves.`, { rumour: true, lies: [`News crosses everywhere at once. Every people knows what you did by dawn.`], unlocks: ['leafkin'], src: { kind: 'news', talkers, quiet } }))

const topics = {
  beasts: { label: 'wild creatures', gated: false },
  taming: { label: 'taming', gated: false },
  elements: { label: 'the elements', gated: false },
  wares: { label: 'shops and services', gated: false },
  peoples: { label: 'the other peoples', gated: false },
  brewing: { label: 'brewing', gated: true },
}
const lore = { beasts: beastIntro, taming, elements, wares, peoples, brewing }
const path = {
  beasts: ['Tell me about', 'wild creatures.'], taming: ['How do I', 'tame a creature?'], elements: ['What are', 'the elements', 'good against?'],
  wares: ['What can I', 'buy and where?'], peoples: ['Tell me about', 'the other peoples.'], brewing: ['What do I need to', 'brew something?'],
}
for (const biome of Object.keys(BEASTS)) {
  topics[`${biome}beasts`] = { label: `${biomeWord(biome)} beasts`, gated: true }
  lore[`${biome}beasts`] = BEASTS[biome]
  path[`${biome}beasts`] = ['Tell me about', `the beasts of ${the(biome)}.`]
}

// What bodies know best: the hunting trades the beasts, the potion master brews, the enchanter and the trader the shops.
const hunters = (n) => Object.fromEntries(Object.keys(BEASTS).map((b) => [`${b}beasts`, n]))
const expert = {
  hunter: { beasts: 0.3, taming: 0.3, elements: 0.2, ...hunters(0.2), forestbeasts: 0.35 },
  trapper: { beasts: 0.3, taming: 0.2, ...hunters(0.2), snowbeasts: 0.4, cavernsbeasts: 0.3 },
  shepherd: { beasts: 0.2, taming: 0.35, forestbeasts: 0.2 },
  woodcutter: { beasts: 0.15, forestbeasts: 0.35, junglebeasts: 0.2 },
  fisherman: { swampbeasts: 0.3, watersbeasts: 0.5, junglebeasts: 0.1 },
  farmer: { beasts: 0.1, taming: 0.1 },
  miner: { canyonbeasts: 0.3, cavernsbeasts: 0.4, desertbeasts: 0.2, wares: 0.3, peoples: 0.1 },
  herbalist: { brewing: 0.45, forestbeasts: 0.1, junglebeasts: 0.1 },
  alchemist: { brewing: 0.55, wares: 0.4, elements: 0.35 },
  healer: { brewing: 0.3, peoples: 0.15 },
  blacksmith: { wares: 0.2 },
  innkeeper: { wares: 0.5, peoples: 0.2 },
  thief: { peoples: 0.2, wares: 0.1, desertbeasts: 0.15 },
  skald: { peoples: 0.35, beasts: 0.1, elements: 0.2, junglebeasts: 0.15 },
  battlemage: { elements: 0.5, wares: 0.4, taming: 0.25, beasts: 0.2 },
  jarlsthane: { peoples: 0.4, wares: 0.2 },
  shieldmaiden: { taming: 0.15, beasts: 0.1 },
}

export const POCKET = { topics, lore, path, expert }
