# Levels and evolution

How a creature grows, and what makes it change into its next form. Builds on bible §6 (Evolution, design principle 3); brief: [../workstreams/combat-taming.md](../workstreams/combat-taming.md). The rules live in `src/pocket/evolution.js`, held to this doc by `scripts/check-pocket-evolution.mjs`.

Status: decided with Topher, 2026-10-20. The forest conditions below are proposals for the creatures workstream to adopt or replace.

## Levels

Creatures run from level **1 to 100**. They gain experience in fights and slowly by walking out with you; each level takes more than the last, raises max HP, heals the creature, and makes it 1% larger, so you can roughly read a level from its size (TASKS). A sealed creature gains nothing ([pocket.md](pocket.md)).

Each tier has a band of levels, and wild ones are found in its lower part. A band is not a cap: a creature that never evolved keeps levelling, and the hardest places hold hatchlings up to level 60 ([danger.md](danger.md)).

| Tier | Levels | Found wild at | Evolve into it at |
|---|---|---|---|
| Hatchling | 1-24 | 1-16 | -- |
| Common | 16-50 | 16-36 | 16 |
| Seasoned | 36-70 | 36-56 | 36 |
| Formidable | 56-90 | 56-80 | 56 |
| Apex | 80-100 | 80-100 | (by quest) |

The bands overlap, so a high-level common can outfight a low seasoned. A stage evolves at the level where its next form starts turning up in the wild: Sproutfawn (hatchling) into Bowerstag (seasoned) at 36, Bristlet (hatchling) straight into Ironhide (formidable) at 56.

## Evolving

**Every evolution needs its level plus one world condition** (bible §6):

| Kind | Example |
|---|---|
| **Bonded** | Respect of 90 or more ([respect.md](respect.md)) |
| **Place** | A hot spring, a storm-struck peak, a Builder ruin, a burned grove |
| **Time or weather** | Only at dawn, only in a blizzard, only under the aurora |
| **Item** | Fed or given a mineral, a fungus, a feather from a particular creature |
| **Ritual** | A Mirefolk breeder, a Bonewarden shrine, a leafkin song |

- **It's automatic.** When a creature is at its level and its condition holds, it evolves. You can't refuse it, though you control a lot: an item is yours to give, and a creature you keep sealed won't change.
- **Only while it's out.** Nothing grows in the Fold, so a sealed creature never evolves, however long it sits at its level. Call it out in the blizzard and it changes there.
- **Never mid-fight.** A creature that reaches its condition during a fight evolves when the fight ends. The v5 game announces each change in a dismissible panel notice ("Greypup has become Duskmane!").
- **What carries over:** its Respect, its four moves, and its level. Its stats, elements and the moves it can learn become the new form's, and it's healed in full.
- **It counts as every form it has been while yours** ([pocket.md](pocket.md), What counts as held): raising a Sproutfawn into a Thornking holds all three of its family's forms.
- **No branches.** Each stage has one next form, so the roster stays at 150.

## Conditions in the v5 game

`src/game/play/evolve.js` tests a stage's kind (`by`), since only the forest table below names specific conditions and the game has no evolution items yet. A proposal, to be replaced as conditions are authored. Forms that evolve into an apex wait for the quest.

| Kind | Holds when |
|---|---|
| Bonded | Respect 90 or more |
| Time | Dawn, 05:00 to 07:00 |
| Place | She stands in a room of its home biome (caverns count as canyon, waters as swamp) |
| Item, Ritual | She wakes in an inn bed |

## Learning the condition

**Hints, never a list.** No menu names a family's condition. You learn it from:

- **People**, mentioning it in passing: some reliably, some as tall tales (TASKS, ambient hints). Towns need plenty of these, so the player learns that some creatures change only when something particular happens, without any line putting it in those terms.
- **People, from the game's state:** once a walker is at its level but its condition does not hold, townsfolk raise a fact tip naming the kind (`evolve-bonded`, `evolve-dawn`, `evolve-home`, `evolve-sleep`; `evolve.js` `waitingKinds` feeds `tipState.waiting`).
- **The creature itself**, once it's at its level: restless near the right place, pulling toward it, watching the sky before the weather it needs.
- **The Vault archive**, whose family lore confirms it once you've opened that biome's wing.

## Forest conditions (proposal)

Drawn from each family's life in the roster (`../creatures/roster.md`); the roster is the creatures workstream's to update.

| Stage | Into | Level | Condition |
|---|---|---|---|
| Sproutfawn | Bowerstag | 36 | Time: at dawn, in a clearing where its herd grazes |
| Bowerstag | Thornking | 56 | Place: a grove burned by wildfire |
| Puffcap | Capstalker | 16 | Weather: a night of rain |
| Capstalker | Rotcrown | 56 | Place: in the dark of a cave |
| Bristlet | Ironhide | 56 | Item: fed bog iron |
| Greypup | Duskmane | 36 | Bonded: Respect 90 |
| Downling | Bladewing | 36 | Weather: a gale, high on a snag or ridge |
| Foxmoth | Nightvane | 56 | Time: under the aurora |
| Brookrunner | Weirwright | 36 | Ritual: a leafkin weir-song |

## Open questions

- **The experience curve:** how much each level takes, and how much a fight and an hour walking out give.
- **How a corrupted creature's level** compares with its uncorrupted kind (bible §6: ~2x fiercer).
