# Requirements ledger

Every explicit request or ruling from Topher, in one place, by subject. Each is dated and points to the doc that works out its detail. Builds and gates answer to this file; where any other doc disagrees with it, this file wins until Topher says otherwise.

**How it is kept**

- A new request from Topher is written here the same session, in Topher's terms, under its subject. Rewrite the line it changes; don't append a second one.
- If a request conflicts with a ruling already here or with any bible doc, **do not change either**. Add it to Open conflicts below and ask Topher in chat, unmissably. It moves into the rulings only once Topher decides.
- A later explicit ruling that Topher states as a change ("we need to alter that rule") replaces the earlier one: rewrite it, and mark the doc it overturns.
- Detailed, gated criteria live in their own docs and are cited here, not copied (terrain room criteria R1-R18: `09-terrain-v5.md` "One sheet").

## Open conflicts (awaiting Topher)

C1-C24 settled by Topher (C1-C19 2026-11-03, C20-C24 2026-11-04).

| # | Conflict | Sides | Awaiting |
|---|---|---|---|
| C25 | How often do you face more than one wild creature? | Topher 2026-11-04: facing two or more at once should be very rare, or only in co-op. `combat.md` "Packs join": same-family creatures within detection range join, up to three, and each family's `group` sizes make that common: 48% of the bot's 3,924 fights in its last run opened on two or more. | Topher: cut packs to rare (and to which level), or keep packs and only make them rarer in the early game |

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
- **The Vault is a major point of interest, never in a room with a settlement, and reaching it is a trek** (2026-11-03): it sits far from the start in rooms, at the end of a long climb. **Its door** (2026-11-04): real logic, not a stub. Two trapezoids or angled quadrangles that angle up to a center peak along the split, carrying black-tinted far cards of the 6 apex creatures; each card glows pulsating green once that tamed creature has touched it.
- **Portals** (2026-11-03): medium points of interest, 3 per biome, never two in one room, usually in a room with a human town or a people's settlement. Built like the Vault and all Old Ones architecture: angular dark-gray stone, with glowing runes on parts of it or glowing cracks; not metal (C16). Until the Vault, each is an inert diamond-shaped doorway humming gently. The Vault gives a device or ability that unlocks them; after that, any portal you approach opens into the **portal realm**, a separate small room, a microcosm of the whole island, whose paths lead from one doorway to another. No earlier portal notes exist in `design/` or `_notes/`.
- **Towns are tucked into the room's graph** (2026-11-03): houses against cliffs beside paths, several together, using the room's glades and paths as they are. No 90 m clearing. A town need not sit in the middle of its room; some are tucked near its border, nestled into a corner (retracts the earlier middle rule).
- **Walked ground and paths never dip below sea level**, ravines and slots included (2026-11-03, rooms 86 and 5).
- **Deserts are by and large very flat** (2026-11-03, room 86): some hilliness, never a regular pattern of every glade a mound with dipping paths between.
- **At least 5 cave mouths per biome**, fewer allowed in the swamp (2026-10-21; `workstreams/world-map.md`).
- **Distances are planned in rooms, not metres** (2026-11-03): the planner guarantees routes, e.g. a clean path from the start to the first town.
- **Roads** (2026-11-03): a road network like v3's, with signposts where roads meet. Towns have memorable, biome-specific names (`systems/town-names.md`).

## Movement and water

- **Drops** (2026-11-03, settling §9 Musts 6 on R9): 4 m or more kills; no cliff stands 3-4 m (the ground is sculpted to 2-3 m or 4-5 m); up to 2.5 m does no damage, 2.5-3 m does minor damage. The parasail (from the Vault) survives 4 m+.
- **No swimming at first** (2026-11-03): you can't enter the water. Swimming comes from a tamed water creature that is out with you, about 50-75% of the way to the Vault, and only in the swamp: the progression ladder forces it there, through a swamp questline you can't finish without it. **Swimming is forced** (2026-11-04): a natural part of the questline, not an option: you can't proceed past a point, or can't learn a key mechanic, or can't reach someone whose help you really need (their hut, say), unless you swim. The world has other gates and quests besides levelling up. Overturns §7 goal 1's "early to mid game" (breathing underwater: not yet re-ruled).
- **Until then you're blocked** from stepping off a ledge that would kill you or drop you into water deeper than 1 m.
- **Water cushions a fall** (2026-11-03): the water's depth is taken off the fall's height (5 m into 2 m of water counts as 3 m).
- **Swimming stands between you and Morrowmaw** (2026-11-04): to tame it you must learn to swim if you haven't, which also opens a new region and puts you face to face with a dangerous foe on unfamiliar ground.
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
- **The skin wardrobe** (2026-11-04): painted skins are the locked approach for human attire (`systems/npc-skins.md`). About 30 skins each for men and women, at most 256 px square per skin, divided across professions and environments: rags for the survivor, a hermit's outfit, common outfits, and per-biome common and profession outfits with a style of attire specific to that region (furs in the snow, and so on). Painted difference is enough and the outline need not change (2026-11-04, C23), but to the greatest extent a skin on the same mesh can, each region's appearance and style of attire is visibly distinct.
- **The survivor's look** (2026-11-04): he uses the human man NPC mesh, with a skin of a tattered, ragged shirt slung over one shoulder and the other shoulder bare.
- **The shipwreck model is the v3 one** (2026-11-04): place the existing wreck kit (hull halves, mast, cargo). Not loved, but better than nothing.
- **The abandoned hermit hut stands 10-30 m from the shore with trees nestled round it** (2026-11-03): sleep there to heal. Read the generated terrain for its site, but freely plant a few extra trees round it to make it fit, as long as nothing blocks a path.
- **The start room has at least one corruption zone**, so you learn early to avoid the black glowing ground (2026-11-03).
- **Inland from the cove, the forest is a dense, foreboding wall** with no clearing (2026-10-21).

## Creatures and difficulty

- **Every room outside a town's safe area holds wild creatures**, affined to its biome (2026-11-03).
- **Level and tier follow the difficulty gradient** (2026-11-03). Each biome has some very hard regions where formidable and rare apex creatures live; every apex species has a guaranteed lair and, on top of that, rolls as a rare wild creature in hard rooms (C24, 2026-11-04): the danger gradient alone spawns them in the most dangerous corners of a biome. Players, the bot included, learn those places and steer clear of them. The gradient is tuned for it while leaving the easier routes the progression planner needs.
- **The pathability planner accounts for the level your fighters need** before a region is reachable (2026-11-03).
- **Gating, all of it** (2026-11-03):
  - **Every doorway between biomes** has a guardian a bit tougher than the creatures on its paths; beating it should feel like an achievement.
  - A big jump in difficulty gets a powerful guardian you can see from a distance (e.g. a level-30 mid-tier creature).
  - Creatures block and patrol paths and glades inside a room; to get through, you fight.
  - Hard creatures guard their nests; creatures also guard cave entrances and treasure chests.
  - A border passage between biomes is also tougher ground (`systems/danger.md` Gates).
- **Quest gates on the road to the Vault** (2026-11-04, a first pass to tweak in playthrough): the graph's locks are physical seals; a hermit reachable only by swimming teaches the rite that wakes Morrowmaw; the Leafkin know where the Vault's buried road begins; the Windsworn guard the passes to the massif; the Mirefolk teach egg raising, which is how you get Greatcoil; the Bonewardens give consent for Hoarfather only after you bring three other peoples' true pieces.
- **Wild trainers** (2026-11-03): the wilds are full of travelling trainers, some who challenge you on sight, some who want to talk, some who need help fighting off a wild creature (`systems/trainers.md`).
- **Easy fights at a town's door** (2026-11-03; `systems/danger.md` Town doors): wild creatures right near a town entrance are about 20% lower level than the danger gradient mandates, so a player who feels stuck in a town has some easy fights at the door.
- **Fleeing a wild fight is always a gamble** (2026-11-03, C18; `systems/combat.md` Fleeing): each wild creature chases you with a 50% chance on average, inflected by its personality from 25% (timid) to 75% (aggressive). There are no sure escapes, wounded foes included. In a shared fight, a player who flees while a partner fights on is never chased: the foes turn on the players who remain (`systems/netplay.md` Leaving). The real-world cost of abandoning your partner is punishment enough; no special mechanics.
- **Danger tuning** (2026-10-21; `systems/danger.md`): hatchlings reach level 60; a quarter of hatchlings draw evenly from level 1 up; a band is not a cap; XP by worth.
- **Level cost** (2026-11-04): `levelQuad` 0.1, cheaper than the first curve, so the pacing benchmarks are reachable (`systems/danger.md`).
- **Pacing benchmarks** (2026-11-03, to be tested against balance; call out contradictions): by the first town you have usually tamed a second creature and both are level 3-5; your first creature takes at least 3 hours of play to reach level 30; beelining, the Vault takes 10-30 hours to reach and another 5-6 hours to tame the apex creatures that open it, and your strongest is then about level 50-60; level 100 takes much longer. After the Vault: the parasail, the portals, and the game turns to cleansing the corrupted zones.
- **XP depends on the foe relative to you** (2026-11-04): what a win pays is a function of the foe's level and power relative to your creature's, so punching down earns next to nothing; reaching level 30 by beating crowds of level 4-6 creatures must be basically impossible, or impractically slow. Each level also costs more than the one before, growing faster than linear in the level. Reason in relative differences, never in ever-exploding exponentials: damage numbers stay small and meaningful all game, not the 25k hits of late Final Fantasy.
- **A diverse roster wins** (2026-11-03): the mechanics strongly reward taming many kinds and sending out the right element for each foe; bulldozing with one overpowered creature is clearly slower. Slower levelling helps.
- **You can tame only a creature that is alone** (2026-11-04; `systems/combat.md`): with two or more wild creatures facing you, a tame can't be attempted, because the other one would attack you.
- **Farming one level up is quick** (2026-11-04): at L33 with a level-34 door ahead, fighting L30-32 creatures gets you there without much time or difficulty; XP falls off as the level difference grows. A door one level above you never stalls a player.
- **Water-ground creatures live in the water** (2026-11-04): they spawn in water, shallow puddles included where it fits, and if one sees you the fight starts even with you on solid ground.
- **Potions and brewing are part of the balance from now on** (2026-11-04): the potions shop and an alchemy stand, where you brew your own given the right ingredients, go in now, not after more sim data, and the overall balance is judged with them in play.
- **Tier beats level; a party of low tiers plateaus** (2026-11-04): it is not just a levels game. Hatchlings cannot stand up to high-tier enemies even at a significant level advantage, so a player who neither evolves nor finds higher-tier fighters hits a plateau and the game is more or less unwinnable. You need fighters of a higher tier, and must find them, even by taming a creature from a lower level and training it up, which is relatively fast fighting on a team of higher-levelled teammates. The bot knows this: it tames strategically for tier and favours and invests in higher-tier creatures, as well as higher-level ones. The measured plateau stands (2026-11-04): a hatchling needs about a 30-level advantage over a Formidable, "maybe even slightly excessive, but let's leave it as-is".
- **Effect moves work by relative level and power, never by tier** (2026-11-04): the effectiveness of any effect move is partly a function of relative level and partly of relative power. It is statistical: a stronger creature has a probability of shrugging off holds and effect moves from a weaker one, and shrugs them off more quickly. Tier counts only through the stats it gives: a hatchling at level 50 is severely worse against an apex at level 50 in attack, defense and effect moves alike, because its stats are humble, not because it is a hatchling. No rule may read tier directly.
- **Evolution conditions** (2026-11-04): the current level and condition rules are accepted; item and ritual evolutions are on the wish list.
- **No taming far above you** (2026-11-04): you should absolutely not be able to tame a level 56 creature with a party at level 33; trying should be a quick way to get yourself killed. A creature's respect comes from fighting nobly, which does less damage, and a level 56 creature should one-shot each level 33 creature (ignoring extreme tier imbalances) even when you fight ruthlessly. Focused gates cover how taming works: rounds, level differential, tries. Fighting noble against a creature 1-10 levels below you, it should not be hard to bring its HP down to a high-taming-chance level (say 5-15%) without accidentally killing it (2026-11-04, C21).
- **A good fight is one you outlevel** (2026-11-03): you take on a wild creature only when your strongest is a level or two above it; that is a solid win on average, maybe a bruising one that sends you limping back to town, and fleeing for your life is rare.
- **Disobedience stays within one order in two** (2026-11-03, C19): `systems/respect.md`'s formula (at most 40%, at Respect 0) stands. Clear, easy ways to win a creature's respect are open from the start of the game, so you can win your first creature over as you explore together, well before the first town. Feeding your creature raises its Respect by 1 every time, and talking to it by 1 once per in-game hour (overturns `respect.md`'s once-a-day +3 feed and +1 talk).

## Reputation

- **Fleeing a trainer fight severely damages your reputation** (2026-11-03). You can flee; it costs you honour. It is known everywhere at once, no witnesses needed. Every NPC respects and helps you less from then on.
- **A good, honourable reputation is strongly incentivized** (2026-11-03; `systems/trust.md` Treatment): the game pushes you to repair a damaged one quickly. With a bad reputation people don't take you seriously and won't help you, prices are higher, and trainers scorn you, treat you poorly and act more aggressively toward you in the wild. Several such mechanics exist, and NPCs in every town are happy to tell you about them (`systems/tips.md`).
- **Quest-givers shut you out** (2026-11-03): many quests begin with an NPC asking for your help, and with a bad reputation they won't cooperate, including the dialogue options that open key questlines. You must repair your reputation before they respect you enough to ask.
- **News is known immediately** (2026-11-03; `systems/trust.md` Reach): when you do something that counts as news, or news happens, it is known at once. No walking-speed travel: it is too opaque to show up well, and in practice indistinguishable from instant. Overturns "news takes time to travel" (2026-10-20, Standing rulings).

## Corruption

- **Up to about 30% of rooms are wholly corrupted from the start** (2026-11-03): 30% is a ceiling the planner approaches where the graph allows, after keeping the clean rooms connected to the wreck and leaving room for hermits, places and hard rooms (Topher, C15). You can't go in at first without dying quickly. Their borders blend into corruption as you go in, and the guardian on the way in is corrupted too, a hard fight.
- **Corruption zones are medium points of interest** (2026-11-03): rooms often have one or two, each covering 1-3 glades, corrupting the creatures in it, with one guardian guarding its corruption seed. The room plan sets the count; this overturns §7 goal 2's "3-6 per biome" and `workstreams/corruption.md`'s "about five a biome, 15% of its land".
- **Zone spread** (2026-10-23; `workstreams/corruption.md`): the goo bleeds a little past biome borders (suppressed, not stopped); the deepest cave systems are the fiercest ground.

## Flora and scatter

- **Real foliage comes from the existing generators** (2026-11-03): the v3/v4-era trees, boulders, cacti, mangroves, oaks and the rest dress the v5 world. The v5 lab's placeholder trees and meshes are stand-ins only.
- **One boulder mesh** (2026-11-04): the standard boulder from Aurora (`src/props/rock-bank.js`) is the only boulder. Variety comes from sizing, squashing, proportioning and tinting it for each environment, never from further boulder meshes.
- **Trees are trees or bushes, never between**; palms only within 10 m of the coast (2026-10-27; §9 Biomes).
- **At most about 1,000 foliage cards on screen** in any view (2026-10-22), plus the per-biome density asks of 10-22 and 10-23 (`flora/scatter.md`).
- **The game at `/` has the full look inherited from Aurora** (2026-11-04): procedural grass blades, scattered foliage of many types (ferns in the forest and so on), trees of various types and creatures roaming, all under arc-size rules for LOD and culling.
- **Forest is overhead canopy, varied glade by glade** (2026-11-04, C22): use the Aurora forest's canopy density as the guidepost. Trees read as overhead canopies, not head-height sight-blockers. Density varies by glade or region within each room: some denser and darker with towering trees, some sparser, some sunlit clearings or dotted with small scrub and boulders. Topher wants a visual look before calling it right; this reconciles the 2026-10-21 cove wall with the 2026-10-22 sparser-forest asks. Built in `scripts/bake/dress.mjs` (`GLADE`, `density`): a smooth per-room density field on 46 m glades thins trees, lifts the survivors up to 75% taller (clear trunks under a high crown), and turns the thinned sites into scrub or boulders (new `boulder` species in `foliage-art.js`); the cove within 150 m of spawn stays full density with a small lift. Not yet done: the Aurora density figure was never measured, and there is no baked shadow, so dense glades are not darker (see Shadowmap baking).
- **Two tiers only for creatures and foliage: LOD0, then a far card** (2026-11-04): each swaps to its card once small enough in pixels or arc size. Every creature type and foliage type has a far card in one big SharedCards pool, except grass blades, which have no far card and just pop in (2026-11-04, C20).

## Art

- **Stylized and somewhat cartoonish, not realistic** (2026-11-03): the Horizon Zero Dawn look needs texture and polygon budgets the Quest 2 doesn't have. The tone stays serious: §1's "not Pokemon" guards against cutesy and anime, not against stylization. Humanoids and the sentient peoples look much better stylized. Not "low poly" either: some creatures came out too overtly low-poly; keep that phrase out of prompts.
- Each people and gender is one instanced mesh; individuals differ by per-instance tints and skin variants. Every people is on the human plan, with bird legs, tails and tentacles as extra bones (`workstreams/peoples.md`).
- **NPC skins change painted style, not only colour** (2026-11-04): all male humans share one InstancedMesh, likewise female humans, with swappable painted textures for different attire and shirt styles at no extra draw calls. Topher's sketch: an AI image generator working through the wrapped mesh, projected back; any way that works, however flawed, beats nothing.
- **Ground textures per biome, from Aurora** (2026-11-04): ground wholly in one biome renders one tiling texture on the cheapest shader; only triangles that must blend (forest tilting up into cliff rock, one biome into another) take a slightly dearer shader branch that blends smoothly. The vast majority of terrain tiles use the cheapest path.
- Every animation is authored for the game, never retargeted from a library.

## Building the game

- **One playable game, end to end, on v5** (2026-11-03): this session's coordinator is accountable for stitching the v5 world, content and the existing systems into a game that plays well from the shipwreck onward. There has never been a playable game, so breaking the current client is no concern; choose the cleanest, most correct, most resilient and maintainable build, not the least disruptive one.
- **A playthrough simulation proves the game** (2026-11-03): an AI player walks every room, explores every part of the game and completes it end to end, confirming the systems link up. Alongside it, a test suite captures the brittle spots and failure modes and encodes the feature expectations, so future changes can't break things unnoticed.
- **The playthrough bot plays like a learning player** (2026-11-03): it starts knowing nothing of wild creatures' moves and elements, learns each kind when it meets and fights it, and uses that memory to choose fights. It picks fights it outlevels by a level or two and backs off to farm when it doesn't. It almost never flees: a flee means it misjudged an unfamiliar foe (e.g. an elemental counter at a gate), and it remembers that next time. Constant fleeing means the bot is miscalibrated. When it gets stuck, the fault can be the world's pathing or the bot's own route-finding.
- **A playthrough viewer** (2026-11-03): playthroughs will run often, so each one writes a running log Topher can tail, and a static HTML page, refreshed about once a minute while the run goes, that shows it top-down and simply: the player where she is and where she has been lately, creatures as flat top-down cards (a Dwarf Fortress or RimWorld map, no 3D), and a timeline below to scrub back through what she explored, which creatures she met, how each fight went and which moves she used. Its job is to sanity-check that the run looks like fun play.
- **`npm start` then `/` is the game** (2026-11-04): you are dropped at the game start next to the shipwreck, fading in from black, the questline waiting; you can also hold space to fly up and explore the whole island, with the same flying logic as v3 and Aurora.
- **Room overlay in the Debug panel** (2026-11-04): a button overlays each room's borders and its pathability graph (edges, glades, POIs and so on) on the built world, to fly around and judge how it comes together.
- **The island is prebaked** (2026-11-04): `npm start` bakes it, not a browser load, which matches how deploy works. Tile seams must line up.
- **Netplay is a must-have right after the game works** (2026-11-03): left out of the first playable, but the architecture plans for it from the start. Two players (Topher and his sister) share one world and see the same creatures in the same places doing the same things; when one fights, the other can watch and lend support. Joining fights was decided 2026-10-20 (`systems/netplay.md`).
- **Fighting together** (2026-11-03; `systems/netplay.md` Who fights whom). Co-op should be a real incentive, somewhat easier, not 2x or 4x easier:
  - **Joining a wild fight:** each time a player joins a friend's fight against wild creatures, with 50% probability another wild creature joins too. About half the time you help; the other half it gets more chaotic. Replaces the 2026-10-20 rule that the wild always topped up to one creature per player.
  - **Joining a trainer fight:** you may join a friend's fight against a trainer, and the trainer then always sends out a second creature from their Pocket, if they have one. Faster, but not easier in the short term: two near-level foes at once, and the trainer may carry healing potions.
  - **Guardians are no exception:** room gates and biome-door guardians can be co-opped like any wild creature, with the same 50% gamble.
  - **No level sync or scaling, ever.** The world is designed around difficulty gradients, so players learn early where the easy and hard regions are and where to tread carefully.
- **Stranding is the player's risk** (2026-11-03): getting ahead of your solo strength together is fine. A player who logs in alone somewhere too hard (e.g. a high mountain town reached with a partner) just has to be careful; the rules above give fair warning of what level you need. No recall item, and fleeing is never sure (Creatures and difficulty). The safety valve is the easy ground at town doors (Creatures and difficulty).
- **No A-Frame, watched** (2026-11-03): the client is plain three.js and WebXR. On Aurora, rendering and head tracking were hard until A-Frame made them easy, so keep checking whether dropping it costs us.
- **Budget** (2026-11-03): Ultracode (multi-agent workflows) is authorized for this, plus up to $10 of discretionary API spend on new assets (images, meshes, ElevenLabs sound effects and voice-overs).

## Standing rulings (2026-10-20 unless dated)

- Tone: Horizon Zero Dawn in feeling, not in look. Majestic, deadly, breathtaking; epic like Skyrim without its gore; not Pokemon-cute.
- Biomes: forest, swamp, jungle, desert, canyon, snow, caverns. The coast is not a biome. Biomes follow the windward/leeward rain shadow, each biome's ground has its own shape, and rivers need to be realistic. Terrain is generated at development time and shipped baked.
- Nine elements: Fire, Water, Flora, Stone, Wind, Frost, Venom, Gloom, Sinew. No Storm. Each people honours or hates particular elements, so the creatures you walk out affect trust.
- The whole game is built out together, not slice-first. A broad creature roster comes early, to test whether the taxonomy hangs together.
- 150 creatures counts every evolved form (about 90 families, mostly standalone or a single evolution). Every creature has its own visual identity: an evolution looks dramatically different, round and cute growing into jagged and deadly, with new protrusions and colouring. Most are mythical, impossible combinations; only a few are near-earthly. Plenty of insects; water creatures lean rock-like.
- Enchanters make every Pocket. Slots cap how many creatures you can tame, and a Pocket starts with two (2026-11-04, C21): you can tame a second creature before the first town, but not a third until you pay the enchanter. Enchanters also add slots, each dearer than the last, and tune the Pocket to the six you can bring out; retuning needs a town's enchanter.
- From Aurora, only the strider carries over: a fierce predator, very hard to tame; a steed is an achievement. No dragon for now.
- Humans tame creatures and Pockets are common among them. Outside towns, travelers fight travelers and loot the loser.
- Humans live in coastal villages, almost always within 1 km of the sea; the nonhuman peoples live inland. Leafkin (forest), avians (canyon), saurians (swamp), a yeti-like people (snow), and a reclusive, hard-to-find cavern civilization that outsiders call the Unlit: Lovecraftian, bodies of pure black, tentacle arms, only their glowing eyes visible.
- Each people has its own stance on the Pocket, with real consequences for its trust and cooperation, its own typical kind of settlement, several names for itself used by context, and its own names for the others.
- Trust is partly numeric, but only witnessed acts count. News is known at once (2026-11-03, Reputation).
- The Corruption's cause is told incompatibly; each people holds one true piece. After you enter the Vault, its keystone is broken, and only the cavern people can mend it.
- Each nonhuman people has its own language, learned through phrasebooks in three tiers (Basic, Advanced, Fluent) and through use.
- Eggs: every family lays them; taking one provokes the parents' kind unpredictably. An egg can't hatch in a Pocket: you leave it with a caretaker, trading what you can pay against how far you trust them, and a swap may go unnoticed.
- The Vault is at the top of the snow region (2026-11-03, confirming §2).
- No swords or shields in Pocket (2026-10-27). The sword and shield renders in `art/aurora-items-mesh/` are for Aurora.

## Wish list (later)

- **Forts and castles** (2026-11-03): medium points of interest, inland, never in a human town's room.
- **Item and ritual evolutions** (2026-11-04): really figure out which forms evolve by an item or a ritual, and how.
- **Shadowmap baking per room** (2026-11-04): bake shadow maps when generating each room, so densely canopied areas can be genuinely darker.
- More point-of-interest kinds to choose from: `maybe-ideas.md` "Room fillers".
- **A shared mid LOD by body shape** (2026-11-04): bucket the 150 creatures into a few basic shapes (quadrupeds, bipeds, snakoids, birds, spheres). Each creature keeps its own LOD0 and shares an LOD1 with its bucket, a draw-call-cheap tier between "own draw call up close" and "immobile distant card".
- **Co-op rewards that aren't raw power** (2026-11-03, for Topher to weigh): taming together (one player holds the creature while the other tames it); combo moves that exist only when two players' creatures share a fight; co-op-only encounters (rare creatures or nests that appear, or stand and fight, only with two players near); shared finds (a chest or cave either player finds is revealed to both).
