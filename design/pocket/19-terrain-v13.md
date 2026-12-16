# 19 -- The v13 terrain

v13 is v11d's room carver on v12's land, built to Topher's v12 review (`00-requirements.md` "v12 reviewed", settling C77 and C78). Code: `src/v13/`. The v11d carver on the same land is frozen as `v13a.html` (`src/v13a/`), the baseline every change here is judged against.

## What v13 keeps, reverses and rethinks

- **Kept from v12:** layers 1 to 3 (macro, coast, sectors and biomes), the swamp swap and its adjacency, snow peaks with valley fill and v12's snow shader, layer 5's islands, the works' look, the viewer's layers and paths overlay, and the gates.
- **Reversed:** the economy carver is gone. Canyons are v11d's tablelands again (`16-terrain-v11.md`, Canyon), with varied lip brushes in place of v12's drainage cut (`18-canyon-v12.md` stays as the record of it).
- **Rethought (layer 4):** rooms, not corridors. Every walkable surface joins one grid. Rooms are walled by ledges impassable at least one way, opened at doors, and works stand only where nothing else will do.

## Rooms and doors

Rooms are v11d's grown rooms (`11-terrain-v7.md`, `14-terrain-v9.md`). Borders whose step already pinches out are gates, and rooms they join are one open floor. Between those floors, doors are a spanning tree over the cheapest borders the solver can level (`plan.js`, the levelled graph). Past the tree, a door opens a loop only under these limits:

- **Loops (`LOOPS`, `LOOPGAP`, `HOPS`):** at most 4 per sector, each 320 m from any other, and only where the tree has no path of 9 rooms or fewer between its two sides, so every loop is a real circuit. Seed 1 opens 37.
- **Swamp channels (`WADE`):** a crossing of a channel is wading or planks, not open ground. These stand 100 m apart, each closing a circuit of more than 5 rooms, with no budget. Seed 1 opens 26.

Rivers open no loops.

## The floor brush

A carved floor is its room's plane, plus its biome's `DETAIL`, plus `BRUSH` of the land's own bumps. The bumps are the macro jitter octaves the carved layers drop: from the tile's grain up to `FIT`, with the same seeds and rotations (`world.jitter`). A floor therefore rolls as the land did, not as a tilted slab. The brush is part of `DETAIL`, so every room at a point carries the same bump and border steps are untouched. Shares by biome: forest 0.3, canyon 0.18, jungle 0.33, desert 0.24, swamp 0 (it holds water), snow 0.27. Shares of 0.5, 0.3, 0.55, 0.4, 0 and 0.45 rolled the floors harder but tipped them into the slope band: band faces 0.80% of the land against 0.65%, ways over 20 degrees 0.57% against 0.44%.

## Ledges

`field.js` builds every ledge between rooms (`11-terrain-v7.md` for the prisms):

- **Lean** runs from an overhang (`HANG`) to 46 degrees (`LEAN` 0.95), with a per-biome mean and spread (`STYLE.lean`). Relief may stand out from the rim no further than the face's own lean (or `CONE`, where that is steeper), so no relief lays a face into the slope band. Faces travel up to `OMAX` 6.5 m from their plan line.
- **Ruggedness and kind** vary per stretch of wall. `rug`, 0.35 to 1.8, scales the flutes, bulges, strata, blocks and crags over about 150 m. `kind` mixes blocky (0) with cragged (1) over about 115 m. No two stretches of one biome wear their rock alike.
- **Crags** (`CRAG`) are ridged 3D noise at 9, 4.2 and 1.9 m. Ridges are sharp where they stand out and rounded where cut in. They are strongest on battered faces, which plain relief leaves smooth.
- **Bites** notch the rims in plan in forest, canyon, jungle, desert and snow, so a ledge's edge is not its room's border.
- **Set-back** (`back`): a batter leans about a point `BACK` of the way up, so it mostly cuts its own rim back, by its lean times its height over the lowest room within about `OMAX` + 3.5 m, plus its bite. It fades out within `OMAX` + 2 m of a room level with it (within `LEVEL`, 1 m). Without that, a lower room behind two level ones cut both rims back along their shared border and opened a slot down between them. That slot shut 701 open borders (v13a's lean is small enough to leave 405); with the fade, 411 remain.

Face slopes on seed 1, from `node tmp/v13/faces.mjs <ver> 60` (zero crossings along 1 m columns in 60 windows of 64 m; shallow faces are over-counted against steep ones, so compare versions, not absolutes):

| biome | build | 45-60 | 60-75 | 75-85 | 85-95 | overhang |
|---|---|---|---|---|---|---|
| forest | v13a | 15 | 8 | 3 | 2 | 10 |
| forest | v13 | 20 | 10 | 3 | 2 | 7 |
| canyon | v13a | 18 | 13 | 5 | 4 | 30 |
| canyon | v13 | 28 | 17 | 5 | 2 | 16 |
| jungle | v13a | 18 | 14 | 6 | 4 | 21 |
| jungle | v13 | 22 | 19 | 7 | 4 | 13 |
| snow | v13a | 28 | 20 | 8 | 3 | 13 |
| snow | v13 | 29 | 24 | 9 | 2 | 8 |

Values are % of crossings steeper than 25 degrees. The 25 to 45 band is unchanged between the two builds: it holds the land itself (hills, dunes, rubble flares), and the walk gate judges walked ground apart.

## Canyon lips

`canyon()` in `world.js` breaks its walls, lips and feet into blocks as v11d did. Varying the brush along a rim means none reads as a sliced cake:

- **Degree** wanders over about 190 m, from none (an intact rim) to all.
- **Crumble** (`crumb`, about 150 m) decides big blocks against fine crumble, and how many lip blocks have dropped.
- **Clefts** (`CLEFT`, 46 and 19 m) are ridged notches up to 11 m deep, cut back into the rims along about half the canyon (`rimCut`). Where a noise line runs between two tablelands of near one height, a cleft becomes a winding slot across level ground (cam=666,107,257,652,84.9,242.5). Such a slot can shut a door, but taking `rimCut` out frees only 3 of the shut borders.
- **Jag** (`JAG`, 23 and 9 m) crinkles every wall, by 0.4 to 2 times its amplitude as a 130 m field decides.

## Works by need

Works keep v11d's worth rule (`14-terrain-v9.md`, Links) and add the following checks:

- **Ladders:** a ladder needs open floor of its lower room 3.5 m out, within 0.8 m of its foot's height. Faces stand plumb within 2 to 7 m of it, so no battered face swallows the foot.
- **Spans:** a span needs air under it at mid-span of 4 m on gaps to 10 m, rising to 8 m on gaps of 19 m or more, and proportionally less toward its ends.

The walk gate counts, on seed 1, 65 ladders, 80 bridges (3 log, 31 plank, 46 rope), 8 arches and 70 tunnels. v13a has 51, 135 (5, 40, 90), 19 and 58.

## Gates

`scripts/check-v13-walk.mjs 1` on seed 1 (about 27 minutes), v13 against v13a:

| measure | v13a | v13 |
|---|---|---|
| standable ground | 444.0 ha | 429.6 ha |
| joined both ways (main) | 93.92% | 93.76% |
| trap | 5 places, 243 m² | 6 places, 124 m² |
| faces in the slope band | 0.49% (218 over 12 m²) | 0.65% (281 over 12 m²) |
| open borders with no clear way across | 405 | 411 |
| rooms the clear graph does not reach | 890 | 1129 |
| home rooms with no clear ground | 121 | 135 |
| ways over 20 / 25 degrees | 0.32% / 0.06% | 0.44% / 0.06% |

v13 has more unreached rooms behind about the same number of shut borders because its doors are a spanning tree with few loops: one shut door cuts off every room past it, where v13a's random extra links gave most rooms a second way in. The band faces come from the battered ledges and the brushed floors. On a build with the heavier brush and no set-back fade (0.86%), v13a's lean (`STYLE.lean`, `LEAN` 0.62) took them to 0.78%, and no brush at all to 0.70%.

To try a change without touching `src/v13`, `bash tmp/v13/variant.sh <name>` copies the source and gate into `tmp/v13/var-<name>/`. `bash tmp/v13/gate-sum.sh <logs>` puts the headlines of several logs side by side, and `node tmp/v13/shut-probe.mjs <out.json>` lists every shut border with its plan pair.
