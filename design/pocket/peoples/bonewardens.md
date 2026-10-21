# Bonewardens

The Hush, Snowkeepers (bible §5). They keep the bones of the six wardens; ordinary taming is natural to them, but taming an apex is sacrilege. Concept: `../art/peoples/bonewardens.jpg`.

## Body and scale

Nearly 3 m (2.7-2.9 m), shaggy all over with grey-white fur, broad and heavy: mythical mountain creatures, not bearded old men (Topher). The head is a horned bone skull with no skin, dark hollows for eyes and nose, and a mane of fur around it; males carry curled ram horns, females long swept-back ones. Big clawed feet, large clawed hands. Proportions are human enough for the human skeleton scaled up, which is the plan.

## Dress

Snow, in halls carved into the mountain behind slab doors. Hide aprons and kilts over their fur, leather bracers and greaves bound with cord, a belt hung with pouches and gourds. Their own fur is their warmth. They wear what they love: **flower garlands** round the neck and shoulders, and necklaces of teeth and small bones. Bone-keepers wear a vertebra string down the chest.

## What they carry

Pots of living flowers, carried in both hands; carved staves topped with a rune stone; great bones of the wardens, bound with leather, carried like relics. Gardeners carry trowels and seed pouches.

## Movement and gesture

Slow, heavy and quiet, which is why they are the Hush. They turn the whole body rather than the head, set things down gently, and stand still for a long time before answering. Slow to anger and slow to forgive (bible §5): every reaction takes a beat longer than a human's.

## Anger, welcome, grief

- **Anger:** grows slowly, then stays. They draw up to full height, plant a staff, and stand between you and the door. They do not chase; they bar. Clip `bonewarden/bar`.
- **Welcome:** offer a flower, or lay a hand on your head. Clip `bonewarden/bless`.
- **Grief:** kneel, both hands on the ground, the way they kneel before the wardens' bones. Clip `bonewarden/kneel`.

## Script (proposal)

Carved angular runes, the triangles cut into their doors and staves in the concept, in frost blue. Written in stone, so it lasts and is found on doors, shrines and terraces.

## NPC types

| Type | Job in the systems | Look, loop |
|---|---|---|
| Bone-keeper | Tends the wardens' bones, where the Bonewardens' true piece is carved; the eldest of the Hush is the **leader** (`../quests/spine.md`) | vertebra string, a bound bone; `bonewarden/kneel` |
| Gardener | Tends the flower terraces and is the **sponsor**: bring flowers from the other five biomes | flower garland, trowel; `bonewarden/tend` |
| Gatekeeper | Decides who enters the halls and nothing more: the **decoy**. The witness at the door for Fire | rune staff; `bonewarden/bar` |
| Stranded stranger | A Bonewarden living at a Windsworn pass, teaching their tongue (proposal) | the same look, flowerless; `bonewarden/stand` |

## Engine

The human skeleton at about 1.6x. The fur is the mesh; tints vary grey, white and dirty cream, and flower garlands are accoutrements (later). Walk and idle are their own clips at a slower tempo, not human clips slowed, since weight shows in the hips and knees.
