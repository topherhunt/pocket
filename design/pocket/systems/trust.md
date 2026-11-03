# Trust

A people's trust in you: only witnessed acts count, and news takes time to arrive (bible §5, Trust). Creature Respect is a different system ([respect.md](respect.md)) that this one never touches. Brief: [../workstreams/trust-languages.md](../workstreams/trust-languages.md). The rules live in `src/pocket/trust.js`, held to this doc by `scripts/check-pocket-trust.mjs`.

Status: built (log, arrival, weights, treatment, leaders), not yet wired into play: the relay doesn't carry events and the nonhuman settlements aren't sited. News speed and witnesses always getting home are Topher's (2026-10-21); the rest is proposal.

## The event log

Every notable act is one **event**, and the log of them is the whole of reputation: a settlement's standing is computed from it, never stored. An event holds:

| Field | Meaning |
|---|---|
| `actor`, `seq` | Who did it, and their own count of events. Together they're the event's id, unique without any coordination between clients |
| `act`, `subject` | What was done (below) |
| `t` | When, in whole **world minutes** (`WorldClock.elapsed × 60`): the room's shared clock, so a skipped night moves news too |
| `x`, `z`, `place` | Where, in whole metres, and the settlement it happened in, if any |
| `witnesses` | Each NPC who saw it, by id and **home settlement**. Empty means it happened and counts nowhere |

**An unwitnessed act is still logged** (quests read it: blocks.md's "every resolution writes an event with its witnesses, or none") but no settlement ever hears it, so a sealing nobody saw costs nothing.

### Acts

Where an act happened (`place`) and what it was done with (`subject`) carry the rest, so "Fire in a Bonewarden hall" is a `show` with Fire in its subject at a hall, not an act of its own.

| Act | Subject | |
|---|---|---|
| `seal` | species | A wild creature tamed into your Pocket in sight |
| `show` | the elements of the creatures out, comma-joined (`Wind,Flora`; empty for none) | Seen arriving in a settlement, so `place` is required: one event per visit, witnessed by whoever sees you arrive |
| `light` | `torch` or the creature's species | Carrying light (the Rememberers' act of war) |
| `fight` | `noble` or `ruthless` | A fight won in sight |
| `apex` | species, or `rite` when the Bonewardens consented (quests/apex.md) | An apex tamed |
| `rescue`, `help` | who | Counts with every people, before you share a language |
| `gift` | item | |
| `theft`, `egg` | item, species | Taking what's owned; taking an egg |
| `betray` | the promise | A kept secret broken in sight |
| `say` | the dialogue choice | What you said, where it matters to someone not present (quests/opening.md: "come / don't") |
| `vouch` | the NPC who vouched | Someone speaks for you, in front of whoever witnesses it (below, Leaders) |

### Arrival

Each witness walks the news home, and from there it spreads along the **social ties** between settlements, at walking speed over each tie's straight-line length. A settlement hears it by the earliest route from any witness, and it counts once however many carry it. Witnesses always get home (Topher): nobody is stopped on the road.

`SPEED` is **5 m per world minute** for every people, flyers included (Topher). One world minute is a real second, so news crosses the 2-3 km island in under half a world day, and a night's sleep moves it about 2.4 km.

**Ties** (proposal):

- **Within a people:** every two settlements of one people.
- **Between peoples, by trade:** each Leafkin, Mirefolk and Bonewarden settlement is tied to its nearest human village. The Windsworn trade with no one (contempt for Sealers), and the Rememberers with no one (they're hidden). So a sealing a sentinel saw travels every aerie and never leaves the canyon, and anything a leafkin saw reaches the coast through its nearest village.

Each tie is rounded up to whole minutes, so the shortest walk along ties between any two settlements is exact, and it's computed once per world (`network`).

### Cost

Nothing ticks and nothing diffuses: news has no position between settlements. An event's arrival at a settlement is one sum (walk home + the precomputed walk along ties), and a settlement's standing is computed **on demand**, when something needs it (you near a settlement, a conversation opens), never per frame. Measured on a desktop at a deliberately oversized 40 settlements and 5,000 witnessed events: the tie network takes about 1 ms to build once, and one settlement's standing takes about 0.3 ms.

### Determinism

Every client holds the same log and computes every settlement's standing itself, so the log is a determinism contract, like the combat round (netplay.md):

- **Log order** is time, then actor, then seq. Never arrival order, which differs per client.
- **Merging is idempotent:** an event can arrive any number of times, from anyone, in any order. One id with two different payloads throws, since an actor never reuses a seq.
- **Whole numbers in, whole numbers out:** minutes and metres are integers, and distance uses `Math.sqrt`, which every engine rounds the same way (`Math.hypot` doesn't).
- **Wire and save form:** `[actor, seq, act, t, x, z, place, subject, npc, home, npc, home, ...]`, witnesses in id order. The relay doesn't carry it yet; it would follow the `trust` message's pattern (each client resends its own on welcome), and `server/src/main.js` is Topher's call.

## Standing

A settlement's standing is its people's start plus the weight of every event it has heard by now, in log order, held to **-100..100** at each step. Being seen with creatures out (`show`) counts once per settlement visited per world day, so walking in and out of an aerie earns nothing more.

| | Humans | Leafkin | Windsworn | Mirefolk | Bonewardens | Rememberers |
|---|---|---|---|---|---|---|
| Start | 0 | -5 | -10 | 0 | 0 | -30 |

The Rememberers start below zero (quests/spine.md); the Leafkin and Windsworn start wary of a Sealer.

### Weights

What each people makes of an act (proposal; the gate holds `WEIGHTS` in `src/pocket/trust.js` to this table). Done inside one of the hearer's own settlements, an act counts **double**: that's what makes sealing inside a glade grave, Fire in a hall a danger, and light among the Rememberers war.

| Act | Humans | Leafkin | Windsworn | Mirefolk | Bonewardens | Rememberers |
|---|---|---|---|---|---|---|
| `seal` | 0 | -8 | -15 | 0 | 0 | -5 |
| `show`, per creature out | 0 | 1 | 2 | 0 | 0 | 0 |
| `light` | 0 | 0 | 0 | 0 | 0 | -40 |
| `fight:noble` | 0 | 1 | 3 | -2 | 1 | 0 |
| `fight:ruthless` | 1 | -2 | -1 | 4 | 0 | 0 |
| `apex` | 10 | -8 | -15 | 10 | -60 | -5 |
| `apex:rite` | 10 | 0 | -15 | 10 | 20 | -5 |
| `rescue` | 15 | 15 | 15 | 15 | 15 | 15 |
| `help` | 5 | 5 | 5 | 5 | 5 | 5 |
| `gift` | 3 | 3 | 3 | 3 | 3 | 3 |
| `theft` | -10 | -10 | -10 | -10 | -10 | -10 |
| `egg` | 0 | -5 | -5 | 0 | -3 | 0 |
| `betray` | -25 | -25 | -25 | -25 | -25 | -25 |
| `say` | 0 | 0 | 0 | 0 | 0 | 0 |
| `vouch` | 5 | 5 | 5 | 5 | 5 | 5 |

- **Elements.** On top of `show`, each creature out of an element a people honours adds **+3**, and each of one it hates **-8** (bible §5's table, which the gate reads): Venom in a glade, Stone before an aerie, Frost in a paddock, Fire in a hall or among the Rememberers.
- **Liked gifts** count double: shiny things to the Leafkin, flowers to the Bonewardens.
- **`say`** weighs nothing here: a line that matters to someone carries its own weight, set by the quest that writes it.
- **Taking from a Mirefolk paddock** is `theft` with an egg as its subject; `egg` is taking one from a wild nest.

Worked: sealing a wild creature in a sentinel's sight costs **-15** at that aerie once the news is home, and at every other aerie as it reaches them. Walking a Venom creature and a Flora creature into a glade is (1 + 1 - 8 + 3) × 2 = **-6** there.

## Treatment

Standing decides how a settlement treats you, in five bands (proposal). NPCs show the band in their posture before any number shows (peoples/README.md).

| Band | Standing | Prices | Posture |
|---|---|---|---|
| Hostile | -100 to -50 | No trade | Anger |
| Cold | -49 to -11 | x1.3 | Anger |
| Wary | -10 to 9 | x1.1 | Neither |
| Warm | 10 to 39 | x1 | Welcome |
| Trusted | 40 to 100 | x0.85 | Welcome |

**Who'll talk.** Every NPC has a reserve, the band from which they'll talk to you:

| Reserve | Talks from | Who |
|---|---|---|
| `stranger` | Hostile | Stranded strangers: outsiders themselves |
| `trader` | Cold | Pedlars, traders, alchemists, breeders |
| `folk` | Wary | Villagers, foragers, ordinary people |
| `guarded` | Warm | Elders, gatekeepers, the people around a leader |
| `keeper` | Trusted | Whoever holds a people's true piece |

So a stranger walks into a Windsworn aerie at -10, just inside Wary: its people will talk, guardedly. The Rememberers start Cold, where nobody talks but the stranded, and it takes +20 of witnessed good to be spoken to.

**Caretakers.** A caretaker's trust in you for eggs (eggs.md, 0-100) is `50 + standing / 2`, from their settlement's standing: typical at 0, never cheating at 100.

### Leaders

A leader never talks by standing alone (shadow-game §8, Act B). Two ways in:

- **Sponsored:** one of the leader's sponsors vouches for you in front of them: a `vouch` event naming the sponsor, heard at the leader's home. What earns the vouch is the sponsor's quest. A decoy's vouch is the same act naming someone not on the leader's list: it buys nothing with the leader and its weight with everyone else.
- **Summoned**, the bad way in: the leader's settlement hears of you doing it harm inside it, any single event weighing **-12 or worse** there (Venom walked into a glade, sealing inside it, Fire in a hall, any light among the Rememberers). You're brought before the leader at your current standing, which is the worst opening there is.

The sideways route (solve the crisis unmet and the leader comes looking, quests/spine.md) is the quest's to trigger.

## Open questions

- **Straight lines or roads?** Ties are measured as the crow flies. Road distance would be truer between human villages, at the cost of reading the world plan.
