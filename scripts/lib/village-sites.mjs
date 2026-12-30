// Where the human villages stand (design/pocket/00-requirements.md): two in each biome, in different districts, locked. Tells what the survey says of each spot.
import { BIOMES } from '../../src/v19/world.js'
import { CELL, SIDE, squareAt } from '../../src/content/survey.js'
import { walkFrom } from './land-survey.mjs'

const SITES = [
  ['human-forest-1', -778, -426],
  ['human-forest-2', 918, -762],
  ['human-canyon-1', 838, 294],
  ['human-canyon-2', 1430, -202],
  ['human-jungle-1', -1178, 1206],
  ['human-jungle-2', 1334, 982],
  ['human-desert-1', -458, 1254],
  ['human-desert-2', -890, 310],
  ['human-swamp-1', -218, -874],
  ['human-swamp-2', 246, 662],
  ['human-snow-1', 486, -282],
  ['human-snow-2', -106, -106],
]
export const PER = 2, NEAR_SEA = 1000 // m
export const REACH = 56 // a village's houses stand within this (m) of its middle
export const ROOM = 3000 // the least ground (m2) there with 3 m of level floor all round it
const LEVEL = 12, RISE = 8 // quarters of a metre of level ground round a house's middle; metres its ground may stand over or under the village's

/** `[{ id, biome, sector, x, y, z, ground, sea, walk, next: [id, metres], onFoot: [id, metres] }]`: next is the nearest other village as the crow flies, onFoot by the paths. */
export function siteVillages({ graph, planes, heights }) {
  // There and back on foot: ways alone, no drop or slide.
  const back = walkFrom(graph, graph.start, { level: true }), R = REACH / CELL
  const named = SITES.map(([id, x, z]) => {
    const c = squareAt(x, z), d = planes.district[c], i = c % SIDE
    if (d === 255 || back[planes.room[c]] === Infinity) throw new Error(`villages: ${id} at ${x}, ${z} is off the ground one can walk to and from`)
    let ground = 0
    for (let q = -R; q <= R; q++) for (let p = -R; p <= R; p++) {
      const o = c + q * SIDE + p
      if (p * p + q * q <= R * R && i + p >= 0 && i + p < SIDE && planes.district[o] === d && planes.level[o] >= LEVEL && Math.abs(heights[o] - heights[c]) <= RISE && back[planes.room[o]] < Infinity) ground += CELL * CELL
    }
    return { id, x, z, y: heights[c], c, district: d, ground }
  })
  return named.map((s) => {
    const far = walkFrom(graph, planes.room[s.c]), others = named.filter((o) => o !== s), near = (f) => others.map((o) => [o.id, Math.round(f(o))]).sort((a, b) => a[1] - b[1])[0]
    return { id: s.id, biome: BIOMES[s.district % 6].name, sector: Math.floor(s.district / 6), x: s.x, y: +s.y.toFixed(1), z: s.z, ground: s.ground, sea: planes.sea[s.c] * 8, walk: planes.walk[s.c], next: near((o) => Math.hypot(o.x - s.x, o.z - s.z)), onFoot: near((o) => far[planes.room[o.c]]) }
  })
}
