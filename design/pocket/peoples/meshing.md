# Peoples: meshing, rigging and glow

How the peoples' picks become puppets, and what was learned getting there. The brief (`../workstreams/peoples.md`) holds status; the kit itself is DESIGN §44, the clip plan §27, the remesh §43.

## Meshing

`tools/peoples/mesh.mjs trellis|remesh <id>` drives one id per process (a TLS fault poisons a process's HTTP/2 session) through `runTrellis` and `remeshCreature`, into `tools/creatures/work/<id>/`. What ships is each pick's adaptive LOD0 at 2000 triangles (`tools/mesh/adaptive/build.mjs <id>`, §43 "Shipping it"), bound by the rig kit. The first pass tiered every pick at 2000/1000/500 with `remesh <id> --ray 0.02 --ray-far 0.05 --cage 0.01 --focus 'z>0.85:4' --normals transfer` (seal 128, 0 crossings, the far ray filling 1-2% of texels; the source is about 1 unit tall, so 0.02 is about 3.5 cm on the body). `rememberers-female-e`'s 500 tier is the one exception with crossings, from the tentacles; it looked clean in the walk preview.

Faces, measured on the realistic `human-man-b`/`human-woman-a` pair:

- The default bbox-relative rays (about 14 cm) reached from the chin into the shadowed throat and baked a beard; 0.02 fixes that. A shorter ray (0.012, with `--ray-far 0.06` filling the 14% it misses) clears the man's jaw but turns the eyes into dark squares, splits the cheek and frays the belt edge, so 0.02 is the kept balance.
- The head gets 3.5x density at 2000 (about 500 triangles); focus strength 8 and 16 reach only 3.9x and 4.0x. Triangles aren't the limit: a two-pass collapse giving the head 910 of 2000 looks the same, because every tier comes from the 128 seal and the head is only about 17 voxels tall in it.
- Texels aren't the limit either: a 2048 px bake looks no better than 512, nor does unwrapping with the head scaled 2x.
- A bright streak across the nose came from the low mesh's smoothed normals over a collapsed ridge; `--normals transfer` removes it on the man and leaves a faint one on the woman. The man's darker jaw is shadow baked into the TRELLIS colour itself.
- The woman's pale hip patch is a real pocket flap in her source, kept as geometry.

Bakes are colour only (no normal map); gloss is a flat roughness from the rig's `gloss` (0 for every pick), applied at bind.

## Rigging

Each pick has `tools/creatures/rigs/<id>.json` and `work/<id>/rigged.glb`, reviewed in `tmp/people-preview.html` (`?ids=`, `clip=`, `tier=`, `zoom=`). The `human` plan: an A-pose rest, 24 joints (pelvis, three spine, neck, head, and per side hip/knee/ankle/toe and clavicle/shoulder/elbow/wrist plus one finger bone, without which the library's `curl` keys move nothing), and an arm `neutral` of spread -0.45, elbow 0.1, carrying the straight A-pose arm to the carriage the library was tuned on.

The lower tiers copy the 2000 tier's weights (nearest-surface transfer) instead of heat-binding on their own, so an LOD switch moves each vertex on nearly the same bones. On the realistic pair, half the L1 weight gap to the nearest 2000-tier vertex is a mean of 0.03 at 1000 and 0.06 at 500, against 0.06/0.10 with per-tier heat weights; Chest is the worst bone at 500 (0.16).

Nonhuman extras on the same plan:

- **Windsworn:** 4-joint digitigrade legs (Hip, Knee, Hock, Ankle), 3-joint `tail` of feathers.
- **Mirefolk:** a 5-joint dragged `tail`, `tailSway` on the gaits.
- **Rememberer (`-e`):** each arm forks at Wrist into TentacleA1-3 (in `chain`) and TentacleB1-3 (the arm's `twin`, so `curl` bends both alike); arm `neutral` spread -0.15, elbow 0.1, because -0.45 crossed the knee-length tentacles in front of the legs.
- **Tail lift:** `tailPitch` in `clipTweaks` for the gaits (Mirefolk only), and the pose clips as `extraClips` copies of the human library with tail pitch keys scaled by how far each key lowers the root, flipped to curl forward in `lie-in`/`lie-idle`, whose hips sit on the bed edge; the `-out` clips reverse these copies. `tools/peoples/tail-lift.mjs` writes them and holds each rig's numbers; the copies don't follow later library edits, so rerun it after one. Held tails stay within about 2 cm of the floor (1 unit tall). Lying back and sitting up still sweep the tail through straight-down for a few frames, because the pitch handle turns every tail joint equally and can't swing the base alone.

Gates for any kit change: `scripts/check-anim.mjs` (all 149 creature rigs) and one `rig-kit.mjs all <id>` spot-check under the 4 GB watchdog.

## Rememberer eyes

`rememberers-female-e`'s rig carries `glow: { color [0.55,0.12,1], strength 1.6, bright, steady }` over a whole-head box (x 0.03-0.14, y 0.82-0.94, z ±0.08). The painted eyes sit at about x 0.06, y 0.91, z ±0.05 and bake to grey (max 0.195 linear), the rest of the head under 0.08, so `bright` keys on 0.06-0.14 in `src/creature-glow.js`. Brighter or redder colours clip to pink-white. Verified in the preview at the 2000 and 500 tiers. In engine the mesh may be instance-tinted black; the key reads `diffuseColor`, so a black tint would kill the glow, and the engine path has to tint before the key or exempt it.
