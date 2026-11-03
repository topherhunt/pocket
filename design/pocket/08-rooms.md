# 8. Rooms

**(superseded by §9 for the world's architecture, 2026-10-27)** §9 keeps the graph, locks and path planning below and drops the rooms rendered alone, the fades and the backdrop: v5 is one continuous sculpted island. **(in progress, v1)** The world is a graph of bounded rooms, not one open island. Once it ships, this replaces §2's Progression and For the engine sections and its biome-wedge layout; §2 keeps the climate, the biomes' looks and the coast. Code: `src/v4/`. Labs: `v4-world.html` (the graph) and `v4-room.html` (one room). Gates: `scripts/check-v4-graph.mjs`, `scripts/check-v4-rooms.mjs`.

## Why

The open island fails in two ways that the open layout makes worse:

- **Too few distinct places per minute travelled.** Biomes are five wedges filled by one generator each, so a half-hour walk holds three memorable moments.
- **No constraint, so no thresholds.** You can route around anything, so no gate is ever a reveal and no obstacle is ever earned.

The v3 terrain also disappoints up close: a heightfield can't make abrupt verticals, so cliffs are boring and river banks uniformly rounded. In the playtest the labyrinths were the one thing that felt good: a bounded place, a goal at its centre, a reveal from the tower. Rooms generalise the labyrinth. Touchstones: Zanzarah, Majora's Mask, Pokemon routes.

## Shape

- **The macro map** is v3's bake read down to 257² at 32 m texels (`macro.js`). It lays out the rooms (coast, biomes, rivers, adjacency, each room's base height and whether its border is a wall or a drop) and draws the backdrop, shrunk about the room by the room's scale. Nobody walks on it and room floors don't follow it, and it never carries room borders: from above it is the island, not a honeycomb.
- **The graph:** one room per region of the macro map's land, joined by typed exits. N rooms is a knob, to be tuned by the sim.
- **Only the current room renders.** You change rooms through a fade. Around it, the macro terrain with the room's texels cut out is the skyline; 128 px far cards are the fallback if that reads badly. A room's drop edges are where the vistas are.
- **One biome per room.** Within ~30 m of an exit the palette and scatter blend toward the neighbour's biome (not built yet).
- **A map screen, maybe:** the graph drawn over the macro map, revealed as you go.

## The graph (`graph.js`)

Deterministic per seed, in node or the browser, ~50 ms. Co-op peers build it independently, so nothing in it may depend on engine-defined behaviour (a sort comparator that calls `rand()` is the trap).

1. **Regions.** Sites weighted by biome density and a size noise, grown by geodesic Dijkstra over the land (climbing and river crossings cost extra), three Lloyd passes. Median room is ~20-26 ha at 90-120 rooms.
2. **Edges** from shared borders: a river becomes a bridge, a big height step a climb (some become one-way drops), a biome change a pass, otherwise a path. A spanning tree plus loops (at least 3 hops apart) and extra drops, so you get shortcuts and "this is where that comes out".
3. **Places.** The wreck in the opening cove, the first village near it, towns, 2-3 settlements per people in non-neighbouring rooms (`00-requirements.md`, C17), labyrinths, the vault, each landmark at least two hops from the next so one or two plain rooms (corridors) lie between. Caves open from rugged rooms; about half come out a few rooms away, a shortcut found underground.
4. **Locks and keys** by simulated progression: a lock goes on an edge only once its key is reachable without it, so the graph is solvable by construction. Keys are plausible, and not twice in a row the same kind: standing with a people, a creature of the right element (Stone breaks rockfall, Frost freezes a crossing), or an item from someone who would have it (a rope ladder for a climb, a ferryman's token for a bridge, a hermit's map of an old trail, a guide hired at the inn). Never a literal key for a literal lock.
5. **Spheres and levels.** Each lock opens a sphere that starts above the median level of the ground before it, so you backtrack to side branches for XP. A creature should level every 2-4 fights.
6. **Overgrowth** per room from its biome, with noise: how dense the trees, how narrow the paths, how few the loops.

## A room (`room.js`, `room-mesh.js`)

A room is its macro region shrunk about its centroid to a target area (corridors 2.5-12 ha by biome, desert the largest; towns 10, settlements 7, labyrinths 6, the vault and wreck 5), planned on a 2 m grid plus an 80 m margin, then meshed. Planning takes ~0.1-0.35 s; meshing ~0.1 s for 110-180k triangles.

- **One open space, broken up.** The floor is the biome's own relief (amplitude, wavelength, and a tilt toward the macro slope; desert is flat with dunes), not the macro heightfield. The macro places the border, exits, rivers and the land beyond.
- **A path graph of at most 30 nodes:** the exits, the landmark, the cave mouth, a feature (a lake, a giant tree, a skeleton, standing stones) in every corridor, and Poisson waypoints, some widened into glades. Links are an MST plus loops, routed by noisy A* and smoothed. Lines in the lab are trails (white MST, orange loops, green unmarked spurs); dots are nodes.
- **Hidden spots:** 2-3 treasures (a chest or a nest) and a lair (a hard fight) per corridor, placed as far off the trails as the room allows and reached by unmarked spurs.
- **Barriers** break the floor into lobes without cutting a trail: strokes (hedges, rock tumbles, ravines, water, now and then a rock wall) that follow the trails' contour with a wander, some bending out to the border to close off a lobe, stopping short of trails, clearings and each other; plus blobs, ledges (3.4-4.6 m up) and hollows (as deep). Labyrinths keep the maze rule: everything off the paths is wall.
- **Three bands, no floating rock.** Each grid node is low (drop, river, water, ravine, hollow), floor, or high (border, wall, ledge). The mesher clips every grid triangle into bands and stands a sheer face on each boundary, keyed by grid edge, so the mesh is watertight. Every face is at least 3.2 m (river and pond banks 2.2 m).
- **The border** is a wall 4-9 m into the room, or a drop where the neighbour (or the sea) lies more than 12 m below; a trail squeezed through the border band notches it. A one-way drop's high side is forced to an edge you can jump off.
- **Rivers** come from the macro map's river lines at their macro width, falling in under a wall or out over a drop. Paths cross them on bridges, shared where paths share a trunk.
- **Baked light:** sun shadow, sky occlusion and canopy are baked into vertex colours.
- **Teleport-proof:** `walk` holds the level you stand on (floor, ledge top, hollow floor; bridges count as floor). The arc (`src/xr-controls.js` `_showTeleport`) must test it and hop between levels only across a step it allows; hedges and tumbles are not standable.

`check-v4-rooms` samples ten rooms (wreck, vault, towns, caves, drops, snow, desert) and checks that each is deterministic, has at most 30 path nodes, that a corridor has its feature, treasures and lair, that every node but a waypoint is joined on foot at one level, that nothing walkable lies outside except exit channels, that every face is sheer, that outside labyrinths 55-90% of the inside is standable, and that the mesh is finite.

## The tuning device

An ability or instrument: tune it to a thing (a creature kind, a place, a co-op partner) and it gets louder toward the nearest instance. It is graph-aware: it points at the door on the fastest open path, not through walls, which is also how co-op players find each other.

## Netplay

Each peer is in one room, and the relay keys rooms by graph node id. A room is deterministic from the world seed and its id, so every peer generates the same one. Wild creatures simulate per room. Peers can be in different rooms; the tuning device leads them together.

## Tuning by simulation

The playtest sim (systems/playtest-sim.md) plays the graph: rooms in place of `cellGroup`, travel time per edge, locks opening as keys come in. Targets: a level-up every 2-4 fights, every lock opening onto rooms above your level with backtracking before it, and minutes per room in a band set from the headset. Knobs: N rooms, the size spread per biome, loops, the gate mix, level bands.

## What carries over

**Kept:** v3's climate and biomes (now the macro map), every scatter generator, town layout, labyrinths, bridges, palisades, combat and the sim. **Retired once rooms ship:** v3's fine tiles and streaming, the island-wide road web, v3's cliff bands and drawn rivers.

## Build order

1. ~~The graph generator and its viewer.~~
2. ~~The room lab:~~ the path graph, bands, rivers, light. Next: real scatter (the flora pipeline) in place of placeholder trees, exit blends, and the backdrop seam.
3. **Two rooms joined in the game**, with the fade, teleport against `walk` and its levels, netplay and the backdrop.
4. **The sim on the graph.**
5. **The tuning device**, routed over the graph.

## Open questions

1. **Water amount:** swamp rooms are mostly water strokes, which reads as wetland; forest gets a stroke or two. Is that the right mix?
2. **Corners** where a border changes from wall to drop jump in height.
3. **Can a room change?** Corruption spreading, a bridge a quest builds, a season.
