# Rememberers

The Kept, the Deep; everyone else calls them the Unlit (bible §5). Descendants of the Builders, they grieve the Pocket, and light, fire most of all, is an assault to them. Concept: `../art/peoples/rememberers.jpg`.

## Body and scale

About 2.1 m when upright, but they stoop, so you meet them at 1.6 m. **Pure black that reflects nothing**, so what you see is a silhouette (bible §5): a swollen domed head, a curtain of tentacles where the mouth would be, long thin arms that fork past the elbow into two drooping tentacles reaching nearly to the floor (Topher, the `rememberers-female-e` mesh), and clawed feet. The ribs and spine show through. **Only the eyes show**, glowing a bright violet (Topher, 2026-10-21, brighter than the bible's cold pale violet), and the glow lights nothing.

## Dress

Caverns under the massif. Rope belts and sashes, a loincloth with a ragged hide skirt, pouches, and metal rings at the wrists. Scholars wear a harness for carrying tablets. Their cloth is undyed and dark; nothing they wear shines.

## What they carry

Stone tablets carved with their script, held in both hands and read by touch; knotted cords with tassels hung from hooks, which are maps or records (proposal); pouches. Never a lamp.

## Movement and gesture

Slow, low and listening. They lean forward on one long hand, tilt the head, and go still to hear; the tentacle curtain drifts all the time, even when they don't. They walk stooped and fast, close to the wall, and freeze if light touches them.

## Anger, welcome, grief

Since only the eyes can be read, the eyes carry every expression (bible §5). Two eyes, as in the concept. **Proposal**, open in `../workstreams/peoples.md`:

- **Anger:** the eyes narrow to slits and burn brighter; the body rises to full height and the tentacles splay. Light in their hall is anger at once.
- **Welcome:** the eyes dim and widen, and the head tilts toward you; a long hand opens, palm up.
- **Grief:** the eyes close, or dim to near nothing, and the tentacles hang still. This is how they look at the Pocket.
- **Blinking:** slow blinks when calm, none when afraid or angry.

## Script (proposal)

Concentric grooves made to be read by touch, cut into stone tablets and walls, in the pale violet of their eyes. Readable in the dark, which is the point; the player sees it only by the glyphs' own light. No phrasebook is sold: the hermit teaches it (bible §5).

## What they won't admit

They pride themselves on remembering, and much of it they don't remember: why the Old Ones did things as they did, such as the two marks on every door, and how they themselves came to be. They have confident theories instead, skirt the question of how they know, and are too proud to admit the gap (Topher, 2026-12-21). Lines and a branching talk: `../systems/talk-material.md` "Why two marks?". **What they do know, they say flatly:** the keystone, that it has been cracking since the Tearing, and how to mend it.

## NPC types

The hermit who teaches their tongue is a human character (`../quests/shipmate.md`) and their **sponsor**, so he sits with the survivor in deliverable 6, not here.

| Type | Job in the systems | Look, loop |
|---|---|---|
| Listener | Their witnesses: they hear what they can't see, so in their halls being heard counts as being seen (proposal); light anywhere near them is the bad way in | bare, sash; `rememberer/lean-listen` |
| Scholar | Keeps the tablets and the craft. One heretic scholar who wants the Fold opened wider is the **decoy**, and her word damns you (`../quests/spine.md`) | tablet harness, a tablet held in both hands; `rememberer/read-touch` |
| Elder | The **leader** who tells the truth about the keystone at Fluent (Topher; the spine names no leader yet) | rings at both wrists; `rememberer/stand` |
| Stranded stranger | A Rememberer living in the unlit back halls of the Bonewardens, where fire is already forbidden (proposal) | the same; `rememberer/lean-listen` |

## Engine

The human skeleton, tinted black, with only the eyes emissive. Eye state (brightness, a slit or open shape, blink) is a per-instance channel, not a clip, so one bake serves all three moods. The tentacle arms are extra bones off the arm chain (`../peoples/meshing.md`); the mouth curtain is open: extra head bones, or a vertex-shader sway.
