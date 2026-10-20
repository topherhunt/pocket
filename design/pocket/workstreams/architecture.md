# Workstream: architecture

**Goal:** every built place on the island, per biome: human coastal villages in six regional styles, each nonhuman people's settlements, Builder ruins, and the Vault.

**Read first:** bible §2 (coast, biomes), §4 (Builders, Vault, keystone), §5 (Where they settle); DESIGN §19 (building kit), §32 (towns), §38 (interiors), §36 (leafkin houses), §39 (caves), §40 (house wealth), §41 (palisade labyrinths), §43 (sealed remesh), §09 (the texture-layer rule).

**Owns:** `design/pocket/art/architecture/`, `tools/concept/architecture.json`, `tools/concept/architecture-mesh.json`, `design/pocket/art/architecture-mesh/`, `design/pocket/architecture/`. In engine: `src/buildings/`, `src/v2/layers/towns.js` (siting and layout) and `src/v2/rooms/town-interior.js`. Props places its things through `src/village/`: agree the split before either edits there.

## Two ways to make a building

- **Enterable buildings stay on the kit (§19).** Every town building can be entered, and §38 rolls its interior from the building's own `plan.js` plan: rooms, stairs and windows come from the plan's masses and roof. A generated mesh has no plan and no inside, and §43's seal fills hollow rooms solid. So the six regional styles are new wall styles, roof kinds, parts and texture layers in the kit's grammar, each layer earning itself under §09's rule (`PLASTER` already exists; adobe, stucco, domes and stilts are the new work).
- **Generated meshes for the solid things a building wears or a place is made of**: carved posts and lintels, totems, Builder ruin fragments and statuary, the Vault door and keystone, an aerie's nest-mass, a Bonewarden hall's slab door and facade. Image → TRELLIS → §43 remesh, on the same rules as props.

## Deliverables, in order

1. **Concept art:** done, in `../art/architecture/` (six coastal villages, each people's settlement, two Builder ruins, the Vault outside and its keystone).
2. **The forest coast village**, first because the opening ends there (bible §7): today's Nordic kit and §32 towns, re-sited onto the coast. Villages sit within 1 km of the sea (§2), which `planTowns` doesn't consider yet: it favours water within 220 m, cliffs and valleys. Read terrain's coast-distance query rather than computing one. **Blocked twice.** The query: agreed with terrain as `coastDistanceAt(x, z)`, metres, positive inland, negative at sea, from a baked ~8 m grid in a v3 query module beside `biomeAt`; terrain is bringing it forward after the island reshape and rebiome. Until the client boots the island with towns, the village is sited and gated headlessly (planTowns on the v3 heightfield in a script). The boot: towns run only on the old v2 map (`world-plan.js`) and the v3 island boots in `src/v3/main.js` with none; that work belongs to no stream yet and is Topher's to assign. Quests' opening (`../quests/opening.md`, proposal) wants this village 1-1.5 km along the shore from the wreck, with an inn, alchemist, enchanter and creature handler.
3. **Style sheet:** drafted in `../architecture/styles.md`, awaiting Topher's review before the kit grows.
4. **The other five human styles** in the kit, one at a time, each judged in `gen-building.html`: swamp stilt houses, desert oasis stucco and domes, canyon adobe, snow log halls, jungle coast.
5. **One nonhuman settlement in engine**, sited by its people's rule (§5). Windsworn aeries on peaks and mesa tops are the likely first, since they're visible for kilometres and mostly solid. Then Mirefolk stilt towns over water, Bonewarden halls behind slab doors with flower terraces, and Rememberer cities in the caverns (§39). Leafkin glades exist (§36).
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
