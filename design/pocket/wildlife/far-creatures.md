# Far creatures that move

**Every being that moves, creature or person of any people, is a marionette past its mesh, all the way out to where it vanishes, with no still card** (Topher, 2026-12-22). In the game this holds for every creature: wild ones, guardians, patrols, trainers' and her own ([renderer.md](renderer.md) "Drawing"), and for every NPC, human or not (`src/game/world/people.js`). The one exception is another player in co-op, whose body follows their real head and hands, not a clip: a mesh to 120 m (`PEER_DRAW_M`, `src/v2/render/avatar.js`). models.html shows the marionette of every form and person beside its LOD0 (`src/models-marionette.js`). None of it has been measured on a Quest 2 ("The headset test"). Topher's complaint about the still cards: you are often in the wilds with creatures all round you, and a deer that glides over the ground with still legs, or never shows its face when it turns to you, breaks the sense that it is real. Objects and plants keep their cards, which are convincing.

## Where it shows

**The rule** (Topher, 2026-12-23): a being is its mesh to 8 m + 12 x its size, at most 60 m, then a marionette, then nothing: past three times that distance for a creature, past 70 m for a person of any people (`PERSON_GONE_M`). Size is the longest dimension as drawn, with level growth and any other scale in it. The game and the trial pages share it (`swapM`, `goneM`, `longestM` in `src/v2/render/marionettes.js`). Pixel heights are estimates for the Quest 2:

| Size | Swaps at | Vanishes at |
|---|---|---|
| 0.3 m | 12 m, 22 px | 35 m, 7 px |
| 1.1 m, the roster's median | 21 m, 45 px | 64 m, 15 px |
| 1.8 m, a person | 30 m, 52 px | 70 m, 22 px |
| 4.2 m, the largest at level 1 | 58 m, 62 px | 175 m, 21 px |
| 10.4 m, the largest at level 100 in an uncleared zone | 60 m, 149 px | 180 m, 50 px |

**Every change dithers over 0.35 s** (Topher, 2026-12-23), as in Aurora (`aurora-game/src/v2/render/puppet.js`): the timer starts when the line is crossed and runs whether or not anyone moves on. Mesh and marionette keep opposite pixels of one screen-space noise, so together they cover each pixel once; appearing and vanishing are one half alone. Turning back mid-way runs the same dissolve backwards. Coming nearer, a being changes at 0.9 of the distance, so one standing on a line does not flicker. Meshes mid-dissolve draw from a second pool, because a shader that discards is slower and settled meshes should not pay for it: one more draw per species while it lasts. In the game a teleport cuts rather than dissolves, as Aurora's does, and so does a change out of view.

**Every creature drawn is a live one**, to where it vanishes. Most can snooze: play their clip and follow their path, deciding something only now and then. Until a trace shows it costs too much, choose the fuller field (Topher, 2026-12-23). Two things in the game stand in the way of that:

- `WildWorld` (`src/pocket/wild-world.js`) steps every creature it holds every frame; nothing snoozes.
- It holds groups to 170 m (`WILD.radius`), short of the 175 to 180 m where the largest vanish.

The cull distance alone does not fill a field: how full the distance looks rests on the spawn density ([spawn.md](spawn.md) "Open questions").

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

**Cost.** One more draw. At the 320-creature limit, 320 x 32 quads is 20,480 triangles, spare ones included. Pictures are the real cost: over the trial's ten, a species averages 15 parts and 65 pictures (four per turning part, two per sheet, ten per head, two more per torso or body segment), and all 149 forms come to 9,492. The peoples in all their looks bring the set to 14,712. At 32 px that is about 80 MB on the GPU uncompressed with mips, and 14 MB more for the pictures of surface directions ("Light"); the download is 9.5 MB, 3 MB of it the people's poses. Compressed on the GPU at 8 bits a texel (ASTC 4x4) the pictures would be about 23 MB in all. Pictures are packed 64 to a layer, 230 layers of the 256 WebGL2 promises, and the CPU copy is freed after upload. **Room is left for about 1,670 pictures**: some 26 more creatures or 34 more human skins. Past that the set needs a second array. Square tiles waste about 38% outside each part's rectangle, which tight packing would recover. 32 px is enough: at the swap the median part spans 11 to 21 pixels, and only the jelly's are mostly larger than 32. Frame cost on the Quest 2 is not measured ("The headset test").

**People** go in the same pool and the same draw. Their clips, all 27 of them, are sampled into the creatures' pose format at the roster's 12 frames a second (`poses.bin`), and their shared skeleton gives one list of parts: torso, head, two pieces an arm and a leg, and two more for a tail or each tentacle. **A look costs pictures:** every skin is photographed again, in the same layout, and an instance adds its look's offset. A human's look is 48 pictures, and all 60 wardrobe skins are in. The nonhuman peoples take 48 to 80 a look, and the game rolls each one's colours individually, so six looks of each are photographed: a far person wears the nearest (`lookGap`, each region counting by how much of the body it covers), tinted to the average colour of their own (`lookTint`). A person is a mesh only while one of the pool's puppets is free, and a marionette otherwise.

**Light.** A far being must be as bright as its mesh in the same light (Topher, 2026-12-22). So each picture has a second one, half its width, of the mesh's surface directions, and the quad is lit by those: one more texture fetch a pixel. Directions are stored once for each body, since all its looks share them. Mean brightness against the mesh, 50 px tall, over 6 headings and 6 suns:

| who, seen from | page's sun | range over the 6 suns | the existing still card, page's sun |
|---|---|---|---|
| creatures, 8 degrees up | 99% | 98 to 101% | 158% |
| creatures, 40 degrees up | 96% | 94 to 97% | |
| people, 8 degrees up | 99% | 93 to 103% | 165% |
| people, 40 degrees up | 94% | 89 to 99% | |

These are averages: single bodies stray further, the bonewardens (80 to 93% from 40 degrees up) and the jelly (83 to 94%) most. `__trial.light('puppet', 6, 50, 8, 'people')` in the page's console prints the table by body. 

**It may save draws.** Each species near you is a draw of its own. If the marionette passes for the mesh closer in than the card does, meshes can hand over sooner.

**Glow.** A glowing form's marionette glows with its mesh's colour, strength and flicker, where the mesh does: the mask is photographed with the surface directions.

## Shipping

`node tools/creatures/marionette/bake.mjs` makes the whole set, `public/creatures/marionettes/`, in about a minute: every roster form, and every people's mesh in every skin of its wardrobe (`public/creatures/skins/`). It needs no new art, only what already ships and `rigs.json`. It gives each triangle of the LOD0 to a part by its strongest joint, then photographs each part alone. Run it after anything that changes the roster, the rigs, a people's mesh, an NPC skin (after `scripts/skins/pack.mjs`), `marionette.js` or `people.js`; `scripts/check-marionettes.mjs` fails on a set made from anything else, and on a people or a skin without its marionette. A new people also needs its name in `PEOPLE` in `tools/creatures/marionette/people.js`.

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

Built, not yet run on a Quest. It waits until the whole game is polished and nominally ready to deliver, as every headset test does (Topher, 2026-12-23). It answers: does it hold the frame rate, is 32 px sharp enough, how many pixels tall a creature really is at the swap, and does the change of picture as one turns show, to one eye or both.

1. `npm start`, headset on USB, `adb reverse tcp:6271 tcp:6271`, then `http://localhost:6271/tools/creatures/marionette/headset.html` in Quest Browser. The page lists the buttons.
2. **Look:** the creatures in pairs, mesh left and stand-in right, each at its own swap distance; A steps through 32 px, 64 px, the still card and the mesh, and the right stick brings them closer. B goes on to the people, then the meadow. The strip shows the real pixel height.
3. **Measure:** pull the trigger, look straight ahead and hold still for 90 seconds. It draws marionettes, still cards and meshes at 160 beings (the game's limit for creatures), 640 and 1,280, creatures and people mixed, forward and then in reverse. The big crowds are there because a cost that fits inside a frame does not show.
4. `node scripts/trace-report.mjs` prints the result.

**It passes** if 160 marionettes hold the display's rate with frame time to spare, which 640 holding it would show, and 32 px looks as good as 64 beside the mesh. The scene is nearly empty, so the cost inside the real game is measured there too, three ways: marionettes, still cards, and nothing drawn ([../roadmap.md](../roadmap.md) "Performance testing").

Still to do whatever it says: a sheet to review the 149 creatures on. A body that comes out badly has its parts fixed, not a still card.
