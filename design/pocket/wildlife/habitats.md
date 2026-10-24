# Habitats

Where each family lives, in what numbers, at what hours, and how it takes the player. Drawn from the Life column of [../creatures/roster.md](../creatures/roster.md) and bible §6 (principle 7, wild behaviour); brief: [../workstreams/wildlife.md](../workstreams/wildlife.md). The data is `src/pocket/habitat.js`, held to these tables and the roster by `scripts/check-wild-creatures.mjs`; what stands where is [spawn.md](spawn.md).

Status: every roster family but Lastwarden, who is never met in the wild. Everything not in a family's roster Life is a proposal (below), awaiting the creatures stream.

## Terms

- **Biomes:** the surface biomes a family is found in; `any` is all six. A cavern family's biomes are the ones whose caverns it lives under (CavernQuery's biome at the point).
- **Hours:** dawn 5-8, day 8-17, dusk 17-20, night 20-5; `all` is every hour. A family is out in its hours; outside them it rests where it stood, half as many and still, so no family is ever absent from the island.
- **Diet and active:** every family has `diet` (`herb` or `pred`) and `active` (`day` or `night`) in habitat.js, which the spawn rule's day and night mix reads (spawn.md, Day and night). Of 149 forms, 92 (62%) are diurnal; herbivore families are 88% diurnal and predator families 74% nocturnal. Hours stay the family's own awake window; `active` says which regime's group it is a member of. Cavern families are tagged too, but caves have no regime.
- **Ground:** the kind of place within a biome, each a signal the spawn rule reads at a point (`GROUND_FIT` in `src/pocket/spawn.js`). The first listed counts most.
  - **open:** few or no trees on gentle ground: clearings, meadows, flats, dunes, snowfields.
  - **edge:** where the wood thins into the open. **wood:** under the trees. Only the forest, jungle and swamp have trees; elsewhere these grounds are never found.
  - **bank:** dry ground within 30 m of fresh water. **stream:** in a river. **still:** in a lake or pond. A family whose grounds are all water swims; one with water and dry grounds wades in or out.
  - **steep:** cliffs, ledges and rims (rise over run 0.8 to 1.5). **high:** toward and over the snow line (150 m below it to 50 m above). **far:** 150 to 300 m from the nearest coast, road or village.
  - **cave:** the caverns, nearer the mouths. **depths:** deep under the massif.
- **Group:** how many stand together, of mixed stages. A group with a **leader** has that form at its head when the level roll allows one, and never two. A fight takes at most three of them (combat.md, Packs join), so a herd of eight is met three at a time.
- **Nest:** the ground its eggs lie on, from the roster's Egg column, or **live young** for a family that doesn't lay. Where and how often a nest is found is [spawn.md](spawn.md); what taking an egg costs is [../systems/eggs.md](../systems/eggs.md).
- **Reacts:** what it does when it notices you, one of bible §6's five: **flee**, **stalk** (follows and attacks when it chooses), **ignore**, **display** (stands its ground and threatens, attacking only if you close), **defend** (attacks if you come near its young, nest or ground). One per family, or per form where the stages differ. Noticing hands off to `src/pocket/encounter.js`.

## Forest

| Family | Biomes | Ground | Group | Leader | Hours | Reacts | Nest |
|---|---|---|---|---|---|---|---|
| Bowerstag | forest | open, edge | 3-8 | Thornking | dawn, dusk | Sproutfawn flee, Bowerstag flee, Thornking display | live young |
| Puffcap | forest | wood, bank | 1-3 | -- | dusk, night | Puffcap ignore, Capstalker stalk, Rotcrown defend | wood |
| Bristleback | forest | wood, edge | 3-6 | Ironhide | dawn, day | Bristlet flee, Ironhide defend | live young |
| Greymane | forest | wood, edge, open | 3-6 | Duskmane | dusk, night | stalk | live young |
| Bladewing | forest | edge, open | 1 | -- | dawn, day | Downling flee, Bladewing stalk | edge, steep |
| Foxmoth | forest | open, edge, wood | 1-4 | -- | dusk, night | Foxmoth ignore, Nightvane stalk | wood |
| Weirwright | forest | bank, stream | 1-3 | Weirwright | dawn, dusk, night | Brookrunner flee, Weirwright defend | live young |
| Emberwick | forest | open, edge | 6-20 | -- | night | ignore | open, edge |
| Stumpowl | forest | wood | 1 | -- | dusk, night | ignore | wood |
| Sapweaver | forest | wood, edge | 1 | -- | all | stalk | wood |
| Rootcrawler | forest | bank, far | 1 | -- | all | stalk | far, bank |
| Thistlehog | forest | edge, wood | 1-2 | -- | dusk, night | defend | live young |
| Grovebearer | forest | far, wood | 1 | -- | all | ignore | wood, far |

## Swamp

| Family | Biomes | Ground | Group | Leader | Hours | Reacts | Nest |
|---|---|---|---|---|---|---|---|
| Bogcrusher | swamp | bank | 1-3 | Mirebastion | all | Mudnip flee, Mirebastion defend | bank |
| Gulletbloom | swamp | wood, edge, bank | 1-2 | -- | all | Pitcherjaw ignore, Gulletbloom display, Mawgarden stalk | bank |
| Lanternmaw | swamp | bank, still | 1 | -- | dusk, night | Fenlure ignore, Wispmother stalk | still, bank |
| Dirgetoad | swamp | still, bank | 2-8 | -- | dusk, night | Bogpip flee, Dirgetoad defend | still |
| Fevercloud | swamp | still, open | 2-6 | -- | dusk, night | Mirenymph flee, Fevercloud stalk | still |
| Murkeel | swamp | stream, still | 1-2 | -- | dawn, dusk, night | Murkling flee, Gravemaw stalk | still, stream |
| Sedgeback | swamp | open, bank | 3-8 | -- | dawn, day, dusk | flee | live young |
| Reedpiper | swamp | bank, still | 4-12 | -- | dawn, day, dusk | flee | still |
| Skimmerstrider | swamp | still | 3-10 | -- | all | ignore | still |
| Peatling | swamp | open, edge | 1-3 | -- | all | flee | bank, wood |
| Fogwing | swamp | open, edge | 1 | -- | night | ignore | wood |
| Cinderbog | swamp | bank, open | 1 | -- | all | defend | open, bank |
| Morrowmaw | swamp | still, far | 1 | -- | all | ignore | still |

## Jungle

| Family | Biomes | Ground | Group | Leader | Hours | Reacts | Nest |
|---|---|---|---|---|---|---|---|
| Greatcoil | jungle | wood, bank | 1 | -- | all | Coilet flee, Vinecoil stalk, Greatcoil display | bank |
| Nightpelt | jungle | bank, wood | 1 | -- | dusk, night | Dapplekit flee, Nightpelt stalk | live young |
| Gravelfist | jungle | wood, edge | 4-10 | -- | dawn, day, dusk | Chitter flee, Gravelfist defend | live young |
| Jewelback | jungle | wood, bank | 1-3 | -- | day | Dartlet ignore, Gemtyrant display | wood, bank |
| Tuskbeetle | jungle | wood, edge | 1-3 | -- | all | Grubling ignore, Tuskbeetle display | wood |
| Blossomlance | jungle | edge, open | 1-2 | -- | dawn, day | defend | edge |
| Gorgemaw | jungle | stream, still | 1-2 | -- | all | Rivermaw ignore, Gorgemaw stalk | bank |
| Cutterswarm | jungle | wood, edge | 1 | -- | day | defend | wood |
| Bloomsloth | jungle | wood | 1 | -- | all | ignore | live young |
| Kitefrog | jungle | wood, edge | 2-5 | -- | dawn, day, dusk | flee | wood |
| Fallback | jungle | bank, stream | 1-2 | -- | all | ignore | live young |
| Strangler | jungle | wood, far | 1 | -- | night | stalk | wood, far |

## Desert

| Family | Biomes | Ground | Group | Leader | Hours | Reacts | Nest |
|---|---|---|---|---|---|---|---|
| Dunemaw | desert | open, far | 1-2 | -- | all | Sandfry flee, Siftworm stalk, Dunemaw stalk | open |
| Sunwake | desert | open, steep | 1-4 | -- | day | Ashwing ignore, Sunwake stalk, Solarch display | steep |
| Glassclaw | desert | steep, open | 1-2 | -- | night | Stinglet flee, Glassclaw stalk | open |
| Thornmaw | desert | open, steep | 1-2 | -- | dawn, dusk | Thornlet display, Gilamaw defend | open |
| Cinderfox | desert | open | 1-4 | -- | dusk, night | Kindlekit flee, Pyrefox stalk | live young |
| Sunscarab | desert | open | 1-3 | -- | day | Sunmite ignore, Sunscarab defend | open |
| Saltdromad | desert | open, far | 3-10 | -- | dawn, day, dusk | flee | live young |
| Sandray | desert | open | 1-4 | -- | dawn | ignore | open |
| Pitmaw | desert | open | 1 | -- | all | defend | open |
| Wellshell | desert | bank, open | 1-2 | -- | all | ignore | bank |
| Mirajack | desert | open, steep, far | 1-3 | -- | dusk, night | stalk | live young |
| Kilnback | desert | open, far | 1 | -- | day | display | far, open |

## Canyon

| Family | Biomes | Ground | Group | Leader | Hours | Reacts | Nest |
|---|---|---|---|---|---|---|---|
| Strider | canyon, forest | steep, high | 1-2 | -- | dawn, day | Stridekit flee, Strider stalk | steep |
| Emberkite | canyon | steep, open | 1-3 | -- | day | Flickerdraco flee, Emberkite ignore, Cinderwyrm stalk | steep |
| Ironhorn | canyon | steep, high | 3-8 | Ironhorn | dawn, day, dusk | Cragkid flee, Ironhorn display | live young |
| Dustcoil | canyon | steep, open | 1 | -- | dawn | Rattle display, Sandhydra stalk | steep |
| Echowing | canyon | steep, cave | 3-12 | -- | dusk, night | Slotbat flee, Echowing stalk | live young |
| Geodeback | canyon | steep, open | 1-2 | -- | all | ignore | steep, open |
| Hoodoo | canyon | open, steep | 1-4 | -- | all | stalk | steep |
| Cliffscuttle | canyon | steep | 4-12 | -- | day | ignore | steep |
| Dustdevil | canyon | open | 1 | -- | day | ignore | open |
| Ochrelynx | canyon | steep, far | 1 | -- | dusk, night | stalk | live young |
| Cinderhound | canyon | open, steep, far | 3-6 | -- | dusk, night | stalk | live young |
| Gyreking | canyon | high, steep | 1 | -- | day | display | high, steep |

## Snow

| Family | Biomes | Ground | Group | Leader | Hours | Reacts | Nest |
|---|---|---|---|---|---|---|---|
| Galecrest | snow | high, steep, open | 1-6 | -- | day | Rimefinch flee, Galecrest stalk, Aurorawing display | steep, high |
| Shardback | snow | steep, high | 1-2 | -- | all | Pebblepup flee, Avalanche ignore | steep |
| Glacite | snow | high, steep | 1-2 | -- | all | Rimeling ignore, Shardreaper stalk | high |
| Peakstalker | snow | high, steep, far | 1 | -- | dawn, dusk, night | Snowcub flee, Peakstalker stalk | live young |
| Floeseal | snow | still, bank, cave | 2-6 | -- | all | Floepup flee, Bergtusk defend | bank, still |
| Rimehorn | snow | open, high | 3-8 | -- | dawn, day, dusk | Shagcalf flee, Rimehorn defend | live young |
| Whiteout | snow | open, high, far | 1-2 | -- | night | stalk | far |
| Drifthare | snow | open | 1-3 | -- | dawn, dusk, night | flee | live young |
| Icewisp | snow | open, high | 3-10 | -- | all | ignore | high, open |
| Rimeworm | snow | high, open | 1-2 | -- | all | stalk | high |
| Rimebear | snow | far, cave, high | 1 | -- | all | defend | live young |
| Hoarfather | snow | high, far | 1 | -- | dawn, day, dusk | ignore | high, far |

## Caverns

| Family | Biomes | Ground | Group | Leader | Hours | Reacts | Nest |
|---|---|---|---|---|---|---|---|
| Lumenmoth | any | cave, depths | 2-8 | -- | all | ignore | cave |
| Lightdrinker | any | depths, cave | 1-3 | -- | all | Quartzling ignore, Prismwalker display, Lightdrinker stalk | depths |
| Grottoclaw | any | cave, depths | 1-4 | -- | all | Blindclaw flee, Geodeclaw defend | cave |
| Hollowstalker | any | depths, cave | 1-3 | -- | all | Murmur flee, Hollowstalker stalk | depths |
| Deepolm | any | cave, depths | 1-3 | -- | all | ignore | depths |
| Abyssweaver | any | depths, cave | 1-4 | Abyssweaver | all | Silkling flee, Abyssweaver stalk | depths |
| Deepdelver | any | cave, depths | 1-2 | -- | all | Tunnelkit flee, Deepdelver defend | live young |
| Dripfang | any | cave, depths | 1-3 | -- | all | stalk | cave |
| Chimeworm | any | cave, depths | 3-10 | -- | all | ignore | cave, depths |
| Mycelid | any | cave, depths | 1 | -- | all | ignore | cave |
| Undertow | any | depths | 1 | -- | all | stalk | depths |
| Rimecap | snow | cave, depths | 1-2 | -- | all | ignore | cave |

## Waters

| Family | Biomes | Ground | Group | Leader | Hours | Reacts | Nest |
|---|---|---|---|---|---|---|---|
| Glintshoal | any | stream, still | 8-30 | -- | all | flee | stream |
| Pebblefin | snow, forest, canyon | stream, still | 1-4 | -- | all | Pebblefin flee, Weirpike defend | stream |
| Paddlebill | any | still | 4-12 | -- | dawn, day, dusk | flee | bank |

## Proposed here, for the creatures stream

The roster's Life column gives the place for every family but often not the hours, the numbers, the reaction or which ground. The tables fill the gaps; the creatures stream may adopt them into the roster or replace them. Beyond those per-row fills:

- **Where the stages differ,** the young flee and the grown hold or hunt, except where the Life says otherwise (Greypups stalk with their pack).
- **The strider in the forest** is bible §6 ("canyon and forest uplands"); the roster has it on canyon rims only.
- **Wellshell** walks open sand between oases as well as their banks, since it "knows every oasis"; desert water is too scarce for a bank-only tortoise ever to be met.
- **The cavern families** live under every biome, Rimecap under the snow only; the roster places them in the caverns without saying whose.
- **The Waters swimmers** are in any biome's water, Pebblefin in the cold and clear (snow, forest and canyon streams).
- **Nest grounds** read the Egg column into the grounds above: a snag or windy crag is edge or steep, a hollow tree or rotting wood is wood, warm mud and damp sand are bank, hot sand is open, a ledge is steep, ice and deep snowpack are high (Floeseal's ice is the bank of still water), darkness underground is depths. Greatcoil's eggs are "kept by Mirefolk"; until peoples places them, they lie on its bank like any other.
- **Apex-only families** (Grovebearer, Morrowmaw, Kilnback, Gyreking, Hoarfather) are rolled like every other, at the rate danger.md gives apexes, so a few walk each island at once rather than one in a lair.

## Open questions

- **Season.** Emberwicks swarm on *summer* nights; nothing in the game keeps a season yet, so they swarm every night.
- **A ground per stage.** Ground is per family; stages sort within it by the level roll, not by data. If a stage needs ground of its own (Weirpike only in pools), the table grows a column.
