# 9. Terrain v5 -- a sculpted 3D island

**(vision, v0 -- forest landform lab and its gate built)** Code: `src/v5/`. Lab: `v5-lab.html`. Gate: `scripts/check-v5-lab.mjs`. One continuous 2 km island whose ground is a 3D signed distance field, sculpted at dev time from a graph of where you may walk, baked into LOD mesh tiles and streamed to the headset. It keeps what worked in §8's rooms (bounded spaces, a few ways in and out, a mazelike path graph, sheer impassable edges) and drops what didn't (the fade between rooms, the room mesh laid over a heightfield, the backdrop that isn't the world). Prior art in this repo: §8 rooms (`src/v4/`), DESIGN §39 caves (SDF + surface nets + seam-locked LOD), §43 remesh (quadric collapse), §31 terrain v3 (macro jitter, biomes, bake and tile paging), §18/§05 (skirted quadtree LOD).

## The impression we are after

Genshin Impact's overworld, which goes further than Breath of the Wild: a world you can cross at any time that is riddled everywhere with obstacles. Gorges you look down into until they fade to black, cliffs that soar overhead and lean out over you, so the floor of a ravine feels like a cavern with the sky let in, and in places the overhangs meet and become a natural bridge. Two looks anchor it (research notes: [terrain-v5-research.md](terrain-v5-research.md)):

- **Mondstadt** (the northern start): green meadows broken by jutting cliffs, lips of rock that overhang the path below, the shattered spires of Stormterror's Lair.
- **Liyue** (the south): karst, drawn from Zhangjiajie and Guilin. Sheer stone towers with flat wooded tops (base under 1.5x the height), stone forests you thread between, natural bridges roofing a gorge, and the Chasm: a lit pit over a dark tunnel network, gated at its rim.

The terrain is not a heightmap. Overhangs, arches and land bridges are first-class, and the world is topologically complex: you walk under ground you can also stand on. **Decided (Topher):** a voxel/SDF field, not a heightmap with rock meshes placed on it, which is probably how Genshin does it (unconfirmed) and is how Skyrim did it, to its cost.

BotW's **triangle rule** applies at every scale: an obstacle you can see over or around makes you wonder what is behind it, and that is where the treasure, lair or feature goes. A hidden edge is the opposite case, a rectangle that hides completely.

## Musts (Topher, 2026-10-27)

1. **The world is a graph of pathways.** Once explored, it must feel like a set of ways you can take, not a plain you can cross in any direction. Shortcuts exist only where the graph puts them.
2. **Bounded spaces with a limited number of exits**, like the v4 rooms: each room's exits are edges of the room graph, and inside a room a path graph of nodes (clearings, POIs) and edges (paths) decides where you can go. Nodes and edges vary in width at random. The topology does not. **A room is 80%+ walkable** and only 10-20% walls and impassables: the graph is a maze of regions, not a line drawing, so each node's region grows out to fill the space and the obstacles are the seams between regions. Every floor you can see is one you can reach, with ways down into the valleys and back up.
3. **Gated and hidden edges.** An edge may be locked behind an ability, a tough fight, an NPC favour or an item (§8 locks and keys). An edge may be **hidden**: tucked into the jagged scenery so that it is effectively not there until you find it.
4. **Obstacles are real geometry**, sculpted into the ground the graph implies, not a mesh overlaid on terrain. The vocabulary that worked in v4: sheer cliffs up or down, impassable deep rivers, ravines that fade into bottomless black, jagged boulder piles you can't climb, dense impassable undergrowth.
5. **Cliffs honour the slope.** Downhill of a path, the edge is a drop of 5-15 m; uphill, a wall rising 5-15 m, often leaning out or arching overhead.
6. **Every edge reads at a glance as one of three kinds** (Topher, 2026-10-27). The body can step up 1.5 m, but the generator never asks more than 0.8 m. Heights between the bands are forbidden, so no edge is ambiguous:

   | height | what it is | in the graph |
   |---|---|---|
   | 0-0.8 m | a step, up or down | two-way |
   | 0.8-1.8 m | never generated | -- |
   | 1.8-3 m | a ledge you can drop down safely but not climb | one-way |
   | 3-5 m | never generated | -- |
   | 5 m+ | a death drop | a wall, until the parasail |

   The parasail comes only from the Vault (§7). After it, every 5 m+ edge becomes a one-way way down, so the graph should be designed with those post-Vault shortcuts in mind.

   A cliff edge need not carve a path. It may instead be a **ladder** (two-way, up or down a cliff of any height) or a **rope** to rappel down (one-way, the coil you drop and ride from atop a labyrinth tower, DESIGN §41 The rope).
7. **Most regions are mazes; a few are open.** The desert is wide, flat and rolling, with challenges of another kind (heat, distance, sandstorms, things under the sand). Everything else is mazelike and riddled with obstacles that fit its biome.
8. **Baked, not generated on the headset.** The Quest never runs the generator.

## Shape

- **The box is 2048 m square** (Topher: v3's 8192 m cut by about 4 on each side; to be grown back if it proves too small). The island sits in it with sea round it. **Summit about 400-500 m** (Topher). Walkable floors stay reasonably flat: the relief is taken up by cliffs, drops and overhangs between terraces, not by slopes you walk.
- **One continuous world** (Topher). v4's room architecture is dropped: no room rendered alone, no fade, no backdrop. The only fades are into a cave or a building. A region is a stretch of the island whose border is sculpted impassable except at its exits, so it reads as a room on foot and as one island from a peak. Regions remain the coarse layer of the graph (biome, locks, progression, the sim). Netplay keys by position, not by room id.
- **About 20-40 regions.** v4's rooms cover 2.5-12 ha. A 2 km box with roughly half of it land is about 200 ha. Vertical stacking (paths under bridges, ledges over ravines) adds floor without adding footprint.

## The two graphs

Keep both of v4's layers for authoring, and flatten them into one **walk graph** for the sculptor.

- **The room graph** (`src/v4/graph.js`, scaled): regions, typed exits, locks and keys by simulated progression, spheres. It decides what the player can reach and when.
- **The path graph per room** (v4 `room.js`): exits, landmark, feature, treasures, lair, waypoints, MST plus loops, hidden spurs.
- **The walk graph** joins every room's path graph through its exits into one island-wide graph. Each node has a floor height and radius. Each edge has a width profile, a grade and a kind: path, bridge, drop (one-way, 1.8-3 m), parasail drop (5 m+, after the Vault), ladder (two-way), rope (one-way down), hidden or locked. The sculptor reads only this graph.

Why two layers and not one: the room graph is where progression is solvable by construction (§8 step 4), which a flat graph of hundreds of nodes would make hard to reason about. The path graph is what gets carved. One graph for carving keeps cross-room edges and the borders between rooms from being special cases.

## Biomes (Topher, 2026-10-27)

The lab dials in the forest first, Mondstadt's look, before the others.

- **Forest and snow:** riddled with sheer drops and ravines, and walls of dense bushes. Mondstadt's jutting cliffs and overhanging lips.
- **Jungle:** Zhangjiajie pillars. Slim sheer towers with wooded flat tops, paths threading the gorges between them.
- **Canyon:** mesas, sheer buttes and rock arches. The land bridges are most common here.
- **Swamp:** low and flat. About half of it lies under a sheet of swamp water you can see into only up close, cut by 2 m-deep impassable channels. Towering ur-mangroves all round block the view, so it is easy to get lost despite the flat.
- **Desert:** large flat mesas with occasional drops and ravines, open rather than mazelike. The hazard is hallucination. Distant geometry shimmers and now and then swings around you, dissolving into place in 90-degree steps, and each such jump turns your heading by a random 30 degrees, so it is easy to lose your way. The swing starts only 50-80 m out: nearer geometry, and a co-op peer close enough to see, stay true.

**Trees are trees or bushes, never between.** Every pine and oak is placed as one of two things:

- a **bush**, sunk until its foliage touches the ground, which is impassable and the material of foliage walls
- a **tree**, towering, with its lowest foliage 1.8-4 m overhead, which you pass under

Palms grow only within 10 m of the coast, and no other tree mixes in among them.

## Pipeline (all dev-time, node)

1. **Macro base.** Island mask and base elevation from v3's jitter octaves, rescaled: 512 m down to 8 m. This is the inspiration, not the ground. It sets where the land is high and low and which way each place slopes. Climate and biomes as v3 step C (rain shadow, warmth by bearing), scaled to the box.
2. **Graphs.** Room graph, then path graphs, then the walk graph. Floor heights come from the macro base, quantised into terraces so that two edges in one room can sit at clearly different levels.
3. **Intent field.** A 2D raster at 1 m (plus a short list of 3D primitives) that says, for every column, what it is: which node's region of floor, or which obstacle on the seam between two regions. The obstacle's kind comes from the biome and from the macro slope relative to the nearest floor: a **wall** on the uphill side, a **drop** on the downhill side, and otherwise a **ravine**, **water**, **thicket** or **boulder tumble**. Hidden edges get a disguise: a gap behind a boulder, a ledge under an overhang, a squeeze through a fin.
4. **Sculpt the SDF.** Ground density is the macro floor as a field (`y - h(x,z)`). On top go the biome's 3D operators, combined with hard min/max and no smooth blends, so that edges stay sharp:
   - **Leaning walls.** A wall's face follows its barrier line, and its profile leans out over the floor as it rises (0 to 4 m of lean over 5-15 m of height). Two leaning walls over a narrow corridor envelop it.
   - **Arches and land bridges.** Where walls lean over a corridor from both sides, or where a bridge edge crosses a lower path, a slab spans the gap with at least 4 m of clearance over the walk graph's floor. Most common in the canyon.
   - **Fracture, not noise.** Rock is cut by jittered half-spaces (cleaved blocks, vertical joints) and banded by strata (each band juts or recedes at random, so its lips overhang). Domain warping is kept low-amplitude. Blobby noise is the failure mode.
   - **Karst towers** (canyon, jungle) follow the real formation: a plateau cut along a near-vertical joint graph, with walls retreating fastest at their base (undercut) and caprock keeping flat tops that hold trees. Close joints leave slim towers, wide joints leave mesas. A natural bridge is a tunnel whose roof is cut away except for one span.
   - **Ravines** are about 20 m deep. Their walls lean in or out near the lip and then fall exactly plumb. Baked colour shades to pitch black with depth, so a ravine reads as bottomless, lost in shadow. The player never lands on its floor.
   - **Boulder tumbles**: piles of fractured blocks with gaps too small to stand in.
5. **Verify against the graph.** Extract the standable surface from the field (stacked spans per column, as `CaveWalk` does, DESIGN §39 §7) and flood it under the movement rules (Musts 6: the body's 1.5 m step, drops up to 3 m survivable, 5 m lethal). Assert that no edge falls in a forbidden band (0.8-1.8 m or 3-5 m). **The reachable regions must equal the walk graph**: every edge walkable, and no connection the graph lacks. This is the gate that makes "no shortcuts willy-nilly" a property of the build, not a hope. It also checks that hidden edges are hidden, for example that no trail colour or clear sightline gives them away.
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
- **Pine and oak placement** follows the bush-or-tree rule (Biomes): each needs a sink depth for its bush form and a scale floor that lifts its lowest foliage to 1.8 m for its tree form. The pine's crown starts low, so it may need reworking before it can be a tree.
- **Rivers get creative leeway**, as in the room transitions. A river is a walk-graph feature, not the output of a drainage solve. It runs in a deep bank (impassable) along a barrier, falls over drops as waterfalls, and may vanish into a ravine or a sinkhole. Disappearing rivers are real karst behaviour, so the leeway also reads as true.
- **Caves meet the surface for real** (Topher). A cave mouth is carved into the terrain field: a 5 m tunnel whose back wall is baked black, so it reads as passage fading into pitch dark. The fade into the system (§39, at `CAVE_OY`) happens there. Aurora is reworking its caves to be about 2x larger and much deeper (uncommitted in `aurora-game/src/v2/caves/` as of 2026-10-27, `SPACING` 15 to 26 m among other changes). Port that revision here once it lands.
- **Retired once v5 ships:** v3's heightfield tiles and v2's quadtree terrain renderer for the island, v4's room mesh, backdrop and fades. **Kept:** v3's climate and biomes, v4's graph and path planning, every scatter generator, caves, towns, labyrinths.

## Build order

1. **Landform lab, forest first.** One 256 m patch of forest from a hand-written walk graph, sculpted, meshed at 1 m and flown: leaning walls, overhanging lips, ravines shading to black, drops in the allowed bands, bush walls, a carved cave mouth. Then the other biomes' vocabulary (tower, butte, arch, land bridge, channel). All of it before anything is wired to the island. This is the riskiest step: whether SDF sculpting gives Genshin's jutting rock or blobs. **Forest built** (`lab-graph.js`, `sculpt.js`, `mesh.js`); scatter is placeholder (a walkable conifer forest, bushes on thickets). Each node owns its cell of a domain-warped Voronoi (three warp octaves, so seams wander at 80, 28 and 9 m) and that cell is floor, rolling under a swell every region shares (±3.5 m at 70 m, ±0.6 m at 22 m, ±0.15 m at 7 m, its peak grade held under the 0.8 m step band). Obstacles sit only on seams: a bare cliff where the two floors differ by 5.5 m or more, else a thicket (level) or rock ridge 3-20 m thick (mostly 3-8, lumps to 20, thinning to 3 by gaps and nodes). A path edge is a gap in its seam, placed clear of any third region, with skirts ramping the two floors to meet; a bridge is a deck bowed sideways and varying ±30% in width. Karst pillars (8-24 m) stand in the open. A cliff's profile varies by region (noise at 90 m): plumb with lean, bulging up to 2.2x further out, or sloping back with its foot set out 1-10 m. A leaning cliff flares only outward as it rises, plumb for 2.5 m over its foot (a notch lower down would be a forbidden-band step) and at full lean 85% of the way up, so its lip keeps a thickness. A sloping cliff keeps the 2.5 m plumb foot and a plumb crown 5.5 m tall (a shorter crown leaves the lip a forbidden-band step above the face at a corner), and its setback is capped so the slope stays over 1.6 m per pixel along its least gradient, so only cliffs over about 8 m slope at all. The slope is its own kind, not floor. A free-standing body (ridge or pillar) keeps its neck at least half its widest, so its lean and strata shrink with its thickness; sub-lattice crumbs a flare leaves (16 cells or fewer) are dropped. Known flaw: ravine sides are plumb, without the lean near the lip. **Biome restylings built** (`style.js`, `v5-lab.html?biome=`): one set of dials per biome on the same sculptor. Jungle has slim 22-50 m towers crowding the gorges, with broadleaf trees. Canyon has thick banded mesas, slot ravines and scrub. Snow has broad, lumpy three-sided peaks (on wall tops and as free-standing spires 14-24 m wide), ridges no taller than 3 times their half-thickness, more sloping faces and sparse conifers. Swamp and desert are stand-ins. Stone arches exist only as fitted canyon rooms' ravine crossings (step 3).
2. **The verification gate** on the lab patch: reachable regions equal the graph. **Built** (`verify.js`): spans per lattice column with crossings bisected on the field, a flood at the body's limits plus ladder and rope hops, reach compared with the graph's closure, forbidden-band steps and leaks off the floor counted (a top steeper than 45 degrees along both axes' flatter side is a slide, neither walked nor a step), at least 80% of the patch floor and no more than 0.3% of it stranded, and no solid cell the bottom layer cannot reach.
3. **Rooms fitted to the macro terrain.** **Built** (`room-lab.js`, `v5-world.html`, which opens each room in `v5-lab.html?room=`).
   - **Graph and layout.** v4's planner runs with `minExits` 3, so a room with fewer exits takes any spare border. Seed 1 has 84 of 90 rooms at 3 or more; the rest are boxed in by the coast. Each room is stretched over a 256 m patch with heights scaled alike, so a slope keeps its grade. Its exits sit on its territory's rim toward their rooms, and interior nodes are spread by farthest-point sampling over the territory.
   - **Territory and boundaries.** The room's own map cell is the territory; the rest of the patch is **sea** (a water plane at sea level, the coast a boundary until swimming, §7) or **beyond**, the neighbours' ground at macro height, hazed toward the sky and wooded. Inside, the edge mixes with the slope: a drop on the downhill side, a wall uphill, thicket or ravine where level. A territory the warp splits keeps only its main piece.
   - **Floor levels.** Floors sit on a lattice: terraces 9 m apart, with a ledge 2.4 m up in a terrace's middle third, and ±0.15 m of wobble. Any two floors then differ by about 0, by a drop, or by a cliff of 6.6 m or more, so no three-area junction holds a forbidden step. In biomes with a ladder cap (forest, jungle, snow, swamp), floors **cut and fill** away from the macro terrain: a tree of the pairs nearest in macro height, from the median node out, gives each child the terrace nearest its macro level that a path can still climb to, within `ramp` and with room beside the area's other ramps (`PIN_GRADE`). So a steep room breaks its cliffs and slopes down to the breaks rather than climbing them. Canyon and desert keep their macro levels and their cliffs. Over that, each biome's `hills` swell (180 m, 2-7 m) rolls every floor so shelves read as hills, not stair steps.
   - **Edges.** Paths join floors within the biome's `ramp` (12 m, long ramps cut through the seam; canyon and desert 3 m, so their shelves join by cliff). Forest, jungle, snow and swamp allow at most 2 ladders and 1 rope a room (`ladders`, `ropes` in `style.js`): ladders take the steepest tree pairs, or a climb no path fits, and `sculptRoom`'s fallback never adds one past the cap. Canyon and desert have no cap. Spare cliffs get ropes down, ledges get drops, and a ladder becomes a rope wherever every node can still reach every other. Canyon rooms split some level pairs by a ravine crossed by a stone arch. A spare edge the floors do not honour is dropped.
   - **Floor nobody walks to** becomes rock in sculpt: a flood from every node at the body's limits, through floor 2 m clear of rock or on a trail, finds pockets pinched off between cliffs and ridges. Wall tops clear the top of any nearby cliff, since a bulging face reaches out over the floor below.
   - **Results.** Outside canyon and desert, slopes outnumber ladders and ropes 435 to 130, and in 67 of 73 rooms; no room exceeds its biome's cap. Canyon arches appear in 7 of 17 canyon and desert rooms. 83 of seed 1's 90 rooms pass the gate. The other 7 (2, 4, 31, 32, 59, 75, 89) fail on forbidden steps (3-46 px). Most are pinned ramps where the swell's octaves crest across the ramp and steepen it past 0.8; 32 is a bulging cliff top reaching far over the floor.
4. **The island:** the macro base at 2 km, the room graph, the walk graph, the full 1 m bake.
5. **LOD pyramid, seams, encoding and streaming.** Then measure on the Quest: triangles, decode time, memory.
6. **Walk, teleport and placement** on spans. Then into the game.
