# Trainers in the wild

People who live out in the rooms with a small party of tamed creatures. Wild creatures wear you down; trainers are the tricky spots (00-requirements, Wild trainers). Code: `src/game/play/trainers.js` (roster, events, three-free), `src/game/play/sites.js` (where they stand), gate `scripts/check-game-trainers.mjs`.

## Roster

`trainerRoster(world)` is a pure function of the baked world, so every client builds the same **cast**. Every room outside the corrupted ones keeps 8-12 trainers; the opening rooms hold the same, but no challenger stands near the walk from the wreck to the first town (`openingRoad`, Topher 2026-11-05).

Who of the cast stands, where and with what party is drawn anew each roll of the room, and how many by its stock ([danger.md](danger.md), Restock): a beaten trainer stands until the roll turns and the room then comes back a quarter a roll.

- **Where:** they bar the roads. Spots rank a room's ways before its glades, 40 m apart and clear of calling into a town. Each roll about half the doors get a trainer 12 m inside them, so with a 28 m notice reach you cannot slip by; a door's keeper literally blocks it ([room-content.md](room-content.md)).
- **Key holders** stand on fixed spots outside the stock and stay beaten for good.
- **Level:** the danger gradient at their spot plus 1-2. A pro is 8 higher again.
- **Party:** 1 creature under L10, 2 under L25, else 3; a pro keeps 4. Forms come from the room's biome at the highest tier whose wild band has begun, never an apex. One leads at full level and each of the rest is a level lower.
- **Name and body:** a first name "of the <biome>" and a town human in a biome outfit, or their people's own mesh (`people.js`). Their lead creature stands 2 m away until they are beaten.

## The peoples

Half the trainers of a room with a settlement are of its people (`SETTLED_SHARE`), and 30% in rooms of the same biome next door (`NEIGHBOUR_SHARE`). Rememberers keep no trainers. `src/game/play/trainer-peoples.js` holds each people's names, roles, lines and how they keep their creatures:

| People | Creatures (`walks`) | Own words |
|---|---|---|
| Humans | sealed, the lead walks | |
| Leafkin | never sealed: all walk beside them and all fight at once | Stompers |
| Windsworn | the same | Sealers |
| Mirefolk | sealed, none walk; one more than most, as stock | softskins |
| Bonewardens | sealed, the lead walks | the Brief |

Their roles run 75% challenger, 6% needy, 7% chatter, 7% wanderer, 5% pro: three in four call you out on sight, against 70% of humans before the road rules, and chatters are rarer. Honour is read per people, so Leafkin (47.5) and Windsworn (45) start under the `watched` line and call from twice as far.

## Roles

Rolled per trainer, 0.7 / 0.15 / 0.08 / 0.07. Rooms whose roads are under L5 turn challengers into chatters, and rooms under L20 turn pros into chatters.

| Role | What they do |
|---|---|
| challenger | Calls you out on sight within 28 m: Accept or Refuse, no leaving. Refusing, walking 34 m off, or fleeing the fight is the public `flee` act ([trust.md](trust.md)). Calls again after 30 game minutes until beaten |
| chatter | Talks; you can feel them out and challenge them, or not, for free |
| wanderer | Walks the room's ways at 0.7 m/s with pauses of 5-20 s, and stops for you within 8 m. Will not fight. May ask you for a tip or tell you a recipe |
| pro | Never calls you out: that would be cruel. Names their lead and how many they keep, and fights if you ask |

## Trainers in trouble

About 8% of the cast are `needy`: trapped, stuck, or set on a wild creature they cannot take alone (`TROUBLES`, three flavours). They call to you as you pass. Say yes and you fight the wild creatures with them at your side, their party out as allies; say no and it costs nothing. Winning gives honour +8, fleeing the fight costs honour. Those foes cannot be tamed.

Every 30 s a calm trainer 25-70 m from you has a 1% chance of a **scuffle** (`SCUFFLE`): a wild creature of the room sets on them for 2 minutes and you may join. A join fights it beside them; afterwards one in four snaps at you for interfering and pays nothing, the rest thank you with honour and spoils. Left alone it ends by itself.

## Travelling together

A trainer who is not a challenger, needy, or holding a key may offer to walk with you (`travels`); one at a time. `src/game/play/company.js`: they follow on your trail, drift to nearby ways and come back, jump to you past 40 m, and on entering a clean room rise to its low level plus 1. Their party joins your wild fights as allies within 30 m, but stays out of guardian, apex, quest and duel fights. A creature of theirs that falls rests 5 minutes, or until you give a potion. You can give them potions and supplies; every 4 minutes they may hand you potions or food, at 10% plus 15% per gift up to 60%. Gifts earn no honour. Ask to part and they go home once you are 30 m away.

## Road gates

A third of the rooms past the opening hold one fixed challenger on a way, at 80% up the room's band, beaten once for good (`GATE_ROOMS`, `GATE_BAND`). This is the planner's deliberate exception to mild roads.

## Honour

Honour is your standing with a people ([trust.md](trust.md)), and each trainer reads their own people's. It starts at 50. Refusing or fleeing costs 15 and is known everywhere at once; beating a challenger gives 1 but only mends, never lifting you past where you started; helping a trainer in trouble gives 2.5 and earns real trust. Under 50 trainers notice you from twice as far, so any net loss doubles their reach. Under 25 they corner you: you can neither refuse nor flee (`fight.pinned`).

## Asking you

Chatters and wanderers each ask once, on your first talk: how do I beat this creature of the room? You pick from three elements, one of them strong against it (`matchup` above 1), or No idea. The reply is the same words whatever you said, and the result is never shown: the right answer is `advice:good`, a wrong one `advice:bad`, No idea nothing. Advice is public, since a trainer who took your word tells the others ([trust.md](trust.md) Weights).

## Recipes

A third of chatters and wanderers know a `taught` recipe ([brewing.md](brewing.md)) and tell it when asked, once, for nothing. It joins `trade.known` as a lesson would.

## Fighting

`encounter(t)` starts a normal fight with `trainer` set on the encounter: one creature out and the rest in reserve, each sent out as the last falls ([combat.md](combat.md)). Their creatures cannot be tamed. Trainer fights are shared over the relay (netplay.md).

A win marks the trainer beaten for the roll and pays once: double XP (`TRAINER_XP`) over the whole party, reserves included, coin at `rewardMul = 1 + 4 * danger` where danger is level / 60, and spoils from the `chest-<lead tier>` table rolled by trainer and roll. A loss costs what any loss costs ([combat.md](combat.md), Blackout) and the trainer may call again.

## Save

`Trainers.save()` is `{ beaten, stock, asked, told, fights, company }`: beaten pairs a cast number with its roll, the rest are cast numbers, the counter seeds each rematch. The rearm clock is not saved.

## Open

- Which doors become gauntlets of 4-6 creatures with potions (C26), and whether trainers heal in a fight at all.
- Creature swaps between trainers and her.
