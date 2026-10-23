# The wild-creature renderer

How the roster appears in the world: shipped, streamed, drawn, and how it meets the player. Rules for where and when a group stands are [spawn.md](spawn.md); the code is `src/pocket/wild-world.js` (the headless sim), `src/v2/render/wild-creatures.js` (the draw), `src/v2/render/wild-hint.js` (the HUD line), `tools/creatures/ship-roster.mjs` (the ship step). Gate: `scripts/check-wild-creatures.mjs`.

## Shipping

`node tools/creatures/ship-roster.mjs` reads each form's `rigged.glb` and writes `public/creatures/roster/`: `roster.json` (per form: plan, size, joints, clip table, ground speeds, LOD ranges), `geo.bin` (two LODs per form, quantised), `anim.bin` (every clip baked to a pose texture) and `atlas.webp`. 149 forms, 17 MB, of which the pose texture is 10. Gait speeds are measured from the clips and are null for 24 forms; 11 forms have no size in roster.md and take their tier's default (`SIZE_BY_TIER`).

## Drawing

One `THREE.BatchedMesh` holds both LODs of all 149 forms; `max` (160) instances are added invisible and handed out from a free list. Each frame the nearest `max` creatures inside `DRAW.drawM` (210 m) and the view frustum get an instance. LOD 0 inside `DRAW.lodM` (45 m). Skinning is in the vertex shader (spliced into `MeshLambertMaterial`): the pose texture holds a rotation and a translation per joint per frame, and a per-instance float texture holds two clips (current and previous) and a blend, so clips cross-fade over `DRAW.blendS`. Clip playback rate follows the creature's actual speed against the measured gait speed, clamped 0.6 to 1.6. Creatures grow in over 1.2 s and shrink out when removed.

**Budget.** The whole roster is one draw call only where `WEBGL_multi_draw` exists; without it BatchedMesh issues one call per visible instance. Headless Chrome has it, and a wilderness spot with 6 to 19 creatures drawn added 0 to 1 calls to a frame of about 25 (counted by wrapping the GL draw entry points). Quest's browser is unchecked. The check gates only that at most `max` are drawn and the mesh is one object.

## Placement and time (D1, D7)

`WildWorld` keeps every 64 m cell within `WILD.radius` (220 m) of the player filled from `spawn.js` `cellGroup`, so placement follows the danger gradient the spawn rule already draws: mild, low-level creatures by roads, strong ones far out. Groups and nests are seeded by world seed, day and cell, and the day comes from the room's shared clock (`timeOf(clock)`: in-world hours, one real minute each). Nothing about a nest or a group is stored: a nest you robbed is back tomorrow as a new roll.

Netplay: every client derives the same groups from seed, day and cell, and the same wander positions from the shared seconds (a hashed 28 s epoch of waypoints), with no `Math.random` and no local time. The static water level is used, not the drawn lake lap. What diverges is local on purpose: the creature a client provoked (its engagement offset and mode). `window.v2wildCreatures.dump()` returns `{id, species, tier, level, x, z, state}` per creature, identical across clients up to that.

## Awareness and encounters (D5)

A creature notices her when she is inside `senseM(reaction, tier)` metres and in the half circle it faces, or within `BUMP_M` (2.5 m) from any side. `SENSE_M` by reaction: stalk 53, defend 31, display 40, flee 44, ignore 15, times `0.9 + 0.08 * tierIndex`. A stalker that notices her alerts, hunts and strikes; a defender holds its ground until she comes within 55% of its sense; a display creature shows for 1.8 s then charges; a skittish one flees (and turns on her if cornered 5 s within 4 m). On a strike the world emits one event through `onEncounter(cb)`:

`{ id, family, form, tier, level, danger, roadM, rewardMul, reaction, x, z, pack: [{id, form, tier, level}] }`

The pack is the lead plus up to `PACK_MAX` of its family nearby. `rewardMul` is `1 + WILD.hunger * danger`, so off-road wins pay better. Labyrinth patrollers are drawn from the same mesh and their engagements arrive through the same `onEncounter` with an `lp:` id and a one-member pack; they return to their round on their own, so `freeze`, `release` and `remove` skip them.

The API on `WildCreatures` (and `WildWorld`): `onEncounter`, `onSense`, `freeze(ids)` (hold the pack for a fight), `release(ids)` (back to wandering, with a `WILD.calmS` 25 s grace), `remove(ids, {faint})` (a fainted or tamed creature leaves), `play(id, clip)`, `nearby(x, z, r)`, `dump()`. `main.js` hands each encounter to the fight controller ([../systems/combat.md](../systems/combat.md), Where a fight happens), which holds the pack with `pin`, `unpin` and `pose` (a pinned creature stands where the stage puts it, facing its foe) and draws her own party as actors (`actor`, `animActor`, `playActor`, `dropActor`; `solo` draws only the actors and leaves the world unstepped, for the Fold).

**Density.** The sense radii were set so a walk through wild country (300 m or more from roads and coast) meets about 7 encounters a km (the gate asks for 3). Stretches within 300 m of a road are quiet by design, since the roads' creatures flee or ignore. Single wild stretches can still go about a kilometre without one. Mean level 16 within 60 m of a road, 37 off it in the gate's sample, up to the high 60s in the far snow and canyon.

## Detection cue (E8)

Inside `WILD.rustleM` (40 m) of an unseen creature, once per creature, a procedural rustle plays from its direction (`rustleBuffer`, noise bursts, near bus). When she looks within `seenCone` of one inside `seenM` (50 m), the HUD shows its species and level for 3.5 s (`SenseHint`).

## Known gaps

- Creatures vanish past 210 m; there is no impostor.
- The 17 MB payload loads at boot; anim.bin is the weight.
- `dirgetoad` walks with its idle clip's gait.
- Measured gait speeds are unreliable for forms with short clips; 24 forms have none and play at clip rate.
