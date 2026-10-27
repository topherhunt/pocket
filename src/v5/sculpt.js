// The landform lab's sculptor (bible §9 pipeline steps 3-4): a walk graph to a 1 m intent raster, then to a 3D rock field that is rock where it is >= 0 and roughly a distance in metres. All CSG is hard min/max, so edges stay sharp. Three-free; runs in node.
import { Noise } from '../sim/noise.js'
import { hash32 } from '../sim/score.js'

export const KIND = { FLOOR: 0, WALL: 1, DROP: 2, RAVINE: 3, THICKET: 4 }
// §9 Musts 6: what the body can do (`body`, `safe`) and the bands the generator keeps to (`step`, `ledge`, `death`).
export const MOVE = { step: 0.8, body: 1.5, ledge: 1.8, safe: 3, death: 5, head: 1.8 }
const NEAR = 10 // an obstacle stays out of the forbidden bands of every floor this close
const BESIDE = 6 // how far a floor pixel looks for the obstacle beside it (lean, lip)
const JOINT = 7 // joint cell spacing
const BAND = 3 // strata band height
const NONE = -60 // a wall distance meaning "no wall here"
const RAVINE_DEPTH = 20

const u01 = (...v) => (hash32(...v) >>> 0) / 4294967296
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)

function checkEdge(s) {
  const { e, a, b } = s, dy = b.y - a.y, run = s.len - a.r - b.r
  const bad = (m) => { throw new Error(`edge ${e.a}-${e.b} (${e.kind}): ${m}`) }
  if (run <= 0) bad('its nodes overlap')
  if (e.kind === 'path' || e.kind === 'hidden') { if (Math.abs(dy) / run > 0.2) bad(`grade ${(dy / run).toFixed(2)} is over 0.2`) }
  else if (e.kind === 'bridge') { if (dy !== 0) bad('a bridge is level') }
  else if (e.kind === 'drop') { if (-dy < MOVE.ledge || -dy > MOVE.safe) bad(`drops ${-dy} m, not ${MOVE.ledge}-${MOVE.safe}`) }
  else if (e.kind === 'rope') { if (-dy < MOVE.death) bad(`drops ${-dy} m, under ${MOVE.death}`) }
  else if (e.kind === 'ladder') { if (Math.abs(dy) < MOVE.death) bad(`climbs ${Math.abs(dy)} m, under ${MOVE.death}`) }
  else bad('unknown kind')
}

// Floor height along an edge at t (0 at a, 1 at b): a ramp between the clearings' rims, or a step at `split`.
function segY(s, t) {
  const { e, a, b } = s
  if (e.kind === 'path' || e.kind === 'hidden' || e.kind === 'bridge') {
    const ta = a.r / s.len, tb = 1 - b.r / s.len
    return a.y + (b.y - a.y) * clamp((t - ta) / (tb - ta), 0, 1)
  }
  return t < s.split ? a.y : b.y
}

// Separable square min or max over radius r, ignoring NaN; NaN where the window holds none.
function filter(src, n, r, pick) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length)
  const pass = (from, to, step, across) => {
    for (let a = 0; a < n; a++) {
      for (let b = 0; b < n; b++) {
        let m = NaN
        for (let d = Math.max(0, b - r); d <= Math.min(n - 1, b + r); d++) {
          const v = from[a * across + d * step]
          if (v === v && (m !== m || (pick > 0 ? v > m : v < m))) m = v
        }
        to[a * across + b * step] = m
      }
    }
  }
  pass(src, tmp, 1, n)
  pass(tmp, out, n, 1)
  return out
}

// Signed distance to a polyline's centre, minus nothing: the caller compares it with the stroke's half-width.
function polyDist(pts, x, z) {
  let best = Infinity
  for (let p = 0; p + 1 < pts.length; p++) {
    const [ax, az] = pts[p], [bx, bz] = pts[p + 1], dx = bx - ax, dz = bz - az
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1)
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t))
  }
  return best
}

export function sculpt(lab) {
  const n = lab.size + 1, N = n * n, seed = lab.seed
  const noise = new Noise(hash32(seed, 0x5c1))
  const byId = new Map(lab.nodes.map((d) => [d.id, d]))
  const segs = [], decks = []
  lab.edges.forEach((e, i) => {
    const a = byId.get(e.a), b = byId.get(e.b)
    if (!a || !b) throw new Error(`edge ${e.a}-${e.b}: unknown node`)
    const dx = b.at[0] - a.at[0], dz = b.at[1] - a.at[1]
    const s = { e, i, a, b, ax: a.at[0], az: a.at[1], dx, dz, len: Math.hypot(dx, dz), lo: 0, hi: 1, split: e.split ?? 0.5 }
    checkEdge(s)
    if (e.kind === 'bridge') {
      const [t0, t1] = e.span
      segs.push({ ...s, hi: t0 }, { ...s, lo: t1 })
      decks.push({ ...s, t0, t1, y: a.y, hw: e.w / 2 })
    } else segs.push(s)
  })

  // Pass 1, analytic: signed distance to the floor (clearings and corridors), its height, the trail centre, and the macro height the obstacles take their side from.
  const D = new Float32Array(N), F = new Float32Array(N), trail = new Float32Array(N), H = new Float32Array(N), deckY = new Float32Array(N).fill(NaN)
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const k = j * n + i
      let best = Infinity, fy = 0, cl = Infinity, sw = 0, sy = 0
      for (const d of lab.nodes) {
        const dx = i - d.at[0], dz = j - d.at[1], r = Math.hypot(dx, dz) || 1e-6
        const sd = r - d.r * (1 + 0.15 * noise.simplex2((dx / r) * 1.3 + d.at[0], (dz / r) * 1.3 + d.at[1]))
        if (sd < best) { best = sd; fy = d.y }
        const w = 1 / (r * r + 300)
        sw += w; sy += w * d.y
      }
      for (const s of segs) {
        const t = clamp(((i - s.ax) * s.dx + (j - s.az) * s.dz) / (s.len * s.len), s.lo, s.hi)
        const dist = Math.hypot(i - s.ax - s.dx * t, j - s.az - s.dz * t)
        const sd = dist - (s.e.w / 2) * (1 + (s.e.kind === 'hidden' ? 0.08 : 0.3) * noise.simplex2((t * s.len) / 14, s.i * 7.31))
        if (sd < best) { best = sd; fy = segY(s, t) }
        if (dist < cl) cl = dist
      }
      for (const dk of decks) {
        const t = ((i - dk.ax) * dk.dx + (j - dk.az) * dk.dz) / (dk.len * dk.len)
        if (t >= dk.t0 && t <= dk.t1 && Math.hypot(i - dk.ax - dk.dx * t, j - dk.az - dk.dz * t) < dk.hw) deckY[k] = dk.y
      }
      D[k] = best; F[k] = fy; trail[k] = cl
      H[k] = sy / sw + 7 * noise.fbm(i / 55 + 3.1, j / 55 - 1.7, 3)
    }
  }

  // The floor levels near each pixel, bridge decks included, so an obstacle can stay clear of all of them.
  const S = new Float32Array(N)
  for (let k = 0; k < N; k++) S[k] = D[k] < 0 ? F[k] : deckY[k]
  const lo = filter(S, n, NEAR, -1), hi = filter(S, n, NEAR, 1)

  const force = new Uint8Array(N)
  lab.strokes.forEach((st, si) => {
    const kind = KIND[st.kind.toUpperCase()]
    if (kind === undefined) throw new Error(`stroke ${si}: unknown kind ${st.kind}`)
    for (let k = 0; k < N; k++) {
      const i = k % n, j = (k / n) | 0
      if (polyDist(st.pts, i, j) < st.half * (1 + 0.25 * noise.simplex2(i / 9, j / 9 + si * 5))) force[k] = kind
    }
  })

  // Pass 2: each off-floor pixel's obstacle. Uphill of its floor a wall, downhill a drop, level a thicket; every one at least `death` above or below every floor near it, so no step between them is ambiguous.
  const kind = new Uint8Array(N), O = new Float32Array(N)
  for (let k = 0; k < N; k++) {
    const i = k % n, j = (k / n) | 0
    if (D[k] < 0) { kind[k] = KIND.FLOOR; O[k] = F[k]; continue }
    const f = F[k], l = Math.min(lo[k] === lo[k] ? lo[k] : f, f), u = Math.max(hi[k] === hi[k] ? hi[k] : f, f)
    const rough = noise.fbm(i / 23 - 5, j / 23 + 9, 2), h = H[k]
    let fk = force[k]
    if (!fk && deckY[k] === deckY[k]) fk = KIND.DROP // a deck spans open air, never a wall
    if (!fk && (i < 4 || j < 4 || i > n - 5 || j > n - 5)) fk = KIND.WALL
    const d = h - f
    const k2 = fk || (d > 2 ? KIND.WALL : d < -2 ? KIND.DROP : KIND.THICKET)
    kind[k] = k2
    if (k2 === KIND.RAVINE) O[k] = l - RAVINE_DEPTH
    else if (k2 === KIND.WALL) O[k] = fk ? Math.max(h + 8 + 3 * rough, u + 8) : clamp(h + 6 + 4 * rough, u + MOVE.death, u + 16)
    else if (k2 === KIND.DROP) O[k] = Math.floor(clamp(h - 6 + 3 * rough, l - 15, l - MOVE.death) / 2.5) * 2.5 // terraced, not rolling
    else O[k] = f
  }

  // Pass 3: the field's per-pixel inputs. Ow is the top of the wall that leans over a pixel, Ol the low ground under it, Dw the distance into that wall, lip how far a floor's edge overhangs the drop beside it, foot the highest floor nearby (a wall is plumb below foot + 2.5).
  const Ow = new Float32Array(N), Ol = new Float32Array(N), Dw = new Float32Array(N).fill(NONE), lip = new Float32Array(N), foot = new Float32Array(N)
  for (let k = 0; k < N; k++) {
    const kk = kind[k]
    foot[k] = hi[k] === hi[k] ? Math.max(hi[k], F[k]) : F[k]
    if (kk === KIND.WALL) { Ow[k] = O[k]; Ol[k] = F[k]; Dw[k] = D[k] }
    else if (kk === KIND.THICKET) { Ow[k] = F[k]; Ol[k] = F[k] }
    else if (kk !== KIND.FLOOR) { Ow[k] = O[k]; Ol[k] = O[k] }
    else {
      Ow[k] = Ol[k] = F[k] - 30
      if (D[k] < -BESIDE) continue
      const i = k % n, j = (k / n) | 0
      let bd = Infinity, q = -1
      for (let b = Math.max(0, j - BESIDE); b <= Math.min(n - 1, j + BESIDE); b++) {
        for (let a = Math.max(0, i - BESIDE); a <= Math.min(n - 1, i + BESIDE); a++) {
          const m = b * n + a, dd = (a - i) ** 2 + (b - j) ** 2
          if (kind[m] !== KIND.FLOOR && dd < bd) { bd = dd; q = m }
        }
      }
      if (q < 0) continue
      if (kind[q] === KIND.WALL) { Ow[k] = O[q]; Dw[k] = D[k] }
      else if (kind[q] === KIND.DROP || kind[q] === KIND.RAVINE) {
        Ow[k] = Ol[k] = O[q]
        lip[k] = 2.5 * clamp(0.5 + 0.9 * noise.simplex2(i / 17 + 40, j / 17), 0, 1)
      }
    }
  }
  const ravF = new Float32Array(N)
  for (let k = 0; k < N; k++) ravF[k] = kind[k] === KIND.RAVINE ? 1 : NaN
  const rav = filter(ravF, n, 4, 1)

  let y0 = Infinity, y1 = -Infinity
  for (let k = 0; k < N; k++) {
    y0 = Math.min(y0, kind[k] === KIND.FLOOR ? F[k] : O[k])
    y1 = Math.max(y1, Ow[k], F[k])
  }
  const yMin = Math.floor(y0) - 3, yMax = Math.ceil(y1) + 6, ny = yMax - yMin + 1

  // A cave mouth: a tunnel cut level into the wall behind its node, ending in rock (§9 What v5 changes: caves).
  let cave = null
  if (lab.cave) {
    const nd = byId.get(lab.cave.node), [dx, dz] = lab.cave.dir, dl = Math.hypot(dx, dz)
    cave = { x: nd.at[0], z: nd.at[1], dx: dx / dl, dz: dz / dl, y: nd.y, open: nd.r, len: nd.r + 8, half: 2 }
  }

  // Joint cells: a jittered grid whose cells each recess, lean and top out by their own amount, so walls break into blocks.
  const cell = { id: 0, lean: 0, recess: 0, top: 0 }
  function cellAt(x, z) {
    const gx = Math.floor(x / JOINT), gz = Math.floor(z / JOINT)
    let best = Infinity, id = 0
    for (let b = gz - 1; b <= gz + 1; b++) {
      for (let a = gx - 1; a <= gx + 1; a++) {
        const px = (a + 0.1 + 0.8 * u01(seed, a, b, 1)) * JOINT, pz = (b + 0.1 + 0.8 * u01(seed, a, b, 2)) * JOINT
        const dd = (x - px) ** 2 + (z - pz) ** 2
        if (dd < best) { best = dd; id = hash32(seed, a, b) }
      }
    }
    cell.id = id
    cell.lean = u01(id, 3) < 0.35 ? 0 : 1 + 3 * u01(id, 4)
    cell.recess = 1.2 * u01(id, 5)
    cell.top = 3 * u01(id, 6)
    return cell
  }

  // The rock at height y over a column whose inputs are in c (one pixel's, or bilinear between four).
  function colV(c, y) {
    // The undercut starts over a metre down, or the 1 m lattice misses the shelf above it and the floor's edge reads low.
    const u = c.lip > 0 ? c.lip * clamp((c.F - 1.2 - y) / 4, 0, 1) : 0
    let v = Math.min(c.F - y, -c.D - u)
    // A wall is plumb up to 2.5 m over the highest floor near it: a notch or ledge lower down would be a step in the forbidden band, from that floor or from the one below it.
    let face = 0
    if (y >= c.foot + 2.5) {
      const b = Math.floor(y / BAND)
      face = (u01(seed, b, 7) * 2 - 1) * 0.9 + (u01(cell.id, b, 8) * 2 - 1) * 0.4 - cell.recess + cell.lean * clamp((y - c.foot - 3.5) / 8, 0, 1)
    }
    v = Math.max(v, Math.min(c.Ow + cell.top - y, c.Dw + face))
    return Math.max(v, c.Ol - y)
  }

  function extra(v, x, y, z) {
    for (const dk of decks) {
      const t = ((x - dk.ax) * dk.dx + (z - dk.az) * dk.dz) / (dk.len * dk.len)
      if (t < dk.t0 - 0.04 || t > dk.t1 + 0.04) continue
      const e = Math.hypot(x - dk.ax - dk.dx * t, z - dk.az - dk.dz * t)
      const tm = (dk.t0 + dk.t1) / 2, half = (dk.t1 - dk.t0) / 2 + 0.04, q = (t - tm) / half
      const dv = Math.min(dk.hw - e, dk.y - y, y - (dk.y - 1.6 - 9 * q * q), (half - Math.abs(t - tm)) * dk.len)
      if (dv > v) v = dv
    }
    if (cave) {
      const rx = x - cave.x, rz = z - cave.z
      const a = rx * cave.dx + rz * cave.dz, e = Math.abs(rx * cave.dz - rz * cave.dx), hgt = y - cave.y
      const roof = 3 + 1.5 * Math.sqrt(Math.max(0, 1 - (e / cave.half) ** 2))
      const tv = Math.min(a + 1, cave.len - a, cave.half - e, roof - hgt, hgt)
      if (-tv < v) v = -tv
    }
    return v
  }

  const KEYS = ['F', 'D', 'Dw', 'Ow', 'Ol', 'lip', 'foot']
  const ARR = [F, D, Dw, Ow, Ol, lip, foot]
  const c = Object.fromEntries(KEYS.map((key) => [key, 0]))
  function sample(x, z) {
    const fx = clamp(x, 0, n - 1.001), fz = clamp(z, 0, n - 1.001)
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, k = j * n + i
    for (let a = 0; a < ARR.length; a++) {
      const A = ARR[a]
      c[KEYS[a]] = (A[k] * (1 - tx) + A[k + 1] * tx) * (1 - tz) + (A[k + n] * (1 - tx) + A[k + n + 1] * tx) * tz
    }
    cellAt(x, z)
  }

  /** The rock field at (x, y, z): >= 0 is rock. */
  function at(x, y, z) {
    sample(x, z)
    return extra(colV(c, y), x, y, z)
  }

  /** The field on the 1 m lattice, column-major: value at (i, yMin + y, j) is grid[(j * n + i) * ny + y]. */
  function fillGrid() {
    const grid = new Float32Array(N * ny)
    const box = (x, z) => decks.some((dk) => {
      const t = ((x - dk.ax) * dk.dx + (z - dk.az) * dk.dz) / (dk.len * dk.len)
      return t > dk.t0 - 0.06 && t < dk.t1 + 0.06 && Math.hypot(x - dk.ax - dk.dx * t, z - dk.az - dk.dz * t) < dk.hw + 2
    }) || (cave && Math.hypot(x - cave.x, z - cave.z) < cave.len + 3)
    for (let k = 0; k < N; k++) {
      const i = k % n, j = (k / n) | 0
      for (let a = 0; a < ARR.length; a++) c[KEYS[a]] = ARR[a][k]
      cellAt(i, j)
      const more = box(i, j), base = k * ny
      for (let y = 0; y < ny; y++) {
        const v = colV(c, yMin + y)
        grid[base + y] = more ? extra(v, i, yMin + y, j) : v
      }
    }
    return grid
  }

  /** Whether (x, z) lies over the cave's tunnel. */
  function inCave(x, z) {
    if (!cave) return false
    const rx = x - cave.x, rz = z - cave.z, a = rx * cave.dx + rz * cave.dz
    return a > -1 && a < cave.len && Math.abs(rx * cave.dz - rz * cave.dx) < cave.half
  }

  return { lab, n, N, ny, yMin, yMax, D, F, trail, kind, O, rav, deckY, decks, segs, cave, byId, at, fillGrid, segY, inCave }
}
