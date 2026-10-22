# The opening, scripted

**(proposal)** Bible §7's seven beats, expanded into what happens, what the player learns, and what each beat needs from the other streams. The blocks are from [blocks.md](blocks.md).

What the opening teaches, in order: the world is enormous and old; your creature isn't yours yet; you can't tame without a free slot; wrecks are where supplies come from; someone else's choices don't wait for yours; news travels.

## Beats

### 0. Sound first

Black screen. Storm, timbers groaning, shouting, a crash, water, silence. About 20 seconds, skippable after the first play.

**Needs:** audio (no stream owns it yet).

### 1. Dawn on the windward forest coast

You wake among rocks at the tideline. Wreckage, gulls, the forest wall behind the shore, and inland the snowcapped massif with the Vault too far to make out. The storm is breaking up; the light is low and gold.

The camera does nothing clever: you're given control lying down, and standing up is the first thing you do. The vista is the reward for looking up.

**Needs:**
- **Terrain:** a cove on the windward forest coast with a clear sightline from the tideline to the massif, a shore path running along the coast to the first village (proposal: 1-1.5 km, so the walk takes 10-15 minutes with stops), and a treeline within about 60 m of the wreck.
- **Shipwrecks:** the fresh wreck (shipwrecks deliverable 4), hull on its side on a reef shelf, cargo spilled up the shingle. One or two older wrecks visible further along the shore, as a promise.
- **Flora (Topher, 2026-10-21):** looking inland from the cove, the forest is a dense, lush, foreboding wall of trees where you can't tell what's inside. No open clearing.
- **Creatures:** the gulls. Every wild sound belongs to a tameable creature (bible §6 principle 6), so the opening's seabird needs a roster entry.
- **World:** dawn after a storm, time-of-day and weather fixed for the opening.

### 2. The survivor, salvaging

Another survivor is already up, dragging a crate out of the surf with their creature hauling beside them. They're practical and short with you: shock, not unkindness. They show you salvage by doing it (open the crate, take rope and food) and tell you three things: the ship is done for, there's a village somewhere along the coast because there always is, and the shipmate under the sailcloth didn't make it. They knew him a little: his first name, that he was an islander, and that he talked about going home. That's the first thread of [shipmate.md](shipmate.md).

**Needs:**
- **Peoples:** the survivor (peoples deliverable 6): one human designed as a character, with their own creature. A name, a reason they were on the ship, and a story of their own that carries on after the opening (bible §7 beat 7).
- **Shipwrecks:** salvage on the fresh wreck works from the first minute: a few lootable crates and barrels (rope, food, lantern oil, coin).
- **Combat-taming:** the survivor's creature, a forest common (proposal), with an out-of-battle world move it uses here (hauling, or sniffing out a buried crate).

### 3. The Pocket and the offer

They hand you the dead shipmate's Pocket, still on its cord: one slot, filled, sealed. Then bible §7's line, nearly verbatim: "Here's your Pocket. You'll need this creature to survive. I think I see a path up ahead. I'm going to head out and see if we can find a safe place to rest and get something to eat. Do you want to come with me?"

**Needs:**
- **Combat-taming:** a Pocket with one slot holding a sealed creature; opening it calls the creature out.
- **Creatures:** the starter is **rolled at random from a pool of 20 likeable basics**: not fixed, not a choice. Hatchlings and commons from any biome (the shipmate carried it from home), each able to win beat 6's fight with help but not easily alone. The starter's elements follow you into every people's judgment (bible §3), so a Fire starter makes the Rememberers harder later, and that's part of the roll.
- **Trust-languages:** the dialogue system for a two-option answer (come / don't), recorded as an event.

### 4. A creature that didn't choose you

You open the Pocket. The creature comes out, looks at you, and goes past you to the sailcloth. It stays there. Calling it brings it halfway. Its Respect starts low (proposal: 10 of 100), and that's visible in how it moves: it keeps its distance, and its head turns toward the sailcloth.

This beat has no fail state and no timer. It's where you learn Respect exists, before any fight uses it.

**Needs:**
- **Combat-taming:** Respect visible in behaviour outside battle (follow distance, hesitation), and low Respect giving partial obedience in battle.
- **Creatures:** authored idle and grief clips for each of the 20 starters (bible decided list: authored, never retargeted). The grief reads mostly through behaviour every starter shares (where it goes, how far it keeps from you), so each starter needs only one short grief clip of its own.
- **Props:** the covered shipmate. Sailcloth over a shape, a boot showing, a hat in the surf. No body visible (bible §1).

### 5. The survivor sets out

Whatever you answer, the survivor walks off up the shore path within about a minute. You can follow or not.

- **Follow:** they lead along the shore toward the village, stopping at one older wreck on the way to salvage. Their creature fights beside yours in beat 6. They talk if you talk to them, a little about the island (the Wrecking Isle, the fae in the woods, Pockets being as common as knives here).
- **Don't:** the fresh wreck is yours to pick over with nobody to share it, the shore is strewn with older wrecks, and the treeline is right there. Beat 6 comes to you instead, and you face it alone.
- **Follow, then leave:** allowed. They don't wait.

**Needs:**
- **Peoples:** the survivor walks a route, stops, salvages, and reacts to being followed or left, without the player as an anchor. They have to reach the village on their own if you don't come.
- **Terrain:** the shore path is walkable by NPCs end to end.

### 6. Something comes out of the treeline

Drawn by the spilled food, a wild forest creature comes out of the trees: a common-tier predator, a tier above the starter if the starter is a hatchling, there to test you, not kill you. It arrives on whichever branch you're on: at the wreck if you stayed, or on the shore path at the older wreck if you followed.

The fight is defensive and awkward: your creature obeys some commands and not others. Bible §6 wild behaviour applies: if you don't call your creature out, it attacks you.

Resolutions (Face a beast, blocks.md): **fight it off** (it flees when beaten, bible §1); **feed it** the salvaged food and back away; **retreat** onto the reef shelf, where it won't follow. What you can't do is tame it. Your only slot is full, and the game says so in one line. That one line is the reason the enchanter matters in beat 7.

If you fought well and kept your creature alive, its Respect rises noticeably. This is the first time it looks at you instead of at the sailcloth.

**Needs:**
- **Creatures:** the treeline creature: a forest species strong enough to frighten, with a believable reason to come for spilled food, balanced against all 20 starters (no starter's element should make it trivial or hopeless).
- **Combat-taming:** a fight with one allied NPC creature (follow branch) and a solo version (stay branch); partial obedience at low Respect; fleeing; a "no free slot" refusal on taming; a Respect gain for a won defensive fight.

### 7. The first village

A fishing village on the windward forest coast, used to finding wreck survivors: they're kind in a practised way. **It already knows about the wreck**: a fisher saw the hull at first light, so the news got here ahead of you. If the survivor arrived first, it also knows what they said about you, which is the first time the player sees news travel (bible §5).

Here you meet the four trades:

- **The inn:** rest, food, rumour. The first side-quest hooks are here (blocks.md).
- **The alchemist:** potions, flares and remedies from herbs and chemicals; no magic.
- **The enchanter:** adds your second slot cheaply (bible §6), so that you can tame at all; reads Builder relics and makes Pockets; recognises a shipmate's Pocket for what it is.
- **The creature handler:** looks at your starter and tells you, without being asked, that it's grieving and what helps.

The survivor is here if they made it, or turns up later. After the opening they recur across the human villages as a tamer making their own way, a familiar face whose standing rises or falls with yours; their larger role is left to the spine (deliverable 4).

**Needs:**
- **Architecture:** the first village, forest-coast human style, with the four trades as buildings or stalls you can walk into.
- **Props:** inn, alchemist and enchanter interiors and dressing (props deliverable 2 puts the forest coast first for this reason).
- **Peoples:** the four trade NPCs, plus enough villagers to feel like a place.
- **Trust-languages:** the wreck event and the survivor's account arriving before you do: the arrival rule working on its first, smallest case.
- **Combat-taming:** buying a slot.

## First hooks after the opening

The opening leaves three threads, each a hook from blocks.md, none of them required:

- **The shipmate's Pocket:** the enchanter finds a maker's mark on it. The start of [shipmate.md](shipmate.md).
- **Someone is gone:** the survivor, if they didn't reach the village.
- **Salvage:** the older wrecks along the shore, one of which rolls something precious.
