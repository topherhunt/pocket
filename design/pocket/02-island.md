# 2. The Island

**(proposal)** Name: **Thessaly Reach**. Sailors' name: "the Wrecking Isle".

## Shape

The landmass is terrain v3's generated island (`design/31-terrain-v3.md`): round and blobbish, **7-8 km from tip to tip** (the organic shape matters more than the exact size), with a jagged snow-capped massif at the centre and the Vault at its summit. Five surface biomes radiate from the massif as wedges, each with its own coastline, its own human villages, and its own climb toward the centre. Four run from the coast up to the snowline; the swamp is lowland, and above it the ground turns to forest. The caverns lie beneath all of them.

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

The coast is **half rock, half beach** (Topher, 2026-10-21): stretches of headlands, sea stacks, boulder shelves and jagged cliffs, between which the ground slopes down to calm sandy beaches. It isn't a biome; it takes the character of whichever biome meets the sea (black mud flats at the swamp, red cliffs at the canyon, ice-glazed rock at the snow side).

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

Rivers should behave like real island rivers: born in the massif's snowmelt and springs, finding their way downhill step by step and merging as they meet, never running side by side, plus short steep streams off the coastal hills. They meander at more than one scale, cut gorges in the jungle and canyon, wind across the swamp's flats, and dry to washes in the desert that only run after rain.

## Progression

Danger rises along three axes, which the player can learn to read:

1. **Biome tier:** forest (starter) → swamp and canyon → jungle and desert → snow → caverns.
2. **Distance from the coast, roads and villages.** The coast and the roads are the safe threads; the wild between them is more dangerous.
3. **Depth.** Underground is a tier harder than the surface above it. The deepest caverns, under the massif, are the hardest place in the game.

Every tier is found in every biome, so any creature can be found and tamed: hatchlings live even in the hardest places. Where danger is higher, the hatchlings there are higher-level, and they're mixed in with higher-tier creatures (Topher, 2026-10-21).

The shipwreck lands on the windward forest coast.

## For the engine

The terrain workstream owns these, against v3 as built (§31):

- **Biomes follow the climate** (built, §31 step C). The six surface classes come from a rain shadow cast by the massif and a warmth that swings with the bearing from it, laid out as the diagram above, and their shares are whatever the climate gives: snow 6-19% of the land and each wedge 10-32% across seeds. Every reader asks `BiomeQuery` (`src/v3/query.js`) for the biome and its soft border weights, and `CoastDistance` (`src/v3/coast.js`) for metres from the sea. Caverns are not a surface class.
- **Landforms per biome** (built, §31 step C2). Swamp flattened toward low broad plateaus cut by braided channels; canyon relief amplified and broken by one cliff band 2-14 m high per 220 m region, and any hillside too steep to walk broken into ledges (one near-vertical riser per 50-120 m of rise between walkable treads, so walls stand alone or merge and never stack), so little canyon ground sits between walkable and wall; jungle tower hills cut by gorges; snow low aretes and cirques. Swamp and jungle are applied at half strength. Forest and desert keep the raw field; the 80 m coast strip is the rocky coast's. The swamp also gets read-time relief (hummocks, rivulets, still pools under one dark water sheet, `design/pocket/workstreams/terrain.md` item 9).
- **Rock and beach** (built, §31 step C4). About half the shore (54% on seed 20260824) is rock: the sea cuts it back 22-34 m by biome, wavered into headlands and bays, leaving jagged cliffs as tall as the biome's slope, a wave-cut shelf with boulders at their foot, sand ramps in a few concave coves, and about 25 sea stacks (`stats.shore.stacks`). The rest is beach: sand built out over the sea floor to 1.5 m, backed by a bank easing up to the ground. The swamp is not cut: its shore is left low. Red cliffs, ice glaze and black mud are the client's paint. `CoastDistance` reads the cut coast.
- **Scale** (built). The island is 6.5-6.9 km tip to tip and about 24 km² of land, inside the unchanged 8192 m `WORLD_SIZE` box with 560-690 m of sea to its edge (`coastRadius` 3000 m in `src/v3/island.js`). Growing the box to 10-12 km was measured and not taken.
- **Rivers** (built, §31 step D). The drain routes water cell by cell downhill, the jitter's closed dips filled like settled sediment, never cut, so no trench runs below a lake, the deepest kept as lakes filling and spilling, and a channel that comes within reach of a bigger one joins it rather than running beside it; the drawn line meanders at two scales without climbing. Desert channels are dry flat-bottomed washes that carry no drawn water, and a river coming down into the desert ends on one. Seed 20260824: 98 rivers, 43.5 km.
- **Baked, not generated on the headset** (built, §31 step E). `npm run bake:v3` writes the island to `public/world-v3/<seed>/`: the 8 m base, the class grid, the coast mask and 1024 fine 2 m tiles, 16-bit heights, 38.7 MB. Deploy runs it, and the client boots from it in about 4 s and streams the tiles as it moves. Boot-time generation (50-60 s at 4097²) and its IndexedDB cache are the dev path. A bake is only rebuilt when VERSION changes.
- **Caverns under every biome** (built, §31 Caverns). `CavernQuery` (`src/v3/caverns.js`) gives the cave system under any point its depth (steepest under the massif, shallow at the coast), a tier one past the surface's, and three looks per biome above it, mixed at borders. It reaches §39's caves through `planCave`'s `ground`; the island boot sets it per system. There is no ice-cave look yet.
