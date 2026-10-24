// Node-side gate for the tips people give (src/v2/talk/tips.js, design/pocket/systems/tips.md).
//
//   node scripts/check-tips.mjs
//
// Every entry has a knower and a trigger, each trigger fires its tip in a constructed state and not in the quiet one, cooldowns and memory hold, the dialogue offers a topic only once she knows it and only to someone who knows a tip of it, and the place speakers raise and answer tips in their own voices once she holds their tongue.

import { readFileSync } from 'node:fs'
import { SEED } from '../src/v2/config.js'
import { Heightmap } from '../src/v2/height/heightmap.js'
import { V2Height } from '../src/v2/height/field.js'
import { RELIEF_SHIPPED } from '../src/v2/height/relief.js'
import { Layers } from '../src/v2/layers/layers.js'
import { planTownsAndRoads } from '../src/v2/layers/world-plan.js'
import { TalkWorld } from '../src/v2/talk/world.js'
import { Rapport } from '../src/v2/talk/rapport.js'
import { QuestLog, questsFor } from '../src/v2/talk/quests.js'
import { Conversation } from '../src/v2/talk/speak.js'
import { villageMinds } from '../src/v2/talk/mind.js'
import { PocketHost } from '../src/v2/talk/pocket-host.js'
import { TIPS, TIP_TOPICS, TIP_GAP, BASE_STATE, HEARSAY_FRAME, TipBook, humanWho, knows, saying, stateOf, tipsOf } from '../src/v2/talk/tips.js'
import { TRADES } from '../src/v2/layers/trades.js'
import { PEOPLES } from '../src/pocket/trust.js'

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

// --- the catalogue ---
const BODIES = Object.keys(TRADES.roles)
const CLASSES = new Set(Object.values(TRADES.roles))
const SPECIAL = new Set(['survivor', 'hermit', 'adult', 'leafkin'])
const tokenOk = (b) => SPECIAL.has(b) || BODIES.includes(b) || (b.startsWith('cls:') && CLASSES.has(b.slice(4))) || (b.startsWith('people:') && PEOPLES.includes(b.slice(7)))
const whoOf = (token) => {
  if (token === 'survivor' || token === 'hermit' || token === 'leafkin') return { kind: token }
  if (token === 'adult') return { kind: 'human', body: 'innkeeper', cls: 'folk' }
  if (token.startsWith('people:')) return { kind: 'people', people: token.slice(7) }
  if (token.startsWith('cls:')) return { kind: 'human', body: BODIES.find((b) => TRADES.roles[b] === token.slice(4)), cls: token.slice(4) }
  return { kind: 'human', body: token, cls: TRADES.roles[token] }
}

check(new Set(TIPS.map((t) => t.id)).size === TIPS.length, 'every tip has its own id', `${TIPS.length} tips`)
check(TIPS.every((t) => t.topic in TIP_TOPICS && t.opens.every((o) => o in TIP_TOPICS)), 'every tip is under a known topic and opens only known topics')
check(Object.keys(TIP_TOPICS).every((k) => TIPS.some((t) => t.topic === k)), 'every topic has at least one tip', `${Object.keys(TIP_TOPICS).length} topics`)
check(TIPS.every((t) => t.by.length > 0 && t.by.every(tokenOk)), 'every tip has at least one knower, each a real body, class or people')
check(TIPS.every((t) => t.raise.length > 0 && t.raise.every(([id, when, ex]) => typeof id === 'string' && typeof when === 'function' && typeof ex === 'object')), 'every tip has at least one trigger')
check(TIPS.every((t) => t.say.length > 0 && !t.say.includes('—')), 'every tip has words and none use an em dash')
check(TIPS.filter((t) => t.by.includes('leafkin')).every((t) => t.lk !== null && !/\b(I|the|a|an)\b/.test(t.lk)), 'a tip the Leafkin know is given in pidgin: no "I", no articles')
check(TIPS.filter((t) => t.by.some((b) => b.startsWith('people:'))).every((t) => t.by.filter((b) => b.startsWith('people:')).every((b) => t.voices[b.slice(7)] !== undefined)), 'a tip a people knows has that people\'s own words')
check(TIPS.every((t) => t.by.every((b) => { const w = whoOf(b); return knows(t, w) && saying(t, w).length > 0 })), 'every knower resolves to someone who knows the tip and has words for it')
check(Object.keys(TIP_TOPICS).every((k) => TIPS.filter((t) => t.topic === k).some((t) => t.by.some((b) => b === 'adult' || BODIES.includes(b) || b.startsWith('cls:')))), 'every topic can be asked of someone in a town')

const REQUIRED = {
  fighting: 'fights', growing: 'XP, levelling and evolution', taming: 'taming', elements: 'elements and moves', respect: 'Respect and obedience', pocket: 'the Pocket, the Fold and the enchanter table', eggs: 'eggs and nests',
  hunting: 'rustle, readout and day-seeded spawns', roads: 'the danger gradient and road gates', mazes: 'labyrinths', caves: 'caves', corruption: 'corruption', gear: 'items, brewing and gathering', signals: 'the flare gun',
  tongues: 'the language gap', leafkin: 'Leafkin shrinking and glades', standing: 'trust bands', trainers: 'trainers', coin: 'the economy', rest: 'inn rest and healing', wrecks: 'wrecks and salvage', finding: 'the road to a town',
}
check(Object.keys(REQUIRED).every((k) => k in TIP_TOPICS) && Object.keys(TIP_TOPICS).every((k) => k in REQUIRED), 'the topics cover the required mechanics and nothing else', Object.keys(REQUIRED).filter((k) => !(k in TIP_TOPICS)).join(','))
for (const id of ['follow-road', 'leaf-gatherer', 'flare-mark', 'tame-kneel', 'wreck-salvage', 'egg-caretaker', 'road-gates', 'rustle', 'maze-torches', 'cave-light', 'corrupt-sign', 'tongue-gap', 'trust-bands', 'coin-basics', 'inn-rest', 'trainer-menu', 'day-spawns']) {
  check(TIPS.some((t) => t.id === id), `the catalogue has the ${id} tip`)
}
check(TIPS.find((t) => t.id === 'follow-road').by.includes('survivor') && TIPS.find((t) => t.id === 'follow-road').repeat !== null, 'the survivor\'s "follow the road" tip repeats')
check(/glade/.test(TIPS.find((t) => t.id === 'leaf-gatherer').say) && /mark/.test(TIPS.find((t) => t.id === 'leaf-gatherer').say) && TIPS.find((t) => t.id === 'leaf-gatherer').by.includes('leafkin'), 'the glade-gatherer tip says follow the gatherer, then mark the glade, and a Leafkin can give it')

// --- triggers ---
const book = () => new TipBook(new Set())
check(TIPS.every((t) => !t.raise.some(([, when]) => when(stateOf()))), 'no trigger fires in the quiet state', TIPS.flatMap((t) => t.raise.filter(([, w]) => w(stateOf())).map(([id]) => `${t.id}/${id}`)).join(','))
const missed = []
for (const t of TIPS) {
  for (const [id, when, ex] of t.raise) {
    const state = stateOf(ex)
    if (!when(state)) { missed.push(`${t.id}/${id} (state does not satisfy it)`); continue }
    for (const token of t.by) {
      const who = whoOf(token)
      const got = book().raise(who, state, 5000, 'basic', [t])
      if (got !== t) missed.push(`${t.id}/${id} for ${token}`)
    }
  }
}
check(missed.length === 0, 'every trigger fires its tip in a constructed state, for every knower', missed.slice(0, 4).join('; '))
check(book().raise(whoOf('innkeeper'), stateOf({ held: 1, danger: 0.3 }), 5000, 'native', TIPS.filter((t) => t.by.includes('survivor'))) === null, 'someone who knows nothing of the state raises nothing')
const hunter = whoOf('hunter')
const wildState = stateOf({ held: 1, danger: 0.3, free: 1 })
const fresh = new Set()
const b1 = new TipBook(fresh)
const first = b1.raise(hunter, wildState, 5000)
check(first !== null && knows(first, hunter) && first.raise.some((r) => r[1](wildState)), 'a hunter on wild ground raises a tip that fits and that he knows', first && first.id)
check(b1.raise(hunter, wildState, 5000 + TIP_GAP.any - 1) === null, 'a second tip waits out the cooldown')
const second = b1.raise(hunter, wildState, 5000 + TIP_GAP.any)
check(second !== null && second !== first, 'after the cooldown the next tip is a different one', second && second.id)
check(fresh.has(`told:${first.id}`) && fresh.has(`told:${second.id}`), 'what she was told is kept in her known set')
const b2 = new TipBook(fresh)
b2.restore(b1.save())
const seenAgain = []
for (let m = 5000 + 2 * TIP_GAP.any; seenAgain.length < 40; m += TIP_GAP.any) { const t = b2.raise(hunter, wildState, m); if (t === null) break; seenAgain.push(t.id) }
check(!seenAgain.includes(first.id) && !seenAgain.includes(second.id) && new Set(seenAgain).size === seenAgain.length, 'a saved and restored book never tells a told tip again', seenAgain.join(','))
const road = TIPS.find((t) => t.id === 'follow-road')
const lost = stateOf({ townReached: false, sinceOpened: 30 })
const b3 = book()
check(b3.raise(whoOf('survivor'), lost, 1000, 'native', [road]) === road, 'the survivor reminds her of the road while she has found no town')
check(b3.raise(whoOf('survivor'), lost, 1000 + road.repeat - 1, 'native', [road]) === null, 'the road reminder holds until its repeat time')
check(b3.raise(whoOf('survivor'), lost, 1000 + road.repeat, 'native', [road]) === road, 'the road reminder comes again after its repeat time')
check(b3.raise(whoOf('survivor'), stateOf({ townReached: true }), 1000 + 3 * road.repeat, 'native', [road]) === null, 'once a town is reached the survivor stops reminding her')
check(book().raise(whoOf('people:windsworn'), stateOf({ egg: true }), 5000, null) === null, 'a people whose tongue she lacks raises nothing')
const heard = book().raise(whoOf('people:windsworn'), stateOf({ egg: true }), 5000, 'basic')
check(heard !== null && saying(heard, whoOf('people:windsworn')) === heard.voices.windsworn, 'a people she can follow raises a tip in its own words', heard && heard.id)
const awareBook = book()
awareBook.sync(stateOf({ egg: true }))
check(awareBook.known.has('tip:eggs') && !awareBook.known.has('tip:caves'), 'a topic is known once her state shows it exists, and not before')

// --- the dialogue offers ---
const EPOCH = 7
const quests = questsFor(world, EPOCH)
const ctxAt = (known) => ({ world, rapport: new Rapport(), quests, log: new QuestLog(), epoch: EPOCH, from: { x: world.towns[0].town.x, z: world.towns[0].town.z }, hour: 12, known })
const base = world.towns.flatMap((t) => t.minds).find((m) => m.cls === 'folk')
const as = (body) => ({ ...base, body, cls: TRADES.roles[body], sour: false })
const chips = (mind, known) => new Conversation(mind, ctxAt(known)).menu().filter((c) => c.topic.startsWith('tip:')).map((c) => c.topic)
check(chips(as('hunter'), new Set()).length === 0, 'a topic she has not heard of is not offered')
check(chips(as('hunter'), new Set(['tip:fighting'])).join() === 'tip:fighting', 'a topic she knows of is offered to a hunter who knows it')
check(!chips(as('hunter'), new Set(['tip:coin'])).includes('tip:coin') && chips(as('innkeeper'), new Set(['tip:coin'])).includes('tip:coin'), 'a topic is offered only to someone who knows a tip of it')
check(chips(as('child-villager-2'), new Set(['tip:fighting', 'tip:hunting'])).join() === 'tip:hunting', 'a child knows what a child would and not what a hunter would')
const talk = new Conversation(as('hunter'), ctxAt(new Set(['tip:fighting'])))
const asked1 = talk.say('tip:fighting')
const known1 = tipsOf('fighting', hunter)
check(known1.some((t) => t.say === asked1.text), 'asking for advice gets a tip the speaker knows, in words', asked1.text.slice(0, 60))
const asked2 = talk.say('tip:fighting')
check(asked2.text !== asked1.text && known1.some((t) => t.say === asked2.text), 'asking again gets a different tip')
check(talk.ctx.known.has(`told:${known1.find((t) => t.say === asked1.text).id}`) && talk.ctx.known.has('tip:elements'), 'what she was told is remembered and opens the topics it names')
let drained = null
for (let i = 0; i < known1.length + 1; i++) drained = talk.say('tip:fighting')
check(drained.claim === null && /all I know/.test(drained.text), 'when the speaker has no more, they say so')
const leaf = villageMinds(12345, 6, [0, 1, 2, 3, 4, 0])[0]
const leafChat = new Conversation(leaf, ctxAt(new Set(['tip:leafkin', 'tip:fighting', 'tip:eggs'])))
check(leafChat.menu().filter((c) => c.topic.startsWith('tip:')).map((c) => c.topic).sort().join() === 'tip:eggs,tip:leafkin', 'a leafkin is offered only the topics it has pidgin for')
const leafSays = leafChat.say('tip:leafkin')
check(tipsOf('leafkin', { kind: 'leafkin' }).some((t) => t.lk === leafSays.text), 'a leafkin gives its tip in pidgin', leafSays.text)

// --- the place speakers ---
const settlements = Object.entries({ leafkin: 'forest', windsworn: 'canyon', mirefolk: 'swamp', bonewardens: 'snow' }).map(([people, biome], i) => ({ id: `${people}:${i * 400},${i * -300}`, name: `Home of ${people}`, people, biome, x: i * 400 + 3000, z: i * -300 - 2000 }))
const biomes = ['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow']
const opening = { x: -320, z: 1367, nx: 1, nz: 0 }
let game = {}
const build = (known, state = null) => new PocketHost(world, {
  biomeOf: (p) => biomes[Math.abs(Math.round(p.x + p.z)) % biomes.length], settlements, caves: [{ x: -2000, z: 1500 }], sites: [{ id: 'site0', name: 'the wreck', kind: 'wreck', x: -3000, z: -1500 }], hermit: null, opening,
  held: () => ({}), slots: () => 8, slotsFree: () => 6, take: () => {}, night: () => {}, deliver: () => {}, known, tipState: () => game, state,
})
const plain = build(null)
plain.questEvent('pocket-opened')
const known = new Set()
const host = build(known)
host.questEvent('pocket-opened')
game = { hour: 12, coins: 20 }
const hailed = host.speak('survivor', 1000)
const bare = plain.speak('survivor', 1000)
check(hailed.options.slice(0, bare.options.length).map((o) => o.id).join() === bare.options.map((o) => o.id).join(), 'tips add to the survivor\'s own options and leave them as they were')
check(hailed.text.startsWith(bare.text) && hailed.text.length > bare.text.length && /follow the road/i.test(hailed.text), 'the survivor raises "follow the road" while she has found no town', hailed.text.slice(bare.text.length).slice(0, 70))
check(hailed.options.some((o) => o.id === 'tip:finding') && hailed.options.some((o) => o.id === 'tip:wrecks'), 'the survivor offers the topics she may ask him about', hailed.options.map((o) => o.id).filter((i) => i.startsWith('tip:')).join())
const ask = host.choose('survivor', 'tip:wrecks', 1001)
check(/salvage/i.test(ask.text) && ask.options.some((o) => o.id === 'tip:wrecks'), 'asking the survivor about wrecks gets the salvage tip and keeps the talk open')
check(host.raiseTip({ kind: 'human', body: 'hunter', cls: 'folk' }, 1002) === null, 'a tip raised within the cooldown of another is held back')
check(plain.raiseTip({ kind: 'human', body: 'hunter', cls: 'folk' }, 5000) === null, 'a host with no known set raises no tips')
const windsworn = settlements.find((s) => s.people === 'windsworn')
const w0 = host.speak(windsworn.id, 2000)
check(!w0.options.some((o) => o.id.startsWith('tip:')), 'a people whose tongue she lacks offers no tips')
host.quests.main.facts.books.windsworn = ['basic']
game = { hour: 12, coins: 20, egg: true }
const w1 = host.speak(windsworn.id, 9000)
check(w1.options.some((o) => o.id === 'tip:eggs'), 'once she holds their tongue, the Windsworn offer the topics she knows of', w1.options.map((o) => o.id).join())
const w2 = host.choose(windsworn.id, 'tip:eggs', 9001)
check(Object.values(TIPS.find((t) => t.id === 'egg-colours').voices).includes(w2.text) || TIPS.filter((t) => t.topic === 'eggs').some((t) => t.voices.windsworn === w2.text), 'a Windsworn answers in the Windsworn\'s own words', w2.text.slice(0, 60))
const saved = host.save()
const again = build(known, JSON.parse(JSON.stringify(saved)))
check(again.tips.last === host.tips.last && Object.keys(again.tips.at).length === Object.keys(host.tips.at).length, 'the cooldown clock and what was told survive a save and a reload')
check(BASE_STATE.townReached === true && Object.keys(stateOf({ hour: 23 })).includes('night') && stateOf({ hour: 23 }).night === true && stateOf({ hour: 12 }).night === false, 'the constructed state derives night from the hour')

// --- fact and hearsay ---
const hearsay = TIPS.filter((t) => t.tall !== null)
const facts = TIPS.filter((t) => t.tall === null)
check(hearsay.length >= 6 && facts.length > hearsay.length, 'the catalogue marks most tips as fact and a handful of legends and hints as hearsay-eligible', `${hearsay.length} hearsay, ${facts.length} fact`)
check(hearsay.every((t) => t.tall.says.length > 0 && t.tall.says.every((x) => x.toLowerCase().includes(t.tall.anchor) && !HEARSAY_FRAME.test(x) && !x.includes('—'))), 'every hearsay version is still about its anchor, the real thing it points at')
check(hearsay.every((t) => t.say.toLowerCase().includes(t.tall.anchor)), 'every hearsay-eligible tip\'s true version names the same anchor')
check(hearsay.every((t) => t.by.some((x) => BODIES.includes(x) || x.startsWith('cls:') || x === 'adult')), 'a hearsay-eligible tip is one a town person tells')
const noteller = { ...whoOf('hunter'), tells: () => false }
const alwaysTall = { ...whoOf('hunter'), tells: () => true }
check(TIPS.every((t) => saying(t, noteller) === t.say), 'an honest teller gives every tip as the truth')
check(facts.every((t) => saying(t, alwaysTall) === t.say && saying(t, { ...alwaysTall, kind: 'leafkin' }) === t.lk), 'a fact is told true even by one who would tell tall tales (no hearsay version exists for it)')
check(hearsay.every((t) => HEARSAY_FRAME.test(saying(t, alwaysTall)) && saying(t, alwaysTall) !== t.say && saying(t, alwaysTall).toLowerCase().includes(t.tall.anchor)), 'a hearsay-eligible tip told tall is always framed ("They say...") and still about the real thing')
const everyone = world.towns.flatMap((t) => t.minds).filter((m) => m.kind === 'human' && m.cls !== 'child')
const spoken = (mind, tip) => saying(tip, humanWho(mind, SEED))
const lied = []
for (const m of everyone) for (const t of TIPS) {
  const said = spoken(m, t)
  if (said !== t.say && !(t.tall !== null && HEARSAY_FRAME.test(said) && t.tall.says.some((x) => said.endsWith(x)))) lied.push(`${m.name}/${t.id}: ${said}`)
}
check(lied.length === 0, 'across every adult in every town, a tip is the truth or a framed hearsay version of a hearsay-eligible tip, never anything else', lied[0])
check(everyone.every((m) => hearsay.every((t) => spoken({ ...m, traits: { ...m.traits, honesty: 1 } }, t) === t.say)), 'someone fully honest never passes on hearsay')
const split = hearsay.filter((t) => everyone.some((m) => spoken(m, t) === t.say) && everyone.some((m) => HEARSAY_FRAME.test(spoken(m, t))))
check(split.length > 0, 'different people disagree about a hearsay-eligible tip: some tell the truth, some the tale', split.map((t) => t.id).join(', '))
check(everyone.every((m) => hearsay.every((t) => spoken(m, t) === spoken(m, t))), 'the same person tells the same version every time')
const leafLine = TIPS.filter((t) => t.by.includes('leafkin') && t.tall !== null).every((t) => saying(t, { kind: 'leafkin', tells: () => true }) === t.lk)
check(leafLine, 'a Leafkin tells its tip in pidgin, true, even for a hearsay-eligible one')
const dishonest = { ...base, body: 'herbalist', cls: 'folk', sour: false, traits: { ...base.traits, honesty: 0 } }
const askDishonest = new Conversation(dishonest, ctxAt(new Set(['tip:leafkin'])))
const lines = []
for (let i = 0; i < 8; i++) lines.push(askDishonest.say('tip:leafkin').text)
const leafTips = tipsOf('leafkin', humanWho(dishonest, SEED))
check(lines.every((l) => leafTips.some((t) => t.say === l || (t.tall !== null && HEARSAY_FRAME.test(l) && t.tall.says.some((x) => l.endsWith(x)))) || /all I know/.test(l)), 'a fully dishonest person asked for advice on the Leafkin gives true tips or framed hearsay, never an unframed falsehood', lines.find((l) => !leafTips.some((t) => t.say === l)))
check(lines.some((l) => HEARSAY_FRAME.test(l)), 'a fully dishonest person does pass on hearsay when asked about a hearsay-eligible subject', lines[0])

if (failures > 0) {
  console.log(`\n${failures} check(s) failed`)
  process.exit(1)
}
console.log('\nall tip checks passed')
