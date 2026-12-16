# Villages: what each one looks like, and why you remember it

The working doc for rebuilding every village's look. Rulings live in [00-requirements.md](../00-requirements.md) (Art: "Towns: the vivid thing first", "Buildings have character", "Shops are recognisable everywhere"; World: "Village buildings"); this file holds the ideas and where each stands. Nothing here is decided unless it cites a ruling. The villages now in the engine are described in [dwellings.md](dwellings.md) and `design/32-towns.md`.

## The method

One small step at a time, each waiting for Topher: ideas in text, then concept art, then he picks which houses become meshes, then placement.

| Village | Stage |
|---|---|
| Human, forest | concept art round 1 made (2026-12-16), awaiting Topher |
| Human, snow | concept art round 1 made (2026-12-16), awaiting Topher |
| Everything else | ideas in text |

Art: `tools/concept/villages.json`, output in `../art/villages/`.

## What makes a village vivid

- **One odd idea**, sayable in a sentence, that no other village has.
- **An outline of its own**: recognisable as a black silhouette, which is also all a far card shows.
- **One accent colour** no other village uses.
- **One landmark building**, plus 4-5 house designs turned and repeated to make the 8-20.
- **One world**: human villages differ by biome but are one culture. The shared thread is crooked hand-built houses, warm amber windows, the same shop signatures, and now and then a piece of salvaged shipwreck. The wreck pieces are seasoning: not every building is nautical.

## Shops

Every human town has an inn and a trading post; the alchemist, enchanter and creature handler are dealt per town, and every biome has each (`systems/economy.md` "In the towns"). There is no blacksmith.

Each shop takes its village's shape and materials, and adds the same signature in every biome. **(proposal)** Three layers, so it reads at any distance: something big on the roof (far), a window colour (night), the hanging sign (close). Sign props exist for all but the trading post's sack (`public/gen-props/sign-*.glb`). Ordinary houses carry no sign.

| Shop | On the roof or body | Window glow | Sign |
|---|---|---|---|
| Inn | the biggest building, with one great lantern at its highest point | amber, many windows | frothing tankard |
| Trading post | a wide serving hatch under a fat striped awning, goods piled beside it | amber | tied sack |
| Alchemist | a bulging copper still for a chimney, its neck bent over like a swan's | green | round flask |
| Enchanter | one huge cut crystal growing out of the roof's peak | violet | cut crystal |
| Creature handler | a pair of great carved animal ears on the roof, a barn-wide round door, a pen | amber | sketched creature |

Where a nonhuman people has the same trade, it keeps the roof object and the emblem and makes them its own way. The Rememberers have no light, so theirs read by shape and touch alone.

## The ideas

| Village | The odd idea | Outline | Accent | Landmark |
|---|---|---|---|---|
| Human, forest | Too-tall houses stacked crookedly, some under an upturned boat | tall and leaning | mustard | a large central inn, statelier than its neighbours and just as ramshackle |
| Human, snow | Nearly all roof, like a hat pulled over the ears | steep wedges | red doors | a beacon tower |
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

- **Forest inn:** unsure of a ship's stern as the upper floor. Round 1 puts it beside inns that are not nautical.
- **Desert and canyon:** he had pictured Santa Fe adobe, or Greek cliffside stacks of squarish clay houses, for both. He likes the two being very distinct, and adobe squares are the predictable choice, so neither picture binds. Both get artwork when their turn comes.
- **Windsworn:** teardrop houses clinging to ledges, joined by wooden plank walkways over thin air, would be "fantastic if we could pull it off". He needs convincing: the concept art decides.

## What an idea must survive

- **Triangles.** 2-4k for LOD0. Solid, chunky forms with detail in the texture. Woven sticks, protruding twigs, open lattice and nets all spend the budget on holes. Nets never hang off a generated building; as decoration flat against a wall they are fine, and a free-hanging net is a procedural sheet with a tiling masked texture. So a Windsworn nest has to be a smooth plastered or wrapped form with the weave painted on.
- **Placement and walking.** The planner has to find the ground and the player has to reach the door. Riskiest first: Windsworn (steep ledges plus walkways over a drop, all pathable), canyon (houses wedged between rocks), Mirefolk and human swamp (water's edge). A house that stands on ordinary ground is cheap; one that needs special ground has to earn it.
- **Night.** Windows painted one flat colour in the art, so the glow can be picked out of the texture later.
- **Turning.** A far card shows one side view, so a very lopsided house may seem to turn as you walk round it. To be checked on the first mesh.

## Open

- What texture size a building gets, and how a village's buildings share one material so they merge into one draw.
- C79: whether the generated houses also replace the procedural Leafkin houses.
