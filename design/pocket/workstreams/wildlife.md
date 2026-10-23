# Workstream: wildlife

**Goal:** the roster living on the island. Every family where its life says it lives, in herds, packs and swarms, active at its own hours, with the mild ones by the roads and the dangerous ones far out, within the frame budget.

**Read first:** bible §6 (wild behaviour, eggs), §2 Progression (danger, and every tier in every biome); `../creatures/roster.md` (the Life and Egg columns); `../systems/evolution.md` (tier bands), `../systems/combat.md` (packs, the wild AI); DESIGN §27 (creature pipeline, baked puppets), §05 (the LOD table); `src/v2/render/wildlife.js` (today's stag, fox and hare), `src/v2/render/baked-puppet.js`.

**Owns:** `design/pocket/wildlife/`, `src/pocket/habitat.js`, `src/pocket/spawn.js`, and the in-world population: a new `src/v2/render/wild-creatures.js` beside `wildlife.js`, and its gate `scripts/check-wild-creatures.mjs`. `baked-puppet.js` is shared with creatures and peoples: say what you change. Combat-taming owns what happens once a creature notices you (`src/pocket/encounter.js`, `field.js`); this stream hands it the creature.

## Inputs, each owned elsewhere

- **Who:** the roster (creatures stream), and the shipped puppets in `public/creatures/`.
- **Where:** `BiomeQuery` (`src/v3/query.js`), `CoastDistance` (`src/v3/coast.js`), `CavernQuery` (`src/v3/caverns.js`) from terrain; roads, trails and villages from world map's plan.
- **How strong:** `src/pocket/danger.js` (combat-taming, doc `../systems/danger.md`): `TierField` blends the biome tier, `dangerAt` gives 0..1 on the surface or underground from it, `wildRoll(danger, rand)` a tier and level, `safeThreads` the road and town distances; `scripts/lib/island-places.mjs` gives real island places with their danger.

## Deliverables, in order

Deliverables 1, 2 and 4 are in, headless, for every biome and the caverns: [habitats.md](../wildlife/habitats.md) (`src/pocket/habitat.js`) and [spawn.md](../wildlife/spawn.md) (`src/pocket/spawn.js`), gated by `check-wild-creatures`, which is in `npm run check-pocket`. The proposals awaiting the creatures stream are listed in habitats.md. Deliverables 3 and 5 are in engine for the whole roster at once, a single batched draw ([renderer.md](../wildlife/renderer.md)); 6 is open. Today's red gate line is `every family is reachable somewhere: Skimmerstrider`: its still-water cells in the swamp all lie offshore, so it waits on the swamp stream's inland pools.

1. **Habitat table** (`design/pocket/wildlife/habitats.md`, data in `habitat.js`): per family, its biomes, its ground within them (clearings, streams, snags, cliffs, black water, under the forest floor), group size, active hours, and how it reacts to the player, drawn from the roster's Life column. Forest first. The roster stays the creatures stream's; send it what's missing rather than editing it.
2. **The spawn rule, headless:** what stands at a point at a given hour, as a pure function of seed, position and time, from habitat × danger. Gate it on the island: every family reachable somewhere; hatchlings present in every biome; mean level rising away from roads and with biome tier; nothing in the sea or a village.
3. **The roster in engine** (built): every family streamed in around the player from one BatchedMesh of pose-texture-skinned instances, one draw call. Wandering, resting, fleeing and hunting are this stream's (`src/pocket/wild-world.js`); noticing the player and the encounter event are too, with `encounter.js` holding the sense radii and the half circle. Still to measure on device: the frame cost on Quest, and `WEBGL_multi_draw` there (renderer.md, "Budget").
4. **Egg sites** where the roster's Egg column says (a high windy snag, warm mud, a hollow tree), with the parents near them (systems/eggs.md).
5. **The other biomes**, built with 3; the caverns stream the same way (cave groups are laid by `spawn.js`).
6. **Retire the old wildlife** on the island: the stag, fox and hare stay on the old map only.

## Done when

On the island, a walk from a forest road into deep forest meets the hatchlings first and the formidables far out, every forest family can be found, and the frame budget holds.

## Depends on / feeds

- Depends on creatures (puppets, roster), terrain (queries), world map (roads, villages), combat-taming (danger).
- Feeds combat-taming (real encounters for the sim and the fight), quests (where to find what), corruption (corrupted creatures at roughly 2x fierceness, bible §6).

## Open questions

- Whether a far impostor card is needed: creatures vanish past 210 m today (renderer.md).
- Whether wild creatures persist. The spawn rule's answer is per day: a group holds its cell all day and is rolled fresh tomorrow (spawn.md); what a fight or a taming changes mid-day is for encounter.js to keep.
