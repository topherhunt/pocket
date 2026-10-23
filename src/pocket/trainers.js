// Travelling trainers (design/pocket/systems/trainers.md): a deterministic roster of named people who walk the roads between towns with a small party levelled to the danger they roam. Pure: the roster, each trainer's place on its road at a world time, its dialogue, its tips and what a win pays are functions of (world seed, route, in-game day).

import { hash32 } from '../sim/score.js'
import { clamp, lerp, mulberry32 } from '../sim/mathx.js'
import { levelAt, LEVELS, mixAt } from './danger.js'
import { HABITATS, TIER_ORDER, UNSEEN } from './habitat.js'
import { FORMS } from './stats.js'
import { ITEMS } from './items/catalog.js'
import { RECIPES } from './items/recipes.js'
import { rollLoot } from './items/loot.js'

export const TEMPERS = ['challenger', 'chatter', 'tipster', 'trader']

export const TRAINERS = {
  // Trainers per road between two towns, inclusive, and the most in the world.
  perRoad: [0, 2],
  max: 36,
  // Walking speed in m/s and the seconds a trainer stands at each end of its road.
  speed: [0.9, 1.3],
  pause: [25, 70],
  // A trainer notices her within `noticeM`; the offer panel opens at `talkM`.
  noticeM: 9,
  talkM: 3.2,
  // The first temperament's weights; a second, different one joins with probability `mixed`.
  weights: { challenger: 0.4, chatter: 0.25, tipster: 0.2, trader: 0.15 },
  mixed: 0.35,
  // Her standing with a trainer runs 0-100 and starts at `standing.start`; a noble win lifts it, a ruthless one drops it. A trader's prices follow it (shops/economy.js trust).
  standing: { start: 50, noble: 15, ruthless: -25 },
  // A walked-away challenge is not offered again for this many seconds.
  coolS: 180,
  // Party size by road danger: 1 below the first cut, 2 below the second, else 3.
  sizeAt: [0.3, 0.6],
  // Metres round her within which a tip names a nest, and the sample count along the road for its danger.
  tipM: 450,
  samples: 8,
}

const FIRST = ['Sigrun', 'Ottar', 'Hallveig', 'Bjorn', 'Ragna', 'Eirik', 'Thora', 'Leif', 'Ingrid', 'Ulf', 'Astrid', 'Gunnar', 'Freya', 'Haldor', 'Solveig', 'Torvald', 'Yrsa', 'Kolbein', 'Dagny', 'Arnbjorn', 'Gudrun', 'Steinar', 'Brynja', 'Vigdis']

const BODY_OF = {
  challenger: ['battlemage', 'shieldmaiden', 'hunter', 'guard', 'jarlsthane'],
  chatter: ['shepherd', 'skald', 'farmer', 'woodcutter', 'fisherman'],
  tipster: ['trapper', 'herbalist', 'healer', 'hunter', 'skald'],
  trader: ['miner', 'thief', 'fisherman', 'alchemist', 'blacksmith'],
}

// Grounds a walking party's species can be found on: not the water's, not underground.
const LAND = ['open', 'edge', 'wood', 'bank', 'steep', 'high', 'far']
const SPECIES = []
for (const [family, H] of Object.entries(HABITATS)) {
  if (!H.ground.some((g) => LAND.includes(g))) continue
  for (const [form, tier] of Object.entries(H.forms)) if (!UNSEEN.includes(form)) SPECIES.push({ family, form, tier, biomes: H.biomes })
}

/** The tier at the median of what `danger` rolls: the road's own. */
export function tierAt(danger) {
  const mix = mixAt(danger)
  let sum = 0
  for (const t of TIER_ORDER) if ((sum += mix[t]) >= 0.5) return t
  throw new Error(`tierAt: the mix at ${danger} sums to ${sum}`)
}

/** The party of a trainer on a road of `biome` at `danger`: [{ form, family, tier, level }], 1-3 species of that biome at the road's tier, the nearest tier the biome has otherwise. */
export function partyOf(rand, { biome, danger }) {
  const pool = SPECIES.filter((s) => s.biomes.includes(biome))
  if (pool.length === 0) throw new Error(`partyOf: no walking species live in ${biome}`)
  const want = TIER_ORDER.indexOf(tierAt(danger))
  const steps = [...TIER_ORDER.slice(0, want + 1).reverse(), ...TIER_ORDER.slice(want + 1)]
  const tier = steps.find((t) => pool.some((s) => s.tier === t))
  const here = pool.filter((s) => s.tier === tier)
  const n = danger < TRAINERS.sizeAt[0] ? 1 : danger < TRAINERS.sizeAt[1] ? 2 : 3
  const out = []
  for (let i = 0; i < n; i++) {
    const s = here[Math.floor(rand() * here.length)]
    const at = clamp(danger + LEVELS.spread * (rand() + rand() - 1), 0, 1)
    out.push({ form: s.form, family: s.family, tier, level: Math.max(1, Math.round(levelAt(tier, at))) })
  }
  return out
}

function temperOf(rand) {
  const pick = (skip) => {
    const w = TEMPERS.filter((t) => t !== skip).map((t) => [t, TRAINERS.weights[t]])
    let u = rand() * w.reduce((s, [, x]) => s + x, 0)
    for (const [t, x] of w) if ((u -= x) < 0) return t
    return w[w.length - 1][0]
  }
  const first = pick(null)
  return rand() < TRAINERS.mixed ? [first, pick(first)] : [first]
}

/**
 * The world's trainers. `routes[ti]` are journeys.js routes `{ to, pts: [[x, z]], s, length }`, `towns[ti]` have `{ name, biome }`, `regionAt(x, z)` gives `{ biome, danger }`.
 * Each road between two towns (once, from the lower index unless only the higher one has it) holds TRAINERS.perRoad trainers fixed by `seed`.
 * Returns [{ id, name, body, tempers, speed, pauseS, phase, road: { a, b, pts, s, length }, home, biome, danger, party, topTier }].
 */
export function rosterOf(seed, { routes, towns, regionAt }) {
  const out = []
  routes.forEach((list, a) => {
    for (const r of list) {
      if (r.to < a && routes[r.to].some((q) => q.to === a)) continue
      if (r.length < 120) continue
      const rand = mulberry32(hash32(seed, a, r.to, 0x7a1e))
      const n = TRAINERS.perRoad[0] + Math.floor(rand() * (TRAINERS.perRoad[1] - TRAINERS.perRoad[0] + 1))
      const road = { a, b: r.to, pts: r.pts, s: r.s, length: r.length }
      const sample = Array.from({ length: TRAINERS.samples }, (_, k) => pointAt(road, (r.length * (k + 0.5)) / TRAINERS.samples, {}))
      const regions = sample.map((p) => regionAt(p.x, p.z))
      const danger = regions.reduce((s, g) => s + g.danger, 0) / regions.length
      const mid = regions[regions.length >> 1]
      for (let i = 0; i < n; i++) {
        const tr = mulberry32(hash32(seed, a, r.to, i, 0x7a1f))
        const tempers = temperOf(tr)
        const bodies = BODY_OF[tempers[0]]
        const party = partyOf(tr, { biome: mid.biome, danger })
        out.push({
          id: `tr:${a}-${r.to}:${i}`,
          name: `${FIRST[Math.floor(tr() * FIRST.length)]} of ${towns[a].name}`,
          body: bodies[Math.floor(tr() * bodies.length)],
          tempers,
          speed: lerp(TRAINERS.speed[0], TRAINERS.speed[1], tr()),
          pauseS: lerp(TRAINERS.pause[0], TRAINERS.pause[1], tr()),
          phase: tr(),
          road, biome: mid.biome, danger, party,
          topTier: party.reduce((t, p) => (TIER_ORDER.indexOf(p.tier) > TIER_ORDER.indexOf(t) ? p.tier : t), 'H'),
        })
      }
    }
  })
  if (out.length > TRAINERS.max) {
    out.sort((p, q) => hash32(seed, strHash(p.id)) - hash32(seed, strHash(q.id)))
    out.length = TRAINERS.max
    out.sort((p, q) => (p.id < q.id ? -1 : 1))
  }
  return out
}

function strHash(s) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** The point `d` metres along `road` from its first end, into `out` { x, z, dx, dz } (unit direction of that leg). */
export function pointAt(road, d, out) {
  const { pts, s } = road
  const t = clamp(d, 0, road.length)
  let lo = 0, hi = s.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (s[mid] <= t) lo = mid
    else hi = mid
  }
  const len = s[hi] - s[lo]
  const f = len > 0 ? (t - s[lo]) / len : 0
  out.x = lerp(pts[lo][0], pts[hi][0], f)
  out.z = lerp(pts[lo][1], pts[hi][1], f)
  out.dx = len > 0 ? (pts[hi][0] - pts[lo][0]) / len : 0
  out.dz = len > 0 ? (pts[hi][1] - pts[lo][1]) / len : 0
  return out
}

/**
 * Where trainer `t` is at world time `seconds`, into `out` { x, z, moving, heading }: it walks its road end to end and back, standing `pauseS` at each end.
 * `heading` is the yaw (forward is sin, cos) of the way it faces.
 */
export function walkAt(t, seconds, out) {
  const L = t.road.length, run = L / t.speed, T = 2 * (run + t.pauseS)
  const tau = ((((seconds + t.phase * T) % T) + T) % T)
  let d, back
  if (tau < run) { d = tau * t.speed; back = false; out.moving = true }
  else if (tau < run + t.pauseS) { d = L; back = false; out.moving = false }
  else if (tau < 2 * run + t.pauseS) { d = L - (tau - run - t.pauseS) * t.speed; back = true; out.moving = true }
  else { d = 0; back = true; out.moving = false }
  pointAt(t.road, d, out)
  const sign = back ? -1 : 1
  out.heading = Math.atan2(out.dx * sign, out.dz * sign)
  return out
}

/** Whether `t` takes `temper`. */
export const has = (t, temper) => t.tempers.includes(temper)

/** The fight encounter `fightCtl.begin` takes for trainer `t` at (x, z): its whole party as the pack, no taming, `rewardMul` by the road's danger like a wild win's. */
export function encounterOf(t, x, z) {
  const lead = t.party[0]
  return {
    id: `lp:${t.id}`, trainer: t.id, family: lead.family, form: lead.form, tier: lead.tier, level: lead.level, danger: t.danger, roadM: 0,
    rewardMul: 1 + 1.5 * t.danger, reaction: 'stalk', x, z,
    pack: t.party.map((p, i) => ({ id: `lp:${t.id}:${i}`, form: p.form, tier: p.tier, level: p.level })),
  }
}

/** What a win over `t` pays besides the fight's own coins: [{ item, n }], the traveller purse of its top tier, fixed by (seed, trainer, day). */
export const spoilsOf = (seed, t, day) => rollLoot(`traveler-${t.topTier}`, seed, [strHash(t.id)], day)

/** Her standing with a trainer after a win fought in `stance` from `standing`. */
export function afterWin(standing, stance) {
  if (stance !== 'noble' && stance !== 'ruthless') throw new Error(`afterWin: stance ${stance}`)
  return clamp(standing + TRAINERS.standing[stance], 0, 100)
}

const kmOf = (m) => `${(m / 1000).toFixed(1)} km`
// North is -z, east +x (sim/horizon.js).
const DIR = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest']
const compass = (dx, dz) => DIR[((Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) % 8) + 8) % 8]
const nameOf = (id) => {
  const it = ITEMS[id]
  if (!it) throw new Error(`trainers: no item ${id}`)
  return it.name
}
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`)

/**
 * What a chatter says: a line per fact about its own road and party, picked by (seed, trainer, day, n).
 * `ctx.towns` gives names.
 */
export function chatOf(seed, t, day, n, ctx) {
  const A = ctx.towns[t.road.a].name, B = ctx.towns[t.road.b].name
  const lead = t.party[0], F = FORMS[lead.form]
  const lines = [
    `I walk the road between ${A} and ${B}, ${kmOf(t.road.length)} each way, and back again.`,
    `This is my ${lead.form}, level ${lead.level}. A ${F.temperament} sort, as its kind go.`,
    `I keep ${t.party.length === 1 ? 'one companion' : `${t.party.length} companions`} and all of them walk the ${t.biome} road with me.`,
    `The ${t.biome} is worth the walk. Mind how far you step off the road.`,
    `${list([...new Set(t.party.map((p) => p.form))])} -- that is all I travel with. It is enough.`,
  ]
  return lines[hash32(seed, strHash(t.id), day, n, 0xc4a7) % lines.length]
}

/**
 * A tip grounded in what is true of the world: the road's danger, a real nest near it (`ctx.nestsNear(x, z, r, day)` gives [{ form, x, z }]), or a recipe's smell and traits.
 * Returns { kind, text }, fixed by (seed, trainer, day, n).
 */
export function tipOf(seed, t, day, n, ctx) {
  const kinds = ['danger', 'recipe']
  const mid = pointAt(t.road, t.road.length / 2, {})
  const nests = ctx.nestsNear(mid.x, mid.z, TRAINERS.tipM, day)
  if (nests.length > 0) kinds.push('nest', 'nest')
  const kind = kinds[hash32(seed, strHash(t.id), day, n, 0x71b5) % kinds.length]
  const rand = mulberry32(hash32(seed, strHash(t.id), day, n, 0x71b6))
  if (kind === 'nest') {
    const g = nests[Math.floor(rand() * nests.length)]
    const dx = g.x - mid.x, dz = g.z - mid.z
    const B = ctx.towns[t.road.b].name
    return { kind, text: `A ${g.form} nest lies about ${Math.round(Math.hypot(dx, dz) / 10) * 10} m ${compass(dx, dz)} of the middle of the ${ctx.towns[t.road.a].name} to ${B} road.` }
  }
  if (kind === 'danger') {
    const tier = tierAt(t.danger), [lo, hi] = [Math.max(1, Math.round(levelAt(tier, Math.max(0, t.danger - LEVELS.spread)))), Math.round(levelAt(tier, Math.min(1, t.danger + LEVELS.spread)))]
    return { kind, text: `Along the ${ctx.towns[t.road.a].name} to ${ctx.towns[t.road.b].name} road the ${t.biome} beasts run about level ${lo} to ${hi}. Off the road they run higher.` }
  }
  const learnable = RECIPES.filter((r) => r.learn !== 'start')
  const r = learnable[Math.floor(rand() * learnable.length)]
  const needs = Object.entries(r.needs).map(([trait, k]) => `${k} of ${trait}`)
  return { kind, text: `A brew that gives off ${r.hint} makes ${nameOf(r.product)}. Mix ${list(needs)}${r.with ? `, with ${nameOf(r.with)}` : ''}.` }
}

/** The counter a trader keeps, as shops/host.js `update` takes it: the trading-post stock, seeded by (trainer, day), at (x, z) with her at (feet). */
export function counterOf(seed, t, day, x, z, feet) {
  const dx = feet.x - x, dz = feet.z - z, len = Math.hypot(dx, dz)
  return {
    key: `trainer:${t.id}`, role: 'trader', seed: hash32(seed, strHash(t.id), 0x7ade), biome: t.biome, day,
    counter: { x, z, hx: 0.3 }, toward: len < 1e-6 ? { x: 1, z: 0 } : { x: dx / len, z: dz / len },
  }
}
