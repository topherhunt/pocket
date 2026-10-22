# Workstream: creatures

**Goal:** the 150-form roster, from a table that satisfies bible §6's quotas to creatures that live in the world: concept art, then meshes, rigs, clips and sounds, biome by biome.

**Read first:** bible §1 (tone), §3 (elements), §6 (rules), §2 (biomes); DESIGN §27 (creature pipeline: image → mesh → rig → clips, and its spend model); [44-rig-kit.md](../../44-rig-kit.md) (the rig kit, the clip faults, glow).

**Owns:** `design/pocket/creatures/`, `tools/concept/roster-manifest.mjs`, `tools/concept/creatures.json`, `design/pocket/art/creatures/`, the mesh sources (`tools/concept/mesh-sources.json`, `design/pocket/art/mesh-sources/`), `tools/creatures/rigs/*.json` for the non-human forms, `tools/creatures/anim/`, and `src/creature-glow.js`. `tools/creatures/rig-kit.*` is shared with peoples (it added the human plan, `twin` arm chains and glow's `bright`/`steady`); say what you change. The in-world renderer is wildlife's (`src/v2/render/wild-creatures.js`); this stream hands it shipped puppets.

## Deliverables, in order

1. **Roster v1: in.** `../creatures/roster.md` has 150 forms in 90 families, and `node tools/concept/roster-manifest.mjs --check` passes. Topher's reaction to names and families isn't recorded anywhere.
2. **Concept art, one image per family: in.** 89 images in `design/pocket/art/creatures/` for 90 families. The missing family hasn't been identified. The per-biome set review (§6 principles 2-4) isn't recorded.
3. **Per-family sheets: not started.**
4. **Forest first in engine: partial, blocked on shipping.**
   - **Done:**
     - Every non-human form has a mesh source, a TRELLIS mesh, a rig and the full clip set (idle, walk, run or slither, alert, eat-down/loop/up, sleep-in/idle, attack, flinch). That's 149 rigs: the roster's 150 forms less one.
     - `node scripts/check-anim.mjs` is green and `npm run build` passes.
     - Rig workflow, faults and tuning: 44-rig-kit.md. Review on `/creature-clips.html?ids=<id>` once each form is packed.
   - **Left:**
     - Nothing reaches the game: `rig-kit pack` writes only `tools/creatures/work/<id>/rigged.glb` (gitignored), and no form is shipped to `public/creatures/`. Wildlife's deliverables 3, 5 and 6 wait on this.
     - The ship step (LOD tiers, card bake, puppet materials, like `wildlife.js` does for the stag) is unbuilt. It reads `litter-cards.js`, `prop-arena.js` and `material.js`, which flora just rewrote.
     - Topher hasn't said whether to start shipping, or with which forms.
5. **Sounds: not started.** Every wild sound in a biome belongs to a tameable creature (§6 principle 6), and each family's **Sound** column becomes a clip list.

**Glow.** Fire-flicker emissive for pyrefox (flame tails), cinderbog (lava cracks), fenlure and wispmother (lures), plus the Rememberer's eyes. Topher approved it on the condition it has no meaningful Quest cost. It's built and tuned on the review pages only, not in the game. The shader and the rules any game renderer must follow are in 44-rig-kit.md under `glow`. Cinderbog keys on hue (`warm`) at `[1, 0.28, 0.03]` × 1.5, matching the concept art's orange. Its mesh carries the lava as blotches rather than the art's bands; glow boxes over the back and tail would give bands at no cost.

## Done when

The roster passes its own tally check; every family has art Topher has seen; the forest's creatures roam the forest with their sounds.

## Depends on / feeds

- Depends on terrain for where each biome is.
- Feeds combat-taming (stats, moves, Respect), corruption (Guardians are warped creatures), quests (egg and apex quests), peoples (which creatures each people keeps), wildlife (the shipped puppets).

## Open questions

- Ship now, and which forms first? The forest's 22 is the plan; the four glow forms are what would make the glow visible.
- Which family has no concept art, and which form has no rig?
- Which biomes' rivers and lakes each **Waters** family actually stocks, and whether the water stays thin in the desert and canyon.
