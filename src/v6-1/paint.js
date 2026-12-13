// Per-vertex colour, rock mask, ambient occlusion and sun shadow for a v6 mesh, baked from the field and its plan window. Three-free.
import { noise2, noise3, hash2, clamp, lerp, smoothstep } from './noise.js'
import { STYLE } from './field.js'
import { KIND } from './plan.js'
import { CROWN, CANYON } from './world.js'

export const SUN = (() => { const v = [-0.52, 0.6, 0.61], l = Math.hypot(...v); return v.map((q) => q / l) })() // toward the sun

// sRGB. grass: the two floor tones. dirt: trails. cap: the top of rock. rock: three strata tones.
const PAL = [
  { grass: [[0.36, 0.52, 0.2], [0.5, 0.6, 0.25]], dirt: [0.66, 0.56, 0.38], cap: [0.36, 0.5, 0.21], rock: [[0.76, 0.73, 0.64], [0.62, 0.62, 0.58], [0.7, 0.64, 0.52]] },
  { grass: [[0.86, 0.66, 0.43], [0.78, 0.54, 0.35]], dirt: [0.9, 0.75, 0.55], cap: [0.83, 0.6, 0.39], rock: [[0.76, 0.37, 0.22], [0.91, 0.62, 0.39], [0.55, 0.25, 0.2]] },
  { grass: [[0.27, 0.47, 0.24], [0.4, 0.56, 0.26]], dirt: [0.5, 0.44, 0.31], cap: [0.22, 0.42, 0.22], rock: [[0.58, 0.62, 0.61], [0.42, 0.47, 0.49], [0.66, 0.66, 0.58]] },
  { grass: [[0.82, 0.6, 0.22], [0.74, 0.38, 0.16]], dirt: [0.58, 0.46, 0.33], cap: [0.72, 0.46, 0.2], rock: [[0.68, 0.58, 0.54], [0.52, 0.44, 0.44], [0.76, 0.66, 0.56]] },
  { grass: [[0.37, 0.5, 0.26], [0.49, 0.55, 0.25]], dirt: [0.36, 0.32, 0.23], cap: [0.34, 0.47, 0.25], rock: [[0.23, 0.24, 0.28], [0.33, 0.34, 0.37], [0.18, 0.19, 0.22]] },
  { grass: [[0.94, 0.96, 0.99], [0.86, 0.9, 0.97]], dirt: [0.8, 0.84, 0.9], cap: [0.93, 0.95, 0.99], rock: [[0.42, 0.46, 0.55], [0.31, 0.34, 0.43], [0.52, 0.54, 0.6]] },
]
const SAND = [0.9, 0.83, 0.62], SNOW = [0.95, 0.97, 1]

/** Paint n vertices: col gets r, g, b, rock; aux gets ao, sun, snow, 0 (all 0..255). */
export function paintVerts(F, pos, nor, col, aux) {
  const { R, plan, field, lo, hi, labLo, labHi, shift, shade } = F, { x0, z0, nx, nz, res, biome } = R, S = plan.S, rooms = plan.rooms
  const n = pos.length / 3, c = [0, 0, 0]
  const mix = (a, b, t) => { c[0] = lerp(a[0], b[0], t); c[1] = lerp(a[1], b[1], t); c[2] = lerp(a[2], b[2], t) }
  const into = (b, t) => { c[0] = lerp(c[0], b[0], t); c[1] = lerp(c[1], b[1], t); c[2] = lerp(c[2], b[2], t) }
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], ax = nor[v * 3], ay = nor[v * 3 + 1], az = nor[v * 3 + 2]
    const i = clamp(Math.round((x - x0) / res), 0, nx - 1), j = clamp(Math.round((z - z0) / res), 0, nz - 1), k = j * nx + i
    const bi = biome[k], P = PAL[bi], st = STYLE[bi]
    const lab = y > (lo[k] + hi[k]) / 2 ? labHi[k] : labLo[k], kind = lab < 2 ? lab : rooms[lab - 2].kind
    let rock = smoothstep(0.78, 0.58, ay)
    if (kind === KIND.ROCK) {
      mix(P.cap, P.grass[1], 0.5 + 0.5 * noise2(x / 33, z / 33, S + 300))
      if (bi === CANYON) rock = Math.max(rock, 0.35)
    } else if (kind === KIND.TRAIL) mix(P.dirt, P.grass[0], 0.25 + 0.25 * noise2(x / 9, z / 9, S + 301))
    else if (kind === KIND.ROOM) mix(P.grass[0], P.grass[1], smoothstep(-0.35, 0.35, noise2(x / 47, z / 47, S + 302) + 0.4 * noise2(x / 13, z / 13, S + 303)))
    else mix(SAND, P.dirt, 0.4)
    if (kind !== KIND.ROCK && bi !== CROWN) into(SAND, smoothstep(2.4, 0.9, y))
    if (rock > 0) {
      // Beds of two tones run in from a base tone, each bed on over part of its length only, so faces read as weathered rock with seams and not as stripes.
      const t = (y + shift[k] + 1.6 * noise3(x / 19, y / 9, z / 19, S + 307)) / st.strata[1], band = Math.floor(t), tone = hash2(band, bi, S + 5) / 4294967296
      const on = smoothstep(-0.1, 0.4, noise3(x / 110, band * 3.1, z / 110, S + 308)) * (bi === CANYON ? 0.9 : 0.3) * smoothstep(0, 0.3, t - band) * smoothstep(1, 0.7, t - band)
      const r = tone < 0.45 ? P.rock[0] : tone < 0.8 ? P.rock[1] : P.rock[2], base = P.rock[0]
      const sh = 0.86 + 0.14 * noise2(x / 2.7 + y * 0.05, z / 2.7, S + 304) + 0.12 * noise3(x / 37, y / 21, z / 37, S + 305)
      for (let q = 0; q < 3; q++) c[q] = lerp(c[q], lerp(base[q], r[q], on) * sh, rock)
    }
    const snow = (bi === CROWN ? 1 : smoothstep(192, 224, y + 14 * noise2(x / 70, z / 70, S + 306))) * smoothstep(0.42, 0.72, ay)
    if (snow > 0) into(SNOW, snow)

    // Occlusion: how much less open the field is along the normal than flat ground would be.
    let ao = 0
    for (let p = 0; p < 3; p++) { const s = AO_STEP[p]; ao += AO_W[p] * clamp(1 - field(x + ax * s, y + ay * s, z + az * s) / s, 0, 1) }
    // Sun: a march toward the sun over the field's shade heights.
    let sun = 1
    for (let t = 3; t < 520 && sun > 0.02; t = t * 1.09 + 1.2) {
      const px = x + ax + SUN[0] * t, pz = z + az + SUN[2] * t, py = y + ay + SUN[1] * t
      const qi = Math.round((px - x0) / res), qj = Math.round((pz - z0) / res)
      if (qi < 0 || qj < 0 || qi >= nx || qj >= nz || py > 440) break
      sun = Math.min(sun, smoothstep(-0.5, 0.8 + 0.06 * t, py - shade[qj * nx + qi]))
    }
    col[v * 4] = clamp(c[0], 0, 1) * 255; col[v * 4 + 1] = clamp(c[1], 0, 1) * 255; col[v * 4 + 2] = clamp(c[2], 0, 1) * 255; col[v * 4 + 3] = rock * 255
    aux[v * 4] = (1 - clamp(ao, 0, 1)) * 255; aux[v * 4 + 1] = sun * 255; aux[v * 4 + 2] = snow * 255; aux[v * 4 + 3] = 0
  }
}
const AO_STEP = [1.2, 3.5, 9], AO_W = [0.35, 0.35, 0.3]
