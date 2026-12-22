// One-way tilts (design/pocket/23-terrain-v17.md, Tilts): a band across a sloped room, tilted too steep to walk back up, where the room is hemmed in beside it and joined round about. Each is a slide to everything after it.
import { hash2, noise2, lerp } from '../v16/noise.js'
import { RES, SCALE, around, lands } from './relief.js'

const TILT = { per: 30, gap: 28, grade: 0.1, rise: 4.2, long: [5, 7.5], tilt: [0.73, 0.9], wide: [4, 40], round: 200 } // how many per half square kilometre, how far apart (m), the least slope and rise (m) of a room to tilt, the band's length (m) and steepness, its narrowest and widest (m), and how far (m) the way round may go
const KERB = { wide: [2, 3], high: [0.3, 1], long: 3 } // the rock along a side nothing walls: its width, how far it stands over SCALE from the ground beside it, and the length of each block of it (m)
const LEAST = 300 // the fewest cells a room to tilt holds
const MEET = 1.5 // the most (m) the ground along a band's ends may stand off it
const BESIDE = 2 // a step (m) beside the band that may yet be brought down to be climbed

/** Cuts the bands into G and adds each to G.slides. area: m2 of rooms. not: slides and tilts that failed before. inner(x, z): whether a place is the sector's own. Returns how many were made, of how many rooms. */
export function tilts(G, area, not = [], inner = () => true) {
  const { w, n, room, y, wl, S } = G, cells = new Map()
  for (let k = 0; k < n; k++) { const r = room[k]; if (r < 0 || G.slide[k]) continue; let c = cells.get(r); if (!c) cells.set(r, (c = [])); c.push(k) }
  const most = Math.max(1, Math.round((TILT.per * area) / 5e5)), made = []
  const order = [...cells.keys()].sort((a, b) => hash2(a, 7, S + 80) - hash2(b, 7, S + 80))
  for (const r of order) {
    if (made.length >= most) break
    const list = cells.get(r), N = list.length
    if (N < LEAST || list.some((k) => y[k] < wl[k])) continue
    // The room's plane, and the way up it.
    let si = 0, sj = 0, sy = 0
    for (const k of list) { si += k % w; sj += Math.floor(k / w); sy += y[k] }
    const mi = si / N, mj = sj / N, my = sy / N
    let ii = 0, jj = 0, ij = 0, iy = 0, jy = 0
    for (const k of list) { const a = (k % w) - mi, b = Math.floor(k / w) - mj, c = y[k] - my; ii += a * a; jj += b * b; ij += a * b; iy += a * c; jy += b * c }
    const det = ii * jj - ij * ij, bx = (iy * jj - jy * ij) / det, bz = (jy * ii - iy * ij) / det, b = Math.hypot(bx, bz), g = b / RES
    if (!det || g < TILT.grade) continue
    const ux = bx / b, uz = bz / b, along = (k) => ((k % w) - mi) * ux * RES + (Math.floor(k / w) - mj) * uz * RES
    const s = list.map(along).sort((p, q) => p - q), lo = s[Math.floor(N * 0.05)], hi = s[Math.floor(N * 0.95)], H = g * (hi - lo)
    const cx = Math.round(mi), cz = Math.round(mj), x = G.x0 + cx * RES, z = G.z0 + cz * RES
    if (H < TILT.rise || !inner(x, z) || [...made, ...G.slides].some((m) => Math.hypot(m.cx - cx, m.cz - cz) * RES < TILT.gap) || not.some((m) => Math.hypot(m.cx - cx, m.cz - cz) * RES < m.wide)) continue
    const rnd = (q) => (hash2(r, q, S + 81) >>> 8) / 16777216, t = lerp(...TILT.tilt, rnd(1))
    const L = Math.min(lerp(...TILT.long, rnd(2)), (H - 1) / t), s0 = lerp(lo, hi - L, lerp(0.35, 0.65, rnd(3))), s1 = s0 + L
    if (L < TILT.long[0] - 0.5) continue
    // The band's borders wander as a slab's do; the floor either side lies flatter by what the band takes.
    const warp = (k) => { const X = G.x0 + (k % w) * RES, Z = G.z0 + Math.floor(k / w) * RES; return 0.9 * noise2(X / 4.2, Z / 4.2, S + 82) + 0.45 * noise2(X / 1.7, Z / 1.7, S + 83) }
    const flat = (H - t * L) / (hi - lo - L), P = (v) => g * v, Q = (v) => v < s0 ? P(lo) + flat * (v - lo) : v < s1 ? P(lo) + flat * (s0 - lo) + t * (v - s0) : P(lo) + flat * (s0 - lo) + t * L + flat * (v - s1)
    const band = new Set(), below = [], above = []
    for (const k of list) { const v = along(k) + warp(k); if (v < s0) below.push(k); else if (v > s1) above.push(k); else band.add(k) }
    // Where the room beside the band lies no higher than it, a kerb keeps a body from going over the side.
    const open = [...band].filter((k) => [k - 1, k + 1, k - w, k + w].some((l) => !band.has(l) && room[l] !== r && (room[l] < 0 || y[l] < my + Q(along(k)) + 1.2)))
    const kerb = new Map(), reach = Math.ceil(KERB.wide[1] / RES)
    for (const o of open) for (let q = -reach; q <= reach; q++) for (let p = -reach; p <= reach; p++) {
      const k = o + q * w + p
      if (!band.has(k) || kerb.has(k)) continue
      const X = G.x0 + (k % w) * RES, Z = G.z0 + Math.floor(k / w) * RES, u = Math.floor((along(k) - s0 + 1.2 * noise2(X / 2.3, Z / 2.3, S + 84)) / KERB.long)
      if (Math.hypot(p, q) * RES < lerp(...KERB.wide, 0.5 + 0.5 * noise2(X / 2.1, Z / 2.1, S + 85))) kerb.set(k, u)
    }
    for (const k of kerb.keys()) band.delete(k)
    const wide = (band.size * RES * RES) / L
    if (wide < TILT.wide[0] || wide > TILT.wide[1] || below.length < LEAST / 2 || above.length < LEAST / 2) continue
    const was = list.map((k) => y[k])
    for (const k of list) { const v = along(k); y[k] = band.has(k) || kerb.has(k) ? my + Q(v) : y[k] + Q(v) - P(v) }
    // Each block is lifted whole, clear of the highest of the room's ground within a metre of any of it.
    const lift = new Map()
    for (const [k, u] of kerb) for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) { const l = k + q * w + p; if (!kerb.has(l) && (band.has(l) || room[l] === r)) lift.set(u, Math.max(lift.get(u) ?? 0, y[l] - y[k])) }
    for (const [k, u] of kerb) y[k] += (lift.get(u) ?? 0) + SCALE + lerp(...KERB.high, rnd(20 + u))
    // foot and top: the room's ground 2.5 m beyond each end of the band, nearest its middle line.
    const end = (part, v) => part.reduce((best, k) => { const d = Math.abs(along(k) - v) + 0.5 * Math.abs(((k % w) - mi) * uz * RES - (Math.floor(k / w) - mj) * ux * RES); return d < best[1] ? [k, d] : best }, [-1, Infinity])[0]
    const foot = end(below, s0 - 2.5), top = end(above, s1 + 2.5)
    const cut = [...band, ...kerb.keys()]
    for (const k of cut) G.slide[k] = 1
    const near = (R) => (i, j) => Math.hypot(i - cx, j - cz) * RES < R
    // Nor does one do across a room with a wall within it, where the ground at its ends lies far over or under the room's plane.
    const meets = [...band].every((k) => [k - 1, k + 1, k - w, k + w].every((l) => band.has(l) || kerb.has(l) || room[l] !== r || Math.abs(y[k] - y[l]) < MEET))
    const ok = meets && lands(G, new Map([...band].map((k) => [k, y[k]])), -ux, -uz) && !around(G, foot, top, BESIDE, near((hi - lo) / 2 + 8)) && around(G, foot, top, 1.1, near(TILT.round))
    if (!ok) { for (const k of cut) G.slide[k] = 0; list.forEach((k, q) => { y[k] = was[q] }); continue }
    const id = G.count++
    G.biome = Uint8Array.from([...G.biome, G.biome[r]])
    for (const k of band) room[k] = id
    // Each block of kerb is a slab of its own, and no part of the way down.
    const blocks = new Map()
    for (const [k, u] of kerb) { if (!blocks.has(u)) { blocks.set(u, G.count++); G.biome = Uint8Array.from([...G.biome, G.biome[r]]) } room[k] = blocks.get(u) }
    made.push({ cx, cz, x, z, top, foot, wide: L + Math.sqrt(band.size) * RES / 2 + 6, drop: t * L, run: L, half: (band.size * RES * RES) / L / 2, slabs: 1, first: id, tilt: true })
  }
  G.slides.push(...made)
  return { made: made.length, of: cells.size }
}
