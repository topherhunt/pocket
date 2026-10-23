# Maybe ideas

**Not canon.** A workstream may not build on anything here until Topher moves it into the bible.

## Queued

Ideas Topher wants in the game, waiting to be worked into the bible and the briefs. Each says where it would land.

- **Message boxes.** Every human town has a message box, at the inn or at a trading post. People you've met elsewhere write to you there, and every box shows the same mail, so it doesn't matter which town you check from. You find out only by going to a box and looking, so checking every day or so becomes a habit. You can't write back. It's a human system: the nonhuman peoples have their own buildings and ways, and none of them join it. Uses:
  - An egg's human caretaker writes now and then, and tells you when it hatches. Today `systems/eggs.md` has you find out only when you come back to the keeper.
  - Quests built on correspondence: someone goes off to do their part and promises to write when they're ready to meet. Their message is how the quest advances and tells you where to go next.

  Lands in: quests (a correspondence block in `quests/blocks.md`), combat-taming (`systems/eggs.md`), trust-languages (who knows you well enough to write; whether a letter travels at bible §5's walking speed of news), architecture and props (the box and the building it's in). Open: is the trading post its own building or part of the inn. Source: Topher, 2026-10-20 and 2026-10-21.

- **Sniffing out nests.** Some way to sense the direction of the nearest nest, so a player who wants an egg can go looking instead of only stumbling on one. Lands in: combat-taming (`systems/eggs.md`), wildlife (nest placement). Open: whether it's a creature's skill, an item or a sense you learn. Source: Topher, 2026-10-21.

- **Nests per family.** Today one nest mesh per creature category ([wildlife/nests.md](wildlife/nests.md)). Later, nests with lore and realism per family: Stumpowl's hollow-tree ledge, Sapweaver's sap-sealed knot opened into a cup, Morrowmaw's warm pool rim, sized and dressed to their makers. Lands in: wildlife (nests.md, the meshes), creatures (the roster's Egg column). Source: Topher, 2026-10-21.

- **Alchemy and elixirs.** Aurora's forest mushrooms (`src/v2/eating.js`: ink cap halves your size, parasol doubles it, fly agaric shows what is hidden within 500 m, porcini halves damage, chanterelle turns nearby animals on you) come back as alchemy: you find and pick the right ingredients and bring them to an alchemist, or brew them yourself at an alchemist's pot once you know the recipe. Elixirs can heal, change your size, or give other timed effects. Alchemists are tinkerers with herbs, chemicals and essences, who wield no magic (bible §4), so elixirs work by what is in them. Sketched, none of it decided: raw ingredients eaten in the wild as weak, unreliable folk remedies; recipes learned from people who trust you, like languages; strong ingredients deep in dangerous ground; a sight elixir that shows nests (answering "Sniffing out nests" above); a calming one that raises a wild creature's Respect (`systems/combat.md`'s Item action). **A hermit witch**, who unlike an alchemist does wield magic, shrinks you if you treat her badly, and the cure needs an ingredient fetched while tiny, through a world grown huge. Size is already built (1/8 to 4, scaling pace, reach and walk surface), but the island's 2 m tiles look blocky below about 1/4, fights should stay at normal scale, and netplay must show your size. Lands in: combat-taming (items, effects), trust-languages (recipes), flora (ingredients), peoples (alchemist, witch), quests (the curse as a block), props (the pot). Source: Topher, 2026-10-21.

- **Abandonment.** A tamed creature at Respect 0 walks out of the Pocket and returns to its home ground, freeing its slot; it remembers you and can be tamed again from 10. Cut for now: a creature never leaves, and low Respect only means it sometimes disobeys (`systems/respect.md`, What it gates). Lands in: combat-taming (`systems/respect.md`, `src/pocket/sim/journey.js`). Open: whether it should need sustained cruelty rather than neglect. Source: Topher, 2026-10-23.

## Parked

- **The skeleton's stab (alternate opening).** A ceremonial circle in a dark nighttime forest, ringed by torch-lamps. A cloaked figure, mid-conversation, says the dragons are returning, that you're one of the few who could stop them, and that he's the only one who can stop you. He turns: a skeleton with glowing electric-blue eyes. He stabs you; red, then black. Drums and chanting fade in. Parked because it's Skyrim-shaped, not Pokemoid. Source: TASKS "Vision for a mainline quest".
- **The leafkin altar (alternate opening).** You wake on a ceremonial table in a leafkin glade to drumming and chanting. When you move, they shriek and scatter, and the leafkin hide from you as you find your way out. Parked because it centres on the player's reincarnation, which isn't Pocket's theme. Could survive as a mid-game scene. Source: TASKS.
- **Dragons.** Aurora's dragon and its roost-and-egg questline (TASKS). Out of the roster for now; the egg mechanics live on in §6.
- **Caretakers shape temperament.** A hatchling takes on something of whoever kept its egg: a Mirefolk breeder's hatchling comes out hard, a leafkin one playful. For now a caretaker decides only whether you get your egg back (systems/eggs.md). Source: Topher, 2026-10-20.
