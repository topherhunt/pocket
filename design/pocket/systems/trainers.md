# Trainers in the wild

People who live out in the rooms with a small party of tamed creatures. Wild creatures wear you down; trainers are the tricky spots (00-requirements, Wild trainers). Code: `src/game/play/trainers.js` (roster, events, three-free), `src/game/play/sites.js` (where they stand), gate `scripts/check-game-trainers.mjs`.

## Roster

`trainerRoster(world)` is a pure function of the baked world, so every client builds the same roster. Every room outside the corrupted ones holds 2-3 trainers at quiet glades (`sites.js quietNodes`): 30 m clear of doors and exits, 15 m past a town's safe disc, 40 m apart.

- **Level:** the room's top level plus 1-2, so a trainer is always a little tougher than the wild right around them. A pro is 12 higher again.
- **Party:** 1 creature under L10, 2 under L25, else 3; a pro keeps 4. Forms come from the room's biome at the highest tier whose wild band has begun, never an apex. One leads at full level and each of the rest is a level lower.
- **Name and body:** a first name "of the <biome>" and a town human in a biome outfit (`people.js`). Their lead creature stands 2 m away until they are beaten.

## Roles

Rolled per trainer, 0.45 / 0.25 / 0.18 / 0.12. Rooms topping out under L8 turn challengers into chatters, and rooms under L20 turn pros into chatters.

| Role | What they do |
|---|---|
| challenger | Calls you out on sight within 12 m: Accept or Refuse, no leaving. Refusing, walking 18 m off, or fleeing the fight is the public `flee` act ([trust.md](trust.md)). Calls again after 30 game minutes until beaten |
| chatter | Talks; you can feel them out and challenge them, or not, for free |
| wanderer | Decor who loves the life. Will not fight. May ask you for a tip or tell you a recipe |
| pro | Never calls you out: that would be cruel. Names their lead and how many they keep, and fights if you ask |

Side-quest trainers are the quest system's speakers (`quests/`), not this roster.

## Asking you

Chatters and wanderers each ask once, on your first talk: how do I beat this creature of the room? You pick from three elements, one of them strong against it (`matchup` above 1), or No idea. The reply is the same words whatever you said, and the result is never shown: the right answer is `advice:good`, a wrong one `advice:bad`, No idea nothing. Advice is public, since a trainer who took your word tells the others ([trust.md](trust.md) Weights).

## Recipes

A third of chatters and wanderers know a `taught` recipe ([brewing.md](brewing.md)) and tell it when asked, once, for nothing. It joins `trade.known` as a lesson would.

## Fighting

`encounter(t)` starts a normal fight with `trainer` set on the encounter: one creature out and the rest in reserve, each sent out as the last falls ([combat.md](combat.md)). Their creatures cannot be tamed. Trainer fights stay local to her client (`enc.local`).

A win marks the trainer beaten for the save and pays once: XP over the whole party, reserves included, coin at `rewardMul = 1 + 1.5 * danger` where danger is level / 60, and spoils from the `chest-<lead tier>` table rolled by trainer and day. A loss costs what any loss costs (half her coin, back at her last bed; C27) and the trainer may call again.

## Save

`Trainers.save()` is `{ beaten, asked, told, fights }`, lists of roster numbers plus the fight counter that seeds each rematch. The rearm clock is not saved.

## Open

- Trainers stand still; walking between glades is unbuilt.
- Which doors become gauntlets of 4-6 creatures with potions (C26), and whether trainers heal in a fight at all.
- Whether challengers should sit on the main road: they stand at glades, so a beeline may miss them.
- Creature swaps between trainers and her.
