# Brewing and foraging

Wild ingredients, gathered in every biome and brewed into potions, elixirs, wards and aids. Builds on [economy.md](economy.md) (the items, prices and shops); brief: [../workstreams/combat-taming.md](../workstreams/combat-taming.md). The rules live in `src/pocket/items/` (`ingredients.js`, `recipes.js`, `gather.js`), held to this doc by `scripts/check-pocket-items.mjs`.

Status: first draft, 2026-10-23. Every amount is a starting point for tuning.

## The model

Every ingredient carries one to three **traits** at magnitude 1-3: the nine elements (Fire, Water, Flora, Stone, Wind, Frost, Venom, Gloom, Sinew) and six of the herbalist's own: `vital`, `bracing`, `soothing`, `drowsy`, `luminous`, `binding`. A brew takes **2-4 ingredients** (and a `flask` for a liquid) and sums their traits. A recipe has `needs` (a minimum of some traits) and, for the dearest, a `with` catalyst (jade, firestone). A mix **satisfies** a recipe when every need is met and its **purity** -- the share of the mix's total trait points that the recipe's needs account for -- is at least 0.6. Where several recipes are satisfied, the most demanding (largest summed needs) wins, then the purest, then the id. A mix that satisfies none is **sludge**.

Alchemists wield no magic (bible §4): every brew is herb and chemistry, and nothing here is spelled. The traits are the herbalist's vocabulary; the elements are the creatures' own and the ward draughts are named for them.

## The API

Headless, pure and seeded; no clock, no state.

- `gather(site, day) -> [{ item, n }]`. `site` is `{ seed, key: [ints], biome, kind }`: the world seed, the site's identity (its flora instance or ruin coordinates), its biome (`snow`, `forest`, `jungle`, `swamp`, `canyon`, `desert`, `caverns`, `coast`) and its kind (`plant`, `water`, `rock`, `ruin`, `wreck`, `cave`, `shore`). One to three draws weighted by rarity (common 10, uncommon 4, rare 1), the same for every client, restocked every 3 in-game days (as wreck salvage is). A kind the biome lacks throws; `siteKinds(biome)` says which a biome has.
- `brew(ingredients, known = new Set()) -> result`. `ingredients` is 2-4 ids (ingredients, or the brewable valuables `jade`, `ruby`, `sapphire`, `firestone`, `lodestone`); `known` holds the recipe ids the brewer has been taught. Success: `{ ok: true, product, recipe, purity, discovered, smell }`. Otherwise `{ ok: false, reason: 'sludge' | 'untaught', smell, hint? }`. `smell` is the mix's two strongest traits, the experimenter's clue; `hint` is a line of smell for a recipe the brewer has not been taught yet.
- `craft(id, ingredients) -> { product, fee }`: the alchemist's exact-list work; throws on a wrong list.
- `teacher(worldSeed, recipeId) -> peoples`: who teaches a `taught` recipe in this world.

## Learning recipes

- **start**: everyone knows it (`lesser-potion`, `potion`, `stamina-tonic`).
- **experiment**: found by brewing a matching mix; `discovered` is true the first time, and the game records it. Nobody needs to teach these, and the `smell` of near misses guides the search.
- **taught**: a teacher shows it. Without the lesson the brew gives `{ ok: false, reason: 'untaught', hint }`: the mix is right and the brewer does not yet know what it is. The teacher of each is one of alchemist, Leafkin, Mirefolk, Windsworn or Bonewardens, fixed by the world seed (`teacher`), so in one world the rouse tonic is an alchemist's lesson and in another a Mirefolk's.

## The flare gun (quest-facing ids)

The alchemist crafts the flare gun for a small fee from gathered ingredients. These ids are stable and may be referenced by quests.

| What | Id | Where |
|---|---|---|
| Barrel brass | `wreck-brass` | coast, picked from a wreck (kind `wreck`) |
| Charge binder | `pine-pitch` | forest and snow, from pines (kind `plant`) |
| Powder crust | `nitre-crust` | any ruin, in every surface biome |
| Fee | 15 coin | paid to the alchemist, `craft-flare-gun` |
| Product | `flare-gun` | the item `src/v2/flaregun.js` models |

`craft('flare-gun', ['wreck-brass', 'pine-pitch', 'nitre-crust'])` returns `{ product: 'flare-gun', fee: 15 }`, in any order of the three. Its refill is `craft('flare-charge-pack', ['firestone', 'pine-pitch'])` for 10 coin: the `flare-charge-pack` item restores the gun's full `CHARGES` (10). The gate keeps the pack equal to `CHARGES`.

Other crafts at the same bench: `glowstone` (`firestone` + `glowcap-gill`, 5 coin), `seeker-needle` (`lodestone` + `ladder-vine-fibre`, 5 coin), `frostbell-posy` (two `frostbell` and `cattail-fluff`, free, tied by hand).

## Ingredients

Rarity sets the base value (common 3, uncommon 6, rare 12). The `source` of each is a flora id or picture named in `ingredients.js`. `ladder-vine-fibre` is from the ladder vine, a proposal in [../flora/species.md](../flora/species.md) that is not built; until it is, the fibre is gathered from a canyon plant site.

| Id | Biomes | Site | Rarity | Traits |
|---|---|---|---|---|
| `moonbell` | forest | plant | common | soothing 2, luminous 1 |
| `antler-bud` | forest | plant | uncommon | vital 2, Flora 1 |
| `fern-heart` | forest | plant | common | Flora 2, vital 1 |
| `pine-pitch` | forest, snow | plant | common | binding 2, Fire 1 |
| `agaric-cap` | forest | plant | uncommon | Venom 2, drowsy 1 |
| `ironroot` | forest | plant | uncommon | bracing 2, Stone 1 |
| `oak-gall` | forest | plant | common | binding 1, Gloom 1 |
| `thistle-seed` | forest, canyon | plant | common | bracing 1, Wind 1 |
| `pitcher-nectar` | swamp | plant | uncommon | soothing 1, Venom 1 |
| `mistpuff-spore` | swamp | plant | uncommon | drowsy 2, Wind 1 |
| `sedge-seed` | swamp | plant | common | vital 1, Water 1 |
| `cattail-fluff` | swamp | plant | common | soothing 1, binding 1 |
| `mangrove-moss` | swamp | plant | common | Water 1, Flora 1, vital 1 |
| `drowned-splinter` | swamp | water | uncommon | Gloom 2, binding 1 |
| `snapjaw-tooth` | jungle | plant | uncommon | Sinew 2, Venom 1 |
| `lanternfruit` | jungle | plant | uncommon | luminous 2, Fire 1 |
| `fig-sap` | jungle | plant | common | binding 1, vital 1 |
| `orchid-nectar` | jungle | plant | uncommon | soothing 2, Flora 1 |
| `plunge-moss` | jungle | water | common | Water 2, bracing 1 |
| `wellbarrel-pulp` | desert | plant | common | Water 2, vital 1 |
| `saltspire-crystal` | desert | rock | common | Stone 2, bracing 1 |
| `candelabra-resin` | desert | plant | uncommon | Fire 2, binding 1 |
| `date` | desert, canyon | plant | common | vital 2, Sinew 1 |
| `dust-bloom` | desert | plant | common | Wind 1, Fire 1 |
| `juniper-berry` | canyon, snow | plant | common | bracing 2, Wind 1 |
| `stonecup-rind` | canyon | plant | uncommon | Stone 2, Water 1 |
| `ladder-vine-fibre` | canyon | plant | uncommon | Sinew 2, binding 1 |
| `aerie-down` | canyon | rock | uncommon | Wind 2, soothing 1 |
| `red-clay` | canyon, desert | rock | common | Stone 1, binding 2 |
| `snowcandle-wool` | snow | plant | uncommon | Frost 2, luminous 1 |
| `frostbell` | snow | plant | common | Frost 2, soothing 1 |
| `bristlecone-needle` | snow | plant | common | bracing 2, Frost 1 |
| `glacier-lichen` | snow | rock | uncommon | Frost 1, vital 1, Gloom 1 |
| `meltwater-ice` | snow | water | common | Water 1, Frost 1 |
| `glowcap-gill` | caverns | cave | common | luminous 2, Gloom 1 |
| `pale-root` | caverns | cave | uncommon | Gloom 2, vital 1 |
| `rimecap` | caverns | cave | uncommon | Frost 2, Gloom 1 |
| `cave-moss` | caverns | cave | common | Stone 1, Water 1, soothing 1 |
| `kelp-ribbon` | coast | shore | common | Water 2, Sinew 1 |
| `samphire` | coast | shore | common | vital 1, bracing 1 |
| `sea-salt` | coast | shore | common | Water 1, Stone 1 |
| `tideglass` | coast | shore | rare | luminous 1, Water 1, Wind 1 |
| `wreck-brass` | coast | wreck | uncommon | Fire 1, Stone 1, binding 1 |
| `nitre-crust` | snow, forest, jungle, swamp, canyon, desert | ruin | uncommon | Fire 2, Stone 1 |

## Recipes

Needs are the summed-trait minimums; the example is the cheapest mix the gate found. Every recipe has at least one mix of ingredients that can actually be gathered, and the gate enumerates every 2-4 mix of every brewable (about 290,000) for determinism and to price the cheapest.

| Recipe | Product | Needs | Learned | Cheapest mix |
|---|---|---|---|---|
| `lesser-potion` | `potion-lesser` | vital 2 | start | `date` + `samphire` |
| `potion` | `potion` | vital 4 | start | `antler-bud` + `date` |
| `greater-potion` | `potion-greater` | vital 4 + `jade` | taught | `date` + `jade` |
| `stamina-tonic` | `stamina-tonic` | bracing 2, vital 1 | start | `bristlecone-needle` + `samphire` |
| `rouse-tonic` | `rouse-tonic` | vital 3, Sinew 2 | taught | `date` + `date` |
| `hearthwake-elixir` | `hearthwake-elixir` | vital 4, Fire 2 + `firestone` | taught | `date` + `date` + `firestone` |
| `eyebright-wash` | `eyebright-wash` | Water 2, soothing 1 | experiment | `cattail-fluff` + `kelp-ribbon` |
| `sapsolve` | `sapsolve` | Flora 2, Water 1 | experiment | `fern-heart` + `kelp-ribbon` |
| `ward-fire` | `ward-fire` | Fire 3 | experiment | `candelabra-resin` + `dust-bloom` |
| `ward-water` | `ward-water` | Water 3 | experiment | `kelp-ribbon` + `kelp-ribbon` |
| `ward-flora` | `ward-flora` | Flora 3 | experiment | `fern-heart` + `fern-heart` |
| `ward-stone` | `ward-stone` | Stone 3 | experiment | `saltspire-crystal` + `saltspire-crystal` |
| `ward-wind` | `ward-wind` | Wind 3 | experiment | `dust-bloom` + `aerie-down` |
| `ward-frost` | `ward-frost` | Frost 3 | experiment | `frostbell` + `frostbell` |
| `ward-venom` | `ward-venom` | Venom 3 | experiment | `agaric-cap` + `agaric-cap` |
| `ward-gloom` | `ward-gloom` | Gloom 3 | experiment | `oak-gall` + `drowned-splinter` |
| `ward-sinew` | `ward-sinew` | Sinew 3 | experiment | `ladder-vine-fibre` + `ladder-vine-fibre` |
| `warming-draught` | `warming-draught` | Fire 2, vital 1 | experiment | `candelabra-resin` + `date` |
| `cooling-draught` | `cooling-draught` | Frost 2, Water 1 | experiment | `bristlecone-needle` + `meltwater-ice` |
| `gill-draught` | `gill-draught` | Water 4, bracing 2 | experiment | `plunge-moss` + `plunge-moss` |
| `night-sight-drops` | `night-sight-drops` | luminous 3 | experiment | `glowcap-gill` + `glowcap-gill` |
| `ironbark-tonic` | `ironbark-tonic` | bracing 3, Stone 1 | taught | `saltspire-crystal` + `bristlecone-needle` |
| `antivenom` | `antivenom` | Flora 2, soothing 1 | experiment | `fern-heart` + `cattail-fluff` |
| `hush-incense` | `hush-incense` | soothing 3 | experiment | `moonbell` + `cattail-fluff` |
| `calming-draught` | `calming-draught` | soothing 2, vital 2 | taught | `moonbell` + `date` |

## Money

Gathered ingredients are free and the brew sells for at most half its value, so foraging earns slowly. Buying the cheapest ingredients at the best trust and selling the brew at the best trust never profits (`economy.md`, the no-loop rule), which the gate checks for every recipe and craft. Tuning the amounts is the lever: a potion's value is set under its cheapest mix's cost, so a recipe made harder to brew can be worth more.

## Open

- Gathering is in game: `src/pocket/items/forage.js` lays seeded spots per 8 m cell (plants, rocks, water edges, the shore strip, on the surface biomes), `render/forage.js` draws them in one instanced draw and picks them through the hands source `forage`. A spot stays picked for its 3-day regrow period (the period is in the `taken` kind, `forage<period>`, so a peer's pick reaches a client through `evict`). Cave ingredients are gathered from the cave veins (`CaveVeins`, `render/forage.js`, its own instanced draw, hands source `vein`, taken kind `vein<period>`; spots from `placeProps` `veins`, contents from `veinOf`).
- Brewing is in game at the alchemist's counter and at camp kettles (the Brew tab of the shop panel: pick 2-4 ingredients, brew). `known` recipes are saved in the shop doc, so a kettle brews only what she has already been taught. A camp is a fixed kettle, at most one per 96 m square on dry inland ground (`campIn`), drawn as a dark orange mound in the forage draw; walking up to it opens a Brew-only panel (role `camp`). It is found, not crafted or placed, so there is no placement control.
- The engine side of effects: `combat.js` `item()` applies the fight effects (heal, gift, wildness, root, cure, ward) and `Party.use` the revive; `stamina`, `buff`, `tend`, `light` and the rest of [economy.md](economy.md#effects) wait for their world hooks. The fight panel's Item page lists what the purse holds that has a fight effect.
- Where a person is taught: which NPC offers which lesson, and what the lesson costs, belongs to the quests agent and the peoples docs; `teacher()` only says who can.
- Whether the three-day regrow suits foraging: wreck salvage restocks the same, but plants may deserve a seasonal rhythm.
