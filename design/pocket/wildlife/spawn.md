# The spawn rule

What stands at a point at a given hour: a pure function of the seed, the point and the day and hour, from the [habitats](habitats.md) and the danger ([../systems/danger.md](../systems/danger.md)). Code: `src/pocket/spawn.js`; gate: `scripts/check-wild-creatures.mjs`, which walks every cell of the baked island for six days. Brief: [../workstreams/wildlife.md](../workstreams/wildlife.md).

## Signals at a point

`siteQuery` turns one island's queries into a site: biome, the blended biome tier (danger.js `TierField`), metres to coast, road and village (`safeThreads`), height, slope over 16 m, metres below the snow line, tree cover (`BiomeField`, zero outside the forest, jungle and swamp), and the nearest fresh water (`WaterIndex` over the bake's rivers and lakes, the sea left out) with a point in it. Whether a point is under water is the terrain layers' `waterLevelAt`, not the water index. A cave site is `{ biome, tier, deep }` at a cave mouth (CavernQuery). Each habitat ground is a 0..1 fit over these signals (`GROUND_FIT`); a family's fit is its best ground, the second and third counting 0.7 and 0.5.

## One group per cell per day

- **Where:** the surface is cut into 48 m cells. Each holds at most one group, at a point jittered inside the cell, fresh each day. Each cave mouth holds eight chances.
- **Whether:** present with odds `SPAWN.odds` (0.75) × the best fit of any family there × a road factor (`SPAWN.roadQuiet`: 0.4 on a road, rising to 1 by 200 m off it; caves have none). That is about 400 to 1000 creatures a km² on the surface, thinner by roads, tuned so a blind straight walk off-road meets a fight within about 40 m by day and 25 to 30 m by night (renderer.md, Density). Nothing within a group's spread of the sea or inside a village.
- **What tier:** `wildRoll` on the site's danger gives a tier and level. If no family fitting the site has that tier, the nearest tier below that one does is taken, else above, its level moved to the same place in that tier's band.
- **The starting ring:** within 400 m of the opening cove the roll is a level-1 hatchling and only families with a hatchling are found, all members included (danger.md, The starting ring).
- **Which family:** among those fitting with a form of that tier, weighted by fit. A swimmer moves into the water it was near, or isn't there.
- **Who:** the rolled form leads; the group's size is drawn from its habitat; each other member rolls its own tier and level and takes the family's highest form at or below both, never a second leader.
- **When (hours):** every member is up and about, in its hours or out of them: a nocturnal met by day is awake and alert, as a diurnal is at night (fewer of them are rolled, see Day and night). Only a nest guard rests, and only outside its hours.
- **Its nest:** a group whose family lays has a nest at odds `SPAWN.nest` (0.3), so lower tiers, being met more, nest more. The nest is the best of 16 points within 40 m on the family's nest ground that is tucked in: `tuck`, the most of tree cover, rough slope (0.3-0.8) and a hollow (the ground 4 m round standing 0.2-1 m above it), at least 0.5. A nest in water needs no tuck; underground it is at the group. Snapping it to an actual boulder or root is the in-engine deliverable's, since boulders and deadwood exist only render-side. Three quarters hold an egg (of the first form), and a parent sits on 30, 45, 60, 75 or 90% of them by the first form's tier, hatchling to apex (eggs.md, Finding one); the parent is the group's first member (`guard`), moved onto the nest and bedded down outside its hours; otherwise the group stays where it was rolled.

The same seed, cell, day and regime always give the same group and nest (the family, spot and members hold for the regime; only which of its forms are awake follows the hour), so the stag you fled from is there until dusk and gone tomorrow. Nests are day-seeded the same way and nothing is stored: a nest you rob is back tomorrow as a fresh roll, not as the same nest. Mid-day changes (a group fought, tamed or chased off) are the encounter's to remember, not this rule's. The renderer that streams these groups is [renderer.md](renderer.md).

## Day and night

Every family carries `active: 'day' | 'night'` and `diet: 'herb' | 'pred'` (habitats.md). A surface cell's group is of one of two regimes, the day group or the night group, chosen by the hour:

- **The regime window.** Each cell has its own dusk, uniform in `HOURS.dusk` (17-20), and its own dawn, uniform in `HOURS.dawn` (5-8), from `regimeAt` (a hash of seed, cell and day). From its dusk to its dawn the cell is night. The island therefore turns over across the three twilight hours, a cell at a time, never at one instant.
- **The mix.** A group's favoured tag is the regime's own with odds `SPAWN.mix` (0.85), else the other (0.15). After the tier is rolled, the pool is cut to families of the favoured tag; a tier with none at that site keeps the whole pool. Realised on the island: about 77% diurnal groups by noon and 74% nocturnal by midnight.
- **Night levels.** A night group's members are `SPAWN.nightLevel` (1.2) times the day level, capped at their tier's top. `baseLevel` is the roll before the skew; a corruption zone sets levels from `baseLevel` (`zoneLevel`), so the skew never stacks on a zone's own rule.
- **Exempt.** Caves have no regime (always the day roll, no skew) and the starting ring keeps its level-1 hatchlings at night.
- **No pop.** The tag choice has its own hash stream, so a cell's roll (tier, level, size, spot) is the same by day and night; only the family and its skew differ. A member's id carries its regime and a slot (`SPAWN.nightSlot` 100 plus its index at night), so when a cell turns, its old members are not in the new set and fade out (`WILD.fade`) while the new ones fade in, rather than being swapped in place. Time is the shared clock, so every peer sees the same regime.
- **Known edges.** A nest reads the day group's, so a nest is found by day. A night keeps the roll day of its dusk until its dawn (`regimeAt` returns the regime and that day), so the cell's point, group and ids do not change at midnight.

Gate: `scripts/check-wild-daynight.mjs`.

## On the island

Seed 20260824, bake f20, 6 days:

- About 2000 surface groups a day, 76 per km², or about five within 150 m of the player; 420 more in the 160 cave systems.
- About 440 nests a day, 17 per km², by first-form tier 1609, 896, 78, 36, 25 over the six days. The gate holds only families expected to nest 5 or more times.
- Hatchlings and apexes in every biome. Not met on f20: Skimmerstrider (swamp lakes) and Rimecap (snow cave mouths), raised with terrain. No apex within 100 m of a road, the coast or a village in pure forest (blended tier under 1.05); at a biome border the tier ramps, so one stood 84 m from the coast beside the jungle.
- Mean level by distance from roads (0-75, 75-200, 200+ m): forest 5.6, 10.6, 18.0; swamp 18.8, 20.0, 26.2; canyon 20.3, 24.5, 28.2; jungle 31.4, 36.3, 39.4; desert 34.8, 38.9, 43.9; snow 42.4, 46.7, 51.7. By biome tier 14.6, 24.0, 39.6, 47.9.

## Open questions

- **Density.** 75 groups per km² is first tuning; how many stand within sight at once is the in-engine deliverable's to settle against the frame budget.
