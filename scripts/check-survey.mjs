// The survey of v19's land and the villages' trial sites (design/pocket/27-placing-content.md "The survey"): the joined walk graph, what it says of dead ends, the figures against the ground they came from, and that the bake on disk is this rule on this ground. About 30 s.
//
//   node scripts/check-survey.mjs
import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { distances } from '../src/v19/grid.js'
import { BIOMES, HALF } from '../src/v19/world.js'
import { CELL, ENDS, SIDE, VIEWS, encodeSurvey, squareAt, tell } from '../src/content/survey.js'
import { groundPacks, sectorAt } from './lib/content-placement.mjs'
import { endsOf, surveyLand, walkFrom } from './lib/land-survey.mjs'
import { NEAR_SEA, PER, ROOM, siteVillages } from './lib/village-sites.mjs'

let failures = 0
const check = (ok, label, detail = '') => { if (!ok) failures++; console.log(`${ok ? '  ok  ' : '  FAIL '} ${label}${detail ? `   ${detail}` : ''}`) }

// A ring of four rooms; off room 2 a small pocket (4, then its tip 5), off room 3 a mouth (6) to a broad ring (7, 8, 9) and a drop from 5 to 0.
const links = [[0, 1], [1, 2], [2, 3], [3, 0], [2, 4], [4, 5], [3, 6], [6, 7], [7, 8], [8, 9], [9, 7]], toy = { rooms: Array.from({ length: 10 }, (_, i) => ({ area: i > 6 ? 4000 : 400 })), next: Array.from({ length: 10 }, () => []), falls: Array.from({ length: 10 }, () => []), start: 0 }
for (const [a, b] of links) { toy.next[a].push([b, 10]); toy.next[b].push([a, 10]) }
toy.falls[5].push([0, 1])
const T = endsOf(toy).ends
check(T[5] === ENDS.tip && T[4] === ENDS.pocket && T[3] === ENDS.choke && T[6] === ENDS.choke && [0, 1, 8, 9].every((a) => T[a] === ENDS.through), 'a small graph: its tip, pocket and chokepoints are told apart', T.join(' '))
check(walkFrom(toy, 5)[0] === 1 && walkFrom(toy, 5, { level: true })[0] === 40 && walkFrom(toy, 0)[5] === 40, 'a drop is walked down and never up')

const packs = groundPacks(), survey = surveyLand(packs), { graph, planes: P, walk } = survey, floors = [...P.room.keys()].filter((c) => P.room[c] !== 0xffff)
const home = graph.rooms.reduce((s, r) => s + (r.home ? r.area : 0), 0), lost = graph.rooms.reduce((s, r, i) => s + (r.home && walk[i] === Infinity ? r.area : 0), 0)
check(lost < home / 1000, 'every room of the plan can be walked to from the start', `${(home / 1e6).toFixed(2)} km2, ${lost.toFixed(0)} m2 left out`)
const slack = graph.next.reduce((n, list, a) => n + list.filter(([b, m]) => Math.abs(walk[a] - walk[b]) > m + 1e-6).length, 0)
check(slack === 0, 'no two joined rooms differ by more than the walk between them')
const at = (c) => [(c % SIDE) * CELL - HALF + 2, Math.floor(c / SIDE) * CELL - HALF + 2]
// Its own measure of the room round a spot: to the nearest wall or ledge too tall to step up.
const ledges = packs.map(({ ground: { plan: { w, h, top, floor } } }) => { const on = new Uint8Array(w * h); for (let k = w; k < w * (h - 1); k++) if (floor(k)) for (const o of [k - 1, k + 1, k - w, k + w]) if (floor(o) && Math.abs(top[o] - top[k]) > 0.95) on[k] = 1; return distances(on, w, h).d })
let wrong = 0, seen = 0
for (let k = 0; k < floors.length; k += 97) {
  const c = floors[k], [x, z] = at(c), s = sectorAt(x, z), g = packs[s]?.ground, p = g?.at(x, z)
  if (!p) continue
  const { w, res } = g.plan, free = Math.min(p.edge, Math.sqrt(ledges[s][Math.round((z - g.z0) / res) * w + Math.round((x - g.x0) / res)]) * res)
  seen++
  if ((P.district[c] !== 255 && Math.floor(P.district[c] / 6) !== s) || P.width[c] < Math.min(255, 2 * free) - 3) wrong++
}
check(seen > 2000 && wrong === 0, 'squares agree with the ground under them on their sector and their width', `${seen} looked at, ${wrong} wrong`)
const districts = new Set(floors.map((c) => P.district[c]).filter((d) => d !== 255))
check(districts.size === 60, 'every sector has a district of every biome', `${districts.size}`)
check(floors.every((c) => Object.values(VIEWS).every(({ colour }) => colour(P, c).every((v) => v >= 0 && v <= 255))) && floors.slice(0, 500).every((c) => !/undefined|NaN/.test(tell(P, c, BIOMES))), 'every floor has a colour in every view, and words')

const villages = siteVillages(survey), by = Object.groupBy(villages, (v) => v.biome)
check(BIOMES.every((b) => by[b.name]?.length === PER && new Set(by[b.name].map((v) => v.sector)).size === PER), `${PER} human villages in each biome, in different districts`)
check(villages.every((v) => v.ground >= ROOM && v.sea <= NEAR_SEA && v.walk < 0xffff && P.district[squareAt(v.x, v.z)] % 6 === BIOMES.findIndex((b) => b.name === v.biome)), 'each on its own biome, with room for its houses, near the sea and on foot from the start', `least ground ${Math.min(...villages.map((v) => v.ground))} m2, furthest from the sea ${Math.max(...villages.map((v) => v.sea))} m`)
const gaps = villages.map((v) => v.next[1])
check(Math.min(...gaps) > 600 && Math.max(...gaps) < 1.5 * Math.min(...gaps), 'they are evenly spread', `the nearest neighbour of each is ${Math.min(...gaps)} to ${Math.max(...gaps)} m off`)

const disk = (n) => readFileSync(new URL(`../public/world-v19/${n}`, import.meta.url)), baked = JSON.parse(disk('villages.json'))
check(Buffer.compare(inflateRawSync(disk('survey.bin')), Buffer.from(encodeSurvey(P))) === 0 && packs.every((p) => baked.stamps[p.name] === p.stamp) && JSON.stringify(baked.villages) === JSON.stringify(villages), 'the bake on disk is this rule on this ground: node scripts/bake-survey.mjs')
console.log(failures ? `\n${failures} failed` : '\nall passed')
process.exit(failures ? 1 : 0)
