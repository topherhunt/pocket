# The Old Ones' architecture

The Old Ones are the bible's Builders (§4): they found the Fold, built the Vault on the summit, bound the six wardens, sealed the Tearing and went underground, where they became the Rememberers. Their surface ruins stand all over the island, overgrown. Topher's rulings are in `../00-requirements.md` "The Old Ones' architecture is meshed with Trellis" and "Portals". Anything marked **(proposal)** is Claude's.

Concept art: `tools/concept/old-ones.json` (in the world) and `old-ones-mesh.json` (studio shots to mesh), drawn into `../art/old-ones/` and `../art/old-ones-mesh/`.

## One stone

Everything the Old Ones made is one material: "Angular dark gray stone with violet glowing runes and glowing cracks." Worn, chipped and pitted, with soft edges, never crisp: Horizon Zero Dawn's angular relics are the reference for age. Shapes are angular and faceted, cut on slants. Most of the stone is bare. The runes are few and huge, or they vanish at our texture sizes: on a 90 m Vault at 512 px a texel is about 30 cm, so a stroke is 60 cm wide or more and a rune about as tall as the door; on a portal at 256 px a stroke is 6 cm or more and a rune 30 to 50 cm. Draw them as closed or stepped geometry (nested diamonds, stacked chevrons, square spirals, stepped zigzags), never as a staff with arms: FLUX turns "runes" into Chinese characters, and forked staffs into real Norse runes, two of which are neo-Nazi emblems.

Trellis bakes the violet lines into the map as plain colour, so by themselves they darken at night with the stone. To glow they need an emissive term, masked from the map's violet texels **(proposal)**; the 2026-12-14 ruling "No added per-pixel cost on the Quest 2" bears on how (open).

## The Vault

A giant rough-cut gem on or near the highest peak, roughly the map's centre: a few huge flat facets, somewhat taller than it is wide, its roof one slanted cut, ominous and foreboding. The shape is `vault-gem-tall`, redrawn as `vault-gem-door`. **(proposal)** About 90 m tall, with a door about 15 m tall at its foot, a sixth of its height. The inside need not fit it: the door leads to another plane.

**The door** (2026-11-04): two trapezoids, or angled quadrangles, narrower at the top than the foot as in `vault-wedge`, that rise to a peak along the split, carrying the six apex creatures as darkened marks that glow green once each tamed apex has touched it. The mesh leaves the leaves plain: the marks are decals Topher adds, since they glow and change.

Siting is built: `siteVault` takes the highest flat, dry bench she can walk to (`../systems/corruption.md` "The Vault"). Inside are the hall, the keystone's ledge and the seed well; the archive's six wings and central archive are proposed in `../quests/ending.md`.

## The portal

Every portal is the same mesh: two jambs and a lintel that rises 45 degrees from each side to a point at the centre, as if someone started a house with the doorframe and never built the rest, shut by two stone leaves that fill the frame to its point and meet at a vertical split. It stands in a glade, a forest, on a mountain or in the desert, inexplicable. The look is `portal-sealed-twin` with the split, redrawn as `portal-split-hex`, `-pair` and `-stack`, which differ only in where the two symbols sit (his pick is open).

**(proposal)** An opening about 2.6 m wide, the jambs 3.2 m tall and the peak at 4.6 m, wide enough for a mid-sized creature to follow her through. The leaves are their own mesh so that they can open, and the seals' faces are left blank for decals, since the two symbols differ by portal.

The v5 client has the rules and the travelspace (`../systems/v5-client.md` "Portals"); it draws each portal as a code-built diamond, which this mesh replaces.

### The seal

Two symbols are carved on each door, one for an element and one for a type of move. Bring a creature that knows a move of both, cast it on the door, and it opens for you. No two doors ask for the same pair, so you keep changing who you bring; the element fits the door's biome, and at least two moves answer every pair.

Built so far is the older rule, one element per biome and any move of it (`src/game/play/portals.js`).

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

## Other relics to place (proposal)

What the lore already asks for, by how much it would need built:

1. **Builder ruins**, a major point of interest (`../systems/room-content.md`), one look across all biomes, overgrown per biome (`../workstreams/architecture.md` deliverable 6). The jungle's are temple-like (§2), and Greatcoil's eggs lie in them (`../quests/apex.md`); the Leafkin know where they are. A kit of 6 to 8 meshes in the one stone, arranged per site: a broken wall cut on a slant, a toppled monolith shard, a stair of slabs, a fallen portal frame, a sunken paved floor, a pillar stump. The old concepts in `../art/architecture/builder-ruin-*.jpg` predate this stone.
2. **The Vault's buried road**, which the Leafkin know the start of (§7, `../quests/spine.md`): slabs of paving surfacing through the forest floor, and a waymarker shard, a small cousin of the Vault, every hundred metres or so up to the massif. Two or three meshes, repeated.
3. **Builder relics**, the small finds enchanters study for 5 more Pocket slots each, about 15 across the island (`../systems/pocket.md`), sold by wreck-pickers or lying in ruins. The guild's relic warms near the desert apex (`../quests/apex.md`). Handheld curios in the one stone: a faceted lens, an angular puzzle box, a rod, a cracked tablet.
4. **Binding stones at the six apexes' haunts**: the Builders bound the six wardens, and the apexes are their kin. An angular slab near each apex's lair bearing that apex's darkened mark, the same mark that waits on the Vault's door, would tie each apex quest to the door at sight. One mesh, six decals.
5. **Seals on the graph's locks**: "the graph's locks are physical seals" (`../00-requirements.md` "Quest gates on the road to the Vault"). A great slab across a pass or a cave, opened by a rite, makes those seals the Old Ones'. One or two meshes.
6. **Standing stones**, a corridor feature in `../08-rooms.md`: lone shards of the one stone, leaning and half sunk. One instanced mesh, cheap, and it spreads the Old Ones' presence across the whole island between the larger sites.
7. **The Vault's hall** inside: the keystone, its ledge, the seed well, rune pillars, and the archive wings. Its own pass, once the door works.
8. **The relic the first Pocket was copied from**, on show at the first village's enchanter: a hand-sized piece, the reason enchanters exist.

## The Rememberers, later (proposal)

Their architecture should answer the Old Ones' rather than copy it. The Old Ones' stone glows and is cut in planes; the Rememberers keep nothing that glows and live by touch in the dark: low rounded halls hollowed out of the rock, walls carved in relief to be read with the hand, knotted cords hung from hooks, no lamps (`../peoples/rememberers.md`). The echo is in what they kept: here and there a dark, faceted Old Ones' piece set into their rough walls like a relic, its runes long dead.
