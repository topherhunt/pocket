# The spawn rule

What stands at a point at a given hour: a pure function of the seed, the point and the day and hour, from the [habitats](habitats.md) and the danger ([../systems/danger.md](../systems/danger.md)). Code: `src/pocket/spawn.js`; gate: `scripts/check-wild-creatures.mjs`, which walks every cell of the baked island for six days. Brief: [../workstreams/wildlife.md](../workstreams/wildlife.md).

## Signals at a point

`siteQuery` turns one island's queries into a site: biome, the blended biome tier (danger.js `TierField`), metres to coast, road and village (`safeThreads`), height, slope over 16 m, metres below the snow line, tree cover (`BiomeField`, zero outside the forest, jungle and swamp), and the nearest fresh water (`WaterIndex` over the bake's rivers and lakes, the sea left out) with a point in it. Whether a point is under water is the terrain layers' `waterLevelAt`, not the water index. A cave site is `{ biome, tier, deep }` at a cave mouth (CavernQuery). Each habitat ground is a 0..1 fit over these signals (`GROUND_FIT`); a family's fit is its best ground, the second and third counting 0.7 and 0.5.

## One group per cell per day

- **Where:** the surface is cut into 64 m cells. Each holds at most one group, at a point jittered inside the cell, fresh each day. Each cave mouth holds eight chances.
- **Whether:** present with odds 0.35 × the best fit of any family there. Nothing within a group's spread of the sea or inside a village.
- **What tier:** `wildRoll` on the site's danger gives a tier and level. If no family fitting the site has that tier, the nearest tier below that one does is taken, else above, its level moved to the same place in that tier's band.
- **Which family:** among those fitting with a form of that tier, weighted by fit. A swimmer moves into the water it was near, or isn't there.
- **Who:** the rolled form leads; the group's size is drawn from its habitat; each other member rolls its own tier and level and takes the family's highest form at or below both, never a second leader.
- **When:** out in its hours, all of it. Outside them, the first half of it rests at the same spot.
- **Its nest:** a group whose family lays has a nest at odds `SPAWN.nest` (0.2) × 0.75, 1, 1.5, 2.5 or 5 by its first form's tier (hatchling to apex), capped at 1, so the rarer a family, the likelier each group broods and every family's eggs can be found. The nest is the best of 8 points within 40 m on the family's nest ground, holding its first form. Out in its hours the parents are away from it (eggs.md's unguarded nest); resting, the leader sits on it (guarded). Underground the nest is at the group.

The same seed, cell and day always give the same group and nest, so the stag you fled from is there the rest of the day and gone tomorrow; nothing is stored. Mid-day changes (a group fought, tamed or chased off) are the encounter's to remember, not this rule's.

## On the island

Seed 20260824, bake f18, 6 days:

- About 1840 surface groups a day, 75 per km², or about five within 150 m of the player; 410 more in the 160 cave systems.
- About 270 nests a day, 11 per km². Every laying family nests but Fogwing, whose 12 groups were expected to brood 3.6 times; the gate holds only families expected 5 or more times.
- Every family met; hatchlings and apexes in every biome. Forest apexes are 13 of 2555 forest groups, none within 100 m of road, coast or village.
- Mean level by distance from roads (0-75, 75-200, 200+ m): forest 7.5, 12.8, 19.7; swamp 19.9, 23.1, 24.8; canyon 20.1, 24.7, 29.2; jungle 33.1, 36.3, 42.0; desert 36.7, 39.0, 45.5; snow 45.3, 48.7, 54.3. By biome tier 16.0, 24.5, 41.3, 50.0; the caverns 46.5 against the surface's 31.6.

## Open questions

- **Density.** 75 groups per km² is first tuning; how many stand within sight at once is the in-engine deliverable's to settle against the frame budget.
- **Nest density.** 11 per km² is first tuning, and about 15 times what the playtest sim assumes (`DAY.nest` in `src/pocket/sim/journey.js`). Rare find or common one is Topher's call, raised by combat-taming; `SPAWN.nest` is the one number to change.
