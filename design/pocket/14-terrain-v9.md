# Terrain v9

The island generator that answers Topher's review of v8 (2026-12-13; rulings in `00-requirements.md` World and rooms, marked "on v8", C64 and C65 settled there). `src/v9/` is a copy of v8 (`13-terrain-v8.md`), changed as below; v8 stays runnable. Whatever this file does not mention (sectors, biomes, the macro, swamp channels and rivers, the repair stage, the viewer) is as v8's doc has it.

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
- **Paint follows the band** (`paint.js`): ground shows bare rock from 45 degrees and none under 28, and snow lies where rock does not, so colour says what the slope does.

### The slope band

No face stands between 25 and 45 degrees (C64): up to 25 reads as walkable and 45 or more as not. It is a rule about faces. The macro and the land (`world.js`, the `macro` and `land` layers) are immune; the rooms layer is where it holds, by the caps above. Rubble banks, dunes and trails keep their shapes inside the walkable side (C65). The rule has a soft margin: 18 to 25 and 45 to 50 degrees are tallied too, so ground is not parked at the band's edge.

The gate measures it over every dry top floor of the 1 m scan, two triangles to the lattice square, by true surface area, and prints the share in 0-18, 18-25, 25-45, 45-50 and over 50 degrees for each biome. That table is information: a 1 m square that straddles a crease averages a floor and a riser into the band, and creases run for kilometres. What it faults is a **face in the band**: a square wholly in the band whose neighbour up or down its fall line is too, so the slope runs 2 m or more. Faces may take `FACE` of the land, none may pass `PATCH`, and the two margins together may take `SOFT`.

### The shore

`world.shore(x, z)` is still the height no ground may pass near the coast, but it is one cap blended across biomes, not one per biome: the choice of beach or cliff is a weighted mean over the patches near the point, so two biomes side by side on the coast share a profile and no plumb wall follows a patch border inland. Where the land behind stands high, the cap rises to meet it (`over`), so a coastal mountain climbs from the shore and is not sliced off at cliff height. Only the beach ramp (0.14 a metre, to 150 m inland) cuts a floor. Behind a cliff's crest, and inland of the ramp where the cap climbs clear of the land, only the sites are held to the cap: a floor cut to it there would lie at the cap's own pitch, 30 to 45 degrees.

A cliff no longer rises in one face. `shore(x, z, true)` is the **guide** the plan seats its sites on: a first shelf 2 to 9 m over the sea, along about half the coast up to 30 m deep (`shF`), and then a broken slope of 0.55 to 1.25 a metre up the cliff's whole height, varied along the coast. Rooms fitted to it stand as ledges with risers between. The cliff's line is pushed out to sea in bays of up to 9 m and ribs of 2 (`shW`), never inland of the first sites, which start 1.5 m from the coast.

**The sea is a neighbour.** Where a cliff stands, `plan.js column` adds the sea as room -1, its floor the sea bed and its border the cliff's line (`shore(x, z, false, sea)` hands both over and lifts the cliff's own ramp clear of the floors). So the waterline wall is a riser like any other, with the land's lean, flutes, strata and blocks, and not the cap's bare ramp, which read as an even skirt extruded from the coast's outline. Two things follow from that:

- The sea's border distance must run near one a metre or every push on the face shrinks, so `shW` dies out seaward over 24 m and the distance is divided by its gradient (`shG`).
- `field.js seaFoot` breaks the foot: in 9 m cells, about half stand out as buttresses of 0.8 to 3 m, each to its own height (1.5 to 12.5 m) with its top falling away at `CONE`, and one in five is a slot cut 2 m back.

A sea-owned column beside a cliff holds rock, so the paint gives it the land's biome and the gate's scan reads it; only open sea is skipped.

### Swamp at the coast

A swamp within 62 m of the sea is held behind a rim (`world.T`): ground 3.5 to 12 m over its water, ridged, 30 to 60 m wide, which the biome map hands to forest (`biomeAt`: swamp ground more than 2 m over its water is forest). The swamp itself starts about 33 m inland. The seaward side of the rim is ordinary ledged coast, so no flat swamp runs to a lip and drops off.

**No ladder stands in water:** the plan's `ladderAt`, the repair's ladder rule and the gate all refuse a ladder whose foot is under its swamp room's water. A pool that traps is let out by a plank walk or left as a trap for the gate to report.

**Channels die out on high ground** (`plan.js column`): a swamp channel fades where a floor stands 0.8 to 1.6 m over its water, since a bank that tall falling to the shoal in a wade's width stands in the band.

### Links

Costs and the order of building are v8's. Two changes:

- A shortcut that is a ladder must save `CROSS.rungs` (2.4) times the walk any other shortcut must: at least 600 m. On seed 1 all but 2 of the plan's ladders are shortcuts, and at v8's bar the stepped ground of v9 took 250 of them.
- Unreached ground of any size up to `ISLE` stays an isle.

### The walk gate

`scripts/check-v9-walk.mjs`, with v8's flags. Changes: the walker stands on slopes to 0.466 (25 degrees, `v9-ground.mjs SLOPE`); a ladder with its foot in water is a fault; the slope band is measured and faulted as above (`FACE`, `SOFT`, `PATCH` in the script). The scan builds its field one column wider than it reads, since a face's normal is taken off the lattice.

## Seed 1

The `joined` bake, gated 2026-12-13. v8's figures in brackets.

- **Ground:** 380.4 ha can be stood on (349.2); 97.60% is joined to the start both ways (98.53%), 0.66% one-way, 1.72% apart, 0.01% a trap. 849 isles hold 8.9 ha, the largest 2,025 m2 (442, 4.5 ha, 3,370 m2).
- **Slope, share of surface** in 0-18 / 18-25 / 25-45 / 45-50 / over 50 degrees: 46.6 / 2.2 / 3.0 / 1.1 / 47.1% (32.3 / 8.7 / 11.5 / 3.6 / 43.8%). The band by biome: forest 2.9, canyon 1.7, jungle 2.6, desert 1.7, swamp 3.5, snow 6.3% (v8 snow: 28.5%).
- **Faces in the band:** 0.30% of the land in 4,912 faces; 278 over 6 m2, 34 over 12 m2, the largest 40 m2 at 45,-188.
- **Built:** 163 ladders, 43 by the plan and 120 by the repair (173); 113 spans (36 plank walks, 4 logs and 18 rope bridges by the plan, 55 by the repair), 8 arches, 187 tunnels (81). No ladder stands in water; no two of 471 hitboxes touch.
- **Traps:** 5 places, 414 m2 (a 272 m2 desert pocket at -1321,-106 and four swamp pools), and 15 slivers.
- **Biomes:** forest 14.2, canyon 18.7, jungle 18.1, desert 18.8, swamp 14.4, snow 15.8%; the least share of a sector 10.7%.
- **Mesh:** 87 tiles, 1.35 M triangles, 18,415 trees.

## Open

- **The gate fails on two faults:** 34 faces over `PATCH` in the band (short risers of 1.3 to 4 m whose whole height is relief, and ledges part-way up a face; snow holds most), and a rope bridge at -424,-439 with no standable ground at its second end.
- **Ladders still outnumber spans** (163 to 121 with the arches), and the repair builds three quarters of them, 104 in canyon and jungle. The ruling is many bridges and somewhat fewer ladders.
- **Isles doubled** against v8: stepped ground leaves more small treads that nothing reaches, 309 of them in snow.
- **5 places trap.**
- **Not judged by Topher.** The anti-terrace ruling (treads tilt and wander, no long flat plane at any angle) is met by tilt caps and broken risers and is not measured by any gate.
- **Looks:** rock and snow speckle where snow meets canyon; a few sliver triangles on sea-cliff faces; the coast's lowest shelf still stands 3 m or more over the water nearly everywhere a cliff does.
- One seed. Nothing in the game reads it. Quest 2 cost unmeasured.

## Running it

- Bake a layer: `node --max-old-space-size=2500 scripts/v9-bake.mjs <name> 1 <layer>` into `public/world-v9/<name>` (gitignored). `rooms` takes about 15 seconds and is enough to judge a look, since the viewer builds near ground from the plan; `joined` takes about 8 minutes and adds links and the repair.
- View: `v9.html?w=<name>`, with v8's query parameters.
- Gate: `node --max-old-space-size=3500 scripts/check-v9-walk.mjs 1 --why --cache <file>`.
