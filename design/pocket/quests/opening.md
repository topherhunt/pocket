# The opening, scripted

**(proposal)** Bible §7's seven beats, expanded into what happens, what the player learns, and what each beat needs from the other streams. The blocks are from [blocks.md](blocks.md).

What the opening teaches, in order: the world is enormous and old; your creature isn't yours yet; you can't tame without a free slot; wrecks are where supplies come from; the black ground is to be avoided; news travels.

## Beats

### 0. Sound first

Black screen. Storm, timbers groaning, shouting, a crash, water, silence. About 20 seconds, skippable after the first play.

**Needs:** audio (no stream owns it yet).

### 1. Dawn on the windward forest coast

You wake among rocks at the tideline. Wreckage, gulls, the forest wall behind the shore, and inland the snowcapped massif with the Vault too far to make out. The storm is breaking up; the light is low and gold.

The camera does nothing clever: you're given control lying down, and standing up is the first thing you do. The vista is the reward for looking up.

**Needs:**
- **Terrain:** a sandy beach in a coastal forest room with a clear sightline from the tideline to the massif, the first village one room away over a clean path, and the abandoned trainer's hut 10-30 m from the shore with trees nestled round it (beat 5; extra trees may be planted round it so long as none blocks a path). Somewhere in the room, away from the beach, a corruption zone of 1-3 glades (beat 6).
- **Shipwrecks:** the fresh wreck (shipwrecks deliverable 4), hull on its side in the shallows, cargo spilled up the sand.
- **Flora (Topher, 2026-10-21):** looking inland from the cove, the forest is a dense, lush, foreboding wall of trees where you can't tell what's inside. No open clearing.
- **Creatures:** the gulls. Every wild sound belongs to a tameable creature (bible §6 principle 6), so the opening's seabird needs a roster entry.
- **World:** dawn after a storm, time-of-day and weather fixed for the opening.

### 2. The man on the log

(Topher, 2026-11-03.) Another survivor sits on a driftwood log near the wreck, one leg out straight, binding his knee with a strip of sailcloth. When you're up and in sight he calls you over, once: "Hey. Hey! Over here. You're alive, then." If you wander off he calls once more after half a minute, then leaves it to you. Nothing stops you exploring the beach or looting first.

The conversation is a welcome and a tutorial without feeling like either. Its rules:

- **The spine is three short exchanges** and takes under a minute: who he is and what happened, the Pocket, letting the creature out. Every line is something a shaken man on a beach would actually say: practical, short, a little raw.
- **Everything else is optional,** a list of things you can ask, always open, never pushed. Each answer is two or three lines with a "tell me more" for depth. Topics you've heard are marked, and he never quizzes you.
- **Every exchange has a way out** ("Later." / "I'll look around."). You can come back to him at the log, and later at the hut, and pick up the questions where you left off.
- **He tells you what he knows and admits what he doesn't** (`systems/tips.md` "Nobody lies in ordinary talk").

**The spine.**

1. *What happened.* "Storm took her on the reef. I got thrown clear. Haven't seen anyone else come up." He nods at the sailcloth further up the sand. "Except him. He didn't make it." He knew the dead man a little: his first name, that he was an islander, that he talked about going home. That's the first thread of [shipmate.md](shipmate.md).
2. *The Pocket.* He holds out a Pocket on a cord. "This was his. Pulled it off him before the tide did. There's one in it still: his. I can't keep it; mine's got its own." (His own creature sits beside him, wet and watchful.) "You take it. You'll need it if you mean to leave this beach."
3. *Let it out.* "Go on, let it out. Gently. It's been in there since the ship broke up, and it was with him when it did." When it comes out (beat 4), he adds: "It's in shock. It doesn't know you. Don't throw it at anything big for a while. Let it see you'll keep it safe."

After the third exchange he says he can't put weight on the leg ("there's a roof back in the trees, I saw it from the water, I'll sit there a while"), and the questions open.

**Ask him about** (each optional, any order):

- *Yourself:* his name, why he was aboard, his leg. Draws him out as a person, not a dispenser.
- *Fighting:* how a fight goes, what to fight first ("the young things on the beach, not whatever's in those trees"), when to pull it back.
- *Its trust:* Respect, in plain words: it listens more as it trusts you; how to earn that (fights it can win, rest, not abandoning it mid-fight).
- *Healing:* resting mends everything; the hut's beds; towns have inns.
- *Taming:* you need a free place in the Pocket; an enchanter in a town can add one.
- *Elements:* told as sailor's lore, a few pairs that matter, "you'll learn the rest the hard way".
- *Where we are and where to go:* a fishing village "one valley over, along the shore" (he's heard it, not seen it); keep to the paths.
- *The water:* you can't go in: the current that took the ship is still running. (Answers why the sea is closed.)
- *The black ground:* "Saw it from the water, up past the trees. Black, glowing. Whatever that is, stay off it." Points you at the start room's corruption zone (beat 6) as a thing to avoid.
- *The wreck:* salvage; what's worth taking.
- *Deeper questions,* each shown only once you've asked the basics: evolution, eggs and nests, the other peoples, the Vault legend (hearsay, hedged).

**Needs:**
- **Peoples:** the survivor (peoples deliverable 6): one human designed as a character, with their own creature. A name, a reason he was on the ship, and a story of his own that carries on after the opening (bible §7 beat 7). A seated-on-log idle and a limping walk.
- **Trust-languages:** a conversation with a short spine and an open topic list, each topic remembered as heard; a two-level answer ("tell me more").
- **Shipwrecks:** salvage on the fresh wreck works from the first minute: a few lootable crates and barrels (rope, food, lantern oil, coin).
- **Combat-taming:** a Pocket with one slot holding a sealed creature; opening it calls the creature out.
- **Creatures:** the starter is **rolled at random from a pool of 19 likeable hatchlings** (five frail forms are left out, `fight/party.js` `TOO_FRAIL`), level 3: not fixed, not a choice. Each can win the starting ring's level-1 fights (`systems/danger.md`, The starting ring). The starter's elements follow you into every people's judgment (bible §3), so a Fire starter makes the Rememberers harder later, and that's part of the roll.

### 3. (merged into beat 2)

### 4. A creature that didn't choose you

You open the Pocket. The creature comes out, looks at you, and goes past you to the sailcloth. It stays there. Calling it brings it halfway. Its Respect starts low (proposal: 10 of 100), and that's visible in how it moves: it keeps its distance, and its head turns toward the sailcloth. The survivor's lines in beat 2 name what you're seeing; the game never puts up a meter or a prompt.

This beat has no fail state and no timer. It's where you learn Respect exists, before any fight uses it.

**Needs:**
- **Combat-taming:** Respect visible in behaviour outside battle (follow distance, hesitation), and low Respect giving partial obedience in battle.
- **Creatures:** authored idle and grief clips for each of the 20 starters (bible decided list: authored, never retargeted). The grief reads mostly through behaviour every starter shares (where it goes, how far it keeps from you), so each starter needs only one short grief clip of its own.
- **Props:** the covered shipmate. Sailcloth over a shape, a boot showing, a hat in the surf. No body visible (bible §1).

### 5. The hut in the trees

When the conversation closes (or you walk away from it after the Pocket), the survivor limps to the hut, 10-30 m back from the shore in the trees; you can walk beside him or not. The hut is an abandoned hermit's hut in the stone-and-thatch idiom of `dwellings/hermit.js`, left to rot with its door to the cove: a sagging, patched roof, a cold hearth, a fallen shelf, bare pegs, two beds (one still made), a chair, and a table at the back with a trainer's diary. The hermit who built it is long gone; the previous trainer made do there and left it "for whoever washes up next".

- **The survivor** sits in the chair, or potters round the door within a few metres of it, for a while: his leg needs days. Talking to him reopens beat 2's questions where you left them, plus the diary. He reminds you, one reminder at a time, to follow the path to the village when you're ready.
- **The diary** has six pages (the landing, the young shore wilds, taming, resting, the mane in the deep trees, the road); each page is read by choosing it.
- **The beds** heal: sleeping in either bed mends every creature in the Pocket and the player, skips to morning and saves. It is the free inn until the first town.
- **The starting ring:** within 160 m of the hut wild creatures stand 60% lower (`DOORS.hut`, `wild-source.js`), so the level-3 starter gains safe XP.

**Needs:**
- **Terrain:** the hut site (`src/v5/places.js`): level dry ground 10-30 m from the shore, off every path, with trees round it (planted extra where the room has too few).
- **Peoples:** the survivor's body is the human male puppet when it ships (`workstreams/peoples.md`); until then a townsfolk stand-in.

### 6. Something watches from the treeline

Somewhere inland in the room lies a small corruption zone, black and faintly glowing (Topher, 2026-11-03): the survivor has warned you off it, and walking up to its edge is how you learn what the Corruption looks like long before you can fight it.

Once the survivor is settled, a Duskmane (level 7) shows at the treeline behind the hut and watches. It never attacks: when she comes within about 26 m, or after 45 s, it slips away into the trees and the beat resolves as a retreat. The diary and the survivor both warn that it exists. It is a signpost to the deep wood, not a fight.

**Needs:**
- **Creatures:** the Duskmane as a wild-creatures extras provider with no encounter (`opening-beast.js`).

### 7. The first village

A fishing village on the windward forest coast, used to finding wreck survivors: they're kind in a practised way. **It already knows about the wreck**: a fisher saw the hull at first light. It also knows what the survivor said about you, the first time the player sees that news is known at once (bible §5).

Here you meet the four trades:

- **The inn:** rest, food, rumour. The first side-quest hooks are here (blocks.md).
- **The alchemist:** potions, flares and remedies from herbs and chemicals; no magic.
- **The enchanter:** adds your third slot for 10 coin and the builder relic from the opening room's far chest (bible §6), so that you can go on taming; makes Pockets; recognises a shipmate's Pocket for what it is.
- **The creature handler:** looks at your starter and tells you, without being asked, that it's grieving and what helps.

The survivor stays at the hut, healing his leg. His larger role is left to the spine (deliverable 4).

**Needs:**
- **Architecture:** the first village, forest-coast human style, with the four trades as buildings or stalls you can walk into.
- **Props:** inn, alchemist and enchanter interiors and dressing (props deliverable 2 puts the forest coast first for this reason).
- **Peoples:** the four trade NPCs, plus enough villagers to feel like a place.
- **Trust-languages:** the wreck event and the survivor's account known in town before you arrive: the reach rule working on its first, smallest case.
- **Combat-taming:** buying a slot.

## First hooks after the opening

The opening leaves three threads, each a hook from blocks.md, none of them required:

- **The shipmate's Pocket:** the enchanter finds a maker's mark on it. The start of [shipmate.md](shipmate.md).
- **The survivor stays:** he rests at the hut, and congratulates her once she has found a town.
- **Salvage:** older wrecks on other rooms' beaches, one of which rolls something precious.
