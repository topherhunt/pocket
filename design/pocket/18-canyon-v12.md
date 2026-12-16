# 18 -- The v12 canyon

The v12 canyon landform (`canyon()` and its block in `src/v12/world.js`, and the canyon entry in `LAND`), built to Topher's v11d review in `00-requirements.md`: rims preserved with big clefts, not a cascade of square blocks; outlines that wander, not shards fractured along straight lines; shapes taken from real canyons.

## What real canyons look like

Heightmaps: USGS 3DEP via the AWS open terrain tiles (terrarium PNG), fetched by `tmp/v12/canyon-dem.mjs` into `tmp/v12/dem/`. Slope bands over one DEM cell, from `node tmp/v12/canyon-measure.mjs <dem>`:

| DEM | centre | cell | <15 | 15-25 | 25-45 | 45-75 | >75 % |
|---|---|---|---|---|---|---|---|
| `island`, Island in the Sky and the White Rim, Canyonlands | 38.31, -109.86 | 7.5 m | 55 | 17 | 22 | 5 | 1 |
| `palo`, Palo Duro Canyon, Texas | 34.98, -101.70 | 7.8 m | 76 | 13 | 10 | 1 | 0 |
| `monument`, Monument Valley | 36.98, -110.10 | 7.6 m | 83 | 6 | 8 | 3 | 1 |
| `gods`, Valley of the Gods | 37.25, -109.83 | 3.8 m | 93 | 4 | 3 | 0 | 0 |
| `grand`, Grand Canyon, the inner gorge near Phantom Ranch | 36.10, -112.10 | 15.4 m | 34 | 14 | 34 | 17 | 1 |

Also fetched: `goosenecks`, `kane`, `mule`, `vermilion`. Read by eye from their hillshades (`tmp/v12/shots/dem-a.png`, `dem-b.png`, `dem-c.png`):

- **Rims run continuous for kilometres.** They are broken only where a side canyon cuts back into the mesa: a cleft whose head is a rounded amphitheatre, never a block grid.
- **Outlines follow drainage.** Each cleft is a branch of a tree that runs downhill to the main canyon. A rim wanders at every scale, from the cleft spacing (100s of m) down to scallops (10s of m). There are no straight segments and no polygon corners.
- **The section is stepped.** A cliff-forming caprock sits over a talus or ledgy slope, then a bench, then the next cliff. Each step follows a rock bed, not the ground's contours, so a bench's height wanders along a wall.
- **Tops and floors are mostly flat.** 55-93% of the ground is under 15 degrees, and walls are a small share. Only the Grand Canyon's inner gorge is mostly wall.

## The system

1. **Drainage.** Sources are dart-thrown over the patch and run down the guide (the macro blurred over about 90 m, roughened, its pits filled by a priority flood on 8 m cells), so every channel reaches the patch edge or the sea. Traces within 6 m join, which makes a branching network of nodes 4 m apart.
2. **Channels.** A node that drains `CH[0] = 6` sources or more cuts `CH[1] = 20` m at its head, plus `CH[2] = 5` m per root source past that, to at most `CH[3] = 60` m. Depth eases in over a channel's first 50 m. Each channel shallows out from 20 m inside the patch edge to nothing 40 m past it. Floors never climb downstream, and no floor upstream lies below its exit, so a channel never ends in a closed bowl.
3. **Walls.** A channel's floor is `w0` m either side of it. Its walls rise back to the guide at slope `SR`, a per-cell raster (`CU = 4` m) of 0.55 plus or minus about 0.28 in noise. The cut is linear at the rastered slope, and that is what keeps a bed's outcrop where `canyon()` expects it: with a varying slope, the bed's distance `(L - base) / SR` misplaces the outcrop and stacks faces.
4. **Beds.** `canyon()` draws beds by depth `L` under the tops. The surface bed and about two in five below it cap as cliffs (`BC` m), and the rest are ledgy slopes, each with its lean `BL` and its top `BT`. Below each cliff is talus whose fall stays near 37 degrees however the guide tilts. Bed depths wander with `Q` (5 m over 240 m, 3 m over 100 m), and rims wander with `WOB` (4, 2.5 and 1 m over 60, 26 and 11 m). Tops roll with `ROLL`, and some are domed.
5. **Tops.** The guide's hills are eased 40% toward the macro blurred over about 400 m, from 20 to 80 m inside the patch, so tablelands stand flattish but can still climb a hillside.
6. **Sea.** From 90 m inside the patch, the ground stands no higher than 1 m at 10 m from the water, rising 0.6 m per metre past that. The wall slope there is the cut's own, blurred so it eases into `SR`. The shore is a talus bank from 1 m at 8 m from the water. No sea wall.
7. **Edge.** `LAND` lerps the canyon to the macro over the 70 m outside the patch edge, where the biome blend still weights it, so the blend never stacks a cut on a neighbour's slope.

## Measured against v11d

| canyon rows | v11d | v12 |
|---|---|---|
| faces (`tmp/v12/faces.mjs <build> 10`) | 1784 points (20%), p50 5, p90 14, max 29 m | 324 points (4%), p50 9, p90 43, max 71 m |
| fall within 24 m (`tmp/v12/walls.mjs`) | p50 12, p90 21, max 36 m; over 15 m 36% | p50 11, p90 20, max 34 m; over 15 m 29% |
| gentle-ground tilt over 8 m | p50 7, p90 23 deg; under 5 deg 39% | p50 10, p90 14 deg; under 5 deg 24% |
| slope bands at 4 m (`tmp/v12/slopes.mjs land`) | 38, 13, 24, 24, 1 % | 28, 29, 36, 7, 0 % |
| makeWorld, whole world | 2.8 s | 3.1 s |

Faces fell five-fold, and the 45-75 degree share now matches Island in the Sky's (7 against 5%). There are 77 faces over 30 m tall, at about 50 degrees. 67 of them lie within 40 m of the patch edge, and 49 sit on macro steeper than 30 degrees, where the bare macro already has about 120 such faces (`tmp/v12/canyon-faces.mjs`). The canyon has less flat ground than the real ones (28% under 15 degrees against 55-93%), because its tops follow the macro's hills.

## Images

- Top-down, slope-tinted (under 15 degrees cream, to 35 tan, to 55 orange, over 55 dark red). From left: Island in the Sky (2.7 km), Palo Duro (2.7 km), v12 and v11d at the same spot (900 m): `tmp/v12/shots/cmp-final.png`, by `node tmp/v12/canyon-shade.mjs cmp-final island@2880,2880@2700@6@0 palo@3000,3000@2700@6@0 v12@216,-191@900@2@0 v11d@216,-191@900@2@0`.
- v12 stills (`SHOT_FMT=jpg node tmp/v12/shots.mjs land "<name>=cam=<cam>"`), in `tmp/v12/shots/`:

| still | cam |
|---|---|
| cn-top | 216,750,-185,216,100,-191 |
| cn-in | 262,118,-182,150,95,-215 |
| cn-low | 330,150,-40,200,95,-230 |
| cn-se | 520,280,80,216,100,-191 |
| cn-nw | -60,260,-420,230,100,-170 |
| cn-e2 | 1000,300,560,713,130,366 |

## Open faults

- **Too few clefts.** The canyon patches are small (149 ha), so the network has 5.9 km of channel and the cut passes 13 m on only 17% of the patch. The real mesas are cut far more densely.
- **Pits at the patch edge.** A short channel whose exit lies under a neighbour's blend (by the snow mountains especially) reads from above as a round pit with a cliff ring.
- **Shore plaid.** The rectilinear pattern near (700-760, 560-600) is in the biome blend `T`, not `canyon()`.
- **Rim sawtooth.** A rim shows a 4 m sawtooth, from `CU`, when seen up close.
