# Netplay fights

Fights with more than one player: one player joining another's fight against wild creatures, two players fighting each other, and what everyone else sees. Builds on [combat.md](combat.md); brief: [../workstreams/combat-taming.md](../workstreams/combat-taming.md). The rules live in `src/pocket/netplay.js`, held to this doc by `scripts/check-pocket-netplay.mjs`. The wire rides the existing relay (`src/net.js`, `server/src/main.js`) and the creature-sync model (`_notes/creature-sync.md`).

Status: joining decided with Topher, 2026-10-20; the rest are proposals.

## Seeing a fight

A fight happens in place in the world (combat.md), so anyone near it sees it: the creatures facing off, each move landing, a creature spent and fleeing, a tamer kneeling with the Pocket. Only the fighters get a move menu; everyone else simply watches.

## Joining a fight

- **The invitation.** When you come within **15 m** of a fight (any player or creature in it) and you aren't in one yourself, your controller pulses once and your wrist shows an invitation to join. It stays while you're in range. Decline it, or walk off, and that fight won't pulse you again until you've been more than 30 m away.
- **Tap yes and you're in the lineup** from the next round. You send out your creatures, up to the cap below, and choose each round like everyone else.
- **Joining a wild fight needs no one's consent.** Joining a side of a challenge (below) needs that side's player to accept: their wrist pulses with your request.
- **Up to three players a side.**

### Who fights whom

- **Ganging up draws the wild in.** Alone, only a creature's own family joins it (combat.md, packs). Once a second player joins, any wild creature within **30 m** of the fight joins too, whatever its family, nearest first, until the wild side has at least one creature per player (and never more than three). Two players on a lone wolf with a boar nearby fight two against two. If nothing wild is near, they got lucky.
- **The players' side matches the wild count in all**, not each: their creatures out together are no more than the wild ones, except that every player has at least one out. Two players against two wild send one each; the lucky pair against one still sends one each.
- **A joiner's own detection range draws its packs in** too, by combat.md's rule.
- **Every other wild creature must be gone before one can be tamed**, joined strangers included, as packmates must be alone.
- **Wild creatures choose among every player's creatures**, by the same scorer, and turn on any player whose creatures are all spent. Each player's 50 HP cap per hit holds.

### Respect and taming

- **A wild creature's Respect is per player.** It respects each tamer by how that tamer fought it: your stance, your Holds and your gifts move its Respect for you, not for your partner. Your partner fighting ruthless costs you nothing.
- **Any player can Tame**, once the creature's packmates are gone. If two try for the same creature in one round, the one it respects more goes first; a tie breaks on the fight's seeded roll. A success ends the other's attempt. A failure hits that tamer and the creature runs, as alone.
- **Everyone who fought gets full experience.** Nothing is split, so no one gains by stealing the last blow.

### Leaving

- **Fleeing is per player.** Your creatures go back in your Pocket and you run; the others fight on, and a wild creature still in the fight doesn't chase you.
- **The fight ends** when every wild creature is spent, tamed or fled, or every player has fled or blacked out.

## Two players fighting (proposal)

- **The challenge.** Face another player within 10 m and choose Challenge on your wrist; their wrist pulses with it. They accept or decline; no one is ever made to fight.
- **The rules are combat.md's**, with one count: the challenger picks one to three creatures a side, and each side sends out that many.
- **Players aren't targets.** Creatures fight creatures; when a side has none left to send, it has lost.
- **Fleeing forfeits.** There's no chase.
- **No stakes.** Your creatures' Respect moves as in any fight you win or lose ([respect.md](respect.md)); experience is half a wild fight's, so two friends can't farm each other. Nothing changes hands: looting is the travelers' question (combat.md, Open questions).
- **No taming**, and wild creatures don't join a challenge.

## Over the wire

**Every client resolves every round itself.** A round is a pure function of the fight's seed and every pick (combat.md, The round), and the wild scorer is a pure function of the fight's state and the same seed, so no client ever sends a wild creature's pick. That makes the scorer a determinism contract: it may read only the fight's state and seeded roll, never frame time or Map order.

- **The fight's host** is the player who started it. The host's client is the authority for the wild creatures, which are live (creature-sync §6-7): it publishes their anchors in mode `fight`, and a final `rejoin` for each one that flees or is let go. A fight's seed is hashed from its key, the host's client id and the room second it started.
- **One message per player per round**, holding that player's stance and every pick for their creatures. A round resolves when every player's picks are in.
- **The round clock.** Alone, a round waits for you for as long as you like. With two or more players, it locks **20 s** after its first pick arrives, and a player who hasn't chosen Holds with every creature they have out.
- **A late joiner or watcher** needs the fight's state: the host publishes it at every round's end (each creature's HP, Stamina, who is out, each wild creature's Respect per player), and it replaces the last. A join applies from the round after it arrives.
- **A dropped player** (no message for 10 s) has fled. If it's the host, the lowest remaining client id becomes the authority, as for two lurers (creature-sync §7).

The relay doesn't carry fight messages yet: it needs `fight` (start, join and the round-end state, replace-only per fight) and `picks` (one per player per round), validated and expired like anchors. `server/src/main.js` is shared, so adding them is Topher's call.
