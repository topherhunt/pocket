# Terrain v7: every floor joined, bridges that go somewhere, a sloping snow crown

The generator in `src/v7/`. It is v6 (`10-terrain-v6.md`, which still describes the macro shape, the landforms, how rooms are cut, the solver, the analytic field and the viewer's tiles) changed to answer Topher's rulings of 2026-12-13 in `00-requirements.md` "World and rooms". Status: an experiment awaiting Topher's eye; nothing in the game reads it. v6 at commit `a0f6049` is the look to hold it against (`archive/v6-a0f6049-provisional-winner/`).

Run it: `npm start`, then `http://localhost:6271/v7.html` (`?w=<bake>` picks a bake other than `island`). Click to capture the mouse; WASD flies, space up, shift down, speed follows height over the ground. Re-bake after any change under `src/v7/` or to the repair stage: `node scripts/v7-bake.mjs island 1 [floor scan cache]` (about 4 minutes with no cache, most of it reading the ground). The gate: `node scripts/check-v7-walk.mjs 1 --cache <file>`. The cache is never checked against the code: delete it after any change to the terrain.

## The rulings and what answers them

| Ruling (2026-12-13) | In v7 |
|---|---|
| A bridge joins two stretches of several rooms, neither a dead end | Crossovers (`plan.js` `CROSS`): a span is built only where each end has at least 3 rooms and 8 cells within 140 m of walking, and the walk it saves is at least 3 times its length and 50 m |
| A bridge's ends feed into a path | `apron`: ground a walker can use straight off each end and to either hand, or the span is not built |
| Bridges have a rectangular hitbox and never touch | Everything built (ladder, tunnel, span, arch) reserves a rectangle with a height range; the plan and the repair stage refuse any that would touch another; the gate counts touching pairs |
| Fallen logs, rock arches | Spans by length, height difference and biome: log (to 17 m, near level, not in the desert), rock arch (9-32 m with 6 m of air under it, part of the terrain), plank walk (to 22 m), rope bridge (the rest); the repair stage lays more logs over gaps it finds in the built ground |
| Every walkable floor reachable from every other; ladders, tunnels, planks, logs, shallow water | The plan joins every standable room both ways (level border, ford, ladder, tunnel); the walk gate then reads the ground as built and the repair stage joins what the build left apart |
| Tunnels meander, with wildly varying width and height | A tunnel's line winds to either side by up to its `amp`; its half-width runs 1.4-4.8 m and its height 2.3-7.5 m along it (`column.js` `boreAt`) |
| The swamp is mazelike but reachable | Deep channels along most swamp borders; every linked channel is crossed by a plank walk, a fallen log or a bar of mud that is waded |
| No survivable drop into a place with no way out | The gate floods the built ground forward and backward from the start; a floor reached alive and never left is a trap, and the repair stage gives each one a way out |
| Snow: sloping cliffs, few sheer or concave ones, less walkable ground accepted | Scarps: 70% of the snow rooms seeded on a fall steeper than 0.6 are left as slopes of 50-62 degrees that nobody stands on, with ribs down their fall lines and no lean; 42% of the snow's cells are scarp |

Topher's review of v7 (2026-12-13) and the plan that answers it: `13-terrain-v8-plan.md`. C60 is settled against v7's rule: small remote pieces may stand cut off, and some regions are reached only by swimming.

## The plan (`plan.js`)

**Scarps.** A scarp is a room too steep to stand on. It keeps the fitted plane of its cells, steepened or eased into its gradient bounds, and is landed just above the highest ground its fall line runs onto, so a slide down it never ends on a lip or in a pocket. A scarp's ribs and gullies run down its fall line, so they never ease into ground to stand on.

**Joining.** After the solver, a border is open where its step is within 0.9 m or a linked channel is crossed. What is still apart is joined cheapest first: a ladder up to 16 m on the pair's lowest wall, where the wall is two rooms' and no third's, or a tunnel from the foot of a wall out to a room at about the height it left. Snow ground that only scarps wall in gets its way out through the scarp it shares most border with, turned back into a ramp across its fall line. Then ladders up to 42 m. A group still apart, of up to 24 cells and outside the swamp, becomes spires: rooms made too steep to stand on. A spire's ladders and tunnels are taken away with it.

**Swamp.** 60% of the borders between swamp rooms of more than two cells carry a channel 3.2-12.2 m wide: both banks sink to a shoal that is waded, and for 1-2.6 m either side of the middle to a bed that is not. Where the graph links two rooms across a channel, a plank walk or a log goes from bank to bank if the banks take one (3.5-22 m, aprons at both ends, no hitbox touched), else a bar of mud dams the deep. Channels die out where the land falls to the sea.

**Crossovers.** Span lines run from the rim of a ledge at least 5 m tall straight out over the low ground to another room within 3 m of its height, 8-45 m off; a pair of rooms keeps its five shortest lines, since the ground refuses about 70% (ends in their rooms, air under the deck, aprons, and no ground more than 2.5 m over the deck within 3.5 m of its line: a wall beside a deck stands out over it). Spare tunnels compete with them. They are tried in a seeded order; each one built shortens the walk for the next, and none stands within 18 m of another, so they do not bunch.

## The field (`field.js`)

The ground is the union of room prisms, each face pushed with depth by its biome's rock style, as in v6. What v7 adds:

- **Faces lean back.** A face leans about a point `BACK` of the way up it, so a batter mostly cuts its own rim back and leaves the floor at its foot. Scarps have no lean: standing back would cut a narrow scarp's crest down to a bench.
- **Beds and blocks dip outward** from their face, so the ledge left where one juts past the one above is too steep to stand on. Blocks are upright prisms cut into courses, none with a level top.
- **Scarp edges stay sharp.** No fillet at a scarp's crest or gully: a rounded one is ground to stand on that nothing leads to.
- **`calm`** falls to 0 where faces must stand plumb on their plan line with no relief: about a plan ladder, a tunnel mouth, and every plain. **`free`** falls to 0 in a neck, where faces may only stand back of their plan lines.
- **Arches** are added to the ground (a humped deck over an underside springing from the two walls) and **tunnels** cut from it; a column holds at most one of each. Past a mouth a tunnel's floor climbs, so the cut never trenches the ground outside.

## The walk gate

`scripts/v7-ground.mjs` reads the built field, not the plan: per 1 m column, up to 3 floors (a place the column passes from air into ground with 2 m of headroom), top down.

- **Standable**: a facet of the floor is flat enough (rise over run at most 0.8): the floor, one neighbour on each axis and the corner between them in one plane. One side per axis, so the lip and foot of a ledge count as the floors they are; the two columns straddling a knife-edge crest also count, which is where most slivers come from. Swamp floors more than 1 m under the water are too deep.
- **Core**: standable with level ground on every side.
- **Moves** between neighbouring columns: up 0.9 m (plus 0.3 per metre of run) onto standable ground only; down any drop within the limit. Ground too steep to stand on is slid down, never climbed. A safe drop is 3 m, a survivable one 4.2 m. Whatever the plan and the repair stage built joins its two end floors both ways.
- **States**: main (walked to and back from the start with no hurtful drop), one-way (left or reached only by a hurtful drop), trap (reached alive, never left), apart (never reached).
- **Places and slivers.** A patch of one state is a place if it covers 12 m2 or has 2 core columns; the rest are slivers: edges, creases and ledges under 3 m wide. The repair stage and `--strict` answer for places and for every trap; apart and one-way slivers are reported, not fixed. Whether a sliver counts as walkable ground is Topher's to rule.
- **Also checked**: every arch carries a deck with headroom the whole way over, every tunnel is open along its line, every built end stands on main ground, no two hitboxes touch.

`--at x,z[,half] --heights` prints the floors about a point (state, height, plan room); `--why` lists where the build departs from the plan.

## The repair stage

`scripts/v7-repair.mjs`, run by the bake and the gate on the ground as built, in this order:

1. **Plains.** A trap, or an unreached place, is stray when under 30% of it lies within 1.5 m of a standable room's plan floor: it is a bench the relief made on a face. Each column of it gets a plain (`plan.plains`, radius 2.5 m, fading over 3 m) where the faces carry no relief. Four rounds; the ground under each round's plains is read again.
2. **Necks.** Where a place lies within 9 m of main ground and about level with it, a neck (`plan.necks`) at the midpoint keeps the faces between from standing forward. A neck that joins nothing is dropped.
3. **Plan ladders with no ground at an end** (the built face covered the landing) are marked `off`: not drawn, not linked, their hitbox released.
4. **Props.** Every trap (lowest first) and every place (largest first) gets the cheapest fix that joins it to main ground: a ladder lying on the built face (ground under it all the way, air over it), or a log (to 13 m) or plank walk (to 20 m in the swamp) through open air, each clear of every hitbox. A ladder may stand inside a tunnel's rectangle where the rock under both its ends is solid. When a round joins nothing, ladders may run to 30 m and lie along a slope.
5. **Forced plains.** What no prop could join loses the relief about it, stray or not, and step 4 runs afresh (up to twice).

Plains and necks change the field, so they travel in the bake's `index.json` and the viewer hands them to its tile workers. Ladders and walks are props in the index.

## Measured, seed 1

**Plan.** 52,354 sites in 7,654 rooms: 6,488 stood on (median 5 cells, mean 7.3, 90th percentile 16, largest 163) and 1,166 scarps and spires. All 47,451 standable cells are joined in the plan. Of 22,328 borders, 8,251 are open: 7,165 level, 23 steps, 601 ladders (tallest 41.2 m, 138 over 16 m), 188 ramps across scarps, 274 swamp crossings. 142 tunnels (16-53 m, median 29).

| Biome | Rooms | Cells | Scarp cells |
|---|---|---|---|
| forest | 2,005 | 12,872 | 64 |
| canyon | 952 | 7,376 | 119 |
| jungle | 2,130 | 9,749 | 384 |
| desert | 406 | 5,821 | 6 |
| swamp | 603 | 5,582 | 0 |
| snow | 1,558 | 6,051 | 4,330 |

Scarps take 41.7% of the snow's 10,381 cells.

**Spans.** 124 crossovers over lower ground: 54 rope bridges, 33 plank walks, 10 fallen logs, 27 rock arches (11-47 m, median 24). 30 swamp channel crossings on deck (25 plank walks, 5 logs) and 244 on bars of mud. Of 1,601 crossover span lines and 2,509 tunnel lines tried, the ground refused 1,123 and 2,243; the dead-end, detour and spacing rules refused most of the rest. v6 had 414 spans under no such rule.

**Repair.** 1,601 stray patches under 5,232 plains in three rounds (1,498, 94, 9 patches). 65 necks joined of 235 tried. 6 plan ladders dropped for want of ground. 96 ladders and 108 logs and plank walks added. On the built ground: 691 ladders, 235 deck spans, 27 arches, 142 tunnels; 1,095 hitboxes, none touching.

**Gate.** 412.9 ha standable.

| Biome | Standable | Main | One-way | Trap | Apart |
|---|---|---|---|---|---|
| forest | 102.0 ha | 99.99% | 48 m2 | 0 | 49 m2 |
| canyon | 80.4 ha | 99.91% | 93 m2 | 0 | 601 m2 |
| jungle | 66.8 ha | 99.76% | 193 m2 | 0 | 1,425 m2 |
| desert | 79.6 ha | 99.99% | 68 m2 | 0 | 29 m2 |
| swamp | 33.0 ha | 99.94% | 1 m2 | 1 m2 | 202 m2 |
| snow | 51.1 ha | 98.50% | 296 m2 | 3 m2 | 7,380 m2 |
| all | 412.9 ha | 99.75% | 699 m2 | 4 m2 | 9,686 m2 |

No place is a trap, apart or one-way. What is left is slivers: 4 traps (1 m2 each), 3,189 apart, 246 one-way. No fault. `--strict` fails on the 4 trap slivers.

**Cost.** Bake 99 tiles, 1.64 M triangles, 23,735 trees, 40 MB; about 210 s (the ground read and repair take 200). The gate takes 205 s, or 100 s from a floor scan it is handed (`--cache`), at about 530 MB.

## Rejected

- **Mounds** (burying a stray bench under a banked or toothed heap): each mound made new standable crests and rings, so rounds did not converge (1,583 / 818 / 536 / 386 patches) and mounds buried the ends of plan ladders. Plains remove the relief that made the bench instead, and converge in three rounds.
- **A rounded scarp crest, and lean on scarps**: both leave level ground at the top of a slope that nothing leads to.
- **One span line per room pair**: the ground refuses most lines, which left 36 crossovers on the whole island.
- **A span beside a taller wall**: the wall's relief stands out over the deck and blocks it (3 of 46 arches, found by the gate's deck check).

## Known gaps

- **Four trap footholds, 1 m2 each**, at (-660, 476), (-347, 347), (472, -5) and (79, -473). Three are a single level node on a snow scarp whose slope runs out over a deadly drop; one is a mud foothold under a 0.6 m bank the gate's walker will not climb because the bank is too steep to stand on. Forced plains do not remove them.
- **Slivers are not joined.** 1.0 ha of standable ground (0.25%) in patches under 12 m2 with no level core is reported and left; three quarters of it is in the snow. Topher has since ruled that small isolated pieces may stand cut off (2026-12-13).
- **The gate does not see a slope that ends over a drop.** Its walker slides down ground too steep to stand on, and only ground that can be stood on is classed, so a scarp that runs out over a cliff with no foothold on it is not reported.
- **Ladders are many and some are tall**: 691, of which 138 plan ladders exceed 16 m and the tallest is 41 m, against "occasionally placing a ladder". The count is what joining every room costs on this land; `LADDER` and `TALL` in `plan.js` set where a tunnel is tried first.
- **Fewer spans than v6** (154 deck spans and arches against 414), because each must join two stretches of path and fit the ground. `CROSS`, `SIDE` and the five lines per pair are the knobs. Crossovers are thick in the jungle and canyon and thin in the forest and desert, where the ground has few chasms.
- **Snow still has sheer faces.** 58% of its cells are rooms cut as before; scarps show a sawtooth crest and ribs down their slope.
- **Looks unfinished**: bars of mud are rectangles, deep water is paler than shallow, a tall ladder is a bare run of rungs up a wall.
- **One seed.** No other seed has been baked or gated.
- **Quest 2 cost unmeasured**; nothing in the game reads v7.
- **The gate walks the sea bed** down to 0.6 m under the sea, so ground joined only through the surf counts as joined. With the walker kept out of the sea, 4.2 ha falls off the main ground: 2.9 ha of canyon (1.92 ha of it one region at (1022, 582), standing 22 m up inside cliffs), 0.5 ha forest, 0.4 ha jungle, 0.4 ha desert. Probe: `node tmp/v7/dry-coast.mjs <floor scan cache>`.
- **No swim gate**: every crossing is walked or waded.

## Scratch tools (`tmp/v7/`, not in git)

`stats.mjs` (plan tallies), `spots.mjs` (viewpoints on what a bake built, on each biome and on the whole island, as `shots.mjs` arguments), `shots.mjs` (stills), `routes.mjs <floor scan>` (walks across one of each built thing, and `gallery/states.png`, the gate's verdict as a map), `fly.mjs island <aerial | route name>` (clips), `gallery.mjs` (the page over `tmp/v7/gallery/`), `arch-why.mjs x z` and `arch-cols.mjs x z` (the rock and the rooms along an arch's line), `left.mjs` and `left-why.mjs` (what the repair stage could not join, and why), `cross-why.mjs` (where crossover candidates die, with `CROSS` overrides), `plains.mjs` (plain rounds), `near.mjs x z` (plan props near a point), `room.mjs`, `lad.mjs`, `col.mjs`, `sect.mjs`, `probe.mjs` (one room, ladder, column or section of the field).
