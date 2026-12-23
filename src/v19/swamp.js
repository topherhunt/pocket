// The swamps of v19 (design/pocket/24-terrain-v18.md, Swamp): lumpy islands and spits, with curved channels between them too deep to wade. Laid on the grid over the plan's rooms, read from the island's own coordinates so that every sector's solve makes the same ground. Three-free.
import { noise2, hash2, clamp, lerp, smoothstep } from '../v16/noise.js'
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
export const SHELF = { wide: 2.6, down: 0.8, drop: 1.1, bed: [2.25, 4.6] } // from the shore: water to wade this far out (m) and to this depth, then a drop this wide to a bed this deep, least and most
const HILL = { slope: 0.33, low: 0.35, dome: 1.4, over: 9, lump: 0.45, tall: 2.6, wide: 26 } // how steeply an island climbs from its shore, how high it lies there, how much more it humps toward its middle and over how many metres, its lumps, and its hills' height over that and width (m)
const CRAG = { cell: 13, from: -0.2, share: 0.85, apart: 11, ledged: 0.65, ledge: [1.9, 2.4], mound: [1, 3], slope: 0.44, side: 0.34, half: [1.8, 4], deep: [2.5, 4.5], crown: 1, run: 7, two: 0.4, in: 2, bank: 0.42, blend: 0.7 } // outcrops: the lattice they are drawn on (m), where they gather, how many of its places hold one and the nearest two stand (m), how many have a ledge, its height, a plain one's height (m), how steeply a plain one climbs, and a ledged one, whose crest climbs too (each in all under the shape gate's 27 degrees), half the crest's width, how far back it runs, how much higher it lies there than at the ledge and how far behind it that is reached (m), how many break off on a flank too, how far in from the shore they keep (m) and how steeply they may rise from it, and how widely (m) their slopes round into the ground

/** Lays islands, channels and outcrops on every swamp of the grid. Rooms that lie on two islands become two. G.still: 1 on the ground laid, which nothing settles after. Returns { islands, land, water, mounds, ledged }: how many, and their ground (m2). */
export function swamp(G, RES) {
  const { w, h, n, room, y, wl, S, x0, z0 } = G, wet = (k) => room[k] >= 0 && G.biome[room[k]] === SWAMP && wl[k] > 0
  const on = new Uint8Array(n), past = new Uint8Array(n)
  let any = false
  G.still = new Uint8Array(n)
  for (let k = 0; k < n; k++) { if (wet(k)) { on[k] = 1; any = true } else if (room[k] !== -2) past[k] = 1 }
  if (!any) return { islands: 0, land: 0, water: 0, mounds: 0, ledged: 0 }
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
    if (round > 12) throw new Error('v19 swamp: its islands never come apart')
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
  const L = distances(sea, w, h).d, bio = [], ids = new Map(), first = new Map(), stats = { islands: 0, land: 0, water: 0, mounds: 0, ledged: 0 }, base = new Float32Array(n)
  for (let k = 0; k < n; k++) {
    if (!on[k]) continue
    if (E[k] * RES * RES >= HEM * HEM) G.still[k] = 1
    const x = X(k), z = Q(k)
    if (sea[k]) {
      const d = Math.sqrt(D.d[k]) * RES, bed = deeps(x, z, d, S)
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
  // Outcrops: hills that climb gently and break off in a ledge on one side or two, and some with none.
  const at = (px, pz) => Math.round((pz - z0) / RES) * w + Math.round((px - x0) / RES), firm = (k) => land[k] && L[k] * RES * RES >= CRAG.in ** 2 && E[k] * RES * RES >= 49 && G.still[k]
  const kept = new Uint8Array(n) // both sides of every ledge laid, which no later hill may raise
  const lay = (on) => {
    for (const [k, v] of on) y[k] = base[k] = v
    for (const [k] of on) if ([1, -1, w, -w].some((o) => Math.abs(y[k + o] - y[k]) > 0.95)) for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) kept[k + b * w + a] = 1
  }
  const spot = (i, j) => {
    const q = hash2(i, j, S + 404), r = hash2(i, j, S + 405), x = (i + 0.15 + 0.7 * ((q & 1023) / 1023)) * CRAG.cell, z = (j + 0.15 + 0.7 * (((q >>> 10) & 1023) / 1023)) * CRAG.cell
    return unit(r) < CRAG.share && noise2(x / 34, z / 34, S + 407) > CRAG.from ? { x, z, rank: r, id: q } : null
  }
  for (let j = Math.floor(z0 / CRAG.cell); j * CRAG.cell < z0 + h * RES; j++) for (let i = Math.floor(x0 / CRAG.cell); i * CRAG.cell < x0 + w * RES; i++) {
    const s = spot(i, j)
    if (!s || s.x < x0 + 2 || s.z < z0 + 2 || s.x > x0 + w * RES - 2 || s.z > z0 + h * RES - 2 || !firm(at(s.x, s.z))) continue
    let first = true
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const o = a || b ? spot(i + a, j + b) : null; if (o && o.rank > s.rank && Math.hypot(o.x - s.x, o.z - s.z) < CRAG.apart) first = false }
    if (!first) continue
    const luck = (n) => unit(hash2(s.id & 65535, s.id >>> 16, S + 430 + n))
    let on = null
    for (let t = 0; t < 16 && !on && luck(0) < CRAG.ledged; t++) on = broken(s, luck, (luck(1) + t / 8) * 2 * Math.PI, t < 8 ? 1 : 0.6)
    if (on) { const id = G.count + bio.push(SWAMP) - 1; for (const [k, v] of on) if (v > base[k] + 0.05) room[k] = id; lay(on); stats.ledged++; continue }
    for (let t = 0; t < 10 && !on; t++) on = mound(s, luck, t)
    if (on) { lay(on); stats.mounds++ }
  }
  /** The cells a hill raises and each one's height, or null where it does not lie wholly on firm ground. fall(dx, dz): how far (m) a point lies down the hill's side, or -1 past its ledge. crown(dx, dz): how much (m) its crest rises over `top`. */
  function raised(s, top, slope, fall, crown = () => 0) {
    const out = [], R = Math.ceil(14 / RES), m = at(s.x, s.z)
    for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) {
      const k = m + b * w + a, d = fall(a * RES, b * RES)
      if (d < 0) continue
      const free = top + crown(a * RES, b * RES) - slope * (Math.sqrt(d * d + 1) - 1) + 0.12 * noise2(X(k) / 4, Q(k) / 4, S + 402), most = wl[m] + 0.2 + CRAG.bank * Math.sqrt(L[k]) * RES, v = Math.min(free, most), t = clamp(0.5 + (v - (base[k] || -99)) / (2 * CRAG.blend), 0, 1)
      if (!t || !firm(k)) { if (d < 1) return null; continue }
      if (d < 1 && most < free) return null
      const up = lerp(base[k], v, t) + CRAG.blend * t * (1 - t)
      if (kept[k] && up > base[k] + 0.05) return null
      out.push([k, kept[k] ? base[k] : up])
    }
    return out
  }
  /** A hill that climbs toward angle a and breaks off there, its crest `share` of its full width and its ledge within CRAG.ledge all along the crest; it runs out to nothing past the crest's ends. */
  function broken(s, luck, a, share) {
    const c = Math.cos(a), q = Math.sin(a), half = share * lerp(...CRAG.half, luck(2)), deep = lerp(...CRAG.deep, luck(3)), two = luck(4) < CRAG.two, front = (v) => 1 + 1.1 * noise2(v / 3, s.rank & 1023, S + 403) - 0.035 * v * v
    let lo = Infinity, hi = -Infinity
    const foot = (u, v) => { const k = at(s.x + c * u - q * v, s.z + q * u + c * v); if (!firm(k)) return false; lo = Math.min(lo, base[k]); hi = Math.max(hi, base[k]); return true }
    for (let v = -half; v <= half + (two ? 1 : 0); v += RES) if (!foot(front(v) + 1, v)) return null
    if (two) for (let u = 0; u < 2.5; u += RES) if (!foot(front(half) - u, half + 1)) return null
    if (hi + CRAG.ledge[0] > lo + CRAG.ledge[1]) return null
    return raised(s, lerp(hi + CRAG.ledge[0], lo + CRAG.ledge[1], luck(5)), CRAG.side, (dx, dz) => { const u = dx * c + dz * q, v = dz * c - dx * q; return u > front(v) || (two && v > half) ? -1 : Math.hypot(Math.max(0, -deep - u), Math.max(0, Math.abs(v) - half)) }, (dx, dz) => { const v = dz * c - dx * q; return CRAG.crown * smoothstep(0.5, CRAG.run, Math.min(front(v) - dx * c - dz * q, two ? half - v : Infinity)) })
  }
  /** A long low hill with no ledge, lower and turned further at each `turn` it is tried. */
  function mound(s, luck, turn) {
    const a = (luck(1) + turn / 3) * Math.PI, c = Math.cos(a), q = Math.sin(a)
    return raised(s, base[at(s.x, s.z)] + Math.max(CRAG.mound[0], lerp(...CRAG.mound, luck(5)) * (1 - 0.06 * turn)), CRAG.slope, (dx, dz) => Math.max(0, Math.hypot(dx * c + dz * q, 0.7 * (dz * c - dx * q)) - 0.8))
  }
  G.biome = Uint8Array.from([...G.biome, ...bio]); G.count += bio.length
  stats.islands = new Set([...ids.keys()].map((i) => i.split(':')[1])).size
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

/** How deep (m) the bed lies `far` metres from the shore: broad water is deepest, and holes and bars vary it everywhere. */
function deeps(x, z, far, S) {
  const open = 2.1 * smoothstep(4, 12, far) * (0.7 + 0.6 * noise2(x / 31, z / 31, S + 401)), hole = 1.5 * smoothstep(SHELF.wide + 1, 7, far) * smoothstep(-0.1, 0.6, noise2(x / 15, z / 15, S + 409))
  return clamp(SHELF.bed[0] + open + hole + 0.2 * noise2(x / 5, z / 5, S + 419), ...SHELF.bed)
}

/** How high (m) an island stands over the water `in` metres from its shore. */
function rise(x, z, far, S) {
  const hill = HILL.tall * smoothstep(0.05, 0.55, noise2(x / HILL.wide, z / HILL.wide, S + 420)), lump = HILL.lump * noise2(x / 9, z / 9, S + 421) + 0.12 * noise2(x / 3.5, z / 3.5, S + 422)
  const cap = 0.1 + HILL.slope * far, top = Math.max(0.2, HILL.low + HILL.dome * (1 - Math.exp(-far / HILL.over)) + lump + hill)
  // Rounded where the shore's slope meets the island's top.
  const t = clamp(0.5 + (cap - top) / 1.2, 0, 1)
  return lerp(cap, top, t) - 0.3 * t * (1 - t)
}
