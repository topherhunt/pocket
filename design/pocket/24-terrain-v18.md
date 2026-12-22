# Terrain v18

v18 is v17 (`23-terrain-v17.md`, locked 2026-12-22) with its swamps laid anew, many more links and one-way drops, and sector borders that meet. This doc holds only what differs; the pipeline, the pack, the mesh and the gates are as v17's doc tells them, with `v17` read as `v18` in every path. The rulings behind it are in `00-requirements.md`.

Code: `src/v18/`, `scripts/v18-*.mjs`, `scripts/check-v18-{shape,walk}.mjs`, `v18.html`. Packs: `public/world-v18/`. Kept solves: `node_modules/.cache/v18/`.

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

## One-way drops

Slides and tilted slabs are tried for every ledge that fits, spread out by a least gap (`SLIDE`, `TILT`); slides are laid in turns, one more to each 100 m square, so no square fills up while another has none. A slide takes any wall one cell thick between its own slabs: the mesh would round it into a hump that throws a body off. A slide's edge in the graph runs down the slope's own ground (`descent()` in `graph.js`); the bake refuses a slide that no such way leads down.

Slides are judged after every stage of the solve (`faulty` in `ground.js`), and a bad one sends it back to the settled ground (`lay`), not to the plan: about 14 s a round where the fault shows early. One fault is a low corner walled in deeper than anyone climbs (`pits`): the mesh cannot mend it.

A drop of 0.95 to 2.5 m is an edge of the graph, one way, where its lip is 1.5 m wide or more (`LIP` in `graph.js`) and the walk from its foot back to its top is longer than 80 m (`ROUND`) or there is none. The walk gate takes every one of them on the mesh.

## Sector borders: planned, not built

Two packs lay the same ground along a border, but each meshes, mends and reduces its own copy of the rock on it. The mends differ, and that is every fault seen there: walls that are not quite one another, shards where one copy pokes out of the other.

Every sector's grid is snapped to the same 64 m squares, so the chunks the mesh is made in already coincide. The plan: each chunk on a border has one owner, which meshes, mends and checks all of it; every other pack takes that chunk as it is and mends none of it. Both sides of a chunk's edge already keep the same points (`seams.js`). It needs:

1. chunks small enough to lie whole within each owner's margin (now 40 m), or a wider margin;
2. the owner's checks to cover the neighbour's ground in the chunks it owns;
3. packs baked in the order of ownership, and the mend loop kept off taken chunks.

The risk is a fault that can only be mended inside a taken chunk; the bake must then say so and send it to the owner. Coarser levels are still reduced per pack, so far walls may differ by up to their level's error.
