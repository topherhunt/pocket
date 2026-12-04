# How shipped open worlds feel wide open while being a graph of paths

Evidence status: public primary material on Genshin's terrain construction is nearly absent (the GDC 2021 talk is paywalled and its summaries say nothing about cliffs). Claims tagged [SRC] come from a page I opened or a search result that quoted it; claims tagged [INF] are my inference or recall from playing and real geology, with no source. Treat every [INF] as a hypothesis to test in the lab, not a finding.

## 1. Terrain composition

[SRC] The GDC 2021 talk "Genshin Impact: Crafting an Anime Style Open World" (Haoyu Cai, miHoYo) covers art-style pillars, character and setting design and the world-building pipeline, and coverage describes rendering, lighting and stylisation rather than terrain meshing: https://gdcvault.com/play/1027538/-Genshin-Impact-Crafting-an and https://gamedeveloper.com/design/learn-about-the-making-of-i-genshin-impact-s-i-open-world-at-gdc-2021. Slides are not free, so I could not verify any cliff-kit detail.

[SRC] Genshin runs on Unity (https://en.wikipedia.org/wiki/Genshin_Impact). A hobbyist tutorial claims the environments rely on modular assets and layer rocks and decor on top of a base terrain (https://www.xp-pen.com/blog/genshin-gaming-environment.html), but it is not a miHoYo source and gives no kit details. A Polycount thread lists Genshin among games whose cliffs people admire and asks how they are built, with no authoritative answer (https://polycount.com/discussion/comment/2791595).

[INF] From playing: the walkable ground is a smooth, low-frequency heightfield with painted grass, and the dramatic relief (karst pillars, border walls, canyon sides) is mostly hand-placed large rock meshes standing on or cutting into it. The ground you walk is overwhelmingly gentle; vertical bands are thin in plan view (a few metres) but tall (several to dozens of metres), so a cliff reads as a wall of one character-height multiple repeated, not a slope. Typical small ledges are roughly 2 to 4 character heights (about 4 to 8 m), border cliffs far taller. I have no measured ratio of gentle ground to cliff band; for planning, assume cliff band is a small share of plan area (guess 10 to 20 percent) but a large share of what is visible, because walls face the camera.

[INF] Edge treatment that reads well in Genshin: a rounded, slightly overhanging grass lip, a darker rock rim a hand-width below it, a vertical or faintly inward-leaning face with large flat strata planes, then a talus skirt of boulders and a colour change (darker, wetter ground) at the base. Variation along a run comes from a rhythm of buttress and recess (inference: the same wall is never straight for more than roughly 20 to 30 m), occasional ledges, cave mouths, waterfalls and a vegetation tuft on the rim.

## 2. Structure: why paths are more closed than they look

[SRC] Critics describe the regions as joined by narrow passages with set paths rather than free exploration, and as feeling more like instanced dungeons in places: https://vortexgaming.io/en/postdetail/1249621. This is opinion, but it matches the design goal here: the openness is visual, not topological.

[SRC] Breath of the Wild (CEDEC 2017, via Matt Walker's translation) uses the "triangle rule": triangle terrain lets the player go over or around, and also blocks the view so something can be revealed gradually; rectangles hide things completely: https://gist.github.com/idbrii/e39fe96279aa1670319bfa521d907399 and https://gigazine.net/gsc_news/en/20171004-breath-of-the-wild-design-secret. Three sizes: large triangle as landmark, medium as screen for landmarks and routes, small as pacing. Heat maps showed testers following the same routes, so objectives were spread out and given varying visibility ("gravity" pulling players in different directions).

[SRC] Topography also steers: BotW key towns sit lower than their surroundings and main roads follow valleys, canyons and rivers, "going down is easier than going up" (fan analysis, https://gamedeveloper.com/design/breath-of-the-wild-open-world-analysis-gravity-to-go-forward). Walking on too-steep slopes is disallowed in BotW (same source); that is the same constraint as the under-30-degree rule here.

[INF] Barrier catalogue for a graph-of-paths world (what Genshin, Xenoblade and Elden Ring visibly use): tall cliff band, ravine or chasm, river too deep or fast to wade, lake, waterfall wall, dense forest edge, boulder or rubble field, ruined wall with a single gate, tunnel mouth in a rock face. Connector catalogue: ramp cut diagonally across a cliff, switchback ledge, stairs cut in rock, natural arch passing under a ridge, plank walkway or rope bridge across a ravine, fallen-log bridge, cave or tunnel that surfaces on another level, ford or stepping-stone line, cliff-top path that is visible from below but entered from far away.

[INF] Over/under crossings are the main device that makes a graph feel like continuous terrain: a road passing under a natural arch while another path runs over it, or a bridge visible overhead as you walk a canyon floor. Aim for at least one visible-but-unreachable overlook per room (you can see a place you will later reach from the other side).

[SRC] Xenoblade Chronicles builds its world on a giant-body concept and puts smaller set pieces inside larger ones, and the Bionis' Leg has high-level enemies you cannot fight yet limiting where you go: https://www.siliconera.com/all-the-little-things-that-made-me-love-xenoblade-chronicles/ , https://goombastomp.com/xenoblade-chronicles-1-gameplay-retrospective/ , https://game8.co/games/Xenoblade-Chronicles-Definitive-Edition/archives/289427. I found no source on arches or overpasses specifically (the Smash stage's arches are noted as inaccessible in the original: https://supersmashbros.fandom.com/wiki/Gaur_Plain) [INF: visible but unreachable arches are exactly the "vertical but fenced" trick].

## 3. Gating and chokepoints that feel open

[SRC] Pokemon Legends: Arceus uses separate open areas reached from a hub (Jubilife Village) rather than one world; areas are large and varied inside but exits go through the hub: https://www.nme.com/news/pokemon-legends-arceus-will-not-be-fully-open-world-devs-confirm-3068107 , https://www.gamesradar.com/pokemon-legends-arceus-map. Counts differ by source (5 or 6 zones).

[SRC] Elden Ring: early progression is largely open and the only mandatory early interaction is acquiring Torrent; Stormveil Castle merges open exploration with interlocking Souls routes and its exit leads to Liurnia; there is also a cliffside path bypassing Stormveil, so the chokepoint is a preferred route, not an absolute wall: https://www.gamedeveloper.com/blogs/how-elden-ring-succeeds-by-ignoring-20-years-of-open-world-design , https://gamespot.com/articles/how-stormveil-castle-embodies-the-brilliance-of-elden-ring/1100-6510147/ , https://culturedvultures.com/?p=176759. Distant odd features signal content (same gamedeveloper link). Note: your design wants no bypass, so leave out Elden Ring's secret cliffside route.

[SRC] Monster Hunter World removed loading between areas to make one continuous ecosystem, and designs slope angle, path width and elevation so monsters and players move smoothly; Ancient Forest is layered with weak outer plains and stronger inner jungle: https://www.invenglobal.com/monsterhunterworld/articles/6549/creating-a-dense-open-world-a-lecture-from-yuya-tokuda-the-director-for-monster-hunter-world. I found no source for narrow connector zones (older games used segmented zones with visible transitions: https://consolepulse.com/multiplatform/monster-hunter/guides/monster-hunter-locations-guide).

[INF] Genshin Stone Gate and region borders: I found no developer statement. From play, each nation edge is a canyon, gate structure or mountain wall with a single legible way through, and the open sea or red-line zone handles the outer rim; Sumeru's desert is ringed by sheer canyon walls and mountains plus dune ridges that hide the map edge. The reusable device: put the chokepoint where two different rock fingerprints meet, so crossing it also changes the palette, and make it a long approach (a dozen seconds of walking in a corridor) rather than a door.

[INF] Hiding the impassable border of an open area such as desert: ring it with a tall ridge or mesa wall whose crest is always lit and distinct, haze deepening toward the rim, dune fields whose crests overlap so the horizon never shows a flat cutoff, and a single canyon mouth that doubles as the exit.

## 4. Verticality with gentle walking

[SRC] BotW: slope-limited walking means big elevation gain is done by routes, not by climbing; important places sit in basins: https://gamedeveloper.com/design/breath-of-the-wild-open-world-analysis-gravity-to-go-forward.

[SRC] Elden Ring's Stormveil first section is described as designed to teach verticality with enemies and rewards placed overhead: https://www.avclub.com/elden-ring-one-year-anniversary-stormveil-castle-1850158135 (as quoted in a search summary) [lift at Altus: no source opened; [INF] it is a gate that converts a vertical wall into a cinematic reveal].

[INF] Devices for large walked elevation gain, with rough lengths to test: ledge switchbacks (3 to 5 legs, each 30 to 60 m long, gaining 5 to 8 m per leg, so 25 to 40 m of gain in about 200 m of walking, comfortably under 30 degrees); spiral path around a karst pillar or butte (one full turn per 15 to 20 m of gain); stairs cut in a gorge wall; a cave or tunnel that climbs inside the mountain and emerges at a vista; a long diagonal ramp along a cliff face (about 1 in 3 grade); a rope-bridge or plank path that crosses between two levels at different heights; a lift or ruin staircase as a gate. Every climb should show the lower area behind and below you, since that is what produces "very vertical" feeling at no traversal cost.

## 5. Composition and art direction

[SRC] BotW rule set: large landmark on the horizon, medium triangle to screen routes, small triangles for pacing, gradual reveal, with the tower approach deliberately a chain hill, structure, tower: https://gigazine.net/gsc_news/en/20171004-breath-of-the-wild-design-secret.

[SRC] Real-world references for Liyue: Zhangjiajie for Jueyun Karst, Tianmen Mountain for Tianheng, Huanglong Five-Color Pond for Luhua Pool; Dragonspine was built around a giant skeleton landmark (summary: https://en.wikipedia.org/wiki/Liyue_(Genshin_Impact) , https://mmobomb.com/news/making-dragon-skeleton-genshin-impact-making-dragonspine , latter page failed to load, so Dragonspine detail is from the search snippet only). Mondstadt references Bern and Miltenberg, Sumeru mixes Middle Eastern, Southeast Asian and Egyptian influences (https://mediacommons.org/imr/node/16495).

[INF] Rules to apply: a landmark visible from every room (and a different one per room); three depth layers per vista (dark foreground rock, mid-tone midground, pale hazy background) with each layer's silhouette a different frequency; haze tinted per region; one dominant hue and one accent per region; place exits so the first frame after a chokepoint is a framed vista with the next landmark centred.

[INF] Genshin region rock fingerprints from play (unverified): Mondstadt, rounded grey-white granite hills with green meadow lips and low cliffs, cool blue-green; Liyue, vertical sandstone and karst pillars and mesas, warm ochre and red-orange, flat strata, pine and bamboo on top; Dragonspine, jagged dark rock under snow and ice shelves, blue-white; Sumeru rainforest, mossy dark rock with giant roots and trunks, saturated green; Sumeru desert, sand-coloured dunes and pale mesa, gold; Natlan, black volcanic rock with red glow, orange; Fontaine, pale limestone, water-cut terraces, blue and white; The Chasm, brown layered rock in a deep pit, amber light; Enkanomiya, floating islands over a dark sea, purple and teal. Use as mood references, not facts.

## 6. Eight to ten biome landform fingerprints (all [INF], real-geology grounded)

1. Karst tower field: steep cylindrical limestone pillars rising 30 to 80 m from flat green valleys, pale grey, mist at the base; barrier is the pillars themselves plus water-filled depressions; connector is a plank walkway ringing a pillar and a cave through its base. Real analogue: Guilin and Zhangjiajie (Liyue's source, above).
2. Tepui mesa: sheer-walled flat-topped sandstone table, dark red-brown with streaked black algae, rain waterfall veils; barrier is a 100 m wall; connector is a single hidden ramp gorge and a tunnel up the interior.
3. Basalt column coast: hexagonal dark columns forming stepped shoreline and tall cliffs, black with white surf, moss on tops; barrier is the column cliff and tidal gaps; connector is a stepped column stair and a sea cave.
4. Hoodoo badlands: striped orange, white and rose hoodoos and caprock spires, rounded eroded foothills; barrier is dry gullies and tight spire clusters; connector is a ridge road along the spine and a natural arch.
5. Travertine terrace basins: stacked cream-white pools with turquoise water and rimstone steps; barrier is the pool tiers (wading too deep); connector is the dry rim path switchbacking up between tiers. Real analogue: Huanglong (Luhua Pool source above).
6. Sea-stack archipelago and cove: chalk or red sandstone stacks and arches with sandbar paths; barrier is sea and surf channels; connector is low-tide causeway and arch-through ramps.
7. Slot canyon maze: narrow red-orange fluted walls 15 to 40 m high with light shafts; barrier is walls and flash-flood sumps; connector is the canyon floor itself and carved steps to rim.
8. Glacial cirque and moraine: bowl-shaped amphitheatre of grey rock, blue ice, boulder moraine ridges, tarn lakes; barrier is ice cliff and frozen lake; connector is a moraine crest path and an ice tunnel to the snowy pass.
9. Giant-tree forest: trunks 10 to 20 m thick forming wall-like bark cliffs, root arches, canopy shafts of light, mossy dark green; barrier is trunk-wall clusters and root-choked ravines; connector is a path spiralling a hollow trunk and log bridges.
10. Mangrove tidal flat and mushroom grove: low, tangled root maze with brackish channels, pale violet glowing caps, soft silty ground; barrier is the channels; connector is boardwalks, root arches and stepping stones.

Suggested elevation mapping (inference): coast, hoodoo or basalt, tidal flat at low altitude; karst, giant-tree, travertine at mid; tepui and slot canyon as the transition band; cirque and snow above. Order them so adjacent regions differ in both hue and silhouette frequency.

## Not covered

Not verified: Genshin cliff height numbers and kit construction, Wuthering Waves, Dragon's Dogma, Ghost of Tsushima, Zanzarah, Tunic, Dark Souls 1, Outer Wilds, Sable, Xenoblade 2/3/X, Elden Ring Altus lift, Stone Gate design intent. Real-geology analogues in section 6 are from general knowledge and no pages were fetched for them.
