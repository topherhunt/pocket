// Where the human villages stand, a trial (design/pocket/00-requirements.md): PER in each biome, in different districts, as evenly spread over the island as they go. Reads the survey alone.
import { BIOMES, HALF } from '../../src/v19/world.js'
import { CELL, SIDE } from '../../src/content/survey.js'
import { walkFrom } from './land-survey.mjs'

export const PER = 2, NEAR_SEA = 1000 // m
export const REACH = 56 // a village's houses stand within this (m) of its middle
export const ROOM = 3000 // the least ground (m2) there with 3 m of level floor all round it: 8 to 20 buildings, their yards and lanes
const LEVEL = 12, RISE = 8 // quarters of a metre of level ground round a house's middle; metres its ground may stand over or under the village's
const PATCH = 80 // of the spots within this (m) of each other only the one with the most ground is offered
const GRID = 4 // squares from one candidate to the next

/** Every good spot for a village: `{ x, y, z, biome, district, ground, c }`, by biome. */
export function candidates({ graph, planes, heights }) {
  // There and back on foot: ways alone, no drop or slide.
  const back = walkFrom(graph, graph.start, { level: true }), out = BIOMES.map(() => []), R = REACH / CELL
  for (let j = 0; j < SIDE; j += GRID) for (let i = 0; i < SIDE; i += GRID) {
    const c = j * SIDE + i, d = planes.district[c]
    if (d === 255 || back[planes.room[c]] === Infinity || planes.sea[c] * 8 > NEAR_SEA || planes.level[c] < LEVEL) continue
    let ground = 0
    for (let q = -R; q <= R; q++) for (let p = -R; p <= R; p++) {
      const o = c + q * SIDE + p
      if (p * p + q * q <= R * R && i + p >= 0 && i + p < SIDE && planes.district[o] === d && planes.level[o] >= LEVEL && Math.abs(heights[o] - heights[c]) <= RISE && back[planes.room[o]] < Infinity) ground += CELL * CELL
    }
    if (ground >= ROOM) out[d % 6].push({ x: i * CELL - HALF + CELL / 2, y: heights[c], z: j * CELL - HALF + CELL / 2, biome: d % 6, district: d, ground, c })
  }
  return out.map((l) => l.filter((s) => l.every((o) => o === s || o.district !== s.district || o.ground < s.ground || (o.ground === s.ground && o.c > s.c) || Math.hypot(o.x - s.x, o.z - s.z) > PATCH)))
}

/** `[{ id, biome, sector, x, y, z, ground, sea, walk, next: [id, metres], onFoot: [id, metres] }]`: next is the nearest other village as the crow flies, onFoot by the paths. */
export function siteVillages(survey, tries = 60) {
  const lists = candidates(survey), short = lists.flatMap((l, b) => (new Set(l.map((s) => s.district)).size < PER ? [BIOMES[b].name] : []))
  if (short.length) throw new Error(`villages: no two districts with room for one in the ${short.join(', ')}`)
  let seed = 1
  const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296 }
  // They push each other apart, the nearest pairs far the hardest; each in turn takes its best spot until none would move.
  const push = (a, b) => (1e6 / ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 + 1)) ** 4
  let best = null, least = Infinity
  for (let t = 0; t < tries; t++) {
    const at = lists.flatMap((l) => Array.from({ length: PER }, () => l[Math.floor(rand() * l.length)]))
    const cost = (s, k) => { let e = 0; for (let o = 0; o < at.length; o++) if (o !== k) e += at[o].district === s.district ? Infinity : push(s, at[o]); return e }
    for (let moved = true; moved;) {
      moved = false
      for (let k = 0; k < at.length; k++) {
        let low = cost(at[k], k), to = null
        for (const s of lists[Math.floor(k / PER)]) { const e = cost(s, k); if (e < low * (1 - 1e-9)) { low = e; to = s } }
        if (to) { at[k] = to; moved = true }
      }
    }
    const all = at.reduce((e, s, k) => e + cost(s, k), 0)
    if (all < least) { least = all; best = at.slice() }
  }
  const named = best.map((s, k) => ({ id: `human-${BIOMES[s.biome].name}-${(k % PER) + 1}`, ...s })), { graph, planes } = survey
  return named.map((s) => {
    const far = walkFrom(graph, planes.room[s.c]), others = named.filter((o) => o !== s), near = (f) => others.map((o) => [o.id, Math.round(f(o))]).sort((a, b) => a[1] - b[1])[0]
    return { id: s.id, biome: BIOMES[s.biome].name, sector: Math.floor(s.district / 6), x: s.x, y: +s.y.toFixed(1), z: s.z, ground: s.ground, sea: planes.sea[s.c] * 8, walk: planes.walk[s.c], next: near((o) => Math.hypot(o.x - s.x, o.z - s.z)), onFoot: near((o) => far[planes.room[o.c]]) }
  })
}
