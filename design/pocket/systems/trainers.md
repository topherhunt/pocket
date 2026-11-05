# Trainers in the wild

People who live out in the rooms with a small party of tamed creatures. Wild creatures wear you down; trainers are the tricky spots (00-requirements, Wild trainers). Code: `src/game/play/trainers.js` (roster, events, three-free), `src/game/play/sites.js` (where they stand), gate `scripts/check-game-trainers.mjs`.

## Roster

`trainerRoster(world)` is a pure function of the baked world, so every client builds the same **cast**. Every room outside the corrupted ones keeps 8-12 trainers; the opening rooms hold the same, but no challenger stands near the walk from the wreck to the first town (`openingRoad`, Topher 2026-11-05).

Who of the cast stands, where and with what party is drawn anew each roll of the room, and how many by its stock ([danger.md](danger.md), Restock): a beaten trainer stands until the roll turns and the room then comes back a quarter a roll.

- **Where:** they bar the roads. Spots rank a room's ways before its glades, 40 m apart and clear of calling into a town. Each roll about half the doors get a trainer 12 m inside them, so with a 28 m notice reach you cannot slip by; a door's keeper literally blocks it ([room-content.md](room-content.md)).
- **Key holders** stand on fixed spots outside the stock and stay beaten for good.
- **Level:** the danger gradient at their spot plus 1-2. A pro is 8 higher again.
- **Party:** 1 creature under L10, 2 under L25, else 3; a pro keeps 4. Forms come from the room's biome at the highest tier whose wild band has begun, never an apex. One leads at full level and each of the rest is a level lower.
- **Name and body:** a first name "of the <biome>" and a town human in a biome outfit (`people.js`). Their lead creature stands 2 m away until they are beaten.

## Roles

Rolled per trainer, 0.7 / 0.15 / 0.08 / 0.07. Rooms whose roads are under L5 turn challengers into chatters, and rooms under L20 turn pros into chatters.

| Role | What they do |
|---|---|
| challenger | Calls you out on sight within 28 m: Accept or Refuse, no leaving. Refusing, walking 34 m off, or fleeing the fight is the public `flee` act ([trust.md](trust.md)). Calls again after 30 game minutes until beaten |
| chatter | Talks; you can feel them out and challenge them, or not, for free |
| wanderer | Decor who loves the life. Will not fight. May ask you for a tip or tell you a recipe |
| pro | Never calls you out: that would be cruel. Names their lead and how many they keep, and fights if you ask |

## Trainers in trouble

About 8% of the cast are `needy`: trapped, stuck, or set on a wild creature they cannot take alone (`TROUBLES`, three flavours). They call to you as you pass. Say yes and you fight the wild creatures with them at your side, their party out as allies; say no and it costs nothing. Winning gives honour +8, fleeing the fight costs honour. Those foes cannot be tamed.

## Road gates

A third of the rooms past the opening hold one fixed challenger on a way, at 80% up the room's band, beaten once for good (`GATE_ROOMS`, `GATE_BAND`). This is the planner's deliberate exception to mild roads.

## Honour

Honour is your standing with a people ([trust.md](trust.md)), and trainers read the humans' (`HONOUR.people`). It starts at 50. Refusing or fleeing costs 15 and is known everywhere at once; beating a challenger gives 1 but only mends, never lifting you past where you started; helping a trainer in trouble gives 2.5 and earns real trust. Under 50 trainers notice you from twice as far, so any net loss doubles their reach. Under 25 they corner you: you can neither refuse nor flee (`fight.pinned`).

## Asking you

Chatters and wanderers each ask once, on your first talk: how do I beat this creature of the room? You pick from three elements, one of them strong against it (`matchup` above 1), or No idea. The reply is the same words whatever you said, and the result is never shown: the right answer is `advice:good`, a wrong one `advice:bad`, No idea nothing. Advice is public, since a trainer who took your word tells the others ([trust.md](trust.md) Weights).

## Recipes

A third of chatters and wanderers know a `taught` recipe ([brewing.md](brewing.md)) and tell it when asked, once, for nothing. It joins `trade.known` as a lesson would.

## Fighting

`encounter(t)` starts a normal fight with `trainer` set on the encounter: one creature out and the rest in reserve, each sent out as the last falls ([combat.md](combat.md)). Their creatures cannot be tamed. Trainer fights are shared over the relay (netplay.md).

A win marks the trainer beaten for the roll and pays once: double XP (`TRAINER_XP`) over the whole party, reserves included, coin at `rewardMul = 1 + 4 * danger` where danger is level / 60, and spoils from the `chest-<lead tier>` table rolled by trainer and roll. A loss costs what any loss costs ([combat.md](combat.md), Blackout) and the trainer may call again.

## Save

`Trainers.save()` is `{ beaten, stock, asked, told, fights }`: beaten pairs a cast number with its roll, the rest are cast numbers, the counter seeds each rematch. The rearm clock is not saved.

## Open

- Trainers stand still within a roll; walking between spots is unbuilt.
- Which doors become gauntlets of 4-6 creatures with potions (C26), and whether trainers heal in a fight at all.
- Creature swaps between trainers and her.
