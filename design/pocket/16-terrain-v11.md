# Terrain v11

The answer to Topher's review of v10 (2026-12-14; rulings in `00-requirements.md` World and rooms, "v10 reviewed", "v11 pilot reviewed" and "v11's layers reviewed"). `src/v11/` is a copy of v10 (`15-terrain-v10.md`) and v10 stays runnable. v11 is built as layers in the order Topher set, each bakeable and viewable alone, and each fault is fixed at the layer that makes it. Layers 1 to 3 are rebuilt to his review of 2026-12-15 and await his eye; the layers as he reviewed them are frozen in `src/v11a/` (`v11a.html`, `archive/README.md`). Layer 4 is still v10's path carving and is not baked on this land; its replacement and layer 5 are planned in `17-paths-v11.md`. The sculpt pilot he rejected is in `design/history/terrain-v11-pilot.md`.

## The layers

`world.js LAYERS`; `world.T(x, z, layer)` is the land at that layer.

**1. Heightmap (`macro`).** A mild cone, bent down to lowland over its outer third (`APRON`), with ten octaves of jitter from 820 m to 1.6 m between bumps (`OCT`). **The cone runs on under the sea and the jitter runs with it. The coast is wherever that surface crosses sea level**: no outline is drawn, and the coves, spits, islets and offshore rocks are the jitter's own. This is v3's coast and is locked in (2026-12-15). Only the two broadest octaves ease at the waterline, to 30%, so the shore is not a wall of hills. Out to 120 m from the bare cone's foot the bed is a shelf 6 m down; past it the bed falls toward 46 m (`SHELF`, `DEEP`), the two broadest octaves win back strength and the 205 m octave doubles (`ISLES`), and the jitter holds at 80% to 250 m out and is gone by 900 m (`OUT`), so the tops that still break the surface out there are islands standing in deep channels. All water is then deepened in proportion to its own depth, up to 2.5 times in the shallows (`SOUND`), which moves no waterline. The world is 4.6 km square (`HALF`) to hold them. `world.coast(x, z)` is the signed distance to the crossing, rastered once at 4 m; it is a smoothed line and later layers may use it only as a weight, never as the shore itself.

**2. Landforms (`land`).** Sectors and biome patches as v8's, laid out on the mainland alone (the largest piece of land); an island takes the nearest sector and the nearest biome the mainland is short of, never swamp. Then each biome's landform (`LAND`) blended across patch borders, each easing back to the heightmap over the last stretch to the water and wherever the heightmap is under the sea, so the shoreline does not move.
- Snow is the heightmap plus eight plain octaves of its own, 220 m down to 1.8 m (`PEAKS`), drawn down to the mesh's grain, growing inward from the patch's edge over about 60 m and standing fuller on the first octave's high ground than in its valleys. No ridged noise and no power curve: either draws needles over scooped hollows.
- Jungle karsts keep flat tops. Each pillar's height is its own, and about half carry a second pillar against their side at 20 to 70% of its height.
- A canyon is mesas about 108 m across in a warped cell pattern (`MESA`), every one parted from its neighbours by floor. A mesa's top stands at the heightmap's height at its own middle plus 60% of the heightmap's relief about it, a lift of its own (-2 to 18 m) and a tilt, so wall height and lip change along every wall. Each wall has its own lean between about 8 and 45 degrees off plumb; a minority are sheer and most carry a rubble fan over their lower half. Clefts cut back into the lip at three scales (5, 15 and 40 m, `CLEFT`), the lip sags by up to 6 m in stretches, and about a quarter of the 50 m cells on a broad top carry a smaller mesa 4 to 14 m high.
- A swamp by the sea stands behind a sill of crags 3.5 to 12 m over its water (Topher, 2026-12-13: the swamp does not open onto a beach).

**3. Coast (`coast`).** `world.js brush`, within 240 m inland and 100 m out. **Every brush scales the height that is there and leaves sea level where it is**, so the waterline is layer 2's own in every octave; the distance to the shore only says how far a brush reaches. How hilly a stretch of shore is (`aHill`: the land's height within about 100 m, along the shore) sorts it one of two ways, with a noise of 260 m to keep the split from following a contour.
- **Beach**, the low, even stretches: the land is squashed under a cap that climbs 1 in 11 to 1 in 20 from the water over 14 to 36 m and 1 in 6 behind that, so low ground stays low and its bumps survive in miniature; the sea bed is squashed the same way under a cap falling 1 in 7.
- **Cliff**, the hilly stretches: whatever stands out of the water is lifted, by a height that ridged octaves vary and in places take away, with crags along the top, so the face rises from the land's own waterline; the bed at its foot is lowered.
- A swamp's shore keeps its sill and takes neither. Swamp lies behind 20% of the shore (seed 1), so the threshold is set among the rest to make half of the whole shore beach.

**4. Paths (`joined`, with `rooms` before the repair).** Still v10's rooms, links, carving and repair (`plan.js`, `field.js`, `15-terrain-v10.md`), unchanged in method and not baked on this land; on the land Topher reviewed (`v11a.html?w=joined`) it planned 10,964 rooms, added 303 ladders and 154 logs and plank walks in repair and left 29 pieces unjoined. Its replacement is `17-paths-v11.md`.

**Grain.** A mesh of r metres per cell can draw an octave only if it is about 3.2 cells long, so `world.grain(r)` drops the finer ones and `buildTile` sets it per tile: the 4 m bake stops at the 12.8 m octave, and the 1.6 m octave appears only in the viewer's 0.5 m tiles within 48 m of the camera. The plan reads the land at a 16 m grain (`plan.js FIT`), so layer 4's rooms are cut from land without octaves under 51 m.

## Why: what the reviews found

**A cliff drawn from a curve is an extrusion.** v8 to v10's sea cliff was a drawn shoreline's distance run through one profile; a v10 riser is the border between two rooms' planes; a mesa wall is a contour of low noise; the pilot's face rose at a set grade from the edge of the walked ground. A profile that is the same all along a smooth line reads straight down and curving in plan, whatever texture is laid on it. Rock that reads as rock has its relief in the heightfield itself, octaves down to a metre or two, with the cliff where that relief happens to be steep. The same holds for a peak: a power curve is a profile laid over noise, and reads as one.

**A brush that sets the height draws its own outline.** Layers 1 and 2 of the reviewed build shared one waterline, and its layer 3 replaced it with "big spliney curves out of nowhere" (Topher, 2026-12-15). That brush took the distance to the shore from the 4 m coast raster, which cannot hold an octave under 12.8 m, and then set the ground from that distance alone: a beach was a ramp in it, so the water's edge became the raster's smooth zero line with every cove and spit erased, and a cliff's face was drawn at that line plus the brush's own noise, up to 10 m out to sea. A brush that multiplies the height it finds cannot do either.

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

- **The waterline** (`tmp/v11/outline.mjs`, the gate for the coast ruling): with every octave on, at 4 m over the whole world and at 1 m over the north-west coast, no cell changes between land and sea from layer 1 to 2 or from 2 to 3.
- **Against the frozen v11a** (`tmp/v11/vs-v11a.mjs`, `biome-vs.mjs`, `cams-vs.mjs`): none of its land is lost and 0.79 km² is gained, all past the shelf. The mountains that seed the sectors are the same ten, but the land gained re-dealt the patches: 43% of the old land keeps its biome.
- **Islands** (`tmp/v11/isles.mjs`): 24 holding 0.34 km², 7% of the 4.7 km² mainland (v11a: 9 holding 0.03 km²); the largest 7.7 ha; the deepest water on the shallowest way out to one is 2 to 15 m, mostly over 5 m (v11a: 0.1 to 7.6 m), and one stands 660 m out.
- **Biome shares of the land:** forest 18.2%, canyon 18.1%, jungle 17.9%, desert 17.0%, swamp 12.7%, snow 16.2% (`tmp/v11/coast-stats.mjs`). Shares per sector are not checked.
- **Slope over 4 m by biome** (`tmp/v11/slopes.mjs land`; v11a in brackets). Canyon: median 26 degrees (13), 24% under 15 (55%), 36% at 25 to 45 (16%), 16% at 45 to 75 (8%), 1% over 75 (5%). Snow: median 31 (37), ninth decile 49 (57), 17% at 45 to 75 (33%), top 254 m (273 m).
- **The shore**, by the steepest 3 m step from 9 m out to 18 m inland, at 4,705 points: on `land` 6% under 25 degrees, 41% at 25 to 45, 53% over 45; on `coast` 41%, 12% and 47%. A beach now measures 10 to 25 degrees here where the ramp it replaced measured under 10: it keeps the land's own first half metre at the waterline.

## Open

- **Layer 4 and layer 5 are planned, not built** (`17-paths-v11.md`). The `joined` bake has not been tried at this world size; it was 30 min and close to the memory cap at the old one.
- **A canyon's ground between mesas** stands at 25 to 45 degrees over a third of the biome: rubble fans, clefts and the floor's own relief. Whether that reads as canyon or as hills is for Topher's eye; the path layer's slope band will act on the part that is walked.
- **Wells behind a cliff coast**: a pool of sea too small for the coast raster, inland of a cliff, keeps a sheer rim. Not counted.
- **Far cliffs are smooth**: a 4 m tile cannot draw the octaves that make a near cliff ragged.
- A broad brush to pull snow peaks up (Topher, 2026-12-15, "brush size TBD") is not built; he doubts it is needed.
- `field.js`'s sea-cliff branch still runs for sea columns; whether it draws anything on this land is unchecked.

## Running it

- Bake a layer under its own name: `node --max-old-space-size=2500 scripts/v11-bake.mjs <layer> 1 <layer>`; `macro`, `land` and `coast` take about 15 s each (`bash tmp/v11/bake-bare.sh` does the three).
- View: `v11.html?w=<layer>&cam=x,y,z,tx,ty,tz`. The page loads every baked layer and keeps each one's fine tiles built round the camera, so the HUD's buttons and keys 1 to 4 swap layers in place (`tmp/v11/check-layers.mjs`: about 125 ms once loaded). `&solo=1` loads only the named layer.
- Stills: `SHOT_FMT=jpg node tmp/v11/shots.mjs <layer> "<label>=cam=..."` into `tmp/v11/shots/`; `bash tmp/v11/layers-shots.sh [layers]` shoots the review cams on each.
- Probes (usage at the head of each): `tmp/v11/outline.mjs`, `isles.mjs`, `slopes.mjs`, `where.mjs`, `coast-stats.mjs`, `shore-profiles.mjs`, `transect.mjs`, `map.mjs`, `rings.mjs`; against the frozen v11a, `vs-v11a.mjs`, `biome-vs.mjs`, `cams-vs.mjs`, `macro-vs.mjs`; of v10's ground, `faces.mjs`, `floats.mjs`, `ladder-census.mjs`.
- Review cams: Topher's of 2026-12-15, canyon coast `-702,69,-1009,-622,17,-977`, peninsulas `-672,27,-873,-623,-49,-830`, `-595,39,-1076,-509,-3,-1106` and `786,33,631,859,-25,595`, snow `708,192,380,637,164,316`; this round's, snow peaks `-81,250,-15,-231,150,-165` and `-420,200,-330,-231,150,-165`, canyon mesas `413,170,-429,263,89,-579`, an island `364,420,-850,364,0,-1548`. The older ones were placed for v10's land and some sit against the new ground: coast `1048,43,337,1040,27,436`, snow over jungle `-266,113,-477,-337,85,-542`, hillside `107,77,806,171,1,790`, the island from the west `-1500,45,-60,-1250,5,-60`.
