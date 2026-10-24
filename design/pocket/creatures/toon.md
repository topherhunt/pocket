# Toon creature meshes

Wild creatures move from the gritty-realistic mesh set (`tools/concept/mesh-sources.json`) to the cel-shaded set the peoples use (`tools/concept/mesh-sources-toon.json`, art in `design/pocket/art/mesh-sources-toon/`). A picked toon mesh is promoted into `tools/creatures/work/<id>/` (its `batch-remesh.json` entry carries `toon: true`) and rigged fresh in `rigs/<id>.json`; the classic workspace moves to `work/_classic/<id>/` and its rig file to `tmp/rigs-classic/<id>.json` (`tmp/toon-promote.mjs`). The atlas tile is 256 px (`ship-roster.mjs` `TILE`); 512 px was reviewed and judged not worth it.

## Picks

Every roster form takes its toon mesh except these, which keep the current rigged mesh:

reedpiper, skimmerstrider, rattle, echowing, avalanche, rimeling, bergtusk, lumenmoth, hollowstalker, olmling, dripfang, glintshoal

## Rigging notes

All 137 picks are rigged and shipped.

- **Multiple tails** (paddlebill, pyrefox's fan, solarch and aurorawing plumes) use `extraTails`.
- **sandhydra**: three heads on necks from one body that runs straight back into one tail (re-rolled to that shape instead of rigging a forked tail).
- **rootcrawler**: a serpent body with 35 `ripple` legs that wave down each side on `slither`.
- **solarch**: the mesh is mid-flight with talons 0.19 m up; `perch` stands it on its feet in ground clips.
- **Flight**: a form flies when it ships a `fly` clip (stridekit is the one flightless bird). fogwing stays on the flyer plan, walking with insect clips. glimmergrub went insect -> serpent; the wyvern-to-quadruped and insect-to-spider changes do not change how a creature moves.
- **Re-rolled for their legs** (art and mesh replaced, rigged fresh): mirebastion (a spider on three legs a side, `leg3` absent), thornking (six real legs, an insect), abyssweaver (eight legs plus a pedipalp `arms` pair), shardreaper (six legs, four scythes as `arms`). bladewing stands on its feet through `perch`.
- **Odd leg counts** that the IK gait cannot plant ride as `ripple` chains on the gait clips: capstalker's fifth pair and pitcherjaw's centre front leg. rotcrown's fifth pair is a real IK leg (`leg5`, ten-leg phases). dirgetoad moves by `hop`, which `ship-roster` takes as its walk.
- Glow `boxes` in `rigs/<id>.json` are in the canonical frame of the mesh they were fitted to, so a creature switching mesh needs its boxes refitted.

## Glow

Emissive parts use the `glow` spec in `rigs/<id>.json` (see `glowOf` in `tools/creatures/rig-kit.mjs`): boxes for a specific part, `warm` for molten cracks, `bright` for pale eyes. Glow reaches the review pages only: `ship-roster` drops the `_GLOW` mask and the glow extras, and `wild-creatures.js` has no glow path, so no shipped wild creature glows yet.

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

Also lit from the prompts: kilnback and cinderwyrm (`warm`), duskmane and thornking (`bright` eyes in a head box), mirebastion (tower windows, a plain box: the windows are dark albedo), shardreaper (ice body, boxes).

Candidates from the prompts, unconfirmed. Measured on the toon albedo, `warm` would light most of glassclaw (98%), solarch (74%), cinderhound (49%), sunscarab (45%) and ironhorn's rust mane (36%), and `bright` most of a pale head (mirajack 88%, peakstalker 72%), so each needs boxes over the part instead:

- `warm` cracks: ironhorn, glassclaw, cinderhound, sunscarab (crest), solarch (feathers)
- `bright` eyes: stumpowl, pebblekin, hoodoo, peakstalker, mirajack (third eye)
- boxed part: lumenbell (bell, tendrils), nightpelt (rosettes), rotcrown (toadstools), nightvane (wing eye spots), sapweaver (resin bulb), mawgarden (nectar tendrils), bogpip and dirgetoad (throat), sunmite (back pebble), geodlet (shell cracks), icewisp (body), rimeworm (heart), glimmergrub (spots), rimecap (shell mushrooms), lumenmoth (wing spots, on its kept mesh)
