# Workstream: world map

**Goal:** the island as the game's world. Every place of interest sited on it by its own rule, one road web that reaches them all across rivers and round lakes, and `/` booting onto the beach by the wreck instead of the old map.

**Read first:** bible §2 (coast, biomes, progression), §5 (Where they settle), §7 (the opening); DESIGN §31 (terrain v3, step E), §32 (towns: siting), §35 (roads), §39 §2 (cave mouths and trails), §41 (labyrinths), §34 (bridges); `src/v2/layers/world-plan.js` and `scripts/bake-world-plan.mjs`.

**Owns:** `src/v2/layers/world-plan.js`, `roads.js`, `town-links.js`, `trails.js`, `names.js`, the siting half of `towns.js` (`candidates`, `planTowns`'s selection), `src/v2/caves/sites.js`, the siting in `labyrinths.js`, `scripts/bake-world-plan.mjs`, `scripts/check-roads.mjs`, and the overworld boot in `src/v2/main.js` (the room's heightmap, layers and spawn). Architecture keeps `layoutTown` and everything that stands in a town; terrain keeps `src/v3/` and the queries it exports.

## Where it stands

All four deliverables are in, but the island's frame budget is unmeasured (deliverable 4).

- **Planning on the island** (`planWorld` with `coast` and `biome`): 2-3 towns per biome within 1 km of the coast (snow excepted), placed first; roads then join their clearings, with stairs and ladders under a mild aversion; trails climb more freely, on rail ties where walkable and ladders only where too steep. `check-world-island` gates it on the baked island (`scripts/lib/island-field.mjs`): 16 towns, every town and mouth on the web, 3 of 46 labyrinths out of reach (unreachable ones get no trail), one failed link (town10-town14) that the web routes around.
- **Site registry** (`src/v2/layers/site-registry.js`): towns, mouths, labyrinths and the opening site against each other, no overlaps. The spawn is the opening cove, about 30 m inland at (-2896, -738), joined to the nearest town by a shore trail.
- **`/` boots the island**: v2's overworld on the v3 bake (gitignored, so a fresh clone runs `npm run bake:v3` first), with tiles paged by `TilePager` (the boot awaits `settled()` before placing the spawn), the plan read from `world-v3/plan.json` (baked by `bake-world-plan.mjs --island` at build and by the dev server), its own save key `v2.save.2.island`, and each cave system given its ground by `CavernQuery`. Scatters far from the eye stand on base heights until their tiles page in. `?world=old` (and `?editor`, which authors it) boots the old map on its own save; both maps share the relay's `overworld` room.

## Deliverables, in order

1. **`planWorld` on the island, headless.** Run it in node on v3's generated field and doc, drop the old-map assumptions, and gate it: every place reachable from the spawn by road or trail, every river crossing bridged, nothing in the sea. This is what architecture's coastal village is waiting for.
2. **A site registry.** One list of kinds, each with its own placement rule, footprint, spacing and how it joins the web (road or trail). Towns, cave mouths and labyrinths move onto it first, unchanged. Then Pocket's kinds, each owned by the stream that builds it: coastal villages within 1 km of the sea (architecture), the opening's wreck and beach (shipwrecks, quests), aeries on peaks and mesa tops, Mirefolk stilt towns, Bonewarden halls on mountainsides, the Rememberer city's ways down (architecture), Builder ruins and the Vault at the massif (architecture), and kinds nobody has named yet, such as castles. The registry sites them all against each other so none overlap, then hands the web every one that needs a road.
3. **The island boots in the game** behind a flag (`/?world=island`): v2's overworld boot with v3's field, the plan laid against it, the spawn on the wreck's beach. The old map stays the default.
4. **The switch:** `/` boots the island and the old map moves behind `?world=old`. The gates that assert the old map (`check-towns`, `check-roads`, `check-caves`, `check-labyrinths`, `check-village`) stay on it on purpose -- it is the tracked fixture, and the island bake is not -- while `check-world-island` gates the island in `npm run check`. Still open: a headset trace confirming the frame budget holds on the island at fbscale 1.0.

## Done when

`/` puts you on the beach beside the fresh wreck, and every village, cave, labyrinth and settlement on the island can be walked to by road or trail.

## Depends on / feeds

- Depends on terrain for the island and its queries (`BiomeQuery` in `src/v3/query.js`, `CoastDistance` in `src/v3/coast.js`), and on each place's owning stream for its rule.
- Feeds architecture (where each settlement stands), quests (the opening's geography), corruption (which places a zone swallows).

## Open questions

- Should a few places be deliberately off the web (the Rememberer city, hidden leafkin glades), reached only by finding them?
