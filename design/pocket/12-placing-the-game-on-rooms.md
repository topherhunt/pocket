# Placing the game on the new rooms

What has to be decided and built to put the game's counts, distances and placement rules on the v6/v7 rooms; it rules nothing. The ledger of rulings is `00-requirements.md`; where this doc and the ledger differ, the ledger wins.

## What changed, the ruling, how to read this

- **Old room (v5):** about 42 per island, 7 per biome, each roughly 150-300 m across, with its own path graph of glades and corridors, doors to its neighbours, a level baseline and a road. Most game rules were written against it.
- **New room (v6, v7):** a small unit of contiguous walkable ground, a few metres to about 100 m across, thousands of them (v7 seed 1: 7,654 rooms from 52,354 cells of about 70 m2, of which 6,488 are stood on and 1,166 are scarps and spires too steep to stand on; of those stood on, median 5 cells, mean 7.3, 90th percentile 16, largest 163). All rooms sit in one island-wide walk graph. There is no path graph inside a room, no glade, no door, no district and no road hierarchy (`10-terrain-v6.md`, `11-terrain-v7.md`).
- **The ruling (Topher, 2026-12-13, settling C59):** "those rules about the points of interest per room are based on a completely different definition of what a room is." "Instead of distances being planned in rooms, we will need to plan distance in meters, though that's TBD." "Mapping those prior set of requirements onto this new terrain layout is all TBD." "Sculpting the world comes first."
- **Fixed points:** a room holds zero or one point of interest, probably never several; distances are planned in metres, how is to be decided; sculpting the world comes before placing anything on it.
- **Reading it:** one section per subject. Each lists the old rules with a unit tag ([per room] [in rooms] [adjacency] [room id] [room size] [path graph] [metres]), why they do not transfer, numbered questions Q1 onward (answer by number), and what the terrain must provide. Options are listed (a), (b), (c) without a recommendation unless the ledger already rules, marked "Ruled:". Until the owner rules, the ledger reads the old counts as intent, not as counts per new room.

## What the new terrain offers to place things on

- **Rooms** with an area (cells of about 70 m2), a biome, a tilted floor plane (offset and tilt per biome) and a height. Rooms vary from one cell to about 100 m across.
- **One link graph** joining every room that is stood on (v7 seed 1): 7,165 level borders, 601 ladders, 142 tunnels, 188 ramps across snow scarps, 274 swamp channel crossings (plank walks, logs, bars of mud), and 124 crossover spans over lower ground (54 rope bridges, 33 plank walks, 10 fallen logs, 27 rock arches); the repair stage adds 96 ladders and 108 logs and plank walks on the ground as built. Each border is classed by step: walked both ways under 0.9 m, one way down under 2.5 m, hurts, deadly, water.
- **Walking distance in metres** along the graph is computable (from the start, from any room); nothing exposes it yet.
- **Coast rooms and dead-end rooms** are identifiable from the graph and the sea; neither is tagged yet, and coast kind (beach, low rocky ledge, high bank) is not recorded.
- **Reach:** on v7 seed 1 every place a walker can stand is joined to the start both ways on foot, with no hurtful drop needed and no survivable drop into a dead end; what is left out is slivers (edges and creases under 12 m2 with no level core, 0.25% of standable ground). This is measured on the built ground by `scripts/check-v7-walk.mjs` (`11-terrain-v7.md` "The walk gate"), whose walker also wades the sea's edge: 4.2 ha of that is joined only through the surf. v7 leaves no room for a forced swim.
- **Size spread:** most rooms are tiny (about 200 m2), a few are vast; any rule that needs a given floor area can be met by only a small share of rooms.
- **Not there:** a unit about 300 m across; glades and a per-room path graph; doors between big rooms; roads or a road hierarchy; a per-room level baseline; caves and underworld (planned separately); rivers outside the swamp.

### The larger unit

**Old rule(s):** many rules count "rooms" as a neighbourhood of about 300 m, 7 per biome: shares of rooms, rosters per room, restock per room, "non-neighbouring rooms", "N rooms away" [per room] [in rooms] [adjacency].
**Why it does not transfer:** a new room is far smaller than the old one, so "a share of rooms" and "next room" mean something else.
**To decide:**
- Q1. Does the game need a unit between a room and the island (call it a district) for placing content, or is everything planned on the walking-distance field and on area?
- Q2. If a district exists, how is it cut: (a) clusters of rooms by walking distance from seeds, (b) a fixed count per biome (the old 7), (c) a radius around an anchor such as a town or road junction, (d) the terrain's own natural segments (groups of rooms joined by many links and separated by a few chokepoint links)?
- Q3. Target size of a district if one exists: the old room's footprint (about 9 ha, 300 m across), or something else?
**Needs from the terrain:** a walking-distance field; if Q1 is yes, a stable district partition that the bake stores.

## Points of interest

**Old rule(s):**
- Three sizes: major at most 1 per room (town, settlement, Vault); medium 1-3 per room (hermit hut, homestead, cave entrance, labyrinth, corruption zone, injured-trainer quest, portal, later forts and castles); minor 4-5 or more per room, no cap (loot, nests); 2-3 medium-plus-major per room in all [per room] (ledger "Points of interest come in three sizes"; `systems/room-content.md` says minor 4-6).
- A room with a major point of interest holds at least one medium (`room-content.md`) [per room].
- "No room lacks a point of interest; a room with a settlement has at least one more" [per room]. Already replaced: Ruled: "A room holds zero or one point of interest, probably never several."
- Points in one room are separated by at least one blank node of the room's path graph; `08-rooms.md` had "each landmark at least two hops"; `room-content.md` Places keeps a blank glade between taken ones [path graph] [in rooms].
- Chests and pick-ups regenerate on a random tick every few days; chests one per loot point, dead ends first (`systems/economy.md`) [per room] [path graph].
- Relic chests are ruled for the new rooms already: about 10 a sector, the rest of the 148 in caves, their guards from easy to extremely strong (ledger "148 relics, meted out over the whole game").
- `08-rooms.md` room-area table: corridors 2.5-12 ha, towns 10, settlements 7, labyrinths 6, Vault and wreck 5 [room size].
- Candidate filler kinds in `maybe-ideas.md` "Room fillers", and the wish-list pointer to them [per room].
**Why it does not transfer:** the per-room counts assumed 300 m rooms with many glades; the blank-node spacing needs a graph inside the room, which no longer exists; one point per room already conflicts with 2-3 per old room.
**To decide:**
- Q4. Does "zero or one point of interest" count minor points (loot, nests) and corruption zones and cave mouths, or only major and medium points? If minors are free, how many and where (per area, per walking metre, or as a share of rooms)?
- Q5. Density: what share of rooms hold a point of interest, or how many per square kilometre or per kilometre of walking route, by size? (a) a fixed share of rooms, (b) a count per district (Q1), (c) a count per area of walkable ground.
- Q6. Spacing replaces "a blank node": (a) a minimum walking distance in metres between points, (b) a minimum number of rooms between them, (c) a minimum straight-line distance.
- Q7. Is there a minimum room area for each kind (a town or labyrinth needs a pad, a chest does not)? Which kinds may sit in a one-cell room?
- Q8. Is the old "2-3 medium-plus-major per old room" target kept as a rate per 9 ha of walkable ground, or dropped?
- Q9. Where inside a room does the point stand, now that there are no glades: the room's centre, its deepest or highest spot, a dead end, a place chosen by the generator?
- Q10. How are minor points regenerated and chest order (remotest, dead ends first) defined without a path graph: by walking distance from the nearest main route (Q60)?
**Needs from the terrain:** per-room area, walking distance to anchors, dead-end and coast flags; a way to find "remote" ground.

## Settlements and towns

**Old rule(s):**
- Every people has 2-3 settlements (only 2 when space is tight) "in different, non-neighbouring rooms of its biome" (ledger "Every people has 2-3 settlements", C17; `08-rooms.md`; `room-content.md`) [per room] [adjacency].
- Towns tucked into the room's graph: houses against cliffs beside paths, several together, using the room's glades and paths as they are; no 90 m clearing; not necessarily mid-room (ledger "Towns are tucked into the room's graph") [path graph] [room size].
- Town or settlement takes the glade at the room's deepest point, radius depth minus 22 m within 10-28 m (settlements 20 m); `fitTown` 6-15 buildings, about 1 per 120 m2, signposts at exits and forks; settlement and ruin take the glade nearest the owned area's centroid among those with r at least 0.85 of the room's largest (`09-terrain-v5.md` Places; `room-content.md`) [path graph] [room size] [room id].
- Homesteads often in a human town's room, in half of town rooms by `room-content.md`, a few alone in tier 1-2 wilds; hermit huts, labyrinths, forts and castles never in a town's room [per room].
- Half the trainers of a settlement room are of its people (`SETTLED_SHARE`), 30% in neighbouring same-biome rooms (`NEIGHBOUR_SHARE`) (`systems/trainers.md`; ledger "Trainers of the other peoples") [per room] [adjacency].
- Every settlement has beds you can rest in, and a town is perfectly safe (ledger) [per room].
- Metre-based and already v3: footprint discs under 32 m on a 32 m jittered grid, 14 sites (`peoples/dwellings.md`); human villages within about 1 km of the coast, 2-3 towns per biome (`05-peoples.md`, `02-island.md`, `workstreams/world-map.md`) [metres].
**Why it does not transfer:** a town of 6-15 buildings needs flat ground larger than most new rooms (median about 200 m2); "non-neighbouring rooms" is almost vacuous when rooms are tiny; the glade-and-path siting has nothing to attach to.
**To decide:**
- Q11. How does a town stand on small rooms: (a) the generator provides a few large flat pad rooms and towns take them, (b) a town spans several adjacent rooms as one exception to "zero or one point per room", (c) the generator carves a flat pad where a town is chosen?
- Q12. What size is a town, a people's settlement, a ruin, a labyrinth and a fort in square metres or buildings now (old table: town 10 ha, settlement 7 ha)?
- Q13. "Non-neighbouring rooms" becomes: (a) a minimum walking distance between a people's settlements, (b) different districts (Q2), (c) a minimum straight-line distance?
- Q14. "Never in a town's room" for hermits, labyrinths, forts and castles, and "often in a town's room" for homesteads, becomes a metre distance from the town: what distance for each?
- Q15. The settlement trainer shares (50% own people, 30% neighbouring rooms) become what radius, in walking metres?
- Q16. Is a settlement's people tied to its biome by room biome, and what happens at biome blends (old rule: one biome per room, a 30 m blend near an exit)?
**Needs from the terrain:** flat pads of a stated size (Q11 (a) or (c)), a flatness measure per room, a way to mark which rooms and links belong to a town.

## Portals

**Settled** (ledger "Portals"): 24 doors, 4 per biome, each in a small sheltered dead end and never in a town, placed by `scripts/plan-portal-doors.mjs` (`architecture/old-ones.md` "The doors"). Each asks for an element and a move type.

**Old rule(s):**
- The travelspace is a 20x miniature with each portal at its real position; they are stored by id in saves (`SAVE_VERSION 8`, `progress.portals`, `portals.js`, `travelspace.js`) [room id].

**To decide:**
- Q19. How is a portal identified in saves and the travelspace, now that room ids may change between bakes (Q71)?

## The Vault

**Old rule(s):**
- Major point of interest, never in a room with a settlement, "far from the start in rooms", at the end of a long climb, at the top of the snow region (ledger "The Vault is a major point of interest"; Standing rulings) [in rooms] [per room].
- Takes the snow room farthest from the wreck in room-graph hops, within `vaultClimb` 3 levels of the snow top; its gate wants at least 0.55 of the island's maximum room-graph distance (`room-content.md`) [in rooms].
- It is "the highest glade" in its room (`room-content.md`) [path graph].
- The baseline rises about 1.4 per step to L52 in its room; after the Vault a +20 corrupted overlay rises on rooms (`systems/progression.md`) [per room] [in rooms].
- Door logic with 6 apex cards is unchanged by the terrain (ledger).
- v3 `siteVault` picks the highest flat bench, 70 m clear of settlements (`systems/corruption.md`) [metres].
**Why it does not transfer:** hops of rooms no longer measure distance; the 0.55 fraction and the 1.4-per-step rise were fitted to 42 rooms.
**To decide:**
- Q20. "Far from the start" becomes a walking distance in metres: a fixed figure, or a fraction (the 0.55 idea) of the island's greatest walking distance?
- Q21. Does the Vault need a flat pad of a given size (Q12), and is it the highest ground in the snow, or the highest flat ground?
- Q22. The L52 baseline and the 1.4-per-step rise: kept as level per metre of walking route (Q35)?
**Needs from the terrain:** walking-distance field from the start; the highest flat ground in snow; a snow summit that is reachable on foot (v7 joins all standable snow ground; which top counts as the summit is not picked).

## Hermits, homesteads, labyrinths, forts

**Old rule(s):**
- Two hermit huts per biome, snow included, in two different rooms, neither coastal; swamp and desert may use coastal rooms, desert only when short of inland (ledger "Two hermits per biome", C14); the swamp and desert fall back to "the coastal room with the least shore" (`room-content.md`) [per room].
- Hermit huts always inland, the opening's abandoned hut by the wreck the one exception; forts and castles inland (ledger "Placement rules") [per room].
- A hermitage is "a remote dead end" glade; a labyrinth "a dead end far from the centre" (`room-content.md`); chests at dead ends (`systems/economy.md`) [path graph].
- The Rememberers' cave is the deepest cave's highest mouth; the speaker hermit stands 2-4 hops from it; one `swimquest` hook sits in a swamp room (`room-content.md`) [in rooms] [path graph].
- `rite.js` uses the hermit "of its room" (`systems/v5-client.md`) [room id].
- Medal forts and labyrinths: see Difficulty.
- v3 metres: 12 hermit huts, 60-280 m off a road on level dry ground, at least 400 m apart, 100 m clear of corruption, at the end of a footpath; two cave hermits (`peoples/dwellings.md`) [metres].
**Why it does not transfer:** "coastal room" and "dead end" were a property of a big room; "off a road" needs a road (Roads).
**To decide:**
- Q23. What is "coastal" and "inland" now: a room touching the sea, or a walking or straight-line distance from the shore in metres (and which distance)?
- Q24. What is a "remote dead end" and "far from the centre": a room with one link, or a minimum walking distance from the nearest route?
- Q25. The hermit's tie to a quest (`rite`, the speaker hermit at 2-4 hops from a cave) becomes a walking distance in metres or a pointer by id: which?
**Needs from the terrain:** coast and dead-end flags, a shore-distance field, tunnel and cave mouths as anchors (Caves).

## Coast: docks and shipwrecks

**Old rule(s):**
- Docks about one per room on average, though many rooms have none; fewer is fine where medal sites take a room's budget (about 0.5 per coastal room as built); short, protruding out from a beach or a low ledge, near a path (ledger "Docks", C48) [per room] [path graph].
- `09-terrain-v5.md` Docks: one per 300 m of waterline, give or take one by seed, where a path comes within 15 m of the water, 9-13 m out [metres].
- Shipwrecks 0-1 per room, on a beach, salvageable and restocking slowly; older wrecks on other rooms' beaches (`quests/opening.md`); the wreck beach pixel 1.2-2.6 m from the sea, the survivor 6 m inland (`room-content.md`); v3 siting at 500 m (lee) to 220 m (windward) spacing (`workstreams/shipwrecks.md`) [per room] [metres].
- Coast kinds: beach, low rocky ledge, high bank 5-10 m (ledger "Coast kinds"); 47% rocky, the start room is all beach (`09-terrain-v5.md`) [per room].
- Walked ground never dips below sea level (ledger; it cites old room ids as evidence only).
- `07-journey.md`: "coast and deep water bound every room" [room size].
**Why it does not transfer:** "per room" mixes a coastline of metres with a count; a coastal new room is a small patch of shore.
**To decide:**
- Q26. Docks and wrecks as a rate per kilometre of coast (the old 1 per 300 m is a candidate), or as a count per coastal room, or per district (Q1)?
- Q27. Does a dock or wreck need a minimum beach length, and a path (a link) within 15 m of the water, and is the 0.5 per coastal room as built rescaled?
- Q28. Do shipwrecks keep to beaches only, with a minimum spacing in metres?
**Needs from the terrain:** coast access points with coast kind and shore length, beach length, a reachable room near each.

## The opening and the first town

**Old rule(s):**
- Start on a sandy beach in a coastal forest room with the shipwreck on it; the hut stands 10-30 m from the shore (ledger "Opening") [per room] [metres].
- "The first town is a short walk away", over a clean, routable path. Ruled: "Its distance in metres is to be decided (2026-12-13)." The old form was "one room away", and the first town is a bare neighbour over a two-way unlocked path edge with no guardian (`room-content.md`); the wreck and town form the "starting ring", band 1-2, never corrupt [adjacency] [room id].
- Reachable by L3-5; the opening rooms hold the normal number of trainers, but no challenger stands near the road from the wreck to the first town; the start room holds at least one corruption zone, with 1-3 glades [per room].
- Wreck glade 8-11 m from the waterline and hut glade 13-17 m in (`09-terrain-v5.md`) [path graph].
- `safe[roomId]` discs: opening 60 m, hut `HUT.r`+20 (`room-content.md`) [room id] [metres].
- Mixed room and metre rules (`quests/opening.md`, `systems/danger.md`): a starting ring within 160 m of the hut (`DOORS.hut`), Duskmane within 26 m, `START_RING.pack` 1, a level-3 starter, a hut within 160 m 60% lower, `TOWN_DOOR` 100 m [metres].
- v3 metres: cove town band 600-1500 m (`OPENING.village`), starting ring within 400 m of the cove (`wildlife/spawn.md`) [metres].
**Why it does not transfer:** "one room away" has no meaning when the room holding the wreck is a few metres wide; the safe road and the starting ring were tied to two named rooms.
**To decide:**
- Q29. How many metres of walking from the wreck to the first town, and is that figure a band (min and max)?
- Q30. Is the first town on the same coast or inland, and in which biome (forest, as the start)?
- Q31. "No challenger near the road" becomes a corridor in metres along the walking route: what width, and is the route the shortest walking path or a designated road?
- Q32. The starting ring becomes a disc, a walking radius, or the rooms within N metres of the hut: which, and which of the 160 m, 400 m and 100 m figures stand?
- Q33. How does the start room's guaranteed corruption zone work when the start is a tiny room: a zone near the start within N metres?
**Needs from the terrain:** a start site (coast, forest, beach long enough for the wreck), a first-town pad within the Q29 distance, a clean walkable route between them with no drop or ford, a walking-distance field from the start.

## Difficulty: baselines, danger gradient, gates

**Old rule(s):**
- Danger gradient inside every room: the main roads sit at the room's baseline and are the safest ground, corners average 4 levels above it, spread ±1 to L8, ±2 to L20, ±3 after; neighbouring rooms have their own baselines; danger is a value that varies point to point (ledger "A danger gradient inside every room", C35) [per room] [room size] [path graph].
- `wayField(world, room)` gives 0 on a road and 1 at 70% of the way to `MIN_FAR_M` 60 m or the room's farthest point; chests rank remotest first; `WILD.hardFar` (`systems/danger.md`) [per room] [path graph].
- Levels: tier floor plus 1.5 per hop from the tier's entry rooms, band ±2; tier bands forest 1-12, swamp and canyon 13-24, jungle and desert 25-36, snow 37-48; across an unguarded edge a room is held to 4 over its neighbour (`room-content.md`) [in rooms] [adjacency].
- Growth patch: difficulty spreads like a patch; the next-easiest room often does not touch the last, but touches some room already passed (ledger "A growth patch and a tight level band", C42, C34, C35); the 37 clean rooms take a visit order from the graph, baseline +1.4 per step (`systems/progression.md`); the Vault room's road L52, corners L58-60, last door L54, 1.12 per level of gap [in rooms] [adjacency].
- Door guardian at baseline +2; a clean guardian uses the higher baseline of its two rooms, a corrupted one its corrupted room's; 1-2 visible blockers on a room's roads at baseline +5-6; a door well above its room makes the room boring, unless it joins rooms far apart in level, a gate to come back to (ledger "A door guardian stands just above a room's baseline", C42, C43) [per room] [adjacency].
- `room-content.md` guardians: one on every unlocked biome-to-biome door and every door into a corrupt room, none on wreck-to-town; level the higher baseline +2; tiers common under 25, seasoned 25-41, formidable 42+; `visible` for a jump of 8 or more; about 1.1-1.3 per room; `guardStep` 3 m inside the door [adjacency] [metres].
- Gates by biome door and chokepoint: every doorway between biomes has a gate; more than half of fight gates are trainers (C26); a big jump gets a powerful gate seen from afar; a border passage is tougher ground; advancing "always requires passing through some chokepoints where wild creature or trainer guardians can be placed"; `systems/danger.md` derives gates from tier-border position, not from room shape [adjacency] [room size].
- Road gates: a fixed challenger "in a third of the rooms past the opening" at 80% up the room's band (`GATE_ROOMS`, `GATE_BAND`, `systems/trainers.md`); blockers 1-2 per wild room outside the ring (`CONTENT.blockers`) [per room].
- Medals: "These snobbish trainers block perhaps half of the room doorways"; a trainer keeps every clean door from L15 up and quiet doors until they hold half of all doorways (38 of 76 on seed 1, `CONTENT.guard.keeperShare`); the medal count a door asks for is computed from rooms open before it, at least 3 levels under it; 18 medal sites along the growth order, never in a town's or corrupted room, in threes (a fort a little over its room, a fort far over it at room +18 and at most L50, a labyrinth), about 28 in all (`quests/gates.md`) [per room] [adjacency] [in rooms].
- Quest gates: about ten before the Vault, 1, 2, 2, 3, 2, 3, 2, 3, 3, 3 quests, 24 in all (`QUESTS_AT`); the 37 clean rooms cut into 11 regions; the first keeper near the door, the others "out in other rooms of the region"; places drawn from "rooms reachable by then"; a one-way drop can cut off rooms (`quests/gates.md`); locks and keys on edges, loops at least 3 hops apart, a level-up every 2-4 fights (`08-rooms.md`) [in rooms] [adjacency].
- Hard rooms: `hard.share` 0.15 of a biome's rooms (at least 1), no major point of interest, never corrupt or a chokepoint; the cheapest path to each room has a strongest guardian at most 6 over the room's band top (`room-content.md`) [per room].
- Easy fights at a town's door: 20% lower level; the safest path is the level test, within 1-2 levels (ledger) [metres] [path].
- Corrupted rooms L65-85 (`progression.md`) [per room]. Apex lairs at L38-46, open to anyone, are ruled out (ledger "Apexes also roam the world").
- Rooms are places you stay: a rested outing covers about a third of a room; "visiting about 35 of 42 rooms"; an average room gets about 6 visits, a frequented one 12-20 (ledger "Travel and revisits", "Rooms are places you stay"); `systems/playtest-sim.md` "medals and quests in rooms that pay little" [per room] [room size].
- Companions on entering a clean room rise to its low level plus 1; rooms whose roads are under L5 turn challengers into chatters, under L20 pros into chatters (`systems/trainers.md`) [per room].
**Why it does not transfer:** a baseline per room gives thousands of baselines that differ by tiny steps; "road to corner" needs a road and a room big enough to have a corner; door guardians and doors assumed a few big-room doors; hop counts and 1.5 per hop were fitted to 42 rooms.
**To decide:**
- Q34. What carries a level baseline now: (a) a smooth field over the island (function of walking distance, growth order and biome), (b) one value per district (Q2), (c) one value per room read off a field? Which tier and level bands per biome survive?
- Q35. The 1.5-per-hop and 1.4-per-step rises, the 4-over-neighbour cap and the L52 Vault road: become a level per metre of walking route (what rate), or stay per district step?
- Q36. The danger gradient "road to corner, +4" becomes: (a) +4 at a set walking distance off the nearest main route (what metres), (b) by distance from the safe core of the nearest settlement, (c) by room size and depth. What is "a road" here (Roads, Q60)?
- Q37. Growth patch: what is the unit of the growth order, and what is "touches a room already passed" at room scale?
- Q38. What is a door for guardians: (a) every link that crosses a biome border, (b) a chosen set of chokepoint links, (c) any link whose two sides differ in baseline by more than a threshold? How many metres inside the link does the guardian stand (old 3 m)?
- Q39. Gate and blocker counts "a third of rooms", "1-2 per room", "half the doorways", `hard.share` 0.15: restated per district, per area, or per kilometre of route?
- Q40. "A clean guardian uses the higher baseline of its two rooms": two small adjacent rooms differ by almost nothing, so is the gate at the baseline step where it crosses a biome or tier border only?
- Q41. Medal sites (18, about 28 forts and labyrinths, never in a town's or corrupted room) and the medal counts per border: how many per biome and how spaced in metres; what is "a doorway" for a snobbish trainer?
- Q42. The ten quest gates and 11 regions: what does a region now consist of (rooms, a district, a part of the walk graph cut by chokepoints), and who cuts it?
- Q43. Easy fights at a town's door (20% lower): within what walking radius of a settlement?
- Q44. Hard rooms (0.15, no major point of interest, never a chokepoint): do they stay as a share of rooms, or become hard zones of an area?
- Q45. "A rested outing covers about a third of a room", "about 6 visits per room" and the pacing sums (35 of 42 rooms visited): restate as metres or area walked per outing and per run?
**Needs from the terrain:** articulation points and chokepoint links (a link whose removal splits the graph), the walking-distance field, a measure of how much ground lies beyond a link (to rank gates), a way to find the biome-border links.

## Creatures and trainers

**Old rule(s):**
- Every room outside a town's safe area holds wild creatures, affined to its biome (ledger "Every room outside a town's safe area") [per room].
- "A room of about 300x300 m holds around 100-200 wild creatures", a wild fight every 10-40 m on a path through (ledger "The wilds are thick"); `WILD.cell` 20 m with `WILD.fill` 0.6 gives a median of about 170 per room; 100-200 per room, half a room about 40 fights, 37 rooms about 1,500 fights; roads hold about a fifth (`WILD.roadQuiet`) (`room-content.md`, `progression.md`) [room size] [per room].
- Rooms draw from rosters of 8-12 kinds with flat weights, about 3% of the whole game at most per kind (ledger "Wild kinds are spread evenly") [per room].
- Trainers: 8-12 per room, "deliberately many because rooms are big spaces", a trainer every 4-10 wild fights, trainers in 12% of rooms (`roomWild`), spots 40 m apart ranked ways before glades, about half the doors get a trainer 12 m inside with notice 28 m, wanderers walk the room's ways, none near the opening road (`systems/trainers.md`) [per room] [room size] [path graph].
- Trainers of the other peoples wander the rooms holding a settlement and neighbouring same-biome rooms; companions follow around the room and into neighbouring rooms (ledger "Trainers of the other peoples", "Travelling together") [adjacency].
- Trainers are found "as random encounters in rooms and at gates between rooms"; side-quest trainers; scuffles with "a wild creature of the room"; tips ask about "this creature of the room" [per room].
- Dusk and dawn restock about 5% of beaten content per room, re-rolled from the day's seed (`rollOf(seed, room, day, hour)` in `src/pocket/stock.js`, which "on a shared room" each client keeps); doorway guards stay cleared [per room] [room id].
- Apex lairs: a guaranteed lair on the room's remotest standable ground (`WILD.lair`, `lairStep` 16 m), each of six apex families in a hard room, plus rolls as rare wilds in hard rooms; Morrowmaw's pool lair [per room] [room id]. Now: a quest's apex stands only for its quest, and about four of each kind roam the island's remote, high-difficulty corners, none between L30 and L60 (ledger "Apexes also roam the world").
- Metre and cell based already: 48 m cells, one group per cell per day, odds 0.75 times fit times a road factor (`SPAWN.roadQuiet` 0.4), nests at odds 0.3 within 40 m, about 2,000 groups a day, 76 per km2 (`wildlife/spawn.md`); `nests.md` day-seeded by cell; `WildWorld` fills 48 m cells within 170 m [metres].
- Swamp water per room (2-4 channels, `scatter.js`, `roomWild({water})`) [per room].
**Why it does not transfer:** a count "per room" would give thousands of rooms the same 100-200 creatures, and a 3-cell room cannot hold even one trainer spot; the "room's ways" and "farthest point" are gone.
**To decide:**
- Q46. Wild density is by distance: a wild creature about every 15 to 30 m (ledger "The wilds are thick"). Do tiny rooms hold creatures at all (an empty room is allowed)?
- Q47. Trainers: 8-12 per 9 ha, or kept as the ratio of one per 4-10 wild fights only? Where do they stand without "ways": at links, at chokepoints, along the main route?
- Q48. Rosters of 8-12 kinds: per district, per biome, or per tier band of the level field (Q34)?
- Q49. Restock: 5% of beaten content per what unit, and the seed key becomes what (a district, a cell, a world coordinate) instead of a room?
- Q50. Apex lairs: how many per species (one guaranteed), and where: the remotest standable ground of a hard zone (Q44), measured by walking distance?
- Q51. The "neighbouring rooms" radius for peoples' trainers and travelling companions, in metres?
- Q52. How do swamp water channels and the wild-water rule work now that water belongs to terrain (v7), not per room?
**Needs from the terrain:** a standable-area measure, an ordered walking distance from route and from settlements, water polygons or a field, the cell grid agreed with `wildlife/spawn.md`.

## Corruption

**Old rule(s):**
- Up to about 30% of rooms wholly corrupted from the start, a ceiling the planner approaches after keeping clean rooms connected to the wreck and leaving room for hermits, places and hard rooms (ledger "Up to about 30%", C15); at most half of any biome (13 of 42 targeted, 6-9 achieved); only rooms with at most a labyrinth or cave mouth qualify, never the starting ring or beside it (`room-content.md`); "about 30% of rooms wholly corrupted ... many others hold a zone or two of 1-3 glades" (`07-journey.md`, `workstreams/corruption.md`) [per room] [adjacency].
- Borders blend into corruption as you go in; the guardian on the way in is corrupted (+4) too (ledger; `room-content.md`) [adjacency].
- Corruption zones are medium points of interest, "often one or two", each covering 1-3 glades with one seed guardian (ledger "Corruption zones are medium points of interest"); a clean wild room has a zone at odds 0.35 and a second at 0.25, with the guardian at band top +4 (`room-content.md`); the start room holds at least one [per room] [path graph].
- v3 metres or km2 (superseded): one zone per 1.2 km2, 15% of land; cave goo 3-6 systems at least 900 m apart (`caveGoo(graph)`); `ZoneClearing` announced to "the room's `taken` registry" (`systems/corruption.md`); the goo bleeds past biome borders (ledger "Zone spread") [metres] [room id].
- World data: `corrupt.bin` feeds `corruptAt`; "wholly corrupted rooms and zones from `world.json`" (`systems/v5-client.md`); corrupted-creature rules are per creature, not per room [room id].
**Why it does not transfer:** "30% of rooms" over thousands of tiny rooms is no region at all; "1-3 glades" has no glade to count; the old zone rule collides with zero or one point of interest.
**To decide:**
- Q53. "30% wholly corrupted": 30% of area, of rooms, or of district area? Are corrupted regions contiguous blobs of rooms or scattered?
- Q54. A zone's size in metres (the old 1-3 glades at about 46 m spacing is roughly 50-150 m across) and number per district; does a zone count as the room's one point of interest?
- Q55. What keeps the clean world connected to the wreck: the walk graph without corrupted rooms must stay one component from the start; accepted as a rule, and does the corrupt ground need its own entry guardian at each link (Q38)?
- Q56. Where does a zone's guardian stand relative to the seed, and how is "a corrupted guardian uses its corrupted room's baseline" read for a region of many rooms?
**Needs from the terrain:** a connectivity test excluding a chosen room set (computable from the link graph), a region shape that can be blended at its border.

## Caves and tunnels

**Old rule(s):**
- At least 5 cave mouths per biome, fewer in the swamp (ledger "At least 5 cave mouths per biome"; `workstreams/world-map.md`); a cave entrance is a medium point of interest [per biome].
- A cave mouth is "the nearest wall to a glade" (`room-content.md`) [path graph].
- Caves where "about half come out a few rooms away" (`08-rooms.md`) [in rooms].
- `CavernQuery` per biome (`02-island.md`); the Rememberers' cave and two cave hermits [per room] [path graph].
- Creatures guard cave entrances; cave corruption (see Corruption).
- Ruled for the new caves already: each has its own level gradient, from 2 to 10 over the overworld's baseline at its spot (ledger "Caves are a step up, not the end"). They are planned after the overworld (`roadmap.md` "Caves").
**Why it does not transfer:** v6 has short tunnels as links, not caves; cave mouths had a wall and a glade to attach to.
**To decide:**
- Q57. Are cave mouths a new kind of anchor the generator places on rock faces, and do the "5 per biome" count tunnel mouths too?
- Q58. "Comes out a few rooms away" becomes a distance in metres, straight line or walking?
- Q59. Does a cave entrance count as the room's one point of interest where it stands?
**Needs from the terrain:** cave and tunnel mouths as named anchors with a position and a facing wall.

## Roads and signposts

**Old rule(s):**
- Roads like v3's, with signposts where roads meet (ledger "Roads"); roads are thin (C37); "perhaps some hierarchy of central roads and minor side roads" (ledger "A room is a unit of contiguous access"); the main road is the safest ground [path graph].
- `roads` are an MST of towns over path, bridge and door edges (`systems/v5-client.md`); town signposts at exits and forks (`room-content.md`); two graphs, the room graph and the path graph per room (`09-terrain-v5.md`) [path graph] [adjacency].
- Metres: route directions within 1,500 m, hearsay within 2,600 m (`systems/town-names.md`); tip triggers by nearness to road, cave and maze (`systems/tips.md`); the debug overlay of borders and path graph (ledger "Room overlay") [metres].
**Why it does not transfer:** v6 has no road hierarchy; the old road ran through each room's path graph.
**To decide:**
- Q60. Are roads drawn on the link graph after the fact (a minimum spanning tree or shortest routes between settlements and the Vault), or are some rooms generated as road rooms?
- Q61. How many tiers (main road, side path), and does a road follow only links that are level and walkable both ways?
- Q62. Where do signposts stand (at forks in the road graph, at settlements), and what do the tip and direction triggers (1,500 m and 2,600 m) measure from?
**Needs from the terrain:** a road layer that every other rule (danger gradient, trainers, creature quiet roads, first-town route) reads.

## Swimming and water

**Old rule(s):**
- No swimming at first; swimming comes from a tamed water creature about 50-75% of the way to the Vault, only in the swamp; swimming is forced: you cannot proceed past a point, or reach someone whose help you need (their hut), unless you swim, and learning it "opens a new region" (ledger "No swimming at first", "Swimming is forced", "Swimming stands between you and Morrowmaw") [per room].
- Wading under 1 m anywhere; deeper blocks until you swim; water cushions a fall (ledger "Movement and water") [metres].
- C60, settled 2026-12-13: small remote pieces of walkable ground may stand cut off, some regions are reached only by swimming, and water is a barrier (ledger "Walkable ground is joined, small remote pieces excepted"). v7 builds no swim gate; v8 builds none either: its cut-off ground is isles of at most 10,000 m2 (`13-terrain-v8.md`, Links).
- The hermit reachable only by swimming, the `swimquest` hook in a swamp room, the swamp channels per room (Creatures and trainers) [per room].
**Why it does not transfer:** forced swimming assumed rooms and doors that water could wall off; v6 and v7 make everything reachable on foot, and no terrain yet builds a region behind water.
**To decide:**
- Q63. When a swim gate is authored, is it a removed or broken crossing at a chosen chokepoint, a deep channel kept deliberately across a link, or one swim-only region (and which)?
- Q64. What reaches which chokepoint: must the swim gate wall off a region that is worth reaching (a hut, the region beyond), and how does it keep the rest of the "reachable from all other walkable ground" guarantee?
- Q65. Is the 50-75% of the way to the Vault measured in walking metres, in levels, or in quest gates?
**Needs from the terrain:** a flag per ford, plank and log link marking whether it may be removed for a swim gate, with a way to list the regions each removal would cut off.

## Terrain criteria that died with the old room

**Old rule(s):**
- R1-R18 (`09-terrain-v5.md` "One sheet"), all per old room: R1 one sheet, R2 no wraparounds, R3 slope 20 degrees or less with at most 25% of floor over 20, R4 at least 3 crossovers per room (swamp and desert exempt), R5 honest crossovers, R6 ledges at least 50% of path length (30% swamp and desert), R7 1-3 barrier cliffs per room, R8 step borders 4.2 m or more, R9 cliff heights with none 3-4 m, R10 at least one ladder, rope or drop per room, R11 cliff angle shares by biome, R12 look, R13 seamless borders, R14 even glade spacing, R15 meandering corridors, R16 floor fills the space, R17 thin barriers of at most two bushes, R18 about 80% of gaps walled. R4-R6, R10 and R14-R16 and R18 also need the path graph [per room] [path graph] [room size].
- "Rooms are 80%+ walkable" and "only 10-20% walls" (ledger "The terrain musts"; `09-terrain-v5.md`) [room size].
- "The rooms are the only terrain drawn", with no elevation mesh beneath (ledger, 2026-11-06) [per room].
- Steep rooms are "trail rooms"; a climb of H metres is H / 0.3 metres of ramp; a third to half of a steep room's path is ramp at about 17 degrees; glades stay flat (ledger "Walked ground is at most rolling hills", C53) [room size] [path graph].
- Glade spacing 34 m (minimum 20), glades 20 m in from every border, corridors up to 2 spacings, exits 7-9 m inside the cell line, ladders and ropes on cliffs of 4 m or more (at most 2 ladders and 1 rope per room in four biomes), terraces 9 m apart, `ramp` 12 m, `TERRA.link` 20 m, "a room that fits none throws" (`09-terrain-v5.md` Places and Terraces); `check-v4-rooms` allows at most 30 nodes (`08-rooms.md`) [room size] [path graph].
- Debug overlay of borders and path graph; per-room shadowmap baking (wish list); forest density per glade (46 m glades, `dress.mjs` `GLADE`) [path graph].
- Already stated in the ledger as unit-free and kept: one-way drops, cliffs 5 m or more between rooms, most walked ground no steeper than 20 degrees and some to 30 (C56), the terrain never tears.
**Why it does not transfer:** the ledger says R1-R18 describe the abandoned v5 room; carry-over to v6 is open.
**To decide:**
- Q66. Which R-intents are meant to live on in v7, as a rule per area or per route rather than per room: slope shares (R3), crossovers and three-dimensionality (R4, R5), ledge share of paths (R6), cliff heights and the 3-4 m gap (R9), ladders or drops (R10), thin foliage barriers (R17, R18, and foliage is decoration by C57)? Which are dropped?
- Q67. Does "80% walkable" survive as a share of ground in an area, and is "rooms are the only terrain drawn" kept or retired?
- Q68. The steep-room ramp rule (H / 0.3, a third to half of a path) and "glades stay flat": do they apply to v7's tilted-plane rooms?

## Technical: ids, saves, netplay, bake, sim, gates

Taken from the docs; the code has not been audited.
**Old rule(s):**
- "Nothing keys on a room id, a fixed size or a fixed height" (ledger "Built to survive re-rolls"; `systems/v5-client.md`) yet the docs key on ids [room id].
- Netplay: "Netplay keys by position, not by room id" (`09-terrain-v5.md`, ledger), against `08-rooms.md` "relay keys rooms by graph node id; wild creatures simulate per room", `systems/netplay.md` "one log per room" and "Events reach every client in the room", and `v5-client.md` relay `skip` and `room=`, `FightShare`, `WorldClock` "Room time" [room id] [adjacency].
- Saves: `rollOf(seed, room, day, hour)` and stock saved per game (`systems/danger.md`); `progress.portals`; `safe[roomId]`; the package key `hash(format, seed, rooms, relief, ...)`; scenario saves refused in a netplay room [room id].
- Bake: `world.json` holds the room graph (biome, tier, level band, doors, locks), the island walk graph, `planContent`, sited places; a `.walk` region byte holds the owning room for content lookups; `cover.bin` and `corrupt.bin` feed `roomWild` and `corruptAt`; "Rooms run 201-565 m, so per-room streaming would make cost depend on the room count"; door joints listed by room id; island bake with a draw per room, per-room LOD and the 4 nearest rooms sculpted in a worker; `v6-bake.mjs` bakes 256 m tiles with 99 tiles, 38 MB [room id] [room size].
- Sim and bot: the sim plays the graph, "rooms in place of `cellGroup`", minutes per room; the bot's `memory.js` keeps what it learned "per kind and room"; a completionist mode "visits every room"; a fuzz walker; the gate `check-world-matrix` runs seeds 1-4 by rooms {20, 42, 90} by relief {1, 2} and asserts the ledger rules (two hermits per biome inland, a guardian on every biome door, about 30% corrupt) [room id] [in rooms].
- Gate scripts keyed on rooms: `check-v5-content.mjs` (42 rooms, plus 20 and 90), `check-v5-wild.mjs`, `check-v5-places.mjs`, `check-v5-lab.mjs` (rooms 44, 76, 33, 74, 5, 15, 30; known limits rooms 4, 16, 35, 52, 60), `check-v5-dry.mjs`, `check-game-gates.mjs`, `check-game-medals.mjs`, `check-game-trainers.mjs`, `check-game-levels.mjs`, `check-v4-rooms.mjs`; `planContent(graph,{seed})` returns `{opening, rooms, guardians, locks, shortfalls}`; "Room count is a knob (target 42, 7 per biome)" [room id] [in rooms].
- Code modules named in the docs as keyed on rooms (not audited): `src/v4/graph.js`, `room.js`; `src/v5/` `content.js`, `wild.js`, `places.js`, `towns.js`, `room-lab.js`, `terra.js`, `island.js`, `swamp-water.js`; `src/pocket/` `stock.js`, `medals.js`, `quests/gates.js`; `src/game/play/` `sites.js`, `wild-source.js`, `trainers.js`, `company.js`, `fight-share.js`, `portals.js`, `locks.js`, `rite.js`; `src/game/bot/`, `src/sim/`; `src/v6/` is cell, room and link based and nothing in the game reads it.
**Why it does not transfer:** with thousands of rooms that may be re-cut by every re-bake, a room id is not a stable save key, and per-room streaming and per-room sync are far too fine.
**To decide:**
- Q69. What do saves key on: world position or a coordinate cell, a stable id from the generator, or a district id (Q2)? Must progress survive a re-bake or generator change?
- Q70. Does netplay stay keyed by position, and how are wild and trainer stock and events shared (a cell, a district, a radius)?
- Q71. Are room ids deterministic from the seed and the generator version, and is a content record (portal, hermit, vault) keyed by id or by coordinate?
- Q72. What replaces `cellGroup`, room-minutes and "visits every room" in the sim and bot: walking distance, districts, or points of interest? Does the matrix sweep over seeds and areas instead of room counts {20, 42, 90}?
- Q73. Streaming and bake cost no longer depend on room count: is a district or tile the streaming unit?
**Needs from the terrain:** a stable id scheme, a district or cell hash for stock and saves, a walk-graph export the bake and the sim both read.

## Already unit-free

- Drops: 4 m or more kills, none at 3-4 m, up to 2.5 m no damage; wading under 1 m; the parasail from the Vault; walking at 3 m/s.
- Per biome: 4 portals, 2 hermits, 2-3 settlements per people, at least 5 cave mouths; elements, rosters, the 6 apex families; the Vault door and its 6 apex cards.
- Ratios and rates: a wild creature every 15-30 m, hearing range 18 m, a trainer every 4-10 wild fights, 5% restock per dusk or dawn, roads hold about a fifth of the creatures, up to 6 a side, 3% of the whole game per kind at most, level cost 8 fights, 1.12 per level of gap, tier worth 8 and 7 levels, night lifts one level.
- Targets: 20-30 fights an hour, 1,500-2,000 fights, 30 human hours to the Vault, the strongest about L50, the first settlement at L3-5.
- Metres already: the hut 10-30 m from the shore, human villages within 1 km of the coast, the v3 dwelling spacings (footprints under 32 m, hermit 60-280 m off a road, 400 m apart, 100 m clear of corruption), the 48 m spawn cells, nests within 40 m, the travelspace at 1/20, route directions 1,500 m, hearsay 2,600 m, the 0.5 m near-camera mesh.
- Terrain-level, set by v6 and v7 (`10-terrain-v6.md`, `11-terrain-v7.md`): bridges go somewhere, everything but small remote pieces and swim-only regions is reachable on foot, no survivable dead end, snow cliffs slope, most walking at most 20 degrees.

## Order of work

- Sculpting the world stays first (the ruling); nothing below is built until v7 is accepted.
- First: the larger unit (Q1-Q3) and the walking-distance field from the start, because almost every distance, share and radius above hangs on them.
- Next: roads (Q60-Q62) and the coast, dead-end and chokepoint flags, since the danger gradient, trainers, hermits, docks and gates read them.
- Then the level field (Q34-Q36, Q43), because guardians, medals, quest gates, apex lairs and creature tiers all take their level from it.
- Settlements need the pad decision (Q11) before portals, the Vault, hermits and the opening can be placed; the opening (Q29-Q33) is the first playable slice.
- Guardians and gates (Q38-Q42, Q63-Q64) come after levels and chokepoints; swimming gates once a terrain builds swim-only regions.
- Saves, netplay, the bake, the sim and the gate scripts (Q69-Q73) move last, but the id scheme (Q71) is chosen early so nothing new keys on a room id.

## Not covered

This doc is built from the design docs, not from code. The docs read for rules were `00-requirements.md`, `10-terrain-v6.md`, `11-terrain-v7.md` and the cited sections of the bible. Code under `src/`, `scripts/` and the gates was not read; the module and script lists above are from what the docs say, not audited. Only grepped, with no per-room rules found beyond those here: `systems/respect.md`, `trust.md`, `combat.md`, `eggs.md`, `wildlife/habitats.md`, `creatures/roster.md`, `flora/scatter.md`, `props/placement.md`, `architecture/styles.md`. `systems/brewing.md` (forage spots per 8 m cell) and `peoples/leafkin.md` (glade marks) were listed but not studied.
