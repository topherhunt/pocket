# Pocket -- World Bible

The canon every Pocket workstream builds on. Workstreams read it and cite it (`bible §N`); they do not edit it. Changes go through Topher.

Status: **DRAFT v0** -- proposals awaiting Topher's review. Anything marked **(proposal)** is Claude's suggestion, not yet decided.

| § | File | Decides |
|---|---|---|
| 1 | [01-tone.md](01-tone.md) | Tone, aesthetic, what Pocket is and is not |
| 2 | [02-island.md](02-island.md) | Geography, the seven biomes, progression, coasts |
| 3 | [03-elements.md](03-elements.md) | The element system and its matchup chart |
| 4 | [04-history.md](04-history.md) | The Fold, the Builders, the Vault, the Corruption, how humans arrived |
| 5 | [05-peoples.md](05-peoples.md) | The six peoples, their stance on the Pocket, languages, trust |
| 6 | [06-creatures.md](06-creatures.md) | Roster rules: 150 forms, evolution, tiers, eggs, design principles |
| 7 | [07-journey.md](07-journey.md) | The shipwreck opening, the three goals, the spine of the story |
| 8 | [08-rooms.md](08-rooms.md) | (architecture superseded by §9) The world as a graph of bounded rooms: the macro map, the graph and its locks, a room's path graph and bands, the tuning device, netplay |
| 9 | [09-terrain-v5.md](09-terrain-v5.md) | (vision) A 2 km island sculpted as a 3D SDF from the walk graph: overhangs, arches, land bridges, sheer edges, baked LOD tiles |
| -- | [maybe-ideas.md](maybe-ideas.md) | Ideas queued for the bible, and parked ones; not canon |
| -- | [systems/trainers.md](systems/trainers.md) | The travelling trainers: roster, temperaments, fights, tips, trades |
| -- | [systems/tips.md](systems/tips.md) | Every mechanic a player needs, as things NPCs say unasked or when asked; fact versus hearsay |
| -- | [systems/town-names.md](systems/town-names.md) | Procedural per-biome town names, exit signposts, townsfolk directions to labyrinths and hermits |
| -- | [systems/debug-scenarios.md](systems/debug-scenarios.md) | The debug panel's scenario buttons: bookmarked game moments, save safety, how to add one |
| -- | [workstreams/](workstreams/README.md) | One brief per workstream, and the concept art in [art/](art/) |

## Decided (Topher, 2026-10-20)

- Tone: Horizon Zero Dawn. Majestic, deadly, breathtaking; epic like Skyrim without its gore; not Pokemon-cute.
- Biomes: forest, swamp, jungle, desert, canyon, snow, caverns. The coast is not a biome: it's rocky and jagged, with a little sand in places, and littered with shipwrecks you can salvage.
- The landmass is terrain v3's island, grown to 7-8 km across: round and blobbish, the organic shape mattering more than the exact size. Biomes follow the windward/leeward rain shadow, each biome's ground has its own shape (low broad swamp plateaus, canyon mesas, buttes and pinnacles), and rivers need to be realistic. Terrain is generated at development time and shipped as baked LOD heightmap tiles.
- Nine elements: Fire, Water, Flora, Stone, Wind, Frost, Venom, Gloom, Sinew. No Storm. Each people honours or hates particular elements, so the creatures you walk out affect trust.
- The whole game is built out together, not slice-first. A broad creature roster comes early, to test whether the taxonomy hangs together.
- 150 creatures counts every evolved form (about 90 families, mostly standalone or a single evolution). Every creature has its own visual identity: an evolution looks dramatically different: round and cute growing into jagged and deadly, with new protrusions and colouring. Most are mythical, impossible combinations; only a few are near-earthly. Plenty of insects; water creatures lean rock-like.
- Enchanters make every Pocket. Slots cap how many creatures you can tame, and a Pocket starts with one. Enchanters also add slots, each dearer than the last, and tune the Pocket to the six you can bring out; retuning needs a town's enchanter.
- From Aurora, only the strider carries over: a fierce predator, very hard to tame; a steed is an achievement. No dragon for now.
- Humans tame creatures and Pockets are common among them. Outside towns, travelers fight travelers and loot the loser.
- Humans live in coastal villages, almost always within 1 km of the sea; the nonhuman peoples live inland. Leafkin (forest), avians (canyon), saurians (swamp), a yeti-like people (snow), and a reclusive, hard-to-find cavern civilization that outsiders call the Unlit: Lovecraftian, bodies of pure black, tentacle arms, only their glowing eyes visible.
- Each people has its own stance on the Pocket, with real consequences for its trust and cooperation, its own typical kind of settlement, several names for itself used by context, and its own names for the others.
- Trust is partly numeric, but only witnessed acts count, and news takes time to travel.
- The Corruption's cause is told incompatibly; each people holds one true piece. After you enter the Vault, its keystone is broken, and only the cavern people can mend it.
- Each nonhuman people has its own language, learned through phrasebooks in three tiers (Basic, Advanced, Fluent) and through use.
- Eggs: every family lays them; taking one provokes the parents' kind unpredictably. An egg can't hatch in a Pocket: you leave it with a caretaker, trading what you can pay against how far you trust them, and a swap may go unnoticed.
- The opening is the shipwreck, with another survivor who gives you a dead shipmate's Pocket and sets out inland whether or not you follow.
- No swords or shields in Pocket (Topher, 2026-10-27). The sword and shield renders in `art/aurora-items-mesh/` are for Aurora.
- NPCs look realistic, in the Horizon Zero Dawn style. Each people and gender is one instanced mesh; individuals differ by per-instance tints and skin variants. Humans, Bonewardens and Rememberers share the human skeleton; Windsworn may need their own legs. Every animation is authored for the game, never retargeted from a library.

## Open questions for Topher

1. **Desert and jungle peoples.** Five nonhuman peoples for six surface biomes. Proposal in §5: saurians range across swamp and jungle; the desert belongs to human caravan towns at the oases, the one inland human culture.
2. **The island's name.** "Thessaly Reach" is a placeholder.
3. **Rememberers or Remembers?** You wrote both. The draft uses "Rememberers".
