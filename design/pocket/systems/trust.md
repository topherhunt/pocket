# Trust

A people's trust in you: only witnessed acts count, and news takes time to arrive (bible §5, Trust). Creature Respect is a different system ([respect.md](respect.md)) that this one never touches. Brief: [../workstreams/trust-languages.md](../workstreams/trust-languages.md). The rules live in `src/pocket/trust.js`, held to this doc by `scripts/check-pocket-trust.mjs`.

Status: the event log and the arrival rule are built; the weights and standing's effects are next. News speed and witnesses always getting home are Topher's (2026-10-21); the rest is proposal.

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

The vocabulary weights will be written against (deliverable 3). Where an act happened (`place`) and what it was done with (`subject`) carry the rest, so "Fire in a Bonewarden hall" is a `show` with Fire in its subject at a hall, not an act of its own.

| Act | Subject | |
|---|---|---|
| `seal` | species | A creature put in your Pocket in sight, tamed or recalled |
| `show` | the elements out, comma-joined | Seen with creatures walking beside you; logged once per witness per visit |
| `light` | `torch` or the creature's species | Carrying light (the Rememberers' act of war) |
| `fight` | `noble` or `ruthless` | A fight won in sight |
| `apex` | species | An apex tamed (the Bonewardens' sacrilege) |
| `rescue`, `help` | who | Counts with every people, before you share a language |
| `gift` | item | |
| `theft`, `egg` | item, species | Taking what's owned; taking an egg |
| `betray` | the promise | A kept secret broken in sight |
| `say` | the dialogue choice | What you said, where it matters to someone not present (quests/opening.md: "come / don't") |

### Arrival

Each witness walks the news home, and from there it spreads along the **social ties** between settlements, at walking speed over each tie's straight-line length. A settlement hears it by the earliest route from any witness, and it counts once however many carry it. Witnesses always get home (Topher): nobody is stopped on the road.

`SPEED` is **5 m per world minute** for every people, flyers included (Topher). One world minute is a real second, so news crosses the 7-8 km island in about a world day, and a night's sleep moves it about 2.4 km.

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

### Standing

`standing(settlement, now) = start + Σ weigh(event, settlement)` over the events it has heard by `now`. `start` is per people (the Rememberers' starts below zero, quests/spine.md) and `weigh` is deliverable 3's table; until then the gate passes its own.

## Open questions

- **Straight lines or roads?** Ties are measured as the crow flies. Road distance would be truer between human villages, at the cost of reading the world plan.
