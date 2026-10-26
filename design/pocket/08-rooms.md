# 8. Rooms

**(proposal, v0)** The world is a graph of bounded rooms, not one open island. Once decided, this replaces §2's Progression and For the engine sections and its biome-wedge layout; §2 keeps the climate, the biomes' looks and the coast.

## Why

The open island fails in two ways that the open layout makes worse:

- **Too few distinct places per minute travelled.** Biomes are five wedges filled by one generator each, so a half-hour walk holds three memorable moments.
- **No constraint, so no thresholds.** You can route around anything, so no gate is ever a reveal and no obstacle is ever earned.

And the terrain itself disappoints up close: a heightfield can't make abrupt verticals, ledges or overhangs, so cliffs are boring and river banks are uniformly rounded. The caves, made from a signed distance field, feel natural and adventurous on one tiling texture. In the playtest, the labyrinths were the one thing that felt good: a bounded place, a goal at its centre, and a reveal from the tower. Rooms generalise the labyrinth.

Touchstones: Zanzarah, Majora's Mask, Pokemon routes, and Shadow's stitched rooms.

## Shape

- **The macro map** is the island at about 256² (27 m texels), from v3's climate and biomes. It does three jobs: it decides where rooms are and what they're like, it draws the skyline seen from inside a room, and it's the honeycomb on the map screen. Nobody walks on it.
- **The graph:** one room per Voronoi cell of the macro map's land, joined by typed exits. N rooms is a knob, tuned by the sim (start around 60, try 120).
- **A room** has its own procedurally generated terrain, generated from its cell, its seed and its exits. You enter it through a fade, like a cave system. It has walls round its border and often obstacles inside it.
- **One biome per room.** Within ~30 m of an exit, the palette and scatter blend toward the neighbouring room's biome, so the exit itself says "this way climbs into the snow".
- Underground systems (§39) and building interiors are nodes of the same graph, reached from exits in a room.

## The graph

Generated in node, deterministic per seed, before any room is built.

1. **Sites.** Poisson-disc points over land, with spacing set by biome and relief: dense and small in canyon and jungle, sparse and vast in desert and swamp. Then one or two Lloyd relaxations, and the cells are clipped to the coast. Cell area spreads widely (for example 0.02-0.6 km²); the vast desert erg where you get lost is one big cell.
2. **Attributes from the macro map.** Each cell records its majority biome, its mean height and relief, its macro slope and aspect, and what crosses it: a big height step (a cliff band), a river, the coast, a peak. These choose the room's archetype and its features. A cell straddling a macro cliff gets a cliff inside it.
3. **Candidate edges** come from the Voronoi adjacency (Delaunay). Each candidate gets a kind from what lies on the border the two cells share: a large height step becomes a one-way drop (down) or a climb that needs an ability (up), a river becomes a bridge or a ford, a biome change becomes a pass, and a level border becomes a plain gap.
4. **Keep a subset.** A spanning structure from the start (the opening cove) to the goals, plus deliberate loops, with the rest of the candidates dropped. Loops matter: they make shortcuts, one-way drops that return you somewhere familiar, and the "oh, this is where that comes out" moment. Technique: cyclic lock-and-key generation (Joris Dormans' mission and space graphs; the cycles in *Unexplored*), where a lock is placed on the graph only after its key is reachable before it.
5. **Places.** Towns, peoples' settlements, labyrinths, cave mouths, aeries, Builder ruins and the Vault are assigned to rooms by the same rules the site registry uses today (towns within 1 km of the coast, and so on). A cave system can join two rooms underground, which is a shortcut you find.
6. **Levels.** Each room gets a level band from its biome tier and its gated depth (the locks between it and the start). The rule that makes you backtrack: **when a lock opens, the rooms behind it are above the level you're expected to be at that moment.** The side branches you've already opened supply the XP to catch up.

### Gates

| Kind | Opens with | Notes |
|---|---|---|
| Plain | Nothing | Most edges |
| One-way drop | Nothing, downward only | A ledge you jump off; the way back is elsewhere |
| Ability | A creature of the right element walking out | Stone breaks rockfall, Frost freezes a crossing, Wind glides a gap, Gloom sees through a dark grove. Taming opens the world. |
| People | Standing with whoever holds it | Windsworn passes, Bonewarden gates, palisade gates against the corruption (§5) |
| Key | A thing carried | Rare; a quest's payoff |
| Corruption | Clearing a zone | Sparse before the Vault; once the door has let the strain through (§7), it spreads and closes routes you already know |

## A room

**Inputs:** the cell's polygon, macro relief and features, biome, archetype, level band, exits (their kind, their position on the border, their neighbour's biome), its places of interest, and whether a road runs through it and between which exits.

**Output:** a walkable floor (a heightfield where the ground is gentle), walls and rock built as an SDF and meshed by the caves' surface nets, so ledges, overhangs, sheer banks and arches come cheap, then scatter from the existing generators, the exit portals, and spawn groups.

- **Walls are teleport-proof.** The arc (`src/xr-controls.js` `_showTeleport`: up to ~10 m out, ~1 m of lift) lands where it first dips below `Walk.heightAt`, which is single-valued, so overhangs and stacked ledges need the arc to march the room's walk surface the way `CaveWalk` does, and never land on a wall's top or past it. Inside, unreachable ledges are deliberate: a visible goal you reach some other way.
- **Inside obstacles** make the room's own small graph: chasms, rock spines, water, thickets, palisade labyrinths. A room is a place you explore, not a corridor you cross.
- **Scale:** the room's footprint is its cell, times a factor k near 1, so the skyline you see from inside agrees with the map.
- **Archetypes** are the main creative work. Two per biome to start, for example: forest grove hollow and forest ravine; swamp braided channels; canyon slot maze and mesa top; desert erg and salt flat; jungle gorge with plunge pool; snow cirque and glacier tongue. Plus town rooms and labyrinth rooms, which can sit in any biome. Each room also gets one hero landmark, a creature group found only there, and one secret.

## The view out

The skyline beyond a room's walls is the macro map, drawn low-resolution, with the room's own cell cut out of it and the near band hidden behind the walls. From a high point (a labyrinth tower, a peak room) you see the whole island laid out: the peaks, the honeycomb's ridgelines, and the far lights of towns placed where their rooms are. A town you can see has an exit leading roughly toward it.

## Netplay

Each peer is in one room, and the relay keys its rooms by the graph's node id. A room is deterministic from the world seed and its id, so every peer generates the same room, the way cave systems work now (§39). Wild creatures simulate per room. Peers can be in different rooms; a "go to my partner" action follows the graph.

## Tuning by simulation

The playtest sim (systems/playtest-sim.md) plays the graph instead of the baked island's cells: rooms in place of `cellGroup`, travel time per edge, locks opening as keys come in. Targets:

- One of your creatures levels up roughly every 2-4 fights.
- Every lock opens onto rooms above your level, and the sim shows you backtracking to side branches before going through.
- Minutes per room, and minutes between new things, land in a band (to be set from the headset).

The knobs it tunes: N rooms, the cell-size spread per biome, the loop count, the gate mix, and the level bands.

## What carries over

**Kept:** v3's climate and biome classes (now the macro map), the cave field, mesh and walk (now room walls and floors), every scatter generator, town layout, labyrinths, bridges, palisades, the combat and the sim.

**Retired once rooms ship:** walking on v3's fine tiles and their streaming, the island-wide road web (roads become exits joined across a room), and v3's cliff bands, ledges and drawn rivers (rivers become a feature inside each room, banks sculpted).

## Build order

1. **The graph generator and a viewer.** Node module plus a page: the honeycomb over the macro map, edges coloured by kind, rooms by biome and level, places marked, seed and N as sliders.
2. **A room lab.** Pick a node, generate its room, fly and teleport around it in the browser. Start with three archetypes.
3. **Two rooms joined in the game**, with portals, netplay and the skyline.
4. **The sim on the graph.**
5. **The rest of the archetypes**, then the switch.

## Open questions

1. **Rooms on the map screen:** the full honeycomb from the start, or revealed cell by cell as you visit?
2. **Skyline seam:** how high must border walls be for the macro skyline to read as continuous, and is a room in a bowl the default?
3. **Neighbours seen over walls:** from a tower, do the near neighbouring rooms show as their own low-LOD meshes, or only as the macro map?
4. **Room size in walking terms:** with teleport hops of at most ~10 m, what's the smallest room that still feels like a place, and the largest before it feels empty?
5. **Can a room be revisited and changed?** Corruption spreading, a bridge built by a quest, a season?
