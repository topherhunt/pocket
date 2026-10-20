# 2. The Island

**(proposal)** Name: **Thessaly Reach**. Sailors' name: "the Wrecking Isle".

## Shape

The island is the existing ~16 km world, rebiomed. A snow-capped central massif holds the Vault at its summit. Five surface biomes radiate from it as wedges, each running from the coast up to the snowline, so every biome has its own coastline, its own human village, and its own climb toward the center. The caverns lie beneath all of them.

The arrangement follows a rain shadow. Prevailing winds come off the sea on the **windward** side and drop their rain on the slopes, which gives the wet biomes; the **leeward** side lies in the mountains' shadow and is dry.

```
            windward (storms, reefs, wrecks)
       jungle ---- forest ---- swamp
         \           |           /
          \       SNOW +        /
           \      VAULT        /
         desert ----------- canyon
            leeward (dry, rain shadow)
     caverns: beneath everything, deepest under the massif
```

Neighbours make climatic sense: forest grades into swamp in the lowlands and into jungle toward the warm coast; jungle dries into desert; desert breaks up into canyon; canyon climbs into the forested highlands.

## Biomes

| Biome | Look | Hazards | Flora | Dominant elements |
|---|---|---|---|---|
| Forest | Towering conifers and oaks, ferns, mossy boulders; the engine's current world | Getting lost, night predators | Pine, oak, birch, ferns, mushrooms | Root, Sinew, Gale, Tide |
| Swamp | Drowned trees, black water, mist, hummocks | Sucking bogs, spore clouds that blur sight and sound | Mangrove, reeds, hanging moss, bog lilies | Root, Tide, Venom, Gloom |
| Jungle | Layered canopy, vines, waterfalls, temple-like ruins | Heat, storms, venomous ambush, falls | Giant ferns, palms, strangler figs, orchids | Root, Venom, Storm, Sinew |
| Desert | Dunes, salt flats, oases, wind-carved rock | Heat, thirst, mirages that falsify distance, sandstorms | Cacti, dry scrub, date palms at oases | Flame, Venom, Stone |
| Canyon | Red mesas, sheer walls, arches, slot canyons | Vertical traversal, rockfall, lightning on the rims | Junipers, scrub, cliff succulents | Stone, Gale, Flame, Storm |
| Snow | Glaciers, pine-ringed peaks, ice caves | Cold drain, blizzard whiteout, avalanche | Snow-laden pines, lichen, alpine flowers | Frost, Gale, Stone, Sinew |
| Caverns | Mazes, vast chambers, glowing fungus, underground lakes | Dark, mazes, sheer drops needing rope or picks | Glowcaps, pale roots, cave moss | Stone, Gloom, Tide, Venom |

The coast is a sandy margin, a few tens of metres wide, wherever any biome meets the sea. Coastal villages sit there.

## Progression

Danger rises along three axes, which the player can learn to read:

1. **Biome tier:** forest (starter) → swamp and canyon → jungle and desert → snow → caverns.
2. **Distance from roads and villages.** Roads are the safe threads; the wild between them is more dangerous.
3. **Depth.** Underground is a tier harder than the surface above it. The deepest caverns, under the massif, are the hardest place in the game.

The shipwreck lands on the windward forest coast.

## For the engine

The current terrain has its own biome classification (`design/02-world-and-hydrology.md`). The terrain workstream has to replace it with this wedge-and-massif map, and rain-shadow moisture is the natural driver.
