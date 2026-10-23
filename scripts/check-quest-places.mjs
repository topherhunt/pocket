// Node-side gate for the main line's client triggers (design/pocket/quests/engine.md, Client triggers).
//
//   node scripts/check-quest-places.mjs
//
// Every event type the engine takes has a firing site in the client; the hermit's hut is sited on level snow ground beside a cave mouth and turns the stranger away until the maker's village is reached; then a headless PocketHost is played from the shore to `end` through the same calls the game makes (arrivals, wreck salvage, townsfolk's lines, place speakers' options), asserting the beat after each step.

import { readFileSync } from 'node:fs'
import { SEED } from '../src/v2/config.js'
import { Heightmap } from '../src/v2/height/heightmap.js'
import { V2Height } from '../src/v2/height/field.js'
import { RELIEF_SHIPPED } from '../src/v2/height/relief.js'
import { Layers } from '../src/v2/layers/layers.js'
import { planTownsAndRoads } from '../src/v2/layers/world-plan.js'
import { TalkWorld } from '../src/v2/talk/world.js'
import { PocketHost, SET_OUT_S, WALK_OFF_S } from '../src/v2/talk/pocket-host.js'
import { OpeningBeast, BEAST } from '../src/v2/opening-beast.js'
import { siteHermit, HERMIT } from '../src/v2/layers/settlements.js'
import { EVENT_TYPES, BEAT_IDS } from '../src/pocket/quests/main.js'
import { missing } from '../src/pocket/quests/flare.js'
import { GIFTS, REMEDY } from '../src/pocket/quests/places.js'
import { ITEMS } from '../src/pocket/items/index.js'
import { PEOPLES } from '../src/pocket/trust.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

// Every engine event is named in a client file that fires it.
const CLIENT = ['src/v2/talk/pocket-host.js', 'src/pocket/quests/places.js', 'src/v2/main.js', 'src/pocket/quests/flare.js']
const sources = CLIENT.map((f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'))
for (const type of EVENT_TYPES) {
  const site = CLIENT.find((f, i) => new RegExp(`(questEvent\\(|type: |\\[|teaches: )'${type}'`).test(sources[i]))
  check(site !== undefined, `event ${type} has a client firing site`, site)
}

// The items the speakers ask for exist.
for (const item of [...Object.values(GIFTS).flat(), ...Object.values(REMEDY)]) check(item in ITEMS, `speaker item ${item} is a real item`)

const root = new URL('../public/world/', import.meta.url)
const hm = await Heightmap.read({ path: new URL('height.png', root), metaPath: new URL('height.json', root) })
const layers = Layers.deserialize(JSON.parse(readFileSync(new URL('layers.json', root), 'utf8')))
const field = new V2Height({ heightmap: hm, layers: new Layers(), seed: SEED, relief: RELIEF_SHIPPED })
field.setLayers(layers)
const surface = (x, z) => field.heightAt(x, z)
const { townPlan: { towns } } = planTownsAndRoads({ ground: (x, z) => hm.sample(x, z), surface, layers, seed: SEED, keepClear: [{ x: -320, z: 1367, r: 0 }] })

// The hermit's site on stand-in mouths: a snow mouth with level ground wins over nearer ones that are steep or wet.
const mouths = [{ id: 0, x: -321 + 13, z: -345, nx: -1, nz: 0 }, { id: 1, x: 4000, z: 4000, nx: 1, nz: 0 }]
const biome = (x, z) => (x > 3000 ? 'forest' : 'snow')
const hermitSite = siteHermit({ seed: SEED, mouths, biome, surface, from: towns[0], sites: [], wetAt: () => false })
check(hermitSite.people === 'hermit' && hermitSite.biome === 'snow' && hermitSite.id === 'hermit', 'the hermit site is a snow site named hermit')
check(Math.hypot(hermitSite.x - mouths[0].x, hermitSite.z - mouths[0].z) > 8 && hermitSite.r === HERMIT.r, 'the hut stands clear of the cave mouth it is beside')
let threw = false
try { siteHermit({ seed: SEED, mouths: [mouths[1]], biome, surface, from: towns[0], sites: [], wetAt: () => false }) } catch { threw = true }
check(threw, 'with no snow mouth, siting the hermit throws')

// The play-through.
const world = new TalkWorld(SEED, towns)
const where = { leafkin: 'forest', windsworn: 'canyon', mirefolk: 'swamp', bonewardens: 'snow', rememberers: 'snow' }
const settlements = Object.entries(where).map(([people, b], i) => ({ id: `${people}:${i}`, people, biome: b, x: 3000 + i * 500, z: -2000 - i * 300 }))
const hermit = { x: -3500, z: 2000 }
const biomes = ['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow']
const held = {}
const mail = []
let nights = 0
let slots = 8
let host
const COVE = { x: -2950, z: -520, nx: 1, nz: 0 }
const build = (opening = COVE) => new PocketHost(world, {
  opening,
  biomeOf: (p) => biomes[Math.abs(Math.round(p.x + p.z)) % biomes.length], settlements, caves: [{ x: -2000, z: 1500 }], sites: [{ id: 'wreck:0', name: 'the old wreck', kind: 'wreck', x: -3000, z: -1500 }],
  hermit, held: () => held, slots: () => slots, take: (id) => { held[id]-- }, deliver: (l) => mail.push(l),
  night: () => { nights++; host.questEvent('hermit-met'); host.questEvent('creature-chose', { respect: 80 }) },
})
host = build()
const done = (id) => id in host.quests.main.done
const expect = (id, label) => check(done(id), label, id)
let t = 1000
const tick = () => { t += 60 }
const at = (x, z) => { tick(); host.update(t, x, z) }
const roleOf = (town, role) => town.npcs.find((n) => n.role === role)

// The opening: the survivor, the Pocket, the beast, all before the first town.
check(host.present().some((k) => k.id === 'survivor') && host.speakers.find((k) => k.id === 'survivor').body === 'fisherman', 'the survivor is a speaker at the cove')
check(host.tab().every((l) => !/hermit/i.test(l)), 'the Quests tab names no hermit before the maker\'s village')
let sv = host.speak('survivor', t)
expect('survivor', 'hailing the survivor is the survivor beat')
check(sv.options.map((o) => o.id).join() === 'answer:come,answer:stay', 'he asks her to come or stay')
sv = host.choose('survivor', 'answer:stay', t)
expect('pocket', 'answering is the pocket beat')
check(sv.options.map((o) => o.id).join() === 'open', 'once she has answered, he gives her the Pocket to open')
check(!host.beastDue(), 'the beast is not due before the Pocket is open')
host.choose('survivor', 'open', t)
expect('starter', 'opening the Pocket is the starter beat')
check(host.present().some((k) => k.id === 'survivor') && !host.beastDue(), 'the survivor stays at the cove just after the Pocket is opened')
t += SET_OUT_S
host.update(t, 9000, 9000)
check(!host.present().some((k) => k.id === 'survivor') && host.walkedOff() === 0 && !host.beastDue(), 'a minute later the survivor sets out inland and the beast is not yet due')
t += WALK_OFF_S / 2
host.update(t, 9000, 9000)
check(host.walkedOff() > 0 && !host.beastDue(), 'he is partway along his walk')
t += WALK_OFF_S / 2
host.update(t, 9000, 9000)
check(host.walkedOff() === null && host.beastDue(), 'once he has walked out of sight the beast is due')
host.questEvent('beast-resolved', { how: 'fight' })
check(!host.beastDue(), 'a resolved beast is no longer due')
const skipped = build()
skipped.update(t, world.towns[0].town.x, world.towns[0].town.z)
check(['survivor', 'pocket', 'starter', 'beast', 'village'].every((b) => b in skipped.quests.main.done), 'a player who skipped the opening scenes has them recorded on reaching the first town')

// The beast's walk, headless.
{
  const b = new OpeningBeast(COVE)
  let engaged = 0
  b.onEncounter = () => engaged++
  const list = () => b.list([]).length
  const feet = { x: COVE.x + 10, z: COVE.z }
  b.step(0, false, feet); b.step(1, false, feet)
  check(list() === 0, 'the beast stays in the trees while the story has not called it')
  b.step(2, true, feet)
  check(list() === 1 && b.mode === 'stalk', 'called, with her at the cove, it comes out of the trees')
  b.step(3, true, { x: COVE.x + 5000, z: COVE.z })
  check(list() === 0, 'it goes back into the trees when she leaves')
  b.step(4, true, feet)
  for (let i = 0; i < 400 && engaged === 0; i++) b.step(5 + i * 0.2, true, feet)
  check(engaged === 1 && b.mode === 'engaged', 'it walks at her and starts the fight once, at the engage distance', `engaged ${engaged}`)
  b.step(500, true, feet)
  check(engaged === 1, 'an engaged beast does not start a second fight')
  b.resolve()
  check(list() === 0, 'a resolved beast is gone for good')
  const mute = new OpeningBeast(COVE)
  let t2 = false
  try { for (let i = 0; i < 2000; i++) mute.step(i * 0.2, true, feet) } catch { t2 = true }
  check(t2, 'a beast with no one listening for its fight throws')
  check(BEAST.engage < BEAST.wake && BEAST.wake < BEAST.giveUp, 'the beast wakes inside the distance it gives up at')
}

at(world.towns[0].town.x, world.towns[0].town.z)
expect('village', 'reaching the first town reaches the village')
slots = 9
at(world.towns[0].town.x, world.towns[0].town.z)
expect('slot', 'buying a Pocket slot is the slot beat')
host.questEvent('told')
for (const m of missing(host.quests.main.flare)) host.questEvent('flare-ingredient', m)
host.questEvent('flare-crafted', { coins: 15 })
expect('flare', 'a crafted flare gun completes the flare beat')
host.salvaged()
expect('ship.chest', 'taking wreck salvage searches the chest')
const lone = build()
const turnedAway = lone.speak('hermit', t)
check(turnedAway.options.length === 0 && /No/.test(turnedAway.text) && !lone.quests.main.facts.hermit, 'before the maker\'s village, the hermit turns her away and does not meet her')
const ench = roleOf(host.markTown, 'enchanter')
const lines = host.lines(ench.id, t, 0)
expect('ship.mark', 'the first enchanter reads the maker\'s mark')
check(lines.some((l) => l.toward !== null && l.toward.label === host.makerTown.name), 'he points her at the maker\'s town', lines.map((l) => l.text).join(' | ').slice(0, 100))
expect('humans.intro', 'the enchanter\'s letter of introduction is given')
check(mail.length === 1, 'the letter is on the inn\'s mail table')
at(host.makerTown.x, host.makerTown.z)
expect('ship.village', 'reaching the maker\'s town completes the shipmate village')
check(host.tab().some((l) => /hermit's hut/.test(l)), 'the Quests tab marks the hermit\'s hut once the maker\'s village is reached')
const maker = host.lines(roleOf(host.makerTown, 'enchanter').id, t, 0)
check(maker.some((l) => l.toward !== null && l.toward.x === hermit.x && l.toward.z === hermit.z), 'the maker\'s enchanter points her at the hermit\'s hut')

let r = host.speak('hermit', t)
expect('ship.hermit', 'meeting the hermit is the hermit beat')
check(r.options.map((o) => o.id).join() === 'told:plain,told:kind,told:lie', 'he asks how it happened, plainly, kindly or with a lie')
r = host.choose('hermit', 'told:kind', t)
check(r.options.map((o) => o.id).join() === 'sleep', 'once told, he offers his fire for the night')
r = host.choose('hermit', 'sleep', t)
check(nights === 1 && done('ship.choice'), 'sleeping by his fire passes the night and resolves the starter\'s choice', r.text.slice(0, 60))
check(host.tab().every((l) => !/hermit's hut/.test(l)), 'the hut marker goes once he has been met')
check(host.speak('hermit', t).options.some((o) => o.id === 'lesson'), 'afterwards he teaches the Rememberers\' words')
for (const tier of ['basic', 'advanced', 'fluent']) host.choose('hermit', 'lesson', t)
check(host.quests.main.facts.books.rememberers.join() === 'basic,advanced,fluent' && host._tier('rememberers') === 'fluent', 'three lessons give the Rememberers\' tongue fluent')

// The humans' guild.
const elder = roleOf(host.guildTown, 'elder')
host.lines(elder.id, t, 0)
expect('humans.guild', 'the largest town\'s elder is the guild\'s leader')
host.lines(elder.id, t, 0)
check(!done('humans.piece'), 'a town that has not warmed to her keeps the guild\'s piece back')
for (let i = 0; i < 3; i++) host._trust('help', null, host.guildTown)
host.lines(elder.id, t, 0)
expect('humans.piece', 'once the town is warm the elder tells the guild\'s piece')

// The peoples, Bonewardens last (they want the others' pieces) and Rememberers after the door.
const visit = (people) => {
  const s = settlements.find((o) => o.people === people)
  at(s.x, s.z)
  return s.id
}
const choose = (id, opt) => host.choose(id, opt, t)
const has = (id, opt) => host.speak(id, t).options.some((o) => o.id === opt)
for (const p of ['leafkin', 'windsworn', 'mirefolk', 'bonewardens']) {
  const id = visit(p)
  expect(`${p}.meet`, `reaching the ${p} meets them`)
  host.speak(id, t)
  expect(`${p}.gap`, `${p}: their first words are the language gap`)
  choose(id, 'book')
  expect(`${p}.book`, `${p}: a phrasebook is found`)
  const gift = GIFTS[p][0]
  for (let i = 0; i < 4; i++) {
    held[gift] = 1
    if (has(id, `gift:${gift}`)) choose(id, `gift:${gift}`)
    tick(); host.update(t, settlements.find((o) => o.people === p).x, settlements.find((o) => o.people === p).z)
  }
  expect(`${p}.friend`, `${p}: gifts make a friend`)
  expect(`${p}.warm`, `${p}: gifts and a vouch warm them`, `standing ${host._player().standing[p]}`)
  if (p === 'leafkin') choose(id, 'book')
  check(has(id, 'leader'), `${p}: warm, she may see their leader`)
  choose(id, 'leader')
  expect(`${p}.leader`, `${p}: the leader is met`)
  if (p === 'bonewardens') {
    choose(id, 'story')
    check(host.quests.main.facts.pieces.includes('bonewardens'), 'bonewardens: reading the carvings gives their piece')
    choose(id, 'testimony')
    expect('bonewardens.consent', 'bonewardens: with four other pieces the eldest consents')
  } else {
    held[REMEDY[p]] = 1
    check(has(id, 'remedy'), `${p}: with the remedy in her purse she may give it`)
    choose(id, 'remedy')
    expect(`${p}.crisis`, `${p}: the remedy solves the crisis`)
    choose(id, 'story')
  }
  expect(`${p}.piece`, `${p}: their piece is collected`)
}
for (const b of biomes) host.questEvent('apex-tamed', { biome: b })
expect('door.ready', 'six apexes ready the door')
const rid = visit('rememberers')
expect('door.open', 'reaching the Rememberers\' shaft with the door ready opens it')
expect('rememberers.meet', 'and meets them')
host.speak(rid, t)
expect('rememberers.gap', 'rememberers: the first hearing is the language gap')
expect('rememberers.book', 'rememberers: the hermit\'s lessons are their book')
check(host.speak('hermit', t).options.some((o) => o.id === 'below'), 'the hermit offers to go below with her once the door is open')
host.choose('hermit', 'below', t)
expect('rememberers.friend', 'the hermit vouches for her to the Rememberers')
at(settlements.find((o) => o.people === 'rememberers').x, settlements.find((o) => o.people === 'rememberers').z)
tick(); host.update(t, 0, 0)
at(settlements.find((o) => o.people === 'rememberers').x, settlements.find((o) => o.people === 'rememberers').z)
expect('rememberers.warm', 'rememberers: warm', `standing ${host._player().standing.rememberers}`)
choose(rid, 'leader')
held[REMEDY.rememberers] = 1
choose(rid, 'remedy')
choose(rid, 'story')
expect('rememberers.piece', 'rememberers: told fluent, their piece is collected')
choose(rid, 'keystone')
expect('keystone', 'the Rememberers lead her to the keystone')
choose(rid, 'mend:snow')
expect('mend', 'the keystone binds a tamed apex')
expect('end', 'the main line ends')
check(BEAT_IDS.every(done), 'every one of the main line\'s beats is done', BEAT_IDS.filter((b) => !done(b)).join(' '))
check(PEOPLES.length === 6, 'six peoples are played')

console.log(failures === 0 ? '\nall ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
