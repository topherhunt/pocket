# Paths v11: layers 4 and 5

The plan for v11's path layer and the cleanup after it. **Planned, not built.** It replaces v10's rooms, carving and repair (`15-terrain-v10.md`), which v11 still runs as its `joined` layer. Layers 1 to 3 are `16-terrain-v11.md`. The rulings it answers are in `00-requirements.md` World and rooms: "v11's layers reviewed", "v11c reviewed" (the economy), "All walkable ground on the mainland is joined", "Bridges and ladders are costly human works", "Every way on the pathability graph looks walkable", "Walkable and unwalkable ground read apart", "More slides". Where this doc gives a figure Topher did not set it says **proposed**; every figure, his and mine, is a rough guess to tune in theory and then by what the planner buys.

## The shape of it

1. **The land comes first and is never replaced.** Layer 4 reads layer 3's ground and changes it only by adding a smooth displacement. Nothing lays a plane, extrudes a wall or sets a height outright. That is the lesson of the coast brush (`16-terrain-v11.md` "A brush that sets the height draws its own outline") applied to paths.
2. **A node is a place on the land**, a point with the ground it speaks for. It is not a fitted plane and has no height of its own.
3. **Route first, sculpt second.** The planner decides the whole network on the land as it stands, pricing what the sculptor would have to do. The sculptor then builds what was bought.
4. **One economy** prices the sculpting, the built works and the earnings, so that "is this ladder worth it" and "how wide is this path" are the same kind of question.
5. **Buying, not repairing.** Places are candidates with a value, ways are candidates with a price, and the planner buys the network with the best value less cost. Nothing is joined afterwards one ladder at a time; what is not bought is not a room.

## Layer 4, stage by stage

### a. Read the land (`walk`)

The planner reads `T(x, z, 'coast')` on a 2 m grid over the land and 40 m of sea round it, with octaves down to 6.4 m (v10's plan read a 16 m grain and so never saw an octave under 51 m). Per cell: height; slope, as the steepest fall over 4 m (`tmp/v11/slopes.mjs`' measure); biome and sector; water (sea, or inland water and its depth).

Ground classes: **open** under 15 degrees, **walkable** under 25, **slide** 30 to 45, **steep** over 45. Sea is never walked and never crossed by wading. Inland water under 1 m is waded.

A **piece** is a connected stretch of walkable cells that holds a 2 m circle everywhere it is counted (the clear-way rule). Pieces are what the land offers for nothing, and the island's ledger of pieces, by area, is the first thing to look at: it says how much of the joining is free and where the hard joins are.

### b. Candidate places

A place stands for a **room** in the sense of the 2026-12-11 ruling: thousands of them, a few metres to 100 m of open ground, zero or one point of interest each. Its ground is the walkable cells nearer to it on foot than to any other bought place.

Candidates come from four sources, all **proposed**:
- **On pieces:** a blue-noise scatter at 20 to 40 m, tighter where the ground is busier (canyon, jungle, snow) and wider on desert and swamp, each moved to the gentlest spot within 8 m. About 6,000 on the mainland.
- **On steep ground:** in every 40 m block more than 40 m from walkable ground, the spot where a 2 m shelf would be cheapest to brush. These are the ledge candidates, and with the empty-region earning below they are what pulls paths onto big walls. No cliff is broken up here: that is layer 2's work.
- **Features of the land:** each mesa top, karst top, summit and saddle of the land smoothed at 55 m, so the places worth standing on are always on offer.
- **Shores:** a landing on each island and at intervals round the mainland, for the Swim content.

A place costs nothing. It is bought together with the way that reaches it, which is how placement knows the cost of getting there.

### c. Candidate ways

Each candidate place gets candidate ways to its neighbours within about three spacings. A way is one of these kinds:

| kind | what it is | where it may stand |
| --- | --- | --- |
| walk | a route over the ground, brushed where needed | anywhere but sea; wades inland water under 1 m |
| step | a lift of 0.5 to 1 m on a walk | not so often or so evenly that it reads as stairs: at most one per 10 m of way (**proposed**) |
| bridge | log (short gaps), plank (short, and swamp water; jointed past 6 m), rope (long, sagging), rock arch (canyon and jungle) | both ends anchored on ground of a walked room or path; hitboxes of two bridges never touch; swamp planks 0.2 to 1 m over the water |
| ladder | leans on a ledge | against a face of 60 degrees or more, never cut into the ground, never standing in water, at most about 8 m |
| tunnel | a bore through rock, meandering, varying in width and height | 2 m wide and tall at least; short |
| slide | 30 to 45 degree ground walked down only | see "Slides" |

**A walk is routed in two steps.** First in plan, by a least-cost search over the 2 m grid in which each step is charged the bench the brush would have to cut there (from the cross slope) and a climb steeper than 18 degrees is charged the regrading it would take, so a route crosses a steep hillside on the diagonal instead of going straight up. Then in profile: target heights along the found line, smoothed as the brush will draw it, as close to the ground as a 18 degree limit along the way allows (`profile` in `scripts/v12-net.mjs`, shared by the price and the brush). The profile is a clamp run forward then back averaged with one run back then forward, so it meets the ground at both ends and every way into a place arrives at the height the others share. A line whose ends lie further apart than 18 degrees allows is no walk at all: an end would miss its place by metres, and the price refuses it (a ladder or nothing joins them). The price of the way is the volume the brush would really move for that line and profile, not the search's estimate.

Bridges, ladders and tunnels are found by geometry: two walkable cells within reach, with a gap falling 3 m or more below the line between them (bridge), a wall between them (ladder), or rock standing 3 m or more over the line (tunnel).

### d. The economy

Prices, per item built:

| item | price | set by |
| --- | --- | --- |
| sculpting | $1 per m² per metre the ground is raised or lowered | Topher |
| bridge, any form | $2 × (10 + length²) | Topher (doubled 2026-12-15) |
| ladder | $28 × (10 + height²), 14 times a bridge of its length, at most about 8 m tall | Topher (2026-12-15: a 5 m ladder pays for about a 43 m square) |
| tunnel | $(40 + length²): a portal fee and a quadratic term | form approved ("quadratic like bridges"); the $40 is **proposed** |
| step | $5 | **proposed** |

Earnings:

| for | earning | set by |
| --- | --- | --- |
| ground under 25 degrees that a way newly reaches | $0.50 per m² | Topher; only ground gained counts |
| ground under 15 degrees beside a route | $0.50 more per m² | Topher; only beside a route |
| a shortcut: a way whose ends were more than 30 m further apart on the grid than by the way itself | $8 × (metres saved)^1.1 | Topher's form (2026-12-15: over 100 m, × 1); the floor and scale are v12's, tuned to the density targets (C76); a path's length counts a ladder at twice its height and a bridge at its length |
| a place in a region without one | more the larger the empty region | Topher; **proposed** as $0.05 per m² of land of any slope nearer to it than to any bought place, within 120 m |

**A shortcut is measured against the grid as it stands**, not against the size of what it joins: metres saved is the shortest path between the way's two ends over ways already bought, less the way's own length. A stub and a district earn alike for the same saving.

**What the prices come to.** A bench 2 m wide cut across a hillside of cross slope s moves `width² × tan(s) / 4` m³ per metre of way, and the falloff beside it about as much again.

| item | price |
| --- | --- |
| 100 m of 2 m way across a 10 degree hillside | about $35 |
| the same across 30 degrees | about $115 |
| the same across 45 degrees | about $200 |
| lowering a 3 m hump over 20 m of way | about $180 |
| bridge of 6, 10, 20, 30 m | $92, $220, $820, $1,820 |
| ladder of 3, 5, 8 m | $532, $980, $2,072 (two of 5 m, $1,960, undercut one of 8) |
| tunnel of 6, 12, 20 m | $76, $184, $440 |
| a 400 m² room newly reached | earns $200 |
| a hectare newly reached | earns $5,000 |
| a shortcut saving 100, 200, 500, 1,000, 2,000 m | earns $158, $339, $931, $1,995, $4,275 |

**Width falls out of the prices.** Widening a bench by one more metre costs `width × tan(s) / 2` dollars per m², and a square metre brought under 15 degrees beside a route earns $1, so a path widens until its width is about `2 / tan(s)`: 11 m on a 10 degree slope, 5.5 m on 20, 3.5 m on 30, and the 2 m minimum from 45 degrees up. Paths open into clearings where the land is easy and narrow to a ledge where it is not, with no rule saying so.

**What a ladder or bridge must reach.** A 5 m ladder ($980) pays for 1,960 m² of sloped ground newly reached, a 44 m square, or for a shortcut saving about 525 m; a 10 m bridge ($220) pays for a 21 m square, or a shortcut of about 135 m. So a carved slope wins wherever one is possible, and ladders stay rare. v12 does not pay the open-ground earning beside a route at all (Topher's "a flat 31 m room paying for a 5 m ladder is too cheap"), so a work earns only by what it newly reaches, each place there worth $0.50 per m² of its walkable ground and $0.05 per m² of the steep ground nearest it within 120 m, or as a shortcut; the dead-end rule below stands beside that.

**The dead-end rule.** With those two barred, price alone keeps ladders from small dead ends. A bridge to a 21 m square room still pays, and the standing ruling forbids it ("never across a chasm to a dead end"; a bridge "should need to connect to something significant"), so that rule binds beside the price for both: a ladder or bridge is bought only if what it newly reaches holds 5 or more places, or it earns as a shortcut. Small pieces behind a wall or a gap therefore stay unbought and go to layer 5 as cut-off islands, which is what C72's ruling wants of them.

### e. Buying the network

One mainland grid, bought in three rounds and an audit.

1. **Join pieces.** Start from the largest piece. For every piece not yet on the grid, find the cheapest chain of candidate ways to it from the grid (a search over places, so a chain may run by ledges and smaller pieces on its way) and its net: the ground it gains at $0.50 per m², its places' earnings, less the chain's price. Buy the best net, then price the rest again, since a bought chain brings other pieces nearer. Stop when no join nets more than zero. Pricing whole chains is what stops the planner refusing a valuable region because the first step toward it loses money.
2. **Fill in places.** On the grid's own ground, buy each candidate place and ledge whose earning (its empty region, the ground it gains, the open ground beside its way) exceeds its way's price, best first, re-pricing neighbours as the empty regions shrink.
3. **Add loops.** For each unbought way between two bought places, the net is its shortcut earning less its price; buy the best and measure the distances again before the next. This is what makes the graph "highly cyclic", with "several different routes to get from any A to any B", and where most bridges come from.
4. **Audit.** Each way bought as a shortcut is measured again against the finished grid without it, and dropped if it no longer pays; repeat until none drops.

**The order of purchases** (Topher, 2026-12-15: the money should not depend on it). The planner is a fixed rule, not a learner, so it cannot game anything; the danger is that a greedy order happens to lock in a worse graph. The reach earnings are order-free already: each square metre is paid once, so a given final grid earns the same however it was built. The shortcut earning is not: a 600 m saving and then a further 300 m earns $1,666 between two ways, while the better way bought first may leave the other never worth buying. Best-first buying with re-measuring, and the audit, make the result the graph and not the sequence; a gate (below) runs the purchase under shuffled tie-breaks and checks that the money and the grid's length agree within 5%. Exact order-independence would need each purchase to earn the gain in one value of the whole grid, which his formula, being per way, is not; **proposed** to keep his formula and hold the gate.

**The dial** is the shortcut earning's floor and scale, tuned without renders to Topher's density targets: 1 to 10 bridges and 0.5 to 2 ladders per biome patch per sector (a patch: one biome's mainland ground in one sector, 1 ha or more; seed 1 has 60). Joining needs no dial on seed 1: its mainland is already one piece on foot, so every work is bought as a loop. What the sweep bought over the 60 patches (`tmp/v12/dial-probe2.mjs`, on v11d's land):

| floor, scale | bridges | ladders | tunnels | km of ways |
| --- | --- | --- | --- | --- |
| 100 m, × 1 (as ruled) | 1 | 0 | 3 | 255 |
| 100 m, × 5 | 10 | 18 | 16 | 270 |
| 50 m, × 6 | 21 | 53 | 27 | 336 |
| **30 m, × 8 (v12)** | 37 | 77 | 40 | 403 |
| 20 m, × 10 | 38 | 108 | 56 | 482 |

The sweep ran on v11d's land before the brush and the walk-profile refusal. The v12 bake at 30 m × 8 buys 19 bridges (2 log, 14 rope, 3 arch), 53 ladders, 35 tunnels and 344 km of ways: ladders 0.88 a patch (24 of 60 patches in band), bridges 0.32 (17 of 60). Bridges stay under the band because the land offers few short gaps between distinct places: of 758 candidate bridges in the sweep, 9 were 8 m or shorter and 11 crossed water. With the dead-end rule off the bake buys the same works, so on seed 1 that rule binds nothing. Bridges reach their target only on land with more gaps, which is the canyon's to make. The bake prints the densities with every run (`report.json`). ROCK, the multiplier on cutting ground over 45 degrees, is 4; 4, 15 and 40 bought the same network.

**Gates on the grid are not placed here.** The game progression planner later puts quest gates, condition gates and difficulty gates on the grid's ways; layer 4 only guarantees one grid.

### f. Sculpting

Layer 4's ground is `T(x, z, 'coast') + Δ(x, z)`, where Δ is a smooth displacement stored at 1 m near the ways and zero elsewhere. Because only Δ is stored, every octave of the land rides on top of it unchanged at any mesh grain: this is how the brush keeps "the existing micro elevation bumps".

- **The brush** (`scripts/v12-sculpt.mjs`, one pass). At each metre along a bought way it has a target height (the profile from stage c, carrying a cross tilt of up to 6 degrees, so a tread is never level) and a tread half width from 1.2 to 5 m, wider where the way runs across the slope. Where the ground already serves (under 15 degrees and within 0.15 m of the target) the tread is only held: it keeps its height and no other way's bank may carve it. Elsewhere Δ moves the ground's broad shape (a 5 m box) to the target across the tread and lets go over the banks beside it.
- **Where ways meet.** A tread point takes the target of the nearest centre line alone; averaging two ways at different heights makes a ledge on both. The treads are then relaxed as one surface: each point becomes the midpoint of its two 18 degree envelopes, which leaves a surface already held to 18 degrees as it was and smooths junctions and crossings. Neighbours more than 45 degrees apart are separate levels (a way on a cliff top beside one at its foot) and the relaxation does not cross between them. Two ways that cross or run side by side at different heights therefore meet in a step one lattice point wide, a cube in plan and section. A last pass settles every step the brush made between two brushed points to 50 degrees, half from each side, leaving steeper ground the coast layer already had at its pitch (`settle`). On seed 1 this takes the brushed snow steeper than 60 degrees from 7.1% to 1.3% (the coast layer's own: 1.0%), and the steepest step along a way from 78 to 69 degrees, for 2.0% of way steps without 2 m of tread under 25 degrees where there were 1.4% (`tmp/v12/walls.mjs`). Ways packed this close are a fault of the network, which buys them.
- **Fine relief on the tread** is kept, and scaled down only where it alone would make the tread steeper than 15 to 25 degrees.
- **The slope band at the edges** (C66, C69). The falloff beside a way is where a brush would otherwise leave a face of 25 to 45 degrees. The radius is chosen side by side to avoid it: beside gentle ground the falloff is wide and stays under 25 degrees (the path's edge may curve up to 30); against steep ground it is short and the bank stands at 60 degrees, 45 in snow (whose paths are bordered by cliffside at 45), a legible break past which the mountain keeps its own slope. **Not built:** ridged octaves of half a metre to 3 m on a cut bank so that it is rock and not a slice, and the correction pass over the island that would move ground at and beside the ways still standing in the band, with the soft aversion to 18 to 50 degrees.
- **Sea level is fixed.** Δ never changes a cell between land and sea and is zero under the sea, so the outline gate holds through layer 4 and nothing can deepen the sea bed.
- **Built works.** Bridges, ladders and steps are objects set on the brushed ground, anchored at both ends. A bridge's form follows its role (Topher, 2026-12-16; `formOf` in `scripts/v12-net.mjs`): over swamp water a plank walk; 13 m or shorter and carrying less than the busiest 40% of traffic (shortest paths between 200 sampled places) a fallen log; up to 30 m between canyon, desert or jungle ground with 5 m clear under it a stone arch; otherwise a rope bridge. Every deck walks 2 m or more: rope 2 m, plank 2 to 2.4, arch 2 to 3, and a log is a trunk 2.45 to 2.85 m thick hewn flat to a tread 0.83 of that. A rope deck sags 3 to 6% of its span, less where the sag would take it under the ground (`sagOver` in `scripts/v12-paths.mjs`). Tunnels and rock arches are the only things a height cannot hold, so the 3D field (`field.js`, `nets.js`) is kept for those alone: solid under the brushed ground, less each tunnel's bore, plus each arch.

### g. Slides

One-way amber edges, on average 6 per sector, about 60 on the island, not strict. A slide is a stretch of 30 to 45 degree ground, nowhere steeper than 45, 8 to 40 m long (**proposed**), with walked ground at its foot. **Slides never count toward joined**: the three rounds above run without them, so the foot of every slide is already joined to its head on foot and no slide can drop you where you cannot leave. They are chosen last, the stretches that save the most walking downhill, no two within 150 m (**proposed**), and brushed only enough to hold the chute inside its band.

### h. Sea islands

Each sea island with walkable ground gets the same planner by itself: its own pieces, places, ways and purchase, a mini grid. No way crosses the sea, so an island is reached by Swim alone (**proposed**: this also rules out a bridge to an islet close inshore). The graph tags each grid with its island, its area and its places, which is what the progression planner needs to put "at least one (maybe 2-3) key progression items" on islands and to give the player "access to coastline near 3 islands" by the time progress needs Swim. There are no swamp islands: every swamp room is on the mainland grid, by wading under 1 m and by planks.

## Layer 5

### a. Cleanup

With the ground a height plus a displacement, a floating piece can only come from the 3D parts, and a thin neck only from a fin or a pillar. The pass:
- deletes every piece of mesh that joins nothing (the tunnels' and arches' offcuts);
- lowers any fin or blade under 0.5 m thick to the ground beside it;
- removes or thickens any pillar that stands more than three times as tall as its waist is wide (**proposed** measure of "thin-necked").

It is judged again by Topher once layer 4 is built, as he ruled.

### b. Cut-off pieces become islands

Every walkable piece the purchase left off the mainland grid, of 150 m² or more (**proposed**: room for one place), is planned and sculpted "the same way we do for actual sea islands": its own mini grid. Smaller scraps stay as land and are not rooms. The graph marks these grids cut-off and records what parts each from the mainland grid (a wall and its height, a gap and its width), so the progression design can decide which traversal ability reaches which. "Show paths" draws their nodes and ways **purple instead of blue**. The game content planner places optional treasures and hard wild creatures there, never NPCs.

## What the bake writes

`graph.bin`, read by the viewer's "Show paths" and later by the game's planners: places (position, biome, sector, grid, the ground each speaks for), ways (ends, kind, form, length, the line walked, one-way or not), grids (mainland, each sea island, each cut-off piece with its barrier), and for every bought item its price and its earning, so the viewer can say why a ladder stands where it does. Colours: blue for the mainland grid, amber for slides, purple for cut-off pieces. Sea-island grids are blue unless Topher wants them told apart. On `land` and `coast` the file holds the sector borders alone, so "Show paths" works before this layer exists.

**How the viewer draws it** (`view.js pathLines`, built): a line is 3 px wide within 80 m of the camera and 1 px past 100 m, so the graph does not drown the land from high up; whatever the terrain hides, line or disc, is drawn again at half strength, so a node under the ground is still found.

## Gates

Each measures the built ground, not the plan, and none is met by loosening it.

- **Waterline:** no cell changes between land and sea from layer 3 to 4 to 5, and the sea bed is layer 3's (`tmp/v11/outline.mjs`, extended).
- **One grid:** every place on the mainland grid reaches every other on foot without a slide; each island and cut-off grid likewise within itself.
- **Every segment:** each 2 m of each way, measured on the mesh at 0.5 m: its slope (above 20 degrees "almost never", 25 "very rare"), 2 m of clear unbroken surface, 2 m of headroom, nothing through rock or over air.
- **The band:** the share of ground on and beside ways standing at 25 to 45 degrees, slides excepted.
- **Works census:** for every ladder, bridge and tunnel, what it reaches and what it saves; none to a dead end under 5 places; no ladder in water or cut into ground; no bridge end unanchored; no two hitboxes touching.
- **Order:** the purchase run again under five shuffled tie-break orders; total money and the grid's length within 5% of each other.
- **Slides:** the count by sector; each under 45 degrees throughout, with walked ground at its foot that is joined on foot to its head.
- **No trap:** no survivable drop from any way lands on ground with no way out.
- **Loose pieces and necks:** none (`tmp/v11/floats.mjs` over the whole island, and a neck count, which does not exist yet).
- **By eye**, at Topher's cams for slabs, planes, sliced banks and ladders to nothing: the gate that decides.

## Build order

Each stage is baked under its own name and stays viewable beside the others. Sizes are agent hours.

| stage | layer | what Topher sees | size |
| --- | --- | --- | --- |
| 1 | `walk` | layer 3 tinted by ground class, pieces outlined, the ledger of pieces | 1 to 2 h |
| 2 | `plan` | the bought network over the unsculpted land in "Show paths", with every bridge, ladder, tunnel and slide marked and the unjoined report. The network can be judged, and the dial set, before any ground moves | 4 to 6 h |
| 3 | `paths` in one sector | the brush on one snow mountain and one canyon stretch, for his eye before it goes island-wide | 3 to 4 h |
| 4 | `paths` | the whole island brushed, works built, gates run | 3 to 4 h |
| 5 | `clean` | cleanup, cut-off islands, purple paths | 2 to 3 h |

`world.js LAYERS` becomes `macro, land, coast, walk, plan, paths, clean`. v10's rooms, carving and repair (`plan.js`, most of `field.js`, `scripts/v11-repair.mjs`) leave `src/v11/` when stage 4 lands; they stay runnable in `src/v10/` and `src/v11a/`. A layer bakes in about 2 minutes at 330 MB at the 4.6 km box. `scripts/v12-ground.mjs`, `v12-repair.mjs`, `v12-ladder.mjs` and `v12-graph.mjs`'s `graphOf` are v10's carving carried into v12; the bake calls none of them and takes only `boundsOf` from `v12-graph.mjs`.

## Open

- **A floor under the dial.** Topher ruled joining by reward, not "at any cost". Claude's suggestion, not adopted: if a piece over some size is still off the grid at the top of the dial, report it as a fault of the land for his eye instead of forcing a join.
- **What may pay for a ladder or bridge** (stage d): whether the open-ground and empty-region earnings count, and whether the dead-end rule stays beside the price.
- **Proposed figures awaiting a nod or the first report:** the tunnel's $40 portal fee, a step's $5, a place's empty-region earning, the dial's step and its "too much", the 150 m² floor for a cut-off grid, slide length and spacing.
- **Which abilities reach cut-off pieces** is not decided; the graph records each piece's barrier so it can be.
- **Rooms and districts.** A place is a room; how the per-room rules of the 42-room plan map onto thousands of rooms is still open (C59, `12-placing-the-game-on-rooms.md`).
- **Towns and villages** need broad open ground. The open-ground earning makes clearings where the land is easy, but nothing here reserves a town's site; that is the content planner's request to make of this layer.
