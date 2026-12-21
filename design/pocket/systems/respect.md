# Respect

A creature's regard for you, **0-100**, held separately by every creature, wild or tamed. It decides taming, obedience in battle and bonded evolution. A tamed creature never leaves you. A people's trust in you is a different system (bible §5) that this one never touches. Brief: [../workstreams/combat-taming.md](../workstreams/combat-taming.md); fight rules: [combat.md](combat.md). The numbers live in `src/pocket/respect.js`, held to this doc by `scripts/check-pocket-respect.mjs`.

Status: shape decided with Topher, 2026-10-20. Amounts are starting points for tuning.

## Where it starts

- **A wild creature** starts each encounter at **20**. Its Respect lasts for that encounter only: a creature that flees forgets you.
- **The starter**, a dead shipmate's creature, starts at **10** (bible §7, quests/opening.md). In the game a new save rolls it from the 24 gentle surface forms of the first tier (`STARTERS`, `src/v2/fight/party.js`) at level 3 (`STARTER_LEVEL`); `window.v2party.chose()` reports its Respect to the quest line as `creature-chose`, for the hermit scene to call.
- **A creature you released** (pocket.md) remembers you and starts at **10** when you meet it again.
- **A hatchling** comes to you at **50** ([eggs.md](eggs.md)).

## Wild creatures, in a fight

| Act | Change |
|---|---|
| A round fought **noble** | +5 to every foe |
| A round fought **ruthless** | -5 to every foe |
| **Hold** | +5 to every foe, on top of the stance |
| An **item given** to a foe (a potion, its liked food) | +10 to that foe |

Every gain is scaled by how far the foe stands from your best creature out. Above you it is multiplied by `1 - shrugChance(foe, creature)` (combat.md, Shrugging off): a foe far above you gives almost none, so Respect can't be farmed from something you can't really stand up to. Below you it is multiplied by `worth(creature) / worth(foe)`, at most twice over (`HEEDS_MOST`): a foe under you heeds you sooner, so a lone new starter can win one over before it drops. Losses are never scaled.

A noble one-on-one against an equal runs about fifteen rounds to a tame, with Holds taking a wild creature from 20 to about 85; `scripts/check-pocket-taming.mjs` prints the current table by level gap. Fighting ruthless all the way makes taming impossible, which is the choice TASKS asks for. Respect also keeps a wild creature in the fight: the more it trusts you, the less it flees (combat.md, Wild AI, Trust), so a worn-down creature fights on instead of running. It never holds back its blows out of trust.

## Taming

Your creature steps aside, and you walk up to a worn-down wild creature, kneel, and hold the Pocket out to it; it deliberates. This is the **Tame** action in a round (combat.md), possible only once its packmates are gone. Before the roll:

- **No free slot:** it refuses outright and the game says why. It doesn't attack.
- **Corrupted:** it can't be tamed until its seed is cleared (bible §6).

Otherwise it joins with chance

```
chance = 0.95 × clamp((R - 50) / 40) × clamp((50 - H) / 40)
```

where `R` is its Respect minus its species' **wildness**, `H` its health as a percent of its maximum, and `clamp` holds each factor to 0-1. **Both gates count:** below 50 Respect, or above half health, it never joins. From 90 Respect and under 10% health it's at its best, **95%**, and never certain: it always has its own will (Topher). 70 Respect at 30% health is about 24%.

**Wildness** is 0 for most species and up to 30 for the hard ones: the strider is 25 (bible §6), so it needs 75 Respect before it will consider you at all, and joins at best about 59% of the time. Apexes are 30, so a try joins at best about 48% of the time. An apex's quest makes it willing to face you ([quests/apex.md](../quests/apex.md)); this roll, in a noble team fight, is what wins it. The Greatcoil's quest is the exception: you raise one from an egg.

A failed roll: it hits you once on the tier table (combat.md, You as the target) and runs.

## Your creatures

**Raises:**

| Act | Change |
|---|---|
| A fight won with it on the field, noble | +3 (fierce temperaments: +1) |
| A fight won with it on the field, ruthless | +1 (fierce temperaments: +3) |
| Healing it when it's hurt, by item | +2 |
| Feeding it a food it likes | +1, every time (`00-requirements.md`, 2026-11-03) |
| Talking to it (TASKS) | +1, once an in-game hour (`00-requirements.md`, 2026-11-03) |
| Walking it out beside you | +1 per in-game hour, up to +4 a day |
| Using its world move | +1, once an in-game day |
| **A fight with one long unpicked** (below) | +2 to every tamed creature |

**Lowers:**

| Act | Change |
|---|---|
| It's spent in a fight | -5 |
| Sent out below a quarter health | -3 |
| Made to fight its own family | -5 |
| **Sealed in the Fold** | -1 per in-game day (24 real minutes), never below 25 |

**Rotation.** Respect drops slowly while a creature is sealed in the Fold, so the ones you never take along drift down. A creature is **with you in a fight** when it's among the six your Pocket is tuned to as a fight starts, whether or not it's sent out. When a fight starts with a creature that hasn't been with you in one for **three in-game days**, every tamed creature's Respect rises by 2, once for each such creature. Tuning a creature into your six needs a town's enchanter, and fights happen outside towns, so the bonus can't be farmed: each one costs a retune and a trip out. The drop stops at 25, so neglect alone never takes a creature below 25; only what you do can take it to 0, and even at 0 it stays.

## What it gates

- **Obedience in battle.** Your order is obeyed with chance `0.6 + 0.4 × R / 50`, certain from 50 up: 68% at the starter's 10, and **60% at 0**. The floor is permanent: low Respect makes a creature sometimes disobey, never always, because it never leaves (abandonment is a wishlist idea, [../maybe-ideas.md](../maybe-ideas.md)). A disobeying creature makes its own pick with the wild scorer (combat.md, How wild creatures choose), so its choice is usually sensible but not yours. Below 10, half of its disobediences are a Hold instead, so the starter at 10 never wastes a turn: its own pick is the scorer's.
- **Outside battle.** How close it follows you, whether it comes all the way when called, and how readily it does a world move you ask for all rise with Respect. Below 30 it may refuse a world move with a side effect.
- **Bonded evolution.** Needs Respect of **90** or more; the evolution doc sets which families evolve this way.
- **Your six, together.** Some quests read the average Respect over the six your Pocket is tuned to (quests/apex.md, the Bonewardens' apex).

Respect for every creature in a fight is shown on your wrist beside its health, and for your own creatures any time you look.

## Open questions

- **Temperaments.** Fierce, cautious and cunning (combat.md) are the working set; the creatures workstream assigns one per species, and its roster may want more.
- **Whether liked foods are learned** (by talking to it, by NPC hints) or listed.
