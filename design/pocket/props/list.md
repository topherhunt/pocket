# Town props: the list

One shared kit plus regional pieces for the six human coasts (bible §5 Humans: one culture, regional styles). Draft for Topher's review before any image is paid for.

**Columns.** *Size* is the longest dimension in metres, the §29 roster's `sizeM`. *Where* is where it stands: market (the clearing, §32), dock (shore and jetty), doorstep (against a house front), yard (farms, sheds, the work ring), interior (§38). *Mesh* is one of: **own** (needs its own image and mesh, or is built in code), **tint** (reuses the named mesh with a regional colour), or **shared** (one mesh everywhere, no regional change).

Every prop is a single object resting flat on the ground (§29). Clusters such as a stack of barrels, a heap of sacks or a ring of pots are the placer's job, built from copies of the single object, in the same way §29 scatters its mushrooms.

**Style: lopsided, ramshackle, flared.** Charm comes from silhouette, not polygon count: posts lean, roofs and awnings sag and flare at the eaves, planks run uneven, nothing is square or straight. A prop that reads as cosy and alive at a few hundred triangles is the goal, and a boring straight-edged one fails review however clean it is. Every mesh-source prompt states this in positive terms (§29 forbids negations).

**Fantasy element.** Every prop belongs to people living beside dangerous, unfamiliar creatures and a little costly magic (bible §1 grounded fantasy, §4 the Pocket as everyday tool). So the kit shows that life: wells grilled against what climbs out, troughs gouged by tamed beasts, carts yoked for them, traps and fences hung with bone charms, lanterns lit by glowing fungus, prows carved as sea serpents. Magic proper (glowing trinkets, the enchanter's instruments, Pocket talismans for sale) is rarer and concentrates at the shops and stalls. Livestock are tamed creatures (the creature roster), not props.

**Boundary with architecture.** Anything that makes a path is architecture: docks, jetties, walkways, ladders, stairs. Props are decor and interaction, even when a player can climb one.

**Placement.** Each biome's kit is `KITS` in `src/v2/render/town-props.js`, whose `townPropSlots` places props on authored slots, off the town's layout, at a landing on the nearest gentle shore, and indoors as the shop benches. The game itself (`src/game/world/town-props.js`) lays only a kit's market ring and doorstep clutter, so until the town planner exists (`roadmap.md` "The town planner") every market also holds the quest board and an inn table, and the forest's holds its yard pieces too. They are drawn merged per town and per landing, which caps every prop's triangles. All of it is in `placement.md`.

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
| Forest lantern post | 2.6 | market, dock, along the ways | own (forest, snow) | Wooden post with an iron lantern. Lit at night (`src/game/world/prop-glow.js`), as the other biomes' lanterns are. The other biomes keep their own lamp. |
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
| Fence gate | 1.8 | yard | own | Shipped; nothing places it yet. |
| Woodpile against a wall | 2.0 | doorstep | own | Shipped; stands on each woodcutter's woodpile work. |
| Chopping block with an axe | 0.8 | yard | own | The woodcutter's errand (§32). Shipped; stands on the work's stump spot. |
| + barrel, crate, sack, rope, bucket, basket, net pile, fish crate, handcart, trough, bench, forest lantern post, signs | | | shared | |

## Swamp shore (stilts)

The new set, in the houses' crooked dark timber, shaggy golden reed thatch, cushions of bright moss and faded plum paint (`tools/concept/town-props-mesh.json`, shipped 2026-12-22). The swamp has no well because its water is brackish. Its lights are glowcaps, grown under the boardwalk, since no open flame goes near the thatch; they glow lime and light the ground lime (`src/game/world/prop-glow.js`).

| Prop | Size | Where | Notes |
|---|---|---|---|
| Heron statue (`swamp-heron-statue`) | 2.8 | market | The landmark: she watches the channel for the fishers coming home through the mist. She was drawn holding a lantern, which `tools/props/gen/heron.py` cuts away. |
| Fog bell and its mallet (`swamp-fog-bell`, `swamp-bell-mallet`) | 2.4, 0.8 | market | Rung when the mist rolls in, so the punts find their way home. The mallet is its own prop, to pick up and ring with (roadmap "Props you can use"). |
| Glowcap lantern (`swamp-glowcap-lantern`) | 2.4 | market, along the ways | A post with a lantern of glowcaps hung from its arm under a little mossy thatched roof, like the forest's. |
| Mooring post with glowcaps (`swamp-glowcap-post`) | 2.5 | dock | |
| Thatched stall (`swamp-thatch-stall`) | 3.0 | market | Its baskets' fruit is smoothed flat so the texture reads (`smooth` with `high`, under the roof). |
| Berry, mushroom and egg baskets (`swamp-berry-basket`, `swamp-mushroom-basket`, `swamp-egg-basket`) | 0.5 | market, doorstep | One basket each, 200 triangles, laid in mixed groups of three or four (TOWN_PROPS `cluster`). |
| Duck house (`swamp-duck-house`) | 1.8 | market | Every family keeps ducks, for eggs and for the warning they quack when something comes up the channel. |
| Rain cistern (`swamp-rain-cistern`) | 2.0 | doorstep | Takes the well's place. |
| Pickle crock (`swamp-pickle-crock`) | 0.6 | market, doorstep | The swamp's clay jar: pickled eel and samphire for the winter. One crock, 200 triangles, laid three to five together at several sizes, some stacked. |
| Scarecrow (`swamp-scarecrow`) | 2.0 | market, shore | Keeps the marsh crows off the drying fish; the owl eyes are what they fear. |
| Reed bundles (`swamp-reed-bundles`) | 1.6 | market | Thatching stock. |
| Woven-wattle fence section and gate (`swamp-fence`, `swamp-wattle-gate`) | 3.0, 1.8 | yard | The handler's pen. Nothing places the gate yet. |
| Flat punt (`swamp-flat-punt`) | 4.5 | dock | |
| Fish rack (`swamp-fish-rack`) | 2.2 | dock | Fish hung to smoke and dry, part of the rack's mesh, over a tangle of net. |
| + forest drying rack, barrel, crate, sack, rope, basket, net pile, fish crate, handcart, bench, signs | | | |

## Jungle coast (woven matting)

The new set, in the houses' golden-green bamboo, pale matting with coral-red zigzags and giant yellow-edged leaves (`tools/concept/town-props-mesh.json`, shipped 2026-12-22). The old bamboo torch and fence stay beside the new ones.

| Prop | Size | Where | Notes |
|---|---|---|---|
| Rain frog statue (`jungle-rain-frog`) | 2.6 | market | The landmark: she sings the afternoon rain in, and the village leaves her fruit so she keeps singing. |
| Bamboo spring (`jungle-spring`) | 2.4 | market | Takes the well's place: water piped down from the hills. |
| Slit drum and its beater (`jungle-slit-drum`, `jungle-drum-beater`) | 2.0, 0.8 | market | Beaten to call the village together. The beater is its own prop, to pick up and drum with (00 "Props you can use"). |
| Sugarcane press (`jungle-cane-press`) | 2.0 | market | Belongs in a yard: every traveller is given a cup of cane juice. |
| Leaf-roofed stall (`jungle-leaf-stall`) | 2.8 | market | |
| Crystal torch (`jungle-crystal-torch`) | 2.2 | market, along the ways | Self-lit crystals whose light swells and fades slowly, never flickers (00 "Town props are all remade"); the game draws both (`src/game/world/prop-glow.js`). |
| Bamboo torch (`jungle-torch`) | 2.0 | market, shore | The old set's, kept. |
| Coconut heap, fruit baskets (`jungle-coconut-heap`, `jungle-fruit-baskets`) | 1.1, 1.4 | market, doorstep | |
| Water gourds (`jungle-gourds`) | 1.2 | doorstep | The jungle's clay jar. |
| Bamboo fence and gate (`jungle-bamboo-fence`, `jungle-gate`) | 2.5, 1.8 | yard | The handler's pen; the old fence (`jungle-fence`) is kept too. Nothing places the gate yet. |
| Painted dugout, outrigger canoe (`jungle-painted-dugout`, `jungle-outrigger-canoe`) | 4.5, 5.5 | dock | |
| Fish traps (`jungle-fish-traps`) | 1.6 | dock | |
| Hammock between two posts (`jungle-hammock`), bamboo drying rack (`jungle-drying-rack`) | 3.0 | doorstep, dock | |

## Desert coast (striped tents)

The new set, in the tents' indigo and cream stripes, terracotta and brass (`tools/concept/town-props-mesh.json`, shipped 2026-12-22). Desert villages stand on the coast like every other, with docks and boats.

| Prop | Size | Where | Notes |
|---|---|---|---|
| Oasis well (`desert-oasis-well`) | 2.6 | market | Under a striped canopy. |
| Tortoise statue (`desert-tortoise`) | 3.0 | market | The landmark: the first family's tent came over the dunes on her back. |
| Caravan gong and its mallet (`desert-gong`, `desert-gong-mallet`) | 2.4, 1.0 | market | The gong belongs at the village's edge, facing the dunes. The mallet is its own prop, to pick up and strike the gong with (00 "Props you can use"). |
| Bazaar stall (`desert-bazaar-stall`) | 2.8 | market | Saffron and indigo: red and white stays the trading post's. |
| Shade canopy (`desert-shade-canopy`) | 3.6 | market | Belongs by house doors too. |
| Tea table (`desert-tea-table`) | 1.8 | market | Belongs outside the inn and by house doors. |
| Dye vats (`desert-dye-vats`) | 2.2 | market | Belongs in a yard behind a house. |
| Spice baskets (`desert-spice-baskets`) | 1.4 | market, doorstep | |
| Rug stack (`desert-rug-stack`) | 1.5 | market | |
| Brass lantern post and hanging lantern (`desert-brass-lantern`, `desert-lantern`) | 2.6, 2.4 | market, dock | Both stay: Topher likes the old hanging lantern better (2026-12-22). |
| Caravan cart (`desert-caravan-cart`) | 3.4 | market | Belongs along the ways out of town too. |
| Water jars (`desert-water-jars`) | 1.3 | doorstep | Take the clay jar's place here. |
| Painted-waves wall section (`desert-wall`) | 4.0 | the handler's pen | Takes the place of the fence. A field's wall is still the low mud-brick one built in code: `src/v2/render/craft-fences.js`, along each field's outline (`render/trades.js`). |
| Dhow (`desert-dhow`) | 4.5 | dock | |
| + barrel, crate, sack pile, basket, net pile, fish crate, rope coil, trough, bench, signs | | | shared |

## Canyon coast (adobe)

The new set, in banded red, ochre and cream stone (`tools/concept/town-props-mesh.json`, shipped 2026-12-21).

| Prop | Size | Where | Notes |
|---|---|---|---|
| Well (`canyon-well`) | 2.6 | market | |
| Tower of balanced stones (`canyon-balanced-stones`) | 3.4 | market | The landmark. |
| Stall (`canyon-stall`) | 2.6 | market | |
| Bread oven (`canyon-bread-oven`) | 2.0 | market, doorstep | |
| Lantern pillar (`canyon-lantern-pillar`) | 2.4 | market, dock | |
| Singing stone (`canyon-singing-stone`) | 2.6 | market | Belongs at the village's edge, which the game has no slot for. |
| Loom (`canyon-loom`) | 2.2 | market | Belongs in a house's yard. |
| Drying slab (`canyon-drying-slab`) | 2.0 | market | Belongs beside a house. |
| Banded pots (`canyon-pots`) | 1.4 | market, doorstep | Take the clay jar's place here. |
| Wall section and gate (`canyon-wall`, `canyon-gate`) | 2.5, 2.0 | the handler's pen | Nothing places the gate yet. |
| Painted boat (`canyon-painted-boat`) | 3.8 | dock | |
| + barrel, crate, sack pile, basket, net pile, fish crate, rope coil, handcart, bench, signs | | | shared |

## Snow coast (log halls)

The new set, in dark logs, red trim, slate and snow (`tools/concept/town-props-mesh.json`, shipped 2026-12-21). No snow town stands in the current world package.

| Prop | Size | Where | Notes |
|---|---|---|---|
| Well (`snow-well`) | 2.8 | market | |
| Ice dragon (`snow-ice-dragon`) | 2.8 | market | The landmark. |
| Stall (`snow-stall`) | 2.6 | market | |
| Stew pot (`snow-stew-pot`) | 1.7 | market | |
| Lantern post (`snow-lantern-post`) | 2.6 | market, dock | |
| Blizzard horn (`snow-blizzard-horn`) | 2.2 | market | Belongs at the village's edge, facing the way in. |
| Snowman in a viking helmet (`snow-snowman`) | 1.7 | market | |
| Woodpile (`snow-woodpile`) | 2.0 | market, the woodcutter's work | |
| Dragon sled (`snow-dragon-sled`) | 2.4 | market | |
| Ski stand (`snow-ski-stand`) | 2.0 | doorstep | |
| Log fence and gate (`snow-log-fence`, `snow-gate`) | 2.5, 1.8 | the handler's pen | Nothing places the gate yet. |
| Longboat (`snow-longboat`) | 4.5 | dock | |
| + barrel, crate, sack pile, bucket, basket, net pile, rope coil, bench, signs | | | shared |

## Leafkin (giant stumps)

For the Leafkin's villages of giant stumps, sized for people 1 m tall (`tools/concept/town-props-mesh.json`). All are meshed, and all but the stump well are shipped. None is placed yet: no Leafkin village stands in the world.

| Prop | Size | Notes |
|---|---|---|
| Mushroom lamp (`leafkin-mushroom-lamp`) | 1.6 | The bulb under the cap glows at night. |
| Stump well (`leafkin-stump-well`) | 1.6 | Not shipped: it holds water, and wells go dark (00 "Open conflicts" C120). |
| Root fence (`leafkin-root-fence`) | 1.8 | Its length runs along z. |
| Toadstool seat (`leafkin-toadstool-seat`) | 0.6 | |
| Mushroom drying rack (`leafkin-mushroom-rack`) | 1.6 | |
| Mushroom basket (`leafkin-mushroom-basket`) | 0.7 | |
| Treasure heap (`leafkin-treasure-heap`) | 1.2 | Stolen human things spilling from a sack. |
| Bucket scarecrow (`leafkin-bucket-scarecrow`) | 1.5 | |
| Teapot planter (`leafkin-teapot-planter`) | 0.8 | |
| Singing stone (`leafkin-singing-stone`) | 1.5 | |
| Bark marker (`leafkin-bark-marker`) | 1.4 | |
| Creature bed (`leafkin-creature-bed`) | 1.8 | |

## Shop benches (deliverable 5)

| Prop | Size | Where | Mesh | Notes |
|---|---|---|---|---|
| Inn bar: a plank counter with kegs behind it | 3.0 | interior, taproom (§38) | own | |
| Alchemist's counter with an alembic and flasks | 2.0 | interior, by the door (§38) | own | |
| Enchanter's table, carved with element sigils (bible §3) | 1.8 | interior | own | |
| Creature handler's pen: a run of the biome's own fence round the yard, front open | 2.5 to 3 a fence | yard, beside the handler's house | shared with the biome | Outdoors. Forest, swamp, jungle and canyon have their own fence; the desert has its painted wall, and the snow takes the forest's. |

## Count and cost

The old set came to 13 shared, 8 forest, 7 swamp, 8 jungle, 8 desert, 3 canyon, 4 snow and 4 shop benches: **55 meshes**; the new sets above replace the canyon's, snow's, desert's, jungle's and swamp's one for one where they can (`peoples/villages.md` "Town props"). Counting the shared kit and the tinted reuses, each coast has about 15 to 20 props. Most of that is the shared kit, so this is a little over the brief's "roughly ten per biome", but it costs very little more.

Each attempt costs $0.0225 for a FLUX 3.1 image plus $0.01 to $0.03 for TRELLIS. With one reroll in three, the whole list comes to roughly $4 to $5. The first batch is the shared kit plus the forest coast: 21 images, about $1.05, plus about $0.50 of TRELLIS. Each batch gets asked for before it runs.

## Open

- Lore props to add to the list as the fantasy kit grows: a stall rack of Pocket talismans, a ward-charm string, the swamp's glowcap lantern at the caverns' edge, the enchanter's instruments.
