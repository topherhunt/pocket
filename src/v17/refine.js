// The ground right by the viewer, made finer in memory (design/pocket/23-terrain-v17.md, Up close): a finest-level tile's sharp edges are split and rounded (Loop's weights), and its rock split finer and roughened. Nothing here is baked. Three-free.
// A tile needs nothing of its neighbours: an edge along its side, or along an end of the mesh, is never split and its points never move, so every seam and skirt stays as packed.
import { hash2 } from '../v16/noise.js'

const ROUNDS = [{ turn: 25, least: 1.2, face: 2.4 }, { turn: 30, least: 0.8, face: 1.6 }] // each split: how sharply faces must meet to be rounded off (degrees), the shortest edge split for that, and the longest edge left on rock (m)
const ROUGH = [{ wide: 2.6, high: 0.26 }, { wide: 1.2, high: 0.2 }] // the roughness laid on rock: how wide its lumps are, and how far they stand out or in (m)
const SHADE = 0.9 // how much lighter a point of rock is for each metre it stands out
const MOST = 0.25, FLOOR = 0.06 // how far a point may end from the baked surface (m): on rock, and on an edge of a floor, whose own corners stay where feet expect them
const SAME = 0.5 // faces at a point that meet more sharply than 60 degrees, one a floor and one not, are shaded apart, as tiles.js does

/** Noise from 0 to 1 as broad lumps with sharp hollows between them, -1 to 1. */
const ridge = (v) => Math.min(Math.abs(2 * v - 1) * 3, 1.6) - 1
/** Smooth noise in three dimensions, 0 to 1. */
function lumps(x, y, z, seed) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), e = (v) => v * v * (3 - 2 * v), u = e(x - i), v = e(y - j), w = e(z - k), at = (a, b, c) => hash2(i + a, k + c, seed + (j + b) * 7) / 4294967296, mix = (a, b, t) => a + (b - a) * t
  return mix(mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v), mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v), w)
}

/**
 * t: a tile of the pack, land: its buffer. Returns { ground: how many indices the ground now has, idx, pos, nor, base, flat, beds, color, aux }: pos and base in metres from the tile's corner (x, y0, z), base and flat being each point and normal as baked.
 */
export function refine(t, land) {
  const raw = new Uint16Array(land, t.at, t.nv * 4), rn = new Int8Array(land, t.at + t.nv * 8, t.nv * 4), rc = new Uint8Array(land, t.at + t.nv * 12, t.nv * 4), ra = new Uint8Array(land, t.at + t.nv * 16, t.nv * 4), ri = new Uint16Array(land, t.at + t.nv * 20, t.ni)
  const wide = t.s * 1.25, tall = Math.max(t.y1 - t.y0, 1e-3), P = [], B = [], held = [], geo = [], at = new Map() // by point of the mesh; geo: the point under each vertex
  const F = [], beds = [], color = [], aux = []
  for (let v = 0; v < t.nv; v++) {
    const key = raw[v * 4] + raw[v * 4 + 1] * 65536 + raw[v * 4 + 2] * 4294967296
    let g = at.get(key)
    if (g === undefined) {
      g = P.length / 3; at.set(key, g)
      const x = (raw[v * 4] / 65535) * wide - t.s / 8, y = (raw[v * 4 + 1] / 65535) * tall, z = (raw[v * 4 + 2] / 65535) * wide - t.s / 8
      P.push(x, y, z); B.push(x, y, z); held.push(Math.min(x, z, t.s - x, t.s - z) < 2e-3)
    }
    geo.push(g); beds.push(raw[v * 4 + 3] / 65535)
    const l = Math.hypot(rn[v * 4], rn[v * 4 + 1], rn[v * 4 + 2]) || 1
    for (let q = 0; q < 3; q++) F.push(rn[v * 4 + q] / l)
    for (let q = 0; q < 4; q++) { color.push(rc[v * 4 + q]); aux.push(ra[v * 4 + q]) }
  }
  let I = [...ri.subarray(t.is[1], t.is[2])]
  const fixed = held.slice()
  for (let i = 0; i < I.length; i++) if (aux[I[i] * 4 + 3] > 127) fixed[geo[I[i]]] = true

  ROUNDS.forEach(({ turn, least, face }) => {
    const flat = Math.cos((turn * Math.PI) / 180)
    const nt = I.length / 3, N = new Float32Array(nt * 3), E = new Map(), G = P.length / 3
    for (let f = 0; f < nt; f++) {
      const [a, b, c] = [geo[I[f * 3]] * 3, geo[I[f * 3 + 1]] * 3, geo[I[f * 3 + 2]] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1
      N[f * 3] = x / l; N[f * 3 + 1] = y / l; N[f * 3 + 2] = z / l
      for (let q = 0; q < 3; q++) {
        const i = geo[I[f * 3 + q]], j = geo[I[f * 3 + (q + 1) % 3]], key = i < j ? i * 1048576 + j : j * 1048576 + i, e = E.get(key), o = geo[I[f * 3 + (q + 2) % 3]]
        if (e) { e.faces.push(f); e.off.push(o) } else E.set(key, { i: Math.min(i, j), j: Math.max(i, j), faces: [f], off: [o], split: false, mid: -1 })
      }
    }
    const edge = (f, q) => { const i = geo[I[f * 3 + q]], j = geo[I[f * 3 + (q + 1) % 3]]; return E.get(i < j ? i * 1048576 + j : j * 1048576 + i) }
    const side = (e) => [0, 2].some((ax) => [0, t.s].some((c) => Math.abs(B[e.i * 3 + ax] - c) < 2e-3 && Math.abs(B[e.j * 3 + ax] - c) < 2e-3))
    const sharp = new Uint8Array(nt)
    for (const e of E.values()) {
      e.long = Math.hypot(P[e.i * 3] - P[e.j * 3], P[e.i * 3 + 1] - P[e.j * 3 + 1], P[e.i * 3 + 2] - P[e.j * 3 + 2])
      e.fit = e.faces.length === 2 && !side(e)
      if (!e.fit) { held[e.i] = held[e.j] = fixed[e.i] = fixed[e.j] = true; continue }
      const [f, g] = e.faces
      if (N[f * 3] * N[g * 3] + N[f * 3 + 1] * N[g * 3 + 1] + N[f * 3 + 2] * N[g * 3 + 2] < flat) sharp[f] = sharp[g] = 1
    }
    // All of a face's edges are split if one of them is sharp, so the bend has points on both sides of it to round it with.
    const rock = (f) => aux[I[f * 3] * 4 + 3] < 128
    for (const e of E.values()) e.split = e.fit && ((e.long > least && (sharp[e.faces[0]] || sharp[e.faces[1]])) || (e.long > face && rock(e.faces[0]) && rock(e.faces[1])))
    const sum = new Float64Array(G * 3), n = new Uint16Array(G), bent = new Uint8Array(G), next = P.slice()
    for (const e of E.values()) {
      for (let q = 0; q < 3; q++) { sum[e.i * 3 + q] += P[e.j * 3 + q]; sum[e.j * 3 + q] += P[e.i * 3 + q] }
      n[e.i]++; n[e.j]++
      if (e.split) bent[e.i] = bent[e.j] = 1
    }
    for (let g = 0; g < G; g++) if (bent[g] && !fixed[g]) { const b = n[g] === 3 ? 3 / 16 : 3 / (8 * n[g]); for (let q = 0; q < 3; q++) next[g * 3 + q] = P[g * 3 + q] * (1 - n[g] * b) + sum[g * 3 + q] * b }
    for (const e of E.values()) if (e.split) {
      const g = (e.mid = next.length / 3), floor = e.faces.some((f) => !rock(f))
      for (let q = 0; q < 3; q++) { next.push(0.375 * (P[e.i * 3 + q] + P[e.j * 3 + q]) + 0.125 * (P[e.off[0] * 3 + q] + P[e.off[1] * 3 + q])); B.push((B[e.i * 3 + q] + B[e.j * 3 + q]) / 2) }
      held.push(false); fixed.push(floor)
      keep(next, g, floor ? FLOOR : MOST)
    }
    for (let g = 0; g < G; g++) if (!fixed[g]) keep(next, g, MOST)
    P.length = 0; for (const v of next) P.push(v)

    const made = new Map(), out = []
    const half = (a, b, e) => {
      const key = a < b ? a * 1048576 + b : b * 1048576 + a
      let o = made.get(key)
      if (o !== undefined) return o
      o = geo.length; made.set(key, o); geo.push(e.mid); beds.push((beds[a] + beds[b]) / 2)
      const x = F[a * 3] + F[b * 3], y = F[a * 3 + 1] + F[b * 3 + 1], z = F[a * 3 + 2] + F[b * 3 + 2], l = Math.hypot(x, y, z) || 1
      F.push(x / l, y / l, z / l)
      for (let q = 0; q < 4; q++) { color.push((color[a * 4 + q] + color[b * 4 + q]) / 2); aux.push((aux[a * 4 + q] + aux[b * 4 + q]) / 2) }
      return o
    }
    for (let f = 0; f < nt; f++) {
      const v = [I[f * 3], I[f * 3 + 1], I[f * 3 + 2]], e = [0, 1, 2].map((q) => edge(f, q)), m = e.map((e, q) => (e.split ? half(v[q], v[(q + 1) % 3], e) : -1)), c = m.filter((o) => o >= 0).length
      if (!c) out.push(...v)
      else if (c === 3) out.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2])
      else if (c === 1) { const q = m.findIndex((o) => o >= 0), r = (q + 1) % 3, s = (q + 2) % 3; out.push(v[q], m[q], v[s], m[q], v[r], v[s]) }
      else { const q = m.findIndex((o) => o < 0), r = (q + 1) % 3, s = (q + 2) % 3; out.push(m[r], v[s], m[s], v[q], v[r], m[r], v[q], m[r], m[s]) }
    }
    I = out
  })

  /** Point g of p, drawn back to within `most` of where it was baked. */
  function keep(p, g, most) {
    const d = Math.hypot(p[g * 3] - B[g * 3], p[g * 3 + 1] - B[g * 3 + 1], p[g * 3 + 2] - B[g * 3 + 2])
    if (d > most) for (let q = 0; q < 3; q++) p[g * 3 + q] = B[g * 3 + q] + ((p[g * 3 + q] - B[g * 3 + q]) * most) / d
  }

  // The roughness, read by where a point lies on the island, so it runs on from tile to tile.
  const G = P.length / 3, out = new Float64Array(G * 3), stand = new Float32Array(G)
  for (let i = 0; i < I.length; i += 3) {
    const [a, b, c] = [geo[I[i]] * 3, geo[I[i + 1]] * 3, geo[I[i + 2]] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    for (const v of [a, b, c]) for (let q = 0; q < 3; q++) out[v + q] += n[q]
  }
  for (let g = 0; g < G; g++) if (!fixed[g]) {
    const l = Math.hypot(out[g * 3], out[g * 3 + 1], out[g * 3 + 2]) || 1, h = ROUGH.reduce((h, { wide, high }, i) => h + high * ridge(lumps((B[g * 3] + t.x) / wide, (B[g * 3 + 1] + t.y0) / wide, (B[g * 3 + 2] + t.z) / wide, 71 + i)), 0)
    for (let q = 0; q < 3; q++) P[g * 3 + q] += (out[g * 3 + q] / l) * h
    stand[g] = h
  }
  // Hollows darker and lumps lighter, or none of it would show on a wall in the shade.
  for (let v = 0; v < geo.length; v++) if (stand[geo[v]]) { const k = 1 + SHADE * stand[geo[v]]; for (let q = 0; q < 3; q++) color[v * 4 + q] = Math.min(255, color[v * 4 + q] * k); aux[v * 4] = Math.min(255, aux[v * 4] * k) }

  // Each vertex takes the normals of its own faces, and of the others at its point that it is shaded with. Along a side the baked one stays, as the neighbour has it.
  const nv = geo.length, own = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), by = new Map()
  for (let i = 0; i < I.length; i += 3) {
    const [a, b, c] = [geo[I[i]] * 3, geo[I[i + 1]] * 3, geo[I[i + 2]] * 3], ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
    for (let q = 0; q < 3; q++) { const v = I[i + q] * 3; own[v] += x; own[v + 1] += y; own[v + 2] += z }
  }
  for (let v = 0; v < nv; v++) { const l = by.get(geo[v]); if (l) l.push(v); else by.set(geo[v], [v]) }
  for (const list of by.values()) for (const v of list) {
    if (held[geo[v]]) { for (let q = 0; q < 3; q++) nor[v * 3 + q] = F[v * 3 + q]; continue }
    const l = Math.hypot(own[v * 3], own[v * 3 + 1], own[v * 3 + 2]) || 1
    let x = 0, y = 0, z = 0
    for (const u of list) { const k = Math.hypot(own[u * 3], own[u * 3 + 1], own[u * 3 + 2]) || 1; if (aux[u * 4 + 3] !== aux[v * 4 + 3] && own[u * 3] * own[v * 3] + own[u * 3 + 1] * own[v * 3 + 1] + own[u * 3 + 2] * own[v * 3 + 2] < SAME * k * l) continue; x += own[u * 3]; y += own[u * 3 + 1]; z += own[u * 3 + 2] }
    const m = Math.hypot(x, y, z) || 1
    nor[v * 3] = x / m; nor[v * 3 + 1] = y / m; nor[v * 3 + 2] = z / m
  }
  const pos = new Float32Array(nv * 3), base = new Float32Array(nv * 3), idx = new Uint32Array(t.ni - (t.is[2] - t.is[1]) + I.length)
  for (let v = 0; v < nv; v++) for (let q = 0; q < 3; q++) { pos[v * 3 + q] = P[geo[v] * 3 + q]; base[v * 3 + q] = B[geo[v] * 3 + q] }
  idx.set(ri.subarray(0, t.is[1])); idx.set(I, t.is[1]); idx.set(ri.subarray(t.is[2]), t.is[1] + I.length)
  return { ground: I.length, idx, pos, nor, base, flat: new Float32Array(F), beds: new Float32Array(beds), color: new Uint8Array(color), aux: new Uint8Array(aux) }
}
