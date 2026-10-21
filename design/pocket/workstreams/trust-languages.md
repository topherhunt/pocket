# Workstream: trust and languages

**Goal:** the witnessed-event trust model and the five nonhuman languages, as data structures and code.

**Read first:** bible §5 (Trust, Languages, Names), §4 (testimony); `../shadow-game/design.md` §3 (glyph languages), §6 (one action, many reactions), §8 (sponsors, the egg as hostage); `server/src/main.js` `applyTrust` (the existing trust relay).

**Owns:** `design/pocket/systems/trust.md` and `languages.md`, and the event log and language code.

## Deliverables, in order

1. **Event log:** act, place, time, witnesses. Deterministic, so any client recomputes any settlement's standing from the same log (netplay). **Done:** [../systems/trust.md](../systems/trust.md); `src/pocket/trust.js`, gate `scripts/check-pocket-trust.mjs`. The relay doesn't carry events yet (Topher's call).
2. **Arrival rule:** an event reaches a settlement once distance ÷ walking speed has passed, along that people's social ties. Define the ties (settlements of one people, plus trade links). **Done** (same files): 5 m per world minute; trade ties proposed. Waits on world-map siting the nonhuman settlements to run on the island.
3. **Weights:** a table of acts × peoples (sealing, fire in a hall, Venom in a glade, rescue, theft), plus the element honours and hates from §3. **Done** (same files); the values are proposal.
4. **Standing → treatment:** prices, welcome, who'll talk; sponsors gate leaders. **Done** (same files): five bands, NPC reserves, caretaker trust, sponsored or summoned leaders.
5. **Languages:** a glyph script and hue per people; a lexicon tagged Basic, Advanced, Fluent; phrasebooks; learning by exposure (proposal: 5); in-place reveal with no reflow. **Done:** [../systems/languages.md](../systems/languages.md); `src/pocket/language.js`, gate `scripts/check-pocket-language.mjs`. Not drawn yet: needs the glyph font and a talk panel.
6. **Names in dialogue:** each people uses its own names for itself and the slurs for others (§5 Names table), by context. **Done** (same files): self-names by nation, household and lineage; others' names by the speaker's regard.

## Done when

Sealing a creature in front of a Windsworn sentinel lowers standing at that aerie when the news arrives and not before, and a Basic phrasebook reveals its words in a leafkin's line.

## Feeds

Quests, combat-taming (caretakers), peoples (what NPCs say and do).

## Open questions

None outside [../systems/trust.md](../systems/trust.md). Witnesses always get home (Topher, 2026-10-21).
