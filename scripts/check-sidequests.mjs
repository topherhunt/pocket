// Node-side gate for the side quests the running game offers (src/v2/talk/pocket-host.js over src/pocket/quests/compose.js).
//
//   node scripts/check-sidequests.mjs
//
// Builds a host over the shipped towns with the places the client really has (nonhuman settlements, cave mouths, wrecks), then plays every quest it offers across many epochs from the giver's plea to the reward through the host's own API: leads from townsfolk, arrival at the target, the scene's options, a fight where the resolution is one, the return. A quest the hook set cannot finish fails here.

import { readFileSync } from 'node:fs'
import { SEED } from '../src/v2/config.js'
import { Heightmap } from '../src/v2/height/heightmap.js'
import { V2Height } from '../src/v2/height/field.js'
import { RELIEF_SHIPPED } from '../src/v2/height/relief.js'
import { Layers } from '../src/v2/layers/layers.js'
import { planTownsAndRoads } from '../src/v2/layers/world-plan.js'
import { TalkWorld } from '../src/v2/talk/world.js'
import { PocketHost } from '../src/v2/talk/pocket-host.js'
import { GIVERS } from '../src/v2/talk/quests.js'
import { validateQuest } from '../src/pocket/quests/index.js'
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

// Stand-in places in the shapes main.js hands the host: caves and wrecks scattered round the towns, and a settlement of each other people.
const PEOPLES = { leafkin: 'forest', windsworn: 'canyon', mirefolk: 'swamp', bonewardens: 'snow' }
const settlements = Object.entries(PEOPLES).map(([people, biome], i) => ({ id: `${people}:${i}`, name: `Home of ${people}`, people, biome, x: i * 400 + 3000, z: i * -300 - 2000 }))
const around = (t, i, r) => ({ x: t.town.x + Math.cos(i * 2.4) * r, z: t.town.z + Math.sin(i * 2.4) * r })
const caves = world.towns.flatMap((t, i) => [around(t, i, 900), around(t, i + 3, 1700)])
const sites = world.towns.map((t, i) => ({ id: `wreck:${i}`, name: 'the old wreck', kind: 'wreck', ...around(t, i + 5, 1200) }))
const biomes = ['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow']

const held = {}
let fights = 0
let delivered = 0
let slotsFree = 5
let host
const build = () => {
  host = new PocketHost(world, {
    biomeOf: (p) => biomes[Math.abs(Math.round(p.x + p.z)) % biomes.length], settlements, caves, sites, hermit: null, held: () => held, slots: () => 8, slotsFree: () => slotsFree, take: (id) => { held[id] -= 1 }, night: () => {}, deliver: () => {}, opening: null,
    fight: ({ id, biome }) => {
      if (!biomes.includes(biome)) throw new Error(`fight in unknown biome ${biome}`)
      fights++
      host.questFight(true)
    },
  })
  return host
}
build()

const EPOCHS = 12
const humanTowns = host.facts.settlements.filter((s) => s.people === 'humans')
const offered = []
const epochOfQuest = new Map()
for (let e = 0; e < EPOCHS; e++) for (const t of humanTowns) for (const q of host.quests.questsFor(t.id, e)) { offered.push(q); epochOfQuest.set(q.id, e) }
check(offered.length > 0, 'the client offers side quests', `${offered.length} over ${EPOCHS} epochs`)

// What the client may offer.
let givers = 0, townEpochs = 0, bad = null
for (let e = 0; e < EPOCHS; e++) for (const t of humanTowns) {
  const qs = host.quests.questsFor(t.id, e)
  townEpochs++
  givers += qs.length
  if (qs.length < 1 || qs.length > GIVERS || new Set(qs.map((q) => q.giver.id)).size !== qs.length) bad ??= `${t.id}@${e}: ${qs.length} quests, ${new Set(qs.map((q) => q.giver.id)).size} givers`
}
check(bad === null, `every town epoch holds 1 to ${GIVERS} quests, each from a different giver`, bad ?? `${(givers / townEpochs).toFixed(2)} givers per town`)
check(new Set(offered.map((q) => q.id)).size === offered.length, 'quest ids are unique across towns and epochs')
let invalid = null
for (const q of offered) {
  try { validateQuest(q, host.facts) } catch (err) { invalid ??= err.message }
  for (const r of q.resolutions) {
    if (r.needs?.item !== undefined && !(r.needs.item in ITEMS)) invalid ??= `${q.id} ${r.id} needs unknown item ${r.needs.item}`
    if (r.fight && host.fight === undefined) invalid ??= `${q.id} offers a fight with no fight hook`
  }
  if (q.deliver !== null && !(q.deliver.item in ITEMS)) invalid ??= `${q.id} wants unknown item ${q.deliver.item}`
  if (q.reward.item !== undefined && !(q.reward.item in ITEMS)) invalid ??= `${q.id} rewards unknown item ${q.reward.item}`
}
check(invalid === null, 'every offered quest validates against the facts and names only items that exist', invalid ?? '')
const hooks = new Set(offered.map((q) => q.hook)), truths = new Set(offered.map((q) => q.truth)), verbs = new Set(offered.map((q) => q.verb))
check(hooks.size >= 5 && truths.size >= 8 && verbs.size >= 4, 'the offers vary across hooks, truths and verbs', `${hooks.size} hooks, ${truths.size} truths, ${verbs.size} verbs: ${[...verbs].join(' ')}`)
check(offered.some((q) => q.resolutions.some((r) => r.fight)), 'some offered quest ends in a fight')

// Play each one through the host.
let played = 0, fightPlayed = 0, rewards = { coin: 0, item: 0, other: 0 }, fail = null, tabOk = true
const FAR = { x: 99999, z: 99999 }
const settle = (q, _t, label) => { fail ??= `${q.id} (${q.hook}/${q.truth}): ${label}` }
let clock = 0
const PLAYED_EPOCHS = 4
const toPlay = offered.filter((q) => epochOfQuest.get(q.id) < PLAYED_EPOCHS)
// A fresh host per town and epoch keeps the trust log short (its standing sums grow with every event); the same seeds compose the same quests.
let group = null
for (const offeredQuest of toPlay) {
  clock++
  const key = `${offeredQuest.town.id}:${epochOfQuest.get(offeredQuest.id)}`
  if (key !== group) { group = key; build() }
  const q = host.quests.questsFor(offeredQuest.town.id, epochOfQuest.get(offeredQuest.id)).find((x) => x.id === offeredQuest.id)
  if (q === undefined || q.signature !== offeredQuest.signature) { settle(offeredQuest, 0, 'a fresh host composed a different quest'); continue }
  const town = host.facts.settlements.find((s) => s.id === q.town.id)
  // Her clock sits in the quest's own epoch so the town still offers it.
  const now = epochOfQuest.get(q.id) * 1800 + 5 + clock
  host.update(now, town.x, town.z)
  const plea = host.lines(q.giver.id, now, 0)
  if (!plea.some((l) => l.quest === q.id)) { settle(q, now, 'the giver does not offer it'); continue }
  const run = () => host.quests.runs.get(q.id)
  if (!host.tab().includes(q.title)) { settle(q, now, 'not on the Quests tab'); continue }
  // The townsfolk's leads, until the true one is heard.
  const holders = [...new Set(q.leads.filter((l) => l.requires === null && l.place === q.target).map((l) => l.holder))]
  for (const h of holders) host.lines(h, now + 1, 0)
  if (!run().heard.some((id) => q.leads.find((l) => l.id === id).place === q.target)) { settle(q, now, 'no townsperson gave the true lead'); continue }
  if (!host.tab().some((l) => l.includes('pointed to'))) tabOk = false
  // She walks out to the target.
  const place = host.quests.places.get(q.target)
  host.update(now + 2, FAR.x, FAR.z)
  host.update(now + 3, place.x, place.z)
  if (run().stage !== 'found') { settle(q, now, `arriving at ${place.name} did not find it (stage ${run().stage})`); continue }
  const scene = host.scenes().find((s) => s.id === `quest:${q.id}`)
  if (scene === undefined) { settle(q, now, 'no scene at the target'); continue }
  const opened = host.speak(scene.id, now + 4)
  const open = opened.options.filter((o) => o.id !== 'leave')
  if (open.length === 0) { settle(q, now, 'the scene offers no resolution'); continue }
  // Prefer a fight when there is one, so that path is played too; otherwise the first.
  const pick = open.find((o) => q.resolutions.find((r) => r.id === o.id).fight) ?? open[0]
  const was = fights
  const closed = host.choose(scene.id, pick.id, now + 5)
  if (closed.options.length !== 0) { settle(q, now, 'choosing leaves the scene open'); continue }
  if (fights > was) fightPlayed++
  if (run().stage !== 'resolved') { settle(q, now, `choosing ${pick.id} left stage ${run().stage}`); continue }
  // Back to the giver for the ending and the reward.
  host.update(now + 6, town.x, town.z)
  const owedBefore = host.owed.coins + Object.values(host.owed.items).reduce((a, b) => a + b, 0)
  if (q.deliver !== null) {
    host.lines(q.giver.id, now + 6, 0)
    if (run().stage !== 'resolved') { settle(q, now, 'the giver finished it without the item'); continue }
    held[q.deliver.item] = q.deliver.n
    delivered++
  }
  const back = host.lines(q.giver.id, now + 7, 0)
  if (q.deliver !== null && held[q.deliver.item] !== 0) { settle(q, now, 'the delivered item was not taken from the purse'); continue }
  if (run().stage !== 'done' || back.length === 0) { settle(q, now, `the return left stage ${run().stage}`); continue }
  const owedAfter = host.owed.coins + Object.values(host.owed.items).reduce((a, b) => a + b, 0)
  const betray = q.endings[run().ending].outcome === 'betrayal'
  if (!betray && q.reward.kind === 'coin') { rewards.coin++; if (host.owed.coins <= 0 || owedAfter <= owedBefore) settle(q, now, 'a coin reward was not owed') }
  else if (!betray && q.reward.kind === 'item') { rewards.item++; if (owedAfter <= owedBefore) settle(q, now, 'an item reward was not owed') }
  else rewards.other++
  host.takeOwed()
  played++
}
check(fail === null, 'every offered quest is playable from plea to reward through the host', fail ?? `${played} played`)
check(played === toPlay.length, 'all of them were played', `${played} of ${toPlay.length}`)
check(delivered > 0, 'wants-thing quests are finished by handing the item over', `${delivered} delivered`)
check(fightPlayed > 0, 'fight resolutions were played through the fight hook', `${fightPlayed} fights`)
check(rewards.coin > 0 && rewards.item > 0, 'coin and item rewards both reached her purse', JSON.stringify(rewards))
check(tabOk, 'the Quests tab lists each lead she has heard')

// A fight she loses leaves the scene open to try again; a free slot gates the tame resolutions.
const retry = build()
let probe = null
for (let e = 0; e < EPOCHS && probe === null; e++) for (const t of retry.facts.settlements.filter((s) => s.people === 'humans')) {
  const q = retry.quests.questsFor(t.id, e).find((x) => x.resolutions.some((r) => r.fight))
  if (q !== undefined) { probe = { q, t, e }; break }
}
check(probe !== null, 'a fight quest exists to retry')
if (probe !== null) {
  const { q, t, e } = probe
  const now = e * 1800 + 5
  retry.update(now, t.x, t.z)
  retry.lines(q.giver.id, now, 0)
  const place = retry.quests.places.get(q.target)
  for (const h of q.leads.filter((l) => l.requires === null && l.place === q.target).map((l) => l.holder)) retry.lines(h, now + 1, 0)
  retry.update(now + 2, place.x, place.z)
  retry.fight = () => {}
  const fightId = q.resolutions.find((r) => r.fight).id
  retry.choose(`quest:${q.id}`, fightId, now + 3)
  retry.questFight(false)
  check(retry.quests.runs.get(q.id).stage === 'found' && retry.scenes().length === 1, 'losing the fight leaves the quest found and the scene open')
  retry.choose(`quest:${q.id}`, fightId, now + 4)
  retry.questFight(true)
  check(retry.quests.runs.get(q.id).stage === 'resolved', 'winning the retry resolves the quest')
}
let slotQuest = null
for (let e = 0; e < EPOCHS * 3 && slotQuest === null; e++) for (const t of humanTowns) {
  const q = host.quests.questsFor(t.id, e).find((x) => x.resolutions.some((r) => r.needs?.slot !== undefined))
  if (q !== undefined) { slotQuest = { q, t, e }; break }
}
if (slotQuest !== null) {
  const { q, t, e } = slotQuest
  const h = build()
  const now = e * 1800 + 5
  h.update(now, t.x, t.z)
  h.lines(q.giver.id, now, 0)
  const place = h.quests.places.get(q.target)
  for (const l of q.leads.filter((x) => x.requires === null && x.place === q.target)) h.lines(l.holder, now + 1, 0)
  h.update(now + 2, place.x, place.z)
  slotsFree = 0
  const none = h.speak(`quest:${q.id}`, now + 3).options.map((o) => o.id)
  slotsFree = 5
  const some = h.speak(`quest:${q.id}`, now + 4).options.map((o) => o.id)
  const gated = q.resolutions.filter((r) => r.needs?.slot !== undefined).map((r) => r.id)
  check(gated.every((id) => !none.includes(id) && some.includes(id)), 'a resolution that needs a free Pocket slot appears only when one is free', gated.join(','))
}


// Foraged before she ever reached the cave: handing the item to the giver finishes the quest without the scene.
{
  const fresh = build()
  let hit = null
  for (let e = 0; e < EPOCHS && hit === null; e++) for (const t of fresh.facts.settlements.filter((x) => x.people === 'humans')) {
    const q = fresh.quests.questsFor(t.id, e).find((x) => x.deliver !== null)
    if (q !== undefined) { hit = { q, t, e }; break }
  }
  check(hit !== null, 'a wants-thing quest exists to hand over early')
  if (hit !== null) {
    const { q, t, e } = hit
    const now = e * 1800 + 5
    fresh.update(now, t.x, t.z)
    fresh.lines(q.giver.id, now, 0)
    held[q.deliver.item] = q.deliver.n
    fresh.lines(q.giver.id, now + 1, 0)
    check(fresh.quests.runs.get(q.id).stage === 'done' && held[q.deliver.item] === 0, 'handing over the item before the cave finishes the quest and takes it')
    fresh.takeOwed()
  }
}

console.log(failures === 0 ? 'all ok' : `${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
