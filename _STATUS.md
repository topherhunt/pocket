# Terrain restart: status

Written 2026-12-03 by the terrain session, for whoever restarts the island terrain. Topher's verdict on the last result: "really disappointing ... This does not look anything like Genshin Impact. It does not even look as organic as Zanzarah does. It looks like very overt, clear stair steps with very blatant obstacles placed between them. We need to start afresh." Rulings live in `design/pocket/00-requirements.md` (this verdict is C54 there, an open conflict); how the current generator works is in `design/pocket/09-terrain-v5.md` "One sheet". This file is the recap: goals, what was tried, what it ran into, and what state the repo is in.

## Where it stands

- Three terrain passes were shown this session and all three were rejected on sight: a mountain made of rock spikes on low ground ("cheating at the metric"), a solid mountainous ground with no rooms on it (accepted as a macro profile only: "you lost the rooms"), and rooms of level benches joined by ramps on that ground (C54, above).
- The one thing Topher accepted is the macro elevation profile: solid ground, 344 m summit, ten distinct tops. It is not 400-500 m, and no working rooms stand on it.
- Nothing from this session is committed. The bake on disk and in the game is still the first rejected pass.
- That session did not find a way to hold all the goals at once. The section "The hard problems" says why, as far as it is understood.
- A second session then took Topher's fresh-start brief (ledger: "Wide open to the eye, a graph underfoot", conflicts C55-C58) and built a new generator from scratch beside v5: "The v6 experiment" below. Topher's verdict (2026-12-11, in the ledger as "The v6 island, judged"): the macro look and the per-biome landforms from a 3D field are keepers; the walked ground is rejected (unwalked mountains, flat shelves with no smaller octave of paths and walls). He asked for a layered generator (macro terrain, biome landforms, then paths and ledges grown on the result), and v6 was rebuilt that way: "v6, rebuilt in layers" below. He ruled that rebuild (commit `a0f6049`) the provisional winner on 2026-12-13, "by far the best-looking one so far"; it is archived for regression in `archive/v6-a0f6049-provisional-winner/`. The same ruling listed faults (bridges to nowhere, ground nobody can reach, drops into dead ends, a canyon-like snow crown), and v7 answers them: "v7" below. He reviewed v7 the same day ("another substantial improvement", twelve faults) and gave the go for v8. He judged v8 (2026-12-13) the best terrain yet, "the closest to a winner that we've been", and its sectors "a massive success"; his six faults with it and their causes are under "v8" below.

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
| v6.1 (commit `b28a286`) | A new generator: 92 shelves and cliffs as one 3D field, trails around the rock | Judged 2026-12-11: macro look and per-biome landforms kept; walked ground rejected (unwalked mountainsides, flat shelves with nothing smaller on them). Viewable again as the snow reference: `archive/v6-1-b28a286/` |
| v6.2 (v6 rebuilt in layers, commit `a0f6049`) | Land first (macro, then a landform per biome), then about 9,000 small tilted rooms cut from it as one island-wide graph; ledges wherever two rooms' planes part | Ruled the provisional winner 2026-12-13; see "v6, rebuilt in layers" |
| v7 | v6 with every standable place joined both ways on the built ground, bridges only as crossovers, fallen logs, rock arches, winding tunnels, ladders, a mazelike swamp, sloping snow scarps | Reviewed 2026-12-13: "another substantial improvement", twelve faults; see "v7". v8 answers them |
| v8 | v7 answered: ten ordered sectors each holding all six biomes, an irregular coast, snow and steep forest as natural rock with trails cut in, bowed and slanted canyon walls, swamp rivers and jointed plank walks, links priced so few are built, the sea never a route | Judged 2026-12-13 the best terrain yet, "the closest to a winner that we've been", the sectors "a massive success"; six faults to answer, see "v8". 98.5% of ground joined, 173 ladders against v7's 691, 5 small places still trap |
| v9 | v8 answered: every cell a tilted tread and every unwalkable face a broken riser between two treads, no face between 25 and 45 degrees (C64), no natural rock or scarps, a ledged sea cliff with the sea as a neighbour, coastal swamp behind a ridged rim, no ladder in water | Reviewed twice 2026-12-14, the second time after the build that answered the first: paths too steep in places, canyons too sheer, deserts wanting dunes, too little walked snow, ways blocked by terrain. 97.5% joined; the gate fails on 77 band faces over 12 m2; see "v9". v10 answers it |
| v10 | v9 answered a second time: floors' edges to 30 degrees and walls' feet from 40 in every biome (C66), flared canyon walls (C67), sand rooms under a train of dunes with a few slide faces, twice the walked snow and two frozen chasms under rope bridges, a pathability graph of clear 2 m ways that the repair and the gate read | Reviewed 2026-12-14: "3 steps forward, 2 steps back"; v11 answers it. 372.4 ha, 97.6% joined; snow 46.0 ha against v9's 29.2; the gate fails on 124 faults (25 band faces, 122 built ends without clear ground, 335 rooms reached only over narrow ground); see "v10" |
| v11 | Layers in the order Topher set, each viewable alone: (1) heightmap, a cone and jitter that run on under the sea, the coast wherever it crosses sea level; (2) biome landforms; (3) coast brushes, beach or cliff; (4) paths | Layers 1 to 3 rebuilt a third time (v11d) and reviewed 2026-12-16: canyons a "jumbly cascade" of square blocks, swamps ringed by coast. v12 answers it and builds layers 4 and 5. See "v11" |
| v12 | v11d answered: canyons grown from drainage and rock beds measured on real DEMs, the swamp swapped, then layer 4 (an economy planner buying places, ways, bridges, ladders and tunnels; a soft brush that sculpts the ground to them) and layer 5 (cut-off pieces as islands) | Reviewed 2026-12-16: macro better, rooms and paths "a major step backward" from v11a (loops through open field, 2 m carved ways, works where a walk round is easy, tame canyons, karst tops unpathed, no swamp water: the bare layers never run the room plan that held it). v11d's snow shading carried over. He settled C77 and C78 the same day: drop the economy, rooms walled by varied cragged ledges; v13 answers it. See "v12" |
| v13 | v12's land with v11d's room carver: rooms walled by ledges from 46 degrees to overhang, cragged with varied ruggedness, doors from a spanning tree plus a few spaced loops, floors brushed with the land's own bumps, canyons v11d's tablelands with varied lips, works only where needed | Built 2026-12-16, awaiting review. Baseline (v11d's carver on the same land) frozen as `v13a.html`. See "v13" |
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

## v6, rebuilt in layers (v6.2)

`src/v6/` (nothing shared with v5), baked by `node scripts/v6-bake.mjs island 1`, viewed at `v6.html`. How it works, the measurements and the known gaps: `design/pocket/10-terrain-v6.md`. Stills and fly-through recordings: `tmp/v6/stills.html` (served at `/tmp/v6/stills.html`). Committed as `a0f6049`; the bake (`public/world-v6/island`) is gitignored. Stills, clips and how to get back to it: `archive/v6-a0f6049-provisional-winner/`.

**The idea.** The land comes first and is never quantized: a macro shape, then one landform per biome. Pathability is cut from it afterwards as small tilted rooms, each its own plane, so a ledge stands wherever two planes part and dies out where they cross. The rooms and their crossings are one graph over the island (C55); rock arches and rope bridges carry paths over the rooms below. Trees and boulders are decoration (C57).

**Seed 1.** 8,974 rooms, 96.1% of ground reached on foot from the start, no room that traps, 414 spans (150 rock arches). The mesh refines to 0.5 m near the camera and is closed at every level checked (`tmp/v6/mesh-check.mjs`).

**Seen in stills.** Reads best: the island from the air, the jungle pillars with arches and bridges, canyon plateaus and slots, the swamp's channels, jagged ledges on forest slopes. Weak: at eye level the floors are large fields of one colour; snow has more 20-30 degree ground than the ruling allows; trees and boulders are placeholders.

**Not done.** No gate or test, one seed, no v5 system (creatures, places, game client) knows about it, Quest 2 cost unmeasured. R1-R18 bind v5 only and the per-room quotas wait on a mapping to small rooms (C59, settled; the questions are in `design/pocket/12-placing-the-game-on-rooms.md`).

## v7

`src/v7/` (a copy of v6, changed), baked by `node scripts/v7-bake.mjs island 1`, viewed at `v7.html`, gated by `node scripts/check-v7-walk.mjs 1 --strict`. How it works, the measurements and the known gaps: `design/pocket/11-terrain-v7.md`. Stills and clips: `tmp/v7/gallery/index.html` (served at `/tmp/v7/gallery/index.html`). Uncommitted; the bake (`public/world-v7/island`) is gitignored.

**What changed from v6.** The plan joins every standable room both ways (ladders, tunnels, fords), builds spans only as crossovers between two stretches of path, gives every built thing a hitbox, and leaves most steep snow rooms as sloping scarps. A walk gate then reads the ground as built, and a repair stage joins what the build left apart.

**Seed 1.** 412.9 ha can be stood on; 99.75% is joined to the start both ways, and nothing the size of a place is a trap, cut off or one-way. The rest is slivers under 12 m2, 4 of them traps of 1 m2, on which `--strict` fails. 124 crossovers (54 rope bridges, 33 plank walks, 10 logs, 27 rock arches), 142 tunnels, 691 ladders, 274 swamp crossings; no two hitboxes touch. Scarps take 41.7% of the snow.

**Not done.** One seed. Nothing in the game reads it. Quest 2 cost unmeasured.

**Reviewed 2026-12-13:** "another substantial improvement", with parts "going in a direction that doesn't fit my vision". The twelve points and the causes found in v7 are in `design/history/terrain-v8-plan.md`, and v8 ("v8" below) is built to answer them. In short: bridges and ladders only where needed and priced by length, the snow back to natural mountains with paths carved in (the first v6, `b28a286`, is the reference), varied canyon walls and swamp depths, an irregular coast, and an experiment that splits the island into about 10 ordered sectors each holding every biome. Small remote pieces may now stand cut off (C60 settled). v7's gate wrongly joins 4.2 ha through the surf, one 1.92 ha canyon region included.

## v8

`src/v8/` (a copy of v7, changed), baked a layer at a time by `node --max-old-space-size=2500 scripts/v8-bake.mjs <name> 1 <layer>` (`macro`, `land`, `rooms`, `joined`), viewed at `v8.html?w=<name>`, gated by `node --max-old-space-size=3500 scripts/check-v8-walk.mjs 1 --strict`. How it works, the measurements and the open list: `design/pocket/13-terrain-v8.md`. The plan it was built from: `design/history/terrain-v8-plan.md`. Uncommitted; the bakes (`public/world-v8/`) are gitignored. The snow reference Topher named, the first v6 (`b28a286`, "v6.1"), is restored beside it: `archive/v6-1-b28a286/`, viewed at `v6-1.html?w=island`.

**What changed from v7.** The macro is a mild cone under octaves of jitter inside a coast folded into bays and peninsulas, split into ten sectors ordered from the start cove to the summit, each holding all six biomes as one patch apiece (C61). Steep snow and forest stay natural rock, with graded trails searched across it and cut in; canyon walls bow, slant and bank rubble; swamps have rivers, shallows and deeps, and plank walks that stand clear of the water, jointed past 6 m. Every ladder, tunnel and span is priced and only the cheapest that join two lands are built; ground under 10,000 m2 may stay cut off as an isle; rope decks sag; the sea is never a route (C63), and a swamp meets the sea at a cliff behind a strip of crags.

**Seed 1.** 349.2 ha can be stood on; 98.53% is joined to the start both ways. 442 isles hold 4.5 ha, the largest 3,370 m2. 173 ladders (v7: 691), 149 spans and arches (9 rope bridges, 4 arches), 81 tunnels; no two hitboxes touch. Every sector holds at least 10.7% of each biome and no biome more than 18.8% of the island.

**Not done.** `--strict` fails: 5 places still trap a walker who slides in (2,562 m2; three snow shelves, a swamp strip on the sea cliff, a jungle pocket), 2 links are needless, 2 are faulty. The repair stage, not the plan, builds 108 of the ladders. Bridges do not yet outnumber ladders. Seed 2 passes the gate about as well but gives one sector 7.3% swamp, under the 10% rule; only seed 1 is baked and looked at. Nothing in the game reads it, sectors carry no gates, Quest 2 cost unmeasured.

**Reviewed 2026-12-13:** "overall, this looks fantastic". The faults, each traced to its cause in `13-terrain-v8.md` "Reviewed": ladders standing in swamp water; snow peaks that read as one smooth sculpted curve with nothing walkable on them; a coast extruded from its outline, with a smooth wall under a raised swamp; plumb cliffs along biome borders; diagonal sliced planes in the canyon. He ruled that no face stand between 25 and 45 degrees (C64, C65 settled). v9 ("v9" below) is built to answer them.

## v9

`src/v9/` (a copy of v8, changed), baked by `node --max-old-space-size=2500 scripts/v9-bake.mjs <name> 1 <layer>`, viewed at `v9.html?w=<name>`, gated by `node --max-old-space-size=3500 scripts/check-v9-walk.mjs 1 --why`. How it works, the measurements and the open list: `design/pocket/14-terrain-v9.md`. The changes answering the 2026-12-14 review are uncommitted; the bakes (`public/world-v9/`) are gitignored. v8 is untouched beside it.

**What changed from v8.** One kind of ground: every cell belongs to a room whose floor is a tilted plane a walker can stand on, and every unwalkable face is the riser between two rooms, broken rock that leans, flutes and ledges but never lies between 25 and 45 degrees. Steep snow and forest are crag rooms and not smooth natural rock. Floors within a metre of each other meet in a ramp, so a border is walked or is a riser. Biomes meet in ledges, since the shore cap is blended across them. A sea cliff climbs in shelves from a buttressed foot; a coastal swamp sits behind a ridged rim of higher ground. No ladder stands in water. The gate's walker stands on slopes to 25 degrees and the gate faults faces in the band.

**Reviewed 2026-12-14:** "workable, but still has some issues comparable in size to v8 or larger". Six faults, each answered in the build since: too few bridges (a bridge is now paid for by the walk it saves); ladders cutting into the terrain (each leans on its ledge, and the gate faults one that cuts in); no pathability overlay (**Show paths** in the viewer's HUD); snow of flat tilted planes and flat-topped pillars (horns: unwalked pointed peaks, with crowned paths and bitten rims between them); canyon walls of one extrusion repeated (each wall leans, bows and may bank rubble at its foot); a coast nearly all plumb (53% beach, and 24% of the cliff a straight drop). A second review the same day judged that build; it settled C66 (crowned paths) and C67 (canyon debris), and v10 answers it.

**Seed 1.** 352.6 ha can be stood on; 97.50% is joined to the start both ways. 3.1% of the surface lies in the band (v8: 11.5%; snow 5.2% against 28.5%), and faces wholly in it take 0.39% of the land. 1,039 isles hold 7.6 ha. 200 spans (84 of them rope bridges), 16 arches, 124 tunnels, 164 ladders; no two hitboxes touch.

**Not done.** The gate fails: 77 faces over 12 m2 stand in the band (largest 50 m2). 8 places trap (2,067 m2), nearly all of it one swamp shoal whose only gate a river drowns. The repair builds 148 of the ladders, 115 of them in canyon and jungle. Isles are 1,039 against v8's 442. One seed; nothing in the game reads it, Quest 2 cost unmeasured.

## v10

`src/v10/` (a copy of v9, changed), baked by `node --max-old-space-size=2500 scripts/v10-bake.mjs <name> 1 <layer>`, viewed at `v10.html?w=<name>` (`&paths=1` for the overlay), gated by `node --max-old-space-size=3500 scripts/check-v10-walk.mjs 1 --why`. How it works, the measurements and the open list: `design/pocket/15-terrain-v10.md`. Uncommitted; the bakes (`public/world-v10/`) are gitignored. v9 is untouched beside it.

**What changed from v9.** The slope band is amended in every biome: a floor's edge may curve to 30 degrees at a drop and a wall's foot may stand from 40. Canyon walls flare out to 46 degrees at the foot and drop again. Desert sand keeps no planes: the land under a train of dunes, all walked, with a few 33 degree slide faces to go down and not up. Snow counts only ground over 45 degrees as horn, its floors lie in the slope, and a frozen chasm cuts each of its two broadest fields. A pathability graph of ways over clear 2 m ground is built from the scanned ground; the repair widens shut borders and lands ladders only on clear ground, and the gate faults what stays blocked.

**Seed 1.** 372.4 ha can be stood on; 97.60% is joined both ways. Snow 46.0 ha standable, 42.9 ha joined (target 45 to 55). Band faces take 0.25% of the land, 25 over 12 m2 (v9: 0.39%, 77). 0.32% of way length climbs over 20 degrees, 0.04% over 25. 220 spans, 15 arches, 87 tunnels, 187 ladders, 4 slides.

**Not done.** The gate fails with 124 faults: 25 band faces, 122 built things (104 of them repair ladders and logs) with no clear ground at an end, 335 rooms reached only over ground under 2 m wide. 494 open borders have no clear 2 m way. 13 places trap (769 m2). No rope-bridged pinnacles; flares and dunes are subtle. One seed; nothing in the game reads it; Quest 2 cost unmeasured.

## v11

`src/v11/` (a copy of v10; v10 untouched beside it). Layers, causes, measures and the open list: `design/pocket/16-terrain-v11.md`. Uncommitted; bakes (`public/world-v11/`) are gitignored.

**Built (2026-12-15; rulings in `00-requirements.md` "v11's layers reviewed").** Layer 1, `macro`: the cone and ten octaves of jitter run on under the sea, past a shelf into deep channels where the tops that still break the surface are islands (24, against 9); the box is 4.6 km. Layer 2, `land`: snow from eight plain octaves down to the mesh's grain with its valleys filled to gentle bowls, canyons as tablelands about 24 m a step parted by slots, cliffs up to 28 m over rubble, walls broken into jumbled blocks, jungle karsts of varied height, a coastal swamp behind a rim that swings between a low bank and wide crags. Layer 3, `coast`: beaches squash the land and leave the sea bed alone; hilly shores get a low step and clusters of rocks, some standing out of the shallows, and no brush builds a cliff. The viewer (`v11.html?w=coast&cam=820,300,60,600,60,330`) smooth-shades the ground, swaps the baked layers with keys 1 to 3 and shows sector borders on layers 2 and 3. This is v11d, the answer to Topher's review of v11c (`00-requirements.md` "v11c reviewed"), awaiting his eye; the builds he reviewed are frozen as `v11a.html`, `v11b.html` and `v11c.html`.

**Measured (seed 1), judged by eye not by these.** Nothing but a coast rock moves the waterline after layer 1, and no rock stands from water over 3 m deep (`tmp/v11/outline.mjs`). Canyon faces: median 5 m, ninth decile 14 m, tallest 29 m, none over his 30 m (v11c: 3, 8, 35 m; v11a: 29, 58, 86 m). Every swamp pool more than 85 m from the sea holds its water (`tmp/v11/swamp-held.mjs`). The coast layer raises land by 5 m at most and lowers no sea bed. Snow under 25 degrees: 39% (36%). Biome shares 12.7% (swamp) to 18.2% (forest).

**Not done.** Layers 4 and 5 are built in v12, not here (v10's carving over the first reviewed land is `v11a.html?w=joined`). A beach's water keeps its own depth, so it can drop off within metres of the sand. Far canyon walls alias at the bake's 4 m. One seed; nothing in the game reads it; Quest 2 cost unmeasured.

## v12

`src/v12/` (a copy of v11d, which is frozen beside it as `v11d.html`). Canyon: `design/pocket/18-canyon-v12.md`. Layers 4 and 5: `design/pocket/17-paths-v11.md`. Bake every layer with `bash tmp/v12/bake-all.sh`; view with `v12.html?w=clean&cam=...`, `&paths=1` for the ways. Uncommitted; bakes are gitignored.

**Built (2026-12-16; rulings in `00-requirements.md` "v11d reviewed").** Canyons are grown from drainage: channels run down the land, each cuts a cleft as deep as the area it drains, and walls step down as rock beds (a cliff cap, talus at about 37 degrees, a bench), measured against five USGS DEMs. The coast-ringed swamp is gone: 7 of 9 swamps have no coast, the most coastal 28%, and the desert meets the swamp. Layer 4, `paths`: an economy planner buys 4,668 places and 8,627 ways (344 km), 19 bridges (2 log, 14 rope, 3 arch, every deck 2 m or wider), 53 ladders, 35 tunnels and 27 slides, and one soft brush sculpts the ground to the bought ways, then settles any step it made between neighbouring ways to 50 degrees. Layer 5, `clean`: 49 cut-off pieces of 150 m² or more stand as islands of one place each.

**Measured (seed 1).** 95.4% of 2 m way steps at 20 degrees or less, 98.6% at 25 or less, steepest 69; 2.0% without 2 m of tread under 25. Brushed snow steeper than 60 degrees: 1.3%, against 1.0% on `coast` (`tmp/v12/walls.mjs`). No rope deck dips under the ground (`tmp/v12/span-clear.mjs`); ground stands at most 0.8 m over a ladder's line, 5 of 53 over 0.5 m. Order gate: money within 0.06%, length within 0.11%. Ladders 0.88 a patch (24 of 60 patches in Topher's 0.5 to 2), bridges 0.32 (17 of 60 in 1 to 10). The outline gate and the floats check pass on `clean`. Canyon faces 4% of points against v11d's 20%.

**Not done.** Bridges sit under their density band, and most cross shallow dips (under half of most decks has 2 m clear under it). Steps over 20 degrees and the walls the settle pass softens cluster where near-parallel ways stand at different heights: the planner should merge them into trunks. Cut banks have no rock octaves and there is no island-wide band correction (17-paths "Sculpting"). Some ladders lie on a 40 to 50 degree face rather than leaning on a ledge (the planner accepts a run up to rise / tan 60 + 3 m). The ways clear about 1.2 km² of forest (19,611 trees against 25,726 on `coast`). Canyons have too few clefts, round pits at patch edges and too little flat ground (28% under 15 degrees against 55 to 93% in real canyons). Three sector shares sit under 10% (lowest 6.5%; v11d's lowest was 5.6%). Open with Topher: C75 and C76.

## v13

`src/v13/` (v11d's room carver on v12's land); the same carver unchanged on that land is frozen as `v13a.html` (`src/v13a/`), the baseline. Design and measures: `design/pocket/19-terrain-v13.md`. Bake with `node --max-old-space-size=3500 scripts/v13-bake.mjs joined 1 joined` (about 25 minutes), view with `v13.html?w=joined&cam=...`, gate with `node --max-old-space-size=3500 scripts/check-v13-walk.mjs 1` (about 27 minutes). Uncommitted; bakes are gitignored.

**Built (2026-12-16; rulings in `00-requirements.md` "v12 reviewed", settling C77 and C78).** The economy carver is gone and canyons are v11d's tablelands again, with lips broken to a degree, a crumble, clefts and jag that each wander along the rim. Rooms are walled by ledges and opened at doors: a spanning tree over the levellable borders, plus at most 4 loops a sector, 320 m apart. Floors carry a soft brush of the land's own bumps. Ledges lean from overhang to 46 degrees, with per-biome means. They are cragged by ridged 3D noise in three octaves, and a ruggedness and a blocky-or-cragged mix wander over each wall, so no two stretches wear their rock alike. Rims are bitten in plan. Ladders, bridges and arches are built only where nothing else joins the rooms, and faces stand plumb only about a ladder, a tunnel mouth and the top 3 to 8 m under a deck's end. The swamp holds water, crossed by wading or plank walks.

**Measured (seed 1).** Against v13a: main 93.76% (93.92%), band faces 0.65% (0.49%), shut open borders 411 (405), unreached rooms 1129 (890), ways over 20 degrees 0.44% (0.32%). The face-slope table in the design doc shows more 45 to 75 degree faces than v13a in every biome, and fewer overhangs.

**Reviewed 2026-12-16: not accepted** (`00-requirements.md` "v13 reviewed"). Layer 4 is still v11d's tilted-plane rooms with walls between them, and the brush only adds bumps to the planes; he wants a deform brush with falloff over the land instead. The snow horns raise crag rooms up to about 30 m over the land, which makes pillars like the one at cam=-343,163,-293. 81 of the 146 baked ladders are the repair stage's rescue ladders out of traps, with no path at them. Bridges and ladders must again reach 5 or more rooms on each side (C75 settled). The viewer now has buttons for all five layers (each baked under its own name: `macro land coast rooms joined`), and it fades hidden paths out between 50 and 100 m. He agreed the plan for a new layer 4 (five points in `00-requirements.md` "v13 reviewed") and asked for more, taller, stacked karst-like canyon mesas, distinct from the paths carved on them; v14 answers both.

**Not done.** v13 still leaves more rooms unreached than v13a, because a spanning tree has no second way past a shut door. Canyon clefts can cut a winding slot across level tableland (19-terrain-v13 "Canyon lips"). The snow's sawtooth line between rock and snow (`src/v13/paint.js`, carried from v12) is unfixed. Desert floors read as flat terraces. Arch piers stay smooth while the chasm walls around them break.

## v14

`src/v14/`: v13's layers 1 to 3 with a new layer 4, a deform brush over the coast land (rooms gently flattened, winding paths with banks or rock cuts, broken rock steps, crags on the land's own cliffs), and canyon buttes grown out of the tablelands, some tiered. Design: `design/pocket/20-terrain-v14.md`. Bake each layer under its own name with `bash tmp/v13/capped.sh node --max-old-space-size=3500 scripts/v14-bake.mjs <layer> 1 <layer>` for `macro land coast rooms joined` (about 45 s each; `joined` about 35 minutes, silent during repair), view at `v14.html?w=joined`; gate with `scripts/check-v14-walk.mjs 1` the same way (about 50 minutes). Frozen stages: `v14a.html` (first review), `v14c.html` (joined, below).

**First review 2026-12-16** (`00-requirements.md` "v14 reviewed"): cliffs of 20 to 60 m are the sweet spot; mesa and karst lips railed, mesas shard-shaped, no canyon floors, walls cut open, and no joined graph to judge the play by.

**v14c reviewed 2026-12-17: not accepted** (`00-requirements.md` "v14c reviewed"). Diagnosis: the joined layer still re-cuts the sculpted land into v11's plane rooms (plan.js `grow`, trails, snow pits, scrap pillars) and field.js draws v7 rock faces at their borders, so on land the sculpt left under 25 degrees 6-28% of columns by biome stand within 3 m of a step over 3 m the land never had (`tmp/v14/drift-stat.mjs joined`; per-cam causes from `tmp/v14/why-probe.mjs`). The graph's 6589 nodes are those plan rooms, not the sculpt's 364 rooms and its paths. C82 and C81 settled: v15 (below) answers them. **v14c as baked:** canyon floors 22 to 38 m wide across 82% of borders, outlines rounded. Relief on cliffs capped under a cone off the ground (no rails) and kept inside the mesher's window (sealed: 0 open edges where v14a had about 300 per tile). The repair joins traps and cut-off places by earth ramps (327) instead of rescue ladders. The bake's clear graph has 6589 room centres, 555 unreached rooms (792 before ramps) and 273 open borders with no clear way (291); 69 ladders and 62 bridges, all the plan's. Gate: main 92.18%, traps 0.01% (16 places, 382 m²), hitbox clashes 0; of the 7.81% apart, the five largest pieces (11,000 to 68,000 m²) are offshore islets. **Not done:** 20 plan ladders, ropes, planks, arches and tunnels have no clear ground leading on from one end; 150 rooms are reached only over ground under 2 m wide; tall ramps (up to 23 m) read as straight strips across a face; canyon clefts still cut narrow slots through tablelands (`h-back` in `tmp/v14/shots/c/`); butte tops unlinked.

## v15

`src/v15/`: v14's layers 1 to 3 with C82's reversal. Layer 4 (`slabs`) places slabs, tunnels, bridges and ladders. Layer 5 (`joined`) only refines faces, by at most 0.4 m. Design: `design/pocket/21-terrain-v15.md`. Bake all five layers in order with `bash tmp/v15/bake-all.sh` (logs in `tmp/v15/bake-<layer>.log`; joined reads the repair slabs keeps). View at `v15.html?w=joined`. Gate with `bash tmp/v13/capped.sh node --max-old-space-size=3500 scripts/check-v15-walk.mjs 1`. Plan maps: `tmp/v15/plan-map.mjs <cx> <cz> <size> <px> <out>`. Tops tally: `tmp/v15/tops.mjs`. Unreached lands: `tmp/v15/isles.mjs`. Layer-5 probes: `tmp/v15/l5-diff.mjs` (floors slabs against joined over a window), `l5-col.mjs`, `l5-terms.mjs` (after `field-dbg-make.mjs`), `ends.mjs` (a layer's graph from a scan cache). Uncommitted; bakes are gitignored.

**Built (2026-12-18, answering "v14c reviewed").** Rooms keep the earlier path-carving sizes. A mesa's or karst's top stays walked however small it is, and spans see past a far mesa's rock lip. Butte tops stand on 10 m caprock strata, so neighbours share levels. Trails cut up to 14 m deep. C81's tall, chain and onward passes join every land of 100 m² or more that a 24 m ladder or a chain of links reaches. Snow chasms are cut in layer 2.

**Open.** 34 inland lands stand unreached against C81's quota of about 10, most of them tall canyon butte tops. They wait on Topher's choice of how a 30 to 60 m mesa is climbed (21-terrain-v15 "Open"). The joined bake fails "layer 5 moved the graph" on shut borders alone (170 to 175): 0.4 m face feet close near-2 m corridors. This waits on his choice too. The walk gate on joined lists 39 faults (21-terrain-v15 "Seed 1"), among them 7 tunnel mouths without ground, which come from layer 4.

**v15 reviewed 2026-12-18: "close to what we will ship"** (`00-requirements.md` "v15 reviewed" and "Drops", C83 and C84 settled the same day). v16 (below) answers it.

## v16

`src/v16/`: v15 with its plan's graph as the authority. Design and what was built: `design/pocket/22-terrain-v16.md` ("Built, and what is left"). Bake all five layers with `bash tmp/v16/bake-all.sh` (logs `tmp/v16/bake-<layer>.log`; slabs about 15 minutes, joined about 80, most of it the ledge post-pass; `tmp/v16/bake-sj.sh` bakes just those two). View at `v16.html?w=joined` (or macro, land, coast, slabs). Gate with `bash tmp/v13/capped.sh node --max-old-space-size=3500 scripts/check-v16-walk.mjs 1` (about 30 minutes). Stills of his v16-feedback cams: `bash tmp/v16/shots.sh <v15|v16>`, side by side with `bash tmp/v16/pairs.sh`. Probes in `tmp/v16/`, each with its usage on line 1; most take a layer and a floor scan cache, which a first run writes (about 150 MB each, delete when done): `shut-why.mjs` (shut borders by cause), `found-diff.mjs` (borders layer 5 newly lets walkers cross), `found-why.mjs`, `at.mjs` (floors at points), `patch.mjs` (floors along a line, scanning only the patch), `cutoff.mjs` (unreached lands, from the plan alone), `leak-cause.mjs` (found-why's leaks by cause, with URLs), `legal-dbg.mjs` (sample ledges through a post-pass round). Uncommitted; bakes are gitignored.
