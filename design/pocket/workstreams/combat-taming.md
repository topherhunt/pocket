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
6. **Netplay:** fights between two players, joining another's fight, and what a player sees of another's fight. **Drafted:** [../systems/netplay.md](../systems/netplay.md), joining decided; rules in `src/pocket/netplay.js` (gate `scripts/check-pocket-netplay.mjs`). Left: the relay's fight messages in `server/src/main.js`, which no session has taken.
7. **Danger and the wild levels:** one danger value at any point on the island, from bible §2's three axes (biome tier; distance from coast, roads and villages; depth), and what it sets: the mix of tiers met there, and where their levels sit. **In:** [../systems/danger.md](../systems/danger.md); rules in `src/pocket/danger.js` (`TierField`, `dangerAt`, `wildRoll`, `safeThreads`), gate `scripts/check-pocket-danger.mjs` on the baked island via `scripts/lib/island-places.mjs`. Per Topher: levels run past each tier's band (tops H 60 to A 100), a quarter of hatchlings keep a low level anywhere, every tier is on every biome's surface (apexes rare near safe threads; border ramps accepted), biome borders blend. `src/pocket/spawn.js` (wildlife) reads it. XP by a foe's worth plus a tier stat scale is adopted for now in the sim (`XP`, `TIER_STATS` in `src/pocket/sim/`), to revisit; danger.md, XP has the measurements. Left: tune the mix and tops once the roster has stats.
8. **Items, foraging and shops:** valuables, gear, creature and egg items, wild ingredients and brewing, shop stock and prices. **Drafted:** [../systems/economy.md](../systems/economy.md) and [../systems/brewing.md](../systems/brewing.md); rules in `src/pocket/items/` (gate `scripts/check-pocket-items.mjs`), art manifests `tools/concept/items.json` and `items-mesh.json`. Left: the quests that teach recipes. The fight effects (heal, gift, wildness, root, cure, ward) are in `combat.js` `item()`.
9. **In the game:** the fight at the wrist, taming, XP and levels, care, the Pocket table and the Fold room, saved with the game. **In:** `src/v2/fight/` (`party.js` the saved party and its XP, care and Fold healing; `session.js` a fight played from buttons; `panel.js`, `controller.js`, `party-screen.js` the VR panel, the staging and the enchanter's table) and `src/v2/fold/` (`fold.js`, `wander.js`), gate `scripts/check-fight.mjs`; see [../systems/combat.md](../systems/combat.md) (Where a fight happens) and [../systems/pocket.md](../systems/pocket.md). The enchanter's table also gives heal and revive potions to a tapped creature. A tier-A tame of a surface biome fires `apex-tamed`; a cavern apex (the Lastwarden) is a plain tame with no quest beat. `window.v2party.chose()` is the hermit's night (the starter stays at Respect 50 or more, else it stays with him); no hermit scene calls it yet. Left: evolution in play and the apex-taming quest beat beyond the `apex-tamed` event.

## Done when

A forest fight can be played end to end: encounter, battle, taming or fleeing, Respect changing, and an egg left with a caretaker and hatched. Met headless in `scripts/check-pocket-play.mjs`; all gates run in `npm run check-pocket`. Playthrough findings, open for Topher, are in [../systems/playtest-sim.md](../systems/playtest-sim.md): on the island 5 of 20 sim tamers still lose every creature by day 8 (finding 1, the starter leaves you), and noble damage, packs and fight variance (findings 4-6) have measured variants waiting on rulings; taming works (finding 2).

## Depends on

Creatures (roster stats), trust-languages (who saw it), peoples (caretakers).

## Open questions

- Finding 1: whether being spent stops costing Respect (variant G4 in playtest-sim.md fixes stranding). Ask Topher first; every tuning run assumes it.
- How a corrupted creature fights differently beyond being ~2x fiercer (§6).
- Every family now lays (Topher, 2026-10-21): when the roster's Egg column replaces its "live young" rows (creatures stream), give Thistlehog its reaction in `EGGS` in `src/pocket/sim/forest.js`, or `check-pocket-play` fails on it.
