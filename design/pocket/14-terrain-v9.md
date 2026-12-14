# Terrain v9

The island generator that answers Topher's review of v8 (2026-12-13; rulings in `00-requirements.md` World and rooms, marked "on v8", C64 and C65 settled there). `src/v9/` is a copy of v8 (`13-terrain-v8.md`), changed as below; v8 stays runnable. Whatever this file does not mention (sectors, biomes, the macro, swamp channels and rivers, the repair stage, the viewer) is as v8's doc has it. Topher reviewed it on 2026-12-14: "workable", with six faults (rulings marked "on v9" in `00-requirements.md`). Each is answered below: bridges and ladders under Links, the canyon under Risers, the beach under The shore, the snow under Snow, the overlay under Running it. He reviewed those answers the same day (rulings marked "on v9, second review"; C66 and C67 settled) and v10 (`15-terrain-v10.md`) answers that review: v9 stays as it is here.

## What changed from v8

v8 left unwalked ground in three kinds, and the review rejected all three: plumb walls traced along cell outlines, planes tilted near 49 degrees, and smooth natural rock. v9 has one kind. **Everything is treads and risers:** every cell of the island belongs to a room whose floor is a tilted plane a walker can stand on, and every unwalkable face is the riser between two rooms, built by the field as broken rock.

- **No natural rock, no scarps.** A cell too steep for its biome (`ROCK`: forest 0.8, snow 0.62) is a **crag room**: one to five cells, grown after the trails are cut, a tread of its own on the mountainside. Steep ground in the other biomes is ordinary small rooms. `rooms.crag` marks crag rooms; `rooms.rock` is set only on the bare layers (`macro`, `land`), where each biome is still one natural-rock room. The `scarp`, `spire`, `jag` and `BEND` constructs are gone.
- **What nothing reaches is an isle.** v8 turned unreached groups of up to three cells into rock or a sloped spire; v9 leaves them standing as treads.
- **Flatter floors.** A room's tilt is capped per biome (`BIOMES.gmax`: forest, jungle and snow 0.24, canyon 0.22, desert 0.16, swamp 0.03), a steep ramp room at 0.3 and a trail at 0.32 (`TRAIL.grade` 0.3), all under the band's lower edge with room for the field's relief.
- **Border ramps** (`plan.js column`, `RAMP`). Where two floors stand within about a metre of each other at a border, each leans toward the other over the last 3.5 m. It is worked pair by pair, so a floor reads the same under a third room's face as beside it. A border is either walked with no kerb or a riser of more than about 1.3 m; nothing between is left to make a short 30-degree bank.
- **Risers** (`field.js`). Three rules keep a face out of the band:
  - *Relief lies along the face's normal.* A column reads its lean, flutes, bulges and blocks at the foot of the normal it stands on (the nearest point of the border between its two nearest rooms), so relief never changes toward the face. Relief that did laid a leaning face back to 30 or 40 degrees; this was most of the band on the first build.
  - *The cone.* Relief may stand a face out by at most `CONE` (0.7) a metre below its rim, and a face leans back by at most `LEAN` (0.62), so the steepest batter is 55 degrees. Ledges dip from the rim's line at 63 degrees whatever the lean.
  - *Creases.* Rim and foot are rounded over `RIM` 0.12 and `FOOT` 0.2 m, so a face meets its tread at a crease and not a curve through every slope between.

  A link needs its ground where the plan put it, so the field is calm (no lean, no relief, no cut-back rim) about a ladder, a tunnel mouth, and each end of a bridge or an arch: there a face stands plumb on its plan line whatever its style. Without that a canyon rim leans out from under its bridge.
- **Walls are styled per biome** (`field.js STYLE`), and the canyon's and desert's have three things the others lack. Their lean varies along a wall from an overhang to the steepest batter (canyon `lean [0.06, 0.62]`); a `bow` pushes the whole face out and in by metres over 46 m of wall, so it bellies and hollows in plan; and an `apron` banks rubble against the foot of about half of them, lying at `SCREE` (53 degrees) so it stays out of the band. Strata bands vary in thickness and may be missing along any share of a wall. v8 had these looks in its land layer and carried them into the rooms by `BEND`; v9's first build dropped `BEND`, flattened the land's slants and rubble into treads, and kept v8's riser style (plumb, in even beds and block courses), which is how the canyon came out as one extrusion repeated.
- **Paint follows the band** (`paint.js`): ground shows bare rock from 45 degrees and none under 28, and snow lies where rock does not, so colour says what the slope does. In the snow biome snow also clings in fields to faces up to about 70 degrees, so a horn's flank is white with rock showing through and only plumb rock is bare.

### The slope band

No face stands between 25 and 45 degrees (C64): up to 25 reads as walkable and 45 or more as not. It is a rule about faces. The macro and the land (`world.js`, the `macro` and `land` layers) are immune; the rooms layer is where it holds, by the caps above. Rubble banks, dunes and trails keep their shapes inside the walkable side (C65). The rule has a soft margin: 18 to 25 and 45 to 50 degrees are tallied too, so ground is not parked at the band's edge.

The gate measures it over every dry top floor of the 1 m scan, two triangles to the lattice square, by true surface area, and prints the share in 0-18, 18-25, 25-45, 45-50 and over 50 degrees for each biome. That table is information: a 1 m square that straddles a crease averages a floor and a riser into the band, and creases run for kilometres. What it faults is a **face in the band**: a square wholly in the band whose neighbour up or down its fall line is too, so the slope runs 2 m or more. Faces may take `FACE` of the land, none may pass `PATCH`, and the two margins together may take `SOFT`.

### The shore

`world.shore(x, z)` is still the height no ground may pass near the coast, but it is one cap blended across biomes, not one per biome: the choice of beach or cliff is a weighted mean over the patches near the point, so two biomes side by side on the coast share a profile and no plumb wall follows a patch border inland. Where the land behind stands high, the cap rises to meet it (`over`), so a coastal mountain climbs from the shore and is not sliced off at cliff height. **About half the coast is beach** (`BEACH`): a strand 3.5 to 10 m wide climbing to 0.9 m over the sea, then a slope of 0.08 to 0.2 a metre inland; the macro standing `STEEP` (34 m) over that slope makes a cliff whatever the noise says. Only the beach's slope (to 150 m inland) cuts a floor. Behind a cliff's crest, and inland of the ramp where the cap climbs clear of the land, only the sites are held to the cap: a floor cut to it there would lie at the cap's own pitch, 30 to 45 degrees.

A cliff no longer rises in one face. `shore(x, z, true)` is the **guide** the plan seats its sites on: a first shelf 2 to 9 m over the sea, along about half the coast up to 30 m deep (`shF`), and then a broken slope of 0.55 to 1.25 a metre up the cliff's whole height, varied along the coast. Rooms fitted to it stand as ledges with risers between. The cliff's line is pushed out to sea in bays of up to 9 m and ribs of 2 (`shW`), never inland of the first sites, which start 1.5 m from the coast.

**The sea is a neighbour.** Where a cliff stands, `plan.js column` adds the sea as room -1, its floor the sea bed and its border the cliff's line (`shore(x, z, false, sea)` hands both over and lifts the cliff's own ramp clear of the floors). So the waterline wall is a riser like any other, with the land's lean, flutes, strata and blocks, and not the cap's bare ramp, which read as an even skirt extruded from the coast's outline. Two things follow from that:

- The sea's border distance must run near one a metre or every push on the face shrinks, so `shW` dies out seaward over 24 m and the distance is divided by its gradient (`shG`).
- `field.js seaFoot` breaks the foot: in 9 m cells, about half stand out as buttresses of 0.8 to 3 m, each to its own height (1.5 to 12.5 m) with its top falling away at `CONE`, and one in five is a slot cut 2 m back.

A sea-owned column beside a cliff holds rock, so the paint gives it the land's biome and the gate's scan reads it; only open sea is skipped.

### Swamp at the coast

A swamp within 62 m of the sea is held behind a rim (`world.T`): ground 3.5 to 12 m over its water, ridged, 30 to 60 m wide, which the biome map hands to forest (`biomeAt`: swamp ground more than 2 m over its water is forest). The swamp itself starts about 33 m inland. The seaward side of the rim is ordinary ledged coast, so no flat swamp runs to a lip and drops off.

**No ladder stands in water:** the plan's `ladderAt`, the repair's ladder rule and the gate all refuse a ladder whose foot is under its swamp room's water. A pool that traps is let out by a plank walk or left as a trap for the gate to report.

**Channels die out on high ground** (`plan.js column`): a swamp channel fades where a floor stands 0.8 to 1.6 m over its water, since a bank that tall falling to the shoal in a wade's width stands in the band.

### Snow

The review: paths read as flat tilted planes, the mountainside as crossing straight lines, and tunnels were capped by flat-topped pillars. "Snowy peaks should be peaks", even at the cost of walkable ground.

- **Horns.** A crag room of the snow is not walked (`rooms.peak`, its slope of 1.4 to 1.9 a metre). A patch of touching horn rooms stands as one mountain: `plan.hornAt` is a raster of its height, climbed from the patch's rim at each room's own slope to the ridges where the climbs meet, so every flank is steeper than 50 degrees and the top is a point or an arete. The field adds roughness and, on the rim itself, a steep foot (the raster is 3 m and cannot place a rim). Beside a higher walked floor a horn climbs from that floor and not its own (`lift`): its own base there was a strip a walker dropped onto and could not leave.
- **Connectors.** Walked snow that only horns would join to the rest (20 cells or more) keeps the fewest crag rooms as treads, along the shortest chain of borders the solver can level.
- **Crowned paths.** Within `CROWN` (5 m) of a ledge a walked snow floor rises or falls toward it, to at most `TILT` (0.38 with its plane's own tilt), and snow's detail relief carries about half a metre more at 15 m and 6 m wavelengths, so a path has hills and dips and no straight edge. This reading of the ruling is conflict C66.
- **Risers.** Snow faces batter (`lean [0.52, 0.14]`: about 62 degrees) and their rims are bitten back by up to 3 m in 7 m scallops (`bite`), less along a trail.
- **Tunnel mouths.** The calm the field keeps round a mouth (no lean, no relief) ends 5 m over the bore, so the rock above a mouth is the mountain's and not a plumb drum.

### Links

Costs and the order of building are v8's, but for:

- **Bridges are paid for by the walk they save** (`SPAN`). Any two stretches of walked ground that face each other across a gap of up to 72 m are a candidate, joined already or not. One is built if the walk between its ends is longer than the bridge by 6 times its cost and by at least 170 m; candidates are taken in order of walk saved per cost, and each one built shortens the walk for the rest, so they spread out. Up to 12 m and level is a plank walk or a log, longer is rope, and a few are rock arches.
- A shortcut that is a ladder must save `CROSS.rungs` (2.4) times the walk a tunnel must: at least 600 m.
- **A ladder leans on its ledge** (`scripts/v9-ladder.mjs`). Its head rests on the rim of the upper floor and its foot stands out on the lower, by up to 0.7 m per metre climbed; the line is tried against the built field and a ladder with no line clear of rock is not built. The gate faults any that cuts more than 0.15 m into the ground.
- Unreached ground of any size up to `ISLE` stays an isle.

### The walk gate

`scripts/check-v9-walk.mjs`, with v8's flags. Changes: the walker stands on slopes to 0.466 (25 degrees, `v9-ground.mjs SLOPE`); a ladder with its foot in water is a fault; the slope band is measured and faulted as above (`FACE`, `SOFT`, `PATCH` in the script). The scan builds its field one column wider than it reads, since a face's normal is taken off the lattice.

## Seed 1

The `joined` bake, gated 2026-12-14. v8's figures in brackets.

- **Ground:** 352.6 ha can be stood on (349.2); 97.50% is joined to the start both ways (98.53%), 0.55% one-way, 1.89% apart, 0.06% a trap. 1,039 isles hold 7.6 ha, the largest 2,598 m2 (442, 4.5 ha, 3,370 m2). Snow keeps 29.2 ha of walked ground, 92.26% of it joined; horns took the rest.
- **Slope, share of surface** in 0-18 / 18-25 / 25-45 / 45-50 / over 50 degrees: 43.3 / 2.1 / 3.1 / 1.3 / 50.1% (32.3 / 8.7 / 11.5 / 3.6 / 43.8%). The band by biome: forest 2.9, canyon 2.6, jungle 2.7, desert 1.9, swamp 3.7, snow 5.2% (v8 snow: 28.5%).
- **Faces in the band:** 0.39% of the land in 6,004 faces; 378 over 6 m2, 77 over 12 m2, the largest 50 m2 at 47,-453.
- **Built:** 200 spans (84 rope bridges, 41 plank walks and 11 logs by the plan, 64 logs and plank walks by the repair), 16 arches, 124 tunnels (81), and 164 ladders, 16 by the plan and 148 by the repair (173). No ladder stands in water or cuts into the ground; no two of 504 hitboxes touch. 425 of the 504 links have no walk round them under 200 m; 3 have one under 30 m.
- **Coast:** of 1,609 shoreline samples 53% are beach and 47% cliff; 24% of the cliff is a straight drop and 76% climbs in steps (the ruling: half, half, about 30%). Read off the plan by a probe; the gate does not measure it.
- **Traps:** 8 places, 2,067 m2 (a 1,845 m2 swamp shoal at 647,766, a 64 m2 snow tread on an isle, six swamp pools), and 10 slivers.
- **Biomes:** forest 14.2, canyon 18.7, jungle 18.1, desert 18.8, swamp 14.4, snow 15.8%; the least share of a sector 10.7%.
- **Mesh:** 87 tiles, 1.36 M triangles, 19,503 trees.

## Open

- **The gate fails on one fault:** 77 faces over `PATCH` in the band. They are steps of 2 to 4 m between rooms (desert, canyon, swamp), low sea cliffs, and horn flanks beside a ridge, where the 3 m horn raster rounds a crest down to about 45 degrees. Snow has 1.03% of its land in band faces against 0.2 to 0.4% in the other biomes.
- **The repair builds 148 ladders,** 115 of them out of canyon and jungle traps, at a median 7.2 m and up to 23.9 m, against the ruling that ladders are short. Plumb walls do not lower the count, so the leaning walls are not its cause; the cause is not found.
- **A swamp gate can be drowned by a neighbour's channel.** The plan walks 15 swamp borders that the built ground does not. The largest strands the 1,845 m2 shoal at 647,766: its one way out is a 3 m level gate at 634,804 between two flooded rooms, and the river along the borders either side runs its bed through it. The plan should not count a level border that lies inside another pair's channel. The repair cannot help: it stands no prop on a flooded floor.
- **Isles** are 1,039 against v8's 442, and 466 unreached places are in the snow, treads among the horns.
- The anti-terrace ruling (treads tilt and wander, no long flat plane at any angle) is met by tilt caps, crowns and broken risers and is not measured by any gate.
- **Looks:** rock and snow speckle where snow meets canyon; a few sliver triangles on sea-cliff faces; dark seabed triangles show through the near sea in places; a scatter boulder can hang out over a rim; a cliff's lowest shelf still stands about 5 m over the water (the median 2 m inland).
- One seed. Nothing in the game reads it. Quest 2 cost unmeasured.

## Running it

- Bake a layer: `node --max-old-space-size=2500 scripts/v9-bake.mjs <name> 1 <layer>` into `public/world-v9/<name>` (gitignored). `rooms` takes about 15 seconds and is enough to judge a look, since the viewer builds near ground from the plan; `joined` takes about 7 minutes and adds links and the repair.
- View: `v9.html?w=<name>`, with v8's query parameters. **Show paths** in the HUD (or `&paths=1`) lays the pathability overlay over the island: a 3 m blue disc at each walked room's centre, a blue line for every way between two rooms (through the gate, ford, bridge, ladder or tunnel that joins them, following the ground), and a pink curtain along each sector boundary. The bake writes it as `graph.bin` (`scripts/v9-graph.mjs`).
- Gate: `node --max-old-space-size=3500 scripts/check-v9-walk.mjs 1 --why --cache <file>`.
