// The whole of v18's solved ground but its cliffs' contours (profiles.js), in order (design/pocket/23-terrain-v17.md). Three-free.
import { makeWorld, SECTORS } from '../v16/world.js'
import { makePlan } from './plan.js'
import { region } from './region.js'
import { pieces } from './grid.js'
import { RES, WADE, rasterize, ledges, classify, relax, widen, unpinch, slides, wallSlides, bypassed, severed, spilling, whole, openness, walls, giveWay, spill, audit, runOut } from './relief.js'
import { makeGraph } from './graph.js'
import { tilts } from './tilts.js'
import { zones, planGates, reread, join, fill, iron, part, broaden, cellAt } from './walk.js'
import { ascents, crossings } from './ascents.js'
import { crossWater, climbs, shortcuts, prune, cull, unmade, rungs } from './links.js'

const APART = 30 // no slide within this far (m) of another sector
const BESIDE = 5 // a slide this near (m) a trap, past its own reach, is taken to have made it

/** Whether (x, z) lies at least APART from every other sector's ground. */
function apart(world, x, z) {
  const s = world.sectorAt(x, z)
  for (let r = APART / 3; r <= APART; r += APART / 3) for (let a = 0; a < 16; a++) { const t = (a * Math.PI) / 8, o = world.sectorAt(x + r * Math.cos(t), z + r * Math.sin(t)); if (o >= 0 && o !== s) return false }
  return true
}

/** The plan on the grid, settled once for its levels, so slides are cut between floors that are nearly final: { G, firm }. */
function lay(plan, reg, log) {
  log('plan', plan.stats)
  const G = rasterize(plan, reg), firm = G.still.slice(), E = ledges(G)
  log('raster', { w: G.w, h: G.h })
  planGates(G, E, plan.links); classify(G, E); relax(G, E, firm); giveWay(G, E, firm)
  log('widened', widen(G, E))
  log('unpinched', [0, 1, 2, 3].map(() => unpinch(G)))
  return { G, firm }
}

/** seed, sectors -> { plan, G, E, links, Z, F, R, start, open, lines }. log(name, figures) is told of each stage. not: slides tried before that could be walked round, not got down or fallen off, or whose foot no way led on from, so others are cut. plan: one of the whole island, so neighbouring sectors start from the same rooms where they meet. laid: the ground as it was before any slide was cut. */
export function solve(seed, sectors, log = () => {}, world = makeWorld(seed), not = [], plan = makePlan(seed, { world, ...region(world, [...Array(SECTORS).keys()]) }), laid = lay(plan, region(world, sectors), log)) {
  const reg = region(world, sectors), { G, firm } = structuredClone(laid), area = G.room.reduce((a, r) => a + (r >= 0), 0) * RES * RES
  let E = ledges(G)
  const first = openness(G, walls(G)), cut = slides(G, E, area, (k) => first[k] * RES, new Set(plan.links.map((l) => `${Math.min(l.a, l.b)}:${Math.max(l.a, l.b)}`)), not, (x, z) => apart(world, x, z))
  log('slides', { made: cut.made.length, of: cut.seen })
  log('tilts', tilts(G, area, not, (x, z) => apart(world, x, z)))
  for (let k = 0; k < G.n; k++) if (G.slide[k]) firm[k] = 1
  for (const s of G.slides) for (const c of [s.top, s.foot]) for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) firm[c + b * G.w + a] = 1
  E = ledges(G)
  wallSlides(G, E); planGates(G, E, plan.links)
  for (let i = 0; i < 2; i++) { classify(G, E); relax(G, E, firm); log('left steep', giveWay(G, E, firm)) }
  // Slides are judged after every stage, so that a bad one costs little; whatever is found, all of it is cut anew without them.
  const again = (bad) => { if (not.rounds > 40) throw new Error('v18 ground: no place is left for its slides'); return solve(seed, sectors, log, world, Object.assign([...not, ...bad], { rounds: (not.rounds ?? 0) + 1 }), plan, laid) }
  const faulty = (when) => { whole(G); const why = { bypassed: bypassed(G), severed: severed(G), spilling: spilling(G) }, bad = [...new Set(Object.values(why).flat())]; log('slides', { when, ...Object.fromEntries(Object.entries(why).map(([k, v]) => [k, v.length])) }); return bad }
  let bad = faulty('settled')
  if (bad.length) return again(bad)
  // The start, and one root on every other piece of land, so no island holds a trap of its own.
  const roots = () => {
    const P = pieces(G.w, G.h, (k) => G.room[k] >= 0 && G.y[k] > G.wl[k] - WADE, () => true), Z = zones(G), best = new Map()
    Z.size.forEach((s, z) => { if (s < 60) return; best.set(z, s) })
    const land = new Map()
    for (let k = 0; k < G.n; k++) { const z = Z.of[k], p = P.of[k]; if (z >= 0 && p >= 0 && best.has(z) && (!land.has(p) || best.get(z) > best.get(land.get(p).z))) land.set(p, { z, k }) }
    return [...land.values()].map((l) => l.k)
  }
  let start = reg.core(plan.start.x, plan.start.z) ? cellAt(G, plan.start.x, plan.start.z) : -1
  const Z0 = zones(G), big = Z0.size.indexOf(Z0.size.reduce((a, b) => Math.max(a, b), 0))
  if (start < 0 || Z0.of[start] < 0 || Z0.size[Z0.of[start]] < Z0.size[big] * 0.5) start = Z0.of.indexOf(big)
  join(G, E, firm, [start, ...roots()], { log: (l) => log('join', l) })
  const links = crossWater(G, zones(G), firm)
  log('water', { links: links.length })
  let J = join(G, E, firm, [start, ...roots()], { links, log: (l) => log('join', l) })
  if ((bad = faulty('joined')).length) return again(bad)
  const paths = ascents(G, J.Z, J.R, firm)
  log('ascents', { left: paths.left, made: paths.made })
  if (paths.made.length) {
    E = reread(G, E); planGates(G, E, paths.gates)
    for (const votes of [3, 2]) { classify(G, E, votes); relax(G, E, firm); log('left steep', giveWay(G, E, firm)) }
    J = join(G, E, firm, [start, ...roots()], { links, log: (l) => log('join', l) })
  }
  if ((bad = faulty('climbed')).length) return again(bad)
  const over = crossings(G, J.Z, J.R, firm, unmade(G, E, J.Z, J.R, plan.links))
  log('crossings', { left: over.left, made: over.made })
  let pegs = []
  if (over.made.length) {
    E = reread(G, E); planGates(G, E, [...paths.gates, ...over.gates])
    for (const votes of [3, 2]) { classify(G, E, votes); relax(G, E, firm); log('left steep', giveWay(G, E, firm)) }
    J = join(G, E, firm, [start, ...roots()], { links, log: (l) => log('join', l) })
    pegs = rungs(G, E, over.pegs, firm, openness(G, walls(G)))
    log('rungs', { of: over.pegs.size, tall: pegs.map((l) => +Math.abs(l.by - l.ay).toFixed(1)) })
    links.push(...pegs)
    J = join(G, E, firm, [start, ...roots()], { links, log: (l) => log('join', l) })
  }
  const ups = climbs(G, J.Z, J.R, E, firm, openness(G, walls(G)))
  links.push(...ups)
  log('climbs', ups.map((l) => `${l.kind} ${Math.abs(l.by - l.ay).toFixed(0)}`))
  J = join(G, E, firm, [start, ...roots()], { links, log: (l) => log('join', l) })
  if ((bad = faulty('crossed')).length) return again(bad)
  const cuts = shortcuts(G, J.Z, J.R, E, firm, openness(G, walls(G)), links)
  links.push(...cuts.made)
  log('shortcuts', { of: cuts.seen, ...links.reduce((o, l) => { o[l.kind] = (o[l.kind] ?? 0) + 1; return o }, {}) })
  J = join(G, E, firm, [start, ...roots()], { links, log: (l) => log('join', l) })
  for (let cut = 1; cut;) {
    for (let i = 0; i < 4; i++) {
      const f = fill(G, E, J.Z, J.F, J.R, firm)
      log('fill', f.shifted)
      if (!f.shifted) break
      E = f.E; J = join(G, E, firm, [start, ...roots()], { links, log: (l) => log('join', l) })
    }
    const graph = makeGraph({ G, ...J, links }), dead = prune(G, links, graph), weak = cull(G, links, graph)
    log('dead ends', dead); log('weak crossings', weak)
    cut = dead + weak
    if (cut) J = join(G, E, firm, [start, ...roots()], { links, log: (l) => log('join', l) })
  }
  if ((bad = faulty('filled')).length) return again(bad)
  // The last joins may have tilted a floor again: the gates that did are given up, one a floor each time.
  const shy = new Set()
  for (let i = 0; i < 6; i++) { const left = giveWay(G, E, firm, 5, shy); log('left steep', left); if (!left[0]) break; J = join(G, E, firm, [start, ...roots()], { links, shy, log: (l) => log('join', l) }) }
  for (let i = 0; i < 6; i++) { const f = broaden(G, E, J.Z, firm); log('broadened', f.count); if (!f.count) break; E = f.E; J = join(G, E, firm, [start, ...roots()], { rounds: 0, links, shy, log: (l) => log('join', l) }); if (J.line.traps) J = join(G, E, firm, [start, ...roots()], { links, shy, log: (l) => log('join', l) }) }
  for (let i = 0; i < 4 && J.line.traps; i++) { const f = iron(G, E, J.Z, J.R); log('ironed', f.moved); E = f.E; J = join(G, E, firm, [start, ...roots()], { rounds: 0, links, shy, log: (l) => log('join', l) }) }
  if ((bad = faulty('broadened')).length) return again(bad)
  // Widening a slot may cut a scrap off, which is levelled before the next look.
  for (let i = 0; i < 24; i++) {
    const f = part(G, E, J.Z, firm), scraps = J.line.traps ? iron(G, f.E, J.Z, J.R) : { E: f.E, moved: 0 }
    log('parted', [f.count, scraps.moved])
    if (!f.count && !scraps.moved) break
    E = scraps.E; J = join(G, E, firm, [start, ...roots()], { rounds: 0, links, shy, log: (l) => log('join', l) })
  }
  log('spilt', spill(G))
  for (const l of links) { l.ay = G.y[l.ka]; l.by = G.y[l.kb] }
  log('ledges', audit(G, E))
  // A slide whose foot is in a trap is given up, or else those cut beside one.
  const held = [...J.R.trap].flatMap((v, z) => (v ? [z] : [])), spots = held.map((z) => { const k = J.Z.of.indexOf(z); return { m2: J.Z.size[z], x: G.x0 + (k % G.w) * RES, y: G.y[k], z: G.z0 + Math.floor(k / G.w) * RES } })
  const feet = G.slides.filter((m) => J.R.trap[J.Z.of[m.foot]]), shut = feet.length ? feet : G.slides.filter((m) => spots.some((p) => Math.hypot(m.x - p.x, m.z - p.z) < BESIDE + m.wide)), round = faulty('done')
  if (held.length && !shut.length) throw new Error(`v18 ground: traps are left: ${spots.map((p) => `${p.m2} m2 at ${p.x},${p.y.toFixed(1)},${p.z}`).join('; ')}`)
  if (shut.length + round.length) return again([...shut, ...round])
  runOut(G)
  return { seed, sectors, world, reg, plan, G, E, links, firm, start, ...J }
}
