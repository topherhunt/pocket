# Roadmap

What is still to be done before Pocket is whole, and the checklist that proves the world is furnished. Rulings and the wish list stay in [00-requirements.md](00-requirements.md); this page points at them.

## Moves sorted by element and type

- [x] **A clear icon for each move type:** Strike, Afflict, Hinder and Ward, beside the nine element icons, in `public/symbols/` ([architecture/old-ones.md](architecture/old-ones.md) "The symbols"). The same 13 symbols are carved on the portal doors, so learning the UI teaches the doors ([architecture/old-ones.md](architecture/old-ones.md) "The seal").
- [ ] **Every place that shows a move shows both icons**, and any list of moves can be browsed by element and by type. The battle prototype's panel shows them (`src/battle/panel.js`); a creature's own page, the handler's teaching list and the portal's prompt do not, and nothing can be browsed yet.
- [x] **One function gives a move's type:** `typeOf` in `src/pocket/moves.js`.
- [x] **The doors ask for both** symbols in the game (`src/game/play/portals.js`), for the 18 portals of the 42-room island.

## People explain move types

In this order. The facts, lines, situations and branching talks to build from are in [systems/talk-material.md](systems/talk-material.md).

- [ ] **Port Aurora's new dialogue system** (`~/Sites/personal/aurora-game/design/51-dialogue.md`), once it has settled there: its engine, its UI and the sound of its overheard gossip. No dialogue tree is built before it. **What goes with the old engine:** the made-up versions of tips and lore (`tall` in `src/v2/talk/tips.js`, `lies` and `tales` in `lore.js`), since nobody lies to you in ordinary talk. Myths about what caused the Corruption stay, as beliefs. **The engine must know when you raise a people's forbidden topic:** the Windsworn react very strongly to a human who asks for their enchanter or creature handler, or brings either up at all ([systems/talk-material.md](systems/talk-material.md) "What you never ask the Windsworn").
- [ ] **Creature handlers can be asked** what each type is for, what a creature of yours is missing, and what the marks on the old doors mean.
- [ ] **People bring it up unasked** now and then, with experiences, opinions and questions, set off by what is true of you: a fight lost to the wrong element, no Ward in the party, a door seen and not opened.

## Eggs, then toys

- [ ] **Eggs and nests dialled in** (00-requirements.md "Wish list"). Think through **paying someone to take care of an egg**, which might replace the bought hearth brick. Today the alchemist alone keeps eggs, for 15-30 coin, and an egg hatches only with a keeper ([systems/eggs.md](systems/eggs.md)). Open: who else does it, what a dearer keeper buys you, and whether the egg cradle and egg glass are still worth selling.
- [ ] **Toys for your creatures**, after eggs: a new mechanic Topher will add. Toys then join what treasure chests hold.

## Danger you can see from afar

For combat: before you are near a wild creature or a trainer, nothing tells you whether they can beat you (00-requirements.md "A skull over what can beat you").

- [ ] **A small spinning skull** over every wild creature of a higher level than your highest creature, and every trainer whose highest creature is: amber from 1 to 9 levels above, full crimson from 10 ([systems/progression.md](systems/progression.md) "A lone creature above you" has the odds). It shows from 10 m outside the creature's notice radius: `senseM` in `src/pocket/encounter.js` for a wild one, `reach` in `src/game/play/trainers.js` for a trainer. A corrupted creature counts as 10 levels above its own, so it is crimson from your level up, amber from 1 to 9 below you, and bare from 10 below.
- [ ] **Seen through walls at about 50%**, so corners aren't jump scares. Easy: the skulls are one pool of instanced cards, drawn once as usual and once more, half clear, only where something stands in front. At most two draws, and none when nothing near is dangerous.

## Far creatures that move

Past its mesh a creature or person in the game is a marionette: camera-facing body parts, every species and people in one draw call. The design is in [wildlife/far-creatures.md](wildlife/far-creatures.md).

- [x] **The trial:** ten very different creatures and all nine people, humans in several outfits, on a bench page (`tools/creatures/marionette/index.html`), as mesh, marionette, still card and an eight-angle card at headset pixel size. Topher is delighted with the marionette. models.html shows it for every form and person.
- [x] **Creatures, in the game:** all 149 forms baked, swapping, appearing and vanishing at the distances in far-creatures.md "Where it shows", each change dithered.
- [x] **People, in the game:** all nine meshes baked, humans in all 60 skins, on the same swap rule and gone at 70 m.
- [ ] **The headset test:** "Performance testing" below, once the whole game is ready for it.
- [ ] **A sheet to review** the 149 creatures' marionettes on.
- [ ] **Hand over closer in?** See whether meshes can, to save draws.

## Caves

Once the overworld's terrain is locked, and before the game content placer reaches them. The caverns of earlier terrains do not carry over.

- [ ] **Think caves through:** where their mouths are, how far a network runs, which come out somewhere else, how they look under each biome, and what you go in for (gems, metals and about 48 builder relics are already promised to them).
- [ ] **Their levels** (00-requirements.md "Caves are a step up, not the end"): a gradient of each cave's own that rises through its network, starting 2 to 10 levels above the overworld's baseline at that spot. Open: where a cave with two mouths starts from, and corrupted caves ("Corruption" below).

## Corruption

Corrupted ground and corrupted regions are still in the game (00-requirements.md "Corruption"). The 42-room game has corrupted rooms, guardians and creatures. The black glowing ground, the seeds and their clearing are built only in the older client (`src/v2`), and corrupted caves nowhere.

- [ ] **Think corrupted regions through on v17**, before the content placer needs them: how much of the land, in what shapes, how they spread over the 10 sectors, and how clean ground stays joined to the wreck (Q53 to Q56 in [12-placing-the-game-on-rooms.md](12-placing-the-game-on-rooms.md)).
- [ ] **Bring the look and the clearing into the game**: ground, stained plants, fouled water, and the seed that heals a zone once lifted ([systems/corruption.md](systems/corruption.md)).
- [ ] **Corrupted caves**, once caves are thought through. Those in the central snowlands may be the highest-level and toughest places in the game, to be decided.

## Already on the roadmap

Village windows glow at night, cloth ripples in the wind, and lantern posts light their surroundings (00-requirements.md "Art"); picking your avatar's body (its "Wish list").

## Villages still to be made

### The nonhuman villages

The human villages' 84 buildings are finished. The other five peoples have an idea each ([peoples/villages.md](peoples/villages.md) "The ideas"), one early painting each (`art/architecture/`) and, on the 42-room island, huts built in code that these replace. Each takes the human villages' steps: concept art, Topher's picks, meshes, props of its own, then a place on the ground.

- [ ] **Leafkin** (forest): giant tree stumps with leaf and forest-litter roofs and stolen human things, for people 1 m tall, hidden in the open world
- [ ] **Windsworn** (canyon): woven teardrop nests with round bottoms on the cliff's edge, doors flush with walkable ground, cradled by rugged wood buttresses. The 13 buildings and the buttress are picked and meshed (batch 29 in `/models.html`). Next: a placer for a cliff's edge, and real wild birds that fly in and out of the open perch tower's four holes and land on its beams
- [ ] **Mirefolk** (swamp, jungle): dugouts in the ground and in the shells of huge dead beasts, never on stilts
- [ ] **Bonewardens** (snow): mounds with horns for chimneys and flowers on the roof
- [ ] **Rememberers** (caves): melted black stone full of holes, no lit window; the cavern city, besides the listening posts above it

### The human villages' props

The new style is the forest set's: colour, paint and fat shapes. About half of a village's props are shared by all six ([peoples/villages.md](peoples/villages.md) "Town props").

- [x] **Shared and forest:** all shipped. The game's two placements reach most of them: every market has the quest board and an inn table, and the forest's market and doorsteps hold its landmark and yard pieces. The signpost, crystals, drying fish, crops, gate and stone bridge wait for the town planner and the roads.
- [x] **Jungle:** 15 shipped and in the village's kit, with a rain frog statue as its landmark and a slit drum, sugarcane press and crystal torches for its story; the old bamboo torch and fence stay beside the new ones.
- [x] **Desert:** 14 shipped and in the village's kit, with a tortoise statue as its landmark and a gong, dye vats and a tea table for its story; the old hanging lantern stays beside the new one.
- [x] **Swamp:** 17 shipped and in the village's kit, with a heron statue as its landmark and a fog bell, duck house, fish rack and scarecrow for its story; its lights are glowcaps in lanterns hung from posts. Its pickle crock and three forage baskets are single 200-triangle props, laid in groups of several sizes, some stacked.
- [x] **Snow:** 13 shipped and in the village's kit (`props/list.md`). The current world has no snow town to show them.
- [x] **Canyon:** 12 shipped and in the village's kit.
- [ ] **The swamp's boardwalk**, which the village stands on, is not built.
- [ ] **Lineups become one thing, scattered** (00-requirements.md "One thing, not a lineup"): redo each row-of-things prop as one of them at about 200 triangles, given a `cluster` in TOWN_PROPS. Candidates: canyon-pots, desert-water-jars, desert-spice-baskets, jungle-gourds, jungle-fruit-baskets, herb-pots.
- [ ] **The old props go** one at a time, as a new prop replaces each one for one; until then the villages use them. 23 are gone; 6 are still marked (`art/old-props.html`), the rope coil, which is also the rope item's mesh, and the three shop benches among them.

## Foliage, biome by biome

Soon after the terrain is locked (00-requirements.md "Leafy and needly trees are cut from solid sheets", "Which plants stand"). The method and the 29 trees built are in [flora/ragged-trees.md](flora/ragged-trees.md), to be seen in `models.html?batch=24`. v17 and v18 plant only stand-ins (`src/v18/plant.js`).

- [x] **Topher picks the trees of each biome** (00-requirements.md "The trees of each biome"; `BIOME_TREES` in `src/props/nature.js`).
- [x] **Give each pick its far card**, and their clump cards ([flora/ragged-trees.md](flora/ragged-trees.md) "What the game draws").
- [ ] **Look at the test wood in the headset** (`tools/trees/wood/headset.html`, ready to run): the sizes, the swap, and whether 128 px pictures are sharp enough. Its speed test is under Performance testing.
- [ ] **Plant them in the real terrain** once Topher says it is ready (v19) and its towns and roads are placed, which trees must keep clear of ([27-placing-content.md](27-placing-content.md)), in place of the stand-ins. They are placed, baked and shown in `content-planning.html`, with live grass, ferns, bushes and pebbles round them; what is left is the game client's loading of that bake. The older client at `/` still plants the discarded species (`src/game/world/foliage-art.js`).
- [ ] **Fill the jobs the discarded plants had**, or drop them: see "Verdicts" in [flora/species.md](flora/species.md).

## The game content placer

What puts the finished pieces on the ground once the terrain is ready, by rule and by script, so that a new bake places them all again. **The order to build it in, what to place, and what of the older planners is worth keeping: [27-placing-content.md](27-placing-content.md)**, a proposal Topher is thinking through. It works by sector: 10 of them, each with about an equal share of the six biomes. How the world itself works is to be revisited and mapped again first (00-requirements.md "The world is to be reassessed").

- [ ] **The town planner**, likely a part of the content placer, whose structure is not planned yet (00-requirements.md "Towns feel lived in"). It lays a town's props so the town feels full, lush and varied, not only round its centre: houses have yards, some fenced partly or all round, with things in the backyards; the handler's pen, the woodcutter's pile, gates, boats and the shore row; signposts at the exits; crops in the garden beds and fish on the racks. Today the game lays only a kit's market ring and doorstep clutter (`src/game/world/town-props.js`), so yard and edge pieces (the loom, drying slab, singing stone, blizzard horn and the forest's yard pieces) stand in the market ring for now. It waits until every biome has a rich vocabulary of props.

- [ ] **The level gradient of the overworld**, the baseline every creature, guard and cave takes its own level from.
- [ ] **Creatures thick on the ground** (00-requirements.md "The wilds are thick with creatures"): a wild one about every 15 to 30 m. Check it by walking and counting what you meet: the 42-room rule comes to about that on paper and played far too sparse, roads holding only a fifth of open ground's creatures.
- [ ] **Roaming apexes** (00-requirements.md "Apexes also roam the world"): on average four of each kind, 24 in all, in remote, high-difficulty corners, around level 80. **None between levels 30 and 60**, the mistake the 42-room planner makes: it stands all six in lairs at level 38 to 46, and five are open from the start, so a team can tame them without their quests. A quest's own apex appears only for its quest, and stays in that area after a failed try.
- [ ] **The 148 builder relics** (00-requirements.md "148 relics, meted out over the whole game"): about 10 treasure chests tucked away in each sector and the rest in caves. Within every sector the guards run from low-level and easy to extremely strong. A relic is spent once, and one left lying until it despawns returns to its own chest when that next fills. Until then the first chest of each of the 42 rooms holds one.

For the Old Ones:

- [ ] **The 24 portals**, where `scripts/plan-portal-doors.mjs` says: rerun it on the final terrain, stand each on level ground facing the way in, and put its two symbols on the door. Each portal then carries its own element and type in the world's data, and the hand-written `SEALS` table in `src/game/play/portals.js` goes.
- [ ] **The Vault** on or near the highest peak, on ground made to carry it, with the six apexes' silhouettes on its door ([architecture/old-ones.md](architecture/old-ones.md) "The Vault").
- [ ] **Their stone's material**, which lights the runes from the map's alpha, in the game client.
- [ ] **The portals' opening** (`src/game/world/portal-door.js`): the cast, the crumbling, and walking into the view to cross, in place of the code-built diamonds. The rippling view has not been seen on the headset.
- [ ] **The capture of the travel plane**, baked with the world, and the travel plane itself remade from v17.

**Exciting but optional**, after everything the game needs to work has its place. Each is described in [architecture/old-ones.md](architecture/old-ones.md) "Other relics to place"; none has a mesh yet.

- [ ] Builder ruins, a kit of 6 to 8 pieces arranged differently at each site
- [ ] The Vault's buried road, with its waymarker shards
- [ ] Builder relics as handheld curios (the relic itself is already in the game, without its own look)
- [ ] Binding stones at the six apexes' haunts
- [ ] Great slabs sealing the story's locked ways
- [ ] Standing stones, leaning and half sunk
- [ ] The Vault's hall, dressed
- [ ] The relic the first Pocket was copied from, at the first village's enchanter

## Punching down draws a predator

Optional, after the content placer. Defeat 3 wild creatures in a row that are each 10 or more levels under your fighter, and there is a 20% chance that a powerful predator comes to get even (00-requirements.md, Wish list, has the ruling).

- [ ] **The count and the roll** when a wild fight is won.
- [ ] **The predator**: 4th or 5th tier, 2 to 10 levels above your fighter, set down somewhere you can be reached from within 100 m.
- [ ] **Its hunt**: it wanders gradually and at random, leaning your way, and roars from time to time so that you hear it coming.

## Skiing

Wish list, for some day (00-requirements.md, Wish list): borrow a pair of skis and glide around the snowlands.

- [ ] **Borrowing them:** the snow villages' ski stand (`snow-ski-stand`) is the natural place to take a pair and hand it back.
- [ ] **The glide:** picks up speed downhill, steers in VR and in the browser, and is comfortable in the headset.

## Props you can use

Wish list (00-requirements.md, Wish list): props are interactable wherever possible.

- [ ] **The caravan gong:** pick up its mallet (`desert-gong-mallet`) and bang it against the gong (`desert-gong`): it booms and swings back and forth slightly.
- [ ] **The slit drum:** pick up its beater (`jungle-drum-beater`) and drum on the log (`jungle-slit-drum`), which booms.
- [ ] **The fog bell:** pick up its mallet (`swamp-bell-mallet`) and ring the bell (`swamp-fog-bell`), which tolls and swings.
- [ ] **Things on a table:** mugs, loaves and the like as their own small props, to pick up, drink from and use.

## Reflections with a gap of sky

Wish list (00-requirements.md, Wish list): sky seen under a bridge, an overhang or a branch, and the thing itself above it.

- [ ] **One gap a direction, the biggest,** as two more heights beside the skyline's: 2 bytes more a texel, so half as much again (about 20 to 30 MB before compression, 4 to 6 MB on disk, by estimate), and more texture reads a water pixel. The bake must first learn of things with air under them: it marches a height map, which holds no bridges or overhangs.

## Two tiers of grass

Wish list (00-requirements.md, Wish list): body for distant ground without more tufts. Today's one tier is in [27-placing-content.md](27-placing-content.md).

- [ ] **Try it on the content planning page:** clumps twice as large farther out, with normal grass dissolving in nearer. It is one more draw call; compare its triangles and fill with today's.

## If needed: a marionette for far trees

After the wish list, and only if the far cards' four views still look stale or break from a high cliff (00-requirements.md, If needed).

- [ ] **Six or eight quads a tree**, each a card turned to the camera with its own top and side views, in the shared card pool.

## If needed: tighter far clump cards

Not a priority. A tree on a clump card shows a middling 5 to 10 headset pixels from where it really stands, and one in twenty about 30 or more, from any height ([flora/ragged-trees.md](flora/ragged-trees.md) "What the game draws").

- [ ] **Bring that down.** What is left is mostly that a card wears the nearest of a few ready-made pictures, not its own trees' exact spots.

## If needed: pebbles in handfuls

Only if single pebbles cost too much, to draw or to place. Placing is already spread over many frames, 3 ms at most in each, so it may never matter.

- [ ] **One mesh holding several pebbles in about three arrangements**, told apart by its vertex shading, so that one InstancedMesh pool scatters three different-looking handfuls and needs far fewer instances.

## The world's checklist

Everything meant to stand in the world. Tick a line only when all three hold on the terrain the game ships with:

1. **Placed:** the generator puts it there, in the numbers and places its doc asks for, and it can be reached.
2. **Drawn right:** seen in the game up close and from afar, by day and by night: right size, resting on the ground, its far card matching, no holes or flicker, within the Quest 2's draw calls.
3. **Works:** whatever you can do with it, you can do.

Nothing is ticked yet. The game at `/` runs on the older 42-room island and places many of these there; v17, the terrain it is to move to, carries only ground, sea and swamp water, stand-in trees and boulders, and built ways, and no game code reads it. A note in brackets says what is known to be missing; a line without one has not been audited.

### Ground, ways and water

- [ ] Six surface biomes, each in its own ground textures
- [ ] The coast: beaches, craggy shores, high banks
- [ ] Ladders, rope bridges, plank walks, fallen logs, tunnels and arches (drawn on v17 as plain boxes and logs)
- [ ] Ropes to climb
- [ ] Roads between towns
- [ ] The town signpost, with the town's name written on its arrow, where roads meet
- [ ] The sea and the swamp's water
- [ ] Rivers and waterfalls (river water is not built in the game client)
- [ ] Docks

### Plants and stone

- [ ] Every tree and plant in [flora/species.md](flora/species.md), in its biome, by the densities in [flora/scatter.md](flora/scatter.md)
- [ ] The dense, dark forest wall inland of the cove
- [ ] Grass and ferns
- [ ] Mushrooms, fallen logs, stumps, bones and other litter
- [ ] Boulders and coast rocks

### Human towns

- [ ] Towns in all six biomes, each from its own 14 buildings: 84 meshes, all shipped
- [ ] The shops, known at sight: an inn and a trading post in every town; an alchemist, an enchanter and a creature handler with a pen dealt among them, each found in every biome
- [ ] A sign post at each shop's door
- [ ] A quest board in every town
- [ ] Shared and regional props, dock and shore included ("The human villages' props" above; [props/list.md](props/list.md), [props/placement.md](props/placement.md))
- [ ] Wells that go dark
- [ ] Fences, desert walls, fields and gates
- [ ] Town boats at a landing
- [ ] Insides: inn beds, shop counters, a backpack or two in the inn, and the rest (which buildings can be entered is open, C80)
- [ ] Townspeople of each trade in their region's clothes ([systems/npc-skins.md](systems/npc-skins.md))

### The other peoples

- [ ] Leafkin, Windsworn, Mirefolk, Bonewardens and Rememberers: 2 or 3 settlements each, their dwellings and insides ("The nonhuman villages" above; [peoples/dwellings.md](peoples/dwellings.md))
- [ ] **Lore: the Windsworn taboo.** They have no enchanter and no creature handler, and a human who mentions either meets fury, from every Windsworn and in every quest line written for them ([systems/talk-material.md](systems/talk-material.md) "What you never ask the Windsworn")
- [ ] Their people on their own meshes, and beds to rest in

### The Old Ones

- [ ] The Vault on the summit, its door, and the six creature marks that light up (the mesh is shipped, not placed)
- [ ] The Vault's inside: hall, keystone, seed well, archive
- [ ] 24 portals in their dead ends, two symbols on each door (places planned by script; the rule for opening one works in the game; the mesh is shipped, and its opening and symbols are built but not in the game)
- [ ] The travel plane, with every portal in it
- [ ] Optional: ruins, the buried road, relics, binding stones, seals and standing stones ("The game content placer" above)

### Lone places in the wilds

- [ ] The opening: the shipwreck, the survivor on his log, the abandoned hut and the trees round it, the first corruption zone
- [ ] More shipwrecks on beaches, to salvage
- [ ] Two hermit huts per biome, with their hermits
- [ ] Homestead farms: a house and a field or two
- [ ] Cave mouths, at least 5 per biome (fewer in the swamp), and the caverns behind them (caves cannot be entered in the game client)
- [ ] Labyrinths
- [ ] Forts and labyrinths that give medals, 18 or so ([quests/gates.md](quests/gates.md) "Medals")
- [ ] The six apex haunts, and what each quest needs there ([quests/apex.md](quests/apex.md)), with a way back from every failure. Working on the 42-room island: a lair's apex is back a day after a fight
- [ ] The places every other quest sends you to ([quests/spine.md](quests/spine.md))

### Creatures and people abroad

- [ ] All 150 creatures, each in its habitat, by day and by night ([wildlife/habitats.md](wildlife/habitats.md), [wildlife/spawn.md](wildlife/spawn.md)). On the 42-room island 38 kinds never come up in 40 days: 21 live only in caves, and 17 are surface kinds, it seems because a room's kinds are dealt without asking whether its level, water or steep ground suits them: Bladewing, Brookrunner, Stumpowl, Sapweaver, Thistlehog, Mirebastion, Dirgetoad, Rivermaw, Gorgemaw, Fallback, Strider, Echowing, Amethrone, Floepup, Bergtusk, Pebblefin and Weirpike
- [ ] Swimmers in the water and fliers in the air
- [ ] Fish
- [ ] Nests of all eight kinds, and eggs in their many skins ([wildlife/nests.md](wildlife/nests.md), [systems/eggs.md](systems/eggs.md))
- [ ] Trainers of every people on the roads, their lead creature beside them ([systems/trainers.md](systems/trainers.md))
- [ ] Trainers in trouble, wanderers and the pedlar
- [ ] Guardians and trainers at the doorways between biomes

### Things to find

- [ ] Treasure chests whose lids lift by hand, with their things inside to pick up one by one, filling again every few days ([systems/economy.md](systems/economy.md) "Treasure chests"; working on the 42-room island)
- [ ] The 148 builder relics: about 10 a sector and the rest in caves, under guards of every strength (one in the remotest chest of every room on the 42-room island)
- [ ] Other pick-ups, coming back every few days
- [ ] Gems and metals in the veins of caves
- [ ] Every brewing ingredient, growing where its recipe says, on its own art (bright mounds stand in for them)
- [ ] Every item in [systems/economy.md](systems/economy.md), wherever it says it is found

### Mechanics you can see

- [ ] Corruption: black glowing ground, stained plants, fouled water, and its clearing ([systems/corruption.md](systems/corruption.md))
- [ ] Corrupted creatures, tinted and larger
- [ ] Seals on the story's gates (a shut gate only says so; no seal is drawn)
- [ ] The day and night sky: sun, stars, fog, light on every kind of mesh
- [ ] Windows and lanterns lit at night, cloth moving in the wind
- [ ] The Pocket in your hand, and creatures walking beside you
- [ ] Other players, their creatures and their fights

Much of this can be checked by machine once the game runs on v17: a gate that counts each kind per biome against its doc, and a tour that photographs one of each, near and far, by day and night, for review by eye.

## Performance testing

On the Quest 2. **None of the headset tests on this page happens until the full game is polished and nominally ready to deliver** (Topher, 2026-12-23): until then they are prepared, never the next step. The goal is 80 to 90 fps at full resolution.

**Are marionettes reasonably performant, when you overlook a meadow with a hundred creatures roaming?** Would still cards be substantially cheaper, or drawing nothing at all? ([wildlife/far-creatures.md](wildlife/far-creatures.md) "The headset test")

- [ ] **On the test page** (`tools/creatures/marionette/headset.html`, ready to run): marionettes, still cards and real meshes at 160, 640 and 1,280 creatures in a nearly empty scene, and whether 32 px pictures are sharp enough.
- [ ] **In the real game:** stand over a meadow with about a hundred creatures roaming, terrain, plants and all, and measure the same view three ways, in turn and then in reverse. Record frame time, missed frames, CPU time by phase and draw calls for each. This one decides whether marionettes stay.
  - **Marionettes**, as shipped.
  - **Baked still cards** in their place, from the shared card pool, at the same distances. The gap is what moving limbs cost. To build: each form's and look's card, and a switch.
  - **Nothing drawn past the mesh.** The gap is what drawing far creatures costs at all. Hide only the draw (`far.mesh.visible`, set after `end()`, which turns it back on each frame): every far creature must still decide, move, be posed and have its instance written, or the test also skips that CPU work and makes marionettes look dearer than they are. Hiding does skip uploading the instances to the GPU, which is part of drawing them. CPU time by phase should come out equal to the first run's; if not, the run is void. What the CPU work itself costs is a separate question, under Instruments.
- [ ] **Only if marionettes prove too slow:** try fewer quads than 32 each ([wildlife/far-creatures.md](wildlife/far-creatures.md) "How many quads"). If they are fast enough, 32 stays.

**What do the trees cost, and would a middle tier save anything?** ([flora/ragged-trees.md](flora/ragged-trees.md) "The test wood")

- [ ] **The test wood's speed test** (ready to run): meshes, cards, three swap distances, and clump cards against single ones.
- [ ] **A 100-triangle opaque LOD2 in place of the far card:** measure how much it saves, if anything. The card shades its empty corners and discards them; a solid stand-in would not, but costs triangles. Not built: draw the same wood both ways, first with the pines' own LOD2 facades (40 and 80 triangles), and build one for the other species only if that shows a clear saving.
- [ ] **Does the snowy trees' snow shader cost anything?** Stand in one snowy wood and measure the same view twice, in turn and then in reverse: with the white pines (`pine-ragged-white`, `pine-scots-white`), and with the plain forest pines swapped in at the same spots. Compare frame time and missed frames, with the trees near enough to be meshes and again far enough to be cards.

### Far cards

- [ ] **Do the far tree cards cost much overdraw on the Quest?** Stand where the most of them overlap, a forest seen from a height on v19, and compare frame time and missed frames with all cards, clump cards alone, single cards alone and none, in turn and then in reverse. Likely not bad: each card is 2 triangles, but it shades its empty corners before dropping them.

### Instruments

**How much of the CPU do all the creatures take?** Creatures live and are drawn out to three times their swap distance, for lush, well-populated fields (Topher, 2026-12-23). Lushness wins until these show a problem, so they come before any thinning.

- [ ] **A Debug tab in the headset's menu panel**, similar to Aurora's (`QUEST_VIEWS` and the debug grid in `aurora-game/src/v2/main.js`): laser-pointed toggles that hide one kind of thing at a time (creatures, far creatures alone, people, plants, water and so on), and buttons that start a trace. The game has no headset menu yet; its Debug panel (`src/game/debug/panel.js`) is a desktop one, whose buttons move into the tab.
- [ ] **A performance trace of the running game**, started from that tab and read with `node scripts/trace-report.mjs`. The recorders in `src/v2` (`perf-trace.js`, `record-trace.js`, `ambient-trace.js`) are not connected to `src/game`; its frame loop already times each phase (`laps`, `src/game/loop.js`). It records frame time, missed frames, CPU time by phase, draw calls and triangles.
- [ ] **What creatures cost, inside that trace:** CPU milliseconds a frame for deciding and moving, for placing them on the ground, and for writing their instances, each beside how many creatures are meshes, marionettes and snoozing, so the cost per creature can be read off.
- [ ] **Snoozing:** a far creature keeps its clip and its path and only occasionally decides anything; near ones and any in a fight stay fully awake. Today every creature is stepped every frame. Raise the 170 m and 160-creature limits with it (far-creatures.md "Where it shows").
- [ ] **A crowded meadow, measured:** the hundred-creature view above, traced with and without snoozing. Only if creatures take too much of the frame, make far ones decide less often first, and thin them last.
