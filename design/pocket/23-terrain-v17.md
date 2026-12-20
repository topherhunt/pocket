# Terrain v17: solved ground, shipped meshes

v17 keeps v16's world, rivers and room plan (`22-terrain-v16.md`) and changes what happens after it. The ground is solved as a grid, offline, until every walking rule holds; the rock is then dressed around those floors without moving them; and the finished mesh is decimated and shipped. The viewer loads triangles and makes none.

One sector is baked at full detail and the rest of the island is its bare coarse land, so a change is seen in minutes and not in thirty. `npm run terrain` serves the packs that are on disk at once; `npm start` first makes sure of the v5 game's island, which can take 6 minutes. `v17.html?w=s0` shows a pack and `?w=all` the ten sectors side by side under the one triangle budget, each cut off 4 m past its own border (`sectors.bin`, which every bake writes); sectors are planned apart, so ways and floors need not meet across a border. The tiles button, L or `?tiles=1` colours each tile by its level and tags it with the level, the error it aims for and its triangles.

The order, in `scripts/v17-bake.mjs`: solve (`src/v17/ground.js`), graph (`graph.js`), dress (`field.js`, `faces.js`), form the mesh (`scripts/v17-form.mjs`: press shelves out of the walls, mesh in 64 m chunks, weld and decimate, mend until the walked mesh agrees with the graph), cut into tiles, hang their skirts (`hems.js`), paint, pack.

## The solved ground

`ground.js` lays the plan on a 0.5 m grid (`relief.js` `rasterize`): per cell its room, its floor's height and the level of the water there. The grid holds at least 24 m of land past the plan on every side, for the sector's mesh to run out over. Everything after that moves those numbers until the rules hold. Nothing downstream may move a floor, so **the graph read off this grid is the truth, and the mesh is held to it.**

- **The coast** is where the heightmap crosses sea level. Slabs only raise ground there. Low floors at the plan's edge run out into the beach and seabed past it, the bed lies at least 1.7 m deep wherever it is not walked, and ground shallow enough to wade is rooms too, so nobody walks where the graph has none. Coast rocks are slabs as well, level or tilted, their sides the cracks between them.
- **Wild rock** (land no room took) is cut into slabs about 26 m wide, each a plane fitted to the land.
- **Ledges.** Every pair of cells where two rooms meet is a ledge of one of three classes: climbed (held under 0.8 m), dropped (2.25 to 2.4 m), wall (4.5 m or more). `classify` reads the class off the floors, and neighbours vote so that a class runs some metres. Where one class turns into another the ledge passes through the forbidden heights as fast as floors can slope (PASS). The cells one and two back from the ledge are held nearly as tightly, so that no step is only a lip on sloping floors.
- **`relax`** moves floors as little as it takes: none steeper than GRADE (19 degrees, which leaves room for the mesh's own error under the 25 that cannot be read), each ledge in its class, each gate's landing near level, each pool behind its bank. It sweeps only the blocks where something moved.
- **Ledges give way, floors do not** (`giveWay`). Ledges held close together at different heights would leave the room between them steeper than a floor may lie, and the only ways to stand on that are a slope nobody can read or a stair. So the ledges round such ground are let go, the floor settles to its grade, and each ledge is read again as the drop or wall it then is; the plan's own gates are let go only where nothing else helps. `join` finds the ways up again. A plan's gate whose floors stand a wall apart is never held: the plan compares its planes, and a shore room lies far below its plane where the bank cuts it.
- **Water.** No bed lies between 0.8 and 1.35 m deep: what is too deep to wade is so for certain. A swamp pool that meets lower ground gets a bank, and one whose bank still gapes runs into the dip beside it (`spill`).
- **Shape.** `widen` and `unpinch` deal with rooms that touch at a corner or along too little ground to walk; necks and scraps go to their neighbours. At the end `broaden` opens every way whose low steps all lie within 1 m of a wall or drop: the steps beside them come down, and a border under 3.5 m long is given ground from the rooms round it. A neck inside one room, such as a beach between a cliff and the sea, is given ground as well, from the sea only where no land can give it. Where it runs between deep pools, their beds beside it come up to be waded, if that is a step from it. Ways and necks are sought for each piece of a room apart, as a room's ground may lie in several that do not join.
- **Slides** are slabs like any other slab, tilted 36 to 42 degrees, cut as a chain across a wall between two rooms. A slide is always an edge between two existing rooms, never a place, and only where the plan does not already walk between them. Nobody can walk back up within 7.5 m of one, the corners of the strip the walk gate looks along: a slide that could be walked round is found after the solve (`bypassed`), and the ground is solved again with that spot barred.
- **No traps** (`walk.js`). `zones` are pieces of ground walked without a drop, `falls` the one-way edges between them, `reach` what the start reaches and what comes back. A drop under 4.15 m counts as perhaps survived, so nothing below one may be a trap. `join` brings the cheapest borders down until none is left and until every place beside home with a step under REACH is joined to it; `fill` shifts a pit or shelf level with the neighbour nearest in height. A scrap under 12 m² that is still a trap at the end takes the height and room of the kept ground beside it (`iron`). A step of 0.95 to 1.95 m between places the walk keeps apart is widened (`part`): one point of a leaning face part way up it would make two climbs of it. The solve throws if any trap is left after that.
- **Ways up** (`ascents.js`). Every high place of 100 m² or more that nothing reaches, mostly a mesa top cut from wild rock, gets a path on foot. A search over place and height (3 m by 0.5 m, at most 0.36 up per metre along, measured straight across each corner, since smoothing cuts corners and a path laid steeper has floors no settling can level) finds the cheapest way down to joined ground: leaning on a cliff or notched into its edge costs little, standing free or trenching costs much, so paths hug the rock. The line is cut into slabs 5.5 to 9.5 m long, each tilted its own way, with the same wandering borders as any other room. Each end has to touch ground within 1.5 m of its own height, or the path is laid again elsewhere. A slab that tidying the slots beside it would swallow is put back, as the path would end in the air. A top once joined is ground for the next to start from, so tops close together are climbed one from another. A path that would part walked ground looks for another way round, and a top with none stays a lookout nobody climbs.
- **Up the cliffs the plan crosses** (`crossings` in `ascents.js`, found by `unmade` in `links.js`). Where the plan joins two rooms across what is now a cliff of 4 m or more, and the walk round is 130 m or longer, a path is laid up it in the same way. It may end in one ladder of about 4.7 m at the top, where that comes out cheaper than more slabs. One crossing stands at least 70 m from the next.
- **Crossings** (`links.js`). Bridges over water, then bridges and ladders (8 m at the most) onto high places no path climbs to, then shortcuts where the walk round is long (ladders 6 m at the most). `prune` takes away any with fewer than five rooms on either side of it once it is gone (two, over a swamp's water, whose hummocks are islands), over and over until none is left. A hummock of one room is reached by a ford.

The solve (1 to 5 minutes) and the formed mesh (about 1) are kept in `node_modules/.cache/v17/`, each keyed by every file it is made from (`scripts/v17-kept.mjs`). A change to the rock alone does not solve again, and one to the levels, skirts, packing or paint draws a sector again in about 35 s.

## The rock

`field.js` turns every wall into a record (face, rim, foot, the room there is to push either way) and `faces.js` fills in its profile: a shape per stretch of about 24 m (overhang, S-curve, rubble slope under a plumb face and others), broken octaves, beds, and courses of proud and worn rock. A face never lies flatter than 50 degrees, so a wall holds no shelf. A flat stretch is broken inward. Walls go quiet near the ends of crossings and beside narrow ways, and no push enters the corridor a body needs.

A shelf part way down a wall is a trap, so the bake searches every wall for a place to stand (`shelves`) and presses the wall flatter round about, over again until there is none.

## The mesh mends itself

Each chunk is meshed with two lattice points to spare on every side, so that the smoothing gives both sides of a seam the same surface. Without them hairline cracks open along the seams, and reducing the mesh tears each into a hole a metre wide.

The mesh is made once, reduced, and then walked. `scripts/v17-mesh.mjs` reads the floors of every column of the reduced triangles and moves a body over them, so what is tested is what ships. What it finds is mended where it is if it can be (`scripts/v17-mend.mjs`), up to four times over, and only then is rock meshed again:

- **Cracked:** a wall that runs straight, along or upright (`chip.js`). A line of points square to the run goes in or out of the wall together, two or three dozen triangles a crack. Faces may not fold, lie down or come within 0.6 m of other rock. After each round of cracks the walls round them are reduced again, or cracks breed cracks. No crack goes where the last two rounds made one, or near a place that had to be meshed again. The search is four times closer than the gate's and a tenth stricter, and the gate's own search is run beside it, as either can miss what the other sees. A face under 5 cm wide ends no wall (`THIN`): one sliver would otherwise hide a straight wall from both.
- **Pressed:** a trap or a waist under 2 m². The rock within 2 m that is not the plan's own floor is reduced harder, so the shelf goes into its wall.
- **Reduced again with its corners kept:** a slope between floor and wall. It is a cliff's edge that lost its corners when the mesh was reduced, so every point within 1 m of it stays (`HOLD`), in the lighter mesh too.
- **Meshed again:** a room that does not stand on the mesh, ground walked between rooms the graph does not join, a way or crossing that is shut, a drop or slide climbed back up, a sheet of rock too thin, and whatever pressing and cracking left. The walls there keep nothing but the plan's own floors.

The last search for straight walls covers the whole sector. The bake throws if anything is left after MENDS rounds, an open edge included. It also throws if reducing the mesh tears it: meshoptimizer takes two vertices at one point for one and drops the face between them, so `decimate` merges such vertices first.

## Triangles

Walls are reduced to within 0.3 m and floors to 0.2 m; the vertices of every face that can be stood on are locked while the walls are reduced. A 64 m square still over 4500 triangles has its walls let go a little further, up to 1 m. The finest level is cut into 32 m tiles. Five coarser levels are made from the same mesh, in tiles of 64 to 1024 m, and a tile over its level's `cap` is let go by up to two and a half times its level's error. A point within a millimetre of a tile's side is put on it first, and neighbours cut their shared edge at the same points, so like levels meet without a crack; side skirts close the seam between unlike ones, and each side's is drawn only where the neighbour there is of another level. A skirt is a piece of the tile's own rock where its side cuts it, as much of it as any other level cut by that plane has air before (`hems.js`): shorter and it leaves slits metres tall on cliffs, where two levels' walls stand far apart; anywhere outside that rock and it stands in the sky as a loose triangle. The gate looks for both. A step under 0.3 m between two floors, or under twice a coarser level's error where the face is only tipped, is coloured and lit as one with them, since it would read as a dark sliver. A skirt over a metre tall takes its colour from the side's nearest rock, not from a floor beside it.

**Shading** is smooth, near and far (`shade` in `tiles.js`): every point of a level takes the mean normal of the faces round it, so no triangle shows by its own light. Only level ground and the rock beside it are shaded apart, where they meet over 60 degrees, so a ledge's rim stays a line that can be read. This costs nothing a frame and saves a third of the vertices. Small steps that come and go within a floor (`NICK`), low ones and thin ones that taper out, are coloured as that floor, or they read as splinters lying on it.

Reducing a mesh turns some faces over onto their neighbours, more at each coarser level, and they show as dark slivers. `folds.js` finds each crease that the source mesh does not have and draws a corner of the fold into a neighbour (`unfold`). Where that cannot be done within the error, the source's own vertices there are held and the mesh is reduced again, three times at the most.

**Triangles in view.** A tile splits into the four of the next finer level when the camera comes within that level's distance of its box: 32 m tiles within 24 m, 64 m ones within 48, 128 m within 128, 256 m within 320, 512 m within 800. `pick.js` then holds one eye to 46,000 triangles whichever way it turns: where the heaviest direction would go over, every distance is drawn in alike until it fits, down to a tenth, so ground close by coarsens for what lies far off, or behind you. The gate allows 50,000.

46,000 suits one sector and the bare sheets round it (s3 keeps its full distances in half its views, and 60% at the least). It does not suit the island: ten sectors at full distances cost 65k to 90k in the heaviest direction, 25k to 45k of it the two coarsest levels. Over 81 eyes about the island the distances are kept at:

| budget per eye | median | worst tenth |
|---|---|---|
| 46k | 9% | 9% |
| 60k | 28% | 9% |
| 75k | 68% | 41% |
| 100k | 100% | 88% |

So the viewer opens the island at 75k. What would let the island fit in less is a cheaper far distance: one set of coarse tiles for the whole island where each sector now has its own. The detail buttons, T and `?detail=` switch between 46, 75 and 100 (thousand), or 2, 4 and 8: each distance that many times as long whatever it costs, so 2 is one level finer. In s3 alone a typical view is 28k triangles in 21 tiles at 46, 36k in 31 at 2, and 48k in 46 at 4. Every tile in view is one draw call.

## Up close

The finest baked level has edges of about 2 m, which look coarse within a few steps. `src/v17/refine.js` makes the tiles within 16 m of the viewer (`near=` in the URL, or the 16 m and 30 m buttons) finer in memory, so none of it is baked or downloaded; the viewer does one tile a frame, 2 to 3 ms each on the Mac. On the Quest that belongs in a worker, and none of this has been tried there.

- **The mesh:** edges that fold more than 25 degrees are split twice and rounded, and rock is split until no edge is longer than about 1.6 m, then pushed up to half a metre in or out by noise read by place on the island. Floors keep their corners, so feet stay where the plan put them, and no edge along a tile's side is split, so tiles still meet.
- **The swap:** a tile changes to its finer mesh in half a second of dither, and back once it is a quarter further off than that. While it swaps, both meshes draw and the shader discards pixels; otherwise one mesh draws, with no discard.
- **The cost:** no draw calls, and these triangles in the heaviest 90-degree look, over and above the budget `pick.js` keeps to (80 places a sector, medians by sector):

| within | median place | worst tenth | worst place |
|---|---|---|---|
| 16 m | 8k to 19k | 15k to 38k | 67k |
| 30 m | 11k to 30k | 21k to 49k | 74k |

A tile is a whole column of ground, from the canyon floor to the mesa's top, so where the walls are tall most of that is far from the viewer. Counting only what lies within reach, 16 m adds about 4k to 5k at the median and 7k at the worst tenth, and 30 m 12k to 14k and 22k (s3, s4, s5). Refining part of a tile would get there; it is not built.

The button, F, or `fine=0` in the URL shows the ground as baked. Walking follows the baked ground either way.

## The ground's texture

A face wears one texture, and only the cliff faces that border ground blend two, as Aurora's do (`view.js`). A floor is the biome's own tile, coloured by `floor.webp`. Any other face is Aurora's boulder texture on the face's main plane, in the rock's own colour. The angle of a face never tints it: that gave each large triangle a shade of its own, worst on snow. On a cliff, texture, colour and snow blend together from ground to rock over the 3 m below the ground at its top and the 1.5 m above the ground at its foot, however large its triangles are. `edges.js` measures those distances on the mesh when it is baked, across tile sides, and packs them per vertex, so a pixel only reads an interpolated number. The boulder tile doubles in size each time the distance does, so its repeats never show. The tiles are Aurora's, but canyon floors take the sand one, as the canyon's own is all dark wavy bands. Snow lies on floors by its share and fades out over the same blend.

On the Quest the blend faces are to be a second program, as in `design/07-terrain-material.md` "Cheap and blend triangles": a tile's indices sorted with the single-texture faces first, and near tiles drawn twice. About 40 to 45% of the finest level's triangles border ground, being the small ones along edges. Standing in a room they cover 7 to 17% of the ground's pixels at the median and 28 to 32% in the worst tenth of views (sectors 3, 7 and 9, 24 views each). The viewer uses one program with a branch.

Shadow, ambient light, the worn paths and the blends between biomes are all baked: into the two maps for floors, per vertex for walls. The sun stands still.

## The layers

`node scripts/v17-layers.mjs <sector ...>` makes the stages before the finished mesh viewable, each with the same tiles and levels: `macro`, `land`, `coast`, `planned` (the slabs as the plan lays them) and `settled` (as the solve leaves them). They go to `public/world-v17/layers/s<N>/`, about 40 MB and a minute a sector. Keys 1 to 5 switch in the viewer, 4 flipping between the two slab stages, and `layer=` in the URL opens one. They are for review alone: no gate reads them.

## In the cloud

`node scripts/v17-cloud.mjs <sector ...>` bakes and checks each sector in its own container on Modal (`tools/cloud/run.py`, its `node` function), makes its layers, and puts all of it where a local run does. Either will do: one sector from nothing, its checks and layers included, takes 8 to 30 minutes and $0.03 to $0.10, and all ten run at once for about $0.65. It starts from nothing each time, so a sector whose solve and mesh are kept here is quicker here; and it brings back what it kept, so the next change to the tiles alone can be drawn here at once.

## The gates

- `node scripts/check-v17-walk.mjs s0 --list`: the pack walked against its own graph. Rooms, ways (both ways), drops and slides (one way only), crossings, dead ends, traps, and ground reached that no room holds.
- `node scripts/check-v17-shape.mjs s0 --list`: ledge heights, slopes between floor and wall, straight walls, holes in the skin, loose rock, thin sheets, waists, seams between unlike levels that can be seen through, skirts that stand out of their own rock, and the triangles and draw calls of every view. Each failure is a URL that looks at it from open air. Both gates leave what failed in the pack (`walk-gate.json`, `shape-gate.json`), and the viewer's first line tells it with the time of the bake.

Slides and a metre and a half round them, ground past the plan, and walls over a metre under water are held to no shape rule. Ledges of a forbidden height are counted in runs over 4 m; shorter ones are where a ledge passes from one class to the next.

## The pack

`node scripts/v17-bake.mjs --sector 0` writes `public/world-v17/s0/`. Everything is little-endian.

- `index.json`: `{ seed, sectors, start: [x, y, z], map: { x0, z0, w, h, res }, levels: [{ size, err, near }], tiles: [tile], far: [tile], water: [{ at, n }], built: [link], stats }`. A tile is `{ l, x, z, s, y0, y1, nv, ni, is, at }`: its level (index into `levels`, 0 the finest), its least corner and size in metres, its height span, its counts of vertices and indices, and its byte offset in `land.bin`. Its indices come in six runs: the side skirt at its least x, the one at its least z, its ground, the skirt where the sector's mesh itself ends, and the side skirts at its greatest x and greatest z. `is` holds where the second to the sixth start. One range of them draws the ground with the side skirts it needs. The tiles of one level cover the sector's whole box; a tile's four children are the tiles of level `l - 1` inside its square. `near` is the distance (m, from the camera to the tile's box) inside which a tile of that level is split into its children. `far` tiles are the rest of the island, at the one resolution, always drawn, and lapped under the sector's edge.
- `land.bin`: per tile, from `at`, aligned to 4: positions `Uint16 x 4` per vertex (x, y, z, and how strongly the rock shows its beds: metres = tile corner + v / 65535 * [s * 1.25, y1 - y0, s * 1.25], where x and z start at the corner less s / 8 and y at `y0`), normals `Int8 x 4` (normalized), colours `Uint8 x 4` (r, g, b sRGB, and the distance to the ground at the top of its wall), aux `Uint8 x 4` (ambient light, sun, the distance to the ground at its foot, and `floor`: 255 where the vertex takes its colour, light and snow from the maps instead; distances as `edges.js` packs them. In the layers and the rest of the island the two distances are instead how much rock texture it takes, and its snow), then `ni` indices as `Uint16`, padded to 4.
- `floor.webp`: the floors' colour from above, one texel to a grid cell: texel (i, j) is the ground at (x0 + i * res, z0 + j * res). `light.webp`: the same for light, r ambient, g sun.
- `soil.bin`: raw deflate of two byte grids, every other cell each way: which biome's tile the ground takes, and how much snow lies on it. Never as a WebP: its colour compression bleeds sun and shade into the snow.
- `water.bin`: the swamp's water, `n` floats from byte `at`: x, y, z per vertex, three to a triangle.
- `trees.bin` and `graph.bin`: as v16 writes them (`scripts/v16-bake.mjs`). `built`: bridges, ladders and the rest, `{ kind, ax, ay, az, bx, by, bz, w, sag, low, water }`, kinds `plank`, `log`, `rope`, `ladder`; tunnels and arches are in the mesh and listed too.
- `walk.json` and `walk.bin`, for the walk gate only: the graph's rooms and ways, and the room and kind of every cell.
