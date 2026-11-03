# Danger and the wild levels

One danger value, 0 to 1, at any point on the island, and what it sets: the mix of tiers met there and where their levels sit in each tier's wild band. Builds on bible §2 Progression and [evolution.md](evolution.md) (the bands); brief: [../workstreams/combat-taming.md](../workstreams/combat-taming.md) deliverable 7. The rules are `src/pocket/danger.js`, pure, held to this doc on the baked island by `scripts/check-pocket-danger.mjs`. The wildlife stream reads `dangerAt` and `wildRoll` ([../workstreams/wildlife.md](../workstreams/wildlife.md)); the playtest sim walks real places with it ([playtest-sim.md](playtest-sim.md)).

Status: drafted to Topher's rulings of 2026-10-21: hatchlings everywhere, higher-level where danger is higher and mixed with higher tiers; a tier's band is not a cap; every tier, apexes too, on every biome's surface; borders ramp; XP by worth, for now. The numbers are first tuning, not decisions.

## The danger value

Danger is counted in tier steps and divided by 5, so 0 is a forest road and 1 the deepest cavern under the massif.

- **Biome tier:** forest 0 steps, swamp and canyon 1, jungle and desert 2, snow 3 (the same ranking as `src/v3/caverns.js`, which the gate checks). `TierField` blends it: it averages the biome query's soft weights at the point and at 8 points on each of two rings, 100 m and 200 m out, so crossing a border ramps danger over about 400 m. The gate holds the change over 10 m to a tenth of a tier.
- **Away from the safe threads**, on the surface: up to 1 step, on a smoothstep from 0 to 300 m from the nearest of the coast, a road or a village's edge. Trails don't count; the bible names the coast and the roads.
- **Underground:** 1 step for being below, plus up to 1 more by the cavern query's `deep` (0 at the coast, 1 under the massif). The distance from roads doesn't apply below.

`dangerAt({ tier, coastM, roadM, townM })` on the surface, `dangerAt({ tier, cave: true, deep })` below, with `tier` from `TierField.at(x, z)`. `safeThreads({ roads, towns })` builds the road and village distances from the world plan; `scripts/lib/island-places.mjs` shows the wiring.

## Gates

A gate is a road passage on a biome border where the road gets no safety discount and danger runs a step or two above both regions (bible §2 Progression: some passages need hard fights). Derived, not recorded: `gateAt({ tier, roadM, townM })` is a 0..1 field read from what `dangerAt` already receives, so the wild-creature spawner picks gates up through its existing `dangerAt(site)` call and no signature changed.

- **Where:** the blended tier within 0.12-0.35 of a half-integer (the middle of a forest-swamp, swamp-jungle or jungle-snow ramp, `GATE.bandTier`), within 50-160 m of a road (`GATE.roadM`), and more than 40-300 m from any village's edge (`GATE.townClearM`), so every village and the cove's first town keep clear approaches. Crossing a border on a road is the pass; roads that stay inside a biome are never gated.
- **Effect:** the road, coast and village discount is void at full gate (the wild term reads its full 300 m), and danger gains `GATE.steps` (1.5) tiers. A gate at the forest-swamp border reads about 0.6 against 0.2 for swamp roads either side; at swamp-jungle about 0.8 against 0.4. Danger is capped at 1.
- **Metering:** gates exist only on borders, so they sit further out as the tier rises. `findGates({ roads, towns, tier, origin })` lists them (road points held at least half, joined within 150 m). On the baked island: 7 forest-swamp gates (nearest 1268 m from the cove), 3 swamp-jungle (nearest 2416 m), none jungle-snow because the roads that reach the snow villages meet the border inside the village clearance.
- **Not done:** gates do not seek narrow terrain (passes, bridges, gorge mouths); they follow the biome border. Height-aware placement would need the heightfield passed to danger.
- `scripts/check-pocket-gates.mjs` holds all of this on the baked island.

On the baked island (seed 20260824, bake f20), away from borders: forest 0-0.2, swamp and canyon 0.2-0.4, jungle and desert 0.4-0.6, snow 0.6-0.8; caves 0.2-0.86, the deepest under the jungle, since no cave mouth opens in the snow. The opening cove sits about 150 m from the jungle, which Topher accepts: the cove itself is forest at 0.14 or under, and the ground behind it climbs toward the jungle's danger within a few hundred metres.

## The starting ring

Within `START_RING.m` (400 m) of the opening cove, every surface group is a lone level-1 hatchling (`START_RING.pack` 1), whatever danger says (`spawn.js` `groupAt`; a family without a hatchling is not found there). The starter is a level-2 hatchling (`fight/party.js` `STARTER_LEVEL`), so the first fights are safe XP, and the hut's beds mend between them. Past the ring the gradient above resumes. `check-wild-creatures` holds the ring; `check-fight` and `check-pocket-play` hold that a level-2 starter beats it 85% of the time, none below 70%.

## Town doors

Topher's ruling (2026-11-03): wild creatures right near a town's entrance are about **20% lower level** than the gradient above would roll there, so a player stuck in a town above their strength always has some easy fights at the door. It applies after the gradient, on top of the village-edge discount, which lowers danger (the tier mix) but not this level cut. Not built: the radius around each entrance (first tuning: about 100 m) and where the cut is applied (`levelAt`, or the v5 room wild roll) are open.

## What turns up

**The mix:** each tier's share of encounters, read linearly between these:

| Danger | Hatchling | Common | Seasoned | Formidable | Apex |
|---|---|---|---|---|---|
| 0 | 90% | 10% | | | |
| 0.1 | 75% | 21% | 3% | 1% | |
| 0.2 | 60% | 28.5% | 8% | 3% | 0.5% |
| 0.4 | 45% | 32% | 15% | 6% | 2% |
| 0.6 | 35% | 30% | 20% | 11% | 4% |
| 0.8 | 28% | 24% | 25% | 18% | 5% |
| 1 | 25% | 15% | 25% | 30% | 5% |

Hatchlings never drop below a quarter. Every tier is in by 0.2, the forest's most remote ground, so each biome's surface holds them all: an apex is 0.5% of what turns up in the forest's deepest woods, past a ring of higher-level creatures. Within 100 m of a forest road, the coast or a village they stay under 1 in 400 encounters; where the forest meets a harder biome the share ramps up toward that biome's, which Topher accepts (an apex at a forest-jungle border 84 m from the coast).

**The level:** a creature's level runs from its tier's first wild level at danger 0 to a top at danger 1, at the danger's fraction of the way, spread ±0.12 (triangular). The tops pass each tier's evolution band, because a band is not a cap: a creature whose condition never came grows on unevolved. Tops: hatchling 60, common 70, seasoned 80, formidable 90, apex 100. A hatchling is mostly level 1-12 in the forest, about 13-24 in the swamp and canyon, 25-36 in the jungle and desert, 37-48 in the snow, and up to 60 in the deepest caverns. A quarter of hatchlings anywhere (`LEVELS.lowTail`) are drawn evenly from level 1 up to that, so danger stretches the hatchling range upward without lifting its floor (Topher, 2026-10-21).

`wildRoll(danger, rand) -> { tier, level }`. The wildlife stream picks the family and form of that tier from the habitat.

## XP: worth, not level

Adopted for now (Topher, 2026-10-21; to revisit): XP stays linear but tells a level-1 apex from a level-1 hatchling.

- **XP by worth:** beating a foe gives `XP.perWorth` (8) × its worth, the mean of its four stats with HP counted in stat units (`worth` in `src/pocket/sim/forest.js`). Stats are linear in level, so worth is too, and it carries the form's profile: a tanky form is worth more than a frail one at the same level. The next level still takes 8 × level.
- **A tier term in the stats:** `TIER_STATS` scales every stat by tier, hatchling 1, common 1.1, seasoned 1.2, formidable 1.35, apex 1.5, so a level-1 apex is half again as strong, and worth half again as much, as a level-1 hatchling. It is a sim placeholder; `statsAt` has no tier term until the creatures stream sets the stat curves.

The sim's party picks each stint's ground: the most dangerous place where 50% of what turns up is at least 1 level under its top creature (`PLAY.dareShare` 0.5, `PLAY.dareBelow` 1 in journey.js; were 0.6 and 2). `XP.perWorth` moved from 3 to 8 when `LEVEL_BASE` fell from 6 to 1.5, which shrank worth. Ten careful players over eight play-hours (1 play-minute = 1 in-world hour):

| Hour | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| Top level (median) | 11 | 15 | 20 | 23 | 25 | 28 | 33 | 37 |
| Mean danger fought | 0.06 | 0.08 | 0.16 | 0.18 | 0.21 | 0.23 | 0.30 | 0.34 |

The first evolution comes at about hour 6, since most forms evolve at level 36 (`evolveLevel`). Blackouts run 0.1-0.2 a careful run; reckless play sits at danger 0.5 and level 13 after 8 hours. Raising `perWorth` to 14 reaches danger 0.32 at hour 4 but blacks out 0.5 a run. [playtest-sim.md](playtest-sim.md) holds the full journeys.

## Open questions

- **XP rate:** worth and the tier term are adopted for now; Topher will revisit them.
- **Which tops:** 60/70/80/90/100 is a first pick; Topher keeps the hatchling top at 60.
