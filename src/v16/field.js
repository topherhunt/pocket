// The v16 terrain as a signed field over a window of the plan: negative in the ground, positive in the air. Each room near a column is a prism (its footprint, up to its floor); the ground is their union. On the slabs layer the prisms stand plain. On the joined layer (layer 5, design/pocket/22-terrain-v16.md) a room's footprint is pushed in and out with depth below its floor (lean, strata, flutes, bulges, blocks, crags), so the ledges between rooms become battered, overhung, jagged rock: a lean stands a rim back at most RIMBACK and a face out at most FOOTOUT within HEAD of the floor at its foot, relief on a wall over WALL m runs full strength up to its lip, and a plumb corridor keeps every open border of the plan's graph as the slabs layer found it. Rock arches are added to that ground and tunnels cut from it. Design: design/pocket/11-terrain-v7.md, and 14-terrain-v9.md for the creases and the lean. Three-free.
import { noise2, noise3, cell2, hash2, clamp, lerp, smoothstep } from './noise.js'
import { exp } from './num.js'
import { NEAR, makeColumn, boreAt } from './column.js'

const BACK = 0.8, DIP = 2, LEVEL = 1

export const OMAX = 6.5 // the furthest (m) a face is ever pushed from its plan line; under plan.js REACH with room for the rounding
const LEAN = 0.95, HANG = -0.3, CONE = 0.7, FLARE = 0.97 // the most a face batters (46 degrees) and overhangs, the most its relief may stand out per metre below its rim (55, or the face's own lean where that is more), and the lie a flare curves out to at its foot (46)
const RIM = [0.12, 0.2], FOOT = [0.2, 0.3] // rounding radii where a face meets the floor above and below it, on the slabs and joined layers
const RIMBACK = 0.4, FOOTOUT = 0.4, HEAD = 2.2 // on the joined layer: the most (m) a rim stands back of its plan line, and a face stands out into the floor at its foot below HEAD m over it
const JUT = 0.45 // how much further (m) a face may stand out per metre over that headroom
const SPUR = [0.8, 4.5] // a ribbon's sides lie back: out (m) per metre down at its edge, and the furthest they go
const BED = 0.25 // the share of a bed's height that stands plain before it rounds into the next: near 1 the beds would be steps
const BELOW = 0.9 // how much further (m) a face may stand out per metre below a floor beside it: the face under the floor's level falls at 48 degrees at the least
const CRAG = [[40, 5, 224], [20, 3, 225], [9, 2.6, 217], [4.2, 1.6, 218], [1.9, 0.8, 219]] // crags: ridged rock, [wavelength, m, seed] per octave
const KEEN = 0.2 // a block or a crag stands out at most this share of its own size: steeper ones, summed, break a face into holes
const WALL = [3, 4.5], BITE = 2, GAP = 1, LOW = 0.25 // relief stands at full strength right up to the rim of a wall this tall (m), where crags bite into the rim BITE m at most, more with depth; lower ledges are walked, so their relief fades in below the rim and stands at most LOW m off the plan line; GAP: half the clear width (m) kept between two faces across a cleft
const DECK = [3, 8] // under a bridge's or an arch's end, faces stand plumb DECK[0] m down from its deck and break again by DECK[1]

// Per biome (world.js order). lean [mean, spread]: face travel per metre of depth, + batters, - overhangs, held between HANG and LEAN; a face leans about a point BACK of the way up it, so a batter mostly cuts its own rim back and leaves the floor at its foot. bulge [m, wavelength]. strata [m, mean band thickness, share of a wall's length that may go without]. flute [m, wavelength, creased]. block [m, size]. crag: m of crags at full ruggedness. bow [m, wavelength]: alcoves and prows in plan, the same at every height. bite [m, wavelength]: notches cut back into a rim, so a ledge's edge is jagged in plan and not its room's border. Each column's ruggedness (rug) and kind (blocky or cragged) scale these, so no two stretches of wall wear them alike.
export const STYLE = [
  { name: 'forest', lean: [0.4, 0.4], bulge: [2.0, 24], strata: [0.7, 3.2, 0.3], flute: [1.1, 11, 0], block: [0.65, 4.4], crag: 1, bow: [1.2, 40], bite: [1.6, 9] },
  { name: 'canyon', lean: [0.25, 0.6], bulge: [2.6, 34], strata: [1.7, 4.6, 1], flute: [1.5, 15, 0], block: [0.75, 5.5], crag: 1.2, bow: [2.8, 46], bite: [2.4, 13] },
  { name: 'jungle', lean: [0.12, 0.35], bulge: [2.4, 20], strata: [0.8, 6, 0.3], flute: [2.0, 6, 1], block: [0.6, 4.4], crag: 1.1, bow: [1, 30], bite: [1.3, 7] },
  { name: 'desert', lean: [0.35, 0.45], bulge: [2.2, 28], strata: [1.0, 5, 0.6], flute: [1.2, 14, 0], block: [0.8, 6.2], crag: 0.8, bow: [1.5, 52], bite: [2, 15] },
  { name: 'swamp', lean: [0.3, 0.25], bulge: [1.0, 20], strata: [0.4, 6, 0], flute: [0.7, 3.5, 1], block: [0.35, 4.4], crag: 0.5, bow: [0, 1], bite: [0, 1] },
  { name: 'snow', lean: [0.55, 0.3], bulge: [2.2, 24], strata: [1.0, 3.6, 0.3], flute: [2.0, 8, 1], block: [0.9, 5.5], crag: 1.3, bow: [0, 1], bite: [2.6, 7] },
]

const smax = (a, b, k) => { if (k < 1e-3) return Math.max(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25 }

/** R: { x0, z0, nx, nz, res }, a lattice window. Its points must lie on the world lattice of that res, so neighbouring windows agree. props: false leaves out the arches and tunnels, for reading the bare ground. */
export function makeField(plan, R, { props = true } = {}) {
  const { x0, z0, nx, nz, res } = R, n = nx * nz, S = plan.S, rB = plan.rooms.biome, rX = plan.rooms.cx, rZ = plan.rooms.cz, rTrail = plan.rooms.trail, RB = plan.rooms.n - plan.ribbons.length, refine = plan.layer === 'joined', rim = RIM[refine ? 1 : 0], foot = FOOT[refine ? 1 : 0]
  // Per column: its rooms (count, border distance u, floor f, style slot), the two biomes whose rock styles it uses (bu: how far off the second one's border lies), and those styles' lean and flute here.
  const cn = new Uint8Array(n), cu = new Float32Array(n * NEAR), cf = new Float32Array(n * NEAR), cs = new Uint8Array(n * NEAR), hard = new Uint8Array(n * NEAR), lq = new Float32Array(n * NEAR)
  const bio = new Uint8Array(n * 2), ln = new Float32Array(n * 2), fl = new Float32Array(n * 2), sa = new Float32Array(n * 2), shift = new Float32Array(n), back = new Float32Array(n * NEAR), rel = new Float32Array(n * NEAR), tall = new Float32Array(n * NEAR), loud = new Float32Array(n * NEAR), bank = new Float32Array(n * NEAR), surf = new Float32Array(n), bt = new Float32Array(n * 2), mouth = new Float32Array(n).fill(1), mouthY = new Float32Array(n), deck = new Float32Array(n).fill(1), deckY = new Float32Array(n).fill(1e9), rug = new Float32Array(n), kind = new Float32Array(n)
  const cr = new Int32Array(n * NEAR), ox = new Float32Array(n), oz = new Float32Array(n), own = new Int32Array(n), wet = new Float32Array(n), bu = new Float32Array(n).fill(1e9), bot = new Float32Array(n), top = new Float32Array(n), arch = new Int16Array(n).fill(-1), tun = new Int16Array(n).fill(-1), calm = new Float32Array(n).fill(1)
  const C = makeColumn()
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, x = x0 + i * res, z = z0 + j * res, o = k * NEAR
    plan.column(x, z, C)
    cn[k] = C.n; own[k] = C.r[0]; wet[k] = C.wet
    const bA = C.r[0] >= 0 ? rB[C.r[0]] : C.n > 1 ? rB[C.r[1]] : 0 // the sea takes the rock of the land beside it
    let bB = bA, lo = C.f[0], hi = C.f[0]
    for (let q = 0; q < C.n; q++) {
      const b = C.r[q] < 0 ? bA : rB[C.r[q]]
      if (b !== bA && bB === bA) { bB = b; bu[k] = C.u[q] }
      cr[o + q] = C.r[q]; cu[o + q] = C.u[q]; cf[o + q] = C.f[q]; cs[o + q] = b !== bA && b === bB ? 1 : 0; hard[o + q] = plan.rooms.rock[C.r[q]]
      if (C.u[q] < OMAX + 3.5) { lo = Math.min(lo, C.f[q]); hi = Math.max(hi, C.f[q]) }
    }
    bot[k] = lo; top[k] = hi + (hi > lo ? 1 : 0)
    bio[k * 2] = bA; bio[k * 2 + 1] = bB
    shift[k] = 4 * noise2(x / 160, z / 160, S + 204) + 0.03 * x + 0.015 * z
  }
  // Relief is laid on a face along its normal: a column reads its lean, flutes, bulges and blocks at the foot of the normal it stands on (ox, oz: the way there, to the border of its two nearest rooms, eased into the next room's border where that lies within 1 m of it), so none of them changes toward the face. Relief that did would lay a leaning face back to a slope that reads as ground. The normal is read off the lattice, which is why a window's outermost columns are not to be meshed.
  // side: at column kk, how much farther in room r1's border lies than room r0's. fall: its slope along one axis, against the w'th nearest room.
  const side = (kk, r0, r1) => { let a = NaN, b = NaN; for (let q = 0, oo = kk * NEAR; q < cn[kk]; q++) { if (cr[oo + q] === r0) a = cu[oo + q]; else if (cr[oo + q] === r1) b = cu[oo + q] } return b - a }
  const fall = (k, c, lo, hi, step, w) => { const a = lo ? side(k - step, cr[k * NEAR], cr[k * NEAR + w]) : NaN, b = hi ? side(k + step, cr[k * NEAR], cr[k * NEAR + w]) : NaN; return a === a && b === b ? (b - a) / (2 * res) : b === b ? (b - c) / res : a === a ? (c - a) / res : 0 }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, o = k * NEAR, m = cn[k]
    if (m < 2) continue
    let sw = 0
    for (let q = 1; q < m && cu[o + q] < cu[o + 1] + 1; q++) {
      const c = cu[o + q], gx = fall(k, c, i > 0, i < nx - 1, 1, q), gz = fall(k, c, j > 0, j < nz - 1, nx, q), g2 = gx * gx + gz * gz, w = 1 - (c - cu[o + 1]); sw += w
      if (g2 > 0.01) { const t = Math.min(c / g2, 2 * OMAX / Math.sqrt(g2)); ox[k] -= w * gx * t; oz[k] -= w * gz * t }
    }
    ox[k] /= sw; oz[k] /= sw
    const x = x0 + i * res + ox[k], z = z0 + j * res + oz[k], bA = bio[k * 2], bB = bio[k * 2 + 1]
    // rug: how rugged this stretch of wall is (0.35..1.8 of its style), kind: blocky (0) or cragged (1). Both wander on their own scales, so walls of one biome differ.
    rug[k] = lerp(0.35, 1.8, smoothstep(-0.45, 0.45, noise2(x / 150, z / 150, S + 220) + 0.45 * noise2(x / 47, z / 47, S + 221)))
    kind[k] = smoothstep(-0.3, 0.3, noise2(x / 115, z / 115, S + 222) + 0.3 * noise2(x / 38, z / 38, S + 223))
    const rr = 0.45 + 0.55 * rug[k]
    for (let s = 0; s < (bB === bA ? 1 : 2); s++) {
      const st = STYLE[s ? bB : bA], f = noise2(x / st.flute[1], z / st.flute[1], S + 202)
      ln[k * 2 + s] = clamp(st.lean[0] + st.lean[1] * (1.3 * noise2(x / 95, z / 95, S + 200) + 0.5 * noise2(x / 31, z / 31, S + 201)), HANG, LEAN)
      fl[k * 2 + s] = rr * st.flute[0] * (st.flute[2] ? 1 - 2.4 * Math.abs(f) : f * 1.4) * (0.55 + 0.45 * noise2(x / 60, z / 60, S + 203)) + st.bow[0] * 1.6 * noise2(x / st.bow[1], z / st.bow[1], S + 205)
      sa[k * 2 + s] = rr * st.strata[0] * lerp(1, 1.5 * smoothstep(-0.22, 0.22, noise2(x / 70, z / 70, S + 206)), st.strata[2])
      bt[k * 2 + s] = st.bite[0] && st.bite[0] * (Math.max(0, noise2(x / st.bite[1], z / st.bite[1], S + 213) - 0.08) + 0.35 * Math.max(0, noise2(x / (0.4 * st.bite[1]), z / (0.4 * st.bite[1]), S + 214)))
    }
    // A sea cliff is one of three along the shore: a straight drop, a jumble of rubble and buttresses down into the water (surf > 0), or an overlook whose rim overhangs the sea (surf < 0).
    let hang = 0
    for (let q = 0; q < m; q++) if (cr[o + q] < 0) { const v = noise2(x / 85, z / 85, S + 209), by = smoothstep(OMAX + 3.5, OMAX + 1, cu[o + q]); surf[k] = by * (smoothstep(0.04, 0.2, v) - smoothstep(-0.07, -0.22, v)); hang = Math.max(0, -surf[k]) }
    // How far each room's rim stands back: its lean over the height it stands above the lowest room near, and its notches. A trail keeps more of its width; natural rock has neither.
    for (let q = 0; q < m; q++) {
      const keep = cr[o + q] >= 0 && rTrail[cr[o + q]] ? 0.6 : 1
      lq[o + q] = hard[o + q] ? 0 : keep * lerp(ln[k * 2 + cs[o + q]], HANG, hang)
      // A rim stands back only where no room level with it lies near (lv: how far off their shared border lies), or a lower room behind two level ones would cut a slot between them.
      let h = 0, lv = 1e9
      for (let p = 0; p < m; p++) { h = Math.max(h, (cf[o + q] - cf[o + p]) * smoothstep(OMAX + 3.5, OMAX + 1, cu[o + p])); if (p !== q && Math.abs(cf[o + q] - cf[o + p]) < LEVEL) lv = Math.min(lv, cu[o + p] + cu[o + q]) }
      back[o + q] = hard[o + q] ? 0 : Math.min(RIMBACK, BACK * lq[o + q] * Math.min(h, 18) + keep * bt[k * 2 + cs[o + q]] * smoothstep(1.5, 4, h)) * smoothstep(1, OMAX + 2, lv)
      // tall: the wall's height. bank: the height of a bank of rubble at its foot, which only a sea cliff keeps, since a bank on land would be ground to walk that the slabs layer never had.
      tall[o + q] = h; bank[o + q] = hard[o + q] ? 0 : Math.max(0, surf[k]) * Math.min(0.85 * h, 5.8)
      // loud: how much of the relief this floor's nearest ledge down may carry. A ledge low enough to climb or drop keeps within LOW of its plan line, or the relief would move its height into a forbidden band, also where a cliff stands near. A ledge's distance is taken from the rim, not from this point, or the relief would swell again further out, with no rock behind it.
      let st = 1e9
      for (let p = 0; p < m; p++) { const dh = cf[o + q] - cf[o + p]; if (dh > 0.1) st = Math.min(st, dh + 6 * smoothstep(0.5, 0.1, dh) + 4 * smoothstep(1, OMAX + 3.5, cu[o + p] - cu[o + q])) }
      loud[o + q] = smoothstep(WALL[0], WALL[1], st); back[o + q] *= loud[o + q]; lq[o + q] *= loud[o + q]
      let near = 1e9
      for (let p = 0; p < m; p++) if (p !== q) near = Math.min(near, cu[o + p])
      rel[o + q] = cu[o + q] - near
    }
  }

  const x1 = x0 + nx * res, z1 = z0 + nz * res
  const near = (o, pad) => Math.max(o.ax, o.bx) > x0 - pad && Math.min(o.ax, o.bx) < x1 + pad && Math.max(o.az, o.bz) > z0 - pad && Math.min(o.az, o.bz) < z1 + pad
  const strip = (o, end, half, fn) => {
    const pad = end + half
    for (let j = Math.max(0, Math.floor((Math.min(o.az, o.bz) - z0 - pad) / res)); j <= Math.min(nz - 1, Math.ceil((Math.max(o.az, o.bz) - z0 + pad) / res)); j++) {
      for (let i = Math.max(0, Math.floor((Math.min(o.ax, o.bx) - x0 - pad) / res)); i <= Math.min(nx - 1, Math.ceil((Math.max(o.ax, o.bx) - x0 + pad) / res)); i++) {
        const px = x0 + i * res - o.ax, pz = z0 + j * res - o.az, t = px * o.dx + pz * o.dz, l = pz * o.dx - px * o.dz
        if (t >= -end && t <= o.len + end && Math.abs(l) <= half) fn(j * nx + i, t, l)
      }
    }
  }
  // Faces stand plumb on their plan line about a ladder, the two ends of a bridge or an arch, and a tunnel mouth: calm falls to 0 there. Over a mouth they do so only as high as mouthY, and lean and break as the rest of their wall does above it; under a deck's end only from deckY down DECK[0] m, breaking again by DECK[1] m, so a chasm's walls stay rough below its bridges.
  const O = [0, 0, 0, 0]
  const plumb = (x, z, r0, r1, into = calm, y = 0) => {
    for (let j = Math.max(0, Math.floor((z - r1 - z0) / res)); j <= Math.min(nz - 1, Math.ceil((z + r1 - z0) / res)); j++) for (let i = Math.max(0, Math.floor((x - r1 - x0) / res)); i <= Math.min(nx - 1, Math.ceil((x + r1 - x0) / res)); i++) {
      const k = j * nx + i
      into[k] = Math.min(into[k], smoothstep(r0, r1, Math.hypot(x0 + i * res - x, z0 + j * res - z)))
      if (into === mouth && into[k] < 1) mouthY[k] = Math.max(mouthY[k], y)
      if (into === deck && into[k] < 1) deckY[k] = Math.min(deckY[k], y)
    }
  }
  for (const L of plan.ladders) plumb(L.x, L.z, 2, 7)
  for (const b of [...plan.bridges, ...plan.arches]) { plumb(b.ax, b.az, b.w / 2 + 2, b.w / 2 + 6, deck, b.ay); plumb(b.bx, b.bz, b.w / 2 + 2, b.w / 2 + 6, deck, b.by) }
  // An open border keeps a corridor across it at its gate (22-terrain-v16.md, The graph): faces stand plumb and carry no relief there, so layer 5 never shuts a way the plan opened.
  for (const p of plan.pairs) if (p.open && p.via !== 'ladder' && (p.via !== 'water' || p.ford)) plumb(p.s[p.at * 2], p.s[p.at * 2 + 1], 2.5, 6)
  for (const [x, z] of plan.quiet) plumb(x, z, 3, 6.5) // and where the bake found it pinching a way (scripts/v16-ledges.mjs, heal)
  // A ribbon runs through faces: they carry no relief along it, so crags and batters never block it. free: calm without that, for the ribbons' own sides.
  const free = calm.slice()
  for (const B of plan.ribbons) if (B.x0 < x1 + 8 && B.x1 > x0 - 8 && B.z0 < z1 + 8 && B.z1 > z0 - 8) for (let t = 0; t < B.line.length; t += 6) plumb(B.line[t], B.line[t + 2], Math.max(...B.half) + 1, Math.max(...B.half) + 4)
  for (const t of plan.tunnels) { plumb(t.ax, t.az, boreAt(t, 0, O)[2] + 1, O[2] + 5, mouth, t.ay + O[3] + 2); plumb(t.bx, t.bz, boreAt(t, 1, O)[2] + 1, O[2] + 5, mouth, t.by + O[3] + 2) }
  // A column in the margins of two tunnels (or two arches) goes to the one whose axis is nearer.
  const off = new Float32Array(n)
  const claim = (list, ti, k, l) => { if (list[k] >= 0 && Math.abs(l) >= off[k]) return false; list[k] = ti; off[k] = Math.abs(l); return true }

  // Tunnels through the window, where the lattice is fine enough to hold one: per column the tunnel below, and room for it in the column's span of heights.
  const tuns = props && res <= 2 ? plan.tunnels.filter((t) => near(t, 20)) : []
  /** Tunnel t's section at a point `along` its axis: O = [centre line's offset, floor height, half-width, height]. Past a mouth the floor climbs, so the cut never trenches the ground outside. */
  const section = (t, along) => {
    const q = clamp(along / t.len, 0, 1), ri = q * 12, r0 = Math.min(11, Math.floor(ri))
    boreAt(t, q, O)
    O[1] += lerp(t.ay, t.by, q) + 0.45 * Math.max(0, -along, along - t.len)
    O[3] = clamp(O[3], 3.4, Math.max(3.4, lerp(t.roof[r0], t.roof[r0 + 1], ri - r0) - 1.1))
    return O
  }
  tuns.forEach((t, ti) => strip(t, t.end + res, t.amp + 6.3 + res, (k, along, l) => { if (claim(tun, ti, k, l)) bot[k] = Math.min(bot[k], section(t, along)[1] - 1.5) }))
  function tunnelAt(t, x, y, z) {
    const px = x - t.ax, pz = z - t.az, along = px * t.dx + pz * t.dz
    section(t, along)
    const lat = pz * t.dx - px * t.dz - O[0]
    return Math.max((Math.hypot(lat / O[2], Math.max(y - O[1], 0) / O[3]) - 1) * Math.min(O[2], O[3]) + 0.4 * noise3(x / 3.1, y / 3.1, z / 3.1, S + 240), O[1] - y, Math.abs(along - t.len / 2) - t.len / 2 - t.end)
  }
  /** 0..1: how far inside a tunnel the point (x, y, z) of column k lies. */
  function cave(k, x, y, z) {
    if (tun[k] < 0) return 0
    const t = tuns[tun[k]], px = x - t.ax, pz = z - t.az, along = px * t.dx + pz * t.dz
    section(t, along)
    return y > O[1] - 0.7 && y < O[1] + O[3] + 1.5 && Math.abs(pz * t.dx - px * t.dz - O[0]) < O[2] + 1.5 ? smoothstep(-2, 1.5, Math.min(along, t.len - along)) : 0
  }

  // Rock arches crossing the window: per column the arch overhead, and room for it in the column's span of heights. An arch is a humped deck over an underside that springs from the two walls (rise) to a crown mid thick.
  const arches = (props ? plan.arches : []).filter((a) => near(a, 12)).map((a) => {
    const dx = a.bx - a.ax, dz = a.bz - a.az, len = Math.hypot(dx, dz)
    return { ...a, dx: dx / len, dz: dz / len, len, end: 3.5, hump: 0.045 * len, mid: 1.3 + 0.025 * len }
  })
  function archAt(a, x, y, z) {
    const px = x - a.ax, pz = z - a.az, t = px * a.dx + pz * a.dz, l = Math.abs(px * a.dz - pz * a.dx), q = clamp(t / a.len, 0, 1), c = (2 * q - 1) ** 2
    const yt = lerp(a.ay, a.by, q) + a.hump * (1 - c), thick = a.mid + a.rise * (1 - Math.sqrt(1 - c)) + 0.5 * noise3(x / 5, y / 5, z / 5, S + 230)
    const hw = a.w * (1 + 0.5 * c) + 0.35 * noise3(x / 6, y / 4, z / 6, S + 231)
    return Math.max(smax(smax(y - yt, yt - thick - y, 0.5), l - hw, 0.7), Math.max(-t, t - a.len) - a.end)
  }
  arches.forEach((a, ai) => strip(a, a.end + res, a.w * 1.5 + 1.5 + res, (k, along, l) => {
    if (!claim(arch, ai, k, l)) return
    bot[k] = Math.min(bot[k], Math.min(a.ay, a.by) - a.mid - a.rise - 2); top[k] = Math.max(top[k], Math.max(a.ay, a.by) + a.hump + 1.5)
  }))

  // Blocks: upright columns cut into courses (each column's of its own height, from half to one and a half of the mean), each block pushed its own amount, with a crease between neighbours. No block has a level top once the courses dip (see dy). An octave runs only where the mesh can hold it (two cells per block).
  const octaves = STYLE.map((st) => [[st.block[0], st.block[1]], [st.block[0] * 0.55, st.block[1] / 2.2], [st.block[0] * 0.32, st.block[1] / 4.4]].filter((o) => res * 2 <= o[1]))
  function blocks(b, x, y, z, g) {
    let v = 0
    for (const [amp, q] of octaves[b]) {
      const c = cell2(x / q, z / q, S + 211), t = y / (q * (0.4 + 0.8 * (((c[2] >>> 8) & 255) / 255))) + (c[2] & 255) / 255, i = Math.floor(t), f = t - i
      v += Math.min(g * amp, KEEN * q) * ((hash2(i, c[2] & 65535, S + 212) & 1023) / 511.5 - 1) * Math.min(smoothstep(0.03, 0.22, c[1] - c[0]), smoothstep(0, 0.07, Math.min(f, 1 - f)))
    }
    return v
  }
  // Crags: ridged rock, sharp where it stands out and rounded where it is cut in, stretched a little up the face. Strongest on battered faces, which plain relief leaves smooth.
  const crags = CRAG.filter((o) => res * 2 <= o[0])
  function crag(x, y, z, cg) {
    let v = 0
    for (const [w, amp, sd] of crags) v += Math.min(cg * amp, KEEN * w) * 2 * (0.42 - Math.abs(noise3(x / w, y / (0.75 * w), z / w, S + sd)))
    return v
  }
  // Beds of uneven thickness: each band's edge is thrown up to 0.42 of the mean off its even place.
  const bed = (i, b) => i + 0.84 * (hash2(i, b, S + 208) / 4294967296 - 0.5)
  function strata(st, b, ys) {
    const t = ys / st.strata[1], i = Math.floor(t), j = t < bed(i, b) ? i - 1 : t >= bed(i + 1, b) ? i + 1 : i, lo = bed(j, b), w = smoothstep(BED, 1, (t - lo) / (bed(j + 1, b) - lo))
    return lerp(hash2(j, b, S), hash2(j + 1, b, S), w) / 2147483648 - 1
  }

  // The sea's border at a cliff's foot: buttresses standing out from the plan line, each to its own height and reach with its top falling away at CONE, and slots cut back into the cliff between some. jumble (0..1): more of them, smaller and further out.
  function seaFoot(x, y, z, jumble) {
    const size = 9 - 4 * jumble, c = cell2(x / size, z / size, S + 250), crease = smoothstep(0.04, 0.3, c[1] - c[0]), h = hash2(c[2] & 65535, 1, S + 251), pick = h & 255
    if (pick > 208 + 30 * jumble) return -2 * crease
    if (pick > 140 + 60 * jumble) return 0
    return crease * Math.min((0.8 + 2.2 * (((h >>> 8) & 255) / 255)) * (1 + 0.45 * jumble), CONE * Math.max(0, 1.5 + (11 - 5 * jumble) * (((h >>> 16) & 255) / 255) ** 2 - y))
  }

  const q = new Float64Array(NEAR), e = new Float64Array(NEAR), tm = new Float64Array(NEAR), dy = new Float64Array(NEAR), pu = new Float64Array(NEAR), lim = new Float64Array(NEAR), G = [0, 0]
  /** The field at lattice column k of the window, at the point (x, y, z) (which may lie off the column, within a cell or so). */
  function at(k, x, y, z) {
    const m = cn[k], o = k * NEAR, still = calm[k] * (mouth[k] < 1 ? lerp(mouth[k], 1, smoothstep(mouthY[k], mouthY[k] + 5, y)) : 1) * (deck[k] < 1 ? lerp(deck[k], 1, smoothstep(deckY[k] - DECK[0], deckY[k] - DECK[1], y)) : 1), fx = x + ox[k], fz = z + oz[k]
    let d = y - cf[o]
    if (m > 1) {
      // q: each room's border distance with its face pushed; a room seen from another stands back by its depth below its own floor, so no face is cut between two rooms that are both rock at this height.
      let got = 0, q1 = 1e9, q2 = 1e9
      for (let i = 0; i < m; i++) {
        const t = cf[o + i] - y
        e[i] = 0; q[i] = cu[o + i]
        if (t > 0 && refine && cr[o + i] >= RB) {
          pu[i] = SPUR[1] * (1 - exp((-SPUR[0] * t * (1 + 0.5 * noise3(x / 5, y / 4, z / 5, S + 241))) / SPUR[1])); q[i] -= free[k] * pu[i]
        } else if (t > 0 && refine) {
          const s = cs[o + i], b = bio[k * 2 + s], st = STYLE[b]
          if (!(got & (1 << s))) { got |= 1 << s; G[s] = fl[k * 2 + s] + (0.45 + 0.55 * rug[k]) * st.bulge[0] * noise3(fx / st.bulge[1], y / (st.bulge[1] * 2), fz / st.bulge[1], S + 210) }
          e[i] = Math.max(smoothstep(0, 2.2, t), smoothstep(WALL[0], WALL[1], tall[o + i]))
          // lim: no relief stands further out than CONE of its depth below the rim. The beds and blocks of a face dip outward from it (dy: how far a layer has dropped by this point, reckoned from the rim's line so a ledge is no flatter on a battered or bulging face), so a ledge left where one juts past the one above is too steep to stand on.
          // A sea cliff's bank of rubble is a flare (16-terrain-v11.md, Canyon): over its height the face curves out from its own lean to FLARE at the foot. A banked wall of 12 m or more flares so part way down as well, and stands plumb again under that.
          const lean = lq[o + i] * Math.min(t, 18), bk = bank[o + i], mid = bk > 0 && tall[o + i] >= 12 ? Math.min(0.2 * tall[o + i], 4) : 0
          const heap = bk > 0 ? Math.max(0, FLARE - lq[o + i]) * (clamp(t - tall[o + i] + bk, 0, bk) ** 2 / (2 * bk) + (mid ? clamp(t - 0.42 * tall[o + i] + mid, 0, mid) ** 2 / (2 * mid) : 0)) : 0
          // Every lower floor near keeps a face off the headroom over it. What it allows grows by the metre, with height over that headroom, with depth under the floor and with distance from it, and never switches: a limit that jumped at a floor's height would cut a tread into each wall about it.
          let cap = OMAX
          for (let p = 0; p < m; p++) if (p !== i && cf[o + p] < cf[o + i]) cap = Math.min(cap, FOOTOUT + JUT * Math.max(0, y - cf[o + p] - HEAD) + CONE * cu[o + p] + BELOW * Math.max(0, cf[o + p] - y))
          lim[i] = Math.min(cap, Math.max(CONE, lq[o + i]) * t - back[o + i])
          // Across a cleft, two faces pushing out at the same height would fuse into a bridge the plan never made: each takes at most half the gap (cu + cu of the wall opposite, whose room lies on the far side of this point) less GAP.
          const ri = cr[o + i]
          if (ri >= 0) for (let p = 0; p < m; p++) { const rp = cr[o + p]; if (p !== i && rp >= 0 && (rX[ri] - x) * (rX[rp] - x) + (rZ[ri] - z) * (rZ[rp] - z) < 0) lim[i] = Math.min(lim[i], Math.max(0, (cu[o + i] + cu[o + p]) / 2 - GAP) + CONE * Math.max(0, y - cf[o + p]) + 2 * Math.max(0, -rel[o + i])) }
          const out = lerp(LOW, OMAX, loud[o + i])
          lim[i] = Math.min(lim[i], out)
          const base = Math.max(-out, Math.min(e[i] * G[s] + lean - back[o + i] + heap, lim[i]))
          dy[i] = DIP * (rel[o + i] + back[o + i])
          pu[i] = Math.max(-out, Math.min(base + e[i] * sa[k * 2 + s] * strata(st, b, y + shift[k] + dy[i]), lim[i]))
          q[i] -= still * (pu[i])
        } else if (cr[o + i] < 0 && refine) q[i] += still * seaFoot(fx, y, fz, Math.max(0, surf[k]))
        if (q[i] < q1) { q2 = q1; q1 = q[i] } else if (q[i] < q2) q2 = q[i]
      }
      // The blocks and crags cost the most, and matter only where two rooms' pushed borders pass close.
      if (refine && q2 - q1 < 6 && still > 0) {
        const rg = rug[k], kd = kind[k]
        for (let i = 0; i < m; i++) {
          if (e[i] <= 0) continue
          const b = bio[k * 2 + cs[o + i]], cg = STYLE[b].crag * rg * (0.25 + 0.75 * kd) * (0.7 + 0.6 * clamp(lq[o + i], 0, 1))
          const blk = blocks(b, fx, y + dy[i], fz, rg * (1.25 - 0.85 * kd) * (bank[o + i] > 0 ? 1 + 1.3 * clamp((cf[o + i] - y - tall[o + i] + bank[o + i]) / 2, 0, 1) : 1))
          const cv = cg > 0.05 ? Math.max(crag(fx, y, fz, cg), -BITE - 0.5 * (cf[o + i] - y)) : 0
          const push = Math.max(-lerp(LOW, OMAX, loud[o + i]), Math.min(pu[i] + e[i] * (blk + cv), lim[i]))
          q[i] = cu[o + i] - still * push
        }
      }
      let o1 = 1e9, o2 = 1e9, i1 = -1, i2 = -1
      for (let i = 0; i < m; i++) {
        const v = q[i] + Math.max(0, cf[o + i] - y)
        if (v < o1) { o2 = o1; i2 = i1; o1 = v; i1 = i } else if (v < o2) { o2 = v; i2 = i }
      }
      let a = 0
      d = 1e9
      for (let i = 0; i < m; i++) {
        const j = i === i1 ? i2 : i1, phi = q[i] - (i === i1 ? o2 : o1), tall = cf[o + i] - cf[o + j]
        tm[i] = smax(y - cf[o + i], phi, tall > 0 && !hard[o + i] ? Math.min(refine && cr[o + i] >= RB ? 4 * rim : rim, tall * 0.5) : 0)
        if (tm[i] < d) { d = tm[i]; a = i }
      }
      // A fillet where the lowest term meets another across a difference in floor height: the foot of a cliff.
      let fil = 0
      for (let j = 0; j < m; j++) {
        if (j === a || hard[o + j] || hard[o + a]) continue
        const kk = Math.min(foot, 0.6 * Math.abs(cf[o + j] - cf[o + a]))
        if (kk < 1e-3) continue
        const h = Math.max(kk - (tm[j] - d), 0) / kk
        fil = Math.max(fil, h * h * kk * 0.25)
      }
      d -= fil
    }
    if (arch[k] >= 0) {
      const s = archAt(arches[arch[k]], x, y, z), h = Math.max(1 - Math.abs(d - s), 0)
      d = Math.min(d, s) - h * h * 0.25
    }
    if (tun[k] >= 0) d = Math.max(d, -tunnelAt(tuns[tun[k]], x, y, z))
    return d
  }

  /** The field anywhere in the window, from the nearest lattice column. */
  function field(x, y, z) {
    const i = clamp(Math.round((x - x0) / res), 0, nx - 1), j = clamp(Math.round((z - z0) / res), 0, nz - 1)
    return at(j * nx + i, x, y, z)
  }

  return { plan, R, at, field, cave, bot, top, own, cn, wet, bio, bu, shift, cf }
}
