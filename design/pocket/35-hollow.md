# The hollow

A trial, not ruled: a glade inside a snow mountain, to see whether the Bonewardens' villages belong in one (`peoples/villages.md` "The Bonewardens"). See it at `hollow.html`, which is the content planning page's viewer, controls and foliage on this one piece of ground.

**What it is.** A misshapen floor about 160 m by 140 m that falls from ledges round the outside, up to 41 m, to a hot spring in the middle at 24 m, 24 m across and 4.7 m deep. Eight more springs, 8 to 12 m across and 2.2 to 2.9 m deep, lie at heights of their own from 27 to 39 m; their beds are sand, or rock where steep. The walls are layer 5's broken cliffs grown to a cave's size, closing over to one jagged opening that lets the sun onto the middle. Grass in the middle, snow toward the walls, and eight pines of about 38 m round the outskirts. There is no sea.

**How it is made.** `node scripts/hollow-bake.mjs` (about 80 s, no cloud) does all of it and writes `public/hollow/` in v19's pack format, which `src/v19/view.js` draws unchanged.

1. **The floor is v19's, graph first.** `src/hollow/land.js` gives the outline (`rim`), the springs and the lie of the land; v19's own planner lays slabs and ways on it, its solver settles their heights, and its field dresses the ledges. "Show paths" draws that graph: 38 rooms, all in reach, 60 ways. No way has rock in the 3 m over it, and all the open floor is reached on foot.
2. **The rock is `src/hollow/field.js`,** metres into the rock at any point: a dome over the outline, two soft bumps of 41 m and 19 m, then four octaves of tilted blocks from 30 m down to 2.8 m. No block stands square to the ground, or its faces read as gouges and flat ledges.
3. **The bake** meshes the two together, simplifies, paints the ground with v19's painter and scatters the plants by the overworld's rules.

- **All LOD0:** about 77k triangles in 104 tiles of 32 m, some 60k of them in 43 draw calls from the start, before the plants. Larger tiles would cut the draw calls. Not yet timed on the Quest.
- **SHELL must exceed all that `crag()` can carve,** or daylight shows through the walls.
- **The floor runs on past the outline** where the walls are carved out over it (OUT_BY), or bare stone shows there.
- **Rock is creased at sharp turns** (`crease`); shaded smooth throughout, crags look like dough.
- **Light:** the viewer lights shade by the slope of the ground alone, which leaves a cave's walls flat, so the bake paints the light from the opening and off the floor into the rock's colour.
- **`soil.bin` is two halves,** the soils and then the snow. Interleaved, it loads without an error and draws the wrong ground.
- **`shade()` wraps past the side of the floor plan it is given,** so the bake hands it one as wide as the mountain.
- **Trees and boulders are lit alike** in sun and shade, at half the sun.

**Not made:** a way in, steam on the springs, any buildings, and a place on the island. The mountain needs to be about 330 m wide where the floor lies.
