# Villages: what each one looks like, and why you remember it

The working doc for rebuilding every village's look. Rulings live in [00-requirements.md](../00-requirements.md) (Art: "Towns: the vivid thing first", "Buildings have character", "Shops are recognisable everywhere"; World: "Village buildings"); this file holds the ideas and where each stands. Nothing here is decided unless it cites a ruling. The villages now in the engine are described in [dwellings.md](dwellings.md) and `design/32-towns.md`.

## The method

One small step at a time, each waiting for Topher: ideas in text, then concept art, then he picks which houses become meshes, then placement.

| Village | Stage |
|---|---|
| Human, forest | picked from concept art v2; the inn, the four shops and the nine houses are meshed and approved (2026-12-19) |
| Human, snow | picked from concept art v2; the inn, the four shops and the nine houses are meshed and approved (2026-12-19) |
| Human, swamp | picked from its own concept art; the inn, the four shops and the nine houses are meshed and approved (2026-12-20); the boardwalk they stand on is not built ("The swamp" below) |
| Human, jungle | picked from its own concept art; the inn, the four shops and the nine houses are meshed and approved (2026-12-20) |
| Human, desert | picked from its own concept art; the inn, the four shops and the nine houses are meshed and approved (2026-12-20) |
| Human, canyon | picked from its own concept art; the inn, the four shops and the nine houses are meshed and approved (2026-12-20) |
| Leafkin | all eleven buildings picked, each with its own picture to mesh from ("The Leafkin picks" below); all eleven are meshed, built and shipped, windows lit; their twelve props are shipped (`props/list.md` "Leafkin") |
| Bonewardens | three looks drawn from its own concept art, awaiting Topher's pick ("The Bonewardens" below) |
| Windsworn | woven teardrop nests: the 13 buildings and the buttress are picked and meshed; no placer yet ("The Windsworn" below) |
| Rememberers | five looks drawn from its own concept art, awaiting Topher's pick ("The Rememberers" below) |
| Mirefolk | nine homes and four shops picked, the husks of giant beasts; inn and hatchery drawn, awaiting Topher's pick ("The Mirefolk" below) |
| Everything else | ideas in text |

Art: `tools/concept/villages-desert.json`, `villages-canyon.json`, `villages-jungle.json` and `villages-swamp.json` (FLUX 3.1), `villages-leafkin.json` (FLUX 3.1 and Nano Banana 3), `villages-bonewardens.json`, `villages-windsworn.json`, `villages-rememberers.json` and `villages-mirefolk.json` (FLUX 3.1), `villages-v2.json` (forest and snow, gritty 3D look, made to be meshed) and `villages-v1.json` (hand-drawn look, kept), each output in `../art/` under its own name; browse them all from `../art/index.html`, which links a page for each. Each building to be meshed first gets a picture of its own, redrawn from its crop of the lineup with any fix asked for (`tools/concept/villages-mesh.json`), because the mesher reads one building per image. View the meshes in `/models.html` on the dev server.

## The picks

Topher's, forest and snow 2026-12-16 from the v2 lineups, swamp, jungle, canyon and desert 2026-12-20 from the `swamp-thatch-`, `jungle-woven-`, `canyon-hoodoos-` and `desert-tents-` ones, counted left to right without the mannequin.

| | Forest | Snow | Swamp | Jungle | Canyon | Desert |
|---|---|---|---|---|---|---|
| Houses | `forest-houses-a` 1, 2, 3, 5; `-b` 2, 3; `-c` 1, 2, 3 | `snow-houses-a` 1 to 5; `-b` 1, 2; `-c` 1, 3 | `houses-a` 1 to 4; `-b` 1; `-c` 3, 4; `-d` 1, 3 | `houses-a` 1, 3, 4; `-b` 1, 3; `-c` 3, 4; `-d` 2, 3 | `houses-a` 1, 3, 4; `-b` 4; `-c` 2, 3; `-d` 1, 3, 4 | `houses-a` 1, 3, 4; `-b` 1, 3; `-c` 2, 4; `-d` 2, 4 |
| Inn | `forest-inns` 1 | `snow-inns` 3 | `inns-b` 1, its lantern sitting on top of the highest tower | `inns` 2 | `inns` 1 | `inns` 1 |
| Enchanter | as drawn | as drawn | `enchanter` 3 | `enchanter` 3 | `enchanter` 3 | `enchanter` 1 |
| Alchemist | as drawn | as drawn | `alchemist` 2 | `alchemist` 2; its pot and pipe need not join up, since both go into the roof | `alchemist` 2 | `alchemist` 3 |
| Trading post | add a front door beside the awning | as drawn | `trading` 3 | `trading` 3 | `trading` 3 | `trading` 3 |
| Creature handler | larger, without the pen | slightly larger, without the pen | `handler` 1 | `handler` 3 | `handler` 1 | `handler` 1 |

### The Leafkin picks

Topher's, 2026-12-29, from `villages-leafkin`.

- **Houses:** `leafkin-houses-a` 1 ("passable") and 3 ("great"); `leafkin-houses-b` 1, 2, 4 and 5 as drawn, and 3 as one taller stump, not two logs stacked (`leafkin-kettle-house`). `-a` 2 has no doorway, 4 no interior and 5 no door.
- **Trading post:** as drawn in `leafkin-shops`. **Alchemist:** as drawn there, with its giant mushrooms sprouting from the walls, not standing beside it.
- **Elder's hall:** `leafkin-elder-hall` 2, the bell held in the branches.
- **Inn:** `leafkin-inns` 3, the twisting stump in three tiers with a copper kettle room.
- **Pictures to mesh from:** `tools/concept/leafkin-mesh.json`, one per building, each `heightM` set so that its door leaf is 1.2 m.
- **Style:** the human village houses' look, mildly cartoonish with clearly separate colours. FLUX 3.1 reaches it when a clean finished picture goes along as the style reference and the prompt describes the building in words; words alone leave it glossier, with busier leaves (`leafkin-style-tests`). It copies whatever the reference holds: a gritty picture brings its ivy, twigs and rope, and a kettle in the reference turns a still into a kettle. So the reference is a clean building with no props on it, such as `leafkin-face-house`.

## What makes a village vivid

- **One odd idea**, sayable in a sentence, that no other village has.
- **An outline of its own**: recognisable as a black silhouette, which is also all a far card shows.
- **One accent colour** no other village uses.
- **One landmark building**, the inn, plus the shops and the house designs (nine for each biome) repeated to make the 8-20 (how repeats are disguised: 00 "Nine house meshes").
- **One world**: human villages differ by biome but are one culture. The shared thread is crooked hand-built houses, warm amber windows, the same shop signatures, and now and then a piece of salvaged shipwreck. The wreck pieces are seasoning: not every building is nautical.

## Shops

Every human town has an inn and a trading post; the alchemist, enchanter and creature handler are dealt per town, and every biome has each (`systems/economy.md` "In the towns"). There is no blacksmith.

Each shop takes its village's shape and materials, and adds the same signature in every biome. The signature is Topher's (2026-12-16), and so are the glows (2026-12-20). Each sign is a post at the shop's door, the same in every biome ("Town props").

| Shop | Signature | Glow at night | Sign |
|---|---|---|---|
| Inn | wide 2-3 storey footprint like a lodge, the second storey garrisoned out past the ground floor, a tower out of the roof with a lit lamp at its peak | candlelit yellow windows, and the lamp | frothing tankard |
| Trading post | a red-and-white striped awning beside the front door | candlelit yellow windows | tied sack |
| Alchemist | a copper potion-maker's still | candlelit yellow windows | round flask |
| Enchanter | purple crystal | candlelit yellow windows; the purple glows slightly | cut crystal |
| Creature handler | a barn's bent (gambrel) roof, big double barn doors in front, larger than a house; a procedural fence pens the side or back | candlelit yellow windows | sketched creature |

Where a nonhuman people has the same trade, it keeps the signature and the emblem and makes them its own way. The Rememberers have no light, so theirs read by shape and touch alone.

## The ideas

| Village | The odd idea | Outline | Accent | Landmark |
|---|---|---|---|---|
| Human, forest | Crooked stacked timber houses of one to three storeys, grown together with the trees | leaning, every height different | mustard | a large central inn, statelier than its neighbours and just as ramshackle |
| Human, snow | A-frame log cabins, nearly all roof, with a mild viking streak and a chimney on each | steep wedges | red trim | a long hall of an inn with a crooked beacon tower |
| Human, swamp | A whole village up on one rickety boardwalk over black water | low, shaggy thatch humps and sags | plum doors and shutters (proposal; colours are open) | a tall inn with two storeys under thatch and a lantern tower |
| Human, jungle | Roofs made of a few gigantic plantain leaves ("The jungle" below) | swooping leaves with curling tips | coral-red zigzag bands on pale matting | an inn under leaves the size of boats, with a bamboo-cornered tower |
| Human, canyon | Striped stone drums, each under one gigantic balanced slab ("The canyon" below) | fat drums under tilted, craggy slabs | bone-white door and window frames | an inn of several drums under overlapping slabs, with a lantern tower |
| Human, desert | Traders' great tents, pitched for good ("The desert" below) | sagging, sweeping peaks, each with a brass ball | indigo and cream stripes | an inn like a grand pavilion with a lantern tower |
| Windsworn | Round-bottomed woven nests on the cliff's edge, cradled by rough timber buttresses ("The Windsworn" below) | knotted teardrops over the drop | rust-red hide bands | the great roost, with wooden vanes fanned like a wing |
| Mirefolk | Homes in the empty husks of giant dead beasts, insects, crabs and more, half sunk in the ground ("The Mirefolk" below) | low, broad, half sunk | eggshell teal | the hatchery |
| Bonewardens | Snowy mounds with horns for chimneys and flowers on the roof | mounds and horns | wildflowers | a hall entered through a giant ribcage |
| Leafkin | Crooked giant tree stumps under leaf and forest-litter roofs, with stolen human things built in (00 "Leafkin villages stand in the world, in giant stumps") | lumpy hats | stolen brass | the elder's hall under a stolen village bell (proposal) |
| Rememberers | Melted black stone full of holes, no lit windows | dripping wax | violet grooves | a giant stone listening horn |

Notes from Topher (2026-12-16):

- **Forest:** he loves the v1 houses' look but wants more variety of height and width. Favourite inn: v1's first, the many-gabled coaching inn.
- **Snow:** v1's `snow-houses-b` is "much more distinctive and interesting" than `-a`; the hat roof is out. Favourite inn: v1's third, the long hall with the beacon tower.
- **Creature handler:** the v1 ears are out.

## The swamp

Ruled (00 "Human swamp villages stand up out of the swamp"): ramshackle huts under shaggy, mossy, curving thatch, standing on a raised boardwalk over the water; the Mirefolk live on the ground or dug into it.

**The frame.** A few crooked posts, a plank section, a flight of steps and a lantern post, repeated and merged into the village's one mesh, so they add triangles and no draw call. They are modelled or built in code, not generated with a house, since the mesher loses thin parts. So each house is meshed alone: a flat bottom, its door at floor level, no posts, steps or porch, and the plants and pots at its foot left out of the picture that is meshed.

The unpicked `swamp-thatch-` designs and the other swamp sets (`swamp-deck-*`, `swamp-fleet-*`, `swamp-sinking-*`, `swamp-stump-*`, `swamp-blend-*`) are kept as art only.

## The jungle

Ruled (00 "Human jungle villages are light"): walls of flat, pale, woven palm matting crossed by coral-red zigzag bands, between fat bamboo poles, under roofs made of nothing but a few gigantic plantain leaves laid flat down the roof and folded over the ridge, at most one thick tip curling at its end. No fronds stick up out of a roof. A jungle village stands on firm, gently sloping ground in a clearing above a cove, so its houses need no frame.

The weave and the zigzags are paint on flat panels, so they cost no triangles; the leaves, and their tips above all, have to stay thick to survive the mesher.

**Prompting the leaves.** "Plumes", "crown", "ring of leaves" or the name of the plant make the image model draw a palm tree growing out of the roof. Describe a leaf as a thick slab laid on the roof slope like a blanket, and say the background above the roof is empty.

The lineups are `jungle-woven-houses-a` to `-d` and `jungle-woven-inns`, `-trading`, `-alchemist`, `-enchanter` and `-handler` in `../art/villages-jungle/`, with the whole village in `-town` and `-walk`. The other jungle sets there (`jungle-hut-*`, `-bloom-*`, `-leaf-*`, `-parasol-*`, `-beak-*`, `-ruin-*`) are kept as art only.

## The desert

Ruled (00 "Human desert villages are great striped tents, and stay simple"): the tents look like fabric, with window frames and doors in them. The story, not ruled: the first families were traders who pitched their tents by the water and never left. Each building has a tent's sagging, sweeping outline, one to three peaks with a pole stub and a brass ball, broad sun-faded stripes of indigo and cream, terracotta showing along the foot, and an indigo plank door where the flap is pulled back.

**Simple.** A home has one door and few windows, and no building has outside stairs. So that it meshes, the cloth is drawn as a thick shell: the flap beside the door is a fat fold of the wall, and there are no ropes or guy lines. The meshes read more like hardened plaster than cloth, so the wind ripple ("What an idea must survive") matters most here.

The lineups are `desert-tents-houses-a` to `-d` and `desert-tents-inns`, `-trading`, `-alchemist`, `-enchanter` and `-handler` in `../art/villages-desert/`, with the whole village in `-village`. The unpicked designs, the other desert sets there (`desert-blocks-*`, `-globes-*`, `-horns-*`) and `desert-tents-houses` and `-shops`, the first sketches, are kept as art only.

## The canyon

Ruled (00 "Human canyon villages are striped stone drums under giant balanced slabs"): fat, bulging round walls banded in red, ochre and cream stone like the cliffs, bone-white frames round doors and windows, and one gigantic, craggy, tilted slab of plum-brown rock balanced on top.

Two things to judge in the game, against real cliffs: whether the houses stand out from rock of the same colours (the cream bands and white frames are there for that), and whether the slabs read as rock and not as mushroom caps (so they stay craggy and broken-edged, never smooth or domed).

The lineups are `canyon-hoodoos-houses-a` to `-d` and `canyon-hoodoos-inns`, `-trading`, `-alchemist`, `-enchanter` and `-handler` in `../art/villages-canyon/`, with the whole village in `-village`. The unpicked designs and the other canyon sets there (`canyon-claim-*`, `-fronts-*`, `-works-*`, `-canvas-*`) are kept as art only.

## The Bonewardens

Nothing here is ruled. Three looks are drawn, each as five houses and a whole village (`../art/villages-bonewardens/`); Topher picks one, or none, before the shops, the inn and the hall are drawn. The village may stand in a hollow inside the mountain, whichever look wins (`../35-hollow.md`, a trial). Topher is iffy on `sleepers`: these people worship giant creatures, so a house must never read as a gutted one.

| Look | The odd idea | For | Against |
|---|---|---|---|
| `sleepers` (Claude's pick) | Every house is a huge shaggy beast asleep in the snow, and its horns breathe | an outline nobody else has; the houses look like the people in them; a smooth mound with fat horns is cheap to mesh, its fur painted on | the fur must not mesh as spikes; one drawn house has eyes, which may be too much |
| `ice` | Domes of glacier ice with flowers frozen in the walls | the brightest colour in the snow; true to "this roof is ice" (`../systems/talk-material.md`) | the flowers came out painted on, not frozen in; igloos are the expected answer; light through ice has to be faked |
| `crags` | Each house is a hollow crag with a flower garden climbing round it | closest to the bible's halls in the rock | the art gave them outside stairs and upper doors, which the desert dropped (00 "Human desert villages are great striped tents"); lost against real cliffs; near the canyon's rocks |

**What any of the three keeps:**

- **Built for giants.** Doors are 3.4 m, so you feel like a small child: the Leafkin's joke turned round. Homes are 6 to 11 m tall.
- **Not the human snow village.** No logs, no red trim, no A-frames, no dragons. Theirs is grey, bone and frost blue, and the flowers are the one loud colour.
- **Warm without fire.** Fire is a danger in their halls (bible §5), so the village sits on hot springs. The warm ground melts the snow, which is why flowers grow where nothing should, and the horns are vents for steam, not chimneys for smoke. The amber in the windows is jars of glowing flowers, not candles.
- **Hushed and kind, not a joke.** Slow, old, tended. No bells: they are the Hush.

**The sleepers, if picked:**

- **The story:** a Bonewarden house is made to look like a warden at rest, and to live in one is to keep it company. Each spring the family hangs a new garland on its brow; a house with a bare brow is in mourning.
- **Homes (nine):** the five drawn, plus four with new outlines: one on its side with a paw over its door, two back to back, one nearly buried with only brow and horns showing, one old one worn bald with its stones showing.
- **The great hall (landmark):** the largest mound, entered through a giant ribcage, where the wardens' bones lie and the eldest sits.
- **Guest house (inn):** a mother beast with her young tucked against her as the guest rooms, a lit lamp between her horn tips, and one human-sized door cut into the big one.
- **Trading post:** the red-and-white awning hung from horn to horn over the door.
- **Flower still (alchemist):** the copper still sunk in its back, one horn a copper pipe; it deals in flower draughts.
- **Creature handler:** a long mound with big double doors in its flank. They see ordinary taming as natural, so they would keep one. No enchanter: cutting Pockets is not their craft.
- **Props:** the steaming pool with its stone rim, flower beds, a bone arch hung with garlands, a rune stone, giant clay flowerpots, a stone bench you have to climb, jars of glowing flowers for lamps, a shrine with a bound bone and snowcandles, a horn-post fence, a row of combs for the houses' fur.

## The Windsworn

Ruled (00 "Windsworn villages are woven nests on the cliff's edge"): woven teardrop nests with round bottoms, on the sides of cliffs, each door a full oval with no flat sill, flush with walkable ground, the inside round-bottomed too, the belly cradled by rugged wood buttresses. No planks and nothing hanging for now. No enchanter and no creature handler. The rest is proposal. The buildings were picked from the `windsworn-oval-*` lineups in `../art/villages-windsworn/`, whose other looks are kept as art only, and drawn one by one for the mesh in `tools/concept/windsworn-mesh.json`.

**The look:** pale straw basket weave painted on a smooth, solid shell; fat bands of rust-red hide; thick slate-blue rims on doors and windows; a bent neck ending in a knot. A door's opening is about 2.5 m tall, since a Windsworn stands 2.1 to 2.3 m, which makes a home 9 to 13.5 m from its round bottom to its knot.

- **Nothing is shut.** Freedom is their highest value, so every doorway stands open. No latched doors, fences, pens or cages. A tied-back hide curtain hangs in every house's doorway. Behind each door and perch hole a dark room opens out and fades to black (`openings`, `design/43-remesh.md` "Repairs to the generated mesh"), since the house itself has no modelled inside.
- **Nothing is heavy.** Stone is the weight that keeps a wing on the ground, so they build in straw, hide and wood, and own only what can be carried up a crag. That sets them against their neighbours, the human canyon's stone drums under slabs.

**Where the houses stand.** Each house sits just outside a cliff's edge, its back over the drop and its door toward the land, the lowest point of the oval level with the rock. So the placer needs a stretch of rim with level ground behind it and a sheer face below, and the rim of the door must sink into the rock enough that no gap shows. A room you can enter is a scene of its own, its floor a shallow bowl you walk down into, gentle enough for the walker's step, and furniture needs a level spot or a shape that sits in the curve (proposal). From the canyon you see only backs, so each back needs a lit window or two. `windsworn-nest-village` has the cradles right but its doors have flat sills and face the drop, and half its houses stand on the flat top: ignore all three.

**The rugged wood buttress:** a thick, rough-hewn beam, a prop of its own. Three or four per house jut diagonally up out of the rock and meet under the belly. One shape (`windsworn-buttress` in `town-props-mesh.json`: 4 m, 100 triangles, 128 px), turned and scaled, merged into the village's mesh, its foot buried in the rock.

**The buildings:**

| Building | Mesh | What it is |
|---|---|---|
| Homes (eight) | `windsworn-flop-house`, `-hook-house`, `-twin-house`, `-bud-house`, `-patched-house`, `-gourd-house`, `-waist-house`, `-gale-house` | low and fat; tall and hooked; two drops grown together; a small room budding from the shoulder; mended with hide patches; a three-storey gourd; an hourglass; blown over by a gale |
| Guest roost (inn) | `windsworn-inn` | one great nest with four little guest rooms budding from it, the lantern standing on the tip of its neck |
| Barter ledge (trading post) | `windsworn-trading-post` | twin drops, the red-and-white awning over a shuttered hatch. They trade with no other people, so it opens to you only with trust |
| Alchemist | `windsworn-alchemist` | the copper still, its pipe running into the neck |
| Great roost (landmark) | `windsworn-great-roost` | the elder's, on the highest point: three drops with painted wooden vanes fanned like a wing. The seep map is on its inner wall |
| Open perch tower | `windsworn-perch-tower` | below |

**The open perch tower** stands where a human town has its creature handler: a tall nest with four open round holes, a thick bare perch beam jutting from each. Real wildlife flies in and out and lands on the beams (ruled), by its own will, with no door, cage or keeper; no bird is part of the mesh. The falconer who keeps no birds lives at its foot (proposal).

**Never ask for the enchanter or the handler.** One makes Pockets and the other pens creatures: `../systems/talk-material.md` "What you never ask the Windsworn".

**Props:** the buttress, perch posts, a wind vane, bound-feather streamers, a rack of long spears, rope coils, a clay water jar, a sentinel's lookout perch.

## The Rememberers

Ruled: their villages stand deep in caverns (00 "The Rememberers' villages are deep in caverns"). The rest is proposal. Five looks are drawn, each as four houses and a whole village (`../art/villages-rememberers/`); Topher picks one, or none, before the shops and the landmark are drawn.

| Look | The odd idea | For | Against |
|---|---|---|---|
| `hanging` (Claude's pick) | The village hangs from the roof like stone fruit, each house narrowing to a small foot at the floor | could stand nowhere but in a cave; tall, top-heavy outlines nobody else has; smooth and solid | each stalk has to rise into the dark (below); the village view lifts some feet off the floor, and a built one must touch it |
| `shells` | Coiled stone shells, one groove winding from the door to the heart, the family's story read by hand as you walk in | the best tie to memory; the clearest shapes; easy to mesh | says seaside before it says cavern; the Mirefolk live in shells too |
| `knots` | Each house is a giant knot of stone rope, like the knotted cords they keep records in | nobody else has it; fat smooth tubes mesh well | low and alike from afar, near to balls of yarn; the densest grooves, so the most paint to keep sharp |
| `mourners` | Bowed stone figures with the people's own domed head, a curtain of tentacles parted round the door | nobody could mistake whose it is | came out as octopuses, with holes that read as eyes: comic for a people in grief; same idea as the Bonewardens' `sleepers` |
| `wax` | Burned-down candles, for a people who hate flame | the irony; the idea in the table above | why would they build candles; the least strange outlines, near to ruined towers |

**What any of them keeps:**

- **Not the Old Ones.** Theirs is cut in planes with a few huge angular runes; this is rounded, with fine concentric grooves like a fingerprint. The echo is a dark, faceted Old Ones' piece set into a wall here and there, its runes dead.
- **Blue-charcoal stone, never black.** The people are the only true black, so they show as holes in the picture with two violet eyes.
- **No windows, no lamps, no flame.** Round black holes in the walls are for listening. Cords with dull red tassels hang by each door and say, to the hand, who lives there.
- **Doors** are 2.2 m, and homes 5 to 12 m tall.
- **A still black pool** in the middle, houses in a ring round it, and grooves in the floor leading from door to door for feet to follow.

**Seeing without light.** The grooves glow the violet of their eyes, so the village is drawn in lines on the dark. The idea to try: the stone answers sound. At rest the grooves are faint; a footstep, a voice or a knock sends a ring of brightness out through them. You see by making noise, and here being heard counts as being seen (`rememberers.md`), so every look round costs you something. It should cost no draw call: the grooves are a mask in the map's alpha, as the windows are, brightened by distance from the last sound.

**Arriving.** Glowing mushrooms light the caverns on the way down, and the Rememberers weed them out. Where the mushrooms stop, you are at the edge of the village. Torches and Fire creatures are put away there, since light is an act of war.

**The hanging houses, if picked:**

- **The story:** they build downward because the roof is the part of the world that has not fallen. A house starts as a knob of stone overhead and each generation adds a ring below, so the oldest memories are highest and the door is the newest thing in it. One that never reached the floor belongs to a family that ended.
- **The stalk** is a plain tapering tube built in code and merged into the village's mesh, so the generated house keeps its texels. The roofs of great caverns are 40 to 70 m up (`design/39-caves.md`), so it either runs all the way or the village takes a side chamber with a lower roof.
- **Homes (nine):** the four drawn, plus five with new outlines: twins sharing one stalk, one bent like a gourd, a broken one mended with cord, a wide squat bell, a slim one joined to a pillar rising from the floor.
- **The listening horn (landmark):** a giant stone horn hanging with its mouth over the pool, where the elder hears the whole cavern and tells the truth about the keystone.
- **The hall of cords:** the largest drop, its inside hung with the people's records. The heretic scholar works here.
- **Shops:** the Rememberers trade with no one (`../systems/trust.md`), so none until they trust you. Then a guest house and a trading post, their signatures carved in relief, with no lamp and no lit window.
- **Props:** a cord rack, a tablet stand, a row of stone chimes, a stone bench, a rope rail at the pool, a covered jar where visitors leave their torches, a dead Old Ones' relic on a plinth.

**Open:**

- **Does their writing glow?** `rememberers.md` "Script" and the `cell` in [dwellings.md](dwellings.md) say it does, `../architecture/old-ones.md` "The Rememberers, later" says they keep nothing that glows. All are proposals. The art takes the glowing side, since otherwise the player sees nothing.
- **Triangles.** Aurora's cave gate is 120k drawn, and its systems already peak at 102k to 116k. A village of 12 houses at 4k is 48k before props, so its cavern needs plainer rock or a bigger budget.

## The Mirefolk

Ruled: they live on the swamp's ground or dug out into it, often in the carcasses of giant dead beasts, never on stilts, and their houses are the empty husks of many kinds of giant beast, insects as well as turtles (00 "The Mirefolk live on the swamp's ground or dug out into it", "Mirefolk houses are the husks of many kinds of giant"). The rest is proposal.

Each house is the hard back of one imagined giant, kin to a creature the player meets, on a fat wall of smooth mud. Only the back is left: no head, face, eyes or legs, or it reads as a live animal squatting there.

**The nine homes, picked by Topher** from `../art/villages-mirefolk/`, counted left to right:

| Picture | House (kin in the roster) | Watch for in the mesh |
|---|---|---|
| `mirefolk-husks-waters` 1 | rust crab with a loose claw (Bogcrusher) | |
| `mirefolk-husks-waters` 2 | brown turret (Bogcrusher) | plates must read as shell, not wood shingles |
| `mirefolk-husks-waters` 3 | blue curled tail (Grottoclaw) | the open loop, and the thin fan |
| `mirefolk-husks-waters` 4 | pale green round plates (Skimmerstrider) | near a Leafkin leaf roof |
| `mirefolk-husks-waters` 5 | upright plum claw (Bogcrusher) | the pincer tips |
| `mirefolk-husks-hulks` 1 | boulder-backed olive (Gorgemaw) | |
| `mirefolk-husks-hulks` 2 | green dome with black spires (Dirgetoad) | |
| `mirefolk-husks-hulks` 5 | russet spiked plates (Shardback) | |
| `mirefolk-husks-insects` 5 | three red domes in a row (Cutterswarm's ants) | |

**The four shops, picked by Topher**, each keeping its signature ("Shops"):

| Shop | Picture | Building | For the final picture (proposal) |
|---|---|---|---|
| Trading post | `mirefolk-husks-trading` 2 | rust crab, its claw beside the counter | |
| Alchemist | `mirefolk-husks-alchemist` 2 | stinger tail dripping into the copper still | purple is the enchanter's colour, so turn the tail wine-brown |
| Enchanter | `mirefolk-husks-enchanter` 2 | pale round shell cracked open on purple crystals | |
| Creature handler | `mirefolk-husks-handler` 3 | rust shield with a spiked edge, double barn doors | sharpen the bent barn roof; the third rust crab with the trading post and a home, so give it another colour |

**The inn and the hatchery** await Topher's pick. The inn is to be grandiose and many-storeyed; the hatchery is to be known at sight, the giant egg being the nearest so far.

| Picture | 1 | 2 | 3 |
|---|---|---|---|
| `mirefolk-husks-inns-grand` | blue shell skirts, two claws holding up the lantern (Claude's pick) | pagoda of stacked crab shells | boulder-backed, two low wings and a barnacled tower |
| `mirefolk-husks-inns-new` | five-storey orange tower of shell bands | three shells grown together, green, blue and cream, a horn holding the lantern | slate hall with five turrets; reads as a castle |
| `mirefolk-husks-hatchery-eggs` | one whole egg in a nest, a glowing crack round it | clutch of five eggs in a nest | hatching egg, its cap lifted off a glowing dome; the broken cap is hard to mesh |
| `mirefolk-husks-hatchery-cradles` | egg like a pearl in a gaping clam | banded tail husk curled round one egg (Claude's pick: husk and egg in one) | three eggs on a peat nest mound |

**What every house keeps:**

- **Nothing is wasted.** To the Mirefolk a dead giant is good material and living in it is good sense: no awe and no gloating. The Bonewardens, who worship such beasts, would be appalled, and that is worth a line of talk on each side. The husks are old, clean and mossy, never gory.
- **Warmth is wealth.** They are cold-blooded, so each house has a place to bask, and the best sunny bank belongs to the eldest. Frost at the door is a threat to the children (bible §5).
- **The accent is eggshell teal.** Pieces of hatched shell are pressed into the clay round each door, one for every creature the family has raised, so a rich breeder's door is nearly solid teal. Paint only: windows glow candlelit amber like everyone's.
- **Not the human swamp village.** No thatch, planks, stilts or boardwalk. Paths are trodden mud, and the paddock is fenced by a thick mud bank, not rails.
- **Doors** are 2.2 m high and nearly as wide, for the tail. Homes are 4 to 7 m tall, low and broad.
- **Eerie outside, snug within.** Shapes in the mist first, then lit windows, then a rather comical farming village.

**The village:** 12 to 20 buildings on low firm banks at the water's edge, in a loose ring round the hatchery, with the Sedgeback paddock on the wet side.

- **Hatchery (landmark):** the largest building, where the eldest breeder keeps the stud-cords and you leave an egg to hatch.
- **Basking house (inn):** wide and grand, three storeys or more, the lit lamp at its highest point.
- **Egg trader (trading post):** the red-and-white awning over the door. The keeper is the decoy who skims (`mirefolk.md`).
- **Venom still (alchemist):** the copper still; antidotes and venoms.
- **Stock barn (creature handler):** the double doors, and the paddock behind. Of all the peoples they need one most.
- **Enchanter:** the purple crystals. A Pocket is only a tool to them.
- **Props:** a rack of knotted cords on a paddock post, a moss-lined egg basket, a basking slab, a hooked staff in its stand, a feed trough of sedge, a clay brooding pot, a gaff and net rack with the net drawn flat, a lantern made from an eggshell, a wallow, a scratching post for the Sedgebacks.

**Jungle:** the same houses, with orchids and vines for moss and painted bands on the clay. The jungle has one village, so a second set of meshes is not worth making.

**On the ground:** a house is meshed with a flat bottom and its door at floor level, inside a low collar of mud that hides the join. "Dug out" is then the placer's work: it sets the house into a bank, with earth against its back and sides and level ground at the door. It needs firm ground within reach of water, which today's rule (a disc a quarter to three quarters under water, [dwellings.md](dwellings.md)) does not promise.

## What an idea must survive

- **Triangles.** 2-4k for LOD0. Solid, chunky forms with detail in the texture. Woven sticks, protruding twigs, open lattice and nets all spend the budget on holes. Nets never hang off a generated building; as decoration flat against a wall they are fine, and a free-hanging net is a procedural sheet with a tiling masked texture. So a Windsworn nest is a smooth, solid form with the weave painted on.
- **Placement and walking.** The planner has to find the ground and the player has to reach the door. Riskiest first: Windsworn (a cliff's edge, the door flush with level ground), Mirefolk and human swamp (water's edge). A house that stands on ordinary ground is cheap; one that needs special ground has to earn it.
- **Night.** Every window glows after dark (00 "Village windows glow at night"). Windows are painted one flat colour in the art; the mesher dulls them, so each building needs a mask of its panes: boxes round them in `tools/concept/night-lights.json`, and inside them the panes told from their frames by tone (`tools/props/gen/window-mask.mjs`). The lantern props have the same mask, and `src/game/world/prop-glow.js` lights them and the ground round them in the game. Carried in the alpha of the building's own map, and of its far card's picture (`src/v2/render/window-glow.js`), it costs no draw call and no texture fetch: the shader adds the mask times one shared colour and one shared number, 0 by day to 1 at night, which rises over dusk. `windowGlow` in `src/v2/render/towns.js` already lights the procedural towns' panes this way, and `render/lamps.js` bakes the windows' light on the ground into the lamp map, so no window is ever a real light.
- **Wind.** Cloth ripples slightly (00 "Fabric ripples in the wind"). Each building needs a per-vertex mask of its cloth, 0 where it is fastened and 1 at the loose edge, drawn the way the window mask is. The vertex shader moves masked vertices by a wave read from world position and time, so it costs no draw call and no texture fetch, seams stay closed, and neighbouring awnings do not move in step. `uWindDir` and `uWindStrength` in `src/material.js` already drive the plants, so cloth and trees can share one wind. An awning is only some tens of triangles after the collapse: enough for a gentle wave, and a finer one needs the build to keep more there. Far cards stay still.
- **Fine parts.** The reduction seals the mesh in cells of 1/192 of its longest side, so anything thinner than about two cells goes: on the 12.7 m longhouse that is the dragons' finer horns and teeth. A small carving that carries a building's character is best meshed on its own and merged on.
- **Turning.** A far card shows one picture from every side, the house turned 45 degrees to the right with its front and left walls showing (00 "Village buildings"), so a building seen from behind swaps to that picture at 60 m. If the swap shows too plainly once a village stands in the world: four views per building, picked by the side she stands on.

## Town props

Every prop is remade in the new style (00 "Town props are all remade in the new style"). The roster, each prop's purpose and the intent behind it are in `tools/concept/town-props-mesh.json`; review the art with comments at `/design/pocket/art/town-props.html` on the dev server (`#canyon`, `#snow` and so on show one biome's own). Every set is meshed; the canyon's, snow's, desert's, jungle's and swamp's are shipped and in their villages' kits, and the Leafkin's are shipped, with no village to stand in yet (`props/list.md`).

- **Shared or not:** a prop is shared when it is a shop's signature (signs, the handler's trough and hay, the alchemist's herb pots, the enchanter's crystals), a sign every road uses, or everyday clutter in painted wood that fits any village. It belongs to a biome when it is built in the village's own materials (well, stall, fence, gate, woodpile, lantern post) or tells that village's own story (the forest's bear statue, beehives, cider press).
- **Shop signs:** one post and board for all five shops. The board's ground colour is the shop's: inn red, trading post cream framed in the awning's red-and-white stripes, alchemist green, enchanter midnight blue, handler ochre. The board hangs along the path, so both faces show.
- **Canyon:** banded red, ochre and cream stone, bone-white trim and craggy plum-brown slabs. Its landmark is a tower of balanced stones, painted by the families; its story props are the singing stone, which hums in the wind, the loom and the bread oven.
- **Snow:** dark logs, red-painted trim, blue-grey slate and snow lying on top, with the roofs' dragons on the lantern post, sled and longboat. Its landmark is a dragon carved in river ice; its story props are the blizzard horn, blown to bring travellers home, the village stew pot, and the snowman in a viking helmet that the children built.
- **Desert:** the tents' indigo and cream stripes, terracotta clay, polished brass with round ball finials and sun-bleached timber. Its landmark is a sandstone tortoise, still painted by the village, on whose back the first family's tent came over the dunes; its story props are the caravan gong, struck in a sandstorm to call the caravans home, the dye vats where the stripes come from, and the tea table, where every trader is given tea before any talk of trade.
- **Jungle:** the houses' golden-green bamboo, pale woven matting with coral-red zigzags, giant glossy leaves edged in yellow, dark carved hardwood and turquoise accents. Its landmark is a stone rain frog in a leaf hat, who the village says sings the afternoon rain in, so they leave her fruit; its story props are the slit drum, beaten to call the village together, the sugarcane press, whose juice every traveller is given, and the crystal torches, whose light swells and fades slowly.
- **Swamp:** the houses' crooked dark timber, shaggy golden reed thatch, cushions of bright moss and faded plum paint. Its landmark is a heron statue, who watches the channel for the fishers coming home through the mist. Its lights are all glowcaps, mushrooms that glow lime, since no open flame goes near the thatch. Its story props are the fog bell, rung when the mist rolls in, the duck house, whose ducks quack a warning when something comes up the channel, the fish rack, and the owl-eyed scarecrow that keeps crows off it.
- **The old set** (`props-mesh.json`, in a photoreal style) goes one prop at a time: an old prop is deleted once a new one replaces it one for one, and until then the villages keep using it. The 6 still marked `remove` there say why and what would replace them; see them at `/design/pocket/art/old-props.html`. The grain sack stays for the wrecks' cargo and the clay jar for the forest village.

## For the town planner

- **Lived in, everywhere:** houses have yards, some fenced partly or all round, with things in the backyards as well as round the centre, so a town is a delightful, varied place to walk (00 "Towns feel lived in"; `roadmap.md` "The town planner").
- **The handler's pen:** a procedural fence round the side or back of the barn, on ground the planner keeps clear for it.
- **Loose props:** signs, barrels, crates, the bear statue and the rest ("Town props"): separate props, placed after the buildings.
- **One draw a village:** a building's map is 512 px (00 "Village buildings"), laid out as 2 x 2 pages that each wrap on their own, so the props' texture array (`town-props.js`, 256 px a layer) takes it as four more layers and the village merges into one mesh on the material the props already use.

## Open

- How the inside of a generated house is made: every door can be entered (00 "Every door can be entered"), and a generated mesh has no plan and no inside.
