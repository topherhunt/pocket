# Workstream: flora

**Goal:** each biome's plant life, so a biome reads at a glance from its silhouettes: canopy, understory, ground cover and the towering trees that make landmarks.

**Read first:** bible §2 (biome table: Flora column), §1 (majesty is a budget item); DESIGN §20 (vegetation generators), §28 (tree v9), §24 (mushrooms), §29 (generated props: prompt rules), §43 (sealed remesh), §05 (the per-class LOD table); `_notes/TASKS.md` "Biome-sensitive placement rules" (read, don't edit).

**Owns:** `design/pocket/art/flora/`, `tools/concept/flora.json`, `tools/concept/flora-mesh.json`, `tools/concept/flora-tiles.json`, `design/pocket/art/flora-mesh/`, `design/pocket/art/flora-tiles/`, `design/pocket/flora/`. In engine: new species in `src/props/` and `tools/trees/`, and the species tables and biome reads in the v2 scatters (`src/v2/render/flora.js`, `ferns.js`, `grass.js`, `mushrooms.js`, a new `bushes.js`). `trees.js` is a deprecated re-export of `flora.js`, kept so old importers resolve.

## Two ways to make a plant

- **Procedural, for the thin repeated beds** (grass, ferns, hanging strands) and the pine, which stay on the generators.
- **Generated solid mesh for everything else, trees included**: image → TRELLIS → §43 remesh, then the §29 LOD ladder and card. Crowns are solid, not alpha leaf cards, for the Quest's fill cost; `species.md` "Routes" says how they stay realistic. `tools/trees/flora-mesh.mjs` drives it.

## Deliverables, in order

1. **Concept art per biome:** done, in `../art/flora/` (seven vistas and the hero plants).
2. **Species list per biome** (`design/pocket/flora/species.md`): signed off. Canopy, understory and ground for each surface biome plus caverns, each species routed to an existing generator, a new generator, or a generated mesh. Variety is capped by draw calls: each biome gets at most two canopy geometries and two small ones, the smalls leaning to invented plants, and everything else is a picture, tint or size on a geometry already drawn (`species.md`, the budget). There is no hero slot: landmark trees are canopy meshes at the top of a wide scale range. The forest keeps pine, a new mesh oak, ferns and one mushroom species. Name the plants creatures and peoples use (leafkin mushrooms, Bonewarden flowers, Mirefolk paddock fodder). Topher reviews this before any images are paid for.
3. **Mesh-source images** for the generated-mesh species (`flora-mesh.json`): done, realistic style, two per species.
4. **Meshes and tiers** through TRELLIS and the remesh (`tools/trees/flora-mesh.mjs`, tiers per `slot`): first pass done. Solid plants pass; trees keep their meshed wood and take procedural foliage, tiled textures or fruit cards (`species.md`, "First mesh pass"), reviewed in `tmp/flora-review.html`.
5. **New generators for the card silhouettes**, only for what TRELLIS can't reconstruct: hanging strands (canyon ladder vine, cavern roots), plus a palm if the mesh trial fails.
6. **Biome-driven scatter:** landed. `Flora` (`src/v2/render/flora.js`) plants every tree on `/v2`: the old world's pine by `layers/forest.js`, and on the island the pine plus the flora bank by `ISLAND`, a class table per biome (density, slope limit, species ramps by altitude and coast distance, so oak takes pine with height, snow is pines only (the pine, and bristlecone with height), and a few palms reach low coasts of forest, swamp and canyon). The island's draws come off their own `lawRand` stream, so the old world's trees don't move and a tree's identity doesn't depend on its neighbours. Ferns and grass stay their own renderers, but on the island they take `Flora.undergrowthAt` (UNDERGROWTH by biome share, zero at sea) as a per-candidate keep and its coast in place of their old-world `minElev`. Each species sways by `FLORA_FORM.wind` (zero for the stiff ones), one material per wind form. Every far card, the flora's singles and clumps included, is a picture in the one `LitterCards` pool; the island claims `FLORA_POOL_CARDS` more (about 29k of 32768 used at the cove). A teleport calls `keepUp` on trees, ferns and grass, growing the landing's tiles before its first frame. Still open: the bush scatter (`BUSH_OVERRIDES` exists), a desert tree, the lanternfruit glow, and rocks' own keepUp. **The view inland from the opening cove** (bible §7) is the first place this is judged: dense, lush, beautiful and foreboding, a wall of trees you can't see into, with no open clearing (Topher, 2026-10-21). The wreck reaches at most about 26 m from the spawn, all on the shingle, so the wall can start about 30 m inland of it; `OPENING.clear` (60 m) keeps only cave mouths and buildings away, not trees.
7. **Biome blending** at borders, where forest grades into swamp and jungle into desert (bible §2 neighbours). The scatter already picks its class off the BiomeQuery's ~48 m blend weights, so borders intermix; what's left is judging it on screen.

## Done when

A screenshot of any surface biome is recognisable without its terrain colour, and the frame budget in `DESIGN.md` still holds.

## Depends on / feeds

- Deliverables 6-7 read terrain's biome query, which has landed: `BiomeQuery(ground, n, cell).at(x, z, out?)` in `src/v3/query.js` returns the biome index (`BIOMES` in `src/v3/biomes.js`), and `out` (a `Float32Array(6)`) gets blend weights that fade over about 48 m at a border. `CoastDistance` in `src/v3/coast.js` gives metres to the sea. See DESIGN §31 step C and `../02-island.md` "For the engine". `v2/main.js` hands both to `Flora` from the island bake (`islandBake.biomes`, `.coast`).
- Feeds creatures (habitats, egg sites), corruption (what the goo kills looks like).
