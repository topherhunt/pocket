# Combat rules

The rules for a fight: who acts when, what a move is, how damage is figured, and how a fight ends. Builds on bible §1 (structured, no gore), §3 (elements) and §6 (wild behaviour); brief: [../workstreams/combat-taming.md](../workstreams/combat-taming.md). Respect, the Pocket's slots, evolution and eggs get their own docs here as they're decided.

Status: the four rulings under **Decided** are Topher's (2026-10-20). Everything marked **(proposal)** is Claude's, awaiting review. Numbers are starting points for tuning, not balance.

## Decided (Topher, 2026-10-20)

- **Simultaneous rounds.** Both sides choose in secret, then the round resolves fastest first.
- **World uses are battle moves.** Every world use is one of a creature's four moves and has a battle effect too.
- **Fleeing is recall, then run.** Fleeing spends your round recalling your creature; then it's a chase on foot.
- **Five stats:** HP, Stamina, Might, Guard, Speed. There's no physical/special split.

## The round

Each side picks one action per round:

| Action | What it does |
|---|---|
| **Move** | One of the creature's four moves |
| **Swap** | Recall your creature and send out another from your six |
| **Item** | Use an item on your creature, or on the wild one (a potion given to a foe raises its Respect, TASKS) |
| **Hold** | Do nothing. Recovers 20 Stamina and raises the foe's Respect **(proposal)** |
| **Flee** | Recall and run (below) |

**Stance** (noble or ruthless, TASKS) is not an action: you set it at the start and may switch it in any round before you choose. Noble halves your damage and raises the foe's Respect; ruthless does full damage and lowers it. The Respect doc settles the amounts.

**Resolution order (proposal):** Swap and Item first; then Moves and Holds, fastest Speed first; then moves marked **slow**, fastest first among them; Flee last, so your creature takes the round's blow before it goes in. Speed ties break on the fight's seeded roll. A creature brought to 0 HP before its turn doesn't act.

Both sides' choices plus one seed per fight determine the whole round, so netplay sends one message per side per round and every client resolves the same outcome (deliverable 6).

## Moves

A creature knows at most **four** moves and forgets one to learn another (TASKS). Each move has:

- **Element**, one of the nine. A creature's moves aren't limited to its own elements, but a move of its own element gets **1.25x** (proposal).
- **Power**: 0 for pure effects, about 40 for a basic hit, up to about 120 for the heaviest.
- **Stamina cost**: 0 for basic moves, 10-40 for advanced ones. Stamina starts every fight at 100 and recovers only by Hold (proposal); with too little left, the move can't be chosen.
- **Slow** or not. Slow moves resolve after everything else in the round, a price for the heaviest hits.
- **Battle effect** beyond damage, if any: blind (the next move by the target misses half the time), mark, root, fear, shield, heal.
- **World effect**, if the move is a creature's world use (§6 principle 8). Its battle effect comes from what it does in the world: Spore Puff blinds, Night Sight reveals a hidden foe, Lights a Path also scorches, Sap glues a target's feet (root: it can't Swap or Flee next round).

Because world uses take move slots, picking four moves trades exploring against fighting: a creature taught only fight moves can't burn the vines.

## Elements

The chart is data in `src/pocket/elements.js`, held to bible §3 by `scripts/check-pocket-elements.mjs`: 2x strong, 0.5x resisted, multiplied over a dual defender's two elements, so 4x and 0.25x exist. There are no immunities.

## Damage

**(proposal)**

```
damage = max(1, round(K × power × Might / Guard × element × own-element × stance × roll))
```

- `element` from `matchup()`; `own-element` 1.25 or 1; `stance` 1 ruthless, 0.5 noble; `roll` uniform 0.85-1.0.
- Might and Guard grow with level, so level counts through the stats with no separate term.
- `K` is the one tuning constant, set so that **a neutral basic hit between level-matched creatures takes about 1/6 of the target's HP**: a ruthless fight lasts roughly four to six rounds, a noble one twice that. Stat curves per tier come from the creatures workstream's roster stats.

A creature at 0 HP is **spent**, not dead (bible §1): a wild one flees, a tamed one goes back to the Fold to rest and can't fight again until it's healed at an inn or by an item.

## How a fight ends

- **The wild creature is spent:** it flees. Some flee earlier: a **fear** move against a foe below a quarter of its HP makes it break and run **(proposal)**.
- **Taming:** with the wild creature worn down, you kneel and set the Pocket in front of it (Respect doc).
- **Your creature is spent:** choose another from your six. If none are left, the wild creature turns on you.
- **Flee** (below).

## You as the target

If you send out no creature, or every one is spent, a wild creature attacks **you**. You have 100 HP (`MAX_HP`, `src/v2/vitals.js`) and no defence but running. Each hit is capped at **50 HP** (TASKS), so nothing kills you in one blow. Creature-to-creature damage has no cap.

**Damage to you by tier (proposal):** hatchling 5, common 10, seasoned 20, formidable 35, apex 50, each ±20% on the roll, then capped at 50. A failed taming attempt hits you once on this table before the creature runs. At 0 HP you black out and wake at your last save (TASKS).

## Fleeing

Fleeing spends your round: your creature takes the round's blow, then goes back in the Pocket, and you run, physically, in the world. What follows depends on the wild creature:

- **Timid or wounded** (below half HP): it doesn't follow.
- **Aggressive:** it chases, if it's faster than you on that ground, and hits you on the tier table each time it reaches you.
- You've escaped when you're outside its **leash** (proposal: 40 m, more for hunters such as Greymane packs) or out of its sight for 5 s. Water, cliffs and doors all count: a swimmer can't follow you up a bank, a ground creature can't follow you across a river.

You can send a creature back out during the chase, which starts a new fight.

## Open questions

- **Where the fight happens.** Proposal: in place, in the world, with no scene change. The two creatures face off where they met, you stand behind yours, and the move menu is on your wrist. This decides the camera, the terrain a fight needs (a ledge, a river), and whether bystanders join.
- **Multiple wild creatures.** A Greymane pack is 3-6 wolves. One at a time, queueing to step in, or several against your one?
- **Whether your other creatures can join**, e.g. two of yours against a pack.
- **What a wild creature picks.** A per-creature temperament (aggressive, cautious, tricky) choosing from its four moves, seeded so netplay agrees.
