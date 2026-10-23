# Settlements and dwellings of the nonhuman peoples

Where each nonhuman people lives on the v3 island and what its dwellings look like from outside. Siting is `src/v2/layers/settlements.js` (three-free, run in `planWorld`, baked with the plan); the procedural dwellings are `src/v2/render/dwellings/` (one generator per people on a shared kit); the world renderer is `src/v2/render/settlements.js`; the gate is `scripts/check-dwellings.mjs`. Peoples, doors and lore are the sheets' (`README.md`, bible §5); this note covers only the built settlements. Anything below the "In engine" line is a decision made overnight without Topher seeing it.

## Siting

Each people gets sites by biome, `SETTLEMENTS[people] = { biomes: { biome: count }, r, coast, spacing, cull }`: the biome quota, the footprint disc `r` (under 32 m so `nearWay`'s grid can see it), the least coast distance, the spacing between a people's own sites and the draw range. Candidates come off a 32 m jittered grid, each people's terrain test scores them, and the best are taken greedily if they clear the site registry (`keepOut`), roads and trails (`nearWay` at the centre and at eight points of the ring), the coast and, except for Mirefolk, water. Sites register as kind `settlement` in `SiteRegistry` so later siting keeps clear of them. Deterministic from the world seed; the gate plans the island twice and compares.

| People | Biome (count) | Disc r | Terrain test | Draw range |
|---|---|---|---|---|
| Leafkin | forest (3) | 24 m | a hollow: flat inside 14 m, the ground rising 1.5 m or more round it | none (hidden) |
| Windsworn | canyon (3) | 30 m | a crag top standing 25 m or more over the ground round it, level within 12 m; doors face downhill | 1800 m |
| Mirefolk | swamp (2), jungle (1) | 31 m | a wet margin: a quarter to three quarters of the disc under water, none deeper than 2.5 m | 420 m |
| Bonewardens | snow (3) | 28 m | a mountainside sloping 0.3-0.75 with a wall of ground behind; the door faces downhill | 700 m |
| Rememberers | snow (2) | 20 m | a level bench on the massif, the highest first | 320 m |

Today's island sites 14: three Leafkin glades, three Windsworn aeries, three Mirefolk villages (two swamp, one jungle), three Bonewarden holds and two Rememberer posts.

## Dwellings

Each generator is a `Build` on `dwellings/kit.js`: the Leafkin house's `Mesher` and primitives (`house-exterior.js` exports them), `MAT` tints over the shared building layers, a seeded rng, and a final `finish` that box-projects the texture layers. A settlement is one solid mesh on the prop material plus at most one glass mesh (lit windows on `/interiors/window.webp`), so two draws, merged in-build. Geometry is settlement-local; the renderer seats it at the site. `Build.result()` also returns the walker's boxes, the footprints (the gate keeps them inside the disc), the lamps and the inhabitants.

- **Leafkin** are about 1 m and hide (bible §5), so a Leafkin site (`hidden: true` in `SETTLEMENTS`) draws nothing in the overworld and holds no disc clear. It is a glade: Rocks' `pins` option seats the hollow bed's boulder at the site's centre (`_deepSite` returns the pin for its 300 m tile, jittered like any candidate), wood or not, and `main.js` passes `hiddenSites(room.settlements)`. The boulder's mouth admits her only shrunk to the glade's scale (`entrances.js` `MOUTH`, `portalTest`), and the glade itself is the village room rolled from the door's key (`rooms/village.js`, her `HER_SCALE` 0.5), not a settlement build. The boulder is unmarked: it is found by following that glade's mushroom gatherer home (`leafkin.md` Glades). Gates: `scripts/check-leafkin-glades.mjs`, `scripts/check-leafkin-gatherers.mjs`.
- **Windsworn**: a rubble terrace on a crag top, a tall perch mast with crossbars, pennants and a feather crest, four or five round cream huts under rust-and-cream gored domes, ropes from the mast, and a landing beam over the drop. Door 2.6 m.
- **Mirefolk**: long plank huts on stilted decks over the shallows with reed gable roofs, a hub deck, boardwalks, egg baskets, a post-and-rope paddock, drying racks and lantern posts. Door 2.2 m.
- **Bonewardens**: a stone facade standing out of the slope with a slab door in a bone-rib arch, frost-blue triangle runes, flower terraces stepping downhill with pots and garlands, bone poles topped with skulls and bone fencing. Door 3.4 m.
- **Rememberers**: a surface listening post only, the mouth of a deep shaft in a black stone collar, a blackwood gantry hung with cords and tablets, grooved slabs and a ring of black cells. Nothing is lit. Door 2.2 m. The cavern city below is not built.
- **Abandoned hut** (`dwellings/hut.js`, sited at runtime by `layers/hut.js` near the opening cove's treeline, door to the shore): a plank hut with four beds, a table with the trainer's diary and a chair. The beds heal the party for free (`opening.md`). 940 triangles, 2 draws.

## In engine

`Settlements` builds a site lazily when the player comes within its draw range plus 200 m (one build per frame), shows its solid mesh within range and its glass within 160 m, serves its boxes to the walker (`walk.addStone`, so a hut is solid) and keeps trees and rocks off the disc (`occupiesAt`, `settlementsOccupyAt`). Worst case at any one site is a few settlements in range, two draws each, inside the 25-call settlement budget (gated). Decks, boardwalks and the Windsworn terrace are solid boxes, not walkable surfaces, and no interior is built; doors are painted leaves.

## Inhabitants

`result().folk` (and `v2settlements.folk` in the console) lists world-space `{ people, role, x, y, z, yaw, perch?, seated? }` entries, three to six per settlement. No people meshes ship in `public/creatures/`, so nothing is drawn for them yet. What a puppet step needs first is `peoples.md` deliverable 3: the shipped puppet meshes per people, the `human` clip names moved to `-in`/`-idle`/`-out`, and the per-instance channels (tint, skin layer, scale). Roles so far: Leafkin elder, forager, weaver, child; Windsworn sentinel, roost, falconer, elder; Mirefolk fisher, egg-tender, herder, elder; Bonewardens warden, keeper, elder; Rememberers listener, scribe.

## Open

- Lit windows are one constant colour; the day-night glow pass has no hook on the glass material yet.
- The Windsworn terrace reads as a tall drum from afar; a stepped or irregular edge would help.
- Flora (grass, ferns) is not yet kept off the discs; trees and rocks are.
