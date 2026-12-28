# Workstream: architecture

**Goal:** every built place on the island, per biome: human coastal villages in six regional styles, each nonhuman people's settlements, Builder ruins, and the Vault.

**Read first:** bible §2 (coast, biomes), §4 (Builders, Vault, keystone), §5 (Where they settle); DESIGN §19 (building kit), §32 (towns), §38 (interiors), §36 (leafkin houses), §39 (caves), §40 (house wealth), §41 (palisade labyrinths), §43 (sealed remesh), §09 (the texture-layer rule).

**Owns:** `design/pocket/art/architecture/`, `tools/concept/architecture.json`, `tools/concept/architecture-mesh.json`, `design/pocket/art/architecture-mesh/`, `design/pocket/architecture/`. In engine: `src/buildings/`, the layout half of `src/v2/layers/towns.js` (`layoutTown`, the style ladders; world-map owns `candidates` and `planTowns`'s selection), `src/v2/render/towns.js` and `src/v2/rooms/town-interior.js`. Props places its things through `src/village/`: agree the split before either edits there.

**The principle (Topher):** buildings look lopsided, ramshackle and flared out, never boring straight lines, and get their charm under 500 triangles. See `../architecture/styles.md` § The principle.

## Two ways to make a building

- **Kit buildings (§19) are being replaced by generated ones** (`../00-requirements.md` "Buildings have character"), and every door can be entered ("Every door can be entered"). §38 rolls an interior from a kit building's own `plan.js` plan; a generated mesh has no plan and no inside, and §43's seal fills hollow rooms solid, so its interior needs another source, still to be designed. For what remains on the kit: the six regional styles are new wall styles, roof kinds, parts and texture layers in the kit's grammar, each layer earning itself under §09's rule (`PLASTER` already exists; adobe, stucco, domes and stilts are the new work).
- **Generated meshes for the solid things a building wears or a place is made of**: carved posts and lintels, totems, Builder ruin fragments and statuary, the Vault door and keystone, an aerie's nest-mass, a Bonewarden hall's slab door and facade. Image → TRELLIS → §43 remesh, on the same rules as props.

## Deliverables, in order

1. **Concept art:** done, in `../art/architecture/` (six coastal villages, each people's settlement, two Builder ruins, the Vault outside and its keystone).
2. **The forest coast village**, first because the opening ends there (bible §7): today's Nordic kit and §32 towns, re-sited onto the coast. **The target per biome is two or three human villages and two or three settlements of its own people** (deliverable 5). The human villages stand 0-1 km from the sea, except snow's, which are inland; siting them is world-map's. Sited headlessly today: `planTowns({ coast, biome })` takes terrain's `CoastDistance.at` (`src/v3/coast.js`) and `BiomeQuery` (`src/v3/query.js`) and takes `TOWN.site.island.perBiome` towns in each biome, and `scripts/check-world-island.mjs` gates the count and the coast rule on the baked island (~6 s, ~650 MB, in `npm run check`). Booting the island with towns is world-map's (its deliverables 1 and 3). Still to do: the opening's village 1-1.5 km along the shore from the wreck with an inn, alchemist, enchanter and creature handler (`../quests/opening.md`, proposal).
3. **Style sheet:** `../architecture/styles.md`, direction agreed: biome sets style, pantile out of the forest (done in `ROOFS_BY_PRESTIGE`), order below.
4. **The other five human styles** in the kit, one at a time at today's character strength (Topher chose column A of `../architecture/ramshackle-review.png`), each judged in `gen-building.html`: snow log halls, swamp stilt houses, jungle thatch huts and canyon adobe (built, awaiting Topher's review: `../architecture/snow-review.png`, `../architecture/swamp-review.png`, `../architecture/jungle-review.png`, `../architecture/canyon-review.png`; canyon's terraced siting still to do), desert adobe and domes.
5. **One nonhuman settlement in engine**, sited by its people's rule (§5), toward two or three per biome. Windsworn aeries on peaks and mesa tops are the likely first, since they're visible for kilometres and mostly solid. Then Mirefolk dugout towns in the swamp's ground, Bonewarden halls behind slab doors with flower terraces, and Rememberer cities in the caverns (§39). Leafkin glades exist (§36).
6. **Builder ruins**, one look across all biomes, overgrown per biome: they are where Pocket relics come from (§4) and where the leafkin say the Vault's road begins (§7).
7. **The Vault:** the door with six apex marks, and the broken keystone inside.

## Done when

Each style has art Topher has signed off, and the forest coast village and one nonhuman settlement stand in the engine.

## Depends on / feeds

- Depends on terrain (coast distance, peaks, water, mountainsides), peoples (scale of doors and rooms, materials).
- Feeds props (where things stand), quests (places), trust (which settlement hears what). Agreed with props: architecture owns town layout (`towns.js`), props owns `src/village/`; when props is ready, `layoutTown` hands it a slot list (kind, position, yaw, footprint radius, regional style, owning building for doorsteps).

## Open questions

- Interiors per people: §38 covers human houses only. Which nonhuman settlements can be entered, and do they get their own interior roll?
- Whether nonhuman buildings use the kit grammar at all, or are generated meshes with an interior authored per building.
- How far the Vault reads from across the island; it's the game's landmark.
