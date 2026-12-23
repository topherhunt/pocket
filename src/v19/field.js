// The v19 rock as a signed field over the solved relief (design/pocket/23-terrain-v17.md): negative in the ground, positive in the air. Floors are the relief's own, untouched; a ledge is a face standing on its border, smoothed from the grid's stairs into a line; and a wall's face is pushed in and out with depth (faces.js), never so far that the ways above and below it close. Three-free.
import { clamp, smoothstep } from '../v16/noise.js'
import { RES, OUT } from './relief.js'
import { distances } from './grid.js'
import { push, most } from './faces.js'
import { makeBuilt } from './built.js'
import { KNOTS } from './profiles.js'

const WALL = 2.6 // a step over this (m) is dressed as a wall
const REACH = 1.1 // how far (m) past its furthest push a wall is felt
const STEP = [0.25, 1.4] // the least step drawn as a face and not as a slope, and how far off it is felt (m)
const TREAD = 0.45 // the least step (m) within a room drawn as one
const HALF_WAY = 1.35, LEAST = 0.3 // half the corridor (m) no push may enter, and the push a wall has anywhere
const CALM = [2, 5, 0.15] // a wall's foot or rim is quiet this near (m) a link's end, and full again this far off; the share of its push left there
const PLUMB = [1, 5] // a wall this near (m) a slide or its kerb stands plumb and smooth, so nothing eats the rock that keeps a body on it, and has its full push again this far off
const NARROW = 4.5 // a way between rooms narrower than this (m) has quiet walls
const DROP = 1.6 // the least drop (m) nobody climbs back up
export const F = 15 // floats per wall record: distance past the face (m, negative in the rock), rim, foot, way out x, z, room to push out, room to push in, the share of that left near its foot and near its rim, its planned contour (profiles.js), and the share of its roughness kept (v19-form.mjs)

const W = 14 // those of them dress() works out

const shared = (T, n) => new T(new SharedArrayBuffer(n * T.BYTES_PER_ELEMENT))

/**
 * The walls and steps of a solved ground, as records per cell. Returns plain typed arrays on shared memory (and the links), to hand to workers: makeField below builds the field from it.
 * over[k], under[k]: the record of the wall whose foot cell k stands at, and of the one it stands on top of, or -1. step[k]: the record of the step beside it.
 */
export function dress(solved) {
  const { G, E, links } = solved, { w, h, n, y, room, bend } = G
  // Every border the field draws: the ledges, the rooms' edges along the seabed and the plan's end, and the steps within a room.
  const A = [...E.a], B = [...E.b]
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const k = j * w + i; for (const l of [k + 1, k + w]) if (room[k] >= 0 !== room[l] >= 0 || (room[k] === room[l] && room[k] >= 0 && Math.abs(y[k] - y[l]) > TREAD && !G.slide[k])) { A.push(k); B.push(l) } }
  const m = A.length, up = new Int32Array(m), dn = new Int32Array(m), mx = new Float32Array(m), mz = new Float32Array(m), tall = new Float32Array(m)
  for (let e = 0; e < m; e++) { const a = A[e], b = B[e], hi = y[a] >= y[b]; up[e] = hi ? a : b; dn[e] = hi ? b : a; tall[e] = y[up[e]] - y[dn[e]]; mx[e] = ((a % w) + (b % w)) / 2; mz[e] = (Math.floor(a / w) + Math.floor(b / w)) / 2 }
  // Each border point moves to the middle of its neighbours on the same side, which takes the stairs out of the line; its normal is the mean of theirs.
  const B2 = 4, bw = Math.ceil(w / B2) + 2, cell = new Map(), key = (x, z) => Math.floor(z / B2) * bw + Math.floor(x / B2)
  for (let e = 0; e < m; e++) { if (tall[e] < STEP[0]) continue; const c = key(mx[e], mz[e]); if (!cell.has(c)) cell.set(c, []); cell.get(c).push(e) }
  const X = new Float32Array(m), Z = new Float32Array(m), NX = new Float32Array(m), NZ = new Float32Array(m)
  for (const list of cell.values()) for (const e of list) {
    let sx = 0, sz = 0, sw = 0, nx = 0, nz = 0
    const wall = tall[e] > WALL
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) for (const f of cell.get(key(mx[e], mz[e]) + v * bw + u) ?? []) {
      const dx = mx[f] - mx[e], dz = mz[f] - mz[e], d = dx * dx + dz * dz
      if (d > 14 || tall[f] > WALL !== wall || Math.abs(y[up[f]] - y[up[e]]) > 1.6) continue
      const ox = (dn[f] % w) - (up[f] % w), oz = Math.floor(dn[f] / w) - Math.floor(up[f] / w), g = Math.exp(-d / 6)
      nx += ox * g; nz += oz * g
      if (d <= 5) { const t = Math.exp(-d / 2.5); sx += mx[f] * t; sz += mz[f] * t; sw += t }
    }
    const l = Math.hypot(nx, nz)
    if (l < 1e-3) { nx = (dn[e] % w) - (up[e] % w); nz = Math.floor(dn[e] / w) - Math.floor(up[e] / w) } else { nx /= l; nz /= l }
    X[e] = sx / sw; Z[e] = sz / sw; NX[e] = nx; NZ[e] = nz
  }

  // How far each wall may be pushed: half of what the floor beside it leaves over the corridor, measured across it from the wall, and evened out along the wall.
  const across = (k, nx, nz, T) => {
    let best = Math.max(12, 2 * (most(T) + HALF_WAY))
    for (const t of [-0.45, 0, 0.45]) {
      const c = Math.cos(t), s = Math.sin(t), dx = nx * c - nz * s, dz = nx * s + nz * c, i0 = k % w, j0 = Math.floor(k / w)
      let was = y[k]
      for (let q = 1; q * RES < best; q++) { const i = Math.round(i0 + dx * q), j = Math.round(j0 + dz * q); if (i < 0 || j < 0 || i >= w || j >= h) break; const v = y[j * w + i]; if (Math.abs(v - was) > 1) { best = q * RES; break } was = v }
    }
    return Math.max(LEAST, best / 2 - HALF_WAY)
  }
  const calm = new Float32Array(n).fill(1), hush = (x, z, r0 = CALM[0], r1 = CALM[1]) => { const ci = (x - G.x0) / RES, cj = (z - G.z0) / RES, R = Math.ceil(r1 / RES); for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const i = Math.round(ci) + a, j = Math.round(cj) + b; if (i < 0 || j < 0 || i >= w || j >= h) continue; const d = Math.hypot(i - ci, j - cj) * RES, k = j * w + i; calm[k] = Math.min(calm[k], smoothstep(r0, r1, d)) } }
  for (const l of links) { hush(l.ax, l.az); hush(l.bx, l.bz) }
  // So is it where two rooms are joined by a narrow way only.
  const way = new Map(), low = (e) => tall[e] < 1
  for (let e = 0; e < E.n; e++) { if (!low(e)) continue; let c = 1; for (let p = E.near.at[e]; p < E.near.at[e + 1]; p++) if (low(E.near.list[p])) c++; const id = room[A[e]] * G.count + room[B[e]], v = way.get(id); if (!v || c > v.c) way.set(id, { c, e }) }
  for (const { c, e } of way.values()) if (c < NARROW / RES) hush(mx[e] * RES + G.x0, mz[e] * RES + G.z0)
  // And where a wall meets a drop, whose foot its rubble would make a step of.
  for (let e = 0; e < m; e++) if (tall[e] > DROP && tall[e] <= WALL) hush(mx[e] * RES + G.x0, mz[e] * RES + G.z0, 1, 2.5)
  const room1 = new Float32Array(m), room2 = new Float32Array(m), out = new Float32Array(m), inn = new Float32Array(m)
  for (let e = 0; e < m; e++) if (tall[e] > WALL) { room1[e] = across(dn[e], NX[e], NZ[e], tall[e]); room2[e] = across(up[e], -NX[e], -NZ[e], tall[e]) }
  for (const list of cell.values()) for (const e of list) {
    if (tall[e] <= WALL) continue
    let a = 0, b = 0, la = 99, lb = 99, c = 0
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) for (const f of cell.get(key(mx[e], mz[e]) + v * bw + u) ?? []) { if (tall[f] <= WALL || (mx[f] - mx[e]) ** 2 + (mz[f] - mz[e]) ** 2 > 16) continue; a += room1[f]; b += room2[f]; la = Math.min(la, room1[f]); lb = Math.min(lb, room2[f]); c++ }
    out[e] = (a / c + la) / 2; inn[e] = (b / c + lb) / 2
  }

  // Each cell takes the mean of the walls near it, the nearest counting most by far: a smooth distance across the line, and the floor on the far side.
  const over = shared(Int32Array, n).fill(-1), under = shared(Int32Array, n).fill(-1), step = shared(Int32Array, n).fill(-1)
  const pass = (idx, wants, reach, rec) => {
    const sum = []
    for (const list of cell.values()) for (const e of list) {
      if (!wants(e)) continue
      const ci = Math.round(X[e]), cj = Math.round(Z[e]), R = Math.ceil(reach(e) / RES), yu = y[up[e]], yd = y[dn[e]], b5 = dn[e] * KNOTS
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) {
        const i = ci + a, j = cj + b
        if (i < 0 || j < 0 || i >= w || j >= h) continue
        const dx = i - X[e], dz = j - Z[e], d2 = dx * dx + dz * dz, k = j * w + i
        if (d2 > R * R) continue
        const side = rec(k, yu, yd)
        if (side < 0) continue
        // Near the line the distance is read across it; further off, to the point, which keeps corners round.
        const plane = dx * NX[e] + dz * NZ[e], s = d2 < 6 ? plane : Math.sign(plane) * Math.sqrt(d2)
        // No wall reaches the ground behind it across a gully or round a corner.
        if (idx.length > 1 && (side ? s : -s) > 2.5) continue
        let o = idx[side][k]
        if (o < 0) { o = idx[side][k] = sum.length / (W + 1); for (let q = 0; q <= W; q++) sum.push(0) }
        const g = 1 / (d2 + 0.4) ** 3, p = o * (W + 1)
        sum[p] += g * s * RES; sum[p + 1] += g * yu; sum[p + 2] += g * yd; sum[p + 3] += g * NX[e]; sum[p + 4] += g * NZ[e]; sum[p + 5] += g * out[e]; sum[p + 6] += g * inn[e]; sum[p + 7] += g * Math.max(CALM[2], calm[dn[e]]); sum[p + 8] += g * Math.max(CALM[2], calm[up[e]]); for (let q = 0; q < KNOTS; q++) sum[p + 9 + q] += g * (tall[e] > WALL ? bend[b5 + q] : 0); sum[p + W] += g
      }
    }
    const c = sum.length / (W + 1), r = shared(Float32Array, c * F)
    for (let q = 0; q < c; q++) { const g = sum[q * (W + 1) + W]; for (let t = 0; t < W; t++) r[q * F + t] = sum[q * (W + 1) + t] / g; const l = Math.hypot(r[q * F + 3], r[q * F + 4]) || 1; r[q * F + 3] /= l; r[q * F + 4] /= l; r[q * F + 14] = 1 }
    return r
  }
  const walls = pass([over, under], (e) => tall[e] > WALL, (e) => { let r = most(tall[e]); for (let q = 0; q < KNOTS; q++) r = Math.max(r, Math.abs(bend[dn[e] * KNOTS + q])); return r + REACH }, (k, yu, yd) => { const v = y[k], half = Math.min(3, (yu - yd) / 2); return yu - v > WALL && v > yd - 2.5 && v < yd + half ? 0 : v - yd > WALL && v < yu + 2.5 && v > yu - half ? 1 : -1 })
  const { d: off } = distances(G.slide, w, h)
  for (let k = 0; k < n; k++) if (off[k] < (PLUMB[1] / RES) ** 2) for (const o of [over[k], under[k]]) if (o >= 0) { const f = smoothstep(...PLUMB, Math.sqrt(off[k]) * RES); for (let t = 9; t < F; t++) walls[o * F + t] *= f }
  const steps = pass([step], (e) => tall[e] <= WALL, () => STEP[1], (k, yu, yd) => (y[k] > yd - 1.2 && y[k] < yu + 1.2 ? 0 : -1))
  const Y = shared(Float32Array, n), bio = shared(Uint8Array, n), kind = shared(Uint8Array, n), wl = shared(Float32Array, n)
  Y.set(y); wl.set(G.wl)
  // kind: 0 a room, 1 the seabed, 2 a slide, 3 past the plan.
  for (let k = 0; k < n; k++) { bio[k] = room[k] >= 0 ? G.biome[room[k]] : 255; kind[k] = room[k] === OUT ? 3 : room[k] < 0 ? 1 : G.slide[k] ? 2 : 0 }
  // The heights between which each column's surfaces lie.
  const bot = shared(Float32Array, n), top = shared(Float32Array, n), D = { w, h, x0: G.x0, z0: G.z0, S: G.S, y: Y, wl, bio, kind, over, under, step, walls, steps, links, bot, top }
  for (let k = 0; k < n; k++) {
    let lo = y[k], hi = y[k]
    const s = step[k] * F, u = under[k] * F, o = over[k] * F
    if (s >= 0) { lo = Math.min(lo, steps[s + 2]); hi = Math.max(hi, steps[s + 1]) }
    if (u >= 0) lo = Math.min(lo, walls[u + 2])
    if (o >= 0) hi = Math.max(hi, walls[o + 1])
    bot[k] = lo; top[k] = hi
  }
  const built = makeBuilt(D, links)
  if (built) for (const k of built.cells.keys()) { bot[k] = Math.min(bot[k], built.bot(k)); top[k] = Math.max(top[k], built.top(k)) }
  return D
}

/** The field of dressed ground, for the mesher (nets.js): { R, at(k, x, y, z), bot, top }. */
export function makeField(D) {
  const { w, h, x0, z0, y, bio, over, under, step, walls, steps, S } = D, n = w * h, R = { x0, z0, nx: w, nz: h, res: RES }
  const B = makeBuilt(D, D.links)
  // A column's push is worked out once for all its heights, at its cell's centre, from the rim down, so no face may lie back further than push() lets it; the last few columns' are kept, as a search looks at their neighbours too.
  const deep = 512, kept = Array.from({ length: 256 }, () => ({ p: new Float32Array(deep), o: -1, r: 0, top: 0, n: 0 }))
  const face = (o, k, yy) => {
    const c = kept[o & 255], q = o * F
    if (c.o !== o || c.r !== walls[q + 14]) { c.o = o; c.r = walls[q + 14]; const d = walls[q], x = x0 + (k % w) * RES, z = z0 + Math.floor(k / w) * RES, b = bio[k] === 255 ? 0 : bio[k]; c.top = Math.ceil(walls[q + 1] / RES) + 2; c.n = Math.min(deep, c.top - Math.floor(walls[q + 2] / RES) + 4); push(c.p, c.n, c.top * RES, RES, x - d * walls[q + 3], z - d * walls[q + 4], walls[q + 1], walls[q + 2], walls[q + 5], walls[q + 6], walls[q + 7], walls[q + 8], walls.subarray(q + 9, q + 14), walls[q + 14], b, S, D.plain) }
    const t = clamp(c.top - yy / RES, 0, c.n - 1), i = Math.floor(t), f = t - i
    return f > 0 ? c.p[i] + (c.p[i + 1] - c.p[i]) * f : c.p[i]
  }
  function at(k, x, yy, z) {
    const f = y[k]
    let d = yy - f
    const s = step[k]
    if (s >= 0) { const q = s * F, u = steps[q], hi = steps[q + 1], lo = steps[q + 2]; d = f > (hi + lo) / 2 ? Math.max(yy - f, Math.min(yy - lo, u)) : Math.max(yy - hi, Math.min(yy - f, u)) }
    const a = under[k]
    if (a >= 0) d = Math.max(d, Math.min(yy - walls[a * F + 2], walls[a * F] - face(a, k, yy)))
    const b = over[k]
    if (b >= 0) d = Math.max(yy - walls[b * F + 1], Math.min(d, walls[b * F] - face(b, k, yy)))
    return B ? B.at(k, x, yy, z, d) : d
  }
  return { R, at, bot: D.bot, top: D.top, D, under: B ? B.under : () => 0, built: (k) => (B ? B.cells.has(k) : false) }
}

/** Of the cells of rows j0 to j1 where look is 1, those with a place to stand part way down a wall, or on the rock at its foot where the sea is too deep: nobody could leave it. */
export function shelves(field, look, j0, j1) {
  const D = field.D, { w, y, over, under, bot, top, kind, walls } = D, out = [], h = D.h
  for (let j = Math.max(3, j0); j < Math.min(h - 3, j1); j++) for (let i = 3; i < w - 3; i++) {
    const k = j * w + i
    if (!look[k] || (over[k] < 0 && under[k] < 0) || kind[k] === 3 || field.built(k)) continue
    const x = D.x0 + i * RES, z = D.z0 + j * RES
    let was = 1
    for (let t = Math.ceil(top[k] / RES) + 1, t1 = Math.floor(bot[k] / RES) - 1; t >= t1; t--) {
      const Y = t * RES, v = field.at(k, x, Y, z)
      if (v < 0 && was >= 0) {
        const H = Y + (RES * -v) / (was - v), gx = field.at(k + 1, x + RES, Y, z) - field.at(k - 1, x - RES, Y, z), gz = field.at(k + w, x, Y, z + RES) - field.at(k - w, x, Y, z - RES), gy = 2 * (was - v)
        if (H > -1.2 && gy > 1.15 * Math.hypot(gx, gz)) {
          // A hollow's own floor, a floor of the plan's, or one a sure drop lands on, makes it a place like any other.
          let fine = under[k] >= 0 && Math.abs(H - walls[under[k] * F + 2]) < 0.3
          for (let b = -3; b <= 3 && !fine; b++) for (let a = -3; a <= 3; a++) { const l = k + b * w + a, d = H - y[l]; if (kind[l] !== 1 && kind[l] !== 3 && d > -0.9 && d < (Math.max(Math.abs(a), Math.abs(b)) < 2 ? 2.2 : 0.7)) { fine = true; break } }
          if (!fine) out.push(k)
        }
      }
      was = v
    }
  }
  return out
}
