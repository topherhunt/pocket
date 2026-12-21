# Quest engine: composer, main line, flare path, host

The code behind [blocks.md](blocks.md) (side quests), [gates.md](gates.md) (the quest gates, which have their own small planner), [opening.md](opening.md), [spine.md](spine.md), [apex.md](apex.md), [ending.md](ending.md) and [shipmate.md](shipmate.md) (the main line). Everything is headless and pure under `src/pocket/quests/`; the talk engine reaches it through `PocketQuests` in `src/v2/talk/quests.js`. Gates: `scripts/check-pocket-quests.mjs` (composer) and `scripts/check-pocket-quests-main.mjs` (main line, flare path, host).

## Inputs

`facts` is the world as the quests see it: `{ seed, settlements: [{ id, name, people, biome, x, z, npcs: [{ id, name, role, pronoun }] }], caves, sites, creatures }`. `validateFacts` throws on duplicate ids, unknown peoples, biomes or kinds, or a `near` that does not resolve. `sampleFacts(seed)` builds a plausible world for gates. `factsFromTalkWorld(world, extra)` builds the real one from a TalkWorld plus the nonhuman settlements, caves, sites and creatures the lead supplies. A talk body maps to a quest role through `ROLE_OF_BODY`; a body with no role throws.

`player` is `{ standing: { people: n }, languages: { people: tier | null }, items: [id], flags: [name] }`, read live through a callback so a conversation always sees current trust and language.

## Side-quest composer

`composeQuest(facts, player, seed, { hook, town, skip, client })` returns one quest or null when the world hosts none. `skip` is a Set of npc ids that may not give it; `client` is what the host can play, `{ items, fight, pace }`: a resolution needing a missing item or a fight the host cannot stage is dropped, a quest left with fewer than three resolutions is not composed, and the world's deadline grows by three walks from the town to the target (`pace` metres per world minute). A place type the world lacks never composes, so the facts are the other half of the filter. It is seeded (`mulberry32(hash32(...))`) and takes no clock, so the same facts, player and seed give the same quest. The pipeline: pick a weighted hook, a town and a truth the world can support; roll the target, one or two decoys, the subject, the other party, the creature and the thing; pick the giver's family and motive; roll complications; build leads, resolutions, endings, twist, reward and the world's exit; check it with `validateQuest`.

The vocabulary lives in `vocab.js` as data only: 9 hooks, 29 truths, 21 endings, 13 rewards, claims by family and lead kind, and twist text. Truths are rolled at the hook's birth (blocks.md). Every truth has at least three resolutions and at most one fight, and its endings span happy, bitter, changed, forgotten, out of reach and betrayal (loss without corpses). Topher's example is the `gone-child` hook with the `cave-unlit` truth: the leads disagree about which cave, and the found child's story is the Unlit's, pointing at the Rememberers.

Complications: `conflicting` (leads name different places), `liar` (one lead is false and carries a `confess` line; the offer ends by warning that somebody in town isn't telling the truth, `LIAR_WARNING`, without saying who, so you go in knowing it's a whodunit), `stale` (true once, no longer), `rival` (someone else is also asking), `deadline` (the world moves sooner), and `unspoken` or `wary` when the truth crosses into a nonhuman people. A player with no phrasebook for that people meets `unspoken`; one who has one meets `wary`.

Dead ends are impossible by construction: a free lead naming the target always exists, every decoy note points on to the target, and the gated bonus lead is never the only path. A lead's `requires` is `{ standing: { people, min }, language: people }`; it opens only when the player has both standing at or above `STAND_OK` (10, the warm band) and any tier for that people's language. A resolution may carry `needs: { standing }` or `needs: { item }`, and `available(q, player)` lists the open ones; a stranger with nothing always has a peaceful way through.

`step(q, run, ev, player)` plays one event into a run and returns `{ run, say, effects }` without mutating the run. Events: `accept`, `hear`, `press`, `visit`, `resolve`, `return`, `tick`. Stages: offered, accepted, found, resolved, done, lapsed. A lie can be pressed only once another lead contradicts it. `tick` lapses an unresolved quest at `afterMin` (90-360 minutes, 60 less with a deadline); returning to a lapsed quest gets the world's ending and writes nothing, which is the exit that never needs the player. Effects are `{ kind: 'trust', act, subject }`, using the real acts of `trust.js`, and `{ kind: 'reward', reward }` on every ending but betrayal. Any illegal call, an unfilled text hole or an unearned lead throws.

## Main line

`main.js` is a state machine over plain facts. The world reports events; `record(m, ev)` folds one into the facts and returns `{ main, newly }`, never mutating its input. A beat is done once its `needs` beats are done and its predicate holds over the facts, so an event that arrives early is kept and counts the moment its beat opens. The state is JSON: `save` and `load` round-trip it, and `load` throws on a wrong version, a missing or unknown fact, or a beat done without its needs.

There are 73 beats. Opening: `wake`, `survivor`, `pocket`, `starter`, `beast`, `village`, `slot`, `flare`. Shipmate: `ship.chest`, `ship.mark`, `ship.village`, `ship.hermit`, `ship.choice` (a starter at Respect 50 or more is kept). Humans: `humans.intro`, `humans.guild`, `humans.piece`. For each nonhuman people: `meet`, `gap`, `book`, `friend`, `warm`, `leader`, then `crisis` (the Bonewardens have `consent` instead) and `piece`. Late: `apex.<biome>`, the corruption beats `corruption.entered`, `guardian`, `seed` and `vault.reached` (the legend), then `door.ready` (the six apexes), `door.open`, `keystone` (the hall's reveal), `heal.first` (needs `seed` and `keystone`), `clean` (the last zone healed), `mend` (the epilogue) and `end`. `end` waits on `clean`, not on `mend` or the keystone.

Events: `woke`, `survivor-met`, `pocket-answered`, `pocket-opened`, `beast-resolved`, `village-reached`, `slot-bought`, `chest-searched`, `mark-read`, `maker-village-reached`, `hermit-met`, `creature-chose`, `letter-given`, `people-met`, `language-gap`, `phrasebook-found`, `befriended`, `standing`, `leader-met`, `crisis-solved`, `piece`, `testimony`, `apex-tamed`, `zone-entered`, `guardian-defeated`, `seed-taken`, `vault-reached`, `zone-healed`, `door-opened`, `keystone-found`, `mended`, plus the flare events `told`, `flare-ingredient` and `flare-crafted`. Each carries a whole `minute`; people events carry `people`.

Rules worth knowing:

- Languages: the player meets a people, then finds they cannot understand them (`language-gap`), and only then may the world show that people's phrasebooks (`phrasebookVisible`). A phrasebook found early is kept and counts when the gap lands.
- A piece must be heard at its people's tier or it is misheard, not collected (`PIECE_TIER`: Leafkin Advanced, Rememberers Fluent, the rest Basic).
- The Bonewardens' eldest consents to a `testimony` only with their own piece and `PIECES_FOR_CONSENT` (3) others in hand; otherwise it counts as a refusal.
- The Rememberers wait behind `door.open`, and their friendship also behind `ship.choice`.
- The snow apex needs `bonewardens.consent`, the canyon `windsworn.crisis`, the jungle `mirefolk.meet`, the desert `humans.guild`; forest and swamp need only the village. A tamed apex out of order is kept and counts when its beat opens.
- `mended` throws unless the apex it binds was tamed.
- `goals(m)` is the Quests tab: one fixed line per open beat that has a goal, never a next step, and nothing about the Rememberers or the door before they open.

`remindersFor(m, role, coins)` returns what NPCs of a role say while a beat is open (the enchanter's slot and maker's-mark lines, and the flare path). The host decides whether the player has a free Pocket slot (`needs.slot` is not checked here) before it records `slot-bought`.

## Flare path

`flare.js` is the mechanic-led path. The recipe and fee come from the item catalogue's `CRAFT['flare-gun']` (`wreck-brass`, `pine-pitch`, `nitre-crust`, 15 coin); the quests add only a hint per ingredient. First-town innkeepers, handlers and elders keep mentioning the gun until the player holds one; the alchemist hands over the recipe (the host records `told`), reports what is short, and crafts when everything and the fee are in hand. `flareStep` handles `told`, `ingredient` and `craft` (which throws unless `canCraft`); `fire` spends one of `CHARGES` (10). `record` maps the flare events onto it and the `flare` beat completes when the gun is held.

## Host

`PocketQuests(facts, playerFn)` in `src/v2/talk/quests.js` is the talk engine's side. `linesFor(npcId, epoch, minute, coins)` returns engine-shaped lines: a giver's plea, reminder or ending, a witness's lead (pointing `toward` a place), or the main line's and flare path's reminder; a player holds at most `MAX_OPEN` (3) open side quests. `visit(placeId, minute)`, `options(id)`, `resolve(id, resolution)`, `tick(minute)`, `event(ev)` (main line), `tab()`, `drain()` (effects for the host to apply), `save()` and `restore(text)`. `questsFor(townId, epoch)` composes a town's quests once per (town, epoch) with the player's state at that moment, then keeps and saves them, so a later recompose cannot drift: 1 to `GIVERS` (3) quests, each from a different npc, so every town has up to three givers; each plea is that giver's own lines. `scenes()` lists the open quests she has found, and `tab()` lists each open quest with the leads she has heard and where it stands.

`PocketHost` in `src/v2/talk/pocket-host.js` is the game's side, built in `main.js` under a "POCKET QUESTS" comment and exposed as `window.v2quests` (`host`, `questEvent(type, args)`, `tab()`). It builds the facts from the room's towns plus nonhuman settlements, caves and wrecks (the settlement casts and cave names are synthesized), keeps the one `PocketQuests`, and feeds it the player: standing (the best over a people's settlements), tongues from the main-line books, the purse's item keys, and flags. Trust speaks of settlements as `s0`, `s1`, in the facts' order; quest effects become trust events at the giver's town. `Conversations._withQuests` appends the quest lines to a townsperson's greeting.

Once a game-second `update` runs `tick`, syncs the flare path from the purse (an ingredient entering it is `flare-ingredient`, a `flare-gun` there is `flare-crafted`) and detects arrivals (`REACH`): reaching the first town fires `PRELUDE` for the opening beats not yet played, then `village-reached`; reaching a nonhuman settlement fires `people-met`; every arrival calls `visit`. Coin and item rewards are owed to the purse (`takeOwed`, flushed by `main.js` each frame); flag rewards add flags, phrasebook rewards the flag `phrasebook-lead`, standing rewards a `help` trust event, lore and nothing are dropped, and an unknown kind throws. The save key is `pocket`. Main-line events with no site in the table below are fired through `v2quests.questEvent`. `letter-given` also puts a letter on the inn's mail table (`shopHost.deliver`), and the shop host's trust hook is `host.shopTrust(key)`, the humans' standing at that counter's town as 0-100. Coin rewards go to the shops' one purse (`shopHost.purse`), never a second. The stable API for other systems is `window.v2quests.questEvent(type, args)` with the main-line event types (`apex-tamed {biome}`, `creature-chose`, `befriended`, `letter-given {from, text}` and the rest of `EVENTS` in `src/pocket/quests/main.js`); an unknown type throws. Gate: `scripts/check-pocket-host.mjs`.

### Side quests in the game

A side quest plays through four hooks, all in `PocketHost`. Plea and leads: townsfolk lines (`lines(npcId, ...)`): the giver's offer, then a witness's lead pointing at a place. Arrival: `update` detects reaching the place (towns, nonhuman settlements, caves, wrecks) and `visit` finds the target. Scene: once found, a scene speaker `quest:<id>` stands `SCENE_OFFSET_M` east of the place; hailing it shows what was found and one option per open resolution (`scenes`, `speak`, `choose`), plus "Not yet". A resolution gated on an item needs it in the purse, on a people's standing or tongue needs those, and on `needs.slot` needs a free Pocket slot (`slotsFree`). A fight resolution calls the host's `fight({ id, biome })`; `main.js` stages a wild stage-0 form of the place's biome, and `fightHost.done` reports it to `questFight(won)`: a win resolves the quest, a loss leaves the scene open. Return: the giver's lines give the ending, the trust writes and the reward (coin and items owed to the purse). Facts the client has no place for (nests, glades, seeps, camps, roosts and the rest of `SITE_KINDS`) never compose, so the offered set is what the hooks can finish. Gate: `scripts/check-sidequests.mjs` plays every offered quest from plea to reward.

A wants-thing quest (truth `ingredient`) names one of `truth.items` that the client can yield (`client.yields`: the caverns' cave-site ingredients a crystal vein holds, `pocket/items/forage.js` `veinOf`). It carries `deliver: { item, n }` and finishes only when the giver is handed the item from the purse (`PocketQuests.linesFor` takes it and resolves the quest, from the scene or straight from `accepted`); reaching the cave scene without it leaves the quest `resolved` and the giver asks again. The Quests tab says "Bring <thing> to <giver>". Dragon eggs, pets and Fae proof have no client place or hook and never compose.

## Client triggers

Every event of `EVENT_TYPES` has a firing site; `scripts/check-quest-places.mjs` greps for each and plays the whole line to `end` headlessly. Sites are `PocketHost` (`src/v2/talk/pocket-host.js`) unless noted.

| Event | Fired by |
| --- | --- |
| `woke` | the engine's own opening |
| `survivor-met`, `pocket-answered`, `pocket-opened` | the survivor (`quests/survivor.js` `openSurvivor`): first hail at the cove, the `answer:*` options, then `open` |
| `beast-resolved` | the opening beast's fight (`main.js` `fightHost.done`: won is `fight`, fled or blackout `retreat`) |
| | `PRELUDE` backstops any of those four a player skipped on reaching the first town |
| `village-reached` | arrival at the first town |
| `slot-bought` | `_syncSlots`: the Pocket's slot count rising above the first-seen count |
| `chest-searched` | `salvaged()`, called from `main.js` `foundItems` for wreck salvage |
| `mark-read`, `letter-given` | the first town's enchanter, once `ship.chest`, village and pocket are done (`_humanHook`); he points at the maker's town |
| `maker-village-reached` | arrival at the maker's town (the nearest enchanter town to the hermit, other than the first) |
| `hermit-met`, `creature-chose` | the hermit's hut (below); `creature-chose` is `chooseStarter()` when she sleeps there |
| `people-met` | arrival at a nonhuman settlement |
| `language-gap` | first hail of a speaker whose tongue she holds no tier of (Rememberers: first hail after the door opens) |
| `phrasebook-found` | speaker option `book`; the hermit's `lesson` for the Rememberers' tiers |
| `befriended` | second gift to a people; the hermit's `below` for the Rememberers |
| `standing` | `_syncStanding`, on any change in a people's standing |
| `leader-met` | speaker option `leader` once `<people>.warm`; the guild town's elder for the humans |
| `crisis-solved`, `testimony`, `piece` | speaker options `remedy`, `testimony`, `story`; the guild elder tells the humans' piece once the town is warm |
| `apex-tamed` | `v2quests.questEvent` from the fight and taming systems (not this line's) |
| `zone-entered`, `guardian-defeated`, `seed-taken` | `stepCorruption` and the `fightHost.done` hook in main.js, over `src/pocket/clearing.js`; each carries the `zone` id |
| `vault-reached`, `door-opened` | arrival at the Vault (`_arrive`); the door event fires on the return once `door.ready` is done, and the Vault's door stays locked until `door.open` |
| `zone-healed` | the hall well speaker's `deposit:<zone>` option; carries `zone` and the integer `left` |
| `keystone-found` | touching the keystone in the Vault hall (the `keystone` speaker's `touch` option): the reveal |
| `mended` | Rememberers speaker option `mend:<biome>` |
| `told`, `flare-ingredient`, `flare-crafted` | the alchemist's line, the purse sync, the alchemist's craft |

## Places and speakers

`src/pocket/quests/places.js` holds the pure scripts: one speaker per nonhuman settlement and the hermit. `PocketHost.speak(id, seconds)` and `choose(id, optionId, seconds)` run them and apply the reply (events, trust, items taken from the purse, flags, the night); `Conversations` shows a speaker through the dialog panel's menu chips when she hails one (`conversations.speakers`). Gifts and remedies per people are `GIFTS` and `REMEDY`; their tongues are shown as text tiers because the panel draws no glyphs. The Rememberers' tier comes from the hermit's `taught:<tier>` flags, not a phrasebook.

The hermit's hut is `siteHermit` (`layers/settlements.js`): the nearest snow cave mouth to the first town with level dry ground 13 m out, built by `render/dwellings/hermit.js`. Before `ship.village` he turns her away. After, her creature runs to him (`hermit-met`), he asks how it happened (plain, kind or a lie), and she sleeps by his fire: `main.js` restores the morning, heals the party and calls `chooseStarter()`, which keeps or leaves the starter by its Respect (`ship.choice`). Afterwards he teaches the Rememberers' words and, once the door is open, goes below with her.

The opening: the survivor stands `SURVIVOR_PACES` (6) inland of the cove spawn (`opening` opt). `pocket-opened` sets `seen.opened`; `SET_OUT_S` (60 s) later `survivorPlace()` has him limp at `LIMP_PACE` to the hut's chair (`hut` opt, `layers/hut.js`), where he alternates `CHAIR_S` seated with a `POTTER_PACE` walk round the door; he is always a speaker, drawn as a townsfolk guest (`seat` puts him on the chair). His menu (`survivor.js`) offers each `advice:<id>` once and the `road` reminder, which never names a distance. `beastDue()` arms `OpeningBeast` (`src/v2/opening-beast.js`) `BEAST_AFTER_S` after he settles: a Duskmane that watches from behind the hut and leaves when she nears or after 45 s, resolving `beast-resolved { how: 'retreat' }`; it has no fight. The diary on the hut's table is a `diary` speaker with no figure (`quests/diary.js`). Sleeping in a hut bed heals the party (`main.js` `hutBeds`). The Quests tab names the hermit's hut (distance and compass) after `ship.village` until he is met.

The hermit's night fades out, sets the morning hour (07:00) under black and fades in (`hermitNight`). Figures: speakers are drawn as townsfolk guests (one provider combining the trainers and the speakers), within 120 m of her, wearing a human body, facing the `yaw` of the first folk entry their dwelling builder authored (a missing yaw throws; an unbuilt site has no figure).

Stand-ins: the figures wear human bodies rather than their peoples' own (leafkin have none, their glade is hidden); the survivor limps a straight line from the cove to the hut rather than a path, in a townsfolk body until the peoples' human male puppet ships (the `body` field on his speaker is the hook); the starter does not run to the hermit; the beast only watches; each leader is an option rather than a scene; the remedies, gifts and the keystone and mend are menu options.
