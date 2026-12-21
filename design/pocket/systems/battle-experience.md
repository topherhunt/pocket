# The battle experience

What a battle looks, sounds and feels like, from the moment a creature sees you to the moment it runs off. Battles are the most important part of the game, and the first build of them was neither fun nor exciting, so this is thought through from scratch. The rules underneath (rounds, damage, statuses, taming) stay in [combat.md](combat.md); this doc owns the experience on top of them.

Status: settled with Topher, 2026-12-21, apart from "Claude's choices" at the end, which stand until play overturns them. The simulator plays one fight start to finish (`battle.html`); the running game still has the old battles.

## The goal

- **Fun and exciting, every time.** A run is 1,500 to 2,000 fights, about a minute each, so the hundredth has to feel as good as the first. Pace is judged by playing it, not on paper.
- **Seen, not read.** The first build got everything wrong: Topher didn't realise a battle had begun; the enemy just sat there; no creature of theirs came out and there was no chance to pick one; fleeing did nothing; there were no visible animations or sounds; neither side's health, stamina or status could be made out, nor what a choice had done. It was "a text RPG inside of a VR 3D world". So every one of those facts has to be visible in the scene, with text only as the label on it.
- **Proved in a simulator before it goes into the game**: polished on desktop until it feels good, and built from the start so that it feels as good on the Quest, which is the target.

## The simulator

- A tiny slice of the landscape, a copy of a baked piece, that you walk around in.
- A creature hops around in it, one level below yours. Get close enough and it sees you, comes towards you, and the battle begins.
- It starts with a few creatures of very different sizes and elements, one against one, then group fights.
- **Its controls** choose both creatures and their levels, play any move from either side, slow time, start a battle at once, and force or forbid the chase, so that one moment can be polished without fighting up to it.
- **Its sight starts at 18 m**, not the game's 31 to 53, so that there is time to watch the creature before it comes. A slider changes it.
- **Built so far** (`src/battle/`, checked by `scripts/check-battle-ground.mjs` and `scripts/check-battle-browser.mjs`): the whole fight, one against one. Every element and move type has its own effect and sounds ([battle-effects.md](battle-effects.md)), shown one by one in `battle-effects.html`. The sounds that aren't a creature's own call are synthesized stand-ins. `director.js` runs the scene and acts out what `combat.js` decides. The land is `public/battle/slice/`, cut by `scripts/battle-slice.mjs`. The headset's sticks and trigger are written and untried. A switch makes the ring hold you in, as a forced fight does.

## Being seen

- **No sight through walls.** Wild creatures and trainers see you only if you are within *pathable* sight distance: if reaching you round the obstacles would take further than their sight distance, they don't see you.
- **A creature moves as you do, less the ladders.** It can go down a steep slope but not up one. It can cross a bridge, so it can see you across one. It can't use a ladder. So a creature on a ledge above you sees you, and one below a ledge you stand on doesn't.
- **Water creatures** see you when a path over land from them to you is within their sight distance. Then they bounce comically out of the water and boing over to you. In battle, fish and the like float about 1 m off the ground, swimming as if in water.

## Entering

- A **warping sound** as battle mode begins, and a **temporary overlay** that flashes up to say you have entered a battle.

## The ring

- **About 10 m across** when both creatures are smaller than you, growing to about 20 m as one or both get larger.
- **A neon-blue glowing band on the ground, 10 cm thick**, following the terrain's contours.
- **Diamond-shaped sparks** of the same blue, in random sizes, float gently up out of it and shrink to nothing at about 1 m, like flame sparks in slow motion.

### Walking out is fleeing

- **There is no Flee button.** You literally walk out of the ring. A red overlay and white warning text count down: "Fleeing in 5... 4... 3... 2... 1". Come back inside before it ends and the battle goes on.
- **Then the creature may chase**: 50% on average, from 25% for the cautious to 75% for the fierce. If it doesn't, you are away.
- **Where you may not flee, the ring yanks you back.** This holds while your creature is rooted, and in a fight a trainer has forced on you. It isn't quite a wall: it gives a little, then blazes and has you back inside in a third of a second, with the reason in words and no countdown.
- **A creature that chases always catches you**, and the battle resumes with it at an **advantage**: it acts first, and its next two attacks always hit, for 1.5x damage. Topher took this definition "for now".

## The panel

- **In front of you, not on your wrist.** It looks like the panel you get when facing an NPC, set a little to the left, while your creature stands a little to the right. It never hides your creature or the opponent.
- **It keeps its place and turns to face you.** Walk about the ring and you can still read it and press its buttons from wherever you stand.
- **Under the buttons, past a gap, is a log of the last four actions**: "Brookrunner used Surge! Greypup lost 13 health." The newest is on top and each older one is dimmer. While the creatures act, the buttons go and the log stays, filling in as each blow lands.

### Choosing your creature

1. The battle starts and the Pocket is in your hand without your reaching for it.
2. The panel says **"Choose Your Creature!"** over a tile for each of the six creatures your Pocket is tuned to, with a coloured icon for each of its elements and its health and stamina bars. Nothing is highlighted.
3. One press of the trigger sends that creature out, whoever was walking beside you, with nothing to confirm. The Pocket glows and flashes with a humming, magical sound, and the creature springs out of it, growing to its natural size.
4. It stands in front of you or beside you, depending on its size.

### Your options in a turn

- **Your creature's moves**, each with a coloured icon for its element and an icon for its type (Strike, Afflict, Hinder or Ward: [../architecture/old-ones.md](../architecture/old-ones.md) "The seal"), so you know roughly what it will do. A move is marked strong or weak against the opponent only once you have **defeated** that kind of creature before.
- **Defend**, which halves the blows your creature takes that round, restores stamina and earns Respect.
- **Use Item**, which turns the panel into a small inventory to pick from.
- Smaller buttons for **Swap**, **Tame** and the **noble or ruthless** toggle.

## A turn

1. **The opponent picks blind too**, before it can see what you chose.
2. **The creatures act one at a time**, in the order their attributes give.
3. **Each move is animated**: the creature's attack animation, plus a world effect that suits the element. A water move sends a surge of tidewater flowing out to splash into the enemy and vanish.
4. **The enemy flinches** when hit, and its health bar and status icons update. Then it makes its move, if it hasn't already.

There is an effect for each element and move type, 34 pairs in all, and `battle-effects.html` demonstrates every one. How they are made, what they may cost and what each one is: [battle-effects.md](battle-effects.md). **The wave is the standard the rest must meet** ("unbelievably cool"), and an attack and a hindrance of the same element look different.

**A wild creature fights tooth and claw to stay wild.** It never holds back because you are treating it well (combat.md, Wild AI, Trust). A creature plays its standard attack animation under every effect for now; a separate agent is improving the creatures' own animations.

## Sound

- **An attack makes up to three sounds**: the attacker's call, the attack itself (the water surging), and the defender's grunt or whimper as it is hit. Each of the two creatures calls out only half the time (`CRIES`, `src/battle/sound.js`), so it is less predictable. Entering, noticing you, breaking free, fainting and slinking off always have their call.
- **No sound in the world plays the same way twice running**: its rate strays by up to 15% each time, a creature's voice by 10%, and never lands close to where it was last time.
- **The moves' own sounds need replacing**: many feel artificial, ill-fitting or repetitive (wish list).
- **Attack sounds can be shared widely. Creature voices mostly can't**: each has to fit and reflect that creature's size, kind and personality. To start, every creature has an attack call of its own, and hurt sounds and whimpers are shared within an evolution line, pitched by size. Topher reviews the calls in `creature-calls.html`.
- **The asset browser lists them.** On a creature's page in `models.html`, the right sidebar lists every sound that creature can make, labelled where it is shared. Hovering over the label opens a tooltip naming the other creatures that share it.
- **Battle music**: Topher will supply a few themes. Not urgent.

## Defeat

- The beaten creature plays its death animation (its faint, which Topher is having made far more dramatic), lies still for 2 to 3 seconds, then gets up and runs off with a whimper.

## What exists to build on

| Piece | State |
|---|---|
| Rules | Complete and tested, apart from drawing: secret simultaneous picks, speed order, 109 moves, statuses, taming, the wild creature's choices (`src/pocket/combat.js`) |
| Creatures | 149 forms, each with one attack (1.1 to 1.35 s), one flinch (0.75 to 0.95 s) and a faint that is only its falling-asleep clip. No separate animation for a move that isn't an attack |
| Creature sounds | One call for each creature and 34 shared body sounds, in `public/sounds/creatures/`. No creature has its own hurt or whimper sound |
| Sight in the game | A straight line and a half circle ahead, up to 53 m, with no regard for walls (`src/pocket/encounter.js`) |
| Terrain | v17's baked packs already record what is walked, dropped, slid down, bridged and laddered, which is what pathable sight needs |

## Claude's choices

### Pace

A creature's action runs about 3 s: call and wind-up, blow, flinch, bars. One against one is then about 10 s a round, with 4 s to pick, and about 50 s over 3 to 4 rounds, entry and defeat included. Three against three would run about 2 minutes and six against six 3 or more, so in group fights the actions overlap, each starting as the last one lands. The entry, from warp to creature on the ground, takes no more than about 6 s, and the trigger hurries any of it along.

### Distances

A hatchling is about 0.5 m long, a formidable up to 3.2 m and an apex up to 4.2 m, and at level 50 every body is about half as big again. Small creatures face off about 3 m apart, so you can see them, and larger ones further.

The ring drapes over the ground and breaks where it meets a wall or a drop. If the spot is too cramped, the fight shifts to the nearest clear ground.

### Sight as one flood

It spreads outward from you over the walk grid, backwards along the way a creature would come, out to the longest sight distance. Every creature then reads its own path distance from that one result, so a hundred creatures cost no more than one. Creatures in flight keep the straight line.

### Comfort and cost on the Quest

- **No true screen warp.** Bending the picture means drawing the scene to a texture first, which the Quest 2 can't spare. A brief shell of light rushing past you, with the sound, gives the same jolt.
- **Text floats in the world** about 2 m ahead and drifts after your gaze, since text fixed to the head is uncomfortable. The red of the countdown closes in from the edges of view, and nothing strobes.
- **The ring is one draw call and its sparks another.** An effect gets three at most, built from solid or cut-out shapes and not from large see-through sheets, which cost the most.

### Order of work

1. **A whole rough fight** in the simulator, from being seen to the creature running off, with one water effect and stand-in sounds. Topher plays it: is it fun?
2. **Tuning** pace, distances and the panel until it is.
3. **The effects**: all 34 to the wave's standard, and the preview page, for Topher to judge.
4. **The voices**: a full set for the simulator's few creatures first, then the roster. Paid, so priced and approved before each run.
5. **The headset**, tried early in step 2 and measured again after step 3.
6. **Into the game.**
