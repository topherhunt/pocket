# Playtest simulator

Status: tools built; the findings below are open design questions for Topher, not decisions. All numbers come from placeholder stats, moves and XP (`src/pocket/sim/forest.js`), so read them as directions, not balance.

## The tools

| Layer | File | What it plays |
|---|---|---|
| Forest data | `src/pocket/sim/forest.js` | The forest forms from roster v0: element, stage, stats by level, moves, temperament, wildness, egg reaction, evolution condition kind. Placeholder until the creatures stream ships stats; the island sim meets these forms in every biome, and counts a rolled apex as steered clear of. |
| Player | `src/pocket/sim/policy.js` | A player's picks in one fight: stance, swaps from the six, wearing a foe down and Holding to tame, fleeing when losing. Its creatures use the wild scorer. |
| Encounter | `src/pocket/encounter.js` | Pack join on fight start, who chases when you flee, leashes. Shared with the running game. |
| In the world | `src/pocket/field.js` | Face-off positions, the wrist menu, kneeling to tame, the chase after a flee, and the result to save. Also for the running game; `scripts/check-pocket-field.mjs` walks a player through it. |
| Days | `src/pocket/sim/journey.js` | Days on the island: each day at a real place (`scripts/lib/island-places.mjs`) as far out as the party dares, encounters from its danger ([danger.md](danger.md)), avoiding strong creatures, packs, nests and eggs, towns (inn, caretakers, the enchanter, retuning), walking Respect, XP and evolution. |

Commands:

- `node scripts/sim-pocket-moves.mjs [fightsPerPairing] [--all]`: every forest pairing one-on-one at level 30; pick rate per move, neglected and dominant moves, lopsided pairings (combat.md, Tuning against the AI).
- `node scripts/sim-pocket-journey.mjs --seeds 20 --days 60 [--style tamer|noble|ruthless] [--try OBJ.key=v]`: summary over many playthroughs; `--seed N` alone prints one run's log. `--try` changes a tunable in DAY, XP, OWN, START, WILD, DANGER or LEVELS for that run only. Needs `npm run bake:v3`.
- `scripts/check-pocket-play.mjs` (in `npm run check-pocket`): the sim data agrees with the roster and evolution docs, the policy never stalls, the Done-when scenario plays end to end, and journeys keep their invariants.

## Findings

Baseline is the decided rules; a "tamer" plays noble and tries to tame every lone creature it doesn't hold.

1. **The starter leaves you.** It starts at 10 Respect and loses 5 each time it's spent; Respect comes back only while walking, and a hurt creature rests in the Fold. On the island 18 of 20 tamers lose every creature within 60 days, most by day 8; in the abstract forest it was 12 of 20. With being spent unable to take Respect below 1 (G4), 20/20 kept going.
2. **Noble halves your damage, and that costs most fights.** Level-matched one-on-one win rate: ruthless at Respect 100 wins 55%, noble at 100 wins 18%; at Respect 10, 38% and 10%.
3. **Taming barely works.** Odds of a tame per attempt, with 1 / 3 creatures in the six: level-matched 0% / 9%, five levels over the foe 2% / 18%, ten over 3% / 27%. A 60-day tamer tames 0.1 creatures. Causes: Respect climbs from 20 to 90 in no fewer than 7 Holding rounds; worn-down cautious and cunning creatures flee before then; Holding lets the wild hit freely, so the player flees first.
4. **Packs crush a lone creature.** Against 2-3 of a family a single creature is often spent in round 1, because a flee resolves after the blows.
5. **Fights are low-variance.** 157 of 210 level-30 pairings go the same way every time; a super-effective 60-power hit takes about 60% of HP. Neglected moves: splash, thistledown, ember. No dominant move.
6. **A full Pocket blocks eggs.** A hatched egg waits at its caretaker until a slot is free. In runs where creatures survive, most of the party came from eggs.
7. **XP is slow, then too fast.** The curve (`XP` in journey.js: 8 × level to the next, 3 per foe level, 2 per walked hour) is a placeholder. On the island a 60-day party reaches the forest's edge at best; at 10 per foe level it reaches the jungle by day 60 and level 95 by day 120. Numbers in [danger.md](danger.md), Tuning against the sim.

## Variants tried

Measured on the abstract forest's encounters, before the sim walked the island.

- **G1:** noble and Hold each give the wild creature +10 Respect for you, not +5.
- **G2:** a wild creature doesn't flee while its Respect for you is 50 or more.
- **G3:** noble deals 0.75 of ruthless damage, not 0.5.
- **G4:** being spent never takes your creature's Respect below 1.

| Variant | Tame per attempt, 3 in the six (+0 / +5 / +10 levels) | 60-day tamer: kept going / tamed / creatures / top level |
|---|---|---|
| baseline | 9% / 18% / 27% | 8 of 20 / 0.1 / 1.3 / 3.9 |
| G1 + G2 + G4 | 35% / 54% / 51% | 20 of 20 / 0.6 / 3.5 / 9.6 |
| G1 + G2 + G4, 10 XP per foe level | same | 20 of 20 / 0.8 / 4.3 / 19.0 |

G3 alone moved neither number much. G4 alone fixes stranding. Even with G1 + G2 + G4 a player tames well under one creature a month; the bigger levers are probably faster XP, more tame-friendly encounters, or a higher starting wild Respect, not yet tried.

## Open questions

- What a creature's Respect is just after it's tamed: the sim carries over the wild creature's Respect for you, which the rules don't specify.
- "Timid" creatures play as the cautious temperament in `encounter.js`; detection range (20 m) and the hunter leash (60 m) are placeholders.
