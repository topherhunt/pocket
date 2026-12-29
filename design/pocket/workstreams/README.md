# Pocket workstreams

One brief per workstream, written so a session can pick one up cold. Every brief builds on the bible (`../README.md`) and cites it as `bible §N`; engine docs are cited as `DESIGN §N` (`design/NN-*.md`). A brief may be edited by the stream that owns it; the bible may not (changes go through Topher).

## Starting a session

Paste this, with the brief's name filled in:

> You are the Pocket **<stream>** session. Read `design/pocket/workstreams/README.md`, then `design/pocket/workstreams/<brief>.md`, and start on its first open deliverable. Other sessions are working in this repo at the same time.

Every session follows these on top of `CLAUDE.md` and `AGENTS.md`:

- **Stay in your files.** Each brief lists what it owns. Before touching anything else, say so in chat and check for peers (`ListAgents`). A failing gate on a file you didn't touch may be a peer's half-landed edit: check its mtime and re-run before diagnosing.
- **Every paid run needs Topher's explicit consent for that run**, with image or mesh count and expected cost stated first. If the run is denied, hand him the exact `!` command. All sessions share one OpenRouter key capped at $40/month, which counts calls outside `tools/concept/spend.jsonl`, so total the ledger before asking and say what it leaves.
- **Mesh-source images go in your stream's own manifest** (`tools/concept/<stream>-mesh.json`, output `art/<stream>-mesh/`), never in `mesh-sources.json`, which is the creature session's. Prompts follow DESIGN §29's rules (positive statements only, flat underside, true scale in metres, solid bodies with no smoke or spray) and the creature lessons in `mesh-sources.json`'s style block.
- **Meshes** go image → Runware TRELLIS (`tools/creatures/runware.mjs`, dense source) → DESIGN §43's sealed remesh. `tools/mesh/*` and `design/43-remesh.md` belong to the pipeline session: report remesh problems to it rather than patching them. Blender and mesh jobs run one asset per process, under 4 GB.
- **`node tools/concept/gallery.mjs` rewrites the shared `art/index.html` and its page per manifest**: announce before running it.
- **Animation is authored, never retargeted from a library.** Clips are specs in `tools/creatures/anim/clips/<plan>/`, solved per rig and baked into vertex-animation textures (DESIGN §27).
- **No git writes.** Run `npm run build` and your stream's gates after each code change. Keep your brief current: rewrite what changed, don't append a log.

## Streams

Each brief's deliverables say what is in and what comes next.

| Stream | Brief | Concept art |
|---|---|---|
| Creatures | [creatures.md](creatures.md) | `../art/creatures/`, `../art/mesh-sources/` |
| Mesh pipeline | DESIGN §43 | -- |
| Terrain and biomes | [terrain.md](terrain.md) | -- |
| World map | [world-map.md](world-map.md) | -- |
| Flora | [flora.md](flora.md) | `../art/flora/` |
| Town props | [props.md](props.md) | `../art/architecture/village-*` |
| Peoples and NPCs | [peoples.md](peoples.md) | `../art/peoples/` |
| Wildlife | [wildlife.md](wildlife.md) | -- |
| Combat and taming | [combat-taming.md](combat-taming.md) | -- |
| Quests | [quests.md](quests.md) | -- |
| Architecture | [architecture.md](architecture.md) | `../art/architecture/` |
| Shipwrecks | [shipwrecks.md](shipwrecks.md) | `../art/architecture/wreck-*` |
| Trust and languages | [trust-languages.md](trust-languages.md) | -- |
| Corruption | [corruption.md](corruption.md) | -- |
| Audio | no brief yet, unowned; the opening's beat 0 is "Sound first" (`../quests/opening.md`) | -- |

## Concept art

`node --env-file=.env tools/concept/generate.mjs <manifest> --budget=<usd>` reads `tools/concept/<manifest>.json` and writes 1000 px JPEGs to `design/pocket/art/<manifest>/`. It spends real money (FLUX 3, about $0.05 an image) and logs every call to `tools/concept/spend.jsonl`. `creatures.json` is generated from the roster by `tools/concept/roster-manifest.mjs`; the other manifests are hand-written. Concept art is reference for mood and silhouette, not a spec: where a picture and the bible disagree, the bible wins.
