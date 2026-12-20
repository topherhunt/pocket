# Villages: what each one looks like, and why you remember it

The working doc for rebuilding every village's look. Rulings live in [00-requirements.md](../00-requirements.md) (Art: "Towns: the vivid thing first", "Buildings have character", "Shops are recognisable everywhere"; World: "Village buildings"); this file holds the ideas and where each stands. Nothing here is decided unless it cites a ruling. The villages now in the engine are described in [dwellings.md](dwellings.md) and `design/32-towns.md`.

## The method

One small step at a time, each waiting for Topher: ideas in text, then concept art, then he picks which houses become meshes, then placement.

| Village | Stage |
|---|---|
| Human, forest | picked from concept art v2; the inn, the four shops and the nine houses are meshed and approved (2026-12-19) |
| Human, snow | picked from concept art v2; the inn, the four shops and the nine houses are meshed and approved (2026-12-19) |
| Human, swamp | picked from its own concept art; the inn, the four shops and the nine houses are meshed and approved (2026-12-20); the boardwalk they stand on is not built ("The swamp" below) |
| Human, jungle | the look is picked (2026-12-20); lineups of houses and shops drawn, waiting for Topher's picks ("The jungle" below) |
| Human, desert | four looks drawn, waiting for Topher to choose one ("The desert and the canyon" below) |
| Human, canyon | five looks drawn, waiting for Topher to choose one ("The desert and the canyon" below) |
| Everything else | ideas in text |

Art: `tools/concept/villages-desert.json`, `villages-canyon.json`, `villages-jungle.json` and `villages-swamp.json` (FLUX 3.1), `villages-v2.json` (forest and snow, gritty 3D look, made to be meshed) and `villages-v1.json` (hand-drawn look, kept), each output in `../art/` under its own name; browse both in `../art/index.html`. Each building to be meshed first gets a picture of its own, redrawn from its crop of the lineup with any fix asked for (`tools/concept/villages-mesh.json`), because the mesher reads one building per image. View the meshes in `/models.html` on the dev server.

## The picks

Topher's, forest and snow 2026-12-16 from the v2 lineups, swamp 2026-12-20 from the `swamp-thatch-` ones, counted left to right without the mannequin.

| | Forest | Snow | Swamp |
|---|---|---|---|
| Houses | `forest-houses-a` 1, 2, 3, 5; `-b` 2, 3; `-c` 1, 2, 3 | `snow-houses-a` 1 to 5; `-b` 1, 2; `-c` 1, 3 | `houses-a` 1 to 4; `-b` 1; `-c` 3, 4; `-d` 1, 3 |
| Inn | `forest-inns` 1 | `snow-inns` 3 | `inns-b` 1, its lantern sitting on top of the highest tower |
| Enchanter | as drawn | as drawn | `enchanter` 3 |
| Alchemist | as drawn | as drawn | `alchemist` 2 |
| Trading post | add a front door beside the awning | as drawn | `trading` 3 |
| Creature handler | larger, without the pen | slightly larger, without the pen | `handler` 1 |

## What makes a village vivid

- **One odd idea**, sayable in a sentence, that no other village has.
- **An outline of its own**: recognisable as a black silhouette, which is also all a far card shows.
- **One accent colour** no other village uses.
- **One landmark building**, the inn, plus the shops and the house designs (nine each for forest, snow and swamp) repeated to make the 8-20 (how repeats are disguised: 00 "Nine house meshes").
- **One world**: human villages differ by biome but are one culture. The shared thread is crooked hand-built houses, warm amber windows, the same shop signatures, and now and then a piece of salvaged shipwreck. The wreck pieces are seasoning: not every building is nautical.

## Shops

Every human town has an inn and a trading post; the alchemist, enchanter and creature handler are dealt per town, and every biome has each (`systems/economy.md` "In the towns"). There is no blacksmith.

Each shop takes its village's shape and materials, and adds the same signature in every biome. The signature is Topher's (2026-12-16), and so are the glows (2026-12-20). Sign props exist for all but the trading post's sack (`public/gen-props/sign-*.glb`).

| Shop | Signature | Glow at night | Sign |
|---|---|---|---|
| Inn | wide 2-3 storey footprint like a lodge, the second storey garrisoned out past the ground floor, a tower out of the roof with a lit lamp at its peak | candlelit yellow windows, and the lamp | frothing tankard |
| Trading post | a red-and-white striped awning beside the front door | candlelit yellow windows | tied sack |
| Alchemist | a copper potion-maker's still | candlelit yellow windows | round flask |
| Enchanter | purple crystal | candlelit yellow windows; the purple glows slightly | cut crystal |
| Creature handler | a barn's bent (gambrel) roof, big double barn doors in front, larger than a house; a procedural fence pens the side or back | candlelit yellow windows | sketched creature |

Where a nonhuman people has the same trade, it keeps the signature and the emblem and makes them its own way. The Rememberers have no light, so theirs read by shape and touch alone.

## The ideas

| Village | The odd idea | Outline | Accent | Landmark |
|---|---|---|---|---|
| Human, forest | Crooked stacked timber houses of one to three storeys, grown together with the trees | leaning, every height different | mustard | a large central inn, statelier than its neighbours and just as ramshackle |
| Human, snow | A-frame log cabins, nearly all roof, with a mild viking streak and a chimney on each | steep wedges | red trim | a long hall of an inn with a crooked beacon tower |
| Human, swamp | A whole village up on one rickety boardwalk over black water | low, shaggy thatch humps and sags | plum doors and shutters (proposal; colours are open) | a tall inn with two storeys under thatch and a lantern tower |
| Human, jungle | Roofs made of a few gigantic plantain leaves ("The jungle" below) | swooping leaves with curling tips | coral-red zigzag bands on pale matting | an inn under leaves the size of boats, with a bamboo-cornered tower |
| Human, canyon | Mine sheds hiding behind enormous, vain, painted false fronts (proposal; "The desert and the canyon" below) | tall flat fronts, each with its own top, leaning on props | green copper roofs | an inn with a crown of a front and a hoist tower behind |
| Human, desert | Crooked heaps of clay blocks, one added by each generation (proposal; "The desert and the canyon" below) | stacked cubes, askew | turquoise doors | an inn of many blocks with a white tower |
| Windsworn | Nests clinging to spires and cliff ledges, leaning over the drop | teardrops on spikes | rust red | a spire with wooden vanes fanned like a wing |
| Mirefolk | Dugouts in the swamp's ground, many of them in the carcasses and shells of huge dead beasts | low, spiny, half sunk | egg-glow teal | a hatchery in the largest shell |
| Bonewardens | Snowy mounds with horns for chimneys and flowers on the roof | mounds and horns | wildflowers | a hall entered through a giant ribcage |
| Leafkin | Pinecones, acorn caps and stolen human things | lumpy hats | stolen brass | a house in a ship's bell |
| Rememberers | Melted black stone full of holes, no lit windows | dripping wax | violet grooves | a giant stone listening horn |

Notes from Topher (2026-12-16):

- **Forest:** he loves the v1 houses' look but wants more variety of height and width. Favourite inn: v1's first, the many-gabled coaching inn.
- **Snow:** v1's `snow-houses-b` is "much more distinctive and interesting" than `-a`; the hat roof is out. Favourite inn: v1's third, the long hall with the beacon tower.
- **Creature handler:** the v1 ears are out.
- **Windsworn:** teardrop houses clinging to ledges, joined by wooden plank walkways over thin air, would be "fantastic if we could pull it off". He needs convincing: the concept art decides.

## The swamp

Ruled (00 "Human swamp villages stand up out of the swamp"): ramshackle huts under shaggy, mossy, curving thatch, standing on a raised boardwalk over the water; the Mirefolk live on the ground or dug into it.

**The frame.** A few crooked posts, a plank section, a flight of steps and a lantern post, repeated and merged into the village's one mesh, so they add triangles and no draw call. They are modelled or built in code, not generated with a house, since the mesher loses thin parts. So each house is meshed alone: a flat bottom, its door at floor level, no posts, steps or porch, and the plants and pots at its foot left out of the picture that is meshed.

The unpicked `swamp-thatch-` designs and the other swamp sets (`swamp-deck-*`, `swamp-fleet-*`, `swamp-sinking-*`, `swamp-stump-*`, `swamp-blend-*`) are kept as art only.

## The jungle

Ruled (00 "Human jungle villages are light"): walls of flat, pale, woven palm matting crossed by coral-red zigzag bands, between fat bamboo poles, under roofs made of nothing but a few gigantic plantain leaves whose tips curl over the ridge like plumes. A jungle village stands on firm, gently sloping ground in a clearing above a cove, so its houses need no frame.

The weave and the zigzags are paint on flat panels, so they cost no triangles; the leaves, and their tips above all, have to stay thick to survive the mesher.

The lineups are `jungle-woven-houses-a` to `-d` and `jungle-woven-inns`, `-trading`, `-alchemist`, `-enchanter` and `-handler` in `../art/villages-jungle/`, with the whole village in `-town` and `-walk`. The other jungle sets there (`jungle-hut-*`, `-bloom-*`, `-leaf-*`, `-parasol-*`, `-beak-*`, `-ruin-*`) are kept as art only.

## The desert and the canyon

Nothing is picked; Topher's leanings are in 00 "Buildings have character". The proposal is to part the two by material and outline: the desert is pale, thick-walled clay, squat and smooth; the canyon is planks and copper, tall, flat-fronted and propped. Every look is drawn as `<biome>-<name>-village`, `-houses` and `-shops` in `../art/villages-desert/` and `../art/villages-canyon/`. All of them stand on ordinary ground.

| Desert | The odd idea | For | Against |
|---|---|---|---|
| `blocks` (recommended) | a crooked heap of clay cubes, tan below and whitewashed on top, with outside stairs and turquoise doors | Santa Fe and the Greek island in one; a handful of big solid shapes to mesh; endless variety from one rule | ordinary adobe unless the blocks sit visibly askew, as in `-houses` and not in `-village` |
| `globes` | fat plaster balls melted together, with a red zigzag band and brass portholes | Riven and Tatooine; the sweetest of the set | porthole pairs make faces; red is the snow's accent |
| `horns` | coiled clay jars, each with a giant trumpet that catches the sea wind | the outline nobody forgets | red clay sits close to the canyon's rock; one joke on every roof may wear thin |
| `tents` | traders' tents plastered over and turned to stone, striped indigo and cream | the caravan story | reads as plain cloth tents; poles and ropes are thin parts |

| Canyon | The odd idea | For | Against |
|---|---|---|---|
| `claim` (recommended) | tarred mine sheds behind huge leaning false fronts, each painted its own faded colour, under green copper roofs | the mix Topher asked for; a colourful street against red rock | flat fronts need a street to face; from behind they are plain sheds; a mustard front would borrow the forest's accent |
| `fronts` | the same vain fronts, all green, with scrolls, on tidy cottages | the clearest gold rush town | prim beside `claim` |
| `works` | miners living in their own hoists and winch houses | the clearest work camp | dark timber cabins are near the forest's and the snow's; hoist towers are open lattice |
| `hoodoos` | striped stone drums, each under one gigantic balanced slab | belongs to the canyon and to nowhere else; very solid to mesh | the colours sink into the cliffs; looks like a mushroom |
| `canvas` | sandstone walls under old sails on hoops, patched sea blue | covered wagon and shipwreck at once; the pale roofs stand out | closest to an ordinary cottage; hoops are thinnish |

## What an idea must survive

- **Triangles.** 2-4k for LOD0. Solid, chunky forms with detail in the texture. Woven sticks, protruding twigs, open lattice and nets all spend the budget on holes. Nets never hang off a generated building; as decoration flat against a wall they are fine, and a free-hanging net is a procedural sheet with a tiling masked texture. So a Windsworn nest has to be a smooth plastered or wrapped form with the weave painted on.
- **Placement and walking.** The planner has to find the ground and the player has to reach the door. Riskiest first: Windsworn (steep ledges plus walkways over a drop, all pathable), Mirefolk and human swamp (water's edge). A house that stands on ordinary ground is cheap; one that needs special ground has to earn it.
- **Night.** Every window glows after dark (00 "Village windows glow at night"). Windows are painted one flat colour in the art; the mesher dulls them, so each building needs a mask drawn from its window shapes. Carried in the alpha of the building's own map, and of its far card's picture, it costs no draw call and no texture fetch: the shader adds the mask times one shared night colour. `windowGlow` in `src/v2/render/towns.js` already lights the procedural towns' panes this way, and `render/lamps.js` bakes the windows' light on the ground into the lamp map, so no window is ever a real light.
- **Fine parts.** The reduction seals the mesh in cells of 1/192 of its longest side, so anything thinner than about two cells goes: on the 12.7 m longhouse that is the dragons' finer horns and teeth. A small carving that carries a building's character is best meshed on its own and merged on.
- **Turning.** A far card holds one front view, so a long building seen from its end changes width and shows the wrong side when it swaps at 60 m. Proposed: four views per building, picked by the side she stands on.

## For the town planner

- **The handler's pen:** a procedural fence round the side or back of the barn, on ground the planner keeps clear for it.
- **Loose props:** signs on inns and shops, barrels, crates, the bear statue: separate props, placed after the buildings.
- **One draw a village:** a building's map is 512 px (00 "Village buildings"), laid out as 2 x 2 pages that each wrap on their own, so the props' texture array (`town-props.js`, 256 px a layer) takes it as four more layers and the village merges into one mesh on the material the props already use.

## Open

- Whether generated houses can be entered (00 Open conflicts, C80).
