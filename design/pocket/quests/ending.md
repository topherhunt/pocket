# The ending

**(proposal)** The keystone, the Rememberers, and the payoffs of bible §7's three goals. The decision Topher needs to make is at the bottom.

## The door, and what's behind it

The six apexes stand at the door ([apex.md](apex.md)), and their presence opens it: the act that sealed it, done in reverse. Inside is the Builders' Vault, and at its heart the **keystone**, cracked through. Opening the door has let the strain through. The seeps on every biome flare and the corruption spreads again, visibly, everywhere at once. Your apexes can't hold the door shut; nothing can, until the keystone is mended.

Coiled around the keystone, holding the crack together with its body, is **the caverns' apex: the Vault's last warden** (bible §6). It has been there since the Tearing. It doesn't fight you. It's dying, and it has been for a very long time.

Only the Rememberers can mend the keystone (bible §4), so you go down: the hermit ([shipmate.md](shipmate.md)), Fluent Rememberer, standing below zero with the people whose cities your opening is shaking ([spine.md](spine.md)).

## The mending

Once you've earned them, the Rememberers tell you the whole truth at Fluent (bible §4 table): the keystone has been cracking since the Tearing, every Pocket opened leans on it, and both are true. Then they come up to the Vault, out of the dark for the first time in their history, and mend it.

**The mending is a binding, and a binding needs a warden.** That's the Bonewardens' true piece coming due: the seal was a sacrifice, not a lock. The last warden can finally let go and die, but **one living kin of the wardens has to stay in its place**: one of your six apexes, bound into the keystone, resting in the Fold outside of time, holding the door. Not dead. Still there, and gone anyway (blocks.md, How dark).

You choose which. The Rememberers don't choose for you, and the Bonewardens, who were right all along, kneel.

After the mending, the seeps stop flaring, and each seed you carry to the Vault from then on is set into the keystone's housing: a leak returned to where it can be held.

## The three goals' payoffs

1. **Reach the Vault:** the mending, above. The game goes on after it: the island is still half corrupted, and the archives are still shut.
2. **Push back the Corruption:** every cleared seed recedes its zone's goo in the world, before and after the ending. **Seeds before the door opens:** proposal, the door has a seed-well, a Builder basin in its threshold that takes seeds even while it's shut, so goal 2 runs in parallel from the start.
3. **Tame all 150:** each biome's full set opens its **wing of the Vault's archive**: the Builders' own records of that biome's creatures, their names for them, and one Builder relic. All 150 opens the **central archive**: everything the Builders knew about the Fold, which ends in their own admission that they never knew what it was either (bible §4, What stays unexplained). The last warden is the 150th form, and the only one counted by letting it go: releasing it at the mending is what enters it in the archive, and its entry is its bones. The apex you bound into the keystone stays counted.

The irony stays unresolved (bible §4): you did all of it with a Pocket, the tool that leans on the seal. The Rememberers say so once, at Fluent, and never again.

## As built

The Vault, the seed well and the keystone's hall exist ([../systems/corruption.md](../systems/corruption.md), Clearing and The Vault). The main line runs `corruption.entered`, `guardian`, `seed`, `vault.reached`, `heal.first` and `clean` (every zone healed), then `door.ready` when the six apexes are tamed. Returning to the Vault after that fires `door-opened` and unlocks its door, and the pressure step the flare adds (`flared`) is the seeps flaring. The hall's ledge is the keystone (`keystone-found` on touching it); the Rememberers' `mend:<biome>` fires `mended`. `end` completes. The Vault's outside speaker (the well) is a voice with no body. The mended apex is not yet removed from the party, the last warden and the 150th form are not built, and the archives' wings are not built. The headless `journey` with `finale` plays the whole line to `end`.

## The decision for Topher

**Does one of your six apexes have to stay in the keystone?** It's the darkest beat in the game, and it's where the testimony has been pointing (the Bonewardens' piece). Alternatives, in falling order of weight:

- **One apex stays (proposed).** Majora's Mask dark: you choose who, and the one with the highest Respect is the hardest to give.
- **A Pocket stays.** The binding takes a Pocket's way into the Fold: yours, with your creatures released first. It pays off the irony directly, which the bible says the script shouldn't do.
- **The last warden is healed.** The Rememberers mend the keystone and the warden too. Nothing is lost, which costs the ending its weight.
