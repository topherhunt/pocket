// What is put right on a sector's solved ground before anything is built on it: the few places its rock was found not to hold (design/pocket/24-terrain-v18.md, Places put right). Three-free.
import { smoothstep } from '../v16/noise.js'
import { distances } from './grid.js'
import { RES, WADE, classify, relax } from './relief.js'
import { zones, falls, reach, reread } from './walk.js'
import { mouth } from './mouth.js'

const ROUND = 9, BANK = 4.5 // how far (m) about a bank the ground may move, and how far it is looked at
const RAMP = { fall: 0.5, least: 4, left: 3 } // ground steeper than this (rise over run) is a bank's; the least of it (m2) a bank to lay flatter has, and the most it may be left with
const PART = 16 // how far (m) about a meeting given up the ground may move
const GIVE = 6 // how far (m) about a bank its walls may give way
const EDGE = 2 // how far (m) about a slide given up the ground may move
const LEAN = { share: 0.4, near: 5, far: 12 } // the share of its contour a wall keeps within `near` metres of a 'lean', and all past `far`
const SHOAL = { deep: 0.3, flat: 6, fall: 0.3 } // how deep (m) a shoal lies within `flat` metres of its middle, and how fast its bed falls away past them (rise over run)
const CEDE = { near: 6, tall: 1.8 } // how far (m) about a 'cede', and how far over or under it, the ground goes with it
const RAISE = { by: 0.45, near: 5, far: 13 } // how much (m) a 'raise' lifts its room within `near` metres, fading out by `far`
const CLEAR = { up: 0.5, most: 4, to: [5, 34], bank: 5, slope: 0.2, dry: 0.2 } // a crossing from its lip to `most` metres down the river of a fall whose top stands more than `up` over its deck is behind the water or in it. It is moved to between so many metres (to) below that lip, the nearest first, where firm banks no more than `bank` metres past the water's edge stand `dry` over it and differ by no more than `slope` of the span
const WAY = { half: 1.5, most: 0.5, near: 5 } // half the width (m) of a ramp, the steepest it is laid (rise over run), and how far (m) about it the ground moves to meet it
const PLUG = 2 // how far (m) about a 'plug' its slide is filled in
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

/** The crossings `links`, with those behind a waterfall moved in front of it, between the same two places, or left out where nothing there would hold one (00-requirements.md, Crossings). */
function unveil(J, links) {
  const { G, Z } = J, { w, y, room, stream, slide } = G, { pts: p, falls: drops } = G.inland.river ?? { pts: [], falls: [] }, n = p.length / 4, run = [0]
  if (!drops?.length) return links
  for (let i = 1; i < n; i++) run[i] = run[i - 1] + Math.hypot(p[i * 4] - p[i * 4 - 4], p[i * 4 + 1] - p[i * 4 - 3])
  const near = (x, z) => { let b = 0, d = Infinity; for (let i = 0; i < n; i++) { const e = Math.hypot(p[i * 4] - x, p[i * 4 + 1] - z); if (e < d) { d = e; b = i } } return { i: b, d } }
  const lips = drops.map((f) => ({ s: run[near(f.x, f.z).i], top: f.top })), veiled = (s, deck) => lips.find((f) => s > f.s - 1 && s < f.s + CLEAR.most && f.top > deck + CLEAR.up)
  const over = (l) => { let best = null; for (let u = 0; u <= 1; u += 1 / 32) { const q = near(l.ax + (l.bx - l.ax) * u, l.az + (l.bz - l.az) * u); if (!(best?.d <= q.d)) best = { ...q, deck: l.ay + (l.by - l.ay) * u } } return best }
  return links.flatMap((l) => {
    if (l.kind === 'ladder' || l.kind === 'tunnel') return [l]
    const o = over(l), f = o.d < p[o.i * 4 + 3] && veiled(run[o.i], o.deck)
    if (!f) return [l]
    for (let i = o.i; i < n - 2; i++) {
      if (run[i] < f.s + CLEAR.to[0]) continue
      if (run[i] > f.s + CLEAR.to[1]) break
      const [x, z, lv, half] = p.slice(i * 4, i * 4 + 4), dx = p[i * 4 + 8] - p[i * 4 - 8], dz = p[i * 4 + 9] - p[i * 4 - 7], q = Math.hypot(dx, dz), at = (s) => Math.round((z + (dx / q) * s - G.z0) / RES) * w + Math.round((x - (dz / q) * s - G.x0) / RES)
      const bank = (side) => { for (let s = half; s <= half + CLEAR.bank; s += RES) { const k = at(side * s); if (room[k] >= 0 && !stream[k] && !slide[k] && y[k] > lv + CLEAR.dry && Z.of[k] >= 0 && [1, -1, w, -w].every((d) => room[k + d] === room[k])) return { k, s } } return null }, a = bank(-1), b = bank(1)
      if (!a || !b || veiled(run[i], Math.min(y[a.k], y[b.k])) || Math.abs(y[a.k] - y[b.k]) > CLEAR.slope * (a.s + b.s)) continue
      const [c, d] = Z.of[a.k] === Z.of[l.ka] && Z.of[b.k] === Z.of[l.kb] ? [a.k, b.k] : Z.of[b.k] === Z.of[l.ka] && Z.of[a.k] === Z.of[l.kb] ? [b.k, a.k] : []
      if (c === undefined) continue
      const px = (k) => [G.x0 + (k % w) * RES, G.z0 + Math.floor(k / w) * RES], [ax, az] = px(c), [bx, bz] = px(d)
      return [{ ...l, ax, ay: y[c], az, bx, by: y[d], bz, ka: c, kb: d, low: G.wl[c] > 0, water: Math.max(G.wl[c], G.wl[d]), sag: 0 }]
    }
    return []
  })
}

/** A solve as it was made, and its sector's AMENDS -> the same with those seen to; its arrays are changed. */
export function amend(J, list) {
  const { G } = J, links = [...J.links], { w, h, n } = G, free = new Uint8Array(n)
  const seats = new Set(J.R.root.filter((z) => z >= 0)), roots = [J.start]
  for (let k = 0; k < n; k++) if (seats.delete(J.Z.of[k])) roots.push(k)
  const about = (cells, r) => { const on = new Uint8Array(n); for (const k of cells) on[k] = 1; const { d } = distances(on, w, h); for (let k = 0; k < n; k++) if (d[k] <= (r / RES) ** 2) free[k] = 1 }
  const banks = [], parted = [], laid = new Uint8Array(n)
  for (const [what, x, z, toX, toZ] of list) {
    if (what === 'lean') continue
    if (what === 'slide') {
      const m = G.slides.find((s) => s.x === x && s.z === z)
      if (!m) throw new Error(`v19 amend: no slide at ${x},${z}`)
      about(uncut(G, m), EDGE)
    } else if (what === 'plug') {
      const c = Math.round((z - G.z0) / RES) * w + Math.round((x - G.x0) / RES), far = (k) => Math.hypot((k % w) - (c % w), Math.floor(k / w) - Math.floor(c / w)) * RES, on = []
      let to = -1
      for (let k = 0; k < n; k++) if (far(k) <= 2 * PLUG && G.room[k] >= 0) { if (!G.slide[k]) { if (to < 0 || far(k) < far(to)) to = k } else if (far(k) <= PLUG) on.push(k) }
      if (!on.length || to < 0) throw new Error(`v19 amend: no slide to fill in at ${x},${z}`)
      for (const k of on) { G.room[k] = G.room[to]; G.y[k] = G.y[to]; G.slide[k] = 0 }
      about(on, EDGE)
    } else if (what === 'crossing') {
      const i = links.findIndex((l) => Math.min(Math.hypot(l.ax - x, l.az - z), Math.hypot(l.bx - x, l.bz - z)) < 1)
      if (i < 0) throw new Error(`v19 amend: no crossing ends at ${x},${z}`)
      links.splice(i, 1)
    } else if (what === 'end') {
      const i = links.findIndex((l) => Math.min(Math.hypot(l.ax - x, l.az - z), Math.hypot(l.bx - x, l.bz - z)) < 1), l = links[i], k = Math.round((toZ - G.z0) / RES) * w + Math.round((toX - G.x0) / RES)
      if (!l) throw new Error(`v19 amend: no crossing ends at ${x},${z}`)
      const a = Math.hypot(l.ax - x, l.az - z) < 1, to = a ? { ax: toX, ay: G.y[k], az: toZ, ka: k } : { bx: toX, by: G.y[k], bz: toZ, kb: k }, m = { ...l, ...to }, long = (q) => Math.hypot(q.bx - q.ax, q.bz - q.az)
      if (J.Z.of[k] < 0 || J.Z.of[k] !== J.Z.of[a ? l.ka : l.kb] || G.stream[k] || G.slide[k]) throw new Error(`v19 amend: the end at ${x},${z} cannot stand at ${toX},${toZ}`)
      links[i] = { ...m, sag: l.sag * long(m) / long(l) }
    } else if (what === 'ramp') {
      const cell = (a, b) => Math.round((b - G.z0) / RES) * w + Math.round((a - G.x0) / RES), p = cell(x, z), q = cell(toX, toZ), long = Math.hypot(toX - x, toZ - z), from = G.y[p], rise = G.y[q] - from, on = []
      if (J.Z.of[p] < 0 || J.Z.of[q] < 0 || Math.abs(rise) > WAY.most * long) throw new Error(`v19 amend: no ramp from ${x},${z} to ${toX},${toZ}, ${rise.toFixed(1)} m up over ${long.toFixed(1)}`)
      for (let k = 0; k < n; k++) {
        const a = G.x0 + (k % w) * RES - x, b = G.z0 + Math.floor(k / w) * RES - z, t = (a * (toX - x) + b * (toZ - z)) / long, u = Math.min(long, Math.max(0, t))
        if (Math.hypot(a - (u * (toX - x)) / long, b - (u * (toZ - z)) / long) > WAY.half || G.room[k] < 0 || G.stream[k] || G.slide[k]) continue
        G.y[k] = from + (rise * u) / long; if (t < long) G.room[k] = G.room[p]; laid[k] = 1; on.push(k)
      }
      about(on, WAY.near)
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
  links.splice(0, links.length, ...unveil(J, links))
  const bed = mouth(G, RES)
  for (let k = 0; k < n; k++) if (G.stream[k] || G.y[k] < G.wl[k] - WADE) free[k] = 0 // water is drawn on its bed as it lies
  const held = new Uint8Array(n); for (const l of links) held[l.ka] = held[l.kb] = 1
  const { d } = distances(held, w, h), firm = Uint8Array.from(free, (v, k) => (v && !laid[k] && d[k] > (HOLD / RES) ** 2 && !G.slide[k] ? 0 : 1)), E = reread(G, J.E)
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
