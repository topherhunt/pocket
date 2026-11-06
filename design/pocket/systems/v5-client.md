# The v5 game client

Status: architecture adopted 2026-11-03 under Topher's mandate (`00-requirements.md` Building the game). Owner: the v5 coordinator session. This doc is the plan of record for turning the v5 terrain into one playable game, wreck to Vault, on Quest 2 and desktop. The proposals and the critic's refutation list it came from are session scratch, not kept.

## Principles

- **The bake is the world.** Everything geometric or judgemental is decided once in node and shipped as a package; the client decodes, draws, applies the movement rule, and computes seeded state (wild groups, minds, prices) from the package, the clock and the save. Nothing in the client keys on a room id, room count, size or height: those come from the manifest.
- **One rule, everywhere.** `src/v5/move.js` is the only movement rule. The bake's flood (`verify.js`), the gates, the Player, teleport and the AI player all call it, so the gate that proves the island walkable proves it under the rule the player walks by.
- **Game state is three-free.** `src/game/play/` runs identically in the browser and in node. That is what lets an AI player play the real game headless (Testing below).
- **Built for netplay from the start** (`00-requirements.md` Building the game: a must-have right after the game works). Two players share one world and see the same creatures doing the same things. So: every shared thing is a pure function of the package, the room clock and an ordered event log (wild groups from `roomWild` per room per game hour; fights already an event log, `systems/netplay.md`); nothing shared reads `Math.random`, frame time or Map order; `PocketGame` changes state only by applying events, local input being one source and the relay the other; positions and ids are content ids or world positions, never room-local or client-local. The twins gate runs two `PocketGame`s in node from M2 and diffs what they hold.
- **Reuse systems, not the v2 frame.** v2 runs 21-22 ms a frame; the target is 12.5 ms. The pure systems come across; v2's terrain, scatter and main.js do not.

## A. The world package

`public/world/<key>/`, gitignored, rebuilt by the bake, cached client-side in Cache Storage. `key = hash(format, seed, rooms, relief, source hash of src/v5 and the generator files it imports, macro hash)`.

| File | Contents |
|---|---|
| `manifest.json` | format, key, seed, rooms, relief, sea level, bounds, tile grid, per-file bytes and hash, per-tile triangles per LOD |
| `world.json` | room graph (biome, tier, level band, doors, locks); the island walk graph (every room's `lab.nodes`/`lab.edges` joined through doors, edge kinds path, bridge, drop, ladder, rope, hidden); `planContent`; sited places (spawn, wreck, survivor, hut and its trees, towns from `fitTown`, settlements, hermitages, mouths, labyrinths, vault, portals, guardians, safe discs); docks; wrecks; roads and signposts; corruption zones and wholly corrupted rooms |
| `tiles/t<i>_<j>.walk` | per 1 m column: stacked spans as `verify.spans` (`{top, ceil, slide}`, i16 cm), `kind` and flags (corrupt, road, door), a region byte (owning room, for content lookups only), an index into the tile's water table `{y, kind}`; the tile's hop list (ladder, rope, drop ends) |
| `tiles/t<i>_<j>.L<k>.mesh` | ownership-clipped terrain, collapsed per LOD with locked nested borders and a flange (`09-terrain-v5.md` §9 steps 7-9); quantized positions and normals, vertex colour, and per-vertex ground layers (A, B, weight of B; `FORMAT` 2; `07-terrain-material.md`) |
| `tiles/t<i>_<j>.flora` | `{species, form, x, y, z, scale, yaw}` and trunk discs |
| `tiles/t<i>_<j>.water` | swamp pool and channel sheets: flat quads at each wet column's water level, one tint; the table they draw lives in `.walk`, which the walk needs without them. Rivers have no water yet |
| `far.mesh` | the whole island at coarse error, always resident: the mountain range from afar |
| `cover.bin`, `corrupt.bin` | coarse rasters for `roomWild` cover and `corruptAt` |

**Tiles, not rooms, carry geometry and walk data.** Rooms run 201-565 m, so per-room streaming would make cost depend on the room count. A walk query is `(x, z)` to tile to column.

**Package format** (`src/world/format.js`, gated by `scripts/check-world-format.mjs`). The code is the byte-level spec; these are the choices it pins:

- Tiles are 64 m on a grid fixed at island (0, 0); column (X, Z) is the whole metre nearest (x, z), as `verify.spans` samples, and tile indices go negative. Files are `t<i>_<j>`.
- `.walk` heights are i16 cm about a per-tile middle height (an i32 in the header), so a tile reaches any altitude but spans at most ±327 m; a ceiling of open sky is the reserved 32767. Region and water index 255 mean none; flags are bits corrupt 1, road 2, door 4. A hop lives in the tile of its `a` end: a ladder goes both ways, a rope or a drop `a` to `b`.
- Depth over a span is `water.y - top`. A tile's table holds at most 254 `{y, kind}` entries: `sea` under sea level, and in swamp rooms `pool` or `channel` at `field.swamp.W` (kind from `K`). River water does not exist yet.
- `world.json` joins two rooms at a door joint: the bake floods dry ground under `hop()` from one exit node to the first column of the other room that steps both ways, and adds a `door` node on each of those two columns (FLAG.door within 2 m) with edges exit, door, door, exit; the two door nodes are within 2 m in height. `roads` are the minimum spanning tree of the towns over path, bridge and door edges (`pts` [x, y, z]; FLAG.road within 1 m). `corruption.zones` are discs over the 1-3 glades of each partial corruption poi, with the seed node and guard; FLAG.corrupt and `corrupt.bin` cover wholly corrupted rooms and zone discs. `places.portals` holds 3 portals per biome, `roomBounds` one entry per baked room: its box and `loops`, the true border as clockwise pixel-edge loops thinned to 1.5 m (flat `[x, y, z, ...]` in island metres), which the Debug overlay draws. `wrecks` past the opening's and `signposts` are present and empty; `places.vault` is null in a package without the summit.
- `.flora` numbers are float32; species and forms are string tables in the tile.

**Bake** (`scripts/bake/world.mjs --seed --rooms --relief`), staged and cached by input hash, data flowing one way:

1. **plan:** `planGraph`, `planContent`. The only stage that reads the v3/v4 macro.
2. **terra:** one process per room under the 4 GB RSS watchdog: `terraRoom`, `fillGrid`, `spans`, `meshField`, scatter. Keeps what today's bake discards (spans, kind, nodes, edges, links).
3. **site:** `sitePlaces` reading stage-2 ground, `fitTown`, portals and zones. Siting never deforms terrain. The bake then joins doors and lays roads as walk-graph shortest paths (world.mjs), and hands the flag cells to pack.
4. **dress:** flora keep-outs, hut trees, species mapped to the real generator banks.
5. **pack:** tiles, LOD collapse, encoding; manifest last. Quantized buffers first; meshopt encoding only if the size gate demands it (it would add a bake-only dependency).

Every completed bake prunes `tmp/world-cache` to the 3 most recently used folders of each stage (`scripts/bake/prune.mjs`; gate `check-bake-prune`), which caps it near 2 GB. Going back to older sources simply re-bakes.

The source today is 29.8M triangles over 90 rooms (up to 880k a room), 3.7x the §9 estimate, so the collapse ratio and package size are measured by gate, not assumed.

## B. The client

Plain three.js and WebXR; no A-Frame. `Hands.addHand` takes any `Object3D` and `Input` reads XR input sources directly, so A-Frame was only main.js's wiring. **Watch item** (Topher): on Aurora, rendering and head tracking were hard until A-Frame made them effortless. `check-game-browser` exercises both controller paths under the WebXR emulator, and the first headset session is an explicit M1 exit check; if session setup, reference spaces, controllers or panels cost more than a few hours of friction, revisit.

```
index.html                   -> src/game/main.js   composition root: construct and wire only (<=300 lines)
src/game/xr/session.js       renderer, session, local-floor, foveation, fbscale 1.0, desktop fallback
src/game/xr/controllers.js   controllers and grips -> Hands.addHand, Input
src/game/xr/pointer.js       panel raycast
src/game/loop.js             fixed phase order, per-phase timers into v2/perf-suite
src/game/xr/survey.js        desktop survey flight: Player fly mode over a flat floor, PocketGame told `survey`
src/game/debug/              overlay.js (borders, graph, nodes, places, guardians), panel.js (DOM Debug panel, New game), fade.js (boot fade from black)
src/world/format.js          three-free decoders and the package schema; throws on key or format mismatch
src/world/package.js         fetch, Cache Storage, worker decode
src/world/ground.js          SpanWalk: the CaveWalk-shaped ground provider over .walk tiles
src/world/ground-layers.js   the 11 ground layers, snapGround, pathOf (cheap/blend/rock), tile file names; shared by bake and client
src/game/world/stream.js     quadtree residency (64-512 m tiles, angular-size LOD, hysteresis), per-frame upload budget
src/game/world/{terrain,flora,water,props}.js   views
src/game/play/*              PocketGame and its seams; three-free
src/game/bot/*               the AI player (Testing)
src/v5/move.js               the movement rule
```

**Movement** (`move.js`, from `00-requirements.md` Movement and water). `hop(from, to, ctx)` returns `ok`, `hurt(n)` or `refuse:{climb|death|water|slide|head}`:

- climb up to `MOVE.body` 1.5 m; headroom at least `MOVE.head`;
- down to 2.5 m harmless, 2.5-3 m minor damage; 3-4 m is never generated, so anything over 3 m is refused unless `ctx.parasail`, which survives any height;
- landing in water takes the depth off the fall;
- standing water up to 1.0 m deep is walkable; deeper is refused unless `ctx.swim`. Swimming is unlocked in the swamp, about 50-75% of the way to the Vault, and once unlocked works in all water.

**Ground.** `SpanWalk` follows `CaveWalk` (`src/v2/caves/walk.js`), which already gives `Player` stacked floors (`heightAt(x,z,y)`, `solidAt`, `ceilingAt`, `fits`, `slopeAt`, `obstacleAt`, `waterAt`). `WalkSurface` is not used: it needs v2's sea-floor field and rocks. Flora trunks are obstacles; thickets hold no span.

**Foliage** (`src/game/world/{flora,foliage-art,undergrowth}.js`; gate `check-flora-budget`). Two tiers: one LOD0 `InstancedMesh` per species, then one far card per species in the one `SharedCards` pool (`card-pool.js`). The art is the real banks: flora bank plants, the tree bank's pine at 14 m, the ship fern; `dress.mjs` bakes per-biome `UNDERSTORY` species instead of the old thicket stand-in. An item's arc is `height * scale / distance`. `flora.js` considers baked items within 320 m inside a 70 degree view cone (14 m all round), nearest first: arc at least 0.06 takes LOD0 while 140k triangles and 3000 instances hold, otherwise a card (at most 1000, arc at least 0.012), otherwise nothing (`far.mesh` and the ground carry it). It reselects on a 6 m move or a 0.26 rad turn; cards are rewritten at that moment with no dissolve. `undergrowth.js` is generated, not baked: grass blade clumps within 22 m (`buildBladeClump`, wind, colour from the biome's `look.grass`) and ferns (LOD0 within 26 m, fern cards to 60 m, outside the 1000), placed from the hash of the world seed and a 1.3 m / 2.4 m cell so two clients agree, on resident floor columns that are not water, beach, corrupt, road, door, a safe disc or outside a room, thinned under canopy by `cover.bin`. Grass has no far card: the terrain's ground colour carries it past 22 m. Instances count: the flora plus grass plus ferns.

**Far cards** (`props/card-cache.js`, `debug/bake-cards.js`, `scripts/bake-cards.mjs`; gate `check-cards`). Every flora species (flora bank, pine, ship fern) and every roster form is photographed at boot into the one pool (`WildCreatures.bakeAll`), so no creature is a mesh for want of its card. A production build loads `/cards.bin` before anything else and throws if it is missing or lacks a species (`photograph` names it); dev bakes live. `deploy.sh` boots the built `dist` with `?bakecards`, which photographs the full set with no world and fails unless it equals flora.json plus the built species plus roster.json (`scripts/lib/card-species.mjs`) and covers every `dress.mjs` species. `cards.bin` is valid only for the build it was baked from.

**Player seams.** Constructor options `bounds` (replacing `WORLD_HALF`) and `rule`; `_walkable` calls `rule.hop` instead of its slope test. Teleport lands only where `pathClear` walks under `_walkable`, so it obeys the rule with no code of its own. `vitals` takes fall damage from `hurt(n)`; `FALL.safeM` goes. If `_unstick` or the contour slide fight hard refusals (the walk fuzz finds out), the fallback is a fresh `src/game/body.js`.

**Budget.** Ceilings 350k triangles, 45 draws, 12k instances (`budget.js`). Terrain at most 120k triangles and about 12-20 draws on one material (per-vertex ground layers, one data-driven shader; `07-terrain-material.md`; `check-ground-paths` reports the cheap-path share). Foliage: see Foliage below; no BatchedMesh. Target 80-90 fps at fbscale 1.0.

**Reuse.**

- As-is: `src/pocket/*`; `v2/talk`, `v2/fight`, `v2/shops`; `v2/render/{wild-creatures,baked-puppet,shared-cards}`, PropArena, interiors; clock, sky, stars, water material, lighting (wired once in `src/game/world/stage.js`: sun, hemisphere, fog, sky dome, stars, driven by the game clock; camera far plane 20000 for the dome and stars); `input.js`, `eye-level.js`, `hands.js`, `climb.js`; `net.js` and the relay.
- Behind a seam: `Player`, `vitals`, `WildWorld` (group source replaces `cellGroup`/`SPAWN.cell`), `PocketHost` (places from `world.json`), the `FightController` host, `corruption.js` (`boxBlur` moves to `src/sim/`).
- Deleted at cutover (M3), by reachability from `index.html`, the bake and the kept gates, proven by `check-game-imports`: `v2/main.js`, `quest-main*.js`, `questv3-main.js`, `xr-controls.js`, A-Frame, v2 terrain/height/edit/world-plan runtime, `v5/island-worker.js`, the v3 runtime fetches. First the constants v5 imports from v2 (`OPENING`, `HUT`, `PLAN`, `SETTLEMENTS`, `HERMIT`, `VAULT`, `regionPlan`, `toWorld`, `SEED`) move into `src/v5/` or `src/pocket/`. The generator's own v3/v4 imports stay as bake dependencies.

## C. Gameplay wiring

`PocketGame` (`src/game/play/game.js`) owns all game state, built from `{world, ground, rule, clock, save}`.

- **Quests and talk:** `PocketHost` gets its places from `world.json` (opening, hut, towns as a `TalkWorld`, settlements, mouths, hermits, vault, routes); `createMain` unchanged. The package gate asserts its preconditions: a human town with an enchanter, one with an elder, the opening.
- **Fights and taming:** `fight-host.js` implements the `FightController` host over `Player`, `vitals`, `Party` and clock.
- **Wild:** `wild-source.js` calls `roomWild` per resident room, cached per room per game hour, deterministic so netplay sends nothing. The town and hut door level cuts (`systems/danger.md` Doors) are applied here.
- **Guardians, locks and quest gates:** records from `world.json`; beaten guardians in the save; only ability locks act, and the baked people and item lock records are retired in favour of quest gates ([gates.md](../quests/gates.md)), planned at boot with their progress in the save; `progress.js` holds the unlocks (swim, parasail) that `move.js` reads. `locks.js` seals a disc across each of the eight story doors until its lock opens: an ability lock while the party holds its element, any other for good on her first arrival in its key room (the quest that should stand behind each is still to build). A shut door says what it wants in a notice; nothing draws the seal yet. `rite.js`: the pool lair's apex is out of the world until she learns the rite from the hermit of its room, who speaks only once she can swim (no moat keeps a walker from his hut yet).
- **Towns and settlements:** inn beds and settlement bedrolls (`rest.js`) heal, sleep and save; a blackout wakes you at your last bed. Every town has the same five counters plus its inn, and the first town its elder (`town.js townStations`). `shop.js` `Trade` runs the alchemist, trader and handler on the `v2/shops/economy.js` rules: each stall's stock is rolled per town per day at trust 0, buys and sells go through `shop-buy` and `shop-sell`, and `stall.js` is the panel (Buy, Sell, Brew). The brew stand is the alchemist's counter, free to use; no camp kettles yet. Each enchanter holds its own slots (`game.trade.sold`). Foraging: `forage {key}` picks a seeded spot within `PICK_REACH_M` (E, or select with no panel up), `forage-marks.js` draws the spots near her in one instanced draw, a spot regrows on the 3-day period, and no spot sits in town, on water or off a standable tile. At the enchanter the creatures panel (the `__care` toggle row) also offers `creature-retune`: best six, or a benched creature in for the lowest of the six, for the enchanter's fee.
- **Notices and quest fights:** `game.notices` (drained by `takeNotices`) carries unasked lines such as evolutions; `mount.js` shows them through `notices.js`. A quest scene's fight resolution begins a fight (`quest-fight.js`: the top non-apex form of the room's biome at her best level, standing at the scene); a win settles the quest, a flee or loss leaves it found.
- **Trainers** bar the roads and doors of each room, a fresh placing each roll ([trainers.md](trainers.md)); **settlements, trust, language** keyed by place content id. The seeded chase roll on fleeing (`systems/combat.md` Fleeing; `encounter.js` `chaseRoll`, `chases`) and instant news in `trust.js` are built. Refusing or fleeing a trainer is the public `flee` act. Not built: the honour incentives and their town tips (`00-requirements.md` Reputation, `systems/trust.md` Open questions). Feeding and talking to a walking creature (`care.js`, the C key in the panel) pay Respect from the start (`systems/respect.md`).
- **Corruption:** wholly corrupted rooms and zones from `world.json` plus `corrupt.bin`; clearing through `v2/zone-clearing.js`.
- **Boot:** `npm start` (and `npm run dev`) run `scripts/ensure-bake.mjs` before Vite; it asks `world.mjs --check 1` whether the stage-hash cache and `public/world/latest.json` are current (a few seconds) and otherwise bakes with progress printed (about 6 minutes cold). `devops/deploy.sh` runs the same script. The page opens black (`debug/fade.js`), holds until `world.idle()`, then fades in over 1.6 s beside the wreck with the first quest live.
- **Fly (desktop):** holding Space takes off, Shift descends, a second Space within 320 ms lands (`xr/desktop.js`); `xr/survey.js` swaps Player's ground for a flat floor (topmost span or the sea) so roofs, seals and open sea do not stop a survey, and the same `flySpeedAt` as v3 and Aurora applies (10 m/s at 2 m, 1000 m/s at 500 m). PocketGame gets `survey {on}`: wild creatures stream round her but none engage (`wild.update` `you.aloft`), no guardian challenges, no autosave, and her `player.y` stays on the ground under her. Walk tiles keep a ring of 4 round her while flying, which bounds how fast terrain can be outrun. Landing over a guardian's sealed ground is allowed: it is a survey tool. Landing needs a span under her; over the open sea she keeps flying.
- **Debug:** a DOM panel (Debug button or the backquote key; `debug/panel.js`) with an overlay switch, a layer toggle each for borders, graph, nodes, places and guardians (one draw each, `depthTest` off so it reads from the air), Fly and Land, an altitude and speed read-out, a +5 hours clock skip (through the relay in a room) and New game (clears the save, reloads). The overlay builds on first show and is not in the draw list while off.
- **Vault:** opening the door sets `progress.parasail`; it opens no portal.
- **Portals** (`src/game/play/portals.js`, `world/travelspace.js`, `world/travel-model.js`): 3 per biome in `world.json` as medium places, each carrying a rune of its biome's element (forest Flora, swamp Water, canyon Stone, snow Frost, desert Fire, jungle Wind). `portal-cast {id, creature, move}` (within 4 m, an unspent creature of hers that knows the move, its element the rune's) opens the portal for good into the saved `progress.portals` (SAVE_VERSION 8); it costs nothing. `portal-enter {id}` on an opened portal puts her in the travelspace, a 1/20 miniature of the island built from `far.mesh` (a 40 m lattice, about 6.5k triangles, two draws with the doorways) standing at (6000, 6000), far outside the island. There she walks at her own scale; the wild, trainers and locks do not step. Within 2 m of an opened doorway she may `portal-travel {to}`, which lands her 3 m beside that portal on standable ground; travel back to the entry portal is always on offer. `game.travel` is never saved: a save made in the travelspace puts her beside the portal she entered by. The model's sea is walkable at height 0. The browser offers one "<Creature> casts <Move>" entry per able creature at a shut portal, "Enter the portal" at an open one, and prefetches the tiles round each opened portal while she is in the travelspace.
- **Save** (`localStorage` `pocket.v5.save`): `{v, world, pos, bed, clock, vitals, unlocks, guardians, locks, pocket, party, purse, trade}` (`save.js` FIELDS; `trade` holds known recipes, stall stock, enchanter sales and picked spots). A save of another version throws on load: no migration during development. Every id is a content id. A changed world key archives the old save under `pocket.v5.save.<oldkey>` and starts fresh with a one-line notice (`save.js openSave`): content ids are not stable across rebakes yet. v2 saves are not migrated.

## Testing

The game is proven by an AI player and a layered suite (`00-requirements.md` Building the game). One gate runner, `npm run check-game`, runs every layer below; each milestone adds to it.

1. **World gates, over the package** (node, through `format.js`). `check-world-package`: hashes, budgets, byte-identical rebakes; the island-joined span flood under `move.js` equals the walk graph's closure; door seams agree; nothing walked under the sea; spawn to first town with no lock, water or death edge; every place, guardian, building and signpost on a reachable span in its own region; `PocketHost` preconditions; guardians solvable in order. `check-world-view`: at every walk node and 8 headings, terrain under 120k triangles and its draw share. `check-world-matrix`: stages 1-3 over seeds 1-4 x rooms {20, 42, 90} x relief {1, 2}, then the walk, content and balance gates: the reroll ruling as a gate. Ledger rules are asserted directly: two hermits per biome inland (the opening hut excepted), a guardian on every biome door, every apex species spawns, about 30% of rooms wholly corrupted and none on the route to the first town, hut 10-30 m from shore.
2. **System tables** (node, fast): `check-move` lists the ledger's cases (2.4 m harmless, 2.8 m minor, 4.2 m refused and fine with parasail, 5 m into 2 m of water counts as 3 m, 1.2 m water refused without swim, allowed after). Existing `check-pocket-*` system gates stay where they test pure rules.
3. **The AI player** (`src/game/bot/`, node; `memory.js` holds what it has learned per kind and room, and `bot.js` chooses fights, grind rooms and tames from it; pacing against the benchmarks is not yet gated -- see C21). It drives `PocketGame`, `SpanWalk` and `Player` through the same intents a human's input produces (move, teleport, talk choice, fight choice, tame, buy, sleep), routing on the walk graph and fighting through `sim/policy.js`. Modes:
   - **main line:** wreck to Vault, beelining: it beats only the lowest set of guardians that opens the swim quest, the six lairs and the Vault (`beeline` in `route.js`); asserts the beats in order, swim unlocked in the swamp at 50-75% of the way, door opens, parasail granted;
   - **completionist:** visits every room and every point of interest, fires every quest beat, beats every guardian, enters every non-corrupted room; reports anything unreached;
   - **fuzz walker:** random legal and illegal hops; `move.js` never broken, nothing falls through the ground, no stuck state;
   - **balance:** many seeded runs of the abstract journey sim (`src/pocket/sim/journey.js`, re-pointed from the v3 bake to `world.json`) for pacing: first win, first town, blackouts, the gradient.
   Every run writes a trace; a stuck bot reports where and why. Save and load round-trips at every bed.
4. **Browser** (`check-game-browser`, CDP against the dev server): boot, walk a scripted tour, no console error, `renderer.info` under budget at sampled spots, screenshots for review. `check-game-boot-browser`: a fresh load fades from black beside the wreck with the first quest live, the overlay draws and costs nothing off, a survey flight and a double-tap landing keep PocketGame consistent, New game clears the save.
5. **On Quest:** `scripts/trace-report.mjs` on the scripted tour at 80-90 fps.
6. **Regressions:** each bug fix lands with a test that reproduced it; a bot trace that found a bug is kept as a replayed fixture.

## Netplay: two browsers (M4 plan)

The node twins prove one log gives one state. Over the relay each client runs its own `PocketGame` for its own player, so peers share no log: they agree only where shared state is a pure function of the package, the room clock and the relay's fight log (`systems/netplay.md`). Steps, in order:

1. **Room time, not summed frames.** `tick {dt}` feeds `clock.advance` (game.js `#tick`), so two peers at 60 and 17 fps hold different `clock.seconds` and flip `roomWild` hours on different frames. `tick` carries the room's seconds from `WorldClock.tick` on the relay's anchor and offset (`net.js` `time`, `offsetMs`); a fight's kneel and chase take the difference. Gate first in node: a twins stage of two games at different frame rates on one anchor that agree on dealt groups and creatures (fails today).
2. **Sleep in a room.** `sleepAt` skips the clock locally; in a room it sends the relay's `skip`, granted when every client sleeps, and the event lands at the room's new `skipHours`.
3. **Wild engagement** stays local, its catch-up shared: wire `src/v2/wild-net.js` (`wc:<id>` anchors, `applyInterrupt`) into `src/game/main.js`.
4. **Wild fights** (built): in a room `FightHost` asks the relay through `FightShare` (`src/game/play/fight-share.js`, `FightNet` underneath) and plays the relay's ordered log; a start on a claimed creature joins the claiming fight; every client freezes, pins and disposes of the foes of every fight the room holds; guardian fights ride the same path (`guardian:N` wild ids). Gated by `check-game-fights` (two `PocketGame`s on a real relay). Without `?room=` the fight stays local. Trainer fights are not on the wire yet (00-requirements.md Fighting together).
4a. **Co-op balance rules** (`systems/netplay.md` Who fights whom), pure in `src/pocket/netplay.js`: the 50% seeded draw-in per joiner (`drawRoll`, `drawIn`) is built and wired, and guardians join like any wild creature. A joined trainer sending a second creature is not built; trainer fights then ride `FightNet` like wild ones, with trainer items if trainers carry them.
5. **Per player and local:** party, purse, progress, bed and save. Peers see poses and avatars through `net.js`.
6. **Gates.** `check-fight-net` re-run with encounters from a `PocketGame`'s `WildWorld` over the package. A browser driver in the shape of `check-netplay-browser.mjs` (private relay and Vite, two headless Chromes on `index.html`, B joining 20 s late) diffs a `window` dump of each page's wild creatures within 24 m, dealt groups and clock hour under that script's position tolerance; then A starts a wild fight, B sees it pinned, joins, and three rounds end in equal fight logs.

## Milestones

| M | Deliverable | Exit gate | Status (package ac591f134fbde786, 42 rooms, 869 tiles) |
|---|---|---|---|
| M0 | `move.js`, the staged bake, `format.js`, a 2-room fixture package | `check-move`, `check-world-package`, `check-v5-lab` green with `verify` on `move.js`, size report | Built. `check-move`, `check-world-format`, `check-world-package` (cold rebake byte-identical, fresh fixture) and `check-v5-lab-browser` green; `check-v5-lab` still fails 12 checks |
| M1 | `index.html`, XR shell, streaming and LOD, `SpanWalk`, Player seams | fuzz walker, `check-world-view`, `check-game-browser`, `check-game-imports` | Built. Walker, `check-world-view`, `check-game-browser`, `check-game-boot-browser`, `check-game-tour` (worst 244k triangles, 21 draws) and `check-game-imports` (187 modules walked) green; the v3 reach goes through `src/v2/layers/opening.js` and `src/v2/render/town-bands.js` |
| M2 | Thinnest full game: survivor, Pocket, hut bed, wild fight and tame, first town, guardians, swamp swim quest, Vault | main-line bot, journey balance on `world.json` | Built. The main-line bot plays wreck to the Vault and a portal's rune in node (18 guardians, the swim, six apexes, 5,875 played minutes, about three times the target) and the first guardian in the browser; `check-game-bot` is red only because that overruns its 5,000-minute ceiling, and `check-v5-play` still needs re-aiming. The wreck, survivor, towns and creature meshes now render; the vault key is a stub, the elder a stand-in |
| M3 | Cutover: `index.html` is the game; v2 deleted by reachability; gates re-pointed | `npm run check-game`, `npm run build`, imports gate | Done: `index.html` boots `src/game/main.js`, v2 and the quest clients are deleted, `check-game-imports` and `npm run build` green. `deploy.sh` runs `ensure-bake.mjs` and the card bake; `check-game-twins`, `check-game-talk` and `check-game-mainline-browser` green; `check-quest-places` fails 4 firing sites (`creature-chose`, `zone-entered`, `guardian-defeated`, `seed-taken` have no v5 trigger in `src/game/play/`), and `check-netplay-browser` still boots the deleted code |
| M4 | Netplay: two players in one world over the relay, same creatures in the same place, watch and join each other's fights | twins gate (two `PocketGame`s, then two browsers) diffing creatures, fights and places; `check-fight-net` on v5 | Twins gate green on two PocketGames over every event type, the opening and a late game through a guardian, the inn, swim, the Vault and a portal cast, entered and left, save and load included. Shared wild and guardian fights are built and gated in node (`check-game-fights`); the two-browser stage and trainer fights are not built |
| M5 | Deepen in parallel: real flora, towns and interiors, trainers, wrecks, docks, peoples and language, apex quests, audio | completionist bot, `check-world-matrix`, twins gate | Not started |
| M6 | Plays well on Quest | Quest trace at 80-90 fps on the tour | Not started |

## Risks

- Terrain triangles: 41 rooms bake to 11.77M / 1.48M / 1.01M / 0.95M triangles per LOD and 137 / 18.7 / 13.2 / 12.5 MB (LOD0 is 75% of 181 MB of mesh). LOD0 ships: a tile is 159 KB at LOD0 against 22 KB at LOD1, the client streams per tile, and dropping it would replace the near ring with 1.7 triangles per m2. Total package 217 MB. Never a resolution cut.
- River water is absent; swamp water is in the package.
- Door joints: 5 of 74 door pairs of the 41-room bake find no dry crossing within 150 m of the door (rooms 0-23, 2-38, 15-41, 27-29, 35-39); they keep an exit-to-exit door edge and the bake logs `DOOR GAP`. The terrain leaves thicket columns at those seams, so the span flood cannot cross them and `check-world-package` fails the closure check (room 23 and room 32 behind it are unreachable from the wreck) until terra fixes the exit mouths.
- Tile seams: 55 of 555,571 LOD0 plane vertices have no partner across the plane, all inside one room on sheer cliff folds; the package gate fails on them.
- The keyed package folder is not part of `dist/`: vite.config.js drops `dist/world/<key>/` and keeps `latest.json`. The game fetches `/world/latest.json` then `/world/<key>/...`, so a deployment serves that folder at `/world/<key>/` beside `dist/`. A full bake deletes the older keyed folders under `public/world/`.
- The Player refusal seam may fight `_unstick` and the contour slide.
- `src/v5` is under concurrent edit; the package gate pins the shapes the client reads.
