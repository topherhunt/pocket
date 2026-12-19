// Per-vertex colour, rock mask, ambient occlusion and sun shadow for a v16 mesh, from the field and its plan. Three-free.
import { noise2, noise3, hash2, clamp, lerp, smoothstep } from './noise.js'
import { STYLE } from './field.js'
import { CANYON, DESERT, SWAMP, SNOW } from './world.js'

export const SUN = (() => { const v = [-0.52, 0.6, 0.61], l = Math.hypot(...v); return v.map((q) => q / l) })() // toward the sun

// sRGB, in world.js biome order. grass: the two floor tones. dirt: the worn track through a gate. rock: three strata tones. bare: how much of a floor shows rock tone.
const PAL = [
  { grass: [[0.36, 0.52, 0.2], [0.5, 0.6, 0.25]], dirt: [0.66, 0.56, 0.38], rock: [[0.72, 0.7, 0.62], [0.58, 0.58, 0.55], [0.66, 0.6, 0.5]] },
  { grass: [[0.86, 0.66, 0.43], [0.78, 0.54, 0.35]], dirt: [0.9, 0.75, 0.55], rock: [[0.76, 0.37, 0.22], [0.91, 0.62, 0.39], [0.55, 0.25, 0.2]] },
  { grass: [[0.2, 0.43, 0.2], [0.36, 0.55, 0.22]], dirt: [0.47, 0.4, 0.27], rock: [[0.55, 0.6, 0.58], [0.4, 0.46, 0.47], [0.63, 0.64, 0.55]] },
  { grass: [[0.93, 0.8, 0.55], [0.87, 0.7, 0.45]], dirt: [0.8, 0.66, 0.46], rock: [[0.83, 0.64, 0.42], [0.7, 0.5, 0.33], [0.9, 0.76, 0.54]] },
  { grass: [[0.33, 0.45, 0.24], [0.46, 0.52, 0.24]], dirt: [0.36, 0.32, 0.23], rock: [[0.25, 0.26, 0.29], [0.34, 0.35, 0.37], [0.2, 0.21, 0.23]] },
  { grass: [[0.94, 0.96, 0.99], [0.86, 0.9, 0.97]], dirt: [0.78, 0.82, 0.9], rock: [[0.42, 0.46, 0.55], [0.31, 0.34, 0.43], [0.52, 0.54, 0.6]] },
]
// SLIP: a slide's loose ground per biome: leaf litter, scree, wet mud, sand, mud, packed snow.
const SAND = [0.9, 0.83, 0.62], SLIP = [[0.5, 0.42, 0.25], [0.95, 0.76, 0.56], [0.36, 0.31, 0.2], [0.98, 0.88, 0.63], [0.36, 0.31, 0.2], [0.78, 0.88, 0.97]], LEE = [0.74, 0.55, 0.34], WHITE = [0.95, 0.97, 1], ICE = [0.56, 0.78, 0.9], MUD = [0.27, 0.25, 0.17], DEEP = [0.03, 0.09, 0.11]
const AO_STEP = [1.2, 3.5, 9], AO_W = [0.35, 0.35, 0.3]

/** Paint the vertices: col gets r, g, b, rock; aux gets ao, sun, snow, 0 (all 0..255). gates: x0, z0, x1, z1 per worn track near the mesh, each running from a crossing (0) into a room (1). */
export function paintVerts(F, pos, nor, col, aux, gates) {
  const { R, plan, field, cave, own, cn, bio, bu, shift } = F, { x0, z0, nx, nz, res } = R, S = plan.S, shadeAt = plan.shadeAt
  const n = pos.length / 3, c = [0, 0, 0], c2 = [0, 0, 0]
  // The ground of biome bi at a vertex, into out: floor tones, then rock by the mask.
  function ground(bi, x, y, z, rock, worn, sh, out) {
    const P = PAL[bi], st = STYLE[bi], g = smoothstep(-0.35, 0.35, noise2(x / 47, z / 47, S + 302) + 0.4 * noise2(x / 13, z / 13, S + 303))
    for (let q = 0; q < 3; q++) out[q] = lerp(lerp(P.grass[0][q], P.grass[1][q], g), P.dirt[q], worn)
    // Under the swamp's water the bed darkens with depth, so the water over it reads shallow or deep.
    if (bi === SWAMP) { const wl = plan.world.waterAt(x, z), m = smoothstep(wl + 0.7, wl - 0.2, y), d = smoothstep(wl - 0.4, wl - 3.2, y); for (let q = 0; q < 3; q++) out[q] = lerp(lerp(out[q], MUD[q], m), DEEP[q], d) }
    if (bi !== SNOW) { const s = smoothstep(1.9, 1.0, y); for (let q = 0; q < 3; q++) out[q] = lerp(out[q], SAND[q], s) }
    if (rock <= 0) return
    // Beds of two tones run in from a base tone, each bed on over part of its length only, so faces read as weathered rock with seams and not as stripes.
    const t = (y + sh + 1.6 * noise3(x / 19, y / 9, z / 19, S + 307)) / st.strata[1], band = Math.floor(t), tone = hash2(band, bi, S + 5) / 4294967296
    const on = smoothstep(-0.1, 0.4, noise3(x / 110, band * 3.1, z / 110, S + 308)) * (bi === CANYON || bi === DESERT ? 0.9 : 0.3) * smoothstep(0, 0.3, t - band) * smoothstep(1, 0.7, t - band)
    const r = tone < 0.45 ? P.rock[0] : tone < 0.8 ? P.rock[1] : P.rock[2], base = P.rock[0]
    const v = 0.86 + 0.14 * noise2(x / 2.7 + y * 0.05, z / 2.7, S + 304) + 0.12 * noise3(x / 37, y / 21, z / 37, S + 305)
    for (let q = 0; q < 3; q++) out[q] = lerp(out[q], lerp(base[q], r[q], on) * v, rock)
  }
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2], ax = nor[v * 3], ay = nor[v * 3 + 1], az = nor[v * 3 + 2]
    const i = clamp(Math.round((x - x0) / res), 0, nx - 1), j = clamp(Math.round((z - z0) / res), 0, nz - 1), k = j * nx + i
    // Sand lies darker in a dune's lee, which a high sun alone leaves flat. A slide is bare of rock and loose underfoot (SLIP), so it reads as a way down.
    const sea = own[k] < 0 && cn[k] < 2, bA = bio[k * 2], bB = bio[k * 2 + 1], slip = !sea && ay > 0.55 && plan.slideAt(x, z) >= 0 ? smoothstep(0.55, 0.72, ay) * (plan.slideAt(x, z, 0.7) >= 0 ? 0.8 + 0.2 * noise2(x / 2.3, z / 2.3, 771) : 0.4) : 0, rock = sea ? 0 : (1 - slip) * smoothstep(0.88, 0.72, ay) // bare from 45 degrees, none under 28: the band no face stands in (16-terrain-v11.md, The slope band) is where ground turns to rock
    const under = cave(k, x, y, z) // a tunnel is bare trodden earth and rock
    let worn = 0.9 * under
    for (let g = 0; g < gates.length && worn < 1; g += 4) {
      const gx = gates[g], gz = gates[g + 1], ux = gates[g + 2] - gx, uz = gates[g + 3] - gz, px = x - gx, pz = z - gz
      if (Math.abs(px) > 12 || Math.abs(pz) > 12) continue
      const t = clamp((px * ux + pz * uz) / (ux * ux + uz * uz), 0, 1), d = Math.hypot(px - ux * t, pz - uz * t), wide = 0.75 + 0.55 * noise2(x / 4.3, z / 4.3, S + 301)
      worn = Math.max(worn, 0.85 * smoothstep(wide + 0.8, wide, d) * smoothstep(1, 0.45, t))
    }
    if (sea) { const bare = y > 0.5 ? smoothstep(0.88, 0.72, ay) : 0; for (let q = 0; q < 3; q++) c[q] = lerp(SAND[q], PAL[0].rock[1][q], bare) } else ground(bA, x, y, z, rock, worn, shift[k], c)
    if (slip) for (let q = 0; q < 3; q++) c[q] = lerp(c[q], SLIP[bA][q], 0.75 * slip)
    else if (bA === DESERT && !sea) { const lee = 0.6 * (1 - rock) * smoothstep(0.05, 0.24, ax * plan.wind[0] + az * plan.wind[1]); for (let q = 0; q < 3; q++) c[q] = lerp(c[q], LEE[q], lee) }
    // Across a border between biomes the two grounds cross-fade over a few metres.
    const w = bB === bA ? 0 : 0.5 * smoothstep(5, 0, bu[k])
    if (w > 0) { ground(bB, x, y, z, rock, worn, shift[k], c2); for (let q = 0; q < 3; q++) c[q] = lerp(c[q], c2[q], w) }
    const snowy = bA === SNOW ? 1 - w : bB === SNOW ? w : 0
    // Snow lies on ground a walker could stand on and, in the snow biome, clings in fields to faces up to about 70 degrees (a horn's flank), leaving the plumb rock bare.
    const cling = snowy * smoothstep(0.32, 0.46, ay) * smoothstep(-0.28, 0.08, noise3(x / 17, y / 45, z / 17, S + 309) + 0.35 * noise2(x / 5, z / 5, S + 310))
    const snow = sea ? 0 : Math.max(Math.max(snowy, smoothstep(192, 224, y + 14 * noise2(x / 70, z / 70, S + 306))) * smoothstep(0.72, 0.88, ay), cling) * (1 - under) * (1 - 0.55 * worn)
    if (snow > 0) for (let q = 0; q < 3; q++) c[q] = lerp(c[q], WHITE[q], snow)
    // A frozen chasm's floor is ice.
    if (snowy > 0 && ay > 0.8 && plan.pitAt(x, z)) for (let q = 0; q < 3; q++) c[q] = lerp(c[q], ICE[q], 0.8 * snowy)

    // Occlusion: how much less open the field is along the normal than flat ground would be.
    let ao = 0
    for (let p = 0; p < 3; p++) { const s = AO_STEP[p]; ao += AO_W[p] * clamp(1 - field(x + ax * s, y + ay * s, z + az * s) / s, 0, 1) }
    // Sun: a march toward the sun over the plan's coarse heights, begun clear of the vertex's own ledge.
    let sun = 1
    const ox = x + ax * 3, oy = y + ay * 3 + 0.5, oz = z + az * 3
    for (let t = 8; t < 520 && sun > 0.02; t = t * 1.09 + 1.2) {
      const py = oy + SUN[1] * t
      if (py > 460) break
      sun = Math.min(sun, smoothstep(-0.5, 0.8 + 0.06 * t, py - shadeAt(ox + SUN[0] * t, oz + SUN[2] * t)))
    }
    col[v * 4] = clamp(c[0], 0, 1) * 255; col[v * 4 + 1] = clamp(c[1], 0, 1) * 255; col[v * 4 + 2] = clamp(c[2], 0, 1) * 255; col[v * 4 + 3] = rock * 255
    aux[v * 4] = (1 - clamp(ao, 0, 1)) * 255; aux[v * 4 + 1] = sun * 255; aux[v * 4 + 2] = snow * 255; aux[v * 4 + 3] = 0
  }
}
