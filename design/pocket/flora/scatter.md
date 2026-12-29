# Island flora scatter

How `Flora` (`src/v2/render/flora.js`) plants the island, and the numbers it is held to. The workstream brief (`../workstreams/flora.md` deliverable 6) has the status; this has the law.

## The law

`ISLAND` is a table per `v3/biomes.js` class: a slope limit and a list of plants `{ id, d, scale?, reach? }`. `d` is stems per m², flat or a ramp `{ base, w, by, from, to }` over altitude above the snow line (`above`) or metres to the sea (`coast`). A class is picked per candidate off the BiomeQuery's blend weights (`classRoll`), so borders mix and a biome's heart grows only its own list; the plant is picked by weight (`speciesRoll`). Both draws come off the `lawRand` stream, so the old world's trees never move.

- **Forest:** oak 0.0014; pine ramps in with height (0.0005 to 0.0095); palm within ~25 m of the sea; antlerbush 0.01 (reach 80, scale 1.0-1.8).
- **Jungle:** strangler 0.0012, lanternfruit 0.005, palm 0.0008 inland rising to 0.0068 at the coast, snapjaw 0.01 (reach 80, scale 1.0-1.6), and the ground flora (reach 100): trumpetbloom 0.012, flamebract 0.008, fiddlecrown 0.014, stripeleaf 0.014, padlily 0.006. Reach 100 and not 80 keeps the candidate density (and so the pool claim) inside FLORA_POOL_CARDS; at 80 the island claims 57,270 against 49,152 and the boot throws.
- **Swamp:** mangrove 0.0012 at scale 0.45-0.75 (a player walks between them), drowned 0.0008, palm near the sea, gulletwort 0.008 and mistpuff 0.012 (reach 80; mistpuff scale 1.5-3.0).
- **Desert:** candelabra 0.0012, wellbarrel 0.003 (reach 80), saltspire 0.012 (reach 80, scale 1.2-2.0). UNDERGROWTH: no ferns, grass 0.1.
- **Canyon:** juniper 0.0002 at scale 0.85-1.7 (5-10 m, never dwarf; rare on purpose); stonecup 0.012 (reach 80, scale 1.5-3.0) and wellbarrel 0.003 (scale 0.8-1.3, reach 80) are the small plants; palm near the sea. Stone, not foliage, carries the canyon's cover: see Canyon rocks.
- **Snow:** pine 0.008, bristlecone ramping in above the snow line, snowcandle 0.004 (reach 80).
- `alpine` thins (to 25%) and stunts (to 60%) every class over 250 m above the snow line.

Topher's tuning asks behind these: oaks at least 4x sparser, forests and swamps much sparser, canyon junipers rare enough to feel special, palms rare except right by the water, zero ferns and barely any grass in the desert (2026-10-22); small plants plainly visible in every biome, trees thinned to suit their size, mangroves small enough to walk between (2026-10-23).

**Why small plants read as missing.** They shipped and were placed, but at d 0.002-0.01 (one per 8-20 m) and scale near 1 on 0.45-1.8 m plants, so they vanished in the grass. Raising d 2.5-5x and the scale ranges is the fix. The planned free small flora (flowers, reeds, thistle, moonbell, saplings, ladder vine, glowcap) was never built: no art, no card generator, no hanging-strand generator.

**Reach.** The graded thinning keeps a candidate of rank u out to `fullRadius * u^(-1/falloff)`. A plant with a reach takes only ranks u ≥ `(fullRadius/reach)^falloff`, so it is never drawn past its reach (plus up to a 25 m tile's quantisation), and its d is divided by the share of ranks it keeps, so near density holds. Small plants therefore never cost a far card. Reach must be over FULL_RADIUS (50 m); the law throws otherwise. The candidate density is the busiest class's sum of d times the reach gain (about 2.2 at reach 80, 4.8 at 64), and it sizes the pool: `maxInstances + FADE_MAX_INFLIGHT` must fit `FLORA_POOL_CARDS` (49,152).

**Size.** `FLORA_FORM` holds each species' trunk radius, first-bough height, scale range and sway. A plant's `scale` overrides the range. The law throws if a trunk at the top of its range passes `TRUNK_MAX_M` (2 m, exported from flora.js; sticks.js pads its trunk search by it).

**Clumps.** On the island a tree may draw as a clump card only if it is a reachless plant standing where reachless stems total at least `ISLAND.wood` (0.004 per m²).

## Card budget

No more than about 1,000 cards of small plants on screen at once (Topher, 2026-10-22); more is a bug in the law or the cull, not a pool to grow. Trees are free of it since 2026-12-29, and have a limit of 5,000 drawn instead ([ragged-trees.md](ragged-trees.md)). This older scatter still keeps trees and plants together under 1,000 in any 110° view, which is stricter than asked. `scripts/check-flora-island.mjs` (in `npm run check`) grows the whole 1.5 km scatter at up to three hearts per biome (14 sites) and fails over 1,000.

To meet it, the island thins at `ISLAND.falloff` 1.3 instead of FALLOFF 1. At 1, the far ring holds about twice as many cards, which would put the forest near the limit. At the tuning above, the worst view is 388 (snow heart at (-235, 236)); the jungle's worst is 375 in view and 1,012 around, the forest's 277 in view. The gate counts lakes as dry ground, and its canyon heart at (1178, -549) is in fact a lake.

The trees pool is about 16.6k instances, and about 1,600 stand at a forest heart.

## Canyon rocks

The canyon's cover is stone. `rocks.js` has an eighth bed, `crags` (field 11, `biome: 'canyon'`): 4-10 m tall rocks at 0.012 per m² (halved along rivers), standing only where the BiomeQuery's canyon share is at least `BIOME_BED_MIN_SHARE` (5%), thinned by that share. They join the other beds' four tier meshes, so they add instances and no draw calls. Without a BiomeQuery (the old world) the bed is dropped. `check-rocks` gates the bed's existence, canyon-only placement, no new meshes, 150+ within 100 m at over 3x the boulders, and a 4 m minimum width.

## Shipping species

The jungle's five ground species (trumpetbloom-1, flamebract-1, fiddlecrown-1, stripeleaf-1, padlily-1; layers 167-171) are written by `node tools/trees/flora-ground.mjs`, which paints and meshes them in code and merges their rows into `flora.json`; no art was generated. The other 17 export through `tools/trees/flora-export.mjs` (`public/flora/`, layers 111-166 and 172-179 in `src/textures.js`): the seven trees, plus ten solid plants that keep their whole built map in four pages (no `bark` and no `leaf`): drowned, candelabra, antlerbush, gulletwort, mistpuff, snapjaw, saltspire, wellbarrel, stonecup and snowcandle. Every species in `flora.json` must be in ISLAND, FLORA_FORM and FLORA_LAYERS, or the boot throws.
