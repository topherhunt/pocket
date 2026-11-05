# Netplay

Two halves: everyone seeing the same world (Twin clients, last), and fights with more than one player: one player joining another's fight against wild creatures, two players fighting each other, and what everyone else sees. Builds on [combat.md](combat.md); brief: [../workstreams/combat-taming.md](../workstreams/combat-taming.md). The rules live in `src/pocket/netplay.js`, held to this doc by `scripts/check-pocket-netplay.mjs`; the shared world by `scripts/check-netplay-twins.mjs`. The wire rides the existing relay (`src/net.js`, `server/src/main.js`) and the creature-sync model (`_notes/creature-sync.md`).

Status: joining decided with Topher, 2026-10-20, and its co-op balance 2026-11-03 (the 50% draw-in, joinable trainer fights), the 50% draw-in is implemented in `src/pocket/netplay.js` and wired in the v5 client for wild and guardian fights (`check-game-fights`); joinable trainer fights are not built; the challenge is a proposal.

## Seeing a fight

A fight happens in place in the world (combat.md), so anyone near it sees it: the creatures facing off, each move landing, a creature spent and fleeing, a tamer kneeling with the Pocket. Only the fighters get a move menu; everyone else simply watches.

## Joining a fight

- **The invitation.** When you come within **15 m** of a fight (any player or creature in it) and you aren't in one yourself, your controller pulses once and your wrist shows an invitation to join. It stays while you're in range. Decline it, or walk off, and that fight won't pulse you again until you've been more than 30 m away.
- **Tap yes and you're in the lineup** from the next round. You send out your creatures, up to the cap below, and choose each round like everyone else.
- **Joining a wild fight needs no one's consent.** Joining a side of a challenge (below) needs that side's player to accept: their wrist pulses with your request.
- **Up to three players a side.**

### Who fights whom

- **Ganging up may draw the wild in** (Topher, 2026-11-03). Alone, only a creature's own family joins it (combat.md, packs). Each time a player joins, the fight's seeded roll gives a **50%** chance that the nearest other wild creature within **30 m** joins too, whatever its family (never more than three wild a side). So about half the time a joiner simply helps, and half the time the fight gets more chaotic. If the roll hits but nothing wild is near, they got lucky.
- **Guardians are no exception.** A room gate or biome-door guardian is joined like any wild creature, with the same gamble. No level sync or scaling, ever (00-requirements.md).
- **Joining a trainer's fight** (Topher, 2026-11-03): allowed, with no consent needed, as for wild. When a player joins, the trainer always sends out a second creature from their party, if they have one, so the fight goes faster but two near-level foes at once can still bruise both players. Trainers never tame or are tamed from; the rest is [trainers.md](trainers.md).
- **The players' side matches the wild count in all**, not each: their creatures out together are no more than the wild ones, except that every player has at least one out. Two players against two wild send one each; the lucky pair against one still sends one each.
- **A joiner's own detection range draws its packs in** too, by combat.md's rule.
- **Every other wild creature must be gone before one can be tamed**, joined strangers included, as packmates must be alone.
- **Wild creatures choose among every player's creatures**, by the same scorer, and a player whose creatures are all spent blacks out and leaves the fight (combat.md, Blackout). Each player's 50 HP cap per hit holds.

### Respect and taming

- **A wild creature's Respect is per player.** It respects each tamer by how that tamer fought it: your stance, your Holds and your gifts move its Respect for you, not for your partner. Your partner fighting ruthless costs you nothing.
- **Any player can Tame**, once the creature's packmates are gone. If two try for the same creature in one round, the one it respects more goes first; a tie breaks on the fight's seeded roll. A success ends the other's attempt. A failure hits that tamer and the creature runs, as alone.
- **Everyone who fought gets full experience.** Nothing is split, so no one gains by stealing the last blow.

### Leaving

- **Fleeing is per player.** Your creatures go back in your Pocket and you run; the others fight on, and no foe, wild or trainer, chases you: it turns on the players who remain (Topher, 2026-11-03). The last player to flee is alone by then, so a wild foe rolls to chase them as in combat.md, Fleeing. Fleeing a trainer costs reputation the same whether or not a partner stays.
- **The fight ends** when every wild creature is spent, tamed or fled, or every player has fled or blacked out.

## Two players fighting (proposal)

- **The challenge.** Face another player within 10 m and choose Challenge on your wrist; their wrist pulses with it. They accept or decline; no one is ever made to fight.
- **The rules are combat.md's**, with one count: the challenger picks one to three creatures a side, and each side sends out that many.
- **Players aren't targets.** Creatures fight creatures; when a side has none left to send, it has lost.
- **Fleeing forfeits.** There's no chase.
- **No stakes.** Your creatures' Respect moves as in any fight you win or lose ([respect.md](respect.md)); experience is half a wild fight's, so two friends can't farm each other. Nothing changes hands: looting is the travelers' question (combat.md, Open questions).
- **No taming**, and wild creatures don't join a challenge.

## Over the wire

**A fight is an ordered log of events, and every client replays it.** The relay (`server/src/fights.js`) never plays a fight: it orders the clients' `fight` messages (start, join, picks, kneel, lock, leave, end) into one log per room and sends each client the events it hasn't seen, so a client that connects late replays the whole log and holds the same fight. Each client applies the events to a `SharedFight` (`src/pocket/shared-fight.js`, over `combat.js`). A round is a pure function of the fight's seed and every pick (combat.md, The round), and the wild scorer reads only the fight's state and seeded roll, so no client ever sends a wild creature's pick or any state, only picks. That makes the scorer a determinism contract: it may read only the fight's state and seeded roll, never frame time or Map order. `scripts/check-fight-net.mjs` drives several clients through the real relay and asserts identical fight logs. In two real browser pages, `tmp/fight-net-drive.mjs` (by hand, about four minutes, screenshots to `tmp/fightnetshot/`) has A fight outside B's streamed area, B fly in, see the pinned foe and the invitation, join, and play three rounds to equal logs.

- **A fight is a claim.** Starting one claims its wild creatures at the relay; a second start on a claimed creature is refused with the fight that holds it, and that client joins it instead. A player in a fight cannot start another. Claims end with the fight. The overworld's wild creatures and trainers are shared; the opening beast and the quest foe stay one player's own.
- **The seed** is hashed from the encounter and the day by the starter and travels in the start event, as do the foes' places and the starter's six.
- **The rules** travel in the start event too: `reserve` (a trainer's creatures not yet out), `allies` (a trainer in trouble, on the players' side), `sharp`, `pinned`, `corrupt`, `potions`. Trainers and keepers go through the relay like any wild fight. After each resolved round a sharp fight sends the next creature when the players' side outnumbers it and spends a potion on the worst hurt, the same on every client; no stranger comes. So a friend who joins a trainer fight meets the second creature at the end of the next round. Cornered (`pinned`) binds everyone in the fight, the joiner having chosen it. Spoils and honour settle per client.
- **A spent player** (every creature fainted) is not invited, and her own start skips the relay: she goes home at once.
- **One message per player per round**, holding that player's stance and picks. A round resolves when every present player's pick is in. A pick the rules refuse becomes a Hold on every client alike.
- **The round clock.** Alone, a round waits for you for as long as you like. With two or more players, it locks **20 s** after its first pick arrives, and a player who hasn't chosen Holds with every creature they have out; a player kneeling to Tame is given 45 s. The fight's authority (its host, or once the host is gone the lowest remaining client number) sends the `lock`.
- **Watching and late arrivals.** Events reach every client in the room whatever its distance, so a client that walks into streaming range mid-fight, or connects mid-fight, already holds the fight as it stands. What it draws is `SharedFight.scene()`: the foes still in it where the fight began, the ones already lost (removed from its world, never drawn alive), and the players' creatures with their current HP.
- **Leaving.** A player who flees, or runs out of the area, sends `leave`; a player who sends no message for 10 s is dropped. Either way that player's side has fled (their creatures are out, the others fight on); the last one out ends the fight and frees its creatures.

Not yet: the challenge (Two players fighting) has no wire, the 50% draw-in replaces the old top-up only in this doc, and a controller pulse for the invitation is not wired (the wrist shows it).

## Restock

Each client keeps its own wild and trainer stock ([danger.md](danger.md), Restock). The rolls and ranks are shared, so what one sees of a room nests inside what the other sees, but a creature one player beat still stands for the other: stock does not cross the wire.

## Twin clients

The promise: two players in one room see the same wild creatures (species, level, place, state), the same townsfolk, villagers, hobs and strider herds. Anything one client shows that the other doesn't, or shows differently, is a bug. Three harnesses hold it.

- **Headless: `scripts/check-netplay-twins.mjs`** (in `check-pocket`; needs `npm run bake:v3`). Runs the wild roster (`WildWorld`) as several clients that differ in player position, frame rate (60, 30 and 17 fps), join time (ten minutes late, or across dusk or dawn) and whether they woke anything, and compares every creature both would draw: id, species, level, mode, clip and place to 5 cm. Also a static audit: each shared source may read `Math.random`, `Date.now` or `performance.now` only as many times as its row in the script's `LOCAL` table says, each row with the reason that roll is one client's own; a new use fails until it is argued there. The per-layer gates (`check-wildlife`, `check-snowmen`, `check-villagers`, `check-hobs`) already hold their closed-form twins to the bit on different frame rates and mid-chapter joins.
- **Browser: `scripts/check-netplay-browser.mjs`** (by hand, about five minutes, memory hungry). Starts a private relay and Vite, launches two headless Chromes through `tmp/headless-chrome.mjs` on ports 9311 and 9312, boots page A, lets the room clock run twenty seconds, boots B (a late join), stands both players a few metres apart beside a creature of each subsystem, and diffs what each page's live `window.v2*` state holds within 24 m of both. A position may differ by 1 m plus the creature's speed times the gap between the two samples' room seconds; only differences present in every sample count. To cover a new subsystem, add a dump to `DUMPS` in `scripts/lib/netplay-dumps.mjs` (an expression returning rows of `{ key, kind, x, z, state }`, or null where it isn't booted) and a scenario to the list in the driver.
- **Wander and late arrival: `scripts/check-netplay-wander.mjs`** (by hand, about five minutes). Private relay and Vite (ports 3531, 5531) and Chromes on 9531 and 9532; screenshots go to `tmp/wandershot`. Scenarios: far apart (neither draws the other); together at 60 m and 6 m (each peer avatar stands under the head the other sent); parted by 700 m (neither draws the other, the foe is absent from the far world); A begins a fight and steps aside, then B walks up from far away, and once the foe streams in both clients hold it engaged, pinned and in an alert or attack clip, at the same spot (0.3 m), with equal log hashes, HP and scenes, B draws A's creatures and avatar where A does, and B is offered the invitation; B joins and three rounds keep the logs equal, both flee, and no foe stays pinned and no page throws. `check-fight-net` holds the staging half headless: every client stages the players' creatures on the same spots, none sharing one.

What is local on purpose, and so what the harnesses do not compare: a strider's panic, shy, balk and shake rolls (the client that rolls owns the creature and announces it by anchor; a rival owner yields to the older `since`), a townsperson's greeting (aimed at the local head), and a wild creature's engagement (`off`, `mode`, `rejoin`, `freeze`, `remove`). Engagement leaves a record another client can adopt: `WildWorld.interrupts()` lists `{ id, x, z, heading, mode, ox, oz, dur, releasedAt }` for every creature this client has pulled off the room's schedule, and `applyInterrupt(rec)` makes a peer ease it back along the schedule the same way, so a late arrival sees it where the first player left it and both then agree to 5 cm (the twins gate). The relay does not carry these records yet.

Found and fixed: a shared fight's staging stood each player's creatures toward that player, so a client that moved drew them elsewhere than its peers did, and a foe the fight took without the local world striking it stayed on its wander schedule (unpinned, overwritten pose). `FightController` now lines the players' creatures up from where the fight began and freezes any unstruck foe before pinning it.

Found and fixed: `WildWorld` fixed whether a creature beds down when the creature was made, so a client that stayed through dusk kept a night creature up (or a day creature abed) that a client arriving later drew the other way, and one woken by a player's approach stayed up for good. Only a nest guard beds down now, outside its hours, for every client (`rests`), and a calmed guard goes back to it.

A fight hushes the world around it on every client that knows of it: engaged creatures (the player's own fight, or a peer's foes frozen and pinned by a watched fight) draw a circle of 15 m plus the creature's size inside which nothing notices anyone and anything standing walks out. The hush needs no message beyond the fight events the relay already sends.


Open:

- **A wild creature's alarm is local; its catch-up is shared.** A noticed player turns the group on that client only, and the peer sees it wander until the fight claims it. Its `interrupts()` records ride creature-net as `wc:<id>` anchors (`src/v2/wild-net.js`): one on each change of mode or release, and while it is still held at most one a second after half a metre of drift. A peer that has the creature spawned adopts each with `applyInterrupt`, so both draw the same 10 to 30 s ease back onto the schedule.
- Hobs are documented as only roughly agreed; the harnesses have not found them near enough to a player in the overworld to test them.
