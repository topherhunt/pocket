# Oak lab

A procedural oak and five foliage strategies, compared in a standalone viewer: one tree per strategy row, all at one seed (`?seed=N`, the sidebar's reroll button picks a new one), opening on row 5 (E). Not wired into the game. Code is in `src/oak-lab/`, the viewer is `oak-lab.html` (dev server only: `npm run dev`, then `/oak-lab.html`; it is also a Vite build input, so `npm run build` bundles it). The generator is a clean module: `buildOakSkeleton({ seed, height })` returns branches, twig-tip anchors and a crown fit; `buildOakWood(skel)` returns one indexed BufferGeometry; `STRATEGIES[i].build(skel, seed)` returns `{ geometry, face, opaque }` (`face`: fixed or camera-facing cards; `opaque`: foliage drawn without the alpha test before `geometry`, or null). Gate: `scripts/check-oak-lab.mjs` (determinism, finite attributes, wood budget, root flare, tri range).

## The tree

- Wood is built like the Joshua tree's (`joshua()` in `tools/trees/flora-proc.js`): every branch is a tube of lumpy rings (radius jittered 0.9-1.1 plus a 3-5 lobed wobble) on a Catmull-Rom curve through its skeleton nodes, capped to a point.
- Trunk: 24 sides on horizontal rings, a spring-driven crook (the lean wanders and recovers), about 3 m of clear bole before the first fork. The root crown is the trunk mesh itself: 5 buttress lobes (`roots`, each with its own azimuth, reach and width) swell the foot rings, reaching about 1.2 m at the ground line and fading over 0.45 m of height. Ring vertices crowd onto the lobes so each lobe has several.
- Limbs: 6 plus a leader at depth 0, forking from 3.2 m up and rising at about 57 degrees from vertical for the lowest down to 34 for the highest, so the crown top sits at 9-10 m with a radius of 3.5-6 m. 8-sided limbs with a steady per-joint curl (`limbBend`) and a strong taper (tip at 12% of the base radius); a limb never droops below horizontal. Twigs are 5-sided. Limbs start inside their parent and widen into a collar; the joins interpenetrate rather than being sealed like the Joshua tree's hull forks, which need a binary fork at a limb's end.
- Wood is about 1700 triangles per tree, one draw, bark `bark_oak_lab.png` at 256 px (a FLUX Klein bark photo, cropped to its centre 70% because its darker edges left a band at every repeat, then made seamless by `tools/tileable.sh`; `tmp/oak-bark.mjs` regenerates it). The game's `bark_oak.png` is untouched.
- The shipped oak is 2423 triangles and reads as a boulder crown on a good trunk. The scoop oak (`src/props/tree-oak.js`) is 575 triangles and reads as a young sapling: thin trunk, no flare, dark crown.

## Strategies (mean per seed, 4 seeds, 10 m tall)

Leaf frags: the overdraw meter's alpha-tested fragments per tree pixel (see below).

| | Strategy | Tris (wood + foliage) | Draws | Leaf frags | Reads as |
|---|---|---|---|---|---|
| A | Double-sided cross cards on twig tips, a lone card on mid twigs | 1892 (1707 + 185) | 1 wood + 1 foliage | 8.2 (61% discarded) | Broad lobed crown with sky gaps, clear bole, buttress roots. Every twig tip and limb joint wears a card, so no bare stub pokes out. Most charming. |
| B | One camera-facing puff quad per anchor, rolled in the vertex shader, baked crown normal | 1766 (1707 + 59) | 1 + 1 | 7.1 (64%) | Dense round crown, cheapest. Hides the trunk and limbs; flat from close; seed 2 reads as a bush. |
| C | 7 lumpy icosphere shells wearing a dense leaf tile | 2267 (1707 + 560) | 1 + 1 | 3.0 (0%) | Solid lumps, "boulders". Rejected: no better than the shipped crown and costs more. |
| D | 4 coarse core lobes plus a fringe of crossed cards on outer tips | 1917 (1707 + 210) | 1 + 1 | 4.9 (37%) | Solid mass with a leafy edge. Facets show on the lobes. |
| E | A's layout with every card a cored card: an opaque 3-triangle pentagon centre plus a 15-triangle alpha-tested ring out to a decagon (`pentaCard`, the penta tile) | 3372 (1707 + 1665) | 1 wood + 1 opaque + 1 rim | 1.9 (31%) | A's crown, slightly fuller, with fewer sky gaps. A quarter of A's alpha-tested fragments. |

Texture memory for any strategy: bark 256x256 plus foliage atlas 512x512 (four 256 px tiles: clump, puff, dense, penta), about 1.7 MB as RGBA8 with mips, about 190 KB as ASTC 6x6. The shipped oak and scoop oak use two 128 px maps.

Draw calls: the lab uses two materials (wood, foliage), so 2 per tree. In the game both layers sit in one layered material, as the shipped oak does, which makes it 1. E needs its opaque and alpha-tested parts in separate draws, so 2 in the game (wood and pentagon centres share one if the bark joins the atlas).

The penta tile is a photo, `public/trees/oak_lab_leaves.png` (30 KB PNG8): a FLUX Klein clump of oak leaves at random angles, keyed off its white backdrop by saturation and fitted inside a 0.93 circle, so the rim (`RIM`, a decagon around a 0.94 circle) shears no leaf. A green disc of radius 0.72 backs it, so the opaque centre (`PENTA`, radius 0.7 of the half-tile) shows no sky. `tmp/oak-blob.mjs` regenerates and cuts it; prompts for a cluster "seen from above" gave radial rosettes that repeat visibly on every card. A 5-triangle rim (outer corners between the pentagon's) would cost 8 triangles a card, but its outline dips to the pentagon corners, which forces a star-shaped blob; that read as too overt. The opaque draw and the rim share vertex positions, so they meet without cracks.

Foliage shader: hemisphere plus wrapped sun, the baked crown normal makes flat cards shade as a lump. The baked tint is an AO by depth into the crown hull and by height: dark and cool inside and underneath (down to 0.34 of full), warm at sunlit outer tops, with per-card value and hue jitter. The atlas greens are olive, in the same family as the shipped oak. Wind sways wood through an `onBeforeCompile` injection and rolls cards in the foliage shader. Light uses the same time-of-day table for lab and shader (dawn, noon, dusk, night).

## Overdraw meter

`measureFill` renders each tree alone from 4 azimuths at 25 m (256 px square): opaque layers write depth, then every leaf fragment past that depth test is counted, with those the alpha test keeps counted separately. Leaves write no depth in the meter, because on the headset an alpha-tested draw can't reject its own later fragments early. The numbers are geometric and the same on any GPU. Read them with `node tmp/oak-fill.mjs [query]`.

Opaque foliage hides leaves per pixel in the meter, but the headset rejects alpha-tested fragments behind it early only by coarse LRZ blocks, so the meter also reports `loose` (only the wood hides leaves): the headset sits between the two.

What it showed: alpha-test cost is the fragments that alpha-tested triangles rasterize, transparent texels included and every overlapping layer counted, not the triangle count. A shades 86k alpha-tested fragments a view. E shades 22k (37k loose), plus its opaque centres: 9k px if early depth rejects their hidden layers (Adreno's binning-pass LRZ should), 24k with no early rejection. So E does a third to two thirds of A's fragment work, at the low end if the headset rejects early as expected. A half-turned card variant (each card turned half way to the camera) cut A to 41k but spun the cards about the view axis as the camera orbited, and was dropped.

## Recommendation

E is the candidate: A's look at a third to two thirds of its fragment work, for one more draw and 1665 more foliage triangles. Before E: use A as the default oak and B as the far tier. A has the shipped oak's crooked trunk and flared roots with the sky showing through the crown. B is the cheap LOD for oaks past about 40 m, where the exposed wood in A is sub-pixel anyway; it shares the atlas and the skeleton, so the swap is a geometry change. Skip C. D is a fallback if A's crown looks too thin on a device, at a small cost.

Open points: the meter counts fragments; their cost per fragment on the Quest (and how much of E's rim the opaque centres reject early there) needs a headset trace. Night is very dark with the current table. Overview labels overlap at far zoom.
