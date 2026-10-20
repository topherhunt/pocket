# Workstream: terrain and biomes

**Goal:** turn terrain v3's island into Pocket's: climate-driven biomes with their own landforms, real trunk rivers, a rocky coast, and the whole thing baked at deploy and streamed as LOD tiles.

**Read first:** bible §2 (the whole file, especially For the engine); DESIGN §31 (terrain v3, its steps A-E), §02 (hydrology), §03 (terrain character), §39 (caves).

**Owns:** `src/v3/`, the bake step, and terrain gates under `scripts/`.

## Deliverables, in order

1. **Grow the island to 7-8 km across** (bible §2 Scale): `coastRadius` from 2500 m to about 3500-3750 m, and `WORLD_SIZE` from 8192 m to whatever keeps sea round it (roughly 10-12 km). Measure what that costs in texels, generate time and memory before the rest, since everything downstream sites against it.
2. **Rebiome:** shares follow the climate rather than v3's equal sevenths; the surface set is forest, swamp, jungle, desert, canyon, snow (drop plains); the layout follows bible §2's rain-shadow diagram, with the massif and the Vault at the centre.
3. **Landforms per biome:** swamp flattened into low broad plateaus with braided channels; canyon cut into mesas, buttes, pinnacles and slot canyons (the scarp operator and the cliffs pass are the start); jungle steep hills and gorges; snow jagged peaks and cirques.
4. **Rivers:** a few trunk rivers from the massif to the sea, a delta in the swamp, dry washes in the desert. v3's longest river is 1.0 km.
5. **Rocky coast:** headlands, stacks, boulder shelves, a little sand in coves (bible §2).
6. **Bake and stream:** generate at development time, ship LOD heightmap tiles as swappable assets (v3 step E); the 26 s boot-time generation stays a dev tool.
7. **Caverns** under every biome, deepest under the massif, using §39's cave systems.

## Done when

A map render of the baked island reads like bible §2's diagram, every biome is recognisable from its heightfield alone, and the headset boots from baked tiles.

## Feeds

Everything: every other stream sites against the biome map, the coast line and the rivers.

## Open questions

- Whether the Quest 2 can stream an island twice the area (the bake's tile count roughly doubles), or the far LOD rungs need to get coarser.
- Where the corruption zones go (corruption stream), and whether terrain needs to mark them.
