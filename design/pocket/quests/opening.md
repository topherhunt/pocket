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
- **Terrain:** a cove on the windward forest coast with a clear sightline from the tideline to the massif, a shore path running along the coast to the first village (at most 1 km by the route walked, so about 10 minutes; the world plan has 887 m, gated by `check-opening-hut`), and a treeline within about 60 m of the wreck. Inland of the cove, 40-130 m up the slope on level dry ground, stands the abandoned trainer's hut (beat 5).
- **Shipwrecks:** the fresh wreck (shipwrecks deliverable 4), hull on its side on a reef shelf, cargo spilled up the shingle. One or two older wrecks visible further along the shore, as a promise.
- **Flora (Topher, 2026-10-21):** looking inland from the cove, the forest is a dense, lush, foreboding wall of trees where you can't tell what's inside. No open clearing.
- **Creatures:** the gulls. Every wild sound belongs to a tameable creature (bible §6 principle 6), so the opening's seabird needs a roster entry.
- **World:** dawn after a storm, time-of-day and weather fixed for the opening.

### 2. The survivor, salvaging

Another survivor is already up, soaked and short with you: shock, not unkindness. He wrenched his leg coming ashore and cannot walk far. He tells you three things: the ship is done for, an old trainer's hut stands up the slope in the trees where he will rest his leg, and the shipmate under the sailcloth didn't make it. They knew him a little: his first name, that he was an islander, and that he talked about going home. That's the first thread of [shipmate.md](shipmate.md).

**Needs:**
- **Peoples:** the survivor (peoples deliverable 6): one human designed as a character, with their own creature. A name, a reason they were on the ship, and a story of their own that carries on after the opening (bible §7 beat 7).
- **Shipwrecks:** salvage on the fresh wreck works from the first minute: a few lootable crates and barrels (rope, food, lantern oil, coin).

### 3. The Pocket and the offer

They hand you the dead shipmate's Pocket, still on its cord: one slot, filled, sealed. Then a two-option answer: "Here's his Pocket, still on its cord. You'll need what is in it. I will rest my leg in the hut up the slope. Will you walk me up?" (come / look over the wreck first; the answer is recorded and changes nothing else.)

**Needs:**
- **Combat-taming:** a Pocket with one slot holding a sealed creature; opening it calls the creature out.
- **Creatures:** the starter is **rolled at random from a pool of 19 likeable hatchlings** (five frail forms are left out, `fight/party.js` `TOO_FRAIL`), level 2: not fixed, not a choice. Each can win the starting ring's level-1 fights (`systems/danger.md`, The starting ring). The starter's elements follow you into every people's judgment (bible §3), so a Fire starter makes the Rememberers harder later, and that's part of the roll.
- **Trust-languages:** the dialogue system for a two-option answer (come / don't), recorded as an event.

### 4. A creature that didn't choose you

You open the Pocket. The creature comes out, looks at you, and goes past you to the sailcloth. It stays there. Calling it brings it halfway. Its Respect starts low (proposal: 10 of 100), and that's visible in how it moves: it keeps its distance, and its head turns toward the sailcloth.

This beat has no fail state and no timer. It's where you learn Respect exists, before any fight uses it.

**Needs:**
- **Combat-taming:** Respect visible in behaviour outside battle (follow distance, hesitation), and low Respect giving partial obedience in battle.
- **Creatures:** authored idle and grief clips for each of the 20 starters (bible decided list: authored, never retargeted). The grief reads mostly through behaviour every starter shares (where it goes, how far it keeps from you), so each starter needs only one short grief clip of its own.
- **Props:** the covered shipmate. Sailcloth over a shape, a boot showing, a hat in the surf. No body visible (bible §1).

### 5. The hut on the slope

Whatever you answer, the survivor limps up to the hut about a minute after the Pocket is open. The hut is an abandoned hermit's hut in the stone-and-thatch idiom of `dwellings/hermit.js`, left to rot with its door to the cove: a sagging, patched roof, a cold hearth, a fallen shelf, bare pegs, two beds (one still made), a chair, and a table at the back with a trainer's diary. The hermit who built it is long gone; the previous trainer made do there and left it "for whoever washes up next".

- **The survivor** sits in the chair, or potters round the door within a few metres of it. Talking to him gives the basic tips, each told once: how fights work, elements, XP and levelling, taming, Respect, healing at the hut, the ring of young wild things, the diary. He reminds her, one reminder at a time, to follow the road to a town when she is ready, and never knows how far it is.
- **The diary** has six pages (the landing, the young shore wilds, taming, resting, the mane in the deep trees, the road); each page is read by choosing it.
- **The beds** heal: sleeping in either bed mends every creature in the Pocket and the player, skips to morning and saves. It is the free inn until the first town.
- **The starting ring:** within 400 m of the cove every wild group is level 1, so the level-2 starter gains safe XP.

**Needs:**
- **Terrain:** the hut site (`layers/hut.js` `siteHut`): level dry ground inland of the cove, clear of the shore trail.
- **Peoples:** the survivor's body is the human male puppet when it ships (`workstreams/peoples.md`); until then a townsfolk stand-in.

### 6. Something watches from the treeline

Once the survivor is settled, a Duskmane (level 7) shows at the treeline behind the hut and watches. It never attacks: when she comes within about 26 m, or after 45 s, it slips away into the trees and the beat resolves as a retreat. The diary and the survivor both warn that it exists. It is a signpost to the deep wood, not a fight.

**Needs:**
- **Creatures:** the Duskmane as a wild-creatures extras provider with no encounter (`opening-beast.js`).

### 7. The first village

A fishing village on the windward forest coast, used to finding wreck survivors: they're kind in a practised way. **It already knows about the wreck**: a fisher saw the hull at first light, so the news got here ahead of you. If the survivor arrived first, it also knows what they said about you, which is the first time the player sees news travel (bible §5).

Here you meet the four trades:

- **The inn:** rest, food, rumour. The first side-quest hooks are here (blocks.md).
- **The alchemist:** potions, flares and remedies from herbs and chemicals; no magic.
- **The enchanter:** adds your second slot cheaply (bible §6), so that you can tame at all; reads Builder relics and makes Pockets; recognises a shipmate's Pocket for what it is.
- **The creature handler:** looks at your starter and tells you, without being asked, that it's grieving and what helps.

The survivor stays at the hut, healing his leg. His larger role is left to the spine (deliverable 4).

**Needs:**
- **Architecture:** the first village, forest-coast human style, with the four trades as buildings or stalls you can walk into.
- **Props:** inn, alchemist and enchanter interiors and dressing (props deliverable 2 puts the forest coast first for this reason).
- **Peoples:** the four trade NPCs, plus enough villagers to feel like a place.
- **Trust-languages:** the wreck event and the survivor's account arriving before you do: the arrival rule working on its first, smallest case.
- **Combat-taming:** buying a slot.

## First hooks after the opening

The opening leaves three threads, each a hook from blocks.md, none of them required:

- **The shipmate's Pocket:** the enchanter finds a maker's mark on it. The start of [shipmate.md](shipmate.md).
- **The survivor stays:** he rests at the hut, and congratulates her once she has found a town.
- **Salvage:** the older wrecks along the shore, one of which rolls something precious.
