# Workstream: flora

**Goal:** each biome's plant life, so a biome reads at a glance from its silhouettes: canopy, understory, ground cover and the towering trees that make landmarks.

**Read first:** bible §2 (biome table: Flora column), §1 (majesty is a budget item); DESIGN §20 (vegetation generators), §28 (tree v9), §24 (mushrooms), §29 (generated props: prompt rules), §43 (sealed remesh), §05 (the per-class LOD table); `_notes/TASKS.md` "Biome-sensitive placement rules" (read, don't edit).

**Owns:** `design/pocket/art/flora/`, `tools/concept/flora.json`, `tools/concept/flora-mesh.json`, `design/pocket/art/flora-mesh/`, `design/pocket/flora/`. In engine: new species in `src/props/` and `tools/trees/`, and the species tables and biome reads in the v2 scatters (`src/v2/render/trees.js`, `ferns.js`, `grass.js`, `mushrooms.js`, a new `bushes.js`).

## Two ways to make a plant

- **Procedural, for anything made of leaf cards** (canopies, fronds, needles, grass, palms). The seal in §43 fills a crown of cards into a blob, so these stay on the generators: tree v9, ferns, grass, the bush preset.
- **Generated solid mesh, for anything that is one closed body**: cacti, succulents, drowned and dead trunks, mangrove root masses, bristlecone trunks, glowcaps, stumps. Image → TRELLIS → §43 remesh, then the §29 LOD ladder and card. A plant can be both: a generated trunk wearing procedural foliage.

## Deliverables, in order

1. **Concept art per biome:** done, in `../art/flora/` (seven vistas and the hero plants).
2. **Species list per biome** (`design/pocket/flora/species.md`): drafted, awaiting Topher's review. Canopy, understory and ground for each surface biome plus caverns, each species routed to an existing generator, a new generator, or a generated mesh. Variety is capped by draw calls: each biome gets at most two canopy geometries and two small ones, the smalls leaning to invented plants, and everything else is a picture, tint or size on a geometry already drawn (`species.md`, the budget). There is no hero slot: landmark trees are canopy meshes at the top of a wide scale range. The forest keeps pine, a new mesh oak, ferns and one mushroom species. Name the plants creatures and peoples use (leafkin mushrooms, Bonewarden flowers, Mirefolk paddock fodder). Topher reviews this before any images are paid for.
3. **Mesh-source images** for the generated-mesh species (`flora-mesh.json`), swamp and desert first since their silhouettes differ most from the forest. Ask Topher for each batch's budget.
4. **Meshes and tiers** through TRELLIS and the remesh, judged in `/gen-prop` at the tier and texture size they ship at.
5. **New generators for the card silhouettes**, only for what TRELLIS can't reconstruct: hanging strands (canyon ladder vine, cavern roots), plus a palm if the mesh trial fails.
6. **Biome-driven scatter:** species weights, density and height range read from terrain's biome query. Biome reinterprets each candidate's existing random draws and never adds one, so a tree's identity doesn't change when a neighbour is rejected (the `_fill` invariant in `trees.js`). Start with the species-weight vector and a density multiplier only. Also the missing bush scatter (`BUSH_OVERRIDES` already exists) and keeping trees off roads.
7. **Biome blending** at borders, where forest grades into swamp and jungle into desert (bible §2 neighbours).

## Done when

A screenshot of any surface biome is recognisable without its terrain colour, and the frame budget in `DESIGN.md` still holds.

## Depends on / feeds

- Deliverables 6-7 read terrain's biome query, which has landed: `BiomeQuery(ground, n, cell).at(x, z, out?)` in `src/v3/query.js` returns the biome index (`BIOMES` in `src/v3/biomes.js`), and `out` (a `Float32Array(6)`) gets blend weights that fade over about 48 m at a border. `CoastDistance` in `src/v3/coast.js` gives metres to the sea. See DESIGN §31 step C and `../02-island.md` "For the engine". The v2 scatters can't read it until the v2 runtime boots on the island (`/?world=island`, world-map deliverable 3), which hands the boot `generate()`'s `ground`, `n` and `cell`.
- Feeds creatures (habitats, egg sites), corruption (what the goo kills looks like).
