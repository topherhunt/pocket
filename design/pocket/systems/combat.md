# Combat rules

The rules for a fight: who acts when, what a move is, how damage is figured, how wild creatures choose, and how a fight ends. Builds on bible §1 (structured, no gore), §3 (elements) and §6 (wild behaviour); brief: [../workstreams/combat-taming.md](../workstreams/combat-taming.md). Respect, the Pocket's slots, evolution and eggs have their own docs here. The rules live in `src/pocket/combat.js`, held to this doc by `scripts/check-pocket-combat.mjs`.

Status: decided with Topher, 2026-10-20. Numbers are starting points for tuning, not balance.

## Where a fight happens

**In place, in the world, with no scene change.** The creatures face off where they met and you stand behind yours. The move menu is on your wrist, a first try that play may overturn. The ground is the fight's ground: a river bank, a ledge, a thicket, which matters most when you flee. The staging, the wrist menu's contents, the walk-up-and-kneel Tame and the chase are `src/pocket/field.js` (gate `scripts/check-pocket-field.mjs`), renderer-free, with placeholder distances in its `STAGE`, `KNEEL` and `CHASE`.

**In the game** (`src/v2/fight/`): `FightSession` runs the rules from the panel's buttons, `FightPanel` draws it as a 1024x768 world panel a ray can hit (the shop panel's pattern, two columns of 258x104 buttons, standing 0.8 m ahead of her head and 0.38 m below it, 0.6 m wide, so the bodies show above it), and `FightController` stages the bodies (the foe pinned where `stage()` puts it, her creatures walking to their marks), plays the existing VAT clips for what resolved (attack, hit, faint), feeds the kneel from her head height and the chase from her feet, and pays the win's coin. On a flat screen, standing close to the foe for 0.8 s counts as the kneel. Her creatures' obedience is `respect.md`'s; a blackout leaves her at 1 HP, heals the party, and wakes her healed under a fade on the landing of the last town she slept in (else the nearest). Walking into a house, cave or the Fold mid-fight ends it as a retreat. The wild-creature hint line is hidden while a fight is open.

## Who fights

- **Packs join.** When a fight starts, wild creatures of the same family within detection range of you join it, up to **three** wild creatures in all. A Duskmane leading Greypups is one pack.
- **You match them, no more.** You send out one creature per wild one at most, from the six your Pocket is tuned to: one against a lone wolf, up to three against three.
- **A spent wild creature flees; its packmates fight on.** You can tame one only once its packmates are spent or gone.

## The round

**Simultaneous rounds.** Every creature on the field, on both sides, chooses an action and a target in secret; then the round resolves, fastest first.

| Action | What it does |
|---|---|
| **Move** | One of the creature's four moves, at a target the move allows |
| **Swap** | Recall your creature and send out another from your six |
| **Item** | Use an item on your creature, or on a wild one (a potion given to a foe raises its Respect, TASKS) |
| **Hold** | Do nothing. Recovers 20 Stamina and raises the foes' Respect |
| **Tame** | Your creatures step aside and Hold; you walk up to a worn-down foe whose packmates are gone, kneel and hold out the Pocket ([respect.md](respect.md), Taming) |
| **Flee** | Recall every creature and run (below). Your creatures don't act that round |

**Stance** (noble or ruthless, TASKS) is not an action: you set it at the start and can switch it in any round before choosing. Noble halves your damage and raises the foes' Respect; ruthless does full damage and lowers it ([respect.md](respect.md) sets the amounts).

**Resolution order:** Swap and Item first; then priority moves; then Moves and Holds, fastest Speed first across every creature on the field; then **slow** moves, fastest first among them; then Tame, if its foe still stands; Flee last, so your creatures take the round's blows before going in. At the end of the round burn and poison tick, then spent statuses clear. Speed counts chill and root as 0.7x. Speed ties break on the fight's seeded roll. A creature spent before its turn doesn't act.

**Targets:** a move hits one foe, one ally, itself, or all foes. An all-foes move does 0.75x to each. When a move's foe is spent before the move lands, it goes to another standing foe on the seeded roll; an ally-targeted move with its ally gone fails.

Every pick from both sides plus one seed per fight determines the whole round. Netplay sends one message per player per round, holding all of that player's picks, and every client resolves the same outcome ([netplay.md](netplay.md)).

## Moves

A creature knows at most **four** moves and forgets one to learn another (TASKS). The catalogue is data in `src/pocket/moves.js`: every element has four attacks (basic, strike, heavy, spread) and a flavour of each battle effect, plus a few signature moves a form carries in place of a slot move (`scripts/gen-pocket-stats.mjs`, `SIGNATURE`). Each move has:

- **Element**, one of the nine. A move of a creature's own element does **1.25x**.
- **Power**: 0 for pure effects, 40 for a basic hit, up to about 125 for the heaviest.
- **Stamina cost**: 0 for basic moves, 10-36 for the rest. Stamina starts every fight at 100 and recovers only by Hold. A move costing more than what's left can't be chosen.
- **Slow** or **priority**. Slow moves resolve after everything else, the price of the heaviest hits; a priority move resolves before every other move, fastest first among priority moves.
- **Target**: one foe, one ally, itself, or all foes (0.75x each).
- **Riders**, plain fields each resolved once in `combat.js` and shown in the events: `acc` (chance to land; a miss spends the stamina and does nothing), `hits` (separate rolls, each with its own crit), `crit` (chance of 1.5x), `drain` (share of damage dealt healed), `recoil` (share of damage dealt lost, never below 1 HP), `inflict` (a status with a chance, only on a foe still standing).
- **Battle effect** (pure effect moves): **blind** (the target's next move misses half the time), **mark** (the next hit on it does 1.5x), **root** (it can't Swap or Flee and moves at 0.7x speed), **shield** (the next hit on it takes `amount`, 0.4-0.6x), **heal** (`amount` of max HP, 0.2-0.4; each heal a creature has already cast that fight is 0.75x the last, so heal-and-shield loops wind down), **fear** (below). `cure` also clears burn, poison, chill, sunder and blind.
- **Status** from riders: **burn** (6% of max HP at the end of the round it lands and the next two) and **poison** (5%, the round it lands and the next three) ignore Guard and never take a creature below 1 HP; **chill** slows (0.7x speed) for two rounds; **sunder** makes the target take 1.25x for two rounds. A status value is the last round it is active; blind, mark, root and shield last through the next round or until used.
- **World effect**, if the move is the creature's world use. **Every world use is one of the four moves** and has a battle effect drawn from what it does in the world: Spore Puff blinds, Night Sight reveals a hidden foe, Lights a Path also scorches, Sap roots (the target can't Swap or Flee next round).
- **Description**: a one-line `desc` built from the fields (`describe` in `moves.js`), shown in the wrist menu.

Because world uses take move slots, choosing four moves trades exploring against fighting: a creature taught only fight moves can't burn the vines.

### What each element's attacks do

| Element | Strike | Heavy | Spread |
|---|---|---|---|
| Fire | 76 power, 35% burn | 115, slow, 60% burn | 25% burn |
| Water | 66, cheap (14) | 105, cheap (26) | cheap |
| Flora | 64, drains 35% | 95, drains 30% | 50, 30% blind |
| Stone | 82, 90% accuracy | 120, slow, 85% accuracy, 80% sunder | 60, 30% sunder |
| Wind | 55, priority | 92, not slow, 85% accuracy | 50, 15% crit |
| Frost | 68, 40% chill | 105, slow, 70% chill | 52, 25% chill |
| Venom | 60, 60% poison | 95, slow, sure poison | 48, 40% poison |
| Gloom | 78, 90% accuracy, 20% crit | 118, slow, 90% accuracy, 20% crit | 55, 30% blind |
| Sinew | 72, 12% recoil | 112, slow, 15% crit | 58, 12% recoil |

Signatures: hot coals (sure burn), tidal crash (125, slow, 85%), spore burst, shatter (sure sunder), flurry (3 x 28), frostbite (sure chill), bog mire (roots), siphon (drains 50%), pounce (priority, 30% crit), rend (2 x 45, recoil), bulwark (shield 0.3x), overgrow (heal 40%), ambush (100, priority, 80%), smother (75, sure poison, recoil).

### Strong and weak on purpose

Measured by `scripts/sim-pocket-moves.mjs` (every same-tier pairing of all 150 forms, scorer on both sides): a move's **worth** is its holders' win-rate points lost when it is struck from their kits.

| | Moves | Why |
|---|---|---|
| Strong (worth +15 to +22) | overgrowth, blaze, inferno, cyclone, ambush, eclipse, maul, glacier, torrent, thorn lash, surge, icicle, pounce | Heavy hitters and signature moves: fights last 2.5 rounds on average, so damage and tempo decide them. No move is picked above 90% by every holder, and none carries a form past the 0.30-0.70 band |
| Middling (+5 to +13) | tidal crash, flurry, rend, rockfall, dive, blight, avalanche, gore, dread, toxin | Costly, slow or inaccurate, so the scorer picks them when the numbers say so |
| Weak on purpose (about 0) | shields, marks, roots, blinds, fear, most heals, and spread attacks (squall, miasma, quake, spray) | Their worth is in packs and group fights, where a spread hits several foes and a blind or root buys rounds; a one-on-one is over before they pay. A few harm their holders by a point or two (pin, undertow, ice shackle, smoke screen) |

Utility moves are measured only in one-on-one duels, so their group-fight worth is unmeasured (open question in [playtest-sim.md](playtest-sim.md)).

## Elements

The chart is data in `src/pocket/elements.js`, held to bible §3 by `scripts/check-pocket-elements.mjs`: 2x strong, 0.5x resisted, multiplied over a dual defender's two elements, so 4x and 0.25x exist. There are no immunities.

## Stats and damage

Every creature has five stats: **HP, Stamina, Might, Guard, Speed**. There's no physical/special split.

```
damage = max(1, round(K × power × Might × (Might / Guard) × element × own-element × spread × stance × roll))
```

- `element` from `matchup()`; `own-element` 1.25 or 1; `spread` 0.75 for an all-foes move, else 1; `stance` 1 ruthless, 0.5 noble; `roll` uniform 0.85-1.0.
- Level counts through the stats, with no separate term. **Might counts twice**, once as the attacker's strength and once against Guard, because HP grows with level too: with Might / Guard alone, two level-90 creatures would trade the same hits as two level-10s and fight nine times as long.
- A creature's stats at a level are `LEVEL_BASE + level` (`LEVEL_BASE` 1.5, so early levels bite: level 2 has 29% more stats than level 1), HP three times that, scaled by the form's profile and its tier ([roster.md](../creatures/roster.md), Stats; `src/pocket/stats.js`). A player whose fight passes 40 rounds walks away (the sim policy's `GIVE_UP`), so shield-and-heal stalemates end.
- `K` is the one tuning constant, set so that **a neutral basic hit between level-matched creatures takes about 1/6 of the target's HP**: a ruthless one-on-one lasts roughly four to six rounds, a noble one twice that. Stat curves per tier come from the creatures workstream's roster stats.

A creature at 0 HP is **spent**, not dead (bible §1): a wild one flees, and a tamed one goes back to the Fold and can't come out again until it's healed to half: slowly in the Fold ([pocket.md](pocket.md)), at once at an inn or by an item.

## How wild creatures choose

**As well as they cheaply can.** A wild creature is never deliberately stupid; temperament (fierce, cautious, cunning) sets how readily it flees and how it weighs hurting against protecting, never how competently it plays.

It knows what a watching player would know: its own moves and Stamina, every creature's elements (bible §6: you can read an element from the body) and how hurt each looks. It doesn't know your choice this round. Each round it scores every legal pick, at most 4 moves × 3 targets plus Hold and Flee, so a few dozen evaluations per creature, and takes the best:

- **Damage** is the formula's expected value against that target, as a fraction of the target's remaining HP, capped at 1, plus a bonus for spending it outright. It's weighted by the target's **threat**: the most damage that target could do to this creature's side next round.
- **Stamina** spent costs value in proportion to how little would be left.
- **Effects** each have a scoring rule: blind and fear are worth the threat they remove, heal and shield the damage they'd absorb against the worst threat, root is worth more against a foe that could flee or swap.
- **Hold** scores what its Stamina buys back. **Flee** scores by HP and temperament, and only once the creature is losing.
- **Trust:** a wild creature's Respect for the player it trusts most ([respect.md](respect.md)), as a share of 100, is taken off its Flee score and added to its Hold score (`TRUST_STAYS`, `TRUST_HOLDS`). A foe you have treated well stands its ground and watches instead of bolting, which is what lets a noble player wear a cautious creature down and tame it; one met at its starting 20 still runs from the first hard hit.
- Picks within 10% of the best are drawn on the seeded roll, so it isn't predictable, but always plays well.

The same scorer can play your side, which is how fights get simulated for tuning (below).

## Tuning against the AI

Because the wild scorer plays as well as it cheaply can, how often it picks a move is a fair measure of that move's worth. A headless simulator runs seeded fights across roster matchups with the scorer on both sides and reports, for every move, **how often it was picked out of the rounds it was legal**. A move the AI rarely picks is either weak or misjudged by the scorer: check the effect's scoring rule first, and if that's sound, buff the move. The same report shows dominant moves (picked nearly every time they're legal) and matchups one side always wins. Pick rate is confounded (a creature picks its best move whether or not the move matters), so the simulator also reports **worth**: a form's win rate with the move minus its rate with the move struck from the kit. The simulator, and the whole-day playthroughs built on it, are in [playtest-sim.md](playtest-sim.md).

## How a fight ends

- **Every wild creature is spent, tamed or fled.** A **fear** move against a foe below a quarter of its HP makes it break and run.
- **Taming:** the Tame action succeeds, or fails and the creature hits you and runs ([respect.md](respect.md)).
- **Your creatures are spent:** send others from your six, up to the wild count. If none are left, the wild ones turn on you.
- **Flee** (below).

## You as the target

If you send out no creature, or every one is spent, the wild creatures attack **you**. You have 100 HP (`MAX_HP`, `src/v2/vitals.js`) and no defence but running. Each hit is capped at **50 HP** (TASKS), so nothing kills you in one blow. Creature-to-creature damage has no cap.

**Damage to you by tier:** hatchling 5, common 10, seasoned 20, formidable 35, apex 50, each ±20% on the roll, then capped at 50. A failed taming attempt hits you once on this table before the creature runs. At 0 HP in a fight you black out and wake in town as above.

## Fleeing

Fleeing spends your round: your creatures take the round's blows, then go back in the Pocket, and you run, physically, in the world. What follows depends on each wild creature:

- **Timid or wounded** (below half HP): it doesn't follow.
- **Aggressive:** it chases if it's faster than you on that ground, and hits you on the tier table each time it reaches you.
- You've escaped one when you're outside its **leash** (40 m, more for hunters such as Greymane packs) or out of its sight for 5 s. Water, cliffs and doors all count: a swimmer can't follow you up a bank, a ground creature can't follow you across a river.

You can send creatures back out during the chase, which starts a new fight.

## Open questions

- **How a corrupted creature fights**, beyond being ~2x fiercer (bible §6).
- **Travelers' fights** (bible: outside towns, travelers fight travelers and loot the loser): the same rules with a human tamer choosing by the same scorer. Built as the travelling trainers ([trainers.md](trainers.md)): a challenger's creatures cannot be tamed and the winner is paid; what a loser loses to a human is still the netplay and trust docs' call.
