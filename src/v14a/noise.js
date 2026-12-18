// Seeded lattice noise for the v14 world: gradient noise in 2D and 3D, fbm, ridged, and a 3D cell (Worley) noise. Three-free.

const imul = Math.imul

export function hash2(x, y, s) {
  let h = imul(x, 0x27d4eb2d) ^ imul(y, 0x165667b1) ^ imul(s, 0x9e3779b1)
  h = imul(h ^ (h >>> 15), 0x85ebca6b)
  h = imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

export function hash3(x, y, z, s) {
  let h = imul(x, 0x27d4eb2d) ^ imul(y, 0x165667b1) ^ imul(z, 0x1b873593) ^ imul(s, 0x9e3779b1)
  h = imul(h ^ (h >>> 15), 0x85ebca6b)
  h = imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}

export const rand2 = (x, y, s) => hash2(x, y, s) / 4294967296

/** A deterministic stream of numbers in [0, 1). */
export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = imul(t ^ (t >>> 15), t | 1)
    t ^= t + imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10)

function grad2(h, x, y) {
  switch (h & 7) {
    case 0: return x + y
    case 1: return x - y
    case 2: return -x + y
    case 3: return -x - y
    case 4: return x * 1.4142
    case 5: return -x * 1.4142
    case 6: return y * 1.4142
    default: return -y * 1.4142
  }
}

/** Gradient noise in about [-1, 1]. */
export function noise2(x, y, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi
  const u = fade(xf), v = fade(yf)
  const a = grad2(hash2(xi, yi, s), xf, yf), b = grad2(hash2(xi + 1, yi, s), xf - 1, yf)
  const c = grad2(hash2(xi, yi + 1, s), xf, yf - 1), d = grad2(hash2(xi + 1, yi + 1, s), xf - 1, yf - 1)
  return (a + (b - a) * u + (c - a + (a - b - c + d) * u) * v) * 0.72
}

function grad3(h, x, y, z) {
  switch (h % 12) {
    case 0: return x + y
    case 1: return -x + y
    case 2: return x - y
    case 3: return -x - y
    case 4: return x + z
    case 5: return -x + z
    case 6: return x - z
    case 7: return -x - z
    case 8: return y + z
    case 9: return -y + z
    case 10: return y - z
    default: return -y - z
  }
}

/** Gradient noise in about [-1, 1]. */
export function noise3(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi
  const u = fade(xf), v = fade(yf), w = fade(zf)
  const n000 = grad3(hash3(xi, yi, zi, s), xf, yf, zf), n100 = grad3(hash3(xi + 1, yi, zi, s), xf - 1, yf, zf)
  const n010 = grad3(hash3(xi, yi + 1, zi, s), xf, yf - 1, zf), n110 = grad3(hash3(xi + 1, yi + 1, zi, s), xf - 1, yf - 1, zf)
  const n001 = grad3(hash3(xi, yi, zi + 1, s), xf, yf, zf - 1), n101 = grad3(hash3(xi + 1, yi, zi + 1, s), xf - 1, yf, zf - 1)
  const n011 = grad3(hash3(xi, yi + 1, zi + 1, s), xf, yf - 1, zf - 1), n111 = grad3(hash3(xi + 1, yi + 1, zi + 1, s), xf - 1, yf - 1, zf - 1)
  const a = n000 + (n100 - n000) * u, b = n010 + (n110 - n010) * u, c = n001 + (n101 - n001) * u, d = n011 + (n111 - n011) * u
  const e = a + (b - a) * v, f = c + (d - c) * v
  return (e + (f - e) * w) * 0.95
}

export function fbm2(x, y, s = 0, oct = 4) {
  let sum = 0, amp = 0.5, tot = 0
  for (let o = 0; o < oct; o++) { sum += amp * noise2(x, y, s + o * 17); tot += amp; x *= 2.03; y *= 2.03; amp *= 0.5 }
  return sum / tot
}

/** Ridged fbm in [0, 1]: sharp crests where the octaves cross zero. */
export function ridged2(x, y, s = 0, oct = 4) {
  let sum = 0, amp = 0.5, tot = 0, prev = 1
  for (let o = 0; o < oct; o++) {
    const r = 1 - Math.abs(noise2(x, y, s + o * 31))
    sum += amp * r * r * prev; tot += amp; prev = r; x *= 2.1; y *= 2.1; amp *= 0.5
  }
  return sum / tot
}

/** 3D cell noise: [F1, F2, id] with distances in cell units and id a hash of the nearest cell. */
const cellOut = [0, 0, 0]
export function cell3(x, y, z, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
  let f1 = 9, f2 = 9, id = 0
  for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const cx = xi + dx, cy = yi + dy, cz = zi + dz, h = hash3(cx, cy, cz, s)
    const px = cx + (h & 1023) / 1023 - x, py = cy + ((h >>> 10) & 1023) / 1023 - y, pz = cz + ((h >>> 20) & 1023) / 1023 - z
    const d = px * px + py * py + pz * pz
    if (d < f1) { f2 = f1; f1 = d; id = h } else if (d < f2) f2 = d
  }
  cellOut[0] = Math.sqrt(f1); cellOut[1] = Math.sqrt(f2); cellOut[2] = id
  return cellOut
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
export const lerp = (a, b, t) => a + (b - a) * t
export const smoothstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }

/** 2D cell noise: [F1, F2, id1, id2, site x, site y], distances in cell units, the ids hashes of the nearest and second-nearest cells. Returns a shared array. */
const cell2Out = [0, 0, 0, 0, 0, 0]
export function cell2(x, y, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y)
  let f1 = 9, f2 = 9, id1 = 0, id2 = 0, sx = 0, sy = 0
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const cx = xi + dx, cy = yi + dy, h = hash2(cx, cy, s)
    const px = cx + 0.1 + 0.8 * ((h & 1023) / 1023), py = cy + 0.1 + 0.8 * (((h >>> 10) & 1023) / 1023)
    const d = (px - x) * (px - x) + (py - y) * (py - y)
    if (d < f1) { f2 = f1; id2 = id1; f1 = d; id1 = h; sx = px; sy = py } else if (d < f2) { f2 = d; id2 = h }
  }
  cell2Out[0] = Math.sqrt(f1); cell2Out[1] = Math.sqrt(f2); cell2Out[2] = id1; cell2Out[3] = id2; cell2Out[4] = sx; cell2Out[5] = sy
  return cell2Out
}
