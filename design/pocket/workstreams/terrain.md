# Workstream: terrain and biomes

**Goal:** turn terrain v3's island into Pocket's world: climate-driven biomes with their own landforms, real trunk rivers, a rocky coast, a biome query every scatter reads, and the whole thing baked at deploy and streamed as LOD tiles.

**Read first:** bible §2 (the whole file, especially For the engine); DESIGN §31 (terrain v3, its steps A-E), §18 (the v2 engine v3 feeds), §02 (hydrology), §03 (terrain character), §39 (caves); `_notes/TASKS.md` "Biome-sensitive placement rules" (read, don't edit).

**Owns:** `src/v3/`, the bake step, the biome query (below), and terrain gates under `scripts/` (`check-v3.mjs`). The scatters that consume the query (`src/v2/render/trees.js` and its siblings) belong to flora.

## Where it stands

v3 authors the heightfield and a biome class grid; v2 renders them (§31). The biomes are Pocket's six, laid out as bible §2's diagram, and `BiomeQuery` serves them; on screen the class grid reaches only the ground tint (`GroundTint`, `src/v2/layers/ground.js`). Nothing that places things reads it yet: trees pick a species as `(rand() * variantCount) | 0` at a flat `DENSITY` 0.05 (`trees.js`), and v2's `BiomeField` (`src/v2/layers/biome.js`) is a forest-cover field, meadow to dense, not a biome. The island is about 7 km tip to tip and 24 km² of land in the unchanged 8192 m box (`coastRadius` 3000 under a soft cap at 3250 in `src/v3/island.js`, DESIGN §31 Scale).

## Deliverables, in order

1. **Grow the island** (bible §2 Scale) -- done. Topher kept `WORLD_SIZE` at 8192 m, so the island is sized to leave sea round it: 6.5-6.9 km tip to tip and 23-27 km² of land over four seeds, with 560-690 m of sea to the box edge (`check-v3` asserts over 500 m). Generate is 28 s and 1 GB at 4097². The larger boxes measured and not taken: 10240 m at 5121² (57 s, 1.5 GB) and 12288 m at 6145² (88 s, 1.5 GB).
2. **Rebiome** -- done. Snow, forest, jungle, swamp, canyon and desert, from a rain shadow (wet windward west, dry lee east) and a warmth that swings with the bearing from the massif, so the wedges radiate from the snow cap (DESIGN §31 step C). The shares follow the climate: snow 6-19% and each wedge 10-32% over four seeds. `check-v3` asserts share bands and the diagram's layout: the centroids, every wedge on the coast, and every wedge but the lowland swamp meeting the snow.
3. **The biome query** -- done. `new BiomeQuery(ground, n, cell).at(x, z, out)` in `src/v3/query.js` returns the class at the nearest texel and fills `out` (length `BIOMES.length`) with soft weights that sum to 1, blended over about 48 m. It is the one seam flora, props, towns, wrecks and corruption read. It builds in 0.5 s and holds 12.6 MB at 4097². `check-v3` asserts the sum, the class's own weight, the argmax and the shares. Like the coast grid, it is built from `generate`'s output for now, and the bake should ship it.
4. **Landforms per biome:** swamp flattened into low broad plateaus with braided channels; canyon cut into mesas, buttes, pinnacles and slot canyons (the scarp operator and the cliffs pass are the start); jungle steep hills and gorges; snow jagged peaks and cirques.
5. **Rivers:** a few trunk rivers from the massif to the sea, a delta in the swamp, dry washes in the desert. v3's longest river is 2.1 km.
6. **Rocky coast:** headlands, stacks, boulder shelves, a little sand in coves (bible §2). The coast-distance query for village and wreck siting is in: `new CoastDistance(height, n, cell).at(x, z)` in `src/v3/coast.js`, signed metres (positive inland, lake shores are not coast), an exact distance transform on an 8 m grid read bilinearly, 0.2 s to build at 4097². It is built from `generate`'s field for now; the bake should ship its grid.
7. **Bake and stream:** generate at development time, ship LOD heightmap tiles as swappable assets (v3 step E); the 28 s boot-time generation stays a dev tool.
8. **Caverns** under every biome, deepest under the massif, using §39's cave systems.

## Done when

A map render of the baked island reads like bible §2's diagram, every biome is recognisable from its heightfield alone, the biome query is what the scatters read, and the headset boots from baked tiles.

## Feeds

Everything: every other stream sites against the biome query, the coast line and the rivers.

## Open questions

- Whether the Quest 2 can stream the baked tiles at the rungs it has, or the far LOD rungs need to get coarser. The box is unchanged, so the tile count is too; the land in it is 1.2 times what it was.
- Where the corruption zones go (corruption stream), and whether terrain needs to mark them.
