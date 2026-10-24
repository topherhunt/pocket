// Node-side gate for the Pocket quest layer in the running game (src/v2/talk/pocket-host.js).
//
//   node scripts/check-pocket-host.mjs
//
// Builds a host over the shipped towns and a stand-in set of peoples, caves and wrecks, then plays it: arriving at a town opens the flare reminders, an NPC's offer comes through its lines, a finished quest writes trust and owes coin or items, ingredients and a flare gun in the purse move the flare path, and a save round-trips.

import { readFileSync } from 'node:fs'
import { SEED } from '../src/v2/config.js'
import { Heightmap } from '../src/v2/height/heightmap.js'
import { V2Height } from '../src/v2/height/field.js'
import { RELIEF_SHIPPED } from '../src/v2/height/relief.js'
import { Layers } from '../src/v2/layers/layers.js'
import { planTownsAndRoads } from '../src/v2/layers/world-plan.js'
import { TalkWorld } from '../src/v2/talk/world.js'
import { PocketHost } from '../src/v2/talk/pocket-host.js'
import { epochOf } from '../src/v2/talk/quests.js'
import { ITEMS } from '../src/pocket/items/index.js'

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

const PEOPLES = { leafkin: 'forest', windsworn: 'canyon', mirefolk: 'swamp', bonewardens: 'snow' }
const settlements = Object.entries(PEOPLES).map(([people, biome], i) => ({ id: `${people}:${i * 400},${i * -300}`, name: `Home of ${people}`, people, biome, x: i * 400 + 3000, z: i * -300 - 2000 }))
const caves = [0, 1, 2, 3].map((i) => ({ x: -2000 + i * 500, z: 1500 - i * 300 }))
const KINDS = ['wreck', 'ruin', 'nest', 'seep', 'pool', 'glade', 'camp', 'shaft', 'spire', 'orchard', 'ford']
const sites = KINDS.map((kind, i) => ({ id: `site${i}`, name: `the ${kind}`, kind, x: -3000 + i * 400, z: -1500 + i * 250 }))
const biomes = ['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow']

const held = {}
const mail = []
const build = (state = null) => new PocketHost(world, { biomeOf: (p) => biomes[Math.abs(Math.round(p.x + p.z)) % biomes.length], settlements, caves, sites, hermit: null, held: () => held, slots: () => 8, take: () => {}, night: () => {}, deliver: (l) => mail.push(l), state })
const host = build()
check(host.facts.settlements.length === towns.length + settlements.length, 'facts hold every town and every settlement given')
check(host.quests.main.done.wake !== undefined, 'a new game has woken')

const SECONDS = 1000
const epoch = epochOf(SECONDS)
const mentions = (lines) => lines.some((l) => /flare gun/i.test(l.text))
const town = world.towns[0]
const cast = host.facts.settlements.find((s) => s.id === town.town.id).npcs
const mentioner = cast.find((n) => ['inn', 'handler', 'elder', 'alchemist'].includes(n.role))
check(mentioner !== undefined, 'the first town has someone who brings up the flare gun')
check(host.lines(mentioner.id, SECONDS, 0).length === 0 || !mentions(host.lines(mentioner.id, SECONDS, 0)), 'before she has reached a town, no one mentions the flare gun')

host.update(SECONDS, town.town.x, town.town.z)
check('village' in host.quests.main.done, 'walking into the first town records that a village was reached')
const won = build()
won.questEvent('pocket-opened')
won.questEvent('beast-resolved', { how: 'fight' })
won.update(SECONDS, town.town.x, town.town.z)
check(won.quests.main.facts.beast === 'fight' && 'village' in won.quests.main.done, 'reaching the first town leaves a won first fight a win')
check(host.quests.main.facts.beast === 'retreat', 'reaching the first town unplayed records the first beast as a retreat')
const said = host.lines(mentioner.id, SECONDS + 1, 0)
check(!host.quests.main.flare.gun && Object.keys(held).length === 0, 'a new game starts with no flare gun, so the reminder is open')
check(mentions(said), 'the first town\'s innkeeper, handler, elder or alchemist reminds her of the flare gun', said.map((l) => l.text).join(' | ').slice(0, 120))
check(said.every((l) => typeof l.text === 'string' && l.text.length > 0 && 'gesture' in l && 'moment' in l), 'every line is dialog-shaped')

// A quest offer, through the giver's own lines.
const offer = (host.quests.questsFor(town.town.id, epoch)[0] ?? null)
check(offer !== null, 'the first town has a quest to offer this epoch')
const giver = offer.giver.id
const offered = host.lines(giver, SECONDS + 2, 0)
check(offered.some((l) => l.quest === offer.id), 'the giver\'s lines carry the quest offer', offered.map((l) => l.text).join(' | ').slice(0, 120))
check(host.quests.runs.has(offer.id) && host.tab().includes(offer.title), 'the offer is taken: it stands in the Quests tab')

// Finish quests until one pays coin and writes trust.
const standingBefore = host._player().standing.humans
let paid = null
search: for (let e = 0; e < 60 && paid === null; e++) {
  for (const t of world.towns) {
    const h = build()
    h.update(SECONDS, t.town.x, t.town.z)
    const sec = e * 3600 + 5
    const q = (h.quests.questsFor(t.town.id, epochOf(sec))[0] ?? null)
    if (q === null || q.reward.kind !== 'coin') continue
    h.lines(q.giver.id, sec, 0)
    h.quests.visit(q.target, h.minute)
    const way = h.quests.options(q.id).find((r) => q.endings[r.ending].outcome !== 'betrayal' && q.endings[r.ending].writes.length > 0)
    if (way === undefined) continue
    h.quests.resolve(q.id, way.id)
    const events = h.log.events.length
    const before = h._player().standing.humans
    const lines = h.lines(q.giver.id, sec + 1, 0)
    paid = { h, q, lines, events, before }
    break search
  }
}
check(paid !== null, 'some quest can be carried through to its reward')
if (paid !== null) {
  const { h, q, lines, events, before } = paid
  check(lines.length > 0, 'the giver answers her return')
  check(h.owed.coins === q.reward.amount, `the coin reward is owed to her purse (${q.reward.amount})`, `owed ${h.owed.coins}`)
  check(lines.some((l) => /given/.test(l.text)), 'she is told what she was given')
  check(h.log.events.length > events, 'the ending wrote a trust event')
  check(h._player().standing.humans >= before, 'a kind ending does not lower her standing with the humans')
  const owed = h.takeOwed()
  check(owed.coins === q.reward.amount && h.takeOwed() === null, 'taking what is owed clears it')
}
check(standingBefore === host._player().standing.humans, 'the first town\'s open quest changed no standing')

// Rewards by kind land where they should.
const r = build()
r.update(SECONDS, town.town.x, town.town.z)
const probe = r.quests.questsFor(town.town.id, epoch)[0]
r.lines(probe.giver.id, SECONDS, 0)
const gifts = []
r._reward({ id: 'x', kind: 'item', item: 'rope' }, r.facts.settlements[0], gifts)
r._reward({ id: 'x', kind: 'flag', flag: 'letter-of-introduction' }, r.facts.settlements[0], gifts)
r._reward({ id: 'x', kind: 'standing', amount: 5 }, r.facts.settlements[0], gifts)
check(r.owed.items.rope === 1 && 'rope' in ITEMS, 'an item reward is owed as that item')
check(r.flags.has('letter-of-introduction') && r._player().flags.includes('letter-of-introduction'), 'a flag reward reaches the player facts')
check(r.log.events.some((e) => e.act === 'help'), 'a standing reward is a trust event')
let threw = false
try { r._reward({ id: 'x', kind: 'mystery' }, r.facts.settlements[0], gifts) } catch { threw = true }
check(threw, 'an unknown reward kind throws')

// The flare path follows her purse.
const f = build()
f.update(SECONDS, town.town.x, town.town.z)
held['wreck-brass'] = 1
f.update(SECONDS + 1, town.town.x, town.town.z)
check(f.quests.main.flare.have['wreck-brass'] === 1, 'an ingredient entering her purse counts towards the recipe')
held['pine-pitch'] = 1
held['nitre-crust'] = 1
f.update(SECONDS + 2, town.town.x, town.town.z)
held['flare-gun'] = 1
f.update(SECONDS + 3, town.town.x, town.town.z)
check(f.quests.main.flare.gun, 'a flare gun in her purse is a crafted one')
check(!mentions(f.lines(mentioner.id, SECONDS + 4, 0)), 'once she has one, no one asks about it')
delete held['wreck-brass']; delete held['pine-pitch']; delete held['nitre-crust']; delete held['flare-gun']

// Other worlds' events.
const g = build()
check(g.questEvent('apex-tamed', { biome: 'forest' }) !== undefined, 'a main-line world event is accepted')
threw = false
try { g.questEvent('no-such-event') } catch { threw = true }
check(threw, 'an unknown world event throws')

// The inn's mail and the shops' trust.
g.questEvent('letter-given', { from: 'Hilde', text: 'Read this.' })
check(mail.length === 1 && mail[0].from === 'Hilde' && mail[0].text === 'Read this.', 'a letter given is delivered to the inn mail')
const t0 = g.shopTrust('0:3')
check(t0 === (g._player().standing.humans + 100) / 2 || t0 >= 0 && t0 <= 100, 'shop trust is a 0-100 number', String(t0))
g._trust('help', null, g.facts.settlements[0])
check(g.shopTrust('0:3') > t0, 'a kind act at a town raises that town\'s shop trust')

// Save and restore.
const doc = JSON.parse(JSON.stringify(paid !== null ? paid.h.save() : host.save()))
const back = build(doc)
const was = paid !== null ? paid.h : host
check(JSON.stringify(back.tab()) === JSON.stringify(was.tab()), 'a restored host shows the same Quests tab')
check(back.log.events.length === was.log.events.length, 'a restored host keeps its trust events')
check(JSON.stringify(back.owed) === JSON.stringify(was.owed) && back.seq === was.seq, 'a restored host keeps what it owes')
check(JSON.stringify(back.quests.main) === JSON.stringify(was.quests.main), 'a restored host keeps the main line')
check(JSON.stringify(back._player()) === JSON.stringify(was._player()), 'a restored host sees the same player')

// Arrivals at other places.
const p = build()
p.update(SECONDS, settlements[0].x, settlements[0].z)
check(p.quests.main.facts.met.leafkin, 'reaching a people\'s settlement is meeting them')

console.log(failures === 0 ? '\nall ok' : `\n${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
