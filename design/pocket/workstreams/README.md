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
- **`node tools/concept/gallery.mjs` rewrites the shared `art/index.html`**: announce before running it.
- **Animation is authored, never retargeted from a library.** Clips are specs in `tools/creatures/anim/clips/<plan>/`, solved per rig and baked into vertex-animation textures (DESIGN §27).
- **No git writes.** Run `npm run build` and your stream's gates after each code change. Keep your brief current: rewrite what changed, don't append a log.

## Streams

| Stream | Brief | Can start now? | Concept art |
|---|---|---|---|
| Creatures | [creatures.md](creatures.md) | **Running** (mesh-source images) | `../art/creatures/`, `../art/mesh-sources/` |
| Mesh pipeline | DESIGN §43 | **Running** (owns `tools/mesh/*`) | -- |
| Terrain and biomes | [terrain.md](terrain.md) | Yes: blocks placement for everything else | -- |
| World map | [world-map.md](world-map.md) | Yes: the plan on the island, headless | -- |
| Flora | [flora.md](flora.md) | Yes: species list and mesh-source images | `../art/flora/` |
| Town props | [props.md](props.md) | Yes: prop list and mesh-source images | `../art/architecture/village-*` |
| Peoples and NPCs | [peoples.md](peoples.md) | Yes: humans first | `../art/peoples/` |
| Wildlife | [wildlife.md](wildlife.md) | Yes: forest habitats first | -- |
| Combat and taming | [combat-taming.md](combat-taming.md) | Yes: rules doc first, worked through with Topher | -- |
| Quests | [quests.md](quests.md) | Yes: building blocks; the opening once its parts land | -- |
| Architecture | [architecture.md](architecture.md) | Yes: the forest coast village first | `../art/architecture/` |
| Shipwrecks | [shipwrecks.md](shipwrecks.md) | Yes: the first in-engine asset | `../art/architecture/wreck-*` |
| Trust and languages | [trust-languages.md](trust-languages.md) | Yes: data model first | -- |
| Corruption | [corruption.md](corruption.md) | After terrain's biome map | -- |

## Concept art

`node --env-file=.env tools/concept/generate.mjs <manifest> --budget=<usd>` reads `tools/concept/<manifest>.json` and writes 1000 px JPEGs to `design/pocket/art/<manifest>/`. It spends real money (FLUX 3, about $0.05 an image) and logs every call to `tools/concept/spend.jsonl`. `creatures.json` is generated from the roster by `tools/concept/roster-manifest.mjs`; the other manifests are hand-written. Concept art is reference for mood and silhouette, not a spec: where a picture and the bible disagree, the bible wins.
