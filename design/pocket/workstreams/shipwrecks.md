# Workstream: shipwrecks

**Goal:** wrecks along every coast, from fresh hull to bare ribs, that the player can pick over for supplies that restock, and the one wreck the game opens on.

**Read first:** bible §2 (The coast), §4 (humans arrive), §7 (the opening); `../quests/opening.md` (beats 0-7 play on this wreck); DESIGN §29 (generated props), §43 (the sealed remesh and its 2000/1000/500 LOD ladder), §42 (valuables), §19 §9 (texture layer rule); [props.md](props.md) for how a mesh manifest and paid rolls work.

**Owns:** `design/pocket/art/architecture/wreck-*`, `tools/concept/wrecks-mesh.json` and `design/pocket/art/wrecks-mesh/`, the wreck meshes in `public/gen-props/`, `src/v2/layers/wrecks.js` (layout), `src/v2/render/wrecks.js` (drawing, walker solids), `scripts/check-wrecks.mjs`, and a wreck siting pass in `planWorld` (`src/v2/layers/world-plan.js`), coordinated with the world-map stream, which owns that file. Image → TRELLIS → §43 is the pipeline session's; this stream only runs it.

The quest line's playable opening waits on deliverable 1, so it goes first.

## Deliverables, in order

1. **The opening wreck** (§7), **first pass in.** The fresh wreck lies at the opening cove `planWorld` sites (`shore0`), inside the 60 m clearing its SiteRegistry `opening` entry holds. Concept art: `../art/architecture/wreck-fresh*`. It is a kit, each part through TRELLIS and §43 (`batch-mesh.mjs --manifest wrecks-mesh`), shipped to `public/gen-props/`: two 12 m hull halves (`hull-bow`, `hull-stern`, intact end at local +x, broken end at -x), `mast-broken` (14 m), `yard-sail` (9 m), `sailcloth-heap`, `plank-debris` (two tiers; its 250-tri tier would not seal) and `sea-chest`. Crates, barrels, rope coils and grain sacks are props' `TOWN_PROPS`, shared with salvage. `layoutOpeningWreck` (layers/wrecks.js) lays the halves butted on the tideline, rolled 1.2 rad with their decks inland. The mast and yard lie up the shingle and the cargo spills seeded among them. It returns the beats' `anchors` (`hull`, `survivor` on dry ground past the bow beside a crate in the surf, `sailcloth` on the heap). `Wrecks` (render/wrecks.js) draws it on the island only, as `window.v2wrecks`: `anchors`, `loot` and walker solids. `check-wrecks.mjs` gates the layout. Open: the FLUX hulls came out upright, so the roll is the renderer's and the seal leaves no hollow hull to stand in. Both halves' breaks are mild, the bow's mildest. The mast mesh reads thick. A tier change pops (no dither). No sailcloth over the seam yet.
2. **The other three states:** broken (split hull, cargo spilled), old (half-buried, barnacled), ribs (keel and ribs in the sand), from the same kit where they can share parts.
3. **Siting:** on the rocky coast (§2), in coves and on reef shelves, denser on the windward coasts, every few hundred metres, each in the SiteRegistry clear of towns and trails. Every client sites the same wrecks from SEED (§32).
4. **Salvage:** each wreck holds a loot roll of basics (rope, lantern oil, food, coin, sometimes an empty Pocket) that **restocks slowly**; rarely something precious (a sealed Pocket, an egg, a Builder relic). Loot data lives with §42.
5. **Wreck creatures:** no roster family lives in wrecks since the roster's restructure; agree one with the creatures stream.

## Done when

A walk along any coast passes a wreck every few hundred metres, wrecks can be looted and restock, and the opening scene stands on the fresh one.

## Open questions

- Restock rate, and whether it's per player or shared in netplay.
- Whether a wreck's age matches the era of the ship (lore hooks: a Builder-era hull would be a find).
