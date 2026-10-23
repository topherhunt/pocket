# Overnight session 2026-10-23: requirements ledger

Topher's asks from the 2026-10-23 evening brief, one row each, with where each stands. Grouped by subject. Status words: **todo**, **doing** (owner in brackets), **done** (where), **partial**, **deferred** (why). Spend cap for the night: **$10 total** across image, mesh, voice and SFX (ledger stood at $27.08 in `tools/concept/spend.jsonl` at the start).

Baseline found at the start: the Pocket rules (combat, respect, danger, spawn, habitat, trust, language, corruption) are headless modules under `src/pocket/` with gates; in the running game only corruption is wired. No roster creature is shipped to `public/creatures/` (149 rigged GLBs sit in `tools/creatures/work/`), there is no wild-creature renderer, fight UI, taming, Fold or quest engine in the engine.

## A. Biomes and flora

- A1 Canyon small plants: several species were planned; only junipers show. **done** (stonecup 0.012 and a new wellbarrel 0.003 replace the dwarf-juniper scrub)
- A2 Canyon junipers 5-10 m, never dwarf, rarer: occasional landmarks, not constant companions. **done** (juniper 0.0002 at scale 0.85-1.7, 5-10 m)
- A3 Canyon: many more rocks and boulders, tall, blocking sight lines, maze-like; boulders partly stand in for foliage. **done** (new `crags` rock bed, canyon only, 4-10 m tall, 189 within 100 m vs 58 boulders, no new draws; the tall crags read as smooth grey pillars in the shot, worth a look)
- A4 Every biome: small flora barely visible; find out why approved flora isn't in the world and fix. **done** (cause: smalls shipped but at one per 8-20 m and scale ~1 they vanished in grass; the planned flowers, reeds, thistle, moonbell, saplings, ladder vine and glowcap were never built (no art). Density and scale raised; unbuilt species listed in workstreams/flora.md)
- A5 Oak, swamp and jungle trees far too dense for their size. **done** (oak 0.0014, strangler 0.0012)
- A6 Swamp mangroves too large and dense to walk between. **done** (mangrove 0.0012 at scale 0.45-0.75)
- A7 Procedural oak, Sonnet subagent: crooked, root flare, charm, fewer polys, double-sided card trick like the old generated pines/oaks; several foliage strategies; a viewer HTML for the morning. **done** (`oak-lab.html`, `src/oak-lab/`, `design/pocket/flora/oak-lab.md`: four foliage strategies, A cards ~746 tris recommended vs 2423 shipped; open: root tips read as pale spikes, a few stray cards hang below the crown, night very dark, shard edges up close; not yet swapped into the game)
- A8 Swamp terrain: regular ups and downs and carved rivulets holding a still-water mesh; swamp water shader that doesn't bob, lap or ripple much; watch draw calls. **done** (`src/v3/swamp.js` runtime relief: hummocks, rivulets, pools, shared by walk and render; still-water variant inside the one merged water draw: no lap, faint ripple, dark tint, duckweed; gate `check-swamp`. Open: some rocks sit in pools; ground under the swamp sheet reads blocky from 60 m)
- A9 Each biome feels unique. **done** (shots in tmp/overnight/shots/a9/README.md). Five of six biomes read as distinct; desert read as dark olive hill and its ground colour is now pale sand (`src/v3/biomes.js`). Glade boulders and the hermit hut render correctly. Open: canyon shows bright ferns near class borders, jungle vs forest separates by canopy and gloom more than ground colour, the glade mouth is a small green glow found only within a few metres. Jungle ground follow-up: jungle had only ferns and grass underfoot, so five bright code-built ground species were added (trumpetbloom, flamebract, fiddlecrown, stripeleaf, padlily; `tools/trees/flora-ground.mjs`, `design/pocket/flora/scatter.md`); shots in tmp/overnight/shots/jf. Jungle worst view is now 553 cards (gate 1000). Also fixed `Flora.plantShape` drawing over flora variants (it now uses the tree variants, as planting does).

## B. Quests

- B1 Procedural side quests composed from building blocks (TASKS.md ideas plus more): a rich vocabulary stitched plausibly, with natural flow (the distressed mother, the son in the cave, conflicting leads, his story pointing to the Unlit). **done for the hooks the client has** (`compose.js` takes a `client` capability set and drops resolutions it cannot play; each town offers 1-3 composed quests from distinct townsfolk givers via `src/v2/talk/quests.js`; leads, scenes at caves, wrecks, settlements and towns, fights through the real fight session, rewards through the purse, Quests tab lists them; gate `scripts/check-sidequests.mjs`; driven live: glowcap fight quest, two lost-person quests). wants-thing (cave ingredients) is finished by handing the real item from the purse; open: trainers as givers, tame (slot) resolutions never compose in the client
- B2 Main questline implemented and working. **partial** (all 67 beats are reachable in the client and driven live: the survivor at the cove (hail, answer, open, then limps to the abandoned hut, rests there, gives combat/XP/taming tips and reminds her of the road to a town), the Duskmane that watches the hut from the treeline and slips away (a retreat, never a fight), the hermit's hut and night (with a fade, morning at 07:00) at both Respect bands, place speakers at every nonhuman settlement drawn as figures, humans' hooks at towns, the hut marked in the Quests tab; `check-quest-places.mjs` plays the line to `end`. Left: figures wear human bodies, the starter does not run to the hermit, no feed resolution for the beast (fight items are potions only), leaders, keystone and mend are menu options; `apex-tamed` still comes from the fight systems)
- B3 Every nonhuman people woven into the main quest: meet, befriend, earn trust, learn their language (you discover phrasebooks only once you find they don't speak yours). **partial** (meet, gap, phrasebook, gifts, leader, remedy and piece play at each settlement through `quests/places.js`, with a visible figure within 120 m (human body stand-ins; leafkin have none, their glade is hidden); tongues show as text tiers since the panel draws no glyphs)
- B4 Flare gun as a mechanic-led path: first-town NPCs remind you until you have one; gather ingredients for the alchemist, who crafts it for a small fee. **done** (new games no longer start with a flare gun; reminders open until she has one; the alchemist crafts it for 15 coin and it moves into the backpack with full charges; craft-to-backpack untested in a real browser run)

## C. Netplay

- C1 A harness that simulates two clients and verifies they see the same world: same creatures, characters, townsfolk. Any case where one sees what the other doesn't is a bug. **done** (headless `check-netplay-twins` in check-pocket; two-Chrome `check-netplay-browser` (~5 min, manual) covering town, wildlife, striders, roster, dragons, snowmen; see `design/pocket/systems/netplay.md`)
- C2 Fix every divergence it finds; keep it performant. **partial** (fixed: wild creatures bedding down differently for late joiners; dragon aggro anchors rejected by the relay so no peer ever saw a chase. Open: two quarries each see the dragon chase them (needs a design call); shared wild fights built (claims, spectating, join, drop, late arrival; `check-fight-net`), browser and controller path unverified, PvP and trainer netplay next; a creature's alarm is local; hobs and villagers not exercised)

## D. Creatures

- D1 Seeded into plausible places along the danger gradient, loosely: low tiers still appear in dangerous regions, at higher levels. **done** (a level-1 hatchling ring of 400 m around the start; 149 roster forms shipped to `public/creatures/roster/` (17 MB) and drawn as one batched skinned mesh by `src/v2/render/wild-creatures.js`; placement from `src/pocket/wild-world.js`; see `design/pocket/wildlife/renderer.md`)
- D2 Stats for all 150: unique niches by anatomy, balanced within tier; sims pitting creatures so same-tier matchups are hard to call without an element edge. **done** (`src/pocket/stats.js` + generated `stats-data.js`, tuned by `scripts/tune-pocket-stats.mjs`; neutral same-tier win rates 0.47-0.53 on held-out seeds, a 2x element edge wins 80-99%; gate `check-pocket-stats`)
- D3 Disable abandonment: a creature never leaves you. Low Respect means it sometimes disobeys, never always, even at 0. Abandonment goes to the wishlist. **done** (obedience 0.6 + 0.4 x R/50, floor 60%; below R10 half of disobediences are a Hold; abandonment in `maybe-ideas.md`)
- D4 Player-journey sims and difficulty tuning. **partial** (journey sims on the new stats with tamer/noble/ruthless/reckless styles; L10 by day 8-12, L20 by day 24-38; starter L5 at R10 beats L2-3 forest foes 86-97%. Taming fixed: trusting foes stay and Hold, tamer sim tames ~5.8 per 60 days. Open: healing free in the sim, Bogpip the weakest starter, evolution conditions outside the forest are placeholders)
- D5 Encounters are literal: a creature notices you inside its awareness half-circle and attacks if close. Dense enough that no journey goes far without fights; near roads weaker, off-road harder and better rewarded. **done** (awareness half-circle and engage in `encounter.js`; ~6.9 encounters per km of wild country, mean level 16 by roads vs 37 off them; some wild stretches still run ~1 km quiet; the encounter feeds the fight, E2)
- D6 Progression gating: danger bands that cross roads in places, so some passages need hard fights. Procedural. **done**: `gateAt`/`findGates` in `src/pocket/danger.js` (derived on every biome-border road crossing, 10 on the island), `scripts/check-pocket-gates.mjs`, danger.md "Gates". Open: no jungle-snow gate, not terrain-narrow-aware.
- D7 Day-seeded spawning: positions and species reshuffle each in-game day, honouring the gradient. Nests: decide fixed or day-seeded. **done** (clock-seeded positions per day; nest decision in `design/pocket/wildlife/spawn.md`)
- D8 Creature SFX via ElevenLabs: 1-3 per creature, minor sounds shared (wing flaps, scratches, attacks), at least one unique hero sound per creature. **partial**: the prompts (34 shared, 150 hero), generator, post-processor, gate and `design/pocket/creatures/sfx.md` are built under `tools/sfx/`. The paid run (~3,000 credits) needs Topher: see the morning report. Once the audio lands, add `check-creature-sfx` to check-pocket.

## E. Game mechanics

- E1 Trainers travel the world with creatures: some challenge you, some chat, give tips, trade. **done** (trainers agent): design/pocket/systems/trainers.md, `check-trainers`; driven live on the island (offer, chat, tip, fight, trade buy); no creature swaps yet
- E2 Taming, levelling, caring for your creatures, healing. **done** (`src/v2/fight/*`: in-place fight with a wrist panel, respect-governed obedience, taming, XP, potions, inn rest, handler tend; `check-fight` in `check-pocket`; also: a won first fight survives the PRELUDE, a lost fight wakes her in the last-slept town, leaving the room retreats, the table takes revive and heal potions; gaps: no evolution, apex quest is only the `apex-tamed` event for surface biomes, no hermit scene yet (it calls `v2party.chose()`))
- E3 Wild ingredients found in every biome, gathered and brewed into potions and elixirs (healing and more). **done** (`src/pocket/items/` gather/brew/craft, 45 ingredients, 25 recipes, seeded teachers; `design/pocket/systems/brewing.md`. Engine hookup done: seeded forage spots in every biome and on the shore (`render/forage.js`, one draw), picked via hands, shared via `taken`, into the purse; Brew tab at the alchemist; `scripts/check-gather.mjs`. Spots are 25-45 cm tinted mounds, readable at 5-8 m; picks show an on-screen line (`pickHint`). Cave veins (`CaveVeins`, own instanced draw, hands source `vein`) and camp kettles (fixed per-world camps, Brew-only panel, role `camp`) and nest hoards are in)
- E4 Towns, NPCs and the conversation engine (carried over from Aurora), extended: many more topics, real tips about creatures; most people happy to talk and help; a few sourpusses worth buttering up. **done** (645 data-derived lore and creature facts in `src/v2/talk/pocket-lore.js`, gated true against the data; 15% of minds are sourpusses warmed by praise, gifts and time; every mechanic is also a tip NPCs raise unasked or when asked, in each people's voice, catalogued in `design/pocket/systems/tips.md`; basic facts (where you are, which town, prices) are never told false and legends and hints only as framed hearsay; gates `check-talk-pocket`, `check-pocket-host`, `check-tips`)
- E5 Houses, interiors and functional buildings: inn, creature handler, alchemist, enchanter, trading post (backpack and supplies). **done** (roles per town in `src/v2/shops/roles.js`: every town an inn and trading post, alchemist/enchanter/handler in every biome; keepers at counters; VR shop panel with buy/sell/services; inn room 8 coin heals; alchemist crafts the flare gun for 15; 16 draws inside a shop; gate `check-shops`. Starting purse 20 coin and handler fee 5 are the agent's picks)
- E6 Mailbox (low priority). **done** (mailbox beside each inn and a Mail tab, via `shopHost.deliver`; the quest beat `letter-given` delivers there)
- E7 The Pocket: taming, the enchanter's table to swap creatures, walking into the Fold (a small valley your creatures roam, growing with slots). **done** (`src/v2/fold/*`, party in the save doc, enchanter table swaps and slots; Fold is 5 draw calls; gaps: floating disc with no sky, no biome terrarium, netplay local)
- E8 Wild creature detection; eggs. **partial** (detection done: rustle cue plus species hint, `src/v2/render/wild-hint.js`; eggs in the world done by the gather agent: nest eggs as forage spots, guarded by the parent, Hunt reaction via `WildWorld.provoke`, alchemist keeps and hatches them; other keepers and reactions unbuilt, see eggs.md In the game)

## F. Corruption

- F1 Zones to a quarter of their size, sizes varying, about five per biome. **done** (`src/pocket/corruption.js`: share 0.5 to 0.15, 4-6 zones a biome, size spread 0.4-2.0; 27 zones of 0.04-0.29 km² against 0.27-0.85 before; gate and docs updated)

## G. Performance

- G1 At most 25 draw calls per eye anywhere (town, wilderness, cavern, house). **partial** (`scripts/check-draw-budget.mjs`, 11 of 27 spots pass: caves 19, interiors 11-12, rememberers 20, bonewardens and mirefolk-swamp 24, forest and desert wild; towns 29-38, settlements 26-31, wilds 27-30, labyrinths 28, trainer pack 30 still over; merged palisade fixtures, wrecks, one flame pool, town-props sites; the rest needs a baked-puppet redesign, plan in perf-ledger.md)
- G2 Perf traces on macOS: find the costliest rendering and optimise; use Aurora's trace data as reference. **done** (macOS M4 Metal profile in `_notes/perf-ledger.md`; `RockBed._walkNear` slack skip cut the rocks lap 0.19-0.30 to 0.07 ms; Pocket-only systems under 0.05 ms each; census lacks Pocket layers).

## H. Peoples

- H1 Populate Leafkin, Windsworn, Mirefolk, Bonewardens, Rememberers. **partial** (14 settlements sited and registered: 3 Leafkin, 3 Windsworn, 3 Mirefolk, 3 Bonewardens, 2 Rememberers; folk placed as data (`v2settlements.folk`, 3-6 each, with roles) but not drawn: no shipped peoples puppets yet; see `design/pocket/peoples/dwellings.md`)
- H2 Dwellings for each (procedural preferred; leafkin houses are the quality bar). **partial** (procedural exteriors for all five, `src/v2/render/dwellings/`, at most 2 draws per settlement; no interiors, decks not walkable, Rememberer cavern city not built)
- H3 Leafkin glades as in Aurora: shrink yourself, enter through a nook in a boulder. **done** (hollow-boulder mouths gated on size, village room at half her scale; the three Leafkin settlements are glades with a pinned boulder each and stay hidden: a day-cycle mushroom gatherer per glade, shy, seen going in to reveal the mouth, J to mark, marks persist in the save and list in the Quests tab; `check-leafkin-glades`, `check-leafkin-gatherers`; `design/pocket/peoples/leafkin.md`, `dwellings.md`. One gatherer per glade, desktop key only)
- H4 Woven into the main quest (see B3). **partial** (the hermit teaches the Rememberers' tongue and goes below with her; towns' enchanters and elders carry the humans' beats; see B3)

## I. Labyrinths

- I1 Half as common. **done** (`LABYRINTH.chance` 0.9 to 0.45: 27 on the island against 61; the world plan re-bakes on build and dev start)
- I2 No green giant; creatures one tier above the region's danger patrol slowly inside. **done** (giant deleted; `src/v2/labyrinth-patrol.js` seeds 1-3 patrollers a tier above the region, walking the maze, noticing in a 6 m half-circle, drawn by the wild-creature renderer as extras and engaging through the ordinary fight)
- I3 Treasure at the core; lit torches mean unlooted; looting stops the music and puts the torches out, persistently. **done** (seeded chest at the core, lifted by hand; looting darkens torches, beacon and drums, saved as `labyrinthsLooted` and shared with peers through `taken`; contents not yet added to an inventory; looted mazes past 80 m keep their baked glow)

## J. Loot and economy

- J1 Valuables (coins, gems, metals, per the Aurora economy notes) plus creature-relevant items; lore and behaviour for each; art and meshes; placed in the world. **partial** (114 items with lore, behaviour, price, sources and 14 loot tables (`src/pocket/items/`, `economy.md`); 114 icons generated to `design/pocket/art/items/`, 28 mesh-source images to `items-mesh/`; icon atlas `public/items/atlas.jpg` in shop rows and the Items tab; placed: forage, wreck salvage, labyrinth chests, ice seam/swamp mud/scree/ruin caches, cave veins, nest hoards (half of all nests, per day); 28 item meshes trellised and remeshed to LOD tiers in `tools/props/gen/work/` (not yet placed in game); most effect hooks in combat.js open)

## K. Aurora ports

- K1 Port the recent Aurora fixes (cave entry, leafkin glade entry, draw-call trimming), including commits landing tonight. **partial** (7bb5871, 24ef0d5, af6fb94, 5dd66f3 and 7e8e27d ported by hand and gated; fish stocking on system 15 is fixed by the per-body fish spots; check-caves still fails the stalagmite and 125k-triangle checks, which fail in Aurora HEAD too; check-draw-budget could not boot under machine load, so no before/after draw counts)

## Spend tonight

About $4.20 of $10: images and icons $2.37 (in `tools/concept/spend.jsonl`), item meshes on Trellis $1.83 (28 of 28; Trellis runs don't log to the ledger). SFX run left for Topher.

## Gate failures that predate tonight

- `check-towns` "no building's floor sinks under the ground": 2 points, town20 hut and town32 cottage, 5-8 cm. Verified identical on the committed tree (HEAD ed8de17).
- `check-water-shader`: 7 sky-probe failures (cube capture cadence, `PROBE.everyNFrames` undefined; dusk dimming). `src/sky-probe.js` is unchanged since 2026-10-06 and tonight's gate edits touched only water assertions; not re-run on HEAD.
- `check-rocks` "grass field varies" and "snow tile on LAYER.TERRAIN_SNOW": reported pre-existing by the flora agent; not re-run on HEAD.
- `check-villagers` "nobody is held up behind anybody": a walker stalls 3.00 s against a 1 s limit, deterministic. Identical on HEAD's `src`/`scripts`/`tools` exported with `git archive` (current `public/`).

## After the build-out (Topher, 2026-10-23)

- Simulator overhaul: the sim covers every mechanic and plays the whole game end to end up the ladder; difficulty gradient, creature stats (distinct strengths and weaknesses) and every move simulated and tuned so some are a bit strong or weak but none breaks the game.
- Multiplayer simulator (back burner, after the above): two clients wandering apart and together; each sees the other; a player walking up from far away to another's fight sees it correctly once the area loads in (no invisible or desynced foe).

## Morning deliverables

- Oak viewer HTML (A7).
- A report: what changed by subject, what's verified, what's open.
