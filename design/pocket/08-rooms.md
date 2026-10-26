# 8. Rooms

**(in progress, v1)** The world is a graph of bounded rooms, not one open island. Once it ships, this replaces §2's Progression and For the engine sections and its biome-wedge layout; §2 keeps the climate, the biomes' looks and the coast. Code: `src/v4/`. Labs: `v4-world.html` (the graph) and `v4-room.html` (one room). Gates: `scripts/check-v4-graph.mjs`, `scripts/check-v4-rooms.mjs`.

## Why

The open island fails in two ways that the open layout makes worse:

- **Too few distinct places per minute travelled.** Biomes are five wedges filled by one generator each, so a half-hour walk holds three memorable moments.
- **No constraint, so no thresholds.** You can route around anything, so no gate is ever a reveal and no obstacle is ever earned.

The v3 terrain also disappoints up close: a heightfield can't make abrupt verticals, so cliffs are boring and river banks uniformly rounded. In the playtest the labyrinths were the one thing that felt good: a bounded place, a goal at its centre, a reveal from the tower. Rooms generalise the labyrinth. Touchstones: Zanzarah, Majora's Mask, Pokemon routes.

## Shape

- **The macro map** is v3's bake read down to 257² at 32 m texels (`macro.js`). It lays out the rooms and draws the backdrop. Nobody walks on it, and it never carries room borders: from above it is the island, not a honeycomb.
- **The graph:** one room per region of the macro map's land, joined by typed exits. N rooms is a knob, to be tuned by the sim.
- **Only the current room renders.** You change rooms through a fade. Around it, the macro terrain with the room's texels cut out is the skyline; 128 px far cards are the fallback if that reads badly. A room's drop edges are where the vistas are.
- **One biome per room.** Within ~30 m of an exit the palette and scatter blend toward the neighbour's biome (not built yet).
- **A map screen, maybe:** the graph drawn over the macro map, revealed as you go.

## The graph (`graph.js`)

Deterministic per seed, in node or the browser, ~50 ms. Co-op peers build it independently, so nothing in it may depend on engine-defined behaviour (a sort comparator that calls `rand()` is the trap).

1. **Regions.** Sites weighted by biome density and a size noise, grown by geodesic Dijkstra over the land (climbing and river crossings cost extra), three Lloyd passes. Median room is ~20-26 ha at 90-120 rooms.
2. **Edges** from shared borders: a river becomes a bridge, a big height step a climb (some become one-way drops), a biome change a pass, otherwise a path. A spanning tree plus loops (at least 3 hops apart) and extra drops, so you get shortcuts and "this is where that comes out".
3. **Places.** The wreck in the opening cove, the first village near it, towns, one settlement per people, labyrinths, the vault, each landmark at least two hops from the next so one or two plain rooms (corridors) lie between. Caves open from rugged rooms; about half come out a few rooms away, a shortcut found underground.
4. **Locks and keys** by simulated progression: a lock goes on an edge only once its key is reachable without it, so the graph is solvable by construction. Keys are plausible, and not twice in a row the same kind: standing with a people, a creature of the right element (Stone breaks rockfall, Frost freezes a crossing), or an item from someone who would have it (a rope ladder for a climb, a ferryman's token for a bridge, a hermit's map of an old trail, a guide hired at the inn). Never a literal key for a literal lock.
5. **Spheres and levels.** Each lock opens a sphere that starts above the median level of the ground before it, so you backtrack to side branches for XP. A creature should level every 2-4 fights.
6. **Overgrowth** per room from its biome, with noise: how dense the trees, how narrow the paths, how few the loops.

## A room (`room.js`, `room-mesh.js`)

A room is planned on a 2 m grid over its region plus a 96 m margin, then meshed. Planning a room takes ~0.5-1.5 s; meshing ~0.3-0.8 s for 400k-1M triangles.

- **Its own path graph decides the obstacles.** Nodes are the exits, the landmark, the cave mouth and Poisson waypoints (closer in labyrinths, some widened into glades); links are an MST plus short loops, routed by noisy A* and smoothed. Everything farther than a clearance from those paths is obstacle, masked by noise: a room is a network of routes between walls, not a blob with exits.
- **Three bands, no floating rock.** Each grid node is low (a pit, trench or drop), floor, or high (a mesa or wall). The mesher clips every grid triangle into bands and stands a sheer face on each boundary, keyed by grid edge, so the mesh is watertight and nothing hangs in the air. Every face is at least 3.2 m (river banks 2.2 m).
- **The border** is a wall 4-9 m into the room, or a drop where the neighbour (or the sea) lies more than 12 m below. A one-way drop's high side is forced to an edge you can jump off.
- **Rivers** come from the macro map's river lines. Where one enters under a wall it can come in as a waterfall; where it leaves over a drop it falls over the edge with a view. Paths cross them on bridges, shared where paths share a trunk.
- **Baked light:** sun shadow, sky occlusion and canopy are baked into vertex colours, so a dense forest room is darker on its floor.
- **Teleport-proof:** `walk` marks floor nodes plus bridges. The arc (`src/xr-controls.js` `_showTeleport`) must test it, so you can't land on a wall top or out of the room. Unreachable ledges inside are deliberate.

`check-v4-rooms` samples ten rooms (wreck, vault, towns, caves, drops, snow, desert) and checks that each is deterministic, every exit, landmark and cave mouth is joined on foot, nothing walkable lies outside except exit channels, every face is sheer, obstacles cover at least 15%, and the mesh is finite.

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
3. **Two rooms joined in the game**, with the fade, teleport against `walk`, netplay and the backdrop.
4. **The sim on the graph.**
5. **The tuning device**, routed over the graph.

## Open questions

1. **"Most corridors should contain..."** (the note was cut off).
2. **Room size:** rooms are 13-70 ha at 90 rooms. With teleport hops of ~10 m, is that too big? Smaller rooms means more of them for the same island.
3. **Water amount:** wet biomes (swamp, jungle, forest) flood every pit, which reads as wetland; is that wanted in forest?
4. **Corners** where a border changes from wall to drop jump in height.
5. **Can a room change?** Corruption spreading, a bridge a quest builds, a season.
