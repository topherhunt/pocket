# Ragged trees

Trees whose ragged outline is cut in geometry, by the method of Aurora's two pines (`aurora-game/design/55-ragged-trees.md`). The code is `src/props/ragged/`, one file per biome group and a list in `index.js`; see them all in `models.html?batch=24`. All 29 are candidates: Topher has picked none yet, nothing plants them, and none has been measured on the headset.

## How one is made

- **Leaves are connected opaque sheets** with teeth and notches cut in their edges, so there is no alpha test up close. Only the far card is a cutout.
- **Trunks are solid**, with roots that run into the ground.
- **Bare limbs, stilt roots, vines and thorns are ribbons**: a crooked strip of quads, two triangles a segment, each turned about its own axis to face the camera. A root wall costs a quarter or less of what tubes would. `createPropMaterial(tex, { vertexColors: true, limbTurn: true })` turns them and lights them as if round.
- **Moss is the same ragged sheet hung downward** from a limb.
- **One tree is one geometry**, so an `InstancedMesh` of one shape and one draw call, then a 2-triangle card. There are no lower mesh tiers.

## The rules, held by `scripts/check-ragged-trees.mjs`

At most 1,000 triangles a tree, or 1,500 for one marked `giant`; at most 60 leaf sheets; no leaf triangle thinner than 6 cm, which would shimmer; no leaf under 2 m, where a head would pass through it, unless marked `low`; no triangle joining two kinds of part; a solid trunk unless `low`; the foot at or below the ground; and two builds of a tree the same.

## The candidates

| Biome | Trees |
|---|---|
| Forest | Aurora's ragged pine and Scots pine; a ragged oak, green and copper |
| Snow | both pines under snow; a narrow snow spruce; two bare bristlecones |
| Canyon | three junipers for the high ground near snow (old, wind-laid, half dead); two thorn bushes |
| Swamp | five dead trees (crookback, gallows, hag, drowned cypress, claw), all but the claw hung with moss; four mangroves (stilt, wall, dead tangle, walking) |
| Jungle | kapok giant (21 m), banyan, pagoda tree, rain tree, star tree, plantain |

The desert has none: its cactuses and the Joshua tree are approved as they stand.

**The swamp hangs on the mangroves** (`../00-requirements.md` "Water and trees all around you in the swamp"). The wall is the one meant to stand in rows as a barrier.
