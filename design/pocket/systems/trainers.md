# Travelling trainers

Humans who walk the roads between towns with a small party of tamed creatures. Bible: "outside towns, travelers fight travelers" (README, Decided). Code: `src/pocket/trainers.js` (pure), `src/v2/trainers.js` (runtime, three-free), gate `scripts/check-trainers.mjs`.

## Roster

`rosterOf(seed, { routes, towns, regionAt })` is a pure function of the world seed and the road plan, so every client builds the same roster. Roads under 120 m are skipped and a road shared by two towns is used once. Each road holds 0-2 trainers (cap 36 in the world), named "<First> of <town>".

- **Party:** 1 creature below road danger 0.3, 2 below 0.6, else 3. Species are land creatures of the road's biome at the road's median tier (`tierAt`), levelled by `danger.js levelAt`. Party size and level follow the danger band, so a trainer on a hard road is a hard fight.
- **Temperament:** one of challenger, chatter, tipster, trader, weighted 0.4 / 0.25 / 0.2 / 0.15; with probability 0.35 a second, different one joins. Challengers are the only ones who fight.
- **Body:** a townsfolk human body picked by temperament (a trader is a miner, thief, fisherman, alchemist or blacksmith, and so on).

## Walking

`walkAt(t, seconds, out)` ping-pongs along the trainer's road at 0.9-1.3 m/s, pausing 25-70 s at each end. Position depends only on the world clock, so it is the same for everyone. Talking or fighting holds the trainer where she met it, locally; on release it eases back onto its schedule at 3 m/s.

## Meeting

Within 3.2 m an offer panel opens on the fight panel (`TrainerScreen`, a `{view, press}` page through `FightController.openScreen`). Buttons follow temperament: Fight (challenger, unbeaten), Chat, Ask for a tip, Trade, Leave. A panel left or refused is not offered again for 180 s. A cave, house, the Fold or a fight in progress closes it.

- **Chat** says a line about the trainer's own road and party. **Tips** are grounded: the road's danger, a craftable recipe, or a real nest within 450 m (`spawn.js groupsNear`, compass-named with north as -z). With no nest near, no nest tip is invented. Both are fixed by (seed, trainer, day, n).
- **Trade** opens the shop host with a trading-post counter keyed `trainer:<id>`; walking 7 m away ends it. Prices follow her standing with that trainer (`trust`).

## Fighting

Fight starts a normal fight with `encounterOf`: the whole party is the pack, ids `lp:tr:...` so the wild world never releases or removes them, and `trainer` is set on the encounter. A trainer's creatures cannot be tamed (the Tame button is disabled, "not theirs"). The controller stages the pack like a wild foe (`WildCreatures.pinPseudo` holds each member where `stage()` puts it, facing her) and plays attack, hit and faint clips on it (`playPseudo`); a fainted member holds its faint clip until the fight ends, then the party rejoins its trainer. Fleeing or losing sets the 180 s cooldown. Fleeing a trainer also severely damages your reputation (Topher, 2026-11-03; `00-requirements.md` Reputation); not built, and trust.md has no act for it yet.

A win:

- is remembered per save (`beaten`, with the day), so the panel stops offering the fight;
- pays the fight's coins at `rewardMul = 1 + 1.5 * danger`, plus spoils from the `traveler-<top tier>` purse rolled by (seed, trainer, day), received through the shop host;
- moves her standing with that trainer (start 50, 0-100): a noble win +15, a ruthless win -25. A trader's prices follow it.

## Save

`Trainers.save()` is `{ beaten: { id: day }, standing: { id: n } }`, stored as the `trainers` doc beside `shops` and `pocket`. A saved id missing from the roster throws. Netplay: the roster and walks are deterministic; beaten and standing are per save and not shared.

## Rendering

People are townsfolk "guests" (`Townsfolk.guests`, drawn through the pooled puppet entities, so within the existing cap). Their creatures are wild-creature `extras` pseudo-actors drawn in the one wild-creatures batch. Only trainers within 170 m are handed to the renderers.

## Open

- Creature swaps between trainers and her (a trade of creatures, not items).
- Draw-call cost with several trainers in view is the perf agent's to measure.
