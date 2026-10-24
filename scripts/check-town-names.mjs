// Node-side gate for procedural town names, the exit signposts and the townsfolk's directions (src/v2/layers/names.js, routes.js, src/v2/talk/directions.js, migrate-town-names.js; design/pocket/systems/town-names.md).
//
//   node scripts/check-town-names.mjs     (after npm run bake:v3)

import { SEED } from '../src/v2/config.js'
import { planWorld } from '../src/v2/layers/world-plan.js'
import { STYLE, denied, nameTowns, pronounceable, townName } from '../src/v2/layers/names.js'
import { RoadRoutes, ROUTES } from '../src/v2/layers/routes.js'
import { compass, TalkWorld } from '../src/v2/talk/world.js'
import { PocketHost } from '../src/v2/talk/pocket-host.js'
import { retiredTownName } from '../src/v2/talk/migrate-town-names.js'
import { epochOf } from '../src/v2/talk/quests.js'
import { loadIslandField } from './lib/island-field.mjs'

let failures = 0
const check = (ok, label, detail = '') => {
  if (!ok) failures++
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${label}${detail ? `   ${detail}` : ''}`)
}

// --- the grammars, over many seeds ---
const BIOMES = Object.keys(STYLE)
const sample = (seed) => BIOMES.flatMap((biome) => Array.from({ length: 24 }, (_, i) => ({ id: `${biome}${i}`, biome })).map((t) => ({ ...t, seed })))
const named = new Map()
for (const seed of [1, 7, 4242]) {
  for (const biome of BIOMES) {
    const towns = Array.from({ length: 24 }, (_, i) => ({ id: `${biome}${i}`, biome }))
    nameTowns(towns, { seed })
    named.set(`${seed}:${biome}`, towns.map((t) => t.name))
  }
}
check([...named.values()].every((names) => new Set(names.map((n) => n.toLowerCase())).size === names.length), 'names are unique within every sample island of 24 towns per biome')
for (const biome of BIOMES) {
  const names = [...named.entries()].filter(([k]) => k.endsWith(`:${biome}`)).flatMap(([, v]) => v)
  const { letters, parts } = STYLE[biome]
  const bad = names.filter((n) => !letters.test(n) || !parts.some((p) => n.toLowerCase().includes(p.toLowerCase())))
  check(bad.length === 0, `every ${biome} name is in the ${biome} alphabet and built from its morphemes`, bad.slice(0, 4).join(', ') || `${names.length} names, e.g. ${names.slice(0, 3).join(', ')}`)
}
const all = [...named.values()].flat()
check(all.every(pronounceable), 'every name is pronounceable (no triple letters, runs of at most three consonants or vowels)', all.filter((n) => !pronounceable(n)).slice(0, 4).join(', '))
check(all.every((n) => !denied(n)), 'no name holds a deny-listed word')
check(denied('Penis Wells') && denied('Nigg Ford') && denied('Bit chCunt') && !denied('Brackwater'), 'the deny-list catches real offensive words, with or without spaces, and passes plain names')
check(BIOMES.every((b) => townName(9, 3, b, 0) === townName(9, 3, b, 0) && townName(9, 3, b, 0) !== townName(9, 4, b, 0) || townName(9, 3, b, 1) !== townName(9, 4, b, 1)), 'a name is a pure function of seed, index, biome and attempt')
check(new Set(BIOMES.map((b) => STYLE[b].letters.source)).size >= 3, 'the biomes differ in style')
const snow = [...named.entries()].filter(([k]) => k.endsWith(':snow')).flatMap(([, v]) => v)
const desert = [...named.entries()].filter(([k]) => k.endsWith(':desert')).flatMap(([, v]) => v)
const canyon = [...named.entries()].filter(([k]) => k.endsWith(':canyon')).flatMap(([, v]) => v)
check(snow.some((n) => /[øåæ]/i.test(n)) && !desert.some((n) => /[øåæ]/i.test(n)), 'Nordic letters appear in snow names and nowhere in the desert\'s')
check(canyon.filter((n) => n.includes(' ')).length > canyon.length * 0.8, 'canyon towns are mostly two-word mining-camp names', `${canyon.filter((n) => n.includes(' ')).length} of ${canyon.length}`)

// --- the island ---
const { heightmap: hm, layers, field, coast, biome } = await loadIslandField(SEED)
const surface = (x, z) => field.heightAt(x, z)
const plan = planWorld({ heightmap: hm, ground: (x, z) => hm.sample(x, z), field, surface, layers, seed: SEED, coast: (x, z) => coast.at(x, z), biome })
const { townPlan: { towns }, roadPlan, trailPlan, labyrinthPlan, hermitages } = plan
const names = towns.map((t) => t.name)
check(new Set(names.map((n) => n.toLowerCase())).size === names.length, 'the island\'s towns all have different names', names.join(', '))
for (const b of BIOMES) {
  const mine = towns.filter((t) => t.biome === b)
  const bad = mine.filter((t) => !STYLE[b].letters.test(t.name) || !STYLE[b].parts.some((p) => t.name.toLowerCase().includes(p.toLowerCase())))
  check(bad.length === 0, `the island's ${b} towns are named in the ${b} style`, mine.map((t) => t.name).join(', ') || 'no towns')
}
const again = towns.map((t) => ({ id: t.id, biome: t.biome }))
nameTowns(again, { seed: SEED })
check(again.every((t, i) => t.name === towns[i].name), 'naming the island twice gives the same names')

// --- exit signposts ---
const routes = RoadRoutes.fromPlan({ townPlan: plan.townPlan, roadPlan, trailPlan, labyrinthPlan, hermitages })
const exits = routes.exits()
const streets = towns.reduce((n, t) => n + t.roads.length, 0)
check(exits.length === streets && towns.every((t, i) => t.roads.every((_, k) => exits.some((s) => s.node === `exit:${t.id}:${k}`))), 'every street out of every town ends in an exit signpost', `${exits.length} posts, ${streets} streets`)

const ways = roadPlan.ways
const nodes = roadPlan.nodes
const portOf = (t, k) => nodes.find((n) => n.town === towns.indexOf(t) && n.port.stub === k)
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
// The bearings of the roads leaving `port`, each read 15 m along from the way's point nearest `end` (the street's end).
function roadBearings(port, end) {
  return port.ways.map((id) => ways[id]).filter((w) => w.pts).map((w) => {
    const pts = w.a === port.id ? w.pts : [...w.pts].reverse()
    const d = (p) => Math.hypot(p[0] - end[0], p[2] - end[2])
    let at = 0
    pts.forEach((p, i) => { if (d(p) < d(pts[at])) at = i })
    let run = 0
    let i = at
    while (i < pts.length - 1 && run < 15) { run += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][2] - pts[i][2]); i++ }
    if (i === at) {
      let j = at
      run = 0
      while (j > 0 && run < 15) { run += Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][2] - pts[j - 1][2]); j-- }
      return { gap: d(pts[at]), angle: Math.atan2(pts[at][2] - pts[j][2], pts[at][0] - pts[j][0]) }
    }
    return { gap: d(pts[at]), angle: Math.atan2(pts[i][2] - pts[at][2], pts[i][0] - pts[at][0]) }
  })
}
let worst = 0
let farthest = 0
for (const s of exits) {
  const t = towns[s.town]
  const k = Number(s.node.split(':')[2])
  const end = t.roads[k].at(-1)
  const found = roadBearings(portOf(t, k), end)
  farthest = Math.max(farthest, Math.min(...found.map((f) => f.gap)))
  for (const b of s.boards) { const off = Math.min(...found.map((f) => Math.abs(wrap(b.angle - f.angle)) * (180 / Math.PI))); if (off > 8) console.log('  info ', s.node, b.label, off.toFixed(0)); worst = Math.max(worst, off) }
}
check(worst < 8, 'every exit signpost arm points within 8 degrees of a road leaving its port', `worst ${worst.toFixed(1)} degrees`)
check(farthest < 12, 'every exit signpost stands at its street\'s end, on a road', `${farthest.toFixed(1)} m`)
check(exits.every((s) => { const t = towns[s.town]; const e = t.roads[Number(s.node.split(':')[2])].at(-1); return Math.abs(Math.hypot(s.x - e[0], s.z - e[2]) - ROUTES.offset) < 0.01 }), 'every exit signpost stands beside the road, not on it', `${ROUTES.offset} m aside`)

// The towns reachable from `port` by road without passing through another town.
function reachable(port, origin) {
  const seen = new Set([port.id])
  const found = new Set()
  const todo = [port]
  while (todo.length > 0) {
    const n = todo.pop()
    for (const wid of n.ways) {
      const o = nodes[ways[wid].a === n.id ? ways[wid].b : ways[wid].a]
      if (seen.has(o.id)) continue
      seen.add(o.id)
      if (o.town >= 0) { if (o.town !== origin) found.add(o.town); continue }
      todo.push(o)
    }
  }
  return { towns: found, nodes: seen }
}
const labelled = exits.flatMap((s) => s.boards.map((b) => ({ s, label: b.label })))
const townLabels = new Set(names)
const wrongTown = labelled.filter(({ s, label }) => townLabels.has(label) && !reachable(portOf(towns[s.town], Number(s.node.split(':')[2])), s.town).towns.has(names.indexOf(label)))
check(wrongTown.length === 0, 'every town named on an exit signpost is reached by road from that exit', wrongTown.slice(0, 3).map(({ s, label }) => `${s.node} ${label}`).join(', '))
check(labelled.every(({ label }) => townLabels.has(label) || label === 'Hermitage' || label === 'Labyrinth'), 'every board names a town, a Hermitage or a Labyrinth')
const dests = routes.dests
const wrongPlace = labelled.filter(({ s, label }) => {
  if (townLabels.has(label)) return false
  const kind = label === 'Hermitage' ? 'hermit' : 'labyrinth'
  const { nodes: reach } = reachable(portOf(towns[s.town], Number(s.node.split(':')[2])), s.town)
  return !dests.some((d) => d.kind === kind && (reach.has(ways[d.join.way].a) || reach.has(ways[d.join.way].b)))
})
check(wrongPlace.length === 0, 'every Hermitage and Labyrinth arm has such a trail leaving a road reached from that exit', wrongPlace.slice(0, 3).map(({ s, label }) => `${s.node} ${label}`).join(', '))
check(exits.some((s) => s.boards.some((b) => b.label === 'Hermitage')) && exits.some((s) => s.boards.some((b) => b.label === 'Labyrinth')), 'some exit signposts point to a hermitage and some to a labyrinth')
check(exits.every((s) => s.boards.length >= 1 && s.boards.length <= ROUTES.arms) && exits.every((s) => new Set(s.boards.map((b) => b.label)).size === s.boards.length), 'every exit signpost has 1 to 4 different arms')

// --- routes ---
// Walk a plan over the raw road graph: out of `port`, taking each fork named, to the way the trail leaves.
const dirOf = (node, way) => {
  const pts = way.pts === undefined ? [[node.x, 0, node.z], [nodes[way.a === node.id ? way.b : way.a].x, 0, nodes[way.a === node.id ? way.b : way.a].z]] : way.a === node.id ? way.pts : [...way.pts].reverse()
  let run = 0
  for (let i = 1; i < pts.length; i++) {
    run += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2])
    if (run >= ROUTES.look || i === pts.length - 1) return Math.atan2(pts[i][2] - pts[0][2], pts[i][0] - pts[0][0])
  }
  throw new Error(`way ${way.id} has no points`)
}
const compassOfAngle = (a) => compass(Math.cos(a), Math.sin(a))
function firstTown(node, way, origin) {
  const first = nodes[way.a === node.id ? way.b : way.a]
  const seen = new Set([node.id, first.id])
  if (first.town >= 0) return first.town === origin ? null : first.town
  const todo = [first]
  while (todo.length > 0) {
    const n = todo.shift()
    for (const wid of n.ways) {
      const o = nodes[ways[wid].a === n.id ? ways[wid].b : ways[wid].a]
      if (seen.has(o.id)) continue
      seen.add(o.id)
      if (o.town >= 0) { if (o.town !== origin) return o.town; continue }
      todo.push(o)
    }
  }
  return null
}
function walk(index, p, port) {
  let node = port
  let came = null
  let turns = [...p.turns]
  for (let step = 0; step < 2000; step++) {
    const open = node.ways.filter((w) => w !== came).map((w) => ways[w])
    const deg = node.ways.length + (node.port ? 1 : 0)
    const arriving = open.find((w) => w.id === p.dest.join.way)
    if (arriving !== undefined) {
      if (deg < 3) return { way: arriving, from: node, left: turns.length }
      const t = turns[0]
      if (t !== undefined && t.dir === compassOfAngle(dirOf(node, arriving)) && (t.town === null || firstTown(node, arriving, index) === t.town)) return { way: arriving, from: node, left: turns.length - 1 }
    }
    let next
    if (deg >= 3) {
      if (turns.length === 0) return null
      const t = turns[0]
      next = open.find((w) => compassOfAngle(dirOf(node, w)) === t.dir && (t.town === null || firstTown(node, w, index) === t.town))
      if (next === undefined) return null
      turns = turns.slice(1)
    } else {
      if (open.length !== 1) return null
      next = open[0]
    }
    came = next.id
    node = nodes[next.a === node.id ? next.b : next.a]
    if (node.town >= 0) return null
  }
  return null
}
// The side a trail leaves on, by angle: with z south, a turn of positive angle is clockwise, to the right.
function sideOf(d, from, way) {
  const forward = way.a === from.id
  const pts = forward ? way.pts : [...way.pts].reverse()
  const s = forward ? d.join.s : way.pts.reduce((a, q, i) => (i === 0 ? 0 : a + Math.hypot(q[0] - way.pts[i - 1][0], q[2] - way.pts[i - 1][2])), 0) - d.join.s
  let run = 0
  let i = 1
  while (i < pts.length - 1 && run + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]) < s) { run += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]); i++ }
  const heading = Math.atan2(pts[i][2] - pts[i - 1][2], pts[i][0] - pts[i - 1][0])
  const rec = [...trailPlan.records, ...labyrinthPlan.records, ...hermitages.records]
  let tr = d.trail
  const all = [...trailPlan.trails, ...labyrinthPlan.trails, ...hermitages.trails]
  while (tr.onto !== 'road') tr = all.find((q) => q.record === tr.onto)
  const tp = rec.find((r) => r.id === tr.record).pts
  const end = tp.at(-1), back = tp[Math.max(0, tp.length - 3)]
  const turn = wrap(Math.atan2(back[2] - end[2], back[0] - end[0]) - heading)
  return turn > 0 ? 'right' : 'left'
}
let followed = 0
const broken = []
towns.forEach((t, index) => {
  for (const r of routes.routesFrom(index)) {
    const p = routes.plan(index, r)
    const ports = nodes.filter((n) => n.town === index && compass(t.roads[n.port.stub].at(-1)[0] - t.x, t.roads[n.port.stub].at(-1)[2] - t.z) === p.exit.dir)
    const got = ports.map((port) => walk(index, p, port)).find((g) => g !== null && g !== undefined)
    followed++
    if (got === undefined || got.left !== 0) { broken.push(`${t.name} -> ${r.dest.id}`); continue }
    if (sideOf(r.dest, got.from, got.way) !== p.side) broken.push(`${t.name} -> ${r.dest.id} side`)
  }
})
check(followed > 20, 'routes exist from the towns to hermitages and labyrinths', `${followed} routes`)
check(broken.length === 0, 'every route, followed on the road graph by its exit direction and forks, arrives on the way the trail leaves from, on the side it names', broken.join(', ') || `${followed} routes`)
check(routes.dests.some((d) => d.kind === 'labyrinth') && routes.dests.some((d) => d.kind === 'hermit'), 'the island has routes to both labyrinths and hermitages')
check(towns.every((_, i) => routes.routesFrom(i).every((r) => r.length <= ROUTES.near)), `no route is longer than ${ROUTES.near} m`)
const turned = towns.flatMap((_, i) => routes.routesFrom(i).filter((r) => r.turns.length > 0))
console.log(`  info  ${turned.length} routes take at least one fork`)

// --- the townsfolk ---
const world = new TalkWorld(SEED, towns)
const settlements = [{ id: 'leafkin:0,0', people: 'leafkin', biome: 'forest', x: 3000, z: -2000 }]
const build = (opts = {}) => new PocketHost(world, { biomeOf: (p) => p.biome, settlements, caves: [{ x: -2000, z: 1500 }], sites: [{ id: 'site0', name: 'the wreck', kind: 'wreck', x: -3000, z: -1500 }], hermit: null, held: () => ({}), slots: () => 8, take: () => {}, night: () => {}, deliver: () => {}, routes, ...opts })
const said = (host, from, to) => {
  const out = []
  for (const town of world.towns) for (const m of town.minds) for (let e = from; e < to; e++) for (const l of host.lines(m.id, e * 3600 + 5, 0)) if (l.gesture === 'talk-point' && /path will be on your/.test(l.text)) out.push({ ...l, who: m.id })
  return out
}
const open = build({ labyrinthLooted: () => false })
const told = said(open, 0, 40)
check(told.length > 10, 'townsfolk sometimes give directions to a labyrinth or a hermit', `${told.length} lines`)
check(told.some((l) => /labyrinth path/.test(l.text)) && told.some((l) => /hermit's footpath/.test(l.text)), 'they give both labyrinth and hermit directions')
check(told.every((l) => /Head out of town to the (north|northeast|east|southeast|south|southwest|west|northwest)/i.test(l.text) && /on your (left|right)/.test(l.text)), 'every direction opens with the way out of town and ends with the side the path leaves on', told[0]?.text)
check(told.every((l) => typeof l.toward.x === 'number' && typeof l.toward.z === 'number' && /road$/.test(l.toward.label)), 'every direction points (talk-point) at the road out of town')
check(told.some((l) => /take the \w+ road toward [A-Z]/.test(l.text)) || turned.length === 0, 'directions that pass a fork name the road and the town it leads to')
const share = told.length / (world.towns.reduce((n, t) => n + t.minds.length, 0) * 40)
check(share > 0.05 && share < 0.5, 'directions come up now and then, not at every word', `${(share * 100).toFixed(0)}% of conversations`)
const looted = build({ labyrinthLooted: () => true })
const toldLooted = said(looted, 0, 40)
check(toldLooted.length > 0 && toldLooted.every((l) => !/labyrinth/i.test(l.text)), 'with every labyrinth looted, no one mentions a labyrinth and the hermit directions remain', `${toldLooted.length} lines`)
const half = new Set(routes.dests.filter((d) => d.kind === 'labyrinth').slice(0, 1).map((d) => d.id))
const some = build({ labyrinthLooted: (s) => half.has(`labyrinth:${s.rx},${s.rz}`) })
const onlyLooted = routes.dests.filter((d) => d.kind === 'labyrinth' && half.has(d.id))[0]
const toldSome = said(some, 0, 40)
check(toldSome.length > 0, 'one looted labyrinth leaves the rest to point to', `${toldSome.length} lines`)
const firstLine = (host) => host.lines(world.towns[0].minds[0].id, 5, 0)
check(firstLine(build({ routes: null })).every((l) => !/path will be on your/.test(l.text)), 'a host without routes gives no directions')
void onlyLooted
void epochOf

// --- the save migration ---
const host = build()
for (const town of world.towns) for (let e = 0; e < 6; e++) host.quests.questsFor(town.town.id, e)
for (const town of world.towns) for (const m of town.minds.slice(0, 3)) host.lines(m.id, 5, 0)
const fresh = host.save()
check(fresh.townNames === 1 && typeof fresh.quests === 'string', 'a save carries the town-names version')
const retired = world.towns.map((_, i) => retiredTownName(SEED, i))
const unique = retired.filter((r, i) => retired.indexOf(r) === i && retired.lastIndexOf(r) === i)
const legacy = { ...fresh }
delete legacy.townNames
const toRetired = new Map(world.towns.map((t, i) => [t.name, retired[i]]))
legacy.quests = fresh.quests.replace(new RegExp(`\\b(${[...toRetired.keys()].join('|')})\\b`, 'g'), (n) => toRetired.get(n))
const mentioned = world.towns.filter((t, i) => legacy.quests.includes(retired[i]) && unique.includes(retired[i]))
check(mentioned.length > 0, 'a legacy save holds quest text that names towns by their retired names', `${mentioned.length} towns`)
const migrated = build({ state: legacy }).save()
const left = world.towns.filter((_, i) => unique.includes(retired[i]) && new RegExp(`\\b${retired[i]}\\b`).test(migrated.quests) && !world.towns.some((t) => t.name === retired[i]))
check(left.length === 0, 'loading a legacy save leaves no retired town name in its quests', left.map((t) => t.name).join(', '))
const clashes = retired.length - unique.length
check(migrated.quests === fresh.quests || clashes > 0, 'loading a legacy save restores exactly the current names', clashes > 0 ? `${clashes} retired names clash` : '')
const newer = { ...fresh, townNames: 2 }
let threw = false
try { build({ state: newer }) } catch (e) { threw = /town names version 2/.test(e.message) }
check(threw, 'a save from a newer town-names version is refused loudly')
check(build({ state: fresh }).save().quests === fresh.quests, 'a current save loads with its quests untouched')

console.log(failures === 0 ? '\nall town name checks passed' : `\n${failures} town name check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
