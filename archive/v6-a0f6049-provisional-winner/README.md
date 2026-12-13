# v6 at a0f6049: provisional winner

On 2026-12-13 Topher ruled that the v6 terrain generator as of git commit `a0f6049` ("Rebuild v6 as land first, then thousands of small tilted rooms cut from it") is the provisional winner: "by far the best-looking one so far". His words: "Overall this is an absolutely fantastic improvement. I'm very, very excited and impressed and pleased to see how you've carved out all of these very enticing-looking pathways and channels and grooves in this world." He asked that it be documented "so that we don't lose track of that in case we backslide in the future and want to regress to this", and added "sculpting the world comes first, and I think we're damn close to having something absolutely kickass." This folder holds what that iteration looked like and how to get back to it. The ruling is recorded in `design/pocket/00-requirements.md`.

## What it looks like

Open `index.html`, either through the dev server at `http://localhost:6271/archive/v6-a0f6049-provisional-winner/index.html` or directly from disk (from disk the gallery cannot load its list and says so; the clips still play). It shows the clips and 76 stills in seven groups: whole island, forest, swamp, desert, jungle, canyon, snow. `stills/views.json` lists each still as `{group, label, query, caption}`; the image is `stills/<label>.jpg` (1400x860).

- `clips/aerial.mp4`: an orbit of the whole island.
- `clips/walk-forest.mp4`: a walk along the room graph at eye height through the forest.
- `clips/walk-forest-2.mp4`: a second forest walk.
- `clips/walk-snow.mp4`: a walk through the snow.
- `clips/walk-canyon.mp4`: a walk through the canyon.
- `clips/walk-swamp.mp4`: a walk through the swamp.

The media is about 87 MB (clips 74 MB, stills 12 MB). Whether it is committed is the owner's decision.

## How it is built

Full description and numbers: `design/pocket/10-terrain-v6.md`. The layers, in order:

- `src/v6/world.js`: macro land (a coast of radius about 1240 m, five biome sectors round a snow crown) and one landform deformer per biome, giving one elevation `T(x, z)`.
- `src/v6/plan.js`: about 52,000 warped Voronoi cells clustered into rooms, each a tilted plane fitted to its cells and knocked off true per biome. Every border between two planes is a ledge that pinches out where the planes cross. Borders that pinch out are gates; the plan adds crossings (nudges, fords, spans), breaches into walled-off ground, and a solver levels each link. Spans are rock arches or rope bridges.
- `src/v6/field.js`: an analytic signed field over any window of the plan; each room is a prism, pushed in and out with depth by a per-biome rock style (lean, strata, flutes, bulges, blocks). Arches are brushes in the field.
- `src/v6/nets.js` (surface nets mesher), `src/v6/paint.js` (vertex colour, rock mask, occlusion, sun shadow, worn tracks), `src/v6/tile.js` (`buildTile`, the one place a tile is made).
- `scripts/v6-bake.mjs` bakes 256 m tiles at 4 m; `src/v6/view.js` is a quadtree viewer that builds finer tiles live.
- Seed 1: 52,354 sites; 8,974 rooms; 4,727 natural gates; 8,960 links; 414 spans (150 rock arches, 264 rope bridges); 121 breaches; 96.1% of ground reached by the plan's own check. Ledges by border sample: level 18.0%, climb 6.0%, drop 17.1%, hurt 14.6%, deadly 37.5%, water 6.8%. Bake: 99 tiles, 1.54 M triangles, 23,734 trees and boulders, 38 MB in `public/world-v6/island` (gitignored, rebuilt by the bake).

## What made it win

The qualities to protect if a later version backslides:

- Carved, enticing pathways, channels and grooves across the whole surface, the thing Topher named first.
- Land first, rooms cut from it: the world is sculpted as terrain (macro form, then a per-biome landform), and the walkable rooms are cut out of that land rather than the land being built around rooms.
- Thousands of small tilted rooms, each its own plane, so ledges vary in height along their run and pinch out where planes cross; there are no terraces.
- Many bridges, giving crossovers and 3-dimensionality to the traversal: "I love that you added so many bridges, and we really want that many bridges."
- Per-biome cliff styles from the signed field (lean, strata, flutes, bulges, blocks), so ledges batter and overhang differently in each biome, and each biome keeps a distinct look.

## Known faults at this commit

These are what v7 sets out to fix (`src/v7`, `design/pocket/11-terrain-v7.md`; the rulings are in `00-requirements.md` under 2026-12-13):

- Bridges that cross to dead ends, and bridges whose ends block each other.
- Every bridge is a rope bridge, and no natural rock arch could be seen, though the plan counts 150.
- Walkable ground that cannot be reached: some snow peaks, and "thousands of little walkable islands" in the swamp.
- A few survivable drops into places with no way out.
- Snow that "looks too canyon-like": level paths over sheer or concave drops, where sloping, jagged faces were wanted.
- The plan's own check (96.1% of ground reached, no trapping room) did not match what Topher saw in the built ground.

## How to get back to it

- The generator is `src/v6/` plus `scripts/v6-bake.mjs` and `v6.html`. v7 is a separate copy in `src/v7`, so `src/v6` is meant to stay as it was at `a0f6049`, with one exception: `src/v6/view.js` got new flying controls after this commit (pointer lock, space up, shift down, speed by height above ground). At `a0f6049` the viewer was drag to look, WASD and Q/E, shift for speed, G to walk. The generator files (world, plan, field, nets, paint, tile) are unchanged.
- To check `src/v6` still matches: `git diff a0f6049 -- src/v6 scripts/v6-bake.mjs v6.html` (read-only).
- To see any file as it was: `git show a0f6049:src/v6/plan.js` (read-only). Restoring files from the commit is a git write, which is the owner's to run.
- Bake and view: `node scripts/v6-bake.mjs island 1` (writes `public/world-v6/island`, about 38 MB, about 10 s), `npm start`, then `http://localhost:6271/v6.html`. The bake is deterministic for seed 1; `index.json` carries a `sig` the viewer compares to warn of a stale bake.
- Any still can be revisited live: open `http://localhost:6271/v6.html?<query>` with its `query` from `stills/views.json`.
- The capture tools that made this folder are scratch files under `tmp/v6/` (gitignored): `archive.mjs` (the view list and the clips), `shots.mjs`, `fly.mjs`.

## What would bring it back

If a later terrain version loses the look described under "What made it win", compare it against these stills first, then regress as described under "How to get back to it".
