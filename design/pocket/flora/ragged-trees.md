# Ragged trees

Trees whose ragged outline is cut in geometry, by the method of Aurora's two pines (`aurora-game/design/55-ragged-trees.md`). The code is `src/props/ragged/`, one file per biome group and a list in `index.js`; see them all in `models.html?batch=24`. 29 trees are built: 11 are picked for a biome (`BIOME_TREES` in `src/props/nature.js`, stage `picked`), five are candidates he has neither picked nor turned down, and 13 he turned down stand under Discarded Props (`discarded` in the list); nothing plants any of them, and none has been measured on the headset. The green sheet in that view is ground level.

## How one is made

- **Leaves are connected opaque sheets** with teeth and notches cut in their edges, so there is no alpha test up close. Only the far card is a cutout.
- **Trunks are solid, and the root crown is part of the trunk's own mesh**, as the drowned cypress has it: the trunk's flutes deepen and widen into roots toward the ground (`rootCrown` in `parts.js`, one root to a flute, each with its own turn and reach). The kapok's and pagoda tree's buttresses are the same thing, taller; the kapok's lowest two rings are `round`, six faces a root in place of two, so its root tips and the hollows between them curve; its hollows are shallow, so each root is a triangle that widens into the trunk, not a wall. Never a root stuck on as a separate piece.
- **Every foot runs on under the ground as a skirt**, 1.4 m or more under a root crown, so a tree on a slope never shows its end. The stilt mangrove's roots run 4.5 m under (`sink`), past the bed of the deepest swamp channel (4 m), for a tree with one side in deep water.
- **Covered leaves are darker.** `Tree.shadow` dims each leaf vertex by how much of the sky the other domes hide from it; the banyan, kapok and stilt mangrove use it. It is baked into the vertex colours, so it costs nothing to draw.
- **Bark is dark.** Texture tints sit around 0.45 to 0.75; only the plantain's green stem is lighter.
- **Bare limbs, stilt roots, vines and thorns are ribbons**: a crooked strip of quads, two triangles a segment, each turned about its own axis to face the camera. A root wall costs a quarter or less of what tubes would. `createPropMaterial(tex, { vertexColors: true, limbTurn: true })` turns them and lights them as if round.
- **Branches end in a point**: a limb's last half width is 0, an oak's under a dome centred over it.
- **Moss is the same ragged sheet hung downward** from a limb.
- **The mossy claw is four trees in one mesh** (`moss.js`): each moss vertex says which half of the moss it belongs to (`aMoss`), each instance which halves it hides (`aMossHide`, 0 to 3), and `createPropMaterial`'s `mossHalves` folds hidden moss to a point. Full, A hidden, B hidden and bare show 992, 750, 753 and 511 triangles, all in one InstancedMesh and one draw call; hidden moss still costs its vertices. Each state needs its own far card picture (`shownIndex`). `models.html` shows the four side by side.
- **One tree is one geometry**, so an `InstancedMesh` of one shape and one draw call, and far off a 2-triangle card that spins to face her.
- **Snow lies on the outer part of each leaf sheet**, only where other boughs leave it open sky and it isn't too steep (`lying` in `snow.js`). It is painted on the two pines.
- **Painted snow** (`whitened`) adds no triangles: each vertex carries how snowed it is (`aSnow`), every leaf triangle is wound so its front is its upper side, and `createPropMaterial`'s `snow` whitens fronts only, brightest needles first so the edge breaks up along them. That is a shader program of its own, so a bare tree pays nothing for it; compile it before the first snowy tree comes into view. LOD1 is painted the same way, LOD2 is a flat facade that carries the snow LOD0 shows from its front, and the card has it in the picture. Seen from below, boughs are all green. Never mirror an instance (negative scale): its snow would land on the undersides.

## The two pines' lower tiers

The two forest pines, and the same two in painted snow, have Aurora's full ladder, for judging in `models.html`; the other candidates have a LOD0 and a card. Which tiers the game draws is not decided.

| Tier | Aurora draws it from | Ragged pine | Scots pine | What it is |
|---|---|---|---|---|
| LOD0 | 0 m | 657 | 928 | the tree |
| LOD1 | 12 m | 266 | 362 | the same tree off the same random draws, each bough zipped to a thinned outline (`{ coarse: true }`) |
| LOD2 | 24 m | 40 | 80 | a facade: solid triangles in the plane of the card, turned to face her (`facade.js`) |
| Card | 50 m | 2 | 2 | a picture |

The facades are Aurora's own fitted data, which fits because the crowns are the same vertex for vertex. Their trunks are straight, without Pocket's root crown.

**Open idea, not built: one LOD2 mesh for every species.** About 100 loose triangles whose vertex shader reads each corner's place, texture and shade from a small table by species, and folds away the spares. Every tree's LOD2 would then be one draw. The marionettes already draw every creature this way (`../wildlife/far-creatures.md`). Each instance pays for the largest species' vertices, every species needs a facade fitted to it, and nothing has been measured on the headset.

## The rules, held by `scripts/check-ragged-trees.mjs`

At most 1,000 triangles a tree, or 1,500 for one marked `giant`; each lower tier at most 60% of the one above and within 0.3 m of the tree's outline; at most 60 leaf sheets; no leaf triangle thinner than 6 cm, which would shimmer; no leaf under 2 m, where a head would pass through it, unless marked `low`; no triangle joining two kinds of part; a solid trunk unless `low`, in one piece where it reaches the ground (the cypress's knees, the claw's second trunk and the walking mangrove's legs are counted by name), and at least 0.75 m deep; and two builds of a tree the same.

## The trees

| Biome | Picked | Undecided | Turned down |
|---|---|---|---|
| Forest | Aurora's ragged pine and Scots pine; ragged oak | copper oak: the oak from another seed, tinted | |
| Snow | both pines with painted snow | two bare bristlecones | |
| Canyon | half-dead juniper, thorn knot, and the flora bank's Joshua tree | old juniper | wind juniper, thorn fountain |
| Desert | thorn knot, the mossy claw with all its moss hidden, and the flora bank's candelabra cactus | | |
| Swamp | mossy claw, all four states mixed evenly; stilt mangrove | | crookback, gallows, hag, bare claw, drowned cypress, mangrove wall, dead mangrove tangle, walking mangrove |
| Jungle | kapok giant (21 m), banyan | plantain | pagoda tree, rain tree, star tree |

The flora bank's palm stands on shores everywhere but the snow.

The swamp keeps mangroves (`../00-requirements.md` "Water and trees all around you in the swamp").
