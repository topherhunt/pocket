// What is put right on a sector's solved ground before anything is built on it: the few places its rock was found not to hold (design/pocket/24-terrain-v18.md, Places put right). Three-free.
import { smoothstep } from '../v16/noise.js'
import { distances } from './grid.js'
import { RES, WADE, classify, relax } from './relief.js'
import { zones, falls, reach, reread } from './walk.js'

/** By sector, for seed 1: [what, x, z], 'slide' one to give up (its middle), 'crossing' the same (either end), 'bank' a floor to lay flatter, 'lean' a tall wall's foot whose contour shuts a pocket there, to lean less. A place that names no fault throws, so the list is weeded whenever the solve changes. */
export const AMENDS = {
  0: [['slide', 1326.5, -494]],
  1: [['slide', 778.5, 1246.5], ['slide', 1394, 643], ['lean', 1255, 606], ['lean', 1366, 652]],
  2: [['slide', 644, -545], ['bank', 499, -555], ['crossing', 590, -614.5], ['lean', 541, -128], ['lean', 541, -648], ['lean', 553, -188], ['lean', 618, -651], ['lean', 510, -664]],
  3: [['bank', 609, 617], ['bank', 557, 628]],
  4: [['slide', 279.5, -1418.5], ['slide', 252, -1404.5], ['slide', 366.5, -766.5], ['slide', -27, -479], ['slide', 337.5, -694], ['slide', 46.5, -753], ['slide', 171, -167], ['slide', 371, -722.5], ['bank', 275, -1413], ['bank', 558, -1432], ['bank', 74, -888], ['bank', 64, -892], ['bank', 255, -1412], ['bank', 332, -702], ['bank', 371, -722], ['lean', 317, -262], ['lean', 351, -250], ['lean', 321, -232], ['lean', 256, -305], ['lean', 190, -181], ['lean', 184, -204], ['lean', 234, -150], ['lean', -54, -561]],
  5: [['bank', -249, -518]],
  6: [['bank', 370, 581], ['bank', 201, 77.5], ['bank', 214, 24.5], ['bank', -282.5, 765]],
  9: [['slide', -266.5, -99], ['slide', -392, -141], ['slide', -323, -419]],
}
const ROUND = 9, BANK = 4.5 // how far (m) about a bank the ground may move, and how far it is looked at
const RAMP = { fall: 0.5, least: 4, left: 3 } // ground steeper than this (rise over run) is a bank's; the least of it (m2) a bank to lay flatter has, and the most it may be left with
const GIVE = 6 // how far (m) about a bank its walls may give way
const EDGE = 2 // how far (m) about a slide given up the ground may move
const LEAN = { share: 0.4, near: 5, far: 12 } // the share of its contour a wall keeps within `near` metres of a 'lean', and all past `far`
const HOLD = 3 // no ground this near (m) the end of a crossing moves

/** Gives up slide m and its kerbs (tilts.js), whose rooms are numbered from its own up to the next slide's: each cell goes back to the nearer of the rooms it ran between, level with that room's ground about it. */
function uncut(G, m) {
  const { w, n, y, room, slide } = G, rooms = [room[m.top], room[m.foot]], D = [1, -1, w, -w], on = [], from = new Map()
  const past = m.tilt ? Math.min(...G.slides.map((s) => (s.first > m.first ? s.first : Infinity))) : m.first + m.slabs
  for (let k = 0; k < n; k++) if (slide[k] && room[k] >= m.first && room[k] < past) { on.push(k); room[k] = -1 }
  const rim = on.flatMap((k) => D.flatMap((d) => (rooms.includes(room[k + d]) ? [[k, k + d]] : []))), left = new Set(on), list = []
  for (const [k, l] of rim) if (left.delete(k)) { from.set(k, l); list.push(k) }
  for (const k of list) for (const d of D) if (left.delete(k + d)) { from.set(k + d, from.get(k)); list.push(k + d) }
  if (left.size) throw new Error(`v19 amend: ${left.size} cells of the slide at ${m.x},${m.z} meet neither of its rooms`)
  for (const k of on) { const l = from.get(k); room[k] = room[l]; y[k] = y[l]; slide[k] = 0 }
  for (let i = 0; i < 200; i++) for (const k of on) { let v = 0, c = 0; for (const d of D) if (room[k + d] === room[k]) { v += y[k + d]; c++ } if (c) y[k] = v / c }
  G.slides.splice(G.slides.indexOf(m), 1)
  return on
}
/** How much of the floors within BANK of cell c lies too steep (m2). */
function banked({ w, y, room, wl, slide }, c) {
  const r = BANK / RES
  let on = 0
  for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const k = c + b * w + a; if (!slide[k] && y[k] >= wl[k] - WADE && [1, -1, w, -w].every((d) => room[k + d] === room[k]) && Math.hypot(y[k + 1] - y[k - 1], y[k + w] - y[k - w]) / (2 * RES) > RAMP.fall) on++ }
  return on * RES * RES
}

/** A solve as it was made, and its sector's AMENDS -> the same with those seen to; its arrays are changed. */
export function amend(J, list) {
  const { G } = J, links = [...J.links], { w, h, n } = G, free = new Uint8Array(n)
  const seats = new Set(J.R.root.filter((z) => z >= 0)), roots = [J.start]
  for (let k = 0; k < n; k++) if (seats.delete(J.Z.of[k])) roots.push(k)
  const about = (cells, r) => { const on = new Uint8Array(n); for (const k of cells) on[k] = 1; const { d } = distances(on, w, h); for (let k = 0; k < n; k++) if (d[k] <= (r / RES) ** 2) free[k] = 1 }
  const banks = []
  for (const [what, x, z] of list) {
    if (what === 'lean') continue
    if (what === 'slide') {
      const m = G.slides.find((s) => s.x === x && s.z === z)
      if (!m) throw new Error(`v19 amend: no slide at ${x},${z}`)
      about(uncut(G, m), EDGE)
    } else if (what === 'crossing') {
      const i = links.findIndex((l) => Math.min(Math.hypot(l.ax - x, l.az - z), Math.hypot(l.bx - x, l.bz - z)) < 1)
      if (i < 0) throw new Error(`v19 amend: no crossing ends at ${x},${z}`)
      links.splice(i, 1)
    } else {
      const c = Math.round((z - G.z0) / RES) * w + Math.round((x - G.x0) / RES), m2 = banked(G, c)
      if (m2 < RAMP.least) throw new Error(`v19 amend: no bank at ${x},${z}, only ${m2} m2 of steep ground`)
      banks.push([c, x, z]); about([c], ROUND)
    }
  }
  const held = new Uint8Array(n); for (const l of links) held[l.ka] = held[l.kb] = 1
  const { d } = distances(held, w, h), firm = Uint8Array.from(free, (v, k) => (v && d[k] > (HOLD / RES) ** 2 && !G.slide[k] ? 0 : 1)), E = reread(G, J.E)
  classify(G, E); relax(G, E, firm, { sweeps: 400 })
  // Where the walls beside a bank hold it steep, they give way to it: all but the climbs.
  const tight = banks.filter(([c]) => banked(G, c) > RAMP.left)
  if (tight.length) {
    const on = new Uint8Array(n); for (const [c] of tight) on[c] = 1
    const { d } = distances(on, w, h)
    for (let e = 0; e < E.n; e++) if (!E.pin[e] && d[E.a[e]] <= (GIVE / RES) ** 2) E.free[e] = Infinity
    relax(G, E, firm, { sweeps: 400 })
  }
  for (const [c, x, z] of banks) if (banked(G, c) > RAMP.left) throw new Error(`v19 amend: ${banked(G, c)} m2 of the bank at ${x},${z} is still steep`)
  const Z = zones(G), R = reach(G, Z, falls(G, Z), roots, links)
  return { ...J, links, E, Z, R }
}

/** Draws in the contours (profiles.js) of the walls round each 'lean' of the list; bend is changed. */
export function unlean({ w, h, x0, z0 }, bend, list) {
  const knots = bend.length / (w * h), r = LEAN.far / RES
  for (const [what, x, z] of list) {
    if (what !== 'lean') continue
    const i = Math.round((x - x0) / RES), j = Math.round((z - z0) / RES)
    let on = 0
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) { const f = LEAN.share + (1 - LEAN.share) * smoothstep(LEAN.near, LEAN.far, Math.hypot(a, b) * RES), q = ((j + b) * w + i + a) * knots; for (let t = q; t < q + knots; t++) if (bend[t]) { bend[t] *= f; on++ } }
    if (!on) throw new Error(`v19 amend: no wall leans near ${x},${z}`)
  }
}
