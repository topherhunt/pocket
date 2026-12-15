# Terrain v11: the sculpt pilot

The pilot of 2026-12-14 (`src/v11/sculpt.js`, layer `sculpt`), rejected by Topher the same day and removed on 2026-12-15. What v11 does now is in `design/pocket/16-terrain-v11.md`; the rulings are in `design/pocket/00-requirements.md`, "v11 pilot reviewed".

## Which layer made which fault

As the layers stood on 2026-12-14, before the first two were redone.

| his cam | heightmap (`macro`) | biome landforms (`land`) | pilot (`sculpt`) |
| --- | --- | --- | --- |
| 107,77,806,171,1,790 "why wasn't this just rolling hills" | a rolling hillside | the same hillside | a bare rock face down the middle of it |
| -266,113,-477,-337,85,-542 "massive monolithic cliff" | a smooth ridge | a ridged snow slope of about 40 degrees falling to jungle karsts, flat-topped pillars with plumb walls and tops within 4 m of each other | a level snow shelf over one cliff the height of the mountainside |
| 1111,51,235,1115,7,146 "sliced piece of cake" | the plumb, evenly curved sea cliff is already here | unchanged | unchanged |
| snow mountain 560,230,-770,720,60,-590 | a smooth dome | needle crests over evenly scooped hollows | the needles made taller and smoother |
| 1048,43,337,1040,27,436 and -405,74,1091,-494,32,1075, coast | a 40 m plumb sea cliff | unchanged | unchanged |
| -343,176,514,-421,115,528 | a smooth slope | jungle karsts, flat-topped | spires, and "crown ledges with railings" |

**The pilot** made the gratuitous cliffs, sharpened the needles and the karsts, and removed the snow slopes Topher wanted kept.

## The method

One continuous surface on a 3 m grid, read by `plan.js` in place of the land. Every node is either **walked** or **rock**, and the surface is made so that walked ground is walkable and rock is a face.

1. **Rock is where the land is steep.** The land's fall, read over about 12 m, marks rock by hysteresis (`CUT.rock`: may be rock, surely rock), per biome. Specks of either kind under `LEAST` join their surroundings.
2. **Walked ground is relaxed, not replaced** (the "paintbrush"): each walked node keeps the land's height except where it stands steeper than its biome's walkable grade (`CUT.walk`) to a neighbour, and then the two move toward each other until it does not. Gentle land is untouched, so it has no riser and no plane.
3. **A face is the land's own broad shape, drawn out.** Across rock the surface is the land smoothed over about 30 m and stretched about a pivot until it falls at the face's grade (`CUT.face`, varied by noise between its least and most), held between four envelopes that rise or fall from the walked ground around it: two at the face's grade and two at a walkable grade. A node above everything walked near it is a peak and climbs to a point; one below is a ravine; the rest is hillside. Nothing stands steeper than `CUT.sheer`.
4. **Beds** give a face rock's banding: each is a cliff band over a slope band of no less than 50 degrees (`LAY`), the two together falling as the face does, dipped and warped per biome (`CUT.bed`). Canyon and desert beds are near level and strongly parted; snow and forest beds dip and part less.

The drawn face and its two bounds are kept per node and clamped where the surface is sampled, so a rim or a foot is a crease finer than the grid. Being a heightfield, the sculpt has no overhangs; the coast is still v10's.

## Measures (seed 1)

As drawn (`tmp/v11/faces.mjs sculpt 192 11`), share of each biome's faces of 25 degrees and over, v10 in brackets:

| biome | 25-45 | 45-75 | 75-90 | overhung |
| --- | --- | --- | --- | --- |
| forest | 12.2 (20.8) | 70.0 (37.7) | 15.0 (25.9) | 2.8 (15.5) |
| canyon | 10.4 (9.5) | 60.1 (27.7) | 29.3 (29.2) | 0.2 (33.6) |
| jungle | 12.6 (12.4) | 63.4 (22.3) | 23.8 (32.6) | 0.1 (32.6) |
| snow | 10.5 (15.6) | 84.3 (50.4) | 4.6 (22.5) | 0.6 (11.5) |

Ground under 25 degrees: forest 74.6% of its surface (v10 69.4%), canyon 38.9% (45.5%), jungle 36.6% (46.1%), desert 74.5% (73.2%), swamp 99.6% (69.3%), snow 32.1% (33.9%). These are slopes only: the pilot has no rooms, so nothing here says the ground is reached.

## Open when it was dropped

- **The 25 to 45 degree band is not empty.** It takes 3.1% of forest's surface, 6.3% of canyon's, 8.0% of jungle's, 7.1% of snow's (v10: 6.4, 5.2, 6.7, 10.3). `tmp/v11/band.mjs` places most of it inside faces, not at rims or feet: where a peak or a ravine blends a walkable bound into a steep one, and where a face is drawn from land flatter than the fall it was classed by. The island stage needs a pass that leaves every node under 25 or over 45.
- **Faces read soft.** A 3 m grid and a smooth interpolant give rounded rock; the beds band it but do not break it. Canyon rock wants a crisper edge than this.
- **Rims scallop** in places where a crease runs diagonal to the grid.
- **Baked shadows have toothed edges** on banded faces: the sun march reads the surface without its beds (`sculpt.coarse`).
- **Small walked patches sit stranded** on cliff tops and in faces; forest rock flanks are large and plain.
- Desert, swamp and jungle are not tuned.
