# Terrain v16

Topher's review of v15 (00-requirements.md "v15 reviewed", 2026-12-18) calls v15 "close to what we will ship". This is the plan for v16, which he agreed and asked to be built the same day; what was built and what was not is the last section. Each section says what v15 does now (read in code, measured on seed 1), what v16 changes, and what is his to decide. His point numbers are in brackets.

## Five causes behind most of the faults

1. **The graph is measured from the built ground, and only from the main ground.** `scripts/v15-graph.mjs` puts a node only on floors the flood marks state 1 (walked to and back from the start). Outer islands, unreached tops and one-way ground are state 2 to 4, so they draw nothing [14]. Bridges between unreached tops therefore stand with no nodes beside them [12]. Wherever layer 5's face feet narrow a border below a walker's width, the graph loses that edge [13]. Ground that is walkable but belongs to no walked room, such as natural coast and a beach between rooms, is reached but never drawn [15].
2. **Natural rock gets no lean and no notches in layer 5** (`src/v15/field.js`: "natural rock has neither"; `hard` zeroes the lean). Its walls are world.js's shapes as they stand. A butte is one formula: a flat top, a cliff of about 76 degrees and a steep talus (`world.js` butte). Canyon walls break "to a degree that wanders from none (an intact rim) to all" [7, 16].
3. **Layer 4 replaces all land that is not rock with fitted planes, coast included.** A coastal room is a plane fitted within its biome's tol to the coast layer. Anything smaller than a site cell is planed away, including rocks, inlets and the sea-level line [11]. Room outlines are unions of warped Voronoi cells, so their borders are straight runs between kinks [5].
4. **The repair stage lays straight ramps.** `scripts/v15-repair.mjs` lays 390 fills, each 3.2 m wide and climbing up to 0.4, to cure traps, one-ways and isles. It also lays 144,184 plains, 4 m discs that strip a face's relief to cure stray trap ground [8, and partly 6 and 7].
5. **Slides exist only on desert dunes.** `plan.js` lays a slide only on a dune slip face where the sand is deep and level enough. Seed 1 has 5 against the 60 or so he asked for [4].

## The graph is the plan's [12, 13, 14, 15]

**Now.**
- **Layer 4 does not carve only planned paths.** It cuts all land into rooms, every outer island included, and then joins what it can with open borders and links.
- **What it cannot join stays sculpted and unjoined:** on seed 1, 7 lands of 14,000 to 76,000 m² (the largest at 491,-1385, 122 rooms) and 104 smaller isles.
- **The overlay draws only rooms and ways found by flooding the built ground from the start,** so all of that shows no graph. Layer 5 changes the ground, so it changes the graph: on seed 1, nodes went from 6165 to 6176 and shut borders from 170 to 175 (21-terrain-v15.md).

**v16.**
- **The bake writes graph.bin from the plan.** Nodes are every room on every land, outer islands included. Edges are every open border and every built link the plan made: ladders, bridges, tunnels and slides.
- **The overlay colours by component.** What is joined to the start's component is drawn blue, everything else purple, and one-way edges amber.
- **The ground check becomes a verification with two halves.** Both fail the bake with a cam list.
  - **Every plan edge is walked on the built ground.** A ground flood is no longer needed to find edges; a per-edge test across the border is enough.
  - **No reached ground lies outside the graph.** The flood from the start runs as it does now. Every standable floor it reaches must belong to a room or edge of the plan.
  - Each fault is fixed at its layer: either the planner adds the edge, or the ground is walled off from the path.
- **Layer 5 may not shut an edge.** field.js reads the plan's edges and keeps a corridor across each open border. In it, a face foot stands back and relief turns away, so the 0.4 m face feet no longer narrow 2 m borders shut (the v15 Open item "Face feet on narrow ways" goes away). Elsewhere layer 5 is free.
- **Coast that a room takes in has no wall between it and the shore.** A coastal room's outline grows over flat shore joined to it, within about 25 m. Coast it does not take in is walled from the path, or is too rough to stand on.
- **A bridge or ladder ends on rooms of the plan, by construction.** One between two unreached tops is either led on to the main graph (C81) or not built.

**Effort.** About 3-4 hours, the gate rewrite included. Every layer-4 and layer-5 section below assumes this one.

## Ledge heights [2] (Drops, settling C83)

**Now.** Layer 4 knocks every room's plane off true at random (the biome's `shelf`). The height of a ledge at a border is wherever the two planes land, so it is spread evenly over every height. Nothing snaps it to a band. The monitoring that exists:
- the plan tallies its border segments by drop (`stats.ledges`);
- the walk gate floods with the walk code's 0.9 m climb, 3 m unhurt drop and 4.2 m survived drop.

The plan's tally over 115,202 border segments, water excluded:

| Drop | Share |
|---|---|
| level (0.5 m or less) | 21% |
| climbed (0.5 to 0.9 m) | 7% |
| dropped safely (0.9 to 2.5 m) | 21% |
| hurt (2.5 to 5 m) | 21% |
| deadly (5 m or more) | 31% |

The built ground's ledges in his five bands (`tmp/v15/ledges.mjs`, joined layer). The probe counts runs steeper than 0.5 per metre between two standable floors, about 219 km in all; shares are exact, lengths about ±25%.

| Band | Share | km |
|---|---|---|
| climb (0.5 to 1 m) | 14.5% | 32 |
| **gray (1 to 1.8 m)** | **15.5%** | 34 |
| drop (1.8 to 2.5 m) | 12.5% | 27 |
| **gray (2.5 to 4 m)** | **17.9%** | 39 |
| death (over 4 m) | 39.6% | 87 |

A third of all ledge length (33.4%) is in the gray bands against his 1%, spread evenly over the island: the worst 100 m tile holds about 330 m of it. Forest holds the most (26 km of the 73).

**The ruling.**
- **Physics:** a ledge up to 1 m is climbed. From 1 to 3 m it is dropped, not climbed, and over 2 m the drop does minor damage. Over 3 m it is a death drop, and the teleport off it is blocked.
- **Legal heights:** up to 1 m, 1.8 to 2.5 m, and 4 m or more.
- **Between them**, only in transitions 2 to 5 m long along a ledge, such as where a floor falls away and its ledge grows.

**v16.**
- **Layer 4 chooses each border's class and fits heights to it.** The classes are climbed, dropped and wall. Each border segment takes the nearest legal band.
  - Every border is sampled each few metres, and each sample is given a class by what its step lies nearest, what its neighbours along the border hold (a change of class costs, so changes are few) and what can meet at a corner of three rooms.
  - The rooms' planes then settle, tilt and height together, until as many samples as can be stand in their class, and are classed again, four times round.
  - What is left is trimmed as the floor is read (`column()`): half the missing step on each side, easing out over 3 to 7 m, so slabs keep their warps, bumps and crowns and only bend by a ledge. The step is the one a walker meets, half a metre either side of the border, crown and all.
  - A ledge is held to at most 0.75 m climbed, 2.1 to 2.3 dropped, and 4.4 or more as a wall.
  - **A dropped border is a one-way edge in the plan's graph,** unless its rooms are already joined directly or trivially. So every 1 to 3 m ledge is accounted for, and nothing is reached by accident.
- **A small cleanup after each of layers 4 and 5 moves what the relief and the corners still leave** (`scripts/v16-ledges.mjs`, C85). It scans every ledge on the ground as built, as the gate does, and touches only runs in a forbidden band over 3.5 m long. It moves the floor of the room on each side half the way to the nearer legal band, by dents the plan lays (`plan.setDents`): a dent is full at the ledge and fades over 8 m into the room and 3 m along the ledge, so a moved stretch never drags the legal stretch beside it. Rooms the graph holds apart never come down to a climb, and a planned drop stays a drop. Its last two rounds also class the ground with every link laid, as the gate does, and lower each ledge out of a trap to a climb, or raise it to a wall where the graph holds the rooms apart. The round that reads best stands. Nothing within 4 m of anything built moves, nor a swamp's floor under its water. The joined bake starts from the slabs bake's dents.
- **Then the bake heals** (`v16-ledges.mjs` `heal()`): it reads the graph over the built ground, and wherever a planned way pinches under 2 m wide it drops the dents and the relief there and brings floors near that height to one ramp of at most 0.4.
- **The gate walks every ledge.** It fails on any run in a forbidden band (1 to 1.8 m, 2.5 to 4 m) longer than 5 m, or one that is not a transition between two legal bands.
- **The walk code changes to the new physics:** `scripts/v15-ground.mjs` climbs 1 m (from 0.9) and survives 3 m (from 4.2). The game client's movement (`systems/v5-client.md`: 2.5 m harmless, 2.5 to 3 m minor damage) needs the same change. That is outside the terrain, so I leave it to whoever owns the client.

**Effort.** About 3 hours.

## The slope band [1] (settling C84)

**Where it is placed and enforced now.**
- **Layer 4.**
  - Land too steep to walk is rock. Rock is cut into trails that climb at most 0.3 (17 degrees), or into rooms that ramp across the fall line at the biome's gmax.
  - Floors crown within 5 m of a ledge to at most 0.42 (23 degrees). A coast floor is held under the bank: the heightmap's shore with its slopes cut back to the same 0.42, out to 60 m from the sea, on one lattice for the whole island. A room that stands over the bank is split there into two, as is any room a trail or channel cuts into parts that touch over less than 3 m (6 m in a swamp, `plan.js` JOIN): the graph holds a room as one place, so every part a walker cannot reach from the rest needs a room and a border of its own. A floor is never laid under ground the heightmap has dry near the waterline: it is raised to 0.5 m, or to the land itself where that is lower, so the coastline stays where the heightmap crosses sea level (`tmp/v16/p-shore.mjs`: 0 ha flooded, 0.09 ha made dry in inland hollows).
  - Rooms meeting nearly level lean together over the last 3.5 m.
  - Sand stands at 0.27 behind a crest, and at 0.65 (33 degrees) only on a slide.
- **Layer 5.**
  - A face leans back at most 0.95 per metre of depth (46 degrees), so a face is never in the band by its lean.
  - Relief stands out at most 0.7 per metre below the rim.
  - The rounding where a face meets its floors, 0.2 m at the rim and 0.3 m at the foot, leaves thin strips in the band at every lip and foot. The gate lets these stand: floors' edges are 0.51% of the land, walls' feet 0.38%.
- **The walk code** stands on nothing steeper than 30 degrees.
- **The gate** measures the end-result top floors. On v15 joined, 0.73% of the land is in the band, and 440 faces are over 12 m². It reports these but does not stop the bake.
- **Not enforced:** natural rock and the land layers' own surface. Natural rock keeps world.js's ground (butte talus, broken canyon walls, coast), which layer 4 does not reshape. I expect most of the places he sees are there, but I have not checked them against his eye: two cams would settle it.

**v16.**
- Natural rock takes the wall profiles below. In them, a slope that would sit in the band is a blocky rubble apron instead: jumbled blocks whose tops are flat and whose sides stand over 45 degrees. That is not a plane at 35, and not a level-set terrace.
- Jitter on a face may leave band slopes in patches too small to stand on, under about 4 m² (C84, agreed).
- The gate's limit, on patches larger than that, then stops the bake.

## One-way slopes [4]

The planner lays slides in every biome, 6 ± 2 per sector, each a planned one-way edge drawn amber, at 30 to 45 degrees (the band's one exemption) from a room 4 to 15 m above another. They go where they save the longest walk back down, so each one makes a loop. A slide is a ribbon (below): it leaves the rim at 41 degrees and eases to 32, 3 to 6 m wide and hollowed 0.2 m down its middle. The planner tries 14 curves at each spot and takes the most curved that fits, and none that strays from straight by less than 9% of its length. It wears loose ground of its biome on top (`paint.js` SLIP: leaf litter, scree, mud, sand, packed snow). Sand's slip faces are slides too.

## Ribbons

A ribbon is a slab laid along a curved line, with a ragged edge, a slight roll and steep battered sides, so it reads as a spur of the cliff it leans on and not as a ramp of earth. The plan has two kinds, both in `plan.ribbons`: slides (one-way) and ramps (two-way, under 17 degrees, up to 5.2 m tall and 22 m long). A ribbon has a room of its own, so the graph, the ledge cleanup and layer 5 treat it as any other floor; layer 5 gives its sides a batter and keeps relief off its line.

A ramp is a link like a ladder or a tunnel, priced below a ladder, and goes wherever two lands lie within 5.2 m and it can be fitted with the least earth moved.

**A level border is counted only where it can be walked.** Two floors at one height do not make a way: the border may be a corner where four rooms meet, or a neck 2 m wide beside a fall. The planner tests a lane 3 m wide and 8 m long at each sample, moves the gate to the levellest one that passes, and calls a border with none tight. A tight border joins nothing in the plan, so the rooms behind it get a ramp, a tunnel or a ladder; in a swamp they get a crossing over a channel. The graph still draws a way over a tight border if the built ground has one.

**Nothing is left stranded unseen (`plan.js` MEND).** Once the floors are final the planner walks them on a 2 m lattice, through every ladder, bridge and tunnel. Each piece of 100 m² or more that it cannot reach from the start, bare rock and offshore islands aside, is joined by the first of these that fits: boards up to 18 m, a ramp, a ladder. Each is an ordinary planned link, in the graph like the rest.

## No repair ramps [8]

**Now.** The four cams he gave:
- **Cam 1** is a repair fill: from 181, 70, -582 to 230, 46, -617, 61 m long, falling 24 m. The cam looks straight down it.
- **Cams 3 and 4** each have a short fill 30 to 40 m off what they look at: from -253, -380 to -242, -384, and from 1305, 596 to 1314, 601.
- **Cam 2** has no fill within 60 m. I have not yet found what it is; a steep room laid as a ramp across the fall line is the likely one.

The fills follow no edge because the repair lays them after planning, straight from a trap to the nearest ground that lets a walker out. Nothing draws them.

**v16.** The repair stage goes. Under graph authority, ground a walker can drop into alive but not leave is a planner fault, met in layer 4:
- an edge out (a path, ladder or slide), drawn and gated;
- or a lip raised so it cannot be dropped into;
- or the drop deepened past 4 m.

The plains, which strip relief, go with it.

**Effort.** About 1 hour, once the graph is the plan's.

## Outlines, wall profiles and straight walls [5, 6, 7, 16]

**Now.**
- Slab outlines are warped Voronoi cell edges: straight runs between kinks.
- Layer 5 gives each room's face one lean per biome, mean and spread, pivoting about one point of its height. It lays octaves of relief on it:
  - bulge, strata, flutes, blocks, bow and bite;
  - crags in three octaves (9, 4.2 and 1.9 m wavelength, at 1.3, 0.8 and 0.4 m).

  So **octaves are applied**, but they are small against a 10 to 40 m wall. They are held to 0.4 m at the rim and foot, which is why lips read sharp and unbroken.
- Natural rock gets no lean and no notches at all.

**v16.**
- **Octaved outlines (layer 4).** Every lookup of which room owns a point (`plan.owner`, the one function field and ground both read) warps its point by three octaves, about 40 m by 6 m, 12 m by 2 m and 4 m by 0.7 m. Borders then wander at every scale. The smallest octave is kept under half the narrowest corridor, so it does not make necks.
- **Wall segments with profiles (layer 5).** A wall is cut along its length into segments of 8 to 40 m, the cut points set by noise. Each segment takes a profile from its biome's palette, blended into the next over 4 to 6 m. A profile is one function: how far out the face stands at each fraction of its height. The existing octaves are laid over it, larger. A crag octave of wavelength 9 m and 1.3 m is ridged noise whose bumps repeat about every 9 m across the face and stand up to about 1.3 m in or out. v16 adds two larger octaves, at about 20 m by 3 m and 40 m by 5 m, and about doubles the three there are. Most cliffs then break up at the scale of a building, not only at arm's length.
  - The 0.4 m hold at the rim goes, except over an edge corridor, so the lip is where the jitter is strongest.
  - Rims get their own profile per segment: rounded, chipped (bites of 0.5 to 2 m) or crenellated. Edge corridors stay protected.
- **The catalogue**, with the biomes that use each:

| Profile | Cross-section | Biomes |
|---|---|---|
| Plumb | sheer, rare | coast, snow |
| Batter | leans back 60 to 80 degrees | all |
| Overhung lip | undercut top, rim jutting 1 to 3 m | canyon, forest, coast |
| Undercut foot | hollow alcove at the base | jungle, desert, coast |
| S-curve | bellies out mid-height, in at the top and foot | forest, jungle, desert |
| Reverse S | waisted mid-height | canyon, snow |
| Rubble apron | jumbled block apron, rugged vertical over it | canyon, snow, forest |
| Stepped | 2 or 3 sub-ledges too narrow to stand on | canyon, snow |
| Caprock | sheer hard band over a 55 to 65 degree softer slope | canyon, desert |
| Fluted | organ-pipe grooves 1 to 2 m deep | snow, jungle |
| Slump block | a block leaning off the wall behind a crack | canyon, forest |
| Flatirons | tilted strata plates | canyon, desert |
| Tafoni | honeycomb hollows | desert, coast |
| Hoodoo fringe | rim broken into pillars | canyon, desert |
| Rockfall scar | fresh concave scar over a debris fan | canyon, snow |
| Domed | sandstone roll-off at the top | jungle, desert |
| Frost-shattered | angular, wedge-cracked blocks | snow |
| Root bank | earth bank with exposed roots under a turf lip | forest, jungle, swamp |
| Columnar | hexagonal columns | coast, snow |
| Chimney | a vertical cleft into the wall | canyon, snow, jungle |

  Natural rock and buttes take the same segments, so no two butte faces share one profile.
- **Straight-wall detector (layer 5, fails the bake).** It runs on the built lattice and catches two kinds of wall:
  - **straight vertically:** a face column whose offset over 6 m or more of height fits a line within 0.15 m RMS;
  - **straight along:** a rim or foot line with a 12 m or longer run that fits a line within 0.2 m.

  It lists cams. The thresholds are tuned on his three cams so that all three fail.

**Effort.** About 5 to 6 hours, the largest part.

## Rot [3]

I have not yet looked at his three cams. The likely causes are layer 5's undercuts (overhangs, bites, blocks), two of them cutting a thin ridge from both sides, and chasm and tunnel bores.

**v16.** A pass in the field's window removes any solid piece not joined to the ground under it (floating rocks). It fills or cuts any piece thinner than about 1.5 m (necks). The gate counts both and fails on any.

**Effort.** About 2 hours.

## Coast [11]

**v16.** Near the sea, a slab floor keeps the coast layer's own detail: the coast layer minus a smoothed copy of it, added back on top of the room's plane. The detail fades out near nodes and edges, so paths stay walkable. Rocks and inlets come back, and the sea line becomes the coast layer's again. Anything standable this leaves near a path falls under the graph check, which either takes it into the room or walls it off.

**Effort.** About 1.5 hours.

## Biomes [9]

**Now** (seed 1):

| Biome | Share of the land | Standable (ha) |
|---|---|---|
| forest | 19.1% | 109.6 |
| desert | 19.1% | 90.7 |
| canyon | 17.4% | 66.4 |
| jungle | 16.2% | 73.0 |
| snow | 16.0% | 67.8 |
| swamp | **12.2%** | **25.8** |

Swamp is underrepresented: about two-thirds of an even share of the land, and a quarter of desert's standable ground, since deep water is not stood on.

Why patches stretch: each sector's six patches grow together. A patch's priority is its biome's fit to the land minus 0.8 of its distance from its seed, so fit dominates and a patch follows contour bands. A swamp stops growing at ground more than a set rise above its seed once it has its even share.

**v16 (layer 2).**
- Desert and swamp weigh distance from their seed about 3 times as much as now. Forest, canyon and jungle keep today's weight.
- A swamp seeds in its sector's largest basin and may rise further before it stops.
- Desert and swamp are equal in their challenges, so the aim is balance: each within about 2 points of an even share of the land, neither tipped over the other.
- The gate checks compactness (4πA/P² of each desert and swamp piece) and each biome's share.

**Effort.** About 1.5 hours, plus a re-bake of every layer.

## Path width on hills [10]

**Now.** Steep ground is cut into trails across rock (5-cell rooms) and rooms that ramp across the fall line. Both come out as runs of about one width up a hill.

**v16, two ideas I recommend together:**
- **Landings:** on a climb, every 15 to 25 m of rise, a wide floor 20 to 40 m across where the switchbacks rest, reading as an open room.
- **Widths drawn from a spread per biome:** most around 8 m, about one in five over 20 m. A hill room merges with its neighbour of nearly the same pitch when both are under 20 degrees.

**Effort.** About 2 hours.

## Mesas [12]

**The ask:** more mesa tops reached by the graph. The tops are already there; the planner leaves many of them out as too remote or hard to reach.

**Now.**
- A top is joined only by a span from a neighbour at its stratum: no trail climbs a sheer 30 to 60 m wall, and no ladder reaches it.
- Most of the 34 inland lands left cut off in v15 are such tops.
- Ledges wound round a butte were tried in v15 and taken out, as stacked cakes.
- The bridge at cam=962,138,414 joins two tops of 7 and 8 cells at about 120 m, neither joined to the start. Layer 4's first joining pass (`plan.js` "for (let pass = 0 ...") joins any two separate lands by any link cheap enough for the smaller one's size (C81's WORTH), whether or not either leads to the start. So two cut-off tops get a rope between them and nothing else.
- The tunnel beside it is a separate shortcut, 47 m through the mesa's foot at about 70 to 80 m, between two rooms joined to the start.

**v16.**
- **A link stands only if, once all links are built, it is on ground joined to the start.** Links the first pass built between lands that never reach the main graph are taken out again, or never committed. The chain stage (C81) still builds through small lands on its way to the start.
- **Tall tops get ways up, from the wall profiles above:**
  - a **chimney**: a cleft in the wall holding a chain of short ladders with standable landings between;
  - a **rubble ramp**: a rubble-apron segment with one goat path cut up the wall above it, a single line and not a ring;
  - a **tunnel stair**: through the foot of the mesa, coming out on top, for the tallest.
- The planner picks the cheapest per top. With the chain rule, a row of tops strung by bridges needs one way up.
- The gate reports the share of mesa top area reached. I would aim for most, and you said some unreached is reasonable.

**Effort.** About 2 hours.

## Order and cost

1. Layer 2 (biomes)
2. Layer 4 (graph authority, ledge classes, slides, outlines, landings and widths, coast detail, ways up mesas, the repair gone)
3. Layer 5 (edge corridors, wall profiles, ledge nudges, rot pass, straight-wall detector)
4. The gates

About 20 hours of work, plus bakes: about 40 minutes for slabs and 30 for joined each round. Every layer bakes as its own viewable version, as v15's did.

## Built, and what is left

Built on seed 1 (`src/v16/`, `scripts/v16-*.mjs`, `scripts/check-v16-walk.mjs`; commands in `_STATUS.md` "v16"), with the gate's numbers on the joined layer:

- **Biomes (layer 2).** Shares forest 17.9%, canyon 16.7%, jungle 17.8%, desert 17.4%, swamp 14.4%, snow 15.7%. Compactness, area-weighted over pieces of 200 cells or more: desert 0.277, swamp 0.332 (gate floor 0.25). Forest now lies in pieces in seven sectors (the largest 40 to 93% of it), which the gate lists. The biome move reshapes the land, so several of his v15 cams (rot, angular, linear, linear2, smooth, smooth2) now stand inside desert or canyon ground and frame nothing they framed before (`tmp/v16/shots/`).
- **The graph is the plan's.** `scripts/v16-graph.mjs` draws nodes and ways from the plan and checks them on the built ground. 7945 nodes, 7154 main; 12,444 two-way ways, 16 drops and 60 slides one-way. Before the planes are final a border counts only where both plane floors stand 0.5 m clear of the sea (`plan.js` DRY); once they are, the planner measures it on the floors as `column()` lays them, beach and all, down to 0.25 m (WET, by the walker's 0.2 m sea line), and a swamp channel's border where its channel has died out. Measured on planes alone, 40 shore borders were never measured and their rooms joined round by the beach where the plan held them apart.
- **No repair of links:** a bridge, tunnel or ladder stands only if it ends on ground joined to the start. The planner's mend and the bake's heal (layer 4 above) join slabs, with short ramps and raised floors, before the graph is drawn.
- **Ledges.** The plan's classes, settling and trim (layer 4 above) put most ledges in a legal band before any cleanup; the cleanup then works on long runs only (5 minutes on slabs, 53 on joined). By the gate, slabs: 12.9 km in the forbidden bands, 5.8% of ledge length (v15 33.4%), 81 runs over 5 m (0.5 km), the longest 12 m. Joined: 15.5 km, 7.5%, 105 runs (0.7 km), the longest 12 m at 1180,968. What is left is short: spans where a ledge passes from one band to the next, corners of three rooms, and rims.
- **Slides in every biome:** 64, 60 of them built, 5 to 8 per sector (the gate asks 6 ± 2). 55 of them have 1 to 9 m² over 45 degrees.
- **Layer 5:** a plumb corridor at every open border, two larger crag octaves (40 m by 5 m, 20 m by 3 m), and relief at full strength up to the rim of walls over 3 to 4.5 m. Every limit on the relief grows by the metre, with height, depth and distance, and never switches (`field.js` `lim`): a limit that starts at a floor's height cuts a tread into each wall about it, which sand and snow then pick out as stripes. No block or crag stands out more than a fifth of its own size, and the mesher turns over a lone lattice point most of whose neighbours lie on the other side of the face (`nets.js`), since relief that is steep in several layers at once breaks a face into holes a cell wide. The gate reads the field without that last step, so its walls differ from the drawn ones by at most a cell. A ledge low enough to climb or drop keeps within 0.25 m of its plan line, beside a cliff too, so relief does not push it out of its band. The tiles drop any piece of rock joined to nothing (`nets.js`), except one a tile's edge cuts. A face rounds into its floors over 0.2 m at the rim and 0.3 m at the foot. Faces across a cleft each keep within half the gap less 1 m, so they do not fuse into a bridge.
- **One island in every engine.** The bake runs in node, and the browser builds the ground near the camera itself from the same plan, so the plan must come out the same to the last bit in both. `Math.sin` and its kin round differently from engine to engine, and the planner's searches turn that into other slides and ramps, drawn where the graph and the gates know of none. `src/v16/num.js` has the replacements, `scripts/check-v16-num.mjs` refuses the originals, and the plan's signature covers every slide and ramp, so the viewer's "stale" note shows a mismatch. `Math.hypot` and whole powers came out the same in node 26 and Chrome 159 and are left as they are; the Quest browser is unmeasured (`tmp/v16/plan-same.mjs` compares two engines).

**Open faults (joined).**
- **Layer 5 still moves the graph,** and the bake says so (FAIL: found, off): 33 crossings of shut borders walked (slabs 28), and 3260 m² in 47 rooms reached but not in the graph's main (slabs 2854 m², 33 rooms). Both layers have 32 open borders with no clear way across, 12 of them level swamp borders.
- **Traps: 0.29% of the land, 353 places** (slabs 0.06%, 49), most of them in canyon (144) and jungle (99): layer 5's relief makes them faster than the trap rounds cure.
- 5 built things have no clear way 2 m wide on from an end: ladder 811,534; plank 911,-301; ropes 188,-79, 89,189 and -583,69. Two planks end at or under the water: -24,-607 and 329,489.
- Faces in the slope band: 0.73% of the land, inside the gate's 1%, but 488 are over 12 m², the largest 228 m² at 862,343.
- Main ground 91.79%, apart 7.92%: offshore islands 41 m or more across the sea (the largest 74,968 m², a forest near 424,-1391), mesa tops 20 to 90 m up, and scraps under 400 m².

**Not built:** landings and biome widths on hills, coast detail, ways up mesas, the wall-profile segments and their catalogue, rim profiles, the rot pass, the straight-wall detector, the band-patch limit (C84) as a failing check, and the mesa-top share.
