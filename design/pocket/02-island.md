# 2. The Island

**(proposal)** Name: **Thessaly Reach**. Sailors' name: "the Wrecking Isle".

## Shape

The landmass is terrain v3's generated island (`design/31-terrain-v3.md`): round and blobbish, **7-8 km from tip to tip** (the organic shape matters more than the exact size), with a jagged snow-capped massif at the centre and the Vault at its summit. Five surface biomes radiate from the massif as wedges, each running from the coast up to the snowline, so every biome has its own coastline, its own human villages, and its own climb toward the centre. The caverns lie beneath all of them.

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

## The coast

The coast is **rocky and jagged**: headlands, sea stacks, boulder shelves and broken cliffs, with a bit of sand in the coves and nothing like a continuous beach. It isn't a biome; it takes the character of whichever biome meets the sea (black mud flats at the swamp, red cliffs at the canyon, ice-glazed rock at the snow side).

**Human villages sit within 1 km of the coast.** Further inland is the other peoples' territory, and a village beyond that line is rare enough to be a story in itself.

**Shipwrecks litter the coasts.** The island has wrecked ships for centuries (§4), so every stretch of shore has hulls in some state of ruin, from fresh timber to ribs in the sand. Poking around them turns up basic valuables and starting supplies (rope, lantern oil, food, coin, the odd empty Pocket), and they restock slowly, so a player who gets into trouble inland can fall back to the coast and re-equip. Rarely, a wreck holds something precious: a sealed Pocket, an egg, a Builder relic someone was smuggling.

## Biomes

| Biome | Look | Landforms | Hazards | Flora | Dominant elements |
|---|---|---|---|---|---|
| Forest | Towering conifers and oaks, ferns, mossy boulders; the engine's current world | Rolling hills, ridges, glacial valleys climbing to the massif | Getting lost, night predators | Pine, oak, birch, ferns, mushrooms | Flora, Sinew, Wind, Water |
| Swamp | Drowned trees, black water, mist, hummocks | **Flat, low-lying and broad**: wide plateaus a few metres above the water, braided channels, many shallow pools | Sucking bogs, spore clouds that blur sight and sound | Mangrove, reeds, hanging moss, bog lilies | Flora, Water, Venom, Gloom |
| Jungle | Layered canopy, vines, waterfalls, temple-like ruins | Steep-sided hills, gorges, plunge pools | Heat, venomous ambush, falls | Giant ferns, palms, strangler figs, orchids | Flora, Venom, Water, Sinew |
| Desert | Dunes, salt flats, oases, wind-carved rock | Dune fields, dry lakebeds, lone wind-cut outcrops | Heat, thirst, mirages that falsify distance, sandstorms | Cacti, dry scrub, date palms at oases | Fire, Venom, Stone |
| Canyon | Red mesas, sheer walls, arches, slot canyons | **Vertical and jutting**: mesas, buttes, pinnacles, slot canyons between sheer faces | Vertical traversal, rockfall, lightning on the rims | Junipers, scrub, cliff succulents | Stone, Wind, Fire |
| Snow | Glaciers, pine-ringed peaks, ice caves | Jagged peaks, cirques, glaciers, cornices | Cold drain, blizzard whiteout, avalanche | Snow-laden pines, lichen, alpine flowers | Frost, Wind, Stone, Sinew |
| Caverns | Mazes, vast chambers, glowing fungus, underground lakes | Tunnels, vaults, shafts, flooded galleries | Dark, mazes, sheer drops needing rope or picks | Glowcaps, pale roots, cave moss | Stone, Gloom, Water, Venom |

**Each biome's ground has its own shape**, not just its own colour and plants. Swamp and canyon are the two extremes and the ones that most need to read at a glance.

## Rivers

Rivers should behave like real island rivers: born in the massif's snowmelt and springs, gathering into **a few long trunk rivers** that run all the way to the sea, plus short steep streams off the coastal hills. They cut gorges in the jungle and canyon, meander across the swamp's flats into a marshy delta, and dry to washes in the desert that only run after rain.

## Progression

Danger rises along three axes, which the player can learn to read:

1. **Biome tier:** forest (starter) → swamp and canyon → jungle and desert → snow → caverns.
2. **Distance from the coast, roads and villages.** The coast and the roads are the safe threads; the wild between them is more dangerous.
3. **Depth.** Underground is a tier harder than the surface above it. The deepest caverns, under the massif, are the hardest place in the game.

The shipwreck lands on the windward forest coast.

## For the engine

The terrain workstream owns these, against v3 as built (§31):

- **Biomes follow the climate.** v3 already marches a westerly across the island, but its classes are thresholds at the land's own quantiles, so each takes exactly a seventh of the land and the rain shadow only decides *where* each falls, never *how much*. Pocket wants the shares to follow the climate. v3's seven classes also include plains and no caverns; Pocket's surface set is forest, swamp, jungle, desert, canyon and snow.
- **Landforms per biome** (the table above). The scarp operator and the cliffs pass are the starting tools for the canyon; the swamp needs the opposite, a flattening toward low broad plateaus.
- **Scale.** v3 as built is about 5 km across: `coastRadius` 2500 m in `src/v3/island.js`, inside the 8192 m `WORLD_SIZE` box (`src/v2/config.js`). Pocket's 7-8 km wants a mean radius of about 3.5-3.75 km, which doesn't fit that box with sea around it, so the box grows too (to roughly 10-12 km), and with it the texel count, the generate time and the bake's tile count.
- **Rivers.** v3's 110 rivers have a longest of 1.0 km on an island 5 km across, so nothing runs from the massif to the sea. The network needs trunks.
- **Baked, not generated on the headset.** Terrain, biomes and rivers are generated at development time and baked before or during deploy (v3's step E), and the headset streams LOD heightmap tiles as swappable assets. v3's 26 s boot-time generation and its IndexedDB cache are a development tool, not the shipped path.
