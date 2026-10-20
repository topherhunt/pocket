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

None. Humans speak the player's language, and Basic phrasebooks for the others are sold in their villages (bible §5).

## Engine

The human skeleton (about 22 joints, `../workstreams/peoples.md` deliverable 2) and the `human` clip set: idle, walk, run, talk, work loops per job, plus the four above. Bonewardens and Rememberers reuse the skeleton.
