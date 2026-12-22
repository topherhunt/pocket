# Project agent instructions

Run `npm run build` after each code change to ensure nothing was broken.

When the user asks to generate imagery for this project, use the project's Fluxcline image
generation harness rather than Codex's built-in image-generation system. For simple, deliberately
small graphics such as pixel art, generate them deterministically in code instead. Keep generated
assets appropriate to their runtime use: small, stylized, and cheap to load when they are intended
for the Quest client.

## Draw calls bind, not triangles

On the Quest 2 the limit is draw calls and what the engine supports, not triangles (`design/05-rendering.md` "on a Quest 2 the crossover is not a crossover"). `BatchedMesh` is out for anything shipped: it measured 5 fps against 50-60 as instanced. Anything repeated is an `InstancedMesh` of one shape; textures may differ per instance, the shape may not. A creature, person or prop draws one mesh, its LOD0, then a 2-triangle card in the shared SharedCards pool. A lower mesh tier is another draw call for every shape, so swallow the triangles instead. Static near geometry, such as a village's buildings and props, merges into one mesh. Speak of LODs as the runtime draws them; tiers a ship tool writes and nothing draws are dead weight, not part of the design.

## Every generated mesh takes the adaptive build

No generated mesh ships without it: creature, person, prop, building or plant (`design/43-remesh.md` "Adaptive collapse and weighted texels"). Triangles go where the shape would lose most, texels where the picture would, in the same map size at no cost per frame. Tag a new set with its review batch first (`node tools/assets/batch.mjs --note "<what it is>" <ids>`; the build refuses an untagged asset), build it with `node tools/mesh/adaptive/build.mjs <id>`, check it in `models.html#<id>`, then ship it as §43 "Shipping it" says. The build stamps the mesh, the ship tools refuse one without the stamp, and `scripts/check-mesh-dna.mjs` fails on one that shipped without it. Never resize a built map or encode it twice: the build keeps it lossless and the ship tool writes it once, as quality 90 WebP. Never add to that check's exemptions to get past it: a new kind of mesh gets a stage in `build.mjs` and a rule in the check. The tools ship that LOD0 and nothing coarser; what draws past it is `design/05-rendering.md` "What the runtime draws".

## Heavy jobs share one 16 GB Mac

On 2026-12-18 the Mac crashed and took every session's running work with it. Several sessions were running mesh, rig and terrain jobs at once, macOS had just killed about 100 idle processes for memory, and the memory controller then reported a fatal error. The cause is unproven, hardware included, but the load is the part we control.

- **Send it to the cloud if it can go.** `node tools/mesh/adaptive/build.mjs --cloud <ids>` builds meshes on Modal, and `tools/cloud/run.py` takes any other job. Do so whenever this Mac is busy or work would queue on it. Every session shares one $40 limit, so tell Topher the expected cost as a run starts.
- **Look before starting a heavy job** (Blender, a mesh build, a terrain bake): `uptime` and `memory_pressure`. Run one heavy job per session, under a 4 GB cap, and wait if other sessions already have several going.
- **Launch no programs in a tight loop.** A memory watchdog reads `/bin/ps` by its full path, once a second at most: from node, a bare `ps` is tried in every `PATH` folder, and each miss costs a process ID, about ten a call. Never wait by launching `sleep`: use `setTimeout`, or `Atomics.wait` where the code is synchronous.
- **Expect to be cut off.** A job over about 20 minutes writes what it has finished as it goes and can start again from there, and it replaces the last good output only once the new one is whole.

## Topher's rulings

Every explicit request or ruling from Topher goes into `design/pocket/00-requirements.md` the same session, under its subject. If it conflicts with that file or any bible doc, change neither: add it to that file's Open conflicts table and flag it to Topher in chat, unmissably, and ask how to reconcile.

## The comment ratchet

Comments in this repo run about 43% of non-blank JS lines, and they got there one well-meaning session at a time. That ratio is the reason a single discovery question can cost 100K tokens: answering "how does rock LOD work?" means reading `rocks.js` + `rock-bank.js` + `check-rocks.mjs`, and most of what gets read is prose. Every line you add is a line every future session pays to read.

**A comment states what is true now, not how it got that way.** The findings, the rejected alternatives, the measurements, the round-by-round tuning log -- those belong in `design/`, and chronology specifically belongs in `design/history/`. `design/` is the healthy part of this repo precisely because it enforces that split; the code comments became the journal `design/` refuses to be. Cite the doc (`DESIGN.md §N`) instead of restating it.

**When you change code, rewrite the comment that is now wrong.** Do not add a second comment beside it. Do not leave "previously we..." or "this used to...". If the comment and the code disagree, one of them is a bug.

**Earn the lines.** A trap that fails silently and photogenically is worth five lines explaining it -- that is the class of comment this codebase should keep. Restating what the next line plainly does is worth zero. When a header block grows past ~10 lines, that is the signal to move the body into `design/` and leave a pointer.

**Deleting is half the edit.** A refinement pass that is significantly net-additive without several genuinely new facts means you appended. Check the diff's `+`/`-` balance before you call the work done.
