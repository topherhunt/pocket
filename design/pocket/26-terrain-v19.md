# Terrain v19

v18's ten sectors, with rivers, lakes and oases laid in them and a rugged sea bed. Everything not named here is as in `24-terrain-v18.md`, and the pipeline as in `23-terrain-v17.md`. The rulings are in `00-requirements.md` (Inland water). Code: `src/v19`, `scripts/v19-*.mjs`, `scripts/check-v19-*.mjs`, `v19.html`; packs in `public/world-v19`; kept solves and meshes in `node_modules/.cache/v19`.

## What goes where

`src/v19/inland.js` lays water on the plan's raw ground, before slabs settle and paths are joined, so everything after it (rooms, slopes, links, traps, mesh, gates) treats it as a swamp's channels: ground nobody walks on, whose banks are ordinary walls.

- **Oasis**, in sectors 0, 1, 4, 6 and 8 (`OASES`): near the middle of the sector's desert, 9 to 13 m in radius, ringed by palms and a strip of grass. No other desert holds a lake.
- **Lake**: two to a sector, the oasis counted, 11 to 19 m in radius and at least 170 m apart, preferring a cliff on one side. The ground round it is brought to one level.
- **River**, in sectors 2, 3, 5, 6 and 9 (`RIVERS`): 2.2 to 3.9 m of water, 220 to 620 m long, narrow at its spring, 3 to 8 m wide along most of its way and up to twice that on open ground and near its end; a gorge stays tight. It springs from a winding cleft cut into the foot of a cliff of 7 m or more, walled by angular blocks of rock, takes the cheapest way down to the sea with a sideways sway, and never runs uphill. Where the land drops too fast for a gentle bed it falls, 4.6 m at least at a time, so there is no steep walkable-looking bed. Where a cliff stands beside it, the cliff's foot is 2.1 m under water: a dry ledge there is too narrow for the finished rock to keep walkable. It keeps 48 m from other sectors, so a river cannot cross a border. Over its last 40 m it widens by 5 m to either side and its bed slopes down into the sea's own: no ground lower than its bed is raised, so no wall stands across its mouth. Past the river's end the sea's own shallows would still stand as a bar under water, so `src/v19/mouth.js` finds the cheapest way over water to sea 4.6 m deep and lowers only seabed along it, from 3.2 m down to 4.6 m deep, fanning out as it goes. It throws if the way out is longer than 110 m.
- **Bed**: no later step lifts riverbed out of its water, which would dam a fall. A fall's lip belongs to the pool above it (`hold`); ground dealt between two rooms leaves riverbed where it is (`deal`); and where a shelf no one can reach is raised, bed at its edge sinks instead (`fill`).
- **Banks**: ground lowered beside water is a room of its own, 2.5 to 8.5 m wide (`STRIP`), so the land above it stands over it in a ledge. In one room with that land, its floor would be held low at the water and high behind, and could only tip too steep to walk. Nor does a room beside water span a step of 1.5 m between neighbouring cells, as beside a fall's lip: it is parted there, each lesser piece going to the dry room it lies level with, or standing as a room of its own. Where the land falls away beside a river, a rim of rock 4 m wide stands between the water and the drop. Cells that change rooms afterwards take or lose the water with their height, and dry ground within 4 m of a river keeps 0.2 m over the water of the nearest point of its line (beside a lake, over the lake) through every later stage (`hold`, `G.brim`).
- **Crossings**: a river parts rooms, so the path graph offers logs (to 15 m) and planks (to 26 m) between low banks, and ropes and arches where the banks are high. They are kept only where they save enough walking, as every link is. One that would stand behind a waterfall, or in its foot, is moved to the nearest place downstream that joins the same two places, or left out if there is none (`unveil` in `amend.js`).

## Rivers

`scripts/v19-ribbon.mjs` draws a river from its middle line as a strip one quad wide, whose sides run out at each row to the bank they meet and up to 2.5 m into it, and whose first row is cut into the rock of the spring. Inside a sharp bend, rows that would cross end at one point, so the water never lies folded over itself. There is a row only where the river turns, narrows or steepens (at most 12 m apart) and beside each waterfall, where the traps check hangs on the water's height to a few centimetres; six points across only at a waterfall's lip. The island's five rivers come to about 2,500 triangles and their 39 falls to 1,560. A waterfall is a sheet of five sides bowed out from the rock, its outer sides turned back into it. Its top goes over in two rows, at 30 degrees and then 60, and the first, the lip, turns from the river's look to the fall's: only the kind of water differs from corner to corner, so the blend costs no texture read and no draw call. The white comes in over the lower half of that row, and the water mirrors more strongly there than elsewhere. The river above ends along the bowed lip, and the river below begins behind the fall.

Each point carries how far it lies across and down the river and which way is downstream (`flow.bin`), so the shader runs its waves down the river at every bend. That and livelier waves are all that shows the flow: no foam is drawn. A fall's white streaks are tinted from waves the shader has already read, so they cost no texture read of their own.

## Lake beds and biome borders

A lake's bed is sand from 0.6 m under water, and rock where it is steep, by the same rule that parts floor and rock on land. A swamp's bed is mud: the plain mottled tile over painted browns, blotchy and darker with depth, from just over the waterline down. Where two biomes' tiles meet, they blend over about 2 m to either side of the border, and only there does the shader read a second tile. `soil.bin` holds what that needs: a raw deflate of four bytes for every other cell each way, first the pairs of the cell's tile and the nearest other tile, then the pairs of its snow and the other tile's share.

## Drawing the water

All rivers, lakes, falls and swamp pools of the island are one mesh and one draw call, and the sea another (`makeWater`, `src/v19/water.js`). The viewer rebuilds the joined mesh when a sector's pack arrives. Nothing is captured as you play: the reflections are baked by `node scripts/v19-skyline.mjs`, to run again after any pack is baked again. A river lies at no one level, so its probes are baked in 64 m reaches.

A probe looks round from just over the water and keeps, for each compass direction, how high the land stands and one colour: the mean of what is seen between the water and the skyline, each piece weighed by the slice of view it fills and darkened where it lies in shadow. A near set (128 directions, 3 to 170 m; a probe every 12 m inland and 50 m at sea) holds the banks, and a far set (512 directions, 170 to 4,000 m; every 30 and 100 m) the hills. The shader blends the probes about a point, takes the sky above the skyline and the colour below it. `Show paths` draws a green cube at each probe. The cost on a headset is unmeasured.

## The sea's bed

`src/v19/world.js` adds hills to v16's land wherever it lies more than 3 m under water, from layer 2 (land) on: sharp ridges, leaning slabs with hard edges, and scattered stones, at full height from 11 m down. Nothing is raised above 3 m under. The rooms are planned on the layer `plan`, the coast without these hills, since a floor fitted over a hill's edge moves by a hair and takes a river's whole way with it.

`public/world-v19/bed.bin` (`node scripts/v19-bed.mjs`, 33 s, 63 MB) is the bed past the packs' own, drawn only while the camera is under water. It has four levels, in tiles of 128, 256, 512 and 1,024 m (1,276k, 470k, 175k and 96k triangles), each drawn within the distances the land's levels are. It is cut to the ten packs as they ship, ending two cells (6 m) in under their ground and 1.5 m below it, because it is made from the bare coast: a river's mouth is dug deeper than that, and the coast would stand up through it as a wall. So it is baked again after any pack is, and the bake throws if a point of it stands above a pack's ground.

## Known limits

- No foam or mist at a waterfall's foot yet.
- Water hides its bed: rocks show on the banks and falls only.
- Nothing swims, drowns or is carried by the current; the gates only hold that nobody can walk in and be stuck.
- Bridges, logs and boardwalks are not in the reflections.

## Mending the mesh

A bake checks its mesh, mends what is wrong and looks again, 20 times at most. What it checks is what the gates check, a wall standing over the end of a ladder or bridge included. Most rounds go to faults of the plan that no mend cures, and each goes away with its place put right (below). Five things to know of it:

- **Before the mesh**, the bake looks for two faults of the plan (`v19-ribbon.mjs`), and stops there, for no mend cures them: dry ground under the river as drawn, more than 6 m2 in one place (`drowned`), and riverbed standing over 0.5 m above its own water, more than 1.5 m2 in one place, which dams a fall at its lip (`dammed`).
- **More than three rounds** never fail a bake, but are a fault of the process to look into. From the fourth on, the log says of each fault whether it still stands, is back, or is new, and if new whether it lies in ground the last mend rebuilt. The line `LOOK INTO` sums them up.
- **Knock-on:** a mend has whole chunks meshed anew, and ground built again brings faults of its own. Rounds past the third are mostly that. So the chunks are small, 32 m, and only those a fault touches are made again. New rock cannot be spliced into old round the fault alone, for two reductions of one wall share no points.
- **A fall off a slide's side** is mended first by pressing the walls about it flat, twice, and only then by taking them away: often they are the kerb that keeps a body on the slide, and sometimes they are what throws it off (`SPILL`).
- **The three nudged copies** (each point moved by up to 1 mm, as a pack rounds it) are looked at only once the mesh itself is clean, and then all three, so that one mend sees to all they show.

A fall and its lip are no standing water to the mender and the gates (`still`, `v19-mesh.mjs`): the rock behind them is held to what any wall is.

`node scripts/v19-share.mjs` replaces what every sector's mesh is known by, so all ten are to be baked again after it. Run it only before a bake of the whole island.

The gates are v17's (`23-terrain-v17.md`, The gates), but for one rule: a crossing that leads to a dead end is judged at each of its ends by the sector whose ground that end stands on, since a neighbour's plan stops short there and shows rooms cut off that are not.

## Walls beside slides

A wall over a slide or its kerbs is contoured and roughened as any other. Only near the slide's own floor is it held plain, so that the rock neither narrows the way down nor makes a ledge beside it: what is held fades out with height above the floor and distance from it (`FAR` in `faces.js`, used by `field.js`).

## Places put right

As on v18 (`24-terrain-v18.md`, Places put right), listed in `src/v19/amends.js` and done by `amend.js`, with nine kinds more. A change to the list costs only the sectors it changes. `part` gives up a level meeting of two rooms that other joins hold too far apart in height, which would leave a floor too steep between them: they meet at a wall for 16 m about it. `crossing` gives a bridge or ladder up, where a bank has cut what it led to down to a dead end. `end` moves one end of a crossing over the same walkable ground, as where it stands on a bank to be laid flatter: ground within 3 m of an end never moves. `lean` keeps only 40% of the planned lean of the tall walls round a place: a foot that comes far out can shut a pocket of floor, and the mender's answer to that is to press every wall within 5 m plumb, so asking for less there keeps more. `shoal` lifts a lake's deep bed to wading depth for 6 m about a place, where the water would leave no way along the foot of a wall. `cede` hands the end of a room to the room next to it, where the water beside it holds that end far over the rest. `raise` lifts a room's floor by 0.45 m for 5 m about a place, fading out by 13 m, where the seam of two sectors leaves a step just too tall to climb. `ramp` lays a way up evenly from one place to another, 3 m wide, where two floors join only by ground the plan takes for steps and nobody can stand on: it throws where that would be steeper than 1 in 2. `plug` fills in the corner behind a slide's bend, 2 m about a place, where a body cutting the bend would fall from its upper half to its lower. No amendment moves a riverbed, nor any ground more than 1 m under water, for the water is drawn on it as it lies; only `shoal` does, in lakes.
