# Roadmap

What is still to be done before Pocket is whole, and the checklist that proves the world is furnished. Rulings and the wish list stay in [00-requirements.md](00-requirements.md); this page points at them.

## Moves sorted by element and type

- [ ] **A clear icon for each move type:** Strike, Afflict, Hinder and Ward, beside the nine element icons. Drawn in code, one shape each, legible at a glance on a Quest 2. The same 13 symbols are carved on the portal doors, so learning the UI teaches the doors ([architecture/old-ones.md](architecture/old-ones.md) "The seal").
- [ ] **Every place that shows a move shows both icons**, and any list of moves can be browsed by element and by type: the fight's choices, a creature's own page, and the handler's teaching list.
- [ ] **One function gives a move's type.** It lives in `scripts/plan-portal-doors.mjs` (`typeOf`) until the game needs it, then moves to `src/pocket/moves.js`.
- [ ] **The doors ask for both.** `src/game/play/portals.js` still checks the element alone.

## People explain move types

- [ ] **Creature handlers can be asked** what each type is for: a chip per type, once you have a creature.
- [ ] **NPCs bring it up unasked** now and then, set off by what you carry: no Ward in the party before a hard road, a portal door seen and not opened, a fight lost to a creature that kept blinding you.

Both are entries in the tips catalogue, topic `elements` ([systems/tips.md](systems/tips.md)). They cover what a type does, when it wins, and that the old doors ask for one.

## Already on the roadmap

Village windows glow at night, cloth ripples in the wind, and lantern posts light their surroundings (00-requirements.md "Art"); eggs and nests dialled in, and picking your avatar's body (its "Wish list").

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
- [ ] Insides: inn beds, shop counters and the rest (which buildings can be entered is open, C80)
- [ ] Townspeople of each trade in their region's clothes ([systems/npc-skins.md](systems/npc-skins.md))

### The other peoples

- [ ] Leafkin, Windsworn, Mirefolk, Bonewardens and Rememberers: 2 or 3 settlements each, their dwellings and insides ([peoples/dwellings.md](peoples/dwellings.md))
- [ ] Their people on their own meshes, and beds to rest in

### The Old Ones

- [ ] The Vault on the summit, its door, and the six creature marks that light up (its mesh is not made)
- [ ] The Vault's inside: hall, keystone, seed well, archive
- [ ] 24 portals in their dead ends, two symbols on each door (placed by script; the mesh and symbols are not made)
- [ ] The travel plane, with every portal in it
- [ ] Builder ruins, in every biome
- [ ] The buried road, relics, binding stones, seals and standing stones ([architecture/old-ones.md](architecture/old-ones.md) "Other relics to place", a proposal)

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

- [ ] Chests and pick-ups, coming back every few days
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
