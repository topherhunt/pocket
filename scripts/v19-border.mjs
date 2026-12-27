// Draws a sector's finished mesh onto its neighbours' at their borders, and holds it to what the mesh was held to before (design/pocket/24-terrain-v18.md, Sector borders).
import { statSync } from 'node:fs'
import { keep, last, DIR } from './v19-kept.mjs'
import { crack } from './v19-mend.mjs'
import { walker, traps, disputes, strays, sheets as slabs, slants, waists, unheld, levels } from './v19-mesh.mjs'
import { zip } from '../src/v19/zip.js'
import { makeBuilt } from '../src/v19/built.js'
import { settle } from '../src/v19/simplify.js'
import { RES, RIM, OUT } from '../src/v19/relief.js'

const SCRAP = 25 // as v19-form.mjs
const TRIES = 6, GROW = 2 // how often it is drawn again, and how much further (m) round a place at fault it keeps its own shape each time
const TRAP = 1 // the least ground (m2) that counts as a trap, as check-v19-walk.mjs has it
const NUDGE = 0.001, NUDGES = 3 // as v19-form.mjs: a pack rounds each point

const when = (n) => statSync(`${DIR}/${n}.bin`, { throwIfNoEntry: false })?.mtimeMs ?? -1

/** Everything wrong with a mesh, as { what, at, cells: the columns to blame }: the rock's own shape, and where it disagrees with the graph. */
export function faults(m, { map, kind, walk, links, of, start, sheets, free, held }) {
  const W = () => walker({ P: m.pos, I: m.idx, map, kind, water: sheets }), w = W(), T = traps(w, links, start, walk.beyond)
  const rock = [...T.places.filter((t) => t.m2 >= TRAP).map((t) => ({ ...t, what: `trap of ${t.m2.toFixed(1)} m2`, at: w.pos(t.at) })), ...[[slabs(w, free), 'thin sheet'], [slants(w, free).list, 'steep slope'], [waists(w, held), 'waist']].flatMap(([list, what]) => list.map((t) => ({ ...t, what })))]
  const v = W(), Q = disputes(v, walk, links, of) // traps() has joined the crossings' ends in the other
  return [...rock, ...[Q.lost, Q.unsaid, Q.shut, Q.flat, Q.drop.no, Q.drop.both, Q.slide.no, Q.slide.both, Q.slide.spilt, strays(v, Q, T.out)].flat()]
}

/** meshes: { near, M } the finest mesh and the one the coarser levels are made from; both come back drawn onto every neighbour of a lower number whose skin is finished, and near is kept as this one's own skin. */
export async function border({ near, M }, { s, seed, world, J, D, kind, walk, of, start, sheets, still }, lap) {
  const { G } = J, map = { x0: D.x0, z0: D.z0, w: G.w, h: G.h }, beside = new Set()
  for (let k = 0; k < G.n; k += 4) if (G.room[k] !== OUT) { const t = world.sectorAt(D.x0 + (k % G.w) * RES, D.z0 + Math.floor(k / G.w) * RES); if (t >= 0 && t < s) beside.add(t) }
  const old = [...beside].filter((t) => when(`s${t}-skin`) < when(`s${t}-mesh`) || when(`s${t}-skin`) < 0), ready = [...beside].filter((t) => !old.includes(t)).sort((a, b) => a - b)
  if (old.length) console.log(`        not drawn onto its neighbours ${old.join(', ')}, which have no finished skin: bake them, then this one again`)
  if (ready.length) {
    const built = makeBuilt(D, D.links)
    ;({ near, M } = draw({ near, M }, { s, world, others: ready.map((t) => [t, last(`s${t}-skin`)]), map, kind, walk, links: J.links, of, start, sheets, still, tight: (x, y, z) => built !== null && built.under(x, y, z) > 0 }, lap))
  }
  keep(`s${s}-skin`, [new URL(import.meta.url).href], [String(seed)], near)
  return { near, M }
}

/** The drawing itself. still: the sheets of standing water and river alone; a fall's top drops too little for levels() to tell it from them, and would let off the wall under it. A place at fault keeps its own shape, further round it each time, until nothing is wrong. */
export function draw(was, { s, world, others, tight, ...on }, lap) {
  const { map, kind, still } = on, { free, held } = unheld({ kind, N: map.w, NZ: map.h, n: map.w * map.h, x0: map.x0, z0: map.z0, WL: levels(still, map) }), all = { ...on, free, held }, spare = []
  for (let i = 0; ; i++) {
    const copy = ({ pos, idx }) => ({ pos: pos.slice(), idx }), M = copy(was.M), first = copy(was.near), z = zip([first, M], s, others, world, spare)
    // A wall drawn onto another's large faces may come out straight.
    const c = crack(first, spare.map(([x, z, , y]) => [x, y, z]), { held, tight, x0: map.x0 + RIM * RES, z0: map.z0 + RIM * RES }), near = settle(c.mesh, SCRAP)
    lap(`drawn onto neighbours ${others.map(([t]) => t).join(', ')}: ${z.moved} points, by ${z.far.toFixed(2)} m at most, ${z.held} held back; ${c.made.length} walls cracked`)
    let bad = [...c.left.map((at) => ({ what: 'straight wall', at, cells: [] })), ...faults(near, all)]
    for (let r = 1; !bad.length && r <= NUDGES; r++) bad = faults({ idx: near.idx, pos: near.pos.map((v, i) => { const h = Math.sin(i * 12.9898 + r * 78.233) * 43758.5453; return v + (h - Math.floor(h) - 0.5) * 2 * NUDGE }) }, all)
    const told = bad.map(({ what, at }) => `${what} at ${at.slice(0, 3).map((v) => v.toFixed(0))}`).join('; ')
    lap(bad.length ? `at fault: ${told}` : 'nothing at fault')
    if (!bad.length) return { near, M }
    if (i === TRIES) throw new Error(`left at the border: ${told}`)
    const more = new Set()
    for (const { at: [x, y, z], cells } of bad) for (const [a, c] of [[x, z], ...cells.map((k) => [map.x0 + (k % map.w) * RES, map.z0 + Math.floor(k / map.w) * RES])]) {
      let o = spare.find((p) => Math.hypot(p[0] - a, p[1] - c) < GROW)
      if (!o) spare.push(o = [a, c, 0, y])
      if (!more.has(o)) { more.add(o); o[2] += GROW }
    }
  }
}
