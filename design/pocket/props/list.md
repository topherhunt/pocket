# Town props: the list

One shared kit plus regional pieces for the six human coasts (bible §5 Humans: one culture, regional styles). Draft for Topher's review before any image is paid for.

**Columns.** *Size* is the longest dimension in metres, the §29 roster's `sizeM`. *Where* is where it stands: market (the clearing, §32), dock (shore and jetty), doorstep (against a house front), yard (farms, sheds, the work ring), interior (§38). *Mesh* is one of: **own** (needs its own image and mesh, or is built in code), **tint** (reuses the named mesh with a regional colour), or **shared** (one mesh everywhere, no regional change).

Every prop is a single object resting flat on the ground (§29). Clusters such as a stack of barrels, a heap of sacks or a ring of pots are the placer's job, built from copies of the single object, in the same way §29 scatters its mushrooms.

**Style: lopsided, ramshackle, flared.** Charm comes from silhouette, not polygon count: posts lean, roofs and awnings sag and flare at the eaves, planks run uneven, nothing is square or straight. A prop that reads as cosy and alive at a few hundred triangles is the goal, and a boring straight-edged one fails review however clean it is. Every mesh-source prompt states this in positive terms (§29 forbids negations).

**Fantasy element.** Every prop belongs to people living beside dangerous, unfamiliar creatures and a little costly magic (bible §1 grounded fantasy, §4 the Pocket as everyday tool). So the kit shows that life: wells grilled against what climbs out, troughs gouged by tamed beasts, carts yoked for them, traps and fences hung with bone charms, lanterns lit by glowing fungus, prows carved as sea serpents. Magic proper (glowing trinkets, the enchanter's instruments, Pocket talismans for sale) is rarer and concentrates at the shops and stalls. Livestock are tamed creatures (the creature roster), not props.

**Boundary with architecture.** Anything that makes a path is architecture: docks, jetties, walkways, ladders, stairs. Props are decor and interaction, even when a player can climb one.

**Placement.** Props are placed per town (§32) by `src/v2/render/town-props.js`: on authored slots, off the town's layout, at a landing on the nearest gentle shore, and indoors as the shop benches. They are drawn merged per town and per landing, which caps every prop's triangles. All of it is in `placement.md`.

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
| Net pile | 1.4 | dock | shared | A heap of fishing net; where fishers work. |
| Fish crate | 0.9 | dock | shared | Beside the net pile. |
| Handcart, two-wheeled | 2.4 | market, yard | shared | |
| Water trough | 1.8 | yard, beside the hitching rails | shared | |
| Bench | 1.6 | market, doorstep | shared | |
| Forest lantern post | 2.6 | market, dock, along the ways | own (forest, snow) | Wooden post with an iron lantern. Lit at night once village lights follow the clock (TASKS). The other biomes keep their own lamp. |
| Trade signs: `sign-inn`, `sign-trading-post`, `sign-alchemist`, `sign-enchanter`, `sign-handler`, one mesh per shop | 2.6 | doorstep corner (§32 Signs) | shared | The smithy has no sign. |
| Treasure chest (teal wood, gold fittings) | 0.9 | inn storage, wreck cargo | shared | The one chest, also wild treasure, where its lid opens on what it holds (`../systems/economy.md` "Treasure chests"). |
| Pile of coins | 0.35 | in treasure chests | shared | All the coin a chest holds, as one mesh. |
| Backpack (canvas, brass buckles, a coiled rope) | 0.5 | inside the inn | shared | Maybe also on travellers' backs. Not placed yet. |

## Forest coast (Nordic)

The opening's village (bible §7), so it goes first. Reference: `../art/architecture/village-forest.jpg`.

| Prop | Size | Where | Mesh | Notes |
|---|---|---|---|---|
| Clinker rowing boat, beached | 5.0 | dock | own | |
| Fish-drying rack (crooked A-frames and poles, empty) | 4.0 | dock, yard | own | A shipped mesh, shared with the swamp. Fish on it come later as cards. |
| Well with a gabled timber hood | 2.5 | market | own | Replaces the TASKS placeholder. |
| Market stall, plank counter and cloth awning | 3.0 | market | own | Replaces the TASKS placeholder. One stall carries every kind of goods, which are shared props set on the counter. |
| Split-rail fence section | 3.0 | yard | own | Built in code: `src/v2/render/craft-fences.js`, along each field's outline (`render/trades.js`). |
| Fence gate | 3.0 | yard | own | Not built: a field's gate is a gap in its fence. |
| Woodpile against a wall | 2.0 | doorstep | own | Shipped; stands on each woodcutter's woodpile work. |
| Chopping block with an axe | 0.8 | yard | own | The woodcutter's errand (§32). Shipped; stands on the work's stump spot. |
| + barrel, crate, sack, rope, bucket, basket, net pile, fish crate, handcart, trough, bench, forest lantern post, signs | | | shared | |

## Swamp shore (stilts)

Reference: `village-swamp.jpg`. The swamp has no well because its water is brackish.

| Prop | Size | Where | Mesh | Notes |
|---|---|---|---|---|
| Plank punt | 4.5 | dock | own | |
| Forest drying rack | 4.0 | dock | shared | |
| Rain cistern: a barrel on a timber stand | 2.0 | doorstep | own | Takes the place of the well. |
| Mooring post with a hanging lantern | 2.5 | dock | own | |
| Stall under a reed-thatch roof | 3.0 | market | own | |
| Bundled reeds, stacked | 1.6 | yard | own | Thatching stock. |
| Woven-wattle fence section | 3.0 | yard | own | Built in code: `src/v2/render/craft-fences.js`, along each field's outline (`render/trades.js`). |
| + barrel, crate, sack, rope, basket, clay jar, net pile, fish crate, handcart, bench, signs | | | shared | |

## Jungle coast

Reference: `village-jungle.jpg`.

| Prop | Size | Where | Mesh | Notes |
|---|---|---|---|---|
| Outrigger canoe with a lateen sail | 6.0 | dock | own | |
| Dugout canoe, beached | 4.5 | dock | own | |
| Bamboo drying rack (empty) | 3.0 | dock, yard | own | A shipped mesh. |
| Stall under a palm-thatch roof | 3.0 | market | own | |
| Bamboo fence section | 3.0 | yard | own | Built in code: `src/v2/render/craft-fences.js`, along each field's outline (`render/trades.js`). |
| Bamboo torch | 2.0 | market, along the ways | own | Takes the place of the forest lantern post. |
| Hammock slung between two posts | 3.0 | doorstep | own | |
| Coconut pile | 1.0 | market | own | |
| + barrel, crate, sack, rope, basket, clay jar, net pile, fish crate, bench, signs | | | shared | |

## Desert coast

Reference: `village-desert.jpg` for the buildings and the market. The concept painted an inland oasis, but desert villages stand on the coast like every other, with docks and boats.

| Prop | Size | Where | Mesh | Notes |
|---|---|---|---|---|
| Stone well ring with a pulley frame | 2.5 | market | own | |
| Market stall under a canvas awning | 4.0 | market | own | |
| Pole shade frame (ramada) under a thatch sheet with the buildings' fringe | 4.0 | market, doorstep | own | Built in code: `src/v2/render/craft-props.js`. A beast-skull ward on the ridge is optional and not built. |
| Spoked ox-cart | 3.5 | market, along the ways | own | Larger than the shared handcart, for the caravans. |
| Rolled rugs, stacked | 1.5 | market | own | |
| Brass hanging lantern on a post | 2.4 | market | own | Takes the place of the forest lantern post. |
| Painted-waves wall section (whitewashed adobe, rolling top, painted border) | 4.0 | the handler's pen | own | Takes the place of the fence. A field's wall is still the low mud-brick one built in code: `src/v2/render/craft-fences.js`, along each field's outline (`render/trades.js`). |
| Plank fishing boat with a lateen sail | 5.5 | dock | own | |
| + barrel, crate, sack, rope, basket, clay jar, net pile, fish crate, handcart, trough, bench, signs | | | shared | |

## Canyon coast (adobe)

Reference: `village-canyon.jpg`.

| Prop | Size | Where | Mesh | Notes |
|---|---|---|---|---|
| Beehive bread oven (horno) | 2.0 | doorstep, market | own | |
| Stone well ring | 2.5 | market | tint (desert well) | Red stone: the `canyon-well` kind in `src/v2/render/town-props.js`. |
| Shade stall of juniper poles and brush | 3.5 | market | tint (desert ramada) | |
| Brazier on a stone base | 2.5 | dock (harbour wall) | own | |
| Rowing boat | 5.0 | dock | tint (forest boat) | |
| Juniper-post fence section | 3.0 | yard | own | Low and silver-grey beside the adobe. Built in code: `src/v2/render/craft-fences.js`, along each field's outline (`render/trades.js`). |
| + barrel, crate, sack, rope, basket, clay jar, net pile, fish crate, handcart, bench, signs | | | shared | |

## Snow coast (log halls)

Reference: `village-snow.jpg`.

| Prop | Size | Where | Mesh | Notes |
|---|---|---|---|---|
| Cargo sled | 2.2 | yard, along the ways | own | |
| Hide-stretching frame | 2.5 | yard | own | |
| Cauldron over a fire pit | 1.5 | market | own | |
| Ski and snowshoe rack | 2.0 | doorstep | own | |
| Rowing boat | 5.0 | dock | tint (forest boat) | Frosted. Not built: a tint multiplies, so it can darken a map but not frost it. |
| Fence section and gate | 3.0 | yard | tint (forest) | The forest's split rail, untinted. |
| Woodpile against a wall | 2.0 | doorstep | tint (forest) | Taller stacks, placed more often. Today the forest pile, untinted, on each woodpile work. |
| + barrel, crate, sack, rope, bucket, basket, handcart, bench, forest lantern post, signs | | | shared | |

## Shop benches (deliverable 5)

| Prop | Size | Where | Mesh | Notes |
|---|---|---|---|---|
| Inn bar: a plank counter with kegs behind it | 3.0 | interior, taproom (§38) | own | |
| Alchemist's counter with an alembic and flasks | 2.0 | interior, by the door (§38) | own | |
| Enchanter's table, carved with element sigils (bible §3) | 1.8 | interior | own | |
| Creature handler's pen: a run of the biome's own fence round the yard, front open | 2.5 to 3 a fence | yard, beside the handler's house | shared with the biome | Outdoors. Forest, swamp, jungle and canyon have their own fence; the desert has its painted wall, and the snow takes the forest's. |

## Count and cost

That comes to 13 shared, 8 forest, 7 swamp, 8 jungle, 8 desert, 3 canyon, 4 snow and 4 shop benches: **55 meshes**. Counting the shared kit and the tinted reuses, each coast has about 15 to 20 props. Most of that is the shared kit, so this is a little over the brief's "roughly ten per biome", but it costs very little more.

Each attempt costs about $0.05 for a FLUX 3 image plus $0.01 to $0.03 for TRELLIS. With one reroll in three, the whole list comes to roughly $4 to $5. The first batch is the shared kit plus the forest coast: 21 images, about $1.05, plus about $0.50 of TRELLIS. Each batch gets asked for before it runs.

## Open

- Lore props to add to the list as the fantasy kit grows: a stall rack of Pocket talismans, a ward-charm string, a glowcap lantern for the swamp and caverns' edge, the enchanter's instruments.
