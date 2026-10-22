# Workstream: town props

**Goal:** the things that make a human village read as lived-in and as belonging to its coast: wells, stalls, carts, racks, boats, fences, signs, lamps, and the work benches of the inn, alchemist, enchanter and creature handler, in each biome's regional style.

**Read first:** bible §2 (the coast), §5 (Humans: one culture, regional styles); DESIGN §29 (generated props: bench, roster, prompt rules), §43 (sealed remesh), §32 (towns), §38 (town interiors), §19 (building kit); `design/pocket/props/list.md` (what exists) and `placement.md` (how it stands and draws); `_notes/TASKS.md` "Villages -- follow-ups" and "Human villages" (read, don't edit).

**Owns:** `tools/concept/props-mesh.json`, `design/pocket/art/props-mesh/`, `design/pocket/props/`, the town-prop entries in the §29 roster (`tools/props/gen/`). In engine: `src/v2/render/town-props.js` (kinds, slots, the merged draw, the walker solids), `src/v2/render/craft-fences.js` (code-built fences, gates, walls, woodpiles), and the prop side of `src/v2/render/trades.js` and `src/v2/layers/trades.js`. Architecture owns the buildings and the town layout (`src/v2/layers/towns.js`). `src/v2/render/town-interior.js` and `wrecks.js` load props through `loadLadder` but belong to their own lanes. Gates: `check-props`, `check-prop-gen`, `check-shaders`, `check-towns`, `check-town-interiors`.

## Deliverables

1. **Prop list:** in. `list.md`, 55 meshes. Open: the lore props at its foot (talisman rack, ward-charm string, glowcap lantern, the enchanter's instruments).
2. **Mesh-source images:** in for the whole list (`props-mesh.json`, 60 entries).
3. **TRELLIS + §43 remesh in place of Tripo:** in, in `tools/props/gen/batch-mesh.mjs`. DESIGN §29's step table still says Tripo. That section belongs to the pipeline lane, so tell them; don't edit it.
4. **Into the village:** in. All 60 `TOWN_PROPS` kinds are placed per town and per landing. Fences, gates, walls and woodpiles are crafted in code, and every coast has its drying rack. The props are drawn merged per site (one solid draw and one cut draw per tier, maps in a per-tier `DataArrayTexture`); `placement.md` "How they draw" has the details. Regional tints are in, canyon well included. The snow coast's frosted boat can't be a tint (a tint can only darken a map) and stays unbuilt unless it gets its own mesh.
5. **Shop benches:** in as kinds (`bench-inn-bar`, `-alchemist`, `-enchanter`, `-handler-pen`). `town-interior.js` places the indoor three.

## Left to do

- **In-game look:** partial. The game boots and renders past `TownProps` (2026-10-22), but nobody has walked into a town to check the merged props at both tiers in the real lighting. Do that first. The A-Frame repro is `tmp/merge-view-af.html` and the npm-three probe is `tmp/merge-view.html?tier=2|1`, both driven with `node tmp/shot-drive.mjs <url> <png>`.
- **Trap:** under A-Frame's three, a second load of a glb that is still loading returns a map whose `image` is null. `shippedLadder` therefore loads each source once and shares it, and `TownProps` throws, naming the kind, if any map arrives without an image. Any other lane that loads glbs in parallel (for example wrecks and interiors loading barrels) is exposed to the same trap.
- **Memory:** the CPU copy of the map arrays (~60 MB) stays in memory after the GPU upload. It could be freed once uploaded.
- **The frosted snow boat:** waiting on Topher (own mesh, or drop it).

## Done when

The forest-coast village stands with generated props and no placeholder geometry, every biome's list has meshes Topher has seen, and the village still fits §5's budget.

## Depends on / feeds

- Depends on architecture (village layouts and styles), terrain (coast siting).
- Feeds quests (shops and places), shipwrecks (crates, barrels and rope are shared with salvage).
