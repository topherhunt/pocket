# Marionette impostors: a crowd of different animated creatures in one draw call

A portable write-up, meant to be lifted into other apps. It assumes three.js and WebGL2, but nothing in it depends on either. How this game plans to use it is in [../pocket/wildlife/far-creatures.md](../pocket/wildlife/far-creatures.md).

## The idea

Far from the camera, replace each skinned character with a paper puppet: one small flat picture per body part, each hung on the character's real bones and turned to face the camera. The puppet plays the real animation, turns properly, and keeps the character's own outline.

The trick that makes it cheap: **the shared mesh has no shape.** It is 32 loose, identical quads. Which bone a quad hangs on, how big it is, which picture it shows and how it turns are all rows in a table that the vertex shader reads. So a snake, a spider and a six-winged bird are the same geometry with different rows, and every creature of every species draws in **one instanced draw call**. No body plans, no mesh per species.

| instead of | what you get |
|---|---|
| a skinned mesh per species | one draw for all species, not one each |
| one still billboard | legs that walk, wings that beat, a face that turns to you |
| a billboard photographed from 8 angles | movement, and a truer outline as it turns |
| a flipbook of every animation frame from every angle | the pictures do not multiply by frames: new clips cost no pictures |

**Use it when** draw calls are your limit (mobile VR, WebGL), you have many different rigged species on screen, and they are small: here, about 50 pixels tall or less. **Do not use it** up close, where seams show at the joints, or for a crowd of one species, where a single instanced low-poly mesh is simpler and looks better.

**Status:** working in a desktop trial with ten very different creatures and nine people. Its frame cost on a Quest 2 has not been measured.

## What you need first

1. **Rigged, textured meshes** with joint weights.
2. **Poses in a texture.** Every clip of every species is baked into one float or half-float texture: two texels per joint per frame, a rotation quaternion and a translation, that carry a point from the rest pose to the animated one. Both the near mesh and the puppet read it, so there is no second animation set and no jump in the stride when one swaps for the other. Animation costs the CPU one number per creature: its frame position.
3. **A rough grouping of the joints** into spine, head, tail, legs, arms and wings. Most rigs already carry this in their joint names.

## Step 1: cut the body into parts

One rule serves every body (`partsOf`):

| joints | parts | how it faces |
|---|---|---|
| spine | one torso | round, plus end pictures |
| head chain | a head from the last joint, or the last two when there are three or more; a neck from the rest | head turns about the upright; neck is round |
| tail | one or two pieces; with no spine, the tail is the body and gets a part per joint | round |
| legs, arms | upper and lower | round |
| wings, fins | a piece per joint, fewer when there are many wings | flat: does not turn |
| a row of many tiny legs | a few flat panels, each on its middle leg's joint | flat |
| anything in no group | each chain is a limb, each lone joint a lump | round |

Bodies that share one skeleton can skip the rule and name their parts (`rig.parts`): people here are a torso, a head and two pieces per limb, 12 quads.

Then give each triangle to the part that owns one of its corners (the part with the most weight there). A triangle on a border goes to both, which overlaps them and hides the seam. The torso also keeps every triangle where it holds more than 8% of the weight, so that no hole opens where a limb was cut away.

**Decide flat or round from the shape, not the name.** Take the principal axes of the part's points: when the smallest spread is under about 0.3 of the middle one, the part is a sheet. This catches a curtain of tentacles rigged in a wing's slot, and a flat body such as a ray.

## Step 2: photograph each part

Draw each part alone, in its rest pose, unlit, with an orthographic camera, into a square tile. Record the rectangle it covers, measured from the joint, along the bone and across it.

| facing | pictures |
|---|---|
| round | 4, at quarter turns about the bone |
| ends (torso, body segments) | 2 more, looking along the bone from each end |
| flat | 2, one for each side |
| head | 10: 8 round the upright, 1 top, 1 underside |

Three details matter at this size:

- **Supersample 4x**, then average the colour over covered samples only, or the background darkens every edge.
- **Boost coverage** (x1.5) so that a leg half a pixel wide survives the alpha test.
- **Spread colour into the empty texels**, or mipmaps pull the background colour in.

All the tiles go into one texture array (or an atlas), so one draw can reach every picture.

## Step 3: the table

One row per (species, quad), 8 RGBA float texels wide:

| texel | xyz | w |
|---|---|---|
| 0 | start of the bone, A, at rest | joint that carries A |
| 1 | end of the bone, B, at rest | joint that carries B |
| 2 | reference direction: which way picture 0 faced (for ends: which way is up) | mode: 0 unused, 1 round, 2 end, 3 flat, 5 head |
| 3 to 6 | up to four rectangles, `(along0, along1, across0, across1)` | |
| 7 | first picture, bone length at rest, depth offset | body size (negative on a head, whose end and side pictures take turns) |

An instance carries only its matrix, its species, the look it wears, its share of a swap (step 6), and its clip: first texel, frame count, frame position, joint count.

**Skins and outfits** need no new rows. Photograph each look with exactly the framing of the first, so that every look's pictures are one block in the same order, and add `look x block length` to the picture number. A look costs pictures, never a draw call.

## Step 4: the vertex shader

`position.xy` is the quad's corner, 0 to 1, and `position.z` is the quad's number. Work in the creature's own space. Shortened from the working code:

```glsl
vec4 row( int c ) { return texelFetch( uTable, ivec2( c, species * 32 + quad ), 0 ); }

if ( mode == 0 ) { /* unused: every corner at one point, so nothing is drawn */ }

vec3 eye = inverse( instance ) * cameraPosition;
vec3 A = rotate( qA, restA ) + tA;   // qA, tA: joint A's pose, mixed between two frames
vec3 B = rotate( qB, restB ) + tB;

// ROUND: runs down its bone and spins about it to face the eye.
vec3 up = normalize( B - A );
vec3 e  = eye - 0.5 * ( A + B );
vec3 n  = normalize( e - up * dot( e, up ) );
vec3 r0 = rotate( qA, reference );  r0 = normalize( r0 - up * dot( r0, up ) );
vec2 az = vec2( dot( n, r0 ), dot( n, cross( up, r0 ) ) );       // where the eye is, round the bone
int view = abs( az.x ) >= abs( az.y ) ? ( az.x > 0. ? 0 : 2 ) : ( az.y > 0. ? 1 : 3 );
vec4 rect = row( 3 + view );
vec3 p = A + up * mix( rect.x, rect.y, corner.y ) * length( B - A ) / restLength
           + cross( up, n ) * mix( rect.z, rect.w, corner.x );
```

The other modes are small changes to that:

- **Head:** the same, with the "bone" being the head's own upright and 8 views, `round( atan( az.y, az.x ) / 45 degrees )`. Without this a face looks flat and antlers vanish.
- **End:** a quad square across the bone, shown only when the eye looks nearly along it. Without it, a body walking straight at you collapses to a sliver.
- **Flat:** never turned to the eye. The two edges are carried rigidly by joints A and B, so a wing bends at its joint, and the side facing the eye picks the picture. A wing turned to face you stops looking like a wing.

**Pick the view from the joint's current rotation**, not from the creature's heading. Then a leg that twists shows its other side by itself.

## Step 5: depth and light

- **Depth:** a flat card through the middle of a round part lets the parts behind it poke out. Move the depth, not the picture: compute `gl_Position` as normal, then replace its z with that of the same point pulled toward the eye by the part's own radius, plus a small fixed order (tail, torso, limbs, neck, head) to stop ties flickering. Cap the radius on thin limbs.

  ```glsl
  vec4 f = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( p + normalize( eye - p ) * depthOffset, 1.0 );
  gl_Position.z = f.z / f.w * gl_Position.w;
  ```

- **Light:** photograph the surface normals too, in the picture's own frame (right, up, toward the camera), and light the quad with those, or the puppet will not be as bright as the mesh. Made-up normals can match under one sun but not the next: a soft-blob normal here was 23 to 41% too bright under one sun and 3% too dark under another. Half the picture's width is enough.

  ```glsl
  // vertex: vUp and vOut are the quad's up and n, in view space, flat
  vec3 b = texture( normals, vec3( uv, layer ) ).xyz * 2.0 - 1.0;
  vec3 normal = normalize( cross( vUp, vOut ) * b.x + vUp * b.y + vOut * b.z );
  ```

  Normalize after sampling: the shortened average of a curved patch came out 10% dark. And shrink the colour pictures in linear light, since averaging sRGB bytes loses another 4%.
- **Alpha test, not blending:** nothing to sort, and everything stays in one draw.

## Step 6: the swap

Dither between mesh and puppet over a set time (0.35 s here), rather than popping or fading by distance: a being that stops inside a distance band would stay half-dissolved. Give each instance a signed share: `f` for the mesh, `f - 1` for the puppet, 1 for solid. Both test the same screen-space noise from opposite ends, so each pixel comes from exactly one of them.

```glsl
if ( share < 1.0 ) {
  float t = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  if ( share < 0.0 ) t = 1.0 - t;
  if ( abs( share ) <= t ) discard;
}
```

- **Appearing and vanishing** are one half with no partner.
- **Keep each side's sign fixed**, mesh positive and puppet negative, whichever way the swap runs. Then turning back mid-way (`p = 1 - p`) continues the same pattern instead of flipping it.
- **Return at a nearer line** than you left by (0.9 here), or a being on the line flickers.
- **Sample textures before the discard**, so mip selection stays defined.
- **Draw settled meshes with a material that has no `discard`**, which can cost a tiled mobile GPU its early depth test. The puppet already has an alpha test, so its dissolve adds almost nothing.

## Costs

| | per creature | this game |
|---|---|---|
| draw calls | none | 1 for all |
| triangles | 64, unused quads included | 10,240 for 160 creatures |
| texture fetches | about 13 per vertex, 128 vertices; 2 per pixel | |
| CPU | write one matrix and seven numbers | |
| pictures | about 65 per species, over 15 parts | 9,492 for 149 species |
| picture memory at 32 px | about 0.35 MB per species, uncompressed with mipmaps | about 53 MB, or about 13 MB as ASTC 4x4; normals add a quarter |

**Picture memory is the real price**, and it grows with species and their looks, not with creatures or clips. A tile need only match the size of a part on screen: at the swap distance the median part here covers 11 to 21 pixels, so 32 px is enough.

## How well it works

How closely the outline matches the real mesh's (shared pixels over all pixels covered), walking, 50 px tall:

| seen from | marionette | one side-view billboard | billboard from 8 angles |
|---|---|---|---|
| ten creatures, 8 degrees up | 77% | 45% | 53% |
| ten creatures, 40 degrees up | 76% | 32% | 42% |
| nine people, 8 degrees up | 86% | 50% | 69% |
| nine people, 40 degrees up | 81% | 46% | 63% |

- **Best:** bodies made of distinct solid parts, such as a person, a golem, a bird or a spider.
- **Worst:** a body that bends as one sheet. A jellyfish's attack falls apart, a many-legged crawler is the weakest walker (66%), and a flat ray thins to a line edge-on.
- **To watch in VR:** each eye picks its own picture, so near a boundary the two eyes can briefly disagree. Not yet looked at in a headset.

## Traps

- **An array texture has a layer limit.** WebGL2 promises only 256. Past a few species, pack many tiles into each layer.
- **Turn off frustum culling** on the shared mesh. Its bounding box means nothing, so cull per creature on the CPU before adding it.
- **Upload only the instances in use** each frame, not the whole buffer.
- **Match smoothing when you judge it.** With antialiasing on, a desktop preview flatters it; compare at the real pixel size, unsmoothed, beside the real mesh.
- **Test on wildly different bodies first.** Rules tuned on quadrupeds break on a snake with no legs or a jelly with no head.

## Moving it to another app

Working code: `src/v2/render/marionettes.js` draws them, `tools/creatures/marionette/` makes them. To see it, run the dev server and open `http://localhost:6271/tools/creatures/marionette/index.html`.

- **Take `marionettes.js`** (the table, the shader, the pool, the distances and the dissolve) **and `marionette.js`** (the part rule and the photographing). Each frame: `begin()`, `put( species, matrix, clip, { look, fade, tint, from, left } )` for each creature, `end()`.
- **Replace its inputs,** which are in this game's formats: for each body a `source` of its mesh (4 joints and weights per vertex), its rig (joints with rest positions and parents, plus the groupings or a list of parts) and its looks (layers of an array texture, or null to use the one shared atlas), and one pose texture for all. `export-rigs.mjs` makes the rigs from this game's roster; `people.js` makes everything from ordinary skinned GLBs, clips included, and is the better model to copy. The code expects metres, y up and the nose along +X, and joint poses with no scaling.
- **Drop `buildAngled`** and mode 4: they are the 8-angle billboard, there only for comparison.
- **Bake the pictures ahead of time,** as `bake.mjs` does for the 149 creatures. The trial takes them at page load, which is fine for ten species and not for a hundred.
- `stage.js` shows the poses, clips and swap distance wired together; `headset.html` measures it against still cards and real meshes.
