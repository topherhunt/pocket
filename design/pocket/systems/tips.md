# Tips: every mechanic as things people say

Every mechanic a player needs is taught by NPCs: raised unasked when her situation calls for it, and offered as an "Any advice on..." chip once she knows the subject exists, to anyone who would plausibly know it. Code: `src/v2/talk/tips.js` (the catalogue and the `TipBook`), `speak.js` (`_tip`, the chips), `conversations.js` (`_withTips`), `pocket-host.js` (the survivor, the peoples, the hermit). Gate: `scripts/check-tips.mjs`, in `check-pocket`. The tables below are the catalogue as built; `tips.js` is the source.

## Nobody lies in ordinary talk

**Ask someone an ordinary question and the answer is never a lie** (`../00-requirements.md` "Nobody lies to you in ordinary talk", which also names the three places people do lie or tell myths): people who don't know say so, or point her to someone who does ([talk-material.md](talk-material.md) "People who don't know"). Basic facts are always true: where she is, which town, what is nearby, directions, who lives here, prices, the game's rules. Distrust makes a speaker refuse or go curt ("I don't know you"), never lie. "Where am I" and "this town" resolve from the speaker's position, so a visitor never names their home town (`_here()` in `speak.js`; `check-talk` asks in every town, at every trust level, of locals, sourpusses and visitors).

**The running game still breaks this**, until Aurora's dialogue system replaces its talk engine (`../roadmap.md` "People explain move types"). A tip with `tall: { anchor, says }`, "hearsay-eligible" below, is told by a human of low honesty as a made-up `says` variant, framed "They say..." and naming the real `anchor`; legends and hints in `lore.js` (`isHearsay`) do the same with their `lies` and `tales`. Entries with no `tall`, and everything the peoples, the survivor, the hermit and Leafkin say, are true.

## How a tip is raised

- **Unasked:** when she speaks to someone, `PocketHost.raiseTip` looks for a tip that speaker knows whose trigger fits her state (`tipSnapshot` in `main.js`: coins, items, creatures held, danger, road and cave and maze nearness, corruption, shrunk, flare gun, peoples met, glades marked). One tip per `TIP_GAP.any` minutes; a told tip is not raised again unless it has a `repeat` interval. Non-human speakers raise tips only once she holds their tongue.
- **Asked:** a topic chip appears once her state shows the subject exists (`TIP_TOPICS.aware`) or a tip has opened it, and only to a speaker who knows a tip of that topic. Asking gives tips she has not been told first, then "That's all I know of X".
- **Memory:** what she was told lives in the saved known set (`told:<tip>`, `tip:<topic>`); cooldown times live in the `PocketHost` save under `tips`.
- **Voices:** town humans use the tip's `say`; Leafkin use `lk` in pidgin; a people uses its own `voices` line. The start-area agent's own lines stay in `src/pocket/quests/places.js`; the survivor's "follow the road" reminder is a catalogue entry raised through this mechanism.

Knower tokens: a body (`hunter`), `cls:<class>`, `adult`, `leafkin` (needs `lk`), `survivor`, `hermit`, `people:<name>` (needs a `voices` line).

## Catalogue


### fighting -- fighting

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `fight-rounds` | hunter, trapper, woodcutter, cls:guard | has-creature | fact |
| `fight-hold` | hunter, trapper, woodcutter, cls:guard | has-creature | fact |
| `fight-stance` | cls:guard, hunter, trapper | has-creature | fact |
| `fight-packs` | hunter, trapper, woodcutter, cls:guard | wilds | fact |
| `fight-flee` | hunter, trapper, woodcutter, cls:guard, survivor | wilds, survivor | fact |
| `fight-spent` | healer, innkeeper, cls:guard, hunter | spent | fact |
| `fight-blackout` | healer, innkeeper, cls:guard | deep-wild | fact |

### growing -- levelling and evolving

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `xp-levels` | hunter, trapper, woodcutter, cls:guard, blacksmith, innkeeper | has-creature | fact |
| `evolve-conditions` | alchemist, herbalist, healer, skald, hermit | seasoned | fact |
| `evolve-hints` | skald, herbalist, hunter, hermit | seasoned | hearsay-eligible |
| `evolve-bonded` | herbalist, hunter, shepherd, healer | a walker at its evolve level waits on Respect | fact |
| `evolve-dawn` | skald, herbalist, hunter, shepherd | a walker at its level waits on dawn | fact |
| `evolve-home` | hunter, herbalist, shepherd, skald | a walker at its level waits on its home biome | fact |
| `evolve-sleep` | innkeeper, healer, alchemist, skald | a walker at its level waits on an inn bed | fact |
| `sealed-no-growth` | hunter, shepherd, healer, innkeeper | crowded | fact |

### taming -- taming

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `tame-kneel` | hunter, trapper, woodcutter, shepherd, miner, cls:guard, survivor | has-creature, survivor | fact |
| `tame-odds` | hunter, shepherd, trapper, cls:guard | has-creature | fact |
| `tame-gift` | hunter, shepherd, farmer, herbalist | carries | fact |
| `tame-slot` | adult | full-pocket | fact |

### elements -- elements and moves

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `element-chart` | hunter, trapper, alchemist, skald, cls:guard | has-creature | fact |
| `move-relearn` | shepherd, farmer, innkeeper, jarlsthane | coin-in-town | fact |

### respect -- respect and obedience

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `respect-obey` | hunter, shepherd, hermit, innkeeper | low-respect | fact |
| `respect-raise` | hunter, shepherd, farmer, healer, hermit | low-respect | fact |
| `respect-fold` | shepherd, hunter, healer | shelved | fact |
| `respect-rotation` | shepherd, hunter | crowded | fact |

### pocket -- the Pocket and the Fold

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `pocket-slots` | battlemage, innkeeper, jarlsthane, alchemist | full-pocket | fact |
| `pocket-six` | battlemage, innkeeper, jarlsthane | over-six | fact |
| `fold-heal` | healer, innkeeper, herbalist, adult | hurt | fact |
| `fold-release` | shepherd, farmer, hunter, hermit | full-pocket | fact |
| `potions` | alchemist, healer, herbalist | hurt-with-items | fact |

### eggs -- eggs and nests

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `egg-carry` | farmer, hunter, alchemist, shepherd, people:mirefolk | carrying | fact |
| `egg-caretaker` | innkeeper, farmer, alchemist, jarlsthane, leafkin, people:mirefolk | carrying | fact |
| `egg-hatch` | farmer, alchemist, shepherd, people:mirefolk | carrying | fact |
| `egg-colours` | alchemist, hunter, skald, people:windsworn | carrying | fact |
| `egg-nests` | hunter, trapper, shepherd, people:windsworn, people:mirefolk | wild-high | fact |

### hunting -- finding wild things

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `rustle` | hunter, trapper, woodcutter, shepherd, miner, cls:guard, leafkin, cls:child, people:windsworn | wild-ground | fact |
| `read-the-form` | hunter, trapper, battlemage, cls:guard | wild-ground | fact |
| `day-spawns` | hunter, shepherd, trapper, skald | dawn-wild | hearsay-eligible |

### roads -- roads and danger

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `danger-gradient` | hunter, trapper, cls:guard, skald, people:windsworn | far-from-road | fact |
| `danger-levels` | hunter, cls:guard, trapper | dangerous | fact |
| `road-gates` | hunter, trapper, cls:guard, woodcutter, people:windsworn | at-gate | fact |
| `danger-caves-corruption` | trapper, miner, cls:guard | very-dangerous | hearsay-eligible |

### mazes -- mazes

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `maze-torches` | trapper, hunter, skald, cls:guard, leafkin | near-maze | hearsay-eligible |
| `maze-patrols` | trapper, hunter, cls:guard | near-maze | fact |
| `maze-loot` | trapper, skald, thief, hunter | near-maze | hearsay-eligible |

### caves -- caves underground

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `cave-light` | miner, trapper, hunter, leafkin, hermit | at-mouth | fact |
| `cave-danger` | miner, trapper, cls:guard | at-mouth | fact |

### corruption -- the corruption

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `corrupt-sign` | hunter, trapper, healer, cls:guard, people:rememberers, people:bonewardens | in-goo | fact |
| `corrupt-seed` | healer, hunter, hermit, people:rememberers, people:bonewardens | in-goo | hearsay-eligible |

### gear -- items and brewing

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `gather` | herbalist, farmer, woodcutter, shepherd, leafkin | empty-pack | fact |
| `brew` | alchemist, herbalist, healer | has-ingredients | fact |
| `pack-size` | adult | full-pack | fact |

### signals -- the flare gun

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `flare-craft` | alchemist, trapper, hunter, fisherman | no-gun | fact |
| `flare-refill` | alchemist, trapper, hunter | has-gun | fact |
| `flare-safe` | trapper, hunter, alchemist, fisherman | has-gun | fact |
| `flare-mark` | trapper, hunter, fisherman, leafkin, survivor | has-gun | fact |

### tongues -- other tongues

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `tongue-gap` | skald, healer, innkeeper, jarlsthane, hermit | gap | fact |
| `phrasebook-find` | skald, hermit, healer | gap | fact |
| `hermit-teaches` | hermit, people:rememberers | gap-rememberers | fact |

### leafkin -- the Leafkin glades

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `leaf-shrink` | herbalist, alchemist, skald, leafkin | shrunk, met-leafkin | hearsay-eligible |
| `leaf-mouths` | herbalist, skald, leafkin | shrunk | hearsay-eligible |
| `leaf-gatherer` | herbalist, hunter, woodcutter, leafkin | met-leafkin | hearsay-eligible |
| `leaf-shiny` | herbalist, alchemist, woodcutter, leafkin | met-leafkin | fact |

### standing -- standing with a people

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `trust-bands` | innkeeper, jarlsthane, skald, blacksmith, alchemist | cold | fact |
| `trust-witness` | cls:guard, skald, innkeeper, thief | cold | fact |
| `trust-gifts` | skald, herbalist, hermit, people:bonewardens, people:windsworn | met-people | fact |
| `no-light` | hermit, skald, people:rememberers, people:bonewardens | has-light | fact |

### trainers -- trainers in the wild

Trainers also ask you for tips, and may tell you a recipe ([trainers.md](trainers.md) Asking you, Recipes). Those lines belong to the trainers, not this catalogue.

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `trainer-menu` | hunter, innkeeper, cls:guard, woodcutter | on-road | fact |
| `trainer-stance` | cls:guard, hunter, innkeeper | on-road | fact |

### coin -- coin and prices

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `coin-basics` | innkeeper, blacksmith, farmer, alchemist | poor | fact |
| `coin-sell` | innkeeper, blacksmith, alchemist, thief, miner | poor-with-items | fact |

### rest -- inns and healing

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `inn-rest` | innkeeper, healer, adult | hurt-in-town | fact |
| `healer-help` | healer, herbalist, innkeeper | spent | fact |

### wrecks -- wrecks and salvage

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `wreck-salvage` | survivor, fisherman, innkeeper, woodcutter | unpicked | fact |

### finding -- finding your way

| Tip | Told by | Raised when | Kind |
|---|---|---|---|
| `follow-road` | survivor | no-town-yet (every 240 min) | fact |
| `quests-tab` | adult | town-reached | fact |
| `signposts` | adult | night-off-road | fact |

## Open

- The survivor limps to the abandoned hut `SET_OUT_S` (60 s) after the Pocket is opened and stays there for good, so his "follow the road" repeat fires every time she hails him at the hut until a town is reached (`check-quest-places`).
- `tipSnapshot` (`main.js`) is not exercised by a gate; `mazeM` uses the distance to a maze's centre.
- Anchoring of hearsay is checked at the level of the named subject, not of the sentence's meaning.
