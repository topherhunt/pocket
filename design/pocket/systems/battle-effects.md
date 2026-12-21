# Move effects

What a move does to the world as it plays: one effect for each element and move type, 34 pairs. `battle-experience.md` "What each move does" has the rulings; this has the standard, the contract and the idea behind each pair. The code is `src/battle/fx/<element>.js`, one file per element, over the shared `src/battle/fx/kit.js`. `battle-effects.html` shows them all.

## The standard

The water wave (`src/battle/fx/water.js`) is the bar: "absolutely fantastic", "unbelievably cool". What it does right:

- **It is a thing, not a sprinkle.** One big, bold shape you could name from across the field, with a silhouette that reads against grass and sky. Shards only dress it.
- **It happens in the world.** It starts at the attacker, crosses the ground between them following every slope, and does something to the target.
- **It has a beginning, a middle and an end**: it wells up, gathers speed, strikes, and leaves something behind that fades. Speed eases; nothing moves at one steady rate, pops in or blinks out.
- **It is drawn like a cartoon by someone who has watched the real thing**: two to four flat, clean colours, crisp edges, a bright rim or highlight, light from the sun, shapes that are never quite still.
- **It is worked out in the shader**, so it costs almost nothing.

An element's four types look different from each other at a glance. A **strike** hits hard and is gone. An **afflict** hits and leaves the element clinging: longer, dirtier, spreading. A **hinder** does no harm but takes hold of the target. A **ward** closes round the one who casts it and faces outward; it is a comfort, not a threat.

A hinder's moves share one effect that shows which hindrance it is (`move.effect`): **blind** gathers about the head, **root** holds the feet, **mark** hangs over it like a target, **fear** looms before it, **sleep** settles slowly down. A ward's moves are **shield**, which closes round, or **heal**, which rises gently through. One mesh and a few uniforms cover them; different ground, height, colour and speed are enough.

## What it may cost

The target is a Quest 2 at 80 to 90 fps, in stereo, in a forest.

- Three draw calls at most while it plays, the shared shards being one. Two meshes at most of its own; anything repeated is one InstancedMesh or InstancedBufferGeometry.
- Up to about 8,000 triangles of its own.
- Solid or cut-out shapes (`discard` at a ragged edge), writing depth. Blended or additive only for something small. No large see-through sheets, no textures, no render targets, no lights.
- Four noise lookups per pixel at most (`vn` is one), and no loops in a fragment shader.
- Nothing strobes: no flicker faster than about 3 times a second over a large area, and no full-white flashes.
- No objects made in `update`.

## The contract

A file's default export takes the kit and returns `{ strike, afflict, hinder, ward }` (Sinew and Wind have no afflict). Each is:

- `meshes`: its own meshes, made once with `fxMesh`. The player adds them to the scene, and shows them only while `update` returns true.
- `sounds`: `[cast, land]`, names of made sounds, or null for none. `cast` plays as it starts, `land` as it hits.
- `play({ move, from, to, miss })`: sets it going and returns `{ hit, done }` in seconds, `hit` 0.4 to 1.2 and `done` within 1.6 of that. It can be called again before the last one ended. In a ward `from` and `to` are the same creature. `move.power` (28 to 125 for a blow) sets how big it is, and `miss` sends it wide.
- `update(t, dt)`: `t` seconds in. Returns false once nothing is left to see.

An actor has `x`, `y`, `z` (its feet), `heart` and `mouth` (points, made afresh on each read), `heading`, `size` (its longest side), `tall`, `long` and `aloft` (metres its body floats above its feet). Creatures run from 0.3 m to 6 m, so every size follows theirs.

The kit is the effects player itself: `kit.shard`, `kit.burst`, `kit.stream` and `kit.at` (src/battle/fx.js), `kit.ground.heightAt(x, z)`, and from `fx/kit.js` `Track` (ground along a run), `Lie` (ground about a spot), `NOISE`, `fxMesh` and `shape`. Shaders write display colours directly: no tone mapping or colour space step.

Sounds are a named export, `sounds`: `name: [seconds, () => (t) => sample]`, made from `src/battle/synth.js`, each name starting with its element. Peak under 1, no click at either end.

## Looking and listening

- `node tmp/battle/fx-shots.mjs <Element> "<move>" [more moves] --view yaw,pitch,out --tag <word>` plays each move with time held and saves nine frames across it as one sheet, `tmp/battle/shots/fx-<Element>-<move>-<tag>.jpg`, with its timing, draw calls, triangles and any shader error. `--view 0.9,0.22,0.55` is from the side, `0.6,0.2,0.4` close; with no view it is what she sees. `--back` has the wild one attack, `--miss` misses, `--from` and `--to` name creatures: Rimefinch is 0.28 m, Greatcoil 4.2 m.
- `node tmp/battle/hear.mjs <element>` writes each made sound as a .wav and draws them all in `tmp/battle/shots/hear-<element>.jpg`, and complains of clipping, clicks and near silence.
- `http://localhost:6271/battle-effects.html?only=<Element>` is the page itself.
- `node scripts/check-battle-browser.mjs moves0` and `moves1` play every move from both sides and hold each to three draw calls.

## The ideas

| | Strike | Afflict | Hinder | Ward |
|---|---|---|---|---|
| **Fire** | A comet: a ball of licking flame arcs over and bursts into a crown of tongues | A wall of flame races along the ground, wraps the target and leaves glowing, cooling scorch | A beast's head of streaming flame lunges for fear; blind is ragged smoke lit by embers, root a molten pool with a breaking crust, mark a pillar of flame with a flame sigil overhead | A ring of flame tongues turning about the caster; heal is warm ash and embers rising |
| **Water** | The wave | The wave | A whirlpool opens under the target, its foam spiralling in, and arms of water take its feet; blind is a burst of ink, fear is tall arms arching over it, sleep is drifting bubbles, and mark is ripples under a great hanging drop | Water turns about the caster and closes into a bubble; to heal, a ring of clear jets |
| **Flora** | Thorned vines burst from the ground in a running line and the last ones whip the target | Great dandelion seeds drift in, turning, and pop; for spore burst, russet puffballs hop over, swell, split and pour out spores | A flytrap maw rears up behind it and snaps for fear; blind is a billow of gold pollen, root a cage of roots beaded with sap, mark a ring of blooms like a target, sleep parachute seeds settling down | Bark plates fold up round the caster; heal is flowers blooming in a ring with petals spiralling up |
| **Stone** | A boulder tears loose, tumbles in and shatters on it; for rockfall, boulders drop from above, the last the biggest | A slide of tumbling rock under billowing dust; quake splits the ground and heaves slabs up beside the crack; shatter closes stone fangs on it and bursts them | Rubble rolls in and locks round its feet; blind is a rolling dust cloud, fear leaning spires that corner it, mark rings in the earth under a hanging amber crystal | Standing stones rise shoulder to shoulder in a ring; heal is a ring of amber and rose crystals |
| **Wind** | Curling speed strokes for a gust, flurry or dive, a rolling front for a squall, a leaning funnel for a cyclone; each lands with thrown leaves | | Root is three hoops cinching tight, blind a dense cloud of wing-dust, mark a teal hawk hovering over a wind-rose, fear jagged crescents of screech | A drum of spinning bands; heal is an open spiral rising with petals and seeds |
| **Frost** | A volley of ice lances that shatter | Frost races over the ground, sprouting crystals that close round the target | A whirl of great snowflakes blinds it; root is a collar of ice, mark a six-armed frost sigil hung overhead, fear a rank of ice spikes leaning in | A six-sided snow crystal opens round the caster, plate by plate |
| **Venom** | A great barbed sting stabs and drips | A gout of slime arcs, bursts over it and leaves a bubbling pool; blight boils a black pool up under it, miasma rolls a bank of fumes round it, bog mire climbs its legs in ropes, smother drapes it in a sheet of slime | Web strands lash and tighten; blind is a stinging haze, mark a scorpion's tail branded overhead, fear a cobra rearing with its hood spread | Glossy scales slide shut over a dome, dripping; a heal winds a double helix of antivenin with droplets climbing it |
| **Gloom** | Huge shadow claws rake up out of the target's own shadow; for the strongest, four stand round it and close | Darkness rolls over the ground like a tide, with eyes opening in it | Shadow hands reach up and hold it; blind is a frayed cloud about the head with eyes looking out | A cloak of night sky, stars and a thin moon, drawn about the caster |
| **Sinew** | Jaws snap shut on it, claws rake it in four long bone slashes, or a ram's head charges through it | | A cage of talons closes from the ground; blind is mud thrown in the face, mark paw prints running up to a paw sigil, fear a roar of dark crescents breaking over it | Bone ribs rise and close round the caster like a ribcage; heal is ribbons of fibre turning round it |
