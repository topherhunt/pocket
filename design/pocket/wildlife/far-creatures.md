# Far creatures that move

Proposal; a ten-creature trial page exists ("The trial"), nothing is in the game. Today a creature is its own animated mesh up close and one still side-view card past that ([renderer.md](renderer.md) "Drawing"). Topher's complaint: you are often in the wilds with creatures all round you, most of them cards, and a deer that glides over the ground with still legs, or never shows its face when it turns to you, breaks the sense that it is real. Objects and plants keep their cards, which are convincing.

## Where it shows

A 1.1 m creature (the roster's median) is a mesh to about 20 m and a card to about 79 m. By estimate it stands about 50 pixels tall on the Quest 2 at the swap and 13 where it vanishes, so moving legs matter most in the near half of that band.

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

One InstancedMesh whose geometry is 32 loose, identical quads. An instance is one creature. For each quad the vertex shader looks up a row for (species, quad): the two joints it runs between, its width, its pictures, and how it faces. It reads both joints' poses and places the quad. A species with fewer parts collapses the spare quads to nothing.

**No body plans are needed, because the shared mesh has no shape.** Shape is table data: a serpent is a chain of segments, a winged quadruped is a quadruped with more rows. All share the one draw. A second pool would only save spare quads: the trial's ten bodies use 11 to 28 of the 32.

**How a part faces:**

- **Limbs and body segments** turn about their own bone to face the eye, with four pictures round it.
- **Wings, fins and other sheets do not turn** (Topher, 2026-12-22): they stay at the angle their bones give them, with a picture on each side. Seen exactly edge-on they thin to a line, as a real wing nearly does.
- **Heads** turn about their own upright, with eight pictures round and one each for top and underside.
- **Torsos** also carry a front and a back picture on a quad across the bone, for when the bone points at the eye.

**It plays the real clips.** Every roster creature's animation is already in one shared pose texture (`anim.bin`), and the marionette reads the same texels as the mesh, so it is in step with it at the swap with no second animation set.

**Cost.** One more draw. At the 160-creature limit, 160 x 32 quads is 10,240 triangles, spare ones included. Pictures are the real cost: over the trial's ten, a species averages 15 parts and 65 pictures (four per turning part, two per sheet, ten per head, two more per torso or body segment), so about 9,600 for 149 forms. At 32 px that is about 53 MB on the GPU uncompressed with mips, against 13 MB for the creatures' cards now, and about 3 MB to download as WebP. Compressed on the GPU at 8 bits a texel (ASTC 4x4) it is about 13 MB. Square tiles waste about 38% outside each part's rectangle, which tight packing would recover. The pictures must be packed many to a layer in any case, since the count is far past any array's layer limit, and the CPU copy freed after upload. 32 px is enough: at the swap the median part spans 11 to 21 pixels, and only the jelly's are mostly larger than 32. Frame cost on the Quest 2 is not measured.

**It may save draws.** Each species near you is a draw of its own. If the marionette passes for the mesh closer in than the card does, meshes can hand over sooner.

**The bake** needs no art. A script gives each triangle of the LOD0 to a part by its strongest joint, then photographs each part alone.

## Angled cards (fallback)

More pictures do not split the pool: SharedCards picks a layer per instance, whatever the count. The limits are layers per array (WebGL2 promises only 256, the Quest 2's own figure is not yet read, and `MAX_PICTURES` is 2048) and memory. Five angles of 149 forms is 745 pictures, about 63 MB on the GPU and as much again on the CPU. Four 64 px angles packed into the layer each creature already has cost nothing more, and 64 px is about what the swap needs.

## The trial

`tmp/marionette/index.html` on the dev server: ten creatures (stag, four-armed golem, winged biped, bird, snake, 35-legged crawler, spider, six-winged flier, ray, jelly), each as mesh, marionette, today's card and an eight-angle still card, at headset pixel size; and a meadow of 90 wandering ones. All ten marionettes draw in one call.

Outline match with the mesh in the walk clip (shared pixels over all pixels covered), 50 px tall:

| seen from | marionette | today's card | eight-angle card |
|---|---|---|---|
| 8 degrees up, 16 headings | 79% | 43% | 56% |
| 40 degrees up, 12 headings | 77% | 31% | 41% |

- **Best:** golem (89%), bird, snake, spider. The lowest, the crawler, is 72%, still above any still card.
- **Weak:** the jelly's attack, where its curtains swing across the bell and show their dark insides; the stag's neck and shoulders, which look patchy; the ray edge-on. Up close every one shows seams, so it cannot replace the mesh near you.
- **Not known:** Quest frame cost, and whether the change of picture as a creature turns is noticeable, which is for Topher's eye.

If he approves it: the bake for every roster form with a sheet to review, light, glow and tint matched to the mesh (corrupted and marked creatures included), then the game behind a switch, measured on the headset. A body that fails keeps a still card.

## Open, for Topher

- Does the marionette **replace** the creature's card out to where it vanishes (still two tiers, and simplest), or sit between mesh and card (three)? Recommended: replace it, unless the parts shimmer when tiny.
- Do people get one too? They use another pose format (`src/v2/render/baked-puppet.js`), so it would be a second step.
