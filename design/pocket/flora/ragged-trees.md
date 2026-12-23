# Ragged trees

Trees whose ragged outline is cut in geometry, by the method of Aurora's two pines (`aurora-game/design/55-ragged-trees.md`). The code is `src/props/ragged/`, one file per biome group and a list in `index.js`; see them all in `models.html?batch=24`. All 31 are candidates: Topher is choosing at most two species a biome from them, nothing plants them, and none has been measured on the headset. The green sheet in that view is ground level.

## How one is made

- **Leaves are connected opaque sheets** with teeth and notches cut in their edges, so there is no alpha test up close. Only the far card is a cutout.
- **Trunks are solid, and the root crown is part of the trunk's own mesh**, as the drowned cypress has it: the trunk's flutes deepen and widen into roots toward the ground (`rootCrown` in `parts.js`, one root to a flute, each with its own turn and reach). The kapok's and pagoda tree's buttresses are the same thing, taller. Never a root stuck on as a separate piece.
- **Every foot runs on under the ground as a skirt**, 1.4 m or more under a root crown, so a tree on a slope never shows its end. The mangroves' thin stilt roots go only 0.3 m under.
- **Bark is dark.** Texture tints sit around 0.45 to 0.75; only the plantain's green stem is lighter.
- **Bare limbs, stilt roots, vines and thorns are ribbons**: a crooked strip of quads, two triangles a segment, each turned about its own axis to face the camera. A root wall costs a quarter or less of what tubes would. `createPropMaterial(tex, { vertexColors: true, limbTurn: true })` turns them and lights them as if round.
- **Moss is the same ragged sheet hung downward** from a limb.
- **One tree is one geometry**, so an `InstancedMesh` of one shape and one draw call, and far off a 2-triangle card that spins to face her.
- **Snow lies on the outer part of each leaf sheet**, only where other boughs leave it open sky and it isn't too steep (`lying` in `snow.js`). It is drawn one of two ways, both up for review on the two pines.
- **Painted snow** (`whitened`) adds no triangles: each vertex carries how snowed it is (`aSnow`), every leaf triangle is wound so its front is its upper side, and `createPropMaterial`'s `snow` whitens fronts only, brightest needles first so the edge breaks up along them. That is a shader program of its own, so a bare tree pays nothing for it; compile it before the first snowy tree comes into view. LOD1 is painted the same way, LOD2 is a flat facade that carries the snow LOD0 shows from its front, and the card has it in the picture. Seen from below, boughs are all green. Never mirror an instance (negative scale): its snow would land on the undersides.
- **3D snow** (`snowed`) is a second skin that shows a white rim from below. It lies 4 cm deep, thins to 1 cm at its inner edge and oversails the needles by 3.5 cm. It adds 447 triangles to the ragged pine, 481 to the Scots pine and 514 to the snow spruce, and no draw call.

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

At most 1,000 triangles a tree, or 1,500 for one marked `giant`, snow not counted; snow at most three quarters of the tree's own count; each lower tier at most 60% of the one above and within 0.3 m of the tree's outline; at most 60 leaf sheets; no leaf triangle thinner than 6 cm, which would shimmer; no leaf under 2 m, where a head would pass through it, unless marked `low`; no triangle joining two kinds of part; a solid trunk unless `low`, in one piece where it reaches the ground (the cypress's knees, the claw's second trunk and the walking mangrove's legs are counted by name), and at least 0.75 m deep; and two builds of a tree the same.

## The candidates

| Biome | Trees |
|---|---|
| Forest | Aurora's ragged pine and Scots pine; a ragged oak, green and copper |
| Snow | both pines, each with 3D snow and with painted snow, and a narrow spruce in 3D snow; two bare bristlecones, in the forest pines' needle texture |
| Canyon | three junipers for the high ground near snow (old, wind-laid, half dead); two thorn bushes |
| Swamp | five dead trees (crookback, gallows, hag, drowned cypress, claw), all but the claw hung with moss; four mangroves (stilt, wall, dead tangle, walking) |
| Jungle | kapok giant (21 m), banyan, pagoda tree, rain tree, star tree, plantain |

The desert has none: its cactuses and the Joshua tree are approved as they stand.

The swamp keeps mangroves (`../00-requirements.md` "Water and trees all around you in the swamp"). The mangrove wall is the one meant to stand in rows as a barrier.
