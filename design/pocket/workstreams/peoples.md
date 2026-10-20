# Workstream: peoples and NPCs

**Goal:** what each of the six peoples looks like, wears, carries and does all day; the NPC types the world needs from each; and in engine, crowds where every person looks a little different while each people and gender is one instanced draw.

**Read first:** bible §5 (peoples, settlements, names), §4 (testimony table), §1 (cultures are serious); DESIGN §27 (creature pipeline: rig maps, the `human` clip plan, baked puppets), §43 (sealed remesh), §30 (leafkin, already in engine); `src/v2/render/villagers.js`, `src/v2/render/baked-puppet.js`, `tools/creatures/ship-biped.mjs`; `../tribes-game/docs/design/art-pipeline.md` "Variety cheaply" and `../tribes-game/src/client/recolor.ts` (the region-mask recolour).

**Owns:** `design/pocket/art/peoples/`, `tools/concept/peoples.json`, `tools/concept/peoples-mesh.json`, `design/pocket/art/peoples-mesh/`, `design/pocket/peoples/`. In engine: `src/v2/render/villagers.js` and the NPC look code beside it, and the `human` clip specs. `baked-puppet.js` is shared with creatures: say what you change.

## Decided (Topher, 2026-10-20)

- **Realistic, Horizon Zero Dawn style**, not tribes-game's cartoon look. The §43 remesher is what should make realism survive at low triangle counts; proving that is part of this stream.
- **Two human meshes, a man and a woman**, maybe a third for a child; every human, named characters included, is one of them. The top tier is capped at about 2000 triangles, the same as creatures, even though heads stay boxy at that budget.
- **One mesh per people and gender**, drawn as one `InstancedMesh` per LOD tier through the baked puppets (clips baked into a vertex-animation texture, skinned in the vertex shader).
- **Humans, Bonewardens and Rememberers share the human skeleton and clips.** Windsworn have talon feet and bird-jointed legs, so they probably need their own leg chain and walk. Humans go first.
- **Every clip is authored** as a spec under `tools/creatures/anim/clips/human/` and solved per rig, never retargeted from a library.

## Per-person variety, in one draw call

Each instance carries a few cheap channels, all read in the shader:

1. **Region tints.** A mask painted over the mesh's UVs splits skin, hair, cloth and accent; each instance gets its own colour for each, scaled by the painted brightness so folds and shading survive (tribes-game `recolor.ts`). The baked puppets already carry one per-instance tint.
2. **A skin-layer index** into a texture array of a few variants painted in that same mesh's UV space (beard, freckles, grime, tattoos, wear). These can't come from new generated images: a new image gives TRELLIS a new mesh with new UVs.
3. **Uniform scale**, a few percent either way. Per-bone proportions are off the table, since one bake serves every instance of a skeleton.
4. **Later:** accoutrements (hats, hoods, beards) as mesh parts hidden per instance by a bitmask (TASKS Human villages, option 1).

## Deliverables, in order

1. **Human mesh sources** (`peoples-mesh.json`): a man and a woman, realistic HZD style, neutral A-pose with limbs clear of the body, plain backdrop, clothing in plain recolourable fields. Three takes of each are in `art/peoples-mesh/`. Topher picked `human-man-b` and `human-woman-a`, and only picks get meshed, since every mesh is another draw per tier. The style keeps clothing fitted and ending at the hip (a coat or skirt fuses the legs for skinning), hair tied close, no beard and empty hands (those become skin layers and accoutrements), and cloth light and undyed so the region tint can push it anywhere.
2. **Mesh to puppet:** TRELLIS → §43 tiers → rig → `human` clips → ship. No vendor rigging (Topher): we place the bones and bind the vertices ourselves, with one skeleton per mesh in Blender and each §43 tier auto-weight-bound to it (Topher's intent). The tool is the rig kit (`tools/creatures/rig-kit.*`, DESIGN §44), which this stream owns now. Both picks are rigged (`rigs/human-man-b.json`, `rigs/human-woman-a.json`, `work/<id>/rigged.glb` about 530 KB) on the `human` plan: an A-pose rest, 24 joints (pelvis, three spine, neck, head, and per side hip/knee/ankle/toe and clavicle/shoulder/elbow/wrist plus one finger bone, without which the library's 52 `curl` keys move nothing), and an arm `neutral` of spread -0.45 and elbow 0.1 that carries the straight A-pose arm to the carriage the library was tuned on. All 21 human clips build clean on both, with `run`/`run-carry` at crouch 0.1; sheets are in `work/<id>/sheets/`. The lower tiers copy the 2000 tier's weights (nearest-surface transfer) rather than heat-binding on their own, so an LOD switch moves each vertex on nearly the same bones: half the L1 weight gap to the nearest 2000-tier vertex is a mean of 0.03 at 1000 and 0.06 at 500 for both, against 0.06/0.10 with per-tier heat weights, with Chest the worst bone at 500 (0.16). Any kit change must keep the 149 creature rigs passing `scripts/check-anim.mjs`, plus one `rig-kit.mjs all <id>` spot-check under the watchdog. `tools/peoples/mesh.mjs trellis|remesh <id>` drives one id per process (a TLS fault poisons a process's HTTP/2 session) through `runTrellis` and `remeshCreature`, into `tools/creatures/work/<id>/`. Both picks are meshed and tiered at 2000/1000/500 with `remesh --ray 0.02 --ray-far 0.05 --cage 0.01 --focus 'z>0.85:4' --normals transfer` (seal 128, 0 crossings, the far ray filling 1-2% of texels; the source is about 1 unit tall, so 0.02 is about 3.5 cm on the body). The body survives every tier. The face is better than with the default bbox-relative rays (about 14 cm, which reached from the chin into the shadowed throat and baked a beard), but not yet good: the head gets 3.5x density at 2000 (about 500 triangles; focus strength 8 and 16 reach only 3.9x and 4.0x) and is still boxy. Triangles aren't what limits it: a two-pass collapse that gave the head 910 of 2000 (scratchpad test, monkeypatched over `remesh_tier`) looks the same, because every tier comes from the 128 seal and the head is only about 17 voxels tall in it; a bright streak across the nose came from the low mesh's smoothed normals over a collapsed ridge, and `--normals transfer` (dense normals copied onto the tier) removes it on the man and leaves a faint one on the woman; and the man's jaw is darker than his cheeks in the texels themselves, shadow baked into the TRELLIS colour. A shorter ray (0.012, with `--ray-far 0.06` filling the 14% it misses) clears the jaw but turns the eyes into dark squares, splits the cheek and frays the belt edge, so 0.02 is the kept balance. Texels aren't the limit either: a 2048 px bake looks no better than 512, nor does unwrapping with the head scaled 2x so it gets twice the texels per metre. The woman has a pale patch on the hip at every tier: a real pocket flap in her source, kept as geometry; it stays for now while Topher looks at it. The head has to win its share of the 2000 from the body. Bakes are colour only (no normal map), and gloss is a flat roughness from the rig's `gloss` (0 for both), applied at bind.
3. **The variety spike:** thirty villagers, one draw per tier, no two alike at conversation distance. Gate it in `scripts/check-villagers.mjs`: draws per tier and the per-instance channels actually differing.
4. **Per-people sheet:** body plan and scale against a human; dress and materials by biome; what they carry; how they move and gesture; how they show anger, welcome and grief, since trust is read off NPCs before any number is shown (§5); their script and hue for the language glyphs (§5 Languages). Drafted in `../peoples/`, one sheet each plus a scale table for doors and a script/hue table; the gestures, scripts and hues are proposals awaiting Topher.
5. **NPC type list per people**, each with a job in the systems: drafted as an "NPC types" table in each sheet, carrying `../quests/spine.md`'s leader, sponsor and decoy and bible §6's caretakers. Topher liked the proposals: where each **stranded stranger** lives (a human among the Mirefolk, a Leafkin in a forest-coast village, a Windsworn at the Leafkin's forest edge, a Mirefolk in a desert caravan town, a Bonewarden at a Windsworn pass, a Rememberer in the Bonewardens' unlit back halls) and a Rememberer elder. Basic phrasebooks come from a hard-to-find wandering pedlar, not the innkeeper (bible §5).
6. **The survivor** from the opening (§7) and **the hermit** (`../quests/shipmate.md`): characters, not new meshes. Each is a fixed set of the per-instance channels on the shared man or woman (tints, a skin layer such as the hermit's age and faint violet eyes, accoutrements), written down so the instance is the same every time it spawns.
7. **The nonhumans**, Bonewardens and Rememberers on the human skeleton, then Windsworn with their own legs. Mirefolk are saurian and need a check of their concept art against the human skeleton.

## Done when

Thirty distinct human villagers walk a village in one draw per tier, Topher has seen and reacted to every people's art, and each people has a sheet and type list that trust-languages and quests can attach dialogue to.

## Depends on / feeds

- Feeds architecture (scale of doors and rooms), trust-languages (who witnesses what), quests (sponsors, strangers).
- Leafkin already exist (§30); keep their engine look unless Topher asks to change it.

## Open questions


- Rememberers' tentacle arms and mouth-curtain (§5): extra bones hung off the human arm chain, or a vertex-shader sway over a plain arm?
- Rememberers are pure black with glowing eyes, so eyes carry every expression: how many, and how do colour, brightness or blinking show anger, welcome and grief? In engine the mesh is tinted black and only the eyes are emissive.
- Bible open question 1: no desert or jungle people of their own. The draft gives the desert to human caravan towns and the jungle to the Mirefolk.
