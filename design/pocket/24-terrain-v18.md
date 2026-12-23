# Terrain v18

**Locked (2026-12-23).** The ten sectors ship as `public/world-v18/s0` to `s9`, all three gates clear; the water of rivers and lakes is v19.

v18 is v17 (`23-terrain-v17.md`, locked 2026-12-22) with its swamps laid anew, many more links and one-way drops, and sector borders that meet. This doc holds only what differs; the pipeline, the pack, the mesh and the gates are as v17's doc tells them, with `v17` read as `v18` in every path. The rulings behind it are in `00-requirements.md`.

Code: `src/v18/`, `scripts/v18-*.mjs`, `scripts/check-v18-{shape,walk,ladders}.mjs`, `v18.html`. Packs: `public/world-v18/`. Kept solves: `node_modules/.cache/v18/`.

## Swamp

`src/v18/swamp.js` lays islands over the plan's swamp rooms once they are on the grid. The model is Zanzarah's bog (`reference/terrain-verticality/zanzarah/swamp-*.jpg`): convex humps of earth that curve straight down into still water.

- **Shores** come from warped cells 50 m apart, their borders channels 6 to 26 m wide; a fifth of the borders hold none, which joins islands into spits. Bays and capes are rounded, islands under 220 m2 go under, and two islands never stand nearer than 8.4 m.
- **Water** is a shelf to wade, 2.6 m wide and at most 0.8 m deep, then a drop to a bed 2.25 m down at least, so no shallows join two islands. The bed deepens with distance from the shore, and holes and bars vary it, to 4.6 m at most (`deeps`).
- **Land** climbs from the shore, humps toward the middle, and carries lumps, hills and outcrops. An outcrop (`CRAG`) is a hill that climbs at a walkable slope and, if the ground lets it, breaks off on a side or two in a ledge of 1.9 to 2.4 m (`broken`), its crest going on up behind the ledge, so it is a sloped outcrop and no flat top (`side` and `run` keep its flank and its rising crest, whose slopes add up where they meet, under the shape gate's 27 degrees); the rest are plain mounds of 1 to 3 m (`mound`). Hills build on one another, but none is raised against a ledge already laid (`kept`), which would push its height into a forbidden band. The crest runs out past the ledge's ends, so every outcrop is walked up from behind and the ledge passes the forbidden heights in a metre or two. Near the shore a hill is held down to what can climb from the water.
- **All of it is reached.** The bake refuses a swamp room the start is not joined to.
- **It is laid, not settled.** `G.still` holds it firm while the floors round it are relaxed; settling it with them flattens the islands and drowns some. Only the last 3 m by the swamp's end still settle, to meet the country round it.

Everything reads the island's own coordinates, so two sectors that share a swamp lay the same one.

## Links

`src/v18/links.js`. Fallen trees and boardwalks alone cross swamp water (`crossWater`), from dry ground to dry ground; there are no fords. Elsewhere `shortcuts` looks at every place where near ground is far by path and builds the one that saves the most walk for its cost, over again. A bridge must save 8 times its span, or 12 times when it is over 50 m, and never less than 150 m. A tunnel must save 150 m and its own length, and is refused where its bore would break through a floor over it or out into the open between its mouths (`holds`); a ladder, 10 m tall at most, 150 m and 15 m more for each metre over 4.5. A swamp's logs and boardwalks must save 100 m (`SAVES`). A shorter link comes before a longer one: a bridge gives way to any link at most 0.6 of its length that saves 0.7 of its walk or more (`INSTEAD`), and the high places feet cannot reach get the shortest link there is, a metre of ladder counting as two of bridge (`climbs`).

A log lies with its middle over the water. A boardwalk turns to alternate sides at each joint, and one of three or more segments arches, from nearly flat to a steep hump, no segment steeper than 0.46 m a metre (`ARCH` in `src/v18/view.js`). A bridge over a gap spans up to 70 m, sets out square to its wall or up to 40 degrees aside, whichever lands best, and may climb 0.3 m a metre from end to end; past 0.14 it counts against the bridge, and only a rope bridge does it (`TILT`, `FAN` in `src/v18/links.js`).

## Ladders

The solve plans a ladder as a line between two standing places, and the cliff between them is roughened later. So the last step of a bake, `scripts/v18-finish.mjs`, leans each one against the finished triangles (`lean` in `src/v18/ladders.js`). It tries turns, shifts to the side and leans of 4 to 46 degrees until the rails touch the upper lip, their tops stand 1 m over the ground just behind it, the feet rest on the lower ground, and nothing is deeper than 3 cm in rock. The pack keeps the result as `feet` and `tops`; the viewer draws no ladder without them. `scripts/check-v18-ladders.mjs` measures the same rules by its own method, and all 458 pass.

The finishing step reads only a finished pack, so `node scripts/v18-finish.mjs <pack>` can be run again on its own, with no baking.

## The path overlay

The graph the gates walk has many rooms a few metres across, and drawn whole it looks like two graphs laid over each other. The finishing step writes a thinned one for the viewer (`thin` in `src/v18/overlay.js`, `graph.bin`): the largest room takes in those within 9 m by path, and one shortest way is kept between each two that remain. Every bridge, ladder, drop and slide stays. `walk.json` keeps the full graph. Show paths also draws the sector borders as magenta curtains.

## Flying in the viewer

`src/world/fly.js`, shared with v17's viewer. The camera is a ball of 1 m that slides along any ground it meets, and flies at 10 m/s within 2 m of the nearest ground in any direction, up to 1000 m/s at 500 m. Put inside solid rock, it may fly out. The game's own flight (`src/player.js`) follows the same two rules. `scripts/check-fly.mjs` checks it.

## Under the sea

The viewer's camera dives through the sea's surface and is stopped by the bed. The sectors' packs end about 12 m down, so the deeper bed is a mesh of its own, `public/world-v18/bed.bin` (`node scripts/v18-bed.mjs`, 7 s, 627k triangles, 11 MB): the same land as the packs draw it (`T` at `coast`, and its fine jitter), from 1 m down, a little under the packs' own bed to 14 m. `src/v18/bed.js` draws it only while the camera is under water, out to 1400 m, with the water's murk and the underside of its surface, so it costs nothing above. It ends at the edge of the 4.6 km box.

## Rock, sand and grass

The nearest rock texture repeats over twice v17's length (`BOULDER` in `src/v18/view.js`), and beaches wear the desert's sand. Forest, jungle and swamp wear `public/terrain/woodland-grass.webp`, whose large light and dark patches `tools/even-tile.mjs` has evened out so that its repeat does not show; the mottling comes from the vertex colours.

## Water

`src/v18/water.js` draws all water with Aurora's shader. What it mirrors is baked: `scripts/v18-skyline.mjs` stands probes over the sea and each inland sheet (every 12 m on a pool, 50 m at sea) and writes, for each compass direction, how high the horizon stands and its colour, into `public/world-v18/skyline.bin` (3 MB) for the ten packs of one prefix. Run it again after any pack is baked; it takes about 15 s. Bridges, logs and boardwalks are not in the reflections. The cost of its two 3D textures on a headset is unmeasured.

## One-way drops

Slides and tilted slabs are tried for every ledge that fits, spread out by a least gap (`SLIDE`, `TILT`); slides are laid in turns, one more to each 100 m square, so no square fills up while another has none. A slide takes any wall one cell thick between its own slabs: the mesh would round it into a hump that throws a body off. A slide's edge in the graph runs down the slope's own ground (`descent()` in `graph.js`); the bake refuses a slide that no such way leads down.

Slides are judged after every stage of the solve (`faulty` in `ground.js`), and a bad one sends it back to the settled ground (`lay`), not to the plan: about 14 s a round where the fault shows early. One fault is a low corner walled in deeper than anyone climbs (`pits`): the mesh cannot mend it.

A drop of 0.95 to 2.5 m is an edge of the graph, one way, where its lip is 1.5 m wide or more (`LIP` in `graph.js`) and the walk from its foot back to its top is longer than 80 m (`ROUND`) or there is none. The walk gate takes every one of them on the mesh.

## What crosses a border

A crossing the seam runs through still stands, in both packs, where the sector that made it and the owners of the ground have the same floor under it (within `SAME`), unless another crossing already stands within 10 m (`BESIDE` in `stitch.js`: each sector lays its own). The island's walk joins crossings by the grid points they end on, so the two ends may be in two sectors. A neighbour's slide that is only partly within the margin's known ground is no slide in this pack; its own sector checks it.

## Places put right

A few places pass every check on the plan and still cannot be held by the rock: the mesh shuts a walled-in corner at a slide's foot, a body veers off a slide onto a ledge beside it, a floor lies too steep in one corner. The mender never moves the plan's floors, so it names such a place round after round until the bake fails. `AMENDS` in `src/v18/amend.js` lists them by sector, and `alone()` in `scripts/v18-solve.mjs` sees to them after the kept solve, so that putting one right costs a stitch and that sector's bake, not a new solve:

- `slide` gives a slide up. Its ground goes back to the two rooms it ran between, and the wall stands again.
- `bank` lays a steep floor flatter. If the walls beside it hold it steep, they give way to it, but no climb does.

A place that names no slide, or no steep ground, throws: weed the list whenever the solve changes. To add one, find a fault that stands in the same spot from the bake's first mending round to its last (`mending:` in its log), then run `scripts/v18-stitch.mjs`. A neighbour whose margin holds changed ground must be baked again too.

## Sector borders

Two packs lay the same ground along a border, but each meshes, mends and reduces its own copy of the rock on it, and the mends differ. So a sector is drawn onto the finished skin of every neighbour of a lower number (`src/v18/zip.js`, called through `scripts/v18-border.mjs` after the mesh is made). Faces near the border are split to 0.8 m; points within 1.5 m of it lie on the neighbour's skin, and those out to 6 m ease back to their own. The split faces are then thinned again, to 4 cm of that shape where the two skins lie on each other and 15 cm past it: at 4 cm throughout, sector 9 came out over the triangle budget. Points move together, or cliffs crumple while both gates still pass. A wall that comes out straight is cracked again. Moving ground by a metre can also close a way out or leave a trap, so the drawn mesh is held to the mender's own checks, jittered as a pack rounds it. A place at fault keeps its own shape within 2 m, and 2 m more each time the mesh is drawn again; after seven drawings the bake fails.

Each sector leaves its skin in `node_modules/.cache/v18/s<N>-skin.bin`, so sectors are packed in order, 0 to 9; one whose lower neighbour has no skin newer than its mesh says so and is not drawn onto it. Bakes on Modal run at once and see no skins: pack them again here afterwards, from the kept mesh. When a sector is packed again, so must those of a higher number that border it be. Each drawing takes about a minute and a half, and sector 3 took three. Coarser levels are still reduced per pack, so far walls may differ by up to their level's error.
