# Regional styles: the kit's growth plan

Status: **direction agreed with Topher**; forest, snow and swamp are built, snow and swamp awaiting review (`snow-review.png`, `swamp-review.png`: near, mid and far mesh). Concept art: `../art/architecture/village-*.jpg`. Cites the bible as `bible §N` and engine docs as `DESIGN §N`.

Six human styles, one per biome (bible §2, §5). **A town's biome sets its style**, so every house in a town shares it: forest timber planks, jungle thatch-hut walls with glassless openings, adobe in desert and canyon. **Every biome holds two or three human villages, each 0-1 km from the coast**, desert included; **snow is the exception**, inland, since snow is the island's centre. Each biome also holds two or three settlements of its nonhuman people, often further inland. Siting is world-map's. Every style stays on the building kit (DESIGN §19), because every town building is enterable and §38 rolls its inside from the plan.

## The principle: lopsided, ramshackle, flared

Charm, coziness and liveliness come from nothing being a straight line, and a building should get them **under 500 triangles**. The kit's warp (`src/buildings/v2/warp.js`: lean, batter, roof sag, swayback ridge, eave reach and sway) is the tool, and every new style inherits it.

`ramshackle-review.png` (rendered 2026-10-20) compares four columns. A is today's near tier, B today's mid tier (detail 1), both at character strength 1. C is detail 1 at strength 2.5 with a 2x2 roof grid and gable walls split at the roof's folds. D is detail 2 at strength 2.5. **Topher's call: A is close to what we want; keep today's kit and strength for now.** C, if it returns, costs +40-140 triangles over B and breaks `check-buildings-v2`'s detail-1 cap (460; worst 580) and mean ratio (0.209 vs 0.18); past strength ~1.5 the gable wall stabs through the sagged roof, and strength above 1 needs re-proving against the batter ceiling (0.045, `makeCharacter`) and the daylight probe. The detail-1 porch canopy draws through the main roof on longhouses and inns (open bug).

## Where the kit is today

| Seam | File | Today | What a new style touches |
|---|---|---|---|
| Wall styles | `src/buildings/plan.js` `WALL_STYLES` | log, stave, halfTimber, stoneBase, masonry | a new entry, and each `KINDS[k].styles` whitelist |
| Roof coverings | `plan.js` `ROOF_KINDS` | thatch, shake, slate, pantile | a new entry, and each `KINDS[k].roofs` |
| Roof forms | `plan.js` roofs | `gable` and `lean` only | flat and dome are new forms, not new coverings |
| Foundation | `plan.js` | a rubble plinth from the highest footprint corner down to the lowest, or stilts (`planBuilding({ stilts })`) | |
| Town ladder | `src/v2/layers/towns.js` `REGIONS` | forest, snow and swamp; the other three take forest's | an entry: wall and roof ladders, longhouse share, plan options |
| Far tier | `src/v2/render/towns.js` | past 140 m every mass is a 14-triangle box-and-gable in one shared InstancedMesh, one draw call for every town; its PLASTER tile multiplied by `WALL_TINT` and `ROOF_TINT` | a tint entry per new wall style and covering; a new form (flat, dome) needs a second box shape |
| Preview cards | `src/buildings/v2/card.js` `CARD_COMBOS` | 20 cards, every style x roof, 64 KB each; `gen-building.html` only, not the shipped world | one more card per style x covering pair, for the previewer |
| Inside walls | `src/v2/rooms/town-interior.js` `wallKind` | throws on an unknown style | a row per new style (DESIGN §40 table) |
| Texture layers | `src/textures.js` | 111 of 256 slices used; appended, never renumbered | a new layer must earn itself (DESIGN §19, "Thirteen layers") |

Two traps any new style meets:

- **A per-vertex tint only takes light away** (DESIGN §19, "It cannot be tinted as shot"). Weathering, reed-coloured thatch and red-ochre render are tints; **snow on a roof and whitewash are not**, since they are brighter than the tile under them.
- **The chimney rides a gable end** and seats on `roofHeightAt()`. A flat or domed roof has no gable, so those styles need their own chimney rule or none.

## The six styles

### Forest coast (Nordic): exists

- **Walls, roofs:** today's kit, timber planks leading. The concept shows log cabins under thatch and turf, smoke from every roof.
- **One change, agreed:** `pantile` leaves the forest ladder (a red Mediterranean tile under conifers); slate is the rich roof. Turf is a moss-green multiply on `THATCH`, which DESIGN §19 already allows for moss; no new layer.
- **Interior:** unchanged.

### Snow (alpine log halls): built

- **Walls:** `log`, `stave` for the inn (an inn is never log). **Kinds:** longhouses take a quarter of the roster.
- **Roof:** `shake`, pitch x1.25 (`tweak.pitchScale`), under snow.
- **Finials** (`planBuilding({ finials })`): two crossed boards over each free gable apex, each a doubled quad. No `RUNE` decal yet.
- **Roof snow** (`planBuilding({ snowRoof })`): each sheet becomes a slab, the shake underside where the walls meet it, a `LAYER.SNOW` top lifted `SNOW_LIFT` (7 cm), and a rim along the eaves and verges. `uSnow` was not usable: it compiles only with `createPropMaterial({ seasons: true })`, which the shipped world never uses. Cost on a mid-tier inn: about +24 triangles for snow and +24 for finials, inside every cap (`check-buildings-v2` builds the snow variant too).
- **Far tier:** a snowed roof's box takes `ROOF_TINT.snow`, the SNOW tile's mean over PLASTER's (above 1, which the float instance colour carries): no extra draw call, texture or triangle. Checked by derivation, the way the other tints were, not yet by eye at range.
- **Interior:** log houses already take `logs` walls (`wallKind`). Still to do: a longhouse hearth moved from the gable to the middle of the hall (a new §38 hearth seat).

### Swamp (stilt houses): built, on dry ground

- **Walls:** `log`, `stave` for the inn. **Roof:** `thatch`. Not yet a reed tint of it.
- **Stilts** (`planBuilding({ stilts })`, shared with jungle): the floor `STILT_LIFT` (1 m) over the highest ground, a plank deck `DECK_OUT` (0.9 m) round every mass in place of the plinth, and posts down to the plinth bottom at each deck corner and at most 6.5 m apart, none under another mass's deck. Detail 1 keeps only the main deck's four corner posts; the porch keeps its canopy and drops its own deck; the steps are timber. Seating allows the extra treads (`treadsMax` in towns.js). Cost: +48-64 triangles at detail 1, inside every cap (`check-buildings-v2` builds the swamp variant).
- **Far tier:** the box still runs down to the plinth bottom, so past 140 m a stilt house is a box on the ground. Accepted for now: posts are one or two pixels there.
- **Boardwalks** (`src/v2/render/boardwalks.js`, merged into the town mesh with its works, so no extra draw call): every door path, the roads inside the town's radius and the clearing's rings are decked in rough boards 18 cm over the live ground, pieces of at most 2 m laid across the way, end faces only at a way's open ends. Walker solids at most 1 m long, topped at their higher end. Cost: about 650-1850 triangles a town at both near and mid tier. Props at doors and in the clearing still stand on the ground, 18 cm under the boards.
- **Not built, the big part:** houses over shallow water. `planTowns` and `layoutTown` still reject wet sites; that is towns.js and world-map's siting.
- **Layers:** none new.
- **Interior** (keyed on `plan.stilts`, so jungle inherits it): plank floors always (rolled either way so the stream is unchanged); walls by `wallKind`, so `logs` or stave `boards`; the hearth on a clay pad wide of the breast in place of the hearthstone (`hearth.pad`); ceiling hangings are fish, herbs or reeds in place of onions and garlic; no cellar (`caves/sites.js`). `check-town-interiors` rolls stilt houses of every kind.

### Jungle coast (raised timber and palm thatch)

- **Walls:** thatch-hut walls (woven panels in a timber frame), open-sided verandas, **glassless openings** (a window is a hole with a frame, maybe a mat blind). **Roof:** steep palm `thatch` with a deep overhang.
- **New foundation:** stilts, shared with swamp, here on dry ground.
- **Layers, to test before adding:** a woven wall panel (is `TIMBER_PLANK` at a straw tint enough?) and palm thatch (fronds lap in a different shape from straw, which is the `ROOF_TILE` argument for a layer; test `THATCH` first).
- **Interior:** plank floors, woven or `boards` walls, no chimney: smoke through the roof, the hearth a clay fire box.

### Canyon (red adobe on terraces)

- **Walls:** a new `adobe` style: thick rendered walls, small deep windows. Try `PLASTER` under a red-ochre tint first (a darkening tint, so legal); add an `ADOBE` layer only if the bench shows it reads as painted plaster.
- **Roof:** **flat, with a parapet** (new roof form, shared with desert).
- **New parts:** vigas, roof beams poking through the wall head (`TIMBER_BEAM` members, the style's silhouette cue); ladders and outside stairs to roof level (shared with desert).
- **New layout:** buildings stepping up a slope on stone terraces, a roof serving as the yard of the house above. That loosens `TOWN.site.slope` and `flatMax` for this region, and the plinth becomes a retaining wall.
- **Interior:** plaster walls at the same tint, earth or flag floors, a corner beehive fireplace in place of the gable hearth; no upper floor under a flat roof, the roof is an outdoor terrace.

### Desert (adobe and domes)

- **Walls:** canyon's `adobe` style at a paler sand tint. A whitewashed house would be brighter than the shipped plaster, so it is not a tint: if one is wanted, the plaster tile is graded brighter with headroom kept, or a second plaster layer.
- **Roofs:** flat with a parapet (shared with canyon) and **domes** (a new roof form) on the richer houses.
- **New parts:** arched doorways, outside stairs to the roof (shared). Canvas awnings, wells and stalls are props.
- **Interior:** plaster walls, flag or earth floors, no upper floor under a flat roof; a dome room is one tall space. Cooking is an oven niche, not a hearth with a chimney.
- **Siting:** on the coast like every human village; no inland oasis towns.

## Shared work, and the proposed order

| New work | Styles | Kind |
|---|---|---|
| Per-region ladders and kind shares | all | towns.js |
| Stilt foundation (built) | swamp, jungle | plan.js + parts |
| Over-water siting and walkways | swamp | towns.js |
| Flat roof with parapet, its chimney rule | canyon, desert | plan.js + parts |
| Outside stairs and ladders to the roof | canyon, desert | parts |
| Dome | desert | plan.js + parts |
| Central hearth | snow | §38 |
| Terraced siting | canyon | towns.js |
| Reed tint on thatch | swamp | building.js + `ROOF_TINT` |
| Glassless openings | jungle | parts |

**Order: snow, swamp, jungle, canyon, desert**, each at today's character strength. Each step reuses the one before it: snow is nearly all existing kit and proves the per-region ladder; swamp builds the stilts jungle reuses; canyon builds the adobe and flat roof desert reuses, and desert adds the dome last.

**Far-tier cost:** a tint entry per new wall style or covering, free. Flat roofs and domes change the box's shape, which is a second instanced geometry and one more draw call. The previewer's cards cost 64 KB per style x covering pair and key on the cottage kind.

## Open

- The 500 line. The near tier A runs 1,000-2,300 triangles, mostly carpentry; it stays for now, and is the place to cut if the triangle budget tightens.
