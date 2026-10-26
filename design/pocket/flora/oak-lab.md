# Oak lab

A procedural oak and five foliage strategies, compared in a standalone viewer. Not wired into the game. Code is in `src/oak-lab/`, the viewer is `oak-lab.html` (dev server only: `npm run dev`, then `/oak-lab.html`; it is also a Vite build input, so `npm run build` bundles it). The generator is a clean module: `buildOakSkeleton({ seed, height })` returns branches, twig-tip anchors and a crown fit; `buildOakWood(skel)` returns one indexed BufferGeometry; `STRATEGIES[i].build(skel, seed)` returns `{ geometry, face, opaque }` (`face`: fixed or camera-facing cards; `opaque`: foliage drawn without the alpha test before `geometry`, or null). Gate: `scripts/check-oak-lab.mjs` (determinism, finite attributes, wood budget, root flare, tri range).

## The tree

- Trunk: 12 sides, a spring-driven crook (the lean wanders and recovers), about 3 m of clear bole before the first fork, and a root flare (`flareAt`) of 4 lobes that widens the base smoothly. Four buttress roots sit on the lobe maxima: 4-sided, thick at the trunk, curving and tapering down into the ground.
- Limbs: 6 plus a leader at depth 0, forking from 3.2 m up and spreading low, so the crown is wider than tall. 3-segment 4-sided limbs with a steady per-joint curl (`limbBend`) and a strong taper (tip at 12% of the base radius); a limb never droops below horizontal. Twigs are 1-segment 3-sided.
- Wood is 540-558 triangles per tree, one draw, bark `bark_oak.png` at 128 px.
- The shipped oak is 2423 triangles and reads as a boulder crown on a good trunk. The scoop oak (`src/props/tree-oak.js`) is 575 triangles and reads as a young sapling: thin trunk, no flare, dark crown.

## Strategies (mean per seed, 4 seeds, 10 m tall)

Leaf frags: the overdraw meter's alpha-tested fragments per tree pixel (see below).

| | Strategy | Tris (wood + foliage) | Draws | Leaf frags | Reads as |
|---|---|---|---|---|---|
| A | Double-sided cross cards on twig tips, a lone card on mid twigs | 736 (551 + 185) | 1 wood + 1 foliage | 8.2 (61% discarded) | Broad lobed crown with sky gaps, clear bole, buttress roots. Every twig tip and limb joint wears a card, so no bare stub pokes out. Most charming. |
| B | One camera-facing puff quad per anchor, rolled in the vertex shader, baked crown normal | 610 (551 + 59) | 1 + 1 | 7.1 (64%) | Dense round crown, cheapest. Hides the trunk and limbs; flat from close; seed 2 reads as a bush. |
| C | 7 lumpy icosphere shells wearing a dense leaf tile | 1111 | 1 + 1 | 3.0 (0%) | Solid lumps, "boulders". Rejected: no better than the shipped crown and costs more. |
| D | 4 coarse core lobes plus a fringe of crossed cards on outer tips | 761 (551 + 210) | 1 + 1 | 4.9 (37%) | Solid mass with a leafy edge. Facets show on the lobes. |
| E | A's layout with every card a cored card: an opaque 3-triangle pentagon centre plus a 15-triangle alpha-tested ring out to a decagon (`pentaCard`, the penta tile) | 2216 (551 + 1665) | 1 wood + 1 opaque + 1 rim | 1.9 (31%) | A's crown, slightly fuller, with fewer sky gaps. A quarter of A's alpha-tested fragments. |

Texture memory for any strategy: bark 128x128 plus foliage atlas 512x512 (four 256 px tiles: clump, puff, dense, penta), about 1.5 MB as RGBA8 with mips, about 165 KB as ASTC 6x6. The shipped oak and scoop oak use two 128 px maps.

Draw calls: the lab uses two materials (wood, foliage), so 2 per tree. In the game both layers sit in one layered material, as the shipped oak does, which makes it 1. E needs its opaque and alpha-tested parts in separate draws, so 2 in the game (wood and pentagon centres share one if the bark joins the atlas).

The penta tile is backed solid inside `PENTA` (radius 0.7 of the half-tile) and keeps every leaf inside `RIM` (a decagon around a 0.94 circle) with clump's gently five-lobed edge, so the opaque centre shows no sky and the rim shears no leaf. A 5-triangle rim (outer corners between the pentagon's) would cost 8 triangles a card, but its outline dips to the pentagon corners, which forces a star-shaped blob; that read as too overt. The opaque draw and the rim share vertex positions, so they meet without cracks.

Foliage shader: hemisphere plus wrapped sun, the baked crown normal makes flat cards shade as a lump. The baked tint is an AO by depth into the crown hull and by height: dark and cool inside and underneath, warm at sunlit outer tops, with per-card value and hue jitter. The atlas greens are olive, in the same family as the shipped oak. Wind sways wood through an `onBeforeCompile` injection and rolls cards in the foliage shader. Light uses the same time-of-day table for lab and shader (dawn, noon, dusk, night).

## Overdraw meter

`measureFill` renders each tree alone from 4 azimuths at 25 m (256 px square): opaque layers write depth, then every leaf fragment past that depth test is counted, with those the alpha test keeps counted separately. Leaves write no depth in the meter, because on the headset an alpha-tested draw can't reject its own later fragments early. The numbers are geometric and the same on any GPU. Read them with `node tmp/oak-fill.mjs [query]`.

Opaque foliage hides leaves per pixel in the meter, but the headset rejects alpha-tested fragments behind it early only by coarse LRZ blocks, so the meter also reports `loose` (only the wood hides leaves): the headset sits between the two.

What it showed: alpha-test cost is the fragments that alpha-tested triangles rasterize, transparent texels included and every overlapping layer counted, not the triangle count. A shades 86k alpha-tested fragments a view. E shades 22k (37k loose), plus its opaque centres: 9k px if early depth rejects their hidden layers (Adreno's binning-pass LRZ should), 24k with no early rejection. So E does a third to two thirds of A's fragment work, at the low end if the headset rejects early as expected. A half-turned card variant (each card turned half way to the camera) cut A to 41k but spun the cards about the view axis as the camera orbited, and was dropped.

## Recommendation

E is the candidate: A's look at a third to two thirds of its fragment work, for one more draw and 3x the triangles. Before E: use A as the default oak and B as the far tier. A has the shipped oak's crooked trunk and flared roots on a third of the triangles with the sky showing through the crown. B is the cheap LOD for oaks past about 40 m, where the exposed wood in A is sub-pixel anyway; it shares the atlas and the skeleton, so the swap is a geometry change. Skip C. D is a fallback if A's crown looks too thin on a device, at a small cost.

Open points: the meter counts fragments; their cost per fragment on the Quest (and how much of E's rim the opaque centres reject early there) needs a headset trace. Night is very dark with the current table. Overview labels overlap at far zoom.
