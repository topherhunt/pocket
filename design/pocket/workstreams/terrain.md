# Workstream: terrain and biomes

**Goal:** turn terrain v3's island into Pocket's world: climate-driven biomes with their own landforms, real trunk rivers, a rocky coast, a biome query every scatter reads, and the whole thing baked at deploy and streamed as LOD tiles.

**Read first:** bible §2 (the whole file, especially For the engine); DESIGN §31 (terrain v3, its steps A-E), §18 (the v2 engine v3 feeds), §02 (hydrology), §03 (terrain character), §39 (caves); `_notes/TASKS.md` "Biome-sensitive placement rules" (read, don't edit).

**Owns:** `src/v3/`, the bake step, the biome query (below), and terrain gates under `scripts/` (`check-v3.mjs`). The scatters that consume the query (`src/v2/render/trees.js` and its siblings) belong to flora.

## Where it stands

v3 authors the heightfield and a biome class grid; v2 renders them (§31). The biomes are Pocket's six, laid out as bible §2's diagram, and `BiomeQuery` serves them; on screen the class grid reaches only the ground tint (`GroundTint`, `src/v2/layers/ground.js`). Nothing that places things reads it yet: trees pick a species as `(rand() * variantCount) | 0` at a flat `DENSITY` 0.05 (`trees.js`), and v2's `BiomeField` (`src/v2/layers/biome.js`) is a forest-cover field, meadow to dense, not a biome. The island is about 7 km tip to tip and 24 km² of land in the unchanged 8192 m box (`coastRadius` 3000 under a soft cap at 3250 in `src/v3/island.js`, DESIGN §31 Scale).

## Deliverables, in order

1. **Grow the island** (bible §2 Scale) -- done. Topher kept `WORLD_SIZE` at 8192 m, so the island is sized to leave sea round it: 6.5-6.9 km tip to tip and 23-27 km² of land over four seeds, with 560-690 m of sea to the box edge (`check-v3` asserts over 500 m). Generate was 28 s and 1 GB at 4097² when the box was chosen. The larger boxes measured and not taken: 10240 m at 5121² (57 s, 1.5 GB) and 12288 m at 6145² (88 s, 1.5 GB).
2. **Rebiome** -- done. Snow, forest, jungle, swamp, canyon and desert, from a rain shadow (wet windward west, dry lee east) and a warmth that swings with the bearing from the massif, so the wedges radiate from the snow cap (DESIGN §31 step C). The shares follow the climate: snow 6-19% and each wedge 10-32% over four seeds. `check-v3` asserts share bands and the diagram's layout: the centroids, every wedge on the coast, and every wedge but the lowland swamp meeting the snow.
3. **The biome query** -- done. `new BiomeQuery(ground, n, cell).at(x, z, out)` in `src/v3/query.js` returns the class at the nearest texel and fills `out` (length `BIOMES.length`) with soft weights that sum to 1, blended over about 48 m. It is the one seam flora, props, towns, wrecks and corruption read. It builds in 0.5 s and holds 12.6 MB at 4097². `check-v3` asserts the sum, the class's own weight, the argmax and the shares. On the client it is built from the baked 8 m classes, whose weights are within 0.03 of the 2 m build.
4. **Landforms per biome** -- done. `shapeLandforms` in `src/v3/landforms.js` runs between the biomes and the drain (DESIGN §31 step C2): swamp low plateaus with braided channels, canyon tablelands cut by slot-to-240 m canyons with spurs and pinnacles, jungle tower hills and gorges, snow aretes and cirques; forest, desert and the 80 m coast strip keep the raw field. `check-v3` asserts each against the same island with the step off (swamp 32% under 5 deg against 6%, canyon 31% cut under the mesa, jungle the steepest class at 49% over 45 deg, snow 33% over 45 against 9%, forest and desert within a degree). It costs about 13 s at 4097² and a second 4097² generate in the gate. Open: settled terraces 6-7 m apart down the jungle gorges may read as a staircase when flown.
5. **Rivers** -- done. `carveTrunks` in `src/v3/trunks.js` runs between the landforms and the drain (DESIGN §31 step C3) and cuts four trunk valleys, 2-2.8 km from heads on the massif's snow to the sea, gorged in the jungle and canyon. The trunk with the most swamp beside its low reach splits into a two-arm delta whose arms go to the doc as river records, except an arm the trunk's own river runs down (one on seed 20260824). The desert's river cells are cut as dry washes and end the rivers that come down into them (§31 step D). `check-v3` asserts the trunk count and heads, water down 96-100% of each, the arms reaching the sea, the washes, no drawn river node on desert, and no step steeper than the island had without the trunks. The washes are not written to the doc, so scatters and the renderer cannot read them yet.
6. **Rocky coast** -- done. `shapeShore` in `src/v3/shore.js` runs between the landforms and the trunks (DESIGN §31 step C4): the sea cuts the coast back by a retreat per biome, leaving cliffs, a boulder shelf, bays, sand ramps in concave coves and sea stacks; the swamp gets mud flats instead. It only lowers land, 1.07 km² of it. `check-v3` asserts cliff height (19.3 m median 14 m inland, 27.3 m on canyon), sand share (8.8%), the low swamp shore and its flats, the shelf, 52 stacks with 49 in water, and the land cut. Open: boulders are below the coast grid's 8 m, and the waterline at a cliff foot steps 2 m. The coast-distance query for village and wreck siting is `new CoastDistance(height, n, cell).at(x, z)` in `src/v3/coast.js`, signed metres (positive inland, lake shores are not coast), an exact distance transform on an 8 m grid read bilinearly, 0.2 s to build at 4097². The bake ships its node mask, and `CoastDistance.fromMask(result.coast)` rebuilds it exactly.
7. **Bake and stream** -- done. `npm run bake:v3` (`scripts/bake-v3.mjs`, `src/v3/bake.js`, DESIGN §31 step E) writes the island to `public/world-v3/<seed>/`: the 8 m base, the class grid, the coast mask and the 1024 fine tiles, 16-bit heights (2.4 cm), 38.7 MB in 50-60 s. Deploy runs it, and it skips a bake already at this VERSION. `load()` boots from the bake first, in about 4 s, and pages its tiles by fetch; the cache and the worker are the dev path. `check-v3` round-trips a bake. Open: a field change without a VERSION bump ships the old bake, the same rule the cache has.
8. **Caverns** under every biome, deepest under the massif, using §39's cave systems.

## Done when

A map render of the baked island reads like bible §2's diagram, every biome is recognisable from its heightfield alone, the biome query is what the scatters read, and the headset boots from baked tiles.

## Feeds

Everything: every other stream sites against the biome query, the coast line and the rivers.

## Open questions

- Whether the Quest 2 can stream the baked tiles at the rungs it has, or the far LOD rungs need to get coarser. The box is unchanged, so the tile count is too; the land in it is 1.2 times what it was.
- Where the corruption zones go (corruption stream), and whether terrain needs to mark them.
