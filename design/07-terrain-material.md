## 7. Terrain material

> **Covers:** the v5 ground -- what each vertex stores, the shader that reads it, which triangles take the cheap path, the tiles, the cost.
> **Read this when:** touching `src/game/world/terrain.js`, `src/world/ground-layers.js`, `field.groundAt` in `src/v5/terra.js`, or the `ground` bytes of the bake.
> Port of Aurora's per-biome ground (`00-requirements.md`, "Ground textures per biome, from Aurora"). Aurora's `terrain-material.js` stack (grit and macro bakes, stipple frame, snow-line dither) is not used.

### Two programs

Terrain chunks and `far.mesh` are `MeshLambertMaterial`s: vertex colour times the lighting chunk (`lighting.patch`, vertex mode), patched in `onBeforeCompile`. The vertex colour says what the ground is tinted like; the ground tile gives it grain and material.

- **Cheap** (`pocket-ground-cheap`): one fetch. `far.mesh` uses it too.
- **Blend** (`pocket-ground-blend`): layer weights, the cliff, the way overlay.

The bake sorts every `.mesh` index cheap first and stores `blendStart`; `mergeMeshes` keeps that order across a chunk. A chunk with a tile at L1 or finer draws twice, one group a program. A coarser chunk draws once, all on blend unless every triangle is cheap, because far chunks hold few pixels and a second draw would buy little.

### What a vertex stores: `ground`, four bytes

| Byte | Meaning |
| --- | --- |
| A | layer index of the main layer |
| B | layer index blended toward |
| w | weight of B, 0-255 |
| light | baked light (ao, sun, cave dark) over `LIGHT_SCALE` 1.2 |

`snapGround` (`ground-layers.js`) makes a vertex single-layer (`w = 0`) when `w < 2/255` or `A == B`, and all-B when `w > 253/255`; this is what makes whole regions take the cheap path.

Layers, in index order: `forest, jungle, swamp, cobble, canyon, snow, sand, mud, path, wood, rock`. Desert has no layer of its own; `biomeLayer` gives it `sand`, and throws for a name that is not a biome. No vertex names `cobble` or `path`: only the overlay draws them.

| Layer | File in `public/terrain/` | Source | Metres a repeat |
| --- | --- | --- | --- |
| forest | `forest.webp` | Aurora | 2 |
| cobble | `cobble.webp` | Aurora; alpha is 0.5 + 0.5 * stone mask | 3 |
| rock | `rock.webp` | Aurora's cliff and boulder stone (`public/rocks/stone.png`, 128 px, upscaled to 256) | 4 |
| sand | `sand.webp` | AI generated (`tools/concept/ground-tiles.json`, `design/pocket/art/ground-tiles/`) | 4 |
| path | `path.webp` | AI generated, same place | 2 |
| snow | `snow.png` | older tile, 128 px | 4 |
| jungle, swamp, canyon, mud, wood | `ground-<name>.png` | `scripts/make-ground-tiles.mjs`, 128 px | 4 |

Tiles load at 256 px into one `DataArrayTexture` (sampler2DArray, sRGB, mipmapped, anisotropy 4), 3.8 MB; a 128 px tile is upscaled. All but `cobble` and `path` are divided by their per-channel linear mean and rescaled to a mean of 0.5, so they add grain and mineral colour without moving the vertex-colour palette. The overlay's two keep their colour, because they replace the ground rather than modulate it; they multiply by the `light` byte so they sit in the same shade.

`field.groundAt(k, y)` (`src/v5/terra.js`) picks the pair per vertex, first match wins:

1. wood deck (non-stone): `wood`
2. cut water bed: `mud`
3. sand weight >= 0.5 within the beach height: `sand`
4. coast rock weight >= 0.5 with no deck: `rock`
5. else the room's own biome layer as A, blended toward the nearest other room's layer as B by the room blend weight; partial sand weight blends A toward `sand`

`.water` pieces carry `[mud, mud, 0, 0]`; each `far.mesh` sample carries `[biomeLayer(room), same, 0, 255]`.

Cliffs are not stored. A vertex's cliff weight is `1 - smoothstep(CLIFF_FULL, CLIFF_FLAT, normal.y)` (0.64 to 0.707, 50 to 45 degrees), so a forest slope tilting into a cliff needs no data and survives welding, simplification and LOD changes. The vertex colour fades to rock over the same band (`src/v5/mesh.js`).

The bytes ride every bake stage with the other vertex arrays: `clip.mjs` (`STRIDE` 13; a cut vertex takes the nearer endpoint's layers and an interpolated light), weld, plane verts, the split chain and `simplify.mjs` (a collapse keeps one end's bytes). `FORMAT` is 3; an older package is refused until rebaked.

### Ways

Roads and paths are not vertex data: a 1 m path on a 1 m mesh would be jagged, and it would drag every neighbouring triangle onto blend for no visible reason. Each tile with a way near it has a `.ways` file (`scripts/bake/ways.mjs`): 128 x 128 x 2 bytes at 0.5 m a texel, road then path, `255 * (1 - d / 4 m)`. The client keeps a 2048 px RG `DataTexture` torus over 1024 m, one 128 px cell per tile (`i mod 16, j mod 16`), 8.4 MB, updated with `copyTextureToTexture` as chunks arrive. A shared-cell tile with no file writes zeros, so a stale neighbour never shows.

Path segments come from walk edges of kind `path` and `door`, road segments from each road's hops. Bridges, ladders, drops and ropes draw no way. A way paints every surface at its xz except cliffs, with no height test, so a cave directly under a road shows it on its floor. Half-widths: road 1.5 m, path 0.5 m. The road's edge follows the cobble's stone mask, 0.6 m inward at most, and the path's the tile's brightness, up to 0.4 m past the half-width.

Each way has a band (`WAY_BAND`), in metres from its centreline: solid inside `inner` (road 0.85, path 0.27), untouched past `outer` (road 1.7, path 0.95), ragged between. `carveWays` cuts L0 along those two lines, and L1 along roads' only, marching-triangles on the distance field, so the ragged edge is its own run of triangles. Cuts are keyed by edge, so two neighbours agree and no T-junction opens. Triangles in the core get cloned corners naming `cobble` or `path`, which the cheap program draws, taking colour from the light byte as the overlay does so the two match across the cut. Rock and any corner past 45 degrees are never recoloured. L1 simplifies from L0 with a corridor locked 0.5 m past a road's `outer`, because the corners of a long simplified triangle do not show the band. Paths are not carved at L1: a tile can hold 400 m of them, which triples L1 and spends the selection budget on what covers few pixels at that range. L2 and L3 descend the free ladder and are not carved.

### The shaders

Cheap vertex: `flat` varyings for the layer (rock when `normal.y <= CLIFF_FULL`), the face's plane (the largest of `|normal|`: xz, xy or zy) and `1 / metres`. Cheap fragment: `diffuseColor.rgb *= texture(uGround, vec3(planeUv * vInvScale, vLayer)).rgb / 0.5`. The plane is `flat`, so a steep face is one fetch and one clean mip, as Aurora's cliffs are.

Blend vertex: three `vec4` varyings of layer weights (`wA` on A, `wB` on B), the cliff weight, the light. Blend fragment takes derivatives once, outside every branch, and every fetch is `textureGrad` (a guarded implicit-LOD fetch is undefined; it shows as sparkling pixels along borders):

- one ways fetch, always
- rock on the face's plane when the cliff weight is above 0.002; the weight is frayed by the rock tile with Aurora's `smoothstep(0.3, 0.7, w + t * w * (1 - w) * 2)`
- a layer only if its weight is above 0.002, skipped when the frayed cliff is at 0.998
- the path tile when within 0.9 m of the path's centre, the cobble when within 1.9 m of the road's; road wins, and neither paints a cliff

So a pixel in a way's ragged edge runs three fetches: ways, ground, the way's tile.

UVs are world metres, so a tile meets itself across chunks at any repeat size.

### Cheap and blend triangles

`pathOf` (`ground-layers.js`) classes a triangle by its corners, and `splitTriangles` (`ways.mjs`) adds the ways:

| Class | Rule | Program |
| --- | --- | --- |
| `rock` | all three corners have `normal.y <= 0.64` | cheap, even under a way |
| `ground` | same single layer at all corners (`w = 0`), `normal.y > 0.707`, and either in a way's core or with no way inside `outer` | cheap |
| `blend` | everything else | blend |

`scripts/check-ground-paths.mjs` reports the shares on a package (GAME_PKG, else the one `latest.json` names), gates LOD0 at 60% cheap, and throws if a cheap triangle needs blending or a corner disagrees with the way mask: a core corner must be solid way, any other past every way's reach. The full island (869 tiles, 748 with ways):

| Mesh | Triangles | ground | rock | cheap |
| --- | --- | --- | --- | --- |
| L0 | 13,487,019 | 52.2% | 20.4% | 72.6% |
| L1 | 1,471,681 | 36.4% | 17.1% | 53.5% |
| L2 | 767,219 | 33.7% | 12.5% | 46.2% |
| L3 | 275,550 | 19.1% | 22.8% | 41.9% |
| far.mesh | 24,322 | | | 100% |

What matters is pixels, and L1's triangle share undersells it: its many blend triangles are the small ones along roads and uncarved paths. Blend's share of terrain pixels, standing at 1.6 m (`far.mesh` counted as cheap):

| View | Blend pixels |
| --- | --- |
| open beach | under 1% |
| forest, 14 m off a road | 10% |
| on a road | 33% |
| beside a cliff | 40% |
| on a path | 45% |

What stays on blend near a way is the ragged edge itself: on a 1 m path that is most of the path. The rest is genuine transitions, biome blends and the 45-50 degree cliff band, whose triangles L1 leaves large. A chunk coarser than L1 stays one draw on blend, so distant ways survive.

### Transparency

Alpha test, never alpha blend, for foliage and cutouts (`alphaTest 0.5`, `alphaToCoverage`): blending needs sorting and cannot be instanced. Blending is reserved for water, aurora and mist cards.

### Not verified

Quest 2 frame time of either program (desktop headless only).
