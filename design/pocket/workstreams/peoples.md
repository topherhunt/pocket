# Workstream: peoples and NPCs

**Goal:** what each of the six peoples looks like, wears, carries and does all day; the NPC types the world needs from each; and in engine, crowds where every person looks a little different while each people and gender is one instanced draw.

**Read first:** bible §5 (peoples, settlements, names), §4 (testimony table), §1 (cultures are serious); DESIGN §27 (creature pipeline: rig maps, the `human` clip plan, baked puppets), §43 (sealed remesh), §30 (leafkin, already in engine); `src/v2/render/villagers.js`, `src/v2/render/baked-puppet.js`, `tools/creatures/ship-biped.mjs`; `../tribes-game/docs/design/art-pipeline.md` "Variety cheaply" and `../tribes-game/src/client/recolor.ts` (the region-mask recolour).

**Owns:** `design/pocket/art/peoples/`, `tools/concept/peoples.json`, `tools/concept/peoples-mesh.json`, `design/pocket/art/peoples-mesh/`, `design/pocket/peoples/`. In engine: `src/v2/render/villagers.js` and the NPC look code beside it, and the `human` clip specs. `baked-puppet.js` is shared with creatures: say what you change.

## Decided (Topher, 2026-10-20)

- **Realistic, Horizon Zero Dawn style**, not tribes-game's cartoon look. The §43 remesher is what should make realism survive at low triangle counts; proving that is part of this stream.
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

1. **Human mesh sources** (`peoples-mesh.json`): a man and a woman, realistic HZD style, neutral A-pose with limbs clear of the body, plain backdrop, clothing in plain recolourable fields. Three takes of each are in `art/peoples-mesh/`; the proposed picks are `human-man-b` and `human-woman-c`, pending Topher. The style keeps clothing fitted and ending at the hip (a coat or skirt fuses the legs for skinning), hair tied close, no beard and empty hands (those become skin layers and accoutrements), and cloth light and undyed so the region tint can push it anywhere.
2. **Mesh to puppet:** TRELLIS → §43 tiers → rig → `human` clips → ship. No vendor rigging (Topher): we place the bones and bind the vertices ourselves. The creature session's working plan, not yet approved, is one skeleton per mesh in Blender, with each §43 tier auto-weight-bound to it. Whether that extends `blend-rig.py` or reuses tribes-game's `rig.py` is the creature session's call, so don't build on either until it's decided. The human case (A-pose rest, about 22 joints with clavicles, one hand bone, ankle plus rigid toe, and similar weights across tiers so an LOD switch doesn't pop) has been sent to it. Our TRELLIS and remesh driver imports `runTrellis` (`tools/creatures/workspace.mjs`) and `remeshCreature` (`tools/mesh/remesh.mjs`), with `batch-mesh.mjs` as the reference: one Node process per TRELLIS task (a TLS fault poisons the process's HTTP/2 session) and dense settings `{decimationTarget: 300000, textureSize: 2048}`.
3. **The variety spike:** thirty villagers, one draw per tier, no two alike at conversation distance. Gate it in `scripts/check-villagers.mjs`: draws per tier and the per-instance channels actually differing.
4. **Per-people sheet:** body plan and scale against a human; dress and materials by biome; what they carry; how they move and gesture; how they show anger, welcome and grief, since trust is read off NPCs before any number is shown (§5); their script and hue for the language glyphs (§5 Languages).
5. **NPC type list per people**, each with a job in the systems:
   - Humans: villager, tamer (fights you on the road), enchanter, alchemist, creature handler, innkeeper, fisher, wreck-picker, caravan trader (desert).
   - Leafkin: forager, elder, mushroom priest, trickster.
   - Windsworn: aerie sentinel, elder, falconer.
   - Mirefolk: breeder and egg-keeper, paddock hand, trader.
   - Bonewardens: bone-keeper, gardener, gatekeeper.
   - Rememberers: listener, scholar, the hermit who teaches their tongue.
   - Every people: a **stranded stranger** living among another (§5).
6. **The survivor** from the opening (§7): one human, designed as a character rather than a type, on the shared human mesh or their own.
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
