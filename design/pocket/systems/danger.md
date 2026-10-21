# Danger and the wild levels

One danger value, 0 to 1, at any point on the island, and what it sets: the mix of tiers met there and where their levels sit in each tier's wild band. Builds on bible §2 Progression and [evolution.md](evolution.md) (the bands); brief: [../workstreams/combat-taming.md](../workstreams/combat-taming.md) deliverable 7. The rules are `src/pocket/danger.js`, pure, held to this doc on the baked island by `scripts/check-pocket-danger.mjs`. The wildlife stream reads `dangerAt` and `wildRoll` ([../workstreams/wildlife.md](../workstreams/wildlife.md)); the playtest sim walks real places with it ([playtest-sim.md](playtest-sim.md)).

Status: drafted to Topher's ruling of 2026-10-21 (hatchlings everywhere, higher-level where danger is higher, mixed with higher tiers). The numbers are first tuning, not decisions.

## The danger value

Danger is counted in tier steps and divided by 5, so 0 is a forest road and 1 the deepest cavern under the massif.

- **Biome tier:** forest 0 steps, swamp and canyon 1, jungle and desert 2, snow 3 (the same ranking as `src/v3/caverns.js`, which the gate checks).
- **Away from the safe threads**, on the surface: up to 1 step, on a smoothstep from 0 to 300 m from the nearest of the coast, a road or a village's edge. Trails don't count; the bible names the coast and the roads.
- **Underground:** 1 step for being below, plus up to 1 more by the cavern query's `deep` (0 at the coast, 1 under the massif). The distance from roads doesn't apply below.

`dangerAt({ biome, coastM, roadM, townM })` on the surface, `dangerAt({ biome, cave: true, deep })` below. `safeThreads({ roads, towns })` builds the road and village distances from the world plan.

On the baked island (seed 20260824, 4000 surface points and the 160 cave mouths): forest 0-0.2, median 0.11; swamp and canyon 0.2-0.4; jungle and desert 0.4-0.6; snow 0.6-0.8; caves 0.2-1, under the snow 0.95-1. Around the opening cove nothing passes 0.18. Half the island lies within about 150 m of a safe thread, so most ground sits in the lower half of its biome's range.

## What turns up

**The mix:** each tier's share of encounters, read linearly between these:

| Danger | Hatchling | Common | Seasoned | Formidable | Apex |
|---|---|---|---|---|---|
| 0 | 90% | 10% | | | |
| 0.25 | 60% | 30% | 9% | 1% | |
| 0.5 | 40% | 32% | 20% | 7% | 1% |
| 0.75 | 28% | 25% | 27% | 17% | 3% |
| 1 | 25% | 15% | 25% | 30% | 5% |

Hatchlings never drop below a quarter. Apexes turn up only past danger 0.25, so the forest's surface has none; a forest apex would be met in a cave under it or by quest.

**The level:** a creature's level sits in its tier's wild band at the danger's fraction of the way up, spread ±0.12 (triangular). A hatchling is level 1-4 by the starting roads, about 9 in the jungle, 12 in the snow and 16 in the deepest caverns. A common is 16-20 in the forest and up to 36 at danger 1.

`wildRoll(danger, rand) -> { tier, level }`. The wildlife stream picks the family and form of that tier from the habitat.

## Tuning against the sim

The sim's party picks each day's ground: the most dangerous place where 60% of what turns up is at least 2 levels under its top creature (`DAY.dareBelow`, `DAY.dareShare` in journey.js). Twenty tamers over 60 days, with being spent costing no Respect (finding 1 in playtest-sim.md strands nearly every run otherwise):

| XP per foe level | Top level, day 60 | Danger on day 1 / 10 / 30 / 60 |
|---|---|---|
| 3 (today) | 13.6 | 0.06 / 0.07 / 0.16 / 0.19 |
| 6 | 23.6 | 0.06 / 0.10 / 0.20 / 0.32 |
| 10 | 35.1 | 0.06 / 0.13 / 0.20 / 0.50 |

At 10 XP per foe level and 120 days the top creature reaches 94.8 and the party reaches the snow (0.91): the curve to the next level, 8 × level, is linear, so it flattens just when foes get bigger. A curve that grows faster than the foes' levels would hold the late game.

## Open questions

- **The hatchling top:** whether a hatchling in the hardest places may pass the wild band's 16 toward its tier's 24. `LEVELS.hatchlingTop` is the switch: 16 today; 24 would make deep-cavern hatchlings level 24, worth taming late.
- **The XP curve**, together with this (above).
- **Biome borders** are a step in danger: the tier comes from the one biome at the point, not a blend.
- **Apexes in the forest:** bible §2 says every tier is found in every biome; with this mix the forest's surface has no apex.
