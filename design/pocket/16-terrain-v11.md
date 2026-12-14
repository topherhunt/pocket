# Terrain v11

The answer to Topher's review of v10 (2026-12-14; rulings in `00-requirements.md` World and rooms, "v10 reviewed"). `src/v11/` is a copy of v10 (`15-terrain-v10.md`) and v10 stays runnable. v11 is built in stages, each shown to Topher before the next: measure, a pilot, then the whole island. The pilot is built and awaits his judgement; the island stage is not started.

## Diagnosis

v6 to v10 plan rooms first and build the ground from them: each room is a tilted plane at its own height, and every unwalkable face is whatever stands between two planes. Four of the review's faults come from that one choice.

- **Flat tops and angular planes.** A floor is a plane however the mountain under it curves, and each plane's height is offset by lot, so even gentle land gets a riser.
- **Sheer walls.** A face between two planes has no width of its own, so it stands near plumb. Only forest and snow may classify ground as rock at all (`plan.js ROCK = [0.8, 9, 9, 9, 9, 1]`), so a canyon has nowhere to put a slope.
- **Ladders to nothing.** The repair runs after the ground is built and joins whatever the planes left stranded, one ladder at a time, without pricing what the ladder reaches.
- **Floating pieces and thin necks.** Rooms, bridges, arches and the repair each cut the 3D field on their own, and nothing looks at what is left between the cuts.

So v11 turns the order round: **the heightfield comes first and rooms are a labelling of it.**

## Stage 1: what v10 measures (seed 1, run 4)

**Face angles as drawn** (`tmp/v11/faces.mjs joined 192`: a 64 m tile meshed at 1 m every 192 m). Share of each biome's faces of 25 degrees and over:

| biome | 25-45 | 45-75 | 75-90 | overhung |
| --- | --- | --- | --- | --- |
| forest | 20.8 | 37.7 | 25.9 | 15.5 |
| canyon | 9.5 | 27.7 | 29.2 | 33.6 |
| jungle | 12.4 | 22.3 | 32.6 | 32.6 |
| desert | 11.2 | 31.4 | 28.2 | 29.1 |
| swamp | 26.3 | 60.2 | 11.8 | 1.7 |
| snow | 15.6 | 50.4 | 22.5 | 11.5 |

63% of a canyon's steep surface is near plumb or overhung and 28% is a 45 to 75 degree slope; forest 41% and 38%.

**What each ladder serves** (`tmp/v11/ladder-census.mjs`). The plan's own 28 ladders are sound: 24 are shortcuts (19 save 250 m or more of walking, 5 save 60 to 250 m), 2 reach five or more rooms, 2 reach one room. The repair's 159 are not: 155 serve a dead end, of no room at all (55), one room (68), two (20), three or four (7), five or more (5). 143 of the 159 serve two rooms or fewer.

**Loose pieces** (`tmp/v11/floats.mjs joined 256 10`: a 128 m tile every 256 m, a quarter of the island). 564 pieces of mesh above the sea join nothing else in their tile: 430 under 1 m2, 83 of 1 to 4 m2, 36 of 4 to 16 m2, 11 of 16 to 64 m2, 4 larger (the largest 168 m2). About 2,250 island-wide, some 540 of them 1 m2 or more. The count cannot tell a piece hanging in the air from a sealed pocket inside rock that nobody sees. Necks under 0.5 m are not counted yet.

**Biome shares of the land:** forest 22.9%, desert 20.8%, jungle 17.6%, canyon 17.3%, snow 14.6%, swamp 6.8%. Two causes, both in `world.js`. Each sector has one lead biome at `LEAD` 0.34 of its ground; forest leads the first sector, snow the last, and the other four lead two each. And `biomeAt` hands swamp ground more than 2 m over its water to forest while a swamp patch may climb 16 m (`SWAMP_RISE`), which moves 7.6 points of the land from swamp (14.4% as placed) to forest (14.2% as placed).

## Stage 2: the sculpt (pilot)

`src/v11/sculpt.js`, layer `sculpt` (`world.js LAYERS`), one continuous surface on a 3 m grid, read by `plan.js` in place of the land. Every node is either **walked** or **rock**, and the surface is made so that walked ground is walkable and rock is a face.

1. **Rock is where the land is steep.** The land's fall, read over about 12 m, marks rock by hysteresis (`CUT.rock`: may be rock, surely rock), per biome. Specks of either kind under `LEAST` join their surroundings.
2. **Walked ground is relaxed, not replaced** (the "paintbrush"): each walked node keeps the land's height except where it stands steeper than its biome's walkable grade (`CUT.walk`) to a neighbour, and then the two move toward each other until it does not. Gentle land is untouched, so it has no riser and no plane.
3. **A face is the land's own broad shape, drawn out.** Across rock the surface is the land smoothed over about 30 m and stretched about a pivot until it falls at the face's grade (`CUT.face`, varied by noise between its least and most), held between four envelopes that rise or fall from the walked ground around it: two at the face's grade and two at a walkable grade. A node above everything walked near it is a peak and climbs to a point; one below is a ravine; the rest is hillside. Nothing stands steeper than `CUT.sheer`.
4. **Beds** give a face rock's banding: each is a cliff band over a slope band of no less than 50 degrees (`LAY`), the two together falling as the face does, dipped and warped per biome (`CUT.bed`). Canyon and desert beds are near level and strongly parted; snow and forest beds dip and part less.

The drawn face and its two bounds are kept per node and clamped where the surface is sampled, so a rim or a foot is a crease finer than the grid. Being a heightfield, the sculpt has no overhangs; the coast is still v10's.

### Pilot measures (seed 1)

As drawn (`tmp/v11/faces.mjs sculpt 192 11`), share of each biome's faces of 25 degrees and over, v10 in brackets:

| biome | 25-45 | 45-75 | 75-90 | overhung |
| --- | --- | --- | --- | --- |
| forest | 12.2 (20.8) | 70.0 (37.7) | 15.0 (25.9) | 2.8 (15.5) |
| canyon | 10.4 (9.5) | 60.1 (27.7) | 29.3 (29.2) | 0.2 (33.6) |
| jungle | 12.6 (12.4) | 63.4 (22.3) | 23.8 (32.6) | 0.1 (32.6) |
| snow | 10.5 (15.6) | 84.3 (50.4) | 4.6 (22.5) | 0.6 (11.5) |

Ground under 25 degrees: forest 74.6% of its surface (v10 69.4%), canyon 38.9% (45.5%), jungle 36.6% (46.1%), desert 74.5% (73.2%), swamp 99.6% (69.3%), snow 32.1% (33.9%). These are slopes only: the pilot has no rooms, so nothing here says the ground is reached.

### Open in the pilot

- **The 25 to 45 degree band is not empty.** It takes 3.1% of forest's surface, 6.3% of canyon's, 8.0% of jungle's, 7.1% of snow's (v10: 6.4, 5.2, 6.7, 10.3). `tmp/v11/band.mjs` places most of it inside faces, not at rims or feet: where a peak or a ravine blends a walkable bound into a steep one, and where a face is drawn from land flatter than the fall it was classed by. The island stage needs a pass that leaves every node under 25 or over 45.
- **Faces read soft.** A 3 m grid and a smooth interpolant give rounded rock; the beds band it but do not break it. Canyon rock wants a crisper edge than this.
- **Rims scallop** in places where a crease runs diagonal to the grid.
- **Baked shadows have toothed edges** on banded faces: the sun march reads the surface without its beds (`sculpt.coarse`).
- **Small walked patches sit stranded** on cliff tops and in faces; forest rock flanks are large and plain.
- Desert, swamp and jungle are not tuned.

## Stage 3: the whole island (not started)

Rooms, links and the repair rebuilt as labels over the sculpted surface.

- **Rooms are the walked ground**, cut into rooms where it narrows; ground the planner cannot reach is no room, though it may stay as ground.
- **Links are priced in rooms.** A ladder or bridge is built only to a region of five or more rooms or to save a long walk, as the plan's own ladders already do; the repair stops plumbing faces.
- **Slides are planner links**: a 30 to 45 degree stretch with a walkable runout, one way, drawn amber; about one per biome per sector.
- **A cull** of loose pieces and of necks under 0.5 m.
- **Biome shares:** snow leads a second sector in canyon's place, and swamp claims only land that will lie level, so none is handed to forest. Checked: every biome at least 10% of every sector, none over 20% of the island, snow near 16%.
- **The band pass** above.

## Running it

- Bake the pilot: `node --max-old-space-size=2500 scripts/v11-bake.mjs sculpt 1 sculpt` (12 s, 31 MB). View: `v11.html?w=sculpt&cam=x,y,z,tx,ty,tz`.
- Stills: `SHOT_FMT=jpg node tmp/v11/shots.mjs sculpt "<label>=cam=..."` into `tmp/v11/shots/`.
- Measures: `tmp/v11/faces.mjs`, `tmp/v11/band.mjs`, `tmp/v11/sculpt-stats.mjs`, `tmp/v11/floats.mjs`, `tmp/v11/ladder-census.mjs` (usage at the head of each).
- The cams of Topher's v10 review sit inside or against the moved land. The pilot's are: snow mountain `560,230,-770,720,60,-590`; canyon stretch `-700,210,430,-540,50,240`; the "slab" mountain `-640,270,-10,-450,150,-170`; snow dome and horn `-160,230,-290,-40,110,-430`.
