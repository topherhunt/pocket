# Maybe ideas

**Not canon.** A workstream may not build on anything here until Topher moves it into the bible.

## Queued

Ideas Topher wants in the game, waiting to be worked into the bible and the briefs. Each says where it would land.

- **Message boxes.** Every human town has a message box, at the inn or at a trading post. People you've met elsewhere write to you there, and every box shows the same mail, so it doesn't matter which town you check from. You find out only by going to a box and looking, so checking every day or so becomes a habit. You can't write back. It's a human system: the nonhuman peoples have their own buildings and ways, and none of them join it. Uses:
  - An egg's human caretaker writes now and then, and tells you when it hatches. Today `systems/eggs.md` has you find out only when you come back to the keeper.
  - Quests built on correspondence: someone goes off to do their part and promises to write when they're ready to meet. Their message is how the quest advances and tells you where to go next.

  Lands in: quests (a correspondence block in `quests/blocks.md`), combat-taming (`systems/eggs.md`), trust-languages (who knows you well enough to write), architecture and props (the box and the building it's in). Open: is the trading post its own building or part of the inn. Source: Topher, 2026-10-20 and 2026-10-21.

- **Sniffing out nests.** Some way to sense the direction of the nearest nest, so a player who wants an egg can go looking instead of only stumbling on one. Lands in: combat-taming (`systems/eggs.md`), wildlife (nest placement). Open: whether it's a creature's skill, an item or a sense you learn. Source: Topher, 2026-10-21.

- **Nests per family.** Today one nest mesh per creature category ([wildlife/nests.md](wildlife/nests.md)). Later, nests with lore and realism per family: Stumpowl's hollow-tree ledge, Sapweaver's sap-sealed knot opened into a cup, Morrowmaw's warm pool rim, sized and dressed to their makers. Lands in: wildlife (nests.md, the meshes), creatures (the roster's Egg column). Source: Topher, 2026-10-21.

- **Alchemy and elixirs.** Aurora's forest mushrooms (`src/v2/eating.js`: ink cap halves your size, parasol doubles it, fly agaric shows what is hidden within 500 m, porcini halves damage, chanterelle turns nearby animals on you) come back as alchemy: you find and pick the right ingredients and bring them to an alchemist, or brew them yourself at an alchemist's pot once you know the recipe. Elixirs can heal, change your size, or give other timed effects. Alchemists are tinkerers with herbs, chemicals and essences, who wield no magic (bible §4), so elixirs work by what is in them. Sketched, none of it decided: raw ingredients eaten in the wild as weak, unreliable folk remedies; recipes learned from people who trust you, like languages; strong ingredients deep in dangerous ground; a sight elixir that shows nests (answering "Sniffing out nests" above); a calming one that raises a wild creature's Respect (`systems/combat.md`'s Item action). **A hermit witch**, who unlike an alchemist does wield magic, shrinks you if you treat her badly, and the cure needs an ingredient fetched while tiny, through a world grown huge. Size is already built (1/8 to 4, scaling pace, reach and walk surface), but the island's 2 m tiles look blocky below about 1/4, fights should stay at normal scale, and netplay must show your size. Lands in: combat-taming (items, effects), trust-languages (recipes), flora (ingredients), peoples (alchemist, witch), quests (the curse as a block), props (the pot). Source: Topher, 2026-10-21.

- **Abandonment.** A tamed creature at Respect 0 walks out of the Pocket and returns to its home ground, freeing its slot; it remembers you and can be tamed again from 10. Cut for now: a creature never leaves, and low Respect only means it sometimes disobeys (`systems/respect.md`, What it gates). Lands in: combat-taming (`systems/respect.md`, `src/pocket/sim/journey.js`). Open: whether it should need sustained cruelty rather than neglect. Source: Topher, 2026-10-23.

- **Room fillers.** Candidate point-of-interest kinds for Topher to pick from, sized per `00-requirements.md` (2026-11-03 brainstorm, Claude's proposals). Lands in: `systems/room-content.md`, `src/v5/content.js`.
  - **Minor** (loot and small finds, several per room): a dead traveller's pack under a ledge; a crate washed up on a beach; a satchel snagged high in a tree; a chest behind a guardian; forage (herbs, mushrooms, berries, honeycomb under its insects) for alchemy; shed scales, antlers and feathers that hint at what lives nearby; a cold campsite with a journal page (a tip or a rumour); a Builder relic shard; a lookout rock with a cairn and a view; a sleeping big creature you can sneak past; a small people's shrine taking an offering for a little trust.
  - **Medium:** a trainer's camp with a sparring ring and a standing challenge; a lean-to waystation in the wilds with one bed that heals; a hot spring (snow, canyon) that heals creatures; a watering hole where many species gather and you can watch; a carcass of something huge, with scavengers at it; a ruined Builder watchtower or obelisk (lore, a small puzzle); an abandoned mine (canyon, snow) that becomes a cave entrance; a peddler's caravan camp that moves between rooms; a toll-keeper at a bridge; an old battlefield of trainers, Pockets lost in the grass; a fisher on a dock who trades.
  - **Events in place** (medium, one-off): the injured trainer (a fallen tree, a rock slide or a wild creature has them pinned; you clear the path and escort them, or carry a message to someone in town); a trainer cornered by a wild creature asking for help; a lost child or a stray tamed creature wanting its owner; a nest robbed and its parents on the warpath.

## Parked

- 
