# Requirements ledger

Every explicit request or ruling from Topher, in one place, by subject. Each is dated and points to the doc that works out its detail. Builds and gates answer to this file; where any other doc disagrees with it, this file wins until Topher says otherwise.

**How it is kept**

- A new request from Topher is written here the same session, in Topher's terms, under its subject. Rewrite the line it changes; don't append a second one.
- If a request conflicts with a ruling already here or with any bible doc, **do not change either**. Add it to Open conflicts below and ask Topher in chat, unmissably. It moves into the rulings only once Topher decides.
- A later explicit ruling that Topher states as a change ("we need to alter that rule") replaces the earlier one: rewrite it, and mark the doc it overturns.
- Detailed, gated criteria live in their own docs and are cited here, not copied (terrain room criteria R1-R18: `09-terrain-v5.md` "One sheet").

## Open conflicts (awaiting Topher)

| # | Request | Conflicts with | Question |
|---|---|---|---|
C1-C17 settled by Topher, 2026-11-03.

## World and rooms

- **One continuous sculpted island of bounded rooms** joined by exits (2026-10-27; `09-terrain-v5.md`), about 2-3 km across, replacing the 7-8 km heightmap island (2026-10-20).
- **The terrain musts** (2026-10-27; §9 Musts): the world is a graph of pathways, not a plain; rooms are 80%+ walkable; every edge reads as a step, a droppable ledge or a death drop; the parasail comes only from the Vault.
- **One continuous world** (2026-10-27; §9 Shape): no room rendered alone, fades only into caves and buildings, netplay keyed by position. The box is 2048 m, summit 400-500 m (built: 2.7 km island, summit about 57 m measured, as a trial).
- **Room structure:** the locked criteria R1-R18 (2026-10-30, revised 10-31; `09-terrain-v5.md` "One sheet").
- **About 42 surface rooms, 7 per biome** (2026-11-03), caverns and the underworld planned separately later; 40-ish is the target, not 20-ish. The count is a tuning knob (Topher may try 20 or 90): every per-room quota and placement rule scales with it.
- **Built to survive re-rolls** (2026-11-03): rerolling the world map, changing the room count, or doubling the elevation must not break creature placement, the difficulty gradient, the progression ladder or reachability. Nothing keys on a room id, a fixed size or a fixed height.
- **The island reads as a mountain range from afar** (2026-11-03, a goal under work): at macro scale like v3, a jumble of towering peaks, so you can look up and see snow towering in the distance; rooms should honour their region's elevation. The room-scale feel stays first.
- **Points of interest come in three sizes** (2026-11-03; `systems/room-content.md`), 2-3 medium-plus-major per room in all:
  - **Major**, at most 1 per room: a town, a people's settlement, or the Vault.
  - **Medium**, 1-3 per room: hermit hut, homestead farm, cave entrance, labyrinth, corruption zone, injured-trainer side quest, portal, and later forts and castles.
  - **Minor**, several per room (4-5 or more, no cap), tucked into corners: loot (chests and pick-ups that respawn), creature nests.
  - Besides these, a room has creature gates, ladders, ropes and water (rivers, waterfalls).
- **No room lacks a point of interest; a room with a settlement has at least one more** (2026-11-03).
- **Points of interest in one room are separated by at least one blank node** of the room's path graph (2026-11-03), with occasional exceptions. Replaces §8's "each landmark at least two hops from the next" (rooms apart).
- **Two hermits per biome** (2026-11-03): every surface biome, snow included, has two hermit huts in two different rooms, neither room coastal. Exception: the swamp, and the desert when it runs short of inland rooms, may place hermits in coastal rooms (Topher, C14).
- **Placement rules** (2026-11-03): hermit huts always inland, never coastal (the opening's abandoned hut by the wreck is the one exception, for now), never in a town's room; labyrinths never in a town's room; homestead farms (a house with a field or two) often in a human town's room, sometimes alone in the wilds; forts and castles inland, never in a human town's room.
- **Every people has 2-3 settlements** (2026-11-03, C17; overturns "one settlement per people" in `08-rooms.md`), in different, non-neighbouring rooms of its biome. The count varies by seed; only 2 when space is tight.
- **The Vault is a major point of interest, never in a room with a settlement, and reaching it is a trek** (2026-11-03): it sits far from the start in rooms, at the end of a long climb.
- **Portals** (2026-11-03): medium points of interest, 3 per biome, never two in one room, usually in a room with a human town or a people's settlement. Built like the Vault and all Old Ones architecture: angular dark-gray stone, with glowing runes on parts of it or glowing cracks; not metal (C16). Until the Vault, each is an inert diamond-shaped doorway humming gently. The Vault gives a device or ability that unlocks them; after that, any portal you approach opens into the **portal realm**, a separate small room, a microcosm of the whole island, whose paths lead from one doorway to another. No earlier portal notes exist in `design/` or `_notes/`.
- **Towns are tucked into the room's graph** (2026-11-03): houses against cliffs beside paths, several together, using the room's glades and paths as they are. No 90 m clearing. A town need not sit in the middle of its room; some are tucked near its border, nestled into a corner (retracts the earlier middle rule).
- **Walked ground and paths never dip below sea level**, ravines and slots included (2026-11-03, rooms 86 and 5).
- **Deserts are by and large very flat** (2026-11-03, room 86): some hilliness, never a regular pattern of every glade a mound with dipping paths between.
- **At least 5 cave mouths per biome**, fewer allowed in the swamp (2026-10-21; `workstreams/world-map.md`).
- **Distances are planned in rooms, not metres** (2026-11-03): the planner guarantees routes, e.g. a clean path from the start to the first town.
- **Roads** (2026-11-03): a road network like v3's, with signposts where roads meet. Towns have memorable, biome-specific names (`systems/town-names.md`).

## Movement and water

- **Drops** (2026-11-03, settling §9 Musts 6 on R9): 4 m or more kills; no cliff stands 3-4 m (the ground is sculpted to 2-3 m or 4-5 m); up to 2.5 m does no damage, 2.5-3 m does minor damage. The parasail (from the Vault) survives 4 m+.
- **No swimming at first** (2026-11-03): you can't enter the water. Swimming comes from a tamed water creature that is out with you, about 50-75% of the way to the Vault, and only in the swamp: the progression ladder forces it there, through a swamp questline you can't finish without it. Overturns §7 goal 1's "early to mid game" (breathing underwater: not yet re-ruled).
- **Until then you're blocked** from stepping off a ledge that would kill you or drop you into water deeper than 1 m.
- **Water cushions a fall** (2026-11-03): the water's depth is taken off the fall's height (5 m into 2 m of water counts as 3 m).
- **Wading** (2026-11-03): you can walk into any water under 1 m deep, anywhere; deeper needs swimming.
- **Swamp water** (2026-11-03): channels carved a couple of metres deep criss-cross the swamp, with pools; much of the land is under a few centimetres of water, the ground bumping above it and dipping below, so you can't see ahead whether a deep channel bars the way. Channels and pools are where water creatures live.
- **Water and mangroves all around you in the swamp** (2026-11-03): as the forest always has trees round you, wherever you stand in the swamp there are mangroves and water in view. The ground is pocked with divots sinking into shallow water (under 1 m), and water creatures, hatchlings included, float and swim in them.

## Coast

- **Coast kinds** (2026-11-03), replacing "a little sand in places" (2026-10-20) and "half rock, half beach" (2026-10-21, §2):
  - **Beach:** gradual sandy slope into the water.
  - **Low rocky ledge:** a small rocky cliff straight down into the water.
  - **High bank:** a hill whose slope doesn't reach the water, ending in a 5-10 m ledge down into it (blocked until swimming, cushioned by the water's depth after).
- **Docks** (2026-11-03): about one per room on average, though many rooms have none. Short, protruding out over the water from a beach or a low ledge, near a path, so you can walk out for a different view. A simple hand-made dock mesh for now, procedural later.
- **Shipwrecks** (2026-11-03): 0-1 per room, on a beach, salvageable and restocking slowly (§2).

## Opening

- **Start on a sandy beach in a coastal forest room** (2026-11-03), with the shipwreck on it.
- **The first town is one room away**, over a clean, routable path (2026-11-03). No distance in metres applies.
- **The survivor** (2026-11-03; `quests/opening.md`): he sits on a log near the wreck and calls you over. Talking to him gives you the Pocket with your first creature in it; he urges you to let it out and check on it, and tells you it lost its trainer in the wreck, so it's in shock and needs gentle handling. Then optional questions about training and more. It is a welcome and tutorial that feels natural to the shipwreck, never heavy-handed, never forcing you through. He has hurt his leg and stays in the hut for a while; he does not set out inland.
- **The abandoned hermit hut stands 10-30 m from the shore with trees nestled round it** (2026-11-03): sleep there to heal. Read the generated terrain for its site, but freely plant a few extra trees round it to make it fit, as long as nothing blocks a path.
- **The start room has at least one corruption zone**, so you learn early to avoid the black glowing ground (2026-11-03).
- **Inland from the cove, the forest is a dense, foreboding wall** with no clearing (2026-10-21).

## Creatures and difficulty

- **Every room outside a town's safe area holds wild creatures**, affined to its biome (2026-11-03).
- **Level and tier follow the difficulty gradient** (2026-11-03). Each biome has some very hard regions where formidable and rare apex creatures live; every apex species spawns somewhere on the map, and the gradient is tuned for it while leaving the easier routes the progression planner needs.
- **The pathability planner accounts for the level your fighters need** before a region is reachable (2026-11-03).
- **Gating, all of it** (2026-11-03):
  - **Every doorway between biomes** has a guardian a bit tougher than the creatures on its paths; beating it should feel like an achievement.
  - A big jump in difficulty gets a powerful guardian you can see from a distance (e.g. a level-30 mid-tier creature).
  - Creatures block and patrol paths and glades inside a room; to get through, you fight.
  - Hard creatures guard their nests; creatures also guard cave entrances and treasure chests.
  - A border passage between biomes is also tougher ground (`systems/danger.md` Gates).
- **Wild trainers** (2026-11-03): the wilds are full of travelling trainers, some who challenge you on sight, some who want to talk, some who need help fighting off a wild creature (`systems/trainers.md`).
- **Danger tuning** (2026-10-21; `systems/danger.md`): hatchlings reach level 60; a quarter of hatchlings draw evenly from level 1 up; a band is not a cap; XP by worth.

## Corruption

- **Up to about 30% of rooms are wholly corrupted from the start** (2026-11-03): 30% is a ceiling the planner approaches where the graph allows, after keeping the clean rooms connected to the wreck and leaving room for hermits, places and hard rooms (Topher, C15). You can't go in at first without dying quickly. Their borders blend into corruption as you go in, and the guardian on the way in is corrupted too, a hard fight.
- **Corruption zones are medium points of interest** (2026-11-03): rooms often have one or two, each covering 1-3 glades, corrupting the creatures in it, with one guardian guarding its corruption seed. The room plan sets the count; this overturns §7 goal 2's "3-6 per biome" and `workstreams/corruption.md`'s "about five a biome, 15% of its land".
- **Zone spread** (2026-10-23; `workstreams/corruption.md`): the goo bleeds a little past biome borders (suppressed, not stopped); the deepest cave systems are the fiercest ground.

## Flora and scatter

- **Real foliage comes from the existing generators** (2026-11-03): the v3/v4-era trees, boulders, cacti, mangroves, oaks and the rest dress the v5 world. The v5 lab's placeholder trees and meshes are stand-ins only.
- **Trees are trees or bushes, never between**; palms only within 10 m of the coast (2026-10-27; §9 Biomes).
- **At most about 1,000 foliage cards on screen** in any view (2026-10-22), plus the per-biome density asks of 10-22 and 10-23 (`flora/scatter.md`).

## Art

- **Stylized and somewhat cartoonish, not realistic** (2026-11-03): the Horizon Zero Dawn look needs texture and polygon budgets the Quest 2 doesn't have. The tone stays serious: §1's "not Pokemon" guards against cutesy and anime, not against stylization. Humanoids and the sentient peoples look much better stylized. Not "low poly" either: some creatures came out too overtly low-poly; keep that phrase out of prompts.
- Each people and gender is one instanced mesh; individuals differ by per-instance tints and skin variants. Every people is on the human plan, with bird legs, tails and tentacles as extra bones (`workstreams/peoples.md`).
- Every animation is authored for the game, never retargeted from a library.

## Building the game

- **One playable game, end to end, on v5** (2026-11-03): this session's coordinator is accountable for stitching the v5 world, content and the existing systems into a game that plays well from the shipwreck onward. There has never been a playable game, so breaking the current client is no concern; choose the cleanest, most correct, most resilient and maintainable build, not the least disruptive one.
- **A playthrough simulation proves the game** (2026-11-03): an AI player walks every room, explores every part of the game and completes it end to end, confirming the systems link up. Alongside it, a test suite captures the brittle spots and failure modes and encodes the feature expectations, so future changes can't break things unnoticed.
- **A playthrough viewer** (2026-11-03): playthroughs will run often, so each one writes a running log Topher can tail, and a static HTML page, refreshed about once a minute while the run goes, that shows it top-down and simply: the player where she is and where she has been lately, creatures as flat top-down cards (a Dwarf Fortress or RimWorld map, no 3D), and a timeline below to scrub back through what she explored, which creatures she met, how each fight went and which moves she used. Its job is to sanity-check that the run looks like fun play.
- **Netplay is a must-have right after the game works** (2026-11-03): left out of the first playable, but the architecture plans for it from the start. Two players (Topher and his sister) share one world and see the same creatures in the same places doing the same things; when one fights, the other can watch and lend support. Joining fights was decided 2026-10-20 (`systems/netplay.md`).
- **Co-op helps, but never strands a solo player** (2026-11-03): travelling and fighting together should be a real incentive, somewhat easier, but not 2x or 4x easier. Outpacing your solo strength together is acceptable; what must never happen is a player logging in alone somewhere (e.g. a high mountain town reached with a partner) and being unable to leave because every way out is above their level. Mechanism still open.
- **No A-Frame, watched** (2026-11-03): the client is plain three.js and WebXR. On Aurora, rendering and head tracking were hard until A-Frame made them easy, so keep checking whether dropping it costs us.
- **Budget** (2026-11-03): Ultracode (multi-agent workflows) is authorized for this, plus up to $10 of discretionary API spend on new assets (images, meshes, ElevenLabs sound effects and voice-overs).

## Standing rulings (2026-10-20 unless dated)

- Tone: Horizon Zero Dawn in feeling, not in look. Majestic, deadly, breathtaking; epic like Skyrim without its gore; not Pokemon-cute.
- Biomes: forest, swamp, jungle, desert, canyon, snow, caverns. The coast is not a biome. Biomes follow the windward/leeward rain shadow, each biome's ground has its own shape, and rivers need to be realistic. Terrain is generated at development time and shipped baked.
- Nine elements: Fire, Water, Flora, Stone, Wind, Frost, Venom, Gloom, Sinew. No Storm. Each people honours or hates particular elements, so the creatures you walk out affect trust.
- The whole game is built out together, not slice-first. A broad creature roster comes early, to test whether the taxonomy hangs together.
- 150 creatures counts every evolved form (about 90 families, mostly standalone or a single evolution). Every creature has its own visual identity: an evolution looks dramatically different, round and cute growing into jagged and deadly, with new protrusions and colouring. Most are mythical, impossible combinations; only a few are near-earthly. Plenty of insects; water creatures lean rock-like.
- Enchanters make every Pocket. Slots cap how many creatures you can tame, and a Pocket starts with one. Enchanters also add slots, each dearer than the last, and tune the Pocket to the six you can bring out; retuning needs a town's enchanter.
- From Aurora, only the strider carries over: a fierce predator, very hard to tame; a steed is an achievement. No dragon for now.
- Humans tame creatures and Pockets are common among them. Outside towns, travelers fight travelers and loot the loser.
- Humans live in coastal villages, almost always within 1 km of the sea; the nonhuman peoples live inland. Leafkin (forest), avians (canyon), saurians (swamp), a yeti-like people (snow), and a reclusive, hard-to-find cavern civilization that outsiders call the Unlit: Lovecraftian, bodies of pure black, tentacle arms, only their glowing eyes visible.
- Each people has its own stance on the Pocket, with real consequences for its trust and cooperation, its own typical kind of settlement, several names for itself used by context, and its own names for the others.
- Trust is partly numeric, but only witnessed acts count, and news takes time to travel.
- The Corruption's cause is told incompatibly; each people holds one true piece. After you enter the Vault, its keystone is broken, and only the cavern people can mend it.
- Each nonhuman people has its own language, learned through phrasebooks in three tiers (Basic, Advanced, Fluent) and through use.
- Eggs: every family lays them; taking one provokes the parents' kind unpredictably. An egg can't hatch in a Pocket: you leave it with a caretaker, trading what you can pay against how far you trust them, and a swap may go unnoticed.
- The Vault is at the top of the snow region (2026-11-03, confirming §2).
- No swords or shields in Pocket (2026-10-27). The sword and shield renders in `art/aurora-items-mesh/` are for Aurora.

## Wish list (later)

- **Forts and castles** (2026-11-03): medium points of interest, inland, never in a human town's room.
- More point-of-interest kinds to choose from: `maybe-ideas.md` "Room fillers".
