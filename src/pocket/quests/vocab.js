// The side-quest vocabulary (design/pocket/quests/blocks.md, engine.md): hooks, truths, leads, complications, twists, endings and rewards as data. compose.js stitches them; nothing here runs.
//
// Templates are strings with {name} holes, filled by compose.js `fill` (an unfilled hole throws). A template list is chosen from by the quest's seeded rolls.
// Every `moment` tag is one of the recorded human moments in public/sounds/voice/moments.json, so the talk engine's LinePicker can voice a line without a lookup failing.

export const MOMENTS = new Set(['missing.plea', 'missing.worry', 'missing.sympathy', 'missing.found', 'missing.reunion', 'witness.lead', 'answer.sure', 'answer.hedge', 'answer.unknown', 'answer.boast', 'tell.believe', 'give.thanks', 'errand.ask', 'errand.true', 'needs.yes', 'worry.beast', 'worry.leafkin', 'worry.general', 'gossip.lead', 'fear.uneasy', 'talk.self', 'tell.caught', 'missing.late', 'answer.nervous'])

/** Who gives a quest and how they sound. */
export const GIVERS = {
  parent: { mood: 'distress', moment: 'missing.plea' },
  spouse: { mood: 'distress', moment: 'missing.plea' },
  sibling: { mood: 'distress', moment: 'missing.plea' },
  colleague: { mood: 'neutral', moment: 'needs.yes' },
  neighbour: { mood: 'neutral', moment: 'witness.lead' },
}

/** Why the giver asks. A motive colours the plea, and decides what an asker who lies is hiding. */
export const MOTIVES = {
  love: { plea: ['I just want {him} home.', "I can't sleep for it."], hides: 'nothing', confess: 'I was frightened, so I said what I thought you wanted to hear.' },
  guilt: { plea: ['It was my fault. We argued.', 'I said things I cannot take back.'], hides: 'the quarrel', confess: 'We quarrelled, the night before. I did not want you to think it was me.' },
  need: { plea: ["The shop can't run without {him}.", 'We have debts, and {he} knew the way of it.'], hides: 'the debt', confess: 'There is money owed, and {he} had gone to fetch it.' },
  duty: { plea: ["It is my charge. I'll not shirk it.", 'Someone has to go, and I cannot leave the post.'], hides: 'the post', confess: 'I could not leave my post, so I sent {him} in my place.' },
  fear: { plea: ["I'm afraid of what's out there.", "Please. I don't want to know, and I have to."], hides: 'a threat', confess: 'Someone threatened {him}. I told nobody.' },
  greed: { plea: ['There is a reward in it for you, a fair one.', 'What {he} carried is worth a great deal.'], hides: 'the cargo', confess: '{he} carried something valuable. I did not say so.' },
}

/** Hook plea templates by hook: what the giver says when you first hear of it. The Quests tab line is `title`. */
export const HOOKS = {
  'gone-child': {
    weight: 4, giver: 'parent', roles: ['farmer', 'fisher', 'inn', 'hunter', 'smith', 'trader', 'healer'], subject: 'child', truths: ['cave-lost', 'cave-explorer', 'cave-unlit', 'leafkin-glade', 'egg-thief', 'ran-away', 'captive', 'dragon-seeker', 'seep-changed', 'swept-away'],
    title: '{town}: {subject} is missing',
    plea: ['Please, my {kin} {subject} is missing! Have you seen {him}?', '{subject} went out yesterday and did not come home. Have you seen my {kin}?'],
  },
  'gone-adult': {
    weight: 3, giver: 'spouse', roles: ['farmer', 'fisher', 'inn', 'smith', 'trader', 'healer', 'skald'], subject: 'adult', truths: ['cave-lost', 'cave-unlit', 'leafkin-glade', 'ran-away', 'captive', 'seep-changed', 'swept-away'],
    title: '{town}: {giver} cannot say what became of {subject}',
    plea: ['My {kin} {subject} is gone, and nobody will tell me a straight story of it.', '{subject} left and never came back. Everyone says something different.'],
  },
  'gone-expedition': {
    weight: 2, giver: 'colleague', roles: ['alchemist', 'trader', 'inn', 'healer', 'smith'], subject: 'adult', truths: ['cave-lost', 'cave-unlit', 'cave-explorer', 'seep-changed'],
    title: '{town}: {subject} did not come back from the caves',
    plea: ['{subject} went down into the caves and did not come back. I would be at peace knowing, one way or the other.', 'My {kin} {subject} took a rope and a lantern into the caves. That was days ago.'],
  },
  suspected: {
    weight: 2, giver: 'neighbour', roles: ['elder', 'inn', 'farmer', 'smith'], subject: 'adult', truths: ['cave-lost', 'ran-away', 'captive', 'swept-away', 'leafkin-glade'],
    title: '{town}: they think you know where {subject} went',
    plea: ['{subject} vanished the day you came. People talk. Find {him}, and they will stop.', 'I do not say you did it. But {subject} is gone and you are new. Find {him}.'],
  },
  'wants-thing': {
    weight: 4, giver: 'colleague', roles: ['alchemist', 'healer', 'inn', 'smith', 'trader', 'farmer'], subject: null, truths: ['ingredient', 'dragon-egg', 'pet-wish', 'fae-proof'],
    title: '{town}: {giver} wants {thing}',
    plea: ['I need {thing}. I would not ask a stranger, but there is no one else.', 'Could you fetch {thing}? I will see you are paid.'],
  },
  'no-story': {
    weight: 3, giver: 'neighbour', roles: ['enchanter', 'inn', 'trader', 'smith', 'elder'], subject: null, truths: ['owner-alive', 'owner-dead', 'bait', 'sacred'],
    title: '{town}: {giver} has {thing} nobody can explain',
    plea: ['This turned up, and I cannot make head nor tail of it. Whose is it?', 'Look at this. It has a story, and I do not know it.'],
  },
  'creature-wrong': {
    weight: 3, giver: 'neighbour', roles: ['handler', 'farmer', 'hunter', 'healer', 'elder'], subject: null, truths: ['egg-taken', 'fleeing-seep', 'driven-by-tamer', 'sick-herd', 'guarding-new'],
    title: '{town}: something is wrong with the {creature}',
    plea: ['The {creature} are not right. Listen to them.', 'Something has the {creature} on edge. I do not like it.'],
  },
  'two-sides': {
    weight: 2, giver: 'neighbour', roles: ['elder', 'inn', 'trader', 'handler'], subject: null, truths: ['grievance', 'misunderstanding', 'third-party'],
    title: '{town}: {giver} and {other} will not share a room',
    plea: ['{other} and I are not speaking, and the whole town feels it.', 'There is a quarrel between {other} and me, and I could not tell you how it started.'],
  },
  'news-coming': {
    weight: 2, giver: 'neighbour', roles: ['inn', 'trader', 'elder', 'farmer', 'skald'], subject: null, truths: ['letter-kind', 'letter-harm', 'warning'],
    title: '{town}: word to carry to {place}',
    plea: ['Would you carry word to {place}? It matters more than I like to say.', 'A traveller is going that way, I hope. Take this to {place} for me.'],
  },
}

/**
 * A truth is what really happened. `target`/`decoy` pick places from the world facts (`type`, optional `kind`/`biome`, max metres from the town), `verb` is the act at the target (blocks.md, Verbs), `resolutions` its ways out (at most one a fight), and `ends` the endings those resolutions go to. `crosses` makes the target part of a people's ground, which brings a first meeting and a language gate. `story` is what the found person or thing says; `places` lets the lead lines name the right kind of place.
 */
export const TRUTHS = {
  'cave-lost': {
    weight: 3, target: { type: 'cave', max: 2500 }, decoy: { type: 'cave' }, verb: 'rescue', followsFound: 'Down a side passage, {subject} is huddled against the rock, {his} light long gone.',
    resolutions: [{ id: 'lead-out', label: 'Lead {him} out by the way you came', ending: 'home' }, { id: 'carry-out', label: 'Carry {him} out; {he} cannot walk', ending: 'home-hurt' }, { id: 'drive-off', label: 'Drive off what hunted {him}', fight: true, ending: 'home' }],
    story: ['I took a wrong turn and the light went. I did not dare move.', 'I heard things in the dark, and I kept very still.'], ends: ['home', 'home-hurt'],
  },
  'cave-explorer': {
    weight: 2, target: { type: 'cave', max: 2500 }, decoy: { type: 'cave' }, verb: 'escort', followsFound: '{subject} is sitting by a small fire in the mouth of {place}, quite unconcerned.', alive: true,
    resolutions: [{ id: 'talk-round', label: 'Talk {him} round', ending: 'home' }, { id: 'wait-out', label: 'Wait until {he} has seen enough', ending: 'home-late' }, { id: 'drag', label: 'Haul {him} home against {his} will', ending: 'unwilling-home' }],
    story: ['I wanted to see how far it went. It goes a very long way.', 'I was not lost. Nobody asked me to come back.'], ends: ['home', 'home-late', 'unwilling-home'],
  },
  'cave-unlit': {
    weight: 3, target: { type: 'cave', max: 2500 }, decoy: { type: 'cave' }, verb: 'delve', crossesPeople: 'rememberers', requires: [{ kind: 'people', people: 'rememberers' }], followsFound: 'Far down, in a chamber with no light of its own, {subject} stands among tall black shapes and does not seem afraid.',
    resolutions: [{ id: 'bring-back', label: 'Ask {him} to come home, in the dark and without a light', ending: 'changed-home' }, { id: 'leave-be', label: 'Hear {him} out and leave {him} where {he} chose to be', ending: 'out-of-reach' }, { id: 'broker', label: 'Carry what each side will not say to the other', ending: 'forgotten' }],
    story: ['Creatures took me. They had no faces. They were not unkind.', 'I do not remember the road. I remember the quiet, and that I was not alone.'], ends: ['changed-home', 'out-of-reach', 'forgotten'],
  },
  'leafkin-glade': {
    weight: 2, target: { type: 'site', kind: 'glade', max: 3500 }, decoy: { type: 'cave' }, verb: 'broker', crossesPeople: 'leafkin', requires: [{ kind: 'people', people: 'leafkin' }], followsFound: 'In a glade you could walk past a hundred times, {subject} sits among small green people, trading shells for songs.', alive: true,
    resolutions: [{ id: 'ask-leave', label: 'Ask the glade to let {him} go, and pay what it asks', ending: 'home' }, { id: 'sit-with', label: 'Stay the night and let {him} choose', ending: 'home-late' }, { id: 'snatch', label: 'Take {him} while the glade sleeps', fight: true, ending: 'unwilling-home' }],
    story: ['The Fae -- they call themselves something else -- were kind. I was not taken. I went.', 'They sing, and I could not leave until I had the end of the song.'], ends: ['home', 'home-late', 'unwilling-home'],
  },
  'egg-thief': {
    weight: 2, target: { type: 'site', kind: 'nest', max: 3000 }, decoy: { type: 'cave' }, verb: 'egg', followsFound: 'At the nest, only a cracked shell and a basket. {subject} took an egg, and the parents are circling.', alive: true,
    resolutions: [{ id: 'return-unseen', label: 'Return the egg to the nest unseen', ending: 'home-quiet' }, { id: 'return-seen', label: 'Return it in sight of the parents and the village', ending: 'home' }, { id: 'keep-egg', label: 'Keep the egg', ending: 'betray-egg' }],
    story: ['I only wanted to see it. It was warm. I could not put it back.', 'I hid it under my bed. I did not know they would follow.'], ends: ['home-quiet', 'home', 'betray-egg'],
  },
  'ran-away': {
    weight: 3, target: { type: 'settlement', people: 'humans', max: 6000 }, decoy: { type: 'settlement', people: 'humans' }, verb: 'ask', followsFound: '{subject} is staying with kin in {place}, and has made up {his} mind.', alive: true,
    resolutions: [{ id: 'carry-word', label: 'Carry word between them, and nothing more', ending: 'reconciled' }, { id: 'let-be', label: 'Tell {giver} where {he} is and no more', ending: 'out-of-reach' }, { id: 'bring', label: 'Bring {him} back with the truth', ending: 'home' }],
    story: ['I left on purpose. Nobody listened.', 'I asked to go for a long time, and I was told no.'], ends: ['reconciled', 'out-of-reach', 'home'],
  },
  captive: {
    weight: 2, target: { type: 'site', kind: 'camp', max: 3500 }, decoy: { type: 'site', kind: 'ruin' }, verb: 'rescue', followsFound: '{subject} is tied in a camp watched by {captor}, who has been feeding {him} and telling nobody.',
    resolutions: [{ id: 'sneak-out', label: 'Slip {him} out at night', ending: 'home' }, { id: 'bargain', label: 'Bargain {him} out', ending: 'home-debt' }, { id: 'fight-captor', label: 'Fight {captor} for it', fight: true, ending: 'home' }],
    story: ['They said they would let me go when the trade was done.', 'I did not see their faces until the last day.'], ends: ['home', 'home-debt'],
  },
  'dragon-seeker': {
    weight: 1, target: { type: 'site', kind: 'roost', max: 5000 }, decoy: { type: 'site', kind: 'spire' }, verb: 'rescue', followsFound: 'On a ledge below the roost, {subject} clings to the rock. The mother is above, and she has seen you both.', itemGate: 'flare-gun',
    resolutions: [{ id: 'flare', label: 'Fire a flare over her head and get {him} down in the confusion', needs: { item: 'flare-gun' }, ending: 'home' }, { id: 'wait-her-out', label: 'Wait for her to leave the nest, if she does', ending: 'home-late' }, { id: 'face-her', label: 'Face the mother', fight: true, ending: 'home-hurt' }],
    story: ['I wanted to see a dragon. I saw one.', 'I climbed because everyone said it could not be done.'], ends: ['home', 'home-late', 'home-hurt'],
  },
  'seep-changed': {
    weight: 2, target: { type: 'site', kind: 'seep', max: 3500 }, decoy: { type: 'cave' }, verb: 'delve', followsFound: 'At the weeping seep, {subject} stands very still. {his} eyes are the wrong colour, and {he} looks at you as at a stranger.',
    resolutions: [{ id: 'lead-away', label: 'Walk {him} out of the seep, one step at a time', ending: 'changed-home' }, { id: 'mend', label: 'Seal the seep and see what is left of {him}', ending: 'forgotten' }, { id: 'leave', label: 'Leave {him}, and tell {giver} something kind', ending: 'out-of-reach' }],
    story: ['I do not remember the road here. It is bright, and quiet.', 'Who are you? I was waiting for someone. I forget who.'], ends: ['changed-home', 'forgotten', 'out-of-reach'],
  },
  'swept-away': {
    weight: 2, target: { type: 'site', kind: 'pool', max: 3000 }, decoy: { type: 'site', kind: 'ford' }, verb: 'rescue', followsFound: 'Downstream, {subject} is caught on a snag in the pool below the fall, cold and half drowned.',
    resolutions: [{ id: 'pull-out', label: 'Haul {him} out and warm {him}', ending: 'home-hurt' }, { id: 'rope', label: 'Rope {him} across and walk {him} home', ending: 'home' }, { id: 'creature-swim', label: 'Send a creature in after {him}', fight: false, ending: 'home' }],
    story: ['The ford took me. I held onto a branch all night.', 'I thought I would not see anyone again.'], ends: ['home-hurt', 'home'],
  },
  ingredient: {
    weight: 3, thing: ['a pale root that only grows underground', 'a glowcap gill from the deep caves', 'a rimecap, the frosted kind', 'cave moss for a sick patient'], items: ['pale-root', 'glowcap-gill', 'rimecap', 'cave-moss'], target: { type: 'cave', max: 3500 }, decoy: { type: 'cave' }, verb: 'delve', returns: true, followsFound: 'Past the first chamber the rock is sweating, and {thing} grows thick on the walls.',
    resolutions: [{ id: 'pick', label: 'Take what is needed and leave the rest', ending: 'delivered' }, { id: 'strip', label: 'Strip the walls and sell the surplus', ending: 'delivered-greed' }, { id: 'drive-off', label: 'Drive off the thing that nests in the chamber', fight: true, ending: 'delivered' }],
    story: ['Cold, damp, and deep. They say it only grows where the light never reaches.'], ends: ['delivered', 'delivered-greed'],
  },
  'dragon-egg': {
    weight: 1, thing: ['a dragon egg'], target: { type: 'site', kind: 'roost', max: 5500 }, decoy: { type: 'site', kind: 'spire' }, verb: 'egg', returns: true, followsFound: 'The roost is a ring of bare rock over the cloud, and in the middle sits the egg. The mother is on the wing, and not for long.', itemGate: 'flare-gun',
    resolutions: [{ id: 'flare', label: 'Shock the mother with a flare and take the egg', needs: { item: 'flare-gun' }, ending: 'hero' }, { id: 'sleep-fish', label: 'Feed her a sleeping fish and creep past', needs: { item: 'sleep-powder' }, ending: 'hero' }, { id: 'wait', label: 'Wait for the mother to hunt and be quick', ending: 'hero' }, { id: 'keep', label: 'Take the egg and keep it', ending: 'betray-egg' }],
    story: ['Everyone knows where the roosts are. You only have to look up.'], ends: ['hero', 'betray-egg'],
  },
  'pet-wish': {
    weight: 2, thing: ['a pet deer', 'a pet fox', 'a pet frog', 'a pet rabbit'], target: { type: 'site', kind: 'orchard', max: 3000 }, decoy: { type: 'site', kind: 'ford' }, verb: 'lure', returns: true, followsFound: 'In the wild orchard a wary animal watches you from the trees. It wants what is in your hand.',
    resolutions: [{ id: 'lead-with-bait', label: 'Lead it home with something it likes', ending: 'delivered' }, { id: 'tame-it', label: 'Tame it into your Pocket and set it free in the yard', needs: { slot: 1 }, ending: 'delivered' }, { id: 'give-up', label: 'Tell them it cannot be done', ending: 'refused' }],
    story: ['Deer and rabbits will follow a carrot. Foxes, an egg. Frogs, a butterfly. Or so I have heard.'], ends: ['delivered', 'refused'],
  },
  'fae-proof': {
    weight: 1, thing: ['proof the Fae are real'], target: { type: 'site', kind: 'glade', max: 3500 }, decoy: { type: 'cave' }, verb: 'show', returns: true, crossesPeople: 'leafkin', requires: [{ kind: 'people', people: 'leafkin' }], followsFound: 'At the edge of the glade, a doorway the size of a hatbox. A charm hangs just inside, and small eyes are watching you.',
    resolutions: [{ id: 'trade-charm', label: 'Trade for a charm fairly', ending: 'delivered' }, { id: 'take-charm', label: 'Take the charm when nobody is looking', ending: 'betray-theft' }, { id: 'bring-them', label: 'Come back and bring {giver} to meet them', ending: 'delivered' }],
    story: ['If you can bring a charm, the doubters will have to eat their words.'], ends: ['delivered', 'betray-theft'],
  },
  'owner-alive': {
    weight: 2, thing: ['a sealed Pocket', 'a key with no door', 'a sea-chest letter'], target: { type: 'settlement', people: 'humans', max: 7000 }, decoy: { type: 'settlement', people: 'humans' }, verb: 'ask', followsFound: 'The owner is alive, and has been looking for it for a long while.',
    resolutions: [{ id: 'return', label: 'Return it with an honest account of where it was', ending: 'delivered' }, { id: 'return-quietly', label: 'Return it and keep the rest to yourself', ending: 'delivered' }, { id: 'keep', label: 'Keep it', ending: 'betray-theft' }],
    story: ['I thought it lost for good.'], ends: ['delivered', 'betray-theft'],
  },
  'owner-dead': {
    weight: 2, thing: ['a sealed Pocket', 'a key with no door', 'a relic nobody can read'], target: { type: 'site', kind: 'wreck', max: 5000 }, decoy: { type: 'site', kind: 'ruin' }, verb: 'find', followsFound: 'The owner never made it. Someone else has been looking for the same thing, and arrived first.',
    resolutions: [{ id: 'bury', label: 'Lay it with the owner and say nothing', ending: 'quiet' }, { id: 'bring-kin', label: 'Bring it to the kin', ending: 'delivered' }, { id: 'claim', label: 'Fight the claimant for it', fight: true, ending: 'delivered-greed' }],
    story: ['The dead keep nothing. Someone has to decide whose it is now.'], ends: ['quiet', 'delivered', 'delivered-greed'],
  },
  bait: {
    weight: 1, thing: ['a Pocket with no seal', 'a very shiny key'], target: { type: 'site', kind: 'camp', max: 4000 }, decoy: { type: 'site', kind: 'ruin' }, verb: 'find', followsFound: 'It was left where you would find it. The camp around it is waiting.',
    resolutions: [{ id: 'spring-it', label: 'Spring the trap with a creature, not yourself', ending: 'quiet' }, { id: 'turn-it', label: 'Turn it on whoever set it', fight: true, ending: 'delivered' }, { id: 'warn', label: 'Walk away and warn the town', ending: 'quiet' }],
    story: ['Nothing worth having is left lying on a road.'], ends: ['quiet', 'delivered'],
  },
  sacred: {
    weight: 1, thing: ['a feather of bone', 'a ring of woven cord'], target: { type: 'settlement', max: 7000 }, decoy: { type: 'settlement' }, verb: 'show', crossesPeople: 'any', followsFound: 'To them it is holy, and you are seen carrying it.',
    resolutions: [{ id: 'give-back', label: 'Give it back with the right words', ending: 'delivered' }, { id: 'leave-at-gate', label: 'Leave it at their gate and go', ending: 'quiet' }, { id: 'keep', label: 'Keep it', ending: 'betray-theft' }],
    story: ['It is not ours, and it was never going to be.'], ends: ['delivered', 'quiet', 'betray-theft'],
  },
  'egg-taken': {
    weight: 2, creature: ['gulls', 'marsh birds', 'goats', 'dogs'], target: { type: 'site', kind: 'nest', max: 3000 }, decoy: { type: 'site', kind: 'camp' }, verb: 'egg', returns: true, followsFound: 'At the nest, the parents cry and circle. Its egg is gone, and someone has been here.',
    resolutions: [{ id: 'trace-thief', label: 'Find who took it and ask for it back', ending: 'delivered' }, { id: 'find-egg', label: 'Find the egg where it was moved', ending: 'delivered' }, { id: 'drive-parents', label: 'Drive the parents off the road', fight: true, ending: 'refused' }],
    story: ['They only keen like that for one thing.'], ends: ['delivered', 'refused'],
  },
  'fleeing-seep': {
    weight: 2, creature: ['deer', 'goats', 'cattle'], target: { type: 'site', kind: 'seep', max: 3500 }, decoy: { type: 'cave' }, verb: 'delve', returns: true, followsFound: 'The seep is spreading. The herd came from there, and the ground still glistens.',
    resolutions: [{ id: 'clear-it', label: 'Clear the seed that is feeding the seep', fight: true, ending: 'delivered' }, { id: 'lead-herd', label: 'Lead the herd round to new grass', ending: 'delivered' }, { id: 'warn-town', label: 'Warn the town and leave the seep to the Vault', ending: 'quiet' }],
    story: ['The herd would not go near the north slope this week.'], ends: ['delivered', 'quiet'],
  },
  'driven-by-tamer': {
    weight: 2, creature: ['wolves', 'boars', 'strider herds'], target: { type: 'site', kind: 'camp', max: 3500 }, decoy: { type: 'site', kind: 'ruin' }, verb: 'broker', returns: true, followsFound: 'A tamer has been driving them down the road toward the town, for reasons of their own.',
    resolutions: [{ id: 'bargain', label: 'Buy the tamer off', ending: 'delivered' }, { id: 'shame', label: 'Show the tamer what it costs the town', ending: 'delivered' }, { id: 'fight-tamer', label: 'Fight the tamer', fight: true, ending: 'delivered' }],
    story: ['It is not the beasts. It is whoever is behind them.'], ends: ['delivered'],
  },
  'sick-herd': {
    weight: 2, creature: ['sheep', 'goats', 'chickens'], target: { type: 'cave', max: 3000 }, decoy: { type: 'cave' }, verb: 'delve', returns: true, followsFound: 'Something in the water of this cave is the cure, or the cause. The spring runs out of the rock here.',
    resolutions: [{ id: 'take-sample', label: 'Take a sample for the healer', ending: 'delivered' }, { id: 'purify', label: 'Purify the spring', ending: 'delivered' }, { id: 'fight-guardian', label: 'Beat the thing living in the spring', fight: true, ending: 'delivered' }],
    story: ['They drink and sicken. The healer says it is in the water.'], ends: ['delivered'],
  },
  'guarding-new': {
    weight: 1, creature: ['hawks', 'hounds', 'cats'], target: { type: 'site', kind: 'ruin', max: 3500 }, decoy: { type: 'cave' }, verb: 'find', returns: true, followsFound: 'In the ruin, the creatures stand guard over something newly uncovered: a Builder relic, half out of the soil.',
    resolutions: [{ id: 'leave-it', label: 'Leave it, and tell the town to keep away', ending: 'quiet' }, { id: 'dig', label: 'Dig it out with their blessing', ending: 'delivered' }, { id: 'tame-guard', label: 'Tame the guardian', needs: { slot: 1 }, ending: 'delivered' }],
    story: ['They keep going back to the same spot.'], ends: ['quiet', 'delivered'],
  },
  grievance: {
    weight: 2, other: 'rival', target: { type: 'settlement', people: 'humans', max: 7000 }, decoy: { type: 'settlement', people: 'humans' }, verb: 'broker', returns: true, followsFound: 'The grievance is real: a boundary stone moved, a debt unpaid, a promise not kept.',
    resolutions: [{ id: 'mend', label: 'Carry what each will not say, and make them say it', ending: 'reconciled' }, { id: 'side-with', label: 'Side with one of them', ending: 'half' }, { id: 'tell-truth', label: 'Tell the whole town what happened', ending: 'reconciled' }],
    story: ['It is simple. It has been simple for years. Neither of us will say so.'], ends: ['reconciled', 'half'],
  },
  misunderstanding: {
    weight: 2, other: 'rival', target: { type: 'settlement', people: 'humans', max: 7000 }, decoy: { type: 'settlement', people: 'humans' }, verb: 'broker', returns: true, followsFound: 'A single misheard sentence, carried from town to town, grew into all of this.',
    resolutions: [{ id: 'fix-fact', label: 'Bring the one fact that undoes it', ending: 'reconciled' }, { id: 'let-lie', label: 'Say nothing and let it run', ending: 'half' }, { id: 'make-worse', label: 'Tell each side what the other said', ending: 'refused' }],
    story: ['If someone had only told me what was actually said.'], ends: ['reconciled', 'half', 'refused'],
  },
  'third-party': {
    weight: 1, other: 'rival', target: { type: 'settlement', people: 'humans', max: 7000 }, decoy: { type: 'settlement', people: 'humans' }, verb: 'broker', returns: true, followsFound: 'A third hand is behind it, feeding each side what the other never said, and profiting from the quarrel.',
    resolutions: [{ id: 'expose', label: 'Expose the third party in front of both', ending: 'reconciled' }, { id: 'blackmail', label: 'Use what you know to buy the third party off', ending: 'half' }, { id: 'confront', label: 'Confront the third party', fight: true, ending: 'reconciled' }],
    story: ['Somebody wanted us at each other. I should have asked who.'], ends: ['reconciled', 'half'],
  },
  'letter-kind': {
    weight: 2, thing: ['a letter'], target: { type: 'settlement', people: 'humans', max: 7000 }, decoy: { type: 'settlement', people: 'humans' }, verb: 'carry', returns: true, followsFound: 'The one it is meant for reads it in front of you, and weeps, and thanks you.',
    resolutions: [{ id: 'deliver-true', label: 'Deliver it as written', ending: 'delivered' }, { id: 'deliver-late', label: 'Deliver it, and arrive second', ending: 'late' }, { id: 'withhold', label: 'Read it first and withhold it', ending: 'betray-word' }],
    story: ['It is only kindness. It is more than I could say aloud.'], ends: ['delivered', 'late', 'betray-word'],
  },
  'letter-harm': {
    weight: 1, thing: ['a letter'], target: { type: 'settlement', people: 'humans', max: 7000 }, decoy: { type: 'settlement', people: 'humans' }, verb: 'carry', returns: true, followsFound: 'The letter names a debt, and the one it names will not forgive it.',
    resolutions: [{ id: 'deliver-true', label: 'Deliver it as written', ending: 'delivered' }, { id: 'stop-word', label: 'Keep it from the one it would hurt', ending: 'half' }, { id: 'change-it', label: 'Soften it on the way', ending: 'delivered' }],
    story: ['I would rather it were said than left to rot.'], ends: ['delivered', 'half'],
  },
  warning: {
    weight: 1, thing: ['a warning'], target: { type: 'settlement', people: 'humans', max: 7000 }, decoy: { type: 'settlement', people: 'humans' }, verb: 'carry', returns: true, followsFound: 'They would have it a rumour. You have to convince them it is not.',
    resolutions: [{ id: 'persuade', label: 'Make them believe it', ending: 'delivered' }, { id: 'prove', label: 'Show them the proof first', ending: 'delivered' }, { id: 'give-up', label: 'Leave them to find out', ending: 'late' }],
    story: ['If it is false, no harm. If it is true, there is no time.'], ends: ['delivered', 'late'],
  },
}

/** What a lead holder says, by lead kind and by the family the quest speaks in: `person` (someone is missing), `thing` (something is wanted), `direct` (the place is the point). `{place}` is the place named, `{clue}` a thing left behind. */
export const CLAIMS = {
  person: {
    saw: ['I saw {subject} heading for {place}. Yesterday, or the day before.', 'I would swear {subject} took the road to {place}.'],
    found: ["I found {subject}'s {clue} near {place}.", "{subject}'s {clue} was lying by {place}, not a day old."],
    heard: ['They say {subject} was talking about {place} all week.', 'Someone said {subject} had been asking the way to {place}.'],
    chaff: ['The Fae took {him}. Everyone knows it.', 'Gone to look for a dragon, I expect. They all do.', 'Probably nothing. They always turn up.'],
    stale: ['{subject} was at {place} -- the day before yesterday, anyway.', 'It was {place} {he} meant to go to, last I heard.'],
    lie: ['No need to look anywhere else. {subject} is at {place}, I tell you.', '{place}. Certain of it. Do not trouble yourself further.'],
    belief: ['It has to be {place}. {he} always spoke of it.', 'I think {place}. I could be wrong, but I think {place}.'],
  },
  thing: {
    saw: ['They say {thing} turns up around {place}.', 'I have seen the like of {thing} near {place}.'],
    found: ['I came on traces of {thing} by {place}, and a {clue} someone dropped.', 'Near {place} there was a {clue} and signs of {thing}.'],
    heard: ['A trader mentioned {thing} and {place} in one breath.', 'Someone said {thing} was to be had near {place}.'],
    chaff: ['I would not know. Ask someone else.', 'If I had it I would not be standing here.'],
    stale: ['Last season it was {place}, but I would not swear to it now.', 'It used to be {place}, I think.'],
    lie: ['{place}. Certain of it. Do not go anywhere else.', 'Only {place}. Anyone who says otherwise is guessing.'],
    belief: ['My guess is {place}.', 'If it were me, I would try {place} first.'],
  },
  direct: {
    saw: ['Folk at {place} could tell you more.', 'It all comes back to {place}.'],
    found: ['A {clue} came through here from {place}. Start there.', 'Someone from {place} left a {clue} behind. Ask there.'],
    heard: ['I hear the answer is at {place}.', 'They talk of it at {place}.'],
    chaff: ['I stay out of it.', 'Not my business, and I like it that way.'],
    stale: ['It was {place} once, anyway.', 'Last I heard, {place}.'],
    lie: ['{place}, and nowhere else.', 'Go to {place}. Nowhere else will do.'],
    belief: ['{place}, I think.', 'I would start at {place}.'],
  },
}
export const CLUE_THINGS = ['scarf', 'boot', 'basket', 'knife', 'satchel', 'glove']

/** The twists a reveal may take (compose.js `TWISTS` carries the logic; these are the texts). */
export const TWIST_TEXT = {
  'unlit-story': ['{subject} says creatures with no faces took {him} down. {he} says it was not unkind. Ask the Unlit.', 'In the dark, {he} describes tall black shapes and a quiet that was not empty.'],
  'charm-left': ['A little charm lies where {subject} sat: moss and thread, and no human made it.'],
  'secret-oath': ['{giver} tells you something on a promise: do not tell {other}. You will find, later, why.'],
  'grateful-creature': ['A wild {wild} has followed you out. It means to stay close for a while.'],
  'map-scrap': ['A scrap of map is tucked in {his} coat, with a place marked that nobody in {town} has heard of.'],
}

/** Endings: `text` is what the giver says, `outcome` how it landed (blocks.md, How dark), `writes` the trust events it makes (trust.js ACTS). */
export const ENDINGS = {
  home: { outcome: 'happy', moment: 'missing.reunion', mood: 'warm', text: ['{subject}! Thank you. I will not forget this.', 'You brought {him} home. I have no words.'], writes: [{ act: 'rescue' }] },
  'home-hurt': { outcome: 'happy', moment: 'missing.reunion', mood: 'warm', text: ['{he} is hurt, but {he} is home. Thank you.'], writes: [{ act: 'rescue' }] },
  'home-late': { outcome: 'happy', moment: 'missing.found', mood: 'warm', text: ['Late, but home. I was starting to think the worst. Thank you.'], writes: [{ act: 'help' }] },
  'home-quiet': { outcome: 'happy', moment: 'missing.found', mood: 'warm', text: ['I do not ask how. I am only glad.'], writes: [{ act: 'help' }] },
  'home-debt': { outcome: 'happy', moment: 'missing.found', mood: 'neutral', text: ['It cost us, but {he} is home.'], writes: [{ act: 'help' }] },
  'unwilling-home': { outcome: 'bitter', moment: 'missing.found', mood: 'cold', text: ['{he} is home, and will not speak to me. I do not know whether to thank you.'], writes: [{ act: 'help' }] },
  'changed-home': { outcome: 'changed', moment: 'missing.found', mood: 'distress', text: ['{he} is home. {he} does not know my face. {he} stands at the window and listens.'], writes: [{ act: 'rescue' }] },
  forgotten: { outcome: 'forgotten', moment: 'missing.sympathy', mood: 'distress', text: ['{he} remembers nothing, and does not mind. I mind. Thank you for telling me.'], writes: [{ act: 'help' }] },
  'out-of-reach': { outcome: 'out-of-reach', moment: 'missing.sympathy', mood: 'distress', text: ['{he} is somewhere I cannot follow, and happy. I will have to make that be enough.'], writes: [{ act: 'help' }] },
  reconciled: { outcome: 'happy', moment: 'tell.believe', mood: 'warm', text: ['It is mended. I would not have believed it.'], writes: [{ act: 'help' }] },
  half: { outcome: 'bitter', moment: 'answer.hedge', mood: 'neutral', text: ['It is quiet now. Not mended, but quiet.'], writes: [] },
  delivered: { outcome: 'happy', moment: 'give.thanks', mood: 'warm', text: ['That is exactly what I needed. Thank you.'], writes: [{ act: 'help' }] },
  'delivered-greed': { outcome: 'happy', moment: 'answer.boast', mood: 'neutral', text: ['You took more than I asked. Well. It is paid for.'], writes: [{ act: 'gift' }] },
  late: { outcome: 'bitter', moment: 'answer.hedge', mood: 'neutral', text: ['It arrived. A little late.'], writes: [{ act: 'help' }] },
  quiet: { outcome: 'happy', moment: 'answer.hedge', mood: 'neutral', text: ['I will not ask what you did. I am glad it is done.'], writes: [] },
  refused: { outcome: 'bitter', moment: 'answer.unknown', mood: 'cold', text: ['Then it is not to be. Well.'], writes: [] },
  hero: { outcome: 'happy', moment: 'give.thanks', mood: 'warm', text: ['You did it. They will sing of this, and so will I.'], writes: [{ act: 'help' }] },
  'betray-egg': { outcome: 'betrayal', moment: 'tell.caught', mood: 'cold', text: ['Word has reached us. You kept it. You are not welcome here again.'], writes: [{ act: 'egg', subject: 'dragon' }, { act: 'betray', subject: 'the-egg' }] },
  'betray-theft': { outcome: 'betrayal', moment: 'tell.caught', mood: 'cold', text: ['I know what you did. Do not come back.'], writes: [{ act: 'theft', subject: 'relic' }] },
  'betray-word': { outcome: 'betrayal', moment: 'tell.caught', mood: 'cold', text: ['You were told to carry it. You did not. I trusted you.'], writes: [{ act: 'betray', subject: 'the-word' }] },
  world: { outcome: 'world', moment: 'missing.late', mood: 'neutral', text: ['You are late. It is over. What you learned on the way is yours to keep.'], writes: [] },
}

/** What the giver may reward with, by giver role. `kind` is how the host grants it; `item`s are ids from src/pocket/items (by name: report to the items owner). */
export const REWARDS = [
  { id: 'coin-small', kind: 'coin', amount: [8, 20], roles: null, weight: 4 },
  { id: 'coin-fair', kind: 'coin', amount: [25, 60], roles: ['trader', 'smith', 'inn', 'alchemist'], weight: 3 },
  { id: 'potion', kind: 'item', item: 'potion', roles: ['alchemist', 'healer', 'handler'], weight: 3 },
  { id: 'flare-charge', kind: 'item', item: 'flare-charge-pack', roles: ['alchemist'], weight: 2 },
  { id: 'rope', kind: 'item', item: 'rope', roles: ['smith', 'trader', 'hunter', 'fisher'], weight: 2 },
  { id: 'climbing-pick', kind: 'item', item: 'climbing-picks', roles: ['smith', 'trader'], weight: 1 },
  { id: 'standing', kind: 'standing', amount: [4, 9], roles: ['elder', 'inn', 'enchanter'], weight: 3 },
  { id: 'introduction', kind: 'flag', flag: 'letter-of-introduction', roles: ['enchanter', 'elder', 'trader'], weight: 2 },
  { id: 'slot-discount', kind: 'flag', flag: 'slot-discount', roles: ['enchanter'], weight: 2 },
  { id: 'phrasebook-lead', kind: 'phrasebook', roles: ['elder', 'trader', 'skald', 'inn', 'enchanter'], weight: 2 },
  { id: 'egg-lead', kind: 'flag', flag: 'egg-lead', roles: ['hunter', 'handler', 'farmer'], weight: 1 },
  { id: 'lore', kind: 'lore', roles: ['skald', 'inn', 'elder', 'healer', 'crank'], weight: 3 },
  { id: 'thanks', kind: 'nothing', roles: null, weight: 1 },
]

/** What the subject is to the giver, by hook and the subject's pronoun; a plain string when it does not vary. */
export const KIN = {
  'gone-child': { he: 'son', she: 'daughter', they: 'child' },
  'gone-adult': { he: 'husband', she: 'wife', they: 'partner' },
  'gone-expedition': 'partner in the trade',
  suspected: 'neighbour',
}
export const CAPTORS = ['the trapper', 'a pair of hunters', 'the old smuggler']
export const CHILD_NAMES = ['Pip', 'Wren', 'Oda', 'Tam', 'Bryn', 'Lio', 'Mags', 'Eli']
