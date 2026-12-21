# Eggs

Where eggs come from, what taking one costs, and who you trust to hatch it. Builds on bible §6 (Eggs); brief: [../workstreams/combat-taming.md](../workstreams/combat-taming.md). The rules live in `src/pocket/eggs.js`, held to this doc by `scripts/check-pocket-eggs.mjs`.

Status: shape decided with Topher, 2026-10-20; nest finding, 2026-10-21. Amounts are starting points for tuning.

## Finding one

Most eggs are stumbled on in the wilderness; a few are given. Eggs are a side feature: worth getting roughly right, not exactly.

**Nests are tucked in** with care: in nooks between boulders, under roots, screened by trees, never out in the open. Many are small, and a mushroom-sized egg is hard to see past 5-10 m in VR, so you find nests by poking into likely corners, not by scanning the ground. They are common enough that most days out turn one up. About three quarters hold an egg; the rest are empty.

**Lower tiers nest more.** A hatchling-family nest is the easiest find; the higher the tier, the rarer the nest and the likelier a parent sits on it. The sim's placeholders: 0.7 nests a day, guarded 30% for a hatchling family and 15 points more per tier, to 90% for an apex (`DAY.nest`, `DAY.egg`, `DAY.guarded`, `DAY.guardedPerTier` in `src/pocket/sim/journey.js`). The wildlife stream places them ([../wildlife/spawn.md](../wildlife/spawn.md)).


- **A guarded nest.** A parent sits on it. It fights you as a wild creature of its family (packs, [combat.md](combat.md)), and once it's spent, fled or tamed you can take the egg. Taming the parent settles that parent, but the rest of its family still reacts.
- **An unguarded nest.** The parents are away. You take the egg, and the family's reaction rolls: they may hunt you down, or may not.
- **Given or traded.** Mirefolk trade eggs, a quest may reward one, and a wreck rarely holds one (bible §2).

However you came by it, its family reacts as if you stole it: they can't know you didn't. The reaction (Hunt, Shadow, Rage, Siege, Grief, Indifference) is the roster's Egg column, with some randomness per egg (bible §6). It lasts while you carry the egg, and Hunt and Siege follow it to the caretaker's village.

## How an egg looks

No two eggs look alike. One shape made in code (480 triangles) wears a 64 px skin drawn from the egg's seed (`src/pocket/egg-look.js`; all of them at `models.html#egg`). The marks take the colour of the family's kind of animal, so a player who has seen a few learns to read it; the size is the tier of the family's first form.

| Marks | Kind |
|---|---|
| rust | canids and cats |
| moss | hoofed beasts and other grazers |
| sky | birds and other fliers |
| black | serpents and lizards |
| amber | insects and other many-legged things |
| teal | swimmers: fish, frogs, eels |
| violet | fungi and plant-bodied creatures |
| slate | stone, ice and mineral-bodied creatures |

Length by tier: hatchling 8 cm, common 12, seasoned 18, formidable 25, apex 35 (carried in both arms). The pattern (spots, speckles, rings, bands, a swirl, scales, marbling or a dipped end), the shade of its marks and the pale tint of its shell vary per egg on its seed, never by family, so the marks' colour and the size are the only tells. The creatures stream assigns each family its kind.

## Carrying it

An egg can't be sealed ([pocket.md](pocket.md)). You carry it by hand or in your pack, where anyone who sees you sees it. **It never hatches with you**: an egg hatches only after sitting with a keeper long enough.

## Leaving it with a caretaker

You learn caretaking exists from people in town: some mention that a found egg can be taken care of, and warn you to watch who you leave it with. Nothing else teaches it, so towns need these hints (the quests and peoples streams' ambient lines).

**The caretaker is a question of trust**, not of how they raise it. When you come back, one of four things has happened:

| Outcome | What you find |
|---|---|
| **Hatched** | Your hatchling, waiting |
| **Swapped** | A hatchling from a less valuable egg, handed over as if it were yours, with a story |
| **Kept** | No egg and no hatchling, only a story; or they've gone and taken it with them |
| **Failed** | It never hatched: they didn't know what it needed. They say so, and show you the shell |

A swap puts in an egg whose family's first form is no higher a tier than yours, from the same biome where one exists, so it's plausible. A creature parent can't swap an egg; only a caretaker has your things in reach.

**A keeper never admits to a swap or to keeping an egg, but it must feel like a scam and never like a bug** (Topher, 2026-12-21):

- **Before:** neighbours insinuate about a keeper who is likely to cheat you, and only about one who really is. They say what they've noticed, never that it's theft.
- **On your return:** an honest keeper hands the hatchling over in a line. A crooked one explains too much, unasked, and the story has holes in it.
- **Pressed:** they patch one hole with another, then take offence. Nothing you say proves it, and you go away grumbling.
- **After:** the neighbours aren't surprised. The clues are the ones you brought: the shell you remember, what the egg needed, what the parents were (bible §6).

Lines: [talk-material.md](talk-material.md) "The egg keeper's story".

### Who to trust

Each kind of caretaker has its own tendencies, and each individual varies around them (from 0.5x to 1.5x the risk, fixed per caretaker). Their **trust in you** (bible §5, trust-languages' event log) scales the two dishonest outcomes: swap and keep chances are multiplied by `(100 - trust) / 50`, so a caretaker at 50 trust is typical, one at 100 never cheats you, and one at 0 is twice as likely to. Failing is skill, not honesty, and trust doesn't change it.

| Keeper | Fee | Swap | Keep | Fail | Reads the egg |
|---|---|---|---|---|---|
| villager | 0 | 0.05 | 0.25 | 0.15 | no |
| alchemist | 15-30 | 0.05 | 0.05 | 0.02 | yes |
| breeder | 20-40 | 0.30 | 0.05 | 0 | yes |
| leafkin | 0 | 0.25 | 0.10 | 0.05 | yes |

- **A villager** does it for nothing, doesn't know eggs, gets attached and may not give it back.
- **An alchemist** identifies the egg and keeps it well, for coin.
- **A Mirefolk breeder** is the expert, and the likeliest to skim.
- **Leafkin** keep it beautifully, or swap in a changeling as a joke that isn't one.

A keeper who reads the egg tells you what it is and what it needs. The peoples stream adds the Windsworn, Bonewardens and Rememberers when it sets their tendencies.

## Hatching

An egg hatches after it has sat with its keeper long enough, by the tier of its family's first form: hatchling 1 in-game day, common 2, seasoned 3, formidable 4, apex 7. The outcome is fixed when you leave the egg (seeded by the caretaker and the egg) and found when you come back. Queued, not decided: human towns' message boxes ([../maybe-ideas.md](../maybe-ideas.md)) would let a human keeper write to you about the egg and say when it hatches.

- **It hatches as its family's first form**, at the foot of that tier's band ([evolution.md](evolution.md)): a hatchling at level 1.
- **It comes to you at 50 Respect** ([respect.md](respect.md)), the highest start in the game: raised away from the wild, it obeys you from its first fight, and bonded evolution at 90 is still earned.
- **Collecting it needs a free slot.** A hatchling chooses to go into your Pocket when it's handed over; with no slot free, the keeper holds it until you come back with one.

## In the game

Nest eggs are forage spots ([../wildlife/nests.md](../wildlife/nests.md)); a pick puts a `{ form, seed }` egg in the shop host's book (`src/pocket/egg-book.js`), listed in the Items view and saved with the shop doc. Only the alchemist keeps eggs so far: the Services tab offers to leave each carried egg for the caretaker's fee (named, with the day it is due, since the alchemist reads it), and later offers to ask after it. Hatched and swapped eggs become a level-1 hatchling at 50 Respect through `party.add` when the Pocket has a slot; kept and failed eggs are settled with a line. Villager, breeder and leafkin keepers, the Shadow, Grief and Indifference reactions, and a distinct "fled" parent are not built.
