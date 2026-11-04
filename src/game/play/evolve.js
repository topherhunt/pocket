// When a walking creature evolves in the v5 game: the rule is evolution.js's, the world conditions are design/pocket/systems/evolution.md's "Conditions in the v5 game". Derived from state every peer holds, so it is no event of its own.

import { evolveLevel, evolvesNow } from '../../pocket/evolution.js'
import { BONDED } from '../../pocket/respect.js'
import { FORMS } from '../../pocket/stats.js'
import { timeOf } from '../../pocket/wild-world.js'

/** The hours of a day that count as dawn. */
const DAWN = [5, 7]
/** The room biome that stands in for a form's home where no room has that biome. */
const HOME = { caverns: 'canyon', waters: 'swamp' }

const holds = (game, c, F, slept) => {
  switch (F.by) {
    case 'bonded': return c.respect >= BONDED
    case 'time': { const { hour } = timeOf(game.clock); return hour >= DAWN[0] && hour < DAWN[1] }
    case 'place': return game.roomBiome() === (HOME[F.biome] ?? F.biome)
    case 'item': case 'ritual': return slept
    default: throw new Error(`evolve: ${c.form} evolves by ${F.by}`)
  }
}

/** Evolves each walking creature whose level and condition are met; `slept` while she wakes in an inn bed. Each change is a notice on `game.notices`. Apexes come by quest. */
export function evolveWalkers(game, slept = false) {
  const { party } = game
  for (const id of party.pocket.walking) {
    const c = party.get(id), F = FORMS[c.form]
    if (F.into === null || FORMS[F.into].tier === 'A') continue
    if (evolvesNow({ level: c.level, into: FORMS[F.into].tier, out: true, fighting: game.fight.on, condition: holds(game, c, F, slept) })) {
      party.evolve(id)
      game.notices.push(`${F.form} has become ${c.form}!`)
    }
  }
}

/** The condition kinds her walkers wait on: those at their evolve level whose world condition does not hold now. 'bed' stands for an item or a ritual (an inn bed), the rest are `by`. */
export function waitingKinds(game) {
  const out = new Set()
  for (const id of game.party.pocket.walking) {
    const c = game.party.get(id), F = FORMS[c.form]
    if (F.into === null || FORMS[F.into].tier === 'A' || c.level < evolveLevel(FORMS[F.into].tier)) continue
    if (!holds(game, c, F, false)) out.add(F.by === 'item' || F.by === 'ritual' ? 'bed' : F.by)
  }
  return [...out]
}
