# v6.1 (commit b28a286)

This is the first v6 island generator, as committed in b28a286, named "v6.1" by Topher on 2026-12-13. It is kept as the reference for the look of natural snowy mountains: a central snow crown of sharp blue-grey peaks (about 400 m) around a flat snowy basin.

The code lives in `src/v6-1/`, the bake script in `scripts/v6-1-bake.mjs` and the viewer page in `v6-1.html`. They are the b28a286 files with only import paths, the output folder and the viewer's fetch path and script tag changed, plus a `window.__cam(x, y, z, tx, ty, tz)` hook in `src/v6-1/view.js` for capture scripts. The generation code is untouched. The current `src/v6/` is a later rewrite (v6.2) and is unrelated.

Bake the whole island with `node scripts/v6-1-bake.mjs island 0 0 2700 3` (arguments: name, centre x, centre z, size in m, resolution in m, seed). It takes about 6 s, peaks near 310 MB of RAM and writes about 61 MB (2.56 M triangles, 165 tiles) to `public/world-v6-1/island/`, which is gitignored.

View it on the running dev server at `http://localhost:6271/v6-1.html?w=island`. URL params are `w` (bake name), `cam=x,y,z,tx,ty,tz` (eye and target in metres, +z is south), `eye=x,z,heading,tilt,height`, `fov` and `hud=0`; drag to look, WASD and Q/E to fly, shift for speed.

The island is about 2.5 km across and centred on the origin; the snow crown spans roughly x -780 to 700 and z -700 to 450, and its highest tile is near x 0 to 190, z -380 to 0.

`stills/` holds 12 JPEGs at 1600x900 shot headlessly with `tmp/v6-1/shots.mjs` (copy of `tmp/v6/shots.mjs`).

`range-from-south`, `range-from-north`, `range-from-east` and `range-from-west` are oblique aerials of the snowy range from about 700 to 1000 m out.

`range-high-southeast` looks down on the whole crown from 750 m up, and `range-low-northwest` skims the crown from the northwest ridge.

`inside-range-looking-northeast` and `inside-range-looking-southwest` fly through the range at about 420 m, looking along the basin between the peaks.

`island-from-south`, `island-from-north`, `island-from-east` and `island-from-west` show the whole island from 2.3 km out, with the other biomes (meadow, autumn forest, canyon mesas, lakes) around the crown.
