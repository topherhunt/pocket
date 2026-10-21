# Regional styles: the kit's growth plan

Status: **direction agreed with Topher**; forest, snow, swamp, jungle and canyon are built, the last four awaiting review (`snow-review.png`, `swamp-review.png`, `jungle-review.png`, `canyon-review.png`: near, mid and far mesh; `jungle-interior-review.png`, `canyon-interior-review.png`). Concept art: `../art/architecture/village-*.jpg`. Cites the bible as `bible §N` and engine docs as `DESIGN §N`.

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
| Town ladder | `src/v2/layers/towns.js` `REGIONS` | forest, snow, swamp and jungle; the other two take forest's | an entry: wall and roof ladders (or one `style` for every kind), longhouse share, plan options |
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

### Jungle coast (raised timber and palm thatch): built

- **Walls:** a new `woven` style for every kind (`REGIONS.jungle.style`; `KINDS` and the preview cards are untouched): `TIMBER_PLANK` bleached pale by `TINT.weave`, so the panels read lighter than the thatch as the art has it, in round poles: a sill rail, a plate rail and the start-corner post. `THATCH` as the wall layer was tried and read as more roof. Studs between the posts cost an inn 700 triangles and broke the 2700 structure budget, so there are none; the worst woven inn is 2400.
- **Glassless openings** (`planBuilding({ unglazed })`): every window a hole, `TIMBER_PLANK` at `TINT.hole` where the glass would be, no shutters, and at detail 2 a reed mat (`THATCH` at `TINT.reed`) let part-way down. A hole takes no window glow after dark; the far box's painted windows still do.
- **Roof:** `thatch`, pitch x1.3, overhang 0.7, finials. Palm thatch is still `THATCH`; no new layer.
- **No chimney** (`planBuilding({ smokeHole })`): the stack is not drawn; `plan.chimney` is still placed, because §38 seats the hearth from it.
- **Foundation:** stilts, shared with swamp. Inns are woven and stilted too.
- **Far tier:** `WALL_TINT.woven`.
- **Interior:** plank floors (stilts); walls `timbered` or `boards` (`wallKind`), no woven inside wall yet; under a smoke hole the hearth is a low clay fire box, high at the back and low at the lip, with no breast or mantel (`hearth.firebox`); windows a reed mat over the dark, no leading.
- **Open:** the porch canopy is always `SHINGLE`, grey over thatch (swamp too); dormers still appear.

### Canyon (red adobe on terraces): built, terraces still to do

- **Walls:** an `adobe` style: `PLASTER` under `TINT.adobe` (a red ochre; it reads as mud, so no `ADOBE` layer), grimed at the foot. No plinth: the walls run down into the ground, and the steps are mud too. Every wall batters, leaning in as it rises so it flares toward the ground (at least 0.03, capped at 0.042 by warp.js). About 75% of free corners round off at 0.3-0.6 m, kept clear of openings (`roundCorners`, `cornerArc`): three segments near, a chamfer mid, sharp far. On a flat roof a rounded coping rolls along the parapet top (`wall2({ parapet })`); a soft buttress slumps at each sharp start corner, stopping short of the top so a falling eave never cuts it.
- **Windows:** `plan.hollow`: black holes in a mud reveal, no glass, mat or shutter. They are `GLASS` texels with a near-black tint, which the town shader lights at `WINDOW_GLOW.hole` after dark.
- **Roof:** `earth`, which plans a **flat roof** (`roof.kind === 'flat'`): the deck at the eave line, the walls rising `PARAPET` (0.45 m) past it, `ridgeY` the parapet top. `planFlatRoof` draws the deck as a `PLASTER` grid at `TINT.earth`, stopping at the wall line. The chimney stands on the deck and is mud too (`chimney2({ adobe })`).
- **Stacked block:** half of single-mass non-inn houses get an `upper` mass on the main deck, set back so the front stays a terrace. Its `floorY` is main's `eaveY`; it has no interior, and a chimney under it moves onto its deck (`chimney.massId`). Coverage tests in plan.js and building.js skip masses that do not share height.
- **Parts:** vigas (`TIMBER_BEAM` ends through the long walls under the deck, about 1 m apart, clear of the door) and a pole ladder to the roof on a side wall clear of windows and the chimney. Both detail 2 only.
- **Far tier:** the same instanced box with `aFlat`, which presses the gable down to the eave, an upper block's box starting at its floor; `WALL_TINT.adobe`, `ROOF_TINT.earth`.
- **Interior:** plaster walls; loose straw strewn on packed earth for every household, rich or poor (`floor.kind` `straw`, a 128 px code-made tile), never boards or flags, since pueblo floors were packed earth under mats; the clay fire box and its apron in mud, not flag (`hearth.mud`); a flat ceiling of beams along the room's long axis, no upper floor.
- **Review:** `canyon-review.png` (near, mid, far; hut, cottage, longhouse, inn, three stacked), `canyon-night-review.png`, `canyon-interior-review.png`.
- **Not built:** terraced siting (houses stepping up a slope, a roof the yard of the house above: loosens `TOWN.site.slope` and `flatMax` for this region, the plinth a retaining wall); outside stairs; a corner beehive fireplace with a flue. **Open:** the porch canopy is `SHINGLE`, the parapet is not walk-solid, and the ladder's foot is at `groundMin`.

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
| Flat roof with parapet, its chimney rule (built) | canyon, desert | plan.js + parts |
| Outside stairs and ladders to the roof | canyon, desert | parts |
| Dome | desert | plan.js + parts |
| Central hearth | snow | §38 |
| Terraced siting | canyon | towns.js |
| Reed tint on thatch | swamp | building.js + `ROOF_TINT` |
| Glassless openings | jungle | parts |

**Order: snow, swamp, jungle, canyon, desert**, each at today's character strength. Each step reuses the one before it: snow is nearly all existing kit and proves the per-region ladder; swamp builds the stilts jungle reuses; canyon builds the adobe and flat roof desert reuses, and desert adds the dome last.

**Far-tier cost:** a tint entry per new wall style or covering, free. A flat roof is a per-instance flag (`aFlat`) on the same box; a dome changes its shape, which is a second instanced geometry and one more draw call. The previewer's cards cost 64 KB per style x covering pair and key on the cottage kind.

## Open

- The 500 line. The near tier A runs 1,000-2,300 triangles, mostly carpentry; it stays for now, and is the place to cut if the triangle budget tightens.
