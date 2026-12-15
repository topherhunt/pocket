# archive/

Code that is deliberately kept but deliberately not loaded. Nothing in here is imported by any page, and nothing in here should be edited by a repo-wide sweep -- if a mechanical change would touch a file here, the right move is to skip it, because the point of the folder is that these files are frozen at the state they were last known to work in.

Each subfolder answers three questions: what it is, why it is parked, and what would bring it back. If you cannot answer the third one, the code should be deleted instead -- git remembers it either way.

## aurora-mesh/

`aurora.js` (862 lines) and its catalogue `aurora-patterns.js` (579 lines): the band-mesh aurora, a few hundred quads swept along splines, one per named form in a table of sixteen. See `design/13-aurora-and-sky.md` §13 for the algorithm and `design/history/aurora-rounds-4-6.md` for how the catalogue reached its current shape.

**Why it is parked.** `src/v2/render/aurora.js` replaced it with the shader lab's `skymap` curtain, which draws a field rather than a band and so gets forking, braiding and ray structure for free -- things a strip with two edges cannot do at any triangle count. The world draws the field now; nothing draws the mesh.

**What would bring it back: the Quest measurement.** The field's cost argument is that its forty taps are paid on a 512x64 buffer once per frame instead of per fragment, which on desktop makes a full sky dome nearly free. That has not been measured on Quest 2 hardware. If the four offscreen passes turn out to cost more than the headset can spare -- fill rate at 72 Hz on a mobile tiler is the risk, not the tap count -- the band mesh is the fallback, because its cost is a few hundred additive quads and nothing else.

**Resurrecting it** is a two-line change in `src/v2/main.js`: the mesh mirrors `SkyAurora`'s public surface exactly (`mesh`, `update(head, state, elapsedReal)`, `cyclePattern`, `setPattern`, `label`, `blurb`, `dispose`), and it shares `VISIBLE_AT = 0.004` so the hour the aurora appears does not shift. Move the two files back to `src/` and undo the `../../src/` import prefixes at the top of each.

**It carries its own gate.** `archive/aurora-mesh/check-aurora-mesh.mjs` asserts its geometry, its noise budget, its meander and its shader hygiene, so it stays known-good rather than rotting into something that would need a week of re-tuning on the day it is wanted. Run it by hand -- `node archive/aurora-mesh/check-aurora-mesh.mjs` -- because it is deliberately **not** in `npm run check`: live code must not depend on this folder, and that includes the suite that gates live code. It shares the redeclaration scanner at `scripts/lib/glsl-scope.mjs` with `scripts/check-daynight.mjs`, which is the one dependency direction allowed here (archive may import from the tree, never the reverse). If the Quest measurement comes back favourable and the mesh is never wanted again, delete the folder and its gate together.

## v6-1-b28a286/

Stills (12) and a README for v6.1, the first v6 terrain generator (commit `b28a286`). Unlike the other folders here its code is live beside the tree's: `src/v6-1/`, `scripts/v6-1-bake.mjs` and `v6-1.html`, the committed files with only paths changed.

**Why it is kept.** Topher named its snowy range the look to get back to (2026-12-13): natural mountains with paths carved in. v8's snow is judged against it.

**What would retire it:** a terrain version whose snow he rules as good or better. Then delete `src/v6-1/`, the bake script and the page, and keep the stills.

## v11a (in the tree, not in this folder)

v11's four layers as Topher reviewed them on 2026-12-15: `src/v11a/` (a copy of `src/v11/` at that moment with only paths changed), `v11a.html` and the bakes in `public/world-v11a/` (untracked, 148 MB). Open `v11a.html?w=coast&cam=-672,27,-873,-623,-49,-830` beside the same camera in `v11.html`.

**Why it is kept.** It is the build his review rulings point at (the coast brush's "big spliney curves", the snow's scoops, the canyon's one slab, the shallow sea), so each fix to layers 1 to 3 can be judged against what it replaced; and it is the only place v10's path carving still stands baked over v11's land (`?w=joined`).

**What would retire it:** his ruling that the rebuilt layers 1 to 3 are better, and a path layer built to `design/pocket/17-paths-v11.md`. Then delete `src/v11a/`, `v11a.html` and `public/world-v11a/`.

## v11b (in the tree, not in this folder)

v11's layers 1 to 3 as Topher reviewed them later on 2026-12-15 ("way better on most fronts"): `src/v11b/`, `v11b.html` and `public/world-v11b/` (untracked), made by `node tmp/v11/freeze.mjs v11b`. Open `v11b.html?w=land&cam=685,116,221,618,71,281` beside the same camera in `v11.html`.

**Why it is kept.** It is the build his "v11b reviewed" rulings point at: the 60 m mesa, the spliney canyon lips, the coast brush that raised cliffs of its own and shallowed the sea off a beach. `tmp/v11/faces.mjs v11b` and `walls.mjs v11b` measure it beside the current build.

**What would retire it:** his ruling that v11c's canyon and coast are better. Then delete `src/v11b/`, `v11b.html` and `public/world-v11b/`.

## v11c (in the tree, not in this folder)

v11's layers 1 to 3 as Topher reviewed them last on 2026-12-15: `src/v11c/`, `v11c.html` and `public/world-v11c/` (untracked, 127 MB), made by `node tmp/v11/freeze.mjs v11c`. Open `v11c.html?w=coast&cam=719,27,850,817,7,861` beside the same camera in `v11.html`.

**Why it is kept.** It is the build his "v11c reviewed" rulings point at: the canyon of "too many tiny little mesas" that follow the mountain's contour, and the swamp's even seawall rim. It is still flat-shaded.

**What would retire it:** his ruling that v11d's canyon and swamp rim are better. Then delete `src/v11c/`, `v11c.html` and `public/world-v11c/`.

## v6-a0f6049-provisional-winner/

Stills (76), clips (6) and a README for the v6 terrain generator as of commit `a0f6049`, which Topher ruled the provisional winner on 2026-12-13 ("by far the best-looking one so far"). The generator itself is not copied here: it is `src/v6/`, `scripts/v6-bake.mjs` and `v6.html`, still in the tree. Open `index.html` for the gallery; the README holds the ruling, the build, the known faults and the exact steps to return to it. About 87 MB of media, which the owner decides whether to commit.

**Why it is parked.** v7 (`src/v7`, `design/pocket/11-terrain-v7.md`) is a separate copy that fixes its faults (bridges to dead ends, unreachable ground, one bridge form, canyon-like snow); this folder is the reference for what to keep.

**What would bring it back:** a later terrain version that loses its look (carved pathways and grooves, land first, thousands of small tilted rooms, many bridges, per-biome cliff styles). Compare against these stills, then regress as the README describes.

## aurora-dragons/

The Aurora world's fen dragon (`fen-dragon.glb` + its texture), the dragon egg prop (`egg-dragon.glb` + texture) and three dragon sounds (roar, growl, wingbeats). Parked because Pocket has only roster creatures; the dragon renderer and roosts are deleted, and their flight behaviour lives on as the unwired toolkit `src/sim/flight.js` (design/pocket/creatures/flight-toolkit.md). What would bring them back: a roster creature that wants this body or these sounds -- copy the file into `public/` and wire it from the roster, not from a dragon layer.
