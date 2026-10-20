# Workstream: shipwrecks

**Goal:** wrecks along every coast, from fresh hull to bare ribs, that the player can pick over for supplies that restock, and the one wreck the game opens on.

**Read first:** bible §2 (The coast), §4 (humans arrive), §7 (the opening); DESIGN §29 (generated props: image → mesh → LOD ladder, the bench `/gen-prop`), §42 (valuables), §19 §9 (texture layer rule).

**Owns:** `design/pocket/art/architecture/wreck-*`, a wreck roster in the §29 prop roster, and a new siting layer for wrecks.

This is a good first in-engine Pocket asset: it reuses a shipped pipeline, needs no rig, and the opening stands on it.

## Deliverables, in order

1. **A wreck ladder of four states:** fresh (hull whole, on its side, sails and rigging), broken (split hull, cargo spilled), old (half-buried, barnacled), ribs (keel and ribs in the sand). Concept art is in `../art/architecture/wreck-*`. Make each through §29 as one prop, or as a kit of parts (hull halves, mast, crates, barrels) if one mesh can't hold the triangle budget.
2. **Siting:** on the rocky coast (§2), in coves and on reef shelves, denser on the windward coasts. Every client sites the same wrecks from SEED, as towns do (§32).
3. **Salvage:** each wreck holds a loot roll of basics (rope, lantern oil, food, coin, sometimes an empty Pocket) that **restocks slowly**; rarely something precious (a sealed Pocket, an egg, a Builder relic). Loot data lives with §42.
4. **The opening wreck** (§7): the fresh wreck on the windward forest coast, with the survivor beside it.
5. **Wreck creatures:** no roster family lives in wrecks since the roster's restructure; agree one with the creatures stream.

## Done when

A walk along any coast passes a wreck every few hundred metres, wrecks can be looted and restock, and the opening scene stands on the fresh one.

## Open questions

- Restock rate, and whether it's per player or shared in netplay.
- Whether a wreck's age matches the era of the ship (lore hooks: a Builder-era hull would be a find).
