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
import { PocketHost, SET_OUT_S, LIMP_PACE, BEAST_AFTER_S } from '../src/v2/talk/pocket-host.js'
import { OpeningBeast, BEAST } from '../src/v2/opening-beast.js'
import { siteHermit, HERMIT } from '../src/v2/layers/settlements.js'
import { EVENT_TYPES, BEAT_IDS } from '../src/pocket/quests/main.js'
import { missing } from '../src/pocket/quests/flare.js'
import { GIFTS, REMEDY } from '../src/pocket/quests/places.js'
import { TIPS } from '../src/pocket/quests/survivor.js'
import { PAGES } from '../src/pocket/quests/diary.js'
import { ITEMS } from '../src/pocket/items/index.js'
import { PEOPLES } from '../src/pocket/trust.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

// Every engine event is named in a client file that fires it.
const CLIENT = ['src/v2/talk/pocket-host.js', 'src/pocket/quests/places.js', 'src/pocket/quests/flare.js', 'src/game/play/game.js', 'src/game/play/town.js', 'src/game/play/vault.js']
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
const settlements = Object.entries(where).map(([people, b], i) => ({ id: `${people}:${i}`, name: `Home of ${people}`, people, biome: b, x: 3000 + i * 500, z: -2000 - i * 300 }))
const hermit = { x: -3500, z: 2000 }
const biomes = ['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow']
const held = {}
const mail = []
let nights = 0
let slots = 8
let host
const COVE = { x: -2950, z: -520, nx: 1, nz: 0 }
const HUT = { id: 'hut', people: 'hut', biome: 'forest', x: COVE.x + 60, y: 5, z: COVE.z + 20, r: 9, yaw: Math.atan2(-20, -60), floor: 5.12, seed: 1 }
const VAULT_AT = { x: -1000, z: -1000 }
const carried = [], healed = new Set()
const clearing = { carried: () => [...carried], zoneCount: () => 1, healedCount: () => healed.size, heal: (z) => { carried.splice(carried.indexOf(z), 1); healed.add(z); return 1 - healed.size } }
const build = (opening = COVE, extra = {}) => new PocketHost(world, {
  vault: VAULT_AT, clearing, ...extra, opening, hut: HUT,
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

// The opening: the survivor, the Pocket, his limp to the hut, the beast's look, all before the first town.
check(host.present().some((k) => k.id === 'survivor') && host.speakers.find((k) => k.id === 'survivor').body === 'shepherd', 'the survivor is a speaker at the cove')
check(host.survivorPlace().mode === 'cove' && !host.survivorPlace().moving, 'before the Pocket is open he stands at the cove')
check(host.tab().every((l) => !/hermit/i.test(l)), 'the Quests tab names no hermit before the maker\'s village')
let sv = host.speak('survivor', t)
expect('survivor', 'hailing the survivor is the survivor beat')
check(sv.options.map((o) => o.id).join() === 'answer:come,answer:stay', 'he asks her to come or stay')
check(/hut/.test(sv.text) && /leg/.test(sv.text), 'he tells her his leg is hurt and that he will rest in the hut')
sv = host.choose('survivor', 'answer:stay', t)
expect('pocket', 'answering is the pocket beat')
check(sv.options.map((o) => o.id).join() === 'open', 'once she has answered, he gives her the Pocket to open')
check(!host.beastDue(), 'the beast is not due before the Pocket is open')
sv = host.choose('survivor', 'open', t)
expect('starter', 'opening the Pocket is the starter beat')
check(/hut/.test(sv.text), 'as the Pocket opens he says he is going up to the hut')
check(host.survivorPlace().mode === 'cove' && !host.beastDue(), 'the survivor stays at the cove just after the Pocket is opened')
t += SET_OUT_S
host.update(t, 9000, 9000)
{
  const s = host.survivorPlace()
  check(s.mode === 'limp' && s.moving && s.speed === LIMP_PACE && s.seat === null, 'a minute later he sets out for the hut at a limping pace')
  const limpT = host._paths.limp.total / LIMP_PACE
  const dHut = (p) => Math.hypot(p.x - host.hut.chair.x, p.z - host.hut.chair.z)
  const d0 = dHut(s)
  t += limpT / 2
  host.update(t, 9000, 9000)
  check(host.survivorPlace().mode === 'limp' && dHut(host.survivorPlace()) < d0 && !host.settled() && !host.beastDue(), 'partway he is nearer the hut and not yet settled')
  t += limpT / 2 + 1
  host.update(t, 9000, 9000)
  const c = host.survivorPlace()
  check(c.mode === 'chair' && c.seat !== null && dHut(c) < 0.01 && host.settled() && !host.beastDue(), 'at the hut he sits in his chair')
  check(host.present().some((k) => k.id === 'survivor') && host.speak('survivor', t).options.length > 1, 'he is still a speaker once settled')
  t += BEAST_AFTER_S
  host.update(t, 9000, 9000)
  check(host.beastDue(), 'once he is settled the beast is due')
  const modes = new Set()
  for (let k = 0; k < 400; k++) { t += 5; host.update(t, 9000, 9000); modes.add(host.survivorPlace().mode) }
  check(modes.has('chair') && modes.has('potter'), 'he alternates between sitting in the chair and pottering near the hut')
  let far = 0
  for (let k = 0; k < 400; k++) { t += 5; host.update(t, 9000, 9000); const p = host.survivorPlace(); far = Math.max(far, Math.hypot(p.x - host.hut.site.x, p.z - host.hut.site.z)) }
  check(far < 8, 'pottering keeps him within eight metres of the hut', `farthest ${far.toFixed(1)} m`)
}
host.questEvent('beast-resolved', { how: 'retreat' })
check(!host.beastDue(), 'a resolved beast is no longer due')
const skipped = build()
skipped.update(t, world.towns[0].town.x, world.towns[0].town.z)
check(['survivor', 'pocket', 'starter', 'beast', 'village'].every((b) => b in skipped.quests.main.done), 'a player who skipped the opening scenes has them recorded on reaching the first town')

// What the survivor says once the Pocket is open: tips, each once, and a road reminder that names no distance.
{
  const ids = (r) => r.options.map((o) => o.id)
  let r = host.speak('survivor', t)
  check(TIPS.every((x) => ids(r).includes(`advice:${x.id}`)) && ids(r).includes('road'), 'he offers every tip and the road question')
  check(/road/.test(r.text) && !/\d/.test(r.text), 'his greeting reminds her of the road and states no distance')
  r = host.choose('survivor', 'advice:rest', t)
  check(/bed/.test(r.text), 'asked where to heal, he sends her to the hut\'s beds')
  check(!ids(host.speak('survivor', t)).includes('advice:rest'), 'a tip he has told drops out of his menu')
  const roads = [1, 2, 3, 4].map(() => host.choose('survivor', 'road', t).text)
  check(new Set(roads).size === 3 && roads[3] === roads[2] && roads.every((x) => /town/.test(x) && !/\d|metre|mile|km|league/.test(x)), 'asking the way gives three different reminders, then the last again, none stating a distance')
  check(TIPS.every((x) => !/\d+ ?(m|km|metres)\b/.test(x.says)), 'no tip states a distance')
}
// He stays at the hut for good, and the tips engine has him raise the road reminder again every `repeat` seconds while no town is reached.
{
  const h = build(COVE, { known: new Set() })
  h.speak('survivor', 100)
  h.questEvent('survivor-met'); h.questEvent('pocket-answered', { choice: 'come' }); h.questEvent('pocket-opened')
  const road = 'Follow the road and it will lead you to a town'
  const told = (at) => h.speak('survivor', at).text.includes(road)
  const late = 20000
  const first = told(late)
  h.update(late, 1e6, 1e6)
  const p = h.survivorPlace()
  check(['chair', 'potter'].includes(p.mode) && Math.hypot(p.x - h.hut.site.x, p.z - h.hut.site.z) < 6, 'hours on, he is still at the hut, in his chair or pottering by it', p.mode)
  check(first, 'hailed at the hut with no town reached, he reminds her to follow the road')
  check(!told(late + 20), 'he does not repeat the reminder in the same breath')
  check(told(late + 400), 'hailed again later, the reminder comes again')
}
// The trainer's diary on the table.
{
  check(host.present().some((k) => k.id === 'diary') && host.speakers.find((k) => k.id === 'diary').body === null, 'the diary is a speaker with no figure')
  const r = host.speak('diary', t)
  check(r.options.length === PAGES.length, 'the diary offers every page')
  const p = host.choose('diary', 'page:rest', t)
  check(/bed/.test(p.text), 'reading the page on resting tells of the beds')
  }

// The beast's look, headless.
{
  const hut = { site: host.hut.site, door: host.hut.door }
  const b = new OpeningBeast(hut)
  const resolved = []
  b.onResolve = (how) => resolved.push(how)
  const list = () => b.list([]).length
  const dHut = (p) => Math.hypot(p.x - hut.site.x, p.z - hut.site.z)
  const near = { x: hut.site.x + hut.door.nx * 12, z: hut.site.z + hut.door.nz * 12 }
  const wide = { x: hut.site.x + hut.door.nx * 45, z: hut.site.z + hut.door.nz * 45 }
  b.step(0, false, near); b.step(1, false, near)
  check(list() === 0, 'the beast stays hidden while the story has not called it')
  b.step(2, true, { x: hut.site.x + 500, z: hut.site.z })
  check(list() === 0, 'called, with her far from the hut, it stays hidden')
  b.step(3, true, wide)
  const seen = b.list([])[0]
  check(list() === 1 && b.mode === 'watch' && seen.state === 'noticed' && dHut(seen) > BEAST.spook, 'with her about the hut it shows at the treeline and watches', `${dHut(seen).toFixed(0)} m`)
  const behind = (seen.x - hut.site.x) * hut.door.nx + (seen.z - hut.site.z) * hut.door.nz
  check(behind < 0, 'it watches from behind the hut, not the door side')
  check(resolved.length === 0, 'while it watches, the beat is not resolved')
  b.step(4, true, near)
  check(b.mode === 'leave' && resolved.join() === 'retreat', 'when she comes near it leaves and the beat resolves as a retreat once')
  for (let i = 0; i < 1000 && b.mode !== 'done'; i++) b.step(5 + i * 0.2, true, near)
  check(b.mode === 'done' && list() === 0 && resolved.length === 1, 'it walks away into the trees for good')
  const slow = new OpeningBeast(hut)
  slow.onResolve = (how) => resolved.push(how)
  slow.step(0, true, wide); slow.step(1, true, wide)
  slow.step(2 + BEAST.watchS, true, wide)
  check(slow.mode === 'leave', 'if she never comes near, it leaves after watching a while')
  const mute = new OpeningBeast(hut)
  let t2 = false
  try { mute.step(0, true, wide); mute.step(1 + BEAST.watchS, true, wide) } catch { t2 = true }
  check(t2, 'a beast with no one listening for its leaving throws')
  check(!('onEncounter' in b) && BEAST.spook < BEAST.wake && BEAST.wake < BEAST.giveUp, 'it has no fight, and wakes inside the distance it gives up at')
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
const reclusive = build(COVE, { recluses: [{ id: 'hermitage:0' }] })
check(reclusive.present().some((k) => k.id === 'hermitage:0' && k.kind === 'recluse') && !host.present().some((k) => k.kind === 'recluse'), 'each lone hermit hut seats a recluse speaker and a game without huts seats none')
const recluse = reclusive.speak('hermitage:0', t)
check(recluse.text.length > 20 && !/Stay the night|your creature/i.test(recluse.text) && recluse.options.every((o) => o.id.startsWith('tip:')), 'a recluse greets her without the quest hermit\'s errands, offering only advice', recluse.text.slice(0, 60))
check(!reclusive.quests.main.facts.hermit, 'hailing a recluse does not meet the quest hermit')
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
host.questEvent('zone-entered', { zone: 'snow0' })
host.questEvent('guardian-defeated', { zone: 'snow0' })
host.questEvent('seed-taken', { zone: 'snow0' })
carried.push('snow0')
at(VAULT_AT.x, VAULT_AT.z)
expect('vault.reached', 'reaching the Vault is the legend of it')
check(!done('door.open'), 'reaching the Vault with the door not ready opens nothing')
check(/Open it/.test(host.speak('hermit', t).text), 'before the door opens the hermit promises that opening it mends everything')
for (const b of biomes) host.questEvent('apex-tamed', { biome: b })
expect('door.ready', 'six apexes ready the door')
check(!done('door.open'), 'walking back to a ready door opens nothing: the game opens it')
host.questEvent('door-opened')
expect('door.open', 'the game opening the door is the beat')
const rid = visit('rememberers')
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
check(!has(rid, 'keystone'), 'the Rememberers no longer offer the keystone')
check(host.speak('vault', t).options.length === 0 && !done('heal.first'), 'the hall\'s well takes no seed until the keystone has spoken')
check(/only the beginning/.test(host.choose('keystone', 'touch', t).text), 'lifting the keystone from the hall\'s ledge tells her opening the door was only the beginning')
expect('keystone', 'lifting the keystone from the hall\'s ledge finds it')
check(!done('heal.first') && !done('end'), 'the reveal heals nothing and ends nothing')
check(host.speak('vault', t).options.some((o) => o.id === 'deposit:snow0'), 'the well now offers to take a carried seed')
choose('vault', 'deposit:snow0')
expect('heal.first', 'pouring a seed into the well heals its zone')
expect('clean', 'with no zone left the ground is clean')
expect('end', 'the main line ends when the last zone is clean')
check(host.speak('vault', t).options.length === 0, 'the well offers nothing once her hands are empty')
choose(rid, 'mend:snow')
expect('mend', 'the keystone binds a tamed apex, as the epilogue')
check(BEAT_IDS.every(done), 'every one of the main line\'s beats is done', BEAT_IDS.filter((b) => !done(b)).join(' '))
check(PEOPLES.length === 6, 'six peoples are played')

console.log(failures === 0 ? '\nall ok' : `\n${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
