# Progression (proposal, awaiting Topher's ruling)

Nothing here is built. If adopted it replaces the current level ladder and overturns the rulings listed at the end.

## The feeling to build

The moment worth repeating: you walk off a road, something bars the way, you can read that it is beyond you, you know a place nearby to get stronger, and coming back is short. That needs five things to hold at once:

1. **A visible wall.** One blocker you meet on the way, not a surprise death.
2. **A readable gap.** You can see its level from afar, and one level means something.
3. **A nearby way to earn it.** The unexplored part of the room you are in, not the road you came along.
4. **A price for shortcuts.** Levels cannot come from farming one road section.
5. **A short return.** Portals and a safe retreat keep backtracking a choice, not a chore.

The current game fails 2, 3 and 4, and that is why simulated players pass doors far over level. Levels are cheap and each one means little: at L50 one level is 2% stats, and a creature five levels up fells an equal foe 58% of the time against 47% at the same level (1v1 same tier, `tmp/gap-table.mjs`).

## The ladder

One authored **trail** through the 37 clean rooms, forest round to snow, closing on the vault room at the centre. This agrees with the centre gradient rather than competing with it, because the biomes already ring inward: forest, swamp, canyon, jungle, desert, snow.

- Each room's road baseline rises about 1.4 along the trail: L1-2 at the wreck to about L52 in the vault room. A rise of 2 per room would end at L74.
- Inside a room: road at baseline, corners 5-8 above, with low-frequency pockets of variation so danger is not a smooth ramp.
- Corrupted rooms sit far off the trail at L65-85.
- A door stands at the higher baseline of its rooms plus about 2.
- Each room has 1-2 visible blockers on its roads at baseline +3-4, each with a way round through unexplored ground (`CONTENT.blockers` already plans these; `path` [1, 2], `over` 1).

Rooms have to be re-ordered, since today's ladder does not rise steadily by biome.

## Making one level matter

Stats alone cannot give a tight band. Add a **level-gap damage multiplier**: `G^(attacker level - defender level)`, clamped to about ±12 levels.

Measured chance of felling a same-tier foe, 1v1 at L50, 400 seeds (fleeing foes count as not felled):

| Your level minus foe's | Today | G = 1.12 | G = 1.20 |
|---|---|---|---|
| -5 | 30% | 3% | 3% |
| -3 | 34% | 9% | 6% |
| -1 | 41% | 33% | 29% |
| 0 | 47% | 47% | 47% |
| +1 | 48% | 54% | 60% |
| +3 | 52% | 68% | 78% |
| +5 | 58% | 89% | 91% |

Start at G = 1.15. A foe one level up becomes a real risk, and one five up is a wall. Tier then counts for less in level terms: a Formidable is worth about 4 levels over a Hatchling and an Apex about 7, down from about 16 and 29. Tier should still lead a fight between near-equals.

## Earning levels

The fight budget and the exploration rule are one requirement: 100-200 creatures per room, half of a room is about 40 fights at 2-3 foes a fight, and 37 rooms make about 1,500 fights, inside the 1,500-2,000 target. At 1.4 levels a room that is about 28 fights per level.

- **XP by level gap:** `1.25^(foe - mine)`, so a foe 5 under pays a third, 10 under a tenth, 5 over three times. This replaces the `(foe/mine)^2.3` falloff, which barely bites at high level.
- **Level cost** set so 28 equal fights make a level at every stage.
- **Packs** pay by their strongest member plus a small share, not the sum. Packs produced half of all level-ups in run p4.
- **Roads are worth little.** Their foes sit under your band by the time you reach them, so the XP that opens the door lies in the corners and pockets.

## Staying gone

A beaten creature stays gone until its room restocks. At 25% per dusk and dawn, a room is back within a few hours of play, so the road can be farmed. Restocking 5% per roll, with the bulk returning only once you have left the room for a long while, makes "half a room" a real resource. This overturns the 25% ruling.

## After the Vault

The first half has one engine: the next door. The second half needs its own. Proposed:

- **The flare re-levels the world.** Opening the Vault lays a corrupted overlay on rooms, about 20 levels over each, so the island you know is dangerous again, reached by the portals you opened.
- **Each seed cleansed rolls its flare back**, visibly, and pays: a people's secret, an evolution, an apex quest.
- **Honour 80 and 90 gate each people's route** to a seed, so the peoples' standing finally matters. Rememberers' mending comes at Fluent.
- **L50 to L80 comes only from flared ground**, so the second climb is a new one.

Cleansing, caves, eggs and riding are unbuilt, and this deserves its own design pass.

## Rulings this would change

- A good fight is one you outlevel (2026-11-03)
- Farming one level up is quick (2026-11-04)
- Level cost (2026-11-04)
- Dusk and dawn restock the rooms, 25% (2026-11-04)
- A door guardian stands at a room's baseline (2026-11-04)
- XP depends on the foe relative to you (2026-11-04): kept in spirit, the formula changes
- The level bands in `danger.md` and `src/v5/content.js`

## Open

- Vault room baseline: L52 keeps "strongest about L50"; L60 needs the strongest at about L58.
- G and the XP base need tuning by a full sim once built.
