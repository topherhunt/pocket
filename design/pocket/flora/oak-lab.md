# Oak lab

A procedural oak and four foliage strategies, compared in a standalone viewer. Not wired into the game. Code is in `src/oak-lab/`, the viewer is `oak-lab.html` (dev server only: `npm run dev`, then `/oak-lab.html`; it is also a Vite build input, so `npm run build` bundles it). The generator is a clean module: `buildOakSkeleton({ seed, height })` returns branches, twig-tip anchors and a crown fit; `buildOakWood(skel)` returns one indexed BufferGeometry; `STRATEGIES[i].build(skel, seed)` returns `{ geometry, billboard }`. Gate: `scripts/check-oak-lab.mjs` (determinism, finite attributes, wood budget, root flare, tri range).

## The tree

- Trunk: 12 sides, a spring-driven crook (the lean wanders and recovers), about 3 m of clear bole before the first fork, and a root flare (`flareAt`) of 4 lobes that widens the base smoothly. Four buttress roots sit on the lobe maxima: 4-sided, thick at the trunk, curving and tapering down into the ground.
- Limbs: 6 plus a leader at depth 0, forking from 3.2 m up and spreading low, so the crown is wider than tall. 3-segment 4-sided limbs with a steady per-joint curl (`limbBend`) and a strong taper (tip at 12% of the base radius); a limb never droops below horizontal. Twigs are 1-segment 3-sided.
- Wood is 540-558 triangles per tree, one draw, bark `bark_oak.png` at 128 px.
- The shipped oak is 2423 triangles and reads as a boulder crown on a good trunk. The scoop oak (`src/props/tree-oak.js`) is 575 triangles and reads as a young sapling: thin trunk, no flare, dark crown.

## Strategies (mean per seed, 4 seeds, 10 m tall)

| | Strategy | Tris (wood + foliage) | Draws | Reads as |
|---|---|---|---|---|
| A | Double-sided cross cards on twig tips, a lone card on mid twigs | 746 (558 + 188) | 1 wood + 1 foliage | Broad lobed crown with sky gaps, clear bole, buttress roots. Every twig tip and limb joint wears a card, so no bare stub pokes out. Most charming. |
| B | One camera-facing puff quad per anchor, rolled in the vertex shader, baked crown normal | 618 (558 + 60) | 1 + 1 | Dense round crown, cheapest. Hides the trunk and limbs; flat from close; seed 2 reads as a bush. |
| C | 7 lumpy icosphere shells wearing a dense leaf tile | 1118 | 1 + 1 | Solid lumps, "boulders". Rejected: no better than the shipped crown and costs more. |
| D | 4 coarse core lobes plus a fringe of crossed cards on outer tips | 762 (558 + 204) | 1 + 1 | Solid mass with a leafy edge. Facets show on the lobes. |

Texture memory for any strategy: bark 128x128 plus foliage atlas 512x512 (four 256 px tiles: clump, puff, dense, sprig), about 1.5 MB as RGBA8 with mips, about 165 KB as ASTC 6x6. The shipped oak and scoop oak use two 128 px maps.

Draw calls: the lab uses two materials (wood, foliage), so 2 per tree. In the game both layers sit in one layered material, as the shipped oak does, which makes it 1.

Foliage shader: hemisphere plus wrapped sun, the baked crown normal makes flat cards shade as a lump. The baked tint is an AO by depth into the crown hull and by height: dark and cool inside and underneath, warm at sunlit outer tops, with per-card value and hue jitter. The atlas greens are olive, in the same family as the shipped oak. Wind sways wood through an `onBeforeCompile` injection and rolls cards in the foliage shader. Light uses the same time-of-day table for lab and shader (dawn, noon, dusk, night).

## Recommendation

Use A as the default oak and B as the far tier. A has the shipped oak's crooked trunk and flared roots on a third of the triangles with the sky showing through the crown. B is the cheap LOD for oaks past about 40 m, where the exposed wood in A is sub-pixel anyway; it shares the atlas and the skeleton, so the swap is a geometry change. Skip C. D is a fallback if A's crown looks too thin on a device, at a small cost.

Open points: alpha-tested cards cost fill on Quest, which was not measured here (the probe runs SwiftShader). Night is very dark with the current table. Overview labels overlap at far zoom. A needs an overdraw count from a headset before committing.
