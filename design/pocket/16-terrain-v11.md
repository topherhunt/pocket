# Terrain v11

The answer to Topher's review of v10 (2026-12-14; rulings in `00-requirements.md` World and rooms, "v10 reviewed" and "v11 pilot reviewed"). `src/v11/` is a copy of v10 (`15-terrain-v10.md`) and v10 stays runnable. v11 is built as layers in the order Topher set, each bakeable and viewable alone, and each fault is fixed at the layer that makes it. Layers 1 to 3 are built and await his eye; layer 4 is v10's path carving run over them unchanged, to compare against, and its replacement is not designed. The sculpt pilot he rejected is in `design/history/terrain-v11-pilot.md`.

## The layers

`world.js LAYERS`; `world.T(x, z, layer)` is the land at that layer.

**1. Heightmap (`macro`).** A mild cone, bent down to lowland over its outer third (`APRON`), with ten octaves of jitter from 820 m to 1.6 m between bumps (`OCT`). **The cone runs on under the sea** to a shelf 6 m down, and the jitter runs with it, dying 400 m out (`SHELF`, `OUT`). **The coast is wherever that surface crosses sea level**: no outline is drawn, and the coves, spits, islets and offshore rocks are the jitter's own. This is v3's coast and is locked in (2026-12-15). Only the two broadest octaves ease at the waterline, to 30%, so the shore is not a wall of hills. `world.coast(x, z)` is the signed distance to that crossing, rastered once, and every later layer reads it.

**2. Landforms (`land`).** Sectors and biome patches as v8's, then each biome's landform (`LAND`) blended across patch borders, each easing back to the heightmap over the last stretch to the water so the shoreline does not move.
- Snow is the heightmap plus ridged noise, three octaves at 170 m between ridges, growing from 16 m at the patch's edge to 140 m deep inside it, with no power curve: v6.1's recipe (`src/v6-1/plan.js riseOf`). A power on the noise is what drew v10's needles and scooped hollows.
- Jungle karsts keep flat tops. Each pillar's height is its own, and about half carry a second pillar against their side at 20 to 70% of its height.
- Canyon mesa walls carry octave relief in the wall's line and face.
- A swamp by the sea stands behind a sill of crags 3.5 to 12 m over its water (Topher, 2026-12-13: the swamp does not open onto a beach).

**3. Coast (`coast`).** `world.js brush`, within 240 m inland and 100 m out. How hilly a stretch of shore is (`aHill`: the land's height within about 100 m, along the shore) sorts it one of two ways, with a noise of 260 m to keep the split from following a contour.
- **Beach**, the low, even stretches: the land becomes a strand rising 1 in 11 to 1 in 20 over 14 to 36 m and running on under the water at 1 in 14; behind the strand the ramp only caps the land, so low ground stays low.
- **Cliff**, the hilly stretches: the land beside the water is lifted past 45 degrees by a height that ridged octaves vary and in places take away, its line ragged, crags along the top, deeper water at the foot.
- A swamp's shore keeps its sill and takes neither. Swamp lies behind 32% of the shore (seed 1), so the threshold is set among the rest to make half of the whole shore beach.

**4. Paths (`joined`, with `rooms` before the repair).** v10's rooms, links, carving and repair (`plan.js`, `field.js`, `15-terrain-v10.md`), unchanged in method, cut from the layer 3 land. It is here to compare against, not as a design: on seed 1 it plans 10,964 rooms, and its repair adds 303 ladders and 154 logs and plank walks (v10 on its own land: 159 ladders), leaves 29 pieces unjoined and ends with 1 fault; 1,768 rooms are not reached by the clear graph, 625 open borders have no clear 2 m way and 288 built things have no clear ground at an end. It cuts the new snow back into ledges and plumb risers, as v10 did. The walk gate has not been run on it.

**Grain.** A mesh of r metres per cell can draw an octave only if it is about 3.2 cells long, so `world.grain(r)` drops the finer ones and `buildTile` sets it per tile: the 4 m bake stops at the 12.8 m octave, and the 1.6 m octave appears only in the viewer's 0.5 m tiles within 48 m of the camera. The plan reads the land at a 16 m grain (`plan.js FIT`), so layer 4's rooms are cut from land without octaves under 51 m.

## Why: what the reviews found

**A cliff drawn from a curve is an extrusion.** v8 to v10's sea cliff was a drawn shoreline's distance run through one profile; a v10 riser is the border between two rooms' planes; a mesa wall is a contour of low noise; the pilot's face rose at a set grade from the edge of the walked ground. A profile that is the same all along a smooth line reads straight down and curving in plan, whatever texture is laid on it. Rock that reads as rock has its relief in the heightfield itself, octaves down to a metre or two, with the cliff where that relief happens to be steep. The same holds for a peak: a power curve is a profile laid over noise, and reads as one.

**The slope band belongs to the path layer.** On the `land` layer of 2026-12-14, 40% of snow's surface, 28% of jungle's, 25% of forest's and 14% of canyon's stood between 25 and 45 degrees, so a band applied while landforms are made reshapes a quarter to two fifths of the mountains. Settled (C69): the band is enforced while paths are carved and by a correction pass after, and binds walked ground and a margin beside it; mountainside past a legible break at a path's edge keeps its slope.

## Diagnosis (before the pilot)

v6 to v10 plan rooms first and build the ground from them: each room is a tilted plane at its own height, and every unwalkable face is whatever stands between two planes. Four of the review's faults come from that one choice.

- **Flat tops and angular planes.** A floor is a plane however the mountain under it curves, and each plane's height is offset by lot, so even gentle land gets a riser.
- **Sheer walls.** A face between two planes has no width of its own, so it stands near plumb. Only forest and snow may classify ground as rock at all (`plan.js ROCK = [0.8, 9, 9, 9, 9, 1]`), so a canyon has nowhere to put a slope.
- **Ladders to nothing.** The repair runs after the ground is built and joins whatever the planes left stranded, one ladder at a time, without pricing what the ladder reaches.
- **Floating pieces and thin necks.** Rooms, bridges, arches and the repair each cut the 3D field on their own, and nothing looks at what is left between the cuts.

So v11 turns the order round: **the heightfield comes first and rooms are a labelling of it.**

## What v10 measures (seed 1, run 4)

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

## Layers 1 to 3 measured (seed 1)

Judged by eye, not by these; no quota binds the coast (C70).

- **Biome shares of the land:** forest 13.7%, canyon 19.1%, jungle 19.5%, desert 18.3%, swamp 12.1%, snow 17.4% (`tmp/v11/coast-stats.mjs`). Shares per sector are not checked.
- **The shore**, by the steepest 3 m step from 9 m out to 18 m inland, at 2,772 points: on `land` 1% under 10 degrees, 29% at 10 to 25, 37% at 25 to 45, 33% over 45; on `coast` 37%, 7%, 10% and 46%. The swamp sills are most of the 46%.

## Open

- **Layer 4 is not designed.** What stands from the plan made before the pilot: rooms are the walked ground and ground the planner cannot reach is no room; a ladder or bridge is built only to a region of five or more rooms or to save a long walk, and the repair stops plumbing faces; slides are one-way planner links of 30 to 45 degrees with a walkable runout, about one per biome per sector; loose pieces and necks under 0.5 m are culled; the slope band as above. Whether the octaves under 51 m survive into walked ground is part of that design.
- **Canyon mesa walls still read as long plumb walls** with a toothed top edge; the octave relief breaks the line only mildly at the bake's 4 m.
- **Far cliffs are smooth**: a 4 m tile cannot draw the octaves that make a near cliff ragged.
- A step of a few metres at one jungle and canyon patch border, seen in one still; cause not looked for.
- A broad brush to pull snow peaks up (Topher, 2026-12-15, "brush size TBD") is not built; he doubts it is needed.
- `field.js`'s sea-cliff branch still runs for sea columns; whether it draws anything on this land is unchecked.

## Running it

- Bake a layer under its own name: `node --max-old-space-size=2500 scripts/v11-bake.mjs <layer> 1 <layer>`; `macro`, `land` and `coast` take about 12 s and 30 MB each (`bash tmp/v11/bake-bare.sh` does the three), `joined` about 30 min.
- View: `v11.html?w=<layer>&cam=x,y,z,tx,ty,tz`. The page loads every baked layer and keeps each one's fine tiles built round the camera, so the HUD's buttons and keys 1 to 4 swap layers in place (`tmp/v11/check-layers.mjs`: about 125 ms once loaded). `&solo=1` loads only the named layer.
- Stills: `SHOT_FMT=jpg node tmp/v11/shots.mjs <layer> "<label>=cam=..."` into `tmp/v11/shots/`; `bash tmp/v11/layers-shots.sh [layers]` shoots the review cams on each.
- Probes (usage at the head of each): `tmp/v11/coast-stats.mjs`, `shore-profiles.mjs`, `transect.mjs`, `map.mjs`, `rings.mjs`; of v10's ground, `faces.mjs`, `floats.mjs`, `ladder-census.mjs`.
- Review cams (the first six were placed for v10's land and some now sit against the new ground): coast `1048,43,337,1040,27,436` and `-405,74,1091,-494,32,1075`; snow over jungle `-266,113,-477,-337,85,-542`; snow mountain `560,230,-770,720,60,-590`; hillside `107,77,806,171,1,790`; sea cliff `1111,51,235,1115,7,146`; the island from the west `-1500,45,-60,-1250,5,-60`.
