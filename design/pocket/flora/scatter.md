# Island flora scatter

How `Flora` (`src/v2/render/flora.js`) plants the island, and the numbers it is held to. The workstream brief (`../workstreams/flora.md` deliverable 6) has the status; this has the law.

## The law

`ISLAND` is a table per `v3/biomes.js` class: a slope limit and a list of plants `{ id, d, scale?, reach? }`. `d` is stems per m², flat or a ramp `{ base, w, by, from, to }` over altitude above the snow line (`above`) or metres to the sea (`coast`). A class is picked per candidate off the BiomeQuery's blend weights (`classRoll`), so borders mix and a biome's heart grows only its own list; the plant is picked by weight (`speciesRoll`). Both draws come off the `lawRand` stream, so the old world's trees never move.

- **Forest:** oak 0.0035; pine ramps in with height (0.0005 to 0.0095); palm within ~25 m of the sea; antlerbush 0.004 (reach 80).
- **Jungle:** strangler 0.003, lanternfruit 0.005, palm 0.0008 inland rising to 0.0068 at the coast, snapjaw 0.004 (reach 80).
- **Swamp:** mangrove 0.0035, drowned 0.0008, palm near the sea, gulletwort 0.004 (reach 80), mistpuff 0.01 (reach 70).
- **Desert:** candelabra 0.0012, wellbarrel 0.0015 (reach 100), saltspire 0.006 (reach 80). UNDERGROWTH: no ferns, grass 0.1.
- **Canyon:** juniper 0.0004 (rare on purpose); a dwarf juniper at scale 0.22-0.4 is the scrub, 0.005 (reach 100), standing in for a scrub mesh nobody has made; stonecup 0.006 (reach 70); palm near the sea.
- **Snow:** pine 0.008, bristlecone ramping in above the snow line, snowcandle 0.002 (reach 80).
- `alpine` thins (to 25%) and stunts (to 60%) every class over 250 m above the snow line.

Topher's tuning asks behind these (2026-10-22): oaks at least 4x sparser, forests and swamps much sparser, canyon junipers rare enough to feel special, palms rare except right by the water, zero ferns and barely any grass in the desert.

**Reach.** The graded thinning keeps a candidate of rank u out to `fullRadius * u^(-1/falloff)`. A plant with a reach takes only ranks u ≥ `(fullRadius/reach)^falloff`, so it is never drawn past its reach (plus up to a 25 m tile's quantisation), and its d is divided by the share of ranks it keeps, so near density holds. Small plants therefore never cost a far card. Reach must be over FULL_RADIUS (50 m); the law throws otherwise.

**Size.** `FLORA_FORM` holds each species' trunk radius, first-bough height, scale range and sway. A plant's `scale` overrides the range. The law throws if a trunk at the top of its range passes `TRUNK_MAX_M` (2 m, exported from flora.js; sticks.js pads its trunk search by it).

**Clumps.** On the island a tree may draw as a clump card only if it is a reachless plant standing where reachless stems total at least `ISLAND.wood` (0.004 per m²).

## Card budget

Topher, 2026-10-22: no more than about 1,000 foliage cards on screen at once; more is a bug in the law or the cull, not a pool to grow. Read as: tree and flora cards (singles and clumps) in any 110° view. Fern and grass cards are not counted (unconfirmed with Topher). `scripts/check-flora-island.mjs` (in `npm run check`) grows the whole 1.5 km scatter at up to three hearts per biome (14 sites) and fails over 1,000.

To meet it, the island thins at `ISLAND.falloff` 1.3 instead of FALLOFF 1. At 1, the far ring holds about twice as many cards, which would put the forest near the limit. At the tuning above, the worst view is 440 (jungle heart at (-1805, 2120)) and the worst full circle is 1,242; the forest's worst is 368 in view and 914 around. The gate counts lakes as dry ground, and its canyon heart at (1178, -549) is in fact a lake.

The trees pool is about 16.6k instances, and about 1,600 stand at a forest heart.

## Shipping species

All 17 export through `tools/trees/flora-export.mjs` (`public/flora/`, layers 133-166 in `src/textures.js`): the seven trees, plus ten solid plants that keep their whole TRELLIS bake (`barkPack` with no `leaf`): drowned, candelabra, antlerbush, gulletwort, mistpuff, snapjaw, saltspire, wellbarrel, stonecup and snowcandle. Every species in `flora.json` must be in ISLAND, FLORA_FORM and FLORA_LAYERS, or the boot throws.
