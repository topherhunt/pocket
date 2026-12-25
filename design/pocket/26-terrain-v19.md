# Terrain v19

v18's ten sectors, with rivers, lakes and oases laid in them and a rugged sea bed. Everything not named here is as in `24-terrain-v18.md`, and the pipeline as in `23-terrain-v17.md`. The rulings are in `00-requirements.md` (Inland water). Code: `src/v19`, `scripts/v19-*.mjs`, `scripts/check-v19-*.mjs`, `v19.html`; packs in `public/world-v19`; kept solves and meshes in `node_modules/.cache/v19`.

## What goes where

`src/v19/inland.js` lays water on the plan's raw ground, before slabs settle and paths are joined, so everything after it (rooms, slopes, links, traps, mesh, gates) treats it as a swamp's channels: ground nobody walks on, whose banks are ordinary walls.

- **Oasis**, in sectors 0, 1, 4, 6 and 8 (`OASES`): near the middle of the sector's desert, 9 to 13 m in radius, ringed by palms and a strip of grass. No other desert holds a lake.
- **Lake**: two to a sector, the oasis counted, 11 to 19 m in radius and at least 170 m apart, preferring a cliff on one side. The ground round it is brought to one level.
- **River**, in sectors 2, 3, 5, 6 and 9 (`RIVERS`): 2.2 to 3.9 m of water, 220 to 620 m long, narrow at its spring, 3 to 8 m wide along most of its way and up to twice that on open ground and near its end; a gorge stays tight. It springs from a winding cleft cut into the foot of a cliff of 7 m or more, walled by angular blocks of rock, takes the cheapest way down to the sea with a sideways sway, and never runs uphill. Where the land drops too fast for a gentle bed it falls, 4.6 m at least at a time, so there is no steep walkable-looking bed. Where a cliff stands beside it, the cliff's foot is 2.1 m under water: a dry ledge there is too narrow for the finished rock to keep walkable. It keeps 48 m from other sectors, so a river cannot cross a border. Over its last 40 m it widens by 5 m to either side and its bed slopes down into the sea's own: no ground lower than its bed is raised, so no wall stands across its mouth.
- **Banks**: ground lowered beside water is a room of its own, 2.5 to 8.5 m wide (`STRIP`), so the land above it stands over it in a ledge. In one room with that land, its floor would be held low at the water and high behind, and could only tip too steep to walk. Where the land falls away beside a river, a rim of rock 4 m wide stands between the water and the drop.
- **Crossings**: a river parts rooms, so the path graph offers logs (to 15 m) and planks (to 26 m) between low banks, and ropes and arches where the banks are high. They are kept only where they save enough walking, as every link is.

## Rivers

`scripts/v19-ribbon.mjs` draws a river from its middle line as a strip one quad wide, whose sides run out at each row to the bank they meet and up to 2.5 m into it, and whose first row is cut into the rock of the spring. Inside a sharp bend, rows that would cross end at one point, so the water never lies folded over itself. There is a row only where the river turns, narrows or steepens (at most 12 m apart) and beside each waterfall, where the traps check hangs on the water's height to a few centimetres; six points across only at a waterfall's lip. The island's five rivers come to about 2,000 triangles and their 39 falls to 1,170. A waterfall is a sheet of five sides bowed out from the rock, its outer sides turned back into it. Its top row, the lip, goes over at 45 degrees and turns from the river's look to the fall's: only the kind of water differs from corner to corner, so the blend costs no texture read and no draw call. The river above ends along the bowed lip, and the river below begins behind the fall.

Each point carries how far it lies across and down the river and which way is downstream (`flow.bin`), so the shader runs its waves down the river at every bend. That and livelier waves are all that shows the flow: no foam is drawn. A fall's white streaks are tinted from waves the shader has already read, so they cost no texture read of their own.

## Lake beds and biome borders

A lake's bed is sand from 0.6 m under water, and rock where it is steep, by the same rule that parts floor and rock on land. Where two biomes' tiles meet, they blend over about 2 m to either side of the border, and only there does the shader read a second tile. `soil.bin` holds what that needs: a raw deflate of four bytes for every other cell each way, first the pairs of the cell's tile and the nearest other tile, then the pairs of its snow and the other tile's share.

## Drawing the water

All rivers, lakes, falls and swamp pools of the island are one mesh and one draw call, and the sea another (`makeWater`, `src/v19/water.js`). The viewer rebuilds the joined mesh when a sector's pack arrives. Nothing is captured as you play: the reflections are baked by `node scripts/v19-skyline.mjs`, to run again after any pack is baked again. A river lies at no one level, so its probes are baked in 64 m reaches. The cost on a headset is unmeasured.

## The sea's bed

`src/v19/world.js` adds hills to v16's land wherever it lies more than 3 m under water, from layer 2 (land) on: sharp ridges, leaning slabs with hard edges, and scattered stones, at full height from 11 m down. Nothing is raised above 3 m under. The rooms are planned on the layer `plan`, the coast without these hills, since a floor fitted over a hill's edge moves by a hair and takes a river's whole way with it.

`public/world-v19/bed.bin` (`node scripts/v19-bed.mjs`, 50 s, 1589k triangles, 43 MB) is the bed past the packs' own, drawn only while the camera is under water.

## Known limits

- No foam or mist at a waterfall's foot yet.
- Water hides its bed: rocks show on the banks and falls only.
- Nothing swims, drowns or is carried by the current; the gates only hold that nobody can walk in and be stuck.
- Bridges, logs and boardwalks are not in the reflections.

## Places put right

As on v18 (`24-terrain-v18.md`, Places put right), in `src/v19/amend.js`, with two kinds more. `crossing` gives a bridge or ladder up, where a bank has cut what it led to down to a dead end. `lean` keeps only 40% of the planned lean of the tall walls round a place: a foot that comes far out can shut a pocket of floor, and the mender's answer to that is to press every wall within 5 m plumb, so asking for less there keeps more.
