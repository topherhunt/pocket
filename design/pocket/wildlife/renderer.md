# The wild-creature renderer

How the roster appears in the world: shipped, streamed, drawn, and how it meets the player. Rules for where and when a group stands are [spawn.md](spawn.md); the code is `src/pocket/wild-world.js` (the headless sim), `src/v2/render/wild-creatures.js` (the draw), `src/v2/render/wild-hint.js` (the HUD line), `tools/creatures/ship-roster.mjs` (the ship step). Gate: `scripts/check-wild-creatures.mjs`.

## Shipping

`node tools/creatures/ship-roster.mjs` reads each form's `rigged.glb` and writes `public/creatures/roster/`: `roster.json` (per form: plan, size, joints, clip table, ground speeds, LOD ranges), `geo.bin` (two LODs per form, quantised), `anim.bin` (every clip baked to a pose texture) and `atlas.webp`. 149 forms, 17 MB, of which the pose texture is 10. Gait speeds are measured from the clips and are null for 24 forms; 11 forms have no size in roster.md and take their tier's default (`SIZE_BY_TIER`).

## Drawing

Each species gets one `THREE.InstancedMesh` (`wild-creatures-<species>`), made lazily the first time a member comes near, with instance data as per-instance attributes (`aInstA`, `aInstB`: two clips, blend, tint, scale), count truncated to the live creatures and hidden at count 0. Only LOD 0 is loaded; geo.bin still ships LOD 1 but nothing reads it. Each creature rides an angular ladder shared with rocks and the settlement folk (`ladderTier`, `distAt`, `LOD_DEG`): a mesh inside 4 body-sizes of reach, a 2-tri card in the shared `SharedCards` pool out to 16 body-sizes, capped at `DRAW.drawM` (210 m), nothing beyond. The card is a `heading` picture (the side view along the creature's +X, turned toward the eye), baked once per form at 128 px, 2 per frame as forms first need one, and the mesh dissolves into it across the swap. Skinning is in the vertex shader (shared material over the pose texture: a rotation and a translation per joint per frame; the instance attributes hold two clips and a blend, so clips cross-fade over `DRAW.blendS`). Clip playback rate follows the creature's actual speed against the measured gait speed, clamped 0.6 to 1.6. Creatures grow in over 1.2 s and shrink out when removed. BatchedMesh is not used: on a Quest 2 it measured 5 fps against 50 to 60 for instancing (design/05-rendering.md).

**Budget.** One draw per species currently near (1 to 2 at the wild spots audited) plus the shared card pool, which is already drawn. The angular rule trims small bodies hard: a 0.6 to 1 m creature is a mesh to about 11 m and a card to about 43 m, where the old rule drew everything to 210 m. The gate checks every drawn creature is a mesh, a card, or a mesh dissolving into its card, that only card-rung creatures hold a card.

## Size

A creature is drawn at roster `sizeM` times `levelScale(level)` (`src/pocket/stats.js`: `1 + 0.01 (level - 1)`, so level 1 is 1.0x and the cap of 100 is 1.99x), times `CLEARING.size` 1.25 inside an uncleared zone (systems/corruption.md, Clearing). `WildWorld` stores the product as `c.scale`, which `leash`, `walkV`, `runV`, `attackM`, the swim sink and the renderer all read; the renderer applies `levelScale(level)` itself to her actors and to extras actors (patrols, trainers, the Guardians, whose own `scale` multiplies it). The fight stage widens for big bodies: `stage(..., { sizes })` stands her creatures at least half the lead plus half her biggest plus 1.5 m out, and at least 0.8 of her biggest apart. Base sizes are calibrated so no creature passes about 10.5 m, corrupt at level 100 included (greatcoil, 4.2 m base: 8.4 m at level 100, 10.4 m corrupt), and the size seen at a tier's mid wild level rises with tier: H 0.15-1.2 m, C 0.4-2 m, S 1.2-3.5 m, F 2-5.5 m, A 5-8 m (`design/pocket/creatures/roster.md` holds each form's base, `scripts/check-wild-creatures.mjs` holds the ceiling and the tier order).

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
