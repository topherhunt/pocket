I tasked Fable with rethinking the terrain generation system from scratch, laying out my complaints with the existing one. Fable built this breathtakingly pretty island terrain that achieved the sense of visual scale that I'm looking for.

The island can be previewed at commit `b28a286`, http://localhost:6271/v6.html. See also the screenshots in this folder.

What worked well:

- Gorgeous aesthetic in the macro.
- Each biome has a highly distinct look. This worked really well, especially for jungle, canyon, and desert. Claude: "a 3D signed field rather than a quantized heightmap, so a cliff exists only where two shelves differ, is as tall as that difference and dies out where they meet. Faces are pushed off their plan line by a per-biome style (lean, strata, flutes, bulges, chisel) so they batter and overhang, and trails in deep cuts get rock roofs (tunnels, arches, cave mouths)". The shift from "heightmap with minor carving" to "3D signed field" seems to give us way more flexibility in making each region look unique, and largely escaped the monotony that plagued the v4 and v5 rooms' cliffs & height variations.

What didn't work:

- the walkable regions themselves don't look/feel quite right. 
- First of all, they're not interconnected in the way that the pathability graph system would demand (fixable). 
- Second, they exclude mountainsides, so the world surface is divided into "mountains and karsts" (giant swaths of not walkable, purely aesthetic regions) and "flat stuff in between" (walkable but flat and boring). 
- Third, the walkable regions are flat boring blotches with no smaller octave of pathing / walling among them. We lose the micro orienteering challenge.

What I'm thinking next:

- I love the macro jaggedness of the terrain.
- I love the diversity of landforms per biome, and would actually love to tweak those and make them a bit more extreme.
- I'd like to generate the island terrain over several layers:
  1. Macro terrain (mountain forms, elevation differences)
  2. Grow biome-specific landforms by deforming the shapes . IDK what this means, or if this can sensibly be a 2nd step layered on after (1). eg in the snowlands sculpt the mountains a bit steeper and flatten out the valleys more; jungles' elevation differences turn into karsts and pillars of various thicknesses; deserts are broadly flattened into rolling dunes with some low broad mesas; canyons get tall vertical plateaus; swamp becomes mostly flat lowlands just 5m above sea level, riddled with 2m-20m wide channels 2-4m deep, with steep cragged rocky inclines achieving the height differential to neighboring regions; etc.
  3. Organically grow out pathability graphs on top of that. Cover the world in hundreds of rooms of diverse sizes and shapes, connected by branching (and often crossing-over) paths of various lengths and widths and windinesses. Do this by: (a) leveraging existing elevation variations to sculpt out flatter walkable regions (most walkable surfaces should be no steeper than 20deg, some can be up to 30deg) separated by impassable cliffs (0.5-1m ledges are climbable, 2-2.5m ledges can be dropped safely but not climbed up, and 5m+ ledges cannot be dropped down without dying). Ledges should continually vary in shape, angle, and height, and follow the native shapes/forms for that biome.