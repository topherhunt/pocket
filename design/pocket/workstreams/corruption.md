# Workstream: corruption

**Goal:** the red-black goo, its zones and seeds and Guardians, and the visible recession as the player clears them (bible §7 goal 2).

**Read first:** bible §4 (what the Corruption is, testimony), §6 (corrupted creatures), §7 (the three goals); DESIGN §05 (rendering), §07 (terrain material).

**Owns:** `design/pocket/systems/corruption.md`, `src/pocket/corruption.js`, `scripts/check-pocket-corruption.mjs` (in `npm run check-pocket`), and the goo's rendering.

## Deliverables, in order

1. **Zone plan** -- done. `planCorruption` sites 3-6 zones per surface biome from SEED, each with a seed, a Guardian base and a depth field, and the goo holds half of each biome's land. `planCavernZones` corrupts 3-6 of the deepest cave systems. The island boot plans the surface zones (systems/corruption.md).
2. **The look** -- surface drafted: goo on ground, plants and water, and the edge from a distance (systems/corruption.md "The look"). Still open: its cost measured on Quest 2, the cavern look, and the Guardians' bodies (designed, for the creatures stream).
3. **Clearing:** fight to the seed, defeat the Guardian, carry the seed to the Vault; the zone recedes visibly and stays cleared for every peer.
4. **Pressure:** whether zones spread over time, and whether Pocket use nearby speeds them (§4's true piece says it strains the seal).

## Done when

One forest zone can be entered, fought through and cleared, and the goo recedes.

## Depends on

Terrain (biome map), creatures (Guardian bases), flora (what the goo does to plants).

## Open questions

- Does spread tie to the players' Pocket use? It would make the game's irony (§4) mechanical rather than only told.
