# Danger and the wild levels

One danger value, 0 to 1, at any point on the island, and what it sets: the mix of tiers met there and where their levels sit in each tier's wild band. Builds on bible §2 Progression and [evolution.md](evolution.md) (the bands); brief: [../workstreams/combat-taming.md](../workstreams/combat-taming.md) deliverable 7. The rules are `src/pocket/danger.js`, pure, held to this doc on the baked island by `scripts/check-pocket-danger.mjs`. The wildlife stream reads `dangerAt` and `wildRoll` ([../workstreams/wildlife.md](../workstreams/wildlife.md)); the playtest sim walks real places with it ([playtest-sim.md](playtest-sim.md)).

Status: drafted to Topher's rulings of 2026-10-21: hatchlings everywhere, higher-level where danger is higher and mixed with higher tiers; a tier's band is not a cap; every tier, apexes too, on every biome's surface; borders ramp. XP is relative to the foe (2026-11-04). The numbers are first tuning, not decisions.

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

## The gradient

A room's roads stand at its baseline and the danger climbs with distance from them, so its corners average 4 levels over its roads, in every room including the first (ledger, C35). A room's baseline is `level.lo` and its `level.hi` is the baseline plus `rise` 4 (`src/v5/content.js`); baselines follow the trail (`progression.md`).

`wayField(world, room)` (`src/game/play/sites.js`) gives every point 0 on a road or a walk between doors and 1 at 70% of the way to `MIN_FAR_M` (60 m) or the room's farthest point, whichever is further. A wild creature's level is `lo + (hi - lo) * far`, rolled on two dice per creature, pack members separately, ±1 to about L8, ±2 to about L20, ±3 after (`WILD.spread`); its danger, and with it the coin of a win, rises the same way; the higher tiers lean to the far ground (`WILD.hardFar`). Chests rank remotest first and trainers take their level from the same field, so the corners pay better. Gate: `scripts/check-game-levels.mjs`.

## Restock

Topher's rulings (2026-11-04): each dusk and dawn brings back only about a quarter of what was beaten, and each brings a new draw of who stands where.

A room's day has two **rolls**, `rollOf(seed, room, day, hour)` in `src/pocket/stock.js`. The roll seeds positions, kinds and levels, so wild and trainers move every roll. Stock counts how much of the room stands: a beaten creature or trainer takes from this roll's `fresh`, and at each later roll `fresh` recovers `RESTOCK` (0.05) of what is missing, so a cleared room stands at 5%, 10%, 14%, 19%. Each candidate has a rank for its roll and the first `standing` of them are up, so a smaller stock is always a subset of a larger one. A day is 24 minutes of play, so a cleared room is back near half after about seven days. Apex lairs are outside the stock. Stock saves with the game; on a shared room each client keeps its own.

## The starting ring

In the opening pair of rooms every surface group is a lone hatchling (`START_RING.pack` 1), at the room's gradient like anywhere else, so its corners hold about level 5 hatchlings and its road the first fights. The starter is a level-3 hatchling (`fight/party.js` `STARTER_LEVEL`) and the hut's beds mend between fights.

A strong creature on a road is a high roll, or a marked path blocker (`progression.md`).

## Doors

The hut has a wider, deeper door: within 160 m of it creatures stand 60% lower, so a starter that obeys 68% of the time can win its first fights (`DOORS` in `wild-source.js`).

Topher's ruling (2026-11-03): wild creatures right near a town's entrance are about **20% lower level** than the gradient above would roll there, so a player stuck in a town above their strength always has some easy fights at the door. It applies after the gradient, on top of the village-edge discount, which lowers danger (the tier mix) but not this level cut. Built in `src/game/play/wild-source.js` (`TOWN_DOOR`): a group within `TOWN_DOOR.m` (100 m) of a town's safe disc edge (the v5 world has no entrance point) has every member's `level` and `baseLevel` cut by `TOWN_DOOR.cut` (0.2), floored at 1. `check-game-rules` holds it.

`wildRoll(danger, rand) -> { tier, level }`. The wildlife stream picks the family and form of that tier from the habitat.

## XP: relative to the foe

Topher's ruling (2026-11-04): a win's XP depends on the foe's power relative to the creature earning it, and each level costs more than the last. Damage and HP numbers are unchanged. Every constant is in the `XP` table in `src/v2/fight/party.js`, each with its meaning beside it.

- **A win** pays `perWorth` (8) x the foe's worth (`worth` in `src/pocket/stats.js`: the mean of might, guard, speed and HP in stat units) x `min(cap, (foe worth / your worth)^exponent)`, with `exponent` 2 and `cap` 1.5. An equal foe pays 8 x its worth; a foe at half your power pays a quarter of that; a far stronger foe pays 1.5 times it. Several wild foes add up, and the sum splits over the creatures that fought.
- **A level** costs `perWorth` x (2L + 0.1 L^2) XP at level L, so the cost grows faster than linearly. `perWorth` is in both a win and a level, so it cancels: `levelQuad` is what sets the pace.
- **Walking** pays an hour as `walkShare` (0.1) of a win over a same-form level-`walkFoeLevel` (6) foe, by the same ratio: it feeds a hatchling and fades once the walker outgrows level 6. `PocketGame` ticks the Party from the world clock, so walking pays in play.
- **A tier term in the stats:** `TIER_STATS` (`src/pocket/stats.js`) scales every stat by tier, hatchling 1, common 1.1, seasoned 1.2, formidable 1.35, apex 1.75, so a level-1 apex is 1.75 times as strong, and worth 1.75 times as much, as a level-1 hatchling.

The pace on the v5 map is measured by the bot's runs (`scripts/sim-run.mjs`, [v5-client.md](v5-client.md)), not the older journey sim.

## Open questions

- **XP rate:** the `XP` table is calibrated by the sim against the door ladder (Topher's measure: a party regularly 10 levels over a door means the door is wrong), not against an hours target.
- **Which tops:** 60/70/80/90/100 is a first pick; Topher keeps the hatchling top at 60.

## Corruption

A corrupted creature keeps its ordinary level and doubles every stat (`CORRUPT_STATS`), which is about four times its strength, and its worth with it, under the same XP cap. It is `CLEARING.size` 1.25 times its size, drawn in a black-red pulsing tint (`wild-creatures.js`). Corrupted creatures come in twos at most and join nobody's fight (combat.md, Gathering).
