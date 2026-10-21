# Workstream: shipwrecks

**Goal:** wrecks along every coast, from fresh hull to bare ribs, that the player can pick over for supplies that restock, and the one wreck the game opens on.

**Read first:** bible §2 (The coast), §4 (humans arrive), §7 (the opening); `../quests/opening.md` (beats 0-7 play on this wreck); DESIGN §29 (generated props), §43 (the sealed remesh and its 2000/1000/500 LOD ladder), §42 (valuables), §19 §9 (texture layer rule); [props.md](props.md) for how a mesh manifest and paid rolls work.

**Owns:** `design/pocket/art/architecture/wreck-*`, `tools/concept/wrecks-mesh.json`, the wreck meshes in `public/`, and a wreck siting pass in `planWorld` (`src/v2/layers/world-plan.js`), coordinated with the world-map stream, which owns that file. Image → TRELLIS → §43 is the pipeline session's; this stream only runs it.

The quest line's playable opening waits on deliverable 1, so it goes first.

## Deliverables, in order

1. **The opening wreck** (§7): the fresh wreck (hull whole, on its side, sails and rigging) at the opening cove `planWorld` already sites (`shore0`), registered in its SiteRegistry, with room beside it for the survivor (peoples) and the beat triggers (quests). Concept art: `../art/architecture/wreck-fresh*`. A 20-30 m hull seen from a metre away won't hold in one 2000-triangle mesh: make it a kit, each part through TRELLIS and §43. The seal fills meshes solid, so the hull is not walked into. The kit's images are in `wrecks-mesh.json` (unpaid): two 12 m hull halves on their sides, each with a splintered midship end so the fresh wreck butts them (a sailcloth over the seam) and the broken one pulls them apart, a snapped mast, a yard with its furled sail, a sailcloth heap, plank debris and a sea chest. Crates, barrels and rope coils are props' (`public/gen-props/`), shared with salvage. `tools/props/gen/batch-mesh.mjs` reads only `props-mesh.json`, so running the kit through it needs a manifest argument from the props stream.
2. **The other three states:** broken (split hull, cargo spilled), old (half-buried, barnacled), ribs (keel and ribs in the sand), from the same kit where they can share parts.
3. **Siting:** on the rocky coast (§2), in coves and on reef shelves, denser on the windward coasts, every few hundred metres, each in the SiteRegistry clear of towns and trails. Every client sites the same wrecks from SEED (§32).
4. **Salvage:** each wreck holds a loot roll of basics (rope, lantern oil, food, coin, sometimes an empty Pocket) that **restocks slowly**; rarely something precious (a sealed Pocket, an egg, a Builder relic). Loot data lives with §42.
5. **Wreck creatures:** no roster family lives in wrecks since the roster's restructure; agree one with the creatures stream.

## Done when

A walk along any coast passes a wreck every few hundred metres, wrecks can be looted and restock, and the opening scene stands on the fresh one.

## Open questions

- Restock rate, and whether it's per player or shared in netplay.
- Whether a wreck's age matches the era of the ship (lore hooks: a Builder-era hull would be a find).
