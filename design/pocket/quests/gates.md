# Quest gates

Ruled 2026-11-06 (`00-requirements.md`): about ten real quest gates before the Vault, so levels alone cannot carry you through. Built in `src/pocket/quests/gates.js` (the plan), `gate-vocab.js` (the writing), `src/game/play/gate-quests.js` (play), tested by `scripts/check-game-gates.mjs`.

## How it works

The 37 clean rooms, in trail order, are cut into 11 regions of about equal size. Every door between two regions belongs to the gate of the higher one and stays sealed both ways until its quest is done; there are several such doors per gate, so no side door skips it. A door inside a region is left to its guardian, so level gates and quest gates alternate. Ability locks stay as they were.

Each gate has a **keeper** who stands near the door and says what is wanted. A shut door names the keeper and their direction. The plan is derived at boot from the world and its seed, with no bake: the same seed gives the same quests, another seed other ones.

## The combinations

14 premises, each with 2-3 tellings of different tones (gritty, serious, fraught, comic, exciting), so about 35 stories. For each gate the plan picks an unused premise whose ease suits the gate's place in the game, a telling of a different tone from the last gate, and real places from the rooms reachable by then, and it fills town, hermit, biome and element into the words.

Step kinds: `talk` (a scene, sometimes with a choice that costs coin or moves a town's trust), `fight` (a staged fight, possibly in waves), `show` (bring a creature of an element), `night` (only in the dark), `tokens` (collect from several places).

A plan that leaves a step out of reach before its gate opens throws at boot.

## Stand-ins

- Caves cannot be entered yet: a lost-in-a-cave scene plays at the mouth.
- A healed corruption zone is a story beat; the ground does not visibly clear.
- Seed 1 has one labyrinth, so "treasures" come from a mix of labyrinth, caves, ruins, hermitages and portals.
- Keepers are drawn as ordinary people. Step sites away from a keeper have no figure, only a speaker you walk up to.
- The Quests tab does not list gate quests yet; notices and the keeper carry the directions.
