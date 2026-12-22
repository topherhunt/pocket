// The swamps of v18 (design/pocket/24-terrain-v18.md, Swamp): lumpy islands and spits, with curved channels between them too deep to wade. Laid on the grid over the plan's rooms, read from the island's own coordinates so that every sector's solve makes the same ground. Three-free.
import { noise2, hash2, cell2, clamp, lerp, smoothstep } from '../v16/noise.js'
import { distances, pieces } from './grid.js'

const SWAMP = 4
const ISLE = 50, BEND = [21, 6] // how far apart (m) the islands' middles stand, and how far their channels wander, by octave (m)
const HALF = [3, 6.5], BROAD = [9, 13], KIND = [0.2, 0.86] // half a channel's width (m), and a broad one's; the share of the borders between islands that hold none, and past which one is broad
const COAST = [5, 2] // how far (m) a shore strays, by octave
const SOFT = 3 // how widely (m) two channels round into each other
const ROUND = { bay: 3, cape: 6 } // the tightest curves (m) of an inlet and of a point of land
const RIM = [4, 3] // land kept (m) where the swamp ends, and how far that strays
const HEM = 3 // how far (m) in from the swamp's end its ground still settles with what lies about it
const APART = 4.2 // no two islands stand nearer than twice this (m)
const LEAST = 220 // the smallest island (m2)
export const SHELF = { wide: 2.6, down: 0.8, drop: 1.1, bed: [2.4, 1.8] } // from the shore: water to wade this far out (m) and to this depth, then a drop this wide to a bed this deep, least and the spread on top
const HILL = { slope: 0.33, low: 0.35, dome: 1.1, over: 9, lump: 0.45, tall: 1.6, wide: 26 } // how steeply an island climbs from its shore, how high it lies there, how much more it humps toward its middle and over how many metres, its lumps, and its hills' height over that and width (m)
const CRAG = { size: 7.5, from: 0.02, share: 0.55, steps: [0.75, 2.3], high: 1.3 } // outcrops: a slab's width (m), where they gather, how many of the slabs there, the two heights one stands over its ground, and the highest ground a tall one stands on

/** Lays islands, channels and outcrops on every swamp of the grid. Rooms that lie on two islands become two. G.still: 1 on the ground laid, which nothing settles after. Returns { islands, land, water, crags }: how many, and their ground (m2). */
export function swamp(G, RES) {
  const { w, h, n, room, y, wl, S, x0, z0 } = G, wet = (k) => room[k] >= 0 && G.biome[room[k]] === SWAMP && wl[k] > 0
  const on = new Uint8Array(n), past = new Uint8Array(n)
  let any = false
  G.still = new Uint8Array(n)
  for (let k = 0; k < n; k++) { if (wet(k)) { on[k] = 1; any = true } else if (room[k] !== -2) past[k] = 1 }
  if (!any) return { islands: 0, land: 0, water: 0, crags: 0 }
  const E = distances(past, w, h).d, land = new Uint8Array(n)
  const X = (k) => x0 + (k % w) * RES, Q = (k) => z0 + Math.floor(k / w) * RES, unit = (v) => (v >>> 8) / 16777216
  for (let k = 0; k < n; k++) if (on[k]) land[k] = shore(X(k), Q(k), Math.sqrt(E[k]) * RES, S) > 0 ? 1 : 0
  // Shores curve: inlets too narrow to round are filled, then points of land too sharp are taken off.
  const grow = (v, by) => { const m = new Uint8Array(n); for (let k = 0; k < n; k++) m[k] = land[k] === v && on[k] || (v && past[k]) ? 1 : 0; const d = distances(m, w, h).d; for (let k = 0; k < n; k++) if (on[k] && d[k] <= (by / RES) ** 2) land[k] = v }
  grow(1, ROUND.bay); grow(0, ROUND.bay + ROUND.cape); grow(1, ROUND.cape)
  // Islands too small go under, and two that stand too near are cut back from the line between them, until neither happens.
  const R = Math.ceil(APART / RES)
  let P, D
  for (let round = 0; ; round++) {
    if (round > 12) throw new Error('v18 swamp: its islands never come apart')
    P = pieces(w, h, (k) => land[k] === 1 || past[k] === 1, () => true)
    let moved = false
    for (let k = 0; k < n; k++) if (land[k] && P.size[P.of[k]] * RES * RES < LEAST) { land[k] = 0; moved = true }
    if (moved) continue
    const dry = new Uint8Array(n)
    for (let k = 0; k < n; k++) dry[k] = land[k] | past[k]
    D = distances(dry, w, h)
    const whose = (k) => P.of[D.near[k]]
    for (let k = 0; k < n - w; k++) for (const l of [k + 1, k + w]) {
      if ((!on[k] && !on[l]) || D.near[k] < 0 || D.near[l] < 0 || whose(k) === whose(l)) continue
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const c = k + b * w + a; if (a * a + b * b <= R * R && land[c]) { land[c] = 0; moved = true } }
    }
    if (!moved) break
  }
  // Water: a shelf to wade along every shore, then a drop to the bed, where there is room for one.
  const bay = pieces(w, h, (k) => on[k] === 1 && !land[k] && Math.sqrt(D.d[k]) * RES > SHELF.wide, () => true), deep = new Uint8Array(bay.size.length)
  for (let k = 0; k < n; k++) if (bay.of[k] >= 0 && Math.sqrt(D.d[k]) * RES > SHELF.wide + SHELF.drop) deep[bay.of[k]] = 1
  const sea = new Uint8Array(n)
  for (let k = 0; k < n; k++) sea[k] = on[k] && !land[k] ? 1 : 0
  const L = distances(sea, w, h).d, bio = [], ids = new Map(), first = new Map(), stats = { islands: 0, land: 0, water: 0, crags: 0 }, base = new Float32Array(n)
  for (let k = 0; k < n; k++) {
    if (!on[k]) continue
    if (E[k] * RES * RES >= HEM * HEM) G.still[k] = 1
    const x = X(k), z = Q(k)
    if (sea[k]) {
      const d = Math.sqrt(D.d[k]) * RES, bed = SHELF.bed[0] + SHELF.bed[1] * smoothstep(SHELF.wide + 1, SHELF.wide + 5, d) * (0.5 + 0.5 * noise2(x / 19, z / 19, S + 401))
      y[k] = wl[k] - (deep[bay.of[k]] ? lerp(SHELF.down, bed, smoothstep(SHELF.wide, SHELF.wide + SHELF.drop, d)) : Math.min(1, d / SHELF.wide) * SHELF.down)
      stats.water++
    } else {
      const own = wl[k] + rise(x, z, Math.sqrt(L[k]) * RES, S), edge = Math.sqrt(E[k]) * RES
      base[k] = own; y[k] = lerp(Math.max(y[k], wl[k] + 0.35), own, smoothstep(0.5, 6, edge))
      stats.land++
    }
    // A room is one island's, its share of the water with it.
    const isle = P.of[D.near[k]], id = `${room[k]}:${isle}`
    if (!first.has(room[k])) { first.set(room[k], isle); ids.set(id, room[k]) }
    if (!ids.has(id)) { ids.set(id, G.count + bio.length); bio.push(SWAMP) }
  }
  const was = room.slice()
  for (let k = 0; k < n; k++) if (on[k]) room[k] = ids.get(`${was[k]}:${P.of[D.near[k]]}`)
  // Outcrops: angular slabs standing out of the islands, some climbed and some not.
  const slabs = new Map()
  for (let k = 0; k < n; k++) {
    if (!land[k] || L[k] * RES * RES < 6 || E[k] * RES * RES < 49) continue
    const x = X(k), z = Q(k)
    const c = cell2((x + 0.9 * noise2(x / 4, z / 4, S + 402)) / CRAG.size, (z + 0.9 * noise2(x / 4, z / 4, S + 403)) / CRAG.size, S + 404), cx = c[4] * CRAG.size, cz = c[5] * CRAG.size, key = `${cx},${cz}`, u = unit(hash2(c[2] & 65535, c[2] >>> 16, S + 405)), v = unit(hash2(c[2] & 65535, c[2] >>> 16, S + 406))
    if (noise2(cx / 34, cz / 34, S + 407) < CRAG.from || u > CRAG.share) continue
    const at = Math.round((cz - z0) / RES) * w + Math.round((cx - x0) / RES)
    if (!slabs.has(key)) slabs.set(key, !land[at] ? null : { id: G.count + bio.push(SWAMP) - 1, y: base[at] + CRAG.steps[v < 0.45 && base[at] - wl[at] < CRAG.high ? 1 : 0], gx: 0.22 * (v - 0.5), gz: 0.44 * (u / CRAG.share - 0.5) })
    const s = slabs.get(key)
    if (s) { room[k] = s.id; y[k] = s.y + s.gx * (x - cx) + s.gz * (z - cz) }
  }
  G.biome = Uint8Array.from([...G.biome, ...bio]); G.count += bio.length
  stats.islands = new Set([...ids.keys()].map((i) => i.split(':')[1])).size; stats.crags = [...slabs.values()].filter(Boolean).length
  stats.land = Math.round(stats.land * RES * RES); stats.water = Math.round(stats.water * RES * RES)
  return stats
}

/** Over 0 where the swamp is land at (x, z), about metres from the shore. edge: how far (m) the swamp's end lies. */
function shore(x, z, edge, S) {
  const u = (x + BEND[0] * noise2(x / 58, z / 58, S + 410) + BEND[1] * noise2(x / 21, z / 21, S + 411)) / ISLE, v = (z + BEND[0] * noise2(x / 58, z / 58, S + 412) + BEND[1] * noise2(x / 21, z / 21, S + 413)) / ISLE
  const at = []
  let best = 0
  for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) {
    const i = Math.floor(u) + a, j = Math.floor(v) + b, q = hash2(i, j, S + 414), px = i + 0.12 + 0.76 * ((q & 1023) / 1023), pz = j + 0.12 + 0.76 * (((q >>> 10) & 1023) / 1023)
    at.push([px, pz, (px - u) ** 2 + (pz - v) ** 2, q])
    if (at[at.length - 1][2] < at[best][2]) best = at.length - 1
  }
  const [ax, az, ad, aq] = at[best]
  let sum = 0
  for (let i = 0; i < at.length; i++) {
    if (i === best) continue
    const [bx, bz, bd, bq] = at[i], t = (hash2(Math.min(aq, bq) & 0xffff, Math.max(aq, bq) & 0xffff, S + 415) >>> 8) / 16777216
    if (t < KIND[0]) continue
    const half = t < KIND[1] ? lerp(...HALF, (t - KIND[0]) / (KIND[1] - KIND[0])) : lerp(...BROAD, (t - KIND[1]) / (1 - KIND[1]))
    sum += Math.exp(-(((bd - ad) / (2 * Math.hypot(bx - ax, bz - az))) * ISLE - half) / SOFT)
  }
  const s = (sum ? -SOFT * Math.log(sum) : ISLE) + COAST[0] * noise2(x / 18, z / 18, S + 416) + COAST[1] * noise2(x / 7, z / 7, S + 417)
  return Math.max(s, RIM[0] + RIM[1] * noise2(x / 14, z / 14, S + 418) - edge)
}

/** How high (m) an island stands over the water `in` metres from its shore. */
function rise(x, z, far, S) {
  const hill = HILL.tall * smoothstep(0.05, 0.55, noise2(x / HILL.wide, z / HILL.wide, S + 420)), lump = HILL.lump * noise2(x / 9, z / 9, S + 421) + 0.12 * noise2(x / 3.5, z / 3.5, S + 422)
  const cap = 0.1 + HILL.slope * far, top = Math.max(0.2, HILL.low + HILL.dome * (1 - Math.exp(-far / HILL.over)) + lump + hill)
  // Rounded where the shore's slope meets the island's top.
  const t = clamp(0.5 + (cap - top) / 1.2, 0, 1)
  return lerp(cap, top, t) - 0.3 * t * (1 - t)
}
