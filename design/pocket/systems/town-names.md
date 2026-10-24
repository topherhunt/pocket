# Town names, exit signposts and directions

Source: `src/v2/layers/names.js`, `src/v2/layers/routes.js`, `src/v2/render/signposts.js`, `src/v2/talk/directions.js`, `src/v2/talk/migrate-town-names.js`. Gate: `scripts/check-town-names.mjs` (in `check-pocket`).

## Names

A town's name is a pure function of the seed, its index, its biome and a redraw attempt: `mulberry32(hash32(seed, 4409, index, attempt))`. `nameTowns` draws each town in order and redraws (up to 400 attempts, then throws) when a name repeats another's, holds a deny-listed word (`denied`, checked with spaces and doubled letters removed) or is not `pronounceable` (no tripled letter, at most three consonants or three vowels in a row). Names are baked into the world plan by `planWorld`; nothing else makes them.

Each biome has its own grammar in `STYLE` (an alphabet regexp plus the morphemes the gate looks for):

| biome | feel | built from |
|---|---|---|
| forest | Brittonic | Cornish prefix and root (Pen-, Tre-, Pol-), tree plus English suffix (Elmham), shade plus -land |
| snow | Nordic | head plus tail (Svart-foss, Is-vik), a personal name plus home suffix (Eirikby); keeps ø, å, æ |
| desert | respectful Middle-Eastern | Wadi, Qasr, Bir, Dar, Ain, Khor, Tell plus a colour or a virtue, or a root plus suffix (Salabad) |
| canyon | wild-west mining camp | lode plus terrain (Gold Rock), settler plus claim (Boone Diggings), Spanish pairs (Sierra Seco) |
| jungle | CV syllable runs and canopy compounds | Maula, Vinelanding, Tapirfall |
| swamp | French bayou and fen English | Beaulac, Fleurrive, Heronness, Reedfen |

Sample towns (seed 20260824, eight per biome):

- forest: Glennans, Fernhurst, Lowbrook, Dunellen, Alderham, Caerkerris, Yewden, Penwen
- snow: Langli, Djupvatn, Eirikfjord, Langhaug, Haldheim, Ørnfoss, Sigrhaug, Isfjell
- desert: Dar Noor, Salabad, Nasir, Dar Yasmin, Rimat, Ain Karam, Samaur, Wadi Hamra
- canyon: Cinder Rock, Garrett Crossing, Piedra Negro, Powder Crossing, Sierra Seco, Lone Pass, Tucker Bend, Iron Bluff
- jungle: Tapirfall, Vozoimu, Yaora, Emberbend, Mieli, Rakoani, Zuua, Mistfall
- swamp: Lacfort, Beaulac, Heronmoor, Lacroux, Peatham, Pontville, Sedgepool, Beaurive

### Saves

Quest text in a save embeds town names. `PocketHost.save()` writes `townNames: 1`. A save without that field was written under the retired Nordic-compound generator (`retiredTownName`, frozen in `migrate-town-names.js`); `restore` rewrites every retired name in the quests text to the town's current name in one whole-word pass. A save from a newer version throws. Two retired names that collided across towns resolve to the last town; the gate counts such clashes.

## Exit signposts

Every street out of every town ends on a road, and one signpost stands there (`RoadRoutes.exits()`), 3.4 m to the right of the street's end. It carries up to four arms: the three nearest towns first reached by road from that exit (never through another town), then one `Hermitage` and one `Labyrinth` arm when a trail to such a place leaves a road reached from that exit, nearest first. Each arm points down the road as it leaves the street's end (`bearingAt`, read 15 m along from the road point nearest the street end), so the arm's bearing is the road's, not the street's.

`Signposts` draws every sign, fork and waymark alike, as one mesh on one material whose map is one canvas atlas with a cell per distinct label (plus stone and timber), so the whole layer costs one draw when any sign is within 60 m and none otherwise. The town draw spots in `check-draw-budget.mjs` are unchanged by it.

## Routes and directions

`RoadRoutes` joins each labyrinth and hermitage trail chain to the road it ends on (`dests[].join`: the way, metres along it, and the side the trail leaves on when travelling the way from its `a` end). `routesFrom(town)` runs a Dijkstra from the town's ports that never passes through a town, and returns each destination within 1500 m with the forks on the way (nodes of degree 3 or more, the compass direction taken and the town that way leads to) and the final side. `plan` turns a route into the exit's compass direction, the forks, the side and the distance rounded to 50 m.

`PocketHost` makes a townsperson give directions (`_directions`) on about 30% of conversations that have nothing else to say, chosen per person and epoch by hash. It picks among the three nearest routes and never a labyrinth in `labyrinthLoot` (hermit routes always qualify). The line ends with the `talk-point` gesture aimed at the road out of town, and reads like "Head out of town to the east, then take the north road toward Nasir, and the labyrinth path will be on your left, about 250 paces on."

The gate follows every plan on the raw road graph (exit by compass, each fork by compass and town) and checks it ends on the way the trail leaves from, on the stated side.
