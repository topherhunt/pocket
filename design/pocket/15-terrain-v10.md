# Terrain v10

The island generator that answers Topher's second review of v9 (2026-12-14; rulings in `00-requirements.md` World and rooms, marked "on v9, second review"; C66 and C67 settled there). `src/v10/` is a copy of v9 (`14-terrain-v9.md`), changed as below; v9 stays runnable. Whatever this file does not mention is as v9's doc has it.

## What changed from v9

- **The graph is routed over the built ground** (The graph). v9's overlay drew the plan's intent, a straight line between two room centres, and so showed ways through rock and over air. v10's is searched across the ground as scanned, along floors that stand clear 2 m wide and 2 m tall, and the gate faults whatever has no such way.
- **A floor curves up to its ledges in every biome** (The slope band). v9 crowned snow paths only, to 21 degrees.
- **Canyon walls flare** (Canyon): a plumb drop curves out to 46 degrees at its foot, part way down a tall wall as well as at the bottom.
- **The desert is dunes** (Desert), with a few **slides** (Slides): the one kind of ground a walker goes down and not up.
- **More walked snow, and a frozen chasm** (Snow).

### The slope band

Two rules replace v9's one (C66).

*Along a path.* A way of the graph is almost never over 20 degrees and 25 is very rare. The gate measures every way over each 3 m of its length and prints the share over each.

*Where a path meets a cliff.* A floor's edge may curve up to 30 degrees and a wall's foot down to 40, and only there: beside a drop that reads as one. Up to 30 degrees is walked (`v10-ground.mjs SLOPE`). Everywhere else no face stands between 25 and 45 degrees, as in v9.

The floor's edge is the **crown** (`plan.js`, `CROWN` 5 m, `TILT` 0.5): within 5 m of a ledge over 1.3 m a floor falls toward the lower room and climbs toward the higher, by as much as its plane's own tilt that way leaves under 27 degrees. Swamp floors hold water and are not crowned; sand has no ledges; a horn is no floor.

The gate sorts every 1 m square of dry top floor by its two triangles into treads (to 25 degrees), floors' edges (25 to 30), between (30 to 40), walls' feet (40 to 45) and walls (over 45). A band square is let stand if it lies on a slide, or is a floor's edge with a tread and a wall within 3 m, or a wall's foot with a wall within 3 m. Any other is in the band, and a **face in the band** is one whose neighbour along its fall line is in it too. Faces may take `FACE` (1%) of the land, none may pass `PATCH` (12 m2), and the margins (18 to 25 and 45 to 50) may take `SOFT` (12%). The shares let stand are printed.

### Canyon

"Slopes that start with a vertical drop and then at the bottom curve out to 45 degrees, then do another vertical drop" (C67: nothing in it is shallower than 45, so the band stays empty). A banked wall (`field.js`, `bank`, `FLARE` 0.97) carries a **flare** over the lowest half of its height, to 8 m: the face leaves its own lean and curves out to 46 degrees at the foot. A banked wall of 12 m or more flares again part way down (over a fifth of its height, to 4 m, ending 42% of the way down) and drops plumb under it. v9's rubble was a straight 53 degree ramp at the foot only, to 5.5 m.

### Desert

Sand is desert ground on gentle land off the mesas (`plan.js`, `SAND`): 67% of seed 1's desert cells. A sand room keeps no plane: its floor is the land under the dunes, so no ledge stands between two of them and the sand runs unbroken. Since the land shows through, a cell is sand only where the land falls under 0.3 to its neighbours (`fall`) and under 20 degrees everywhere inside it (`steep` 0.36), measured on the land as the shore's cap leaves it, since the cap cuts a coast room's floor; a steeper bank is ordinary treads and risers. The land itself (`world.js`) is the macro with all but its broadest swells ironed out; buttes and mesas are rare.

The dunes are a train of ridges square to one wind, 96 m crest to crest, their crest lines warped so they wander and fork. Each climbs its windward back over 65 m, steepening to 11 degrees at a crest up to 8.5 m high, and falls behind it at 15 (`lee` 0.27) with the land's own tilt down and across the wind counted in, all walked. They keep 4 m inside the sand's edge, and a dune's height changes by no more than 0.1 a metre in any direction (`rise`, held over the whole height map and not only at the edge), so a lee face and the change in height along it never add up to a face in the band; they die out where the land under them tilts. Sand in a dune's lee is painted darker (`paint.js`, `LEE`), which is most of what makes a low dune read from the air.

### Slides

Ground to go down and not up: Topher's proposal, kept to "limited, clearly legible places" with "walkable ground at the bottom, never an angle steeper than 45". v10 has them on dune lee faces only. A stretch of crest drawn by lot (`SAND.lot`, half of them; `span` 64 m each) on a dune of 4 m or more falls behind its crest at 33 degrees (`slip` 0.65) instead of 15, the two blended along the crest so a slide's ends ease into walked sand; the slide is the face from 20 degrees of its own fall, those flanks included. Its face is bare of rock and paler than the sand about it.

`plan.slides` lists each with points 2 m behind its crest and 3 m past its foot. The walker cannot stand on a slide, so the gate asks of each that every point along its foot and some point behind its crest is main ground, each reached without the slide, and that no part of it stands over 45 degrees. The overlay draws a slide as a one-way line.

### Snow

- **More of it is walked.** `ROCK` for snow is 1 (v9: 0.62), so only ground falling steeper than 45 degrees is horn, and the land's ridged relief is raised to the power 2.1 (v9: 1.6), which flattens the valleys and sharpens the crests. The horns that remain stay pointed.
- **Floors lie in the slope.** The crown reaches 27 degrees (v9: 21), so a path's floor climbs into the horn above it and falls away at its outer edge.
- **A frozen chasm** (`plan.js`, `PIT`) cuts each of the two broadest stretches of walked snow across its middle, the short way, along a wandering line up to 260 m long. The land within 8 m of the cleft is eased onto one even grade, so its two lips stand level with each other, and the cells along the line lie 28 m under that: rooms of their own, an ice floor (`paint.js`, `ICE`) about 18 m wide between two risers. No room grows across a lip and no trail is cut through the cleft, so it parts the ground for its whole length; a span over it is built once the walk round passes `PIT.walk` (70 m) rather than the 170 m any other bridge must save. Nothing leads down to the floor unless a trail finds its way in at an end.

### The graph

`scripts/v10-graph.mjs` builds the pathability graph from the ground as scanned (`v10-ground.mjs`), for the viewer's overlay (`graph.bin`, the `paths=1` query) and for the gate.

- **Clear ground** is a walked floor inside a 2 m square of walked floors, none a step over 1 m from it, each with the walker's 2 m of headroom.
- **A way** joins two rooms whose border the plan left open. It is the cheapest walk over clear ground from one room's centre to the other's, steep steps dear, drawn in straight runs of up to 10 m. A border with no such walk is reported shut, with the floors under 2 m wide on the one-floor-wide walk across it.
- **Built things** (bridges, logs, plank walks, arches, ladders, tunnels) are drawn as built and are their own markers. Each end must stand on clear ground or the gate faults it. A tunnel is drawn down the middle of its bore, and the gate measures the bore itself: 2 m wide and 2 m tall along its whole length.
- **The repair stage** (`v10-repair.mjs`) reads the same report. `widen` lays necks over each shut border so its faces stand back, and drops those that open nothing; a repair ladder or log lands only on ground 2 m wide, unless a trap or `ISLE` of ground has none.

The gate faults a built thing with no clear ground at an end, a room of 3 cells or more that the clear graph does not reach, a tunnel under 2 m, and a slide that breaks its rules.

## Seed 1

The `joined` bake, gated by `check-v10-walk.mjs 1 --why`; v9's figure in brackets where there is one.

- **Ground.** 372.4 ha can be stood on (352.6); 97.60% is joined to the start both ways (97.50%), 0.44% one-way, 0.02% trap, 1.94% apart. By biome, hectares and share joined: forest 86.2 / 99.79%, canyon 70.6 / 97.60%, jungle 71.8 / 96.38%, desert 74.4 / 98.42%, swamp 23.4 / 98.99%, snow 46.0 / 93.35%.
- **Snow.** 46.0 ha standable (29.2), 42.9 ha of it joined: the target was 45 to 55. Two frozen chasms, crossed by rope bridges.
- **Traps and isles.** 13 places trap (769 m2; v9: 8 places, 2,067 m2), 8 of them swamp and 4 snow. 955 isles hold 8.1 ha (1,039 and 7.6 ha), the largest 4,445 m2.
- **The band.** Faces wholly between 25 and 45 degrees take 0.25% of the land (0.39%): 25 stand over 12 m2 (77), the largest 39 m2 (50), by biome forest 1, canyon 6, jungle 2, desert 6, snow 10. Let stand: floors' edges 0.46% of the land, walls' feet 0.21%, slides 0.02%.
- **Ways.** 10,436 ways, 267.3 km; 0.32% of their length climbs over 20 degrees and 0.04% over 25 (snow worst, 0.56% and 0.10%). 494 open borders have no clear way across. 4 slides, all sound.
- **Built.** 220 spans (94 of them rope bridges), 15 arches, 87 tunnels, 187 ladders (200, 16, 124, 164); the repair adds 159 of the ladders (median 5.7 m, tallest 22.2 m) and 75 logs and plank walks. No two hitboxes touch.

## Open

- **The gate fails, 124 faults.** 25 band faces over 12 m2. 122 built things with no clear 2 m ground leading on from an end: 71 repair ladders and 33 repair logs, 9 tunnels, 4 ropes, 2 arches, 2 ladders, 1 plank. 335 rooms of 3 cells or more are reached only over ground under 2 m wide (largest 58 cells, desert, at 1202, 336).
- **Clearance is measured, not met.** 494 open borders have no clear way and 1,858 rooms (4,026 cells) are off the clear graph. `widen` opens 372 borders; the rest still pinch.
- **Snow** is at the bottom of its target on the standable measure and under it on the joined one, and it holds 423 of the 780 apart places. There are no pinnacles joined by rope bridges; the chasm is the one set piece. Its floor is apart ground, and its ice has not been seen in a still.
- **Canyon.** The flares are subtle from the air and have not been judged from the ground. The share of walls that bank is v9's.
- **Desert.** Dunes read low from eye height, and a slide's pale paint ends at a hard edge where its flank eases out. Of the 6 desert band faces left, the two probed are lee faces of 25 to 30 degrees; the rest are not diagnosed.
- **No cap** is set on what is let stand in the band.
- **From v9:** a swamp shoal whose gate a river drowns, repair ladders over 5 m, isles by the hundred.
- One seed; nothing in the game reads it; Quest 2 cost unmeasured; not yet judged by Topher.

## Running it

```
node --max-old-space-size=2500 scripts/v10-bake.mjs <name> 1 <macro|land|rooms|joined> [floor scan cache]
node --max-old-space-size=3500 scripts/check-v10-walk.mjs 1 --why --cache <floor scan cache>
```

Viewer: `v10.html?w=<name>`, with `cam=x,y,z,tx,ty,tz` or `eye=x,z,heading,pitch,height`, and `paths=1` for the graph. The `rooms` layer bakes in 15 s and is enough to judge a look. Delete the floor scan cache after any terrain change: it is not checked against the code.
