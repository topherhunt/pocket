# Roadmap

What is still to be done before Pocket is whole, and the checklist that proves the world is furnished. Rulings and the wish list stay in [00-requirements.md](00-requirements.md); this page points at them.

## Moves sorted by element and type

- [x] **A clear icon for each move type:** Strike, Afflict, Hinder and Ward, beside the nine element icons, in `public/symbols/` ([architecture/old-ones.md](architecture/old-ones.md) "The symbols"). The same 13 symbols are carved on the portal doors, so learning the UI teaches the doors ([architecture/old-ones.md](architecture/old-ones.md) "The seal").
- [ ] **Every place that shows a move shows both icons**, and any list of moves can be browsed by element and by type. The battle prototype's panel shows them (`src/battle/panel.js`); a creature's own page, the handler's teaching list and the portal's prompt do not, and nothing can be browsed yet.
- [x] **One function gives a move's type:** `typeOf` in `src/pocket/moves.js`.
- [x] **The doors ask for both** symbols in the game (`src/game/play/portals.js`), for the 18 portals of the 42-room island.

## People explain move types

In this order. The facts, lines, situations and branching talks to build from are in [systems/talk-material.md](systems/talk-material.md).

- [ ] **Port Aurora's new dialogue system** (`~/Sites/personal/aurora-game/design/51-dialogue.md`), once it has settled there: its engine, its UI and the sound of its overheard gossip. No dialogue tree is built before it. **What goes with the old engine:** the made-up versions of tips and lore (`tall` in `src/v2/talk/tips.js`, `lies` and `tales` in `lore.js`), since nobody lies to you in ordinary talk. Myths about what caused the Corruption stay, as beliefs.
- [ ] **Creature handlers can be asked** what each type is for, what a creature of yours is missing, and what the marks on the old doors mean.
- [ ] **People bring it up unasked** now and then, with experiences, opinions and questions, set off by what is true of you: a fight lost to the wrong element, no Ward in the party, a door seen and not opened.

## Eggs, then toys

- [ ] **Eggs and nests dialled in** (00-requirements.md "Wish list"). Think through **paying someone to take care of an egg**, which might replace the bought hearth brick. Today the alchemist alone keeps eggs, for 15-30 coin, and an egg hatches only with a keeper ([systems/eggs.md](systems/eggs.md)). Open: who else does it, what a dearer keeper buys you, and whether the egg cradle and egg glass are still worth selling.
- [ ] **Toys for your creatures**, after eggs: a new mechanic Topher will add. Toys then join what treasure chests hold.

## Danger you can see from afar

For combat: before you are near a wild creature or a trainer, nothing tells you whether they can beat you (00-requirements.md "A skull over what can beat you").

- [ ] **A small spinning skull** over every wild creature of a higher level than your highest creature, and every trainer whose highest creature is: amber for slightly above, crimson for far above. Suggested, not ruled: crimson from 5 levels up, which is where the creatures that bar the roads begin.
- [ ] **Seen through walls at about 50%**, so corners aren't jump scares. Easy: the skulls are one pool of instanced cards, drawn once as usual and once more, half clear, only where something stands in front. At most two draws, and none when nothing near is dangerous.

## Caves

Once the overworld's terrain is locked, and before the game content placer reaches them. The caverns of earlier terrains do not carry over.

- [ ] **Think caves through:** where their mouths are, how far a network runs, which come out somewhere else, how they look under each biome, and what you go in for (gems, metals and about 49 builder relics are already promised to them).
- [ ] **Their levels** (00-requirements.md "Caves are a step up, not the end"): a gradient of each cave's own that rises through its network, starting 2 to 10 levels above the overworld's baseline at that spot. Open: where a cave with two mouths starts from, and whether cave systems that are wholly corrupted stay the island's fiercest ground ([systems/corruption.md](systems/corruption.md)).

## Already on the roadmap

Village windows glow at night, cloth ripples in the wind, and lantern posts light their surroundings (00-requirements.md "Art"); picking your avatar's body (its "Wish list").

## The game content placer

What puts the finished pieces on the ground once v17's terrain is ready, by rule and by script, so that a new bake places them all again. It works by sector: 10 of them, each with about an equal share of the six biomes.

- [ ] **The level gradient of the overworld**, the baseline every creature, guard and cave takes its own level from.
- [ ] **The 149 builder relics** (00-requirements.md "149 relics, meted out over the whole game"): about 10 treasure chests tucked away in each sector and the rest in caves. Within every sector the guards run from low-level and easy to extremely strong. A relic is spent once, and a lost one returns to its own chest when that next fills. Until then the first chest of each of the 42 rooms holds one.

For the Old Ones:

- [ ] **The 24 portals**, where `scripts/plan-portal-doors.mjs` says: rerun it on the final terrain, stand each on level ground facing the way in, and put its two symbols on the door. Each portal then carries its own element and type in the world's data, and the hand-written `SEALS` table in `src/game/play/portals.js` goes.
- [ ] **The Vault** on or near the highest peak, on ground made to carry it, with the six apexes' silhouettes on its door ([architecture/old-ones.md](architecture/old-ones.md) "The Vault").
- [ ] **Their stone's material**, which lights the runes from the map's alpha, in the game client.
- [ ] **The portals' opening** (`src/game/world/portal-door.js`): the cast, the crumbling, and walking into the view to cross, in place of the code-built diamonds.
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
- [ ] Shared and regional props, dock and shore included ([props/list.md](props/list.md), [props/placement.md](props/placement.md))
- [ ] Wells that go dark
- [ ] Fences, desert walls, fields and gates
- [ ] Town boats at a landing
- [ ] Insides: inn beds, shop counters, a backpack or two in the inn, and the rest (which buildings can be entered is open, C80)
- [ ] Townspeople of each trade in their region's clothes ([systems/npc-skins.md](systems/npc-skins.md))

### The other peoples

- [ ] Leafkin, Windsworn, Mirefolk, Bonewardens and Rememberers: 2 or 3 settlements each, their dwellings and insides ([peoples/dwellings.md](peoples/dwellings.md))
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
- [ ] The six apex haunts, and what each quest needs there ([quests/apex.md](quests/apex.md))
- [ ] The places every other quest sends you to ([quests/spine.md](quests/spine.md))

### Creatures and people abroad

- [ ] All 150 creatures, each in its habitat, by day and by night ([wildlife/habitats.md](wildlife/habitats.md), [wildlife/spawn.md](wildlife/spawn.md))
- [ ] Swimmers in the water and fliers in the air
- [ ] Fish
- [ ] Nests of all eight kinds, and eggs in their many skins ([wildlife/nests.md](wildlife/nests.md), [systems/eggs.md](systems/eggs.md))
- [ ] Trainers of every people on the roads, their lead creature beside them ([systems/trainers.md](systems/trainers.md))
- [ ] Trainers in trouble, wanderers and the pedlar
- [ ] Guardians and trainers at the doorways between biomes

### Things to find

- [ ] Treasure chests whose lids lift by hand, with their things inside to pick up one by one, filling again every few days ([systems/economy.md](systems/economy.md) "Treasure chests"; working on the 42-room island)
- [ ] The 149 builder relics: about 10 a sector and the rest in caves, under guards of every strength (one in the remotest chest of every room on the 42-room island)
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
