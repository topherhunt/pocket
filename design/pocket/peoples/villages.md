# Villages: what each one looks like, and why you remember it

The working doc for rebuilding every village's look. Rulings live in [00-requirements.md](../00-requirements.md) (Art: "Towns: the vivid thing first", "Buildings have character", "Shops are recognisable everywhere"; World: "Village buildings"); this file holds the ideas and where each stands. Nothing here is decided unless it cites a ruling. The villages now in the engine are described in [dwellings.md](dwellings.md) and `design/32-towns.md`.

## The method

One small step at a time, each waiting for Topher: ideas in text, then concept art, then he picks which houses become meshes, then placement.

| Village | Stage |
|---|---|
| Human, forest | picked from concept art v2; the inn and the four shops are meshed; the nine houses are meshed and await his review (review batch 7) |
| Human, snow | picked from concept art v2; the inn, the four shops and the dragon longhouse are meshed; the other eight houses are meshed and await his review (review batch 7) |
| Everything else | ideas in text |

Art: `tools/concept/villages-v2.json` (gritty 3D look, made to be meshed) and `villages-v1.json` (hand-drawn look, kept), output in `../art/villages-v2/` and `../art/villages-v1/`; browse both in `../art/index.html`. Each building to be meshed first gets a picture of its own, redrawn from its crop of the lineup with any fix asked for (`tools/concept/villages-mesh.json`), because the mesher reads one building per image. View the meshes in `/village-meshes.html` on the dev server.

## The picks

Topher's, 2026-12-16, from the v2 lineups, counted left to right without the mannequin.

| | Forest | Snow |
|---|---|---|
| Houses | `forest-houses-a` 1, 2, 3, 5; `-b` 2, 3; `-c` 1, 2, 3 | `snow-houses-a` 1 to 5; `-b` 1, 2; `-c` 1, 3 |
| Inn | `forest-inns` 1 | `snow-inns` 3 |
| Enchanter, alchemist | as drawn | as drawn |
| Trading post | add a front door beside the awning | as drawn |
| Creature handler | larger, without the pen | slightly larger, without the pen |

## What makes a village vivid

- **One odd idea**, sayable in a sentence, that no other village has.
- **An outline of its own**: recognisable as a black silhouette, which is also all a far card shows.
- **One accent colour** no other village uses.
- **One landmark building**, the inn, plus the shops and the house designs (nine each for forest and snow) repeated to make the 8-20 (how repeats are disguised: 00 "Nine house meshes").
- **One world**: human villages differ by biome but are one culture. The shared thread is crooked hand-built houses, warm amber windows, the same shop signatures, and now and then a piece of salvaged shipwreck. The wreck pieces are seasoning: not every building is nautical.

## Shops

Every human town has an inn and a trading post; the alchemist, enchanter and creature handler are dealt per town, and every biome has each (`systems/economy.md` "In the towns"). There is no blacksmith.

Each shop takes its village's shape and materials, and adds the same signature in every biome. The signature is Topher's (2026-12-16); the window colours came with the v1 art. Sign props exist for all but the trading post's sack (`public/gen-props/sign-*.glb`).

| Shop | Signature | Window glow | Sign |
|---|---|---|---|
| Inn | wide 2-3 storey footprint like a lodge, the second storey garrisoned out past the ground floor, a tower out of the roof with a lit lamp at its peak | amber | frothing tankard |
| Trading post | a red-and-white striped awning beside the front door | amber | tied sack |
| Alchemist | a copper potion-maker's still | green | round flask |
| Enchanter | purple crystal | violet | cut crystal |
| Creature handler | a barn's bent (gambrel) roof, big double barn doors in front, larger than a house; a procedural fence pens the side or back | amber | sketched creature |

Where a nonhuman people has the same trade, it keeps the signature and the emblem and makes them its own way. The Rememberers have no light, so theirs read by shape and touch alone.

## The ideas

| Village | The odd idea | Outline | Accent | Landmark |
|---|---|---|---|---|
| Human, forest | Crooked stacked timber houses of one to three storeys, grown together with the trees | leaning, every height different | mustard | a large central inn, statelier than its neighbours and just as ramshackle |
| Human, snow | A-frame log cabins, nearly all roof, with a mild viking streak and a chimney on each | steep wedges | red trim | a long hall of an inn with a crooked beacon tower |
| Human, swamp | Stranded barges jacked up on mismatched legs | fat body, stubby legs | lantern yellow | a leaning chapel-boat |
| Human, jungle | Stacked roofs like parasols | wide tiers | coral paint | a many-tiered market |
| Human, canyon | A mining camp wedged and propped between rocks | diagonals and hoists | green copper | a great winch house |
| Human, desert | Fat clay pots with trumpet-shaped wind scoops | round and smooth | cobalt | a cluster of giant jars |
| Windsworn | Nests clinging to spires and cliff ledges, leaning over the drop | teardrops on spikes | rust red | a spire with wooden vanes fanned like a wing |
| Mirefolk | Homes under the shells of huge dead beasts | low, spiny, half sunk | egg-glow teal | a hatchery in the largest shell |
| Bonewardens | Snowy mounds with horns for chimneys and flowers on the roof | mounds and horns | wildflowers | a hall entered through a giant ribcage |
| Leafkin | Pinecones, acorn caps and stolen human things | lumpy hats | stolen brass | a house in a ship's bell |
| Rememberers | Melted black stone full of holes, no lit windows | dripping wax | violet grooves | a giant stone listening horn |

Notes from Topher (2026-12-16):

- **Forest:** he loves the v1 houses' look but wants more variety of height and width. Favourite inn: v1's first, the many-gabled coaching inn.
- **Snow:** v1's `snow-houses-b` is "much more distinctive and interesting" than `-a`; the hat roof is out. Favourite inn: v1's third, the long hall with the beacon tower.
- **Creature handler:** the v1 ears are out.
- **Desert and canyon:** he had pictured Santa Fe adobe, or Greek cliffside stacks of squarish clay houses, for both. He likes the two being very distinct, and adobe squares are the predictable choice, so neither picture binds. Both get artwork when their turn comes.
- **Windsworn:** teardrop houses clinging to ledges, joined by wooden plank walkways over thin air, would be "fantastic if we could pull it off". He needs convincing: the concept art decides.

## What an idea must survive

- **Triangles.** 2-4k for LOD0. Solid, chunky forms with detail in the texture. Woven sticks, protruding twigs, open lattice and nets all spend the budget on holes. Nets never hang off a generated building; as decoration flat against a wall they are fine, and a free-hanging net is a procedural sheet with a tiling masked texture. So a Windsworn nest has to be a smooth plastered or wrapped form with the weave painted on.
- **Placement and walking.** The planner has to find the ground and the player has to reach the door. Riskiest first: Windsworn (steep ledges plus walkways over a drop, all pathable), canyon (houses wedged between rocks), Mirefolk and human swamp (water's edge). A house that stands on ordinary ground is cheap; one that needs special ground has to earn it.
- **Night.** Windows painted one flat colour in the art, so the glow can be picked out of the texture later. The mesher dulls them (the alchemist's green survives only faintly), so the mask has to come from the window shapes and take its colour from the shop table.
- **Fine parts.** The reduction seals the mesh in cells of 1/192 of its longest side, so anything thinner than about two cells goes: on the 12.7 m longhouse that is the dragons' finer horns and teeth. A small carving that carries a building's character is best meshed on its own and merged on.
- **Turning.** A far card holds one front view, so a long building seen from its end changes width and shows the wrong side when it swaps at 60 m. Proposed: four views per building, picked by the side she stands on.

## For the town planner

- **The handler's pen:** a procedural fence round the side or back of the barn, on ground the planner keeps clear for it.
- **Loose props:** signs on inns and shops, barrels, crates, the bear statue: separate props, placed after the buildings.
- **One draw a village:** a building's map is 512 px (00 "Village buildings"), laid out as 2 x 2 pages that each wrap on their own, so the props' texture array (`town-props.js`, 256 px a layer) takes it as four more layers and the village merges into one mesh on the material the props already use.

## Open

- Whether generated houses can be entered (00 Open conflicts, C80).
