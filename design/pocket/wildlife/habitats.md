# Habitats

Where each family lives, in what numbers, at what hours, and how it takes the player. Drawn from the Life column of [../creatures/roster.md](../creatures/roster.md) and bible §6 (principle 7, wild behaviour); brief: [../workstreams/wildlife.md](../workstreams/wildlife.md). The data is `src/pocket/habitat.js`, held to this table and the roster by `scripts/check-wild-creatures.mjs`.

Status: **forest only**, with the Waters swimmers and the strider, who reach into it. Everything not in a family's roster Life is a proposal (below), awaiting the creatures stream.

## Terms

- **Hours:** dawn 5-8, day 8-17, dusk 17-20, night 20-5. A family is out in its ground in its hours. Where it is outside them is the spawn rule's to decide (deliverable 2); the proposal is that it rests nearby, fewer and harder to find, so no family is ever absent from the island.
- **Ground:** the kind of place within a biome. Which query answers each (BiomeQuery, CoastDistance, hydrology, deadwood, flora) is deliverable 2's first job; none is wired yet. The first ground listed is the likeliest.
- **Group:** how many stand together, of mixed stages. A group with a **leader** has that form at its head when the level roll allows one. A fight takes at most three of them (combat.md, Packs join), so a herd of eight is met three at a time.
- **Reacts:** what it does when it notices you, one of bible §6's five: **flee**, **stalk** (follows and attacks when it chooses), **ignore**, **display** (stands its ground and threatens, attacking only if you close), **defend** (attacks if you come near its young, nest or ground). Noticing hands off to `src/pocket/encounter.js`.

## Forest

| Family | Biomes | Ground | Group | Leader | Hours | Reacts |
|---|---|---|---|---|---|---|
| Bowerstag | forest | clearing, edge | 3-8 | Thornking | dawn, dusk | Sproutfawn flee, Bowerstag flee, Thornking display |
| Puffcap | forest | floor, loam | 1-3 | -- | dusk, night | Puffcap ignore, Capstalker stalk, Rotcrown defend |
| Bristleback | forest | oaks, floor | 3-6 | Ironhide | dawn, day | Bristlet flee, Ironhide defend |
| Greymane | forest | trail, floor, clearing | 3-6 | Duskmane | dusk, night | stalk |
| Bladewing | forest | snag, clearing | 1 | -- | dawn, day | Downling flee, Bladewing stalk |
| Foxmoth | forest | clearing, edge, hollow | 1-4 | -- | dusk, night | Foxmoth ignore, Nightvane stalk |
| Weirwright | forest | stream | 1-3 | Weirwright | dawn, dusk, night | Brookrunner flee, Weirwright defend |
| Emberwick | forest | clearing, stumps | 6-20 | -- | night | ignore |
| Stumpowl | forest | floor, hollow | 1 | -- | dusk, night | ignore |
| Sapweaver | forest | trail, hollow | 1 | -- | all | stalk |
| Rootcrawler | forest | loam, deep | 1 | -- | all | stalk |
| Thistlehog | forest | edge, floor | 1-2 | -- | dusk, night | defend |
| Grovebearer | forest | deep | 1 | -- | all | ignore |
| Strider | canyon, forest | upland | 1-2 | -- | dawn, day | Stridekit flee, Strider stalk |
| Glintshoal | surface | stream, lake, gravel | 8-30 | -- | all | flee |
| Pebblefin | forest, canyon, snow | gravel, stream, pool | 1-4 | -- | all | Pebblefin flee, Weirpike defend |
| Paddlebill | surface | lake | 4-12 | -- | dawn, day, dusk | flee |

`surface` is every biome above ground; `all` is every hour.

## Proposed here, for the creatures stream

The roster's Life column gives the place for every family but often not the hours, the numbers or the reaction. These fill the gaps; the creatures stream may adopt them into the roster or replace them.

- **Hours:** the roster gives Bowerstag dawn, Greymane, Foxmoth and Emberwick night, Stumpowl and Thistlehog dusk. Proposed: dusk added to Bowerstag, Greymane and Foxmoth, night to Stumpowl and Thistlehog; every other family's hours in the table.
- **Groups** not in the roster: Bowerstag herds of 3-8; Puffcap 1-3; Bristleback sounders 3-6, led by an Ironhide; Foxmoth 1-4; a Weirwright lodge of up to 3; Emberwick swarms of 6-20; Thistlehog 1-2; Glintshoal shoals of 8-30; Pebblefin 1-4; Paddlebill flocks of 4-12. The roster gives Greymane 3-6 and Strider pairs.
- **Reactions** not in the roster: every one except Bristleback's (charges when cornered, as Ironhide's defend), Thistlehog's (rolls up, defend), Stumpowl's (passes for a stump, ignore) and Glintshoal's (parts around you, flee). Where stages differ, the young flee and the grown hold or hunt, except Greypups, who stalk with their pack.
- **Grounds** read into the Life text: Bowerstag at clearing edges as well as in them; Greymane on game trails; Foxmoth in hollows (its egg site) and at edges where night flowers grow; Rootcrawler in the deep forest as well as soft loam; Sapweaver in hollows.
- **The strider in the forest** is bible §6 ("canyon and forest uplands"); the roster has it on canyon rims only.

## Open questions

- **Season.** Emberwicks swarm on *summer* nights; nothing in the game keeps a season yet, so they swarm every night.
- **A ground per stage.** Ground is per family; stages sort within it by the spawn rule's level roll, not by data. If a stage needs ground of its own (Weirpike only in pools), the table grows a column.
