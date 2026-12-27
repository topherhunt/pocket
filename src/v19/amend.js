// What is put right on a sector's solved ground before anything is built on it: the few places its rock was found not to hold (design/pocket/24-terrain-v18.md, Places put right). Three-free.
import { smoothstep } from '../v16/noise.js'
import { distances } from './grid.js'
import { RES, WADE, classify, relax } from './relief.js'
import { zones, falls, reach, reread } from './walk.js'
import { mouth } from './mouth.js'

/** By sector, for seed 1: [what, x, z], 'slide' one to give up (its middle), 'crossing' the same (either end), 'bank' a floor to lay flatter, 'lean' a tall wall's foot whose contour shuts a pocket there, to lean less, 'shoal' a lake's deep water that leaves no way along the foot of a wall, to be waded, 'part' two rooms that meet level there and are held too far apart in height elsewhere, to meet at a wall, 'cede' the end of a room that water beside it holds far over the rest, to go to the room next to it, 'raise' a room's floor over a drop the seam leaves too low, a body climbing back up it. A place that names no fault throws, so the list is weeded whenever the solve changes. */
export const AMENDS = {
  0: [['slide', 1326.5, -494]],
  1: [['slide', 778.5, 1246.5], ['slide', 1394, 643], ['lean', 1255, 606], ['lean', 1366, 652]],
  2: [['slide', 644, -545], ['lean', 541, -128], ['lean', 541, -648], ['lean', 553, -188], ['lean', 618, -651], ['lean', 510, -664], ['lean', 561, -91], ['lean', 388, -128], ['lean', 743, -95], ['lean', 567, -482], ['bank', 580, -460], ['bank', 539, -374], ['crossing', 578.5, -595.5], ['bank', 577, -601], ['lean', 530, -513]],
  3: [['lean', 575, 453], ['lean', 668, 515], ['lean', 677, 297], ['raise', 219, 43], ['raise', 222, 43], ['slide', 398, 76.5], ['lean', 280, 148], ['lean', 282, 130], ['lean', 280, 194]],
  4: [['slide', 279.5, -1418.5], ['slide', 252, -1404.5], ['slide', 366.5, -766.5], ['slide', -27, -479], ['slide', 337.5, -694], ['slide', 46.5, -753], ['slide', 171, -167], ['slide', 371, -722.5], ['bank', 275, -1413], ['bank', 558, -1432], ['bank', 74, -888], ['bank', 64, -892], ['bank', 255, -1412], ['bank', 332, -702], ['bank', 371, -722], ['lean', 317, -262], ['lean', 351, -250], ['lean', 321, -232], ['lean', 256, -305], ['lean', 190, -181], ['lean', 184, -204], ['lean', 234, -150], ['lean', -54, -561], ['lean', 363, -211], ['lean', 264, -244], ['lean', 303, -255], ['lean', 346, -184], ['lean', 158, -169], ['lean', 255, -187], ['lean', 325, -175], ['lean', 130, -196], ['lean', 177, -248], ['lean', 40, -430], ['lean', 113, -420], ['lean', 20, -410], ['lean', 50, -427], ['raise', 405, -503]],
  5: [['shoal', -767, -368], ['slide', -100, -993], ['lean', -766, -366], ['lean', -554, -1011], ['part', -272.5, -519.5], ['shoal', -651, -748]],
  6: [['lean', 160, 767], ['bank', 370, 581], ['bank', -282.5, 765], ['cede', 98.5, 767], ['part', 98, 771], ['lean', 256, 243], ['lean', 256, 285], ['lean', 88, 277], ['lean', 80, 770]],
  7: [['lean', -528, 756]],
  9: [['slide', -392, -141], ['slide', -323, -419], ['slide', -266.5, -99], ['lean', -324, -261], ['part', -815.5, -110.5], ['part', -812.5, -102], ['part', -810, -101]],
}
const ROUND = 9, BANK = 4.5 // how far (m) about a bank the ground may move, and how far it is looked at
const RAMP = { fall: 0.5, least: 4, left: 3 } // ground steeper than this (rise over run) is a bank's; the least of it (m2) a bank to lay flatter has, and the most it may be left with
const PART = 16 // how far (m) about a meeting given up the ground may move
const GIVE = 6 // how far (m) about a bank its walls may give way
const EDGE = 2 // how far (m) about a slide given up the ground may move
const LEAN = { share: 0.4, near: 5, far: 12 } // the share of its contour a wall keeps within `near` metres of a 'lean', and all past `far`
const SHOAL = { deep: 0.3, flat: 6, fall: 0.3 } // how deep (m) a shoal lies within `flat` metres of its middle, and how fast its bed falls away past them (rise over run)
const CEDE = { near: 6, tall: 1.8 } // how far (m) about a 'cede', and how far over or under it, the ground goes with it
const RAISE = { by: 0.45, near: 5, far: 13 } // how much (m) a 'raise' lifts its room within `near` metres, fading out by `far`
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
/** The ground of c's room about it (CEDE) goes to the room it borders most, by the cells that lie nearly level with it. */
function cede(G, c) {
  const { w, y, room } = G, D = [1, -1, w, -w], r = room[c], on = new Set([c]), next = new Map()
  for (const k of on) for (const d of D) {
    const l = k + d
    if (room[l] === r) { if (Math.abs(y[l] - y[c]) <= CEDE.tall && Math.hypot((l % w) - (c % w), Math.floor(l / w) - Math.floor(c / w)) * RES <= CEDE.near) on.add(l) }
    else if (room[l] >= 0 && Math.abs(y[l] - y[k]) < 1) next.set(room[l], (next.get(room[l]) ?? 0) + 1)
  }
  if (!next.size) throw new Error(`v19 amend: no room lies level with the ground at ${G.x0 + (c % w) * RES},${G.z0 + Math.floor(c / w) * RES}`)
  const to = [...next].sort((a, b) => b[1] - a[1])[0][0]
  for (const k of on) room[k] = to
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
  const banks = [], parted = []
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
    } else if (what === 'shoal') {
      const bed = (k) => G.wl[k] - SHOAL.deep - SHOAL.fall * Math.max(0, Math.hypot(G.x0 + (k % w) * RES - x, G.z0 + Math.floor(k / w) * RES - z) - SHOAL.flat)
      let on = 0
      for (let k = 0; k < n; k++) if (G.room[k] >= 0 && G.wl[k] > 0 && G.y[k] < bed(k)) { G.y[k] = bed(k); on++ }
      if (!on) throw new Error(`v19 amend: no deep water at ${x},${z}`)
    } else if (what === 'raise') {
      const c = Math.round((z - G.z0) / RES) * w + Math.round((x - G.x0) / RES)
      if (G.room[c] < 0) throw new Error(`v19 amend: no floor at ${x},${z}`)
      for (let k = 0; k < n; k++) if (G.room[k] === G.room[c]) G.y[k] += RAISE.by * Math.min(1, Math.max(0, (RAISE.far - Math.hypot(G.x0 + (k % w) * RES - x, G.z0 + Math.floor(k / w) * RES - z)) / (RAISE.far - RAISE.near)))
    } else if (what === 'cede') {
      about(cede(G, Math.round((z - G.z0) / RES) * w + Math.round((x - G.x0) / RES)), EDGE)
    } else if (what === 'part') {
      let e = -1, best = 1.5
      for (let i = 0; i < J.E.n; i++) { const a = J.E.a[i], d = Math.hypot(G.x0 + (a % w) * RES - x, G.z0 + Math.floor(a / w) * RES - z); if (J.E.pin[i] && !J.E.q[i] && d < best && G.room[a] !== G.room[J.E.b[i]]) { best = d; e = i } }
      if (e < 0) throw new Error(`v19 amend: no rooms meet at ${x},${z}`)
      parted.push([Math.round((x - G.x0) / RES) + w * Math.round((z - G.z0) / RES), G.room[J.E.a[e]], G.room[J.E.b[e]]]); about([J.E.a[e]], PART)
    } else {
      const c = Math.round((z - G.z0) / RES) * w + Math.round((x - G.x0) / RES), m2 = banked(G, c)
      if (m2 < RAMP.least) throw new Error(`v19 amend: no bank at ${x},${z}, only ${m2} m2 of steep ground`)
      banks.push([c, x, z]); about([c], ROUND)
    }
  }
  const bed = mouth(G, RES)
  for (let k = 0; k < n; k++) if (G.stream[k] || G.y[k] < G.wl[k] - WADE) free[k] = 0 // water is drawn on its bed as it lies
  const held = new Uint8Array(n); for (const l of links) held[l.ka] = held[l.kb] = 1
  const { d } = distances(held, w, h), firm = Uint8Array.from(free, (v, k) => (v && d[k] > (HOLD / RES) ** 2 && !G.slide[k] ? 0 : 1)), E = reread(G, J.E)
  if (parted.length) classify(G, E)
  for (const [c, p, q] of parted) {
    const on = new Uint8Array(n); on[c] = 1
    const { d } = distances(on, w, h)
    for (let e = 0; e < E.n; e++) { const a = G.room[E.a[e]], b = G.room[E.b[e]]; if (((a === p && b === q) || (a === q && b === p)) && d[E.a[e]] <= (PART / RES) ** 2) { E.pin[e] = 0; E.free[e] = Infinity } }
  }
  if (parted.length) { relax(G, E, firm, { sweeps: 400 }); for (let e = 0; e < E.n; e++) if (E.free[e] === Infinity) E.free[e] = 0 }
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
  let Z = zones(G), R = reach(G, Z, falls(G, Z), roots, links)
  // A sliver of the shallows that the river's mouth cut off from the shore sinks with the rest.
  let sunk = 0
  if (bed) for (let k = 0; k < n; k++) if (Z.of[k] >= 0 && R.trap[Z.of[k]] && G.y[k] < 0.1 && G.wl[k] < 0.07) { G.y[k] = G.wl[k] - WADE - 0.5; sunk++ }
  if (sunk) { classify(G, E); relax(G, E, firm, { sweeps: 400 }); Z = zones(G); R = reach(G, Z, falls(G, Z), roots, links) }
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
