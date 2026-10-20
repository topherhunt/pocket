# Workstream: town props

**Goal:** the things that make a human village read as lived-in and as belonging to its coast: wells, stalls, carts, racks, boats, fences, signs, lamps, and the work benches of the inn, alchemist, enchanter and creature handler, in each biome's regional style.

**Read first:** bible §2 (the coast), §5 (Humans: one culture, regional styles); DESIGN §29 (generated props: bench, roster, prompt rules), §43 (sealed remesh), §32 (towns), §38 (town interiors), §19 (building kit); the village concept art in `../art/architecture/village-*`; `_notes/TASKS.md` "Villages -- follow-ups" and "Human villages" (read, don't edit).

**Owns:** `tools/concept/props-mesh.json`, `design/pocket/art/props-mesh/`, `design/pocket/props/`, the town-prop entries in the §29 prop roster (`tools/props/gen/`). In engine: prop placement in `src/village/`. Architecture owns the buildings and town layout (`src/buildings/`, `src/v2/layers/towns.js`): agree the split before either edits `src/village/`.

## Deliverables, in order

1. **Prop list** (`design/pocket/props/list.md`): one shared kit plus regional variants for the six coasts (forest Nordic, swamp stilt, jungle, desert oasis, canyon adobe, snow log). Roughly ten per biome, the shared ones counted once; each with size in metres, where it stands (market, dock, doorstep, interior), and whether it varies by tint alone or needs its own mesh. Topher reviews this before any images are paid for.
2. **Mesh-source images** (`props-mesh.json`), forest coast first because the opening's village is there (bible §7). Ask Topher for each batch's budget.
3. **Move the §29 mesh step from Tripo to TRELLIS + §43 remesh**, as §29 already says it should. `tools/props/gen/` is this stream's; `tools/mesh/*` is the pipeline session's, so ask it for anything the remesh lacks.
4. **Into the village:** replace the placeholder wells, fences, drying racks and market stalls (TASKS Villages) with the generated props, one texture-array layer per tier, instanced per prop.
5. **The four shop benches** (inn, alchemist, enchanter's table, creature handler's pen) as interior props, with §38.

## Done when

The forest-coast village stands with generated props and no placeholder geometry, every biome's list has meshes Topher has seen, and the village still fits §5's budget.

## Depends on / feeds

- Depends on architecture (village layouts and styles), terrain (coast siting).
- Feeds quests (shops and places), shipwrecks (crates, barrels and rope are shared with salvage).
