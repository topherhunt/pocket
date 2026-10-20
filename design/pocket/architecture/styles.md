# Regional styles: the kit's growth plan

Status: **proposal, awaiting Topher's review** (architecture deliverable 3). Nothing here is built. Concept art: `../art/architecture/village-*.jpg`. Cites the bible as `bible §N` and engine docs as `DESIGN §N`.

Six human styles, one per biome coast (bible §2, §5: "alpine log halls by the snow side, stucco domes on the desert coast, stilt houses at the swamp shore ... but share one human culture"). Every one stays on the building kit (DESIGN §19), because every town building is enterable and §38 rolls its inside from the plan.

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

- **Walls, roofs:** today's kit unchanged. The concept shows log cabins under thatch and turf, smoke from every roof.
- **Proposed change:** drop `pantile` from the forest ladder (a red Mediterranean tile on a fishing village under conifers), keeping slate as the rich roof. Turf is a moss-green multiply on `THATCH`, which DESIGN §19 already allows for moss; no new layer.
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

- **Walls:** timber frame with woven panels between, open-sided verandas. **Roof:** steep palm `thatch` with a deep overhang.
- **New foundation:** stilts, shared with swamp, here on dry ground.
- **Layers, to test before adding:** a woven wall panel (is `TIMBER_PLANK` at a straw tint enough?) and palm thatch (fronds lap in a different shape from straw, which is the `ROOF_TILE` argument for a layer; test `THATCH` first).
- **Interior:** plank floors, woven or `boards` walls, no chimney: smoke through the roof, the hearth a clay fire box.

### Canyon (red adobe on terraces)

- **Walls:** a new `adobe` style: thick rendered walls, small deep windows. Try `PLASTER` under a red-ochre tint first (a darkening tint, so legal); add an `ADOBE` layer only if the bench shows it reads as painted plaster.
- **Roof:** **flat, with a parapet** (new roof form, shared with desert).
- **New parts:** vigas, roof beams poking through the wall head (`TIMBER_BEAM` members, the style's silhouette cue); ladders and outside stairs to roof level (shared with desert).
- **New layout:** buildings stepping up a slope on stone terraces, a roof serving as the yard of the house above. That loosens `TOWN.site.slope` and `flatMax` for this region, and the plinth becomes a retaining wall.
- **Interior:** plaster walls at the same tint, earth or flag floors, a corner beehive fireplace in place of the gable hearth; no upper floor under a flat roof, the roof is an outdoor terrace.

### Desert (whitewashed stucco and domes)

- **Walls:** a new `stucco` style on `PLASTER`. **Whitewash is brighter than the shipped plaster**, so it is not a tint: either the plaster tile is graded brighter with headroom kept, or a second plaster layer.
- **Roofs:** flat with a parapet (shared with canyon) and **domes** (a new roof form) on the richer houses.
- **New parts:** arched doorways, outside stairs to the roof (shared). Canvas awnings, wells and stalls are props.
- **Interior:** plaster walls, flag or earth floors, no upper floor under a flat roof; a dome room is one tall space. Cooking is an oven niche, not a hearth with a chimney.
- **Siting:** the oasis towns are inland (bible §5 proposal, bible open question 1), the one exception to the 1 km coast rule; they need terrain's water query rather than its coast query.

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
| Roof snow (`SNOW_LAYERS`), whitewash | snow, desert | layers, material |

The brief's order is swamp, desert, canyon, snow, jungle. **Proposed instead: snow, swamp, jungle, canyon, desert**, because each step reuses the one before it: snow is nearly all existing kit and proves the per-region ladder; swamp builds the stilts jungle reuses; canyon builds the flat roof desert reuses and adds the dome last.

**Far-card cost:** roughly ten new style x covering pairs, 640 KB more texture in the impostor bank (DESIGN §19, "LOD by re-generation"). `card.js` keys on the cottage kind, so every new style must be legal for cottages.

## Questions for Topher

1. Is the region a town's biome (from terrain's biome query), so every house in a town shares one style?
2. Pantile out of the forest coast: yes or no?
3. The proposed order (snow first) instead of the brief's (swamp first)?
4. Desert oasis towns inland, as the bible's open question 1 proposes?
