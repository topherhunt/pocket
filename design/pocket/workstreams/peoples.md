# Workstream: peoples and NPCs

**Goal:** what each of the six peoples looks like, wears, carries and does all day; the NPC types the world needs from each; and in engine, crowds where every person looks a little different while each people and gender is one instanced draw.

**Read first:** bible §5 (peoples, settlements, names), §4 (testimony table), §1 (cultures are serious); DESIGN §27 (creature pipeline: rig maps, the `human` clip plan, baked puppets), §43 (sealed remesh), §30 (leafkin, already in engine); `src/v2/render/villagers.js`, `src/v2/render/baked-puppet.js`, `tools/creatures/ship-biped.mjs`; `../tribes-game/docs/design/art-pipeline.md` "Variety cheaply" and `../tribes-game/src/client/recolor.ts` (the region-mask recolour).

**Owns:** `design/pocket/art/peoples/`, `tools/concept/peoples.json`, `tools/concept/peoples-mesh.json`, `design/pocket/art/peoples-mesh/`, `design/pocket/peoples/` (meshing, rigging and glow findings in `meshing.md`), the rig kit (`tools/creatures/rig-kit.*`, `tools/creatures/anim/`, DESIGN §44), `tools/peoples/`, `tools/creatures/rigs/<people>-*.json`, `tmp/people-preview.html`. In engine: `src/v2/render/villagers.js` and the NPC look code beside it, the `human` clip specs, and the settlements (`src/v2/layers/settlements.js`, `src/v2/render/settlements.js`, `src/v2/render/dwellings/`). `baked-puppet.js` and `src/creature-glow.js` are shared with creatures: say what you change.

## Decided (Topher, 2026-10-20)

- **Style on trial (2026-10-21): tribes-game's stylized look** (Portal Knights-like low-poly, flat hand-painted colour fields with clear-cut edges) with rugged primitive clothing, because the realistic HZD meshes came out blurry at 512 px textures. `peoples-mesh.json` now holds that style for every people (`<people>-male|female-<take>`). Topher's picks: `human-male-a`, `human-female-a`, `mirefolk-male-a`, `mirefolk-female-a`, `bonewardens-male-a`, `bonewardens-female-a` (horns and skulls vary by sex), and one mesh for every Leafkin (`leafkin-female-a`), Windsworn (`windsworn-male-a`, varied by instance tint plus recoloured texture variants) and Rememberer (`rememberers-female-e`, each arm forking into two mirrored tentacles that droop nearly to the floor, replacing `-a`, whose tentacle bundles read as gloves; accepted 2026-10-21 though the tentacles should wiggle more; eyes glow bright violet; subtle variation still to find). Every source image is kept for later review, the realistic `human-man-b` and `human-woman-a` sources and meshes too. If the style holds, creatures may follow.
- **Two human meshes, a man and a woman**, maybe a third for a child; every human, named characters included, is one of them. The top tier is capped at about 2000 triangles, the same as creatures, even though heads stay boxy at that budget.
- **One mesh per people and gender**, drawn as one `InstancedMesh` per LOD tier through the baked puppets (clips baked into a vertex-animation texture, skinned in the vertex shader).
- **Every people is on the `human` plan and its clips,** each mesh with its own skeleton: the Windsworn's bird legs, the Mirefolk's tails and the Rememberers' tentacles are extra bones on it, not plans of their own (deliverable 7).
- **Every clip is authored** as a spec under `tools/creatures/anim/clips/human/` and solved per rig, never retargeted from a library.

## Per-person variety, in one draw call

Each instance carries a few cheap channels, all read in the shader:

1. **Region tints.** A mask painted over the mesh's UVs splits skin, hair, cloth and accent; each instance gets its own colour for each, scaled by the painted brightness so folds and shading survive (tribes-game `recolor.ts`). The baked puppets already carry one per-instance tint.
2. **A skin-layer index** into a texture array of a few variants painted in that same mesh's UV space (beard, freckles, grime, tattoos, wear). These can't come from new generated images: a new image gives TRELLIS a new mesh with new UVs.
3. **Uniform scale**, a few percent either way. Per-bone proportions are off the table, since one bake serves every instance of a skeleton.
4. **Later:** accoutrements (hats, hoods, beards) as mesh parts hidden per instance by a bitmask (TASKS Human villages, option 1).

## Deliverables, in order

1. **Mesh sources** (`peoples-mesh.json`, takes in `art/peoples-mesh/`) -- **in.** Per people and sex, a neutral A-pose with limbs clear of the body on a plain backdrop, clothing in plain recolourable fields, hair tied close, no beard and empty hands (those become skin layers and accoutrements), and cloth light and undyed so the region tint can push it anywhere. Only picks get meshed, since every mesh is another draw per tier. Clothing should end above the knee: a long coat or skirt fuses the legs for skinning. The shared style block pulls every take toward hands, so a nonhuman limb needs a positive length-and-droop prompt (the Rememberer's `-e`/`-f`), not a "no hands" line. Generate with `node --env-file=.env tools/concept/generate.mjs peoples-mesh --budget=<ledger+cost> --only=<ids>`; the ledger stood at $27.08.
2. **Mesh to puppet** -- **in for all nine picks** (plus the realistic `human-man-b`/`human-woman-a`): TRELLIS, §43 tiers at 2000/1000/500, our own rig and bind (no vendor rigging), all 27 `human` clips (sit, eat, cower and lie each `-in`/`-idle`/`-out`, the out a `reverses` of the in; DESIGN §27), packed to `tools/creatures/work/<id>/rigged.glb`. Flags, face findings, weight-transfer numbers and gates: `../peoples/meshing.md`. Left: faces stay boxy at 2000 triangles (the 128 seal is the limit, not triangles or texels); the woman's hip pocket awaits Topher.
3. **Ship and the variety spike** -- **not started; first up.** None of the new peoples is in `public/creatures/` yet (the shipped bipeds are the older role meshes, `farmer.glb`, `guard.glb` and the rest, plus `leafkin.glb`), and `villagers.js`, `residents.js`, `town-residents.js` and `townsfolk.js` still play the old single clips (`sit`, `idle-sit`, `sleep` and the like), which must move to the `-in`/`-idle`/`-out` names as each people ships. Then thirty villagers, one draw per tier, no two alike at conversation distance, gated in `scripts/check-villagers.mjs` (today it gates leafkin village behaviour only): draws per tier and the per-instance channels actually differing. The Rememberer's eyes must survive the engine's black instance tint (`../peoples/meshing.md` Rememberer eyes).
4. **Per-people sheet** -- **drafted, awaiting Topher.** Body plan and scale against a human; dress and materials by biome; what they carry; how they move and gesture; how they show anger, welcome and grief, since trust is read off NPCs before any number is shown (§5); their script and hue for the language glyphs (§5 Languages). In `../peoples/`, one sheet each plus a scale table for doors and a script/hue table; the gestures, scripts and hues are proposals.
5. **NPC type list per people** -- **drafted; strangers and elder approved.** An "NPC types" table in each sheet, carrying `../quests/spine.md`'s leader, sponsor and decoy and bible §6's caretakers. Topher liked where each **stranded stranger** lives (a human among the Mirefolk, a Leafkin in a forest-coast village, a Windsworn at the Leafkin's forest edge, a Mirefolk in a desert caravan town, a Bonewarden at a Windsworn pass, a Rememberer in the Bonewardens' unlit back halls) and a Rememberer elder. Basic phrasebooks come from a hard-to-find wandering pedlar, not the innkeeper (bible §5).
6. **The survivor** from the opening (§7) and **the hermit** (`../quests/shipmate.md`) -- **not started; needs deliverable 3's channels.** Characters, not new meshes: each a fixed set of the per-instance channels on the shared man or woman (tints, a skin layer such as the hermit's age and faint violet eyes, accoutrements), written down so the instance is the same every time it spawns.
8. **Settlements and dwellings** -- **in, outside only.** Each nonhuman people has sited settlements on the v3 island (`src/v2/layers/settlements.js`, registered with the plan) and a procedural dwelling generator (`src/v2/render/dwellings/`), merged to two draws a settlement and gated by `scripts/check-dwellings.mjs`. Inhabitants are data (`v2settlements.folk`) until deliverable 3 ships puppets. Sitings, looks and open points: `../peoples/dwellings.md`.
7. **The nonhumans** -- **in**, rigged with the humans (deliverable 2), each a `human` skeleton with extra bones: none for Bonewardens and Leafkin, digitigrade legs and a feather `tail` for the Windsworn, a dragged lifted `tail` for the Mirefolk, forked `twin` tentacle arms and violet glowing eyes for the Rememberer. Bone layouts, tail lift (`tools/peoples/tail-lift.mjs`, rerun after any library edit) and the eye glow: `../peoples/meshing.md`. Left: the tentacles should wiggle more (Topher, deferred); lying back and sitting up sweep the tail through straight-down for a few frames (the pitch handle can't swing the base alone).

## Done when

Thirty distinct human villagers walk a village in one draw per tier, Topher has seen and reacted to every people's art, and each people has a sheet and type list that trust-languages and quests can attach dialogue to.

## Depends on / feeds

- Feeds architecture (scale of doors and rooms), trust-languages (who witnesses what), quests (sponsors, strangers).
- Leafkin already exist (§30), and their engine model is the look (Topher): leaf detritus crossed with an insect, never pointy-eared elves.

## Open questions

- Rememberer tentacle wiggle: a secondary sway layer on the tentacle joints in the gait/idle specs, or a vertex-shader sway? Deferred by Topher.
- Rememberers' mouth-curtain (§5): it only follows the head now; a vertex-shader sway, or leave it?
- Rememberer eye expression: the eyes carry every mood (proposal in `../peoples/rememberers.md`); the glow is one constant now, so brightness, slit shape or blink needs a per-instance channel (deliverable 3).
- Windsworn texture variants for the recolour, not yet painted.
- Bible README line 37 still names the HZD style; the bible is Topher's to edit.
- Bible open question 1: no desert or jungle people of their own. The draft gives the desert to human caravan towns and the jungle to the Mirefolk.
