# Terrain v8: the plan

**History, not spec.** The plan as written before v8 was built, kept for the causes it found in v7; what was built is `../pocket/13-terrain-v8.md`. It answers Topher's review of v7 (2026-12-13; the rulings are in `00-requirements.md` World and rooms, the conflicts are C61 to C63). v7 is `11-terrain-v7.md`; the look to get back to in the snow is the first v6, commit `b28a286`.

## What was asked, as understood

Twelve points. Each is the request, then how it is read where the words leave room.

1. **Rope bridges sag.** Always an even sag, gravity pulling on the middle. Many in the snow and forest are "straight as a board".
2. **Bridges and ladders are costly human works.** Someone had to build and maintain each one, so each stands only where it joins paths or regions that are otherwise very hard or impossible to reach. Seen in v7: bridges you could walk round in a short distance, and ladders up to a one-room dead end. Cost grows with length, and faster with a ladder's height; a shorter ladder a minor detour away beats a tall one. Two goals pull against each other on purpose: the land is rich and broken enough that bridges and ladders are often needed, and the fewest are built that keep nearby paths and rooms joined that "want to" be joined. Many bridges needed, somewhat fewer ladders, as few of each placed as will do.
3. **Bridge ends are anchored.** Some v7 spans stop about 1 m short of the ledge and float.
4. **Small walkable pieces may stand alone**, taking back part of the earlier ruling: remote forest karst islands, remote swamp islands, some snow peaks, wherever a bridge or ladder would cost too much. Some regions are reached only by swimming, as the quest plan needs. Read as: this settles C60, and "no survivable drop into a dead end" still stands, so a piece left alone is one you also cannot drop onto alive.
5. **No large region cut off, and water is a barrier.** A sizeable canyon region in v7 is walled in by cliffs on every side. Read as: the sea is never a way round, and neither is any water too deep to wade.
6. **Climbs in canyon and jungle are paths cut into the wall plus short ladders.** A few short ladders and some sloped path beat one giant ladder. Ladders to 5 m are tolerable; past 5 m each further metre costs extra.
7. **The snow is natural mountains with paths carved into them.** v7's snow is "a jumble of glass shards": planes with little or no curve, on the sheer cliffs and the steep slopes most of all, and on the high ground next to the snow. The first v6 (`b28a286`) had it right at macro scale, "a very natural range of peaks and slopes", with only its valleys "uncannily flat and artificial". Canyon, desert, swamp and jungle shapes are praised and stay.
8. **Canyon walls vary.** Sheer drops, but not only: walls that bow out, cut in, and end in a slope of rubble. Walls that read as extruded in regular 5 m bands are fine as one look among several.
9. **Swamp plank bridges stand clear of the water.** Both ends on land above the water, the deck 0.2 to 1 m over it, never joining land that is itself under water. A plank bridge over 6 m is jointed so it is not always straight.
10. **Swamp water depth varies widely.** v7 has two depths, about half a metre and exactly 2 m. Wanted: a wide range, and deeper channels where rivers wind lazily, with plank bridges over them as needed.
11. **Experiment: sectors.** Two problems, one idea. The problems: on a six-biome island you stay in one biome for hours, and some biome borders are forced (snow peaks touching lowland swamp needs an immense climb). The idea: (a) the macro height is a mild cone plus octaves of jitter, as v3's was, giving many mountains with the highest tending to the centre; (b) the island divides into about 10 sectors of rising difficulty, meant to be crossed in order; (c) inside each sector every biome gets the ground that suits it, at least 10% of the sector each and each in one piece: peaks snow, steep slopes canyon or jungle, flats swamp or desert, the rest forest. More sectors if the borders come out ugly.
12. **The coastline is irregular**, as v3's was: peninsulas, and islands dotted round the outside, not a near-perfect oval. The cone-and-jitter macro should help.

## What v7 does, and why it shows

Read in the code or measured on seed 1.

- **Sag.** The viewer hangs a rope deck 3.5% of its length below the straight line between its ends (`src/v7/view.js`), and the walk gate knows no sag at all. On a span whose ends differ in height the tilt swamps a sag that small.
- **Needless bridges.** A crossover is built when the walk round it is longer than the greater of three span lengths and 50 m (`CROSS` in `src/v7/plan.js`), so a 15 m bridge passes with a 50 m walk round it. The walk is measured on the room graph before the repair stage runs, and the repair's 96 ladders and 108 logs and plank walks are never tested for a way round.
- **Dead-end ladders.** v7's rule was that every room is joined, so 601 plan ladders reach every room however small, with no test of what the room is worth.
- **Floating ends.** Not traced. The likely cause is that a span is fitted to the plan's floors while the built rim is rounded and leant back from them (`rim`, `lean` in `src/v7/field.js`).
- **The cut-off canyon.** Confirmed. The gate walks the sea bed down to 0.6 m under the sea. Keep its walker out of the sea and 4.2 ha falls off the main ground: 2.9 ha of canyon, 1.92 ha of it one region at (1022, 582) standing 22 m up, and half a hectare each of forest, jungle and desert. Probe: `tmp/v7/dry-coast.mjs`.
- **Glass shards.** Every cell of the island belongs to a room and every room's floor is one tilted plane, the unwalked snow scarps included. At `b28a286` most of the snow was not room at all: it was rock standing on a continuous ridged surface, which rose smoothly from the edges of a few flat shelves. The natural range and the flat valleys he remembers are those two things.
- **Banded canyon walls.** Rock strata are bands of one thickness per biome, 3 m in the canyon (`strata` in `src/v7/field.js`).
- **Swamp water.** A channel is a waded shoal and a bed, two levels by construction. Plank walks are fitted bank to bank where both banks have been sunk under the water.
- **The coast.** One radius per bearing, varied by 10% and 5.5%, in a box with about 200 m of sea round it: no room for a peninsula.

## How v8 is built

A new `src/v8/`, copied from v7 as v7 was from v6, with v7 left runnable. The layers, each baked and kept under its own name so any one can be looked at again later (the thing missing when `b28a286` was built over):

1. **Macro** (`macro`): v3's island field at this island's size. A mild cone, a ladder of jitter octaves from about 500 m down, and a coast pushed in and out by a warp and by harmonics of the radius, in a box widened from 2.9 to about 3.4 km so peninsulas and islets have sea to stand in. `src/v3/island.js` is three-free and ports directly.
2. **Sectors and biomes** (`biomes`): about 10 sectors, each a mountain and its skirts (the catchment of one of the macro's massifs), ordered from the start cove to the summit. Inside each, biomes grow from their best ground outward at once, each to its quota, so each is one piece by construction.
3. **Landforms** (`land`): each biome's v7 landform, re-based to deform the macro ground under it instead of a coast-to-crown profile. The swamp takes a water level per patch.
4. **Rooms** (`rooms`): rooms grown as in v7, with two changes. A floor is no longer a plane: it is the plane bent toward the land under it, by a bounded amount that keeps it walkable, so floors dome, dish and saddle. And steep ground is no longer a room: it is left as the mountain's own continuous surface, in every biome.
5. **Links** (`joined`): what joins the rooms, natural links first, then the fewest built ones (below).
6. **Field, bake, gate**: as v7, with the gate changed as listed under each point.

### Links and what they cost

Natural links cost nothing to maintain and are tried first: a ramp, a ford under 1 m, a path cut into a cliff wall, a rubble fan at a cliff's foot, a tunnel, a fallen log, a rock arch. Each still has to fit the ground, and each kind has a density cap so the island is not riddled with them.

Built links are priced. Starting numbers, to be tuned by eye:

| Link | Cost |
|---|---|
| Plank walk | 0.5 a metre |
| Rope bridge | 6, plus 1 a metre |
| Ladder to 5 m | 2 a metre |
| Ladder past 5 m | 6 for each further metre (10 m costs 40, 16 m costs 76), none over about 12 m |

Choosing them, on the built ground and not the room graph:

1. Walk the ground with the natural links alone. What comes out is a set of lands, each walkable within itself.
2. List every built link that fits between two lands.
3. **Needed links.** Join the lands at least cost (a minimum spanning forest). A land is joined only when its cheapest link costs less than the land is worth, and its worth is its walkable area. A land not worth its link stays alone, provided nothing can drop onto it alive; if something can, the drop is deepened or the rim raised.
4. **Shortcuts.** A further link is built only where it saves a long walk: the walk round it, with everything already built in place, is at least some multiple of its cost and at least some floor in metres (v7: 3 and 50 m, on the room graph; v8 starts at 8 and 150 m). Best saving per cost first, re-measured after each, so two bridges side by side can never both pass.
5. **Shorter ladders.** For every ladder over 5 m, look along the wall for a lower place within a short detour, then for a wall path that takes the climb down to a ladder of 5 m or less, then for a tunnel.
6. **Prune.** Take away any built link whose loss lengthens no walk by more than the shortcut floor, dearest first.

The gate then audits each built link by removing it and walking round, and fails on a needless one. That is the honest form of "placed only where needed".

## Point by point

| # | Change | Viability |
|---|---|---|
| 1 | One deck curve, a sag of 6 to 9% of the span, shared by the plan's fit, the gate and the viewer | High. An hour |
| 2 | The link economy above | High for the method, which is graph work on ground the gate already reads. The counts are an outcome, not a dial: see Risks |
| 3 | Find each rim on the built ground, run the deck 1 to 1.5 m past it, and gate on ground under the last metre of every deck | High, though the cause is not yet traced |
| 4 | The gate allows land cut off under a size cap and inside a total budget, lists it, and still fails on any trap | High. Needs the cap from Topher |
| 5 | The gate's walker never enters the sea; wading stays for inland water under 1 m | High. A one-line rule plus whatever joins the 4.2 ha it exposes |
| 6 | A wall path is a graded route searched along a cliff and cut into it as an open notch, by the carver that cuts tunnels; ladders priced as above | Medium. The cut is proven (tunnels). A 20 m climb at a walkable grade needs about 55 m of wall or a switchback, so some walls will not take one. The look is the risk: it must not read as a machined groove |
| 7 | Bent floors, and steep ground left as continuous mountain | Medium. The largest change and the one most judged by eye. First thing to prototype and show |
| 8 | Strata of varied bed thickness (1 to 12 m), a wall profile that changes along the wall (sheer, bulging, undercut, stepped), and a rubble apron under tall walls | High for strata and profiles, which extend what `field.js` already does. Medium for rubble: an apron at a natural 35 degrees is ground the gate counts as stood on, so it must be either steeper scree or an honest link |
| 9 | Plank ends only on land above the water, deck 0.2 to 1 m over it, a joint and a post every 3 to 6 m with the line kinked at each, one hitbox per segment | High |
| 10 | A continuous depth: pools from a few centimetres to 1 m, channels 1.2 to 4 m, and one or two rivers per swamp patch, 6 to 20 m wide, wound along the low ground. Water coloured by depth | High for the range of depths. Medium for rivers that read as rivers |
| 11 | Sectors and biomes as layer 2 | The partition is easy. Whether 60 biome patches look and play well is the experiment: see below |
| 12 | v3's coast, in a wider box | High |

## The experiment, tested cheaply first

Sixty patches (10 sectors by 6 biomes) on an island of about 450 ha is 7.5 ha a patch on average, and 4.5 ha at the 10% floor: a square about 210 m on a side, 100 or so of v7's rooms. That is a few minutes' walk across. It does what was asked (a new biome is never far) and it has costs worth seeing before any 3D work:

- **Biomes stop sprawling.** The ledger asks for "sprawling biomes climbing and climbing toward snowy peaks". Six equal shares in every sector could make every sector look like every other. A fix to try: each sector has a lead biome that takes the 40% left over after the six floors, so a sector is "the canyon sector with a bit of everything".
- **Snow on low hills** (C61). In a low coastal sector the highest tenth is a hill, not a peak. Sectors drawn as a mountain and its skirts make the most of this, and put the biomes in a natural order up each mountain (swamp or desert at the foot, forest, canyon or jungle on the steep flank, snow on top), which is what removes the snow-meets-swamp wall. But the low sectors still hold snow far below other sectors' forest.
- **Highland swamp and desert.** A swamp in a high sector is a bog in a basin with its own water level. Buildable, and a new thing to draw.
- **Game rules written for six big biomes** (C62): a medal trainer at every biome border, peoples with one homeland each, swimming learned "only in the swamp".

So the first step is 2D only: a script that draws the macro height, the sectors, their order and the biome patches as maps, for 6, 8, 10 and 14 sectors, with and without a lead biome, on three seeds. About two hours, and Topher picks from pictures before anything is carved.

If the experiment is dropped, points 1 to 10 and 12 still stand on a macro of cone and jitter with v7's ring of biomes.

## Stages

Sized in hours of agent work. Each stage ends with stills for Topher and its own named bake.

| Stage | What | Hours |
|---|---|---|
| 0 | Maps of macro, sectors and biomes; Topher picks | 2 |
| 1 | Macro and coast in 3D; landforms re-based; the snow prototype (bent floors, natural steep ground). Stills of the snow beside `b28a286` | 8 to 10 |
| 2 | Wall profiles, strata, rubble; swamp depths and rivers | 6 to 8 |
| 3 | Natural links (wall paths, rubble fans), then the link economy; bridge sag, anchoring, jointed planks | 10 to 12 |
| 4 | Gate changes, three seeds, gallery, docs | 4 to 6 |

About 30 to 38 hours. Stage 1 carries the most risk and is where to stop and look.

## Risks

- **Fewer bridges, not more.** Pricing links and pruning the needless ones will cut v7's 691 ladders hard, which is wanted, and will cut its 154 spans too unless the land needs them. The need has to come from the land: sector borders as ridges and gorges with few passes, canyon slots, jungle pillar tops, and swamp rivers. If the count comes out thin, the lever is more broken land, never a looser test.
- **Paths that read as terraces.** A path cut along a mountainside at one height is a level-set bench, rejected in v5. Wall paths and snow paths are graded routes that climb and wander, vary in width, and open onto the mountain's own gentle ground (saddles, shoulders, valley floors).
- **Losing what works.** Canyon, desert, swamp and jungle are praised as they are. Bent floors and natural steep ground reach them too, through a per-biome strength that starts near zero outside the snow and its neighbours.
- **A moving target underfoot.** The macro, the biome layout and the room floors all change at once. Hence the named bake per layer, and a commit from Topher before stage 1 so there is a point to go back to.
- **Still one generator, more seeds.** v7 was tuned on seed 1 alone. v8 is gated on three.

## Open questions

1. **C61:** must snow take a tenth of every sector, or only of sectors that reach high enough?
2. **C62:** do sectors in order replace the growth patch, sit on top of it, or stay a terrain idea only for now? Do medal trainers move from biome borders to sector borders?
3. **C63:** is the sea never walked for reachability, with wading kept for inland water under 1 m?
4. **How big may a piece left alone be**, and how much in total? Proposed: 600 m² a piece and 3% of walkable ground, with swim-only regions outside that budget and larger.
5. **May the box grow** from 2.9 to about 3.4 km so the coast can break up without the land shrinking?
6. **Should `b28a286` be made viewable again** beside v6 and v7 (its `src/v6` extracted to its own folder and baked), as the reference for the snow?
