# Quest gates

Ruled 2026-11-06 (`00-requirements.md`): about ten real quest gates before the Vault, so levels alone cannot carry you through; each kind of quest comes up more than once, and a region may ask for several. Built in `src/pocket/quests/gates.js` (the plan), `gate-vocab.js` (the writing), `src/game/play/gate-quests.js` (play), tested by `scripts/check-game-gates.mjs`.

## How it works

The 37 clean rooms, by level, are cut into 11 regions of about equal size. Every door between two regions belongs to the gate of the higher one and stays sealed both ways until all that gate's quests are done, in any order; there are several such doors per gate, so no side door skips it. A door inside a region is left to its guardian, so level gates and quest gates alternate. Ability locks stay as they were.

The ten gates ask for 1, 2, 2, 3, 2, 3, 2, 3, 3, 3 quests, 24 in all (`QUESTS_AT`). Each quest has a **keeper** who holds one bar of the door and says what is wanted. A gate's first keeper stands near the door; the others stand out in other rooms of the region, so asking round means walking it. A shut door says how many bars remain and names the nearest keeper and their direction. The plan is derived at boot from the world and its seed, with no bake: the same seed gives the same quests, another seed other ones.

## The combinations

14 premises, each with 2-3 tellings of different tones (gritty, serious, fraught, comic, exciting), so about 35 stories. For each quest the plan picks the least-used premise whose ease suits the gate's place in the game, never one the region already asked for and never a telling already told, a tone different from the last quest's, and real places from the rooms reachable by then, and it fills town, hermit, biome and element into the words. From gate 4 on, each gate's last quest points back: its places lie about halfway down the regions behind you, so a keeper in a late biome sends you to a town or other place in an early one.

Step kinds: `talk` (a scene, sometimes with a choice that costs coin or moves a town's trust), `fight` (a staged fight, possibly in waves), `show` (bring a creature of an element), `night` (only in the dark), `tokens` (collect from several places).

A one-way drop can cut you off from the rooms behind it until a later gate joins them up, so a gate's keepers and steps stand only in rooms you can reach from everywhere you could be standing by then (on seed 1 the drop from 9 to 2 keeps gates 4 to 7 on its far side). A plan that leaves a step out of reach before its gate opens throws at boot.

## Medals

Ruled 2026-11-06. Built in `src/pocket/medals.js` (the plan), `src/game/play/medal-sites.js` (play), `CONTENT.medals` and `placeMedalSites` in `src/v5/content.js` (where they stand), `src/v2/render/dwellings/medal-sites.js` (how they look), tested by `scripts/check-game-medals.mjs`.

**What earns one.** 18 sites spread evenly along the growth order, never in a town's room or a corrupted one: of each three, a fort a little over its room, a fort far over it that you learn to leave for later (room +18, at most L50), and a labyrinth. Any other clean labyrinth earns one too. The last quest of each of the ten gates earns one as well, so about 28 in all. Clearing a site is three fights of 2, 2 and 3 foes, the last a level higher; losing starts the site over.

**Who asks.** A trainer keeps every clean door from L15 up, and quiet doors between like rooms take one too until they hold half of all doorways (38 of 76 on seed 1, `CONTENT.guard.keeperShare`); lower doors keep their wild creature and corrupted doors stay creatures. A trainer short of medals will not fight you, says how many they want and points to the nearest medal, and the door stays sealed. So a crossing takes the medals and then the fight.

**How many.** Doors are asked in level order. Each counts the medals to be had from rooms open before it that you can walk to from the door's own side, at least 3 levels under it (a site in a hard room's far ground counts at L50 whatever its own level, since formidable packs ring it), plus what the door of any one-way drop into that side already asked, and asks for a share of those, a half at the lowest door rising to three quarters at the highest, never fewer than the door before. A door therefore asks only for what can be earned without it, and a plan that fails to open every clean room throws at boot. Ability locks are counted as open in that check.

A quest gate and a trainer can stand on one crossing, and then you need both.

## Stand-ins

- Caves cannot be entered yet: a lost-in-a-cave scene plays at the mouth.
- A healed corruption zone is a story beat; the ground does not visibly clear.
- "Treasures" come from a mix of labyrinths, caves, ruins, hermitages and portals.
- Keepers are drawn as ordinary people. Step sites away from a keeper have no figure, only a speaker you walk up to.
- The Quests tab does not list gate quests or medals yet; notices, the keeper and the door trainers carry the count and the directions.
- A fort or labyrinth holds wild creatures of its biome, not a garrison of people, and is cleared at its centre.
