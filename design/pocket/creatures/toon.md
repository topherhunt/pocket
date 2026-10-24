# Toon creature meshes

Wild creatures move from the gritty-realistic mesh set (`tools/concept/mesh-sources.json`) to the cel-shaded set the peoples use (`tools/concept/mesh-sources-toon.json`, art in `design/pocket/art/mesh-sources-toon/`, unrigged meshes in `tools/creatures/work/<id>-toon/`). The atlas tile is 256 px (`ship-roster.mjs` `TILE`); 512 px was reviewed and judged not worth it.

## Picks

Every roster form takes its toon mesh except these, which keep the current rigged mesh:

reedpiper, skimmerstrider, rattle, echowing, avalanche, rimeling, bergtusk, lumenmoth, hollowstalker, olmling, dripfang, glintshoal

## Rigging notes

- **paddlebill**: the toon mesh has two tails; the rig needs a chain for each.
- **sandhydra**: three heads on necks from one body that runs straight back into one tail (re-rolled to that shape instead of rigging a forked tail).
- Glow `boxes` in `rigs/<id>.json` are in the canonical frame of the mesh they were fitted to, so a creature switching to its toon mesh needs its boxes refitted.

## Glow

Emissive parts use the `glow` spec in `rigs/<id>.json` (see `glowOf` in `tools/creatures/rig-kit.mjs`): boxes for a specific part, `warm` for molten cracks, `bright` for pale eyes.

Requested by Topher:

| Form | Glowing part |
|---|---|
| emberwick | middle of the back of the thorax |
| fenlure | antenna bulb tip |
| wispmother | lanterns atop the head stalks |
| pyrefox | tail tips |
| undertow | lure tip |
| chimeworm | some of the beads |
| rimebear | eyes |

Candidates from the prompts, unconfirmed:

- `warm` cracks: ironhorn, glassclaw, kilnback, cinderwyrm, cinderhound, sunscarab (crest), solarch (feathers)
- `bright` eyes: duskmane, thornking, stumpowl, mirebastion (tower windows), pebblekin, hoodoo, peakstalker, mirajack (third eye)
- boxed part: lumenbell (bell, tendrils), nightpelt (rosettes), rotcrown (toadstools), nightvane (wing eye spots), sapweaver (resin bulb), mawgarden (nectar tendrils), bogpip and dirgetoad (throat), sunmite (back pebble), geodlet (shell cracks), shardreaper (ice body), icewisp (body), rimeworm (heart), glimmergrub (spots), rimecap (shell mushrooms), lumenmoth (wing spots, on its kept mesh)
