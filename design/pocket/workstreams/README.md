# Pocket workstreams

One brief per workstream, written so a session can pick one up cold. Every brief builds on the bible (`../README.md`) and cites it as `bible §N`; engine docs are cited as `DESIGN §N` (`design/NN-*.md`). A brief may be edited by the stream that owns it; the bible may not (changes go through Topher).

**Concurrent sessions:** several sessions may run streams at once. Each brief lists the directories it owns. Touch another stream's files only after saying so in chat (memory: concurrent sessions).

| Stream | Brief | Can start now? | Concept art |
|---|---|---|---|
| Creatures | [creatures.md](creatures.md) | Yes: roster draft in `../creatures/roster.md` | `../art/creatures/` |
| Peoples and NPCs | [peoples.md](peoples.md) | Yes | `../art/peoples/` |
| Architecture | [architecture.md](architecture.md) | Yes, per biome | `../art/architecture/` |
| Flora | [flora.md](flora.md) | Yes, per biome | `../art/flora/` |
| Shipwrecks | [shipwrecks.md](shipwrecks.md) | Yes: the first in-engine asset | `../art/architecture/wreck-*` |
| Terrain and biomes | [terrain.md](terrain.md) | Yes: blocks placement for everything else | -- |
| Combat and taming | [combat-taming.md](combat-taming.md) | After a roster v1 | -- |
| Corruption | [corruption.md](corruption.md) | After terrain's biome map | -- |
| Trust and languages | [trust-languages.md](trust-languages.md) | Yes: data model first | -- |
| Quests | [quests.md](quests.md) | After trust's event log | -- |

## Concept art

`node --env-file=.env tools/concept/generate.mjs <manifest> --budget=<usd>` reads `tools/concept/<manifest>.json` and writes 1000 px JPEGs to `design/pocket/art/<manifest>/`. It spends real money (FLUX 3, about $0.05 an image) and logs every call to `tools/concept/spend.jsonl`; get Topher's approval for a budget before a run. `creatures.json` is generated from the roster by `tools/concept/roster-manifest.mjs`; the other manifests are hand-written. `node tools/concept/gallery.mjs` rebuilds `../art/index.html`, a page of every image with its prompt. Concept art is reference for mood and silhouette, not a spec: where a picture and the bible disagree, the bible wins.
