# Room content

**(in progress)** How the game's content (places, quests, wild creatures, guardians, the opening) is divided among the v5 rooms (`09-terrain-v5.md`). The room graph (`src/v4/graph.js`, planned with `ROOM5` options) stays the source of rooms, exits, locks, spheres and levels; this layer decides what each room holds.

## Content plan (`src/v5/content.js`)

`planContent(graph, { seed })` is pure, three-free and deterministic, and leaves the graph untouched. It returns `{ opening, rooms, guardians, locks, shortfalls }`; gate: `scripts/check-v5-content.mjs` (42 rooms primary, 20 and 90, seeds 1-4). Room count is a knob (target 42, 7 per biome): every count below is a share of it and nothing keys on a room id, size or height. `shortfalls` lists rules the graph could not meet. Topher's rulings are in `00-requirements.md` and win over this page.

- **Points of interest** (C11, proposal taken: 1-3 medium, at most 1 major, 2-3 major-plus-medium per room, minor uncapped; `POI_SIZE`). Major: town, settlement, Builder ruin. Medium: wreck, hut, hermit hut, homestead, cave, labyrinth, vault, corruption zone, injured trainer, shipwreck, dock; forts are reserved, none placed. Minor (4-6 per room): loot and nests. A room with a major point holds at least one medium too. `room.pois` carries all of them with `size`; `room.places` is the subset `places.js` sites (wreck, survivor, hut, town, settlement, ruin, vault, labyrinth, cave, hermitage).
- **Placement.** Two hermit huts per biome in two different inland rooms, never in a major room (C8: the opening hut is not a hermit hut); a biome with no inland room takes its least coastal ones and reports `hermit-inland`. Labyrinths never share a town's room. Homesteads: half of town rooms, plus a few alone in tier 1-2 wilds. Shipwrecks only on beaches (at least one when a beach exists), docks about one per coastal room, trainers 12% of rooms. The vault takes the highest non-corrupt snow room; the Rememberers' cave is the deepest cave's highest mouth, and the speaker hermit sits 2-4 hops from it. Graph towns, settlements per people, the desert caravan town and the jungle ruin stay where graph.js put them.
- **Opening.** The wreck room is `graph.start` (coastal forest beach) and holds the wreck, survivor, hut and one corruption zone. The first town is a bare neighbour over a two-way unlocked `path` edge, which holds no guardian. The pair is the starting ring: band 1-2, no blockers, never corrupt.
- **Corruption** (C10: the room plan sets the count). Zones are medium points of 1-3 glades, about 40% of a biome's rooms and at least one per biome. `CONTENT.corrupt.share` 0.07 of rooms (3 of 42) are wholly corrupted from the start: bare rooms, not the ring or beside it or each other, never a chokepoint on the way to the first town, spread over biomes. The guardian on a door into one is corrupted and +4.
- **Levels.** Tier floor plus 1.5 per hop from the tier's entry rooms, band = level +- 2; tier bands forest 1-12, swamp and canyon 13-24, jungle and desert 25-36, snow 37-48. Across an unguarded edge a room is held to 4 over its neighbour.
- **Guardians.** One on every unlocked door between two biomes (one-way drops included) and on every door into a wholly corrupted room; none on the wreck-to-town door. Level = the higher band top of its two rooms + 2, plus 1 per 6 levels of climb, capped at +4. 25 and up is `formidable`. `visible` marks a jump of 8 or more levels, seen from afar. Each adds a `kind: 'guardian'` lock. About 0.6 to 0.75 per room (23-41 at 42 rooms).
- **Hard rooms and apex.** Each biome has `hard.share` 0.15 of its rooms (at least 1) of very hard ground: no major point, never corrupt or a chokepoint. Each of the six apex families lairs in a hard room of its biome (`room.apex`).
- **Blockers.** Outside the ring, wild rooms get 1-2 path blockers or patrols, and nest, cave and chest guards, all over the band top.
- **Easy routes.** The gate floods guardians and keys: the cheapest path to each room has a strongest guardian at most 6 over the room's band top (rooms reachable only through a higher-tier biome excepted).

## Wild creatures (`src/v5/wild.js`)

`roomWild({ content, roomId, seed, day, hour, standable, bounds, safe, cover, doors }) -> { groups, guardians }`, pure and three-free. `standable(x, z)` is the room's floor height or null (`bakeFloor(decodedRoom)`), `bounds` the room's `[x0, z0, x1, z1]`, `safe` a list of `{ x, z, r }` discs no creature stands in, `cover(x, z)` tree cover 0..1, `doors` the room's bake exits.

- **Where and what:** spawn.js's cell rule at `WILD.cell` 32 m: one chance per cell at `SPAWN.odds` times the best habitat fit, family by fit weight, day or night regime. Not carried over: nests, road quiet, swimmers and bank ground.
- **Level and tier:** danger = band middle over `levelPerDanger` 60, plus `biomeTier` 0.02 per tier above 1, plus `corruptDanger` 0.2 in a wholly corrupt room; a `hard` room rolls from `hardDanger` 0.9 with every tier open, so formidable and apex members appear. Elsewhere `mixAt` drops tiers whose first wild level is over `tierSlack` (4) above the band's top. Levels are triangular about the band's middle, lifted to the tier's first wild level.
- **Apex lairs:** each family in `room.apex` adds one fixed tier-A group (level 80-100, `lair: true`) on the room's remotest standable ground (`lairStep` 16 m grid), the same every day.
- **Starting ring:** lone level-1 hatchlings (`START_RING`) outside the safe discs.
- **Guardians:** `guardianAt` builds one fixed creature of the guardian's tier and level from a surface family of its biome, `guardStep` 3 m inside its door; it carries `corrupt` and `visible`.
- **Known gap:** the swamp has no dry-ground hatchling family (Lanternmaw, Dirgetoad, Fevercloud, Murkeel need water), so swamp rooms roll nearly all common.

Gate: `scripts/check-v5-wild.mjs`, on `planContent` over the 90-room bake in `public/world-v5/` (not re-baked for 42 rooms).


## Quest places (`src/v5/places.js`)

`sitePlaces({graph, content, ground, seed})` gives every place of `planContent` a site in island metres on its room's walk graph. `ground(roomId)` returns `{id, biome, origin, n, top, own, nodes, edges, paths}` and optionally `trees`: `top` and `own` as the bake holds them, `nodes` and `edges` straight from `terraRoom`'s `lab`, `paths` the routed path lines `[{kind, w, pts}]` (patch pixels, `w` the sculpted width) built from `field.links` and `field.route`, which `lab.edges` does not carry, and `trees` any existing cover `[{x, z}]`. Pure and three-free. `scripts/check-v5-places.mjs` gates it (seed 1 sites all 47 place rooms, about 3 min, since terra is run live; seed 2 about 10 s).

- Floor: a pixel is walkable when it is the room's own land and its four neighbours are land within `MOVE.step`; reachable when connected to a walk node. Every siting reads only reachable floor.
- Opening: the beach pixel 1.2-2.6 m from the sea, under 4 m, with the most walkable floor within 25 m, with room for the survivor 6 m inland (`SURVIVOR_PACES`) and the hull 4 m along the shore. `spawn` is that pixel with `nx, nz` pointing inland; the host derives the survivor's spot from it, so `survivor` is spawn + 6 m inland, with a `log` along the shore. Throws if the room has no such beach.
- Hut: flattest reachable ground 10-30 m from the sea (`PLACES.hut.shore`) and within 58 m of the wreck, trying ground spreads 1, 1.6, 2.4 m over `LEVEL.r`; door toward the spawn; `floor` is the highest ring ground plus `PLAN.step`. `hutTrees` holds 4-8 `{x, z, y, kind, existing}` records 4.8-12 m from the hut, nearest-first, 3 m apart, off path corridors, with the doorway left open; `existing` marks trees taken from the room's own cover, `kind` a flora id from the biome table `TREES`.
- Town: `fitTown` (`src/v5/towns.js`) fits it to the room's graph, anchored on the roomiest floor near the owned area's centroid. 6-15 buildings (about one per 120 m2 of seatable floor): inn, alchemist, enchanter and creature handler (with a pen yard), the rest homes, from v2 dwelling plans shrunk to fit. Each stands on near-level walkable floor beside a path, back to a cliff where one is near, its door facing the path, off every path corridor (`corridors(G)`: half width less `TOWNS.trim`, floor `TOWNS.core`, plus `TOWNS.corridor`), clear of other buildings' footprints and door lanes, of the sea and of drops. The record carries `buildings [{kind, x, y, z, yaw, w, d}]`, `plaza` (the glade nearest the cluster), `signposts` at exits and forks, and `missing` (trades that found no seat). There is no 90 m clearing.
- Settlement, ruin: the glade (not a lair) nearest the owned area's centroid among those with `r` at least 0.85 of the room's largest. Peoples' settlements are not fitted to the graph yet. Places in a room avoid glades adjacent on the walk graph to one already taken, so a blank glade lies between them; an adjacent one is used only when none else is left (the gate counts these). The rest take glades by rule: vault the highest, labyrinth a dead end far from the centre, hermitage a remote dead end with its `foot` 6 m toward the door, cave mouth the nearest wall to a glade (`nx, nz` out of the hill).
- Guardian: `content.guardians[i]` plus `x, y, z, yaw` 3 m from the exit node of its edge toward the door, and `door {x, z, y}`.
- `safe[roomId]` lists `{id, kind, x, z, r}` discs for the wild spawner: opening 60 m, hut `HUT.r + 20`, town its `disc` (cluster centroid, farthest footprint corner plus 14 m), settlement `SETTLEMENTS[people].r`, hermitage and vault their `r`.

Records match the world plan's, so `PocketHost`, `hutLayout`, `layoutOpeningWreck`, `TalkWorld` and `validateFacts` take them unchanged (the gate runs each). Differences:

- A town record is `{id: 'town<k>', x, y, z, biome, first, caravan, glade, room, disc, buildings, plaza, signposts, missing}`, first town first; `x, y, z` sit at the plaza glade and `disc` is the safe disc. It has no name, radius or minds until the host's town layers run on it.
- Content has no quest-line snow hermit (`siteHermit`, id `hermit`). A hermitage with `speaks: 'rememberers'` is the nearest kind; whether it replaces `hermit` is for Topher.
- Content plans one wreck and no other. v3's coast wrecks (`siteWrecks`) and the host's `sites` have no source and are `[]`; the opening hull is not a `wreck:` site there either.
- A labyrinth record is `{id, x, y, z, reach}` without the trail plan; a cave mouth has no cave system, and a hermitage `foot` is a point without a trail. `lab.cave` and the trails are not read yet.
- The bake holds none of the graph: `public/world-v5/index.json` has exits only. The client needs `bake-v5-island.mjs` to write `lab.nodes`, `lab.edges` and the routed `paths` per room, or `sitePlaces` to run at bake time and write its result.

## Into the client

`src/v2/main.js` (9.5k lines) is the playable game, on the v3 heightfield island. v5 is a bake and a viewer (`v5-island.html`, `src/v5/island-main.js`). Everything the game reads of the world comes through a few seams.

- Ground: `height` (V2Height, `heightAt`) built at main.js:5436-5501 from the heightmap and `islandBake` (main.js:5313-5320, `openBaked` of `world-v3/`); `WalkSurface` (main.js:5810, `src/v2/walk.js`, `heightAt` line 551, `slopeAt`, `obstacleAt`, `setWater` line 107) wraps it plus rocks and trees. v5 offers `top`/`own` per room (viewer `groundAt`, island-main.js) and nothing for rocks or trees as solids.
- Teleport: `aimTeleport` (main.js:8339) lands where `walk.slopeAt <= TELEPORT_MAX_SLOPE`, `walk.obstacleAt` is clear and `player.pathClear` holds (main.js ~8452). It reads only `walk`, so it works on any floor the walk reads; v5's sheer coast and 1.8 m ledges need a decision on what the arc may land on.
- World plan: `planWorld`/`unpackWorldPlan` (main.js:5389, 5409; `src/v2/layers/world-plan.js`) gives `townPlan, roadPlan, mouths, trailPlan, labyrinthPlan, spawn, shorePlan, wrecks, settlements, hermitages`. `places.js` replaces `spawn, wrecks, settlements, hermitages, mouths` and the town sites; the hermit, hut and vault are sited in main.js:5423-5440 on `height` and replaced by `places.js`.
- Towns and roads: `layoutTowns` (towns.js:838) fed by `roadPlan` (main.js:5393-5416, `RoadRoutes`, `Signposts` 5665, `Bridges` 5667); `Townsfolk` (5819), `Journeys` (5818), `Conversations` (6345) and `TalkWorld` need town `name`, `radius`, `buildings`.
- Wrecks and settlements: `Wrecks.create` (5652, `room.wrecks`), `Settlements` (5656, `room.settlements`), the host's `hut`, `vault`, `opening` (6354-6384). All take records with `x, y, z` and a surface function.
- Caves: `siteCaves` (4962), `caveSites` (4925, 5419), `CaveRoom` (4979). Mouths are `{x, z, nx, nz}`; the cave interior is its own space (`CAVE_OY`) and does not read the surface.
- Water and scatter: `WaterSurfaces` (5501) is built on `height` and `layers` rivers and lakes; `Trees` (5689), `Rocks` (5555), `Grass` (4128) scatter on `height` with `waterSurfaces`. v5 has `src/v5/scatter.js` trees and bushes baked per room.
- Wild: `WildWorld` (6198) reads `islandBake.coast`, `height`, `habitat.waterLevel`; creatures go out by `wildNetLayer` (6234, `src/v2/wild-net.js`). `src/v5/wild.js` replaces the spawn site.

Option (a), v5 ground into the v2 client behind a flag: add a `V5Height` with `heightAt` over the baked `top` (stitching rooms by `own`), a `V5Water` (sea at 0, no rivers yet), and feed `places.js` records where the world plan's go. Rocks, trees and grass need v5's baked flora and no v3 layers; `layers.*` consumers (paths, snow, lakes, clefts, corruption) need stubs or v5 equivalents. About 2-3 weeks: the height and walk seam is small, the layer stubs and scatter are the bulk.

Option (b), grow the v5 viewer into the client: import the v2 systems into `island-main.js`. The game's 9.5k lines of boot order assume the v3 world everywhere (`islandBake`, `layers`, `corruption`, `heightmap`), so this is a rewrite of main.js's boot with the same systems; 4-6 weeks and breaks the working game for the duration.

Recommend (a). It keeps the game playable behind the flag and puts the new ground through the existing systems early, which finds what v5 lacks. Needed first:
- Walk spans: which floor and ledge steps the player and teleport accept (`MOVE` is the sculpt rule, not the player's; v5 ledges are 1.8 m).
- Teleport rules on the sheer coast and between rooms (`own` 1 against 2 and the door seams).
- A town layout on a v5 glade, which needs the terra glade at 45+ m radius flat; then `layoutTowns` runs per room with roads reduced to the walk edges.
- `lab.nodes` and `lab.edges` in the bake, and `places.js` output baked beside them.
