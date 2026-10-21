# Workstream: combat and taming

**Goal:** the turn-based fights, Respect and taming, the Pocket and the Fold, evolution, and eggs: the systems that make 150 creatures a game.

**Read first:** bible §1 (fights are structured, no gore), §3 (elements and matchups), §6 (wild behaviour, evolution, eggs and caretakers); `_notes/TASKS.md` (Topher's notes on Respect, damage caps, Pocket slots; read, don't edit).

**Owns:** a `design/pocket/systems/` doc for the rules, and the game code it specifies.

## Deliverables, in order

Deliverables 1-5 are design worked through with Topher: propose the options with their consequences, let him decide, and write down what he decided. Roster v0 (`../creatures/roster.md`) is enough to test the rules against; they don't wait for v1.

1. **Rules doc:** turn order, moves (each creature's world-use move doubles as a battle move or doesn't), the element chart from §3 as data, damage, fleeing, the 50 HP cap when wild creatures attack you directly. **Decided:** [../systems/combat.md](../systems/combat.md), including packs and the wild AI; the chart is `src/pocket/elements.js` (gate `scripts/check-pocket-elements.mjs`), and the fight engine is `src/pocket/combat.js` (gate `scripts/check-pocket-combat.mjs`), headless, on placeholder stats until the roster has them.
2. **Respect** (0-100 per creature): what raises and lowers it, what it gates (taming, obedience in battle, bonded evolution). **Decided:** [../systems/respect.md](../systems/respect.md); rules in `src/pocket/respect.js` (gate `scripts/check-pocket-respect.mjs`).
3. **The Pocket and the Fold** (§6 The Pocket's room): sealing; slots that cap taming, starting at one; the enchanter's rising price per slot; tuning to six and retuning in town. **Decided:** [../systems/pocket.md](../systems/pocket.md); rules in `src/pocket/pocket.js` (gate `scripts/check-pocket-pocket.mjs`).
4. **Evolution:** level plus one world condition (§6 proposal). **Decided:** [../systems/evolution.md](../systems/evolution.md); rules in `src/pocket/evolution.js` (gate `scripts/check-pocket-evolution.mjs`).
5. **Eggs:** parent reactions (Hunt, Shadow, Rage, Siege, Grief, Indifference), caretakers and their tendencies, swaps, imprinting (§6). The caretaker choice needs trust-languages' event log. **Decided:** [../systems/eggs.md](../systems/eggs.md), without imprinting; rules in `src/pocket/eggs.js` (gate `scripts/check-pocket-eggs.mjs`).
6. **Netplay:** fights between two players, joining another's fight, and what a player sees of another's fight. **Drafted:** [../systems/netplay.md](../systems/netplay.md), joining decided; rules in `src/pocket/netplay.js` (gate `scripts/check-pocket-netplay.mjs`). The relay's fight messages wait on `server/src/main.js`.
7. **Danger and the wild levels:** one danger value at any point on the island, from bible §2's three axes (biome tier; distance from coast, roads and villages; depth), and what it sets: the mix of tiers met there, and where in each tier's wild band their levels sit. Hatchlings stay in the mix everywhere, higher-level where danger is higher (bible §2 Progression). Decide with Topher whether a hatchling in the hardest places may pass the wild band's top (16) toward its tier's 24. Tune it together with the XP curve, since the sim's 60-day party tops out near level 10. **Drafted:** [../systems/danger.md](../systems/danger.md); rules in `src/pocket/danger.js` (`dangerAt`, `wildRoll`, gate `scripts/check-pocket-danger.mjs` on the baked island), read by the wildlife stream ([wildlife.md](wildlife.md)) and by the sim, which walks real island places. The hatchling top and the XP curve wait on Topher.

## Done when

A forest fight can be played end to end: encounter, battle, taming or fleeing, Respect changing, and an egg left with a caretaker and hatched. Headless, this plays in `scripts/check-pocket-play.mjs`; playthrough findings are in [../systems/playtest-sim.md](../systems/playtest-sim.md).

## Depends on

Creatures (roster stats), trust-languages (who saw it), peoples (caretakers).

## Open questions

- How a corrupted creature fights differently beyond being ~2x fiercer (§6).
