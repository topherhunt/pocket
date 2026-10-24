# Workstream: quests

**Goal:** the main throughline (bible §7's spine) and the building blocks that make side quests composable and surprising.

**Read first:** bible §7 (opening, three goals, spine), §4 (testimony), §5 (peoples, sponsors), §6 (eggs); `_notes/TASKS.md` quest principles (read, don't edit); `../shadow-game/design.md` §8. Then this stream's own docs in `design/pocket/quests/`.

**Owns:** `design/pocket/quests/`, `src/pocket/quests/`, and the Pocket seam in `src/v2/talk/quests.js`. Gates: `check-pocket-quests.mjs` and `check-pocket-quests-main.mjs`. The code is described in [../quests/engine.md](../quests/engine.md).

## Deliverables, in order

1. **Building blocks.** **In:** [../quests/blocks.md](../quests/blocks.md). Hooks, 16 verbs tagged by system, turns, modifiers, composition asserts, a worked example. Includes Topher's decisions: the Quests tab lists open hooks in one line and never next steps; the spine and apex quests are authored and side quests generated (starting with three hooks); darkness is Majora's Mask level, loss without corpses.
1b. **The composer and main-line engine.** **Built, headless:** [../quests/engine.md](../quests/engine.md). Procedural side quests (hooks, givers, motives, leads, complications, twists, rewards), the main line as a save/load state machine, every nonhuman people's meet, language gap, phrasebook, friend and trust beats, and the flare gun path. **Not yet wired** into `src/v2/main.js`: the host must report world events and drain effects (engine.md, Host).
2. **The opening, scripted.** **In:** [../quests/opening.md](../quests/opening.md), beat by beat with each beat's needs from other streams. Topher decided the starter is rolled at random from a pool of 20 likeable basics. The dead shipmate's identity returns in the spine: [../quests/shipmate.md](../quests/shipmate.md) (Topher asked for this; the details, the hermit as his father and the creature choosing by Respect, are Claude's and unreviewed).
3. **The opening, playable.** **Not started**, waiting on its parts: terrain's opening cove (the island bake sites one; it may sit ~150 m from the jungle, Topher 2026-10-21), the fresh wreck (shipwrecks), the survivor (peoples deliverable 6), the forest fight (combat-taming, in progress as `src/pocket/encounter.js` and `src/v2/pocket-fight.js`), the starter pool of 20 (creatures), and the first village (architecture, props). `/` now boots the v3 island, so build against that.
4. **The spine per people.** **Drafted, awaiting Topher's read:** [../quests/spine.md](../quests/spine.md).
5. **The six apex quests.** **Drafted, awaiting Topher's read:** [../quests/apex.md](../quests/apex.md).
6. **The ending.** **Drafted, awaiting Topher's decision:** [../quests/ending.md](../quests/ending.md). **Built as far as the keystone:** the corruption beats, the Vault, the door and the keystone are in the main line (`quests/main.js`, 73 beats), the Vault and keystone speakers are in `places.js`, and the sim plays the line to `end`. The apex bound into the keystone stays in the party for now.

`spine.md` and `apex.md` were edited on disk by someone else at 19:50 on 2026-10-20 after Claude wrote them. A grep showed the content intact, but nobody has diffed it.

## Done when

The opening plays end to end in the game (the engine already plays it headlessly), and every people has a spine quest outline Topher has read.

## Depends on

Trust-languages (event log), combat-taming (eggs, apex taming, a creature leaving the Pocket by Respect), peoples (NPC types, the survivor, the hermit), architecture (places), creatures (the starter pool of 20, with one grief clip and a few "he loved this" reactions each).

## Open questions

- **The keystone.** Whether one of the six apexes is bound into the keystone at the ending (`ending.md` has the alternatives).
- **The hermit.** The peoples brief lists him among Rememberer NPC types; `shipmate.md` makes him a human who lived among them. Peoples hasn't been told.
- **Bible additions for Topher:** the Fold can change a person within one lifetime (his Unlit boy, the hermit's violet eyes), and the questline turn: the wise promise that opening the Vault heals everything, and its hall reveals that healing the zones is the real work, ending on the last clean zone (`ending.md`).
