# Workstream: creatures

**Goal:** the 150-form roster, from a table that satisfies bible §6's quotas to creatures that live in the world: concept art, then meshes, rigs, clips and sounds, biome by biome.

**Read first:** bible §1 (tone), §3 (elements), §6 (rules), §2 (biomes); DESIGN §27 (creature pipeline: image → Tripo mesh → rig → clips, and its spend model).

**Owns:** `design/pocket/creatures/`, `tools/concept/roster-manifest.mjs`, `tools/concept/creatures.json`, `design/pocket/art/creatures/`. In-engine creature code goes wherever §27 already puts it.

## Deliverables, in order

1. **Roster v1.** `../creatures/roster.md` is v0 and passes its tallies; get Topher's reaction to names and families. `node tools/concept/roster-manifest.mjs --check` prints the tallies.
2. **Concept art, one image per family** (stages side by side). Generated from the roster; review it as a set per biome: is every stage a dramatic transformation rather than a bigger copy (§6 principle 3), does a signature feature still tie the family together (principle 4), and can you guess the element from the silhouette (principle 2)? A family whose stages won't come out distinct gets rewritten or split.
3. **Per-family sheet** for the families that go into the engine first: size, gait, diet, activity cycle, reaction to the player, world-use move and its side effect, egg site and needs, evolution condition (§6 proposal).
4. **Forest first in engine.** The forest is the starter biome and the shipwreck coast (§7), so its 22 forms go through §27 first, with the strider (Aurora's, re-skinned if needed).
5. **Sounds.** Every wild sound in a biome belongs to a tameable creature (§6 principle 6). Each family's **Sound** column becomes a clip list.

## Done when

The roster passes its own tally check; every family has art Topher has seen; the forest's creatures roam the forest with their sounds.

## Depends on / feeds

- Depends on terrain for where each biome is.
- Feeds combat-taming (stats, moves, Respect), corruption (Guardians are warped creatures), quests (egg and apex quests), peoples (which creatures each people keeps).

## Open questions

- Which biomes' rivers and lakes each **Waters** family actually stocks, and whether the water stays thin in the desert and canyon.
