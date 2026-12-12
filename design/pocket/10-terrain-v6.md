# Terrain v6: land first, rooms cut from it

The generator in `src/v6/`. It answers the rulings in `00-requirements.md` "World and rooms" (a room is an open patch of contiguous access, hundreds of them, one island-wide graph, ledges carry the height, foliage is decoration) and shares nothing with v5. Status: an experiment awaiting Topher's eye; nothing in the game reads it. R1-R18 of `09-terrain-v5.md` describe the abandoned room and were not consulted (C59).

Run it: `npm start`, then `http://localhost:6271/v6.html`. Re-bake after any change to `world.js`, `plan.js`, `field.js` or `paint.js`: `node scripts/v6-bake.mjs island 1` (about 10 s; the viewer's HUD reads THE BAKE IS STALE when the bake's plan signature differs from its own).

## The three layers

1. **Macro** (`world.js`). A coast of radius about 1240 m, five biome sectors round a central snow crown, a coast-to-crown profile per sector, ridges on the sector boundaries. Highest ground about 300 m.
2. **Landform** (`world.js`). One deformer per biome turns its sector profile into that biome's shape: forest hills, canyon plateaus at their own levels with slots between, jungle pillars over a low floor, a broad low desert with a few mesas, a swamp barely above its water, a snow crown with flattened valleys and sharpened crests. The result is one elevation `T(x, z)`.
3. **Pathability** (`plan.js`). `T` is cut into rooms and the rooms into one graph. This is where every ledge comes from.

## Rooms

About 52,000 warped Voronoi cells (roughly 70 m2 each, thinned by biome) are clustered into rooms: from a seed cell, take in neighbours that lie within a tolerance of the seed's plane, up to a size drawn mostly small and sometimes vast. A room is a tilted plane fitted to its cells, then knocked a little off true (offset and tilt per biome). On ground too steep to walk straight up, the room is a ramp that climbs across the fall line. Each plane carries its biome's floor detail (hummocks, slickrock, roots, dunes, marsh, drifts), so a room is not flat.

Because every room is its own plane, a ledge stands along every border and pinches out wherever two planes cross. Nothing is quantized to levels, so there are no terraces: a ledge's height varies along its run.

## The graph

Borders that already pinch out are gates. The plan then adds the cheapest crossings that join what is still apart (a nudge of a plane, a ford, a span) and breaches a way into anything large left walled off. A solver shifts and tilts planes until each link is level at its point, with big rooms moving least. Spans (from the top of a tall ledge straight out to a room at about the same height) are kept only where the solved ground still carries them: both ends in their rooms, a climbable deck, air beneath. Short ones are rock arches, the rest rope bridges; either way the path crosses over the rooms below.

The walk is then checked on the solved planes: a border is walked both ways where its step is under 0.9 m, one way down where under 2.5 m. A room you can drop into and not leave gets a gate back.

In the swamp the borders are mostly water: a channel too deep to wade runs along them, broken by fords.

## From plan to mesh

- `field.js`: a signed field over any window of the plan. Each room near a column is a prism up to its floor; the ground is their union. A room's footprint is pushed in and out with depth (lean, strata, flutes, bulges, blocks) by a per-biome rock style, so ledges batter, overhang and break into blocks. Arches are brushes added to the field.
- `nets.js`: surface nets. `paint.js`: per-vertex colour, rock mask, occlusion and sun shadow, plus a worn track from each crossing into its room.
- `tile.js`: `buildTile(plan, x, z, size, res)`, the one place a tile is made. `scripts/v6-bake.mjs` bakes the 256 m tiles at 4 m; `tile-worker.js` builds finer ones in the viewer.
- `view.js`: a quadtree of tiles 32 / 64 / 128 / 256 m across at 0.5 / 1 / 2 / 4 m a cell, split when the camera is within 48 / 130 / 300 m. A tile stays on screen until all four quarters can replace it.

**The field is analytic, not a stored voxel grid.** It is evaluated on demand at whatever resolution a tile asks for. A stored grid at 0.5 m over the island would be tens of gigabytes; the plan (about 200 MB in memory, built in 1-3 s) is the only stored state, and every tile at every level is the same function sampled more or less finely. That is also why neighbouring tiles cannot tear: they sample one field. Detail finer than a tile's cell is switched off at that level, which is what tore v6's first version.

## Measured, seed 1

| | |
|---|---|
| Rooms | 8,974 (median 3 cells, mean 5.8, 90th percentile 13, largest 149 cells, about 100 m across) |
| Links | 8,960, of which 4,727 natural gates, 121 breaches, 414 spans (150 rock arches, 264 rope bridges) |
| Reach | 96.1% of ground on foot from the start; no room that traps |
| Ledges by border sample | level 18.0%, climbable 6.0%, drop-only 17.1%, hurts 14.6%, deadly 37.5%, water 6.8% |
| Bake | 99 tiles, 1.54 M triangles, 23,734 trees and boulders, 38 MB |

Floor slope by share of walked ground (`node tmp/v6/slope-diag.mjs`):

| Biome | under 10 deg | 10-20 | 20-30 | over 30 |
|---|---|---|---|---|
| Forest | 32.5% | 51.5% | 15.0% | 1.0% |
| Canyon | 64.6% | 30.7% | 1.6% | 3.2% |
| Jungle | 40.2% | 45.1% | 12.7% | 2.0% |
| Desert | 54.9% | 42.8% | 1.4% | 0.9% |
| Swamp | 75.4% | 21.5% | 1.2% | 2.0% |
| Snow | 4.4% | 59.4% | 35.7% | 0.5% |

Snow carries more 20-30 degree ground than "some" allows.

## Known gaps

- Rooms number thousands, not hundreds, because most are a few cells. The cluster sizes are one table in `world.js` (`cells`).
- 3.9% of ground is not reached from the start; over a third of border samples are deadly drops.
- No rivers outside the swamp, no lakes, no tunnels or caves, no districts, and the graph has no road hierarchy.
- Floors read as large fields of one colour at eye level; trees and boulders are placeholders with no collision.
- Cost on Quest 2 is unmeasured. A 0.5 m tile takes up to about a second to build on a desktop core, and each of the viewer's workers holds its own copy of the plan.
- One seed only. No gate or test covers it.

## Scratch tools (`tmp/v6/`, not in git)

`stats.mjs` (the numbers above), `slope-diag.mjs`, `arch-diag.mjs` (spans: level, clearance), `tile-sweep.mjs <x> <z>` (build every tile round a point, flag slow ones), `mesh-check.mjs <x> <z>` (unpaired edges, i.e. holes, in the tiles round a point), `spots.mjs` (viewpoints), `shots.mjs` (stills), `fly.mjs` (recordings), `grab.mjs` (frames out of a recording), `stills.html` (the gallery).
