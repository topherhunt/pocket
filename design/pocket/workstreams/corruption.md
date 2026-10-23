# Workstream: corruption

**Goal:** the red-black goo, its zones and seeds and Guardians, and the visible recession as the player clears them (bible §7 goal 2).

**Read first:** bible §4 (what the Corruption is, testimony), §6 (corrupted creatures), §7 (the three goals); DESIGN §05 (rendering), §07 (terrain material); then [../systems/corruption.md](../systems/corruption.md), which holds every number and finding below.

**Owns:** `design/pocket/systems/corruption.md`, `src/pocket/corruption.js`, `src/v2/render/corruption.js` (`GooLook`), `scripts/check-pocket-corruption.mjs` (in `npm run check-pocket`). Shared, and touched only for the goo: `src/lighting.js` `patch`'s `goo` option, and in `src/v2/main.js` the `gooLook` setup after `new Water`, the island's `planIslandCorruption` call after `siteCaves`, `gooLook.update` in the frame loop, and the `goo:` options on the plain terrain rung and the plant and rock patches. Flora's island renderer passes `goo: gooLook.shader('stain')` to its own patches (agreed with the flora session).

## Deliverables, in order

1. **Zone plan** -- in. `planCorruption` sites 4-6 zones per surface biome from SEED, each with a seed, a Guardian base and a depth field. The goo holds 15% of each biome's land (Topher 2026-10-23: zones a quarter of their first size, about five a biome, sizes varying) and bleeds a little past biome borders (Topher: suppressed, not stopped). `planCavernZones` corrupts 3-6 of the deepest cave systems, the island's fiercest ground (Topher), and `caveGoo` gives each cave's depth from mouth to seed. The island boot plans the surface zones (about 0.25 s); nothing plans the cavern zones in the game yet. Gate: `check-pocket-corruption`, all ok on the 2026-10-21 bake.
2. **The look** -- partial. In: the ground film with ragged edges and per-fragment pulsing veins (verified in shots), the stain on plants and rocks, and the read from a distance (a black blanket under a rust-dark canopy). Left:
   - **Water bug:** inside a zone the water still reads blue or pale in shots. The cause isn't found; systems doc "The look" has the next steps.
   - Measure the cost on Quest 2.
   - The cavern look, which needs the cave renderer to lay `caveGoo` depths on walls and floors.
   - The Guardians' bodies, designed in the systems doc and to be built with the creatures stream.
   - A gate for `GooLook.recede`'s encoding.
3. **Clearing** -- not started. Fight to the seed, defeat the Guardian, carry the seed to the Vault. The zone then recedes visibly (`v2goo.recede(zone, progress)` already plays it back) and stays cleared for every peer: that needs the progress in the room's netplay state.
4. **Pressure** -- not started. Whether zones spread over time, and whether Pocket use nearby speeds them (§4's true piece says it strains the seal).

## Done when

One forest zone can be entered, fought through and cleared, and the goo recedes.

## Depends on

Terrain (biome map, the island bake), creatures (Guardian bases and bodies), flora (the stain on Flora's materials), caves (the cavern look).

## Open questions

- Does spread tie to the players' Pocket use? It would make the game's irony (§4) mechanical rather than only told.
- Where in netplay does a zone's clearing progress live?
