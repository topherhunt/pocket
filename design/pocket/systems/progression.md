# Progression

Ruled by Topher 2026-11-05 (`00-requirements.md`, C34, C35) and built in `src/v5/content.js`, `src/v5/wild.js`, `src/pocket/combat.js` and `src/v2/fight/party.js`.

## The feeling to build

The moment worth repeating: you walk off a road, something bars the way, you can read that it is beyond you, you know a place nearby to get stronger, and coming back is short. That needs five things to hold at once:

1. **A visible wall.** One blocker you meet on the way, not a surprise death.
2. **A readable gap.** You can see its level from afar, and one level means something.
3. **A nearby way to earn it.** The unexplored part of the room you are in, not the road you came along.
4. **A price for shortcuts.** Levels cannot come from farming one road section.
5. **A short return.** Portals and a safe retreat keep backtracking a choice, not a chore.

Point 2 is half built: one level now means something (below), but nothing in the world shows a creature's level yet, only 1% body scale a level. The skull over what can beat you is to show it ([../roadmap.md](../roadmap.md) "Danger you can see from afar").

## The target

What balancing is to solve for (Topher, 2026-12-28; ledger "The sweet spot is 2 to 4 levels above"). Your level is measured against the creatures of the area you are exploring:

| Your levels above | What it should feel like |
|---|---|
| 0-1 | Your creatures wear down fast; you can't explore for long |
| 2-4 | The sweet spot: the team stays at high HP, the XP is worth having, and you explore in earnest |
| 5 or more | Safe, but little XP |

Numbers matter as well as level: several against one wins easily even from below, and pays for it in the team's HP. So a win rate is not the measure. Measure how much of the team's HP a run of fights costs, and the XP and ground gained per hour, at each gap from 0 to 6.

What the present rules give, before any tuning: one against one, wins at +1 are already 81-88% ("Making one level matter"), so wear must come from the length of a run, not from lost fights. XP pays 51% at 2 under, 26% at 4 and 19% at 5 ("Earning levels"), so in the sweet spot a level takes about 16 to 31 lone wins, against 8 at even level. That slows a pace that is already too slow (C46), so the XP curve or the level cost probably has to change.

## The ladder

Difficulty spreads as a **growth patch** (`growthOf`, `CONTENT.growth`), not along a line. The 37 clean rooms take a visit order derived from the graph so it survives re-rolls: each next room can be entered from some room already reached, one-way edges and locks allowed for, but it need not touch the room just before it. A seeded scatter and a cost for touching the last room spread the order out: on seed 1 only 16 of 36 steps touch the previous room. The early game still reads as a line, because few rooms are open then.

- Each room's road baseline rises about 1.4 along the order: L1 at the wreck to about L52 in the vault room. Rooms a seed leaves past the vault continue the rise.
- Inside a room: road at baseline, corners about +4 over it in every room including the first (`CONTENT.rise`).
- Each creature rolls on two dice, ±1 to about L8, ±2 to about L20, ±3 after (`WILD.spread`), and every member of a pack rolls its own level, so a low one says nothing about the rest. Nothing on a road stands apart any more: the stray is whatever rolled high.
- Corrupted rooms sit far off the order at L65-85.
- A door stands at the higher baseline of its rooms plus 2. A corrupted guardian takes the baseline of its corrupted room, +2.
- Each room has 1-2 path blockers on its roads at baseline +5-6, each with a way round through unexplored ground (`CONTENT.blockers`, `blockersOn` in `wild.js`); a road too short for two holds one. One lone creature, 1.3 times size, breathing gold, the same every day, and it stalks anyone who comes close.
- Apex lairs stand at L38-46 whatever their room's level (`WILD.lair`), so a team about L50 can reach all six before the Vault door. **Don't port this placement:** five of the six stand open from the first day, so a team can tame them without their quests, the Greatcoil without its egg (`00-requirements.md` "Apexes also roam the world"). An apex at a level you can tame belongs only to its quest.
- Apexes also roam, alone, on the far ground of hard rooms (`WILD.apexShare`), all six kinds: never under L80, their tier's first wild level. The 42-room island has under one out at a time, against the four of each kind that are wanted. That is some 30 levels over a team at the Vault door, so before then one is to be fled, not tamed. The Kilnback, Gyreking and Greatcoil charge from about 29 m; the Grovebearer, Morrowmaw and Hoarfather attack only if you all but walk into them.

At night a creature stands one level over its day level (`SPAWN.nightLift`). Night's danger is who is out, the more aggressive families, not their levels.

## Making one level matter

Stats alone cannot give a tight band, so damage carries a **level-gap multiplier**: `G^(attacker level - defender level)`, G = 1.12, clamped to ±16 levels (`LEVEL_GAP`). The clamp is 16 because ±12 left H v A short of the ruled 15.

Chance of winning, 1v1 same tier, neutral elements, on the real rules (`scripts/check-pocket-level-gap.mjs`, mirrored duels, so equal reads 50% and +d plus -d reads 100%):

| Your level minus foe's | 0 | +1 | +2 | +3 |
|---|---|---|---|---|
| L15 | 49% | 88% | 97% | 100% |
| L30 | 49% | 84% | 93% | 97% |
| L50 | 49% | 81% | 91% | 98% |

Steeper than the ruled "+2 wins about 80%" (C47, open). An element edge outweighs this: the side at a disadvantage wins 0-7% at +2 and 11-41% at +3.

Stats run `4.5 + level` (`LEVEL_BASE`), so one level early is not a one-shot. A wild fight is the same curve seen from the side that loses it, read low because a wild foe can flee or stall: an L2-L5 hatchling alone fells a wild foe one under 61-72% of the time, an equal about 30%, one over 7-15%, two over 3-5%.

### A lone creature above you

Chance that a team all at one level, of the foe's own tier, fells one wild creature above it, such as a road's blocker (600 fights each, random forms, no potions, no strangers joining, `tmp/relics/odds.mjs`). Each cell is L12 / L30 / L45.

| Your side | +2 | +5 | +7 | +10 | +12 |
|---|---|---|---|---|---|
| One creature alone | 29 / 35 / 39% | 6 / 17 / 24% | 2 / 8 / 13% | 0 / 2 / 5% | 0 / 0 / 2% |
| Six, one out at a time | 76 / 83 / 88% | 55 / 74 / 86% | 24 / 59 / 76% | 3 / 26 / 46% | 0 / 8 / 24% |
| Three, all out | 91 / 96 / 96% | 62 / 80 / 82% | 32 / 58 / 73% | 3 / 25 / 45% | 0 / 11 / 26% |
| Six, all out | 95 / 100 / 98% | 91 / 99 / 95% | 80 / 98 / 94% | 41 / 85 / 88% | 16 / 62 / 79% |

So 5 over is a hard fight a full team usually wins and 10 over is one it usually loses unless all six gang up, which is where the skull turns crimson (ledger "A skull over what can beat you"). Level is not the only danger: a corrupted creature at your own level, its stats doubled and its blows at full strength, loses to three of yours only 24-32% of the time, about like a clean one 10 over, so the skull counts it as 10 levels above its own.

A won fight lasts about 3 rounds, because a basic hit takes 1/`HITS` (10) of an equal (`combat.js`). At 6 a party did not survive the walk between beds at the ruled density: a fight against three equals cost the whole party. A fight brings only the lead's own group, so a lone hatchling arrives alone in a crowded room.

Levels a lower tier needs for an even fight, as built (tier stats `H 1, C 1.1, S 1.2, F 1.35, A 2.1`, clamp 16), neutral elements: H on F 9, F on A 6, H on A 15. So L36 F v L30 A is about fair.

Taming an apex with a noble team of six F and S, three with the elemental edge sent first and three out at a time (tries to tame / creatures lost a try): two under it 4.5 / 3.0, level 3.4 / 1.6, two over 2.5 / 0.8, four over 2.1 / 0.3, eight over 2.1 / 0. With no edge, two over is 3.5 / 2.3. An apex's wildness of 30 caps each try at 48%, so more levels never bring it below about 2 tries, only lower the cost. Sixteen under stays out of reach (`check-pocket-taming`).

## Earning levels

The fight budget and the exploration rule are one requirement: 100-200 creatures per room, half of a room is about 40 fights at 2-3 foes a fight, and 37 rooms make about 1,500 fights, inside the 1,500-2,000 target. Five creatures sharing XP evenly would need about 40 lone equal fights a team level. A pack pays per creature, so a two-foe win pays double and that budget comes down, though the bot still runs far behind it: `playtest-sim.md`.

- **XP by level gap:** a foe above you pays `1.25^gap`, capped at 5 times, which is what makes a weak creature tagged into a high fight catch up fast. A foe below you pays `1/1.4^gap`: 3 under pays about a third, 5 under a fifth, 10 under 3% (`XP` in `party.js`). The gap is each creature's own, so raising a low fighter on low foes still pays that fighter.
- **Level cost:** 8 lone equal foes of the same tier make a level, 3 at L1 and 6 at L2 (`XP.fights`, `XP.ramp`).
- **Sharing:** you have to survive to earn XP. The creatures that fought and are still standing split a win equally, so one tagged in for a round earns its share and one knocked out earns nothing. Nothing else pays XP: not walking, not the clock.
- **Packs** pay the sum of their members.
- **A level heals:** the creature that levels goes to full health, so a level is a free stretch of road. A knocked-out creature cannot level.
- **Feeding one creature fades:** a lead taking every win climbs until level-gap pay shrinks, settling about 5-6 levels over its room (calculated). There a level costs about 30 wins.
- **Roads are worth little.** They hold about a fifth of the creatures of open ground (`WILD.roadQuiet`), and those sit under your band by the time you reach them, so the XP that opens the door lies off the road, in the corners and pockets.

## Staying gone

A beaten creature stays gone until its room restocks. Restocking is about 5% per dusk and dawn, so "half a room" is a real resource and the road cannot be farmed.

## After the Vault

The first half has one engine: the next door. The second half needs its own. Proposed:

- **The flare re-levels the world.** Opening the Vault lays a corrupted overlay on rooms, about 20 levels over each, so the island you know is dangerous again, reached by the portals you opened.
- **Each seed cleansed rolls its flare back**, visibly, and pays: a people's secret, an evolution, an apex quest.
- **Honour 80 and 90 gate each people's route** to a seed, so the peoples' standing finally matters. Rememberers' mending comes at Fluent.
- **L50 to L80 comes only from flared ground**, so the second climb is a new one.

Cleansing, caves, eggs and riding are unbuilt, and this deserves its own design pass.
