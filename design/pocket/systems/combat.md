# Combat rules

The rules for a fight: who acts when, what a move is, how damage is figured, how wild creatures choose, and how a fight ends. Builds on bible §1 (structured, no gore), §3 (elements) and §6 (wild behaviour); brief: [../workstreams/combat-taming.md](../workstreams/combat-taming.md). Respect, the Pocket's slots, evolution and eggs have their own docs here. The rules live in `src/pocket/combat.js`, held to this doc by `scripts/check-pocket-combat.mjs`.

Status: decided with Topher, 2026-10-20. Numbers are starting points for tuning, not balance.

## Where a fight happens

**In place, in the world, with no scene change.** The creatures face off where they met, inside a ring you flee by leaving, and you choose from a panel standing in front of you. How all of it looks, sounds and plays is [battle-experience.md](battle-experience.md), proved first in the simulator (`battle.html`); the running game still has the older staging. The ground is the fight's ground: a river bank, a ledge, a thicket, which matters most when you flee. The staging, the wrist menu's contents, the walk-up-and-kneel Tame and the chase are `src/pocket/field.js` (gate `scripts/check-pocket-field.mjs`), renderer-free, with placeholder distances in its `STAGE`, `KNEEL` and `CHASE`.

**The old battles, in the game until the new ones replace them** (`src/v2/fight/`): `FightSession` runs the rules from the panel's buttons, `FightPanel` draws it as a 1024x768 world panel a ray can hit (the shop panel's pattern, two columns of 258x104 buttons, standing 0.8 m ahead of her head and 0.38 m below it, 0.6 m wide, so the bodies show above it), and `FightController` stages the bodies (the foe pinned where `stage()` puts it, her creatures walking to their marks, each hovering, standing or asleep for the round by `wildlife/renderer.md` §Posture), plays the existing VAT clips for what resolved (attack, hit, faint), feeds the kneel from her head height and the chase from her feet, and pays the win's coin. On a flat screen, standing close to the foe for 0.8 s counts as the kneel. Her creatures' obedience is `respect.md`'s; a blackout leaves her at 1 HP, heals the party, and wakes her healed under a fade on the landing of the last town she slept in (else the nearest). Walking into a house, cave or the Fold mid-fight ends it as a retreat. The wild-creature hint line is hidden while a fight is open.

## Who fights

- **Packs join.** A fight brings the whole of the lead's own group and nothing else of its family. A Duskmane leading Greypups is one pack. A neutral basic hit takes 1/`HITS` (10) of an equal's HP.
- **You choose how many go out.** Up to six of yours from the six your Pocket is tuned to, one to one or six against one; **Gathering** below is the price of outnumbering.
- **A spent wild creature flees; its packmates fight on.** It scrambles up and scampers off away from you, faster than it ever hunts, and is gone a few seconds later. You can tame one only once its packmates are spent or gone.

### Gathering

Strangers near a wild fight come to it (`src/pocket/gather.js`, seeded, so a shared fight rolls the same). Within 18 m, each creature weaker than your best may gang up as the fight opens (0.03 per level below you, at most 0.15), and after each round one may join (0.015 per level, at most 0.1, compounded with 0.3 / 0.5 / 0.65 / 0.75 / 0.8 for each creature you have out beyond the wild's). No stranger more than 2 levels over your best joins. Six is the fight's total, not a floor it refills to: once six wild have come no seventh does. Corrupted creatures never come as strangers, and a corrupted lead brings one kin at most (`CORRUPT_PACK`): doubled stats are about four times the strength, and a corrupted six beat an L100 party nearly every time. A guardian, a trainer and a quest's foe stand alone; a trainer sends more from their party onto a field where they are outnumbered.

## The round

**Simultaneous rounds.** Every creature on the field, on both sides, chooses an action and a target in secret; then the round resolves, fastest first.

| Action | What it does |
|---|---|
| **Move** | One of the creature's four moves, at a target the move allows |
| **Swap** | Recall your creature and send out another from your six |
| **Item** | Use an item on your creature, or on a wild one (a potion given to a foe raises its Respect, TASKS) |
| **Defend** (`hold` in the code) | Brace: every blow taken that round does half damage, however fast the attacker. Recovers 20 Stamina and raises the foes' Respect. A wild creature that Holds recovers Stamina but doesn't brace: it is only catching its breath |
| **Tame** | Your creatures step aside and Defend; you walk up to a worn-down foe whose packmates are gone, kneel and hold out the Pocket ([respect.md](respect.md), Taming) |

**Stance** (noble or ruthless, TASKS) is not an action: you set it at the start and can switch it in any round before choosing. Noble halves your damage and raises the foes' Respect; ruthless does full damage and lowers it ([respect.md](respect.md) sets the amounts).

**Apexes:** a wild apex's blows at a player's creature take that player's stance (`blowStance`), so a noble hunter is hit at half strength. Taming one is a team's work: six creatures two levels up, half with the elemental edge, take about 2 tries, and one alone has next to no chance (`scripts/check-pocket-taming.mjs`).

**The pulled blow:** with a free Pocket slot, a noble move on a wild creature above 8% of its HP (`NOBLE_FLOOR`) stops at that 8%, however hard it hits and however many hits it has, so fighting noble never kills by accident. A further noble blow on a creature already that low spends it as usual, so a noble fight can still end by force. Ruthless blows, corrupted foes and a full Pocket are not pulled; burn and poison tick as usual.

**Resolution order:** Swap and Item first; then **support moves** (power 0: blind, shield, heal), so they land before the round's blows; then priority moves; then Moves and Defends, fastest Speed first across every creature on the field, with a rooted creature's move after the rest of them; then **slow** moves, fastest first among them; then Tame, if its foe still stands; a wild creature that breaks and runs goes last. At the end of the round burn and poison tick, then spent statuses clear. Speed counts chill and root as 0.7x. Speed ties break on the fight's seeded roll. A creature spent before its turn doesn't act, nor does a sleeping one (Side effects).

**Targets:** a move hits one foe, one ally, itself, or all foes. An all-foes move does 0.75x to each. When a move's foe is spent before the move lands, it goes to another standing foe on the seeded roll; an ally-targeted move with its ally gone fails.

Every pick from both sides plus one seed per fight determines the whole round. Netplay sends one message per player per round, holding all of that player's picks, and every client resolves the same outcome ([netplay.md](netplay.md)).

## Moves

A creature knows at most **four** moves and forgets one to learn another (TASKS). The catalogue is data in `src/pocket/moves.js`: every element has four attacks (basic, strike, heavy, spread) and a flavour of each battle effect, plus a few signature moves a form carries in place of a slot move (`scripts/gen-pocket-stats.mjs`, `SIGNATURE`). Each move has:

- **Element**, one of the nine. A move of a creature's own element does **1.25x**.
- **Power**: 0 for pure effects, 40 for a basic hit, up to about 125 for the heaviest.
- **Stamina cost**: 0 for basic moves, 10-36 for the rest. Stamina starts every fight at 100 and recovers only by Defend. A move costing more than what's left can't be chosen.
- **Slow** or **priority**. Slow moves resolve after everything else, the price of the heaviest hits; a priority move resolves before every other move, fastest first among priority moves.
- **Target**: one foe, one ally, itself, or all foes (0.75x each).
- **Riders**, plain fields each resolved once in `combat.js` and shown in the events: `acc` (chance to land; a miss spends the stamina and does nothing), `hits` (separate rolls, each with its own crit), `crit` (chance of 1.5x), `drain` (share of damage dealt healed), `recoil` (share of damage dealt lost, never below 1 HP), `inflict` (a status with a chance, only on a foe still standing).
- **Battle effect** (support moves and their riders): see Side effects below. `cure` also clears burn, poison, chill, sunder and blind.
- **Level gap:** every hit is multiplied by 1.12 per level the attacker stands over the defender, or divided by it per level under, up to 16 levels (`LEVEL_GAP`, `combat.js`; `progression.md`).
- **Shrugging off:** an effect move's reach depends on relative stats, never on tier. A creature's worth is the mean of its might, guard, speed and HP in stat units (`worth`, `combat.js`). When `t` is worth more than the creature `by` using an effect on it, `t` shrugs it off with chance `min(0.95, (worth(t) / worth(by) - 1) / 0.75)`, and the fight says so; that same share is cut from the span of one that lands. At or below its equal it never shrugs. So level and tier both count, through the stats they give: a hatchling at level 50 fails against an apex at level 50 because its stats are humble. This covers sleep, blind, root, fear, inflicted status and foe stage riders.
- **Status** from riders: **burn** (6% of max HP at the end of the round it lands and the next two) and **poison** (5%, the round it lands and the next three, stacking) ignore Guard and never take a creature below 1 HP; **chill** slows (0.7x speed) for two rounds; **sunder** makes the target take 1.25x for two rounds; **soaked** (two rounds) is a Water move's wetness. A status value is the last round it is active; blind, root and shield last two rounds, mark three (or until its two hits are used).
- **World effect**, if the move is the creature's world use. **Every world use is one of the four moves** and has a battle effect drawn from what it does in the world: Spore Puff blinds, Night Sight reveals a hidden foe, Lights a Path also scorches, Sap roots (the target can't Swap, Flee or dodge for two rounds).
- **Description**: a one-line `desc` built from the fields (`describe` in `moves.js`), shown in the battle panel.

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

Signatures: hot coals (sure burn), tidal crash (125, slow, 85%), spore burst, shatter (sure sunder), flurry (3 x 28), frostbite (sure chill), bog mire (roots), hypnosis, lullaby and drowse spores (sleep), siphon (drains 50%), pounce (priority, 30% crit), rend (2 x 45, recoil), bulwark (shield 0.4x, returns 40%), overgrow (heal 50%), ambush (100, priority, 80%), smother (75, sure poison, recoil).

### Side effects

Fights last three to four rounds, so every effect is sized for that: a few rounds or the whole fight, tied to a number the scorer can weigh. `moves.js` carries the amounts; `combat.js` the constants named here.

| Kind | Effect | What it does |
|---|---|---|
| Debuff | **blind** | 2 rounds: the target's foe-moves miss 35% of the time (`BLIND_MISS`); never against a rooted foe |
| Debuff | **mark** | 3 rounds: each of the next `MARK_HITS` (2) moves that hit the foe does `MARK_X` (1.6x) and goes through its shield, and a heavy one crits; the second hit spends the mark |
| Debuff | **root** | 2 rounds: can't Swap, Flee or dodge, deals `ROOT_X` 0.65x, moves after the other normal moves |
| Debuff | **sleep** | The target skips its turns for 1 to 3 rounds, the one it lands in first (a support move, so before the round's blows; `SLEEP_ROUNDS`, rolled on the fight's seed). One hit of 25% of its max HP wakes it (`WAKE_HIT`; a dot never does), and the waking blow still lands. A creature that wakes, by hit or by itself, is **alert** for two rounds (`ALERT_ROUNDS`) and shrugs off sleep, and each sleep it has had that fight lowers the longest roll of the next by a round, to one: a recasting caster keeps a foe down well under half the fight. Held by Gloom's hypnosis, Water's lullaby and Flora's drowse spores, signatures at 75-80% accuracy |
| Debuff | **fear** | Routs a foe under 25% HP (40% if blind); a healthier foe stays but its attack drops a stage |
| Buff | **shield** | 2 rounds: hits on the user do `amount` (0.5-0.85x); a Stone shield also returns a share of the damage. Stone and Frost shields raise the user's defence a stage, Fire and Sinew shields its attack. Each shield or heal already cast that fight is 0.75x the last (`WEARY`) |
| Buff | **heal** | `amount` of max HP (0.22-0.4; `HEAL` 0.25 default), with the same wearing-down |
| Stage | **attack, defence** | A rider on shield and fear moves: moves a creature's attack or defence by one step, -3 to +3 (`STAGE_CAP`), until that creature is swapped out or leaves the field. A step multiplies by 1.3, 1.55, 1.75 (`STAGE`); a drop divides by the same, so each step is worth less than the last. Fear lowers the foe's attack, a Stone or Frost shield raises the user's defence, a Fire or Sinew shield its attack |
| Status | **burn, poison, chill, sunder, soaked** | See Moves; poison stacks to three, each stack adding 50% to its tick (`STACKS`, `STACK_DOT`) |

**Effects belong to the creature they are on, not to who cast them.** A stage, mark, sleep or status on a foe stays when the caster swaps out: it runs its own span (or its own cure, or the foe's own swap, for stages) and the swapped-in creature profits from it. That is the point of a debuffing creature: lay the effect, swap in a hitter or a buildup creature, and use the turns it buys. Statuses count rounds on the fight's clock, so one on a benched creature runs out while it waits; its stages do not come back with it.

Moves fall in three groups: pure damage (no rider), damage with a side effect (an `inflict` rider, or a battle effect on a move with power such as mark, root and fear), and pure support (power 0).

**Interactions.** Each is visible in the fight notes and in the move's one-line description.

| Combination | Result |
|---|---|
| Stone hit on the **chilled** | **Shatter**: spends the chill and sunders the target (`SHATTER_X` 1.4x on that hit) |
| Water move on the **burning** | **Douse**: spends the burn and leaves the target soaked; the scorer counts the burn lost |
| Fire on the **soaked** | The soaked cannot be set burning |
| Frost chill on the **soaked** | Always lands and spends the soaking |
| Wind hit on the **burning** | **Fan**: refreshes the burn, ticks it at once and spreads it to other foes not soaked |
| Venom again on the **poisoned** | **Stack**: stronger ticks; cure resets |
| **Mark** then a heavy hit (power 90 or more) | **Exposed**: a sure crit, on top of the mark |
| **Mark** then a hit on a shielded foe | The marked hit ignores the shield and its reflect |
| **Fear** on a healthy foe | **Intimidate**: its attack drops a stage; repeated fear stacks to -3 |
| **Shield** (Stone, Frost) or war cry (Fire, Sinew) | **Setup**: a stage that outlasts the shield, so an early turn pays back the whole 1v1 |
| **Sleep** then a chip hit (under 25% of max HP) | The sleeper stays down: only a big blow wakes it, so the sleeper's side builds up (stages, shields) or hits softly while it sleeps |
| **Sleep**, then swap | The caster is swapped for a hitter or a buildup creature while the sleep runs; the foe's turns are still skipped |
| **Root** | **Pin**: no dodge (accuracy-gated moves land), no escape, a weakened rooted attacker acting last |
| **Blind** then fear | **Dread**: fear's threshold rises from 25% to 40% HP |
| Hit on a reflecting **shield** (Stone, bulwark) | **Reflect**: the attacker takes a share of the damage, never below 1 HP |
| Support move vs a faster foe | Lands first: a blind or shield is up before the foe's blow |

**Why mark pays.** A mark move deals 40 itself, then two hits do 1.6x. Two plain strikes (70 each) plus a third turn is 210 over three rounds; mark then two strikes is 40 + 2 x 112 = 264 (+26%), and over two rounds mark + strike (152) still beats strike + strike (140). A single-hit mark at 1.5x lost to a plain strike on the first round (135 vs 140), which is why the mark now runs three rounds, covers two hits and ignores shields.

### Strong and weak

Measured by `scripts/sim-pocket-moves.mjs` (every same-tier pairing of all 150 forms, scorer on both sides, mean fight under 3 rounds, none stalled): a move's **worth** is its holders' win-rate points lost when it is struck from their kits. `scripts/sim-pocket-support.mjs` plays each stock kit against the same form with its power-0 moves struck: the stock kits win 52% and spend 16% of their move picks on a power-0 move, with every fight ending inside the cap (these are one-on-ones, where sleep can only buy a free round or two: hypnosis is worth +9 points to its holders, drowse spores and lullaby +5, and the swap play it exists for is only in the journey sim's policy). Blind is capped at 35% and shield and root kept moderate on purpose: a stronger blind or shield lets the weaker side neutralise a 2x element edge or a tier lead, which `check-pocket-stats` holds to 80-99% and 60%.

| | Moves | Why |
|---|---|---|
| Strong (worth +15 or more) | ambush, overgrowth, bulwark, inferno, blaze, cyclone, eclipse, pounce | Heavy hitters, priority moves, and the one reflecting shield: damage and tempo still lead |
| Support that pays | most shields, blinds, marks, roots and heals | Two-round spans, goes-first timing and the interactions above make them worth a slot in a one-on-one |
| Weak still (about 0) | spread attacks (squall, miasma, quake, spray), fear-only moves (roar, wail), smoke screen, heat haze, hailstorm, chill stare, hot coals, bog mire, dust cloud, spore burst, howl, brace | Group-fight tools, or fear without its blind or finisher partner |

Utility moves are measured only in one-on-one duels, so their group-fight worth is unmeasured (open question in [playtest-sim.md](playtest-sim.md)).

## How wild creatures choose

**As well as they cheaply can.** A wild creature is never deliberately stupid; temperament (fierce, cautious, cunning) sets how readily it flees and how it weighs hurting against protecting, never how competently it plays.

It knows what a watching player would know: its own moves and Stamina, every creature's elements (bible §6: you can read an element from the body) and how hurt each looks. It doesn't know your choice this round. Each round it scores every legal pick, at most 4 moves × 3 targets plus Hold and Flee, so a few dozen evaluations per creature, and takes the best:

- **Damage** is the formula's expected value against that target, as a fraction of the target's remaining HP, capped at 1, plus a bonus for spending it outright. It's weighted by the target's **threat**: the most damage that target could do to this creature's side next round.
- **Stamina** spent costs value in proportion to how little would be left.
- **Effects** each have a scoring rule: blind is worth the threat it removes over the rounds it covers (two if the creature acts before every foe), plus dread against a foe fear could rout; heal and shield the damage they'd absorb against the worst threat; mark and root the leverage they give the creature's own hits (a mark counts both of its hits); a stage rider the hits it cuts or adds over the next three rounds, nothing at the cap; sleep the foe turns it skips (its threat counts as nil while it sleeps), less than it would be worth if the creature's own big hit would wake it at once, which is charged to a waking blow as the free rounds it throws away, and buildup against a sleeper is valued at the threat the sleeper returns with, more the longer it stays down; shield and heal wear off with each cast; a Water move against a burn is charged the burn it douses and a Wind hit on one is credited the fan.
- **Hold** scores what its Stamina buys back. **Flee** scores by HP and temperament, and only once the creature is losing.
- **Trust:** a wild creature's Respect for the player it trusts most ([respect.md](respect.md)), as a share of 100, is taken off its Flee score (`TRUST_STAYS`). It fights no less hard for it. A foe you have treated well stands its ground instead of bolting, which is what lets a noble player wear a cautious creature down and tame it; one met at its starting 20 still runs from the first hard hit.
- Picks within 10% of the best are drawn on the seeded roll, so it isn't predictable, but always plays well.

The same scorer can play your side, which is how fights get simulated for tuning (below). The wild side never swaps; the sim's player policy (`src/pocket/sim/policy.js`) swaps a bench creature that hits 30% harder in for one with no stages to lose while every foe sleeps two more rounds.

## Tuning against the AI

Because the wild scorer plays as well as it cheaply can, how often it picks a move is a fair measure of that move's worth. A headless simulator runs seeded fights across roster matchups with the scorer on both sides and reports, for every move, **how often it was picked out of the rounds it was legal**. A move the AI rarely picks is either weak or misjudged by the scorer: check the effect's scoring rule first, and if that's sound, buff the move. The same report shows dominant moves (picked nearly every time they're legal) and matchups one side always wins. Pick rate is confounded (a creature picks its best move whether or not the move matters), so the simulator also reports **worth**: a form's win rate with the move minus its rate with the move struck from the kit. The simulator, and the whole-day playthroughs built on it, are in [playtest-sim.md](playtest-sim.md).

## How a fight ends

- **Every wild creature is spent, tamed or fled.** A **fear** move against a foe below a quarter of its HP makes it break and run.
- **Taming:** the Tame action succeeds, or fails and the creature hits you and runs ([respect.md](respect.md)).
- **Your creatures are spent:** send others from your six, up to the wild count. If none are left you black out (below).
- **You leave the ring** (Fleeing, below).

## Blackout

When a fight leaves you with no creature above 0 HP you go down with them, whoever else stands: a spent party cannot wander on (Topher, 2026-11-04). Any creature not fainted can be sent out, however hurt. A fight that opens with nothing to send ends at once the same way (`session.js` `#sentHome`); a spent player never reaches the relay. It costs half your coin and every creature's banked XP, keeps levels and new tames, and wakes you healed at your last bed, or at the opening before any bed (`game.js` `#wake`). Losing the fight any other way costs the same.

## You as the target

If every creature you sent out is spent mid-fight, or you have none yet, the wild creatures attack **you**. You have 100 HP (`MAX_HP`, `src/v2/vitals.js`) and no defence but running. Each hit is capped at **50 HP** (TASKS), so nothing kills you in one blow. Creature-to-creature damage has no cap.

**Damage to you by tier:** hatchling 5, common 10, seasoned 20, formidable 35, apex 50, each ±20% on the roll, then capped at 50. A failed taming attempt hits you once on this table before the creature runs. At 0 HP in a fight you black out and wake in town as above.

## Fleeing

You flee by walking out of the ring, not by choosing an action. Stay out for 5 seconds and your creatures go back in the Pocket; come back in sooner and nothing has happened. What follows depends on the wild creatures:

- **Whether one chases** is the fight's seeded roll, never sure either way (Topher, 2026-11-03): 50% on average, set by temperament between 25% and 75% (first tuning: cautious 25%, cunning 50%, fierce 75%). Being wounded doesn't spare you.
- **A chaser always catches you**, and the fight resumes where it stood with that creature at an **advantage**: it acts first in the next round, ahead of even priority moves, and its next two attacks can't miss and do 1.5x damage (`giveAdvantage`, `ADVANTAGE_X`, `ADVANTAGE_HITS`). Outrunning one is on the wish list.

The running game still flees by a button and a chase on foot (`src/pocket/field.js`), until the simulator's battle replaces it.

## Open questions

- **How a corrupted creature fights**, beyond its doubled stats (bible §6; wish list: wild-card moves).
- **Travelers' fights** (bible: outside towns, travelers fight travelers and loot the loser): the same rules with a human tamer choosing by the same scorer. Built as the trainers in the wild ([trainers.md](trainers.md)): one creature out at a time, none tameable, and the winner is paid.
