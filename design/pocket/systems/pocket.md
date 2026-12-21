# The Pocket and the Fold

What the Pocket holds, how it grows, and which creatures can come out. Builds on bible §4 (the Fold, the enchanters) and §6 (The Pocket's room); brief: [../workstreams/combat-taming.md](../workstreams/combat-taming.md). The rules live in `src/pocket/pocket.js`, held to this doc by `scripts/check-pocket-pocket.mjs`.

Status: decided with Topher, 2026-10-20.

## What it is

A Pocket is a talisman an enchanter makes from Builder relic-lore (bible §4): a small leather pouch with a drawstring, covered in bright, shimmering runes. It looks the same empty or full. It opens a narrow way into the Fold, where tamed creatures rest. **The Pocket takes only a creature that has chosen to go in**: a tamed creature, by its own consent (taming, [respect.md](respect.md)). An egg can't choose, so it can't be sealed; you carry it by hand or in your pack (bible §6).

The Fold is outside time. A sealed creature doesn't age, grow or gain experience there. Two things drift: its Respect down ([respect.md](respect.md), Rotation) and its health up, by **2% of its maximum per in-game hour**. A spent creature stays spent there: only a bed, a revive or a level brings it back.

## Slots

- **Every tamed creature takes a slot**, and with no free slot you can't tame (the creature refuses before the roll).
- **A new Pocket has two slots**: the starter fills one, so you can tame a second creature before the first town, but not a third until you pay an enchanter.
- **The goal needs all 150 forms held at once** (bible §7): each biome's archive wing opens when its full set is held together, and stays open; the central archive needs all 150 at once.
- **What counts as held:** a tamed creature counts for every form it has been while yours. One you raised from a Sproutfawn into a Thornking holds all three forms of its family; a Thornking tamed wild holds only Thornking. A full game needs between 90 creatures (every family raised from its first form) and 150 (every form tamed as it is).
- **You can release a creature** to free its slot. It goes back to its home ground and remembers you: find it and you can tame it again, from 10.

## Buying slots

Only enchanters add slots, and enchanters are human, in human towns. **Each slot takes one builder relic and a fee**, at any enchanter, who works the relic into the Pocket. Each relic is spent once, so filling the Pocket means going out into every corner of the island.

- **Price:** slot `n` costs `10 + 2 × (n - 3)` coin. Slot 3 costs 10, slot 30 costs 64, slot 150 costs 304; all 148 together 23,236 coin. A run earns about 760 coin in its first 8 hours, the fees of 23 slots. (A gem sells for 40-100, design/42-valuables.md.)
- **Relics:** 148 in the world, which with the first two slots makes 150: about 10 in each of the island's 10 sectors and the rest in caves, behind guards from easy to extremely strong (ledger "148 relics, meted out over the whole game"). They are placed once v17 is the game's terrain ([roadmap.md](../roadmap.md) "The game content placer"). Until then the 42-room island has one in the remotest treasure chest of each room ([economy.md](economy.md) "Treasure chests"), which with the first two makes 44 slots.
- **A lost relic goes home:** one she puts down, walks away from and lets despawn is back in the chest it came from the next time that chest fills. Nothing can be put down in the game yet (what her hand lets go of goes into the backpack), so this is for whoever builds that.

## Your six

- **The Pocket is tuned to at most six** of your tamed creatures, and only those six can come out. The rest stay sealed in the Fold.
- **A newly tamed creature joins your six** if there's room; otherwise it's sealed, untuned, until you retune.
- **Retuning needs a town's enchanter.** At the enchanter's table a panel lists every creature she holds (two taps swap one of the six with one that waits in the Pocket), and the Retune row picks the best-levelled six for her. A tapped creature's Items page offers the heal and revive potions in her purse that would help it. A Visit button fades her into the Fold itself: a grassy valley disc with a ring of boulders and a door of light, set 400 m over the town, where every creature she holds wanders to waypoints, grazes or idles, and a hurt one sleeps (`src/v2/fold/`). The room costs 3 draws plus the wild-creature renderer's one batched draw, 6 calls in all, well inside the 25-per-eye cap; the biome terrarium is not built. Half the island's enchanters, fixed per enchanter by the world seed, apologetically ask **5-10 coin** for each retune (each one's price fixed too); the rest retune for nothing.
- **Walking beside her**, the fit walkers trail her at a leash that Respect shortens: 6 m at Respect 0 to 2 m at 100, plus 1.1 m for each place in the line.
- **Her party is saved** in the save doc (`party`: creatures with level, XP, HP and Respect, the six, the walkers, the slots); a save without one gets a freshly rolled starter. Netplay stays local: a peer sees no party.
- **The six together:** a fight starting with a creature that hasn't been in one for three in-game days raises every creature's Respect ([respect.md](respect.md), Rotation). Some quests read the six's average Respect.

## Out in the world

- **Any of your six comes out or goes back anywhere**, at your call.
- **Up to three walk beside you at once**, the most you can field in a fight. When a fight starts you choose who goes out from all six, whoever was walking beside you ([battle-experience.md](battle-experience.md)).
- **Some won't wait to be asked.** By temperament, a creature may go back into the Pocket on its own, or break out to wander (TASKS); low Respect makes either more likely.
- **What walks beside you is seen** (bible §3, §5): a creature out is a witnessed fact to every people, and a sealed one is unseen, which the Windsworn hold against you.
- Creatures out make you easier to notice; each species has its own visibility (bible §6, Wild behaviour).

## Open questions

- **Losing the Pocket.** Bible: outside towns, travelers fight travelers and loot the loser. Whether a Pocket can be taken, and what happens to its creatures, is netplay's call (deliverable 6).
