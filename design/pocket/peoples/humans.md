# Humans

Islanders and Wreckborn to themselves (bible §5). Concept: `../art/peoples/humans-coast.jpg`, `humans-regions.jpg`, `humans-survivor.jpg`; mesh sources `../art/peoples-mesh/human-man-b.jpg` and `human-woman-a.jpg`.

## Body and scale

The reference for every other sheet: 1.75 m men, 1.65 m women, built by work rather than war. Realistic, Horizon Zero Dawn style. Every human is one of two meshes, so faces, builds and ages differ through region tints, skin layers and a few percent of scale (`../workstreams/peoples.md`, "Per-person variety").

## Dress by biome

Medieval material culture, homespun, mended, nothing dyed bright. The layer under every region is the mesh's fitted tunic, belt, trousers and boots; the region shows in tint and accoutrements.

| Biome | Look | Tints | Accoutrements (later, by bitmask) |
|---|---|---|---|
| Forest coast | wool and leather, a hood | moss, brown, undyed | hood, fish basket |
| Snow | furs over wool, heavy boots | grey, dark brown, fur | fur collar and cuffs, snowshoes on the back |
| Swamp | patched linen, wraps at the shins | olive, mud | shin wraps, net |
| Jungle | light linen, bare arms, sandals | pale, sun-faded | head cloth |
| Canyon | dust-coloured layers, a scarf | ochre, rust | scarf over the mouth |
| Desert | loose wraps, a head cloth to the eyes | sand, bleached | head wrap, sandals |

## What they carry

Rope, a lantern, a fish basket, a belt pouch, a hook. Tamers carry their creature's charm at the belt; caravan traders carry a staff and a ledger. Weapons are tools first: a knife, a gaff, a woodsman's axe. Carried things are props attached to a hand or back bone, not part of the mesh.

## Movement and gesture

Brisk, square-shouldered, hands busy. They point, wave, shrug, cross arms, and stand closer than any other people. Fighting is normal and nobody is ashamed of a ruthless win, so a tamer squaring up is a stance, not an outburst.

## Anger, welcome, grief

- **Anger:** steps in, chin up, a jab of the finger; at worst a shove. Clip `human/confront`.
- **Welcome:** a raised open hand from a distance, then a clasp of the forearm. Clips `human/hail`, `human/clasp`.
- **Grief:** head down, a hand over the eyes or on the back of the neck, sitting where they stood. Clip `human/mourn`.

## Script

None. Humans speak the player's language. Basic phrasebooks for the others come from the wandering pedlar below, not a shop.

## NPC types

Roles from `../quests/spine.md` (leader, sponsor, decoy) and bible §6 (eggs, slots). Look is region tint plus accoutrement; the loop is the clip they idle in.

| Type | Job in the systems | Look, loop |
|---|---|---|
| Villager | Witnesses acts and carries news at walking speed (bible §5 Trust); a lonely one keeps an egg for free and may not give it back | regional dress; `human/work-*` by chore |
| Tamer | Fights you on the road by the wild scorer, and the loser is looted (combat.md, Open questions) | creature charm at the belt; `human/stand-guard` |
| Enchanter | Makes Pockets, adds slots, retunes your six, reads relics (bible §6). The first village's is the human **sponsor** | dark apron, lens on a cord; `human/bench` |
| Guildmaster of enchanters | The human **leader**, in the largest port | the richest dress in the region; `human/stand` |
| Alchemist | Brews potions and makes flares from herbs and chemicals, with no magic (bible §4); identifies eggs and keeps them well for coin or a favour (bible §6) | stained apron; `human/bench` |
| Creature handler | Reads your creatures' moods and says what helps (`../quests/opening.md`) | leather gauntlets; `human/crouch-tend` |
| Innkeeper | Tells the legend of the Vault as a story; rooms; knows which way the phrasebook pedlar went | apron; `human/wipe` |
| Phrasebook pedlar | Sells Basic phrasebooks (Topher). Wanders between villages and is hard to find: you ask around, get pointed to the next village, and hope he's still there when you arrive | pack frame of books, staff; `human/walk-laden` |
| Harbour reeve | The **decoy**: runs the port, buys drinks, has no standing with the guild | a chain of office; `human/talk` |
| Fisher | Village life; buys and sells fish as food for creatures (proposal) | rolled sleeves, net; `human/haul` |
| Wreck-picker | Salvages the shore and sells Builder relics to the enchanter (proposal) | hook and basket; `human/stoop` |
| Caravan trader | Desert only: Advanced phrasebooks and goods from far biomes; a caravan's champion tamer is the desert apex's rival (`../quests/apex.md`) | head wrap, staff, ledger; `human/walk-laden` |
| Stranded stranger | A human living among the **Mirefolk** as a paddock hand, who shows how the Patient treat outsiders (proposal) | swamp dress, mud tint; `human/haul` |

The survivor and the hermit are characters on the same two meshes, set apart by tint, skin layer and accoutrements (deliverable 6, `../quests/shipmate.md`).

## Engine

The human skeleton (about 22 joints, `../workstreams/peoples.md` deliverable 2) and the `human` clip set: idle, walk, run, talk, work loops per job, plus the four above. Bonewardens and Rememberers reuse the skeleton.
