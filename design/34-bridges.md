# 34 -- Stone bridges

The bridge is `bridge-stone`, an ordinary generated mesh (§29, adaptive build §43) that ships as `public/gen-props/bridge-stone.glb` + `.webp`: 17 m long, 2000 triangles, a 512 px map. It is not shipped yet, and no renderer places or walks a bridge. The road planner (§35, `src/v2/layers/roads.js`) decides where each one stands and emits it as `bridges` in the plan.

## What the road planner reserves

`STONE_BRIDGE = { span: 14, xb: 8.5, bank: 3, inner: 1.6 }` is the mesh's unscaled size, with the origin on the river's centre line at the water and local +x along the road:

| Field | Value |
|---|---|
| `span` | 14 m of water crossed, banks at x = ±7 |
| `xb` | 8.5 m half-length, so each end runs 1.5 m past its bank onto the road |
| `bank` | 3 m, the road height above the water where each end meets it |
| `inner` | 1.6 m half-width of the walkable road between the parapets |

At a crossing the planner scales x by the water's width over `span` (0.7 to 1.8), y by the tip height over `bank` (0.7 to 1.3) and z by the road width over `2 * inner`, chaining spans where one would stretch further (§35 Bridges). A bridge mesh built to this frame drops in without changing the plan.
