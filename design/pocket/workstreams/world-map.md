# Workstream: world map

**Goal:** the island as the game's world. Every place of interest sited on it by its own rule, one road web that reaches them all across rivers and round lakes, and `/` booting onto the beach by the wreck instead of the old map.

**Read first:** bible §2 (coast, biomes, progression), §5 (Where they settle), §7 (the opening); DESIGN §31 (terrain v3, step E), §32 (towns: siting), §35 (roads), §39 §2 (cave mouths and trails), §41 (labyrinths), §34 (bridges); `src/v2/layers/world-plan.js` and `scripts/bake-world-plan.mjs`.

**Owns:** `src/v2/layers/world-plan.js`, `roads.js`, `town-links.js`, `trails.js`, `names.js`, the siting half of `towns.js` (`candidates`, `planTowns`'s selection), `src/v2/caves/sites.js`, the siting in `labyrinths.js`, `scripts/bake-world-plan.mjs`, `scripts/check-roads.mjs`, and the overworld boot in `src/v2/main.js` (the room's heightmap, layers and spawn). Architecture keeps `layoutTown` and everything that stands in a town; terrain keeps `src/v3/` and the queries it exports.

## Where it stands

The old map already has all of this. `planWorld` lays towns, their names, the road web (A* on an 8 m grid, rivers bridged square across, lakes as walls, a signpost at every fork), cave mouths at cliff feet, labyrinths, and a trail from each mouth and gate to the nearest road. It is a pure function of a heightmap and a layers document, baked to `world/plan.json` at build and re-baked by the dev server when its inputs change.

v3 authors exactly those two inputs: a square heightmap through `Heightmap.fromRaw` and a layers document with its rivers and lakes (§31). But the island boots only in `/terrain-v3`, with pines and no plan, and the planners still carry the old map's assumptions: `TOWN.realZ` (the mirrored strip past the real map), towns favouring cliffs and valleys over the coast, and one 8192 m world.

## Deliverables, in order

1. **`planWorld` on the island, headless.** Run it in node on v3's generated field and doc, drop the old-map assumptions, and gate it: every place reachable from the spawn by road or trail, every river crossing bridged, nothing in the sea. This is what architecture's coastal village is waiting for.
2. **A site registry.** One list of kinds, each with its own placement rule, footprint, spacing and how it joins the web (road or trail). Towns, cave mouths and labyrinths move onto it first, unchanged. Then Pocket's kinds, each owned by the stream that builds it: coastal villages within 1 km of the sea (architecture), the opening's wreck and beach (shipwrecks, quests), aeries on peaks and mesa tops, Mirefolk stilt towns, Bonewarden halls on mountainsides, the Rememberer city's ways down (architecture), Builder ruins and the Vault at the massif (architecture), and kinds nobody has named yet, such as castles. The registry sites them all against each other so none overlap, then hands the web every one that needs a road.
3. **The island boots in the game** behind a flag (`/?world=island`): v2's overworld boot with v3's field, the plan laid against it, the spawn on the wreck's beach. The old map stays the default.
4. **The switch:** `/` boots the island and the old map moves behind its own flag, once all of the following hold:
   - terrain has baked the island (§31 step E), so boot is a tile read and not the 26 s generation;
   - the plan bakes at build from that bake, as `world/plan.json` does today;
   - the frame budget holds on the island at fbscale 1.0;
   - the gates that assert the old map (`check-towns`, `check-roads`, `check-caves`, `check-labyrinths`, `check-village`) either assert the island or are kept running against the old map on purpose.

## Done when

`/` puts you on the beach beside the fresh wreck, and every village, cave, labyrinth and settlement on the island can be walked to by road or trail.

## Depends on / feeds

- Depends on terrain for the island and its queries (`BiomeQuery` in `src/v3/query.js`, `CoastDistance` in `src/v3/coast.js`), and on each place's owning stream for its rule.
- Feeds architecture (where each settlement stands), quests (the opening's geography), corruption (which places a zone swallows).

## Open questions

- Whether the 8 m road grid holds at the island's new world size (roughly 10-12 km), or the web routes coarser first.
- Should a few places be deliberately off the web (the Rememberer city, hidden leafkin glades), reached only by finding them?
