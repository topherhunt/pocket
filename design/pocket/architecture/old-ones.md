# The Old Ones' architecture

The Old Ones are the bible's Builders (§4): they found the Fold, built the Vault on the summit, bound the six wardens, sealed the Tearing and went underground, where they became the Rememberers. Their surface ruins stand all over the island, overgrown. Topher's rulings are in `../00-requirements.md` "The Old Ones' architecture is meshed with Trellis" and "Portals". Anything marked **(proposal)** is Claude's.

Concept art: `tools/concept/old-ones.json` (in the world) and `old-ones-mesh.json` (studio shots to mesh), drawn into `../art/old-ones/` and `../art/old-ones-mesh/`.

## One stone

Everything the Old Ones made is one material: "Angular dark gray stone with violet glowing runes and glowing cracks." Worn, chipped and pitted, with soft edges, never crisp: Horizon Zero Dawn's angular relics are the reference for age. Shapes are angular and faceted, cut on slants. Most of the stone is bare. The runes are few and huge, or they vanish at our texture sizes: on a 90 m Vault at 512 px a texel is about 30 cm, so a stroke is 60 cm wide or more and a rune about as tall as the door; on a portal at 256 px a stroke is 6 cm or more and a rune 30 to 50 cm. Draw them as closed or stepped geometry (nested diamonds, stacked chevrons, square spirals, stepped zigzags), never as a staff with arms: FLUX turns "runes" into Chinese characters, and forked staffs into real Norse runes, two of which are neo-Nazi emblems.

Trellis does not carry the violet reliably: it smeared the portal's runes and painted the Vault's grey. So the Vault's runes and cracks are painted in code into its source mesh before the adaptive build, which then gives them the texels they need (`tools/props/gen/vault.py`: the shapes, where each stands, and the marks of Trellis's it covers with stone). They are a dim violet, about (69, 18, 128), in rough cuts: no line quite straight, the edges broken along flakes of stone about 1.3 m across, some flakes gone. Clean, bright, straight strokes read as neon tubes painted on yesterday. The violet is in the colour map, and the map's alpha says what lights itself: 255 is plain stone and 128 full glow (`glowMask`, `tools/mesh/adaptive/stamp.mjs`, for a manifest entry with `"glows": true`). The shader reads it with the colour in the one fetch and adds `rgb * (1 - a)` to the emissive light, one multiply-add a pixel, on the Old Ones' own material alone. Nothing in the game draws these meshes yet.

## The Vault

A giant rough-cut gem on or near the highest peak, roughly the map's centre: a few huge flat facets, somewhat taller than it is wide, its roof one slanted cut, ominous and foreboding. The look is `vault-gem-door`. It is at least as deep as it is wide, with one doorway, on the front. **(proposal)** 90 m tall, 56 wide and 62 deep, with a door about 15 m tall at its foot, a sixth of its height. Trellis made it 30 m deep with a second doorway on the back: `vault.py` stretches only what lies behind the front door, so the doorframe keeps its shape, and walls the back one up. The inside need not fit it: the door leads to another plane.

**The door** (2026-11-04): two trapezoids, or angled quadrangles, narrower at the top than the foot as in `vault-wedge`, that rise to a peak along the split, carrying the six apex creatures as black silhouettes seen from the side, each pulsing green once that tamed apex has touched it. They are the apexes' own far cards painted black, in a flat-topped hexagon so that none lies across the crack: three to a leaf, all facing it. The mesh leaves the leaves plain. The game's stand-in door has them now (`src/game/world/landmarks.js` `plateAt`), and `tmp/old-ones-view/index.html` shows them on the shipped mesh, whose door is a little larger: a hexagon of 3.1 m radius centred 6.1 m up, each picture 2.8 m.

Siting is built: `siteVault` takes the highest flat, dry bench she can walk to (`../systems/corruption.md` "The Vault"). Inside are the hall, the keystone's ledge and the seed well; the archive's six wings and central archive are proposed in `../quests/ending.md`.

## The portal

Every portal is the same mesh: two jambs and a lintel that rises 45 degrees from each side to a point at the centre, as if someone started a house with the doorframe and never built the rest, shut by two stone leaves that fill the frame to its point and meet at a vertical split. It stands in a glade, a forest, on a mountain or in the desert, inexplicable. The look is `portal-split-hex`: one raised hexagonal seal across the split, its two halves empty for the two symbols.

**(proposal)** An opening about 2.6 m wide, the jambs 3.2 m tall and the peak at 4.6 m, wide enough for a mid-sized creature to follow her through. The seal's face is left blank for decals, since the two symbols differ by portal.

The v5 client has the rules and the travelspace (`../systems/v5-client.md` "Portals"); it draws each portal as a code-built diamond, which this mesh replaces.

### The seal

Two symbols are carved in each door's seal, the element in its left half and the type of move in its right. Bring a creature that knows a move of both, cast it on the door, and it opens for you. No two doors ask for the same pair, so you keep changing who you bring; the element fits the door's biome, and at least two moves answer every pair. Why the Old Ones asked for two, nobody knows, and the Rememberers won't admit that they don't (`../systems/talk-material.md` "Why two marks?").

The game checks both (`src/game/play/portals.js`, gate `scripts/check-game-portals.mjs`). The 42-room island has 18 portals, three to a biome, and each takes one of its biome's four pairs from the plan until the 24 doors are placed.

A move has exactly one element but no type by name, so its fields sort the 109 moves into four:

| Type | Moves | What is in it |
|---|---|---|
| **Strike** | 28 | plain attacks |
| **Afflict** | 22 | attacks that can leave a status: burn, poison, chill, soaked, sunder, blind, root |
| **Hinder** | 39 | moves that blind, mark, root, frighten or put to sleep |
| **Ward** | 20 | shields and heals |

Thirty of the 36 pairs have two moves or more, and 24 have two that some creature short of an apex knows:

| | Strike | Afflict | Hinder | Ward |
|---|---|---|---|---|
| Fire | | yes | | |
| Water | yes | yes | yes | yes |
| Flora | yes | yes | yes | yes |
| Stone | yes | yes | yes | yes |
| Wind | yes | | yes | |
| Frost | | yes | yes | |
| Venom | | yes | yes | |
| Gloom | yes | | yes | |
| Sinew | yes | | yes | yes |

Flora Afflict rests on the forest's Thistlehog, the only creature that knows thistledown.

The same types and symbols sort moves in the UI (`../roadmap.md`).

### Opening

A cast at the seal makes its symbols and glow flare, then the stone crumbles away from the seal outward, violet at the broken edge, and leaves a rippling view of the travel plane. Only the door's surface changes; the frame stays stone. Touching the view carries you through, with a short violet fade.

`src/game/world/portal-door.js` holds the split and the materials; the preview is `tmp/old-ones-view/portal.html`. The door is a flat slab recessed in the frame, so it is the same triangles stone or open: its own pixels turn from the map to a cube capture of the other plane, looked up by view direction. That lookup knows nothing of the surface, so the raised seal vanishes into it, and each eye gets its own direction, so the view looks far away. An open door is unlit and reads one texture a pixel; there is no transparency and no second render of the world. Draws: frame, door and symbols while shut, frame and door once open.

**(proposal)** One capture of the travel plane serves all 24 doors, 512 px a face, made when the world is baked. Seen from inside the travel plane, each opened door shows the biome it leads to instead: six more captures.

### The symbols

Thirteen, nine elements and four move types, the same on the doors and in the UI. Flux 3.1 drew six candidates of each (`art/old-ones-symbols/`) and Topher chose, counting across then down: Fire 4, Water 1, Flora 2, Stone 4, Wind 1, Frost 5, Venom 5, Gloom 4, Sinew 1, Strike 1, Afflict 3, Hinder 3, Ward 3.

The prompts and picks are in `tools/concept/old-ones-symbols.json`; `node tools/concept/symbols.mjs` cuts the chosen ones into `public/symbols/`: `flat.webp`, white shapes for the UI to tint, and `cut.webp`, cut rough in the Vault's violet for the doors.

### The doors

24 doors, 4 per biome. `scripts/plan-portal-doors.mjs` shares out the pairs and places the doors; its output is `portal-doors.html` (map and table) and `portal-doors.json`. The algorithm is settled and the places are not: rerun it when the terrain or the creatures' moves change, and expect any door to move.

A door stands where all of these hold:

- **A little dead end:** a room of 60 to 900 m² with one way out on foot, reachable from the start and back.
- **Tucked in:** in at least 40% of directions the ground rises 3 m or more within 25 m. The walk graph alone is not enough, since an islet or an open hillside is a dead end to it too.
- **Dry, nearly level (under 1 in 5) and open to the sky**, 10 m or more from the next room's centre.
- **Never in a town**, though it may be near one: the doors are relics lost in the wilderness. No town stands on this terrain yet; once they do, their discs go in the script's `TOWNS` and no door is placed inside one.
- **300 m or more from the summit**, where the Vault stands.

Among those spots it takes the set that puts a door nearest to everywhere, with at least 260 m between any two. Neighbours differ in both symbols where they can, and the door nearest the start takes a pair many creatures answer.

On the current bake 177 rooms qualify. The southwest lobe and the far north coast hold no such nook, so nobody finds a door there and the farthest room is 719 m from one; half of all rooms are within 183 m.

## The travel plane

Through an open portal is the travelspace: the island scaled down 20x, with a full-size copy of every portal standing at its place. Walk through an opened one to come out at that portal; the unopened stand shut.

## Other relics to place

Topher likes these: exciting but optional, after the pieces the game needs to work (`../roadmap.md` "The game content placer"). What the lore already asks for, by how much it would need built:

1. **Builder ruins**, a major point of interest (`../systems/room-content.md`), one look across all biomes, overgrown per biome (`../workstreams/architecture.md` deliverable 6). The jungle's are temple-like (§2), and Greatcoil's eggs lie in them (`../quests/apex.md`); the Leafkin know where they are. A kit of 6 to 8 meshes in the one stone, arranged per site: a broken wall cut on a slant, a toppled monolith shard, a stair of slabs, a fallen portal frame, a sunken paved floor, a pillar stump. The old concepts in `../art/architecture/builder-ruin-*.jpg` predate this stone.
2. **The Vault's buried road**, which the Leafkin know the start of (§7, `../quests/spine.md`): slabs of paving surfacing through the forest floor, and a waymarker shard, a small cousin of the Vault, every hundred metres or so up to the massif. Two or three meshes, repeated.
3. **Builder relics**, the small finds an enchanter works into your Pocket for one more slot each, 149 of them, hidden in treasure chests over every sector and in the caves (`../systems/pocket.md` "Buying slots"). The guild's relic warms near the desert apex (`../quests/apex.md`). Handheld curios in the one stone: a faceted lens, an angular puzzle box, a rod, a cracked tablet.
4. **Binding stones at the six apexes' haunts**: the Builders bound the six wardens, and the apexes are their kin. An angular slab near each apex's lair bearing that apex's darkened mark, the same mark that waits on the Vault's door, would tie each apex quest to the door at sight. One mesh, six decals.
5. **Seals on the graph's locks**: "the graph's locks are physical seals" (`../00-requirements.md` "Quest gates on the road to the Vault"). A great slab across a pass or a cave, opened by a rite, makes those seals the Old Ones'. One or two meshes.
6. **Standing stones**, a corridor feature in `../08-rooms.md`: lone shards of the one stone, leaning and half sunk. One instanced mesh, cheap, and it spreads the Old Ones' presence across the whole island between the larger sites.
7. **The Vault's hall** inside: the keystone, its ledge, the seed well, rune pillars, and the archive wings. Its own pass, once the door works.
8. **The relic the first Pocket was copied from**, on show at the first village's enchanter: a hand-sized piece, the reason enchanters exist.

## The Rememberers, later (proposal)

Their architecture should answer the Old Ones' rather than copy it. The Old Ones' stone glows and is cut in planes; the Rememberers keep nothing that glows and live by touch in the dark: low rounded halls hollowed out of the rock, walls carved in relief to be read with the hand, knotted cords hung from hooks, no lamps (`../peoples/rememberers.md`). The echo is in what they kept: here and there a dark, faceted Old Ones' piece set into their rough walls like a relic, its runes long dead.
