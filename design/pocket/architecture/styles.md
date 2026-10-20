# Regional styles: the kit's growth plan

Status: **direction agreed with Topher**; nothing beyond the forest kit is built. Concept art: `../art/architecture/village-*.jpg`. Cites the bible as `bible §N` and engine docs as `DESIGN §N`.

Six human styles, one per biome coast (bible §2, §5). **A town's biome sets its style**, so every house in a town shares it: forest timber planks, jungle thatch-hut walls with glassless openings, adobe in desert and canyon. **Every human village stands 0-1 km from the coast**, desert included. Every style stays on the building kit (DESIGN §19), because every town building is enterable and §38 rolls its inside from the plan.

## The principle: lopsided, ramshackle, flared

Charm, coziness and liveliness come from nothing being a straight line, and a building should get them **under 500 triangles**. The kit's warp (`src/buildings/v2/warp.js`: lean, batter, roof sag, swayback ridge, eave reach and sway) is the tool. Today it is too timid, and the detail-2 tier spends 750-2,300 triangles mostly on carpentry that barely shows.

`ramshackle-review.png` (rendered 2026-10-20) compares four columns. A is today's near tier, B today's mid tier (detail 1), both at character strength 1. C is detail 1 at strength 2.5 with a 2x2 roof grid and gable walls split at the roof's folds. D is detail 2 at strength 2.5. C has most of D's charm at 184-472 triangles. That is +40-140 over B, so it breaks `check-buildings-v2`'s detail-1 cap (460; worst 580) and its mean ratio (0.209 vs 0.18). Without the gable splits it costs +45 and passes but for one inn, but past strength ~1.5 the gable wall then stabs through the sagged roof. Strength above 1 also needs re-proving against the batter ceiling (0.045, `makeCharacter`) and the daylight probe. The detail-1 porch canopy draws through the main roof on longhouses and inns; it predates C and sag makes it worse.

## Where the kit is today

| Seam | File | Today | What a new style touches |
|---|---|---|---|
| Wall styles | `src/buildings/plan.js` `WALL_STYLES` | log, stave, halfTimber, stoneBase, masonry | a new entry, and each `KINDS[k].styles` whitelist |
| Roof coverings | `plan.js` `ROOF_KINDS` | thatch, shake, slate, pantile | a new entry, and each `KINDS[k].roofs` |
| Roof forms | `plan.js` roofs | `gable` and `lean` only | flat and dome are new forms, not new coverings |
| Foundation | `plan.js` | a rubble plinth from the highest footprint corner down to the lowest | stilts are a second foundation |
| Town ladder | `src/v2/layers/towns.js` `WALLS_BY_PRESTIGE`, `ROOFS_BY_PRESTIGE` | one Nordic ladder for every town | becomes one ladder per region |
| Far cards | `src/buildings/v2/card.js` `CARD_COMBOS` | 20 cards, every style x roof, 64 KB each; asserted at load | each new style x covering pair is one more card |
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

### Snow (alpine log halls): mostly exists

- **Walls:** `log` only; heavier courses. **Kinds:** longhouses (halls) take a bigger share of the roster.
- **Roof:** `shake` at a steeper pitch (top of `longhouse.pitch` and past it), under **snow**.
- **New parts:** crossed carved gable finials (two members per gable, `RUNE` decal on them), the strongest silhouette cue in the concept.
- **Roof snow, no new layer:** it cannot be a tint (it is brighter than shake), but the shared prop material already settles snow by layer index (`SNOW_LAYERS` in `src/textures.js`, `uSnow` in `src/material.js`). Adding the roof coverings there is the first try. Open: `uSnow` is one global uniform, so it would whiten the forest coast's roofs too unless it varies by place.
- **Interior:** `logs` walls, earth or plank floors; a longhouse's hearth moves from the gable to the middle of the hall (a long central fire), which is a new hearth seat in §38.

### Swamp (stilt houses over the water)

- **Walls:** `stave` and weathered `log`. **Roof:** reed `thatch`, a tint of `THATCH`.
- **New foundation:** **stilts**, posts down to the ground or the water bed instead of a plinth, with a deck round the house (a porch on every side). Shared with jungle.
- **New layout, the big part:** houses stand over shallow water joined by plank walkways. Today `planTowns` rejects any wet site and `layoutTown` lays ways on the ground; both need a swamp mode. That is towns.js work, not kit work.
- **Layers:** none new (the three timbers and `THATCH`).
- **Interior:** plank floors always (an earth or flag floor over water is wrong); `boards` walls; the hearth on a clay pad.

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
| Stilt foundation | swamp, jungle | plan.js + parts |
| Over-water siting and walkways | swamp | towns.js |
| Flat roof with parapet, its chimney rule | canyon, desert | plan.js + parts |
| Outside stairs and ladders to the roof | canyon, desert | parts |
| Dome | desert | plan.js + parts |
| Gable finials, central hearth | snow | parts, §38 |
| Terraced siting | canyon | towns.js |
| Roof snow (`SNOW_LAYERS`) | snow | layers, material |
| Glassless openings | jungle | parts |

**Order: ramshackle pass first, then snow, swamp, jungle, canyon, desert.** Each step reuses the one before it: the ramshackle pass sets how every style bends; snow is nearly all existing kit and proves the per-region ladder; swamp builds the stilts jungle reuses; canyon builds the adobe and flat roof desert reuses, and desert adds the dome last.

**Far-card cost:** roughly ten new style x covering pairs, 640 KB more texture in the impostor bank (DESIGN §19, "LOD by re-generation"). `card.js` keys on the cottage kind, so every new style must be legal for cottages.

## Open, for Topher's review of `ramshackle-review.png`

- Is column C the right amount of lopsided, more, or less?
- Snow has no coast: it is the island's centre (terrain's layout), so under the 1 km rule today's siting puts 0 of 12 towns there (swamp 6, forest 3, one each jungle, canyon, desert; `check-towns-island`). Snow log halls need a snow coast, an exception to the rule, or a lower place in the order.
- The tier budget. C costs about +100 triangles a mid-tier building over today. Paying for it means raising `check-buildings-v2`'s detail-1 cap to ~600 and its mean ratio to ~0.22. Or the near tier is rebuilt toward the 500 line, spending its triangles on silhouette (sag, flare, crooked chimneys and posts) instead of carpentry, which frees budget for every tier.
