// How a v19 wall's face stands off its line, by depth: the contour planned for it (profiles.js), wandering in plan, with beds, blocks and chips on top (design/pocket/23-terrain-v17.md). Three-free.
import { noise2, noise3, hash2, cell2, clamp, lerp, smoothstep } from '../v16/noise.js'

const OUTWARD = 0.85, INWARD = 1.2 // the most a face may come out, and draw in, per metre down: it never lies flatter than 50 degrees, and has no shelf
const DRIFT = [0.5, 0.32] // the same, inward and outward, of its roughness about the planned contour, which leaves its courses room to break every slope
/** The furthest a wall this tall (m) is pushed either way (m). */
export const most = (T) => Math.min(3.4, 0.4 + 0.24 * T) + clamp(0.17 * (T - 12.5), 0, 5.6)
const GUARD = [2.5, 1.5, 1] // the rock that keeps a body on a slide stands plumb this far up (m) from the slide, and this far down from a kerb or a slide's edge; past this far off (m) from the slide it may stand as it likes by as much again
export const FAR = 8 // a slide further (m) than this from a wall's line is no matter to it
const HANG = 0.5 // the most (m a metre) a wall over a slide hangs out above that, and one under a slide's edge draws in below it
const NEAR = [3, 7] // how far (m) up from its foot, or down from its rim, a wall is quiet for what is there
const TIGHT = 1.8 // a wall with less room (m) than this on one side moves over
const ROUGH = 0.6 // the room (m) the roughening keeps past the planned contour, either way, however far the plan goes
const PLANE = { half: 3, rms: [0.28, 0.55], deep: 1.6, edge: [0.8, 2.4] } // a face within rms[0] of a straight line over this far (m) up and down is broken inward this deep, less as it nears rms[1], and not by its rim or foot

// Per biome (world.js order): wander (m, along the wall), beds [m, mean thickness], blocks [m at 6.5, at 3.1, at 1.5 m], lean (m out per m down).
const ROCK = [
  { wander: 1.3, beds: [0.45, 2.6], blocks: [0.9, 0.55, 0.3], lean: 0.12 }, // forest
  { wander: 1.9, beds: [0.95, 3.2], blocks: [0.8, 0.5, 0.25], lean: 0.05 }, // canyon
  { wander: 1.6, beds: [0.4, 4.2], blocks: [1.0, 0.6, 0.3], lean: 0.04 }, // jungle
  { wander: 1.5, beds: [0.75, 3.6], blocks: [0.9, 0.5, 0.25], lean: 0.12 }, // desert
  { wander: 0.9, beds: [0.3, 3], blocks: [0.7, 0.5, 0.3], lean: 0.1 }, // swamp
  { wander: 1.7, beds: [0.5, 2.8], blocks: [1.2, 0.7, 0.35], lean: 0.2 }, // snow
]

const bent = new Float32Array(512)
const bend = (v, room) => { if (room < 0.02) return 0; const q = v / room, q2 = q * q; return v / Math.sqrt(Math.sqrt(1 + q2 * q2)) }
/** One octave of broken rock at a point: upright-jointed blocks of about `size` metres, each standing out its own amount with its face turned its own way. */
function blocks(x, y, z, size, s) {
  const col = cell2(x / size, z / size, s), id = col[2], lx = x / size - col[4], lz = z / size - col[5], h = 0.75 + 0.7 * ((id >>> 5) & 255) / 255, v = (y + 0.35 * size * noise2(x / (2.2 * size), z / (2.2 * size), s + 3)) / (size * h) + ((id >>> 13) & 255) / 255, c = Math.floor(v), q = hash2(id & 0xffff, c, s + 1)
  return ((q & 255) / 127.5 - 1) * 0.75 + (((q >>> 8) & 255) / 127.5 - 1) * 0.8 * lx + (((q >>> 16) & 255) / 127.5 - 1) * 0.8 * lz + (((q >>> 24) & 255) / 127.5 - 1) * 0.5 * (v - c - 0.5)
}
/** Beds of uneven thickness, some proud and some worn back, each running out along the wall. */
function beds(x, y, z, thick, s) {
  const v = (y + 2.2 * noise2(x / 60, z / 60, s) + 0.03 * x) / thick, i = Math.floor(v), f = v - i, top = ((hash2(i, 5, s) & 255) / 255) * 0.5 + 0.25, b = f > top ? i * 2 + 1 : i * 2, q = (hash2(b, 9, s) & 255) / 127.5 - 1
  return q * smoothstep(-0.35, 0.25, noise2(x / 21 + b * 7.3, z / 21, s + 2))
}
/** Courses, -1 to 1: proud and worn-back rock by turns, each 1.2 to 3.4 m deep, dipping and broken at joints, so that no face runs straight for long. */
function courses(x, y, z, s) {
  const c = cell2(x / 13 + 0.2 * noise2(x / 5, z / 5, s), z / 13, s + 1), v = (y + 2.4 * noise2(x / 29, z / 29, s + 2) + 0.9 * noise2(x / 8, z / 8, s + 3) + 0.14 * x - 0.1 * z) / 4.6 + ((c[2] >>> 5) & 255) / 255, i = Math.floor(v), q = hash2(i, c[2] & 0xffff, s + 4), cut = 0.36 + 0.28 * ((q & 255) / 255), f = v - i
  return f < cut ? 0.55 + 0.45 * (((q >>> 8) & 255) / 255) * (2 * f / cut - 1) : -0.55 + 0.45 * (((q >>> 16) & 255) / 255) * (1 - 2 * (f - cut) / (1 - cut))
}

/**
 * Fills p[0..n-1] with the push (m, outward positive) of a wall at heights y0, y0 - dy, ... on the line point (x, z). rim, foot: the floors above and below. out, inn: the room (m) there is either way; low, high: the share of it a face may use by its foot and by its rim. plan: the planned contour at 0, 1/4 .. 1 of the way down (m). keep: the share of the roughness about it that is drawn. plain: the contour alone.
 */
export function push(p, n, y0, dy, x, z, rim, foot, out, inn, low, high, plan, keep, biome, S, plain) {
  const T = rim - foot, K = ROCK[biome], full = smoothstep(2.6, 4.3, T), far = Math.min(most(T), out), back = Math.min(most(T), inn)
  const planned = (u) => { const t = 4 * u, i = Math.min(3, Math.floor(t)); return full * lerp(plan[i], plan[i + 1], t - i) }
  if (plain) { for (let i = 0; i < n; i++) p[i] = planned(clamp((rim - (y0 - i * dy)) / T, 0, 1)); return }
  const wander = full * K.wander * (noise2(x / 23, z / 23, S + 403) + 0.5 * noise2(x / 8.5, z / 8.5, S + 404)), rough = 0.6 + 0.6 * smoothstep(-0.4, 0.4, noise2(x / 45, z / 45, S + 405)), bite = smoothstep(0.25, 0.6, noise2(x / 5.5, z / 5.5, S + 406)) * smoothstep(5, 8, T)
  const big = K.blocks[0] * rough * smoothstep(4, 9, T), mid = K.blocks[1] * rough * full, small = K.blocks[2] * full
  const crag = 0.1 * T * smoothstep(10, 20, T), butte = 0.12 * T * smoothstep(18, 30, T) // the two largest blocks of a tall wall
  let was = 0, base = 0
  for (let i = 0; i < n; i++) {
    const y = y0 - i * dy, t = Math.max(0, rim - y), u = clamp(t / T, 0, 1)
    const P = planned(u)
    let v = wander * (1 + 0.5 * noise2(x / 15 + y / 11, z / 15, S + 407)) + K.lean * (t - 0.4 * T)
    v += 0.9 * full * Math.min(1, T / 12) * noise3(x / 12, y / 9, z / 12, S + 408) + K.beds[0] * full * beds(x, y, z, K.beds[1], S + 409)
    if (crag > 0) v += Math.min(2.2, crag) * blocks(x, y, z, 13, S + 417)
    if (butte > 0) v += Math.min(4.2, butte) * blocks(x, y, z, 27, S + 419)
    if (big > 0) v += big * blocks(x, y, z, 6.5, S + 411)
    v += mid * blocks(x, y, z, 3.1, S + 413) + small * blocks(x, y, z, 1.5, S + 415) - bite * 1.6 * smoothstep(3.5, 0, t)
    // Bent back smoothly to the room the plan leaves, of which the courses keep their own share: a wall pressed flat is still broken rock. Where one side is tight, the whole face stands over toward the other.
    const q = Math.min(lerp(low, 1, smoothstep(NEAR[0], NEAR[1], y - foot)), lerp(high, 1, smoothstep(NEAR[0], NEAR[1], rim - y))), tight = Math.min(far, back) * q, lean = full * Math.sign(far - back) * Math.min((Math.abs(far - back) * q) / 2, Math.max(0, TIGHT - tight)), own = full * Math.min(1.15, 0.9 * (tight + Math.abs(lean)))
    v = lean + bend(v, v > 0 ? Math.max(ROUGH * q, far * q - lean - own - Math.max(0, P)) : Math.max(ROUGH * q, back * q + lean - own + Math.min(0, P)))
    if (i > 0) v = clamp(v, base - DRIFT[0] * dy, base + DRIFT[1] * dy)
    base = v
    v = P + keep * (v + own * courses(x, y, z, S + 421))
    if (i > 0) v = clamp(v, was - INWARD * dy, was + OUTWARD * dy)
    p[i] = was = v
  }
  // Rock eats in under a rim without touching any floor, so this needs no room on either side.
  if (full < 0.1) return
  const r = Math.round(PLANE.half / dy), vt = (r * (r + 1) * (2 * r + 1)) / 3, m = 2 * r + 1
  for (let i = 0; i < n; i++) {
    const y = y0 - i * dy, edge = full * smoothstep(PLANE.edge[0], PLANE.edge[1], rim - y) * smoothstep(PLANE.edge[0], PLANE.edge[1], y - foot)
    bent[i] = p[i]
    if (edge <= 0) continue
    let so = 0, to = 0, oo = 0
    for (let t = -r; t <= r; t++) { const o = p[clamp(i + t, 0, n - 1)] - p[i]; so += o; to += t * o; oo += o * o }
    const g = edge * smoothstep(PLANE.rms[1], PLANE.rms[0], Math.sqrt(Math.max(0, oo - (so * so) / m - (to * to) / vt) / m))
    if (g > 0) bent[i] -= g * keep * PLANE.deep * clamp(0.5 + 0.4 * courses(x + 31, y, z, S + 423) + 0.3 * blocks(x, y, z, 4.2, S + 425), 0, 1)
  }
  for (let i = 0; i < n; i++) p[i] = was = i ? clamp(bent[i], was - INWARD * dy, was + OUTWARD * dy) : bent[i]
}

/** Holds the push push() left in p to what a slide or kerb beside the wall allows, foot metres from its foot's line and rim metres from its rim's: nothing within a body's reach leaves the line, and what is above or below that has its shape. */
export function beside(p, n, y0, dy, rim, foot, slideFoot, slideRim) {
  const [a, b] = [slideFoot, slideRim].map((d) => (d < FAR - 0.01 ? Math.max(0, d - GUARD[2]) : Infinity))
  for (let i = 0; i < n; i++) {
    const y = y0 - i * dy, up = Math.max(0, y - foot - GUARD[0]), down = Math.max(0, rim - y - GUARD[1])
    p[i] = clamp(p[i], -Math.min(OUTWARD * up + a, HANG * down + b), Math.min(HANG * up + a, OUTWARD * down + b))
  }
}
