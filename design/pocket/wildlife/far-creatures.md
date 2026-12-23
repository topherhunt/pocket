# Far creatures that move

**Every being that moves, creature or person of any people, is to be a marionette past its mesh, all the way out to where it vanishes, with no still card** (Topher, 2026-12-22). The trial has ten creatures and all nine people, and models.html shows the marionette of every form and person beside its LOD0 (`src/models-marionette.js`); the headset test is built and waits for its phase, and nothing is in the game. Today a creature is its own animated mesh up close and one still side-view card past that ([renderer.md](renderer.md) "Drawing"); a person is a mesh to 70 m and then nothing at all (`SHOW_M`, `src/game/world/people.js`). Topher's complaint: you are often in the wilds with creatures all round you, most of them cards, and a deer that glides over the ground with still legs, or never shows its face when it turns to you, breaks the sense that it is real. Objects and plants keep their cards, which are convincing.

## Where it shows

**The rule, for creatures and people alike** (Topher, 2026-12-23): a being is its mesh to 8 m + 12 x its size, at most 60 m, then a marionette to three times that distance, then nothing. Size is the longest dimension as drawn, with level growth and any other scale in it. The trial pages use it (`swapM`, `goneM` in `stage.js`); the game keeps its own distances until the marionettes go in. Pixel heights are estimates for the Quest 2:

| Size | Swaps at | Vanishes at | Creature vanishes today |
|---|---|---|---|
| 0.3 m | 12 m, 22 px | 35 m, 7 px | 22 m |
| 1.1 m, the roster's median | 21 m, 45 px | 64 m, 15 px | 79 m |
| 1.8 m, a person | 30 m, 52 px | 89 m, 17 px | 130 m (a person, 70 m) |
| 4.2 m, the largest at level 1 | 58 m, 62 px | 175 m, 21 px | 210 m |
| 10.4 m, the largest at level 100 in an uncleared zone | 60 m, 149 px | 180 m, 50 px | 210 m |

**Every change dithers over 0.35 s** (Topher, 2026-12-23), as in Aurora (`aurora-game/src/v2/render/puppet.js`): the timer starts when the line is crossed and runs whether or not anyone moves on. Mesh and marionette keep opposite pixels of one screen-space noise, so together they cover each pixel once; appearing and vanishing are one half alone. Turning back mid-way runs the same dissolve backwards. Coming nearer, a being changes at 0.9 of the distance, so one standing on a line does not flicker. Meshes mid-dissolve draw from a second pool, because a shader that discards is slower and settled meshes should not pay for it: one more draw per species while it lasts. In the game, a teleport should cut rather than dissolve, as Aurora's does.

**Every creature drawn is a live one**, to where it vanishes. Most can snooze: play their clip and follow their path, deciding something only now and then. Until a trace shows it costs too much, choose the fuller field (Topher, 2026-12-23). Three things in the game stand in the way of that:

- `WildWorld` (`src/pocket/wild-world.js`) steps every creature it holds every frame; nothing snoozes.
- It holds groups to 170 m (`WILD.radius`), short of the 175 to 180 m where the largest vanish.
- At most 160 creatures are drawn (`DRAW.max`), nearest first.

The cull distance alone does not fill a field. Creatures of about 1 to 4 m vanish nearer than their cards do today, so how full the distance looks rests on the spawn density ([spawn.md](spawn.md) "Open questions").

The card is a `heading` picture: a side view that turns toward the eye but never past 45 degrees. It does not vanish head-on; it shows a slanted side view instead, so a creature walking straight at you seems to walk past you.

## The options

| option | draws | what it gives | what is wrong with it |
|---|---|---|---|
| Body-plan meshes: a few shared low-poly or blocky bodies, each creature's skin painted on | one per plan | moves, turns properly | plans are combinations, not categories: wings, head shapes and antlers do not fit, and a bad fit looks worse than the card |
| Modules: a quadruped base, a wings module and so on, socketed together | one per kind of module | mixes freely | every module is a draw; module shapes are still shared, so heads still do not fit |
| **Marionette:** one camera-facing cutout per body part | **one for every creature** | moves, turns, keeps each creature's own outline | needs a new bake; seams at the joints; the most texture; bodies that bend as one sheet fall apart |
| Angled cards: front, front quarter, back quarter, back, perhaps top | none added (same pool) | reads the right way round | does not move; the picture pops as it turns; more texture |

**Sockets, for the modules row.** Attaching an object to a bone in three.js is CPU work: a matrix or two per attached thing per frame, then an upload. Here the poses are already in a texture on the GPU, so a module's vertex shader could read its bone's pose for a few texture fetches a vertex and no CPU work. The cost of modules is their draws, about 0.12 ms each on the Quest 2 (`_notes/perf-ledger.md`).

## The marionette (recommended)

How it works step by step, written to be reused in other apps: [../../techniques/marionette-impostors.md](../../techniques/marionette-impostors.md).

One InstancedMesh whose geometry is 32 loose, identical quads. An instance is one creature. For each quad the vertex shader looks up a row for (species, quad): the two joints it runs between, its width, its pictures, and how it faces. It reads both joints' poses and places the quad. A species with fewer parts collapses the spare quads to nothing.

**No body plans are needed, because the shared mesh has no shape.** Shape is table data: a serpent is a chain of segments, a winged quadruped is a quadruped with more rows. All share the one draw. A second pool would only save spare quads: the trial's ten creatures use 11 to 28 of the 32, its people 12 to 20.

**How many quads.** 32 stays unless the performance tests show a problem (Topher, 2026-12-22). All 149 forms fit: the median needs 15; 89 fit in 16, 136 in 24, 148 in 28, and foxmoth takes all 32. A body that would need more keeps its ungrouped limbs whole instead of in two (`partsOf`), which only Pyrefox does: its ten tail fans take it from 35 to 25. A spare quad draws no pixels but still runs the vertex shader on its four corners, with 4 table fetches against about 13. If that matters: cap at 24 and merge parts on 13 forms, or split into pools of 16 and 32 for one more draw.

**How a part faces:**

- **Limbs and body segments** turn about their own bone to face the eye, with four pictures round it.
- **Wings, fins and other sheets do not turn** (Topher, 2026-12-22): they stay at the angle their bones give them, with a picture on each side. Seen exactly edge-on they thin to a line, as a real wing nearly does.
- **Heads** turn about their own upright, with eight pictures round and one each for top and underside.
- **Torsos** also carry a front and a back picture on a quad across the bone, for when the bone points at the eye.

**It plays the real clips.** Every roster creature's animation is already in one shared pose texture (`anim.bin`), and the marionette reads the same texels as the mesh, so it is in step with it at the swap with no second animation set.

**Cost.** One more draw. At the 160-creature limit, 160 x 32 quads is 10,240 triangles, spare ones included. Pictures are the real cost: over the trial's ten, a species averages 15 parts and 65 pictures (four per turning part, two per sheet, ten per head, two more per torso or body segment), and all 149 forms come to 9,492. At 32 px that is about 53 MB on the GPU uncompressed with mips, against 13 MB for the creatures' cards now, and about 3 MB to download as WebP. Compressed on the GPU at 8 bits a texel (ASTC 4x4) it is about 13 MB. The pictures of surface directions ("Light") add a quarter to each GPU figure, and a download not yet measured. Square tiles waste about 38% outside each part's rectangle, which tight packing would recover. The pictures must be packed many to a layer in any case, since the count is far past any array's layer limit, and the CPU copy freed after upload. 32 px is enough: at the swap the median part spans 11 to 21 pixels, and only the jelly's are mostly larger than 32. Frame cost on the Quest 2 is not measured ("The headset test").

**People** go in the same pool and the same draw. Their clips are sampled into the creatures' pose format, and their shared skeleton gives one list of parts: torso, head, two pieces an arm and a leg, and two more for a tail or each tentacle. **A look costs pictures:** every outfit is photographed again, in the same layout, and an instance adds its look's offset. A human's look is 48 pictures, so all 60 wardrobe skins come to 2,880: about 16 MB uncompressed at 32 px, 4 MB as ASTC. The nonhuman peoples take 48 to 80 a look, and the game rolls each one's colours individually, so the bake photographs a few looks of each and a far person wears the nearest.

**Light.** A far being must be as bright as its mesh in the same light (Topher, 2026-12-22). So each picture has a second one, half its width, of the mesh's surface directions, and the quad is lit by those: one more texture fetch a pixel. The trial stores directions again for every look, though they are the same for all of a body's looks; the bake should store them once. Mean brightness against the mesh, 50 px tall, over 6 headings and 6 suns:

| who, seen from | page's sun | range over the 6 suns | the existing still card, page's sun |
|---|---|---|---|
| creatures, 8 degrees up | 99% | 98 to 101% | 158% |
| creatures, 40 degrees up | 96% | 94 to 97% | |
| people, 8 degrees up | 99% | 93 to 103% | 165% |
| people, 40 degrees up | 94% | 89 to 99% | |

These are averages: single bodies stray further, the bonewardens (80 to 93% from 40 degrees up) and the jelly (83 to 94%) most. `__trial.light('puppet', 6, 50, 8, 'people')` in the page's console prints the table by body. The creatures' cards in the game today are lit as the still card here is, as if every point faced halfway between straight up and the viewer.

**It may save draws.** Each species near you is a draw of its own. If the marionette passes for the mesh closer in than the card does, meshes can hand over sooner.

**The bake** needs no art. A script gives each triangle of the LOD0 to a part by its strongest joint, then photographs each part alone.

## Angled cards (fallback)

More pictures do not split the pool: SharedCards picks a layer per instance, whatever the count. The limits are layers per array (WebGL2 promises only 256, the Quest 2's own figure is not yet read, and `MAX_PICTURES` is 2048) and memory. Five angles of 149 forms is 745 pictures, about 63 MB on the GPU and as much again on the CPU. Four 64 px angles packed into the layer each creature already has cost nothing more, and 64 px is about what the swap needs.

## The trial

`tools/creatures/marionette/index.html` on the dev server: ten creatures (stag, four-armed golem, winged biped, bird, snake, 35-legged crawler, spider, six-winged flier, ray, jelly), the nine people, and the two humans in six outfits each, all as mesh, marionette, still card and an eight-angle still card, at headset pixel size, unsmoothed as in the game (its renderer has antialiasing off); and a meadow of 90 creatures and 45 people. All the marionettes draw in one call.

Outline match with the mesh in the walk clip (shared pixels over all pixels covered), 50 px tall:

| who, seen from | marionette | still card | eight-angle card |
|---|---|---|---|
| creatures, 8 degrees up, 16 headings | 77% | 45% | 53% |
| creatures, 40 degrees up, 12 headings | 76% | 32% | 42% |
| people, 8 degrees up, 16 headings | 86% | 50% | 69% |
| people, 40 degrees up, 12 headings | 81% | 46% | 63% |

- **Best:** humans and golem (85 to 90%), bird, spider. The lowest, the crawler, is 66%, still above its still cards.
- **Weak:** the jelly's attack, where its curtains swing across the bell and show their dark insides; the stag's neck and shoulders, which look patchy; the ray edge-on. Up close every one shows seams, so it cannot replace the mesh near you.
- **Not known:** what only the headset can show, below.

Topher, 2026-12-22, on seeing it: "extremely impressive", "if it's performant on the quest 2, which we would still have to check, then this is fantastic".

## The headset test

Built, not yet run on a Quest. It answers: does it hold the frame rate, is 32 px sharp enough, how many pixels tall a creature really is at the swap, and does the change of picture as one turns show, to one eye or both.

1. `npm start`, headset on USB, `adb reverse tcp:6271 tcp:6271`, then `http://localhost:6271/tools/creatures/marionette/headset.html` in Quest Browser. The page lists the buttons.
2. **Look:** the creatures in pairs, mesh left and stand-in right, each at its own swap distance; A steps through 32 px, 64 px, the still card and the mesh, and the right stick brings them closer. B goes on to the people, then the meadow. The strip shows the real pixel height.
3. **Measure:** pull the trigger, look straight ahead and hold still for 90 seconds. It draws marionettes, still cards and meshes at 160 beings (the game's limit for creatures), 640 and 1,280, creatures and people mixed, forward and then in reverse. The big crowds are there because a cost that fits inside a frame does not show.
4. `node scripts/trace-report.mjs` prints the result.

**It passes** if 160 marionettes hold the display's rate with frame time to spare, which 640 holding it would show, and 32 px looks as good as 64 beside the mesh. The scene is nearly empty, so the cost inside the real game is measured again behind its switch.

After a pass: the bake for every roster form, and every people in every look, with a sheet to review, glow and tint matched to the mesh (corrupted and marked creatures included), then the game behind a switch, measured on the headset. A body that comes out badly has its parts fixed, not a still card.
