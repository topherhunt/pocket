# 44 -- Rig kit: a hand-placed skeleton per roster creature

`tools/creatures/rig-kit.mjs` turns a remeshed creature (§43) into a skinned, animated GLB from one authored file, `tools/creatures/rigs/<id>.json`. There is no vendor rigging and no library retargeting: the skeleton is placed by hand, every tier is heat-weighted to it in Blender, and every clip comes from the procedural specs in `tools/creatures/anim/clips/<plan>/`, baked per creature. The review page (`/creature-review`) plays the result from `work/<id>/rigged.glb`, listed in `work/batch-rig.json`.

Worked examples, one per body plan:

| plan | example | what it shows |
|---|---|---|
| quadruped | `rigs/sproutfawn.json` | four 3-4 joint legs, joints authored per side because the mesh stands mid-stride |
| bird | `rigs/rimefinch.json` | two legs, folded wings, a borrowed `wyvern/fly`, a pose clip rescaled through `extraClips` |
| insect | `rigs/puffcap.json` | six 3-joint legs, `clipTweaks` shortening the stride for stubby legs |
| insect + wings | `rigs/lumenmoth.json` | a walking flyer: insect legs plus wings, borrowing `flyer/hover` and `flyer/fly` |
| serpent | `rigs/coilet.json` | rooted behind the head, the whole body as `tail`; a coiled body needs a strike without root pitch |
| fish | `rigs/pebblefin.json` | the same rooting, pectoral fins as `wings` |
| floater | `rigs/icewisp.json` | a jelly: bell root, centre tentacles as `tail`, side tentacles as `wings` |

## Workflow

Run from `tools/creatures/`. Every Blender call takes one of three machine-wide slots and is killed past 1000 MB.

1. `node rig-kit.mjs frame <id> --write` finds the mirror plane and writes `rigs/<id>.json`. A misfit above about 0.06 means the plane is wrong; ask rather than guess. A short, narrow body can mirror better front-to-back than left-to-right, so the side view shows its face: rerun with `--near <yaw + 90>` to search only around the other plane.
2. `node rig-kit.mjs view <id>` renders side, top and front PNGs (paths printed) with a 0.1 grid. **The flip check:** in the side view the head must be on the right (+x). If it is on the left, run `frame <id> --write --flip`.
3. `node rig-kit.mjs probe <id>` prints the bbox, a side profile and horizontal slices. Feet show as small separate loops in the lowest slices; their centres are where foot joints go.
4. `node rig-kit.mjs trace <id> --from x,y,z --to x,y,z --n 6` walks the surface between two points and returns joint positions down the middle of the body tube. Use it for necks, tails and serpent bodies. "Disconnected parts" means an endpoint landed on a floating piece (a flower, an antenna); move it onto the main body.
5. Write the joints into `rigs/<id>.json`, then `node rig-kit.mjs view <id> --bones` and check that every bone sits inside the mesh in all three views.
6. `node rig-kit.mjs all <id> --sheet` binds all tiers, builds every clip, prints diagnostics and renders an 8-frame side sheet per clip into `work/<id>/sheets/`. Add `clips <id> --sheet --view front <clip>` to see wings and side-to-side motion.
7. After clip-only edits (`clips`, `clipTweaks`, `extraClips`), run `clips <id> --sheet` and then `pack <id>`. Joint edits need `all` again.

## The canonical frame

+X forward, +Y up, feet on y=0, the mirror plane at z=0, **the creature's LEFT at -Z**. Units are metres at the mesh's normalised size (about 1 m long or tall), not the creature's lore size.

## The rig file

```
{ id, plan, frame: {yaw, shift},                      -- frame is written by `frame --write`; leave it alone
  joints: [{ name, parent, at: [x,y,z], tip?: [x,y,z], mirror?: true }],
  spine: [...], head: [...], tail: [...],              -- joint-name chains, root end first
  legs:  [{ id, chain: [3+ joints, hip to foot], mirror?: "<right leg id>" }],
  wings: [{ id, side: 1, chain: [...], mirror: "<right id>" }],
  arms:  [{ id, side: 1, chain: [...], mirror: "<right id>", neutral?: { <arm handle>: radians } }],
  gloss?: 0 | 0.5 | 1,                                 -- else tools/creatures/gloss.json
  clips: ["idle", "walk", "wyvern/fly", ...],
  clipTweaks?: { <clip>: { <spec key>: value } },
  extraClips?: { <clip>: <full spec> } }
```

- Exactly one joint has `parent: null`; it is the root that clips translate and pitch.
- `mirror: true` on a `.L` joint generates its `.R` twin at -z. A `.L` joint must have z < 0. When the mesh is asymmetric (mid-stride), write both `.L` and `.R` joints without `mirror: true`, and still give the leg its `mirror` id.
- `tip` sets where a chain-end bone points; without it the bone continues its parent's direction for 3 cm.
- A clip name `plan/name` borrows from another plan's library; the creature's own `plan` is used otherwise.
- Do not add a second root, and give every joint a distinct name.

## Plans and their libraries

| plan | chains it reads | library clips |
|---|---|---|
| quadruped | spine, head, tail, legs frontLeft/hindLeft (+ mirrors) | idle walk trot run bound hop alert sit lie dig eat-down eat-loop eat-up dead attack flinch |
| wyvern | as quadruped but only hind legs, plus `arms` and `wings` | idle walk run alert sit lie eat fly attack flinch |
| bird | hind legs and wings | idle walk run peck fidget sit lie sleep curl uncurl attack flinch |
| insect | legs leg1Left..leg3Left (+ mirrors), spine, head; tail optional | idle walk run eat attack flinch |
| spider | legs leg1..leg4, `arms` as chelicerae/pincers | idle walk run alert eat rest attack flinch |
| serpent | head forward of the root, body as `tail` | idle slither strike attack flinch |
| fish | as serpent, fins as `wings` | idle swim dart attack flinch |
| flyer | spine/head/tail, wings, no legs | hover fly glide attack flinch |
| floater | root bell, `tail`, side chains as `wings` | drift pulse attack flinch |
| stalk | a rooted plant or polyp: `spine` up from the base, head, optional wings as fronds | sway lunge |

Every plan but stalk has the battle pair, listed on every rigged creature. `attack` pounces or lunges forward, hits, and comes back a step to where it started; `flinch` recoils. Both start and end at rest and stand at the plan's idle crouch so they cut from idle, and a legged pounce moves the feet with `legs.all`. The bird attack lunges over planted feet rather than hopping. Coiled serpents (coilet, greatcoil, vinecoil) carry both in `extraClips` without root or tail pitch.

The `human` plan is the peoples' A-pose skeleton (`rigs/human-man-b.json`, `rigs/human-woman-a.json`; workstream `design/pocket/workstreams/peoples.md`); do not use it for creatures. Its library (idle, walk, run, talk-*, sit, lie, ride...) is tuned on Tripo's arm rest, an elbow 40° bent and the upper arm 30° out, so a straight-armed rest gives each arm a `neutral` handle set added under every frame. Its lower tiers take their weights from the top tier by nearest-surface transfer instead of their own heat bind, so an LOD switch doesn't pop. A person's tiers come from `work/<id>/state.json` when `work/batch-remesh.json` doesn't list the id.

**Choosing a plan** follows the roster's look (`design/pocket/creatures/roster.md`), not the name:
- Six legs: insect (bowerstag, thornking, saltdromad and dromling are six-legged). A six-legged grazer or hunter can borrow `quadruped/alert`, `quadruped/eat-down`/`eat-loop`/`eat-up` and `quadruped/lie`; those poses build on an insect rig.
- Eight legs or pincer-and-leg crabs: spider, with claws as `arms`.
- Two legs plus forelimbs, and four-armed bodies (gravelfist, rimebear): wyvern, with the extra arm pair bound to the chest. Without wings, leave `fly` out.
- Root-legged walking plants (pitcherjaw, gulletbloom): insect or quadruped on their root clusters. Rooted ones that never walk: stalk.
- Extra heads (sandhydra three, cinderhound two, Sunwake/Solarch two): the main head in `head`; each extra neck is a chain hung off the chest and listed nowhere, so it rides the spine. Six wings (nightvane, fevercloud, petalwyrm): the biggest pair in `wings`, the others parented to the chest.
- A swarm or school forming one shape (cutterswarm, glintshoal): one root plus a short tail chain and the floater library; nothing finer.
- Knuckle-walkers (grovebearer) are quadrupeds; dripfang hangs, so stalk with its spine pointing down; dustdevil is a lizard (quadruped) inside its column.

## Tuning

`all` prints per clip: `slide` (planted-foot skating), `sink`, `float`, `ik` stance/swing residual and `loop`, and flags the faults `scripts/check-anim.mjs` fails on (`footFaults` in `anim/build.mjs`): SLIDE over 3 mm (15 mm in a pose), IK over 3 mm, SINK over 2 mm, FLOAT over 6 mm, NO-LOOP. A clean rig prints no flags. A flagged gait almost always means the legs are too short for the library stride: add `clipTweaks: { walk: { stride: <smaller> , crouch: <bigger> } }` and rerun that clip. A crouch of 0.03-0.08 gives the IK room; try the crouch before shrinking the stride further.

Pose clips (`kind: "pose"`) use absolute offsets in metres, sized for big creatures. When one sinks a small creature, copy the library spec into `extraClips` under the same name, scale every `root.lift` to the creature's hip height, drop `chainsTo`, and rewrite its `note`.

**The diagnostics only measure feet.** A legless rig always reads 0.0; look at its sheets for the body dipping through the ground line. Root pitch swings everything behind the root, so a coiled or folded body needs small root angles.

A warning that a bone has no vertices at the 500 tier is harmless.

## Rules for parallel rigging

- Edit only `tools/creatures/rigs/<id>.json` for your own ids. Never edit the clip libraries, the kit, or another creature's file. Report a kit problem instead of working around it in code.
- No git commands.
- Wrap each `all` or `view` in the memory watchdog (the wrapper path comes with the assignment).
- Report per creature in one line: plan, clips, and anything that is off.
