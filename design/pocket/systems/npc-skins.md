# NPC skins: attire painted onto the shared human meshes

Locked: painted skins are the approach for human attire (Topher, 2026-11-04). All male humans share one InstancedMesh and all female humans another (`peoples/variety.md`). A skin is a replacement colour atlas for the same mesh and UVs, so a different outfit costs no draw call. Ruling: `00-requirements.md`, Art ("The skin wardrobe"; "NPC skins change style and shape, not only colour"; "The survivor's look"). Regions share the one outline; attire is distinct by painted style, palette and pattern only (Topher, C23, 2026-11-04).

## Wardrobe

30 looks per gender in `scripts/skins/looks.json`, each with `set` and `role`. Skin tone and hair vary per look through `who`.

| Set | Men (30) | Women (30) |
|---|---|---|
| unique | survivor (rags), hermit | hermit |
| common | farmer, sailor, villager, enchanter | weaver, villager, innkeeper, enchanter, alchemist |
| forest | hunter, woodcutter, fisher, guard | herbalist, ranger, fisher, shepherd |
| snow | villager, trapper, blacksmith, guard | villager, trapper, weaver, shieldmaiden |
| swamp | villager, fisher, trapper, healer | villager, fisher, farmer, healer |
| jungle | villager, hunter, farmer, alchemist | villager, hunter, farmer, alchemist |
| canyon | villager, miner, shepherd, guard | villager, miner, shepherd, guard |
| desert | villager, caravan-trader, tamer, artisan | villager, caravan-trader, tamer, artisan |

Roles are the names in the shipped manifests (`looks.json` ids are longer, e.g. `m-swamp-eeler` has role trapper).

### Regional identity

Each region owns a palette and a motif so it reads at game distance (`region-sheet.mjs` draws every set as a row on the real mesh). Prompts in `looks.json` must keep it: a region whose prompt says only "grey linen and mud" comes back as undifferentiated beige.

| Region | Signature |
|---|---|
| forest | leaf green and bark brown, leaf-shaped stitching (woodcutter's red check is the exception) |
| snow | pale blue-grey, white fur trim, knotwork hems |
| swamp | algae green, teal and mustard, woven reed, fish-scale jackets, patchwork |
| jungle | saturated orange, cream and indigo, spiral tribal patterns |
| canyon | brick red and terracotta orange, turquoise beads, stepped zigzag woven bands |
| desert | cream and indigo, headwraps and face veils |
| common | neutral wool and linen, working aprons; worn in every region by the inn, potion and enchanter staff |

## Workflow (scripts/skins/)

`make-skin.mjs` runs the whole chain; the pieces run alone too.

1. `render-control.mjs`: a software orthographic rasteriser renders the mesh as a flat-coloured mannequin from four views (front, side, back, other side) into a 2x2 sheet of 512 px cells. Region colours come from the vary mask (skin, hair, cloth, accent), headlamp shading. No browser or Blender needed.
2. `restyle.mjs`: one FLUX 3 image-edit call (`black-forest-labs/flux-3-image` with the sheet as `input_references`, 1:1, 1K) repaints the whole sheet from a clothing prompt (`looks.json`: shared head and tail plus per-look clothes). One call for all four views keeps the garment consistent across them, and the model keeps the silhouette to within a pixel or two.
3. `project.mjs`: `tools/peoples/uvbake.mjs` gives every atlas texel its body point and normal. Each texel is looked up in the four views (depth-tested against the mesh's render, weight cos^3 of normal vs view, grazing under 0.2 dropped, 4 px inside the silhouette, background-coloured samples dropped). Texels no view sees well (about 31 percent, mostly armpits, crotch, scalp and soles) copy the nearest well-seen texel in 3D. Islands are dilated 4 px.
4. `contact-sheet.mjs` draws chosen skins on the mesh from front, back, side; `region-sheet.mjs <out.png> <mesh-id>` draws every look of a gender, front view, one row per set. `serve.mjs` serves the repo for the proof page.

Run: `node --env-file=.env scripts/skins/make-skin.mjs --look=m-farmer --budget=4` (or `--mesh --name --clothes`; `--reuse` re-projects an existing sheet for free). Rerunning a look rerolls it; FLUX 3 takes no seed. `scripts/skins/make-all.mjs --budget=<ledger total + run cost> [--redo=a,b]` makes every look that lacks a master, three at a time.

Output: masters at `tools/peoples/skins/<mesh>--<name>.webp`, 512x512 over the mesh's UV square (twice the shipped size, so the downsample antialiases). `scripts/skins/pack.mjs` then scales each master to 256 px and writes the shipped pair `public/creatures/skins/<mesh>.webp` (a 6-column sheet, about 760 KB) and `<mesh>.json` (`tile`, `cols`, and each look's `name`, `set`, `role`). Then run `node tools/creatures/marionette/bake.mjs`, which photographs every skin for how people look from afar ([far-creatures.md](../wildlife/far-creatures.md) "Shipping"); `scripts/check-marionettes.mjs` fails until it has.

## Cost

$0.048 per skin (FLUX 3, one call), $3.98 for the wardrobe including the 20 swamp, canyon and forest rerolls of the regional-identity pass ($0.96), logged in `tools/concept/spend.jsonl` under manifest `npc-skins`; `restyle.mjs` refuses past `--budget` counted over that manifest. Projection is free and takes about a second.

## What failed or was not tried

- Direct image-to-image on the atlas is hopeless: the UV islands are shattered (hundreds of tiny patches, `tmp/skins/base-both.png`), so a 2D model sees noise. Not paid for.
- Per-view separate generations were not tried; the single 2x2 sheet was consistent enough that they were unnecessary.
- No inpainting model for unseen texels; nearest-in-3D copy is crude (hence flat patches under arms and on soles).

## Limits, stated plainly

- The silhouette cannot change. The mesh already has a sleeveless tunic with ragged hem (men) and a dress with shoulder flaps (women), plus leg wraps and bracers. A skin recolours and re-details those: sleeves, aprons, belts, trousers and boots all read, but only inside the existing outline. Long skirts, cloaks, hats and bulky collars cannot exist (C23 settled: no per-region garment meshes). Trousers read because the legs are bare skin geometry painted as cloth.
- The survivor's one-shoulder shirt is painted: the tunic's left shoulder is drawn as bare skin and the shirt as a diagonal sash. From front and back it reads well; in profile the geometry still shows a full tunic edge, and there is no hanging cloth over the shoulder.
- Lighting is baked in by the model (soft shading, rope shadows). The game's lit material double-lights it; reduce baked shading in the prompt if that shows on device.
- Skin tone, hair colour and beard are baked per skin. The per-instance skin and hair tint of the vary system does not apply to a skin layer (the mask matches the base atlas, not the repaint), so tone variety comes from more skins, or by painting the skin mask per skin later.
- Faces: without the explicit line in `looks.json`'s head prompt (two open eyes, brows, nose, mouth) FLUX 3 can leave a face blank. Hands and wrists can speckle; thin silhouette texels sometimes carry a halo of the grey background. Faces soften at 256 px; judge them at talking distance.
- Seen texels are only front, back and two sides at 512 px; the top of the head, soles and inner thighs are borrowed, not painted.

## Runtime cost

A shipped skin is the mesh's whole UV square at 256x256, with mips.

| Format | Per skin | 60 skins |
|---|---|---|
| RGBA8 (shipping) | 341 KB | about 20 MB |
| ASTC 4x4 | 85 KB | about 5 MB |

No extra draw calls: two texture arrays, one per gender, and one per-instance value. The other costs are texture memory and one upload hitch at boot, hidden by the opening fade. The repo has no ASTC compressor yet (no ktx, toktx or basisu installed).

## Client consumption

Each gender's sheet is sliced at boot into one `DataArrayTexture` (sRGB, mipmaps), so all 30 looks of a gender draw in that gender's one InstancedMesh.

- `humans.js` `loadWardrobe(id)` fetches the sheet and manifest; `dressPlain(plain, asset, wardrobe)` hands the array to `varyMaterial`.
- `baked-puppet.js` `SKIN_FRAGMENT` samples the `sampler2DArray` at the mesh's own UVs. The layer index has no spare room in `aVaryA/B/C` (16 attribute limit), so it rides in `instanceColor.r` beside the overlay layer (`VARY_LAYER_STEP` is 8).
- `humans.js` `townOutfit(looks, biome, trade, key)` draws by key from the town's biome set; a trade (`TRADE_ROLES`) takes the matching role from that set or `common`. The survivor and the hermits are named outright. `src/game/world/people.js` sets `puppet.paint.layer` from the outfit name and throws on a name the manifest lacks.
- A hermit stands at each hermitage, its gender drawn from the seed.
