# Flight toolkit

`src/sim/flight.js` is the flight half of the Aurora fen dragons, kept for future flying apex creatures (swoop, hunt, roar, carry prey to a nest). Nothing in the game imports it yet; `scripts/check-flight.mjs` (in `check-pocket`) is its only caller. The dragons themselves, their roosts, their ambience and their lore are gone, and no roost is placed.

## What it holds

- `planFlight(home, from, rand, hungry, budget, t0, world)` plans one flight over the score (`src/sim/score.js`): patrol or explore legs inside `PATROL_M` of the nest, perch visits when exploring, then the way home. A hungry flyer with prey in `world.roster` makes the way home the hunt: a leg to `STOOP_M` short of and `STOOP_AGL` over where the prey will be, the stoop onto its pose at the stoop's end, and the return leg and landing carrying `kill = { prey, struck }`.
- The phrase builders `legPhrase`, `huntPhrases`, `homewardPhrases`, `landPhrase`, `restPhrase`, and the closed-form clocks `legTime` and `stoopTime`. Every phrase has a closed-form duration and end pose, so two clients agree on every boundary.
- The integrators `followLeg` (flies a leg after its ghost, `ghostAt`), `stepStoop`, `stepLand`, over `steer` (heading, pitch and roll rate limits, bank, a careen and swoop meander over a floor, `ACCEL`).
- `FLIGHT`, the tunables. `TURN_RATE` sets the turning circle: widen it and `legTime`'s clock no longer fits the turns.

The `world` it asks is documented in the module header: `heightAt`, `floorAt`, `spotAt`, `roster`, `poseAt`. A body is a plain `{ x, y, z, heading, pitch, roll, speed, phase }`.

## Not in it

Rendering, puppets, cards, the creature-net prefix, harm, hands lure, and the wingbeat, roar and tread audio. The audio cue code and the dragon layer are in git at commit 1891160 (`src/v2/render/dragons.js`, `roosts.js`, `ambience.js`) if a flyer needs a model for them.

Dragon assets still under `public/` (fen-dragon GLBs, dragon and roost sounds, egg and roost props) are unreferenced and left for the owner to delete.
