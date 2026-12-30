# Placing the game's content

**(proposal)** How towns, roads, quests, trees, creatures and finds get onto the finished terrain, in what order, and what of the older planners deserves to come along. Steps 1, 2, 5, 12 and 13 are built, and of step 4 the human villages; the rest is written to think with, and nothing is ruled unless a ruling is named. The rulings are in [00-requirements.md](00-requirements.md); [12-placing-the-game-on-rooms.md](12-placing-the-game-on-rooms.md) lists every old placement rule and the question each one raises (Q1 to Q73).

## The short version

1. **Your order is right, and villages do come before trees.** I would add one step at the front, a survey of the land, and four in the middle that your list leaves out: the coast and water, corruption, gates with their keys, and the places quests need.
2. **Bake whatever other things depend on; compute whatever nothing depends on.** Towns, roads, places, trees and large rocks are baked by a script. Shrubs, grass, pebbles, creatures and travellers are worked out live from a seed. So yes, I agree about the small plants.
3. **Judge placement in a terrain viewer page, not at `/`.** That page is `content-planning.html`, on v19, which is locked.
4. **One step at a time, each seen and approved before the next is built on it.** That is the main guard against another hands-off build.
5. **Of v5's placement code I would keep four small rules.** The rest goes.

## The build order

Each step reads only the steps above it and writes one file of its own. Rerunning a step means rerunning those below it, never those above.

| # | Step | What it decides | Why it sits here |
|---|---|---|---|
| 1 | **Terrain and paths** | Ground, water, the walk graph | Built: v19, locked |
| 2 | **Survey of the land** (new; built, "The survey" below) | For every spot: walking distance from the start, district, biome, distance to water and coast, dead end or through way, chokepoint, shelter, view, room for a building | Every later step asks these questions, and should get one answer |
| 3 | **The fixed points** | The opening cove, wreck and hut; the Vault | They have the fewest possible sites, so they choose first |
| 4 | **Towns and settlements** | Site, houses, doors, yards, safe ground. The 12 human villages are built ("The villages" below); the other peoples' are not | The largest footprints after the Vault |
| 5 | **Roads** | Which paths become visible roads, signposts at forks, cobbled paths to the houses. Built between the human villages ("The roads" below) | They join the towns, and most later things are placed near a road or far from one |
| 6 | **Large lone places** | Cave mouths, portals, forts, labyrinths, hermits, homesteads, docks, shipwrecks | They keep clear of towns and need roads near or far |
| 7 | **Difficulty and the encouraged route** | A level for every spot, and the way through the game a new player is drawn along | It needs the start, towns and roads |
| 8 | **Gates and keys** (new) | Which chokepoints are shut, by what, and where the thing that opens each one is | It cuts the world into the regions the route passes through |
| 9 | **Corruption** (new) | Zones, seeds, guardians | It may cut a road but must leave a way round, and never bury a key or a village, so it follows gates |
| 10 | **Quest places** (new) | Where each quest's people, foes and objects stand | It needs levels, gates and corruption settled |
| 11 | **Small finds and encounters** | Chests, camps, nests, trainers, shrines and the rest of the list below | They fill the ground the large places left empty |
| 12 | **Trees and large rocks** | Every tree and boulder | They wrap round everything above and hide or frame it |
| 13 | **Shrubs, grass, small rocks** | Worked out live | They keep off roads and floors, and nothing depends on them |
| 14 | **Creatures** | Worked out live, changing daily | They read biome, level, roads, water and time of day |
| 15 | **Travellers** | Who is on which road at this hour | They need roads, towns and a clock |

Three places where the order bends:

- **Steps 6 to 10 will loop.** A gate may show that a fort sits on the wrong side. The script checks and reports; it does not quietly shuffle things.
- **A few trees belong to a place, not to step 12:** those nestled round the hut, the dark forest wall behind the cove, a village's orchard. The place owns them, and step 12 plants round them.
- **The inside of caves comes later.** Only the mouths are needed now, so that levels, roads and trees respect them. In a cave, step 14 must be able to stand creatures on the cave's floor, and on its walls and ceiling where that suits them, which can wait if it proves hard (`00-requirements.md`).

### The unit to plan in

A walk-graph "room" is too small to plan with: v18 has about 15,000 of them on 5.6 km² of floor, and nine in ten are under 900 m². I suggest two larger units the terrain already has:

- **The sector**, 10 of them, about 0.56 km² of floor each, all with every biome. Difficulty is already ruled to rise by sector, and gates to stand at or near sector borders.
- **The district**, one biome's patch within one sector, about 60 in all. This is the unit for "at most one town here" or "two hermits per biome, in different districts".

Everything finer is in metres of walking, which is already ruled.

## Baked or live

The test: **does anything else need to know where it is?**

| | Baked by script | Live from a seed |
|---|---|---|
| What | Towns, roads, places, gates, corruption, chest sites, nest sites, trees, large rocks | Shrubs, grass, small rocks, which creatures are out, who is on the road, what a chest holds today |
| Why | Paths, gates, quests, saves and other players all rely on them; checks can prove nothing is blocked; you can look at one, reject it and move it | Far too many to store; harmless if one lands badly; meant to change by the day |

**Trees are baked** because they must keep off doors, roads, cave mouths and sightlines, and because a tree is large enough to spoil a view or block a doorway. They are also cheap to store: v18's stand-ins are 9,805 trees and 5,803 boulders, 312 KB in all as plain floats.

**Live does not mean random.** The same spot, seed and day must give the same grass and the same creatures to every player and every visit. Live things read small baked masks: biome, road, floor of a house, distance to water, corruption.

**Baked does not mean fixed.** Every step is a script that reruns on new terrain. Your own corrections live in a separate file of pins ("this town goes here", "nothing on this ledge") that the script obeys on every rerun, and it stops with an error if a pin no longer fits the ground.

**Names that last.** Every placed thing gets an id kept in its file, never one computed from its order in a list or its room's number. Saves and other players refer to it, and a rebake must not turn one chest into another.

## Where to look at it

**The content planning page**, `content-planning.html` (`src/content/`), is the v19 viewer with the game's own content on its ground, over whichever v19 bake is on disk: after a rebake, reload it. It takes everything the v19 page's URL takes, opens on the whole island, `trees=0` leaves the trees and boulders out, and `cover=0` the small plants and pebbles, `villages=0` the villages and `roads=0` the roads. "Show paths" (`paths=1`) draws the walk graph, with the roads as its cyan edges. Its panel gives the metres to the ground or sea under the cursor, `D=###m`, after the camera's coordinates (`--` for the sky). `survey=` colours the floors by the survey, from the panel too. Each step to come adds a switch: levels as colour, gates.

**Its trees and boulders** are placed by the page's own rule (`src/content/scatter.js`), not at v19's stand-in spots, except the oasis palms. The rule reads each pack's plan, water and drawn triangles (`ground.js`), and everything about a tree or boulder comes from its own position, so ground a rebake leaves alone keeps what stands on it.

**They are baked:** `node scripts/bake-content.mjs` writes `content.bin` (0.7 MB), `cover.bin` (1.7 MB, below) and `relief.bin` (0.2 MB, by which far trees are left out) to `public/world-v19/`, with the villages (`towns.json`) and roads (`roads.json`) that the trees keep off, out of git like the terrain, in about 27 s. It reads the village sites `bake-survey.mjs` wrote, so that runs first. Then `node scripts/v19-skyline.mjs --content` bakes them into the water's reflections (`skyline-content.bin`, 7 MB, 35 s; `skyline=skyline` in the URL shows the reflections without them). Run all three, in that order, after a v19 rebake, and the last two after changing a village, a road, the rule or a tree's size: nothing notices if the second is left out. The page refuses a bake that does not match its ground and names the command; `scripts/check-content-planning.mjs` fails if the rule has changed since.

- **Trees:** each biome has its own spacing and its own least and most cover (`WOODS`), from open rooms to deep woods, with patches and clearings inside a room and trees thicker along the paths. The desert's stand in clusters, about a fifth of them claws. A tree stands only where its foot reaches the ground all round, clear of ledges, ways and water; swamp trees may stand in 0.75 m of it. Mangroves keep to the water's edge and claws away from it, and about 220 giants of the two stand in the swamp's deep water, off the rooms' floors. Banyans choose first and their crowns never touch; other trees may overlap crowns by half, never trunks. The snow's peaks are bare: trees thin out from 80% of the climb from a snow region's lowest ground to its highest, and none stand in the top 3%. About 30,400 stand: forest 10,000, snow 8,600, canyon 3,600, jungle 3,200, swamp 2,500, desert 1,100, and 1,700 palms on the coast. That is 84 a hectare of floor in the forest and 109 in the snow; Aurora plants 500 a hectare where its wood is full (`DENSITY`, `src/v2/render/trees.js` in aurora-game).
- **Boulders:** 2 to 10 m, half of them over about 5 m. About 3,600 stand, thicker where stones gather, wherever there is floor; the desert's 500 lie in heaps with bare sand between, each with two or three others within 12 m; one that lands beside a wall may cut into it. Each is squashed, turned, leaned and tinted by its biome (`STONE_GAIN`), and is a card past 5 of its own widths and gone past 120: a 5.5 m one at 27 m and 660 m (`src/game/world/boulders.js`). The card frames the squashed stone's true outline from any side, at no added cost.

**Its small plants and pebbles are worked out live** (step 13; `src/content/cover.js`), square by square round the camera from a seed, so a spot always grows the same things and nothing is stored but a 2 m map of the ground: biome, way, foot of a wall, water (`cover.bin`, `cover-ground.js`). A worker (`cover-worker.js`) works each square out from a small cut of the ground the page sends it (`cover-brief.js`), and `cover-view.js` draws what comes back, spreading the relisting of its instances over frames. Walking into new ground costs the page's main thread 0.013 ms a frame on average and 0.5 ms at worst on an M4; the headset's figure is unmeasured. `scripts/check-ground-cover.mjs` holds what follows:

| | Where | How many a square metre | Drawn |
|---|---|---|---|
| Grass | All biomes, coloured as the greenest ground within 2 m in the forest, jungle and swamp, near white in the snow and dry elsewhere, and all of it lit as the ground under it is; it grows right up to a road's stones, but keeps 0.7 m off a bare trodden way | forest 2.5, jungle 2.2, swamp 2.3, snow 0.8, canyon 0.7, desert 0.2; in the last three about ten times thicker along walls and under trees than in the open | thinning from 9 m, to 32 m |
| Pebbles | All; the top half of Aurora's pebble, 14 triangles, half of them tinted by the ground | forest 1.0, jungle 0.9, canyon 0.9, desert 0.2, snow and swamp 0.1 | thinning from 8 m, to 28 m |
| Ferns | Forest, jungle, swamp | 0.05 to 0.07 | mesh to 24 m, card to 65 m |
| Thorn knots | Desert, canyon | one to about 380 m² | mesh to 34 m, card to 170 m |

Aurora's grass is 8 a square metre at her feet, thinning by the cube of distance from 6.5 m to 30 m, and its ferns 0.5; ours is about 2.5, thinning by distance to the power 1.5 from 9 m to 32 m. Grass costs the Quest by the triangle on screen, not by the area it covers: it shades pixels in 2 x 2 blocks, so a blade thinner than a pixel still pays for whole blocks all along its edges, and far blades waste the most (`src/props/grass-blades.js`, measured on the headset). So the ring is thinned until a usual view draws about the triangles Aurora's does: a median of 826 tufts on screen in the forest, 564 in the jungle and 635 in the swamp to Aurora's 707, ten triangles each, though the thickest forest views reach about 1.5 times Aurora's. `check-ground-cover.mjs` holds the medians to that. Ours is untested on the headset. Grass, ferns and thorn knots dissolve in, out and from mesh to card over 0.25 s, as the trees do; pebbles come and go at once. A material that can dissolve costs the Quest its early depth test, so settled grass is drawn without it and only the tufts dissolving, at most 1,024, by a second small InstancedMesh with it. Grass carries the ground's light in its colour, worked out once as it grows from the ground's own light map and shading (`CoverGround.light`), so it costs nothing per pixel. Ferns, thorn knots and pebbles, which the scene's sun already lights, take that light as a share of what open, level, sunlit ground gets (`CoverGround.shade`), far cards too. Each blade runs on 0.5 m under the ground (`ROOT_M`), so on a cliff's lip it meets the rock below; it is the same triangle, and grass is drawn after the ground, which hides the buried part before it is shaded.

Everything wears the viewer's light and tone, not the game's, and by default a haze as thick as Aurora's on a clear day (`aurora-air.js`), over the water, the sky and the reflections too. The panel's haze button, or `air=plain`, goes back to the viewer's own. Its colour is the viewer's bright horizon, not Aurora's, whose far air is a dark navy; land fades to a darker blue, so far mountains still show against the sky. All are planted at once, and far ones are drawn as clumps ([flora/ragged-trees.md](flora/ragged-trees.md) "What the game draws"): at most about 2,200 trees and clumps and 1,300 boulders, counting those behind her. Under the thin haze no tree is left out. The page's shared card pool holds 16,384 against the game's 12,288, which must also hold everything else's cards.

**Why not `/` yet.** The game at `/` runs on the 42-room island, and no game code reads v17, v18 or v19. Moving it over means new ground loading, collision and water, and everything that asks "which room am I in": levels, guardians, medals, wild creatures, saves. That work is needed, but it would show you terrain with nothing on it. The natural moment is after steps 3 to 5, when there is a cove, a hut, a town and a road to walk between them.

**The cost of the viewer.** It does not run in VR today, and size and distance are judged best in a headset. So I would plan a headset look at the first town before building the rest.

**Before v19 is final.** Its bugfixes can still move paths, so town sites may not all survive. The scripts will. Work is only wasted if it is done by hand.

**A small trial for the trees, if you want one while v19 bakes.** The viewer already stands a cone or blob at each of those 9,805 spots. Swapping in your picked trees at the same spots would show their size, spacing and distance on real ground, with no placement rules and nothing to keep. It says nothing about where trees belong, only how they look there.

## The survey

`node scripts/bake-survey.mjs` (about 25 s, after a v19 rebake) joins the ten sectors' walk graphs into one of 12,894 rooms and writes `public/world-v19/survey.bin` (1.4 MB, out of git): one figure of each kind for every 4 m square of floor. `src/content/survey.js` says what they are and gives their colours; `scripts/lib/land-survey.mjs` works them out; `scripts/check-survey.mjs` fails if the bake is stale.

| Figure | What it is | On v19 |
|---|---|---|
| Walk from the start | Metres by the paths, from middle to middle of the rooms, down drops and slides but never up them | Half the plan's 4.54 km² is within about 2 km, the furthest about 4 km; the outer isles and stray floors, 0.36 km², cannot be walked to |
| District | Sector and biome | 60 |
| Dead ends | A dead end; a pocket of up to 5,000 m² with one way in; a chokepoint, the only way to more than that | 1,870 dead ends, 1,949 rooms in pockets, 41 chokepoints, some of them on the isles |
| Width | The widest circle clear of walls and of ledges over 0.95 m that covers the spot | Half under 23 m |
| Room to build | How far the ground stays level (under 0.2 m a metre), dry and clear all round; swamp water counts as dry, as houses there stand on stilts | A quarter of the floor has 3 m or more |
| Distance to the sea, and to inland water | Straight lines | Half the floor is within 150 m of the sea |
| Shelter | The share of directions in which ground stands 3 m over the floor within 24 m | Half under 38% |
| View | The share of the land within 600 m that is seen, by a coarse 4 m map without trees | Half under 12% |

Only 41 chokepoints means **the island is very well joined up**: a gate (step 8) can seldom shut a region off. As ruled it need not: it blocks the main path, and comparably tough guards stand on the other routes nearby.

## The villages

**Sites.** Two per biome, in different districts, locked as good enough for now (`scripts/lib/village-sites.mjs`, written to `villages.json` by the survey's bake). Each has at least 3,000 m² of ground with 3 m or more of room to build within 56 m of its middle, is within 1 km of the sea, and can be walked to and back. The nearest other village is 620 to 850 m away in a straight line, about 870 to 1,430 m on foot.

**Layout** (`scripts/lib/village-layout.mjs`). A plaza 16 m across beside a path, the five shops round it, then homes along the paths, their backs to a cliff where there is one. 12 to 18 buildings each, 197 in all; `human-swamp-1` has the 12, hemmed in by its river. Two copies of one house stand at least 28 m apart, one of them mirrored. From every door a cobbled path, half a road's width, winds to the plaza or a road (`scripts/lib/house-paths.mjs`): each takes the easiest way over ground whose cost wanders, and ground already under a path is cheap, so paths join up. The houses are placed first, then the roads between villages, then these paths, then yards and props, which keep off them all. A house's floor is the ground at its door; where the ground falls away behind, a stone footing fills the drop, or in the swamp a deck on posts. Then come the handler's pen, yards (walled in the desert), a quest board on every plaza, and props by biome, 860 in all. Each village has a stand-in name in its biome's manner (`nameTowns`), such as Rosvean, Rusk Springs and Khor Hadid. `node scripts/check-villages.mjs` holds all this.

**Drawn** (`src/content/villages.js`) as ruled: within 60 m of a village's edge all its houses are one merged mesh and one draw call, and past that each is a spun card. A house's card has two pictures, level and from 30 degrees above; seen from higher up it shows the second and leans half way back to face her, as a tree's does. Its props (`src/content/village-props.js`) are merged too, at most a mesh for each texture size and cut, and switch with the houses. All these meshes (`src/content/still-mesh.js`) are built and sent to the GPU while she is still within 300 m, as cards show, and never change after: arriving only unhides them, and walking about inside uploads nothing (`node scripts/check-village-meshes.mjs`). Past 60 m each prop is a card, and the cards of fences, walls and gates stand as the piece does instead of turning to her. From the middle of `human-forest-1` that is about 60,000 triangles of houses and 40,000 of props. A house is about 4,000 triangles, and a village has 43 to 90 props of 500 to 1,000 each, 11 to 35 of them lengths of fence or wall.

**Not built:** the swamp's raised boardwalk, 1 to 2 m over the water, which is ruled; its two villages stand on dry ground, but for a house on posts in the shallows where there is no other room. Nor merging a house into a cliff by more than 1.5 m.

## Bridges and ladders

Where they stand is the terrain bake's (577 of them: 422 ladders, 51 rope bridges, 53 plank walks, 51 logs); `src/v19/crossings.js` says what pieces each is made of, and `src/content/crossings.js` draws them. Within 50 m of her a crossing is its own pieces, all of them together two instanced draws, at most 448 boxes and 214 logs anywhere on the island. From there to 300 m it is a card in the shared pool, at most 69 at once, and past that nothing. A ladder's card stands where the ladder does. A bridge's (`SPAN` in `src/v2/render/shared-cards.js`) turns about the bridge's length to face her, showing the picture taken from 15 degrees above, or the one from 65 once she is more than 40 degrees over it. Those of a kind within a quarter of one length share a picture, 63 in all, in which thin wood is drawn thicker so that it survives at 128 px. Seen dead along its length a bridge's card is edge on. `node scripts/check-crossings.mjs` holds the counts and that every card lies along its crossing.

## The roads

**Which paths** (`scripts/lib/road-plan.mjs`). Each two villages with no third nearer to both are joined, along the walk graph's own ways, unless the roads already join them within 1.6 times the shortest walk. Steep ground and built things cost more, and ground already under a road costs less, so roads merge and fork. A stretch that saves little over the way round is taken up again. That gives 15.6 km in 21 stretches with 8 forks, joining all 12 villages, and 25 signposts: one at each fork, and one 42 m out where each road leaves a village unless a fork's is near. Each is the town signpost's own post with one of its boards for each road, naming the nearest village that way on both faces: two props, `sign-post` and `sign-board`, cut from the one mesh (`tools/props/gen/signpost.py`) and put together by `src/content/signposts.js`, 1,100 to 1,400 triangles and one draw call within 120 m. The roads cross 1 ladder, 4 rope bridges, 5 tunnels and 4 log crossings; the ladder climbs a 4 m ledge on the way to `human-jungle-2`. `node scripts/check-road-lines.mjs` holds that they stay on floor, out of deep water and off the houses.

**Rounded** (`scripts/lib/round-line.mjs`): a corner is drawn in until it turns no tighter than 14 m in the country, 4 m in a village and 2 m on a house's path, wherever the floor allows and without making a step steep. What stays sharp, about 1 point in 70, is mostly true hairpins between ledges.

**Shaded as Aurora's:** the deploy bake (`scripts/lib/road-ground.mjs`) splits the ground's triangles near a road without moving the surface, and gives each vertex its place on the stones, so the ground's own shader lays the cobbles there, thinning into the verge. A road is 2.56 m wide and a house's path 1.28 m. The stones run along their road. Where a bend or a slope would stretch or squeeze them more than 1.5 times, a patch up to 4 m from its middle is laid flat instead, turned as the road runs there: about 11% of the cobbled triangles. Other paths keep the terrain's own dirt tint. Trees, boulders, plants and pebbles keep off the stones.

**What it costs:** no draw call, and nothing worked out as the game runs. `road-ground.bin` (15 MB, 7.4 MB gzipped) holds only what 1,508 tiles have that the terrain's own file does not, 242,000 triangles over the whole island; the page copies them in as a tile loads (`src/content/road-ground.js`). The cobble code is a shader variant that only those tiles use.

## What there is to place

### Large places

Already ruled, in number or in kind: the Vault; the opening cove, wreck and hut; human towns in all six biomes; 2 or 3 settlements for each of five other peoples; 24 portals; 12 hermit huts; at least 5 cave mouths per biome, fewer in the swamp; about 18 forts and labyrinths that give medals; six apex haunts; docks, shipwrecks and homesteads.

**That is at least 100 large places, one for every 220 m square of floor or closer.** So the island does not lack large places. What is thin is the ground between them, which is what your question about scattered content is really about.

### Scattered content: the ideas you thought had evaporated

Most are in [maybe-ideas.md](maybe-ideas.md) "Room fillers", the wish list and the roadmap. Gathered here, with yours from 2026-12-23 marked *new*. None of the brainstormed ones is approved until you pick it.

| What it gives you | Things |
|---|---|
| **A fight** | A flock of one family that all join in (*new*; up to six at once, the rest stepping in as flockmates fall) · a nest guarded by its parents · a creature blocking a road · a trainer who challenges you · a roaming apex to flee from · a sleeping giant to creep past · a nest robbed, its parents on the warpath |
| **Someone to meet** | A friendly wanderer · a trainer who needs help · a trainer cornered by a wild creature · a lost child or a stray tame · a pedlar's camp that moves · a hermit · a farm family · a fisher who trades · a toll-keeper at a bridge · a trainer's camp with a sparring ring |
| **Something to take** | A treasure chest · a builder relic · a dead traveller's pack under a ledge · a crate on the tideline · a satchel snagged in a tree · herbs, mushrooms, berries and honeycomb for brewing · a Pocket lost in the grass of an old battlefield · an egg |
| **Somewhere to rest** | A lean-to with one healing bed · a hot spring that heals creatures · a cold campsite with a page of someone's journal |
| **Something to wonder at** | A lookout with a cairn · a ruined Builder tower or obelisk · a huge carcass with scavengers at it · a watering hole where many kinds gather · shed antlers, scales and feathers that hint at what lives near · a small people's shrine that takes offerings · standing stones · the Vault's buried road |
| **A way onward** | A cave mouth · an abandoned mine that becomes one · a portal · a rope, ladder or log to a high ledge · an island you can only swim to |

### Making them feel worth finding

Four rules I would try. All are proposals:

- **Every dead end pays.** If a path stops, something is there. v18's graph has up to about 1,900 dead ends (some are only paths cut at a sector's edge), so most pay with something small.
- **You glimpse it before you reach it.** A lantern, smoke, a cairn on a skyline. The survey's view measure serves this.
- **Never the same kind twice running.** The check walks the likely routes and flags repeats and long empty stretches.
- **Each district gets one thing found nowhere near it.** That is what gives a place a name in your memory.

### What your list leaves out

- **The coast and water:** docks, wrecks, islands worth swimming to, and what the water shows you before you can swim.
- **Getting back:** a return from every drop, island and failed quest.
- **The road itself:** its painted surface, lanterns, fences, bridges, milestones.
- **Inside things:** houses, caves, the Vault.
- **Sound and light by place:** a village heard before it is seen, windows lit at night.
- **The second visit:** what restocks, what stays beaten, what changes once a corruption zone is cleared.
- **Portal views:** the travel plane is captured from the finished world, so it comes last of all.

## What to keep of the older planners

The test for each piece: does it hold a rule that is still right, and is it cheaper to carry over than to write again?

### v5, piece by piece

I read `content.js`, `places.js`, `towns.js`, `scatter.js` and about half of `wild.js` in `src/v5/`.

**Your distrust is earned, and here is the mechanism.** `planContent` ends by topping up every room to at least two places of interest: a dock if the room can take one, else a homestead, else a trainer. Many of those are never given a spot: the code calls them "planned counts only". The plan looked full on paper because the counts were met by filler.

| Piece | Verdict | The argument |
|---|---|---|
| **Town fitter**, `fitTown` | **Replaced** | `village-layout.mjs` keeps its ideas: many angles tried, a cliff at the back, a short lane from each door to a path, no path cut off |
| **"Can you reach it?"**, `checkReach` | **Keep the rule** | It walks the world as a player would, with gates shut and one-way drops counted, and stops the build if any place can't be reached. Short to write again for the new graph |
| **Clean ground stays joined**, in `pickCorrupt` | **Keep the rule** | Before corrupting a region it checks that the rest can still be crossed |
| **Growth order**, `growthOf` | **Keep the idea** | It opens the easiest reachable ground next, but avoids always picking the neighbour, so difficulty spreads as the patch you asked for. Its numbers are for 42 rooms |
| **Opening cove and hut trees**, in `places.js` | **Keep the measurements** | The beach band, the hut 10 to 30 m from the sea, trees nestled round it with the doorway open. They restate your rulings; the code itself reads one flat room |
| Quotas and filler | **Discard** | The cause of the trouble above |
| Levels by number of rooms crossed | **Discard** | A room no longer has a standard size. Metres of walking replace it |
| Portals, apex lairs, Vault site | **Discard** | They contradict later rulings: 24 portals, none in towns; no apex at levels 30 to 60; the Vault on or near the highest peak |
| Tree scatter | **Discard** | Its own header calls it a placeholder |
| Wild creatures, `wild.js` | **Discard** | A version of the older spawn rule re-tied to rooms. The original is better, below |

### Older or newer than v5

- **`scripts/plan-portal-doors.mjs` is the pattern to copy.** It is a short script that reads the real terrain, picks 24 sheltered dead ends by stated rules, and reruns on any bake. It already has an empty slot waiting for towns, so it must run after step 4.
- **The spawn rule in `src/pocket/spawn.js`: keep.** What lives at a spot depends only on position, seed, day and hour, with no rooms at all, so it fits any terrain. Its density needs raising: you ruled one creature every 15 to 30 m.
- **The planting tables in [flora/scatter.md](flora/scatter.md): keep the densities you tuned,** such as sparser oaks and almost no grass in the desert. Replace the species with your picks.
- **The road web of [35-roads.md](../35-roads.md): keep the idea,** which is to join near towns, add a link where the way round is long, and drop duplicates. Its 8 m height grid cannot see bridges or ladders, so v19's roads must be picked from the walk graph.
- **The corruption planner in `src/pocket/corruption.js`: probably keep.** By its doc it works from position, biome and coast, not rooms. I have not read its code.

**Not read, so not judged:** the rest of `wild.js`; `src/v2/layers/world-plan.js` and `wrecks.js`; the game's own town props, trainers, medals and gate quests; `src/v4/graph.js`; [32-towns.md](../32-towns.md); [41-palisade-labyrinths.md](../41-palisade-labyrinths.md); [42-valuables.md](../42-valuables.md).

## How each step earns trust

1. **You see it before the next one starts,** from above and at eye height, with a clickable link to its best and worst examples.
2. **It says what it could not do.** "Desert has one hermit, wanted two" is printed. No filler makes up a count.
3. **It is checked for harm:** nothing blocked, nothing unreachable, nothing floating or buried.
4. **It is saved as its own version,** so a good result survives the next experiment.

A passing check means nothing is broken. Only your eye says it is good.

## What to decide next

In the order they block work:

1. **How firm is the encouraged route?** A main road you can leave at will, or a line whose gates mostly hold you to it?
2. **How often should you meet something?** On 5.6 km² of floor, one small find per 100 m square is about 560; per 50 m square, about 2,200.
3. **Which scattered ideas do you want?** Strike or star the table above.

Next to build: the starting corruption, on trial at about 30% of walkable land (`00-requirements.md`), shown as colour, keeping off the villages and leaving a way round wherever it cuts a road.
