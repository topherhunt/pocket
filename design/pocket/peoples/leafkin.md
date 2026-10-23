# Leafkin

The Hidden, the Song (bible §5). Already in engine (`public/creatures/leafkin.glb`), grunting, squeaking and panting, and squealing and running home (DESIGN §30). **The engine model is the look** (Topher): leaf detritus crossed with an insect, never a pointy-eared elf. `../art/peoples/leafkin.jpg` shows elves and is rejected; the mesh sources are `leafkin-*` in `../art/peoples-mesh/`.

## Body and scale

About 1 m: a gangly body of twisted bark and twig sinew, long thin knobbly limbs, long twiggy clawed fingers and splayed root-like feet. No ears and no human face: a narrow insect head with a long beak-snout of bark, small mandibles and twig spines on the crown, and two small glowing green eyes. Moss on the shoulders, head and shins, and brown, tan and russet dead leaves layered over the bark like shingles or wing cases. The old go mossier and more stooped. They read as small at any distance, which is the point: you look down to talk to them.

## Dress

Forest only. Overlapping dead leaves stitched into tunics and skirts, bark bracers, moss and grass at the wrists and shins. Elders wear moss cowls and grow beards like lichen. Mushroom priests wear a red-capped mushroom as a hat, with smaller caps as pauldrons.

## What they carry

Mushroom baskets, coils of root-cord, and shiny things: spoons, rings, buttons, beads and bits of mirror hung from belts, staves and necklaces. A shiny thing is the best gift you can give and the likeliest thing they'll steal.

## Movement and gesture

Quick, crouched, never in the open for long. They scurry between cover, freeze when watched, peer round things, and sit on their heels. Mischief shows as a grin and a sidelong look; a trickster mimics you behind your back.

## Anger, welcome, grief

Fear is their stance toward the Pocket ("the Pocket is a drowning", bible §5), so fear is the posture you meet first.

- **Fear:** freeze, squeal, run home (in engine today).
- **Anger:** stamp, bare small teeth, throw a pebble or a mushroom, then run anyway.
- **Welcome:** creep out, hold up a shiny thing, or lay one at your feet and step back.
- **Grief:** a crouched rocking and a thin wordless song, which is where their name the Song comes from (proposal).

## Script (proposal)

Bark-scratch dots and hooks, like grub trails under bark, in moss green. Written by scratching wood, so it is found on roots and lintels near their hollows.

## NPC types

| Type | Job in the systems | Look, loop |
|---|---|---|
| Forager | Ambient life and witnesses; trades mushrooms for shiny things. The loudest forager is the **decoy** (`../quests/spine.md`) | leaf tunic, basket; `leafkin/gather` |
| Elder | The **leader** of the great glade; invites you to the Tearing song once the ring is healthy | moss cowl, lichen beard, staff of charms; `leafkin/sit` |
| Mushroom priest | Keeps the mushroom ring and sings the Tearing song, the Leafkin's true piece | red-cap hat and pauldrons; `leafkin/tend-ring` |
| Trickster | Pranks you; take it well and they become the **sponsor**, the elder's grandchild. A trickster may swap an egg for a changeling (bible §6) | grin, a spoon on the belt; `leafkin/sneak` |
| Stranded stranger | A Leafkin living in a forest-coast human village, half pet and half thief, teaching their tongue (proposal) | the same look, grubbier; `leafkin/sit` |

## Glades

The three glades (`leafkin:-2251,-571`, `-2154,920`, `-768,420`) stay hidden: nothing on the map or in the Quests tab until she has found the boulder's mouth and marked it. The way to find it is a **mushroom gatherer**, the glade's one Forager out in the overworld (`render/leafkin.js`, `GLADE`).

- **The day.** The gatherer is the glade site's lockstep leafkin: seeded by the site key and chapter, stepped on score ticks, so every client sees the same one. It is in the boulder at a chapter's start, comes out within a minute, and forages a 30 m disc about the glade at a walk, stooping for caps. After 100-170 s, or `GLADE.leadS` before dusk (the day is 6-19 h), it walks home, slips into the boulder and stays in 40-100 s, then comes out again. By night it never comes out.
- **Shy.** Her feet within 6 m freeze it for a beat (`shy`, a squeal), then it dashes 3 s at a run to a spot 12 m off her inside its disc and walks on; it is not shy again for 8 s, and it never vanishes. Following at a respectful distance (past 6 m) is how she trails it home.
- **Witnessing.** A gatherer that goes in while drawn within 40 m of her feet records its glade as witnessed (`Leafkin.witnessed`, session state; no line-of-sight test).
- **Marking.** Key **J** marks the glade she stands at (`glade-marks.js`): within 12 m of the mouth once she has witnessed a gatherer go in, or within 4 m in front of the mouth unaided. Marks live in the Pocket save (`PocketHost.marks`) and list in the Quests tab with distance and bearing; unmarked glades are never listed. There is no VR binding yet.
- **Cost.** Gatherers use the four leafkin puppets, so no new draw calls. Gate: `scripts/check-leafkin-gatherers.mjs`.

## Engine

Their own skeleton and clips from §30. New clips needed: `leafkin/gift`, `leafkin/stamp`, `leafkin/keen`. No new mesh.
