# Inland water: oases, lakes and rivers

A plan and a working prototype, not yet part of any terrain version. The wish is in `00-requirements.md` (Inland water). The prototype is a copy of v18 in `tmp/v18water`, with one sector (6) carried through; v18 itself is unchanged.

## What goes where

Water is laid on the plan's raw ground, before slabs settle and paths are joined, so everything after it (rooms, slopes, links, traps, mesh, gates) treats it as it treats a swamp's channels: ground nobody walks on, whose banks are ordinary walls.

- **Oasis**: near the middle of the sector's desert, 9 to 13 m in radius, ringed by palms and a strip of grass.
- **Lake**: 11 to 19 m in radius, up to two more a sector, at least 170 m apart, preferring a cliff on one side. The ground round it is brought to one level.
- **River**: 5 to 8 m wide with 2.2 to 3.9 m of water, 220 to 620 m long. It starts in a cleft at the foot of a cliff of 7 m or more, takes the cheapest way down to the sea with a sideways sway, and never runs uphill. Where the land drops too fast for a gentle bed it falls, 4.6 m at least at a time, so there is no steep walkable-looking bed. Where a cliff stands beside it, the cliff's foot is 2.1 m under water: a dry ledge there is too narrow for the finished rock to keep walkable. It keeps 48 m from other sectors, which leaves the border stitching alone.
- **Crossings**: a river parts rooms, so the path graph offers logs (to 15 m) and planks (to 26 m) between low banks, and ropes and arches where the banks are high. They are kept only where they save enough walking, as every v18 link is.

## Where it fits

Laid on all ten sectors of the island (plan only, not solved), every sector takes three pieces of still water, one of them an oasis, and every sector but 0 takes a river. The wish was a couple of lakes a sector, half the deserts with an oasis and a river every other sector, so the sites are there to choose from.

## What it costs

- **Building**: every sector that gains water has to be solved, stitched, baked and gated again; the plan of paths, slides and links in it changes throughout, not only beside the water.
- **Drawing**: one draw call for each kind of water in a pack (lake, river, waterfall), and two triangles for each 2 m of river.
- **Reflections**: a river lies at no one level, so its probes are baked in 64 m reaches (`REACH` in `scripts/v18-skyline.mjs`). Bridges are not in them.

## The trial sector

Sector 6 has an oasis, a forest lake, a jungle lake under cliffs, and a 622 m river with six falls (4.6 to 20 m) from the snow to the sea. Eight logs and a rope bridge cross the river. It passes every walk and ladder check (no traps, every way on the graph walkable) and every shape check but one: a wall straight for 6 m of its height at 40,38,719, behind a waterfall. Bake it again with `bash tmp/v18water/all.sh 6`, about half an hour on the Mac; view it at `/tmp/v18/all.html?w=all&pre=i&skyline=skyline-inland`.

## Known limits

- A waterfall is one flat sheet, its edges showing where the cliff is not square to it, with no foam or mist at its foot.
- The desert's banks are smooth sand, not the jagged rock wished for.

- The water hides the bed: the rocks show on the banks and falls only.
- Nothing swims, drowns or is carried by the current yet; the gates only hold that nobody can walk in and be stuck.
- A river that crossed a sector border would need both sectors laid together. This one cannot.
