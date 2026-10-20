# Workstream: flora

**Goal:** each biome's plant life, so a biome reads at a glance from its silhouettes: canopy, understory, ground cover and the few hero plants that make landmarks.

**Read first:** bible §2 (biome table: Flora column), §1 (majesty is a budget item); DESIGN §20 (vegetation generators), §28 (tree v9), §24 (mushrooms), §26 (voxel foliage), §22 (ground litter), §29 (generated props).

**Owns:** `design/pocket/art/flora/`, `tools/concept/flora.json`. In engine: new species extend `src/props/` and `tools/trees/`; coordinate with whoever holds them.

## Deliverables, in order

1. **Concept art per biome** (manifest `flora`): a vista of each biome's plant life, plus hero plants (strangler fig, mangrove, saguaro, bristlecone, glowcap colony).
2. **Species list per biome**, three layers each (canopy, understory, ground), with which existing generator can make it and which needs a new one. The forest is the engine's current world: keep pine, oak, birch, aspen, ferns and mushrooms.
3. **Generators for the new silhouettes**, in order of how much a biome depends on them: swamp (mangrove, drowned tree, reeds), desert (cactus, date palm, scrub), jungle (giant fern, palm, strangler fig), canyon (juniper, cliff succulents), snow (snow-laden pine), caverns (glowcaps, pale roots; §24 already has the mushroom family).
4. **Biome blending** at borders, where forest grades into swamp, jungle into desert (bible §2 neighbours).

## Done when

A screenshot of any surface biome is recognisable without its terrain colour, and the frame budget in `DESIGN.md` still holds.

## Depends on / feeds

- Depends on terrain (biome map).
- Feeds creatures (habitats, egg sites), corruption (what the goo kills looks like).

## Open questions

- Which plants the creatures and peoples use (leafkin mushrooms, Bonewarden flowers, Mirefolk paddock fodder); the flora list should name them.
