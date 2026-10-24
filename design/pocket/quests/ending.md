# The ending

**(proposal)** The keystone, the Rememberers, and the payoffs of bible §7's three goals. The decision Topher needs to make is at the bottom.

## The door, and what's behind it

Before it opens, every wise voice (the hermits, the elders, the Rememberers at their shaft) says she can open the Vault and that opening it will heal the land. They believe it. The door is the end of phase one, and it sounds like the end of the game.

The six apexes stand at the door ([apex.md](apex.md)), and their presence opens it: the act that sealed it, done in reverse. Inside is the Builders' Vault, and at its heart the **keystone**, cracked through. Opening the door has let the strain through. The seeps on every biome flare and the corruption spreads again, visibly, everywhere at once. Your apexes can't hold the door shut; nothing can, until the keystone is mended.

**The hall tells her the truth.** Taking the keystone from its ledge is the reveal: the door was never the cure. The Vault only holds the well. The dark is seeds, each held by a Guardian; she must go back out, break the Guardians, carry the seeds down and pour them into the well in the hall, until every zone is clean. Opening it was only the beginning. This is the mid-game turn, and it starts the healing phase (`heal.first` needs `keystone`).

Coiled around the keystone, holding the crack together with its body, is **the caverns' apex: the Vault's last warden** (bible §6). It has been there since the Tearing. It doesn't fight you. It's dying, and it has been for a very long time.

Only the Rememberers can mend the keystone (bible §4), so you go down: the hermit ([shipmate.md](shipmate.md)), Fluent Rememberer, standing below zero with the people whose cities your opening is shaking ([spine.md](spine.md)).

## The mending

Once you've earned them, the Rememberers tell you the whole truth at Fluent (bible §4 table): the keystone has been cracking since the Tearing, every Pocket opened leans on it, and both are true. Then they come up to the Vault, out of the dark for the first time in their history, and mend it.

**The mending is a binding, and a binding needs a warden.** That's the Bonewardens' true piece coming due: the seal was a sacrifice, not a lock. The last warden can finally let go and die, but **one living kin of the wardens has to stay in its place**: one of your six apexes, bound into the keystone, resting in the Fold outside of time, holding the door. Not dead. Still there, and gone anyway (blocks.md, How dark).

You choose which. The Rememberers don't choose for you, and the Bonewardens, who were right all along, kneel.

The ending fires when the last zone is clean (`end` needs `clean`), not when the keystone is touched. The mending below is the epilogue: once the corruption is sealed, the Rememberers bind the keystone and the seeps stop flaring. Whether the mending still belongs after the ending, or should come before it as the cost of the well, is open (decision below).

## The three goals' payoffs

1. **Reach the Vault:** the door and the reveal, above. The game goes on after it: the island is still corrupted, and the archives are still shut.
2. **Push back the Corruption:** every cleared seed recedes its zone's goo in the world, before and after the ending. **Seeds before the door opens:** a seed can be lifted early and carried (a blackout keeps it), but the well is in the hall, behind the door, and takes nothing until the keystone has told her what it is for.
3. **Tame all 150:** each biome's full set opens its **wing of the Vault's archive**: the Builders' own records of that biome's creatures, their names for them, and one Builder relic. All 150 opens the **central archive**: everything the Builders knew about the Fold, which ends in their own admission that they never knew what it was either (bible §4, What stays unexplained). The last warden is the 150th form, and the only one counted by letting it go: releasing it at the mending is what enters it in the archive, and its entry is its bones. The apex you bound into the keystone stays counted.

The irony stays unresolved (bible §4): you did all of it with a Pocket, the tool that leans on the seal. The Rememberers say so once, at Fluent, and never again.

## As built

The Vault, the seed well and the keystone's hall exist ([../systems/corruption.md](../systems/corruption.md), Clearing and The Vault). The main line runs `corruption.entered`, `guardian`, `seed` and `vault.reached` (the legend) in any order, then `door.ready` when the six apexes are tamed. Returning to the Vault after that fires `door-opened` and unlocks its door. `keystone` is the reveal (`keystone-found` on touching the ledge in the hall); `heal.first` needs it and a seed, `clean` is the last zone healed, and `end` follows `clean`. `mend` (the Rememberers' `mend:<biome>`, firing `mended`) is the epilogue, after `end` in the headless journey. The well is a basin in the hall with its own speaker; the outside of the Vault has none. The pressure step the flare adds (`flared`) is the seeps flaring. The mended apex is not yet removed from the party, the last warden and the 150th form are not built, and the archives' wings are not built. The headless `journey` with `finale` plays the line: door, reveal, then every zone's Guardian and seed, poured at the well, then `end`.

## The decision for Topher

**Does one of your six apexes have to stay in the keystone?** It's the darkest beat in the game, and it's where the testimony has been pointing (the Bonewardens' piece). Alternatives, in falling order of weight:

- **One apex stays (proposed).** Majora's Mask dark: you choose who, and the one with the highest Respect is the hardest to give.
- **A Pocket stays.** The binding takes a Pocket's way into the Fold: yours, with your creatures released first. It pays off the irony directly, which the bible says the script shouldn't do.
- **The last warden is healed.** The Rememberers mend the keystone and the warden too. Nothing is lost, which costs the ending its weight.
