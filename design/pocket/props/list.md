# Town props: the list

One shared kit plus regional pieces for the six human coasts (bible §5 Humans: one culture, regional styles). Draft for Topher's review before any image is paid for.

**Columns.** *Size* is the longest dimension in metres, the §29 roster's `sizeM`. *Where* is where it stands: market (the clearing, §32), dock (shore and jetty), doorstep (against a house front), yard (farms, sheds, the work ring), interior (§38). *Mesh* is one of: **own** (needs its own image and mesh), **tint** (reuses the named mesh with a regional colour), or **shared** (one mesh everywhere, no regional change).

Every prop is a single object resting flat on the ground (§29). Clusters such as a stack of barrels, a heap of sacks or a ring of pots are the placer's job, built from copies of the single object, in the same way §29 scatters its mushrooms.

**Style: lopsided, ramshackle, flared.** Charm comes from silhouette, not polygon count: posts lean, roofs and awnings sag and flare at the eaves, planks run uneven, nothing is square or straight. A prop that reads as cosy and alive at a few hundred triangles is the goal, and a boring straight-edged one fails review however clean it is. Every mesh-source prompt states this in positive terms (§29 forbids negations).

**Fantasy element.** Every prop belongs to people living beside dangerous, unfamiliar creatures and a little costly magic (bible §1 grounded fantasy, §4 the Pocket as everyday tool). So the kit shows that life: wells grilled against what climbs out, troughs gouged by tamed beasts, carts yoked for them, traps and fences hung with bone charms, lanterns lit by glowing fungus, prows carved as sea serpents. Magic proper (glowing trinkets, the enchanter's instruments, Pocket talismans for sale) is rarer and concentrates at the shops and stalls. Livestock are tamed creatures (the creature roster), not props.

**Boundary with architecture.** Anything that makes a path is architecture: docks, jetties, walkways, ladders, stairs. Props are decor and interaction, even when a player can climb one.

**Placement.** Props go into the live towns (§32), drawn by `src/v2/render/town-props.js` on a `PropArena`: per instance a fine mesh (lod1), a coarse mesh and a spun card from the props' own `LitterCards` set, chosen by angular size and dither-cross-faded between tiers. Each prop is also a walker solid at 0.65 of its drawn footprint, so she squeezes past but not through; props under `WALK.reach` (1.2 m: barrels, benches, troughs, carts) are steps she climbs. Architecture owns the town layout (`src/v2/layers/towns.js`, `render/towns.js`); `layoutTown` carries `town.slots`, so far only the creature handler's pen yard. `townPropSlots` sets the pen on its slot and reads every other spot off the layout: each shop's sign post on the ground at the door's wider side (the smithy's at its front corner), doorstep clutter and benches beside each door (past a stilt house's deck), a well, stalls, benches, lantern posts and a handcart in the ring outside the clearing, a trough at each hitching rail, each from its biome's kit (`KITS`; a v2-map town has no biome and takes the forest's). The island's six kits use 32 kinds, the whole of one `LitterCards` table (`MAX_PICTURES`), so the signs and the pen take no card and hold their coarse mesh out to the town's cull. The three shop benches stand in interiors: architecture's `rollTownInterior` counter item names its bench (`rooms/town-interior.js` `BENCHES` holds each footprint), and `render/town-interior.js` loads it through `loadLadder`, so rescaling a bench means telling architecture. Not yet done: townsfolk avoidance (they follow route graphs, which slots keep clear of), dock and shore slots (mostly cliff since terrain f16; the coves are the sandy spots), and the placeholder woodpiles and fences `render/trades.js` still draws. Docks, jetties and plank walkways are architecture; this stream supplies what stands on them.

## Shared kit (counted once)

| Prop | Size | Where | Mesh | Notes |
|---|---|---|---|---|
| Barrel | 0.9 | market, dock, doorstep, interior | shared | Also wreck salvage (shipwrecks stream). |
| Crate | 0.7 | market, dock, interior | shared | Also wreck salvage. |
| Grain sack | 0.8 | market, yard, interior | shared | |
| Rope coil | 0.6 | dock | shared | Also wreck salvage. |
| Wooden bucket | 0.4 | well, doorstep | shared | |
| Woven basket | 0.5 | market, doorstep, dock | shared | |
| Clay storage jar | 0.8 | doorstep, market, interior | shared | Mostly on the warm coasts. |
| Woven fish trap | 1.0 | dock | shared | All four wet coasts show them in the concept art. |
| Handcart, two-wheeled | 2.4 | market, yard | shared | |
| Water trough | 1.8 | yard, beside the hitching rails | shared | |
| Bench | 1.6 | market, doorstep | shared | |
| Lantern post | 2.6 | market, dock, along the ways | shared | Wooden post with an iron lantern. Lit at night once village lights follow the clock (TASKS). |
| Trade sign: bracket post plus five emblem boards (tankard, flask, anvil, cut crystal for the enchanter, a rough sketch of a generic creature for the handler) | 2.6 post, 0.6 board | doorstep corner (§32 Signs) | shared | Replaces the emblem signs drawn today. |

## Forest coast (Nordic)

The opening's village (bible §7), so it goes first. Reference: `../art/architecture/village-forest.jpg`.

| Prop | Size | Where | Mesh | Notes |
|---|---|---|---|---|
| Clinker rowing boat, beached | 5.0 | dock | own | |
| Fish-drying rack (A-frame hung with split fish) | 4.0 | dock, yard | own | Replaces the TASKS placeholder. |
| Well with a gabled timber hood | 2.5 | market | own | Replaces the TASKS placeholder. |
| Market stall, plank counter and cloth awning | 3.0 | market | own | Replaces the TASKS placeholder. One stall carries every kind of goods, which are shared props set on the counter. |
| Split-rail fence section | 3.0 | yard | own | Replaces the TASKS placeholder. Fields and pens are drawn as fence runs at canonical length (v1 `CANON_FENCE`). |
| Fence gate | 3.0 | yard | own | |
| Woodpile against a wall | 2.0 | doorstep | own | |
| Chopping block with an axe | 0.8 | yard | own | The woodcutter's errand (§32). |
| + barrel, crate, sack, rope, bucket, basket, fish trap, handcart, trough, bench, lantern post, signs | | | shared | |

## Swamp shore (stilts)

Reference: `village-swamp.jpg`. The swamp has no well because its water is brackish.

| Prop | Size | Where | Mesh | Notes |
|---|---|---|---|---|
| Plank punt | 4.5 | dock | own | |
| Net-drying frame (nets slung between poles, fish strung below) | 4.0 | dock | own | |
| Rain cistern: a barrel on a timber stand | 2.0 | doorstep | own | Takes the place of the well. |
| Mooring post with a hanging lantern | 2.5 | dock | own | |
| Stall under a reed-thatch roof | 3.0 | market | own | |
| Bundled reeds, stacked | 1.6 | yard | own | Thatching stock. |
| Woven-wattle fence section | 3.0 | yard | own | |
| + barrel, crate, sack, rope, basket, clay jar, fish trap, handcart, bench, signs | | | shared | |

## Jungle coast

Reference: `village-jungle.jpg`.

| Prop | Size | Where | Mesh | Notes |
|---|---|---|---|---|
| Outrigger canoe with a lateen sail | 6.0 | dock | own | |
| Dugout canoe, beached | 4.5 | dock | own | |
| Bamboo drying rack | 3.0 | dock, yard | own | |
| Stall under a palm-thatch roof | 3.0 | market | own | |
| Bamboo fence section | 3.0 | yard | own | |
| Bamboo torch | 2.0 | market, along the ways | own | Takes the place of the lantern post. |
| Hammock slung between two posts | 3.0 | doorstep | own | |
| Coconut pile | 1.0 | market | own | |
| + barrel, crate, sack, rope, basket, clay jar, fish trap, bench, signs | | | shared | |

## Desert coast

Reference: `village-desert.jpg` for the buildings and the market. The concept painted an inland oasis, but desert villages stand on the coast like every other, with docks and boats.

| Prop | Size | Where | Mesh | Notes |
|---|---|---|---|---|
| Stone well ring with a pulley frame | 2.5 | market | own | |
| Market stall under a canvas awning | 4.0 | market | own | |
| Palm-trunk shade frame (ramada) | 4.0 | market, doorstep | own | |
| Spoked ox-cart | 3.5 | market, along the ways | own | Larger than the shared handcart, for the caravans. |
| Rolled rugs, stacked | 1.5 | market | own | |
| Brass hanging lantern on a post | 2.4 | market | own | Takes the place of the lantern post. |
| Low mud-brick wall section | 3.0 | yard | own | Takes the place of the fence. |
| Plank fishing boat with a lateen sail | 5.5 | dock | own | |
| + barrel, crate, sack, rope, basket, clay jar, fish trap, handcart, trough, bench, signs | | | shared | |

## Canyon coast (adobe)

Reference: `village-canyon.jpg`.

| Prop | Size | Where | Mesh | Notes |
|---|---|---|---|---|
| Beehive bread oven (horno) | 2.0 | doorstep, market | own | |
| Stone well ring | 2.5 | market | tint (desert well) | Red stone. |
| Shade stall of juniper poles and brush | 3.5 | market | tint (desert ramada) | |
| Brazier on a stone base | 2.5 | dock (harbour wall) | own | |
| Rowing boat | 5.0 | dock | tint (forest boat) | |
| Juniper-post fence section | 3.0 | yard | own | |
| + barrel, crate, sack, rope, basket, clay jar, fish trap, handcart, bench, signs | | | shared | |

## Snow coast (log halls)

Reference: `village-snow.jpg`.

| Prop | Size | Where | Mesh | Notes |
|---|---|---|---|---|
| Cargo sled | 2.2 | yard, along the ways | own | |
| Hide-stretching frame | 2.5 | yard | own | |
| Cauldron over a fire pit | 1.5 | market | own | |
| Ski and snowshoe rack | 2.0 | doorstep | own | |
| Rowing boat | 5.0 | dock | tint (forest boat) | Frosted. |
| Fence section and gate | 3.0 | yard | tint (forest) | |
| Woodpile against a wall | 2.0 | doorstep | tint (forest) | Taller stacks, placed more often. |
| + barrel, crate, sack, rope, bucket, basket, handcart, bench, lantern post, signs | | | shared | |

## Shop benches (deliverable 5)

| Prop | Size | Where | Mesh | Notes |
|---|---|---|---|---|
| Inn bar: a plank counter with kegs behind it | 3.0 | interior, taproom (§38) | own | |
| Alchemist's counter with an alembic and flasks | 2.0 | interior, by the door (§38) | own | |
| Enchanter's table, carved with element sigils (bible §3) | 1.8 | interior | own | |
| Creature handler's pen: rails and a feed trough | 4.0 | yard, beside the handler's house | own | Outdoors. |

## Count and cost

That comes to 13 shared, 8 forest, 7 swamp, 8 jungle, 8 desert, 3 canyon, 4 snow and 4 shop benches: **55 meshes**. Counting the shared kit and the tinted reuses, each coast has about 15 to 20 props. Most of that is the shared kit, so this is a little over the brief's "roughly ten per biome", but it costs very little more.

Each attempt costs about $0.05 for a FLUX 3 image plus $0.01 to $0.03 for TRELLIS. With one reroll in three, the whole list comes to roughly $4 to $5. The first batch is the shared kit plus the forest coast: 21 images, about $1.05, plus about $0.50 of TRELLIS. Each batch gets asked for before it runs.

## Open

- Lore props to add to the list as the fantasy kit grows: a stall rack of Pocket talismans, a ward-charm string, a glowcap lantern for the swamp and caverns' edge, the enchanter's instruments.
