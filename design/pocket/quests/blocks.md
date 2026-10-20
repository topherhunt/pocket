# Quest building blocks

**(proposal)** The vocabulary side quests are composed from. Every block builds on bible §4-§7; shadow-game §8's nine archetypes are the ancestors, and where a block is one of them it says so instead of restating it.

**The test (TASKS, quest principle):** a player who knows every block still can't predict how a quest goes. The hook tells you nothing about the throughline, biome, danger, reward or outcome; each segment's next segment is genuinely unknown until you find out.

## How a quest is put together

A quest is a short chain of **segments**. Each segment is one **situation** you can see, one or more **verbs** that act on it, and a hidden **truth** that decides what the next segment is.

```
Quest      { hook, segments[], stakes }
Segment    { situation, truth (rolled), evidence[], verbs[], exits[] }
Evidence   { holder (NPC, place, object, creature), claim, true | chaff | stale | lie }
Exit       { condition (a verb's outcome, or the world moving first), next segment | ending }
```

- **Truths are rolled at the hook's birth**, from SEED plus world state (who lives nearby, which creatures nest where, which seeds are uncleared, what the player has already done). Every client rolls the same truths, so netplay players share one quest.
- **Evidence is how you learn the truth**, and it lies the way §4's testimony does: most of it is chaff, some is stale (true when it was said, news travels at walking speed), some is a lie with a motive. Evidence lives in the world as NPC facts, physical clues and creature behaviour, never in a journal entry.
- **Exits fan out.** Each truth leads somewhere else: a person missing in the forest can turn into a Mirefolk paddock, a cave, a wreck or a seed. A segment can also end because **the world got there first**: someone else found them, the news arrived, the egg hatched, the corruption spread.
- **Every outcome is an event in the trust log** (bible §5): who saw what you did decides what the quest cost or earned you, and with whom. A quest done unseen is a quest only you know you did.

## Hooks: how a quest reaches you

A hook is a situation the world is in, not an offer. Nobody says "help me and I'll reward you" (shadow-game §8, The Discord).

| Hook | What you notice | Example truths behind it |
|---|---|---|
| **Someone is gone** | A searcher, an empty house, a parent at the shore | Lost, taken, ran away on purpose, hiding from someone, dead, never existed, happily somewhere and unwilling to come back (shadow-game §8 The Search) |
| **Someone wants a thing** | A stated need (shadow-game §8 The Need) | It's for what they say; it's for something they won't say; it's to hurt someone; they already have it and want a second |
| **A thing with no story** | An object that raises a question: a sealed Pocket from a wreck, an egg, a key with no door (shadow-game §8), a Builder relic, a letter in a language you can't read | Its owner is alive and looking; its owner is dead and others want it; it's bait; it's sacred to a people who'll see you with it |
| **Something is wrong with a creature** | Parents keening at a nest, a herd where it shouldn't be, a creature acting rabid, a beast on a road | Its egg was taken; it's fleeing a seed's spread; it's being driven by a tamer; it's sick; it's guarding something new |
| **You're suspected** | Cold welcome, prices up, a village that's heard something | Someone saw you do it; someone saw someone like you; a lie walked here ahead of you; it's true and you've forgotten what you did there |
| **Two sides are at odds** | Two people who won't share a room, a people blocking a road | A real grievance; a misunderstanding a fact would fix; one side is being played by a third (shadow-game §8 The Rift, The Conspiracy) |
| **News is coming** | Someone tells you a thing that happened far away | It's true and heading somewhere it'll do harm; it's false and will do the same; it's about you |

## Verbs: what you do

Each verb is tagged with the systems it touches: **trust** (event log, witnesses, arrival rule), **lang** (languages, phrasebooks), **npc** (peoples, NPC types and facts), **combat**, **taming** (Respect, slots, sealing), **eggs**, **place** (terrain, architecture, wrecks, ruins), **items** (valuables, §42), **corrupt** (corruption seeds and Guardians), **time** (day, night, weather, incubation, news speed).

| Verb | What it is | Ways it resolves (at most one is a fight) | Systems |
|---|---|---|---|
| **Ask around** | Sort contradictory testimony into a location, a culprit or a cause. Asking widely beats asking deeply | You assemble the truth; you assemble a plausible wrong one and act on it; someone tells you outright because you earned it | npc, lang, trust |
| **Find** | Reach a place or a thing you've only had described: by landmarks, by a sound (shadow-game §8 The Listening Path; the resonator stones in TASKS), by following a creature or a person home | Found; found the wrong one; found it already taken | place, items, time |
| **Rescue** | Someone or something is in danger now. Counts with every people, and works before you share a language (bible §5) | Fight off the threat; distract or lure it; get them out unseen; they don't want rescuing | combat, trust, place |
| **Escort** | Bring someone (or a creature, or an egg) through danger. **They witness everything you do on the way**, and they talk | Arrive; they leave you over something you did; they're not who they said; they get you somewhere you didn't mean to go | trust, combat, npc |
| **Take or return an egg** | An egg moves between nest, you, caretaker and claimant. Parents react by family roll (bible §6) | Return it unseen; return it seen; keep it; leave it with a caretaker who swaps it, keeps it or raises it well | eggs, trust, taming, time |
| **Carry word** | Get a fact somewhere: a letter, a warning, a confession, a lie. Racing news that's already walking | Arrive first; arrive second and find it believed; withhold it; change it on the way | trust, lang, time |
| **Stop word** | Keep a witness, a letter or a rumour from reaching home before it does harm (trust-languages open question) | Persuade; bribe; outrun them with the truth; let it arrive and face it | trust, npc, time |
| **Broker** | Stand between two people or two peoples and carry what each won't say to the other (shadow-game §8 The Rift). Needs both languages | Mend it; make it worse; let one side use you; find a third party behind it | trust, lang, npc |
| **Win a sponsor** | Find who the leader actually trusts and get them to vouch for you, past the **decoy**: loud, generous, well liked, and outside the leader's confidence (bible §5; shadow-game §8 Act B) | The real sponsor vouches; the decoy vouches and it buys nothing with the leader but plenty elsewhere; you come in the bad way, by being caught | trust, npc |
| **Face a beast** | A creature menacing something. Never only a health bar (shadow-game §8 The Beast) | Fight; **tame it, if you've a free slot**; feed it; lure it onto someone else's problem; use it; route around | combat, taming, place |
| **Show yourself** | Be seen doing the thing a people judges: creatures out in a Windsworn aerie, Venom away from a glade, no Fire in a Bonewarden hall, no light among the Rememberers | Read as respect; read as insult; unseen and so worth nothing | trust, taming, npc |
| **Keep a secret** | You're told something on a promise. Later you find the thing, or get the chance to use it | Keep it; break it unseen; break it seen, and become a pariah when word gets home (TASKS: the dragon-egg betrayal) | trust, npc, items |
| **Hand off** | Leave something with someone and trust them: an egg, a creature, a person, a relic. Payment against judged trust (bible §6 caretakers) | Kept well; kept and loved too much to return; swapped, unannounced | eggs, trust, npc, time |
| **Delve** | Go somewhere under a rule you have to learn there: the dark without fire, a shaft that needs rope, a seep zone that turns creatures | Through; turned back; through by breaking the rule, and someone saw | place, corrupt, combat, items |
| **Clear a seed** | Fight to a seed, beat its Guardian, carry the seed to the Vault (bible §7) | Cleared; the Guardian was someone's lost creature; the seed is carried and something wants it | corrupt, combat, place |
| **Salvage** | Pick over a wreck, a ruin, a camp. Restocks slowly (bible §2) | Supplies; something precious that starts another quest; something someone else already claims | place, items |

## Turns: what keeps a quest unpredictable

Any segment can carry one or more of these. They're rolled with the truth, so a turn is never a scripted surprise, just one more way the world is.

| Turn | Effect |
|---|---|
| **Someone else is on it** | A rival tamer, a searcher doing it badly, a people with its own reasons. Outside towns travelers fight travelers and loot the loser (bible decided list), so a rival can become a fight |
| **The asker is wrong** | About what happened, who did it, or what they want. Not lying, just wrong |
| **The asker is lying** | With a motive the evidence can uncover |
| **The object is alive** | The thing you're returning has opinions: a child who won't come, an egg whose parents follow, a creature that won't stay sealed calm |
| **A clock is running** | Incubation, news on the road, a seed's spread, nightfall, a storm |
| **It crosses a people** | The answer lives in another people's territory, so it needs their language, their trust, or getting in unseen |
| **It was you** | Something you did earlier, maybe in another quest, is the cause |
| **The reward isn't what was promised** | Better, worse, or something you'll only understand later |
| **The world resolves it first** | You arrive and it's over, well or badly. What you learned on the way still counts |

## Modifiers

As in shadow-game §8 Modifiers, with Pocket's gates: **time-gated** (night, weather, season), **language-gated** (tier needed: Basic, Advanced, Fluent), **slot-gated** (needs a free Pocket slot, or six tuned out on the road), **element-gated** (needs a creature with a world move: burn vines, freeze water, light the dark, sniff out eggs, bible §6 principle 8), **co-op-gated** (needs two players, with a single-player alternate).

## Composition rules

These are checks a generator (or an author) runs on every quest.

```
assert  every hook has >= 4 truths, spanning >= 3 different first verbs and >= 2 biomes
assert  every verb in a quest has >= 3 resolutions, at most one of them a fight
assert  the truth is reachable from evidence alone, and >= 1 piece of evidence points the wrong way
assert  >= 1 exit per quest is "the world moves first"
assert  every resolution writes an event with its witnesses (or none)
assert  no quest's ending is decided by its hook alone
```

## Worked example: someone is gone

A fisher on the windward forest coast says her son went berrying yesterday and didn't come back. Two rolls of the same hook:

**Roll A.** Ask around: the baker saw him heading for the cliffs (stale: that was the day before); a child says "the fae took him" (chaff, everyone says that); an old man saw him at the wreck in the north cove (true). Find: at the wreck, his basket and a cracked shell. Truth: he took an egg from a nest in the hull. Exit: the parents' family rolled **Shadow**, and they're circling the village, loud and furious. Return an egg: he hid it under his bed. Get it back to the nest unseen and the village never knows he took it; seen, and the fisher's family loses standing and you gain it. Turn, rolled: the egg is already cold. Ending: you tell the fisher, or you don't.

**Roll B.** Ask around: the same baker, the same child, but this time the old man says nothing and the child's "fae" is true. Find: a leafkin glade, by following one home at dusk. Crosses a people: you need Basic Leafkin to ask, and you mustn't seal a creature inside. Truth: he's there of his own will, trading shells for songs, and doesn't want to leave. Broker: get him home without the leafkin feeling robbed. Turn, rolled: the fisher arrives behind you with a torch, and the glade sees a Stomper's fire.

Same hook, same baker, same child. Nothing in the first segment told you whether this was an egg quest, a leafkin quest, or a tragedy.

## Open questions for Topher

1. **What the game tracks for you.** shadow-game has no journal, no markers and no objectives list, and the testimony puzzle (bible §4) is the same problem at game scale. Options: nothing at all (your own notes); a journal that records only what you were told, verbatim and unsorted; or that plus who said it and when. The brief's open question, and it decides how hard every Ask around is.
2. **Authored or generated.** The composition model works either way. Proposal: author the spine and apex quests by hand from these blocks, and generate side quests from them, starting with three hooks (someone is gone, a thing with no story, something wrong with a creature) because those touch the most systems.
3. **How dark.** TASKS allows finding the missing child's remains. Proposal: allowed, rare, never shown graphically (bible §1, epic not gory), and never the outcome of a quest you didn't choose to start.
