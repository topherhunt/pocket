// The shape of one fact of lore (lore.js, pocket-lore.js): `truth`, `lies` (misinformation, said by the dishonest), `tales` (told by boasters, or by anyone who does
// not know and will not admit it), `lk` the truth in leafkin pidgin, `unlocks` the other topics the telling names: each her follow-up after, and a gated one hers to ask anyone.
// `doubt` makes a fact contested: one who heard it but does not believe it (beliefOdds) honestly scoffs with a doubt line, and one who saw it (sawOdds) tells `seen` to someone they trust.
// `trust` is the standing she needs before they will tell it at all (TRUST): what mushrooms do is not told to strangers.
// Belief is held per subject, `of` (default the fact's topic; a TOPICS entry marked `contested` is one whole subject), so a speaker scoffs at yetis however they come up.
// `src` is what a derived fact was computed from, for the gate that holds it to the data.

// Standing a fact's `trust` asks: `told` a few kind words in one talk, `close` a friendly talk or a favour (manners.js MANNERS.cap is a day's words).
export const TRUST = { told: 0.08, close: 0.15 }

export const f = (id, truth, { lies = [], tales = [], lk = null, unlocks = [], sens = 0, rumour = false, common = false, doubt = [], seen = null, of = null, trust = 0, rare = false, src = null } = {}) => ({ id, truth, lies, tales, lk, unlocks, sens, rumour, common, doubt, seen, of, trust, rare, src })
