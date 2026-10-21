# Workstream: shipwrecks

**Goal:** wrecks along every coast, from fresh hull to bare ribs, that the player can pick over for supplies that restock, and the one wreck the game opens on.

**Read first:** bible §2 (The coast), §4 (humans arrive), §7 (the opening); `../quests/opening.md` (beats 0-7 play on this wreck); DESIGN §29 (generated props), §43 (the sealed remesh and its 2000/1000/500 LOD ladder), §42 (valuables), §19 §9 (texture layer rule); [props.md](props.md) for how a mesh manifest and paid rolls work.

**Owns:** `design/pocket/art/architecture/wreck-*`, `tools/concept/wrecks-mesh.json` and `design/pocket/art/wrecks-mesh/`, the wreck meshes in `public/gen-props/`, `src/v2/layers/wrecks.js` (siting, layout, salvage), `src/v2/render/wrecks.js` (drawing, walker solids, looting), `scripts/check-wrecks.mjs`, and the wreck siting pass in `planWorld` (`src/v2/layers/world-plan.js`, the world-map stream's file) with its `rockyShore` export from `src/v3/shore.js` (the terrain stream's). Image → TRELLIS → §43 is the pipeline session's; this stream only runs it.

The quest line's playable opening waits on deliverable 1, so it goes first.

## Deliverables, in order

1. **The opening wreck** (§7), **first pass in.** The fresh wreck lies at the opening cove `planWorld` sites (`shore0`), inside the 60 m clearing its SiteRegistry `opening` entry holds. Concept art: `../art/architecture/wreck-fresh*`. It is a kit, each part through TRELLIS and §43 (`batch-mesh.mjs --manifest wrecks-mesh`), shipped to `public/gen-props/`: two 12 m hull halves (`hull-bow`, `hull-stern`, intact end at local +x, broken end at -x), `mast-broken` (14 m), `yard-sail` (9 m), `sailcloth-heap`, `plank-debris` (two tiers; its 250-tri tier would not seal) and `sea-chest`. Crates, barrels, rope coils and grain sacks are props' `TOWN_PROPS`, shared with salvage. `layoutOpeningWreck` (layers/wrecks.js) lays the halves butted on the tideline, rolled 1.2 rad with their decks inland. The mast and yard lie up the shingle and the cargo spills seeded among them. It returns the beats' `anchors` (`hull`, `survivor` on dry ground past the bow beside a crate in the surf, `sailcloth` on the heap). `Wrecks` (render/wrecks.js) draws it on the island only, as `window.v2wrecks`: `anchors`, `loot` and walker solids. `check-wrecks.mjs` gates the layout. Open: the FLUX hulls came out upright, so the roll is the renderer's and the seal leaves no hollow hull to stand in. Both halves' breaks are mild, the bow's mildest. The mast mesh reads thick. A tier change pops (no dither). No sailcloth over the seam yet.
2. **The other three states**, **broken in; old and ribs wait on their meshes.** `layoutWreck` lays a broken wreck from the opening's kit: the halves split 5-14 m apart along the shore, skewed, with mast, sail, planks and cargo strewn on level ground. Old (`hull-old`, sunk 1.2 m) and ribs (`keel-ribs`) have their layouts in `AGED` and their prompts in `wrecks-mesh.json`; once their images are rolled and run through TRELLIS and §43, add them to `WRECK_KIT` and to `WRECK_STATES`, which rolls a state per setting.
3. **Siting**, **in.** `siteWrecks` runs last in `planWorld` on the island and bakes into the plan as `wrecks`. It takes 40 m grid candidates projected onto the coastline, off the swamp, and lays each on the reef shelf seaward (ground -1.6 to -0.2 m along the hull's 40 m span) or failing that in a cove inland. It keeps the ones whose coastline is at least 0.7 `rockyShore`, spaced 500 m on the lee coast down to 220 m windward, 25 m clear of every SiteRegistry place (each wreck is listed as kind `wreck`) and 15 m off every road and trail. One more wreck, on any coast, lies 150-400 m from the opening for its beats. With the August bake that is 31 wrecks, mostly shelf, twice as dense per metre of rocky coast windward as lee. `render/wrecks.js` draws every one, seated again on its ground when the player comes within 200 m.
4. **Salvage**, **in.** Crates, barrels and sea chests hold salvage; the numbers are in §42's Salvage and `SALVAGE`, rolled per piece by `salvageRoll` from the wreck's id. `window.v2wrecks.salvageAt(x, z, day)` and `take(x, z, day)` read and empty the piece in reach, and a taken piece restocks after 3 in-game days. Open: `SalvageLedger` is session memory until §42's loot ledger saves and shares it, and nothing in the HUD calls `take` yet (that is the inventory's).
5. **Wreck creatures**, **proposed, awaiting the creatures stream.** A coast family counted once, like Waters, since every biome's rocky coast has wrecks. The row, ready for the roster:

   `| Hulkhermit | Bilgeling (H, Water/Stone) → Hulkhermit (F, Stone/Water) | a round 0.3 m blue-grey hermit crab living in a cracked green glass bottle, big stalk eyes and one oversized pale claw / a 4 m hermit crab wearing the barnacled stern of a wrecked ship as its shell, a lantern hanging from the stern rail, one huge pale anchor-fluke claw and legs crusted with barnacles and kelp | Lives under wrecks on the rocky coast; a Hulkhermit moves house to a fresher wreck once a season | Prises open what the sea has sealed: a stuck sea chest, a jammed hatch, a barnacled Pocket | Clicks, a slow grinding of timber on rock | Siege; wet sand under a hull |`

   Spawning reads the plan's `wrecks`, which every client has.

## Done when

A walk along any coast passes a wreck every few hundred metres, wrecks can be looted and restock, and the opening scene stands on the fresh one.

## Open questions

- Whether salvage restock is shared in netplay (the loot ledger's way) or per player.
- Whether a wreck's age matches the era of the ship (lore hooks: a Builder-era hull would be a find).
