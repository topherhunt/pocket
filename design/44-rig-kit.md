# 44 -- Rig kit: a hand-placed skeleton per roster creature

`tools/creatures/rig-kit.mjs` turns a creature's adaptive LOD0 (§43; its remesh tiers where none is built) into a skinned, animated GLB from one authored file, `tools/creatures/rigs/<id>.json`. There is no vendor rigging and no library retargeting: the skeleton is placed by hand, the mesh is heat-weighted to it in Blender, and every clip comes from the procedural specs in `tools/creatures/anim/clips/<plan>/`, baked per creature. `/models.html#<id>` plays every clip of the result, `work/<id>/rigged.glb` until the form ships.

Worked examples, one per body plan:

| plan | example | what it shows |
|---|---|---|
| quadruped | `rigs/sproutfawn.json` | four 3-4 joint legs, joints authored per side because the mesh stands mid-stride |
| bird | `rigs/rimefinch.json` | two legs, folded wings, `fly`, a sleep pair rescaled through `extraClips` |
| insect | `rigs/puffcap.json` | six 3-joint legs, `clipTweaks` shortening the stride for stubby legs |
| insect + wings | `rigs/lumenmoth.json` | a walking flyer: insect legs plus wings, borrowing `flyer/fly` |
| serpent | `rigs/vinecoil.json` | rooted behind the head, the whole body as `tail`, laid on a travelling S |
| fish | `rigs/pebblefin.json` | the same rooting, pectoral fins as `wings` |
| floater | `rigs/icewisp.json` | a jelly: bell root, centre tentacles as `tail`, side tentacles as `wings` |

## Workflow

Run from `tools/creatures/`. Every Blender call takes one of three machine-wide slots and is killed past 1000 MB.

1. `node rig-kit.mjs frame <id> --write` finds the mirror plane and writes `rigs/<id>.json`. A misfit above about 0.06 means the plane is wrong; ask rather than guess. A short, narrow body can mirror better front-to-back than left-to-right, so the side view shows its face: rerun with `--near <yaw + 90>` to search only around the other plane.
2. `node rig-kit.mjs view <id>` renders side, top and front PNGs (paths printed) with a 0.1 grid. **The flip check:** in the side view the head must be on the right (+x). If it is on the left, run `frame <id> --write --flip`.
3. `node rig-kit.mjs probe <id>` prints the bbox, a side profile and horizontal slices. Feet show as small separate loops in the lowest slices; their centres are where foot joints go.
4. `node rig-kit.mjs trace <id> --from x,y,z --to x,y,z --n 6` walks the surface between two points and returns joint positions down the middle of the body tube. Use it for necks, tails and serpent bodies. "Disconnected parts" means an endpoint landed on a floating piece (a flower, an antenna); move it onto the main body.
5. Write the joints into `rigs/<id>.json`, then `node rig-kit.mjs view <id> --bones` and check that every bone sits inside the mesh in all three views.
6. `node rig-kit.mjs all <id> --sheet` binds the mesh, builds every clip, prints diagnostics and renders an 8-frame side sheet per clip into `work/<id>/sheets/`. Add `clips <id> --sheet --view front|quarter|right|top <clip>` to see wings and side-to-side motion; `top` shows whether wings fly level and a slither travels.
7. After clip-only edits (`clips`, `clipTweaks`, `extraClips`), run `clips <id> --sheet` and then `pack <id>`. Joint edits need `all` again.

## The canonical frame

+X forward, +Y up, feet on y=0, the mirror plane at z=0, **the creature's LEFT at -Z**. Units are metres at the mesh's normalised size (about 1 m long or tall), not the creature's lore size.

## The rig file

```
{ id, plan, frame: {yaw, shift, pitch, roll},         -- yaw and shift are written by `frame --write`, which drops the rest; leave them alone. Optional pitch (+ raises the nose) and roll (+ raises the left side), degrees, level a mesh modelled standing on a slope
  joints: [{ name, parent, at: [x,y,z], tip?: [x,y,z], mirror?: true }],
  spine: [...], head: [...], tail: [...],              -- joint-name chains, root end first
  legs:  [{ id, chain: [3+ joints, hip to foot], mirror?: "<right leg id>" }],
  wings: [{ id, side: 1, chain: [...], mirror: "<right id>" }],
  arms:  [{ id, side: 1, chain: [...], mirror: "<right id>", neutral?: { <arm handle>: radians } }],
  gloss?: 0 | 0.5 | 1,                                 -- else tools/creatures/gloss.json
  faceYaw?: degrees,                                   -- + toward -z; straightens a head baked turned in the mesh
  extraHeads?: [{ chain, faceYaw? }],                  -- a second head's neck chain; takes every head pose with the main one
  extraTails?: [[...]],                                -- further tail chains; each takes every tail pose with the main one
  ripple?: [[...]],                                    -- short unplanted FK legs (a millipede's); a .L chain gets its .R twin; gait clips swing them in a wave
  perch?: { height, feet?, tail? },                           -- a mesh modelled mid-flight: ground clips lower the body and rest feet by height (m) and raise the tails by tail (rad); airborne clips ignore it
  hover?: true,                                        -- a form with a fly clip that fights aloft (roster.json `hover`): it stands or hovers for a whole fight, and `oh_hover` (else `oh_idle`) is its battle idle; a fly-only form hovers regardless
  tongue?: { chain, tip: [x,y,z], rest: { pitch, curl } }, -- a long tongue: rests as given, and a pose clip's `tongue` key curls and lashes it
  source?: "1.glb",                                    -- a repaired mesh the adaptive build starts from, written by touch-mesh.mjs (§43)
  maw?: { joint, tip: [x,y,z], shut },                 -- a lower jaw with its own joint: candidate clips gnash it at rest, gape before a `hit` key and snap shut on it; shut is the radians that close the modelled gape
  styles?: { <clip>: "<style>" | "<plan>/<style>" },   -- plays <plan>/<clip>-<style>.json instead of <clip>
  rigid?: [{ bone, min: [x,y,z], max: [x,y,z], soft }], -- canonical box bound 100% to bone, blended over soft metres
  glow?: { color: [r,g,b], strength, warm?, bright?, violet?, steady?, boxes?: [{ min, max, soft }] }, -- emissive, see below
  clips: ["idle", "walk", "wyvern/fly", ...],
  clipTweaks?: { <clip>: { <spec key>: value } },      -- shallow; `scale: { root, spine, head, tail, legs, arms }` damps groups
  extraClips?: { <clip>: <full spec> } }               -- wins over styles
```

- `rigid` boxes keep a shell, horn crown or back growth from folding with the limbs under it: heat weights spread a mushroom cap across every leg below it. Changing `rigid` needs `all <id>`; `clips` refuses while `work/<id>/rigkit/rigid.json` is stale.
- `glow` bakes a per-vertex `_GLOW` mask at `pack` (1 inside any box, fading over `soft`; 1 everywhere without boxes) and puts `color`/`strength`/`warm`/`bright`/`steady` in the mesh extras. `src/creature-glow.js` adds `color × strength × mask × flicker` to the emissive. `warm` keys it on hue, `(r-b)/r` from 0.45 to 0.75, so even dim rust-orange cracks glow and the dark skin between them does not; `bright` keys it on pale albedo (linear 0.06-0.14, tuned on the Rememberer's eyes, which the 512 bake blurs to grey under 0.2) so eyes glow inside a whole-head box; `violet` keys it on violet texels (geodlet's cracks); `steady` drops the flicker. Two sines per fragment, no light and no bloom pass, so it costs only while that mesh is on screen; not yet profiled on Quest. A TRELLIS texture often drops painted flames (pyrefox) or blurs cracks to blotches (cinderbog), so boxes over the part are the reliable path. Repack only, no rebind. Only the clips and review pages call `applyGlow` so far; a game renderer must call it on every material a glowing puppet draws through (both dissolve copies too, after the world's lighting patch), feed `glowTime` from the game clock, keep `_glow` on every LOD tier, and pre-compile the glow programs at load.
- Set `faceYaw` from a front-view idle (`clips <id> idle --sheet --view front`); the head-joint tip says nothing about where the mesh's muzzle points.

- Exactly one joint has `parent: null`; it is the root that clips translate and pitch.
- `mirror: true` on a `.L` joint generates its `.R` twin at -z. A `.L` joint must have z < 0. When the mesh is asymmetric (mid-stride), write both `.L` and `.R` joints without `mirror: true`, and still give the leg its `mirror` id.
- `tip` sets where a chain-end bone points; without it the bone continues its parent's direction for 3 cm.
- A clip name `plan/name` borrows from another plan's library; the creature's own `plan` is used otherwise.
- Do not add a second root, and give every joint a distinct name.

## Plans and their libraries

| plan | chains it reads | library clips |
|---|---|---|
| quadruped | spine, head, tail, legs frontLeft/hindLeft (+ mirrors) | idle walk trot run bound hop alert sit dig eat-down eat-loop eat-up dead sleep-in sleep-idle attack flinch |
| wyvern | as quadruped but only hind legs, plus `arms` and `wings` | idle walk run alert sit eat fly sleep-in sleep-idle attack flinch |
| bird | hind legs and wings | idle walk run peck fidget sit fly sleep-in sleep-idle attack flinch |
| insect | legs leg1Left..leg3Left (+ mirrors), spine, head; tail optional | idle walk run eat sleep-in sleep-idle attack flinch |
| spider | legs leg1..leg4, `arms` as chelicerae/pincers | idle walk run alert eat sleep-in sleep-idle attack flinch |
| serpent | head forward of the root, body as `tail` | idle slither eat sleep-in sleep-idle attack flinch |
| fish | as serpent, fins as `wings` | idle swim dart eat sleep-in sleep-idle attack flinch |
| flyer | spine/head/tail, wings, no legs | fly glide eat sleep-in sleep-idle attack flinch |
| floater | root bell, `tail`, side chains as `wings` | drift pulse eat sleep-in sleep-idle attack flinch |
| stalk | a rooted plant or polyp: `spine` up from the base, head, optional wings as fronds | sway lunge |

Every plan but stalk has the battle pair, listed on every rigged creature. Both start and end at rest at the plan's idle crouch so they cut from idle. **`attack` is in place**: the game moves the creature to its target, so no foot leaves its spot and any lunge is a lean over planted feet (legless plans reach about 0.18 and come back). Motion is big -- a full rear, a strike through the target, a worry. **`flinch` is shoved back with its feet skidding** (`skids: true` exempts SLIDE), drops into a hard wince, and steps or drifts back to its rest spots.

Every creature also lists an eat (birds `peck`) and the sleep pair: `sleep-in` folds down one way (`loops: false`, `chainsTo: "sleep-idle"`) and `sleep-idle` breathes on its last pose for as long as the creature sleeps; the game plays `sleep-in` backwards to get up. A tweak on one goes on both. `quadruped/lie`, `wyvern/lie` and `spider/rest` stay in the library only for the shipped dragon, spider and wildlife assets.

`rippleSwing` and `rippleLift` (radians) swing the `ripple` legs fore-aft and lift them on the forward stroke, `rippleFreq` strokes per clip, `rippleWaves` waves along the body, sides half a cycle apart (`rigs/rootcrawler.json` sets them on `slither`; candidate pose clips take the same keys). A chain turns at its first joint only, so a feeler that whips lists each joint as a chain of its own (`rigs/blindclaw.json`). Newer gait keys: `wingLevel` (0..1) swings each wing toward horizontal before the beat, `wingRoll` (radians) then pitches it about the lateral axis so a wing bound facing forward like a sail lies flat (+ brings the upper edge forward; the sign depends on whether the bones run along the top or bottom edge, so judge it on a top-view sheet, and level first or a raised wing's rise turns into forward sweep), `legDangle` swings airborne legs (`dangleFreq` times per clip, default the wingbeat; a slow dangle is a long clip holding several beats), `tailYaw` swings a tail modelled curled to one side back behind, and `pathAmp`/`pathWaves`/`pathTravel`/`pathSway` lay a serpent on a travelling S (`bodyPath` in `anim/gait.mjs`; a pose spec takes `bodyPath: true` with `tail: { wave, phase }`). Without the path a bent chain rotates in place and the body polishes the floor in a circle.

The attack is chosen by anatomy -- one per creature -- through `styles: { attack }`:

| style | motion | creatures |
|---|---|---|
| quadruped default | gather, bite with the head driven down, shake | canids, cats, crocs, toads, most others |
| quadruped `ram` | head down, drive, toss the horns up | sproutfawn bowerstag thornking cragkid ironhorn shagcalf rimehorn bristlet ironhide bergtusk dromling saltdromad whiteout mycelid hoarfather |
| quadruped `maul` | rear, rake down with the forelimbs | grovebearer bloomsloth |
| quadruped `slash` | rear high, forelegs slash far forward and down, head held clear | tunnelkit deepdelver |
| quadruped `claw` | rock back, rake one forepaw then the other | pallid |
| quadruped `grab` | rear, close both forelegs round the target as the jaws bite | rimebear |
| wyvern `clawcross` | jointed `arms` (shoulder/elbow/wrist) come up forward, rake across left then right, spine yawing into each | mawgarden strider gulletbloom |
| quadruped `rear` | rock back, forelimbs lift wide and slash in together, twice | strangler |
| quadruped `tail` | swing the tail club through the target | avalanche kilnback |
| quadruped `stomp` | rear and slam the forefeet | wellshell geodlet amethrone fallback quartzling prismwalker lightdrinker pebblekin |
| insect default | rear high on the hind pair, front legs flailing, a small hop, slam and bite | beetles, grubs, puffcap, capstalker |
| insect `ram` | horns lowered to a lance, drive, toss | tuskbeetle sunscarab emberwick |
| insect `scythe` | cock the scythe `arms` high, slash down twice | shardreaper |
| spider default | threat-rear, front legs and arms high, strike and worry | spiders, crabs, crayfish |
| spider `sting` | claws open, lunge, tail stabs over the back twice | glassclaw stinglet |
| spider `pincer` | pincers reach forward wide open and clamp together | geodeclaw |
| spider `pounce` | legs coil, spring with the front pair reaching out | silkling |
| floater, flyer `grab` | tip back, tentacles open wide, wrap round and squeeze | icewisp lumenbell |
| wyvern, bird, serpent, fish, flyer, floater | rear or coil back, strike, worry, return | all on that plan |

The `human` plan is the peoples' A-pose skeleton (`rigs/human-male-a.json` and the other peoples picks listed in workstream `design/pocket/workstreams/peoples.md`); do not use it for creatures. A people's body may extend it without leaving the plan: a `tail` chain under Pelvis, a 4-joint digitigrade leg (the gait IK solves any length), or extra bones after Hand, which share the arm's `curl`. A tail needs lift keys of its own in the poses that lower the root, since the library's have none (`extraClips` copies, as on `rigs/mirefolk-male-a.json`). Its library (idle, walk, run, talk-*, sit, lie, ride...) is tuned on Tripo's arm rest, an elbow 40° bent and the upper arm 30° out, so a straight-armed rest gives each arm a `neutral` handle set added under every frame. Its lower tiers take their weights from the top tier by nearest-surface transfer instead of their own heat bind, so an LOD switch doesn't pop. A person's tiers come from `work/<id>/state.json` when `work/batch-remesh.json` doesn't list the id; once the adaptive LOD0 is installed there is one tier and nothing to transfer.

**Choosing a plan** follows the roster's look (`design/pocket/creatures/roster.md`), not the name:
- Six legs: insect (bowerstag, thornking, saltdromad and dromling are six-legged). A six-legged grazer or hunter can borrow `quadruped/alert` and `quadruped/eat-down`/`eat-loop`/`eat-up`; those poses build on an insect rig.
- Eight legs or pincer-and-leg crabs: spider, with claws as `arms`.
- Two legs plus forelimbs, and four-armed bodies (gravelfist): wyvern, with the extra arm pair bound to the chest. Without wings, leave `fly` out. A body that walks on its forelimbs is a quadruped even with a second arm pair (rimebear; the chest pair stays bound but unanimated).
- Root-legged walking plants (pitcherjaw, gulletbloom): insect or quadruped on their root clusters. Rooted ones that never walk: stalk.
- Extra heads (sandhydra three, cinderhound two, Sunwake/Solarch two): the main head in `head`; each extra neck is a chain hung off the chest and listed nowhere, so it rides the spine. Six wings (nightvane, fevercloud, petalwyrm): the biggest pair in `wings`, the others parented to the chest.
- A swarm or school forming one shape (cutterswarm, glintshoal): one root plus a short tail chain and the floater library; nothing finer.
- Knuckle-walkers (grovebearer) are quadrupeds; dripfang hangs, so stalk with its spine pointing down; dustdevil is a lizard (quadruped) inside its column.

## Tuning

`all` prints per clip: `slide` (planted-foot skating), `sink`, `float`, `ik` stance/swing residual and `loop`, and flags the faults `scripts/check-anim.mjs` fails on (`footFaults` in `anim/build.mjs`): SLIDE over 3 mm (15 mm in a pose), IK over 3 mm, SINK over 2 mm, FLOAT over 6 mm, NO-LOOP. A clean rig prints no flags. A flagged gait almost always means the legs are too short for the library stride: add `clipTweaks: { walk: { stride: <smaller> , crouch: <bigger> } }` and rerun that clip. A crouch of 0.03-0.08 gives the IK room; try the crouch before shrinking the stride further. A battle clip that overreaches takes `clipTweaks: { attack: { scale: { root: 0.4-0.7 } } }`.

Pose clips (`kind: "pose"`) use absolute offsets in metres, sized for big creatures. When one sinks a small creature, copy the library spec into `extraClips` under the same name, scale every `root.lift` to the creature's hip height, and rewrite its `note`; a chained pair (the sleep pair) moves together, sleep-in's last pose equal to sleep-idle's first. A spec `{ "reverses": "<clip>" }` is that pose clip played backwards (the human `-out` clips), and it reverses the creature's own `extraClips` copy when there is one, so it needs no copy of its own.

An arm that forks past the wrist names the second branch in its `twin` (one joint per joint past the wrist in `chain`), and both branches take the same share of `curl` (`anim/arm.mjs`; `rigs/rememberers-female-e.json`).

**The diagnostics only measure feet.** A legless rig always reads 0.0; look at its sheets for the body dipping through the ground line. Root pitch swings everything behind the root, so a coiled or folded body needs small root angles.

A warning that a bone has no vertices at the 500 tier is harmless.

## Candidate clips

`node tools/creatures/oh/oh.mjs` solves a second set of clips for each creature with OpenHeroes' solver, packed in `work/<id>/oh.glb` as `oh_*` clips. `models.html#<id>` gathers a move's current clip and its candidates in one cell, which opens `models.html#<id>/<slot>` with each on its own, with a "shared" badge on any clip whose library spec other creatures play unchanged, which opens a list of links to them. They wait for Topher's approval, creature by creature.

**Approving a creature** is adding `ships` to its recipe: `ship-roster.mjs` then fills each game state from its `oh_*` slots, and a state with several (`oh_attack`, `oh_attack2`) becomes a pool the game draws from at random (`pools` in `roster.json`, `pickClip` in `src/pocket/posture.js`). `idle` is the only loop that may have a pool: a creature picks afresh each time it comes to a stand (`idleClip`). `ships: { "fly": ["fly"] }` names a state's clips outright, which is how an old clip is kept. `candidates: ["oh_attack2"]` names slots an approved creature has yet to choose between: the page shows them and the game leaves them out. A state with no candidate keeps its old clip. **An approval carries**: add the library clips Topher approved to `oh/approved.json`, and every other creature with one in a slot plays it in that state, tuned to its body or not; its `own` clips and unlisted ones stay candidates. A state with no clip of its own borrows another state's, whichever clip that one plays now: no sleep or alert plays the idle, no run the walk sped up or, for a bird that can fly, the fly. A four-legged swimmer has `oh_swim` and `oh_swimidle` (states `swim`, `swim-idle`), which the renderer plays for its moving and standing loops while the creature lives in water (`c.swims`, `AFLOAT` in `wild-creatures.js`). A hoverer has a `hover` state, its battle idle: `oh_hover`, else the idle if it is approved, else its fly. Every creature, approved or not, ships its `oh_knockdown*`, since a beaten creature plays it; the ship tool records the moment it lies stillest (`lies`), and the game holds that frame for `LIE_S`.

`tools/creatures/oh/creatures/<id>.json` names each slot's library clip (`clips`, with `tweaks`) or gives it whole (`own`). Every creature must have `oh_idle oh_attack oh_flinch oh_knockdown` and an `oh_walk`, or an `oh_fly` if it cannot walk (lumenbell); a trailing number marks an alternative (`oh_attack2`). A knockdown is down by a quarter of its length and stays down until 45% of it (`DOWN` in `ship-roster.mjs`). The library is `tools/creatures/oh/clips/`, the handles are listed at the head of `oh/solver/pose.ts`, and `build` prints the faults: feet as above, plus UNDER (body below ground), CUTS (a limb through the body; noisy, judge by eye), ENDS (a one-shot that does not end where it began), STANCE (an attack, flinch or knockdown that begins or ends off the creature's fighting stance), STILL (an idle that barely moves) and FROZEN (no point of the skin visibly moves for a stretch: give a held pose a drift or a weak stir, and a sleep loop keys between its breaths).

Which lying-down clip suits which quadruped: `curl` for dog-, cat- and rodent-like mammals, `hoof-sleep` (feet tucked under) for hoofed ones, `side-sleep` for a piglet, `heavy-curl` for bulky bodies `low-curl` (a C, tail round) for sprawling ones and `low-sleep` (chin down) for toads; a serpent takes `sleep-coil`, a spiderlike `spider/sleep`; a hoofed one is knocked onto its side (`odd-knockdown-side`) and keeps its old alert, since `lookout` is too birdlike for it.

What this solver has over `anim/`: `flow` runs the motion through its keys instead of stopping at each, `hit` keys land as impacts, and `fit.limp` rests a fallen body on its own skin. `fit.lies` lays a sleeper's hips and chest flush on the ground, whatever its build: `"belly"` leaves the head to the clip, `"chin"` rests it too, on its cheek where the neck can turn, muzzle level rather than buried; it draws up wings that would hang through the ground, and `fit.shut` folds them against the flanks. `fit.eats` brings the jaw to the ground at the clip's lowest point and holds the snout to `ROOTS` of the head's length below it; a long flat head takes `low-eat`, which stays level, and a crab with its face in its shell `spider/pick`, which feeds by pincer. `scripts/check-anim-ground.mjs` fails on a grazing or sleeping head left in the air. `rears` lifts a serpent's front off a body that stays put. A gait's `undulate` bends the body side to side with the steps, and `stepOut` swings the feet out. A body on arms that are not `legs` (mawgarden, pitcherjaw) cannot fold them, so it dozes slumped with `fit: {}`. A bird that lands, or a winged beast, rests with its wings folded, and in flight `wingFlat` lays them level and straight out to the side however they were bound, `wingTips` moves the beat from the shoulders to the outer joints, and `wingReach` stretches a small wing longer; `wingRoll` pitches one that still needs it: `fold` on a wing in `rigs/<id>.json` sets the rest pose every clip starts from (`oh/fold-wings.mjs` fits it).

## Rules for parallel rigging

- Edit only `tools/creatures/rigs/<id>.json` for your own ids. Never edit the clip libraries, the kit, or another creature's file. Report a kit problem instead of working around it in code.
- No git commands.
- Wrap each `all` or `view` in the memory watchdog (the wrapper path comes with the assignment).
- Report per creature in one line: plan, clips, and anything that is off.
