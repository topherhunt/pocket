# §43 -- sealed remesh to LOD tiers

A generated mesh (Runware TRELLIS, see §27) arrives as a dense, leaky surface with baked colour and metal/rough maps. `tools/mesh/remesh.py` turns it into closed, evenly triangulated tiers at fixed triangle counts, and re-bakes the colour map from the dense original. `tools/mesh/remesh.mjs <id>` runs it in Blender and files the tiers as `meshes/<stem>-lod<k>.glb`, so the bench LOD ladder lists them. `scripts/check-remesh.mjs` re-reads every filed tier and asserts it is sealed and on target.

**This is the decimator to reuse**, with the adaptive collapse and weighted texels below (adopted 2026-12-14). On the first six creatures it held up at every tier. Several look as good or better at 500 triangles than the source does, and none gains holes or bridges. Reconstructed solid flora takes these tiers; everything else generated takes the adaptive build. Card foliage is the exception (§20): the seal would fill a crown of leaf cards into a blob.

Tier levels 1/2/3 are 2000/1000/500 triangles, made to judge how quality falls off. What ships is one tier, the LOD0, then the impostor card (design/05-rendering.md "What the runtime draws"): creatures at 1000, people at 2000, props at 1000 (2000 for the hulls, mast and yard-sail).

## Requirements

- **Sealed.** Every edge borders exactly two triangles. `main()` raises before writing a tier that has open or non-manifold edges.
- **Topology-preserving.** A tier may not cut a hole that the source lacks (a slice through a thin wing), nor bridge two surfaces that were apart (fused arms).
- **Triangles where the error is.** The collapse spends triangles by importance (head, joint seams), not evenly; see "Adaptive collapse and weighted texels".
- **Exact budget.** Each tier lands within 2% of its target.
- **Colour map only.** Baked from the dense mesh at `--tex` (default 512) and packed as WEBP. A normal map costs per-pixel shader work on Quest, so there is none; gloss is one flat roughness per creature (`tools/creatures/gloss.json`, applied by the rig kit, §44), and the tiers ship at roughness 1, metalness 0.

## Pipeline

1. **Import.** Join all parts and apply transforms.
2. **Raster seal** (`seal`, at each `--seal-res`, default 128, 96, 64, 48 cells on the longest axis, built lazily).
   - `solid_grid` samples the surface at half-cell spacing and rasterises it into a numpy shell grid.
   - *tight* = everything the outside flood from the grid border cannot reach.
   - *closed* = the same after a morphological close of `--close` voxels (default 2).
   - Of what the close adds, keep only the part that survives an opening of the same radius (*fat*). Solid = tight | fat.
   - `grid_mesh` emits the boundary quads of the solid. Blender's VOXEL remesh at twice the raster resolution smooths the steps. `drop_small_parts` removes fragments under 0.2% of the area. Finally, triangulate.
3. **Collapse each tier** (`remesh_tier`). Quadric COLLAPSE straight to the target, then shade smooth. A big collapsed face can tilt off the surface it replaces and light as a streak, even with the bake correct (human-man-b's brow-to-nose line vanished when rendered unlit). `--normals transfer` copies the dense mesh's normals onto every corner after the bake, so the tier shades like the source at no vertex cost: human-man-b's 2000 tier stayed at 1596 vertices, because the UV seams already split them. `weighted` (face area) only softened that streak, and `angle:N` turned it into a lit facet. On a faceted source, though, transfer blotches the tier (bladewing's carved feathers), and smooth normals on a thin part wrap round its rim so the underside shades as dark as the ground colour (bladewing's wings, worse at the pilot's thinner wing). `angle:70` fixes the thin parts for 5–12% more vertices. The default stays `smooth`. `--focus z>0.85:4` spares a slab of the bbox (a person's head) by weighting its vertices 1/strength and the rest 1. Collapse never moves a weight-0 vertex, so the slab can't simply be left out of the group. Strength is not a density ratio. On human-man-b at 2000 tris, strengths 1.5, 2, 4 and 10 gave the top 15% 2.0, 2.6, 3.5 and 3.9 times its share of faces, and the tier reports the gain it reached as `focusGain`.
4. **Pick the seal per tier.** Try the seals finest first. Take the first whose collapse lands on target with no more than `--max-crossings` (2%) of its triangles in crossing face pairs. If none does, raise.
5. **Unwrap** (`unwrap`) with xatlas at `--tex`, with `--padding` 4 texels between charts. Install it once with `npm run mesh:pydeps`; this puts the wheel for Blender's Python 3.13 into the gitignored `tools/mesh/.pydeps`.
6. **Bake.** Cycles selected-to-active from the dense mesh: one EMIT pass of the base colour. Cage extrusion and max ray distance default to 0.03 and 0.08 of the longest side. `--cage` and `--ray` set them in metres. A ray longer than the gap between two dense surfaces bakes the far one's colour: on a 1.8 m person the default reaches from the chin into the throat. A short ray leaves black holes where the low surface sits far from the dense one (a flat chest). `--ray-far` adds a second, longer bake. A white hit-mask bake picks the short ray's colour wherever it hit and the far ray's elsewhere, and the tier reports `farShare`. On human-man-b, `--ray 0.012 --ray-far 0.06` took 14% of the texels from the far ray and left no holes.

Each run takes 8–30 s per creature for three tiers and peaks at 1.0–2.2 GB. Run it under the 4 GB RSS watchdog anyway, one creature per process.

## Why each step

- **The seal must be a raster, not a level set.** OpenVDB re-samples the surface. At a coarse voxel size, it drops a diagonal sheet thinner than a voxel wherever the sheet falls between samples (the horizontal stairstep slices through bladewing's wings), and it fuses limbs closer than a voxel (gravelfist's arms). A rasterised shell marks every voxel the surface passes through, so it cannot open a hole. OpenVDB runs only after that, at twice the raster resolution, where it has nothing thin left to lose.
- **Fat-cavity close.** Many TRELLIS bodies are a thick hollow shell whose cavity leaks to the outside. The outside flood fills the cavity, so the body stays hollow. A plain close shuts the leak, but it also webs every slit under 2×close voxels. A cavity is fat and survives an opening; a slit between limbs is thin and does not. On bladewing the close added 381k voxels and kept 367k (the body cavity). On gravelfist it added 24k and kept 766 (the arm slits stay open).
- **Collapse straight from the seal.** Collapse merges only vertices that an edge already joins, so it can neither bridge two surfaces nor open a hole. A second voxel pass at the tier's scale did both.
- **Why a ladder of seal resolutions.** Collapse must preserve every tunnel the seal has, real or not. Fine fur, spines and flowers rasterise at 128 as dozens of tiny tunnels: thistlehog's seal has genus 93 at 128, 36 at 96 and 3 at 64. Keeping them, collapse either stalls above target (618 triangles for a 500 target) or folds surfaces through each other. A coarser raster closes the noise tunnels, and also gaps narrower than its cell. So each tier takes the finest seal that collapses cleanly. Gravelfist (genus 6 at 128, against 5 real arm loops in a 256 seal) and bladewing stay at 128 for every tier. Thistlehog takes 64. Tuskbeetle takes 128 at 2000 triangles and 96 below. Rotcrown's toadstool forest still has genus 23 at 64, so its 500 tier needs the 48 rung (genus 8).
- **xatlas, not smart_project.** On these lumpy low-poly tiers, smart_project cuts 70–470 ragged islands, and they cover 19–45% of the image. xatlas grows 40–230 rounder charts and packs them by shape, covering 43–62%. That is why a 512 bake reads about the same as the old 1024 bake. Blender's concave packer applied to smart_project's islands adds only about 5 points. Letting xatlas accept more stretch (`max_cost`, `normal_deviation_weight`) plateaus at about 60%: what remains is padding and the gaps between curved charts.
- **Crossing face pairs** (`self_intersections`) count the BVH-overlapping triangles that share no vertex. This is a fold, which the sealed check cannot see. Clean tiers report 0–6.

## Rejected

- **QuadriFlow.** It rejects TRELLIS edges under 1e-4. With those dissolved it returns garbage (58 triangles, open edges). On voxel input it undershoots by about 2× and leaves open edges. It went past 4 GB on a 38k-face input, and a 558k-face attempt pushed the machine deep into swap.
- **Voxel remesh per tier (shape res 40–90), then collapse.** It cut the wing stairsteps and fused gravelfist's arms; see above.
- **Pure voxel remesh solved to the triangle target.** At 2000 triangles the resolution falls to about 18, and legs vanish.
- **Collapse on the unsealed or hollow mesh.** It stalls on the double wall and bridges gaps.
- **Inside test by ray parity or signed winding.** Hollow-shell walls alternate orientation, so both votes fail. The vote code was correct on a sphere.
- **Mesh-side hole fill** (`remove_doubles` + `holes_fill`). It leaves bladewing with 240 open and 457 non-manifold edges.
- **Separating tunnels from slits by voxel component size.** Thistlehog's coat region is one 65k-voxel component; gravelfist's largest slit is 2.9k. The sizes overlap with real anatomy.
- **Decimate vertex-group protection** around thin regions. Blender's collapse never touches unweighted vertices, so the tier stalls. Graded weights did not help.
- **An untangle pass** that pushes crossing faces apart along their normals. It diverged: crossings increased.

## Adaptive collapse and weighted texels

**Every generated mesh that ships is built this way: creature, person, prop, building and plant.** `node tools/mesh/adaptive/build.mjs <id>` picks the stages for the kind, runs them under the 4 GB watchdog and installs the result as the workspace's `meshes/0-adaptive.glb`. With no id it builds every shipped asset that lacks the current build. Triangles go where the shape would lose most, texels where the picture would. It costs the game nothing: the same one draw, the same shader, one texture fetch, the same map size; only the UV layout and the texel values differ. It costs build time (2 to 6 minutes an asset) and a somewhat larger download, since a fuller, sharper map compresses less.

**In the cloud.** `--cloud` sends each asset's Blender runs to Modal, all at once, one container apiece, and installs each result here as it lands; nothing heavy runs on the Mac. `tools/cloud/run.py` is the runner, open to any job that takes files and leaves files. It uploads only the files a job names, and runs the Mac's Blender version. A village building takes 5 to 18 minutes there and costs $0.015 to $0.05 (the inn, 7 minutes there, takes 3 to 4 on the Mac). Modal bills the CPU actually used above half a core, so more threads finish a build sooner but do not make it cheaper; only less work does. Sums round differently there, so a mesh matches a local build closely, never byte for byte. Keep the Mac awake and the command running: a job whose sender has gone is lost. Setup: `uv tool install modal`, then `modal setup`.

**It cannot be skipped.** The build stamps its method and the hash of its map into the mesh (`stamp.mjs`). Every ship tool refuses a mesh without the current stamp and puts the hash of the map it encoded in the shipped one, and `scripts/check-mesh-dna.mjs` (in `npm run check`) reads the shipped files: stamp, map hash, map size, UV layout. It fails on any `.glb` under `public/` that no rule in it covers, so a new kind of mesh has to be given one. Its one exemption is named there: the old client's fauna. Raise `METHOD` in `stamp.mjs` when the method improves enough to rebuild everything; the check then names every mesh left behind.

**Shipping it.** The map stays lossless through the build and the bind, and the ship tool encodes it once, as quality 90 WebP (`shipMap` in `stamp.mjs`). Over the 74 props that takes the maps from 6.9 MB to 1.9 MB and the median colour error from about 5.5 to 6.2, against 9 to 10 for the method before; quality 95 is 2.6 MB at 5.9, quality 80 is 1.2 MB at 7.1. A prop: `npm run props:ship -- <id>` (§29). A creature or person: `rig-kit.mjs all <id>` (§44) binds it, then `ship-roster.mjs --all` or `ship-biped.mjs <id>` ships that one skinned mesh. A person's wardrobe skins and variety atlas live in its UV space and go silently wrong on a new layout: re-project each of its looks (`scripts/skins/make-skin.mjs --look=<look> --reuse`, free), then run `scripts/skins/pack.mjs` and `tools/peoples/paint-variety.mjs <id>`. A plant: `node tools/trees/flora-export.mjs` (dev server running) writes every species, each layer once as quality 90 WebP, and refuses a plant whose build is not the installed one.

**Viewing it.** `models.html` (`tools/assets/index.mjs`, gated by `scripts/check-assets.mjs`) shows every creature, person, prop and building, and every planned one as a slot: a row of `pocket/creatures/roster.md` for a creature (then `node scripts/gen-pocket-stats.mjs`), an entry of a `tools/concept/*-mesh.json` manifest (`peoples-mesh`, `props-mesh`, `items-mesh`, `villages-mesh`, ...) for a person, prop or building. A slot shows its concept art, then the newest of its workspace's `mesh.glb`, `meshes/0-adaptive.glb` and `rigged.glb` (every clip), then what shipped. To add a slot, add the entry; nothing else registers it. Every meshed asset is in one review batch (`tools/assets/batches.json`), so the batch filter can show Topher only what is new: tag a set before building it, `node tools/assets/batch.mjs --note "<what it is>" <ids>` for a new batch or `--latest <ids>` to add to the newest; `build.mjs` refuses an untagged asset and `check-assets` fails on one. A tile is a WebP still the page draws and the dev server keeps in `tmp/asset-thumbs/`, redrawn when any file its view reads changes. The detail view switches between LOD0, the far card photographed by the game's own bake, and the dense generation it was built from, with the triangles and texture size of each; `scripts/check-assets-browser.mjs` drives it in Chrome.

### Static meshes

`still.py` builds a prop (1,000 triangles unless its manifest says otherwise), a village building (`tools/concept/villages-mesh.json`: 4,000 triangles, one 512 px map in pages) or a generated plant (`tools/trees/flora-species.js` `tris` and `heightM`, one 256 px map in pages).

- **Pages, on plants.** A plant samples 128 px layers of the shared array texture (`design/pocket/flora/species.md` "One draw per tree"), so its map is laid out as 2x2 pages: every chart stays inside one page, as far from its edges as from the map's, and `flora-paint.js` `pagesOf` cuts the map into four layers with no resampling. A species tiled with a `bark` texture uses the map only to tell bark from leaf.

- **Seal, then snap.** The seal above, except that the ground stands in for a missing floor, so a house open underneath still fills solid. The fill grows a cell at a time and only inside, so it never comes out through a wall and fills the nooks under a sill or a brace. Each vertex then snaps along its normal onto the dense surface. The finest seal whose collapse folds no more than 5% of its triangles wins, from 192, 128, 96 and 64 cells, each tried with a snap of 1.5 cells and then half a cell. If none is clean it raises and lists them all: there is no unsnapped fallback. Opaque faces crossing at a seam do not show.
- **Collapse by importance,** a vertex group weighted 1/importance. Every vertex keeps a weight above 0, or the collapse stalls (Rejected, above). A nearest-point snap stalls it at about 8k triangles, because it pulls vertices sideways into folds.
- **Hidden faces go, on buildings.** A face that no player can see, from any direction at or above eye height (1.6 m) or from under the eaves, is deleted before the collapse and again after: 3 to 14% of the surface, spent on what shows instead. Rays to the sky alone miss what shows only through a hatch and leave holes there, so each face they condemn is also tested from rings of standing spots round the walls (`glimpsed`), and whatever 8 million rays from 800 random spots meet first is kept too (`looked_at`), which finds the inside of a pocket under the eaves. All three cast their rays in bulk on every core (`rays.py`), and rays from one spot go out sorted by direction, which takes a quarter of the time of a random order. The first cut is made one final triangle's width (about 0.6 m) out of sight, since the collapse draws a cut edge back by up to that much and would open slits. The mesh is therefore open where nobody can look, and is not for collision. A prop can be picked up or rolled, so it keeps every face.
- **Occluders, on buildings.** A hollow building is drawn one-sided, so through a loft hatch or a shop window you would see the sky through the far side. Each such opening gets a black box behind it, or a stack of them stepped in under a sloped gable, open toward the opening (`villages-mesh.json` `occluders`, in metres: x right, y up from the lowest point, z toward the front, x and z from the footprint's middle, as `still.py` `game_frame` says). The boxes join the dense mesh before the seal, so the seal closes the building behind them and the bake paints them black. A ray test on the sealed mesh refuses a box that shows outside the building, except the 0.15 m band at its open side (on the dense mesh it would trip on eave cracks the seal closes).
- **Repairs to the generated mesh, on buildings.** What the generator got wrong is fixed on the dense mesh before the seal, from the manifest (`patches.py`, same frame), so the collapse and the bake see a whole wall and `meshes/0.glb` stays as generated. `patches` copies a box of the house's own surface, texture included, over a hole (`from`, `to`, with `turn` 180 to put a front door on the back, `facing` to take only the faces that look one way, and `eaves` to stop a gable wall just inside the roof), or removes what lies in a box (`cut`). Look for holes in the source mesh first: the seal closes only cracks under about half a metre, and a bigger one shows as a torn wall.
- **A skirt under banked snow.** A house whose mesh ends in a snowbank would float on a downslope, so `skirt` carries the bank's edge down and out, `depth` metres below the ground, in the colour at `like`. The ground of such a mesh is y = 0 of the game frame, not its lowest point: whatever scales or places it takes `depth` off first, and its far card has to reach down as far.
- **Doors at twice the texels.** Every building lists boxes round its doors and doorframes (`doors`, same frame), the front door first, and the build refuses one without. The wall that first door is in is the front its far card shows (`frontOf`, `src/v2/render/building-card.js`); where the door stands so near a corner that the box reads as the wrong wall, name it: `"front": "+z"`. The texel layout raises those faces' weight until their density is twice the rest's (`metrics.json` `doorDensity`; the plain layouts report their unaided ratio, about 1.1). It costs little: the alchemist's colour error went from 3.9 to 4.0, the trading post's stayed 4.2.
- **A generation that arrives low-poly** (Tripo's, under 5,000 triangles) keeps its triangles and only its texels are laid out again.

### Texels that follow the picture

`warp_texels.py`, for every kind.

1. **Reference.** The dense mesh's colour at 2048 px, weighted by how much of the sky sees each face (at least 0.05; 0.35 on a rig, whose armpits show in some clip). A prop marked `anyWayUp` is weighed alike all round. A texel no ray reaches (on a thin twig, or where the sealed surface stands off the dense one) counts for nothing and wears its neighbours' colour, or the map is fitted to black flecks: no ray reaches 8% of antlerbush's reference texels, 5% of forest-alchemist's. `metrics.json` `reached` is the share that hit.
2. **Warp.** Inside each xatlas chart the UVs move so that texels gather where the picture changes, and stretch up to 4x along the grain, so a plank spends texels across its width and few along its length. Folded charts are undone (`unlapped`).
3. **Nest.** Charts are packed by their true outline at 16 angles, filling about 0.7 to 0.8 of the map where xatlas and Blender fill 0.43 to 0.58. The map is held as one long integer, a bit a sample, so testing every place at once for a fit is a few shifts; only the free places beside something already laid are then scored. Tiny maps fill less (the carrot's 128 px, 0.42).
4. **Solve.** The texels are the least-squares answer for what the GPU's bilinear filter shows, not samples of the source. Gaps are filled for the mips.
5. **Lossless out.** The build writes a lossless WebP, so the only lossy step is the ship tool's.

On the first three buildings a 256 px map built this way matches a 512 px one from `error_texels.py` (the method below). Colour error is RMS in 8-bit steps, weighted by visibility, as the GPU filters it; the percentage is the share of the source's fine detail kept:

| | this, 256 | error_texels.py, 512 | error_texels.py, 256 |
|---|---|---|---|
| Alchemist | 3.9, 82% | 3.9, 65% | 6.0, 40% |
| Trading post | 4.2, 82% | 4.2, 64% | 6.3, 38% |
| Longhouse | 6.8, 86% | 7.2, 67% | 11.1, 43% |

The match is with a 512 seen close. One mip down (from a distance) it stays ahead of the plain 256 and behind the 512: 7.0, 7.1 and 13.5, against 5.6, 5.9 and 10.6 for the 512.

Over everything that ships, against the maps it replaced and before the lossy encode, the median colour error fell from 9.6 to 5.5 on the 74 props and from 6.6 to 3.3 on the 158 creatures and people, whose heads fell as much (`strider`'s alone rose, 7.3 to 7.8). As shipped at quality 90, 73 of the 74 props are still closer than what they replaced. The props' triangles also sit closer to the source (median surface error down 10%).

**Rejected.**

- **Tiling the repeats inside the map** (overlapping UVs, as in image epitomes). About half of a building's 886 pieces have a near match elsewhere, but a generated mesh's shingles and windows are never the same twice: drawing one from its best match costs as much as blurring it (4.71 against 4.58), and once the pieces are warped the saving is nil (4.30 with and without). It would pay on a building whose pattern is authored to repeat.
- **A detail map** (a small tiling grain over the colour map, its mask in alpha): one more fetch per pixel, see `pocket/00-requirements.md` "Tiled detail textures".
- **A colour per vertex over the map:** no gain once the solve is right.

### Rigs

A creature or person takes two stages: `adaptive_lod.py` makes the triangles, then `rig_texels.py` gives them the texels above. It needs the dense `meshes/0.glb`, its remesh tier at the budget (`0-lod2` for a creature, `0-lod1` for a person), `rigged.glb` and `tools/creatures/rigs/<id>.json`.

- **Triangles.** The §43 seal ladder with the snap, then the collapse, with importance raised on the Head bone's skin region (x4) and on skin-weight seams. Nothing hidden is dropped, since a clip can show it. Over the roster the mean surface error fell about 60% against even triangles.
- **Rig frame.** The rig is turned back by its `rigs/<id>.json` `frame.yaw`, then matched to the tier by bbox. A shape-fit search for the turn cannot tell the ends of coils and round bodies apart. The rig is bound on another tier, so a mean gap of 2 to 5% of size is normal.
- **Normals.** `--normals angle:70` (see step 3).
- **The head floor.** The head is charted apart from the body (sharing a chart with its chest, bladewing's reached only 1.47x) and never gets fewer texels than k/√(1 + (k² - 1)·f) of even density, for k = 2 and a head share f of the surface: 2x for a small head, 1.4x for one a third of the body. Colour error does not know a face is looked at more, and would let a plain-coloured head fall to about 1.1x. A rig whose Head bone is missing or owns no vertex outright has no floor.
- **Map size.** A creature's map is solved at 248 px, the inside of its 256 px roster tile, so shipping never resamples it; a person's at 256.
- **`--texels`** keeps the installed triangles, normals and binding and only textures them again. A full rebuild moves the mesh slightly, because the collapse reads the head and joint seams from `rigged.glb`, bound on the previous build.

### Texels by downscale loss

`error_texels.py` is the plain method the warp is measured against (`plain-512.glb` and `plain-256.glb` beside a building) and the library it is built on: whole xatlas charts, each at one scale, chosen to minimise the colour lost when the map is downscaled.

- **Bake alike.** Two Cycles bakes of the same UV layout differ at folds (mean 5 sRGB steps, 16% of texels past 8), as rays from the low mesh pick different dense surfaces. Compare layouts from one mesh state, never against a GLB as shipped.
- **Rejected weightings** (a 14-asset trial, then the roster). Colour error alone leaves plain-coloured heads 20 to 40% worse on 17 creatures. Counting a head 4x on top of a floor spends 2.5 to 4x on busy heads and starves the body (glintbeak +9% overall). A flat 2x floor starves rigs whose head is 15 to 32% of the surface (kindlekit +15% overall). Discounting grain like its 3D surroundings tied colour error on props and was dropped for one rule.
- **xatlas packs non-square** and normalises UVs per axis; texels are measured in `atlas.width`, `atlas.height`.

## Source density

Remesh from the dense TRELLIS output (`decimationTarget` 300k–500k), not the 20k variant. TRELLIS decimates before anything seals the mesh, and its 20k meshes have pits that bake as black speckles (gravelfist, tuskbeetle). The dense request costs about $0.01 more per creature. Thin feather gaps that the seal bridges bake as light streaks (bladewing); a denser source narrows them but does not remove them.
