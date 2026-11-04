// The fight a quest resolution asks for ("Drive off what hunted him"): one wild creature of the quest place's biome, an even match for her best creature (design/pocket/systems/v5-client.md §C Quests and talk). Three-free.

import { TIERS } from '../../pocket/evolution.js'
import { FORMS } from '../../pocket/stats.js'
import { WILD as WILD_WORLD } from '../../pocket/wild-world.js'
import { hash32 } from '../../sim/score.js'

const FIGHTER_PREFIX = 'quest:'
export const isQuestFighter = (id) => id.startsWith(FIGHTER_PREFIX)

/**
 * The encounter FightHost.begin takes for quest fight `spec` ({ id: 'quest:<quest id>', biome }) at (x, z) against a best creature of `level`. The foe is the highest tier of the biome whose wild band has begun at that level, picked by the seed and the quest. Untameable (`trainer` greys the Tame button).
 */
export function questEncounter(spec, { seed, level, x, z }) {
  const key = [...spec.id].map((ch) => ch.charCodeAt(0))
  const h = hash32(seed, ...key)
  const open = Object.values(FORMS).filter((f) => f.biome === spec.biome && f.tier !== 'A' && TIERS[f.tier].wild[0] <= level)
  if (open.length === 0) throw new Error(`questEncounter: no ${spec.biome} form is wild at level ${level}`)
  const top = Math.max(...open.map((f) => TIERS[f.tier].wild[0]))
  const pool = open.filter((f) => TIERS[f.tier].wild[0] === top).sort((a, b) => (a.form < b.form ? -1 : 1))
  const F = pool[h % pool.length]
  const danger = Math.min(1, level / 60)
  return {
    id: String(h), quest: spec.id, family: F.family, form: F.form, tier: F.tier, level, danger, roadM: 0, rewardMul: 1 + WILD_WORLD.hunger * danger, reaction: 'stalk',
    x, z, corrupt: null, trainer: { quest: spec.id },
    pack: [{ id: spec.id, form: F.form, tier: F.tier, level }],
  }
}
