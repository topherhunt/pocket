// The game's mechanics as things people tell her (design/pocket/systems/tips.md): one entry per tip, who would plausibly know it, and the situations in which they bring it up unasked. Plain data and pure rules; PocketHost keeps the book and the engine (speak.js `_tip`, conversations.js) says them. Three-free.

import { mulberry32 } from '../../sim/mathx.js'
import { hash32 } from '../../sim/score.js'

// What she may ask for advice on. `aware(state)` is true once her own play has shown her the subject exists, so the chip is offered before anyone has said a word of it.
export const TIP_TOPICS = {
  fighting: { label: 'fighting', aware: (s) => s.held > 0 },
  growing: { label: 'levelling and evolving', aware: (s) => s.held > 0 },
  taming: { label: 'taming', aware: (s) => s.held > 0 },
  elements: { label: 'elements and moves', aware: (s) => s.held > 0 },
  respect: { label: 'respect and obedience', aware: (s) => s.held > 0 },
  pocket: { label: 'the Pocket and the Fold', aware: (s) => s.held > 0 },
  eggs: { label: 'eggs and nests', aware: (s) => s.egg },
  hunting: { label: 'finding wild things', aware: (s) => s.danger > 0.1 },
  roads: { label: 'roads and danger', aware: (s) => s.townReached },
  mazes: { label: 'mazes', aware: (s) => s.mazeM < 300 },
  caves: { label: 'caves underground', aware: (s) => s.caveM < 150 },
  corruption: { label: 'the corruption', aware: (s) => s.corrupt },
  gear: { label: 'items and brewing', aware: (s) => Object.keys(s.items).length > 0 },
  signals: { label: 'the flare gun', aware: (s) => s.flareGun },
  tongues: { label: 'other tongues', aware: (s) => s.gap.length > 0 },
  leafkin: { label: 'the Leafkin glades', aware: (s) => s.shrunk || s.met.includes('leafkin') },
  standing: { label: 'standing with a people', aware: (s) => s.met.length > 0 },
  trainers: { label: 'trainers on the road', aware: (s) => s.townReached && s.held > 0 },
  coin: { label: 'coin and prices', aware: (s) => s.townReached },
  rest: { label: 'inns and healing', aware: (s) => s.townReached },
  wrecks: { label: 'wrecks and salvage', aware: () => true },
  finding: { label: 'finding your way', aware: () => true },
}

// Knowers (`by`): a body ('hunter'), a class ('cls:guard'), 'adult' (any grown human), 'leafkin' (needs `lk`), 'survivor', 'hermit', or 'people:<name>' (needs a `voices` line). A trigger is [id, when(state), example]: `example` overrides BASE_STATE to a state in which `when` holds.
// A tip said once is not raised again unless it has `repeat` (seconds between tellings).
const FIGHTERS = ['hunter', 'trapper', 'woodcutter', 'cls:guard']
const WILDS = ['hunter', 'trapper', 'woodcutter', 'shepherd', 'miner', 'cls:guard']

const ENTRIES = [
  // -- the road to the first town -------------------------------------------------------------------------
  { id: 'follow-road', topic: 'finding', say: 'There is a village along this coast, there always is. Follow the road and it will lead you to a town.', by: ['survivor'], repeat: 240,
    raise: [['no-town-yet', (s) => !s.townReached && s.sinceOpened !== null, { townReached: false, sinceOpened: 30 }]] },
  { id: 'quests-tab', topic: 'finding', say: 'Your wrist keeps a Quests tab: open errands, the glades you have marked, and the way to anyone you have been told of. Read it when you are lost.', by: ['adult'],
    raise: [['town-reached', (s) => s.townReached && s.minute >= 600, { minute: 700 }]] },
  { id: 'signposts', topic: 'finding', say: 'Roads are signposted at the forks. Read the boards for the town names, and keep to the road when the light goes.', by: ['adult'], opens: ['roads'],
    raise: [['night-off-road', (s) => s.night && s.roadM > 120, { hour: 22, roadM: 300 }]] },

  // -- fights -------------------------------------------------------------------------------------------
  { id: 'fight-rounds', topic: 'fighting', say: 'A fight goes in rounds, and both sides choose before either strikes. Move, swap, use an item, hold, tame or flee. Each creature has four moves, and a move of its own element hits a quarter harder.', by: FIGHTERS, opens: ['elements', 'taming'],
    raise: [['has-creature', (s) => s.held > 0, { held: 1 }]] },
  { id: 'fight-hold', topic: 'fighting', say: 'Stamina starts at a hundred and comes back only when you hold. A hold also earns a creature a little respect. Do not spend it all in one go.', by: FIGHTERS,
    raise: [['has-creature', (s) => s.held > 0 && s.danger > 0.1, { held: 1, danger: 0.2 }]] },
  { id: 'fight-stance', topic: 'fighting', say: 'You can fight nobly or ruthlessly. Noble halves the damage and wild things come to respect you for it. Ruthless is faster and they hate you for it.', by: ['cls:guard', 'hunter', 'trapper'], opens: ['respect'],
    raise: [['has-creature', (s) => s.held > 0 && s.danger > 0.2, { held: 1, danger: 0.3 }]] },
  { id: 'fight-packs', topic: 'fighting', say: 'Wild things come in packs, up to three at once. You cannot tame one until its packmates are down.', by: FIGHTERS,
    raise: [['wilds', (s) => s.held > 0 && s.danger > 0.3, { held: 1, danger: 0.4 }]] },
  { id: 'fight-flee', topic: 'fighting', say: 'You can always run. Really run, on your own feet. A wild thing gives up the chase after forty paces or five seconds out of sight.', by: [...FIGHTERS, 'survivor'],
    raise: [['wilds', (s) => s.danger > 0.5, { danger: 0.6 }], ['survivor', (s) => s.sinceOpened !== null && !s.townReached, { townReached: false, sinceOpened: 10 }]] },
  { id: 'fight-spent', topic: 'fighting', say: 'A creature that is spent is not dead. A wild one runs off, yours goes to the Fold and wants healing to half before it will come out again.', by: ['healer', 'innkeeper', 'cls:guard', 'hunter'], opens: ['pocket'],
    raise: [['spent', (s) => s.spent > 0, { spent: 1, hurt: 1 }]] },
  { id: 'fight-blackout', topic: 'fighting', say: 'A beast can only take half your own strength in one blow, but you can still black out. When you wake, your creatures are mended.', by: ['healer', 'innkeeper', 'cls:guard'],
    raise: [['deep-wild', (s) => s.danger > 0.65, { danger: 0.7 }]] },

  // -- growing ------------------------------------------------------------------------------------------
  { id: 'xp-levels', topic: 'growing', say: 'Creatures grow by fighting at your side, and a little by walking with you. A win is worth three times the beaten thing, shared among those who fought, and each level costs eight times the last.', by: [...FIGHTERS, 'blacksmith', 'innkeeper'],
    raise: [['has-creature', (s) => s.held > 0 && s.minute >= 300, { held: 1, minute: 400 }]] },
  { id: 'evolve-conditions', topic: 'growing', say: 'A creature evolves when it has the level and the world is right: bonded to you, at a certain place, at a certain hour or weather, with an item, or by a ritual. It happens only while it is out of the Pocket and never mid-fight.', by: ['alchemist', 'herbalist', 'healer', 'skald', 'hermit'], opens: ['respect'],
    raise: [['seasoned', (s) => s.topLevel >= 10, { topLevel: 12, held: 1 }]] },
  { id: 'evolve-hints', tall: { anchor: 'creature', says: ['a creature that has dreamed under the full moon wakes up changed.'] }, topic: 'growing', say: 'Ask around, and watch your creature. Folk who know it will tell you what it wants to become, and sometimes it shows you itself.', by: ['skald', 'herbalist', 'hunter', 'hermit'],
    raise: [['seasoned', (s) => s.topLevel >= 15, { topLevel: 16, held: 1 }]] },
  { id: 'evolve-bonded', topic: 'growing', say: 'Some creatures will only change for someone they trust with their whole heart. Feed it what it likes, talk to it, and keep it walking beside you.', by: ['herbalist', 'hunter', 'shepherd', 'healer'], opens: ['respect'],
    raise: [['waiting-bonded', (s) => s.waiting.includes('bonded'), { waiting: ['bonded'], held: 1 }]] },
  { id: 'evolve-dawn', topic: 'growing', say: 'Some creatures change only at first light. If yours has grown and still waits, keep it out and stay on the road through the dawn.', by: ['skald', 'herbalist', 'hunter', 'shepherd'],
    raise: [['waiting-time', (s) => s.waiting.includes('time'), { waiting: ['time'], held: 1 }]] },
  { id: 'evolve-home', topic: 'growing', say: 'Some creatures change only on the ground they came from. If yours has grown and still waits, walk it through the land of its own kind.', by: ['hunter', 'herbalist', 'shepherd', 'skald'],
    raise: [['waiting-place', (s) => s.waiting.includes('place'), { waiting: ['place'], held: 1 }]] },
  { id: 'evolve-sleep', topic: 'growing', say: 'Some creatures change in their sleep. If yours has grown and still waits, keep it beside you and take a bed at an inn.', by: ['innkeeper', 'healer', 'alchemist', 'skald'],
    raise: [['waiting-bed', (s) => s.waiting.includes('bed'), { waiting: ['bed'], held: 1 }]] },
  { id: 'sealed-no-growth', topic: 'growing', say: 'The ones sealed in the Pocket sleep. They do not level and they do not evolve. Give them a turn walking beside you.', by: ['hunter', 'shepherd', 'healer', 'innkeeper'], opens: ['pocket'],
    raise: [['crowded', (s) => s.held >= 4 && s.walking < s.held, { held: 4, walking: 3 }]] },

  // -- taming -------------------------------------------------------------------------------------------
  { id: 'tame-kneel', topic: 'taming', say: 'To tame a wild thing, kneel to it. Once its pack is gone it may say yes, if it is hurt and has some respect for you. It is never certain.', by: [...WILDS, 'survivor'], opens: ['respect'],
    raise: [['has-creature', (s) => s.held > 0 && s.free > 0, { held: 1, free: 1 }], ['survivor', (s) => s.sinceOpened !== null && !s.townReached, { townReached: false, sinceOpened: 20 }]] },
  { id: 'tame-odds', topic: 'taming', say: 'The wearier it is and the more it respects you, the likelier it comes. Striders are proud and ask more of you. A creature at full health and no respect will never kneel back.', by: ['hunter', 'shepherd', 'trapper', 'cls:guard'],
    raise: [['has-creature', (s) => s.held > 0 && s.danger > 0.1 && s.free > 0, { held: 1, free: 1, danger: 0.2 }]] },
  { id: 'tame-gift', topic: 'taming', say: 'Hold out something a wild thing likes and it thinks the better of you. An item given to a foe is worth a fair measure of respect.', by: ['hunter', 'shepherd', 'farmer', 'herbalist'], opens: ['gear'],
    raise: [['carries', (s) => s.held > 0 && Object.keys(s.items).length > 0 && s.danger > 0.1, { held: 1, items: { carrot: 2 }, danger: 0.2 }]] },
  { id: 'tame-slot', topic: 'taming', say: 'Every creature that comes with you takes a slot in your Pocket. When the slots are full, you will have to release one or buy more.', by: ['adult'], opens: ['pocket'],
    raise: [['full-pocket', (s) => s.held > 0 && s.free === 0, { held: 2, free: 0, slots: 2 }]] },

  // -- elements and moves -----------------------------------------------------------------------------
  { id: 'element-chart', topic: 'elements', say: 'Every creature has an element. A move strong against the foe\'s element hits three times as hard, and a weak one only a third. Ask what a beast is weak to before you pick a fight.', by: ['hunter', 'trapper', 'alchemist', 'skald', 'cls:guard'],
    raise: [['has-creature', (s) => s.held > 0 && s.danger > 0.1, { held: 1, danger: 0.2 }]] },
  { id: 'move-relearn', topic: 'elements', say: 'The creature handler in some towns will teach a creature a move again, for a fee by how far it has grown. Cheap for a young one, dear for an old.', by: ['shepherd', 'farmer', 'innkeeper', 'jarlsthane'],
    raise: [['coin-in-town', (s) => s.held > 0 && s.coins >= 30 && s.townReached, { held: 1, coins: 40 }]] },

  // -- respect ---------------------------------------------------------------------------------------------
  { id: 'respect-obey', topic: 'respect', say: 'A creature that does not respect you may ignore your word in a fight. At no respect it heeds you only six times in ten.', by: ['hunter', 'shepherd', 'hermit', 'innkeeper'],
    raise: [['low-respect', (s) => s.held > 0 && s.minRespect < 30, { held: 1, minRespect: 20 }]] },
  { id: 'respect-raise', topic: 'respect', say: 'Respect is earned. Win nobly, mend it when it is hurt, feed it what it likes, talk to it, and walk with it a good while each day.', by: ['hunter', 'shepherd', 'farmer', 'healer', 'hermit'],
    raise: [['low-respect', (s) => s.held > 0 && s.minRespect < 50, { held: 1, minRespect: 40 }]] },
  { id: 'respect-fold', topic: 'respect', say: 'Leave a creature sealed away and its respect slips a little each day, though never below a fair floor. Spend one to nothing in a fight and it will mind it too.', by: ['shepherd', 'hunter', 'healer'],
    raise: [['shelved', (s) => s.held >= 4 && s.walking < s.held && s.minRespect < 40, { held: 4, walking: 3, minRespect: 35 }]] },
  { id: 'respect-rotation', topic: 'respect', say: 'If a creature has had three days of rest from fighting, they all come back keen. Rotate your six now and then.', by: ['shepherd', 'hunter'],
    raise: [['crowded', (s) => s.held >= 4 && s.walking < s.held, { held: 4, walking: 3 }]] },

  // -- the Pocket and the Fold ------------------------------------------------------------------------
  { id: 'pocket-slots', topic: 'pocket', say: 'Bring any enchanter a builder relic and your Pocket holds one more: ten coin for the first, and two more for each after. Look for relics in chests, well off the roads.', by: ['battlemage', 'innkeeper', 'jarlsthane', 'alchemist'],
    raise: [['full-pocket', (s) => s.held > 0 && s.free === 0 && s.coins >= 10, { held: 2, free: 0, coins: 20 }]] },
  { id: 'pocket-six', topic: 'pocket', say: 'Your Pocket is tuned to a six. Only those six come out in a fight, and retuning takes an enchanter\'s table.', by: ['battlemage', 'innkeeper', 'jarlsthane'],
    raise: [['over-six', (s) => s.held > 6, { held: 7 }]] },
  { id: 'fold-heal', topic: 'pocket', say: 'Creatures resting in the Fold mend a little every hour. An inn bed or a healer mends them all at once.', by: ['healer', 'innkeeper', 'herbalist', 'adult'], opens: ['rest'],
    raise: [['hurt', (s) => s.hurt > 0, { hurt: 1, held: 1 }]] },
  { id: 'fold-release', topic: 'pocket', say: 'You may release a creature you cannot keep. It goes free, and its slot is yours again.', by: ['shepherd', 'farmer', 'hunter', 'hermit'],
    raise: [['full-pocket', (s) => s.held > 0 && s.free === 0, { held: 2, free: 0 }]] },
  { id: 'potions', topic: 'pocket', say: 'A potion mends a creature outside a fight, and a stronger draught will wake a spent one. Keep a few in your pack for the road.', by: ['alchemist', 'healer', 'herbalist'], opens: ['gear'],
    raise: [['hurt-with-items', (s) => s.hurt > 0 && Object.keys(s.items).length > 0, { hurt: 1, held: 1, items: { potion: 1 } }]] },

  // -- eggs and nests -------------------------------------------------------------------------------------
  { id: 'egg-carry', topic: 'eggs', say: 'An egg cannot be sealed in a Pocket. Carry it in your hands or your pack, and know that it will never hatch while you do.', by: ['farmer', 'hunter', 'alchemist', 'shepherd', 'people:mirefolk'], voices: { mirefolk: 'Eggs breathe. Do not shut an egg away. Carry it by hand, and it will wait for a warm nest.' },
    raise: [['carrying', (s) => s.egg, { egg: true }]] },
  { id: 'egg-caretaker', topic: 'eggs', say: 'Leave the egg with a caretaker and come back for it. A villager asks nothing but may keep it. The alchemist reads it for fifteen coin or more. A breeder or the Leafkin will do it too, and the more they trust you, the less they cheat.', by: ['innkeeper', 'farmer', 'alchemist', 'jarlsthane', 'leafkin', 'people:mirefolk'], lk: 'Egg stay with leafkin. Warm-warm. Come back, egg-baby ready. Leafkin no steal. Hee.', voices: { mirefolk: 'We keep clutches. Leave the egg with our nests and come back. A friend is given the creature. A stranger is given a different one.' }, opens: ['standing'],
    raise: [['carrying', (s) => s.egg && s.townReached, { egg: true }]] },
  { id: 'egg-hatch', topic: 'eggs', say: 'Little ones hatch in a day, the great ones take a week. When you come back, keep a free slot, for it comes out wanting to be yours.', by: ['farmer', 'alchemist', 'shepherd', 'people:mirefolk'], voices: { mirefolk: 'A small clutch is quick, a great one slow. Come back when the shell sings. Bring room.' },
    raise: [['carrying', (s) => s.egg && s.free === 0, { egg: true, free: 0 }]] },
  { id: 'egg-colours', topic: 'eggs', say: 'The spots on an egg show its kind, rust, moss, sky, black, amber, teal, violet or slate. Its size shows how grown it will be.', by: ['alchemist', 'hunter', 'skald', 'people:windsworn'], voices: { windsworn: 'Read the spots. Colour is the kind, size is the climb. Big eggs are apex eggs. Take care.' },
    raise: [['carrying', (s) => s.egg, { egg: true }]] },
  { id: 'egg-nests', topic: 'eggs', say: 'Take an egg from a nest and the family treats you as a thief. Mind the parents.', by: ['hunter', 'trapper', 'shepherd', 'people:windsworn', 'people:mirefolk'], voices: { windsworn: 'Never reach into a nest while the parents watch. They will treat you as the thief you would be.', mirefolk: 'A nest has a mother. She has teeth. Take only what the nest gives you.' },
    raise: [['wild-high', (s) => s.danger > 0.55 && s.held > 0, { danger: 0.6, held: 1 }]] },

  // -- finding wild things --------------------------------------------------------------------------------
  { id: 'rustle', topic: 'hunting', say: 'Listen for the grass. A rustle within forty paces or so means a wild thing is near, even if you cannot see it yet.', by: [...WILDS, 'leafkin', 'cls:child', 'people:windsworn'], lk: 'Grass go shh-shh? Beast close! Hide-hide!', voices: { windsworn: 'The grass speaks before the beast does. Hear it, and you have time.' }, opens: ['fighting'],
    raise: [['wild-ground', (s) => s.danger > 0.15, { danger: 0.2 }]] },
  { id: 'read-the-form', topic: 'hunting', say: 'Look straight at a wild thing from a long way off and your Pocket tells you its form and its level. Judge it before you step closer.', by: ['hunter', 'trapper', 'battlemage', 'cls:guard'], opens: ['fighting'],
    raise: [['wild-ground', (s) => s.held > 0 && s.danger > 0.25, { held: 1, danger: 0.3 }]] },
  { id: 'day-spawns', tall: { anchor: 'wild', says: ['the wild things move house at dawn, as if something old calls them.'] }, topic: 'hunting', say: 'Wild things change with the day. Each patch of ground holds a new group at dawn, so what was not there yesterday may be there today.', by: ['hunter', 'shepherd', 'trapper', 'skald'],
    raise: [['dawn-wild', (s) => s.hour >= 5 && s.hour < 9 && s.danger > 0.1, { hour: 6, danger: 0.2 }]] },

  // -- roads and danger -----------------------------------------------------------------------------------
  { id: 'danger-gradient', topic: 'roads', say: 'The farther you go from the coast, a road or a village, the fiercer the wild things, and the snow is worst of all. The forest is the gentlest, then swamp and canyon, then jungle and desert.', by: ['hunter', 'trapper', 'cls:guard', 'skald', 'people:windsworn'], voices: { windsworn: 'Fly far from the coast and the world grows teeth. The snow is the worst. Stay near the road while you are small.' },
    raise: [['far-from-road', (s) => s.roadM > 400 && s.danger > 0.3, { roadM: 600, danger: 0.4 }]] },
  { id: 'danger-levels', topic: 'roads', say: 'Wild things grow stronger where it is dangerous. If your creatures are not a match for the ground, turn back before they are tested.', by: ['hunter', 'cls:guard', 'trapper'],
    raise: [['dangerous', (s) => s.held > 0 && s.danger > 0.5, { held: 1, danger: 0.6 }]] },
  { id: 'road-gates', topic: 'roads', say: 'Where a road crosses from one kind of land into another, the wild things are fiercer than on either side. Cross at a run and do not linger in the band.', by: ['hunter', 'trapper', 'cls:guard', 'woodcutter', 'people:windsworn'], voices: { windsworn: 'At the crossings, where one land meets another, the beasts are bold. Cross quickly.' },
    raise: [['at-gate', (s) => s.gate > 0.25, { gate: 0.5 }]] },
  { id: 'danger-caves-corruption', tall: { anchor: 'cave', says: ['a cave swallowed a whole hunting party, and the corruption grows where they fell.'] }, topic: 'roads', say: 'The worst of it is in the caves underground and in the corrupted wilds. Do not go there with a green party.', by: ['trapper', 'miner', 'cls:guard'], opens: ['caves', 'corruption'],
    raise: [['very-dangerous', (s) => s.danger > 0.75, { danger: 0.8 }]] },

  // -- mazes ---------------------------------------------------------------------------------------------------
  { id: 'maze-torches', tall: { anchor: 'maze', says: ['the torches at a maze gate are lit by the ghosts of those who never came out.'] }, topic: 'mazes', say: 'The torches at a maze gate burn while its treasure lies untaken. If they are out, somebody has been in before you.', by: ['trapper', 'hunter', 'skald', 'cls:guard', 'leafkin'], lk: 'Fire-sticks lit, treasure inside. Fire-sticks dark, treasure gone. Keesh!',
    raise: [['near-maze', (s) => s.mazeM < 250, { mazeM: 150 }]] },
  { id: 'maze-patrols', topic: 'mazes', say: 'One to three beasts patrol each maze, and they are a tier above the land around. Take a creature that can bear it.', by: ['trapper', 'hunter', 'cls:guard'],
    raise: [['near-maze', (s) => s.mazeM < 250 && s.held > 0, { mazeM: 150, held: 1 }]] },
  { id: 'maze-loot', tall: { anchor: 'maze', says: ['every maze hides a gem the size of your fist, and a giant sleeps on it.'] }, topic: 'mazes', say: 'The treasure waits on a plinth in the middle. Reach out and take it. The big mazes pay best, and a diamond lies only in the biggest.', by: ['trapper', 'skald', 'thief', 'hunter'],
    raise: [['near-maze', (s) => s.mazeM < 250, { mazeM: 100 }]] },

  // -- caves ---------------------------------------------------------------------------------------------------
  { id: 'cave-light', topic: 'caves', say: 'Caves are black inside. Take a light, and chalk to mark the walls as you go, or you will not find the way out.', by: ['miner', 'trapper', 'hunter', 'leafkin', 'hermit'], lk: 'Dark-dark in cave. White-stone draw on wall, find way home.',
    raise: [['at-mouth', (s) => s.caveM < 150, { caveM: 60 }]] },
  { id: 'cave-danger', topic: 'caves', say: 'Below ground the beasts are a step fiercer, and the deeper you go the worse it gets. Go down only when your party can take it.', by: ['miner', 'trapper', 'cls:guard'],
    raise: [['at-mouth', (s) => s.caveM < 150 && s.held > 0, { caveM: 60, held: 1 }]] },

  // -- corruption ----------------------------------------------------------------------------------------------
  { id: 'corrupt-sign', topic: 'corruption', say: 'Where the ground is covered in goo, the land is corrupted. The beasts there are twice as fierce, and not one will kneel while the corruption lasts.', by: ['hunter', 'trapper', 'healer', 'cls:guard', 'people:rememberers', 'people:bonewardens'], voices: { rememberers: 'The strain seeps through where the seal is weakest. The beasts there are not themselves.', bonewardens: 'The goo is the old binding failing. What stands in it is no longer free. Do not try to tame it.' },
    raise: [['in-goo', (s) => s.corrupt, { corrupt: true }]] },
  { id: 'corrupt-seed', tall: { anchor: 'corrupt', says: ['something old and angry sits at the heart of the corrupted ground and feeds it.'] }, topic: 'corruption', say: 'A Guardian sits at the seed of each corrupted zone, and caverns can fester too. Clear the seed and the beasts are theirs again.', by: ['healer', 'hunter', 'hermit', 'people:rememberers', 'people:bonewardens'], voices: { rememberers: 'Each tainted place has a seed and a guardian. Remove the seed and the place may heal. This is old work.', bonewardens: 'A warden stands at the heart of each taint. We were wardens once. Be gentle with it.' },
    raise: [['in-goo', (s) => s.corrupt && s.held > 0, { corrupt: true, held: 1 }]] },

  // -- items, gathering, brewing ------------------------------------------------------------------------
  { id: 'gather', topic: 'gear', say: 'Berries, herbs and mushrooms grow wild, and a picked spot grows back in about three days. Check the same places on your rounds.', by: ['herbalist', 'farmer', 'woodcutter', 'shepherd', 'leafkin'], lk: 'Pick-pick! Back in three-sleep. Momo grow again.',
    raise: [['empty-pack', (s) => s.townReached && s.minute >= 300 && Object.keys(s.items).length < 2, { items: {}, minute: 400 }]] },
  { id: 'brew', topic: 'gear', say: 'A camp kettle brews only what you have learned. Some recipes are yours to start with, some you find by experimenting, and the smell of the pot will hint at a close one, and some are taught.', by: ['alchemist', 'herbalist', 'healer'],
    raise: [['has-ingredients', (s) => Object.keys(s.items).length >= 3, { items: { a: 1, b: 1, c: 1 } }]] },
  { id: 'pack-size', topic: 'gear', say: 'Your pack holds eight kinds of thing. Do not hoard what you will not use.', by: ['adult'],
    raise: [['full-pack', (s) => Object.keys(s.items).length >= 7, { items: { a: 1, b: 1, c: 1, d: 1, e: 1, f: 1, g: 1 } }]] },

  // -- the flare gun -------------------------------------------------------------------------------------------
  { id: 'flare-craft', topic: 'signals', say: 'The alchemist will build you a flare gun for fifteen coin, from wreck brass, pine pitch and nitre crust.', by: ['alchemist', 'trapper', 'hunter', 'fisherman'],
    raise: [['no-gun', (s) => !s.flareGun && s.townReached && s.coins >= 15, { flareGun: false, coins: 20 }]] },
  { id: 'flare-refill', topic: 'signals', say: 'When the gun runs dry, firestone and pine pitch with ten coin at the alchemist\'s will fill it with ten more.', by: ['alchemist', 'trapper', 'hunter'],
    raise: [['has-gun', (s) => s.flareGun, { flareGun: true }]] },
  { id: 'flare-safe', topic: 'signals', say: 'The gun starts on safe. Arm it, and aim. If you pull the trigger on safe, a flare you aimed at flies home and you have the charge back.', by: ['trapper', 'hunter', 'alchemist', 'fisherman'],
    raise: [['has-gun', (s) => s.flareGun && s.minute >= 120, { flareGun: true, minute: 200 }]] },
  { id: 'flare-mark', topic: 'signals', say: 'A flare hangs where it lands and burns day and night. Leave one at a town or a good glade and you will always find your way back.', by: ['trapper', 'hunter', 'fisherman', 'leafkin', 'survivor'], lk: 'Fire-sky stay up-up. Leafkin see, find way home.',
    raise: [['has-gun', (s) => s.flareGun && s.roadM > 300, { flareGun: true, roadM: 500 }]] },

  // -- tongues -------------------------------------------------------------------------------------------------
  { id: 'tongue-gap', topic: 'tongues', say: 'The other peoples speak in tongues you cannot follow, and what you cannot follow comes out as glyph words. A phrasebook reveals words up to its tier, and a word you have heard five times is yours.', by: ['skald', 'healer', 'innkeeper', 'jarlsthane', 'hermit'], opens: ['standing'],
    raise: [['gap', (s) => s.gap.length > 0, { gap: ['windsworn'], met: ['windsworn'] }]] },
  { id: 'phrasebook-find', topic: 'tongues', say: 'Look in their huts for a worn phrasebook. The first pages are theirs to give, the better ones once they have warmed to you.', by: ['skald', 'hermit', 'healer'],
    raise: [['gap', (s) => s.gap.length > 0, { gap: ['mirefolk'], met: ['mirefolk'] }]] },
  { id: 'hermit-teaches', topic: 'tongues', say: 'The Rememberers have no phrasebook. I can teach you their words, slowly, by my fire.', by: ['hermit', 'people:rememberers'], voices: { rememberers: 'We have no book. The one in the snow keeps our words. Ask him.' },
    raise: [['gap-rememberers', (s) => s.gap.includes('rememberers') || s.met.includes('rememberers'), { gap: ['rememberers'], met: ['rememberers'] }]] },

  // -- the Leafkin ----------------------------------------------------------------------------------------------
  { id: 'leaf-shrink', tall: { anchor: 'leafkin', says: ['the Leafkin are no bigger than a leaf, and a hollow boulder swallows anyone who eats a toadstool whole.'] }, topic: 'leafkin', say: 'An ink cap halves your size and a parasol doubles it. Shrunk small, you can slip through the little hollow boulders where the Leafkin keep their glades.', by: ['herbalist', 'alchemist', 'skald', 'leafkin'], lk: 'Eat ink-shroom, small-small. Big-folk fit in hill-mouth! Umbrella-shroom, big again.', opens: ['leafkin'],
    raise: [['shrunk', (s) => s.shrunk, { shrunk: true }], ['met-leafkin', (s) => s.met.includes('leafkin') && s.glades === 0, { met: ['leafkin'], glades: 0 }]] },
  { id: 'leaf-mouths', tall: { anchor: 'boulder', says: ['a hollow boulder only opens at the full moon, and then only to the Leafkin.'] }, topic: 'leafkin', say: 'A boulder\'s mouth takes you only at half your size or less, and the smallest need a quarter. If you stick, eat another ink cap.', by: ['herbalist', 'skald', 'leafkin'], lk: 'Hill-mouth too small? Eat more ink-shroom. Small-small-small.',
    raise: [['shrunk', (s) => s.shrunk, { shrunk: true }]] },
  { id: 'leaf-gatherer', tall: { anchor: 'leafkin', says: ['a Leafkin gatherer walks home at dusk, and whoever follows one comes out somewhere that was not there before.'] }, topic: 'leafkin', say: 'Watch a Leafkin gatherer carrying its basket and follow it home. It will lead you to a glade. When you are there, mark the place, so you can find it again.', by: ['herbalist', 'hunter', 'woodcutter', 'leafkin'], lk: 'Follow gather-friend home! Home is glade. Mark-mark, find again.',
    raise: [['met-leafkin', (s) => s.met.includes('leafkin') && s.glades === 0, { met: ['leafkin'], glades: 0 }]] },
  { id: 'leaf-shiny', topic: 'leafkin', say: 'Leafkin love anything shiny and a mushroom is never refused. A gift they like counts twice with them.', by: ['herbalist', 'alchemist', 'woodcutter', 'leafkin'], lk: 'Shiny! Momo! Leafkin love-love. Give, give, friend.', opens: ['standing'],
    raise: [['met-leafkin', (s) => s.met.includes('leafkin'), { met: ['leafkin'] }]] },

  // -- standing -------------------------------------------------------------------------------------------------
  { id: 'trust-bands', topic: 'standing', say: 'A people either trusts you or does not. Hostile ones will not trade with you at all, cold ones charge a third more, and a trusted friend gets a little off.', by: ['innkeeper', 'jarlsthane', 'skald', 'blacksmith', 'alchemist'], opens: ['coin'],
    raise: [['cold', (s) => s.lowest < 45, { lowest: 35 }]] },
  { id: 'trust-witness', topic: 'standing', say: 'Only what is seen counts, and news walks no faster than a person. Do wrong where nobody sees and nobody knows; do wrong in front of the whole town and everyone will.', by: ['cls:guard', 'skald', 'innkeeper', 'thief'],
    raise: [['cold', (s) => s.lowest < 50, { lowest: 47 }]] },
  { id: 'trust-gifts', topic: 'standing', say: 'Each people has a gift they like. Flowers for the Bonewardens, a shiny for the Leafkin, berries for the Windsworn. A gift they like counts for twice as much.', by: ['skald', 'herbalist', 'hermit', 'people:bonewardens', 'people:windsworn'], voices: { bonewardens: 'Bring flowers. Bones are patient, and flowers are a kindness.', windsworn: 'A berry from the high slopes pleases us. We will remember who brought it.' },
    raise: [['met-people', (s) => s.met.length > 0, { met: ['windsworn'] }]] },
  { id: 'no-light', topic: 'standing', say: 'The Rememberers cannot abide light or fire, and the Bonewardens\' halls forbid fire. Leave your torch and your flare gun outside their doors.', by: ['hermit', 'skald', 'people:rememberers', 'people:bonewardens'], voices: { rememberers: 'Light is pain to us. Put out what you carry before you come close.', bonewardens: 'No fire in the halls of the dead. Put it out or be put out.' },
    raise: [['has-light', (s) => s.flareGun || s.met.includes('rememberers') || s.met.includes('bonewardens'), { flareGun: true }]] },

  // -- trainers --------------------------------------------------------------------------------------------------
  { id: 'trainer-menu', topic: 'trainers', say: 'Trainers walk the roads. Step up and they offer a fight, a chat, a tip or a trade. Their creatures cannot be tamed, so you fight them for the win alone.', by: ['hunter', 'innkeeper', 'cls:guard', 'woodcutter'],
    raise: [['on-road', (s) => s.held > 0 && s.roadM < 60 && s.townReached, { held: 1, roadM: 20 }]] },
  { id: 'trainer-stance', topic: 'trainers', say: 'Beat a trainer nobly and word goes round and they trust you more. Beat one ruthlessly and you will pay for it in every town. Bigger parties walk the more dangerous roads.', by: ['cls:guard', 'hunter', 'innkeeper'],
    raise: [['on-road', (s) => s.held > 0 && s.roadM < 60 && s.danger > 0.2, { held: 1, roadM: 20, danger: 0.3 }]] },

  // -- coin ---------------------------------------------------------------------------------------------------------
  { id: 'coin-basics', topic: 'coin', say: 'A bed at the inn is eight coin and a meal three. A potion runs about twelve. Keep a few coins by for emergencies.', by: ['innkeeper', 'blacksmith', 'farmer', 'alchemist'],
    raise: [['poor', (s) => s.townReached && s.coins > 0 && s.coins < 15, { coins: 5 }]] },
  { id: 'coin-sell', topic: 'coin', say: 'A shop sells dear and buys cheap, and both ease as it learns to trust you. Sell what you do not need to someone who has warmed to you.', by: ['innkeeper', 'blacksmith', 'alchemist', 'thief', 'miner'], opens: ['standing'],
    raise: [['poor-with-items', (s) => s.townReached && s.coins < 10 && Object.keys(s.items).length > 0, { coins: 3, items: { fish: 1 } }]] },

  // -- rest and healing --------------------------------------------------------------------------------------
  { id: 'inn-rest', topic: 'rest', say: 'An inn bed mends every creature you carry for eight coin, and a meal is three. The innkeeper keeps your letters, too. Ask for the Mail.', by: ['innkeeper', 'healer', 'adult'],
    raise: [['hurt-in-town', (s) => s.hurt > 0 && s.townReached && s.coins >= 8, { hurt: 2, held: 2, coins: 10 }]] },
  { id: 'healer-help', topic: 'rest', say: 'The healer can mend your creatures too. Bring them back in one piece, and she will not turn you away.', by: ['healer', 'herbalist', 'innkeeper'],
    raise: [['spent', (s) => s.spent > 0 && s.townReached, { spent: 1, hurt: 1 }]] },

  // -- wrecks ----------------------------------------------------------------------------------------------------
  { id: 'wreck-salvage', topic: 'wrecks', say: 'There is salvage on the wrecks: rope, food, lamp oil and coin, and now and then an egg or a sealed Pocket. Pull the pieces free with your hands.', by: ['survivor', 'fisherman', 'innkeeper', 'woodcutter'],
    raise: [['unpicked', (s) => !s.salvaged, { salvaged: false }]] },
]

/** Every entry in full: `lk` (the Leafkin's pidgin), `repeat` and `tall` null, `voices` and `opens` empty, unless given. An entry with no `tall` is fact: told true at any standing. One with `tall: { anchor, says }` is hearsay-eligible: a dishonest human may pass on a `says` variant instead, always framed as hearsay and still about `anchor`. */
export const TIPS = ENTRIES.map((t) => ({ lk: null, repeat: null, tall: null, voices: {}, opens: [], ...t }))

const FRAMES = ['They say ', 'I heard ', 'The story goes ', 'Folk say ']
export const HEARSAY_FRAME = /^(They say|I heard|The story goes|Folk say) /
const strHash = (s) => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261)

/** A town human as tips.js knows them: `tells(tip)` is whether this person passes on the hearsay version of a hearsay-eligible tip, steady per (person, tip) and likelier the less honest they are. */
export const humanWho = (mind, seed) => ({ kind: 'human', body: mind.body, cls: mind.cls, tells: (tip) => mulberry32(hash32(seed, strHash(mind.id), strHash(tip.id)))() < 1 - mind.traits.honesty })

// What a quiet, settled state looks like: nothing in it fires a tip.
export const BASE_STATE = {
  minute: 0, hour: 12, night: false, coins: 0, items: {}, held: 0, slots: 2, free: 0, hurt: 0, spent: 0, topLevel: 0, walking: 0, waiting: [], minRespect: 100, egg: false,
  shrunk: false, danger: 0, gate: 0, roadM: 1e9, corrupt: false, caveM: 1e9, mazeM: 1e9, flareGun: false,
  townReached: true, sinceOpened: null, salvaged: true, gap: [], met: [], glades: 0, lowest: 50,
}

/** `override` laid over the quiet state, with `night` derived from the hour. */
export const stateOf = (override = {}) => {
  const s = { ...BASE_STATE, ...override }
  s.night = s.hour >= 21 || s.hour < 5
  return s
}

export const TIP_GAP = { any: 150, repeat: 600 }

/** Whether `who` (`{ kind: 'human', body, cls }`, `{ kind: 'leafkin' }`, `{ kind: 'survivor' }`, `{ kind: 'hermit' }` or `{ kind: 'people', people }`) would plausibly know `tip`. */
export function knows(tip, who) {
  switch (who.kind) {
    case 'survivor': return tip.by.includes('survivor')
    case 'hermit': return tip.by.includes('hermit')
    case 'people': return tip.by.includes(`people:${who.people}`)
    case 'leafkin': return tip.by.includes('leafkin') && tip.lk !== null
    case 'human': return tip.by.includes(who.body) || tip.by.includes(`cls:${who.cls}`) || (tip.by.includes('adult') && who.cls !== 'child')
    default: throw new Error(`tips: no speaker kind ${who.kind}`)
  }
}

/** What `who` says of `tip`, in their voice: the truth, or for a hearsay-eligible tip told by one who `tells` it, a framed tall version. */
export function saying(tip, who) {
  if (who.kind === 'leafkin') return tip.lk
  if (who.kind === 'people') return tip.voices[who.people]
  if (tip.tall !== null && who.tells !== undefined && who.tells(tip)) {
    const h = strHash(tip.id)
    return `${FRAMES[h % FRAMES.length]}${tip.tall.says[h % tip.tall.says.length]}`
  }
  return tip.say
}

/** The tips of `topic` that `who` knows, in catalogue order. */
export const tipsOf = (topic, who) => TIPS.filter((t) => t.topic === topic && knows(t, who))

/**
 * What she has been told and when, over her `known` set (the save keeps it): `told:<tip>` once a tip is said, `tip:<topic>` once she may ask about a topic. `at` holds when a tip was last said, `last` when any was.
 */
export class TipBook {
  constructor(known) {
    this.known = known
    this.at = {}
    this.last = -1e9
  }

  told(tip) {
    return this.known.has(`told:${tip.id}`)
  }

  /** She now knows to ask about every topic her state shows her. */
  sync(state) {
    for (const [t, topic] of Object.entries(TIP_TOPICS)) if (topic.aware(state)) this.known.add(`tip:${t}`)
  }

  /** `tip` was said at `minute`: remembered, and the topics it opens (and its own) are hers to ask about. */
  record(tip, minute) {
    this.known.add(`told:${tip.id}`)
    this.known.add(`tip:${tip.topic}`)
    for (const t of tip.opens) this.known.add(`tip:${t}`)
    this.at[tip.id] = minute
  }

  _due(tip, minute) {
    if (!this.told(tip)) return true
    return tip.repeat !== null && minute - this.at[tip.id] >= tip.repeat
  }

  /** The tip `who` raises unasked at `minute` in `state`, or null: one that fits, not said before (or due again), after the quiet since the last. Records it. `tier` is the tongue she holds of a people speaking, null for none. */
  raise(who, state, minute, tier = 'native', tips = TIPS) {
    this.sync(state)
    if (minute - this.last < TIP_GAP.any) return null
    if (who.kind === 'people' && tier === null) return null
    const tip = tips.find((t) => knows(t, who) && this._due(t, minute) && t.raise.some((r) => r[1](state)))
    if (tip === undefined) return null
    this.record(tip, minute)
    this.last = minute
    return tip
  }

  /** The tip to tell when she asks: one she was never told, else the one told longest ago. */
  nextAsked(tips) {
    const fresh = tips.find((t) => !this.told(t))
    if (fresh !== undefined) return fresh
    const when = (t) => (t.id in this.at ? this.at[t.id] : -Infinity)
    return tips.reduce((a, t) => (when(t) < when(a) ? t : a))
  }

  save() {
    return { at: { ...this.at }, last: this.last }
  }

  restore(doc) {
    this.at = { ...doc.at }
    this.last = doc.last
  }
}
