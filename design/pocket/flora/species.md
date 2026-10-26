# Pocket flora: species per biome

**Status: signed off by Topher.** Mesh sources are generated per this list.

## The budget: geometries, not species

An instanced layer pays one draw call per mesh tier per geometry, and the Quest allows about 40-50 (DESIGN §5). The forest alone spends 16 today on four tree species at four tiers each. The far cards are free by comparison: every scatter's cards share one `SharedCards` mesh, so a card is a picture in that pool, not a draw.

So variety comes from two places:

- **Paid: a new geometry.** Each one costs a draw per mesh tier while any of it is in view.
- **Free: a new picture, tint or size on a geometry already drawn.** Per-instance scale, yaw and tint are free today. A per-instance texture layer is also possible: §5 says the prop shader takes it with no shader change, though no mesh bed uses it yet. A flower is a picture on the grass bed, and a krummholz is a small pine.

**The cap per biome:**

| Slot | Max geometries | Mesh tiers | Draws |
|---|---|---|---|
| Canopy | 2 | LOD0, LOD1, then the card | 4 |
| Small (understory and ground) | 2 | LOD0, then the card | 2 |

That makes at most 6 draws per biome, on top of the beds every biome shares (grass, fern, litter, the card pool). You see two biomes at a border, so the worst case is about 12. A geometry shared by two biomes (the pine, the palm, the hanging strands) is counted once.

**Canopy scale is liberal.** There is no hero slot: a landmark tree is the same mesh at the top of a wide scale range, roughly 0.5x to 3x, rarest at the top. A towering pine, an elder oak, a lone spire juniper and a mangrove whose roots you walk into are all just big instances. Two things follow: a big instance must hold its tiers out to a farther distance (LOD by bounding radius, not a fixed range), and a mesh painted with tiling textures must take its texture scale from world space, or a 3x tree has 3x bark.

The smalls lean to the invented plants (marked ✦), which have a fantasy twist. Glow is an emissive term on a plant's own material. Lichen is a rock material, not flora.

## Routes

- **gen** -- an existing generator, maybe with a new preset or layer.
- **new** -- a new card generator (deliverable 5), for blades and strands TRELLIS can't reconstruct.
- **mesh** -- image → TRELLIS → §43 remesh. Over about 3 m it is painted with the world's tiling textures (`src/mesh/paint.js`, §28); under that it keeps TRELLIS's own map. Crowns are solid too, with no alpha-tested leaf cards, for the Quest's fill cost. The look is realistic at low poly: the source asks for a photoreal tree with a dense crown of overlapping clumps and deep hollows, so the depth lives in the silhouette and the baked colour and normal maps, not in the triangle count. A faceted low-poly source reads as balls on sticks (the first oak trial). Canopy tiers are 4000/2000/1000 triangles; smalls keep 2000/1000/500.
- **free** -- a picture, tint or size on a geometry already drawn.

## Forest

| Slot | Species | Route | Used by |
|---|---|---|---|
| Canopy | Pine, up to towering | gen: `tree-bank.js` | |
| Canopy | Oak, up to an elder oak in a clearing | mesh | Bristleback roots under oaks; elder oaks are Grovebearer country |
| Small | ✦ **Antlerbush**: a woody shrub growing in paired antler forks, budding leaves at the tines; it roots where a Bowerstag sheds | mesh | Bowerstag browses and sheds here |
| Small | Fly agaric | gen: `mushroom-bank.js` | **Leafkin** gather them (§30) |
| Free | Saplings: pine and oak at small scale | free | Bowerstag browses thicket |
| Free | Thistle; ✦ **moonbell**, pale bells that glow faintly at night | free: grass bed pictures, moonbell emissive | Thistlehog; Foxmoth feeds on moonbells |

Ferns are the shared fern bed. Birch, aspen and the other four mushroom species stay in the code but leave the Pocket forest. Deadwood (stump, log) is its own existing layer and isn't counted here.

## Swamp

| Slot | Species | Route | Used by |
|---|---|---|---|
| Canopy | **Mangrove**: a tangled stilt-root mass under a low spreading crown, hung with grey moss. The towering ones have root arches you walk into | mesh (moss rides on the same geometry) | Mirefolk stilt towns; Morrowmaw's pool beside a towering one |
| Canopy | **Drowned tree**: bleached grey dead trunk standing in water | mesh | What the Corruption leaves standing |
| Small | ✦ **Gulletwort**: a man-high pitcher plant, veined pitchers on a leaf rosette | mesh | Pitcherjaw passes for one |
| Small | ✦ **Mistpuff**: grey puffballs on the hummocks that burst into a spore cloud when trodden on | mesh, one puffball (the scatter clusters them) | **Proposal:** the swamp's spore-cloud hazard (bible §2) |
| Free | Reeds and cattails along every channel | free: the grass bed at reed height, a cattail picture | Reedpiper wades them |
| Free | **Mire sedge**: tall coarse grass on the hummocks | free: grass bed tint and height | **Mirefolk paddock fodder**: Sedgeback herds graze it |

**Walk-in mangroves need other streams.** Walking into the roots needs a collider shaped to the arches, not the trunk cylinder trees get now. Hollows or dwellings tucked in the roots are architecture's and peoples' to place; flora supplies the tree and the clear space under it.

Cut by the cap: bog lily and lantern lotus (Mirenymph and Skimmerstrider used the pads). A lily pad is the first candidate for a slot if mistpuff isn't the hazard. Peat moss is the hummocks' ground material.

## Jungle

| Slot | Species | Route | Used by |
|---|---|---|---|
| Canopy | **Strangler fig**: a lattice of roots round a dead host trunk, a broad crown, lianas hanging off it; the largest wrap a ruin pillar | mesh (lianas ride on the same geometry; the pillar is architecture's) | **The Strangler** is a tree by day; every fig in the jungle is cover for one |
| Canopy | **Palm**: fan and feather palms | mesh trial, or a new palm generator (shared with the date palm) | |
| Small | ✦ **Snapjaw**: a waist-high flytrap with toothed lobes a metre across, snapping at whatever brushes it | mesh | The jungle's venomous-ambush hazard |
| Small | ✦ **Lanternfruit**: a low tree hung with glowing orange fruit | mesh | Blossomlance pollinates it; Bloomsloth's garden fruits |
| Free | Giant ground fern | free: the fern bed at 3-4x | |
| Free | Orchids | free: on the strangler's texture | Bloomsloth, Greatcoil |
| Ground | **Trumpetbloom**: arching stalks nodding hot-pink trumpets with a gold throat; **flamebract**: a 1.5 m stalk of red-orange boat bracts; **fiddlecrown**: curled fiddleheads tipped cold cyan; **stripeleaf**: a fountain of emerald leaves banded cream and rose; **padlily**: spotted violet-teal pads flat on the damp ground with a pink bud | built in code, one solid mesh and one painted 128 px layer each (`tools/trees/flora-ground.mjs`), joined to the flora bank so they cost no draw | Mildly fantastical: bright where the forest floor is only green. Topher, 2026-10-23 |

Cut by the cap: tree fern and bromeliad. Jewelback lived in the bromeliad pools and needs another home.

## Desert

| Slot | Species | Route | Used by |
|---|---|---|---|
| Canopy | **Candelabra cactus**: tall ribbed column with upturned arms, 2-6 m, towering ones to 12 m | mesh | |
| Canopy | **Date palm**, only at oases | the jungle palm with a date picture | Caravan towns at the oases |
| Small | ✦ **Saltspire**: finger-thick succulent spires crusted in white salt, on the salt flats | mesh | |
| Small | ✦ **Wellbarrel**: a bulbous water-storing barrel cactus taller than a person. Tapping one restores thirst and worsens the mirage hallucinations | mesh | Vitals (DESIGN §33) |
| Free | Reeds at the oases | free: the swamp's reed picture | Wellshell knows every oasis |
| Free | Dry grass tufts | free: grass bed, straw tint | |

Cut by the cap: prickly pear and thornscrub (Cinderfox set thornscrub alight; dry grass can burn instead).

## Canyon

| Slot | Species | Route | Used by |
|---|---|---|---|
| Canopy | **Joshua tree**, the common one: a shaggy trunk forking into 5-8 limbs, each tipped by a ball of spike leaves over a hanging beard of dead ones | built in code (`flora-proc.js` `joshua`, sealed wood, one triangle per leaf), its bark and leaf tiles painted in code too | |
| Canopy | **Juniper**, rare: a twisted silver deadwood trunk with dark tufted foliage on the live side; the largest stand alone on pinnacles | mesh | Windsworn aeries; Gyreking's spire |
| Small | ✦ **Stonecup**: a squat succulent with a red-rock rind that passes for a pebble by day and opens a scarlet flower at dusk | mesh: the open flower is a second picture, or a second geometry if it must change shape | Mimicry, like Hoodoo |
| Small | **Wellbarrel** (shared with the desert), a squat barrel plant at 0.8-1.3x | mesh | |
| Small | ✦ **Ladder vine**: woody ropes hanging tens of metres down sheer faces | new: hanging-strand generator | **Proposal:** climbable |
| Free | Dry bunch grass | free: grass bed, straw tint | |

The canyon has no scrub mesh; its second small plant is the wellbarrel, and tall crag rocks (`scatter.md`, Canyon rocks) block sight lines. The ladder vine and free small flora are unbuilt. Cut by the cap: sage and cliff rosette.

## Snow

| Slot | Species | Route | Used by |
|---|---|---|---|
| Canopy | **Snow-laden pine** | the forest pine with its snow layer (`setLeafSnowVary`), so the forest border shares it | |
| Canopy | **Bristlecone**: a contorted silver trunk, mostly dead, a few tufts of live needles; ancient ones at the top of its range | mesh | |
| Small | ✦ **Snowcandle**: a 2-3 m spire of white woolly rosettes up a single stem | mesh | Bonewardens light shrines beside them |
| Free | Krummholz: dwarf pines at the treeline | free: the pine, small | |
| Free | ✦ **Frostbell** (blue, frost-edged) and yellow cushion flowers | free: grass bed pictures | **Bonewarden flowers**, planted on their terraces |

One small slot is open.

## Caverns

| Slot | Species | Route | Used by |
|---|---|---|---|
| Small | ✦ **Glowcap**: tall pale-stemmed mushrooms with a glowing blue-green underside, in troops; colonies 2-3 m tall on rock mounds | gen: `mushroom-bank.js` new species, emissive | Lumenmoth feeds on them; Mycelid spreads them; Rememberer cities light by them |
| Small | **Pale roots** from the ceiling | new: hanging-strand generator (shared with the canyon); caves (§39) places them | |
| Free | ✦ **Rimecap**: the frost-white glowcap of the cold caves | free: glowcap picture | Rimecap's shell |
| Free | Pale fern under light shafts | free: the fern bed, pale tint | |

Cave moss is the cave floor's material (§39).

## What this asks for

**New card generators** (deliverable 5): hanging strands (canyon, caverns) and, only if the mesh trial fails, a palm. Plus grass bed pictures (thistle, moonbell, reeds and cattails, frostbell, cushion flowers) and the glowcap mushroom.

**Mesh sources** (deliverable 3): all 17 species, two images each, in `flora-mesh.json` as `<species>-1`/`-2` (rerolls with a changed prompt take the next pair: `oak-3/4`, `oak-trunk-1..4`, `mangrove-3..6`, `gulletwort-3/4`, `lanternfruit-3/4`, `saltspire-3/4`). One pick per species is meshed (two for the oak), and its twin is the fallback. The picks and their tiers are reviewed one at a time in `tmp/flora-review.html` on the dev server (`#<id>` picks the asset). Asked-for glow mostly didn't render in the images; it becomes an emissive term on the material instead.

**First mesh pass.** TRELLIS reconstructs every pick well, crowns, root lattices and spines included; only the stonecup lost its red rind (re-roll or retint). The §43 sealed remesh melts crowns into smooth blobs and fills dense root lattices into a solid skirt, and it misbakes the wellbarrel's texture. Solid bodies come through intact: drowned tree, candelabra, gulletwort, mistpuff, snowcandle and antlerbush.

So most trees keep their meshed wood and get their leaves another way. The shipping build of each species, and every texture layer its draw samples with where that layer comes from, is the manifest `tools/trees/flora-species.js` (`FLORA`, `floraLayers`); the review page reads it and fails if a built tree's layer count disagrees.

- **Tiled repaint** (`tools/trees/flora-paint.js`): faces split bark or leaf by the bake's hue, and each takes a 128 px FLUX tile (`flora-tiles.json`, output in `../art/flora-tiles/`, made seamless in code by `tools/trees/flora-tiles.mjs`) in place of the 1024 px canopy bake. Bark UVs wrap each limb's local axis (the direction its neighbourhood's normals are perpendicular to), so the grain runs along every root and branch; leaves take `src/mesh/paint.js` planar projection. Bark vertex colour is the bake's relative luminance times a voxel ambient occlusion, so the nooks go dark.
- **Oak** is `oak-trunk-3` at its 1000-triangle tier, a bare trunk with limbs radiating all round, wearing `oak-bark-1` at 2.4 m a tile. Its crown is generated (`tools/trees/flora-foliage.js`): one closed surface blending a shell round the upper wood with an ellipsoid round all of it (`round`, so it reads round from below rather than as a cross of limbs), folded in and out by noise, with a band round the wood always inside that grows from nothing at the trunk to full at the farthest tips (`tipCover`), so every tip is covered and the trunk stays bare. Its underside rises toward the trunk (`dome`), so from beneath you look up into a shallow dome before the rim hangs low over the tips. The crown is capped at 2000 triangles, wears `oak-leaf-1` at 3 m and is shaded by occlusion alone; it draws double-sided, because decimation can fold it through itself and single-sided those folds show as holes. Wood wholly inside it is dropped. The source must name limbs reaching toward and away from the viewer, or it reconstructs as a flat fan; judge it with the review page's `?view=top`, `?view=below` and `?view=under` (from the ground outside the crown).
- **Juniper** (`juniper-2`) and **bristlecone** (`bristlecone-1`) keep their TRELLIS bake on the bark, because the twisted grain can't be tiled, and tile `<species>-needle-*` at 1.2 m on the foliage. Bark fills only 13% of the 1024 bake, so `packBark` cuts out just the bark charts and packs them into four 128 px layers (`barkPack: 4`): each chart's triangles are rasterized and dropped into the first free spot, so small charts nest in the gaps of big ones, at the largest scale that fits, with a 1 px gutter dilated from the chart's edge. That keeps 43-47% of the bake's linear detail, about a 450 px bake; the needle faces get planar UVs on the tile. Their needles bake grey-green, so each passes a looser `leafTest` to `paintTier`; the bristlecone's also sets `above`, so the moss on its root flare stays bark.
- **One draw per tree.** A draw is one mesh in one material, however many textures it samples. Every flora tree is one mesh in one `layerMaterial` (`flora-paint.js`): its textures are 128 px layers of one array texture, and a per-vertex `texLayer` picks the layer, the way the engine's prop material does (`src/textures.js`, `src/material.js`). Every layer is 128 px, including the juniper's and bristlecone's packed bark, so all of them join the shared array. An atlas with the leaf tile in a corner can't repeat without shader wrapping, and its mips bleed across sub-rectangles, which is why the engine uses an array.
- **In engine.** `node tools/trees/flora-export.mjs` (dev server running) builds every manifest species as the review page does and writes `public/flora/`: `<id>.bin` (prop-material layout in metres, foot on the origin, welded; layout in `src/props/flora-bank.js`), `flora.json` (biome, height, reach, layer provenance) and each layer as `<id>-<k>.png`, opaque. The camera-facing cards (strangler vines, lanternfruit) export as static crossed pairs, since the prop material has no facing path. The 22 layers are shared layers 111-132, listed per species in `src/textures.js` `FLORA_LAYERS`; leaves snow as foliage and bark as wood. `flora-bank.js` loads the meshes and bakes one spun canopy card per species through `bakeImpostor`, for the shared `SharedCards` pool. `tmp/flora-cards/index.html` shows both. Lost in engine: the fruit's glow (the prop material has no per-layer unlit), single-sided bark, and snow on the far cards (the pool draws none).
- **Mangrove** is `mangrove-3` (six stilt roots, all three tiers), repainted with `mangrove-bark-2` and `mangrove-leaf-1`.
- **Strangler fig** and **palm** are procedural (`tools/trees/flora-proc.js`), in about 3100 and 640 triangles. The strangler's trunk, about 5 m across at the waist, is a bundle of nine roots: ridges round an hourglass core that twist up it, swelling and fading, deep-grooved so it reads as many roots rather than a tiled column, and spreading at the foot into buttresses that start just under the ground so the base sits flat. It wears `strangler-vine-1` under a generated crown in `strangler-leaf-1` (folded like the oak's), with vine cards in `strangler-vine-2` hanging from the crown's underside. Each card turns about its own vertical axis to face the camera in the vertex shader, so it reads as a round aerial root while the rest of the mesh stays put. The palm is a crooked, lumpy, tapering trunk on a gentle curve, kinking a fresh way every few rings without the kinks adding up to a lean, in `palm-bark-1` at 2.4 m a tile, and 36 fronds in `palm-frond-2`, each a 12-triangle scoop (six either side of the midrib, tapering to it at stem and tip, edges lifted). Young fronds stand from the head and old ones droop from up to a sixth of the way down the trunk.
- **Lanternfruit** is a fruitless crown, because baked fruit reads as orange blotches: `lanternfruit-4` (only its 2000 tier seals; `lanternfruit-3` seals none), repainted with `lanternfruit-bark-2` and `lanternfruit-leaf-2`. The fruit are opaque ellipse cards that yaw to face the camera, unlit so they glow, about 24 of them, weighted to hang from the crown's underside (`tools/trees/flora-fruit.js`), folded into the tree's mesh as its last layer.
- **Gulletwort** stands its pitchers in a ring (`gulletwort-3`, signed off), so it reads from every side. A source whose parts stand in a row reconstructs as a flat fan.
- **Saltspire** is `saltspire-4`, one clump of six stems of uneven height (all three tiers), so the scatter can combine clumps into an irregular jumble.
