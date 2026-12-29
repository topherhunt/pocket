# The hollow

A trial, not ruled: a glade inside a snow mountain, to see whether the Bonewardens' villages belong in one (`peoples/villages.md` "The Bonewardens"). See it at `hollow.html`, which is the content planning page's viewer, controls and foliage on this one piece of ground.

**What it is.** An uneven round floor about 135 m across, its walls upright for 10 m and then closing over to a dome 74 m up, with one jagged opening about 40 m wide. Sun falls through the opening onto the middle of the floor. Grass in the middle, snow round the foot of the walls and in patches inward, none near water; eleven pools, 5 to 17 m across. Nearly all of the floor can be walked, pools included.

**How it is made.** `src/hollow/field.js` is the shape, as metres into the rock at any point: a dome, the opening, the floor with its pools, the mountain outside, and v19's blocky crag noise on the walls. `node scripts/hollow-bake.mjs` (about 20 s, no cloud) meshes it, simplifies it, bakes its light and colour, scatters the plants and writes `public/hollow/` in v19's pack format, so `src/v19/view.js` draws it unchanged. Edit the shape or the tunables at the head of those two files, bake, reload.

- **All LOD0:** about 97k triangles in 112 tiles of 32 m, 70k of them in 49 draw calls from the start, before the plants. Larger tiles would cut the draw calls. Not yet timed on the Quest.
- **Light:** the viewer lights shade by the slope of the ground alone, which leaves a cave's walls flat, so the bake paints the light from the opening and off the floor into the rock's colour.
- **`soil.bin` is two halves,** the soils and then the snow. Interleaved, it loads without an error and draws the wrong ground.
- **`shade()` wraps past the side of the floor plan it is given,** so the bake hands it one as wide as the mountain.
- **Trees and boulders are lit alike** in sun and shade, at half the sun.

**Not made:** a way in, steam on the pools, any buildings, and a place on the island. The mountain needs to be about 230 m wide where the floor lies.
