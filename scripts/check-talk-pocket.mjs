// Node-side gate for what people say of the Pocket layer (src/v2/talk/pocket-lore.js) and for sourpusses.
//
//   node scripts/check-talk-pocket.mjs
//
// Every tip is re-read from its spoken words and held to the game data (stats, habitat, elements, respect, shops, ingredients, recipes, trust); every lie is false against the same data. Sourpusses exist at a sensible rate, start cold, and warm to praise, gifts and time.

import { readFileSync } from 'node:fs'
import { SEED } from '../src/v2/config.js'
import { Heightmap } from '../src/v2/height/heightmap.js'
import { V2Height } from '../src/v2/height/field.js'
import { RELIEF_SHIPPED } from '../src/v2/height/relief.js'
import { Layers } from '../src/v2/layers/layers.js'
import { planTownsAndRoads } from '../src/v2/layers/world-plan.js'
import { LORE, TOPICS } from '../src/v2/talk/lore.js'
import { POCKET, FAMILIES, weakTo, biomeWord } from '../src/v2/talk/pocket-lore.js'
import { TalkWorld } from '../src/v2/talk/world.js'
import { Rapport } from '../src/v2/talk/rapport.js'
import { QuestLog, questsFor } from '../src/v2/talk/quests.js'
import { Conversation } from '../src/v2/talk/speak.js'
import { SOUR } from '../src/v2/talk/manners.js'
import { HABITATS } from '../src/pocket/habitat.js'
import { ELEMENTS, STRONG, RESISTS, matchup } from '../src/pocket/elements.js'
import { TAME, WILD } from '../src/pocket/respect.js'
import { STANCE, LIKES, TRADES } from '../src/pocket/trust.js'
import { SPOTS } from '../src/pocket/eggs.js'
import { ITEMS, INGREDIENTS, RECIPES, SHOPS, INN, RELEARN_MOVE, buyPrice } from '../src/pocket/items/index.js'
import { FORMS } from '../src/pocket/stats.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

const root = new URL('../public/world/', import.meta.url)
const hm = await Heightmap.read({ path: new URL('height.png', root), metaPath: new URL('height.json', root) })
const layers = Layers.deserialize(JSON.parse(readFileSync(new URL('layers.json', root), 'utf8')))
const field = new V2Height({ heightmap: hm, layers: new Layers(), seed: SEED, relief: RELIEF_SHIPPED })
field.setLayers(layers)
const { townPlan: { towns } } = planTownsAndRoads({ ground: (x, z) => hm.sample(x, z), surface: (x, z) => field.heightAt(x, z), layers, seed: SEED, keepClear: [{ x: -320, z: 1367, r: 0 }] })
const world = new TalkWorld(SEED, towns)
const EPOCH = 7
const quests = questsFor(world, EPOCH)
const ctxAt = (from, more = {}) => ({ world, rapport: new Rapport(), quests, log: new QuestLog(), epoch: EPOCH, from, hour: 12, known: new Set(), ...more })
const fire = (t) => ({ x: t.town.x, z: t.town.z })
const as = (m, traits) => ({ ...m, sour: false, traits: { ...m.traits, ...traits } })
const STRAIGHT = { honesty: 1, accuracy: 1, boast: 0, wariness: 0 }

const facts = Object.entries(POCKET.lore).flatMap(([topic, fs]) => fs.map((x) => ({ topic, ...x })))
check(facts.length >= 300, 'the Pocket layer adds hundreds of facts', `${facts.length} in ${Object.keys(POCKET.lore).length} topics`)
check(facts.every((x) => x.src !== null && x.lies.length > 0 && x.lies.every((l) => l !== x.truth)), 'every Pocket fact records its source and has a lie that differs from the truth')

// --- creature tips against the data ---
const SPOKEN_BIOME = Object.fromEntries([...new Set(Object.values(FORMS).map((F) => F.biome))].map((b) => [biomeWord(b), b]))
const biomesIn = (text) => [...text.matchAll(/the (\w+)/g)].map((m) => SPOKEN_BIOME[m[1]]).filter((b) => b !== undefined)
const elementsIn = (text) => ELEMENTS.filter((e) => new RegExp(`\\b${e}\\b`).test(text))
const fam = (family) => FAMILIES.find((f) => f.family === family).lead.form
const lead = (form) => Object.values(FORMS).find((F) => F.form === form)
const badTips = []
for (const x of facts.filter((y) => y.src.family !== undefined)) {
  const { kind, family } = x.src
  const hab = HABITATS[family]
  if (kind === 'home') {
    const said = biomesIn(x.truth), lied = biomesIn(x.lies[0])
    const homes = Object.values(FORMS).filter((F) => F.family === family).map((F) => F.biome)
    if (!(said.length > 0 && said.every((b) => hab.biomes.includes(b) || homes.includes(b)) && said.includes(lead(fam(family)).biome))) badTips.push(`${x.id} says ${said}`)
    if (!lied.some((b) => !hab.biomes.includes(b) && !homes.includes(b))) badTips.push(`${x.id} lie is true`)
  } else if (kind === 'weak') {
    const F = lead(x.src.form)
    const said = elementsIn(x.truth)
    if (!(said.length > 0 && said.every((e) => matchup(e, F.elements) > 1)) || ELEMENTS.some((e) => matchup(e, F.elements) > 1 && !said.includes(e))) badTips.push(`${x.id} says ${said}`)
    const lied = elementsIn(x.lies[0])
    if (!lied.some((e) => matchup(e, F.elements) <= 1)) badTips.push(`${x.id} lie is true`)
  } else if (kind === 'hours') {
    const said = ['dawn', 'midday', 'dusk', 'night'].filter((h) => x.truth.includes(h)).map((h) => (h === 'midday' ? 'day' : h))
    const all = x.truth.includes('any hour')
    if (all ? hab.hours.length !== 4 : JSON.stringify(said) !== JSON.stringify(hab.hours.filter((h) => said.includes(h)))) badTips.push(`${x.id} says ${said}`)
    if (!all && said.length !== hab.hours.length) badTips.push(`${x.id} hours count`)
  } else if (kind === 'group') {
    const m = x.truth.match(/groups of (\d+) to (\d+)/)
    const [lo, hi] = hab.group
    if (hi === 1 ? !x.truth.includes('keeps to itself') : !(m && +m[1] === lo && +m[2] === hi)) badTips.push(`${x.id} says ${x.truth}`)
  } else if (kind === 'tame') {
    const m = x.truth.match(/more than (\d+) Respect/)
    const F = lead(x.src.form)
    if (!(m && +m[1] === TAME.respectFrom + F.wildness)) badTips.push(`${x.id} says ${m?.[1]} for wildness ${F.wildness}`)
  }
}
check(badTips.length === 0, 'every creature tip (home, weakness, hours, group, taming cost) matches the data it was computed from', badTips.slice(0, 4).join('; '))
check(FAMILIES.length >= 40 && FAMILIES.every((fam) => facts.some((x) => x.src.family === fam.family && x.src.kind === 'home') && facts.some((x) => x.src.family === fam.family && x.src.kind === 'hours')), 'every family with a habitat has a home tip and an hours tip', `${FAMILIES.length} families`)

// --- the elements, taming, shops, the peoples, brewing ---
const bad = []
for (const x of facts) {
  const s = x.src
  if (s.kind === 'strong' && JSON.stringify(elementsIn(x.truth.split(' hits ')[1])) !== JSON.stringify(ELEMENTS.filter((e) => STRONG[s.attack].includes(e)))) bad.push(x.id)
  if (s.kind === 'resist' && JSON.stringify(elementsIn(x.truth.split('half from ')[1])) !== JSON.stringify(ELEMENTS.filter((e) => RESISTS[s.defend].includes(e)))) bad.push(x.id)
  if (s.kind === 'noble' && !(x.truth.includes(`${WILD.noble} Respect`) && x.truth.includes(`lose ${-WILD.ruthless}`))) bad.push(x.id)
  if (s.kind === 'respect' && !x.truth.includes(`below ${TAME.respectFrom} Respect`)) bad.push(x.id)
  if (s.kind === 'never' && !x.truth.includes(`${Math.round(TAME.best * 100)} times`)) bad.push(x.id)
  if (s.kind === 'treat') {
    const item = ITEMS[s.item]
    const kind = item.use.effects.find((e) => e.k === 'feed').kinds[0]
    if (!x.truth.endsWith(SPOTS[kind] + '.')) bad.push(x.id)
  }
  if (s.kind === 'inn' && !(x.truth.includes(`${INN.room} coin`) && x.truth.includes(`meal ${INN.meal}`))) bad.push(x.id)
  if (s.kind === 'sells') {
    const shop = SHOPS[s.shop]
    const stocked = new Set([...shop.core, ...shop.rotating].map(([id]) => id))
    if (!s.items.every((id) => stocked.has(id)) || JSON.stringify(s.buys) !== JSON.stringify(shop.buys)) bad.push(`${x.id} stock`)
  }
  if (s.kind === 'price' && (!x.truth.includes(`${buyPrice(s.item)} coin`) || x.lies.some((l) => new RegExp(`\\b${buyPrice(s.item)} coin`).test(l)))) bad.push(x.id)
  if (s.kind === 'relearn' && !(x.truth.includes(`${RELEARN_MOVE.H} coin`) && x.truth.includes(`${RELEARN_MOVE.A} for`))) bad.push(x.id)
  if (s.kind === 'stance') {
    const st = STANCE[s.people]
    if (JSON.stringify(elementsIn(x.truth)) !== JSON.stringify(ELEMENTS.filter((e) => st.honours.includes(e) || st.hates.includes(e)))) bad.push(x.id)
  }
  if (s.kind === 'likes' && !Object.keys(LIKES).every((p) => x.truth.includes(`the ${p}`))) bad.push(x.id)
  if (s.kind === 'news' && !s.talkers.every((p) => TRADES[p].length > 0) && s.quiet.some((p) => TRADES[p].length > 0)) bad.push(x.id)
  if (s.kind === 'ingredient') {
    const ing = INGREDIENTS.find((i) => i.id === s.id)
    if (!(ing.biomes.every((b) => x.truth.includes(biomeWord(b))) && Object.entries(ing.traits).every(([t, n]) => x.truth.includes(`${t} ${n}`)))) bad.push(x.id)
    if (SPOKEN_BIOME[x.lies[0].match(/in the (\w+)/)?.[1]] !== undefined && ing.biomes.includes(SPOKEN_BIOME[x.lies[0].match(/in the (\w+)/)[1]])) bad.push(`${x.id} lie is true`)
  }
  if (s.kind === 'recipe') {
    const r = RECIPES.find((y) => y.id === s.id)
    if (!Object.entries(r.needs).every(([t, n]) => x.truth.includes(`${t} ${n}`))) bad.push(x.id)
  }
}
check(bad.length === 0, 'every element, taming, shop, price, people, ingredient and recipe tip matches the game data', bad.slice(0, 5).join('; '))
check(Object.keys(STRONG).length === ELEMENTS.length && weakTo(['Fire']).every((e) => matchup(e, ['Fire']) > 1), 'the weakness helper agrees with the matchup table')

// --- the topics are wired into the engine ---
check(Object.keys(POCKET.topics).every((t) => TOPICS[t] !== undefined && LORE[t] === POCKET.lore[t]), 'every Pocket topic is a lore topic with its facts')
const folk = world.towns.flatMap((t) => t.minds).filter((m) => m.kind === 'human' && m.cls !== 'child')
const tipTopics = Object.keys(POCKET.topics)
const said = []
for (const m of folk) {
  const c = new Conversation(as(m, STRAIGHT), ctxAt(fire(world.townOf(m))))
  for (const t of tipTopics) {
    const line = c.say(`lore:${t}`)
    if (/undefined|\[object/.test(line.text)) said.push(`${m.name}/${t}: ${line.text}`)
    if (line.claim !== null && !LORE[t].some((x) => x.truth === line.claim)) said.push(`${m.name}/${t} claimed a falsehood: ${line.claim}`)
  }
}
check(said.length === 0, 'honest people asked of every Pocket topic say a true tip or admit they do not know, with no broken text', said.slice(0, 3).join('; '))
const heard = tipTopics.filter((t) => folk.some((m) => new Conversation(as(m, STRAIGHT), ctxAt(fire(world.townOf(m)))).say(`lore:${t}`).claim !== null))
check(heard.length === tipTopics.length, 'someone in the towns can tell each Pocket topic', tipTopics.filter((t) => !heard.includes(t)).join(', '))
const fibs = folk.flatMap((m) => tipTopics.map((t) => new Conversation(as(m, { honesty: 0, accuracy: 0, boast: 1, wariness: 0 }), ctxAt(fire(world.townOf(m)))).say(`lore:${t}`))).filter((l) => l.claim !== null && !tipTopics.some((t) => LORE[t].some((x) => x.truth === l.claim || x.seen === l.claim)))
check(fibs.length === 0, 'a dishonest, boastful person asked of any Pocket topic (shops, taming, elements, beasts, peoples, brewing) still tells the truth or shrugs', fibs[0]?.text)

// --- sourpusses ---
const sours = folk.filter((m) => m.sour)
const rate = sours.length / folk.length
check(rate >= 0.07 && rate <= 0.25, 'about one adult in seven is a sourpuss', `${sours.length} of ${folk.length} (${(rate * 100).toFixed(0)}%)`)
check(world.towns.every((t) => t.minds.every((m) => m.sour === false || (m.kind === 'human' && m.cls !== 'child'))) && world.towns.every((t) => t.minds.some((m) => !m.sour && m.cls !== 'child')), 'no child is a sourpuss and no town is all sourpusses')
const sour = sours[0]
const fresh = () => ({ m: sour, ctx: ctxAt(fire(world.townOf(sour))) })
const coldOf = (m, ctx) => new Conversation(m, ctx)
{
  const { m, ctx } = fresh()
  const sweet = coldOf({ ...m, sour: false }, ctx)
  const c = coldOf(m, ctx)
  check(c._standing() < sweet._standing() && /^Hmph/.test(c.opener().text) && !/^Hmph/.test(sweet.opener().text), 'a sourpuss starts cold and greets gruffly where the same person unsoured would not', c.opener().text)
}
{
  const { m, ctx } = fresh()
  const c = coldOf(m, ctx)
  const start = c._standing()
  c.say('talk:self')
  c.say('nice:work')
  c.say('nice:craft')
  const one = c._standing() - start
  check(one > 0 && c._standing() < 0, 'praise warms a sourpuss but one day of it is not enough to win them', `${start.toFixed(2)} -> ${c._standing().toFixed(2)}`)
}
{
  const { m, ctx } = fresh()
  let days = 0
  for (; days < 6 && coldOf(m, ctx)._standing() < 0; days++) {
    ctx.epoch = EPOCH + days
    const c = coldOf(m, ctx)
    c.say('talk:self')
    for (const move of ['greet', 'thanks', 'work', 'craft', 'life']) c.say(`nice:${move}`)
  }
  check(coldOf(m, ctx)._standing() >= 0 && days >= 2 && days <= 5, 'a sourpuss is won over by a few days of kind words', `${days} days`)
}
{
  const { m, ctx } = fresh()
  const c = coldOf(m, ctx)
  const before = c._standing()
  c.give('a trinket')
  check(c._standing() - before >= SOUR.gift - 1e-9 && c._standing() - before < SOUR.chill, 'a small gift warms a sourpuss a little, not all at once', `+${(c._standing() - before).toFixed(2)}`)
  const wanting = sours.find((s) => ['alchemist', 'innkeeper', 'farmer', 'shepherd', 'herbalist', 'healer', 'fisherman', 'woodcutter', 'hunter'].includes(s.body))
  if (wanting !== undefined) {
    const c2 = coldOf(wanting, ctxAt(fire(world.townOf(wanting))))
    const was = c2._standing()
    const want = { alchemist: 'red mushrooms', innkeeper: 'fish', farmer: 'eggs', shepherd: 'carrots', herbalist: 'mushrooms', healer: 'mushrooms', fisherman: 'butterflies', woodcutter: 'a sharp stick', hunter: 'carrots' }[wanting.body]
    c2.give(want)
    check(was < 0 && c2._standing() >= 0, 'the gift a sourpuss wants wins them over at once', `${wanting.body}: ${was.toFixed(2)} -> ${c2._standing().toFixed(2)}`)
  }
}
{
  const m = sours.find((s) => s.body !== 'jarlsthane') ?? sour
  const ctx = ctxAt(fire(world.townOf(m)))
  const cold = coldOf({ ...m, traits: { ...m.traits, wariness: 0.5, chattiness: 0.5, kindness: 0.5 } }, ctx)
  const warm = coldOf({ ...m, sour: false, traits: { ...m.traits, wariness: 0.5, chattiness: 0.5, kindness: 0.5 } }, ctx)
  check(cold.tone === 'curt' && warm.tone !== 'curt', 'a cold sourpuss is curt and the same person unsoured is not', `${cold.tone} vs ${warm.tone}`)
}

console.log(failures === 0 ? '\nall talk-pocket checks pass' : `\n${failures} talk-pocket check(s) FAILED`)
process.exit(failures === 0 ? 0 : 1)
