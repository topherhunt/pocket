# 5. The Peoples

Six peoples. Humans hold the coasts; the other five live inland. Names are **(proposal)**.

| People | Home | Stance on the Pocket (one line) | Language |
|---|---|---|---|
| **Humans** | Coastal villages; oasis caravan towns in the desert | A tool, like a plough | Your own |
| **Leafkin** | Forest glades | Fear: the Pocket is a drowning | Leafkin |
| **The Skarr** (avians) | Canyon aeries | Contempt: sealing is slavery | Skarran |
| **The Sessh** (saurians) | Swamp and jungle | Pragmatic: creatures are livestock | Sesshi |
| **The Hoarn** (yeti-like) | Snowfield halls inside the mountains | Reverence: some creatures are holy | Hoarnish |
| **The Unlit** (cavern) | The deepest caverns, under the massif | Grief: they made it first | Unlit |

## Each people

Each one gets the same act (sealing a creature, battling, letting creatures out) read differently. This is shadow-game's "one action, many reactions" idea (`../shadow-game/design.md` §6), and it's what makes being culturally sensitive into gameplay.

### Humans

Practical, competitive and the most numerous. Every village has tamers; children dream of their first Pocket. Outside town walls, travelers challenge each other and loot whoever loses; it's accepted, if not admired. Fighting ruthless is normal and fighting noble is seen as a bit precious. Villages differ by biome (alpine log halls by the snow side, stucco domes on the desert coast, stilt houses at the swamp shore) but share one human culture.

### Leafkin

Small forest fae, already built in the engine (`design/30-leafkin.md`). Mischievous, ritualistic, obsessed with mushrooms and shiny things. To them, the Pocket is a little death: "a sealed creature has no song." **Sealing a creature inside a glade is a grave offense. Walking in with your creatures out, and letting them play, earns welcome.** They will trade with you, guardedly, if you bring what they want.

### The Skarr (avians)

Tall, raptor-like, proud, living in cliff aeries above the canyons. Freedom is their highest value, and they believe the Pocket caused the Corruption. **They judge you by how many of your creatures walk beside you rather than sit sealed.** A tamer who fights noble and keeps creatures out earns respect. Sealing a wild creature in their sight is an outrage, and the news travels.

### The Sessh (saurians)

Patient, scaled herders of the swamp and jungle who breed and pen creatures in bog-paddocks. Openly transactional, they respect strength. **Inverts the human norm: the Sessh think fighting noble is weakness, and they respect a ruthless win.** This puts them in direct tension with the Respect mechanic, and that's deliberate. Good traders, especially in eggs.

### The Hoarn (yeti-like)

Huge, shaggy, slow to anger and slow to forgive, living in halls carved inside the mountains behind slab doors (TASKS: Snowpeak). They love flowers. They kneel before the giant skeletons of ancient apexes. **They see ordinary taming as natural, but the six apex species as holy, and taming one is sacrilege.** The Vault requires exactly that, so the Hoarn are the hardest diplomatic problem in the main story.

### The Unlit (cavern)

Descendants of the Builders (§4). Pale, sightless or nearly so, sensing by sound and touch. They have a full civilization (cities, language, law) and are very hard to find or reach. **Light, especially fire, is an assault to them; carrying a torch into their halls is an act of war.** The Pocket fills them with grief: their ancestors made the first one. At Fluent tier they will tell you the truth about the Fold. They'll only speak to you after sustained trust, and they're the only people with no phrasebook for sale: you learn their language from a hermit who once lived among them.

## Languages

Same mechanism for each nonhuman people, adapted from shadow-game §3:

- Each language renders unknown words as glyph strings in its own script and hue. **A word you understand reveals itself in place**, in the same cells, so dialogue never reflows.
- Every word in the dialogue lexicon is tagged **Basic, Advanced or Fluent**.
- **Phrasebooks:** holding a phrasebook of tier T translates every word of tier ≤ T while you hold it. Basic phrasebooks are sold in the nearest human village. Advanced ones are rare (a trader, a ruin, a quest reward). Fluent understanding comes only from a person: a hermit, a stranded stranger, a scholar.
- **Learning by use:** a word you've seen translated enough times (proposal: 5 exposures in conversation) becomes permanently known, phrasebook or not. So you work through Basic by talking, not by grinding.
- **Stranded strangers:** individuals of one people living among another. They teach you their language and, by how they're treated, show how xenophobic their hosts are.

## Trust

Two different systems, deliberately:

1. **Creature Respect** is a number (0-100), per creature, earned in combat and by acts (TASKS). It decides taming.
2. **A people's trust in you** is *not* a number you fill up. Following shadow-game §7-§8, it's **who has vouched for you, and what they have heard about you**:
   - **Witnessed acts become rumors** that travel on foot at walking speed, along each people's social ties. An act matters according to the listener's stance: a Skarr is outraged by a sealing that a Sessh wouldn't notice.
   - **Leaders are reached through sponsors**, people the leader already trusts who vouch for you. Some sponsors are humble and unexpected; some influential-looking people are decoys.
   - **Betrayal is remembered:** take a promised secret, an egg, or a sacred thing and get seen with it, and word gets home.
   - Gifts, help and rescue build trust fastest. Rescuing someone works even before you share a language.

The trust-system workstream turns this into data structures. The principle is fixed: **reputation is the facts about you that people carry, not a bar.**
