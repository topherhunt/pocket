# Workstream: architecture

**Goal:** every built place on the island, per biome: human coastal villages in six regional styles, each nonhuman people's settlements, Builder ruins, and the Vault.

**Read first:** bible §2 (coast, biomes), §4 (Builders, Vault, keystone), §5 (Where they settle); DESIGN §19 (Nordic building kit), §32 (towns), §36 (leafkin houses), §38 (interiors), §39 (caves), §40 (house wealth), §41 (palisade labyrinths).

**Owns:** `design/pocket/art/architecture/`, `tools/concept/architecture.json`. In engine: new building styles extend `src/buildings/` and `src/village/`; coordinate with whoever holds those.

## Deliverables, in order

1. **Concept art** (manifest `architecture`): a human village for each biome's coast, each people's settlement, a Builder ruin per biome, the Vault outside and its keystone chamber.
2. **Human villages, six regional styles on one culture** (§5 Humans): forest coast (the existing Nordic kit, §19), swamp shore stilt houses, jungle coast, desert oasis stucco and domes, canyon coast adobe in red rock, snow-side log halls. One building kit with regional parts, not six kits. Villages sit within 1 km of the sea (§2), so siting changes in `src/v2/layers/towns.js` too.
3. **Each people's settlement**, sited by its rule (§5): leafkin hidden (exists, §36); Windsworn aeries standing on peaks and mesa tops, visible for kilometres; Mirefolk stilt towns over water among paddocks; Bonewarden halls carved into mountainsides behind slab doors, with flower terraces; Rememberer cities deep in the caverns (§39 is the cave engine).
4. **Builder ruins**, one look across all biomes, overgrown per biome: they are where Pocket relics come from (§4) and where the leafkin say the Vault's road begins (§7).
5. **The Vault**: the door with six apex marks, and the broken keystone inside.

## Done when

Each style has art Topher has signed off, and the forest coast village and one nonhuman settlement stand in the engine.

## Depends on / feeds

- Depends on terrain (sites: coast distance, peaks, water, mountainsides), peoples (scale, materials).
- Feeds quests (places), trust (which settlement hears what).

## Open questions

- Interiors per people (§38 covers human ones).
- How far the Vault reads from across the island; it's the game's landmark.
