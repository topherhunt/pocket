# Town props: placement and drawing

How the props in `list.md` reach the world. The code is `src/v2/render/town-props.js`.

## Where props stand

The unit of placement is the **town**: `townPropSlots(town)` returns every prop a town owns, its landing's included, and the same unit, its landing apart, is what the merge draws. A prop outside any town (a wreck's spill, a lone shrine) would need a tile unit; none exists yet.

- **Authored slots.** Architecture's `layoutTown` carries `town.slots`, so far only the creature handler's pen yard, taken as given: the biome's fence (`KITS[biome].fence`) laid in whole lengths along its back and two sides, the front open.
- **On the works.** Each woodcutter's woodpile work takes the woodpile, its logs along the work, and the chopping block on its stump spot, both as given. A field's fence is drawn along its outline in the town's regional style by `render/craft-fences.js`, part of the trades' mesh rather than a prop.
- **Read off the layout.** Each shop's sign post on the ground at the door's wider side (the smithy has none); doorstep clutter and benches beside each door (past a stilt house's deck); a well, stalls, benches, lamps and a handcart in the ring outside the clearing; a trough at each hitching rail. Each from its biome's kit (`KITS`; a v2-map town has no biome and takes the forest's).
- **The landing.** Rays from the centre find the nearest waterline (sea, lake or river bank, at most 120 m past the town's edge) whose beach rises gently inland and where the kit's first boat fits; the kit's boats are beached there bow to the water, with a shore row of racks, nets, fish crates, rope, mooring posts or a lamp beside them (`LANDING`). Shore spots may stand 0.3 m over the water and on a 0.6 m fall, against 1.5 m and 0.35 m inland. On the island 10 of 16 towns get one; the rest stand on cliff coasts (terrain f16) or inland (snow). Docks and jetties are architecture; when they exist, the landing's props move onto them.
- **Shop benches** stand indoors: architecture's `rollTownInterior` counter item names its bench (`rooms/town-interior.js` `BENCHES` holds each footprint) and `render/town-interior.js` loads it through `loadLadder`, so rescaling a bench means telling architecture.

Every spot is taken only clear of buildings, works, rails, ways and props already set, on dry ground that falls little across it. Each prop is a walker solid at 0.65 of its drawn footprint, so she squeezes past but not through; props under `WALK.reach` (1.2 m) are steps she climbs. The solids are per prop whatever draws them.

Not yet done: townsfolk avoidance (they follow route graphs, which slots keep clear of).

## How they draw

By `Wrecks.groups` in `src/game/world/wrecks.js`, which `world/town-props.js` lays each town for (design/05-rendering.md "What the runtime draws"). A town within `TOWN_BANDS.near` (60 m) of its edge draws whole: every prop's one shipped mesh merged into one mesh per map side and cut. Past that each prop is a spun card in the shared SharedCards pool out to its own `propCull(size)`, the arc rule that holds it to a few Quest 2 pixels, and nothing beyond. A town leaving the merge (with `hysteresis` on the way out) keeps it until its cards have dissolved in. Large objects may yet need a hard-coded cull; that is undecided.

Every kind's map is a layer of the map array for its side (256 px for props, 512 px for the shipwreck, so the hull never raises the small props' layers), and the mesh's own uv, that layer and the kind's tint ride per vertex on `createPropMaterial`. So a merged town costs one draw for its solid props and one for its cutouts (the ramada's fringe), and a carded town costs nothing past the shared pool's one draw. `BatchedMesh` measured 5 fps against 50-60 as instanced on a Quest 2, so merging is the way to cut draw calls there.

- **Triangle budget.** Each prop ships one adaptive LOD0 (design/43-remesh.md): 1000 triangles, 4000 for the shipwreck. A town holds 20 to 45 props, so its merged props come to about 20k to 45k triangles. Anything a town repeats (barrels, crates, sacks, jars, nets) should come in nearer 600, rerolled or rebuilt at a lower budget. These numbers are a proposal until a Quest perf trace of a merged town confirms them.
- **What stays out.** Anything that moves, opens or is picked up stays a separate object.
