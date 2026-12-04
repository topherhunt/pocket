# Terrain restart: status

Written 2026-12-03 by the terrain session, for whoever restarts the island terrain. Topher's verdict on the last result: "really disappointing ... This does not look anything like Genshin Impact. It does not even look as organic as Zanzarah does. It looks like very overt, clear stair steps with very blatant obstacles placed between them. We need to start afresh." Rulings live in `design/pocket/00-requirements.md` (this verdict is C54 there, an open conflict); how the current generator works is in `design/pocket/09-terrain-v5.md` "One sheet". This file is the recap: goals, what was tried, what it ran into, and what state the repo is in.

## Where it stands

- Three terrain passes were shown this session and all three were rejected on sight: a mountain made of rock spikes on low ground ("cheating at the metric"), a solid mountainous ground with no rooms on it (accepted as a macro profile only: "you lost the rooms"), and rooms of level benches joined by ramps on that ground (C54, above).
- The one thing Topher accepted is the macro elevation profile: solid ground, 344 m summit, ten distinct tops. It is not 400-500 m, and no working rooms stand on it.
- Nothing from this session is committed. The bake on disk and in the game is still the first rejected pass.
- That session did not find a way to hold all the goals at once. The section "The hard problems" says why, as far as it is understood.
- A second session then took Topher's fresh-start brief (ledger: "Wide open to the eye, a graph underfoot", conflicts C55-C58) and built a new generator from scratch beside v5: "The v6 experiment" below. Topher has not yet judged it.

## Goals

From the ledger, in Topher's terms (dates are rulings):

- **The island is the main character**: massive, sprawling, quite vertical. From the shore you look up at biomes climbing toward snowy peaks; in the snow you are in a different world far above the rest. "Boringly flat" fails.
- **Mountains, plural, at every scale**: a 400-500 m summit aimed at aggressively, several other peaks over half of it, massifs carrying lesser massifs, valleys, jagged peaks, a real spine. V3's structure, with less of its 30-45 degree slope everywhere.
- **The mountain is the ground itself, solid.** Unwalked rock standing on low ground does not count ("cheating peaks"). Elevation is judged with the rock taken away.
- **Walked ground is at most rolling hills.** No 45 degree walking. Height comes from ledges and cliffs; flat or flattish segments are joined by gradual ramps. Steep macro height must not make all walkable ground steep.
- **Layered verticality**: a climb uses its horizontal space. Not flat ground and then one 20-40 m wall. Genshin's heightmaps are the model.
- **Rooms stay.** One continuous island of about 42 bounded rooms (impassable gulfs and cliffs between them), each a graph of paths with ups and downs, bridges, ladders, ropes, water. The locked room criteria R1-R18 (`09-terrain-v5.md`) and the terrain musts (rooms 80%+ walkable; every edge reads as a step, a droppable ledge or a death drop).
- **Each biome has its own landform**: snow on the peaks only; canyon plateaus with intense climbs; forest gentle contiguous paths with milder cliffs; jungle pillar karsts, some bridged; desert rolling dunes with buttes and mesas; swamp flattish, oppressive and mazelike (minor stair-stepping allowed).
- **It must look organic.** Reference games: Zanzarah (each room a mix of flat, mild slope, trees, obstacles, hills and cliffsides; the cliff is the fence) and Genshin Impact (massive verticality while you always walk gentle grass or path). Frames and eight lessons: `reference/terrain-verticality/index.html`.

## Priorities

My reading of how Topher has ranked these when they pulled apart. The first is his words today; the rest are inferred from which pass he rejected for what, and want his confirmation.

1. **The look, judged by eye against the references.** Every rejection this session was visual and immediate. No number rescued a pass.
2. **Honest mountains**: solid high ground, never a metric met by a construct.
3. **Gentle walking** inside the steep world.
4. **The room structure** (path graph, crossings, cliffs as fences).
5. **The summit number.** 344 m of solid ground was accepted as "looks good" where 411 m of crown rock was thrown out.

## What was tried

| Pass | What it was | Result |
|---|---|---|
| Reference study | Frames from Zanzarah and Genshin, eight lessons, per-biome notes | Accepted; images gitignored, findings committed |
| Room over room (commit `192606c`) | Each room near level, tall border cliffs between rooms, doors at one height | Superseded the same day by the layered-verticality ruling: flat ground and then one tall wall fails |
| Mountain pass (bake `fdc07a0ed0b2b13c`) | `peaks.js`: unwalked rock massifs standing on the room ground, crown to 411 m | Rejected: "a mass of much lower land with a few unclimbable spiky peaks". Still the bake on disk |
| Solid ground ("g2") | `baseOf` grades raised per biome (snow 1.35, canyon 1.2, jungle 1.1, forest 0.6, desert 0.45, swamp 0.012), valleys cut along three noise scales, rock only as a crown on high ground | Macro profile accepted: 344 m summit, ten tops, mean 81 m, 35% of land over 100 m. Shown as a massing preview only, so "you lost the rooms" |
| v6 (second session) | A new generator: shelves and cliffs as one 3D field, trails around the rock | Awaiting Topher's eye; see "The v6 experiment" |
| Trail rooms (C53) | Each steep room's ground cut into level benches (9-12 m cliffs in forest, 25-30 m in canyon, jungle and snow), ramps along the cliffs at 17 degrees, glades and corridors on the benches | Rejected (C54): overt stair steps with blatant obstacles between them |

Trail rooms as measured before the verdict (`tmp/vert/rooms.html` has the stills):

| Room | Walked share of its ground | Exits kept | Note |
|---|---|---|---|
| 5 forest (start) | 63% | 3 of 3 | The best of them; median path slope 11 degrees |
| 2 desert | 63% | 2 of 3 | 26% of floor over 20 degrees (R3 allows 25%) |
| 22 snow | 35% | 1 of 4 | Summit rings and lower benches unwalked |
| 40 canyon | 27% | 1 of 4 | A trail on two or three benches |
| 1 canyon, 4 snow, 9 jungle | do not build | | Planner throws |

No trail room has a bridge or deck (R4). The other 35 rooms were never built on this ground.

## The hard problems

**1. The arithmetic of a tall, small island.** The island is 2.74 km across and its farthest ground is 780 m from the sea. A 344 m summit there is a mean grade of 0.44 straight from the shore, and 400 m with these valleys wants about 1.6 under the snow. The steepest a path may climb is about 0.3 (17 degrees), and "rolling hills" is far gentler. At the snow's grade a room about 260 m across can carry over 100 m of relief (room 22's lab patch, which includes some ground past its line, spans 164-388 m; the relief of each room alone was not measured), and every 100 m walked is 330 m of pure ramp inside that room. Doors add to it: two rooms meet at one height at a door, so the island only stands as high as rooms climb between their doors. The three ways out were put to Topher as C53 (lower island, ladders carrying the climb, or high ground left unwalked) and he chose none of them: the tall island with trail rooms. That choice is what was built and rejected, so this trade is open again.

**2. Why it reads as stair steps.** This is a property of the method, not of a dial.
- The ground is a "highest surface that climbs no faster than a grade from the shore and the doors". That is a distance transform: it produces cones of constant slope with no landforms of their own (no spurs, gullies, shoulders or valley floors inside a room).
- Height is then added by quantizing that surface twice: benches (8-30 m) and terraces (2-10 m). Every cliff therefore follows a contour, faces straight downhill, keeps one height along its whole run, and repeats at even spacing. Concentric rings around each top are the only shape this can make: a wedding cake.
- In the references a cliff is a feature with its own cause. It crosses the fall line, changes height along its length, dies out into a slope, and is interrupted by rubble, gullies and outcrops. Ledges are irregular in width and height, and slopes lie between them. Topher's phrase "a bunch of small cliffs like stair steps" was implemented literally as level sets. That was my error.

**3. Why the obstacles look placed.** The room is planned as a graph first: glades laid at even spacing, corridors along a triangulation, then the ground is bent to fit and every gap between corridors is filled with a barrier (thicket, rock wall, spires) because R17 and R18 ask for thin barriers and about 80% of gaps walled. The barriers are fill for negative space, so they read as props set between lanes, not as the land itself deciding where you can walk. Unwalked benches get carpeted in bushes for the same reason.

**4. The references do not obey our constraints.** From general knowledge of the games, not from the frames: Zanzarah's rooms are separate hand-built levels joined by transitions, so a room never has to agree with a continuous island and its mountains are scenery. Genshin is hand-sculpted, many times larger, lets you climb any face and glide, and most of its dramatic rock is never walked. We ask for both looks from one continuous, generated, 2.7 km island where the high ground must be solid and walked. Something has to give, or the generator has to be of a different kind (see "Directions").

**5. Criteria-driven generation.** R1-R18 each exist because something regressed once, and each is gated. The generator has grown into a planner that satisfies counts (crossovers, barrier cliffs, ledge length, walled gaps), with replans, mending loops and fallbacks. Most of this session's hours went into making plans survive on benches (stranded exits, ramps levelled by a later pass, exits dropped), not into how a room looks. A room can pass every gate and still read as a diagram.

**6. Process: the look was judged last.** Each pass was built island-wide, with its metrics, before Topher saw a single finished room. Three verdicts in a row were "wrong on sight". I also once met a height target with a construct (the spikes) instead of its intent. Both cost a day.

## State of the repo

- **HEAD** is `90c0b1c` (desert dunes, portals on gentle ground, the result page). `192606c` under it is the room-over-room pass.
- **Uncommitted, staged** (8 files, about +480/-100): `src/v5/terra.js` (solid ground in `baseOf`, the bench field, shelves, exit anchors, ramps), `src/v5/peaks.js` (new: valleys via `carveAt`, crown rock), `src/v5/style.js` (grades, `tread`), `src/v5/scatter.js`, `scripts/check-v5-lab.mjs`, `design/pocket/09-terrain-v5.md` (describes all of it, with a Benches section that lists the open gaps), `design/pocket/00-requirements.md`, `reference/terrain-verticality/result/index.html`. Unstaged: the C54 row in the ledger, and this file.
- **Bake on disk**: `public/world/fdc07a0ed0b2b13c`, the rejected spike pass. The game and the fly-around server show that, not the working tree; the lab page's neighbour rooms (`public/world-v5/`) are an older bake still.
- **Checks**: `npm run build` passes. `scripts/check-v5-lab-browser.mjs` fails 2 (room 1 "no exit has room beside its door", room 4 "1 glades left to walk"). `check-v5-lab`, `check-v5-places` and `check-game` have not been run on the working tree; expect failures.
- **The result page** (`reference/terrain-verticality/result/`) still presents the spike pass and its 411 m figure. It is out of date.
- **Scratch tools** (`tmp/vert/`, not committed): `mass.html?set=g2` (the accepted massing preview), `rooms.html` (trail room stills), `lab-shots.mjs` (headless stills of any lab room with a camera), `rooms.mjs` (builds rooms in node, slope and plan pictures, per-ramp reports), `solid.mjs` (ground-only elevation numbers), `biomes.mjs`.

## Worth keeping, whatever comes next

- The reference page and its lessons.
- The elevation rule: judge on ground with rock removed; report ground and crown separately.
- The g2 macro profile as a target silhouette (massifs, valleys at three scales, ten tops), which Topher accepted. The way it is built (a slope-limited surface) is part of problem 2, so keep the shape, not necessarily the method.
- The measurements above: what a 17 degree limit costs in ramp length, and how much relief one room carries.
- `lab-shots.mjs`: a room can be rendered and looked at in about a minute. Use it before anything else.

## The v6 experiment

Built from scratch in `src/v6/` (nothing shared with v5), baked by `scripts/v6-bake.mjs`, viewed at `v6.html?w=<bake>`. Stills: `tmp/v6/stills.html`. All uncommitted; the bakes (`public/world-v6/`) are gitignored.

**The idea.** Problem 1 is settled the Genshin way: the mountain is solid but mostly unwalked rock, and the walked ground is gentle shelves at very different heights joined by trails that go around and through the rock, never up it. Problem 2 is avoided by never quantizing a surface: a cliff exists only where two shelves of different height meet, so it is as tall as that difference, varies along its run and dies out where the floors meet.

**How it is built.**
- `plan.js`: warped Voronoi cells over the island, six biome sectors with their own rise from coast to crown, shelves ("rooms") grown from cells, lakes, a walk graph. Same-biome shelves blend floors at a shared border; different biomes keep a crag ridge between them, opened only at a gate. Trails are searched over (cell, height) at a grade of 0.26 and cut into the rock; over a lake a trail is a bridge.
- `field.js`: the plan becomes a 3D signed field. Each cliff face is pushed off its plan line with height (lean, strata, flutes, bulges, chisel) by a per-biome style, so faces batter and overhang. Trails in deep cuts get a rock roof: tunnels, arches, cave mouths.
- `nets.js` meshes it (surface nets), `paint.js` bakes colour, AO and sun shadow per vertex, `view.js` draws it with trees, water, haze and bridges.

**Measured** (seed 1, `node tmp/v6/walk.mjs`, a flood fill over the built ground under a 30 degree step rule): all 92 shelves reached on foot from the start cove; 2.70 km2 walked of 5.09 km2 land; exactly six biome crossings, each 4-14 m wide (five trails through rock, one gate); 0.10% of in-floor steps over 30 degrees, not yet located. Highest rock 404 m, highest walked shelf 296 m. The island at 3 m is 2.59 M triangles; a 512 m window at 1 m is about 1 M.

**Seen in stills.** The island reads as one mountain with six skylines; the karst basins, canyon mesas with a cave mouth at a cliff foot, and the fen's lakes and rope bridges read best. Not good yet: cliff faces are blocky and sometimes torn at close range (the mesh is too coarse for the chisel and roof detail, and the roof's edge is a jump in the field); rock and turf have little close-up detail; trees are placeholders; the biome sectors meet along visibly straight lines from the air; no roofed trail has been seen from inside; shelves inside a biome are plain grass with few landmarks.

**Not done.** Nothing here is gated or tested, no v5 system (creatures, places, game client) knows about it, and it has run on one seed only. R1-R18 were not consulted (C55).
