# 41. Clearings and palisade labyrinths

The forest's cover is `BiomeField.coverAt` (src/v2/layers/biome.js): value noise, a layer of small glades over it, and the palisade labyrinths, which hold the cover up over their own ground. Every reader (trees, terrain tint, the rocks' hollow bed and keep-outs, the terrain worker, the palisades) builds its own BiomeField off the seed and the height field, and reads the labyrinths' footprints off the same layers, so they all agree.

## Clearings

The noise's coarsest cell is 90 m. Over it, at most one glade per 110 m square at odds 0.6, 20-60 m across where the trees have thinned to a tenth, its edge wobbled and seated wholly inside its square so `coverAt` asks one hash for it.

Surveyed on the shipped world's central 4 km at cover under 0.15: 1078 clearings, mean 40 m and median 35 m across, 732 of them 20-60 m. Meadow is 12% of the ground; the labyrinths' wood takes under a point of it.

## The labyrinth

`Labyrinths` (src/v2/layers/labyrinths.js) is three-free and memoized per region. Each 620 m region holds one at odds 0.45: an outer radius rolled from 16.2 to 25.5 m, rings of cells 2.325 m deep round a 2.25 m open middle. A corridor clears 2.025 m between post faces, leaving the 0.3 m walker a band about 1.4 m wide for her centre. Ring 0 has at least 6 sectors; a ring doubles its sectors where its cells would be wider than 2.54 m along their inner wall, so cells stay roughly square as the rings grow.

**Two kinds.** Every other region's labyrinth (`scaffoldRegion`, the parity of `rx + rz`) is a scaffold labyrinth: its open middle is `SCAFFOLD.centre` (5.4 m) wide and holds the scaffold tower instead of the plinth ("The scaffold tower"). The site carries `tower` and `centre`; the plain kind is the typical one the far card photographs.

Carved as a depth-first backtracker over the cells (long winding corridors), then one door from ring 0 into the middle, then the one entrance: the outer cell farthest from that door along the carve, so the middle is the far end of the walk. 4% of interior walls are knocked out afterwards for loops.

**Never square.** The polar grid goes through `warp`: each radius is twisted through up to 0.11 rad on a sine of its radius, and each bearing's ray is scaled by a three- and five-lobed swell (7% and 3.5% of the radius). Both are bijective, and invertible in closed form (the swell reads the warped bearing, the twist the unwarped radius), which `nodeAt` uses to find the graph node under a point.

`woodAt` lifts the cover to full forest over the reach and 10 m past it, easing back over 25 m, so a labyrinth always stands in the trees.

### Siting

`siteOf` tries 48 centres in the region and keeps the first whose disc, sampled on 5 m rings, passes `_fits`:

- inside the world with the wood margin;
- `scatterAt` slope under 24 degrees at the rock beds' 4 m cell;
- at least the beds' shore rise (1.6 m) over any lake or river level;
- 6 m clear of any road's edge, cave trails included.

**Sited once, by the world plan.** `planWorld` (layers/world-plan.js) sites them after the cave trails and before their own, which would move them, and `applyWorldPlan` sets the footprints on `layers.labyrinthSites`. They ride the worker's document (doc.js `labyrinths`) and never a saved one. Where that is null (a check's bare layers) `siteOf` sites live off the ground as first asked; a sculpt never moves one. The shipped world holds 137.

### The trail

Each gate gets a trail to the roads, as a cave mouth does (trails.js, design/39-caves.md §2): records `lane<k>`, pinned from the point between the torches straight out 10 m, then down the roads' cost field. That field refuses every grid cell within half a cell of any labyrinth's reach, so no trail crosses one. 114 of the 137 have one; the rest sit in the mirrored strip past the real map, open onto a lake, or stand where no road can reach. The plan's `labyrinthPlan` is `{ sites, records, trails, failed }`.

## The walls

`mazeOf` turns the standing walls into polylines sampled every 0.4 m before the warp:

- the outer wall is one open arc from one gate post round to the other, leaving 1.5 m between post centres (1.2 m clear; 1.2 between centres shuts the walker out);
- each ring boundary's standing intervals merge into runs, a fully standing one into a closed line;
- radial walls chain outward across boundaries no ring wall touches, and are trimmed 0.28 m (JOIN) where one does, so the end post stands against the ring's posts, not in them.

The lines' segments are filed in a 2 m hash, and `wallAt(x, z, pad)` asks whether a point is within POST_R + pad of any of them.

**Lines are the wall, posts are the look.** `render/palisades.js` is the walker's stone along the lines whether or not posts stand there.

**Each post a different tree.** `postsOf` rolls each post's girth (radius scale) off POST_GIRTH 0.7-1.45, and each gap between neighbours is either open daylight (odds 0.4, 0.8-4 cm) or snug (1.5 mm). The line's girths are then scaled together so its posts end on its ends; a metre-long line scales by up to a quarter. check-labyrinths holds every point of wall under a post or a crack of at most 4 cm.

**Sheer to the walker.** `Palisades.columnAt(..., sheer)` reports a post's span running to Infinity, and WalkSurface asks it that way in heightAt (with a foot height) and crossed, so no stride climbs a wall and fits() refuses one at any height. `ceilingAt` asks without it, so flight passes over the 4 m tops; so does the teleport arc. A torch pole is 0.12 m of stone the same way.

**The points hurt.** Landing with her feet on a wall's top (Palisades `onWallTop`) costs 30 HP and shoves her 0.55 m off across the wall, to a side rolled at random (main.js `WALL_TOP`).

## The posts (props/palisade.js, render/palisades.js)

A pine trunk 0.3 m across and 4 m out of the ground, 0.4 m buried, shaved to a 0.42 m point. LOD0 is 9 sides by 5 segments, its vertices jittered up to 7% inward and its rings bowed up to 6 mm. LOD1 is 7 sides by 1 segment. The shaft wears BARK_PINE; the point's smooth-shaded facets wear TIMBER_BEAM's lightest band (`tipBand`, clear of the dark seam between its two logs), grain running up the facet, so the point reads as fresh-cut wood to the apex.

Four variants. `postPose` (render/palisades.js, also the bench's) takes its girth and height share off the record and rolls the rest of its look (`POST_VARY`): a 0.9-1.08 height, a lean up to 0.1 rad across the wall and 0.02 along it (so the shafts only kiss), a shift up to 4 cm, a shade of 0.84-1.14 and a warm/cool tint of up to 12%, the last two through the instance colour so they carry onto the card. A tower's posts stand plumb.

**Tone.** The mesh is drawn 20% darker and the card 20% lighter than the plain prop and card (`POST_TONE`), in display terms: the vertex colours carry 0.8^2.2 (they are linear), and `tonePostCard` lifts the baked card's sRGB bytes by 1.2 / 0.8 since the bake already carries the mesh's darkening.

LOD2 is a card in SharedCards' shared pool, photographed off a LOD0 post once the atlas is in. Bands from the eye (`PALISADE_BANDS`): LOD0 inside 10 m, LOD1 inside 28 m, the post card beyond. A labyrinth whose centre is inside 80 m has its posts placed into a 14000-id PropArena (three of the largest at once) and released past it; tiers rebucket per metre the eye moves. SharedCards grows by PALISADE_CARDS (10000) for the claim.

**The far card.** From 80 m to 1500 m a whole labyrinth is one picture (`FAR_CARD`). At the card bake, `typicalSite()` (the middle radius, at the origin) is built on flat ground from LOD1 posts and its fixtures and photographed once by `bakeImpostorView` into a 256 px texture, orthographic from 35° up, the gate 0.7 rad round from the camera. Each card stands on the near rim of its labyrinth's reach (scaled by its reach over the typical one), faces the eye and leans back to the eye's elevation, and is as tall as the labyrinth would look from there, capped at the picture's own height; so from a low eye it is the picture squashed flat. Every card shows the gate in the same place, not at its real bearing; the flames and the chest are not in it. The swap to posts pops at the 80 m centre distance.

`/gen-palisade` shows LOD0, LOD1 and the card side by side, with a curved run of wall, its gate and torches.

## The gate torches

Two torch poles 0.55 m outside the outer wall, one at each gate post: a bark stake and a pitch-dark head, a TriFlames flame on top. They burn while the treasure is unlooted, and go out with the beacon when it is taken ("The middle and its treasure"). Their light goes into main.js `updateFire`'s torch list at half a hand torch's reach (`GATE_LIGHT`, 7.5 m), so it competes with lit sticks for the dynamic torch slots. At most 6 torches (three labyrinths) are in reach; more throws. Past the posts their light is baked into the terrain like a town hearth's (hearth-light.js `LABYRINTH_GLOW`, the same 7.5 m): the chunk's `hearth` attribute carries minus the nearest gate torch's or beacon's k² where it outshines any town, the shader scales it by `uLabyrinthGlow` (the flicker's mean, at any hour, as the live torches burn), and drops it inside `uLabyrinthLive`, the placed labyrinths whose live torches light the ground instead.

## Fixture meshes

The torch poles, beacons, tower decks and ladders, plinths and chests, and the scaffolds' plank bays, hatch bays, ladders, rope coils and dropped ropes in reach are baked into flat arrays behind one mesh (`fixtureKit()` in render/palisades.js, sized by `FIXTURE_CAPS`; more in reach than a cap throws), one draw for all of them rather than eleven. The scaffolds' nets are the one other mesh (`Palisades.net`, an alpha-masked quad mesh rebuilt with the fixtures), so a scaffold in reach adds one draw. The posts keep one variant (`VARIANTS = 1`) so each tier is one instanced mesh. `check-labyrinth-loot.mjs` fakes the same kit.

## The watchtowers

One per 40 cells and at least 2, each in a dead end, spread by farthest point from each other and the mouth (`TOWER`, mazeOf `towers`): four posts 8 m tall and 0.85 girth at the corners of a 0.84 m square, a plank deck 1.5 m square with its top at 7.1 m, and a ladder on the face toward the cell's way out. The deck's corner posts stand closer than her body is wide, so the ladder is the only way off on foot; stepping off its edge is a fall.

**Climbing** (src/v2/climb.js). On the desktop she walks into the ladder from its foot, facing in, and the walk keys climb at 0.9 m/s; from the deck, facing out, they climb down. In the headset an empty hand's TRIGGER within 0.15 m of a rung takes it (the ladder has the trigger before takes, drops and stows), and the rig moves against the hand so it stays on its rung; the last hand to grip leads. Either way `Player.hold(y)` keeps her height until her next walk or teleport. From the deck, a hand's pointer (headset) or her gaze (desktop; the grab key or a click) passing within 0.7 m of the ladder's top lip mounts it: she is put 1 m down at the ladder's foot line, turned to face it, held, and climbs down from there (a hand touching a rung from the deck does the same). The top steps her onto the deck by a 0.2 s smoothstep slide from the foot line to the exit (`Climb.settle`, her walk spent meanwhile); the foot lets her off on the ground.

## The scaffold tower

The middle of a scaffold labyrinth (layers/scaffold.js; spans, poses and net geometry in render/scaffold-parts.js). The maze's innermost ring leads into a 5.4 m open middle, and in it stand sixteen giant posts, 11 m tall, in a 4 by 4 grid 1.5 m apart (a 4.5 m square, 3.18 m to a corner, turned to face the door: `u` toward it, `v` across), enclosing a 3 by 3 lattice of 1.5 m cells. Between the posts hang four floors 2 m apart (2, 4, 6 and 8 m over the ground, the lowest 0.15 m over the highest ground under the square), and over them the plank at 10 m, level 5, with the posts rising 1 m above it as a railing. A 1.5 m cell is walkable by her 0.3 m radius capsule: posts are 0.255 m in radius, leaving 0.99 m between neighbours (0.6 m needed), and 0.495 m of clearance from a post to the ladder foot, 0.58 m in on an edge's middle (0.3 m needed). `check-labyrinths.mjs` walks every ladder with the real capsule. Each floor is a rope net walked on (an alpha-masked mesh, spans 0.04 m thick) and each wall a net 1.6 m tall that stops her (a sheer span). Ladders hang on the edges between bays; the floor above a ladder has a hatch cut over it, 0.05 to 0.8 m in from the edge and 0.35 m either side of its middle, and the climber steps off at 1.1 m in, clear of the hatch.

**The layout** (`scaffoldOf(c, seed)`, deterministic from the labyrinth's region hash) is a directed graph of nodes (ground, each floor bay, the plank) and edges: `walk` across an open bay edge, `up` and `down` a ladder, `drop` off a floor's edge onto the floor below or the ground. It is built so the way to the plank needs a descent: levels 3 and 4 are each cut across at the middle row of three, level 3 by a wall, level 4 by a stripe of pits; the way climbs to level 4 on the near side, drops down the stripe onto level 3's far side and climbs again, and only the far side's ladders reach the plank. Every floor cell is reachable from the ground and every layout has at least one drop. The generator retries up to 400 attempts and throws if none passes.

**The plank** is a square of plank slabs with the same hatches. Standing on it (`Palisades.onPlank`: over the square, eye within 0.3 m of its top) stops the drums, whatever the loot; it holds the plinth and chest (`altarY` is the plank's height for the scaffold kind) and the beacon stands behind it from the door.

**The rope.** A coil of rope lies 0.35 m in from the plank's edge on one side. The first grab (hand grip or click, a `treasure` source pick with `rope: true`) drops it: the coil goes and the rope hangs 0.2 m outside the edge to the ground. The second grab takes her onto it (`Climb.rope`): held at `SCAFFOLD.ropeSpeed` (2 m/s, times her scale) straight down with her walk spent, stepping off at the ground. A flight or teleport lets go. The dropped state is per client and not saved or networked.

**Walking** (`scaffoldSpans`). Posts and net walls are sheer, floors and the plank are standable, hatches are no floor. Her feet stand on the floor she steps onto and fall from its edge as from any ledge (`FALL.safeM`). Ladders are climbed as the towers' (`Climb`): its record gives the foot, the exit and the floors it joins, and ascent and descent face along and against the ladder's face.

## Dead-end carrots

1-3 carrots in every dead end (`CARROTS`, `carrotsOf`), in a row across the cell 0.4 m back from its way out; under a tower, in a row at its posts' middle. Carrots (render/carrots.js) grows them with its tiles and skips the slope test for them.

## The middle and its treasure

A stone plinth 0.64 m square and 1 m tall (`ALTAR`) carrying a treasure chest (`buildTreasureChest`, 0.5 by 0.3 m), and behind it from the door a torch post 4 m tall (`BEACON`), tall enough to read from the towers' decks. Standing in the middle does nothing: she takes the treasure by reaching for the chest, grab in a headset or click on the desktop, as any pickup (`Palisades` is a hands source of kind `treasure`; the pick is absorbed, nothing is held, and `onLoot` adds the contents to the shops' purse).

**Contents** (src/v2/labyrinth-loot.js). `contentsOf` is `rollLoot(plinthTable(rings), seed, [rx, rz], 0)` from src/pocket/items/loot.js: the small, mid or large plinth table by the labyrinth's rings, so only the largest can hold a diamond. The hand lifts a gem tinted for the best item whose name lists the contents; `LabyrinthLoot.onLoot(site, contents)` is where the inventory takes them.

**Looted state.** `LabyrinthLoot.looted` holds the `rx,rz` keys; the save carries them as `labyrinthsLooted`. Each loot is also added to the room's `taken` registry as `treasure` at the labyrinth's centre, which is how a peer and a late joiner learn it (`evict` from hands-net, or adoption in `has`). A looted labyrinth shows its chest open and burns nothing: no gate torches, no beacon, so no flames, no torch light, and its `uLabyrinthLive` entry stays so the baked ground glow is cancelled and nothing replaces it.

## The drums

Within 20 m of an unlooted labyrinth's outline she hears `npc-yeti-drums.mp3` looped from its middle (ambience.js `RULES.drums`): its first two bars (`span`, 1.62696 s from its first sound at 772 samples, found by autocorrelating its envelope; the clip runs on into a third bar it cuts short), looped natively by one source (LoopVoice `exact`), so every pass is the same length to the sample. `nearness` walks 0 at that reach to 1 at the middle's edge; the level runs 0.015 to 0.3 and the low-pass 220 to 9000 Hz, both geometrically, so far off they are a distant thump, and the rate (pitch with it) 0.8 to 1 linearly. Off indoors. Looting the treasure stops them, and so does standing on a scaffold's plank (main.js `drums` returns null for a looted labyrinth or when `Palisades.onPlank` holds).

## The patrols (src/v2/labyrinth-patrol.js)

Each labyrinth within 160 m of her holds 1-3 wild creatures walking its maze slowly (0.35-0.55 m/s), laid by `LabyrinthPatrol`, a pure function of the world seed and the region.

**Who.** `patrolOf` takes the region's biome and danger (`regionQuery`: the biome, `dangerAt` over the tier field, coast, roads and towns), picks species from the walking habitats that list the biome (habitat.js, not `UNSEEN`, not water), one tier over the median tier of `mixAt(danger)` (else the nearest below, else above, as spawn.js `groupAt`), and a level from `levelAt` with the spread.

**The round.** `roundOf` is an Euler walk of the maze graph (mazeOf `ways`) from the middle, children shuffled per patroller, standing 2-5 s in each dead end and 8 s in the middle at the turn. `roundAt` is closed-form in the room's clock, so every client has every patroller in the same place with no traffic.

**Noticing.** Within `noticeM` in the half circle it faces, with no wall between (`Labyrinths.sightClear`) and unless she is more than `aboveM` over the ground under it (a tower's deck), it is `noticed` and turns to her. It then walks the maze graph to her (`_chase`: node centre to opening to node centre, never through a wall) at `chaseSpeed`, 1 m/s, under her walk. Within `engageM` with no wall between it is `engaged` and `onEncounter(entry)` fires once; it lets go past `forgetM` and is re-armed. `list()` gives `{ id, species, tier, level, x, z, heading, state }`, the provider the wild-creature renderer draws from.

## Keep-outs

- **Trees**: `Trees._stands` refuses a trunk where `keepOutAt` (the inside, 1.5 m past the outline, and 3 m round the entrance's mouth) holds at the trunk's radius.
- **Dead wood**: the same, with a 4 m pad.
- **Rocks**: every blocking bed keeps off a labyrinth's whole reach (`reaches`). A hollow's keep-out inside one would stop its corridors, so `_deepSite` counts a labyrinth's wood as open.
- **Creatures**: Wildlife and WildStriders spawn nowhere `keepOutAt(x, z, 2)` holds (main.js `wildAvoid`). Spiders, frogs, crabs and insects are not kept out: the tree and rock spiders have no host inside, but a lone ground spider can seed in a corridor.

## The checks

- **check-labyrinths** `[every]`, ~16 s. Every labyrinth: every cell reached from the one entrance, one door, two torches; wall covered by posts or cracks of at most 4 cm; girths in range; its towers; every scaffold's graph (plank reached, every floor cell reached, a descent needed, a one-way drop) and its net floors and hatches found by the walker; its dead ends' carrots on their nodes, clear of walls and posts; its drums' reach and rise; the patrols' graph one piece, `nodeAt` finding every node, every leg 0.25 m clear of the walls. Walked: WalkSurface flooded on a 0.25 m grid with Palisades' own columnAt, every cell and the middle reached from outside, and with the gate plugged, none. Towers climbed (keys and trigger, up and down), mounted from the deck 1 m down facing the ladder, the step off checked for a stride no faster than twice its mean pace, held and fallen from; wall tops found; every ladder of a scaffold walked up and down, mounted from its floor and ridden by trigger both ways, the plank found, and the rope dropped and descended at 2 m/s.
- **check-labyrinth-loot** `[pocket]`: contents seeded and from the rings' plinth table; a loot through a save round trip, announced to the room once, and a save loaded before the world; torches, flames, lights and beacon out when looted with the glow entry kept and the chest open; the chest lifted through the hands source; two clients and a late joiner agreeing through `taken`; patrols seeded, 1-3, in the biome, a tier over the region's, on the maze at under 0.55 m/s, the same on two clocks, noticing in the half circle and engaging once.
- **check-world-plan**: the boot reads the plan's footprints, and the gate trails reach the roads through no labyrinth.
- **check-v2-field**: a chunk's baked labyrinth glow is negative and under 1 at a gate torch and gone past its reach, a stronger town hearth keeps its index, and the glow's reach is a live gate torch's.

## Open

- A looted labyrinth past 80 m keeps its baked ground glow and its far card still shows the poles: only the placed labyrinths' glow entries cancel it.
- `taken` outlives a new game within a session, so a looted labyrinth is looted again in the next game of the same page load (carrots share this).
- The old `drumsStilled` key migrates to `labyrinthsLooted` on load, so a labyrinth she had stood in the middle of loads as looted, chest open, unemptied.
- The inventory is not wired: `LabyrinthLoot.onLoot(site, contents)` is the seam, and the held gem's name lists the contents.
- Patrols run in the island worlds only, and `list()` / `onEncounter` wait for the wild-creature renderer.
- Climbing and the rope are unseen in a headset.
- The rope is not networked: a peer on the plank sees the coil, not the rope you dropped.
- The far card shows the plain maze only; a scaffold labyrinth's card has no tower.
- The far card and its glow are seen only in a headless probe: the wood round a labyrinth hides most of the card, and at night its glow is a speck at 110 m.
- On v3 fine tiles, slope at the 4 m siting cell may disagree with the beds' own reading.
