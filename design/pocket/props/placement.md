# Town props: placement and drawing

How the props in `list.md` reach the world. The code is `src/v2/render/town-props.js`.

## Where props stand

The unit of placement is the **town**: `townPropSlots(town)` returns every prop a town owns, its landing's included, and the same unit, its landing apart, is what the merge draws. A prop outside any town (a wreck's spill, a lone shrine) would need a tile unit; none exists yet.

- **Authored slots.** Architecture's `layoutTown` carries `town.slots`, so far only the creature handler's pen yard, taken as given.
- **On the works.** Each woodcutter's woodpile work takes the woodpile, its logs along the work, and the chopping block on its stump spot, both as given. A field's fence is drawn along its outline in the town's regional style by `render/craft-fences.js`, part of the trades' mesh rather than a prop.
- **Read off the layout.** Each shop's sign post on the ground at the door's wider side (the smithy's at its front corner); doorstep clutter and benches beside each door (past a stilt house's deck); a well, stalls, benches, lantern posts and a handcart in the ring outside the clearing; a trough at each hitching rail. Each from its biome's kit (`KITS`; a v2-map town has no biome and takes the forest's).
- **The landing.** Rays from the centre find the nearest waterline (sea, lake or river bank, at most 120 m past the town's edge) whose beach rises gently inland and where the kit's first boat fits; the kit's boats are beached there bow to the water, with a shore row of racks, traps, rope, mooring posts or a brazier beside them (`LANDING`). Shore spots may stand 0.3 m over the water and on a 0.6 m fall, against 1.5 m and 0.35 m inland. On the island 10 of 16 towns get one; the rest stand on cliff coasts (terrain f16) or inland (snow). Docks and jetties are architecture; when they exist, the landing's props move onto them.
- **Shop benches** stand indoors: architecture's `rollTownInterior` counter item names its bench (`rooms/town-interior.js` `BENCHES` holds each footprint) and `render/town-interior.js` loads it through `loadLadder`, so rescaling a bench means telling architecture.

Every spot is taken only clear of buildings, works, rails, ways and props already set, on dry ground that falls little across it. Each prop is a walker solid at 0.65 of its drawn footprint, so she squeezes past but not through; props under `WALK.reach` (1.2 m) are steps she climbs. The solids are per prop whatever draws them.

Not yet done: townsfolk avoidance (they follow route graphs, which slots keep clear of).

## How they draw

Merged, by `TownProps` in `town-props.js`. A town's own props are one site and its landing's another, since a landing may stand 120 m past the town's edge. Each site draws whole at the tier `PROP_BANDS` gives the distance to its edge: lod1 within `near`, the coarse tier within `mid`, nothing past. `PROP_BANDS` starts at `TOWN_BANDS`, so the props switch alongside the buildings, and `render/towns.js` needs nothing from them. A site's tiers are merged once it comes within `prebuild` (one tier a frame across all sites) and freed past `evict`; a tier shows only once merged, and a change pops, as the buildings' does.

Every kind's map is a layer of its tier's map array (lod1 at 512 px, the coarse tier at 256), and the mesh's own uv, that layer and the kind's tint ride per vertex on `createPropMaterial`. So a site costs one draw for its solid props and one for its cutouts (the crafted racks' fish, the ramada's fringe). Quest's browser exposes `WEBGL_multi_draw` (DESIGN.md §0), but `BatchedMesh` measured no faster on a Quest 2 (`prop-arena.js` header), so merging is the way to cut draw calls there.

- **Triangle budget.** Shipped tiers average 1000 / 506 / 247 triangles (lod1 ranges 351 to 2276). A town holds 20 to 45 props, so its near props come to about 45k triangles at lod1 and 23k at the coarse tier. Every prop is therefore low-poly enough to draw all at once: lod1 at most 1000 for a one-off piece, about 600 for anything a town repeats (barrels, crates, sacks, jars, traps), and new kinds rerolled or decimated to fit. These numbers are a proposal until a Quest perf trace of a merged town confirms them.
- **What stays out.** Anything that moves, opens or is picked up stays a separate object.
