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
| canyon | wild-west mining camp | lode plus terrain (Gold Rock), settler plus claim (Boone Diggings), Spanish pairs with gender agreement (Sierra Seca) |
| jungle | CV syllable runs and canopy compounds | Maula, Vinelanding, Tapirfall |
| swamp | French bayou and fen English | Beaulac, Fleurrive, Heronness, Reedfen |

Sample towns (seed 20260824, eight per biome):

- forest: Glennans, Fernhurst, Lowbrook, Dunellen, Alderham, Caerkerris, Yewden, Penwen
- snow: Langli, Djupvatn, Eirikfjord, Langhaug, Haldheim, Ørnfoss, Sigrhaug, Isfjell
- desert: Dar Noor, Salabad, Nasir, Dar Yasmin, Rimat, Ain Karam, Samaur, Wadi Hamra
- canyon: Cinder Rock, Garrett Crossing, Piedra Negra, Powder Crossing, Sierra Seca, Lone Pass, Tucker Bend, Iron Bluff
- jungle: Tapirfall, Vozoimu, Yaora, Emberbend, Mieli, Rakoani, Zuua, Mistfall
- swamp: Lacfort, Beaulac, Heronmoor, Lacroux, Peatham, Pontville, Sedgepool, Beaurive

### Settlement names

Each nonhuman settlement is named by `nameSettlements(sites, { seed, taken })` (in `planWorld`, right after `siteSettlements`): `mulberry32(hash32(seed, 4423, index, attempt))`, the same redraw rules as towns plus a 12-letter cap, unique against every town and every other settlement. An unknown people throws. `unpackWorldPlan` throws "re-bake it" for a settlement with no name. Grammars live in `PEOPLE_GRAMMAR`, with letters and parts in `PEOPLE_STYLE` (read by the gate):

| people | feel | built from | samples |
|---|---|---|---|
| Leafkin | quick, chirping | CV syllables (ti, pe, ki, re, si) plus tik, pee, sek, lit, nix, pel | Kisipel, Netee, Reretik |
| Windsworn | hard, avian | onset plus vowel plus sk, rr, th, kh (25% a perch word: Spire, Aerie, Crag, Eyrie) | Crikh, Thiisk, Criisk |
| Mirefolk | slow, doubled consonants | slow vowels plus moth, lum, oom, mere, vull, woth | Ahmvull, Ummothwoth, Nellmahmoom |
| Bonewardens | heavy | Grim, Hall, Dorn, Varr plus hold, thal, garn, rok, mund | Varrmund, Korrmund, Dornvarr |
| Rememberers | hushed | shu, hu, nu, mu plus uum, meth, leh, shen, num | Numunum, Muoleh |

Humans mostly do not know these names. No signpost ever shows one, and a townsperson's hearsay never says one (see Hearsay). The settlement's own speakers say it: a people speaker is `<name> of <home>` and the greeting in `quests/places.js` reads "<name> of <home> speaks to you." (A Rememberer is silent before the door opens, so the gate does not test the home name for them.)

### Saves

Quest text in a save embeds town names. `PocketHost.save()` writes `townNames: 1`. A save without that field was written under the retired Nordic-compound generator (`retiredTownName`, frozen in `migrate-town-names.js`); `restore` rewrites every retired name in the quests text to the town's current name in one whole-word pass. A save from a newer version throws. Two retired names that collided across towns resolve to the last town; the gate counts such clashes.

## Exit signposts

Every street out of every town ends on a road, and one signpost stands there (`RoadRoutes.exits()`), 3.4 m to the right of the street's end. It carries up to four arms: the three nearest towns first reached by road from that exit (never through another town), then one `Hermitage` and one `Labyrinth` arm when a trail to such a place leaves a road reached from that exit, nearest first. Each arm points down the road as it leaves the street's end (`bearingAt`, read 15 m along from the road point nearest the street end), so the arm's bearing is the road's, not the street's.

`Signposts` draws every sign, fork and waymark alike, as one mesh on one material whose map is one canvas atlas with a cell per distinct label (plus stone and timber), so the whole layer costs one draw when any sign is within 60 m and none otherwise. The town draw spots in `check-draw-budget.mjs` are unchanged by it.

## Routes and directions

`RoadRoutes` joins each labyrinth and hermitage trail chain to the road it ends on (`dests[].join`: the way, metres along it, and the side the trail leaves on when travelling the way from its `a` end). `routesFrom(town)` runs a Dijkstra from the town's ports that never passes through a town, and returns each destination within 1500 m with the forks on the way (nodes of degree 3 or more, the compass direction taken and the town that way leads to) and the final side. `plan` turns a route into the exit's compass direction, the forks, the side and the distance rounded to 50 m.

`RoadRoutes.trace(index, route)` samples the walked route every 10 m (`ROUTES.sample`) plus 800 m of the way past the turn-off (`ROUTES.ahead`), marking samples on a bridge as `river` or `lake` (from `roadPlan.crossings`), and returns `{ samples, joinS, ahead, end }`. `plan` also returns `total`, the whole route length.

### Who speaks

`PocketHost` makes a townsperson give directions (`_directions`) on about 30% of conversations that have nothing else to say (`DIRECTIONS_PERCENT`), chosen per person and epoch by hash. It picks among the three nearest routes and never a labyrinth in `labyrinthLoot` (hermit routes always qualify). The line ends with the `talk-point` gesture aimed at the road out of town. With no fresh route, or on 35% of rolls (`HEARSAY_PERCENT`), and when a nonhuman settlement lies within 2600 m (`HEARSAY_M`), the speaker gives hearsay instead.

### Hearsay

Humans refer to a settlement by people and rough geography, never by name: "There is talk of a tribe of Leafkin north of here, on the other side of the mountain, maybe half a day's walk off." The compass direction is from the town; "on the other side of the mountain" is said only when the straight line rises 60 m (`RIDGE_M`) above both ends somewhere from 100 m in (checked every 25 m), otherwise a country phrase for the settlement's biome ("out in the forest"). The distance is the straight line times 1.3, as walking time. The gesture points at the settlement.

### Walking time

Distances are said as walking time, never paces. The assumed pace is `WALK_M_PER_MINUTE = 1.5` m per world minute (one real second), so 90 m an hour; the island's longest route (1500 m) is most of a day. `walkTime` reads the band nearest on a log scale: 0.5 h "a short walk", 1 "an hour's walk", 2 "a couple of hours' walk", 4 "half a morning's walk", 6 "a quarter day's walk", 12 "half a day's walk", 18 "most of a day", 24 "a full day's walk", and over 30 "more than a day's walk".

### Geography cues

`readRoute(trace, terrain)` in `talk/geography.js` reads the cues from the samples and the `terrain` queries `{ height, wet, biome, corrupt }` (null in fixtures, then no ground cue is voiced). Thresholds are in `GEO`. A speaker mentions at most three sentence cues (corruption is never dropped); the border and climb clauses ride on the turn-off clause.

| cue | true when | said as |
|---|---|---|
| slope | road net rise or fall to the turn-off >= 20 m and >= 60% of its 50 m stretches move that way | "uphill most of the way", "downhill" |
| climb | trail past the turn-off changes >= 12 m (hill) or >= 30 m (mountain) at grade >= 0.07 | "heading up the mountain", "climbing a hillside", "dropping away down the slope" |
| water | a sample on a river or lake bridge, or wet ground | "crosses a river" (river bridges only; lakes say "the water") |
| border | the road stays 5 samples in a new biome before the turn-off | "just past the border into X" or "<walk time> after the border into X" |
| tooFar | within the way ahead (800 m) a different biome, a town or a bridge lies >= 40 m past the turn-off | "if you get to X, you went too far" |
| corrupt | a sample (every third) within 80 m of corruption | "mind the corruption" |
| night | the route passes a biome of danger tier >= 3 or corruption | "not a road to take at night" |

The speaker's attitude comes from the kind of place (`PLACE`: intro and attitude lines for labyrinth and hermit, the attitude dropped when three cues are said), and four manners (`MANNER`) add an opener and a closer. The wording is picked by the roll.

Skipped, with reasons: wild-creature levels (not available to the speaker, so the biome danger tier and corruption stand in for "dangerous at night"); a too-far landmark past the next fork or past the way's end node (only the same way ahead is traced); corruption spread (the live grid is read, no forecast); "river" for lake crossings (not true).

### Gate

The gate follows every plan on the raw road graph (exit by compass, each fork by compass and town) and checks it ends on the way the trail leaves from, on the stated side. It then sweeps every route of every town and asserts each cue's wording against the terrain it claims (24 wordings: slope, climb, water, border, tooFar, corrupt, night, plus walk-time bands), hearsay (no name, true direction, ridge truth), settlement names (unique, in style, pronounceable, deterministic, per-seed sets, never on a sign) and the locals' greeting.
