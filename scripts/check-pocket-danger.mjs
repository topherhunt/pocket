// Holds src/pocket/danger.js to design/pocket/systems/danger.md and bible §2 Progression, on real places on the baked
// island (scripts/lib/island-places.mjs): hatchlings everywhere, danger rising with biome tier, away from the safe
// threads and underground, every tier on every biome's surface, borders ramped, and the deepest caverns under the
// hardest biome the hardest.
//
//   node scripts/check-pocket-danger.mjs     (after npm run bake:v3)

import { BIOME_TIER, LEVELS, dangerAt, levelAt, mixAt, TierField, wildBand, wildRoll } from '../src/pocket/danger.js'
import { TIERS } from '../src/pocket/evolution.js'
import { islandPlaces } from './lib/island-places.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}
const rng = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length
const RANK = 'HCSFA'

// --- the rules alone
const steps = Array.from({ length: 101 }, (_, i) => i / 100)
check(steps.every((d) => Math.abs(Object.values(mixAt(d)).reduce((s, w) => s + w, 0) - 1) < 1e-9), 'the tier mix sums to 1 at every danger')
check(steps.every((d) => mixAt(d).H >= 0.25), 'hatchlings are at least a quarter of encounters at every danger', `least ${Math.min(...steps.map((d) => mixAt(d).H)).toFixed(2)}`)
const rankAt = steps.map((d) => Object.entries(mixAt(d)).reduce((s, [t, w]) => s + RANK.indexOf(t) * w, 0))
check(rankAt.every((v, i) => i === 0 || v >= rankAt[i - 1]), 'the mix leans further toward higher tiers as danger rises', `mean tier rank ${rankAt[0].toFixed(2)} to ${rankAt[100].toFixed(2)}`)
const r0 = rng(11), rolls = steps.flatMap((d) => Array.from({ length: 200 }, () => ({ d, ...wildRoll(d, r0) })))
check(rolls.every(({ tier, level }) => level >= wildBand(tier)[0] && level <= wildBand(tier)[1]), 'every rolled level sits in its tier\'s wild band')
check(Object.keys(TIERS).every((t) => LEVELS.top[t] >= TIERS[t].levels[1] || t === 'A') && LEVELS.top.H > TIERS.H.levels[1], 'in the hardest places every tier passes its evolution band; hatchlings past 24', Object.entries(LEVELS.top).map(([t, v]) => `${t} ${v}`).join(', '))
const hAt = (lo, hi) => mean(rolls.filter((r) => r.tier === 'H' && r.d >= lo && r.d < hi).map((r) => r.level))
check(hAt(0, 0.2) < hAt(0.4, 0.6) && hAt(0.4, 0.6) < hAt(0.8, 1.01), 'hatchlings are higher-level where danger is higher', `${hAt(0, 0.2).toFixed(1)}, ${hAt(0.4, 0.6).toFixed(1)}, ${hAt(0.8, 1.01).toFixed(1)}`)
const deepH = rolls.filter((r) => r.tier === 'H' && r.d >= 0.8).map((r) => r.level)
check(deepH.filter((l) => l <= 20).length / deepH.length > 0.05, 'low-level hatchlings stay in the mix where danger is highest', `${deepH.filter((l) => l <= 20).length} of ${deepH.length} at level 20 or under past danger 0.8`)
const r1 = rng(5), again = rng(5)
check(steps.every((d) => JSON.stringify(wildRoll(d, r1)) === JSON.stringify(wildRoll(d, again))), 'a roll is a pure function of the danger and the draws')
const throws = (f) => { try { f(); return false } catch { return true } }
check(throws(() => dangerAt({ tier: 0, coastM: 1, roadM: 1, townM: 1 })) && throws(() => dangerAt({ tier: 1, coastM: 1, roadM: undefined, townM: 1 })) && throws(() => dangerAt({ tier: 4, cave: true })) && throws(() => new TierField({}, ['forest', 'moon'])), 'dangerAt and TierField throw on an unknown biome, a tier out of range or a missing distance')

// --- on the island
const { places, spawn, caverns, tiers } = await islandPlaces()
const surface = places.filter((p) => !p.cave), caves = places.filter((p) => p.cave)
const disagree = caves.filter((p) => caverns.at(p.x, p.z).tier - 1 !== BIOME_TIER[p.biome])
check(disagree.length === 0, 'the biome tiers agree with the cavern query\'s', `${disagree.length} of ${caves.length} cave places`)
check(Object.keys(BIOME_TIER).every((b) => surface.some((p) => p.biome === b)), 'the island\'s scatter reaches every biome', `${surface.length} surface, ${caves.length} cave places`)

const r2 = rng(23)
const levels = (ps, tier) => ps.flatMap((p) => Array.from({ length: 4 }, () => wildRoll(p.danger, r2)).filter((r) => !tier || r.tier === tier).map((r) => r.level))
const groups = [...Object.keys(BIOME_TIER).map((b) => [b, surface.filter((p) => p.biome === b)]), ['caves', caves]]
const noH = groups.filter(([, ps]) => levels(ps, 'H').length === 0)
check(noH.length === 0, 'hatchlings turn up in every biome and underground', noH.map(([b]) => b).join() || groups.map(([b, ps]) => `${b} ${levels(ps, 'H').length}`).join(', '))

const byTier = [1, 2, 3, 4].map((t) => mean(levels(surface.filter((p) => BIOME_TIER[p.biome] === t))))
check(byTier.every((v, i) => i === 0 || v > byTier[i - 1]), 'mean wild level rises with biome tier', byTier.map((v) => v.toFixed(1)).join(' < '))
const pure = (b) => surface.filter((p) => p.biome === b && Math.abs(p.tier - BIOME_TIER[b]) < 1e-6)
const allTiers = Object.keys(BIOME_TIER).map((b) => [b, Math.max(...pure(b).map((p) => p.danger))])
check(allTiers.every(([, d]) => Object.values(mixAt(d)).every((w) => w > 0)), 'every tier, apexes too, turns up on every biome\'s surface, away from its borders', allTiers.map(([b, d]) => `${b} apex ${(mixAt(d).A * 100).toFixed(1)}%`).join(', '))
const byRoad = surface.filter((p) => p.biome === 'forest' && Math.min(p.coastM, p.roadM, p.townM) < 100).map((p) => mixAt(p.danger).A)
check(mean(byRoad) <= 0.0025, 'apexes are rarer than 1 in 400 encounters within 100 m of the forest\'s roads, coast and villages; borders ramp', `${(mean(byRoad) * 100).toFixed(3)}% over ${byRoad.length} places, most ${(Math.max(...byRoad) * 100).toFixed(2)}%`)
const jumps = surface.slice(0, 1500).map((p) => Math.abs(tiers.at(p.x + 10, p.z) - p.tier))
check(Math.max(...jumps) <= 0.1, 'the biome tier ramps across borders instead of stepping', `largest change over 10 m ${Math.max(...jumps).toFixed(2)} of a tier`)
const near = surface.filter((p) => Math.min(p.coastM, p.roadM, p.townM) < 50), far = surface.filter((p) => Math.min(p.coastM, p.roadM, p.townM) > 250)
const nearFar = Object.keys(BIOME_TIER).map((b) => [b, mean(levels(near.filter((p) => p.biome === b))), mean(levels(far.filter((p) => p.biome === b)))])
check(nearFar.every(([, n, f]) => f > n), 'in every biome, mean wild level rises away from the coast, roads and villages', nearFar.map(([b, n, f]) => `${b} ${n.toFixed(1)}->${f.toFixed(1)}`).join(', '))

const under = caves.map((p) => p.danger - dangerAt({ tier: p.tier, coastM: p.coastM, roadM: 0, townM: 0 }))
check(under.every((d) => d >= 1 / 5 - 1e-9), 'underground is at least a tier harder than the road above it', `least ${Math.min(...under).toFixed(2)}`)
const hardest = places.reduce((a, b) => (b.danger > a.danger ? b : a))
const caveTop = Math.max(...caves.map((p) => BIOME_TIER[p.biome]))
check(hardest.cave && BIOME_TIER[hardest.biome] === caveTop && hardest.deep > 0.9, 'the hardest place is a deep cavern under the hardest biome with caves', `${hardest.cave ? 'cave' : 'surface'} ${hardest.biome}, deep ${hardest.deep}, danger ${hardest.danger.toFixed(2)}`)

const atSpawn = dangerAt({ tier: 1, coastM: 0, roadM: 0, townM: 0 })
const forestTop = dangerAt({ tier: 1.1, coastM: 1e4, roadM: 1e4, townM: 1e4 }) // the forest's remotest ground, a tenth of a tier of border blend
const spawnNear = surface.filter((p) => Math.hypot(p.x - spawn.x, p.z - spawn.z) < 100) // harder biomes may come close behind it (Topher)
check(atSpawn === 0 && spawnNear.length > 0 && spawnNear.every((p) => p.biome === 'forest' && p.danger <= forestTop), 'at the opening cove it is forest and as safe as the island gets', `${spawnNear.length} places within 100 m, worst ${Math.max(...spawnNear.map((p) => p.danger)).toFixed(2)}`)
check(levelAt('H', 0) === TIERS.H.wild[0], 'the safest hatchlings start at level 1')

console.log(failures ? `\n${failures} failing` : '\nall ok')
process.exit(failures ? 1 : 0)
