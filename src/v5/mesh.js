// Meshes the sculpted field on its 1 m lattice and bakes light into vertex colours. Surface nets as in src/v2/caves/mesh.js, but each vertex solves a small QEF over its edge crossings' planes (pulled toward their mean), so a wall's lip stays a corner instead of a bevel. Three-free.
import { hash32 } from '../sim/score.js'
import { KIND } from './sculpt.js'
import { CLIFF_FLAT, CLIFF_FULL, LIGHT_SCALE } from '../world/ground-layers.js'

export const LOOK = { sun: [0.55, 0.62, -0.56] }

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }

/** { position, normal, color, ground, index } for `field` (ground: 4 bytes a vertex, field.groundAt's three then light, null where the field has none, as in the lab pages), sampled into `grid` by field.fillGrid(); haze false leaves the ground past a territory's edge unhazed, as the island draws it. */
export function meshField(field, grid, { haze = true } = {}) {
  const { n, ny, yMin } = field
  const G = (i, y, j) => grid[(j * n + i) * ny + y]
  const CX = n - 1, CY = ny - 1
  const vid = new Int32Array(CX * CY * CX).fill(-1)
  const cid = (i, y, j) => (j * CX + i) * CY + y
  const pos = []
  const P = new Float64Array(12 * 6), A = new Float64Array(9), B = new Float64Array(3)

  for (let j = 0; j < CX; j++) {
    for (let i = 0; i < CX; i++) {
      for (let y = 0; y < CY; y++) {
        let mask = 0
        for (let c = 0; c < 8; c++) if (G(i + (c & 1), y + ((c >> 1) & 1), j + (c >> 2)) < 0) mask |= 1 << c
        if (mask === 0 || mask === 255) continue
        // Crossings on the cell's 12 edges, each a point and the field's normal there.
        let m = 0, mx = 0, my = 0, mz = 0
        for (let c = 0; c < 8; c++) {
          for (let b = 0; b < 3; b++) {
            const d = c | (1 << b)
            if (d === c) continue
            const a0 = G(i + (c & 1), y + ((c >> 1) & 1), j + (c >> 2)), a1 = G(i + (d & 1), y + ((d >> 1) & 1), j + (d >> 2))
            if ((a0 < 0) === (a1 < 0)) continue
            const t = a0 / (a0 - a1)
            const px = i + (c & 1) + (b === 0 ? t : 0), py = yMin + y + ((c >> 1) & 1) + (b === 1 ? t : 0), pz = j + (c >> 2) + (b === 2 ? t : 0)
            const f0 = field.at(px, py, pz), e = 0.1
            let gx = f0 - field.at(px + e, py, pz), gy = f0 - field.at(px, py + e, pz), gz = f0 - field.at(px, py, pz + e)
            const gl = Math.hypot(gx, gy, gz) || 1
            P[m * 6] = px; P[m * 6 + 1] = py; P[m * 6 + 2] = pz
            P[m * 6 + 3] = gx / gl; P[m * 6 + 4] = gy / gl; P[m * 6 + 5] = gz / gl
            mx += px; my += py; mz += pz
            m++
          }
        }
        mx /= m; my /= m; mz /= m
        // Minimise sum (n.(x - p))^2 + L |x - mean|^2, relative to the mean.
        const L = 0.1
        A.fill(0); B.fill(0)
        A[0] = A[4] = A[8] = L
        for (let q = 0; q < m; q++) {
          const nx = P[q * 6 + 3], nyy = P[q * 6 + 4], nz = P[q * 6 + 5]
          const dd = nx * (P[q * 6] - mx) + nyy * (P[q * 6 + 1] - my) + nz * (P[q * 6 + 2] - mz)
          A[0] += nx * nx; A[1] += nx * nyy; A[2] += nx * nz
          A[4] += nyy * nyy; A[5] += nyy * nz; A[8] += nz * nz
          B[0] += nx * dd; B[1] += nyy * dd; B[2] += nz * dd
        }
        A[3] = A[1]; A[6] = A[2]; A[7] = A[5]
        const s = solve3(A, B)
        vid[cid(i, y, j)] = pos.length / 3
        pos.push(clamp(mx + s[0], i, i + 1), clamp(my + s[1], yMin + y, yMin + y + 1), clamp(mz + s[2], j, j + 1))
      }
    }
  }

  // A quad across every interior edge whose ends disagree, wound to face the air (the cave mesher's winding, x/y/z = i/y/j).
  const index = []
  const V = (i, y, j) => (i < 0 || y < 0 || j < 0 || i >= CX || y >= CY || j >= CX ? -1 : vid[cid(i, y, j)])
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    if (flip) index.push(a, c, b, a, d, c); else index.push(a, b, c, a, c, d)
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      for (let y = 0; y < ny; y++) {
        const air0 = G(i, y, j) < 0
        if (i + 1 < n && air0 !== (G(i + 1, y, j) < 0)) quad(V(i, y - 1, j - 1), V(i, y, j - 1), V(i, y, j), V(i, y - 1, j), air0)
        if (y + 1 < ny && air0 !== (G(i, y + 1, j) < 0)) quad(V(i - 1, y, j - 1), V(i - 1, y, j), V(i, y, j), V(i, y, j - 1), air0)
        if (j + 1 < n && air0 !== (G(i, y, j + 1) < 0)) quad(V(i - 1, y - 1, j), V(i, y - 1, j), V(i, y, j), V(i - 1, y, j), air0)
      }
    }
  }

  const count = pos.length / 3
  const position = new Float32Array(pos)
  const normal = new Float32Array(count * 3), color = new Float32Array(count * 3)
  // Area-weighted face normals: the field's gradient is noisy at joint seams and strata steps, the faces are not.
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3
    const ux = position[b] - position[a], uy = position[b + 1] - position[a + 1], uz = position[b + 2] - position[a + 2]
    const vx = position[c] - position[a], vy = position[c + 1] - position[a + 1], vz = position[c + 2] - position[a + 2]
    const nx = uy * vz - uz * vy, nyy = uz * vx - ux * vz, nz = ux * vy - uy * vx
    for (const o of [a, b, c]) { normal[o] += nx; normal[o + 1] += nyy; normal[o + 2] += nz }
  }
  for (let v = 0; v < count; v++) {
    const o = v * 3, l = Math.hypot(normal[o], normal[o + 1], normal[o + 2]) || 1
    normal[o] /= l; normal[o + 1] /= l; normal[o + 2] /= l
  }
  const ground = field.groundAt ? new Uint8Array(count * 4) : null
  bake(field, grid, position, normal, color, ground, haze)
  return { position, normal, color, ground, index: new Uint32Array(index) }
}

function solve3(A, B) {
  const [a, b, c, d, e, f, g, h, k] = A
  const det = a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g)
  if (Math.abs(det) < 1e-9) return [0, 0, 0]
  const x = (B[0] * (e * k - f * h) - b * (B[1] * k - f * B[2]) + c * (B[1] * h - e * B[2])) / det
  const y = (a * (B[1] * k - f * B[2]) - B[0] * (d * k - f * g) + c * (d * B[2] - B[1] * g)) / det
  const z = (a * (e * B[2] - B[1] * h) - b * (d * B[2] - B[1] * g) + B[0] * (d * h - e * g)) / det
  return [x, y, z]
}

/** The lattice field at (x, y, z), trilinear; air above the lattice, the edge column beyond its sides. */
export function gridAt(field, grid, x, y, z) {
  const { n, ny, yMin } = field
  const fy = y - yMin
  if (fy >= ny - 1) return -1
  const fx = clamp(x, 0, n - 1.0001), fz = clamp(z, 0, n - 1.0001), gy = Math.max(0, fy)
  const i = Math.floor(fx), j = Math.floor(fz), k = Math.floor(gy)
  const tx = fx - i, tz = fz - j, ty = gy - k
  const g = (a, b, c) => grid[((j + c) * n + i + a) * ny + k + b]
  const l0 = (g(0, 0, 0) * (1 - tx) + g(1, 0, 0) * tx) * (1 - tz) + (g(0, 0, 1) * (1 - tx) + g(1, 0, 1) * tx) * tz
  const l1 = (g(0, 1, 0) * (1 - tx) + g(1, 1, 0) * tx) * (1 - tz) + (g(0, 1, 1) * (1 - tx) + g(1, 1, 1) * tx) * tz
  return l0 * (1 - ty) + l1 * ty
}

// Sky occlusion, sun shadow, the biome's ground on what faces up (and each vertex's ground layers), a trail's worn earth, strata tints on rock (banded between two colours where the biome has rock2), ravines and the cave's back shading to black, and the neighbours' ground past a territory's edge hazed toward the sky.
function bake(field, grid, position, normal, color, ground, hazed) {
  const { n, F, trail, rav, cave, kind } = field
  const [sx, sy, sz] = LOOK.sun, sl = Math.hypot(sx, sy, sz)
  for (let v = 0; v < position.length / 3; v++) {
    const o = v * 3, x = position[o], y = position[o + 1], z = position[o + 2]
    const nx = normal[o], nyy = normal[o + 1], nz = normal[o + 2]
    let occ = 0
    for (const s of [0.6, 1.5, 3, 6]) occ += Math.max(0, s + gridAt(field, grid, x + nx * s, y + nyy * s, z + nz * s)) / s
    const ao = Math.max(0.3, 1 - occ * 0.22)
    let lit = 1
    for (let s = 1; s <= 11 && lit > 0; s++) {
      const d = 0.6 + (s * s * 40) / 121
      if (gridAt(field, grid, x + nx * 0.4 + (sx / sl) * d, y + nyy * 0.4 + (sy / sl) * d, z + nz * 0.4 + (sz / sl) * d) > 0) lit = 0
    }
    const facing = Math.max(0, (nx * sx + nyy * sy + nz * sz) / sl)
    const light = ao * (0.55 + 0.6 * facing * lit)

    const k = clamp(Math.round(z), 0, n - 1) * n + clamp(Math.round(x), 0, n - 1), look = field.lookAt(k, y)
    const band = (hash32(Math.floor(y / 3), 77) >>> 0) / 4294967296
    const rt = 0.88 + 0.2 * band
    const g = smooth(CLIFF_FULL, CLIFF_FLAT, nyy), grass = look.grass
    const rock = look.rock2 ? look.rock.map((c, a) => c + (look.rock2[a] - c) * ((hash32(Math.floor(y / 1.7), 78) >>> 0) / 4294967296) ** 2) : look.rock
    let r = rock[0] * rt + (grass[0] - rock[0] * rt) * g
    let gg = rock[1] * rt + (grass[1] - rock[1] * rt) * g
    let b = rock[2] * rt * 0.97 + (grass[2] - rock[2] * rt * 0.97) * g
    // Packaged terrain draws its ways in the ground shader; the lab pages have only this tint.
    if (ground) ground.set(field.groundAt(k, y), v * 4)
    else if (g > 0.5 && trail[k] < 1.1 && Math.abs(y - F[k]) < 0.6) { r = look.path[0]; gg = look.path[1]; b = look.path[2] }
    let dark = 1
    if (rav[k] === rav[k]) dark = 1 - clamp((F[k] - 6 - y) / 12, 0, 1)
    if (cave) {
      const rx = x - cave.x, rz = z - cave.z, a = rx * cave.dx + rz * cave.dz, e = Math.abs(rx * cave.dz - rz * cave.dx)
      if (e < cave.half + 0.8 && y < cave.y + 5 && a > cave.open) dark = Math.min(dark, 1 - clamp((a - cave.open) / 5, 0, 1))
    }
    const lv = light * dark, haze = hazed && kind[k] === KIND.BEYOND ? 0.35 : 0
    if (ground) ground[v * 4 + 3] = Math.round(clamp(lv / LIGHT_SCALE, 0, 1) * 255)
    color[o] = r * lv + (look.sky[0] - r * lv) * haze; color[o + 1] = gg * lv + (look.sky[1] - gg * lv) * haze; color[o + 2] = b * lv + (look.sky[2] - b * lv) * haze
  }
}
