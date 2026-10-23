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
- **Abandoned hut** (`dwellings/hut.js`, sited at runtime by `layers/hut.js` near the opening cove's treeline, door to the shore): the hermit's stone hut gone to rot (sagging patched roof, cold hearth, fallen shelf, bare pegs) with two beds, a table with the trainer's diary and a chair. The beds heal the party for free (`opening.md`).

## Hermitages

Twelve lone hermit huts (`HERMITAGE.perBiome` = 2 in each of the six surface biomes, `layers/hermitages.js`) stand 60 to 280 m off a road on level dry ground (snow hills may spread `levelSnow`), at least 400 m from each other, clear of towns, settlements and every other place, and `HERMITAGE.goo` (100 m) clear of corrupted ground (`planHermitages` plans `corruptionNear` on the layers as laid so far; the boot's final plan is gated at 80 m). There are no cavern huts yet: a cave hermit needs a dwelling door inside the planned cave room and a return path in `leaveCave`. Each is a `hermit` site (`hermitage:N`, the build of `dwellings/hermit.js`, so its interior comes from `dwelling-interior.js` `hermit()`; the roof is straw, or snow in the snow biome) at the end of a footpath: `world-plan.js` `planHermitages` lays a trail from the door's front that goes 10 m straight out and then follows the road grid to a road, forking off its centreline (registry kind `hermitage`, `joins: 'trail'`; records `hermitage0..`, packed in the plan's `hermitages` field). The quest hermit gets no new path: his hut stands 13 m out on the cave mouth's trail, which already joins a road. Each hut's hermit is a PocketHost `recluse` speaker (`places.js` `openRecluse`, tips from the hermit's knowledge). The interior's bunk carries a vitals `bed` spot, so sleeping there wakes to full health and saves like the opening hut's beds. Gate: `scripts/check-hermitages.mjs`; draw budget spots `hermitage-*` in `check-draw-budget.mjs`.

## In engine

`Settlements` builds a site lazily when the player comes within its draw range plus 200 m (one build per frame), shows its solid mesh within range and its glass within 160 m, serves its boxes to the walker (`walk.addStone`, so a hut is solid) and keeps trees and rocks off the disc (`occupiesAt`, `settlementsOccupyAt`). Worst case at any one site is a few settlements in range, two draws each, inside the 25-call settlement budget (gated). Decks and boardwalks are solid boxes, not walkable surfaces. The Windsworn and Rememberer terraces are solid discs the walker stands on (`Build.disc`, the drum's top), and a stair of treads (`Build.stair`, each at most 0.42 m, under the walker's 1.2 m step) winds up the drum's wall from the lowest walkable ground about it: plank treads on posts with a rope rail for the Windsworn, carved black blocks between two standing slabs for the Rememberers. A roost door stands up to 8 m and a cell door about 4 m over the ground below the terrace, so those are walked to by the stair (gated in `scripts/check-dwellings.mjs` with the game's own step rule), or by a teleport aim at the door (`teleportDoors`) or `v2dwelling(id)`; Mirefolk longhouse, Bonewarden hold and hermit doors are reached on foot. Every door opens on an interior (Interiors, below).

## Interiors

Every enterable door of `Settlements.doors` (`dwellings/kit.js` `door`: id, people, kind, variant, seed, position, facing, size, and the kind's own numbers) opens on one room, rolled from the record by `src/v2/rooms/dwelling-interior.js` (`rollDwelling`, pure data in room metres; `DwellingStone` is its walker collision) and meshed by `src/v2/render/dwelling-interior.js` (`buildDwellingMeshes`, `DwellingView`). The room is built 250 m over its door with the floor at y 0, lit by baked vertex light on the town interiors' house shader (`houseTextures`, `LEVELS`, `DARK_FILL`). `main.js` `dwellingTest` takes her in on a step toward a door (`DWELLING_DOOR.out` is how far off the leaf the exterior's stone stops her) and the generic `houseTest` brings her out the door inside; `v2dwelling(id)` / `v2dwelling(null)` do the same from the console. Gate: `scripts/check-dwelling-interiors.mjs`.

| Door kind | People | Room | Kit |
|---|---|---|---|
| `roost` | Windsworn | round drum of cream plaster under a rust and cream gored dome, radius R | a standing perch post with crossbars and hang-perches, wall nests, a brazier, a low table and cushions, a hood rack and spear rack, feather pegs, wind chimes, drying strings, a rope coil |
| `longhouse` | Mirefolk | one reed-thatch hall, plank floor, hx by hz from the exterior | a fire pit ringed in stones, basking slabs, an egg pit and hatch, wicker baskets, drying racks and nets, a fowl pen, glazed jars, peat, mats, gaffs, a cord board of knotted tallies, lanterns |
| `hold` | Bonewardens | barrel-vaulted stone hall at the people's 2.7-2.9 m scale | a long fire pit, a frost-blue rune shrine and pillars, dens with fur, a trough, a long table and stone stools, bone niches, rib arches, stave rack, flower garlands and valances |
| `cell` | Rememberers | black stone cell, flat vault, 2.1 by 1.8 door size | no flame at all: script glows violet on the floor disc and walls and is read by touch, with a ledge, clay tablets, hammocks, cords and rings |
| `hermit` | the hermit | stone hut under a ridge roof | a hearth, a bunk, a table and stools, wall shelves of books, hanging herbs, salvage, a hatchling's egg basket, sacks |

Peoples stay legible by palette and texture, not by assembly: Windsworn rust and cream plaster with straw, Mirefolk straw and reed with clay, Bonewardens flagstone with bone and flowers, Rememberers flagstone near black, the hermit plank and mortared stone. Script (cell) and runes (hold) are an emissive `glyph` mesh, the same on every kind that has one. A cell's floor takes a violet-grey fill (`PAL.cell.fill`) so the walls read without a lamp; torch light from her own hand still works everywhere.

Budget, same as the overworld: a room is at most 9 meshes (floor, wall, roof, grain, linen, stone, pages, glyph, window) plus one `TriFlames` set, measured 7-9 draws per eye at 3.6k (cell) to 14k (hold) triangles by `check-draw-budget --only dwelling-roost,dwelling-longhouse,dwelling-hold,dwelling-cell`; the gate holds every roll under 20k triangles and 25 draws. A shiny tint forces flat texture coordinates and smoothed lathes, so props use matte `rgb` where triangles matter.

Residents: each room lists `room.folk` entries (role, pose, floor position, yaw); `DwellingResidents` is the hook that seats the people's puppets there and is empty until it is filled. Every dwelling interior registers at least two `seat` spots (`Room.seat`) on its stools, cushions, mats or ledge. Not yet built: the Rememberer cavern city below the cells.

## Inhabitants

`result().folk` (and `v2settlements.folk` in the console) lists world-space `{ people, role, x, y, z, yaw, perch?, seated? }` entries, three to six per settlement. No people meshes ship in `public/creatures/`, so nothing is drawn for them yet. What a puppet step needs first is `peoples.md` deliverable 3: the shipped puppet meshes per people, the `human` clip names moved to `-in`/`-idle`/`-out`, and the per-instance channels (tint, skin layer, scale). Roles so far: Leafkin elder, forager, weaver, child; Windsworn sentinel, roost, falconer, elder; Mirefolk fisher, egg-tender, herder, elder; Bonewardens warden, keeper, elder; Rememberers listener, scribe.

## Open

- Lit windows are one constant colour; the day-night glow pass has no hook on the glass material yet.
- The Windsworn terrace reads as a tall drum from afar; a stepped or irregular edge would help.
- Flora (grass, ferns) is not yet kept off the discs; trees and rocks are.
