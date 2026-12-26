// Inland water: lakes, oases and rivers, cut into the grid after the swamps (design/pocket/26-terrain-v19.md). Each lies wholly inside one sector, so no neighbour's solve has to know of it. Three-free.
import { noise2, hash2, cell2, clamp, lerp, smoothstep } from '../v16/noise.js'
import { distances, pieces } from './grid.js'

const DESERT = 3, SWAMP = 4
const INSIDE = 48 // how far (m) from any other sector all of it stays: further than a sector's margin
const STRIP = [2.5, 6] // how wide (m) the ground lowered along a bank or shore is at the least, and how much more at the most
const C = 4 // the cells of the coarse net a river is routed over (2 m)
const RIVERS = [2, 3, 5, 6, 9], OASES = [0, 1, 4, 6, 8] // the sectors that get a river, and those whose desert gets an oasis; no other desert holds water
const LAKE = { most: 2, apart: 170, half: [11, 19], oasis: [9, 13], fall: 5, dry: 0.35, shelf: 1.6, drop: 1.3, bed: [2.3, 4.2], brim: 0.4 } // lakes: how many a sector, how far apart, half their width, an oasis's, the most the ground may differ about one (m), how far its water lies under its lowest shore, its shelf to wade, the drop past that, its bed's depth, and its shore's height over the water
const RIVER = { long: [220, 620], half: [2.5, 4], bed: [2.2, 3.9], shelf: 0.5, drop: 1.1, head: 7, under: 0.45, bank: 1.3, sunk: 2.1, cut: 4.2, bend: 0.75, wall: 14, cleft: 9, least: 14, fall: 4.6, climb: 0.14, sway: [9, 58], clear: 30, grow: [0.62, 1.5], pool: 0.75, mouth: 5, tip: 1.2, gap: [17, 4.6, 7.5], rim: 4, brim: [4, 0.2], shoulder: 1.5 } // rivers: how long (m), half the width, the bed's depth, the shelf and drop at its edge, the least wall it springs from, how far its water lies under its lower bank, the bank kept beside it, how deep a wall's foot stands in it, the most a bank is cut down before it is left a wall, how much the ground's noise sways its way, what a fall costs it (m of way), how far its spring is cut into the rock, the least height it springs at, the least fall, how fast the water climbs between falls (m a metre), how far and how often (m) it swings from side to side, how far it keeps from lakes, its width at its source and its end against the rest, how much wider it may lie in open ground, how much wider (m a side) it fans out in the sea, half its width where it leaves the rock, and that cleft's length, the width of the blocks it is broken into, and its height, how wide a rim of rock stands beside it where the ground falls away, and within how far (m) ground that stood over its water stays how far over it, and past what step (m) it is another room's

/** Cuts a sector's lakes and at most one river into G: y and wl, G.still on all it laid, rooms split where water parts them. core(x, z): whether a place is the sector's own. Returns { lakes: [{ x, z, level, half, oasis }], river: null or { pts: [x, z, level, half ...], falls, long } }. */
export function inland(G, world, core, RES) {
  const { w, h, n, room, y, wl, S, x0, z0 } = G, X = (k) => x0 + (k % w) * RES, Q = (k) => z0 + Math.floor(k / w) * RES
  const cw = Math.floor(w / C), ch = Math.floor(h / C), m = cw * ch, mid = (c) => (Math.floor(c / cw) * C + 2) * w + (c % cw) * C + 2
  // The net: g the ground's height, ok where water may lie.
  const g = new Float32Array(m), ok = new Uint8Array(m), off = new Uint8Array(m), bog = new Uint8Array(m)
  for (let c = 0; c < m; c++) { const k = mid(c); g[c] = y[k]; if (!core(X(k), Q(k))) off[c] = world.coast(X(k), Q(k)) > 0 ? 1 : 0; if (room[k] >= 0 && G.biome[room[k]] === SWAMP) bog[c] = 1 }
  const dOff = distances(off, cw, ch).d, dBog = distances(bog, cw, ch).d, far = (INSIDE / (C * RES)) ** 2, fen = (24 / (C * RES)) ** 2
  for (let c = 0; c < m; c++) ok[c] = dOff[c] > far && dBog[c] > fen && room[mid(c)] !== -2 ? 1 : 0
  const made = { lakes: [], river: null }, laid = new Uint8Array(n), seg = new Int32Array(n).fill(-1), under = new Uint8Array(n), cut = new Int32Array(n) // cut: the reach or lake each cell of ground was moved for
  const wide = (k) => STRIP[0] + STRIP[1] * clamp(0.5 + 0.8 * noise2(X(k) / 7, Q(k) / 7, S + 530) + 0.3 * noise2(X(k) / 2.5, Q(k) / 2.5, S + 531), 0, 1)
  const own = y.findIndex((_, k) => core(X(k), Q(k))), sector = world.sectorAt(X(own), Q(own))
  const way = RIVERS.includes(sector) ? route() : null
  if (way) river(way)
  lakes()
  split()
  G.stream = Uint8Array.from(laid, (v, k) => (v && wl[k] > 0 && y[k] < wl[k] ? 1 : 0)) // the cells their water stands on
  return made

  /** A river's way, spring first: the cheapest from the sea to every place, each metre dearer by what it would have to cut, then the spring that gives the best river. */
  function route() {
    const cost = new Float64Array(m).fill(Infinity), top = new Float32Array(m), prev = new Int32Array(m).fill(-1), run = new Float32Array(m), heap = heapOf()
    for (let c = 0; c < m; c++) if (ok[c] && g[c] < -0.6 && g[c] > -4) { cost[c] = 0; top[c] = 0; heap.push(0, c) }
    while (heap.size()) {
      const [v, c] = heap.pop()
      if (v > cost[c] || run[c] > RIVER.long[1]) continue
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        const o = c + b * cw + a
        if ((!a && !b) || !ok[o]) continue
        const d = Math.hypot(a, b) * C * RES, x = X(mid(o)), z = Q(mid(o)), sway = 1 + RIVER.bend * (noise2(x / 34, z / 34, S + 501) + 0.6 * noise2(x / 13, z / 13, S + 502)), up = g[o] - top[c] // ground under the level so far is a rise to cut through further down
        const t = cost[c] + d * Math.max(0.25, sway) * (1 + 0.5 * Math.max(0, top[c] - g[o])) + (up > 2.2 ? RIVER.wall : 0)
        if (t < cost[o]) { cost[o] = t; top[o] = Math.max(top[c], g[o]); prev[o] = c; run[o] = run[c] + d; heap.push(t, o) }
      }
    }
    let best = -1, bs = 0
    const R = 5
    for (let c = 0; c < m; c++) {
      if (!(cost[c] < Infinity) || run[c] < RIVER.long[0] || g[c] < RIVER.least || top[c] > g[c] + 0.5) continue
      let wall = 0
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if (a * a + b * b <= R * R) wall = Math.max(wall, g[c + b * cw + a] - g[c])
      if (wall < RIVER.head) continue
      const s = run[c] * Math.min(1, run[c] / cost[c]) * (0.7 + 0.3 * Math.min(1, wall / 14)) + 0.6 * g[c]
      if (s > bs) { bs = s; best = c }
    }
    if (best < 0) return null
    const list = []
    for (let c = best; c >= 0; c = prev[c]) list.push([X(mid(c)), Q(mid(c))])
    // The spring lies in a cleft: the way begins inside the highest ground beside it, round a bend, but never doubling back on itself.
    const [ox, oz] = list[0], [tx, tz] = list[Math.min(8, list.length - 1)], turn = (a, b) => (a * (tx - ox) + b * (tz - oz)) / (Math.hypot(a, b) * Math.hypot(tx - ox, tz - oz))
    let hi = best
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) if ((a || b) && a * a + b * b <= R * R && turn(a, b) < 0.1 && turn(a, b) > -0.8 && (hi === best || g[best + b * cw + a] > g[hi])) hi = best + b * cw + a
    const dx = X(mid(hi)) - list[0][0], dz = Q(mid(hi)) - list[0][1], l = Math.hypot(dx, dz)
    for (let t = 2; t <= l + RIVER.cleft; t += 2) list.unshift([X(mid(best)) + (dx / l) * t, Q(mid(best)) + (dz / l) * t])
    return { pts: list, base: g[best] }
  }

  /** Lays the river along its way. */
  function river({ pts, base }) {
    // Rounded, then drawn every half metre.
    let p = pts
    for (let i = 0; i < 10; i++) p = p.map((q, j) => (j && j < p.length - 1 ? [(p[j - 1][0] + 2 * q[0] + p[j + 1][0]) / 4, (p[j - 1][1] + 2 * q[1] + p[j + 1][1]) / 4] : q))
    const line = []
    for (let i = 1; i < p.length; i++) { const l = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]), s = Math.max(1, Math.round(l / 0.5)); for (let t = 0; t < s; t++) line.push([lerp(p[i - 1][0], p[i][0], t / s), lerp(p[i - 1][1], p[i][1], t / s)]) }
    // It swings from side to side, less near either end.
    { const all = line.length, was = line.map((q) => q.slice()); let t = 0
      for (let i = 1; i < all - 1; i++) { const a = was[Math.max(0, i - 24)], b = was[Math.min(all - 1, i + 24)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; t += (Math.PI * (1 + 0.45 * noise2(i / 70, 1, S + 516))) / RIVER.sway[1]; const s = RIVER.sway[0] * Math.sin(t) * (0.65 + 0.5 * noise2(i / 90, 7, S + 517)) * smoothstep(20, 70, i) * smoothstep(0, 50, all - 1 - i); line[i] = [was[i][0] - ((b[1] - a[1]) / l) * s, was[i][1] + ((b[0] - a[0]) / l) * s] } }
    const N = line.length, at = (x, z) => Math.round((z - z0) / RES) * w + Math.round((x - x0) / RES)
    const dir = line.map((_, i) => { const a = line[Math.max(0, i - 6)], b = line[Math.min(N - 1, i + 6)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] })
    const half = line.map(([x, z], i) => lerp(...RIVER.half, clamp(0.5 + 0.7 * noise2(i / 46, 3, S + 510) + 0.4 * noise2(i / 15, 9, S + 511), 0, 1)))
    // Narrow at its source and wide at its end, and wider here and there, but only in the open: a gorge stays as tight as it is. In the sea it fans out.
    const side = (i, s) => y[at(line[i][0] - dir[i][1] * s, line[i][1] + dir[i][0] * s)], open = line.map((_, i) => ([-9, -6, 6, 9].every((s) => side(i, s) - side(i, 0) < RIVER.cut) ? 1 : 0))
    const coast = Math.max(0, line.findLastIndex((q) => y[at(...q)] > 0.3)), broad = line.map((_, i) => { let c = 0, all = 0; for (let q = Math.max(0, i - 24); q <= Math.min(N - 1, i + 24); q++) { all++; c += open[q] } return c / all })
    for (let i = 0; i < N; i++) {
      const u = i / coast
      half[i] *= lerp(RIVER.grow[0], 1, smoothstep(0, 0.25, u)) * lerp(1, RIVER.grow[1], smoothstep(0.45, 1, u)) * (1 + RIVER.pool * broad[i] * clamp(0.15 + 1.5 * noise2(i / 80, 21, S + 518), 0, 1))
      half[i] = lerp(RIVER.tip, half[i], smoothstep(0, RIVER.gap[0] / 0.5, i)) + RIVER.mouth * smoothstep(coast - 40, coast + 16, i)
    }
    // The level: under the lower bank, and never rising on the way down.
    const L = new Float32Array(N)
    for (let i = 0; i < N; i++) { let lo = Infinity; for (let s = -half[i] - 1.5; s <= half[i] + 1.5; s += 0.5) lo = Math.min(lo, y[at(line[i][0] - dir[i][1] * s, line[i][1] + dir[i][0] * s)]); L[i] = Math.min(lo, base) - RIVER.under }
    for (let i = 1; i < N; i++) L[i] = Math.min(L[i], L[i - 1])
    let end = N
    for (let i = 0; i < N; i++) if (L[i] < 0.06) { L[i] = 0.06; if (y[at(...line[i])] < -2 && end === N) end = i }
    // Taken upstream, the water climbs gently and lies ever deeper in its bed, until a fall brings it up to the ground again.
    const falls = [], cuts = [0]
    for (let i = end - 2, since = 99; i >= 0; i--, since++) { const to = Math.min(L[i], L[i + 1] + RIVER.climb * 0.5); if (L[i] - to > RIVER.fall && since > 20) { falls.unshift({ i: i + 1 }); since = 0 } else L[i] = to }
    for (const f of falls) cuts.push(f.i)
    cuts.push(end)
    for (let c = 1; c < cuts.length; c++) for (let pass = 0; pass < 60; pass++) for (let i = cuts[c - 1] + 1; i < cuts[c] - 1; i++) L[i] = (L[i - 1] + 2 * L[i] + L[i + 1]) / 4
    for (const f of falls) { f.x = line[f.i][0]; f.z = line[f.i][1]; f.top = L[f.i - 1]; f.foot = L[f.i] }
    // Every cell near takes the nearest point of the line for its own.
    const on = new Uint8Array(n), own = new Int32Array(n)
    for (let i = 0; i < end; i++) { const k = at(...line[i]); if (!on[k]) { on[k] = 1; own[k] = i } }
    const D = distances(on, w, h), reach = Math.max(...half) + 9, part = new Int32Array(end)
    for (let i = 0, c = 0; i < end; i++) { while (c + 1 < cuts.length - 1 && i >= cuts[c + 1]) c++; part[i] = c }
    // Whether each bank is a wall, by the ground a little way up it, read over some metres of its length.
    const steep = [-1, 1].map((side) => { const v = new Float32Array(end); for (let i = 0; i < end; i++) { const s = side * (half[i] + 2.5), k = at(line[i][0] - dir[i][1] * s, line[i][1] + dir[i][0] * s); v[i] = y[k] - L[i] } return v.map((_, i) => { let c = 0, t = 0; for (let q = Math.max(0, i - 8); q <= Math.min(end - 1, i + 8); q++) { t++; if (v[q] > RIVER.cut) c++ } return i < RIVER.gap[0] || c * 2 > t ? 1 : 0 }) })
    const bed = (i, side) => part[i] * 4 + 2 + (i < 4 * RIVER.gap[0] ? 0 : side) // the room of a walled reach's bed: each half goes with its bank, but the cleft's is too narrow to part
    const before = y.slice(), edged = (k, lv) => { for (let t = 2; t <= RIVER.rim / RES; t += 2) for (const o of [t, -t, t * w, -t * w, t + t * w, t - t * w, -t + t * w, -t - t * w]) if (before[k + o] < lv - 1.5) return true; return false }
    for (let k = 0; k < n; k++) {
      if (!(D.d[k] * RES * RES < reach ** 2) || room[k] === -2) continue
      const i = own[D.near[k]], x = X(k), z = Q(k), d = Math.sqrt(D.d[k]) * RES, side = (x - line[i][0]) * -dir[i][1] + (z - line[i][1]) * dir[i][0] > 0 ? 1 : 0, hw = half[i] + 0.35 * noise2(x / 3.1, z / 3.1, S + 512), inn = hw - d, lv = L[i], sea = lv < 0.07, near = smoothstep(coast - 30, coast, i) // near the sea its bed slopes, and nothing is raised that lies under it
      if (inn > 0) {
        // The bed: broken rock, deep but for a narrow shelf.
        const c = cell2(x / 2.3, z / 2.3, S + 513), deep = clamp(lerp(...RIVER.bed, clamp(0.5 + 0.8 * noise2(i / 30, 5, S + 514), 0, 1)) + 1.1 * (((c[2] >>> 8) & 255) / 255 - 0.5), RIVER.bed[0], 4.4)
        if (y[k] < lv - deep) { wl[k] = sea ? 0 : lv; laid[k] = 1; continue }
        const floor = lv - (steep[side][i] && !near ? Math.max(RIVER.sunk, deep * smoothstep(0, RIVER.drop, inn)) : lerp(0.25, deep, smoothstep(RIVER.shelf, RIVER.shelf + lerp(RIVER.drop, 0.6 * hw, near), inn))), under0 = sea && y[k] < 0
        y[k] = under0 ? Math.min(y[k], floor) : floor; wl[k] = under0 ? 0 : lv; laid[k] = inn > RIVER.shelf + RIVER.drop * 0.45 ? 2 : 1
        if (steep[side][i]) seg[k] = bed(i, side); else under[k] = 1
      } else {
        const up = -inn, low = lv + 0.3 + 0.1 * noise2(x / 4, z / 4, S + 515) + 0.32 * up
        if (sea && y[k] < low) continue
        if (i < 4 * RIVER.gap[0] && up > 0.6) { // the cleft: blocks of rock stand round it, each with one level top, lower the further down
          const c = cell2(x / RIVER.gap[1], z / RIVER.gap[1], S + 519), o = D.near[at(c[4] * RIVER.gap[1], c[5] * RIVER.gap[1])], q = own[o], t = 1 - q / (2 * RIVER.gap[0]), far = Math.hypot(X(o) - c[4] * RIVER.gap[1], Q(o) - c[5] * RIVER.gap[1]) - half[q], top = L[q] + RIVER.gap[2] * Math.min(1, 1.6 * t) * (0.6 + (0.6 * ((c[2] >>> 8) & 255)) / 255)
          if (t > 0 && far < RIVER.gap[1] && y[k] < top && top > lv + 1.5) { y[k] = top; seg[k] = 1e5 + (c[2] & 0xffff); laid[k] = 1; continue }
        }
        if (up <= RIVER.bank + 0.6 * steep[side][i]) { if (steep[side][i]) { if (up > 0.6) { if (y[k] < lv + 0.3) { y[k] = low; laid[k] = 1; cut[k] = 1 + part[i] } } else { y[k] = lv - RIVER.sunk; wl[k] = lv; laid[k] = 1; seg[k] = bed(i, side) } } else { if (y[k] > low || y[k] < lv - 0.3) cut[k] = 1 + part[i]; y[k] = clamp(y[k], lv + 0.25, low); laid[k] = 1 } }
        else if (up <= RIVER.rim && y[k] < lv - 0.3) { y[k] = low; laid[k] = 1; cut[k] = 1 + part[i] }
        else if (up <= RIVER.rim + 2 && !cut[k] && edged(k, lv)) cut[k] = 1 + part[i] // a ledge left between it and a drop is its bank's: alone it is too narrow a room to keep
        else if (!steep[side][i] && up < wide(k) && y[k] > low && y[k] - lv < RIVER.cut + 2) { y[k] = low; cut[k] = 1 + part[i] }
      }
    }
    // Drawn every 2 m, and at each fall from its lip to its foot half a metre on.
    const drawn = new Map()
    for (let i = 0; i < end; i += 4) drawn.set(i, L[i])
    for (const f of falls) { drawn.set(f.i, f.top); if (f.i + 1 < end) drawn.set(f.i + 1, L[f.i + 1]) }
    made.river = { pts: [...drawn].sort((a, b) => a[0] - b[0]).flatMap(([i, v]) => [...line[i], v - 0.3 * smoothstep(end - 24, end, i), half[i]]) /* sinking under the sea at its end */, falls: falls.map(({ x, z, top, foot }) => ({ x, z, top, foot })), long: end / 2, head: L[0] }
  }

  function lakes() {
    const wet = new Uint8Array(m)
    for (let c = 0; c < m; c++) if (laid[mid(c)]) wet[c] = 1
    const dWet = distances(wet, cw, ch).d, sand = new Uint8Array(m), sites = []
    for (let c = 0; c < m; c++) { const r = room[mid(c)]; sand[c] = r >= 0 && G.biome[r] === DESERT ? 0 : 1 }
    const dSand = distances(sand, cw, ch).d, deep = Math.sqrt(dSand.reduce((a, v) => (v < 1e9 && v > a ? v : a), 0)) * C * RES
    for (let j = 6; j < ch - 6; j += 3) for (let i = 6; i < cw - 6; i += 3) {
      const c = j * cw + i, k = mid(c), x = X(k), z = Q(k)
      if (!ok[c] || room[k] < 0 || y[k] < 3 || dWet[c] * (C * RES) ** 2 < RIVER.clear ** 2) continue
      const desert = G.biome[room[k]] === DESERT, q = hash2(i + Math.round(x0 / 2), j + Math.round(z0 / 2), S + 520), u = (q >>> 12) / 1048576, half = lerp(...(desert ? LAKE.oasis : LAKE.half), u), inn = Math.sqrt(dSand[c]) * C * RES
      if (desert && (!OASES.includes(sector) || deep < 60 || inn < 0.8 * deep)) continue
      const R = Math.ceil((half * 1.35 + 5) / RES), list = []
      let bad = false, high = 0, rooms = new Set()
      for (let b = -R; b <= R && !bad; b += 2) for (let a = -R; a <= R; a += 2) {
        const o = k + b * w + a, e = blob(x + a * RES, z + b * RES, x, z, half, q)
        if (e < -4) continue
        if (o < 0 || o >= n || room[o] < 0 || G.biome[room[o]] === SWAMP) { bad = true; break }
        list.push(y[o]); rooms.add(room[o])
      }
      if (bad) continue
      list.sort((p, r) => p - r)
      const lo = list[Math.floor(list.length * 0.04)], drop = lo - list[0]
      for (const v of list) if (v > lo + LAKE.fall) high++
      const flat = list[Math.floor(list.length * 0.6)] - lo, cliff = high / list.length
      if (drop > 0.8 || flat > (desert ? 9 : LAKE.fall) || cliff > 0.35 || lo - LAKE.dry < 1.2) continue
      sites.push({ x, z, half, q, desert, level: lo - LAKE.dry, score: (desert ? 3 : 0) + half / 20 + Math.min(cliff, 0.18) * 7 - flat * 0.3 + 0.3 * u })
    }
    sites.sort((a, b) => b.score - a.score)
    for (const s of sites) {
      if (made.lakes.length >= LAKE.most) break
      if (made.lakes.some((l) => Math.hypot(l.x - s.x, l.z - s.z) < LAKE.apart || (l.oasis && s.desert))) continue
      const R = Math.ceil((s.half * 1.35 + 12) / RES), k = Math.round((s.z - z0) / RES) * w + Math.round((s.x - x0) / RES), wall = new Set()
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) {
        const o = k + b * w + a, x = X(o), z = Q(o), inn = blob(x, z, s.x, s.z, s.half, s.q)
        if (room[o] < 0) continue
        if (y[o] > s.level + (s.desert ? 9 : LAKE.fall)) { wall.add(o); continue } // a cliff's foot stands in the water
        if (inn > 0) {
          const bed = clamp(lerp(...LAKE.bed, smoothstep(LAKE.shelf, 9, inn)) + 0.4 * noise2(x / 5, z / 5, S + 521), 2.25, 4.6)
          y[o] = s.level - (inn < LAKE.shelf ? lerp(0, 0.8, inn / LAKE.shelf) : lerp(0.8, bed, smoothstep(LAKE.shelf, LAKE.shelf + LAKE.drop, inn))); wl[o] = s.level; laid[o] = inn > LAKE.shelf + 0.5 ? 2 : 1; under[o] = 1
        } else {
          const up = -inn, low = s.level + 0.15 + 0.3 * up + 0.12 * noise2(x / 4, z / 4, S + 522)
          if ((y[o] > low && up < Math.max(2, wide(o))) || (up < 2 && y[o] < s.level - 0.3)) cut[o] = 1000 + made.lakes.length
          if (up < 2) { y[o] = clamp(y[o], s.level + 0.05 + 0.15 * up, low); laid[o] = 1 } else if (cut[o] === 1000 + made.lakes.length) y[o] = low
        }
      }
      made.lakes.push({ x: s.x, z: s.z, level: s.level, half: s.half, oasis: s.desert })
    }
  }
  /** How far (m) inside a lake's shore a point lies; under 0 outside. */
  function blob(x, z, cx, cz, half, q) {
    const t = (q & 255) / 40, dx = x - cx, dz = z - cz, u = dx * Math.cos(t) + dz * Math.sin(t), v = dz * Math.cos(t) - dx * Math.sin(t)
    return half - Math.hypot(u / 1.25, v) + 0.24 * half * noise2(x / 15, z / 15, S + 523) + 0.8 * noise2(x / 5, z / 5, S + 524)
  }

  /** Rooms are parted where water runs through them, each half of its bed going with the nearer bank, never with a cliff that stands in it. The river's walled banks, and the ground moved for each reach and lake, are rooms of their own, so that the land above may stand over them in a ledge. */
  function split() {
    const was = room.slice(), walled = (k) => seg[k] >= 0, named = (k) => (walled(k) ? -10 - seg[k] : cut[k] ? cut[k] * 1e7 : was[k]), own = (k) => walled(k) || cut[k] > 0
    const dry = Uint8Array.from(was, (r, k) => (r >= 0 && laid[k] !== 2 && !under[k] ? 1 : 0)), P = pieces(w, h, (k) => dry[k] === 1, (a, b) => named(a) === named(b))
    const D = distances(dry.map((v, k) => (v && laid[k] ? 1 : 0)), w, h), first = new Map(), bio = [], id = new Int32Array(P.size.length), big = new Map(), near = new Uint8Array(P.size.length)
    for (let k = 0; k < n; k++) { const p = P.of[k]; if (p >= 0 && !first.has(p)) { first.set(p, k); if (!own(k) && !(P.size[big.get(was[k])] >= P.size[p])) big.set(was[k], p) } }
    for (let k = w; k < n - w; k++) if (laid[k] || under[k] || cut[k]) for (const o of [k, k - 1, k + 1, k - w, k + w]) if (P.of[o] >= 0) near[P.of[o]] = 1
    for (const [p, k] of first) id[p] = own(k) || (near[p] && big.get(was[k]) !== p) ? G.count + bio.push(G.biome[was[k]]) - 1 : was[k]
    for (let k = 0; k < n; k++) { if (was[k] < 0) continue; const o = dry[k] ? k : D.near[k]; if (!dry[k] || near[P.of[o]]) room[k] = id[P.of[o]] }
    for (let k = 0; k < n; k++) if (laid[k]) G.still[k] = 1
    G.biome = Uint8Array.from([...G.biome, ...bio]); G.count += bio.length
  }
}

/** After rooms have changed hands (relief.js, clean): the ground that sank with a bed since `was`, the heights before it, takes its water, and what lies beside the water stands over it and is told how low it may settle; no room beside it spans a step, as beside a fall's lip: G.brim = { at: cells, least: heights (m) }. */
export function hold(G, was, RES) {
  const { w, h, n, room, y, wl, stream } = G, R = RIVER.brim[0] / RES, at = [], least = []
  // A fall's lip lies over the pool below but is the bed of the one above, whose water it takes; left dry it would be a shelf in the river.
  let ring = []
  for (let k = 0; k < n; k++) if (stream[k] && y[k] < wl[k]) ring.push(k)
  while (ring.length) {
    const next = []
    for (const k of ring) for (const l of [k - 1, k + 1, k - w, k + w]) if (stream[l] && y[l] >= wl[l] && y[l] < wl[k] - 0.1) { wl[l] = wl[k]; next.push(l) }
    ring = next
  }
  for (let k = 0; k < n; k++) if (stream[k] && y[k] >= wl[k]) stream[k] = 0
  for (let k = 0; k < n; k++) if (stream[k]) ring.push(k)
  for (let i = 0; i < R && ring.length; i++) {
    const next = []
    for (const k of ring) for (const l of [k - 1, k + 1, k - w, k + w]) if (room[l] === room[k] && !stream[l] && y[l] < was[l] && y[l] < wl[k] - 0.1 && y[l] > wl[k] - RIVER.sunk - 0.6) { stream[l] = 1; G.still[l] = 1; wl[l] = wl[k]; next.push(l) }
    ring = next
  }
  const D = distances(stream, w, h), pts = G.inland.river ? G.inland.river.pts : [], lakes = new Set(G.inland.lakes.map((l) => Math.fround(l.level)))
  for (let k = 0; k < n; k++) {
    if (!D.d[k] || D.d[k] > R * R || room[k] < 0) continue
    // Beside a lake, its level. Beside the river, that of the nearest point of its line: the nearest wet cell may be over a fall's lip.
    const x = G.x0 + (k % w) * RES, z = G.z0 + Math.floor(k / w) * RES, shore = lakes.has(wl[D.near[k]])
    let lv = shore ? wl[D.near[k]] : 0, best = Infinity
    if (!shore) for (let i = 0; i < pts.length; i += 4) { const d = (pts[i] - x) ** 2 + (pts[i + 1] - z) ** 2; if (d < best) { best = d; lv = pts[i + 2] } }
    if (lv < 0.07) continue // the sea's own shore
    at.push(k); least.push(lv + RIVER.brim[1]); y[k] = Math.max(y[k], lv + RIVER.brim[1])
  }
  // A room beside water that breaks at a step is several: its largest piece keeps it, each other goes to the bank it lies level with, or is a shoulder of its own.
  const banks = new Set(at.map((k) => room[k])), lies = (k) => (stream[k] ? wl[k] : y[k]), P = pieces(w, h, (k) => banks.has(room[k]), (a, b) => room[a] === room[b] && Math.abs(lies(a) - lies(b)) < RIVER.shoulder), main = new Map(), beside = new Map(), id = [], bio = [], from = room.slice()
  for (let k = 0; k < n; k++) { const p = P.of[k]; if (p >= 0 && !(P.size[main.get(room[k])] >= P.size[p])) main.set(room[k], p) }
  for (let k = 0; k < n; k++) { const p = P.of[k]; if (p < 0 || main.get(room[k]) === p) continue
    if (!beside.has(p)) beside.set(p, new Map())
    for (const l of [k - 1, k + 1, k - w, k + w]) if (room[l] >= 0 && room[l] !== room[k]) { const b = beside.get(p), o = P.of[l] < 0 || main.get(room[l]) === P.of[l]; b.set(room[l], (b.get(room[l]) ?? 0) + (o && Math.abs(lies(l) - lies(k)) < 0.8 ? 1 : -Infinity)) } }
  for (const [p, b] of beside) id[p] = [...b].filter((v) => v[1] > 0).sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1
  for (let k = 0; k < n; k++) { const p = P.of[k]; if (id[p] === -1) id[p] = G.count + bio.push(G.biome[from[k]]) - 1; if (id[p] !== undefined) room[k] = id[p] }
  G.biome = Uint8Array.from([...G.biome, ...bio]); G.count += bio.length
  G.brim = { at: Int32Array.from(at), least: Float32Array.from(least) }
}

/** A min-heap of [key, value]. */
function heapOf() {
  const K = [], V = []
  return {
    size: () => K.length,
    push(k, v) { let i = K.length; K.push(k); V.push(v); while (i) { const u = (i - 1) >> 1; if (K[u] <= k) break; K[i] = K[u]; V[i] = V[u]; i = u } K[i] = k; V[i] = v },
    pop() { const out = [K[0], V[0]], k = K.pop(), v = V.pop(), n = K.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c } K[i] = k; V[i] = v } return out },
  }
}
