# Workstream: corruption

**Goal:** the red-black goo, its zones and seeds and Guardians, and the visible recession as the player clears them (bible §7 goal 2).

**Read first:** bible §4 (what the Corruption is, testimony), §6 (corrupted creatures), §7 (the three goals); DESIGN §05 (rendering), §07 (terrain material); then [../systems/corruption.md](../systems/corruption.md), which holds every number and finding below.

**Owns:** `design/pocket/systems/corruption.md`, `src/pocket/corruption.js`, `src/v2/render/corruption.js` (`GooLook`), `scripts/check-pocket-corruption.mjs`, `src/pocket/clearing.js`, `src/pocket/vault.js`, `src/v2/zone-clearing.js` and their gates `check-pocket-clearing.mjs` and `check-pocket-vault.mjs` (all in `npm run check-pocket`). Shared, and touched only for the goo: `src/lighting.js` `patch`'s `goo` option, and in `src/v2/main.js` the `gooLook` setup after `new Water`, the island's `planIslandCorruption` call after `siteCaves`, `gooLook.update` in the frame loop, and the `goo:` options on the plain terrain rung and the plant and rock patches. Flora's island renderer passes `goo: gooLook.shader('stain')` to its own patches (agreed with the flora session).

## Deliverables, in order

1. **Zone plan** -- in. `planCorruption` sites 4-6 zones per surface biome from SEED, each with a seed, a Guardian base and a depth field. The goo holds 15% of each biome's land, a v3 sizing that v5 replaces with about 30% of rooms wholly corrupted plus zones of 1-3 glades set by the room plan (`00-requirements.md` Corruption). It bleeds a little past biome borders (Topher: suppressed, not stopped). `planCavernZones` corrupts 3-6 of the deepest cave systems, the island's fiercest ground (Topher), and `caveGoo` gives each cave's depth from mouth to seed. The island boot plans the surface zones (about 0.25 s); nothing plans the cavern zones in the game yet. Gate: `check-pocket-corruption`, all ok on the 2026-10-21 bake.
2. **The look** -- partial. In: the ground film with ragged edges and per-fragment pulsing veins (verified in shots), the stain on plants and rocks, and the read from a distance (a black blanket under a rust-dark canopy). Left:
   - **Water bug:** inside a zone the water still reads blue or pale in shots. The cause isn't found; systems doc "The look" has the next steps.
   - Measure the cost on Quest 2.
   - The cavern look, which needs the cave renderer to lay `caveGoo` depths on walls and floors.
   - The Guardians' bodies, designed in the systems doc and to be built with the creatures stream.
   - A gate for `GooLook.recede`'s encoding.
3. **Clearing** -- in. Wild creatures in an uncleared zone are stronger and hostile, a Guardian guards the seed at the heart, beating it lets her lift the seed, and pouring the seed into the well in the Vault's hall (after the keystone's reveal) recedes the zone (`v2goo.recede`), saved with the game and shared with peers through the `taken` registry. The Vault is sited, drawn and furnished (`src/pocket/vault.js`). Rules and numbers: systems doc, Clearing.
4. **Pressure** -- in, minimal and deterministic: a zone's pressure step rises with world time, with fights fought in it and once after the door's flare, and raises its wild creatures and its Guardian. Zones do not spread.

## Done when

One forest zone can be entered, fought through and cleared, and the goo recedes. Met: a zone is entered, its Guardian beaten, its seed carried to the Vault and the goo recedes, headless in the sim (`journey` with `finale`) and wired in the game.

## Depends on

Terrain (biome map, the island bake), creatures (Guardian bases and bodies), flora (the stain on Flora's materials), caves (the cavern look).

## Open questions

- Does spread tie to the players' Pocket use? Pressure counts fights fought in a zone as its stand-in (systems doc, Clearing); zones do not spread.
- Corrupt fights are solo (not shared in netplay), and the cavern zones are plan-only: no Guardian or seed is placed in a corrupted cave.
