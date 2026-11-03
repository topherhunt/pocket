# Workstream: trust and languages

**Goal:** the witnessed-event trust model and the five nonhuman languages, as data structures and code.

**Read first:** bible §5 (Trust, Languages, Names), §4 (testimony); `../shadow-game/design.md` §3 (glyph languages), §6 (one action, many reactions), §8 (sponsors, the egg as hostage); `server/src/main.js` `applyTrust` (the existing trust relay).

**Owns:** `design/pocket/systems/trust.md` and `languages.md`, and the event log and language code.

## Where it stands

Every deliverable is **in** as data and pure functions, with gates passing, but **nothing in play reads them yet**. All weights, starts, bands, reserves, trade ties, self-name contexts and the glyph hues are proposal awaiting Topher; news speed and witnesses always getting home are his (2026-10-21). Trust lives in `src/pocket/trust.js` (gate `scripts/check-pocket-trust.mjs`, doc [../systems/trust.md](../systems/trust.md)); languages and names in `src/pocket/language.js` (gate `scripts/check-pocket-language.mjs`, doc [../systems/languages.md](../systems/languages.md)). Both gates run in `npm run check-pocket`.

1. **Event log** -- in. Deterministic and mergeable for netplay. Left: the relay (`server/src/main.js`) doesn't carry events; adding it is Topher's call.
2. **Reach rule** -- in, but built as a walking-time delay (5 m per world minute along same-people and trade ties); Topher made news instant (2026-11-03), so the delay comes out of `trust.js` and its gate. Nothing ticks, standing is computed on demand. Waits on world-map siting the nonhuman settlements before it can run on the island.
3. **Weights** -- in, values proposal. Acts × peoples, at-home doubling, element honours and hates read from bible §5 by the gate.
4. **Standing → treatment** -- in. Bands set prices and posture, NPC reserves set who'll talk, caretaker trust feeds eggs.js, leaders are sponsored or summoned. Waits on the peoples and quests streams to call it.
5. **Languages** -- partial: the logic is in, nothing draws it. Left: draw the 5 × 36 glyphs into the dialogue font (in code), and wire a talk panel; which panel (v2's `src/v2/talk/` has its own leafkin pidgin tiers) is the peoples or quests stream's call.
6. **Names in dialogue** -- in, as `nameFor()`; used once dialogue is wired (5).

## Done when

Sealing a creature in front of a Windsworn sentinel lowers standing at every aerie at once, and a Basic phrasebook reveals its words in a leafkin's line.

## Feeds

Quests, combat-taming (caretakers), peoples (what NPCs say and do).

## Open questions

- Straight lines or roads for ties (trust.md).
- Topher to confirm or change the proposals listed above.
