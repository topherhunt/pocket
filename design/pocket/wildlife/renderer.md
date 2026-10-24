# The wild-creature renderer

How the roster appears in the world: shipped, streamed, drawn, and how it meets the player. Rules for where and when a group stands are [spawn.md](spawn.md); the code is `src/pocket/wild-world.js` (the headless sim), `src/v2/render/wild-creatures.js` (the draw), `src/v2/render/wild-hint.js` (the HUD line), `tools/creatures/ship-roster.mjs` (the ship step). Gate: `scripts/check-wild-creatures.mjs`.

## Shipping

`node tools/creatures/ship-roster.mjs` reads each form's `rigged.glb` and writes `public/creatures/roster/`: `roster.json` (per form: plan, size, joints, clip table, ground speeds, LOD ranges), `geo.bin` (two LODs per form, quantised), `anim.bin` (every clip baked to a pose texture) and `atlas.webp`. 149 forms, 17 MB, of which the pose texture is 10. Gait speeds are measured from the clips and are null for 24 forms; 11 forms have no size in roster.md and take their tier's default (`SIZE_BY_TIER`).

## Drawing

Each species gets one `THREE.InstancedMesh` (`wild-creatures-<species>`), made lazily the first time a member comes near, with instance data as per-instance attributes (`aInstA`, `aInstB`: two clips, blend, tint, scale), count truncated to the live creatures and hidden at count 0. Only LOD 0 is loaded; geo.bin still ships LOD 1 but nothing reads it. Each creature rides an angular ladder shared with rocks and the settlement folk (`ladderTier`, `distAt`, `LOD_DEG`): a mesh inside 4 body-sizes of reach, a 2-tri card in the shared `SharedCards` pool out to 16 body-sizes, capped at `DRAW.drawM` (210 m), nothing beyond (a body past its card reach is dropped before the nearest-`max` cut). The card is a `heading` picture (the side view along the creature's +X, turned toward the eye), baked once per form at 128 px, 2 per frame as forms first need one, and the mesh dissolves into it across the swap. Skinning is in the vertex shader (shared material over the pose texture: a rotation and a translation per joint per frame; the instance attributes hold two clips and a blend, so clips cross-fade over `DRAW.blendS`). Clip playback rate follows the creature's actual speed against the measured gait speed, clamped 0.6 to 1.6. Creatures grow in over 1.2 s and shrink out when removed. BatchedMesh is not used: on a Quest 2 it measured 5 fps against 50 to 60 for instancing (design/05-rendering.md).

**Budget.** One draw per species currently near (1 to 2 at the wild spots audited) plus the shared card pool, which is already drawn. The angular rule trims small bodies hard: a 0.6 to 1 m creature is a mesh to about 11 m and a card to about 43 m, where the old rule drew everything to 210 m. The gate checks every drawn creature is a mesh, a card, or a mesh dissolving into its card, that only card-rung creatures hold a card.

## Size

A creature is drawn at roster `sizeM` times `levelScale(level)` (`src/pocket/stats.js`: `1 + 0.01 (level - 1)`, so level 1 is 1.0x and the cap of 100 is 1.99x), times `CLEARING.size` 1.25 inside an uncleared zone (systems/corruption.md, Clearing). `WildWorld` stores the product as `c.scale`, which `leash`, `walkV`, `runV`, `attackM`, the swim sink and the renderer all read; the renderer applies `levelScale(level)` itself to her actors and to extras actors (patrols, trainers, the Guardians, whose own `scale` multiplies it). The fight stage widens for big bodies: `stage(..., { sizes })` stands her creatures at least half the lead plus half her biggest plus 1.5 m out, and at least 0.8 of her biggest apart. Base sizes are calibrated so no creature passes about 10.5 m, corrupt at level 100 included (greatcoil, 4.2 m base: 8.4 m at level 100, 10.4 m corrupt), none is under 0.2 m, and the size seen at a tier's mid wild level rises with tier: H 0.26-1.7 m (median 0.6), C 0.4-2 m, S 1.2-3.5 m, F 2-5.5 m, A 5-8 m, so neighbouring tiers overlap and a big form of one tier outsizes the small forms of the next (`design/pocket/creatures/roster.md` holds each form's base, `scripts/check-wild-creatures.mjs` holds the ceiling, the floor, the tier order and at least three overlapping forms per tier boundary).

## Placement and time (D1, D7)

`WildWorld` keeps every 48 m cell within `WILD.radius` (170 m) of the player filled from `spawn.js` `cellGroup`, so placement follows the danger gradient the spawn rule already draws: mild, low-level creatures by roads, strong ones far out. Groups and nests are seeded by world seed, day and cell, and the day comes from the room's shared clock (`timeOf(clock)`: in-world hours, one real minute each). Nothing about a nest or a group is stored: a nest you robbed is back tomorrow as a new roll. Every member of a group is shown; the nest guard (spawn.md) sits on its nest.

Netplay: every client derives the same groups from seed, day and cell, and the same wander positions from the shared seconds, with no `Math.random` and no local time. The schedule is closed-form in (seed, ids, room time): a hashed 28 s epoch of waypoints, a herd's drifting centre, a drink trip, a flyer's perch height and landings. The static water level is used, not the drawn lake lap. What diverges is local on purpose: the creature a client provoked (its engagement offset and mode), and how it eases back (Interrupts). `window.v2wildCreatures.dump()` returns `{id, species, tier, level, x, z, state}` per creature, identical across clients up to that.

## Awareness and reactions (D5)

A creature notices her by its personality. Prey (`flee`) senses all round, so walking up on it from behind does not help; every other reaction senses the half circle it faces (a predator by where it looks). Within `BUMP_M` (2.5 m) any creature notices from any side. `SENSE_M` by reaction: stalk 53, defend 31, display 40, flee 44, ignore 15, times `0.9 + 0.08 * tierIndex`. A resting creature (the rest beat of its schedule) notices only within `WILD.restSense` (0.3) of that. Everything in a noticed creature's group within 30 m turns with it.

| Personality | On noticing | Then | Close in |
|---|---|---|---|
| prey (`flee`) | alert beat 0.7-1.4 s, grunts (`call`) | backs away facing her at `backV` (half walk speed), the walk clip; calms past 1.3 senses | inside its threat radius (its reach plus 16 m plus twice its size, the latter clamped to 17-30 m) it charges; if she backs off past twice that it backs away again |
| predator (`stalk`) | cries (`call`), holds 1-2 s | stalks at twice walk speed (the walk clip) | inside pounce range (its reach plus 6 m plus 1.5 times its size, clamped to 7-14 m) it rushes at run speed and strikes; it gives up past twice its sense or after 45 s of stalk |
| `defend` | alert beat | holds, facing her | charges once she is inside 55% of its sense |
| `display` | shows 1.8 s and cries (`call`) | holds | charges inside 60% of its sense |
| `ignore` | startles only at `STARTLE_M` | rushes if startled | as today |

A call is one `{ kind: 'call', id, reaction, dist }` event through `onSense`, at most one per creature per 40 s; `main.js` plays a fox yip, deer grunt or crow, pitched down for big bodies. Prey never bolts: it backs away until she is inside its threat radius. On a strike the world emits one event through `onEncounter(cb)`:

`{ id, family, form, tier, level, danger, roadM, rewardMul, reaction, x, z, pack: [{id, form, tier, level}] }`

The pack is the lead plus up to `PACK_MAX` of its family nearby, marked engaged at once so a second hunter in the same frame cannot strike. `rewardMul` is `1 + WILD.hunger * danger`, so off-road wins pay better. Labyrinth patrollers are drawn from the same mesh and their engagements arrive through the same `onEncounter` with an `lp:` id and a one-member pack; they return to their round on their own, so `freeze`, `release` and `remove` skip them.

**Polite circle.** Around every fight the world knows (the engaged creatures, her own or a peer's foes frozen and pinned by a watched fight), a circle of `WILD.fightM` (15 m) plus the creature's size hushes everything: during her own fight nothing notices her, and whatever stood in or reacting near a circle stands down and walks out, calm, on the walk clip, then goes on with its day. A creature easing back to its schedule that would re-enter a circle stands where it is.

The API on `WildCreatures` (and `WildWorld`): `onEncounter`, `onSense`, `freeze(ids)` (hold the pack for a fight), `release(ids)` (back to wandering, with a `WILD.calmS` 25 s grace), `remove(ids, {faint})` (a fainted or tamed creature leaves), `play(id, clip)`, `nearby(x, z, r)`, `dump()`, `interrupts()` and `applyInterrupt(rec)`. `main.js` hands each encounter to the fight controller ([../systems/combat.md](../systems/combat.md), Where a fight happens), which holds the pack with `pin`, `unpin` and `pose` (a pinned creature stands where the stage puts it, facing its foe) and draws her own party as actors (`actor`, `animActor`, `playActor`, `dropActor`; `solo` draws only the actors and leaves the world unstepped, for the Fold).

## Interrupts

Anything that pulls a creature off its schedule (alert, backing away, stalking, a fight, being walked out of a circle) leaves an offset from where the schedule has it. On release it does not beeline back: the offset eases to zero along the schedule over `clamp(offset / (0.5 walk speed), 10, 30)` s (smoothstep, the walk clip while it moves), closed-form from the record `{ ox, oz, dur, at }`. A creature released more than `WILD.snapM` (40 m) off is put back at once. `interrupts()` lists every creature off the schedule as `{ id, x, z, heading, mode, ox, oz, dur, releasedAt }` (`releasedAt` is null while it is still held off it), and a peer's `applyInterrupt(rec)` starts the same ease at `releasedAt` on the room clock, so a later arrival draws it where the first player left it and both agree from then on (`check-netplay-twins`, 5 cm over 35 s). Nothing sends the records yet.

## Life on the schedule

What a watcher sees of an undisturbed creature, all closed-form (above): herds keep a drifting centre (at most 6 m a 28 s epoch) with each member roaming 6 m round it, so a herd stays within about 31 m of itself; a creature or a herd walks to the shore and drinks (probability `drinkP`, found once per waypoint within 8-26 m of its centre); a waypoint is a graze, a look-around (the alert clip, head turning), a 10-30 s rest (the sleep clip, which still notices at reduced sense), or a stand; walking speed and how long it lingers follow a per-form tempo (small and prey brisker, big and predators slower). A flyer (any form with a `fly` clip) perches at 0.6-3.9 m (plus a 0.1 m bob), and about 30% of its waypoints are landings: it comes down over an eased descent, hops (a 0.25 m arc to a spot within 2.5 m), pecks or stands for a few 4 s beats, then climbs to its next perch; a fly-only form (its walk is the fly clip: lumenbell, nightvane, sandray) never lands. Above 0.4 m a form with a `fly` clip plays it whatever loop the schedule gives. Floaters hover at 0.6-2.4 m; swimmers are unchanged. A predator-prey chase on the schedule is not built.

**Density.** Spawn is 48 m cells at odds 0.75 (spawn.md), about 400 to 1000 creatures a km². Prey's all-round sense and wide threat radius, and a predator's faster stalk and longer pounce, bring the day and night encounter distances close: a blind straight walk off-road, walks from random land points at 1.4 m/s (`tmp/wild-density2.mjs`), first fight median by biome (noon / midnight): canyon 37 / 31 m, desert 24 / 13, forest 44 / 33, jungle 30 / 62, snow 15 / 22, swamp 93 / 32. Stretches within 200 m of a road thin to 40% by design. About 95 creatures are live round the player at the 170 m radius, 0.12 ms a frame in `WildWorld.update` on a desktop. A creature beyond its card's reach is not a draw candidate, so tiny far bodies do not use up the `max` places. Mean level 16 within 60 m of a road, 36 off it, up to the high 60s in the far snow and canyon.

## Posture

`src/pocket/posture.js` says whether a body is aloft. A fly-only form (a floater, or a flyer whose walk is its fly clip) is never on the ground, asleep or not, and hovers at her side as a walker. In a fight a form that both flies and stands holds its roster `hover` preference (5c's `ship-roster` sets it per form) and spends a seeded 30% of rounds in the other posture, seeded on creature id and round so a shared fight draws the same; asleep it lands and plays its sleep clip. A form with no `fly` clip always stands. Fight height is `hoverM`, 0.6 of the drawn length within 0.8-2.5 m; a pinned height, a landing and a faint all ease (`AIR_EASE`). A fainting creature is held where it stood until culled. Labyrinth patrols (extras actors) take the sleep clip but no height. Gates: `check-fight.mjs` (posture rules), `check-wild-creatures.mjs` (pinned height, landing, faint in place).

## Detection cue (E8)

Inside `WILD.rustleM` (40 m) of an unseen creature, once per creature, a procedural rustle plays from its direction (`rustleBuffer`, noise bursts, near bus). When she looks within `seenCone` of one inside `seenM` (50 m), the HUD shows its species and level for 3.5 s (`SenseHint`).

## Known gaps

- Creatures vanish past 210 m; there is no impostor.
- The 17 MB payload loads at boot; anim.bin is the weight.
- `dirgetoad` walks with its idle clip's gait.
- Measured gait speeds are unreliable for forms with short clips; 24 forms have none and play at clip rate.
