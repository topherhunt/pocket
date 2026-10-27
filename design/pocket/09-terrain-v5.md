# 9. Terrain v5 -- a sculpted 3D island

**(vision, v0 -- not built)** One continuous 2 km island whose ground is a 3D signed distance field, sculpted at dev time from a graph of where you may walk, baked into LOD mesh tiles and streamed to the headset. It keeps what worked in §8's rooms (bounded spaces, a few ways in and out, a mazelike path graph, sheer impassable edges) and drops what didn't (the fade between rooms, the room mesh laid over a heightfield, the backdrop that isn't the world). Prior art in this repo: §8 rooms (`src/v4/`), DESIGN §39 caves (SDF + surface nets + seam-locked LOD), §43 remesh (quadric collapse), §31 terrain v3 (macro jitter, biomes, bake and tile paging), §18/§05 (skirted quadtree LOD).

## The impression we are after

Genshin Impact's overworld, which goes further than Breath of the Wild: a world you can cross at any time that is riddled everywhere with obstacles. Gorges you look down into until they fade to black, cliffs that soar overhead and lean out over you, so the floor of a ravine feels like a cavern with the sky let in, and in places the overhangs meet and become a natural bridge. Two looks anchor it (research notes: [terrain-v5-research.md](terrain-v5-research.md)):

- **Mondstadt** (the northern start): green meadows broken by jutting cliffs, lips of rock that overhang the path below, the shattered spires of Stormterror's Lair.
- **Liyue** (the south): karst, drawn from Zhangjiajie and Guilin. Sheer stone towers with flat wooded tops (base under 1.5x the height), stone forests you thread between, natural bridges roofing a gorge, and the Chasm: a lit pit over a dark tunnel network, gated at its rim.

The terrain is not a heightmap. Overhangs, arches and land bridges are first-class, and the world is topologically complex: you walk under ground you can also stand on. **Decided (Topher):** a voxel/SDF field, not a heightmap with rock meshes placed on it, which is probably how Genshin does it (unconfirmed) and is how Skyrim did it, to its cost.

BotW's **triangle rule** applies at every scale: an obstacle you can see over or around makes you wonder what is behind it, and that is where the treasure, lair or feature goes. A hidden edge is the opposite case, a rectangle that hides completely.

## Musts (Topher, 2026-10-27)

1. **The world is a graph of pathways.** Once explored, it must feel like a set of ways you can take, not a plain you can cross in any direction. Shortcuts exist only where the graph puts them.
2. **Bounded spaces with a limited number of exits**, like the v4 rooms: each room's exits are edges of the room graph, and inside a room a path graph of nodes (clearings, POIs) and edges (paths) decides where you can go. Nodes and edges vary in width at random. The topology does not.
3. **Gated and hidden edges.** An edge may be locked behind an ability, a tough fight, an NPC favour or an item (§8 locks and keys). An edge may be **hidden**: tucked into the jagged scenery so that it is effectively not there until you find it.
4. **Obstacles are real geometry**, sculpted into the ground the graph implies, not a mesh overlaid on terrain. The vocabulary that worked in v4: sheer cliffs up or down, impassable deep rivers, ravines that fade into bottomless black, jagged boulder piles you can't climb, dense impassable undergrowth.
5. **Cliffs honour the slope.** Downhill of a path, the edge is a drop of 5-15 m; uphill, a wall rising 5-15 m, often leaning out or arching overhead.
6. **A drop of 5 m or more is deadly** unless you hold the parasail, which you get only by reaching the Vault (§7). Before then, every drop of 5 m+ is a wall in the graph; after, it becomes a one-way edge, so the graph should be designed with those post-Vault shortcuts in mind.
7. **Most regions are mazes; a few are open.** The desert is wide, flat and rolling, with challenges of another kind (heat, distance, sandstorms, things under the sand). Everything else is mazelike and riddled with obstacles that fit its biome.
8. **Baked, not generated on the headset.** The Quest never runs the generator.

## Shape

- **The box is 2048 m square** (a quarter of v3's 8192 m on each side). The island sits in it with sea round it. **(proposal)** Summit about 200-250 m, so relief per metre walked rises as the island shrinks.
- **One continuous world.** There are no fades between rooms. A room is a region of the island whose border is sculpted impassable except at its exits, so it reads as a room on foot and as one island from a peak. **(proposal)** Rooms stay the unit of biome, locks, progression, netplay keys and the sim.
- **Room count.** v4's rooms cover 2.5-12 ha. A 2 km box with roughly half of it land is about 200 ha, so 20-40 rooms. That is far fewer than v4's 90-120, but each one is denser, and vertical stacking (paths under bridges, ledges over ravines) adds floor without adding footprint.

## The two graphs

Keep both of v4's layers for authoring, and flatten them into one **walk graph** for the sculptor.

- **The room graph** (`src/v4/graph.js`, scaled): regions, typed exits, locks and keys by simulated progression, spheres. It decides what the player can reach and when.
- **The path graph per room** (v4 `room.js`): exits, landmark, feature, treasures, lair, waypoints, MST plus loops, hidden spurs.
- **The walk graph** joins every room's path graph through its exits into one island-wide graph. Each node has a floor height and radius. Each edge has a width profile, a grade and a kind: path, bridge, drop (one-way, under 5 m), parasail drop (5 m+, after the Vault), climb (gated), hidden or locked. The sculptor reads only this graph.

Why two layers and not one: the room graph is where progression is solvable by construction (§8 step 4), which a flat graph of hundreds of nodes would make hard to reason about. The path graph is what gets carved. One graph for carving keeps cross-room edges and the borders between rooms from being special cases.

## Pipeline (all dev-time, node)

1. **Macro base.** Island mask and base elevation from v3's jitter octaves, rescaled: 512 m down to 8 m. This is the inspiration, not the ground. It sets where the land is high and low and which way each place slopes. Climate and biomes as v3 step C (rain shadow, warmth by bearing), scaled to the box.
2. **Graphs.** Room graph, then path graphs, then the walk graph. Floor heights come from the macro base, quantised into terraces so that two edges in one room can sit at clearly different levels.
3. **Intent field.** A 2D raster at 1 m (plus a short list of 3D primitives) that says, for every column, what it is: path floor, clearing, or which obstacle. The obstacle's kind comes from the biome and from the macro slope relative to the nearest floor: a **wall** on the uphill side, a **drop** on the downhill side, and otherwise a **ravine**, **water**, **thicket** or **boulder tumble**. Hidden edges get a disguise: a gap behind a boulder, a ledge under an overhang, a squeeze through a fin.
4. **Sculpt the SDF.** Ground density is the macro floor as a field (`y - h(x,z)`). On top go the biome's 3D operators, combined with hard min/max and no smooth blends, so that edges stay sharp:
   - **Leaning walls.** A wall's face follows its barrier line, and its profile leans out over the floor as it rises (0 to 4 m of lean over 5-15 m of height). Two leaning walls over a narrow corridor envelop it.
   - **Arches and land bridges.** Where walls lean over a corridor from both sides, or where a bridge edge crosses a lower path, a slab spans the gap with at least 4 m of clearance over the walk graph's floor. Most common in the canyon.
   - **Fracture, not noise.** Rock is cut by jittered half-spaces (cleaved blocks, vertical joints) and banded by strata (each band juts or recedes at random, so its lips overhang). Domain warping is kept low-amplitude. Blobby noise is the failure mode.
   - **Karst towers** (canyon, jungle) follow the real formation: a plateau cut along a near-vertical joint graph, with walls retreating fastest at their base (undercut) and caprock keeping flat tops that hold trees. Close joints leave slim towers, wide joints leave mesas. A natural bridge is a tunnel whose roof is cut away except for one span.
   - **Ravines.** Deep cuts (30 m+) that narrow as they fall, with a floor that shades to black. The player never lands on it.
   - **Boulder tumbles**: piles of fractured blocks with gaps too small to stand in.
5. **Verify against the graph.** Extract the standable surface from the field (stacked spans per column, as `CaveWalk` does, DESIGN §39 §7) and flood it under the movement rules (step-up limit, survivable drop, lethal 5 m). **The reachable regions must equal the walk graph**: every edge walkable, and no connection the graph lacks. This is the gate that makes "no shortcuts willy-nilly" a property of the build, not a hope. It also checks that hidden edges are hidden, for example that no trail colour or clear sightline gives them away.
6. **Mesh.** Dual contouring (or surface nets with a QEF vertex, DC-lite) at 1 m in 2D-sliced columns. DC keeps the sharp creases that make rock read as jutting, where plain surface nets round every edge by about a voxel (§39 uses nets at 0.5 m, where it does not show).
7. **LOD pyramid.** Quadric edge collapse (Garland-Heckbert) from the 1 m mesh down a ladder of error targets, with tile borders locked to a canonical boundary (Seams, below). §43's creature pipeline proved this collapse, though §43 itself runs it in Blender after a raster seal. The SDF mesh is watertight already, so v5 needs only the collapse, and meshoptimizer's (WASM, in node, `LockBorder`) avoids a Blender process per tile. Collapse preserves silhouettes and protrusions, which is exactly what v2/v3's every-other-vertex decimation loses.
8. **Bake attributes.** Per-vertex colour from biome and material (rock, grass, sand, snow), sun shadow, sky openness, AO, canopy (as v4). Rock faces need a triplanar texture, since overhangs have no "up" to project from. Triplanar costs 3 samples on Quest, so limit it to steep faces.
9. **Package.** Each tile's mesh (quantised 16-bit positions, octahedral normals, meshopt-encoded) plus its walk spans.

## Tiles, LOD and seams

Tiles are sliced in 2D only (XZ quadtree) and each is full height. Leaf tiles of perhaps 64 m hold the 1 m mesh, and each level up doubles the tile and the error target.

**Seams.** A vertical cut plane meets the surface in a set of curves (more than one where an overhang crosses the plane). At each LOD level those curves are simplified once, canonically, so both tiles that share a plane lock the same polyline, and simplification is **nested**: a level's boundary vertices are a subset of the level below's. Same-level neighbours then match exactly. Neighbours one level apart (the quadtree is restricted to one level of difference) meet as T-junctions whose gap is at most the coarser level's error. A short flange off the coarser tile's border, the 3D form of the skirt in §05/v3 that Topher calls the downstretched hem, hangs inward along the surface to cover it. Two fallbacks if the flange shows: per-edge seam strips baked for each pair of levels, or §39's rule (keep border rows at a fixed fine spacing at every tier, which also works prebaked, at the cost of border vertex count on far tiles).

**Memory.** The headset does not hold every tile in RAM. The whole bake lives in the browser's Cache Storage or IndexedDB (as v3's tiles do today), and only the tiles the quadtree selects are decoded into GPU buffers. **(estimate, unmeasured)** A 2 km island with about 4 km² of surface, cliffs included, is roughly 8M triangles at 1 m before collapse and perhaps 2-3M after a few centimetres of error, since flat floors collapse a lot. At 3-5 bytes a triangle meshopt-encoded, the full pyramid is about 15-25 MB to download, against v3's 38.6 MB bake. If collapse gets less than hoped, the figure could reach 60-80 MB. The landform lab measures it. Resident GPU memory is a ring of tiles, a few MB.

**Frame budget.** Terrain draws about 45k triangles today (13% of the ~350k ceiling, DESIGN §00). 3D terrain with cliffs in view will want more. **(proposal)** Budget 80-120k and set the per-level error targets to hit it from the worst viewpoint, which the gate measures.

## What v5 changes elsewhere

- **Walk and teleport.** Stacked floors everywhere (paths under bridges, ledges over ravines), so `walk` becomes per-column spans and every query carries a height hint, as `CaveWalk` does. The teleport arc must refuse hops the movement rules refuse.
- **Placement.** Scatter samples the standable spans, so ledges and tower tops can carry trees. Obstacles of foliage come from placement with density and species chosen to block.
- **Pines need reworking** so that a canopy is either over 1.8 m (you pass under it) or down to the ground (you cannot), letting foliage form walls. No mid-height crowns at head height.
- **Rivers get creative leeway**, as in the room transitions. A river is a walk-graph feature, not the output of a drainage solve. It runs in a deep bank (impassable) along a barrier, falls over drops as waterfalls, and may vanish into a ravine or a sinkhole. Disappearing rivers are real karst behaviour, so the leeway also reads as true.
- **Caves meet the surface for real.** A cave mouth can be an actual hole in a cliff of the same field. **(proposal)** The mouth and its first ~20 m flare are part of the terrain SDF, and the system itself stays at `CAVE_OY` behind a fade in the dark (§39).
- **Retired once v5 ships:** v3's heightfield tiles and v2's quadtree terrain renderer for the island, v4's room mesh, backdrop and fades. **Kept:** v3's climate and biomes, v4's graph and path planning, every scatter generator, caves, towns, labyrinths.

## Build order

1. **Landform lab.** One 256 m patch from a hand-written walk graph, sculpted, meshed at 1 m and flown. Judge the vocabulary (leaning wall, arch, land bridge, ravine, tower, tumble) per biome before anything is wired to the island. This is the riskiest step: whether SDF sculpting gives Genshin's jutting rock or blobs.
2. **The verification gate** on the lab patch: reachable regions equal the graph.
3. **One room from v4's planner**, its path graph sculpted instead of banded.
4. **The island:** the macro base at 2 km, the room graph, the walk graph, the full 1 m bake.
5. **LOD pyramid, seams, encoding and streaming.** Then measure on the Quest: triangles, decode time, memory.
6. **Walk, teleport and placement** on spans. Then into the game.

## Open questions

1. **2 km: the box or the island?** This doc assumes the box (2048 m), so the land is perhaps 1.5 km across.
2. **Continuous or faded?** This doc assumes no fades, so rooms are sculpted regions of one world. That changes §8's netplay (keyed by room id) to keying by position or region.
3. **Movement rules.** The highest step-up, the highest drop you survive (so drops of 1-5 m are one-way edges) and whether anything is climbable. v4 used a 3.2 m sheer minimum for faces. v5's lethal line is 5 m.
4. **Summit and relief:** how tall the island stands, and how deep a ravine goes before it reads as bottomless.
5. **Which biome the lab sculpts first:** the forest (the start, Mondstadt's look) or the canyon (arches and land bridges, Liyue's)?
