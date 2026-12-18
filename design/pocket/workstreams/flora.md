# Workstream: flora

**Goal:** each biome's plant life, so a biome reads at a glance from its silhouettes: canopy, understory, ground cover and the towering trees that make landmarks.

**Read first:** bible §2 (biome table: Flora column), §1 (majesty is a budget item); DESIGN §20 (vegetation generators), §28 (tree v9), §24 (mushrooms), §29 (generated props: prompt rules), §43 (sealed remesh), §05 (the per-class LOD table); `_notes/TASKS.md` "Biome-sensitive placement rules" (read, don't edit).

**Owns:** `design/pocket/art/flora/`, `tools/concept/flora.json`, `tools/concept/flora-mesh.json`, `tools/concept/flora-tiles.json`, `design/pocket/art/flora-mesh/`, `design/pocket/art/flora-tiles/`, `design/pocket/flora/`. In engine: new species in `src/props/` and `tools/trees/`, and the species tables and biome reads in the v2 scatters (`src/v2/render/flora.js`, `ferns.js`, `grass.js`, `mushrooms.js`, a new `bushes.js`). `trees.js` is a deprecated re-export of `flora.js`, kept so old importers resolve.

## Two ways to make a plant

- **Procedural, for the thin repeated beds** (grass, ferns, hanging strands) and the pine, which stay on the generators.
- **Generated solid mesh for everything else, trees included**: image → TRELLIS → the §43 adaptive build, one LOD0 and the shared far card. Crowns are solid, not alpha leaf cards, for the Quest's fill cost; `species.md` "Routes" says how they stay realistic. `tools/trees/flora-mesh.mjs` drives it.

## Deliverables, in order

1. **Concept art per biome:** done, in `../art/flora/` (seven vistas and the hero plants).
2. **Species list per biome** (`design/pocket/flora/species.md`): signed off. Canopy, understory and ground for each surface biome plus caverns, each species routed to an existing generator, a new generator, or a generated mesh. Variety is capped by draw calls: each biome gets at most two canopy geometries and two small ones, the smalls leaning to invented plants, and everything else is a picture, tint or size on a geometry already drawn (`species.md`, the budget). There is no hero slot: landmark trees are canopy meshes at the top of a wide scale range. The forest keeps pine, a new mesh oak, ferns and one mushroom species. Name the plants creatures and peoples use (leafkin mushrooms, Bonewarden flowers, Mirefolk paddock fodder). Topher reviews this before any images are paid for.
3. **Mesh-source images** for the generated-mesh species (`flora-mesh.json`): done, realistic style, two per species.
4. **Meshes** through TRELLIS (`tools/trees/flora-mesh.mjs`) and the adaptive build (`tools/mesh/adaptive/build.mjs <species>`, to `tris` in `tools/trees/flora-species.js`): in. Trees keep their meshed wood and take procedural foliage, tiled textures or fruit cards (`species.md`, "First mesh pass"), reviewed in `tmp/flora-review.html`. All 17 shipping species export to `public/flora/` through `tools/trees/flora-export.mjs` (needs a dev server URL); the solid plants keep their whole built map (`../flora/scatter.md`, "Shipping species"). Left: the stonecup's lost red rind (re-roll or retint).
5. **New generators for the card silhouettes**, only for what TRELLIS can't reconstruct: partial. The palm and strangler are built in code (`tools/trees/flora-proc.js`). The hanging strands (canyon ladder vine, cavern roots) have no generator in `src/` or `tools/`.
6. **Biome-driven scatter:** in, in its first tuning pass; Topher is judging it on screen. `Flora` (`src/v2/render/flora.js`) plants every tree on `/v2`: the old world's pine by `layers/forest.js`, and on the island all 17 species by `ISLAND`. The law, its densities, `reach` for the small plants, and the card budget with its measurements are in `../flora/scatter.md`. **Card budget** (Topher, 2026-10-22): no more than about 1,000 tree and flora cards in any view; `scripts/check-flora-island.mjs` gates it (worst view now 388). Ferns and grass stay their own renderers, keyed on the island by `Flora.undergrowthAt` (UNDERGROWTH by biome share). Every far card is a picture in the one `SharedCards` pool, and a teleport calls `keepUp` on trees, ferns and grass. Gates: check-flora-island, check-trees, check-sticks, check-leafkin, check-wind, check-grass. **Left:**
   - Topher's on-screen verdict on the new densities.
   - The unbuilt small flora (reeds, thistle, moonbell, saplings, ladder vine, glowcap): no art or generator exists, which is why small plants were sparse until the 2026-10-23 density raise (`../flora/scatter.md`). The jungle's ground flora (trumpetbloom, flamebract, fiddlecrown, stripeleaf, padlily) is built in code by `tools/trees/flora-ground.mjs`; the other biomes' flowers could follow the same route.
   - Check the candelabra's dark purple patches (`public/flora/candelabra-1-0.webp`) and the wellbarrel's texture, which the remesh misbakes, in headset.
   - The lanternfruit glow, and rocks' own keepUp.

   **Open question:** the cove. Topher asked for a dense wall of trees inland from the opening cove (bible §7, 2026-10-21), and then for forests "WAY" less dense (2026-10-22). The thinned forest may no longer read as a wall from the spawn, so a local cove density boost may be needed. Not yet looked at. The wreck reaches at most about 26 m from the spawn, so the wall can start about 30 m inland; `OPENING.clear` (60 m) keeps only cave mouths and buildings away, not trees.
7. **Biome blending** at borders, where forest grades into swamp and jungle into desert (bible §2 neighbours). The scatter already picks its class off the BiomeQuery's ~48 m blend weights, so borders intermix; what's left is judging it on screen.

## Done when

A screenshot of any surface biome is recognisable without its terrain colour, and the frame budget in `DESIGN.md` still holds.

## Depends on / feeds

- Deliverables 6-7 read terrain's biome query, which has landed: `BiomeQuery(ground, n, cell).at(x, z, out?)` in `src/v3/query.js` returns the biome index (`BIOMES` in `src/v3/biomes.js`), and `out` (a `Float32Array(6)`) gets blend weights that fade over about 48 m at a border. `CoastDistance` in `src/v3/coast.js` gives metres to the sea. See DESIGN §31 step C and `../02-island.md` "For the engine". `v2/main.js` hands both to `Flora` from the island bake (`islandBake.biomes`, `.coast`).
- A procedural oak with four foliage strategies, compared in a standalone viewer (`oak-lab.html`), is in `../flora/oak-lab.md`; it is not wired into the game.
- Feeds creatures (habitats, egg sites), corruption (what the goo kills looks like). Every Flora material's `lighting.patch` must keep `goo: gooLook.shader('stain')` (`src/v2/main.js`, the `trees.materials` loop; agreed with corruption).
