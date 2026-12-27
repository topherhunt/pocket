// The colour, light and snow of v19's ground: once per grid cell for the floors (the maps), and once per vertex for the rock (design/pocket/23-terrain-v17.md). Three-free.
import { noise2, noise3, clamp, lerp, smoothstep } from '../v16/noise.js'
import { DESERT, SWAMP, SNOW, HALF } from './world.js'
import { SUN } from '../v16/paint.js'
import { RES } from './relief.js'
import { distances } from './grid.js'
import { F as STRIDE } from './field.js'

// sRGB, in world.js biome order, and last the sand of a lake's bed (BED) and the mud of a swamp's (MIRE). grass: the two floor tones. dirt: a worn way. rock: the base tone of a face, and beds: how strongly its strata show.
const PAL = [
  { grass: [[0.36, 0.52, 0.2], [0.5, 0.6, 0.25]], dirt: [0.66, 0.56, 0.38], rock: [[0.72, 0.7, 0.62], [0.6, 0.6, 0.56]], beds: 0.3 },
  { grass: [[0.86, 0.66, 0.43], [0.78, 0.54, 0.35]], dirt: [0.9, 0.75, 0.55], rock: [[0.76, 0.37, 0.22], [0.84, 0.5, 0.31]], beds: 1 },
  { grass: [[0.2, 0.43, 0.2], [0.36, 0.55, 0.22]], dirt: [0.47, 0.4, 0.27], rock: [[0.55, 0.6, 0.58], [0.44, 0.5, 0.5]], beds: 0.25 },
  { grass: [[0.93, 0.8, 0.55], [0.87, 0.7, 0.45]], dirt: [0.8, 0.66, 0.46], rock: [[0.83, 0.64, 0.42], [0.74, 0.54, 0.36]], beds: 0.8 },
  { grass: [[0.33, 0.45, 0.24], [0.46, 0.52, 0.24]], dirt: [0.36, 0.32, 0.23], rock: [[0.25, 0.26, 0.29], [0.33, 0.34, 0.36]], beds: 0.1 },
  { grass: [[0.94, 0.96, 0.99], [0.86, 0.9, 0.97]], dirt: [0.78, 0.82, 0.9], rock: [[0.42, 0.46, 0.55], [0.33, 0.36, 0.45]], beds: 0.3 },
  { grass: [[0.86, 0.78, 0.56], [0.78, 0.7, 0.5]], dirt: [0.8, 0.72, 0.52], rock: [[0.6, 0.6, 0.56], [0.5, 0.5, 0.48]], beds: 0 },
  { grass: [[0.29, 0.225, 0.155], [0.185, 0.145, 0.105]], dirt: [0.24, 0.185, 0.13], rock: [[0.25, 0.26, 0.29], [0.33, 0.34, 0.36]], beds: 0.1 },
]
// SLIP: a slide's bare ground per biome: leaf litter, scree, wet mud, sand, mud, packed snow; and a lake's and a swamp's bed.
const SAND = [0.9, 0.83, 0.62], SLIP = [[0.5, 0.42, 0.25], [0.95, 0.76, 0.56], [0.36, 0.31, 0.2], [0.98, 0.88, 0.63], [0.36, 0.31, 0.2], [0.78, 0.88, 0.97], [0.9, 0.83, 0.62], [0.24, 0.185, 0.13]], LEE = [0.74, 0.55, 0.34], WHITE = [0.95, 0.97, 1], MUD = [0.27, 0.25, 0.17], SILT = [0.4, 0.32, 0.225]
const BED = 6, BEDDED = 0.6 // a lake's floor is sand from this deep (m) on; its steeper faces are rock like any other
const MIRE = 7, RIM = 0.12, LAP = 1.25 // a swamp's bed is mud from this far (m) over its water down, and runs this far (m) into the grass
const LOW = [0.3, 0.95] // a step under this (m) is the soil's own colour, and over that bare rock
const AO_STEP = [1.2, 3.5, 9], AO_W = [0.35, 0.35, 0.3]
const SHADE = { res: 4, reach: 560, near: 40 } // the coarse heights shadows are cast over, how far (m) past the box, and how far from a point the grid itself is read
const BANKS = 7 // how far (m) an oasis greens the sand
const FADE = 5 // how far (m) two biomes' grounds run into each other

const shared = (T, n) => new T(new SharedArrayBuffer(n * T.BYTES_PER_ELEMENT))

/** What the paint needs beside the field's own arrays, on shared memory: { soil, next, part, worn, shade, wind }. ways: lines (x, y, z ...) worn into the ground. */
export function survey(D, solved, ways) {
  const { w, h, x0, z0, y, kind, bio } = D, { world, plan } = solved, n = w * h
  // soil: the biome under each cell, BED on a lake's floor, MIRE on a swamp's, 255 for the seabed. next, part: the nearest other biome within FADE m, and its share of the colour; under the sea, next is the biome of the shore.
  const soil = shared(Uint8Array, n), next = shared(Uint8Array, n), part = shared(Uint8Array, n), worn = shared(Uint8Array, n)
  for (let k = 0; k < n; k++) soil[k] = kind[k] === 3 ? (y[k] < 0.3 ? 255 : world.biomeAt(x0 + (k % w) * RES, z0 + Math.floor(k / w) * RES)) : bio[k]
  { const { wl, inland } = solved.G; for (const l of inland.lakes) { const R = Math.ceil((l.half * 1.6 + 6) / RES), i = Math.round((l.x - x0) / RES), j = Math.round((l.z - z0) / RES); for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) { const k = (j + b) * w + i + a; if (a * a + b * b < R * R && bio[k] !== 255 && Math.abs(wl[k] - l.level) < 1e-3 && y[k] < l.level - BEDDED) soil[k] = BED } } }
  for (let k = 0; k < n; k++) if (soil[k] === 255) next[k] = world.biomeAt(x0 + (k % w) * RES, z0 + Math.floor(k / w) * RES)
  { const { wl, stream } = solved.G; for (let k = 0; k < n; k++) if (soil[k] === SWAMP && wl[k] > 0.07 && !stream[k] && y[k] < wl[k] + RIM) soil[k] = MIRE }
  // How near each cell lies to a river's or a lake's water (255 beside it, 0 from BANKS m on), and whether that water is an oasis's.
  const shore = shared(Uint8Array, n), green = shared(Uint8Array, n), { stream, inland } = solved.G, wet = distances(stream, w, h).d
  for (let k = 0; k < n; k++) { const d = Math.sqrt(wet[k]) * RES; if (!(d < BANKS)) continue; const x = x0 + (k % w) * RES, z = z0 + Math.floor(k / w) * RES; green[k] = inland.lakes.some((l) => l.oasis && Math.hypot(x - l.x, z - l.z) < l.half * 1.5 + 9) ? 1 : 0; shore[k] = 255 * smoothstep(green[k] ? BANKS : 3, 0, d + 1.2 * noise2(x / 2.6, z / 2.6, D.S + 320)) }
  const on = new Uint8Array(n)
  for (let b = 0; b < PAL.length; b++) {
    let any = false
    for (let k = 0; k < n; k++) { on[k] = soil[k] === b ? 1 : 0; if (on[k]) any = true }
    if (!any) continue
    const { d } = distances(on, w, h)
    for (let k = 0; k < n; k++) if (soil[k] !== b && soil[k] !== 255 && d[k] < ((b === MIRE || soil[k] === MIRE ? LAP : FADE) / RES) ** 2) { const s = 0.5 * smoothstep(b === MIRE || soil[k] === MIRE ? LAP : FADE, 0, Math.sqrt(d[k]) * RES) * 255; if (s > part[k]) { part[k] = s; next[k] = b } }
  }
  for (const p of ways) for (let i = 0; i + 5 < p.length; i += 3) {
    const len = Math.hypot(p[i + 3] - p[i], p[i + 5] - p[i + 2]), m = Math.max(1, Math.ceil(len / 0.4))
    for (let q = 0; q <= m; q++) {
      const x = lerp(p[i], p[i + 3], q / m), z = lerp(p[i + 2], p[i + 5], q / m), yy = lerp(p[i + 1], p[i + 4], q / m), ci = (x - x0) / RES, cj = (z - z0) / RES, wide = 0.75 + 0.55 * noise2(x / 4.3, z / 4.3, D.S + 301), use = clamp(0.75 + 0.6 * noise2(x / 21, z / 21, D.S + 311), 0.25, 1)
      for (let b = -4; b <= 4; b++) for (let a = -4; a <= 4; a++) { const ii = Math.round(ci) + a, jj = Math.round(cj) + b, k = jj * w + ii; if (Math.abs(y[k] - yy) > 1.6) continue; const v = use * smoothstep(wide + 0.8, wide, Math.hypot(ii - ci, jj - cj) * RES) * 216; if (v > worn[k]) worn[k] = v }
    }
  }
  const sx0 = x0 - SHADE.reach, sz0 = z0 - SHADE.reach, sw = Math.ceil((w * RES + 2 * SHADE.reach) / SHADE.res), sh = Math.ceil((h * RES + 2 * SHADE.reach) / SHADE.res), H = shared(Float32Array, sw * sh), per = SHADE.res / RES
  for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) {
    const x = sx0 + i * SHADE.res, z = sz0 + j * SHADE.res, ci = Math.round((x - x0) / RES), cj = Math.round((z - z0) / RES)
    let v = -20
    if (ci >= 2 && cj >= 2 && ci < w - per && cj < h - per) { v = 0; for (let b = -2; b <= 2; b += 2) for (let a = -2; a <= 2; a += 2) v += y[(cj + b) * w + ci + a] / 9 } else if (Math.abs(x) < HALF && Math.abs(z) < HALF) v = world.T(x, z, 'coast')
    H[j * sw + i] = v
  }
  return { soil, next, part, worn, shore, green, wind: plan.wind, shade: { x0: sx0, z0: sz0, w: sw, h: sh, H } }
}

/** For every other cell each way: its soil and the nearest other, and then, in a second run, its snow (0 to 255, from snow(k)) and that other's share. All are kept exact: a lossy picture's colour bleeds between channels, which puts snow on red rock. */
export function soilMap({ w, h }, { soil, next, part }, snow) {
  const m = Math.ceil(w / 2), n = m * Math.ceil(h / 2), out = new Uint8Array(4 * n)
  for (let i = 0; i < n; i++) { const k = Math.floor(i / m) * 2 * w + (i % m) * 2; out[2 * i] = soil[k]; out[2 * i + 1] = next[k]; out[2 * (n + i)] = snow(k); out[2 * (n + i) + 1] = part[k] }
  return out
}

/** Painters over a field F and a survey V: rock and vertex(x, y, z, ax, ay, az, out), and floor(k, out). out: r, g, b, rock, ambient, sun, snow, beds, each 0..1. */
export function makePaint(F, V) {
  const { D } = F, { w, h, x0, z0, S, wl, kind, bio, y: Y } = D, { soil, next, part, worn, shore, green, wind, shade } = V
  const shadeAt = (x, z) => { const u = (x - shade.x0) / SHADE.res, v = (z - shade.z0) / SHADE.res, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= shade.w - 1 || j >= shade.h - 1) return -20; const a = u - i, b = v - j, k = j * shade.w + i, H = shade.H; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + shade.w] * (1 - a) + H[k + shade.w + 1] * a) * b }
  const low = (k) => { const q = D.step[k] * STRIDE; return D.step[k] < 0 || D.over[k] >= 0 || D.under[k] >= 0 ? 1 : smoothstep(LOW[0], LOW[1], D.steps[q + 1] - D.steps[q + 2]) }
  const c = [0, 0, 0], c2 = [0, 0, 0]
  function ground(b, k, x, y, z, rock, dirt, out) {
    const P = PAL[b], g = smoothstep(-0.35, 0.35, noise2(x / 47, z / 47, S + 302) + 0.4 * noise2(x / 13, z / 13, S + 303))
    for (let q = 0; q < 3; q++) out[q] = lerp(lerp(P.grass[0][q], P.grass[1][q], g), P.dirt[q], dirt)
    if (b === SWAMP) { const m = smoothstep(wl[k] + 0.7, wl[k] - 0.2, y); for (let q = 0; q < 3; q++) out[q] = lerp(out[q], MUD[q], m) }
    // A swamp's bed is blotched in browns, and darkens with depth, so the water over it reads shallow or deep.
    if (b === MIRE) { const m = smoothstep(-0.12, 0.12, noise2(x / 3.1, z / 3.1, S + 331) + 0.5 * noise2(x / 1.2, z / 1.2, S + 332)), s = 0.75 * smoothstep(0.12, 0.34, noise2(x / 5.3, z / 5.3, S + 333) + 0.4 * noise2(x / 1.7, z / 1.7, S + 334)), d = 1 - 0.25 * smoothstep(wl[k] - 0.6, wl[k] - 4.4, y); for (let q = 0; q < 3; q++) out[q] = lerp(lerp(P.grass[0][q], P.grass[1][q], m), SILT[q], s) * d }
    // A river runs between banks of wet stone, and an oasis in a ring of grass.
    if (shore[k] && b !== BED) { const s = shore[k] / 255, stone = noise2(x / 1.1, z / 1.1, S + 321) * 0.12; for (let q = 0; q < 3; q++) out[q] = green[k] ? lerp(out[q], PAL[0].grass[1][q] * 0.92, 0.9 * s) : lerp(out[q], P.rock[1][q] * (0.62 + stone), 0.85 * s) }
    if (b !== SNOW && b !== MIRE) { const s = smoothstep(1.9, 1.0, y); for (let q = 0; q < 3; q++) out[q] = lerp(out[q], SAND[q], s) }
    if (rock <= 0) return
    const t = smoothstep(-0.3, 0.3, noise3(x / 23, y / 13, z / 23, S + 305)), v = 0.9 + 0.2 * noise3(x / 37, y / 21, z / 37, S + 306)
    for (let q = 0; q < 3; q++) out[q] = lerp(out[q], lerp(P.rock[0][q], P.rock[1][q], t) * v, rock)
  }
  function light(x, y, z, ax, ay, az) {
    let ao = 0
    for (let p = 0; p < 3; p++) { const s = AO_STEP[p], px = x + ax * s, pz = z + az * s, i = Math.round((px - x0) / RES), j = Math.round((pz - z0) / RES); if (i < 0 || j < 0 || i >= w || j >= h) continue; ao += AO_W[p] * clamp(1 - F.at(j * w + i, px, y + ay * s, pz) / s, 0, 1) }
    // A march toward the sun, over the grid itself near by and over the coarse heights further off.
    let sun = 1
    const ox = x + ax * 0.6, oy = y + ay * 0.6 + 0.35, oz = z + az * 0.6
    for (let t = 0.8; t < 520 && sun > 0.02; t = t * 1.09 + 0.45) {
      const py = oy + SUN[1] * t, px = ox + SUN[0] * t, pz = oz + SUN[2] * t
      if (py > 460) break
      let g
      if (t < SHADE.near) { const i = Math.round((px - x0) / RES), j = Math.round((pz - z0) / RES); g = i < 0 || j < 0 || i >= w || j >= h ? -20 : Y[j * w + i] } else g = shadeAt(px, pz)
      sun = Math.min(sun, smoothstep(-0.3 - 0.01 * t, 0.15 + 0.05 * t, py - g))
    }
    return [1 - clamp(ao, 0, 1), sun]
  }
  function paint(k, x, y, z, ax, ay, az, rock, under, out) {
    const b = soil[k], sea = b === 255, slip = kind[k] === 2 && ay > 0.55 ? 0.75 : 0, dirt = Math.max(worn[k] / 255, 0.9 * under), w2 = part[k] / 255
    if (sea) { const bare = y > 0.5 ? rock : 0; for (let q = 0; q < 3; q++) c[q] = lerp(SAND[q], PAL[next[k]].rock[1][q], bare) } else ground(b, k, x, y, z, rock, dirt, c)
    if (slip && !sea) for (let q = 0; q < 3; q++) c[q] = lerp(c[q], SLIP[b][q], slip * (0.8 + 0.2 * noise2(x / 2.3, z / 2.3, 771)))
    // Sand lies darker in a dune's lee, which a high sun alone leaves flat.
    else if (b === DESERT) { const lee = 0.6 * (1 - rock) * smoothstep(0.05, 0.24, ax * wind[0] + az * wind[1]); for (let q = 0; q < 3; q++) c[q] = lerp(c[q], LEE[q], lee) }
    if (w2 > 0) { ground(next[k], k, x, y, z, rock, dirt, c2); for (let q = 0; q < 3; q++) c[q] = lerp(c[q], c2[q], w2) }
    const sand = b === BED ? 1 - w2 : next[k] === BED ? w2 : 0, snowy = sea ? 0 : b === SNOW ? 1 - w2 : w2 > 0 && next[k] === SNOW ? w2 : 0
    // Snow lies on ground a walker could stand on and, in the snow biome, clings to faces up to about 70 degrees, leaving the plumb rock bare.
    const cling = snowy > 0 ? snowy * smoothstep(0.32, 0.46, ay) * smoothstep(-0.28, 0.08, noise3(x / 17, y / 45, z / 17, S + 309) + 0.35 * noise2(x / 5, z / 5, S + 310)) : 0
    const snow = sea ? 0 : Math.max(Math.max(snowy, (1 - sand) * smoothstep(192, 224, y + 14 * noise2(x / 70, z / 70, S + 306))) * smoothstep(0.72, 0.88, ay), cling) * (1 - under) * (1 - 0.55 * worn[k] / 255)
    for (let q = 0; q < 3; q++) out[q] = clamp(snow > 0 ? lerp(c[q], WHITE[q], snow) : c[q], 0, 1)
    const l = light(x, y, z, ax, ay, az)
    out[3] = sea ? 0 : rock; out[4] = l[0]; out[5] = l[1]; out[6] = snow; out[7] = sea ? 0 : lerp(PAL[b].beds, PAL[w2 > 0 ? next[k] : b].beds, w2)
  }
  return {
    /** A painter for the island's bare land past the sector, in the light of its own coarse slopes. */
    bare: (world) => (x, y, z, ax, ay, az, out) => {
      const rock = smoothstep(0.88, 0.72, ay), b = y < 0.5 ? 255 : world.biomeAt(x, z), snow = b === 255 ? 0 : Math.max(b === SNOW ? 1 : 0, smoothstep(192, 224, y)) * smoothstep(0.6, 0.85, ay)
      if (b === 255) for (let q = 0; q < 3; q++) c[q] = SAND[q]; else ground(b, 0, x, Math.max(y, b === SWAMP ? 99 : y), z, rock, 0, c)
      for (let q = 0; q < 3; q++) out[q] = clamp(lerp(c[q], WHITE[q], snow), 0, 1)
      out[3] = b === 255 ? 0 : rock; out[4] = 0.9; out[5] = 1; out[6] = snow; out[7] = b === 255 ? 0 : PAL[b].beds
    },
    /** A vertex of the finished ground: bare rock whatever its slope, as the viewer draws floors from the maps. edges.js fills in out[3] and out[6]. */
    rock(x, y, z, ax, ay, az, out) {
      const k = clamp(Math.round((z - z0) / RES), 0, h - 1) * w + clamp(Math.round((x - x0) / RES), 0, w - 1), b = soil[k] === 255 ? next[k] : soil[k] === BED ? bio[k] : soil[k], w2 = soil[k] === BED || next[k] === BED ? 0 : part[k] / 255
      ground(b, k, x, y, z, 1, 0, c)
      if (w2 > 0) { ground(next[k], k, x, y, z, 1, 0, c2); for (let q = 0; q < 3; q++) c[q] = lerp(c[q], c2[q], w2) }
      const l = light(x, y, z, ax, ay, az)
      for (let q = 0; q < 3; q++) out[q] = clamp(c[q], 0, 1)
      out[3] = 1; out[4] = l[0]; out[5] = l[1]; out[6] = 0; out[7] = PAL[b].beds
    },
    /** A vertex of a layer under the finished ground, which has no maps: bare from 45 degrees, none under 28. */
    vertex(x, y, z, ax, ay, az, out) {
      const k = clamp(Math.round((z - z0) / RES), 0, h - 1) * w + clamp(Math.round((x - x0) / RES), 0, w - 1)
      paint(k, x, y, z, ax, ay, az, (kind[k] === 2 && ay > 0.6 ? 0 : 1) * low(k) * smoothstep(0.88, 0.72, ay), F.under(x, y, z), out)
    },
    /** A floor cell, seen from above. */
    floor(k, out) {
      const i = k % w, j = Math.floor(k / w), near = (l) => (Math.abs(Y[l] - Y[k]) < 0.45 ? l : k), a = near(j * w + Math.min(w - 1, i + 1)), b = near(j * w + Math.max(0, i - 1)), e = near(Math.min(h - 1, j + 1) * w + i), f = near(Math.max(0, j - 1) * w + i)
      const gx = a === b ? 0 : (Y[a] - Y[b]) / ((a - b) * RES), gz = e === f ? 0 : (Y[e] - Y[f]) / (((e - f) / w) * RES), l = Math.hypot(gx, 1, gz)
      paint(k, x0 + i * RES, Y[k], z0 + j * RES, -gx / l, 1 / l, -gz / l, 0, 0, out)
    },
  }
}
