# Per-person variety

How every person drawn through one people mesh looks different while the mesh stays one draw per tier. Code: `src/v2/render/humans.js` (looks), `src/v2/render/baked-puppet.js` (the VARIETY block, `varyMaterial`), `tools/peoples/paint-variety.mjs` (the atlases), `tools/peoples/uvbake.mjs` (body-space painting).

## The look

A look is `{ mesh, gender, skin, hair, cloth, accent, layer, scale }`: four 24-bit region colours, one overlay layer (or none) and a uniform scale.

- `humanLook({ gender, skin, tints: { hair, cloth, accent }, layer, scale })` builds one from colours and throws on a gender with no mesh, a colour over 24 bits or a layer the atlas lacks.
- `rollHumanLook(key, gender)` is a deterministic roll from an integer key: a skin from the SKIN palette, hair, cloth and accent from theirs, each jittered; a layer by LAYER_ODDS (a beard for men only); scale within three percent.
- `bodyLook(body, key, named)` is a townsfolk role's look: the role's theme (cloth, accent, a fixed layer, and for the shopkeepers, hunter and miner a fixed skin and hair) with the person's own skin, hair and scale rolled from `key`. `named` is a key of `NAMED` (survivor, hermit): the same fixed look whatever the key, and a throw if the body stands on the other mesh.
- `nativeLook(gender, vary, key, role)` is the nonhuman peoples' version, which paints inside the mask's own palette (`vary.color`).
- `paintPuppet(puppet, look)` writes a look to a baked puppet's `paint` and is a no-op in skinned mode (`?puppets=skinned` has no paint).

Looks are keyed, never stored: a person's key is hashed from the world seed and her id, so she is the same every spawn. Townsfolk keep the key in `vkey` and re-hash it when a traveller becomes a resident.

## The atlas

`<id>.vary.webp` is seven tiles side by side, each half the colour atlas's layout (and the colour atlas is the tier atlas, stacked 512/256/128, so one painting serves all three tiers): column 0 the region mask (red skin, green hair, blue cloth, yellow accent, black kept as painted), columns 1..6 the overlays in `LAYERS` order: grime, freckles, tattoo, wear, beard, elder. An overlay texel is an RGB colour with an alpha strength. `<id>.vary.json` lists the layers and the mean linear brightness `luma` of the painted texture under each mask region; `loadPeopleMesh` throws if the layers differ from the engine's.

The atlas is code-painted, not generated: regions come from the colour atlas's own clusters and the bone and height behind each texel; the overlays are drawn in body space so a beard lands on the jaw whatever the island layout. The texture is sRGB, no mipmaps, linear filter, `flipY = false`.

## The shader

Region recolour: `mix(diffuse, luma * (skin / L.x * w.x + hair / L.y * w.y + ...), sum w)`, where `w` is the mask and `L` the region's mean brightness, so the painted shading survives the new colour. Overlay: `mix(diffuse, s.rgb, s.a)`. A grey overlay texel (r, g and b nearly equal) is hair-relative: it becomes `hair * s.r`, which is how a beard takes the person's hair colour. The final colour is multiplied by the instance tint (house lighting in `town-residents.js` rides on it).

Per-instance data is packed to stay inside 16 vertex attributes: `aVaryA/B/C` hold the four colours, and the layer index rides in `instanceColor`, whose red is `plain.color * tint` plus `layer * VARY_LAYER_STEP` (8), decoded in the shader. `Material.copy` JSON-clones `userData`, so the vary data lives in a module WeakMap keyed on the settled `plain` material, and `varyMaterial(plain, ...)` must run before the first `makePuppet` for that plain.

## One draw per mesh and tier

A baked puppet batches by its settled `plain` material. Townsfolk and town residents share one plain per mesh (`human-male-a`, `human-female-a`), so all of them are one InstancedMesh per tier whatever their role; the settlement folk do the same per nonhuman mesh. `lookFor` throws if one plain is worn by two skeletons. The LOD ladder is three tiers (2000/1000/500).

## Open points

- Mask quality on the nonhumans is uneven: the Rememberer has about one skin texel, so its recolour is cloth-led.
- The child is the female mesh at child height; `look.scale` is unused for townsfolk (they have `sizeVar`).
- Seven tiles at roughly 3.2 MB of GPU memory per people mesh; nine atlases.
- A named look must match its speaker body's gender (`bodyLook` throws): the survivor rides the `shepherd` body, the hermit `skald`.
- Accoutrements (hats, hoods) as hidden mesh parts are not built.
