# Terrain v5 -- research notes

Background for [09-terrain-v5.md](09-terrain-v5.md), from a web pass on 2026-10-27. Genshin specifics were hard to source: the Fandom wiki refused fetches, GDC Vault is paywalled, and no public miHoYo talk covers how its landforms are built. Items marked **[unsourced]** are the researchers' background knowledge, so check them against footage before relying on them.

## Genshin: what is sourced

- **Liyue is drawn from real Chinese karst.** Jueyun Karst and the Huaguang Stone Forest come from Zhangjiajie, according to a miHoYo environment art lead quoted in [Wikipedia: Liyue](https://en.wikipedia.org/wiki/Liyue_(Genshin_Impact)) and [alittlebithuman](https://alittlebithuman.com/the-real-places-of-teyvat/). Dihua Marsh comes from Guilin and Yangshuo, and Qingce's terraces from Longji (fan compilations, [Locations of Genshin Impact](https://en.wikipedia.org/wiki/Locations_of_Genshin_Impact)).
- **The Chasm** is a surface pit over a dark network of mine tunnels, lit by carried lamps, with mushroom caves and ruins hanging upside down from the ceiling. Its rim is a landmark and a gate: Bedrock Keys seal it, and a quest chain unlocks it ([Fandom](https://genshin-impact.fandom.com/wiki/The_Chasm:_Underground_Mines), [progameguides](https://progameguides.com/genshin-impact/first-look-at-the-chasm-from-the-genshin-impact-version-2-5-livestream/)). No depth or dimensions were found.
- **Mondstadt** is "mostly plains and forests" (Wikipedia), with the Brightcrown canyon and Stormterror's Lair as its dramatic set pieces. One retrospective calls its land less crafted than Liyue's ([Checkpoint Gaming](https://checkpointgaming.net/features/2021/10/a-tale-of-two-games-genshin-impact-a-one-year-retrospective/)). **[unsourced]** Stormterror's Lair is a ring of shattered spires and Cape Oath a coast of stacks. Specific sea arches or natural bridges in Mondstadt could not be confirmed.
- **How Genshin builds cliffs:** unconfirmed. **[unsourced]** The working assumption is a heightmap with large hand-sculpted rock meshes blended in, as in BotW, Horizon (GDC 2017) and Ghost of Tsushima (GDC 2021). v5 deliberately does not copy that (09 §Musts).
- **Map scale:** no official numbers, and community estimates disagree by 5x. Liyue is about 1.5x Mondstadt's area.

## Level-design rules worth borrowing

From BotW's 2017 CEDEC talk, via [80.lv](https://80.lv/articles/the-design-secrets-of-breath-of-the-wild/) and [Sourcegaming](https://sourcegaming.info/2017/11/25/holism-breath-of-the-wilds-golden-triangles/):

- **The triangle rule.** An obstacle is a triangle: you go over it or around it, and while it blocks the view you wonder what is behind it, which is where the surprise goes. A rectangle hides things completely. Obstacles come in different sizes, at three scales.
- **Landmarks** are large and distinct, so the player builds a mental map. Mountains vary in height. Rewards sit behind the obstacles.
- **Tough enemies are choke points.**

For v5, a hidden edge is the rectangle case (it hides completely), and a POI behind a leaning wall is the triangle case (you see the wall, not what it hides).

## Real karst: proportions and how it forms

- **Zhangjiajie sandstone pillars:** more than 3000 pillars, walls up to about 350 m, cut from a quartz sandstone about 500 m thick. Pillars are narrow against their height, with vertical faces, flat tops that carry trees, and gorges between them ([revigorate](https://www.revigorate.com/zhangjiajies-sandstone-pillars.html)).
- **Guilin tower karst (fenglin):** isolated towers on a flat plain, base diameter under 1.5x the height, typically 30-80 m and up to about 300 m where they grade into cone karst (fengcong), which is rounded hills over closed depressions ([Li River](https://en.wikipedia.org/wiki/Li_River)).
- **Arches and bridges:** Tianmen Cave is a through-arch about 130 m high and 57 m wide, left when the back of a cave collapsed ([showcaves](https://www.showcaves.com/english/cn/caves/Tianmen.html)). The Wulong Three Natural Bridges are bridge decks 200-350 m high roofing a river gorge you walk through ([Wikipedia](https://en.wikipedia.org/wiki/Three_Natural_Bridges)).
- **Generative rules:**
  - A hard caprock is cut by a near-vertical joint network. Erosion runs fastest along closely spaced joints and at the base of walls, so towers are undercut and widely spaced joints leave bigger masses ([ANSTO study](https://apo.ansto.gov.au/dspace/handle/10238/12499)).
  - Plateaus are dissected by knickpoints working headward along the joints, then the walls retreat, and the pillars are eventually consumed.
  - A natural bridge is a tunnel whose roof collapsed except for one span.

  Each rule maps onto an SDF operator: a joint graph, caprock kept, base undercut, and a carved tunnel with most of its roof removed.

## Technical

- **Overhangs in shipped games.** They are either heightmap plus placed meshes (Genshin [unsourced], BotW, Horizon, Tsushima, and Valheim as a hybrid) or voxel/SDF (No Man's Sky, GDC 2017 "Continuous World Generation"; Astroneer, Deep Rock, Enshrouded). Voxel worlds tend toward blobs and heavy runtime cost. Baking offline keeps the SDF's expressiveness and drops its runtime cost.
- **Sharp rock from a field:**
  - hard `min`/`max` CSG and planar cuts, never smooth-min
  - ridged noise (`1-|n|`) and cellular F2-F1 noise for plates and cracks
  - strata from noise stretched in y, plus terracing
  - 3D terms gated by slope, so flats stay put
  - a lateral warp that is a function of y, which shears a face out into an overhang (Minecraft 1.18 squash-plus-3D-noise is the cheap version)
  - arches and bridges placed as explicit primitives, never hoped for from noise

  Iñigo Quilez's [articles](https://iquilezles.org/articles/) on domain warping and derivative fbm are the reference.
- **Meshing.** Dual contouring ([Ju et al. 2002](https://www.cs.rice.edu/~jwarren/papers/dualcontour.pdf)) keeps creases via a QEF solve, which must be clamped to its cell or it self-intersects. Surface nets and marching cubes round edges by about a voxel. Transvoxel solves LOD seams for runtime marching cubes and does not fit a baked, decimated pipeline.
- **Seams between independently baked tiles.**
  - Locking each tile's border alone does not make neighbours of different LOD match: T-junctions and cracks remain, as Godot hit with meshoptimizer ([godot#59024](https://github.com/godotengine/godot/issues/59024)).
  - What works is a canonical boundary polyline per shared edge and per level, nested so that coarser is a subset of finer, with neighbours limited to one level of difference.
  - Small skirts are the safety net. A vertical skirt hides a crack poorly under an overhang.
- **Simplification.** meshoptimizer's `meshopt_simplify` with `meshopt_SimplifyLockBorder` and an error target rather than a triangle count. It is available as WASM in node via the npm `meshoptimizer` package, as gltf-transform uses it. Other flags (per-vertex lock, permissive) should be checked against the installed version. Nanite-style cluster DAGs need compute or multi-draw-indirect, which WebGL2 on Quest lacks: tile-level LOD only.
- **Formats.** 16-bit positions relative to the tile, octahedral normals, no UVs (triplanar), and `EXT_meshopt_compression` (fast WASM decode, which suits a frame budget better than Draco). Size estimates range from 15 MB to 80 MB for the island depending on how far collapse gets. Measure it.
