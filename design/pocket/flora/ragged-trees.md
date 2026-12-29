# Ragged trees

Trees whose ragged outline is cut in geometry, by the method of Aurora's two pines (`aurora-game/design/55-ragged-trees.md`). The code is `src/props/ragged/`, one file per biome group and a list in `index.js`; see them all in `models.html?batch=24`. 29 trees are built: 12 are picked for a biome (`BIOME_TREES` in `src/props/nature.js`, stage `picked`), and 17 he turned down stand under Discarded Props (`discarded` in the list); only the test wood below plants them, and none has been measured on the headset. The green sheet in that view is ground level.

## How one is made

- **Leaves are connected opaque sheets** with teeth and notches cut in their edges, so there is no alpha test up close. Only the far card is a cutout.
- **Trunks are solid, and the root crown is part of the trunk's own mesh**, as the drowned cypress has it: the trunk's flutes deepen and widen into roots toward the ground (`rootCrown` in `parts.js`, one root to a flute, each with its own turn and reach). The kapok's and pagoda tree's buttresses are the same thing, taller; the kapok's lowest two rings are `round`, six faces a root in place of two, so its root tips and the hollows between them curve; its hollows are shallow, so each root is a triangle that widens into the trunk, not a wall. Never a root stuck on as a separate piece.
- **Every foot runs on under the ground as a skirt**, 1.4 m or more under a root crown, so a tree on a slope never shows its end, and closes to a point there, so none can be seen into. All the banyan's roots run as deep as its trunk, each to a tip. The stilt mangrove's roots run 4.5 m under (`sink`), past the bed of the deepest swamp channel (4 m), for a tree with one side in deep water.
- **Covered leaves are darker.** `Tree.shadow` dims each leaf vertex by how much of the sky the other domes hide from it; the banyan, kapok and stilt mangrove use it. It is baked into the vertex colours, so it costs nothing to draw.
- **Bark is dark.** Texture tints sit around 0.45 to 0.75; only the plantain's green stem is lighter.
- **Bare limbs, stilt roots, vines and thorns are ribbons**: a crooked strip of quads, two triangles a segment, each turned about its own axis to face the camera. A root wall costs a quarter or less of what tubes would. `createPropMaterial(tex, { vertexColors: true, limbTurn: true })` turns them and lights them as if round.
- **Branches end in a point**: a limb's last half width is 0, an oak's under a dome centred over it. A thorn or fork starts no wider than the branch is there.
- **Moss is the same ragged sheet hung downward** from a limb.
- **The mossy claw is four trees in one mesh** (`moss.js`): each moss vertex says which half of the moss it belongs to (`aMoss`), each instance which halves it hides (`aMossHide`, 0 to 3), and `createPropMaterial`'s `mossHalves` folds hidden moss to a point. Full, A hidden, B hidden and bare show 992, 750, 753 and 511 triangles, all in one InstancedMesh and one draw call; hidden moss still costs its vertices. Each state needs its own far card picture (`shownIndex`). `models.html` shows the four side by side.
- **One tree is one geometry**, so an `InstancedMesh` of one shape and one draw call, and far off a 2-triangle card that spins to face her.
- **Snow lies on the outer part of each leaf sheet**, only where other boughs leave it open sky and it isn't too steep (`lying` in `snow.js`). It is painted on the two pines.
- **Painted snow** (`whitened`) adds no triangles: each vertex carries how snowed it is (`aSnow`), every leaf triangle is wound so its front is its upper side, and `createPropMaterial`'s `snow` whitens fronts only, brightest needles first so the edge breaks up along them. That is a shader program of its own, so a bare tree pays nothing for it; compile it before the first snowy tree comes into view. The card has it in the picture. Seen from below, boughs are all green. Never mirror an instance (negative scale): its snow would land on the undersides.

## What the game draws

**The mesh (LOD0), then a 2-triangle far card, then a clump card for four, fewer of either past 200 m, with a 0.25 s dithered dissolve between them** (`src/game/world/trees.js`; the distances are in `tree-swap.js`). A teleport or a fresh planting cuts instead.

- **Swap distance:** height counts in every distance here, so flying high draws no meshes. A tree swaps at 24 m x √(crown width / 6 m), the width as drawn, and back to the mesh at 0.9 of that, so a tree at the line does not flicker.
- **Three views a card** (`src/props/tree-photo.js`, `VIEWS` in `shared-cards.js`): front, right and the crown from 40° above. The back and left are the first two mirrored. The crown shows once the eye is over 20° above the card's middle, and the card then faces her fully instead of only turning about its trunk.
- **Clump cards:** four trees within 8 m of the first become one card once the nearest is 112 m off, and come apart at 101 m. Trees left over group more loosely farther off: within 14 m at 196 m, within 20 m at 280 m (`REACHES`). The tight groups are the forest's and snow's alone, the jungle groups within 22 m at 309 m, and banyans and the swamp's giants stand alone. A group short of four stays single cards. The picture is of four trees 2.6 m or less from its middle, so its card is tight. For a tight group it covers 53 to 63% less area than the four cards it replaces in the snow, and 24 to 29% less in the forest (8% less from above), whose oaks spread wide.
- **Thinning:** at `d` metres past 200, `(200/d)^1.5` of the lone trees are drawn, never under a tenth, and `(200/d)^0.7` of the clumps, never under a third (`THIN`). Each goes by its own place's draw, dissolved. What is left grows by `(d/200)^0.33`, at most 1.5 times, about its foot (`GROW` in `shared-cards.js`). On v19 the most drawn from any spot tried is about 4,600 of 32,100 trees, 2,700 of them clumps; `scripts/check-content-planning.mjs` fails past 5,000.
- **Two meshes a species:** trees at rest use a program with no `discard`, unless the texture itself has cut-outs; a dissolving tree moves to a twin mesh that has it.
- **Pictures:** 128 px, one slot each, in the one SharedCards pool every far card draws from (`sharedCardsFor`), so trees add no draw call. They take 96 slots, three each for 17 single trees, four of them the claw's moss states, and 15 clumps. Beside 512 px stills the nearest trees are a little soft with their outlines whole, and far woods look nearly the same; the one loss is the thin hanging vines of the banyan and kapok, which break into dashes. If a headset shows the softness to matter, a tall tree may take two slots as 128 x 256. That helps the two pines and the kapok (1.45 to 1.71 times as tall as wide); most others are about as wide as tall, or wider.
- **Brightness:** `CARD_GAIN` in `src/props/nature.js` holds a gain per species, set so that a card is as bright as its mesh in the same light: all are within 5%, except the white pines at 1.15 (ragged) and 1.28 (Scots). Those keep their green twins' gain, because the card is photographed level and shows more snow than the mesh seen from the ground, and dimming it only greys the snow.

## The test wood

`tools/trees/wood/headset.html` plants each biome's picks on flat ground and draws them as the game will. `?view=lineup` stands each mesh beside its card. On the controllers: A next biome, B line-up, X swap distance, Y clumps, right grip two hours later. The trigger runs a speed test of about a minute: no trees, cards only, the swap at 0.63x, 1x and 1.25x, no clumps, and meshes only. Read it with `node scripts/trace-report.mjs`. `npm run check-tree-cards-browser` holds the brightness match, that every tree is drawn exactly once after a walk, and that only forest and snow clump.

## The two pines' lower tiers

The two forest pines, and the same two in painted snow, also have Aurora's middle tiers, for judging in `models.html`. The game draws neither LOD1 nor LOD2.

| Tier | Aurora draws it from | Ragged pine | Scots pine | What it is |
|---|---|---|---|---|
| LOD0 | 0 m | 657 | 928 | the tree |
| LOD1 | 12 m | 266 | 362 | the same tree off the same random draws, each bough zipped to a thinned outline (`{ coarse: true }`) |
| LOD2 | 24 m | 40 | 80 | a facade: solid triangles in the plane of the card, turned to face her (`facade.js`) |
| Card | 50 m | 2 | 2 | a picture |

The facades are Aurora's own fitted data, which fits because the crowns are the same vertex for vertex. Their trunks are straight, without Pocket's root crown.

**Open idea, not built: one LOD2 mesh for every species.** About 100 loose triangles whose vertex shader reads each corner's place, texture and shade from a small table by species, and folds away the spares. Every tree's LOD2 would then be one draw. The marionettes already draw every creature this way (`../wildlife/far-creatures.md`). Each instance pays for the largest species' vertices, every species needs a facade fitted to it, and what it would save over the card, if anything, is to be measured first (`../roadmap.md` "Performance testing").

## The rules, held by `scripts/check-ragged-trees.mjs`

At most 1,020 triangles a tree, or 1,500 for one marked `giant`; each lower tier at most 60% of the one above and within 0.3 m of the tree's outline; at most 60 leaf sheets; no leaf triangle thinner than 6 cm, which would shimmer; no leaf under 2 m, where a head would pass through it, unless marked `low`; no triangle joining two kinds of part; a solid trunk unless `low`, in one piece where it reaches the ground (the cypress's knees, the claw's second trunk and the walking mangrove's legs are counted by name), and at least 0.75 m deep; and two builds of a tree the same. It also holds the trees' relative sizes, that every pick has a card gain, and the swap and clump rules.

## The trees

| Biome | Picked | Turned down |
|---|---|---|
| Forest | Aurora's ragged pine and Scots pine; ragged oak | copper oak |
| Snow | both pines with painted snow | two bare bristlecones |
| Canyon | half-dead juniper, thorn knot, and the flora bank's Joshua tree | old juniper, wind juniper, thorn fountain |
| Desert | thorn knot, the mossy claw with all its moss hidden, and the flora bank's candelabra cactus | |
| Swamp | mossy claw, all four states mixed evenly; stilt mangrove | crookback, gallows, hag, bare claw, drowned cypress, mangrove wall, dead mangrove tangle, walking mangrove |
| Jungle | kapok giant (21 m), banyan | pagoda tree, rain tree, star tree |
| Coast | plantain palm (`jungle-plantain`), on every shore but the snow's, sea and oasis alike | the flora bank's palm |

The swamp keeps mangroves (`../00-requirements.md` "Water and trees all around you in the swamp").
