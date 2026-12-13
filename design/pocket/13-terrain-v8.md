# Terrain v8

The island generator that answers Topher's review of v7 (2026-12-13; rulings in `00-requirements.md` World and rooms, C61 to C63 settled there). `src/v8/` is a copy of v7 (`11-terrain-v7.md`), changed as below; v7 stays runnable. The plan it was built from, with the causes found in v7, is `../history/terrain-v8-plan.md`. Topher judged it (2026-12-13) the best terrain yet and the sectors "a massive success"; what he faulted is under "Reviewed".

## Layers

Each layer is baked under its own name (`world.js LAYERS`) so any one can be looked at again: `macro`, `land`, `rooms`, `joined`.

| Layer | File | What it is |
|---|---|---|
| Macro | `world.js` | A mild cone under five octaves of jitter (820 m down to 51 m), inside a coast folded by 2D noise into bays, peninsulas and islets. A 3.4 km box, mean shore radius 1,150 m |
| Sectors | `world.js` | Ten, each a mountain and its skirts, ordered from the start cove to the summit |
| Biomes | `world.js` | Six patches per sector, each one piece, placed by affinity |
| Land | `world.js` `T` | Each biome's landform deformed out of the macro, blended across patch borders, capped by the shore |
| Rooms | `plan.js` | Small warped Voronoi cells sorted into rock (unwalked, the land's own shape) and rooms (tilted planes, bent toward the land in forest and snow) |
| Trails | `plan.js` | Graded paths searched over the rock and cut into it as rooms of their own |
| Links | `plan.js` | Ladders, tunnels, logs, arches, rope bridges and swamp crossings, priced, the cheapest that join two lands first |
| Field, mesh, paint | `field.js`, `nets.js`, `paint.js`, `tile.js` | As v7, plus natural rock rooms, rope sag and jointed plank walks |

### Sectors and biomes

Sectors are seeded on the highest tops of the macro blurred over about 90 m, kept apart, then grown downhill from all seeds at once, each handicapped until their areas about agree. Climbing costs more than descending, so borders settle in the valleys. The order runs from the lowest coastal mountain outward through neighbours, lowest first, the summit last.

In each sector six patches grow at once from seeds set where each biome fits best (snow on the tops, canyon and jungle on steep flanks, swamp and desert on flats, forest between), the one furthest behind its quota taking its best frontier cell, so every patch is one piece. A sector's lead biome takes 34% of it and the other five split the rest (C61: no minimum height for snow). The start sector leads with forest and the summit with snow; the other four biomes lead two sectors each, which keeps every biome under a fifth of the island. A swamp is one level sheet of water, so past its even share it stops at ground 16 m above its seed and the others split what it leaves.

Trainers and gates belong on sector borders, never on patch borders (C62); nothing in v8 places them yet.

### Land

One landform per biome, each a deformation of the macro under it:

- **Forest:** rolling hills.
- **Canyon:** plateaus with slots cut between them down to a floor that follows the land. Walls bow out and are bitten into along their length, some stand plumb and some lie back in long slants, and rubble banks up against the foot of most.
- **Jungle:** a sunk floor under pillars of many thicknesses whose tops nearly agree.
- **Desert:** the macro with its fine jitter ironed out, and a few mesas.
- **Swamp:** flat ground about the patch's own water level (the 12th percentile of its macro height, never under 4.3 m), islets just clear of it and shallows under it, banked at the patch's edge so the water is held wherever the patch sits.
- **Snow:** the macro under ridged relief, valleys flattened and crests sharpened.

**The shore** (`world.shore`) is the height no ground may pass near the coast: a beach ramp (0.14 a metre) or a sea cliff (2.1 a metre), chosen by biome and by noise along the coast. A beach rises into the cliff beside it by a shoulder of about 0.3, so a beach under a headland is never walled in. A cliff stands with its foot 1.2 m under water: a strip of shore below it would be ground a walker slides down to and cannot leave. A swamp, and the ground just round it, always meets the sea at a cliff, and jagged crags cup most of its seaward side: a strip of cliffy forest between swamp and coast (C63). The plan's sites are capped by the shore too, so coastal rooms are fitted to the ground the shore leaves.

### Rooms and rock

A cell whose land falls more steeply than its biome's `ROCK` limit (forest 0.8, snow 0.62; the other biomes have no limit, their walls are room borders) stays rock, and so does a swamp cell the sea cliff cuts below the water it would hold: one room per biome that keeps the land's own surface, so the snow and the steep forest read as mountains and not as planes. Walked rooms are tilted planes fitted to the land and knocked a little off it; in forest and snow each floor also leans back toward the land (`BEND`), so floors dome and dish while their borders stay where the planes put them.

### Trails

Where rock parts two groups of rooms, a path is searched across the rock between them (`TRAIL`): Dijkstra over states of (cell, 1 m height), every group flooding at once, held to a grade of 0.33 and to within 1.5 m above or 7 m under the land, dearer on steeper ground. It may also run along a wall between two rooms' planes (a wall path, canyon and jungle most of all), and may end a ladder of at most 5 m from the ground it reaches. The line is smoothed, then cut into rooms of up to five cells, each a plane along the line. Trails climb and wander because the land does; none is a level contour.

A trail cannot be stacked on itself, so a tall face too short along its length for one diagonal takes no trail. That is where a ladder or a reshaped land has to serve.

### Links

What a built link costs (`COST`):

| Link | Cost |
|---|---|
| Ladder to 5 m | 2 a metre |
| Ladder past 5 m | 6 for each further metre; none over 12 m (`LADDER`) |
| Tunnel | 2, plus 0.06 a metre |
| Fallen log | 1, plus 0.25 a metre |
| Rock arch | 2, plus 0.15 a metre |
| Rope bridge | 6, plus 1 a metre |

1. Borders whose planes already meet within a step are open. What that joins is a set of lands.
2. Every ladder, tunnel and span the ground might take is listed and priced.
3. Cheapest first, a link is built where it joins two lands and costs no more than the smaller is worth: `WORTH` (80) times its share of `ISLE` (10,000 m2). A land of `ISLE` or more is worth any price.
4. More than `ISLE` of ground still apart takes the shortest ladder that joins it, up to 24 m (`LAST`). If that fails too it is joined through its neighbours: the cheapest chain of links to the start's land, across whatever ledges and small lands lie between.
5. What nothing reached: up to three cells becomes rock or a spire; up to `ISLE` stands as an isle (late-game ground for strong creatures and treasure); more is `lost`, a fault.
6. Shortcuts: a further link only between two stretches of path that are each worth reaching and whose walk round is at least ten times its cost and 250 m (`CROSS`).

A rope deck hangs 6 to 9% of its span at the middle (`SAG`), in the plan's fit, the field's hitbox, the gate and the viewer alike. A span's ends are found on the built rim and run past it onto an apron of ground.

### Swamp

Swamp rooms lie flat about their patch's water. A channel runs along most swamp borders: shoal at its edges to wade, a bed down the middle too deep to wade, with width and depth varied per border. Rivers (`rivers.js`, flag `RIVERS`) split each patch along one winding line, two in a large patch; the borders they follow become wide, deep channels. Channel widths are set in the column's border distance, which runs at about half the true metres inside a room.

Every linked channel is crossed by something seen: a fallen log or plank walk from bank to bank where both banks stand clear of the water (the deck 0.3 to 0.85 m over it), a plank walk between two mud hummocks over a river or wide channel with no such banks, or a mud bar that dams the deep at a ford. A plank walk over 6 m is jointed: a post and a kink every few metres, one hitbox per segment.

The sea is never a route (C63): the gate walks nothing at or under sea level.

## The repair stage

`scripts/v8-repair.mjs`, run by the bake and the gate on the ground as built (`scripts/v8-ground.mjs`), since the field's ledges and rims are not the plan's graph:

- **smooth:** stray ground (a ledge or bench that is no room's floor) that traps a walker loses the relief that made it (`plan.plains`), and the ground is read again.
- **ease:** where a place lies cut off a few metres from the main ground and about level with it, the faces between are kept from standing forward (`plan.necks`).
- **settle:** a plan ladder with no ground at an end is dropped, and so is a ladder or a swamp deck the built ground walks round within 30 m both ways (tallest and longest first, so of two side by side one stays). Then every trap left gets a way out, and a cut-off place gets a way both ways only if it is worth the link by the plan's prices: a ladder up the built face, or a log or plank walk over a gap, each checked against the floors it stands on, the air it passes through and every other hitbox.

## The walk gate

`node --max-old-space-size=3500 scripts/check-v8-walk.mjs [seed] [--strict] [--no-repair] [--cache file] [--why] [--at x,z[,half]] [--heights]`. It reads the floors of every 1 m column off the field (up to three per column), joins what the plan and the repair built, and floods from the start.

The walker climbs 0.9 m, drops 3 m safely and dies past 4.2 m, stands on slopes to 0.8, needs 2 m of headroom and wades to 1 m under the water as drawn (flat across a swamp room at the room's own level, not the level map blended between patches). Each floor is main (reached and left both ways), one-way, a trap (reached alive, no way back), or apart. `--strict` fails on:

- any trap;
- more than `ISLE` of ground apart in one piece;
- a built link whose walk round, with every other link in place, is 30 m or less;
- a rope deck that does not hang, a deck low over swamp water outside 0.2 to 1 m or with an end not clear of the water, a link with an end off the main ground, two hitboxes touching;
- a biome under a tenth of any sector, in more than one piece there, or over a fifth of the island.

`--why` tallies traps by what the plan has under them; `--at` prints maps of state, height and plan room about a point. The floor cache (`--cache`) is never checked against the terrain: delete it after any change to the land.

## Seed 1

The gate with the repair stage, 2026-12-13. 349.2 ha can be stood on.

| Biome | Standable | Main | One-way | Trap | Apart |
|---|---|---|---|---|---|
| Forest | 70.4 ha | 99.89% | 418 m2 | 45 m2 | 342 m2 |
| Canyon | 71.2 ha | 98.59% | 2,065 m2 | 0 | 7,996 m2 |
| Jungle | 69.3 ha | 97.60% | 1,010 m2 | 148 m2 | 15,496 m2 |
| Desert | 72.2 ha | 99.44% | 99 m2 | 0 | 3,956 m2 |
| Swamp | 28.0 ha | 98.12% | 0 | 859 m2 | 4,406 m2 |
| Snow | 38.1 ha | 96.18% | 32 m2 | 1,570 m2 | 12,936 m2 |
| All | 349.2 ha | 98.53% | 0.10% | 0.08% | 1.29% |

- **Isles:** 442 places cut off, 4.5 ha in all, the largest 3,370 m2 (canyon, at 1119, 56); none over `ISLE`.
- **Built by the plan:** 65 ladders, 46 plank walks, 13 logs, 9 rope bridges, 4 rock arches, 81 tunnels, after the repair dropped 34 ladders (3 for want of ground, 31 walked round) and 11 swamp decks walked round.
- **Built by the repair:** 108 ladders (median 4.9 m, the tallest 23.9 m) and 77 logs and plank walks. All but one ladder and 68 of the spans let a trap out; swamp takes 49 of the ladders and 32 of the spans, jungle 30 and 8.
- **In all:** 173 ladders (v7: 691), 149 spans and arches, 81 tunnels. 73 decks lie low over swamp water, 72 of them jointed.
- **Walk round each link:** 2 within 30 m (a log at 619, -315 and a repair span at 384, 931, both made needless by links the repair added after the prune), 16 within 60 m, 37 within 120 m, 39 within 200 m, 308 longer or none.
- **Biomes:** forest 14.2%, canyon 18.7%, jungle 18.1%, desert 18.8%, swamp 14.4%, snow 15.8% of the island; the least share of any sector is 10.7%, and every patch is at least 98% one piece.
- **Hitboxes:** 403, none touching.

`--strict` fails on three counts: 5 places that trap (2,562 m2, below) and 23 slivers (60 m2), the 2 needless links, and 2 faults (a tunnel at -742, -877 with no standable ground at one end, a plank walk at -143, -781 that stands inside an isle).

## Running it

- Bake a layer: `node --max-old-space-size=2500 scripts/v8-bake.mjs <name> 1 <layer>` into `public/world-v8/<name>` (gitignored); `joined` takes about 6 minutes.
- View: `v8.html?w=<name>`, with `cam=x,y,z,tx,ty,tz`, `eye=x,z,heading,pitch,height`, `fov`, `hud=0`, `trees=0`.
- The snow reference is v6.1 (the first v6, commit `b28a286`): `archive/v6-1-b28a286/`, viewed at `v6-1.html?w=island`.

## Reviewed

Topher's faults with seed 1 (2026-12-13; rulings in `00-requirements.md`, marked "on v8") and what in the build makes each. Unwalked ground in v8 comes in three kinds and he rejects all three: plumb walls traced along cell outlines, tilted planes near 49 degrees, and smooth natural rock.

- **Ladders stand in swamp water:** 43 of 173, 42 of them from the repair stage, mostly 2-7 m tall with the foot 0.1-1.3 m under. A swamp room is flat at its water level and the ground beside it stands a 2-5 m step higher; the gate lets a walker wade to 1 m, so a pool behind a bank over 0.9 m traps; the repair's span rule tests for water and its ladder rule does not.
- **Snow reads as one sculpted curve:** every snow cell falling more than `ROCK[SNOW]` (0.62) is left as the macro surface, whose smallest octave is 51 m long. One natural-rock room holds 4,766 cells against 2,333 walked cells in 807 rooms, so most of a peak carries no rooms, and its smooth slope grades evenly into the walked ground.
- **The coast is an extrusion of its outline:** `world.shore()` caps height by a function of coast distance alone (a cliff of 2.1 m per metre, a beach of 0.14), so the same profile is swept along the whole shore. A swamp forces the cliff and is capped flat at its own level, so it runs to the cliff's lip and drops off (664, -838); the crag strip meant to cup it is weak and broken.
- **Plumb cliffs on biome borders** (721, 395): the shore cap is chosen per biome. There the land wants 87-118 m; the snow stands at 73-94 m under a cliff cap and the forest beside it at 14-19 m under the beach ramp, and the 55-60 m between them falls along the cell outlines of the patch border. How many borders away from the coast step like this is not measured.
- **Sliced pillars in the canyon** (-5, 680): rooms 4505 and 5746 are scarps of 1-2 cells whose plane tilts 1.15 (49 degrees), standing at 63 m between rock at 96-100 m and floor at 38 m. `spire()` turns unreached groups of up to 3 cells into such scarps. The slab beside the 24 m ladder at (-577, -780) is the same plane on a wall path.

## Open

- **Slide traps.** A walker slides down steep rock onto ground with no way back. Three are snow shelves hanging on natural rock (1,475 m2 at 691, 402, with a 41 m cliff under it; 38 m2 and 9 m2 beside it), one is a strip of swamp perched on the sea cliff under a 21 m rock face (896 m2 at 527, -935), one a jungle pocket (144 m2 at 200, 209). No ladder of 24 m gets out of them. The plan takes rock as unwalked, so it cuts no trail to a shelf; it would have to read the standable rock off the land and treat it as a place.
- **The repair still builds most ladders:** 108 of 173, swamp most of all. The built swamp has banks and ledges the plan's graph does not, and each that traps gets a ladder or a plank.
- **Bridges against ladders:** 149 to 173. Topher asked for many bridges and somewhat fewer ladders. Rope bridges (9) and arches (4) are few because the land has few gorges with rims that match. A proposal, not built: gorges along sector borders, crossed by a few rope bridges, which would also mark the borders that carry gates (C62).
- **Prune runs before the repair's links,** so a link the repair makes needless stays (2 on seed 1).
- **Mud bars** still carry the swamp links that found neither banks nor shallows for a plank walk.
- **Wall paths** on canyon mesas are hard to pick out from the air.
- **Swamp water at the sea cliff:** a room's water is drawn wherever its floor lies under its level, so small sheets hang at the cliff-top edge of a coastal swamp (664, -838).
- **Isles are many and small:** 442, 147 of them in snow and 106 in jungle. Nothing yet marks them as places for late-game creatures and treasure.
- **The 10% rule does not hold on every seed.** Seed 2 gives sector 6 only 7.3% swamp (seed 1's least share is 10.7%); the patch sizing is not yet checked against the land a sector ends up with.
- **Two seeds gated, one baked and looked at.** Seed 2: 345.2 ha, 98.51% main, 1 place that traps (44 m2), 424 isles (the largest 2,750 m2), 69 + 147 ladders, 93 + 75 spans and arches, 91 tunnels, 3 faults (the swamp share and two tunnel ends). Nothing in the game reads v8, sectors carry no gates or trainers (C62), and the Quest 2 cost is unmeasured. The gate takes about 2.5 minutes on cached floors and 5.5 cold.
