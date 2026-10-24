// Plays the main questline (src/pocket/quests/main.js), the flare path (flare.js) and the talk-engine host (PocketQuests in src/v2/talk/quests.js)
// end to end with scripted world events, and holds them to design/pocket/quests/engine.md: order-independent, serializable, spoiler-free, gated.
//
//   node scripts/check-pocket-quests-main.mjs

import { PEOPLES } from '../src/pocket/trust.js'
import { FEE, RECIPE, canCraft, createFlare, fire, flareLines, flareStep } from '../src/pocket/quests/flare.js'
import { BEAT_IDS, KEEP_RESPECT, PIECES_FOR_CONSENT, PIECE_TIER, apexesLeft, createMain, goals, journal, load, phrasebookVisible, record, remindersFor, save } from '../src/pocket/quests/main.js'
import { INGREDIENTS, ITEMS, CRAFT } from '../src/pocket/items/index.js'
import { neutralPlayer, sampleFacts } from '../src/pocket/quests/facts.js'
import { PocketQuests } from '../src/v2/talk/quests.js'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const throws = (f) => { try { f() } catch { return true } return false }

const ITEMS_BY_INGREDIENT = Object.fromEntries((Array.isArray(INGREDIENTS) ? INGREDIENTS.map((i) => [i.id, i]) : Object.entries(INGREDIENTS)))
const NONHUMAN = PEOPLES.filter((p) => p !== 'humans')
const BIOMES = ['forest', 'swamp', 'jungle', 'desert', 'canyon', 'snow']
let clock = 0
const play = (m, ...evs) => {
  const newly = []
  for (const ev of evs) { const r = record(m, { minute: ++clock, ...ev }); m = r.main; newly.push(...r.newly) }
  return { m, newly }
}
const done = (m, id) => id in m.done

// The opening.
let m = createMain()
check(journal(m).length === 0 && goals(m).length === 0, 'a fresh main line has done nothing and shows no goals')
let r = play(m, { type: 'woke' }, { type: 'survivor-met' }, { type: 'pocket-answered', choice: 'come' }, { type: 'pocket-opened' }, { type: 'beast-resolved', how: 'feed' })
m = r.m
check(r.newly.join() === 'wake,survivor,pocket,starter,beast', 'the opening beats complete in order as their events arrive', r.newly.join())
check(!done(m, 'village') && goals(m).some((g) => g.beat === 'village'), 'the village is an open goal until it is reached')
r = play(m, { type: 'village-reached' })
m = r.m
check(r.newly.includes('village') && !done(m, 'slot'), 'reaching the village completes it without the later beats')

// Events that arrive early count the moment their beat opens.
let early = createMain()
early = play(early, { type: 'slot-bought' }, { type: 'village-reached' }).m
check(!done(early, 'slot') && !done(early, 'village'), 'a slot bought and a village reached before the opening is done do not complete anything out of order')
early = play(early, { type: 'woke' }, { type: 'survivor-met' }, { type: 'pocket-answered', choice: 'stay' }, { type: 'pocket-opened' }, { type: 'beast-resolved', how: 'retreat' }).m
check(done(early, 'village') && done(early, 'slot'), 'once the opening is done the early village and slot count at once')

// Quests tab never spoils.
check(goals(m).every((g) => !/\b(go|find|bring|talk to|travel|head)\b/i.test(g.text) && g.text.length < 70), 'every goal is a one-line reminder, never a next step')
check(goals(m).every((g) => !g.beat.startsWith('rememberers') && g.beat !== 'door.ready'), 'nothing about the Rememberers or the door shows before their beats open')

// Shipmate branch, and the keep rule.
r = play(m, { type: 'chest-searched' }, { type: 'mark-read' }, { type: 'maker-village-reached' }, { type: 'hermit-met' })
m = r.m
check(['ship.chest', 'ship.mark', 'ship.village', 'ship.hermit'].every((b) => done(m, b)), 'the shipmate beats complete in order')
check(throws(() => record(m, { type: 'creature-chose', respect: 101, minute: 99 })), 'a starter respect outside 0-100 throws')
const kept = record(m, { type: 'creature-chose', respect: KEEP_RESPECT, minute: 99 }).main
const lost = record(m, { type: 'creature-chose', respect: KEEP_RESPECT - 1, minute: 99 }).main
check(kept.facts.kept === true && lost.facts.kept === false && done(kept, 'ship.choice') && done(lost, 'ship.choice'), `Respect ${KEEP_RESPECT} keeps the starter and one less loses it, and either way the choice is made`)
m = kept

// Humans.
m = play(m, { type: 'letter-given' }, { type: 'leader-met', people: 'humans' }).m
check(done(m, 'humans.intro') && done(m, 'humans.guild'), 'the letter then the guild leader complete the human beats')
m = play(m, { type: 'piece', people: 'humans', tier: 'basic' }).m
check(done(m, 'humans.piece'), 'the humans\' piece is theirs at Basic')

// Language: gap, then phrasebook.
for (const p of NONHUMAN) check(!phrasebookVisible(m, p), `${p}' phrasebooks stay hidden before the player has met them`)
m = play(m, { type: 'phrasebook-found', people: 'leafkin', tier: 'basic' }).m
check(!done(m, 'leafkin.book') && !phrasebookVisible(m, 'leafkin'), 'a phrasebook found before the language gap does not complete the book beat')
m = play(m, { type: 'people-met', people: 'leafkin' }).m
check(done(m, 'leafkin.meet') && !phrasebookVisible(m, 'leafkin') && !done(m, 'leafkin.book'), 'meeting them alone shows no phrasebook yet')
m = play(m, { type: 'language-gap', people: 'leafkin' }).m
check(phrasebookVisible(m, 'leafkin') && done(m, 'leafkin.gap') && done(m, 'leafkin.book'), 'after the gap the phrasebook is visible and the early find counts')
check(goals(m).some((g) => g.beat === 'leafkin.friend') && !goals(m).some((g) => g.beat === 'leafkin.book'), 'the goal moves on from the book to making a friend')

// Friend, warmth, leader, crisis, piece for each nonhuman people but the Rememberers.
const walk = (m, p, tier) => {
  const evs = [{ type: 'people-met', people: p }, { type: 'language-gap', people: p }, { type: 'phrasebook-found', people: p, tier: 'basic' }, { type: 'befriended', people: p }, { type: 'standing', people: p, value: 12 }, { type: 'leader-met', people: p }]
  if (p !== 'bonewardens') evs.push({ type: 'crisis-solved', people: p })
  if (p !== 'bonewardens') evs.push({ type: 'piece', people: p, tier })
  return play(m, ...evs).m
}
m = walk(m, 'leafkin', PIECE_TIER.leafkin)
check(done(m, 'leafkin.piece') && done(m, 'leafkin.crisis') && done(m, 'leafkin.warm'), 'a warm friend\'s leader, crisis and piece follow')
check(!throws(() => record(m, { type: 'standing', people: 'windsworn', value: -100, minute: 500 })) && throws(() => record(m, { type: 'standing', people: 'windsworn', value: 101, minute: 500 })), 'standing takes -100 to 100 and throws beyond')
let cold = play(createMain(), { type: 'people-met', people: 'mirefolk' }).m
cold = play(cold, { type: 'woke' }, { type: 'survivor-met' }, { type: 'pocket-answered', choice: 'come' }, { type: 'pocket-opened' }, { type: 'beast-resolved', how: 'fight' }, { type: 'village-reached' }, { type: 'language-gap', people: 'mirefolk' }, { type: 'befriended', people: 'mirefolk' }, { type: 'standing', people: 'mirefolk', value: 5 }).m
check(done(cold, 'mirefolk.friend') && !done(cold, 'mirefolk.warm'), 'a friend whose standing is below warm is not yet warm')
cold = play(cold, { type: 'standing', people: 'mirefolk', value: 10 }).m
check(done(cold, 'mirefolk.warm'), 'standing 10, the warm band, opens warm')

// A piece told below its tier is misheard.
const mis = play(m, { type: 'piece', people: 'windsworn', tier: null }).m
check(mis.facts.misheard.windsworn === 1 && !mis.facts.pieces.includes('windsworn'), 'a piece heard with no language is misheard, not collected')
const fluentOnly = play(m, { type: 'piece', people: 'rememberers', tier: 'advanced' }).m
check(fluentOnly.facts.misheard.rememberers === 1 && !fluentOnly.facts.pieces.includes('rememberers'), 'the Rememberers\' piece below Fluent is misheard')
check(PIECE_TIER.rememberers === 'fluent' && PIECE_TIER.leafkin === 'advanced', 'the tiers are the design\'s: Rememberers Fluent, Leafkin Advanced')

// Bonewardens need three other pieces.
const bw = (pieces) => {
  let b = walk(m, 'bonewardens', 'basic')
  b = play(b, { type: 'piece', people: 'bonewardens', tier: 'basic' }, ...pieces.map((p) => ({ type: 'piece', people: p, tier: PIECE_TIER[p] })), { type: 'testimony' }).m
  return b
}
const refused = bw(['humans'])
check(!refused.facts.consent && refused.facts.refused === 1 && !done(refused, 'bonewardens.consent'), 'the Bonewardens\' eldest refuses on too few pieces')
const consented = bw(['humans', 'leafkin', 'windsworn', 'mirefolk'].slice(0, PIECES_FOR_CONSENT))
check(consented.facts.consent && done(consented, 'bonewardens.consent'), `with ${PIECES_FOR_CONSENT} other pieces the eldest consents`)
check(throws(() => record(m, { type: 'crisis-solved', people: 'bonewardens', minute: 600 })), 'the Bonewardens have no crisis: solving one throws')

// Rememberers wait behind the door and the shipmate.
const sooner = play(m, { type: 'people-met', people: 'rememberers' }).m
check(!done(sooner, 'rememberers.meet'), 'meeting the Rememberers early does not open their beat before the door')

// Apexes, the door, the keystone, the mend.
let world = walk(m, 'bonewardens', 'basic')
world = play(world, { type: 'piece', people: 'bonewardens', tier: 'basic' }, { type: 'testimony' }).m
check(world.facts.refused === 1 && done(world, 'bonewardens.leader') && !done(world, 'bonewardens.consent'), 'a Bonewarden piece with only two others laid beside it is refused')
world = play(world, { type: 'apex-tamed', biome: 'snow' }).m
check(!done(world, 'apex.snow') && world.facts.apexes.includes('snow'), 'a snow apex tamed early is kept but waits for consent')
world = walk(world, 'windsworn', PIECE_TIER.windsworn)
world = play(world, { type: 'testimony' }).m
check(done(world, 'bonewardens.consent') && done(world, 'apex.snow'), 'when the third other piece arrives and they are asked again, consent comes and the waiting snow apex counts')
world = walk(world, 'mirefolk', PIECE_TIER.mirefolk)
for (const b of BIOMES.filter((x) => x !== 'snow' && x !== 'canyon')) world = play(world, { type: 'apex-tamed', biome: b }).m
check(!done(world, 'door.ready') && apexesLeft(world).join() === 'canyon', 'one apex short, the door is not ready')
world = play(world, { type: 'apex-tamed', biome: 'canyon' }).m
check(apexesLeft(world).length === 0 && done(world, 'door.ready'), 'six apexes tamed make the door ready')
check(throws(() => record(world, { type: 'apex-tamed', biome: 'moor', minute: 700 })), 'an apex of an unknown biome throws')
world = play(world, { type: 'door-opened' }, { type: 'people-met', people: 'rememberers' }).m
check(done(world, 'door.open') && done(world, 'rememberers.meet'), 'the door opens the Rememberers\' beat')
check(goals(world).some((g) => g.beat === 'rememberers.meet' || g.beat === 'rememberers.gap'), 'the Rememberers appear in the goals only now')
world = play(world, { type: 'keystone-found' }).m
check(throws(() => record(world, { type: 'mended', apex: 'swamp', minute: 800 })) === false, 'the keystone binds a tamed apex')
const untamed = play(createMain(), { type: 'apex-tamed', biome: 'forest' }).m
check(throws(() => record(untamed, { type: 'mended', apex: 'snow', minute: 800 })), 'mending with an apex never tamed throws')
check(!done(world, 'mend') && !done(world, 'end'), 'the mend waits for the Rememberers\' piece')

// The corruption line: zone, Guardian, seed, Vault, well.
{
  let c = play(m, { type: 'village-reached' }).m
  c = play(c, { type: 'seed-taken', zone: 'snow1' }, { type: 'zone-healed', zone: 'snow1', left: 3 }).m
  check(!done(c, 'seed') && !done(c, 'heal.first') && c.facts.seeds.includes('snow1'), 'a seed or a healing that comes before its earlier beats is kept but counts for nothing yet')
  c = play(c, { type: 'zone-entered' }, { type: 'guardian-defeated', zone: 'snow1' }).m
  check(done(c, 'corruption.entered') && done(c, 'guardian') && done(c, 'seed') && !done(c, 'heal.first'), 'entering a zone and beating a Guardian open the seed beat, which the kept seed completes, but the well waits for the keystone')
  c = play(c, { type: 'vault-reached' }).m
  check(done(c, 'vault.reached') && !done(c, 'heal.first'), 'reaching the Vault is only its legend: the shut door heals nothing')
  check(goals(play(m, { type: 'village-reached' }).m).some((g) => g.beat === 'corruption.entered') && goals(play(m, { type: 'village-reached' }).m).some((g) => g.beat === 'vault.reached'), 'from the first village the goals mention the black ground and the Vault legend')
  check(throws(() => record(m, { type: 'zone-healed', zone: 'snow1', left: -1, minute: 5 })) && throws(() => record(m, { type: 'guardian-defeated', minute: 5 })), 'a healing with no count or a Guardian with no zone throws')
  const old = JSON.parse(save(m))
  old.version = 1
  for (const k of ['zoneEntered', 'guardians', 'seeds', 'vaultReached', 'healed', 'left']) delete old.facts[k]
  const migrated = load(JSON.stringify(old))
  check(JSON.stringify(migrated) === JSON.stringify(m), 'a version 1 save loads migrated to the current shape')
}

// Unknown or malformed events throw, never pass silently.
check(throws(() => record(m, { type: 'dance', minute: 900 })), 'an unknown event throws')
check(throws(() => record(m, { type: 'woke' })), 'an event with no whole minute throws')
check(throws(() => record(m, { type: 'people-met', people: 'dwarves', minute: 900 })), 'an event naming an unknown people throws')
check(throws(() => record(m, { type: 'phrasebook-found', people: 'leafkin', tier: 'godlike', minute: 900 })), 'a phrasebook of an unknown tier throws')
check(JSON.stringify(m) === JSON.stringify(load(save(m))), 'a state saved and loaded is identical')
check(throws(() => load(save({ ...m, version: 99 }))) && throws(() => load(JSON.stringify({ ...m, done: { 'end': 5 } }))), 'a save of another version, or one with a beat done without its needs, fails to load')
const before = JSON.stringify(m)
record(m, { type: 'language-gap', people: 'windsworn', minute: 901 })
check(JSON.stringify(m) === before, 'recording an event does not mutate the state it was given')
check(new Set(BEAT_IDS).size === BEAT_IDS.length && BEAT_IDS.length > 60, 'every beat id is unique', `${BEAT_IDS.length} beats`)

// The whole line, then a round trip mid-way.
const full = (() => {
  let x = createMain()
  const steps = [
    { type: 'woke' }, { type: 'survivor-met' }, { type: 'pocket-answered', choice: 'come' }, { type: 'pocket-opened' }, { type: 'beast-resolved', how: 'fight' }, { type: 'village-reached' }, { type: 'slot-bought' },
    { type: 'told' }, ...RECIPE.map((x) => ({ type: 'flare-ingredient', item: x.item, n: x.n })), { type: 'flare-crafted', coins: FEE },
    { type: 'chest-searched' }, { type: 'mark-read' }, { type: 'maker-village-reached' }, { type: 'hermit-met' }, { type: 'creature-chose', respect: 80 },
    { type: 'letter-given' }, { type: 'leader-met', people: 'humans' }, { type: 'piece', people: 'humans', tier: 'basic' },
  ]
  x = play(x, ...steps).m
  for (const p of ['leafkin', 'windsworn', 'mirefolk']) x = walk(x, p, PIECE_TIER[p])
  x = walk(x, 'bonewardens', 'basic')
  x = play(x, { type: 'piece', people: 'bonewardens', tier: 'basic' }, { type: 'testimony' }).m
  for (const b of BIOMES) x = play(x, { type: 'apex-tamed', biome: b }).m
  x = play(x, { type: 'zone-entered' }, { type: 'guardian-defeated', zone: 'forest0' }, { type: 'seed-taken', zone: 'forest0' }, { type: 'vault-reached' }).m
  x = play(x, { type: 'zone-healed', zone: 'forest0', left: 1 }).m
  x = play(x, { type: 'door-opened' }).m
  check(done(x, 'door.open') && !done(x, 'keystone') && !done(x, 'heal.first') && !done(x, 'end'), 'opening the door is not the ending, nor does it heal')
  x = play(x, { type: 'keystone-found' }).m
  check(done(x, 'keystone') && done(x, 'heal.first') && !done(x, 'clean') && !done(x, 'end'), 'the keystone\'s reveal completes the kept first healing, and clean waits for the last zone')
  x = play(x, { type: 'zone-healed', zone: 'forest1', left: 0 }).m
  check(done(x, 'clean') && done(x, 'end') && !done(x, 'mend'), 'the last zone healed completes clean and the ending, before any mend')
  const half = load(save(x))
  x = walk(half, 'rememberers', 'fluent')
  x = play(x, { type: 'piece', people: 'rememberers', tier: 'fluent' }, { type: 'mended', apex: 'swamp' }).m
  return { x, half }
})()
check(['rememberers.meet', 'rememberers.friend', 'rememberers.leader', 'rememberers.piece'].every((b) => done(full.x, b)), 'after the door the Rememberers can be befriended once the shipmate choice is made')
check(done(full.x, 'end') && BEAT_IDS.every((b) => done(full.x, b)), 'played start to finish, every beat is done and the line ends', BEAT_IDS.filter((b) => !done(full.x, b)).join(' '))
const order = journal(full.x).map((j) => j.beat)
check(order.indexOf('door.open') < order.indexOf('rememberers.meet') && order.indexOf('keystone') < order.indexOf('heal.first') && order.indexOf('end') < order.indexOf('mend'), 'the journal runs door, keystone, healing and the ending, with the mend as the epilogue')
check(journal(full.x).every((j, i, a) => i === 0 || a[i - 1].minute <= j.minute), 'the journal is in time order')
check(goals(full.x).length === 0, 'the finished line shows no goals')
check(!done(full.half, 'rememberers.meet') && done(full.half, 'door.open'), 'a save made at the door resumes with the Rememberers still ahead')

// The flare path.
let f = createFlare()
check(JSON.stringify(RECIPE.map((x) => x.item)) === JSON.stringify(CRAFT['flare-gun'].ingredients) && FEE === CRAFT['flare-gun'].fee && FEE > 0 && FEE <= 20, 'the recipe and the fee are the item catalogue\'s flare-gun craft, a small fee')
check(RECIPE.every((x) => x.item in ITEMS_BY_INGREDIENT) && CRAFT['flare-gun'].product in ITEMS, 'every ingredient the alchemist names is a real ingredient, and the product a real item')
check(flareLines(f, 'inn', 0)[0].text.includes('flare gun') && flareLines(f, 'handler', 0).length === 1 && flareLines(f, 'elder', 0).length === 1, 'first-town NPCs remind the player of the flare gun')
check(flareLines(f, 'farmer', 0).length === 0, 'other roles say nothing about it')
check(flareLines(f, 'alchemist', 0)[0].teaches === 'told', 'the alchemist hands over the recipe, which the host records as told')
f = flareStep(f, { type: 'told' }).flare
check(flareLines(f, 'alchemist', 0).length === 4 && flareLines(f, 'alchemist', 0)[0].text.includes('short'), 'once told, the alchemist reports what is short and each ingredient\'s hint')
check(!canCraft(f, 100).ok && throws(() => flareStep(f, { type: 'craft', coins: 100 })), 'crafting without the ingredients throws')
for (const x of RECIPE) f = flareStep(f, { type: 'ingredient', item: x.item, n: x.n }).flare
check(!canCraft(f, FEE - 1).ok && /coin short/.test(canCraft(f, FEE - 1).why) && throws(() => flareStep(f, { type: 'craft', coins: FEE - 1 })), 'with everything but the fee the craft is refused')
check(flareLines(f, 'alchemist', FEE)[0].offers === 'craft', 'with the fee in hand the alchemist offers to craft')
check(throws(() => flareStep(f, { type: 'ingredient', item: 'unobtainium', n: 1 })), 'an ingredient outside the recipe throws')
const crafted = flareStep(f, { type: 'craft', coins: FEE })
check(crafted.spent === FEE && crafted.flare.gun && Object.values(crafted.flare.have).every((n) => n === 0) && crafted.flare.charges > 0, 'the craft costs the fee, uses the ingredients and gives a loaded gun')
check(flareLines(crafted.flare, 'inn', 0).length === 0 && flareLines(crafted.flare, 'alchemist', 0).length === 0, 'once the player holds a gun nobody mentions it')
check(fire(crafted.flare).charges === crafted.flare.charges - 1 && throws(() => fire(createFlare())), 'a charge can be fired and an empty gun throws')

// The flare through the main line.
let fm = play(createMain(), { type: 'woke' }, { type: 'survivor-met' }, { type: 'pocket-answered', choice: 'come' }, { type: 'pocket-opened' }, { type: 'beast-resolved', how: 'fight' }, { type: 'village-reached' }).m
check(remindersFor(fm, 'inn', 0).some((l) => l.text.includes('flare gun')) && remindersFor(fm, 'enchanter', 0).some((l) => l.text.includes('slot')), 'in the village NPCs remind the player of the flare gun and the extra slot')
fm = play(fm, { type: 'told' }, ...RECIPE.map((x) => ({ type: 'flare-ingredient', item: x.item, n: x.n }))).m
check(!done(fm, 'flare') && remindersFor(fm, 'alchemist', 20)[0].offers === 'craft', 'with the ingredients gathered the flare beat is still open')
r = play(fm, { type: 'flare-crafted', coins: FEE })
check(r.newly.includes('flare') && remindersFor(r.m, 'inn', 0).every((l) => !l.text.includes('flare gun')), 'crafting completes the flare beat and ends the reminders')

// The talk-engine host.
const facts = sampleFacts(7)
const player = neutralPlayer()
const host = new PocketQuests(facts, () => player)
const giverNpc = (q) => q.giver.id
let offered = null
for (let epoch = 0; epoch < 20 && offered === null; epoch++) {
  for (const s of facts.settlements.filter((x) => x.people === 'humans')) {
    const q = (host.questsFor(s.id, epoch)[0] ?? null)
    if (q !== null) { offered = { q, epoch, town: s }; break }
  }
}
check(offered !== null, 'a human town offers a side quest')
const { q: oq, epoch: oe } = offered
const lines = host.linesFor(giverNpc(oq), oe, 10, 0)
check(lines.length > 0 && lines.every((l) => l.quest === oq.id && typeof l.moment === 'string' && typeof l.text === 'string'), 'the giver pleads in engine-shaped lines')
check(host.open() === 1 && host.tab().includes(oq.title), 'the offered quest is open and on the Quests tab by its title')
const holders = [...new Set(oq.leads.filter((l) => l.holder !== null).map((l) => l.holder))]
const spoken = holders.flatMap((h) => host.linesFor(h, oe, 12, 0))
check(spoken.some((l) => l.toward !== null), 'holders of the true lead point toward a place')
check(host.linesFor(giverNpc(oq), oe, 13, 0)[0].text === oq.remind, 'once every lead is heard the giver gives a one-line reminder, not the plea')
check(host.visit(oq.target, 30).length > 0, 'reaching the target gives its find')
const option = host.options(oq.id).find((x) => !x.fight)
host.resolve(oq.id, option.id)
const back = host.linesFor(giverNpc(oq), oe, 40, 0)
check(back.length === 1 && back[0].moment.length > 0, 'returning to the giver gets the ending')
const fx = host.drain()
check(fx.some((e) => e.kind === 'trust') && (fx.some((e) => e.kind === 'reward') || oq.endings[option.ending].outcome === 'betrayal') && host.drain().length === 0, 'effects queue trust and reward for the host, and drain clears them')
check(host.open() === 0, 'a finished quest is no longer open')
const second = new PocketQuests(facts, () => player)
second.linesFor(giverNpc(oq), oe, 10, 0)
const snap = second.save()
const third = new PocketQuests(facts, () => player)
third.restore(snap)
check(third.save() === snap && third.open() === 1, 'the host saves and restores its quests, runs and main line')
second.tick(10 + oq.exit.afterMin)
check(second.linesFor(giverNpc(oq), oe, 10 + oq.exit.afterMin, 0)[0].text === oq.endings.world.text, 'a quest left past its deadline ends as the world moved first')
const flareHost = new PocketQuests(facts, () => player)
const alch = facts.settlements.flatMap((s) => s.npcs.map((n) => ({ ...n, town: s.id }))).find((n) => n.role === 'alchemist' && flareHost.questsFor(n.town, 99).every((x) => x.giver.id !== n.id))
check(alch !== undefined, 'the sample world has an alchemist')
if (alch) {
  flareHost.event({ type: 'woke', minute: 1 })
  for (const ev of ['survivor-met', 'pocket-opened', 'village-reached']) flareHost.event({ type: ev, minute: 2 })
  flareHost.event({ type: 'pocket-answered', choice: 'come', minute: 2 })
  flareHost.event({ type: 'beast-resolved', how: 'feed', minute: 3 })
  const told = flareHost.linesFor(alch.id, 99, 4, 0)
  check(told.length > 0 && flareHost.main.flare.stage === 'told', 'the alchemist\'s recipe is recorded as told by the host')
}

console.log(failures ? `\n${failures} FAILED` : '\nall ok')
process.exit(failures ? 1 : 0)
