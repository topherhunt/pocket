# Languages

The five nonhuman languages and what each people calls the others (bible §5, Languages and Names). Brief: [../workstreams/trust-languages.md](../workstreams/trust-languages.md). The rules live in `src/pocket/language.js`, held to this doc and the bible by `scripts/check-pocket-language.mjs`.

Status: built as data and pure functions; nothing draws it yet (below, Not yet). The 5-exposure rule is the bible's proposal; the rest is proposal.

## Glyph words

A language is a **spelling of English words**, not a grammar (shadow-game §2): a line is written in English and every word you don't understand shows as its glyph word in that people's script and hue. A glyph word is exactly as long as the English word, so **a word you come to understand replaces its glyphs in the same cells**, and the line never reflows. Spaces, punctuation and capitals stay where they were.

- **Spelling:** each word's glyph word is drawn from its people's 36 marks, seeded by people and word, so every client spells it the same. No two words of one language spell alike, so a glyph word is learnable by sight.
- **Scripts:** each people's marks sit in its own block of the dialogue font's Private Use Area, at the Latin advance width, so a glyph is one monospace cell.

| People | Hue | Glyph block | Look (peoples/README.md) |
|---|---|---|---|
| Leafkin | `#7fae4a` moss green | U+E000 | Bark-scratch dots and hooks |
| Windsworn | `#c0633a` canyon rust | U+E040 | Slanted feather strokes |
| Mirefolk | `#2f9e93` swamp teal | U+E080 | Knotted-cord curls |
| Bonewardens | `#8fc6ec` frost blue | U+E0C0 | Angular runes |
| Rememberers | `#c7b3ff` pale violet | U+E100 | Concentric grooves |

Humans speak your own tongue and have no script.

## Lexicon

One lexicon serves every language, since a word's tier is how hard the idea is, not whose word it is. Every word a nonhuman says must be in it, so a line with an untagged word throws rather than showing half-translated.

- **Basic:** the words you'd need to trade and stay safe (pronouns, the common verbs, food, water, home, danger, help), and **every name in the Names table**: you learn what you're called first.
- **Advanced:** the Pocket and what it does, places, kinship, promises, the Seep, time.
- **Fluent:** the Fold, the Vault, the Builders, grief and lineage: the truths the Rememberers keep.

## Understanding

A word shows in English when any of these holds:

- **A phrasebook** of tier T for that people is held, revealing every word of tier ≤ T while you hold it. Basic and Advanced phrasebooks exist for four peoples; none for the Rememberers, and none at Fluent.
- **A person taught you** up to a tier, for good. This is the only way to Fluent, and the only way into the Rememberers' tongue (the hermit).
- **You've learned it:** each line in which a phrasebook reveals a word counts one exposure of it (once per line, however often it's said). At **5** it's known for good, book or not. A word still in glyphs teaches nothing.

What a player knows of a language is the words learned, the exposures so far, and the tier taught. It's per player and never in the trust log.

## Names

Each people names itself by context (bible §5): **nation** (pride, the people as a whole), **household** (the people as a home) and **lineage** (old blood). The bible gives the Windsworn's; the rest are proposal.

| People | Nation | Household | Lineage |
|---|---|---|---|
| Humans | Islanders | Islanders | Wreckborn |
| Leafkin | Leafkin | the Song | the Hidden |
| Windsworn | Windsworn | the Aerie | Kestrel-kin |
| Mirefolk | Mirefolk | Baskers | the Patient |
| Bonewardens | Bonewardens | Snowkeepers | the Hush |
| Rememberers | Rememberers | the Kept | the Deep |

Of another people, a speaker uses **its own names for them** (the bible's table, which the gate reads) until it regards them **warm**, and from warm up their nation name. The Rememberers are "the Unlit" to everyone however warm, since it's the only name most know. Where a speaker has several names (a leafkin's "Stompers" and "Tallfolk"), they're interchangeable, chosen by the line. A speaker with no name of its own for a people uses theirs.

So when you're the one named, regard is the settlement's band (trust.md): a leafkin glade calls you a Stomper until it's warm to you, and an Islander after. Between two peoples neither of which is you, the line passes the speaker's regard for them, and the everyday default is cold: the slurs.

## Not yet

- **The font.** The glyph blocks need drawing into the dialogue font: 5 × 36 marks, generated in code.
- **The talk panel.** No dialogue shows these yet. The v2 talk engine (`src/v2/talk/`) has its own leafkin pidgin tiers, and which panel the Pocket's dialogue uses is the peoples or quests stream's call.
