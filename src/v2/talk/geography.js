// What the ground says about a walked route (design/pocket/systems/town-names.md, Directions): climbs, water, biome borders, a landmark past the turn-off, corruption and night danger, each read from the samples of RoadRoutes.trace and the terrain queries, so a speaker only says what is true. Pure; three-free.
import { BIOME_TIER } from '../../pocket/danger.js'

export const GEO = {
  // A road climbs or falls when its net height change from the town to the turn-off reaches `road` m and at least `share` of its 50 m stretches move that way.
  road: 20,
  share: 0.6,
  stretch: 50,
  // The trail past the turn-off climbs up a hill from `hill` m at `grade` (rise per metre of trail), up a mountain from `mountain` m.
  hill: 12,
  mountain: 30,
  grade: 0.07,
  // A biome counts as entered once the road stays in it this many samples.
  hold: 5,
  // Corruption is near the route within this many metres of a sample, and a night road is one through a biome of at least this tier.
  corruptM: 80,
  nightTier: 3,
  // A landmark past the turn-off is worth naming at least this far on.
  tooFarMin: 40,
}

/** Runs of the same biome along `samples` as `[{ biome, from }]` (`from` the sample index), a run shorter than GEO.hold folded into the one before. */
function runsOf(samples, biome) {
  const raw = []
  samples.forEach((p, i) => {
    const b = biome(p.x, p.z)
    if (raw.length === 0 || raw.at(-1).biome !== b) raw.push({ biome: b, from: i })
  })
  const out = []
  raw.forEach((r, k) => {
    const len = (k + 1 < raw.length ? raw[k + 1].from : samples.length) - r.from
    if (out.length > 0 && (len < GEO.hold || out.at(-1).biome === r.biome)) return
    out.push(r)
  })
  return out
}

/**
 * The cues of `trace` (RoadRoutes.trace) over `terrain` (`height(x, z)`, `wet(x, z)`, `biome(x, z)` an id, `corrupt(x, z, r)`), each null when the ground does not support it:
 * `slope` 'up' or 'down' for the road to the turn-off, `climb` the trail's `{ rise, kind }` ('hill' or 'mountain', 'up' or 'down'), `water` the first `{ s, kind }` crossing ('river', 'lake' or 'wet'), `border` the last `{ s, from, to, after }` before the turn-off (`after` metres from it to the turn-off), `into` the biome at the turn-off, `tooFar` the nearest `{ kind: 'biome' | 'town' | 'bridge', m, ... }` landmark past the turn-off, `corrupt` the first sample's `s` near corruption, and `night` whether the route is dangerous after dark.
 */
export function readRoute(trace, terrain) {
  const { samples, joinS } = trace
  const h = samples.map((p) => terrain.height(p.x, p.z))
  const j = samples.findIndex((p) => p.s >= joinS)
  const rise = h[j] - h[0]
  let slope = null
  if (Math.abs(rise) >= GEO.road) {
    const every = Math.max(1, Math.round(GEO.stretch / (samples[1].s - samples[0].s)))
    let moving = 0, total = 0
    for (let i = every; i <= j; i += every) { total++; if (Math.sign(h[i] - h[i - every]) === Math.sign(rise)) moving++ }
    if (total > 0 && moving / total >= GEO.share) slope = rise > 0 ? 'up' : 'down'
  }
  const trailRise = h.at(-1) - h[j]
  const trailLen = samples.at(-1).s - joinS
  let climb = null
  if (trailLen > 0 && Math.abs(trailRise) / trailLen >= GEO.grade && Math.abs(trailRise) >= GEO.hill) climb = { rise: trailRise, kind: Math.abs(trailRise) >= GEO.mountain ? 'mountain' : 'hill' }
  let water = null
  for (const p of samples) {
    if (p.s === 0) continue
    if (p.bridge !== false) { water = { s: p.s, kind: p.bridge }; break }
    if (terrain.wet(p.x, p.z)) { water = { s: p.s, kind: 'wet' }; break }
  }
  const runs = runsOf(samples, terrain.biome)
  const crossed = runs.slice(1).map((r, k) => ({ s: samples[r.from].s, from: runs[k].biome, to: r.biome })).filter((b) => b.s <= joinS)
  const last = crossed.at(-1)
  const border = last === undefined ? null : { ...last, after: joinS - last.s }
  const into = terrain.biome(samples[j].x, samples[j].z)
  let tooFar = null
  const ahead = trace.ahead
  if (ahead.length > 0) {
    const aheadRuns = runsOf(ahead, terrain.biome)
    const at = aheadRuns.find((r) => r.biome !== into)
    if (at !== undefined) tooFar = { kind: 'biome', m: ahead[at.from].s - joinS, biome: at.biome }
  }
  if (trace.end !== null) {
    const m = trace.end.s - joinS
    if (tooFar === null || m < tooFar.m) tooFar = trace.end.town >= 0 ? { kind: 'town', m, town: trace.end.town } : { kind: 'bridge', m, water: trace.end.bridge }
  }
  if (tooFar !== null && tooFar.m < GEO.tooFarMin) tooFar = null
  const near = samples.find((p, i) => i % 3 === 0 && terrain.corrupt(p.x, p.z, GEO.corruptM))
  const night = near !== undefined || samples.some((p) => BIOME_TIER[terrain.biome(p.x, p.z)] >= GEO.nightTier)
  return { slope, climb, water, border, into, tooFar, corrupt: near === undefined ? null : near.s, night }
}
