// The shape gate of a baked v17 sector, on the triangles it ships: node scripts/check-v17-shape.mjs [name=s0] [--list]. Fails on ledges and slopes in the forbidden bands, on straight walls, on rot, and on a view over the triangle budget. What it holds and how: design/pocket/23-terrain-v17.md, The gates.
import { readFileSync, writeFileSync } from 'node:fs'
import { makePick } from '../src/v17/pick.js'
import { seams } from '../src/v17/hems.js'
import { SIDES } from '../src/v17/tiles.js'
import { makeGround, unheld, holes, slants, sheets, straights, waists, SLAB, SLANT, NECK, RES, LAYERS, ALONG, UP } from './v17-mesh.mjs'
import { drawn } from './v17-lean.mjs'

const name = process.argv[2]?.startsWith('-') ? 's0' : process.argv[2] ?? 's0', all = process.argv.includes('--list')
const BANDS = [[1.1, 1.7], [2.6, 3.9]], SHARE = 0.01, BRIEF = 4 // forbidden ledges (m), a tenth of a metre allowed for the mesh's own error; the most of all ledge length they take up; the longest run (m) that only passes from one legal height to another
const BUDGET = 50000, FOV = 90 // the most terrain triangles in one eye's view, and how wide it sees (degrees)
const LEANS = [[8, 15], [15, 25], [25, Infinity]], HELD = 0.5, FEW = 30 // wall heights (m), the least of their planned lean the mesh may keep, and how many walls it takes to tell
const SLIT = 0.15 // the tallest opening a seam may show, and the furthest a skirt may stand out of its own tile's rock (m)

const failed = []
const say = (ok, what, list = []) => { if (!ok) failed.push(what); console.log(`  ${ok ? 'ok  ' : 'FAIL'}  ${what}`); for (const l of all ? list.slice(0, 60) : list.slice(0, 6)) console.log(`          ${l}`) }
const G = makeGround(`public/world-v17/${name}`), { P, I, N, n, H, FLAG, kind, x0, z0, index } = G
// A camera in the open air with a clear line to the place, as near the side asked for as there is one.
const open = (x, y, z) => { const k = cell(x, z); for (let l = 0; k >= 0 && l < LAYERS; l++) if (y > H[k * LAYERS + l] + 0.4 && y < G.CEIL[k * LAYERS + l] - 0.4) return true; return false }
const look = (x, y, z, nx = 0.7, nz = 0.7) => {
  const u = Math.atan2(nz, nx), from = (a, far, up) => [x + Math.cos(a) * far, y + far * up, z + Math.sin(a) * far]
  let c = from(u, 18, 1.2)
  pick: for (const far of [18, 12, 7]) for (const up of [0.35, 0.7]) for (let i = 0; i < 16; i++) { const p = from(u + (i & 1 ? 1 : -1) * ((i + 1) >> 1) * (Math.PI / 8), far, up); let ok = true; for (let t = 1; ok && t > 1.2 / far; t -= 0.4 / far) ok = open(x + (p[0] - x) * t, y + (p[1] - y) * t, z + (p[2] - z) * t); if (ok) { c = p; break pick } }
  return `http://localhost:6271/v17.html?w=${name}&cam=${[...c, x, y, z].map((v) => v.toFixed(0)).join(',')}`
}
const cell = (x, z) => { const i = Math.round((x - x0) / RES), j = Math.round((z - z0) / RES); return i < 3 || j < 3 || i >= N - 3 || j >= G.NZ - 3 ? -1 : j * N + i }
const { free, held } = unheld({ ...G, x0: G.index.map.x0, z0: G.index.map.z0 }) // ground held to nothing here

// --- ledges: from a floor stood on, over what is steep, to the next floor
{
  const D = [1, N], mark = new Map(); let total = 0
  // A ledge's height is taken between the floors a metre and two back from it, carried on to where each ends: its rounded lip and foot are no part of either.
  const back = (id, o) => { const g = Math.floor(id / LAYERS), y = [H[id]]; for (let t = 1; t <= 4; t++) { const q = G.near(g + o * t, y[t - 1], 0.35); if (q < 0 || FLAG[q] !== 1) break; y.push(H[q]) } const c = y.length - 1; if (c < 2) return [y[c], 0, c]; const f = c >> 1; return [y[f], Math.max(-0.3, Math.min(0.3, (y[f] - y[c]) / (c - f))), f] }
  for (let g = 8 * N; g < n - 8 * N; g++) {
    if (free[g] || g % N < 8 || g % N > N - 9) continue
    for (let l = 0; l < LAYERS; l++) {
      const a = g * LAYERS + l
      if (FLAG[a] !== 1) continue
      for (const o of D) for (const s of [o, -o]) {
        // Out from the foot, until a floor over it.
        for (let t = 1; t <= 5; t++) {
          const k = g + s * t
          if (free[k]) break
          const same = G.near(k, H[a], 0.6)
          if (same >= 0 && FLAG[same] === 1) break
          let b = -1
          for (let q = 0; q < LAYERS; q++) { const id = k * LAYERS + q; if (FLAG[id] === 1 && H[id] > H[a] + 0.6) b = id }
          if (b < 0) continue
          const [ya, sa, fa] = back(a, -s), [yb, sb, fb] = back(b, s), d = yb + sb * fb - ya - sa * fa
          if (d < 0.7) break
          total++
          const c = BANDS.findIndex(([u, v]) => d > u && d < v)
          if (c >= 0) mark.set(g, { c, d, b })
          break
        }
      }
    }
  }
  const seen = new Set(), runs = []
  let long = 0
  for (const [g, m] of mark) {
    if (seen.has(g)) continue
    const st = [g], got = []; seen.add(g)
    while (st.length) { const k = st.pop(); got.push(k); for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const q = k + b * N + a; if (!seen.has(q) && mark.get(q)?.c === m.c) { seen.add(q); st.push(q) } } }
    const xs = got.map((k) => k % N), zs = got.map((k) => Math.floor(k / N)), span = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) * RES
    if (span > BRIEF) { long += got.length; runs.push([span, got[got.length >> 1], m]) }
  }
  runs.sort((a, b) => b[0] - a[0])
  say(long <= SHARE * total, `ledges of ${BANDS.map((b) => b.join(' to ')).join(' or ')} m are at most ${SHARE * 100}% of all (${(long / total * 100).toFixed(2)}% in ${runs.length} runs over ${BRIEF} m; ${(mark.size / total * 100).toFixed(1)}% with the brief ones)`, runs.map(([s, g, m]) => `${s.toFixed(0)} m long, ${m.d.toFixed(1)} m high: ${look(x0 + (g % N) * RES, H[m.b], z0 + Math.floor(g / N) * RES)}`))
}

// --- slopes: patches in the band that hold a disc a body stands on
{
  const { list, share } = slants(G, free)
  say(!list.length, `no slope of ${SLANT.join(' to ')} degrees holds a body (${list.length} patches, ${list.reduce((a, r) => a + r.m2, 0).toFixed(0)} m2; ${(share * 100).toFixed(2)}% of the columns have such a face at all)`, list.map(({ m2, at }) => `${m2.toFixed(0)} m2: ${look(...at)}`))
}

// --- straight walls
{
  const { along, up, km } = straights(G, held), share = (list, run, l) => `${((list.length * run) / l / 10).toFixed(2)}% of ${l.toFixed(0)} km`
  say(!along.length, `no wall runs straight for ${ALONG.run} m (${along.length} runs, ${share(along, ALONG.run, km[0])} of level cuts)`, along.map(({ at, nx, nz }) => look(...at, nx, nz)))
  say(!up.length, `no wall is straight for ${UP.run} m of its height (${up.length} places, ${share(up, UP.run, km[1])} of upright cuts)`, up.map(({ at, nx, nz }) => look(...at, nx, nz)))
}

// --- cliffs: planned to lean out, stand plumb or hang over (src/v17/profiles.js), and drawn so. How much of the difference between them the mesh keeps: the slope of drawn lean on planned.
{
  const { walls } = G.walk
  if (!walls) say(false, 'the pack says how its walls were planned (bake it again)')
  else {
    const got = drawn(G, walls), all = walls.map((w, i) => ({ w, T: w[5], p: w[6] / w[5], d: got[i] / w[5] })).filter((o) => o.d === o.d)
    say(all.length > 0.95 * walls.length, `planned walls stand where they were planned (${walls.length - all.length} of ${walls.length} not met)`)
    for (const [a, b] of LEANS) {
      const r = all.filter((o) => o.T >= a && o.T < b), mean = (k) => r.reduce((s, o) => s + o[k], 0) / r.length, p = mean('p'), d = mean('d')
      if (r.length < FEW) continue
      const kept = r.reduce((s, o) => s + (o.p - p) * (o.d - d), 0) / r.reduce((s, o) => s + (o.p - p) ** 2, 0), lean = (list) => (list.length ? (list.reduce((s, o) => s + o.d, 0) / list.length).toFixed(2) : 'none')
      say(kept >= HELD, `walls ${b === Infinity ? `over ${a}` : `of ${a} to ${b}`} m keep at least ${HELD * 100}% of their planned lean (${(kept * 100).toFixed(0)}% over ${r.length} walls; out-slopes run ${lean(r.filter((o) => o.p > 0.2))} m a metre, plumb ${lean(r.filter((o) => Math.abs(o.p) < 0.05))}, overhangs ${lean(r.filter((o) => o.p < -0.08))})`, r.filter((o) => o.p > 0.2 && o.d < 0.05).sort((x, y) => y.T - x.T).map(({ w, T, p, d }) => `${T.toFixed(0)} m tall, planned ${p.toFixed(2)}, drawn ${d.toFixed(2)}: ${look(w[0], w[4] - T / 2, w[1], w[2], w[3])}`))
    }
  }
}

// --- rot: holes in the skin, rock hanging in the air, sheets and waists
{
  const torn = holes(G, held)
  say(!torn.length, `no hole in the skin (${torn.length} edges with nothing beyond them, ${torn.reduce((a, e) => a + e.m, 0).toFixed(0)} m)`, torn.sort((a, b) => b.m - a.m).map(({ at, m }) => `${m.toFixed(1)} m: ${look(...at)}`))

  const nt = I.length / 3, V = P.length / 3, root = new Int32Array(V).map((_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i }, key = new Map()
  // The tiles repeat the points along their seams.
  for (let v = 0; v < V; v++) { const id = `${Math.round(P[v * 3] * 25)},${Math.round(P[v * 3 + 1] * 25)},${Math.round(P[v * 3 + 2] * 25)}`, u = key.get(id); if (u === undefined) key.set(id, v); else root[find(v)] = find(u) }
  for (let t = 0; t < nt; t++) { root[find(I[t * 3])] = find(I[t * 3 + 1]); root[find(I[t * 3 + 1])] = find(I[t * 3 + 2]) }
  const box = new Map()
  for (let t = 0; t < nt; t++) { const r = find(I[t * 3]), v = I[t * 3] * 3, b = box.get(r) ?? { n: 0, vol: 0, p: [P[v], P[v + 1], P[v + 2]], lo: Infinity }; const a = v, c = I[t * 3 + 1] * 3, d = I[t * 3 + 2] * 3; b.n++; b.lo = Math.min(b.lo, P[v + 1]); b.vol += (P[a] * (P[c + 1] * P[d + 2] - P[c + 2] * P[d + 1]) + P[a + 1] * (P[c + 2] * P[d] - P[c] * P[d + 2]) + P[a + 2] * (P[c] * P[d + 1] - P[c + 1] * P[d])) / 6; box.set(r, b) }
  const most = Math.max(...[...box.values()].map((b) => b.n)), loose = [...box.values()].filter((b) => b.n < most && b.lo > -1 && held(b.p[0], b.p[2]))
  say(!loose.length, `no rock hangs in the air (${loose.length} pieces)`, loose.map((b) => `${b.n} triangles: ${look(...b.p)}`))

  const flat = sheets(G, free)
  say(!flat.length, `no sheet of rock under ${SLAB} m thick is wider than a lip (${flat.length})`, flat.map(({ m2, at }) => `${m2.toFixed(1)} m2: ${look(...at)}`))

  const thin = waists(G, held)
  say(!thin.length, `no rock stands on a waist under ${NECK} m2 (${thin.length})`, thin.map(({ m2, at }) => `${m2.toFixed(1)} m2: ${look(...at)}`))
}

// --- the seams between tiles of unlike levels, as their skirts close them
{
  const b = readFileSync(`public/world-v17/${name}/land.bin`), { list, out } = seams(index, b.buffer.slice(b.byteOffset, b.byteOffset + b.length), SIDES, held), all = (l) => l.reduce((a, g) => a + g.m2, 0).toFixed(1), told = (g) => `${g.tall.toFixed(2)} m tall, ${g.m2.toFixed(1)} m2, levels ${g.l} and ${g.m}: ${look(...g.at)}`
  const gaps = list.filter((g) => g.tall > SLIT), proud = out.filter((g) => g.tall > SLIT)
  say(!gaps.length, `no seam between two levels of detail is open over ${SLIT} m (${gaps.length} of their meetings; ${all(list)} m2 in all)`, gaps.map(told))
  say(!proud.length, `no skirt stands out of its own tile's rock over ${SLIT} m (${proud.length} of them; ${all(out)} m2 in all)`, proud.map(told))
}

// --- the budget: the viewer's own choice of tiles, seen on foot and from the air over a spread of rooms
{
  const pick = makePick(index), nodes = G.walk.nodes
  const half = (FOV / 2) * Math.PI / 180, views = []
  for (let i = 0; i < nodes.length; i += Math.max(1, Math.floor(nodes.length / 120))) for (const up of [1.6, 30]) {
    const e = [nodes[i][0], nodes[i][1] + up, nodes[i][2]], out = pick(...e)
    for (let y = 0; y < 12; y++) {
      const yaw = (y * Math.PI) / 6, side = [yaw + half, yaw - half].map((a) => [Math.sin(a), Math.cos(a)]), fore = [Math.sin(yaw), Math.cos(yaw)]
      // A box is out of sight where all of it lies past either side of the view, or behind the eye.
      const sees = (t) => { let a = -Infinity, b = -Infinity, f = -Infinity; for (let c = 0; c < 4; c++) { const x = t.x + (c & 1) * t.s - e[0], z = t.z + (c >> 1) * t.s - e[2]; a = Math.max(a, side[0][0] * z - side[0][1] * x); b = Math.max(b, side[1][1] * x - side[1][0] * z); f = Math.max(f, fore[0] * x + fore[1] * z) } return a > 0 && b > 0 && f > 1e-6 }
      let m = 0, c = 0
      for (const [t, n] of out) if (sees(t)) { m += n / 3; c++ }
      views.push([m, c, e, yaw])
    }
  }
  views.sort((a, b) => b[0] - a[0])
  const q = (f) => `${(views[Math.floor(views.length * f)][0] / 1000).toFixed(0)}k`
  say(views[0][0] <= BUDGET, `no view holds over ${BUDGET / 1000}k terrain triangles (worst ${q(0)}, 95th percentile ${q(0.05)}, median ${q(0.5)}; worst ${Math.max(...views.map((v) => v[1]))} draw calls)`, views.slice(0, 5).map(([m, c, e, a]) => `${(m / 1000).toFixed(0)}k in ${c} tiles: http://localhost:6271/v17.html?w=${name}&cam=${[...e, e[0] + 50 * Math.sin(a), e[1], e[2] + 50 * Math.cos(a)].map((v) => v.toFixed(0)).join(',')}`))
}
writeFileSync(`public/world-v17/${name}/shape-gate.json`, JSON.stringify(failed)) // the viewer tells it
console.log(failed.length ? `${failed.length} checks failed` : 'all clear'); process.exit(failed.length ? 1 : 0)
