# The Corruption

The goo's zones, seeds and Guardians, and how they recede. Builds on bible §4 (the Corruption, about a seventh of each biome affected), §6 (corrupted creatures ~2x fiercer, untameable until their seed is cleared), §7 goal 2; brief: [../workstreams/corruption.md](../workstreams/corruption.md). The rules are `src/pocket/corruption.js`, pure, held to this doc on the baked island by `scripts/check-pocket-corruption.mjs`.

Status: the zone plan is drafted (deliverable 1), surface and caverns, and the boot plans it on the island. The surface look is drafted (deliverable 2); the cavern look is not built. Clearing, the Vault and pressure (deliverables 3 and 4) are built on the surface zones, headless in `src/pocket/clearing.js` and `src/pocket/vault.js` and wired in `src/v2/main.js`. The numbers are first tuning, not decisions.

## The zone plan

`planCorruption({ seed, biome, coast, surface, wet, towns, opening, half })` sites every zone from SEED on the island's queries (`BiomeQuery`, `CoastDistance`) and the world plan's towns and opening cove. It takes about 0.2 s, so the client can plan the zones at boot instead of shipping them.

- **Count:** each surface biome gets one zone per 1.2 km² of its land, clamped to 4-6. On seed 20260824 (the 2026-10-21 18:47 bake) that's 27 zones: snow 4, forest 6, jungle 5, swamp 4, canyon 4, desert 4.
- **Seeds:** Lloyd relaxation spreads a biome's seeds over its open ground and centres each in its share, then snaps each to the nearest spot a seed can sit: 150 m inland, dry, flat enough to fight on (rise under 0.3 across ±8 m), and in the biome's interior (its share of the land within 96 m at least 0.9).
- **Ground:** one flood from every seed on the island over all open ground, its cost per metre `exp(1.6 * fbm)` at a 300 m wavelength so edges wander. Each zone has a size of 0.4-2.0 that scales its flood cost and weights its quota: its share of 15% of its biome's land. A zone takes its quota as the cheapest cells it reached, so each is one piece round its seed. A zone hemmed in below its quota takes all it reached, and its biome's other zones share the rest. Zones run 0.04-0.29 km² on this seed.
- **Depth:** 0 at a zone's edge to 1 at its seed, the flood cost under the cut. This is the field the recession plays back (deliverable 3): the goo shows where depth exceeds the zone's clearing progress.
- **Kept clean:** the sea, 150 m past every town's radius, and 600 m round the opening cove. Rivers and lakes inside a zone are its own, and so are the cave mouths and labyrinths it covers (18 of 160 mouths and 4 of 27 labyrinths on this seed). Roads run through.
- **Biome borders:** the flood's cost per metre climbs by `exp(2 * (1 - s))`, where s is the zone's own biome's share of the land within 96 m: up to 7.4x on ground wholly another biome's. So a zone bleeds over a border, suppressed rather than stopped, and its edge there roughly follows the biome edge without tracing it. On this seed 1.3% of the goo lies outside its own biome, and no zone more than 8%. The gate holds the bleed to 1-10% of the goo, with every zone mostly in its own biome.
- **Guardians:** each zone's Guardian is the top form of a family native to its biome: never one found on every biome, never a swimmer, never an apex (the apexes are the wardens' kin, which the Vault's door needs; bible §4). Formidable bases first, then seasoned, then common, and no family guards two zones.

`corruptionAt(grid, x, z)` gives `{ zone, depth }` or null. The grid is 16 m cells over the whole box, a Uint8 zone index and a Uint8 depth: 512 KB together.

## The caverns

The caverns are corrupted by whole systems, the island's fiercest ground. `planCavernZones({ seed, systems, mouths, opening, used })` takes main.js `siteCaves`' systems, each with its `CavernQuery` ground.

- **Which systems:** a system is eligible if it has a mouth, no town cellar, and no mouth within 600 m of the opening. One in 15 eligible systems is corrupted, clamped to 3-6. The deepest go first (`ground.deep`, jittered by 0.1), each at least 900 m from the others. On seed 20260824 that's 4 systems, depths 0.94-1.00.
- **The goo in a cave:** `caveGoo(graph)` on the system's `planCave` graph. The seed is the node farthest along the passages from every mouth. Each node's depth runs from 0 at the mouths to 1 at the seed, so the goo thickens the deeper the player goes.
- **Guardians:** drawn as on the surface, from the families that live only in cave or depths ground, with no family shared with any surface zone.

A surface zone over a cave mouth doesn't corrupt the cave behind it. Only these systems are corrupted below ground.

## The look

`src/v2/render/corruption.js` `GooLook` holds one world texture of where the goo lies, RG8 over the plan's grid (R the cover, G the depth), and a tiling noise tile. Three things read it.

- **Ground:** a film over the terrain's albedo, near black, with veins of dark red that glow and pulse outward from the seed (`GOO.pulse`). The cover's edge is ragged below the map's 16 m cells: noise at 41 m and 7 m moves its 0.5 line. The shipping ground (main.js `plainTerrainRung`, vertex-lit) reads the cover and the pulse per vertex and the veins per fragment from an interpolated xz. Read per vertex, the veins smear into blobs.
- **Plants and rocks:** trees, grass, ferns, litter, sticks, deadwood, mushrooms and rocks opt in through `lighting.patch`'s `goo: gooLook.shader('stain')`. Per vertex, their albedo goes toward its own luminance times a dark red (`GOO.stain`): the forest stays a forest, dead and rust-dark.
- **Water:** lakes and rivers share one material (`water.js`), which `patchWater` turns into an oily black film whose reflection keeps only a dim red sheen. The material carries the hook (checked in the page), but in every shot so far water inside a zone still reads blue or pale: first blue rivers at forest1's old site, then a pale lake near forest1's new seed (-232, -1048) under an overcast sky. The dim sheen hasn't fixed it, and the cause isn't found. Next, read the goo map at a river texel in the page (`v2goo.plan.data`), and try forcing `goo = 1.0` in a tmp monkeypatch.

From a distance a zone reads as a black blanket under a rust-dark canopy, with a ragged edge against green and red flecks of vein in it. At night the flecks are what shows.

**Recession:** `recede(zone, progress)` rewrites the zone's R texels. The goo is gone where depth exceeds the front `(1 + ramp)(1 - progress)`, thinning over `GOO.ramp` of depth at the front, so a healing zone clears outward from its seed (depth 1) to its edge, leaving the outer edge's ragged border untouched until the front reaches it. Texels only: no geometry rebuild, the ground, plants and rocks all read the one map per vertex. The console has `v2goo.recede(zone, progress)`.

**Quest cost** (unmeasured): the plain ground pays three texture fetches per vertex and one per fragment, the stain two per vertex, and the water three per fragment. No new draw calls.

**Guardians:** drawn as the base form's own roster body at 2.0x scale (the top of the corrupt size range) with a per-instance red tint (`wild-creatures.js`, `CORRUPT_TINT`): the same rig and clips, so it reads as that creature corrupted, not a new species. No new art. A glowing seed mesh (`zone-seed`) hangs at the heart of the nearest zone whose seed she can still lift.

**Caverns:** not built. The cave renderer needs `caveGoo`'s node depths laid onto its walls and floor. Cavern zones are plan-only: no Guardian or seed is placed in them, and `allCleared` counts surface zones only.

## Clearing

`src/pocket/clearing.js` is the rules, three-free, held by `scripts/check-pocket-clearing.mjs`. The state is `{ beaten, carried, cleared, fights }`, saved with the game (`clearing` in the save doc) and shared through `src/v2/zone-clearing.js`.

- **Uncleared zone:** its wild creatures are `wildMul` 1.3 times the level the ground rolls (plus 0.05 per pressure step), hostile and untameable, and 1.25 to 2.0 times the size their level gives them (`corruptScale` of a per-creature seeded roll, `u^2` skewed to a mean of 1.5, times `levelScale`: wildlife/renderer.md, Size). `WildWorld` stores the product as `c.scale`, the renderer scales the mesh by it, and `attackM`, `leash` and the like use the scaled size (`enc.corrupt` sets `startFight`'s `corrupt`: the Tame button reads "the corruption holds it" and a forced attempt says "The corruption won't let go of it"; the fight is solo, not shared in netplay). Standing in it costs HP at `strain.perMin` 5 a minute at depth 1, scaled by depth, and never takes her under 40.
- **Guardian:** `guardianOf(zone, step)` is the zone's planned form at `band` 1.0 of its tier's danger (at least the top of the wild band) plus 4 levels a step, at scale 2.0. It stands at the seed, appears within sight, and engages as she nears it. Beating it (`result.winner === 'players'`, no flee or blackout) marks the zone `beaten`.
- **Seed:** with the Guardian down she lifts the seed by walking within `seedM` 6 of it. Seeds are carried, any number at once, and a blackout keeps them: nothing takes a seed from `carried` but the well, so she wakes in town still holding what she lifted.
- **Pressure:** `pressure(c, zone, minutes, flared)` is one step per 60 world minutes, one per 4 fights fought in the zone, and one once the door's flare has gone, at most 4. It raises the zone's wild level and its Guardian's. Zones never spread.
- **Healing:** the goo heals the moment she lifts the seed: `v2goo.recede` sweeps from the seed outward over `HEAL_S` 30 s (main.js), and a zone whose seed is carried or cleared is drawn fully healed on load. Only the picture changes: until the well, the zone is not `cleared`, so its creatures stay corrupt (hostile, red, scaled, levelled) and the strain still applies. In the hall's well she pours a carried seed in (the Vault speaker's `deposit:<zone>`, offered only once the keystone has spoken). The zone is `cleared` (a zone whose goo is still drawn, a peer's clear, recedes then over `HEAL_S`), the clear is announced to the room's `taken` registry (`cleared` at the seed's position), and a peer's `ZoneClearing.poll` learns it from there. A load validates every id against the plan and throws on a ghost zone.

## The Vault

`siteVault` picks the highest flat, dry, goo-free bench she can walk to, clear of every settlement and town (`VAULT`: 16 m grid, slope 1.0, spread under 5 m, 70 m clear). On seed 20260824 that is (-168, 72), 610 m up, in the snow. `siteVaultRecord` makes it a drawn settlement site with a procedural exterior (`render/dwellings/vault.js`: a paved round, a stair up it, one door) and a hall behind the door (`rooms/dwelling-interior.js`, kind `vault`: rune pillars, the keystone's ledge and the seed well on the door axis). The record's biome is fixed at `snow`.

The door is locked until the `door.open` beat; walking into it before then shows "The door does not move. It waits on the six." The well is in the hall, so no seed is poured before the door has opened. The well and the keystone ledge are speakers that exist only inside the hall (a basin with a lit pool, and the ledge); the outside has no speaker, only the door. The keystone is touched in the hall, not found by arrival, because the hall is its own frame, and touching it is the reveal that starts the healing phase.

## Open

- **Cavern look** and cavern Guardians (above), and corrupt fights shared in netplay.
- **Spread:** zones do not grow back or creep. Pressure is the whole of deliverable 4.
