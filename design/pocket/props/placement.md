# Town props: placement and drawing

How the props in `list.md` reach the world. Today's code is `src/v2/render/town-props.js`; the target is a merged static mesh per town (below).

## Where props stand

The unit of placement is the **town**: `townPropSlots(town)` returns every prop a town owns, its landing's included, and the same unit is what the merge bakes. A prop outside any town (a wreck's spill, a lone shrine) would need a tile unit; none exists yet.

- **Authored slots.** Architecture's `layoutTown` carries `town.slots`, so far only the creature handler's pen yard, taken as given.
- **On the works.** Each woodcutter's woodpile work takes the woodpile, its logs along the work, and the chopping block on its stump spot, both as given. A field's fence is drawn along its outline in the town's regional style by `render/craft-fences.js`, part of the trades' mesh rather than a prop.
- **Read off the layout.** Each shop's sign post on the ground at the door's wider side (the smithy's at its front corner); doorstep clutter and benches beside each door (past a stilt house's deck); a well, stalls, benches, lantern posts and a handcart in the ring outside the clearing; a trough at each hitching rail. Each from its biome's kit (`KITS`; a v2-map town has no biome and takes the forest's).
- **The landing.** Rays from the centre find the nearest waterline (sea, lake or river bank, at most 120 m past the town's edge) whose beach rises gently inland and where the kit's first boat fits; the kit's boats are beached there bow to the water, with a shore row of racks, traps, rope, mooring posts or a brazier beside them (`LANDING`). Shore spots may stand 0.3 m over the water and on a 0.6 m fall, against 1.5 m and 0.35 m inland. On the island 10 of 16 towns get one; the rest stand on cliff coasts (terrain f16) or inland (snow). Docks and jetties are architecture; when they exist, the landing's props move onto them.
- **Shop benches** stand indoors: architecture's `rollTownInterior` counter item names its bench (`rooms/town-interior.js` `BENCHES` holds each footprint) and `render/town-interior.js` loads it through `loadLadder`, so rescaling a bench means telling architecture.

Every spot is taken only clear of buildings, works, rails, ways and props already set, on dry ground that falls little across it. Each prop is a walker solid at 0.65 of its drawn footprint, so she squeezes past but not through; props under `WALK.reach` (1.2 m) are steps she climbs. The solids are per prop whatever draws them.

Not yet done: townsfolk avoidance (they follow route graphs, which slots keep clear of).

## How they draw today (interim)

One `PropArena` over every town: per kind and tier an `InstancedMesh`, a fine mesh (lod1), a coarse mesh and a spun card from the props' own `LitterCards` set, chosen per prop by angular size and dither-cross-faded between tiers. That costs about two draw calls per kind in view, roughly 30 to 40 in a town, where the town's buildings cost one. The kits' 32 kinds fill one `LitterCards` table (`MAX_PICTURES`), so the signs, pen and landing kinds take no card and hold their coarse mesh out to the town's cull.

## Target: baked into the town's merged mesh

Props never move, so they belong in the merged static mesh `render/towns.js` already builds per town and tier (one draw call for the town the player stands in). Quest's browser exposes `WEBGL_multi_draw` (DESIGN.md §0), but `BatchedMesh` measured no faster on a Quest 2 (`prop-arena.js` header), so merging is the way to cut draw calls there.

- **LOD per town, not per prop.** The props ride the town's bands (`TOWN_BANDS`): lod1 at detail 2 (within `near`), the coarse tier at detail 1 (within `mid`), none past `mid`. The per-prop tier choice, dither and cards go away.
- **Textures.** Each prop ships its own webp map per tier (the ones built in code share one atlas of the buildings' and fish's maps), and a merged mesh is one material. The props' maps go into a `DataArrayTexture` indexed by a per-vertex layer (the §9 asset-pipeline scheme), shared with the buildings' material or drawn as a second merged mesh per town: two draws at most.
- **Triangle budget.** Shipped tiers average 1000 / 506 / 247 triangles (lod1 ranges 351 to 2276). A town holds 20 to 45 props, so its near props come to about 45k triangles at lod1 and 23k at the coarse tier. Every prop is therefore low-poly enough to draw all at once: lod1 at most 1000 for a one-off piece, about 600 for anything a town repeats (barrels, crates, sacks, jars, traps), and new kinds rerolled or decimated to fit. These numbers are a proposal until a Quest perf trace of a merged town confirms them.
- **What stays out.** Anything that moves, opens or is picked up stays a separate object.

The merge is built with architecture, waiting on Topher to queue it. The agreed split: `town-props.js` builds each town's merged prop meshes and exposes `meshesFor(town.id)` → `{ near, mid }` plus `release(town.id)`; `render/towns.js` `TownMeshes._show(s, tier)` shows near at tier 2, mid at tier 1, nothing at 0, and calls `release` where it evicts the town's geometry (past `B.evict`). A town's tier rises only once its buildings have merged, so the prop meshes must be built before the band is entered, never lazily inside `_show`. Walker solids stay with `TownProps`.
