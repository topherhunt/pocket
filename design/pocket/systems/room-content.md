# Room content

**(in progress)** How the game's content (places, quests, wild creatures, guardians, the opening) is divided among the v5 rooms (`09-terrain-v5.md`). The room graph (`src/v4/graph.js`, planned with `ROOM5` options) stays the source of rooms, exits, locks, spheres and levels; this layer decides what each room holds.

## Content plan (`src/v5/content.js`)

`planContent(graph, { seed })` is pure, three-free and deterministic, and leaves the graph untouched (terrain reads no `room.place`, `edge.lock` or level, so graph.js is unchanged). It returns `{ opening, rooms, guardians, locks }`; gate: `scripts/check-v5-content.mjs` (seeds 1-4, 90 rooms).

- **Opening.** The wreck room is `graph.start` (a coastal forest room; its `shore` is forced to `beach`). The first town is a neighbour over a `path` edge that is two-way and unlocked, preferring a coastal forest room with few place-bearing neighbours (`planOpening`). It takes `first: true`; graph.js's own first town stays as an ordinary town. The pair is the starting ring: bands 1-2, no guardian on a door touching either.
- **Levels.** A room's level is its tier's floor plus 1.5 per hop from the tier's entry rooms (forest from the wreck), band = level +- 2 (`rawLevels`, `CONTENT`). Tier bands follow danger.md: forest 1-12, swamp and canyon 13-24, jungle and desert 25-36, snow 37-48. Across an open edge (no lock, no guardian) a room is held to at most 4 over its neighbour (`relaxLevels`), so only doors that carry a guardian or lock can step up sharply.
- **Guardians.** Every unlocked two-way door that climbs into a higher biome tier by 5+ raw levels gets one (`planGuards`): about 17-25 per seed, because forest touches every tier directly and no cut of 4 or fewer doors closes off a tier. `guardLevels` plays the island in order and sets each guardian to the level its far side starts at, never under its room's top + 2 and never over the best wild level on ground reached without passing it + 3. 25 and up is `formidable`, else `seasoned`. They stand in the lower room at the door; the gate re-floods the island per guardian to check solvability.
- **Places.** Graph places stay where graph.js put them: towns (human), labyrinths, one settlement per people (leafkin forest, windsworn canyon, mirefolk swamp, bonewardens snow; `placeGraphPlaces` places any the graph missed). Desert `caravan` is a human `town` with `caravan: true`; jungle `ruin` is a `ruin` place (Builder ruins, `builders: true`). The vault moves to the highest-level snow room; the room graph.js had picked becomes a `hermitage` so keys given by "any" place stay valid. Every cave mouth is a `cave` place; the cave with the highest mouth has `rememberers: true` on that mouth, and the nearest free room 2-4 hops away holds the hermit who `speaks: 'rememberers'`. Further hermitages spread over free rooms, one per 15 rooms in all.
- **Locks.** `graph.locks` unchanged, plus one `kind: 'guardian'` lock per guardian (`guardian` is its id, `key: null`).

## Wild creatures (`src/v5/wild.js`)

`roomWild({ content, roomId, seed, day, hour, standable, bounds, safe, cover, doors }) -> { groups, guardians }`, pure and three-free. `standable(x, z)` is the room's floor height or null (`bakeFloor(decodedRoom)` builds it from the bake's own mask and top heightfield: dry, over sea level, slope under 0.75 across 2 m), `bounds` the room's `[x0, z0, x1, z1]`, `safe` a list of `{ x, z, r }` discs no creature stands in (a `safe` room with none is wholly safe), `cover(x, z)` tree cover 0..1 (default the biome's mean overgrowth), `doors` the room's bake exits.

- **Where and what:** spawn.js's cell rule at `WILD.cell` 32 m (the island's rooms are 1/3 scale): one chance per cell at `SPAWN.odds` times the best habitat fit (`fitOf` over `open`, `edge`, `wood`, `steep`, `high`, `far`), family by fit weight, day or night regime tag, group size and the lead and members as in `groupAt`. Not carried over: nests, road quiet, swimmers and bank ground (the bake has no fresh water).
- **Level and tier:** a room's danger is its band middle over `WILD.levelPerDanger` (60) plus `biomeTier` 0.02 per biome tier above 1; `mixAt` gives the tier shares, minus tiers whose first wild level is over `tierSlack` (4) above the band's top, renormalised. Each member's level is triangular about the band's middle, lifted to its tier's first wild level; a night group's levels run `nightLevel` higher up to the band's top (or the tier's first wild level). So the band bounds the levels, and higher rooms hold more common and seasoned members.
- **Starting ring:** the content's wreck and town rooms hold lone level-1 hatchlings (`START_RING`), outside the safe discs.
- **Guardians:** `guardianAt(guardian, { x, z, y, inside }, { seed })` is one fixed creature of the guardian's tier name and level, from a surface family of its biome that has a form of that tier (picked by hash of seed and guardian id, so no day or hour enters), standing `guardStep` 3 m inside its door and facing `inside`. `roomWild` returns those whose `room` it is, at the `doors` entry leading to `beyond`.
- **Known gap:** the swamp has no dry-ground hatchling family (Lanternmaw, Dirgetoad, Fevercloud, Murkeel need water), so swamp rooms roll nearly all common.

Gate: `scripts/check-v5-wild.mjs`, on the bake and `planContent`.

## Quest places (`src/v5/places.js`)

`sitePlaces({graph, content, ground, seed})` gives every place of `planContent` a site in island metres on its room's walk graph. `ground(roomId)` returns `{id, biome, origin, n, top, own, nodes, edges}`: `top` and `own` as the bake holds them, `nodes` and `edges` straight from `terraRoom`'s `lab`. Pure and three-free. `scripts/check-v5-places.mjs` gates it (seed 1 sites all 47 place rooms, about 2.5 min, since terra is run live).

- Floor: a pixel is walkable when it is the room's own land and its four neighbours are land within `MOVE.step`; reachable when connected to a walk node. Every siting reads only reachable floor.
- Opening: the beach pixel 1.2-2.6 m from the sea, under 4 m, with the most walkable floor within 25 m, with room for the survivor 6 m inland (`SURVIVOR_PACES`) and the hull 4 m along the shore. `spawn` is that pixel with `nx, nz` pointing inland; the host derives the survivor's spot from it, so `survivor` is spawn + 6 m inland, with a `log` along the shore. Throws if the room has no such beach.
- Hut: flattest reachable ground 10-20 m from the sea and within 58 m of the wreck (no tree test yet: `ground` carries no trees, so "nestled in trees" is open), trying ground spreads 1, 1.6, 2.4 m over `LEVEL.r`; door toward the spawn; `floor` is the highest ring ground plus `PLAN.step`.
- Town, settlement, ruin: the glade (not a lair) nearest the owned area's centroid among those with `r` at least 0.85 of the room's largest. Places in a room avoid glades adjacent on the walk graph to one already taken, so a blank glade lies between them; an adjacent one is used only when none else is left (the gate counts these). The rest take glades by rule: vault the highest, labyrinth a dead end far from the centre, hermitage a remote dead end with its `foot` 6 m toward the door, cave mouth the nearest wall to a glade (`nx, nz` out of the hill).
- Guardian: `content.guardians[i]` plus `x, y, z, yaw` 3 m from the exit node of its edge toward the door, and `door {x, z, y}`.
- `safe[roomId]` lists `{id, kind, x, z, r}` discs for the wild spawner: opening 60 m, hut `HUT.r + 20`, town 90, settlement `SETTLEMENTS[people].r`, hermitage and vault their `r`.

Records match the world plan's, so `PocketHost`, `hutLayout`, `layoutOpeningWreck`, `TalkWorld` and `validateFacts` take them unchanged (the gate runs each). Differences:

- A town record is a `planTowns` site `{id: 'town<k>', x, y, z, biome, first, caravan, glade, room}`, first town first. It has no layout, name, radius or minds until `layoutTowns` runs on it (the gate does this on the v5 floor).
- The v5 glade is 6-8.5 m in radius; `layoutTowns` on flat ground needs 43-85 m. Town and settlement discs overrun their glade until terra grows the place glades.
- Content has no quest-line snow hermit (`siteHermit`, id `hermit`). A hermitage with `speaks: 'rememberers'` is the nearest kind; whether it replaces `hermit` is for Topher.
- Content plans one wreck and no other. v3's coast wrecks (`siteWrecks`) and the host's `sites` have no source and are `[]`; the opening hull is not a `wreck:` site there either.
- A labyrinth record is `{id, x, y, z, reach}` without the trail plan; a cave mouth has no cave system, and a hermitage `foot` is a point without a trail. `lab.cave` and the trails are not read yet.
- The graph nodes are not in the bake (`public/world-v5/index.json` holds exits only). The client needs `bake-v5-island.mjs` to write `lab.nodes` and `lab.edges` per room, or `sitePlaces` to run at bake time and write its result.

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
