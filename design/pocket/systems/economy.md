# Items and the economy

What the island's valuables, gear, creature items, eggs, Pocket items and brews are worth, what they do in the rules, where they turn up, and what shops sell them. Builds on [../../42-valuables.md](../../42-valuables.md) (the Aurora economy notes, whose values it keeps) and bible §4 (the humans' trades). Brewing and foraging are in [brewing.md](brewing.md). Rules live in `src/pocket/items/`, held to these docs by `scripts/check-pocket-items.mjs`.

Status: first draft, 2026-10-23. Every amount is a starting point for tuning.

## Values and prices

Every traded item has one integer **base value** in coin. Prices derive from it and the shopkeeper's trust in you (0-100):

- A shop **sells** to you at 1.25x value at trust 0, falling to 0.9x at trust 100, rounded up.
- A shop **buys** from you at 0.35x value at trust 0, rising to 0.5x at trust 100, rounded down, at least 1.
- Eggs, sealed and empty pockets and builder relics are never traded (no value). Coin is the unit and is not priced.

The consequence is the rule the gate holds: the most any shop pays for an item is below the least any shop asks for it, so **no buy-then-sell loop profits**. The same holds through crafting: buying a recipe's cheapest ingredients (or a craft's ingredients and fee) at the best trust and selling the product at the best trust never makes coin. Foraged ingredients are free, so foraging and brewing are the income, bounded at half value a potion.

**Income balance** (playtest sim, careful play over 8 play-hours, [playtest-sim.md](playtest-sim.md)): a run earns about 760 coin, split evenly between fight wins (`COIN_PER_WIN` 6, scaled by danger and `rewardMul`; 360-460 coin) and forage sold (340-390), within 0.6-1.5 to 1 as `check-pocket-play` holds. Spending is potions about 300, inn rooms 170, tend fees 100 and slots 50-100, so a careful player ends near zero while a newcomer's first hour (about 20 coin to start, a 5-coin tend) is never starved. No prices or rewards changed: the earlier 3 to 1 forage lead came from the party's slow levels, since wins at higher danger pay more.

Values keep the Aurora notes: flint 2, bog iron 5, lodestone 25, firestone 30, jade 40, ruby 60, sapphire 75, diamond 100. Rimesilver (30) is rarely sold. Humans almost never sell gems or metals: no shop here stocks one except flint, and the gate holds it. They come from loot, from Leafkin and Bonewarden trades, and from the thief who fences at 3x (a quest-side trade, not a shop).

Targets that anchor the rest: a ship ration or inn meal 3, an inn room 8, a backpack 30, a pickaxe 60, a flare gun 60 (craft fee 15 on top of the ingredients), a flare charge pack 40, a potion 12, a greater potion 40, a hearthwake elixir 70.

## Effects

An item's `use` is `{ where: fight | world | both | none, on, consumed, effects: [...] }`. The effect vocabulary is `EFFECTS` in `src/pocket/items/effects.js`; each kind lists its fields and whether the engine already applies it (`ready`). `combat.js` `item()` looks up `ITEMS[id].use` and applies `heal` (+`WILD.gift` Respect to a wild foe, +`OWN.heal` to an own creature), `gift`, `wildness`, `root`, `cure` and `ward`; `Party.use` (`src/v2/fight/party.js`) applies `revive` outside a fight. Everything else is the contract the engine adopts, by looking up `ITEMS[id].use` instead of testing `item === 'potion'`:

| Effect | Fields | What the rules do |
|---|---|---|
| `heal` | frac | restores frac of max HP (`potion` 0.5, `potion-lesser` 0.25, `potion-greater` 1) |
| `revive` | frac, respect | lifts a spent creature (`spent`, healed only in the Fold, an inn or by an item) to frac of max HP and adds Respect; the elixir's +5 refunds the spent -5 |
| `stamina` | amount | player stamina, capped at `STAMINA` |
| `cure` | status | clears `blind` or `root` |
| `ward` | element, rounds, x | that element's damage is x for rounds (0.5 for 3) |
| `gift` | respect | to a wild foe, in place of the bare `WILD.gift` of 10 |
| `feed` | kinds | a liked food for those egg kinds: +`OWN.food` Respect once a day |
| `wildness` | delta | shifts a wild creature's wildness for the encounter (feeds `tameChance`) |
| `root` | -- | roots a wild foe for the round |
| `buff` | name, hours | a world buff on the player: warm, cool, gill, night-sight, ironbark, antivenom |
| `tend` | respect | a care act on an own creature |
| `slots`, `pocket` | -- | the Pocket's slot and relic rules in `pocket.js` |
| `tool`, `light`, `flare`, `seek`, `egg`, `curio`, `none` | see file | world tools and egg handling |

Light and fire items (`lantern-oil`, `flint-and-steel`, `glowstone`, `flare-gun`, `flare-charge-pack`, `hush-incense`) carry an `offends` tag naming the peoples they offend: the Rememberers hate light and fire, the Bonewardens fire in their halls (bible §5). An offending item in use near them costs trust; that rule belongs to [trust.md](trust.md).

## Creature items

**Treats.** Eight, one per egg spot colour, because [eggs.md](eggs.md) names eight kinds and [respect.md](respect.md) left liked foods open: `smoked-jerky` (rust, canids and cats), `salt-lick` (moss, grazers), `seed-cake` (sky), `grub-string` (black, serpents and lizards), `honey-wafer` (amber), `smoked-smelt` (teal), `leaf-mould-cake` (violet), `mineral-grit` (slate). Fed to a creature of its kind, a treat is a liked food (+3 Respect once a day). The generic ship ration (`food`) is also liked by rust and black kinds, so a starter is never unfeedable. The creature handler stocks all eight.

**Care.** `curry-comb` and `trail-salve` give +2 Respect as a tending act (the same size as the Fold's `heal`). **Healing and revival** are brews: see [brewing.md](brewing.md). **Taming aids** are the `calming-draught` (a gift of 15 Respect to a wild foe, a bigger offering than the bare 10), `hush-incense` (wildness -10 for the encounter) and the Leafkin's `sleep-powder` (roots a wild foe; trade only, never brewed). **Egg items** (enchanter and handler): `egg-cradle` hides a left egg from witnesses, `keepers-seal` shows whether a left egg was swapped, `egg-glass` reads what an egg will be. **Pocket items** are found, never sold: `empty-pocket` and `sealed-pocket` in wrecks and ruins, `builder-relic` only in a chest. A relic and a fee buy one Pocket slot at any enchanter ([pocket.md](pocket.md) "Buying slots").

## Where things are found

| Source | Yields |
|---|---|
| Wrecks (`SALVAGE`, `src/v2/layers/wrecks.js`; placed: the loot pieces are a hands source, `WreckSalvage`) | rope, food, lantern oil, coin; rarely an empty or sealed pocket, an egg |
| Labyrinth plinths (`plinthTable(rings)`; placed, `LabyrinthLoot.onLoot` feeds the purse) | coin, flint, jade and shinies at 1-2 rings; ruby, sapphire, lodestone at 3-4; ruby, sapphire, **diamond** and sigils beyond. Diamond only at the largest. |
| Cave veins (placed: a spot on the floor of 60% of a cave's chambers, `CaveVeins`; half are ore from this table, half crystal and glowcap from the caverns' `cave` ingredients) | flint, bog iron, lodestone, firestone, jade |
| Ice seams (placed: snow open ground, 10% of spots) | flint, rimesilver, sapphire |
| Swamp mud (placed: swamp open ground, 10% of spots) | bog iron |
| Nest hoards (placed: half of all nests, wherever spawn.js sites one, fixed for the day the nest stands; a guarded nest's parent still sits on it) | firestone, shiny trinkets, coin, ruby |
| Ruin caches (placed: half the spots within 40 m of a labyrinth's reach; the overworld has no other ruins) | coin, sigils, rope, lodestone, shinies, an empty pocket |
| Scree (placed: canyon and desert open ground, 10% of spots) | flint |
| Travellers' purses (`traveler-H` to `traveler-A`) | coin by the traveller's tier; jade at F, ruby and sapphire at A |
| Treasure chests (`chest-H` to `chest-F`, placed; below) | coin, potions and combat brews, flint, gems and metals by tier, and one builder relic a room. The tables also roll a beaten trainer's spoils |
| Leafkin trade | for jade or a shiny: bog iron, lodestone, sleep powder, moonbell, agaric cap |
| Bonewarden trade | for a `frostbell-posy`: rimesilver, glacier lichen |
| Foraging (placed: `Forage`, every biome and the shore) | every ingredient ([brewing.md](brewing.md)) |

Tables are in `src/pocket/items/loot.js`; `rollLoot(table, seed, key, day)` is fixed by its arguments. **One inventory.** The shops' purse (`ShopHost.purse`) is the item inventory: `receive(purse, [{ item, n }])` adds a find, turning `coin` into purse coin, and every source above reaches it through `ShopHost.receive`. A pick is absorbed by `hands.js` (the source's record says `absorbed: true`, so nothing is held) and the source calls its own `onTake` into `receive`. The Items tab of the quest menu lists the purse with icons from `public/items/atlas.jpg` (`tools/items/atlas.mjs`); there is no toast, the console log and that tab are the feedback. Foraged spots and caches are laid by `src/pocket/items/forage.js` and drawn as one instanced draw by `src/v2/render/forage.js`; `scripts/check-gather.mjs` gates the lot.

### Treasure chests

A chest's lid lifts and its things lie inside. State and events are `src/game/play/chests.js`, where each thing lies `chest-layout.js`, the drawing and the hands `src/game/world/chests.js`; `scripts/check-game-chests.mjs` and `check-game-chests-browser.mjs` hold it.

- **Where:** one per loot point of a room, dead ends first, 155 on the island and 1 to 6 a room.
- **By hand:** the trigger at the lid's edge takes hold of it, and the lid follows the hand about its hinge. Let go past the middle and it falls open; short of it, it falls shut. The trigger at a thing inside picks it up, and letting go puts it in the backpack. **At a desk,** E lifts the lid, then takes one thing a press.
- **What it holds** is rolled as it opens (`chest-H` to `chest-F`, by the room's top level): coin as one pile, potions and other combat brews, flint, gems and metals. Every item a chest can roll has a mesh (`MODEL` in `src/pocket/items/catalog.js`) and a chest never holds more than it has room for. Creature toys join the tables when they exist.
- **What she leaves stays in it.** An opened chest shuts and fills again 48-120 hours on, at an hour of its own.
- **A builder relic** lies in the first chest of every room, its remotest, until she takes it. The opening room has one, so the first enchanter can sell her a slot. On v17 they go by sector and cave instead ([pocket.md](pocket.md) "Buying slots").
- **Cost:** all the chests in view, with what lies in the open ones, are one draw. A lid is part of it until she takes hold of it; while it moves it is drawn by itself on its hinge, one draw more, and so is each thing in her hand. Grass and ferns keep 0.95 m off (`undergrowth.js`).

## Shops

Each shop has always-stocked **core** items and a day-seeded **rotating** few (`shopStock(shop, seed, day, { trust, biome })`, fixed by its arguments). The alchemist also stocks six wild ingredients of the biome it sits in.

| Shop | Always | Rotating (some each day) | Buys |
|---|---|---|---|
| Trading post | backpack, rope, ration, lantern oil, flint and steel, flask, pickaxe | climbing picks, flint, field alembic, curry comb | valuables, gear |
| Alchemist | flask, lesser potion, potion, stamina tonic, eyebright wash, sapsolve, antivenom | greater potion, rouse tonic, warming, cooling, night-sight, ironbark, gill, calming, the nine wards | ingredients, potions |
| Enchanter | egg glass, keeper's seal | egg cradle, glowstone, seeker needle | valuables, pockets |
| Creature handler | the eight treats, lesser potion, potion, trail salve | curry comb, rouse tonic, egg cradle | creature items |
| Inn | ration | -- | -- |

Never stocked (earned, not bought): `hearthwake-elixir`, `hush-incense`, `sleep-powder`, `flare-gun`, `flare-charge-pack` (the alchemist crafts those two), the gems and the metals.

**Services**, priced in coin: inn room 8, meal 3; the handler's relearn-a-move fee by creature tier H 10, C 20, S 40, F 80, A 150; the enchanter's slot (`slotPrice`, 10 rising 2 a slot, and a builder relic) and retune (`retuneFee`, 5-10 for half of enchanters), both straight from `pocket.js`; the alchemist's crafts at 15 (flare gun), 10 (charge pack), 5 (glowstone, seeker needle). The alchemist's egg-keeping fee (15-30) is `eggs.js`'s.

### The Leafkin shops

Ruled in `../00-requirements.md` "Leafkin villages stand in the world, in giant stumps"; not built. Amounts and names are proposals unless marked ruled.

**Welcomed** means honour with the Leafkin of 55 or more, the Warm band where `trust.md`'s posture turns to welcome. They start you at 47.5 (both ruled). Walking in with your creatures out and letting them play is the way up.

| Shop | Before you are welcomed | After |
|---|---|---|
| Guest nest (inn) | A bed, paid by leaving coins in the bowl by the door. Nobody talks | Mushroom tea, and rumours of the wild: nests, rare creatures, lost portals, and at high trust the Vault's buried road |
| Swapper (trading post) | Hides and refuses you | A daily jumble of "found" human goods, bog iron and lodestone |
| Brewhouse (alchemist), kept by the mushroom priest | Hides and refuses you | Moods and senses: sleep powder, hush incense, calming draught, night-sight drops, forest ingredients, the draughts below, and brewing at the priest's pot. No strong healing |

- **Coins are small shinies.** They take coin because it glints, so the ordinary shop code serves. Later, real shinies buy the special deals, and jade outranks diamond.
- **The swapper insists nothing is stolen.** Later, the shelf sometimes holds a thing a human villager is missing: buy it back, trade for it or tell on them.
- **The brewhouse's contradiction.** Its brews make a wild creature easier to tame, yet the Leafkin think sealing one a drowning. They sell them so that you need not fight.
- **The sick ring.** Later, the brewhouse's shelves are nearly bare until the mushroom ring is cured (`../quests/spine.md`).

Sold only by Leafkin:

| Draught | What it does | Standing |
|---|---|---|
| Seeing-cap draught | Shows every point of interest within about 500 m for a short while, as Aurora's fly agaric did (`src/v2/eating.js`) | ruled; name and amounts proposed |
| Stinkhorn draught | Wild creatures keep their distance for a while. You reek, and your own creatures make a show of minding | ruled; name and amounts proposed |
| Softfoot tea | Wild creatures notice you only from much closer | ruled; amounts proposed |
| Gigglecap | A wild foe loses a round to a laughing fit | ruled; amounts proposed |
| Honeydew lure | Draws one of the area's rarer creatures to where you pour it | ruled; amounts proposed |

### In the towns

Every town has an inn and a trading post; the alchemist, enchanter and handler are dealt per town (`layoutTown` shop rolls) with a forced pass in `layoutTowns` so every biome has each. Roles are on each building (`b.role`: innkeeper, alchemist, enchanter, handler, trader) and in `town.roles` (role to building index); `src/v2/shops/roles.js` holds the role, shop, keeper-body and sign tables. A shop's doorstep sign is a prop (`sign-inn`, `-alchemist`, `-enchanter`, `-handler`, `-trading-post`; the smithy has none), merged into the town's prop draw, and an inn also has a `mailbox`. Inn storage and wild treasure both draw the one `treasure-chest`. The keeper stands at the counter (a folk-class body, so never a guard).

At the counter (`src/v2/shops/host.js`) a world panel opens within 1.9 m on the customer side: Buy and Sell tabs on the day's stock at her trust, a Services tab, and the inn's Mail tab. Her purse (`economy.js`: 20 coins at the start, saved with the Pocket's slot count) is separate from the 8-slot backpack, which holds only physical things. Services: the inn room (8) heals her to full and sleeps her 8 hours on (`SLEEP.hours`); the alchemist's crafts consume the ingredients and charge `CRAFT[id].fee`; the enchanter works a builder relic into the next Pocket slot (`Pocket.buySlot`) and offers retune at `retuneFee`; the handler tends every creature she holds for 5 (`TEND_FEE`, the one price this layer adds). The handler's tending, retune and the creature swap are hooks (`hooks.healCreatures`, `retune`, `swapCreatures`) that the creature work fills; their rows read unavailable until then. Letters for the Mail tab arrive through `ShopHost.deliver({ from, text })`.

## Consistency with the bible

The pass found and settled:

- **No dragons.** Aurora's firestone came from "dragon roosts" and its quest item was a dragon egg. Here firestone comes from the nests of Fire families (canyon and desert) and cavern vents, and the dragon egg is dropped. The gate rejects the word in item text.
- **Alchemists wield no magic** (bible §4). Their stock is herb and chemistry; the magical items (egg cradle, glass, seal, glowstone, seeker needle) are the enchanter's. The gate keeps gems, metals and relics off the alchemist's shelves.
- **Light and fire offend** the Rememberers and Bonewardens: tagged above.
- **The thief** fences at 3x and no honest trader touches stolen goods: kept out of shops, quest-side.
- **Leafkin** take shinies (jade first) and give bog iron and lodestone: the trade table.
- **Wrecks** are already stocked by `SALVAGE`; the catalog covers every id it can drop, and the gate fails if it grows one the catalog lacks.
- **Rules it must not contradict:** the plain potion heals `HEAL*2`; the elixir's refund matches the spent -5; the flare pack equals the gun's `CHARGES`; slot and retune prices are `pocket.js`'s; every egg kind has a liked food. All checked by the gate.
- **Not in the E5 list:** there is no blacksmith, so the trading post stocks the pickaxe and climbing picks.

## Items

Value is base coin; buy and sell columns show the range across trust 100 to 0 and 0 to 100.

### Valuable

| Id | Value | Buy (trust 100-0) / sell (0-100) | Used | Effect | Found |
|---|---|---|---|---|---|
| `coin` | 1 | 1-2 / 1-1 | none | none | loot, wreck |
| `flint` | 2 | 2-3 / 1-1 | none | none | loot, shop:trading-post |
| `bog-iron` | 5 | 5-7 / 1-2 | none | none | loot, trade:leafkin |
| `lodestone` | 25 | 23-32 / 8-12 | none | none | loot, trade:leafkin |
| `rimesilver` | 30 | 27-38 / 10-15 | none | none | loot, trade:bonewardens |
| `firestone` | 30 | 27-38 / 10-15 | none | none | loot |
| `jade` | 40 | 36-50 / 14-20 | none | none | loot |
| `ruby` | 60 | 54-75 / 21-30 | none | none | loot |
| `sapphire` | 75 | 68-94 / 26-37 | none | none | loot |
| `diamond` | 100 | 90-125 / 35-50 | none | none | loot |
| `shiny-trinket` | 6 | 6-8 / 2-3 | world | none | loot |
| `frostbell-posy` | 3 | 3-4 / 1-1 | none | none | craft |

### Gear

| Id | Value | Buy (trust 100-0) / sell (0-100) | Used | Effect | Found |
|---|---|---|---|---|---|
| `rope` | 4 | 4-5 / 1-2 | world | tool (name rope) | loot, shop:trading-post, wreck |
| `food` | 3 | 3-4 / 1-1 | both | feed (kinds rust/black) | shop:inn, shop:trading-post, wreck |
| `lantern-oil` | 4 | 4-5 / 1-2 | world | light | shop:trading-post, wreck |
| `flint-and-steel` | 6 | 6-8 / 2-3 | world | tool (name fire) | shop:trading-post |
| `pickaxe` | 60 | 54-75 / 21-30 | world | tool (name dig) | shop:trading-post |
| `climbing-picks` | 35 | 32-44 / 12-17 | world | tool (name climb) | shop:trading-post |
| `backpack` | 30 | 27-38 / 10-15 | world | tool (name carry) | shop:trading-post |
| `glowstone` | 38 | 35-48 / 13-19 | world | light | craft, shop:enchanter |
| `flare-gun` | 60 | 54-75 / 21-30 | world | tool (name flare) | craft |
| `flare-charge-pack` | 40 | 36-50 / 14-20 | world | flare (charges 10) | craft |
| `seeker-needle` | 32 | 29-40 / 11-16 | world | seek | craft, shop:enchanter |
| `field-alembic` | 45 | 41-57 / 15-22 | world | tool (name brew) | shop:trading-post |
| `flask` | 2 | 2-3 / 1-1 | none | none | shop:alchemist, shop:trading-post |
| `wayward-sigil` | 12 | 11-15 / 4-6 | none | curio | loot |

### Creature

| Id | Value | Buy (trust 100-0) / sell (0-100) | Used | Effect | Found |
|---|---|---|---|---|---|
| `smoked-jerky` | 4 | 4-5 / 1-2 | both | feed (kinds rust) | shop:handler |
| `salt-lick` | 4 | 4-5 / 1-2 | both | feed (kinds moss) | shop:handler |
| `seed-cake` | 4 | 4-5 / 1-2 | both | feed (kinds sky) | shop:handler |
| `grub-string` | 4 | 4-5 / 1-2 | both | feed (kinds black) | shop:handler |
| `honey-wafer` | 4 | 4-5 / 1-2 | both | feed (kinds amber) | shop:handler |
| `smoked-smelt` | 4 | 4-5 / 1-2 | both | feed (kinds teal) | shop:handler |
| `leaf-mould-cake` | 4 | 4-5 / 1-2 | both | feed (kinds violet) | shop:handler |
| `mineral-grit` | 4 | 4-5 / 1-2 | both | feed (kinds slate) | shop:handler |
| `curry-comb` | 8 | 8-10 / 2-4 | world | tend (respect 2) | shop:handler, shop:trading-post |
| `trail-salve` | 10 | 9-13 / 3-5 | world | tend (respect 2) | shop:handler |

### Egg

| Id | Value | Buy (trust 100-0) / sell (0-100) | Used | Effect | Found |
|---|---|---|---|---|---|
| `egg` | -- | -- | world | egg (mode read) | wreck |
| `egg-cradle` | 18 | 17-23 / 6-9 | world | egg (mode conceal) | shop:enchanter, shop:handler |
| `keepers-seal` | 28 | 26-35 / 9-14 | world | egg (mode reveal-swap) | shop:enchanter |
| `egg-glass` | 34 | 31-43 / 11-17 | world | egg (mode read) | shop:enchanter |

### Pocket

| Id | Value | Buy (trust 100-0) / sell (0-100) | Used | Effect | Found |
|---|---|---|---|---|---|
| `empty-pocket` | -- | -- | world | pocket (kind empty) | loot, wreck |
| `sealed-pocket` | -- | -- | world | pocket (kind sealed) | wreck |
| `builder-relic` | -- | -- | world | pocket (kind relic) | loot |

### Potion

| Id | Value | Buy (trust 100-0) / sell (0-100) | Used | Effect | Found |
|---|---|---|---|---|---|
| `potion-lesser` | 6 | 6-8 / 2-3 | both | heal (frac 0.25) | brew, shop:alchemist, shop:handler |
| `potion` | 12 | 11-15 / 4-6 | both | heal (frac 0.5) | brew, shop:alchemist, shop:handler |
| `potion-greater` | 40 | 36-50 / 14-20 | both | heal (frac 1) | brew, shop:alchemist |
| `stamina-tonic` | 9 | 9-12 / 3-4 | both | stamina (amount 50) | brew, shop:alchemist |
| `rouse-tonic` | 14 | 13-18 / 4-7 | both | revive (frac 0.5, respect 0) | brew, shop:alchemist, shop:handler |
| `hearthwake-elixir` | 70 | 63-88 / 24-35 | both | revive (frac 1, respect 5) | brew |
| `eyebright-wash` | 8 | 8-10 / 2-4 | fight | cure (status blind) | brew, shop:alchemist |
| `sapsolve` | 8 | 8-10 / 2-4 | fight | cure (status root) | brew, shop:alchemist |
| `ward-fire` | 16 | 15-20 / 5-8 | fight | ward (element Fire, rounds 3, x 0.5) | brew, shop:alchemist |
| `ward-water` | 16 | 15-20 / 5-8 | fight | ward (element Water, rounds 3, x 0.5) | brew, shop:alchemist |
| `ward-flora` | 16 | 15-20 / 5-8 | fight | ward (element Flora, rounds 3, x 0.5) | brew, shop:alchemist |
| `ward-stone` | 16 | 15-20 / 5-8 | fight | ward (element Stone, rounds 3, x 0.5) | brew, shop:alchemist |
| `ward-wind` | 16 | 15-20 / 5-8 | fight | ward (element Wind, rounds 3, x 0.5) | brew, shop:alchemist |
| `ward-frost` | 16 | 15-20 / 5-8 | fight | ward (element Frost, rounds 3, x 0.5) | brew, shop:alchemist |
| `ward-venom` | 16 | 15-20 / 5-8 | fight | ward (element Venom, rounds 3, x 0.5) | brew, shop:alchemist |
| `ward-gloom` | 16 | 15-20 / 5-8 | fight | ward (element Gloom, rounds 3, x 0.5) | brew, shop:alchemist |
| `ward-sinew` | 16 | 15-20 / 5-8 | fight | ward (element Sinew, rounds 3, x 0.5) | brew, shop:alchemist |
| `warming-draught` | 14 | 13-18 / 4-7 | world | buff (name warm, hours 6) | brew, shop:alchemist |
| `cooling-draught` | 12 | 11-15 / 4-6 | world | buff (name cool, hours 6) | brew, shop:alchemist |
| `gill-draught` | 16 | 15-20 / 5-8 | world | buff (name gill, hours 2) | brew, shop:alchemist |
| `night-sight-drops` | 14 | 13-18 / 4-7 | world | buff (name night-sight, hours 4) | brew, shop:alchemist |
| `ironbark-tonic` | 16 | 15-20 / 5-8 | world | buff (name ironbark, hours 1) | brew, shop:alchemist |
| `antivenom` | 10 | 9-13 / 3-5 | world | buff (name antivenom, hours 6) | brew, shop:alchemist |
| `hush-incense` | 12 | 11-15 / 4-6 | fight | wildness (delta -10) | brew |
| `calming-draught` | 16 | 15-20 / 5-8 | fight | gift (respect 15) | brew, shop:alchemist |
| `sleep-powder` | 12 | 11-15 / 4-6 | fight | root | trade:leafkin |

Ingredients are in [brewing.md](brewing.md).

## Art

`node tools/concept/items-manifest.mjs --write` builds `tools/concept/items.json` (one inventory icon per item, 114 including ingredients, `flux-3-image-klein`) and `tools/concept/items-mesh.json` (28 world-object sources on the solid-mesh style, `flux-3-image`: solid meshes, no smoke or spray, each with a fantasy twist; three shared tinted bottles stand for every potion). The gate holds both files to the builder. Generation spends money and waits for approval.

## Open

- Engine hooks for every effect kind other than the plain potion (above).
- Which NPC offers which lesson and recipe, and the quest-side flare-gun delivery, are quest work; the ids are in [brewing.md](brewing.md#the-flare-gun-quest-facing-ids).
- The inn room heals her and, through `hooks.healCreatures`, her creatures; [pocket.md](pocket.md) does not yet say so.
- Prices are first guesses; a playtest sim of a day's coin income (wrecks, plinths, foraging) against the costs above would tune them.
