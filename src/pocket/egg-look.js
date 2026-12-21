// What an egg looks like (design/pocket/systems/eggs.md "How an egg looks"): one shape for every egg, and a skin drawn from its seed. The
// marks wear its kind's colour (eggs.js SPOTS); the pattern, their size and shade, and the pale tint of the shell vary egg by egg.
import { SPOTS } from './eggs.js'
import { rand } from './items/rng.js'

export const SKIN_PX = 64
const AROUND = 20, BANDS = 13 // 480 triangles

/** The shape, 1 m long, standing on its broad end at y 0: `{ position, normal, uv, index }` as flat arrays. u runs round it, v up it. */
export function eggShape() {
  const position = [], normal = [], uv = [], index = []
  for (let j = 0; j <= BANDS; j++) for (let i = 0; i <= AROUND; i++) {
    const v = j / BANDS, a = (i / AROUND) * 2 * Math.PI, n = normalAt(v)
    const r = radiusAt(v), x = Math.sin(a), z = Math.cos(a)
    position.push(r * x, heightAt(v), r * z)
    normal.push(n[0] * x, n[1], n[0] * z)
    uv.push(i / AROUND, v)
  }
  for (let j = 0; j < BANDS; j++) for (let i = 0; i < AROUND; i++) {
    const a = j * (AROUND + 1) + i, b = a + 1, c = a + AROUND + 1, d = c + 1
    if (j > 0) index.push(a, b, d)
    if (j < BANDS - 1) index.push(a, d, c)
  }
  return { position, normal, uv, index }
}
// The outline: a sphere's, its widest point drawn below the middle.
const heightAt = (v) => (1 - Math.cos(Math.PI * v)) / 2
const radiusAt = (v) => 0.375 * Math.sin(Math.PI * v) * (1 + 0.2 * Math.cos(Math.PI * v))
function normalAt(v) {
  const e = 1e-4, a = Math.max(0, v - e), b = Math.min(1, v + e)
  const dr = radiusAt(b) - radiusAt(a), dy = heightAt(b) - heightAt(a), len = Math.hypot(dr, dy)
  return v === 0 ? [0, -1] : v === 1 ? [0, 1] : [dy / len, -dr / len]
}

// Each kind's mark colour as [hue, saturation, lightness].
const MARK = { rust: [16, 0.78, 0.42], moss: [88, 0.55, 0.34], sky: [205, 0.75, 0.5], black: [255, 0.2, 0.16], amber: [40, 0.92, 0.48], teal: [174, 0.7, 0.36], violet: [285, 0.55, 0.45], slate: [215, 0.16, 0.42] }
if (Object.keys(MARK).join() !== Object.keys(SPOTS).join()) throw new Error("egg-look: a mark colour for every kind in eggs.js SPOTS, in its order")

function rgb([h, s, l]) {
  const f = (n) => { const k = (n + h / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)) }
  return [f(0), f(8), f(4)]
}
const mix = (a, b, t) => a.map((x, k) => x + (b[k] - x) * t)
const step = (lo, hi, x) => { const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo))); return t * t * (3 - 2 * t) }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const EDGE = 0.1 // how softly a mark ends, in radians

/** `n` directions spread evenly, then shaken by `loose`. */
function scatter(r, n, loose) {
  const turn = r() * 7
  return Array.from({ length: n }, (_, i) => {
    const y = 1 - (2 * i + 1) / n, a = i * 2.39996 + turn, s = Math.sqrt(1 - y * y)
    const p = [s * Math.cos(a), y, s * Math.sin(a)].map((c) => c + (r() - 0.5) * loose), len = Math.hypot(...p)
    return p.map((c) => c / len)
  })
}
/** A smooth wobble over the shell, about -1 to 1. */
function wobble(r, freq) {
  const waves = Array.from({ length: 5 }, () => ({ k: scatter(r, 1, 3)[0].map((c) => c * freq * (0.7 + 0.8 * r())), at: r() * 7 }))
  return (p) => waves.reduce((sum, w) => sum + Math.sin(dot(p, w.k) + w.at), 0) / 2.5
}
const nearest = (p, points) => { let a = -2, b = -2; for (const q of points) { const d = dot(p, q); if (d > a) { b = a; a = d } else if (d > b) b = d } return [Math.acos(Math.min(1, a)), Math.acos(Math.min(1, b))] }
const lat = (p) => Math.asin(Math.min(1, Math.max(-1, p[1])))

// Each pattern takes the egg's draws and returns direction -> [how much of the mark colour, how much of its deeper shade], 0 to 1.
export const PATTERNS = {
  spots(r) {
    const at = scatter(r, 9 + Math.floor(r() * 14), 0.35), size = at.map(() => (0.5 + 0.6 * r()) * 1.15 / Math.sqrt(at.length)), w = wobble(r, 5)
    return (p) => [Math.max(...at.map((q, i) => 1 - step(size[i] - EDGE, size[i] + EDGE, Math.acos(Math.min(1, dot(p, q))) + 0.05 * w(p)))), 0]
  },
  speckles(r) {
    const at = scatter(r, 40 + Math.floor(r() * 40), 0.25), size = at.map(() => 0.05 + 0.1 * r() ** 2), low = r() < 0.5 ? 1 : -1
    return (p) => { let m = 0; at.forEach((q, i) => { m = Math.max(m, 1 - step(size[i], size[i] + EDGE, Math.acos(Math.min(1, dot(p, q))))) }); return [m, m * step(-0.2, 0.9, low * p[1])] }
  },
  rings(r) {
    const at = scatter(r, 7 + Math.floor(r() * 6), 0.3), size = 1.0 / Math.sqrt(at.length), wide = 0.07 + 0.05 * r()
    return (p) => { const d = nearest(p, at)[0]; return [1 - step(wide, wide + EDGE, Math.abs(d - size)), 1 - step(size * 0.3, size * 0.3 + EDGE, d)] }
  },
  bands(r) {
    const n = 2 + Math.floor(r() * 4), w = wobble(r, 4), at = r() * 7, thick = 0.1 + 0.5 * r(), bend = 0.1 + 0.25 * r()
    return (p) => { const s = Math.sin((lat(p) + bend * w(p) * 0.5) * n * 2 + at); return [step(-thick - 0.2, -thick + 0.2, s - 0.3), step(0.55, 0.85, s)] }
  },
  swirl(r) {
    const arms = 2 + Math.floor(r() * 4), twist = (r() < 0.5 ? -1 : 1) * (1.5 + 2.5 * r()), at = r() * 7
    return (p) => { const s = Math.sin(arms * Math.atan2(p[0], p[2]) + twist * lat(p) * 2 + at), fade = step(0, 0.35, Math.hypot(p[0], p[2])); return [step(0.05, 0.45, s) * fade, step(0.75, 1, s) * fade] }
  },
  scales(r) {
    const at = scatter(r, 34 + Math.floor(r() * 30), 0.12), wide = 0.03 + 0.04 * r()
    return (p) => { const [a, b] = nearest(p, at); return [1 - step(wide, wide + EDGE, b - a), 0.8 * (1 - step(0.02, 0.1, a))] }
  },
  marble(r) {
    const w = wobble(r, 3.5), v = wobble(r, 7), wide = 0.1 + 0.15 * r()
    return (p) => { const d = Math.abs(w(p) + 0.45 * v(p)); return [1 - step(wide, wide + 0.22, d), 1 - step(0, wide * 0.7, d)] }
  },
  dipped(r) {
    const w = wobble(r, 6), line = (r() - 0.5) * 0.7, end = r() < 0.5 ? 1 : -1, at = scatter(r, 26, 0.3)
    return (p) => { const d = end * p[1] + 0.16 * w(p) - line; return [Math.max(step(-0.06, 0.08, d), 1 - step(0.09, 0.09 + EDGE, nearest(p, at)[0] + Math.max(0, -d) * 0.12)), step(0.25, 0.8, d)] }
  },
}

/** What the egg of `kind` and `seed` wears: `{ pattern, shell, mark, deep }`, its colours 0-1 sRGB. */
export function eggWear(kind, seed) {
  if (!MARK[kind]) throw new Error(`egg-look: no kind "${kind}"`)
  const r = rand(seed, 8807), [h, s, l] = MARK[kind], names = Object.keys(PATTERNS)
  const pattern = names[Math.floor(r() * names.length)]
  const mark = [h + (r() - 0.5) * 16, s * (0.85 + 0.3 * r()), l * (0.85 + 0.35 * r())]
  return { pattern, shell: rgb([r() * 360, 0.25 + 0.5 * r(), 0.84 + 0.1 * r()]), mark: rgb(mark), deep: rgb([mark[0] + (r() - 0.5) * 40, mark[1], mark[2] * 0.6]) }
}

/** The skin of the egg of `kind` and `seed`: SKIN_PX square RGBA bytes, sRGB, bottom row first. */
export function eggSkin(kind, seed) {
  const { pattern, shell, mark, deep } = eggWear(kind, seed)
  const at = PATTERNS[pattern](rand(seed, 8808)), out = new Uint8Array(SKIN_PX * SKIN_PX * 4)
  for (let y = 0; y < SKIN_PX; y++) for (let x = 0; x < SKIN_PX; x++) {
    const v = Math.PI * (y + 0.5) / SKIN_PX, u = 2 * Math.PI * (x + 0.5) / SKIN_PX
    const [m, d] = at([Math.sin(v) * Math.sin(u), -Math.cos(v), Math.sin(v) * Math.cos(u)])
    out.set([...mix(mix(shell, mark, m), deep, m * d).map((c) => Math.round(255 * Math.min(1, Math.max(0, c)))), 255], (y * SKIN_PX + x) * 4)
  }
  return out
}
