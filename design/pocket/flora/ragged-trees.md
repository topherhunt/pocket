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

**The mesh (LOD0), then a 2-triangle far card, then a clump card for 2 to 4, then a wider one for up to ten of those, with a 0.25 s dithered dissolve between them** (`src/game/world/trees.js`; the distances are in `tree-swap.js`). A teleport or a fresh planting cuts instead.

- **Swap distance:** height counts in every distance here, so flying high draws no meshes. A tree swaps at 24 m x √(crown width / 6 m), the width as drawn, and back to the mesh at 0.9 of that, so a tree at the line does not flicker.
- **Four views a card** (`src/props/tree-photo.js`, `VIEWS` in `shared-cards.js`): front, right, and each of those again from 30° above. The back and left are the front and right mirrored. The 30° views show once the eye is over 17° above the card's middle, sized to the depth the trees really cover. **A card turns about its foot to face her and leans back half of the way to an eye above it** (`VIEW_TILT`), as Aurora's do, made longer by what the lean hides. They serve from straight overhead too, where a lone tree is drawn no flatter than its outline is from there and its card stands at mid height, clear of the slope.
- **Clump cards** keep how thickly trees stand, not just how many cards are drawn: within 500 m every tree is represented, none thinned out and none grown. A small clump is 2 to 4 trees within 14 m, at most 26 m wide; a large one is up to ten small ones and leftover trees within 44 m, at most 66 m wide (`CLUMPS`). Both keep to one biome and, by counting height three times, to one ledge. Each becomes one card at 112 m or five times its own width, whichever is farther, and comes apart at 0.9 of that. Banyans and the swamp's giants stand alone.
- **A clump card lies as its trees do** (`layOf`, `layPicture`): turned to the way they run, as long, deep and tall as they are, and sloped with their ground. Of its biome's pictures it wears the one whose trees stand nearest to where the real ones do, the small ones led by the clump's commonest species. At 20 headset pixels a degree, a tree on a clump card shows a median of 6 to 8 px from its true place seen from the ground's heights, and 30 to 33 px at the 95th percentile, at every angle, so nothing jumps at a change of view. Nine in ten cards are 0.83 to 1.14 times as wide as the trees they stand for. On v19, before any are left out, the most drawn from any spot tried is about 4,600 of 30,700 trees, 3,500 of them clumps; `scripts/check-content-planning.mjs` fails past 5,000.
- **Nothing is checked that could not have changed** (`src/game/world/wakes.js`; boulders too). Each tree, clump and boulder sleeps until she has gone the metres it would take to reach its next swap, and a far card until she has gone 2% of its distance; what a wider clump holds is not looked at at all. Of v19's 46,300, about 8 wake a frame at a walk of 5 m/s, 28 at a ride of 15 m/s and none while she stands. That is 0.003, 0.005 and 0.0005 ms a frame on an M4 Mac, so by a guess of 12 times slower 0.03, 0.06 and 0.005 ms on a Quest, where it is not yet measured. A swap may come up to a metre late.
- **Far cards that would not be missed are left out** (`far-cull.js`), dissolving as they go. **Past 1,000 m** the haze has taken a tree to its ground's colour, so a card is drawn only if its top stands above all the land behind it: against the sky or the sea's horizon. **Past 500 m** none is drawn that a rise within 450 m of it hides, with 5 m to spare. So ridges and headlands keep their trees and valleys lose them, and which is which changes as she climbs. Each lone tree and widest clump learns how steeply the land climbs from its top, 16 ways round, once at planting, from a 16 m height grid (`relief.bin`, 162 KB, written by `scripts/bake-content.mjs`). From 200 spots under v19's trees this draws a median of 1,700 cards where all would be 4,100, and at most 2,200 where all would be 4,600; 360 of them (median) stand past 1,000 m.
- **Two meshes a species:** trees at rest use a program with no `discard`, unless the texture itself has cut-outs; a dissolving tree moves to a twin mesh that has it.
- **Pictures:** 128 px, one slot each, in the one SharedCards pool every far card draws from (`sharedCardsFor`), so trees add no draw call. They take 345 slots, five each for 16 single trees, four of them the claw's moss states, and 53 clumps: three small ones for each species that leads in a biome, and two large ones a biome. Beside 512 px stills the nearest trees are a little soft with their outlines whole, and far woods look nearly the same; the one loss is the thin hanging vines of the banyan and kapok, which break into dashes. If a headset shows the softness to matter, a tall tree may take two slots as 128 x 256. That helps the two pines and the kapok (1.45 to 1.71 times as tall as wide); most others are about as wide as tall, or wider.
- **Brightness:** `CARD_GAIN` in `src/props/nature.js` holds a gain per species, set so that a card is as bright as its mesh in the same light: all are within 5%, except the white pines at 1.15 (ragged) and 1.28 (Scots). Those keep their green twins' gain, because the card is photographed level and shows more snow than the mesh seen from the ground, and dimming it only greys the snow.

## The test wood

`tools/trees/wood/headset.html` plants each biome's picks on flat ground and draws them as the game will. `?view=lineup` stands each mesh beside its card. On the controllers: A next biome, B line-up, X swap distance, Y clumps, right grip two hours later. The trigger runs a speed test of about a minute: no trees, cards only, the swap at 0.63x, 1x and 1.25x, no clumps, and meshes only. Read it with `node scripts/trace-report.mjs`. `npm run check-tree-cards-browser` holds the brightness match, that every tree is drawn exactly once after a walk, that the snow is on the clumps' boughs too, and that the claws' moss is in the swamp's clumps and never the desert's.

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
| Canyon | half-dead juniper, the flora bank's Joshua tree, and the thorn knot as a bush | old juniper, wind juniper, thorn fountain |
| Desert | the mossy claw with all its moss hidden, the flora bank's candelabra cactus, and the thorn knot as a bush | |
| Swamp | mossy claw, all four states mixed evenly; stilt mangrove | crookback, gallows, hag, bare claw, drowned cypress, mangrove wall, dead mangrove tangle, walking mangrove |
| Jungle | kapok giant (21 m), banyan | pagoda tree, rain tree, star tree |
| Coast | plantain palm (`jungle-plantain`), on every shore but the snow's, sea and oasis alike | the flora bank's palm |

The swamp keeps mangroves (`../00-requirements.md` "Water and trees all around you in the swamp").
