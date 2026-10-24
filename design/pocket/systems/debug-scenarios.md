# Debug scenarios

A row of buttons at the bottom of the debug panel (the Debug tab of the menu) jumps her to a bookmarked game moment: where she stands and faces, the hour, her party, purse, quest progress and the Vault's clearing. Each is deterministic: the same island gives the same spot, the same clock and the same wild roster every jump. The panel is the same laser-pointed grid as the toggles, so it works in the headset.

Code: `src/v2/debug/scenarios.js` (data and resolvers, three-free), wiring in `src/v2/main.js` (`jumpToScenario`, `leaveScenario`, the second grid in `buildDebugView`).

## The scenarios

| id | label | hour | what it sets |
| -- | -- | -- | -- |
| forest-fight | forest fight | 10 | A forest wild creature that holds its ground (`defend`), 27 m ahead in plain sight; walking forward starts a fight. The first cell outward from the cove whose lead holds through four world hours |
| labyrinth-door | labyrinth door | 14 | 10 m past the gate-mouth of the labyrinth nearest the cove, facing the gate; rope and oil in the purse |
| vault-summit | vault summit | 12 | The nearest ring point 64-120 m from the Vault (outside its 60 m reach) with the plinth rim in sight, six apex creatures, `door.ready` done so the door opens as she arrives |
| cave-mouth | cave mouth | 15 | 10 m out from the cave mouth nearest the cove, facing in; pickaxe, oil, rope, glowstone |
| town-dusk | town at dusk | 18 | On the first road into the town nearest the cove, facing its square |
| vault-hall | vault hall | 12 | Inside the Vault after the reveal: door open, keystone found, one Guardian beaten and its seed carried to the well |
| zone-guardian | zone guardian | 11 | Inside a desert zone, the nearest ring 50-130 m from its seed with the seed in sight, facing the Guardian |
| night-wilds | night in the forest | 22 | A night-regime forest creature 30 m ahead, night-sight drops in the purse |
| hermit-hut | hermit hut | 16 | 16 m from the nearest snow hermitage, facing it |

Every clock is day 2 at the scenario's hour (`elapsedOf`), with the weather held clear. The world clock runs on, one world hour a real minute, so the wild roster turns over on the hour; the forest and night spots are chosen so their lead holds for four hours.

## Save safety

A jump never writes the real save. The first jump takes a snapshot of her state in memory (`makeSaveDoc`), switches `saveKey` to `<real key>.scenario`, and plays out in that slot; the last button, "back to my game", switches the key back and revives the snapshot. A page reload boots from the untouched real save. Jumps are refused in a netplay room (the clock and wild are shared), in a cave, in the Fold, in a fight and mid-fade.

## Adding one

Add a record to `SCENARIOS`: `{ id, label, hour, place(ctx), state(ctx, place) }`, plus `wild: true` when the wild round her is the point (the others clear the wild within 80 m so nothing starts a fight on arrival).

- `place` finds the spot from `ctx` (the baked world: `site`, `height`, `zones`, `towns`, `mouths`, `labyrinths`, `vault`, ...) and returns `{ x, z, fx, fz }`, the feet and a unit facing. Search from the data (the `wildSpot` helper uses `spawn.js` `cellGroup`); never write coordinates. Fail with `fail(id, why)` when nothing fits.
- `state` returns `stateOf({ party, coins, items, events, clearing })`: a `partyOf` roster, purse items by id, the main-line events folded by `quests/main.js`, and an optional clearing.
- `enter: { dwelling: '<door kind>' }` walks her into that dwelling after the jump.

The button appears on its own; the panel grid grows a row per four.

## Gates

- `scripts/check-scenarios.mjs` (in `check-pocket`): every resolver finds a dry place outside the zones, meets its key condition, and every state builds a doc that `Party.load`, `loadPurse`, the clearing `load` and the quest `load` accept.
- `scripts/check-scenarios-browser.mjs` (by hand): loads each scenario in headless Chrome, asserts the key condition, screenshots into `tmp/scenarios/`, and holds the save-safety promise.
