# Terrain v15: slabs placed, then refined

v15 keeps v14's layers 1 to 3 (macro, land, coast) and reverses v14's deform brush (C82, `00-requirements.md` line 170). Layer 4 places slabs, tunnels, bridges and ladders, and so decides where you can walk. Layer 5 only refines the look, moving the edge of walkable ground by 0.1 to 0.4 m at most. Code: `src/v15/` (`plan.js` is layer 4, `field.js` draws both layers), `scripts/v15-bake.mjs`, `v15.html`.

## Layer 4: slabs (`plan.js`)

The planner is v13's, cut from the coast layer's land.

- **Rooms.** Cells come from a jittered lattice `PITCH` = 9 m apart. A cell is rock where its neighbours stand more than `ROCK` = 0.9 rise over run off it, and its own land, on the gentler side along each axis, falls that steeply too. So a mesa's lip and a cliff's foot stay walked. Walked ground of at most `SPIRE` = 3 cells inside rock is rock too, unless it is flat all over or stands `TOP` = 4 m over most of the rock round it. A mesa's or a karst's top therefore stays walked however small it is. Rooms grow from seed cells to the earlier path-carving sizes, so no node stands on a 2 m dome.
- **Trails.** Where rock parts two groups of rooms, a path is searched across it at `TRAIL.grade` = 0.3, at most `over` = 1.5 m over the land and `under` = 14 m cut into it. Its cells become ledge rooms. A trail is cut to a group of `group` = 3 rooms, or to one room of `MINLAND` or more.
- **The link pass.** Ladders, tunnels and spans are priced (`COST`). The cheapest that join two lands are built first. A land of `MINLAND` = 100 m² or more is joined by any link up to `WORTH` = 55 (a 12 m ladder or a 49 m rope); a land of `ISLE` = 1 ha or more is joined whatever it costs.
- **Spans.** A span looks out from a ledge's rim, straight and 23 degrees to either hand, up to 72 m, for a room within 2 + 0.07 x its length of the rim's height. It sees past up to 12 m of rock at about the rim's height, since a far mesa's lip cells are rock.
- **Tall, chain and onward.** Next, a land of `MINLAND` or more takes the shortest ladder that joins it, up to `LAST` = 24 m. Any such land still cut off is joined by the cheapest chain of links to the start, through whatever small lands that chain crosses. Last, a land one link alone reaches takes a further link of up to `ONWARD` = 70 to a third land, so it is no dead end (C81).
- **Ladders.** A ladder's foot needs open floor 3.5 m out, and any third room at least 1.6 m off.

A node stands under a metre over walkable slab ground, never over a prism's face or a drop. "A slab never stands more than a few metres over the land beneath it, except along its faces" means this: a room's plane keeps to its land, and only its border, where it meets a lower room, stands as a face.

## Canyon (layer 2)

The tablelands and cliffs are v14's (`20-terrain-v14.md` "Canyon"). The buttes change in three ways:

- **Strata.** A butte's top snaps to caprock strata `STRATA` = 10 m apart. Its level is drawn from a slow field (350 m) 26 to 62 m over the guide, and one butte in four stands a stratum off it. Neighbours therefore mostly share a level and can be spanned.
- **Tiers.** A tier grows only on a butte of radius 18 m or more. It is at least 10 m in radius and one stratum up, so no tier is a spire.
- **Lobes.** A lobe is one or two strata down.

Snow chasms are cut in layer 2 (`world.js` `chasm`), with open ends.

## Layer 5: refine (`field.js`)

On the joined layer a room's footprint is pushed in and out with depth below its floor: lean, strata, flutes, bulges, blocks and crags. The limits keep walkable ground where layer 4 put it. A rim stands back at most `RIMBACK` = 0.4 m. A face stands out at most `FOOTOUT` = 0.4 m into the floor at its foot below `HEAD` = 2.2 m over it, the foot being the highest floor under that height near the face. Rounding where a face meets the floor is `RIM` = 0.12 to 0.35 m above and `FOOT` = 0.2 to 0.5 m below. The joined layer applies the repair the slabs bake keeps in `public/world-v15/slabs/index.json` and joins its links afresh. It fails with "layer 5 moved the graph" if nodes, ways, shut borders or unreached cells differ from the slabs layer's by more than max(2, 1%). Unreached ground is counted in cells, since one-cell crumbs come and go with any 0.4 m change.

## Seed 1

The plan has 6885 rooms, 95 ladders (tallest 11.7 m, so no land needed a LAST ladder), 65 tunnels and 148 spans (63 rope, 41 bar, 25 plank, 12 arch, 7 log). The repair drops each ladder and swamp deck that the built ground walks round, which leaves 82 ladders, 91 bridges and 12 arches in the bake. 49 lands of 100 m² or more are cut off (`tmp/v15/isles.mjs`). 15 of them are offshore islets, which C81 does not count. 34 are inland, against a quota of about 10.

The clear graph, slabs bake (`tmp/v15/bake-slabs.log`) then joined (`tmp/v15/bake-joined.log`):

| | slabs | joined |
|---|---|---|
| Room centres | 6165 | 6176 |
| Unreached rooms (cells) | 264 (1126) | 276 (1132) |
| Open borders with no clear way | 170 | 175 |
| Built things with no clear ground on from an end | 14 | 16 |
| Nodes under 3 m from the edge of clear ground | 73 | 162 |
| Ways over 20 / 25 degrees | 0.19% / 0.01% of 267 km | 0.37% / 0.06% of 263 km |

The walk gate on joined (`tmp/v15/gate-joined.log`) finds 92.5% of standable ground main and lists 39 faults:
- 7 tunnels with no standable ground at a mouth, all on slabs too.
- 16 stranded built things, 14 of them on slabs too.
- 440 faces over 12 m² between 25 and 45 degrees.
- 13 sector lines where a biome lies in pieces or holds under 10%.
- 126 rooms reached only over ground under 2 m wide.

The joined bake fails on shut borders alone: layer 5 closes 29 and opens 24. Each one it closes is a corridor near the 2 m clear width, and a face foot standing 0.4 m out on either side narrows it below that.

Mesa and karst tops, counted by `tmp/v15/tops.mjs` (the highest land within 30 m, standing 15 m over ground 45 m off):

| Biome | Reached | Cut off | Rock |
|---|---|---|---|
| Canyon | 51 | 25 | 10 |
| Jungle | 91 | 2 | 4 |

## Open

- **Tall mesas.** A butte 30 to 60 m tall has a sheer wall that no trail climbs and no ladder reaches. Its top is joined only by a span from a neighbour at its stratum, and most of the 34 inland lands left cut off are such tops. Ledges wound round a butte a stratum apart were tried. They read as stacked cakes, the stairstep look of the v14 review, and they still left 18 tops cut off, so they were taken out.
- **Face feet on narrow ways.** A 0.4 m `FOOTOUT` is inside the allowed contour change, yet it shuts 5 more borders net than slabs had and doubles the tight nodes. Options: accept it and widen the check's shut tolerance; let faces only stand back, never out, where the floor at their foot is a way under about 3 m wide; or lower `FOOTOUT`.
- **Trail cells on cliffs.** A trail cell's plane follows its path, and on a cliff its site can stand 20 m or more below it. That cell then makes a slab far over its land.
