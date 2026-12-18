// Ladders on the v16 ground as built: a ladder leans on the rim of the ledge it climbs to, its foot standing out on the floor below, and no part of it passes through rock (00-requirements.md, "Ladders lean on a ledge").
import { makeField } from '../src/v16/field.js'

const LIE = 0.7 // the furthest a foot stands out, per metre climbed
const CLEAR = 0.02 // field value (about metres of air) kept along the rails

const windowOn = (plan, a, b) => makeField(plan, { x0: Math.floor(Math.min(a[0], b[0])) - 10, z0: Math.floor(Math.min(a[2], b[2])) - 10, nx: Math.ceil(Math.abs(b[0] - a[0])) + 21, nz: Math.ceil(Math.abs(b[2] - a[2])) + 21, res: 1 })
/** The ground's surface at (x, z) within reach of height y, or NaN: none there, or rock standing over it. */
const surface = (F, x, y, z, reach = 1.5) => { if (F.field(x, y + reach, z) <= 0) return NaN; for (let h = y + reach - 0.05; h >= y - reach; h -= 0.05) if (F.field(x, h, z) <= 0) return h; return NaN }

/** The least field value along a ladder's line from foot to rim, clear of both ends: negative where it passes through rock. */
function lowest(F, a, b) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  let lo = Infinity
  for (let q = 0.35 / len; q <= 1 - 0.3 / len; q += 0.1 / len) lo = Math.min(lo, F.field(a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q, a[2] + (b[2] - a[2]) * q))
  return lo
}

/** Fit a ladder between a point a on the lower floor and b on the upper (each [x, y, z]): { a: its foot, b: its head on the rim }, or null if the rock leaves it no clear line. */
export function leanLadder(plan, a, b) {
  const d = Math.hypot(b[0] - a[0], b[2] - a[2])
  if (d < 0.05) return null
  const F = windowOn(plan, a, b), ux = (b[0] - a[0]) / d, uz = (b[2] - a[2]) / d
  // The rim: the upper floor followed back from b toward a, to where it falls away.
  let ry = surface(F, b[0], b[1], b[2]), tr = 0, edge = false
  if (ry !== ry) return null
  for (let t = 0.1; t <= d + 2 && !edge; t += 0.1) { const h = surface(F, b[0] - ux * t, ry, b[2] - uz * t, 0.6); if (h !== h) edge = true; else { ry = h; tr = t } }
  if (!edge) return null
  const rx = b[0] - ux * tr, rz = b[2] - uz * tr, H = ry - a[1]
  for (let out = Math.max(0.3, 0.12 * H); out <= LIE * H + 0.3; out += 0.1) {
    const fx = rx - ux * out, fz = rz - uz * out, fy = surface(F, fx, a[1], fz)
    if (fy !== fy || ry - fy < 0.9) continue
    if (lowest(F, [fx, fy, fz], [rx, ry, rz]) >= CLEAR) return { a: [fx, fy, fz], b: [rx, ry, rz] }
  }
  return null
}

/** A plan ladder's line on the built ground; where the rock refuses a clear one, the line the plan drew. */
export const planLadder = (plan, L) => leanLadder(plan, [L.x - L.nx * 0.7, L.y0, L.z - L.nz * 0.7], [L.x + L.nx * 0.7, L.y1, L.z + L.nz * 0.7]) ?? { a: [L.x - L.nx * 0.5, L.y0, L.z - L.nz * 0.5], b: [L.x - L.nx * 0.14, L.y1, L.z - L.nz * 0.14] }

/** A ladder as drawn: its foot sunk a little into the floor, its head a metre proud of the rim. */
export function drawn({ a, b }) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  return { a: [a[0], a[1] - 0.3, a[2]], b: [b[0] + (b[0] - a[0]) / l, b[1] + (b[1] - a[1]) / l, b[2] + (b[2] - a[2]) / l] }
}

/** How deep (m, negative) a ladder { a: foot, b: head on the rim } passes into the ground between its ends. */
export const cutDepth = (plan, { a, b }) => lowest(windowOn(plan, a, b), a, b)
