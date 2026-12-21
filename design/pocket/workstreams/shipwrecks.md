# Workstream: shipwrecks

**Goal:** wrecks along every coast, one longship hull each, that the player can pick over for supplies that restock, and the one wreck the game opens on.

**Read first:** bible §2 (The coast), §4 (humans arrive), §7 (the opening); `../quests/opening.md` (beats 0-7 play on this wreck); DESIGN §29 (generated props), §43 (the sealed remesh and its 2000/1000/500 LOD ladder), §42 (valuables), §19 §9 (texture layer rule); [props.md](props.md) for how a mesh manifest and paid rolls work.

**Owns:** `design/pocket/art/architecture/wreck-*`, `tools/concept/wrecks-mesh.json` and `design/pocket/art/wrecks-mesh/`, the wreck meshes in `public/gen-props/`, `src/v2/layers/wrecks.js` (siting, layout, salvage), `src/v2/render/wrecks.js` (drawing, walker solids, looting), `scripts/check-wrecks.mjs`, and the wreck siting pass in `planWorld` (`src/v2/layers/world-plan.js`, the world-map stream's file) with its `rockyShore` export from `src/v3/shore.js` (the terrain stream's). Image → TRELLIS → §43 is the pipeline session's; this stream only runs it.

The quest line's playable opening waits on deliverable 1, so it goes first.

## Deliverables, in order

1. **The opening wreck** (§7), **in; the mesh ships separately.** The wreck lies at the opening cove `planWorld` sites (`shore0`), inside the 60 m clearing its SiteRegistry `opening` entry holds. Concept art: `../art/architecture/wreck-fresh*`. It is one mesh, `shipwreck` (a holed Viking longship on its keel, 22 m long, 4000 triangles, a 512 px map, long axis on local +x), plus the cargo: crates, barrels, rope coils and grain sacks (props' `TOWN_PROPS`) and the `treasure-chest`. `layoutOpeningWreck` (layers/wrecks.js) lays the hull on the line through its two ends' own tidelines (the cove's shore runs oblique to the spawn's unit), settled `WRECK.sink` m, and seeds the cargo up the shingle, each piece from the tideline where it lands; nothing reaches past 26 m from the spawn, so flora's forest wall (flora.md deliverable 6) may start 30 m inland though `OPENING.clear` keeps 60 m free of mouths and buildings. It returns the beats' `anchors` (`hull`, `survivor` on dry ground past the bow beside a crate in the surf, `sailcloth` on open shingle past the stern). `Wrecks` (game/world/wrecks.js) draws it, the hull with its own 512 px map array and the cargo with the 256 px one. Open: no wreck, opening or sited, has been looked at in the browser since the single mesh went in.
2. **Other wrecks**, **in.** `layoutWreck` lays a sited wreck the same way: the one hull turned up to 0.4 rad off the shore, the cargo strewn on level ground. `check-wrecks` lays every sited wreck.
3. **Siting**, **in.** `siteWrecks` runs last in `planWorld` on the island and bakes into the plan as `wrecks`. It takes 40 m grid candidates projected onto the coastline, off the swamp, and lays each on the reef shelf seaward (ground -1.6 to -0.2 m along the hull's 40 m span) or failing that in a cove inland. It keeps the ones whose coastline is at least 0.7 `rockyShore`, spaced 500 m on the lee coast down to 220 m windward, 25 m clear of every SiteRegistry place (each wreck is listed as kind `wreck`) and 15 m off every road and trail. One more wreck, on any coast, lies 150-400 m from the opening for its beats. On the f20 bake (terrain's gentler-coast trial, which moved `OPENING.village` to [600, 1500] until it ends) that is 31 wrecks, nearly all shelf, 59 vs 28 per thousand rocky coast cells windward and lee, the promised one 277 m from the opening. `game/world/wrecks.js` draws every one, seated again on its ground when the player comes within 200 m. Every wreck's drawn pieces are merged into one mesh per map side and cut (solid, cutout) on town-props.js's material, so all wrecks cost at most four draws; a group joining or leaving re-merges, at most once a frame (draw budget: perf-ledger.md).
4. **Salvage**, **in.** Crates, barrels and treasure chests hold salvage; the numbers are in §42's Salvage and `SALVAGE`, rolled per piece by `salvageRoll` from the wreck's id. `window.v2wrecks.salvageAt(x, z, day)` and `take(x, z, day)` read and empty the piece in reach, and a taken piece restocks after 3 in-game days. Open: `SalvageLedger` is session memory until §42's loot ledger saves and shares it, and nothing in the HUD calls `take` yet (that is the inventory's).
5. **Wreck creatures**, **proposed, waiting on the creatures stream** (no creatures session was running to agree it). A coast family counted once, like Waters, since every biome's rocky coast has wrecks. The row, ready for the roster:

   `| Hulkhermit | Bilgeling (H, Water/Stone) → Hulkhermit (F, Stone/Water) | a round 0.3 m blue-grey hermit crab living in a cracked green glass bottle, big stalk eyes and one oversized pale claw / a 4 m hermit crab wearing the barnacled stern of a wrecked ship as its shell, a lantern hanging from the stern rail, one huge pale anchor-fluke claw and legs crusted with barnacles and kelp | Lives under wrecks on the rocky coast; a Hulkhermit moves house to a fresher wreck once a season | Prises open what the sea has sealed: a stuck sea chest, a jammed hatch, a barnacled Pocket | Clicks, a slow grinding of timber on rock | Siege; wet sand under a hull |`

   Spawning reads the plan's `wrecks`, which every client has.

## Gates

`node scripts/check-wrecks.mjs` (the kit's tiers, the opening layout and anchors, siting, every sited layout, salvage and restock), run after `npm run build`; `check-world-plan` and `check-world-island` cover the plan the wrecks are sited in (check-world-island's plan wall-clock and Vesthavn web failures predate the wrecks). The siting reads the coast, `rockyShore`, the biome and the ground, and the opening its water, so a terrain rebake can move wrecks: re-run check-wrecks after one.

## Done when

A walk along any coast passes a wreck every few hundred metres, wrecks can be looted and restock, and the opening scene stands on the fresh one.

## Open questions

- Whether salvage restock is shared in netplay (the loot ledger's way) or per player.
- Whether a second, older hull mesh should join (lore hook: a Builder-era hull would be a find).
