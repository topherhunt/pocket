// Breaks straight walls and presses small shelves out of v19's reduced mesh, each where it is and nowhere else (design/pocket/23-terrain-v17.md, The mesh mends itself).
import { straights } from './v19-mesh.mjs'
import { chip } from '../src/v19/chip.js'
import { ROCK, floors, decimate, compact } from '../src/v19/simplify.js'
import { LEVELS, cut } from '../src/v19/tiles.js'

const CRACKS = { rounds: 20, fine: 4, strict: 1.1, phases: 4, bar: 2, apart: 8 } // straight walls are sought this many times closer than the shape gate does, from `phases` starts along each cut, held this much nearer to its limit, as well as just as the gate does where that finds none within `apart` metres, as either can miss what the other sees; and cracked over again up to so many times, never where one of the last `bar` rounds made its own
const HEIGHTS = 3 // a tile's heights are rounded by how tall it is with its skirts, which is not known yet: walls are sought with the steps of its heights begun at this many places
const LEFT = { fine: CRACKS.fine, phases: CRACKS.phases } // a wall nothing fits on is a fault if it is straight by the gate's own limit, sought as closely; one only near the limit is none
const ROUND = { look: 14, loose: 4, faint: 1.5, press: 2, tall: 3 } // how far (m) round a crack walls are sought again, and the mesh is reduced again, but round a faint one, which that would take away; and how far round a shelf, and up and down from it, it is pressed
export const PRESS = [0.5, 0.8, 1.2, 1.6] // the error (m) a shelf's wall is let go by, try by try

/** (x, z) -> whether it is within r of one of the points [x, y, z]; some within 2r pass as well. */
function about(points, r) {
  const on = new Set(), key = (i, j) => i * 65536 + j
  for (const [x, , z] of points) { const i = Math.floor(x / r), j = Math.floor(z / r); for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) on.add(key(i + a, j + b)) }
  return (x, z) => on.has(key(Math.floor(x / r), Math.floor(z / r)))
}
/** The faces of a mesh with a corner where near(x, z) has one. */
function around({ pos, idx }, near) {
  const on = new Uint8Array(pos.length / 3), I = []
  for (let v = 0; v < on.length; v++) on[v] = near(pos[v * 3], pos[v * 3 + 2]) ? 1 : 0
  for (let t = 0; t < idx.length; t += 3) if (on[idx[t]] || on[idx[t + 1]] || on[idx[t + 2]]) I.push(idx[t], idx[t + 1], idx[t + 2])
  return compact(pos, Uint32Array.from(I))
}
/** A mesh as the gate reads it off the finest tiles, cut on the grid from x0, z0 and rounded (tiles.js pack), once for each of HEIGHTS: a wall near the gate's limit passes or fails by either. */
function packed({ pos, idx }, x0, z0) {
  const n = pos.length / 3, s = LEVELS[0].size, side = (s * 1.25) / 65535, tiles = cut({ pos: Array.from(pos), nor: new Array(n * 3).fill(0), geo: Array.from({ length: n }, (_, v) => v), fl: new Array(n).fill(0), idx }, s, x0, z0), I = []
  let from = 0
  for (const t of tiles) { for (const v of t.idx) I.push(from + v); from += t.geo.length }
  return Array.from({ length: HEIGHTS }, (_, h) => {
    const P = new Float32Array(from * 3)
    let o = 0
    for (const { x, z, pos: p } of tiles) {
      let lo = Infinity, hi = -Infinity
      for (let v = 1; v < p.length; v += 3) { lo = Math.min(lo, p[v]); hi = Math.max(hi, p[v]) }
      const up = Math.max(hi - lo, 0.01) / 65535, y0 = lo - (h / HEIGHTS) * up, step = [[x - s / 8, side], [y0, up], [z - s / 8, side]]
      for (let v = 0; v < p.length; v++) { const [a, d] = step[v % 3]; P[o++] = a + Math.round((p[v] - a) / d) * d }
    }
    return { P, I }
  })
}
/** The mesh reduced by err, only where free(x, y, z) and off what `stay` marks. */
function reduce(mesh, err, free, stay = floors) {
  const keep = stay(mesh), P = mesh.pos
  for (let v = 0; v < keep.length; v++) { const f = free(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); keep[v] = f === 2 || (f && !keep[v]) ? 0 : 1 }
  return decimate(mesh, err, false, keep)
}

/** The mesh with its straight walls cracked. bad: where no crack may go. held: as unheld() has it. tight(x, y, z): whether a point is in a tunnel. may: as chip() has it. x0, z0: where the tiles' grid begins. stay: marks the points that no crack moves and no reducing takes. at: look round these points first; the last look is over the whole mesh, as a wall of large faces may run on past what was looked round. Returns { mesh, made: where the cracks are, left: the straight walls nothing fits on }. */
export function crack(mesh, bad, { held, tight, may, x0, z0, stay = floors }, at = null) {
  const made = [], faint = []
  let left = []
  for (let c = 0; c < CRACKS.rounds; c++) {
    const as = packed(at ? around(mesh, about(at, ROUND.look)) : mesh, x0, z0), seek = (m, how) => { const { along, up } = straights(m, held, how); return [...along, ...up] }, walls = seek(as[0], CRACKS)
    for (const m of as) walls.push(...seek(m, {}).filter((g) => !walls.some((w) => Math.hypot(...g.at.map((v, q) => v - w.at[q])) < CRACKS.apart)))
    const done = chip(mesh, walls, stay(mesh), [...bad, ...made.slice(-CRACKS.bar).flat()], tight, may)
    left = walls.map((w) => w.at); made.push(done.made); faint.push(...done.faint)
    if (!done.made.length) { if (!at) break; at = null; continue }
    const by = about(done.made, ROUND.loose), not = about(faint, ROUND.faint)
    mesh = reduce(done.mesh, ROCK, (x, y, z) => by(x, z) && !not(x, z), stay); at = [...left, ...done.made]
  }
  if (left.length) {
    const by = about(left, 2 * ROUND.look)
    left = []
    for (const m of packed(around(mesh, by), x0, z0)) { const { along, up } = straights(m, held, LEFT); for (const { at } of [...along, ...up]) if (by(at[0], at[2]) && !left.some((p) => Math.hypot(...p.map((v, q) => v - at[q])) < CRACKS.apart)) left.push(at) }
  }
  return { mesh, made: made.flat(), left }
}

/** The mesh with the shelves at these points pressed into their walls. plan(x, y, z): whether the plan has a floor there, or a tunnel. */
export function press(mesh, shelves, err, plan) {
  const by = shelves.map((p) => about([p], ROUND.press))
  return reduce(mesh, err, (x, y, z) => (by.some((f, i) => f(x, z) && Math.abs(y - shelves[i][1]) < ROUND.tall) && !plan(x, y, z) ? 2 : 0))
}
