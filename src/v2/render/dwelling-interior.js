// The inside of a nonhuman people's dwelling, meshed from rollDwelling (rooms/dwelling-interior.js; design/pocket/peoples/dwellings.md, Interiors): one merged mesh per texture, lit by the house shaders' per-vertex bake (render/interior.js), plus one set of triangle flames and a stub for the residents. Built in room-local metres and set at the room's anchor.
import THREE from '../../three-instance.js'
import { mulberry32 } from '../../sim/mathx.js'
import { hash32 } from '../../sim/score.js'
import { TriFlames, TRI_FIRE } from './fire-tris.js'
import { Mesher, kit, frame, put, rgb, FLAT, WOOD_M, VERT, FRAG, speckleTexture, slab, bookAt, sackAt, shiny, SHINE, CLAY, CREAM, IRON, PEWTER, CORD, WICKER, BURLAP, LEVELS, DARK_FILL, GLASS, PANE_SKY, houseUniforms, skyThroughGlass, add, sub, norm, cross } from './interior.js'
import { houseTextures } from './town-interior.js'
import { CELL } from '../rooms/dwelling-interior.js'

const TAU = 2 * Math.PI
const MESHES = ['floor', 'wall', 'roof', 'grain', 'linen', 'stone', 'pages', 'glyph', 'window']
const STEP = 0.6
// The metres of floor, wall and ceiling texture per repeat.
const FLOOR_M = 2.0, WALL_M = 2.0, LEAD_M = 0.5
// Emissive script and runes: the glyph mesh's light is `e` of its colour whatever the room's.
const GLOW = { cell: { c: [0.55, 0.32, 1.0], e: 1.15 }, hold: { c: [0.4, 0.72, 1.0], e: 1.0 }, vault: { c: [0.45, 0.95, 0.8], e: 1.2 } }
const SHADE = { amb: 0.2, glass: 1.2, corner: 0.5, candle: 2.4, cap: 1.8, spill: 2.0, spillM: 1.2, beamM: 1.6 }
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

// Per kind: the wood's tint, the shell's tints and the textures it is made of.
const PAL = {
  roost: { wood: [0.075, 0.4, 0.32], floor: rgb(0.075, 0.3, 0.26), wall: rgb(0.1, 0.22, 0.6), rust: rgb(0.05, 0.6, 0.34), cream: rgb(0.11, 0.3, 0.58), maps: { floor: 'plank', wall: 'plaster', roof: 'straw' } },
  longhouse: { wood: [0.09, 0.25, 0.25], floor: rgb(0.1, 0.25, 0.22), wall: rgb(0.14, 0.3, 0.38), roof: rgb(0.13, 0.32, 0.32), maps: { floor: 'straw', wall: 'straw', roof: 'straw' } },
  hold: { wood: [0.1, 0.12, 0.4], floor: rgb(0.58, 0.07, 0.4), wall: rgb(0.58, 0.08, 0.5), roof: rgb(0.58, 0.08, 0.36), maps: { floor: 'flag', wall: 'flag', roof: 'flag' } },
  cell: { wood: [0.72, 0.1, 0.1], floor: rgb(0.72, 0.2, 0.14), wall: rgb(0.72, 0.22, 0.2), roof: rgb(0.72, 0.22, 0.14), fill: 1.4, maps: { floor: 'flag', wall: 'flag', roof: 'flag' } },
  vault: { wood: [0.55, 0.2, 0.2], floor: rgb(0.58, 0.16, 0.16), wall: rgb(0.58, 0.18, 0.2), roof: rgb(0.58, 0.18, 0.14), fill: 1.3, maps: { floor: 'flag', wall: 'flag', roof: 'flag' } },
  hermit: { wood: [0.07, 0.38, 0.24], floor: rgb(0.07, 0.3, 0.24), wall: rgb(0.09, 0.15, 0.45), roof: rgb(0.07, 0.35, 0.22), maps: { floor: 'plank', wall: 'flag', roof: 'plank' } },
}
const RUST = rgb(0.05, 0.6, 0.34), BONE = rgb(0.12, 0.22, 0.62), FUR = rgb(0.1, 0.1, 0.68), TEAL = rgb(0.47, 0.4, 0.3), REED = rgb(0.13, 0.4, 0.45), SOIL = rgb(0.07, 0.3, 0.14)
const FLINT = rgb(0.6, 0.06, 0.34), EGG = (h) => rgb(0.1 + h * 0.08, 0.2, 0.66)
const FLOWERS = [rgb(0.96, 0.5, 0.5), rgb(0.12, 0.7, 0.55), rgb(0.76, 0.45, 0.45), rgb(0.6, 0.5, 0.6), rgb(0.02, 0.7, 0.48)]

// --- shell -----------------------------------------------------------------------------

/** The floor, walls and ceiling of a room of rects (cells of CELL metres; a wall wherever a cell's neighbour is not floor, so any union of rects closes). */
function cellShell(room, M, T) {
  const have = new Set()
  for (const r of room.plan.rects) for (let x = r.x0; x < r.x1 - 1e-6; x += CELL) for (let z = r.z0; z < r.z1 - 1e-6; z += CELL) have.add(`${Math.round(x / CELL)},${Math.round(z / CELL)}`)
  const c = (x, z) => room.ceilingAt(x, z), e = 0.01
  const down = (x, z) => norm([(c(x + e, z) - c(x - e, z)) / (2 * e), -1, (c(x, z + e) - c(x, z - e)) / (2 * e)])
  for (const key of have) {
    const [i, k] = key.split(',').map(Number), x0 = i * CELL, x1 = x0 + CELL, z0 = k * CELL, z1 = z0 + CELL
    M.floor.quad(...[[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => M.floor.v([x, 0, z], [0, 1, 0], [x / FLOOR_M, z / FLOOR_M], T.floor)))
    M.roof.quad(...[[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => M.roof.v([x, c(x, z), z], down(x, z), [x / FLOOR_M, z / FLOOR_M], T.roof)))
    // [fixed axis value, inward normal, the span's ends in the other axis, which axis is fixed]
    for (const [nb, fixed, n, axis] of [[`${i + 1},${k}`, x1, [-1, 0, 0], 'x'], [`${i - 1},${k}`, x0, [1, 0, 0], 'x'], [`${i},${k + 1}`, z1, [0, 0, -1], 'z'], [`${i},${k - 1}`, z0, [0, 0, 1], 'z']]) {
      if (have.has(nb)) continue
      const [u0, u1] = axis === 'x' ? [z0, z1] : [x0, x1], at = (u) => (axis === 'x' ? [fixed, u] : [u, fixed])
      const top = (u) => c(...at(u)), rows = Math.max(1, Math.ceil(Math.max(top(u0), top(u1)) / STEP))
      M.wall.grid(1, rows, (a, j) => {
        const u = a ? u1 : u0, y = (top(u) * j) / rows, [x, z] = at(u)
        return { p: [x, y, z], n, uv: [u / WALL_M, y / WALL_M] }
      }, T.wall, 1)
    }
  }
}

/** A round room: a drum with a gored dome over it (rust and cream by turns), the floor a polar disc. */
function roundShell(room, M, T) {
  const { Rr, wallH, dome } = room.dome, cols = 24, gores = 8
  const wallRows = Math.ceil(wallH / STEP)
  M.wall.grid(cols, wallRows, (i, j) => {
    const a = (i / cols) * TAU, y = (wallH * j) / wallRows
    return { p: [Math.cos(a) * Rr, y, Math.sin(a) * Rr], n: [-Math.cos(a), 0, -Math.sin(a)], uv: [(a * Rr) / WALL_M, y / WALL_M] }
  }, T.wall, 1)
  M.floor.grid(cols, 6, (i, j) => {
    const a = (i / cols) * TAU, r = (Rr * j) / 6
    return { p: [Math.cos(a) * r, 0, Math.sin(a) * r], n: [0, 1, 0], uv: [(Math.cos(a) * r) / FLOOR_M, (Math.sin(a) * r) / FLOOR_M] }
  }, T.floor, 1)
  const rows = 8
  for (let g = 0; g < gores; g++) {
    const tint = g % 2 ? T.rust : T.cream
    M.roof.grid(3, rows, (i, j) => {
      const a = ((g + i / 3) / gores) * TAU, phi = (j / rows) * (Math.PI / 2), x = Math.cos(a) * Rr * Math.cos(phi), z = Math.sin(a) * Rr * Math.cos(phi), y = wallH + dome * Math.sin(phi)
      return { p: [x, y, z], n: norm([-x / (Rr * Rr), -(y - wallH) / (dome * dome), -z / (Rr * Rr)]), uv: [(a * Rr) / FLOOR_M, (y * 1.2) / FLOOR_M] }
    }, tint, 1)
  }
}

/** The closed door on the +z wall: planks in a plain frame, flush with the wall. */
function doorOn(room, M, K, T) {
  const d = room.door, F = frame(0, 0, d.z, Math.PI), wood = rgb(...PAL[room.kind].wood.map((v, i) => (i === 2 ? v * 0.8 : v)))
  slab(M.grain, F, [-d.w / 2, 0, 0], [d.w / 2, d.h, 0.07], wood, woodUV)
  for (const s of [-1, 1]) slab(M.grain, F, [s < 0 ? -d.w / 2 - 0.12 : d.w / 2, 0, -0.03], [s < 0 ? -d.w / 2 : d.w / 2 + 0.12, d.h + 0.12, 0.12], wood, woodUV)
  slab(M.grain, F, [-d.w / 2 - 0.12, d.h, -0.03], [d.w / 2 + 0.12, d.h + 0.14, 0.12], wood, woodUV)
  K.blob(M.stone, frame(0, 0, 0), put(F, d.w / 2 - 0.18, 1.05, 0.1), 0.045, 0.045, 0.045, IRON, { segs: 8, rows: 5 })
}

const woodUV = (p, n) => (n[0] ? [p[2] / WOOD_M, p[1] / WOOD_M] : n[1] ? [p[0] / WOOD_M, p[2] / WOOD_M] : [p[0] / WOOD_M, p[1] / WOOD_M])

/** A pane flush on the room's surface at `w`, in a plain frame; its light is baked from the window list. */
function paneOn(room, M, K, w) {
  const n = [w.nx, w.ny, w.nz], up = Math.abs(w.ny) > 0.5 ? [0, 0, 1] : [0, 1, 0], side = norm(cross(up, n)), top = cross(n, side)
  const cols = Math.max(1, Math.ceil(w.w / 0.5)), rows = Math.max(1, Math.ceil(w.h / 0.5))
  const o = w.kind === 'sky' ? 0 : 0.02
  M.window.grid(cols, rows, (i, j) => {
    const u = (i / cols - 0.5) * w.w, v = (j / rows - 0.5) * w.h
    const p = [w.x + side[0] * u + top[0] * v + n[0] * o, w.y + side[1] * u + top[1] * v + n[1] * o, w.z + side[2] * u + top[2] * v + n[2] * o]
    if (w.kind === 'sky') p[1] = room.ceilingAt(p[0], p[2]) - 0.02
    return { p, n, uv: [(u + w.w / 2) / LEAD_M, (v + w.h / 2) / LEAD_M] }
  }, [1, 1, 1], 1)
  const wood = rgb(...PAL[room.kind].wood.map((v, i) => (i === 2 ? v * 0.7 : v))), t = 0.05
  for (const s of [-1, 1]) {
    const c = [w.x + side[0] * s * (w.w / 2 + t / 2), w.y + side[1] * s * (w.w / 2 + t / 2), w.z + side[2] * s * (w.w / 2 + t / 2)]
    K.rod(M.grain, add(c, top, -w.h / 2 - t), add(c, top, w.h / 2 + t), t * 0.55, t * 0.55, wood, { segs: 4 })
    const c2 = [w.x + top[0] * s * (w.h / 2 + t / 2), w.y + top[1] * s * (w.h / 2 + t / 2), w.z + top[2] * s * (w.h / 2 + t / 2)]
    K.rod(M.grain, add(c2, side, -w.w / 2 - t), add(c2, side, w.w / 2 + t), t * 0.55, t * 0.55, wood, { segs: 4 })
  }
}

// --- primitives ------------------------------------------------------------------------

const wood = (c, dl = 0) => { const p = PAL[c.room.kind].wood; return rgb(p[0] + c.K.j(0.01), p[1], p[2] + dl + c.K.j(0.03)) }
const blk = (c, m, x, y0, z, hx, h, hz, tint, yaw = 0) => slab(m, c.K.crook(frame(x, y0, z, yaw), 0.006), [-hx, 0, -hz], [hx, h, hz], tint, woodUV)
const post = (c, x, y0, y1, z, r, tint, m = c.M.grain) => c.K.limb(m, [x, y0, z], [x, y1, z], r, r * 0.88, tint, { bow: 0.008 })
const lathe = (c, m, x, y, z, prof, tint, o = {}) => c.K.lathe(m, frame(x, y, z, o.yaw ?? 0), prof, tint, { segs: 14, ...o })
const rod = (c, m, p0, p1, r, tint, o = {}) => c.K.rod(m, p0, p1, r, r, tint, { segs: 5, ...o })
const blob = (c, m, x, y, z, rx, ry, rz, tint, o = {}) => c.K.blob(m, frame(0, 0, 0), [x, y, z], rx, ry, rz, tint, { segs: 8, rows: 5, ...o })
/** A flat strip of glow from p0 to p1, `w` wide in the plane of normal `n`. */
function strip(m, p0, p1, w, n, tint) {
  const side = norm(cross(n, sub(p1, p0))), h = w / 2
  m.quad(...[add(p0, side, -h), add(p1, side, -h), add(p1, side, h), add(p0, side, h)].map((p) => m.v(p, n, FLAT, tint)))
}
/** A ring (or arc a0..a1) of glow about `c` in the plane of normal `n`. */
function ring(m, c, n, r, w, tint, { a0 = 0, a1 = TAU, segs = 28 } = {}) {
  const u = norm(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), v = cross(n, u), k = Math.max(3, Math.ceil((segs * (a1 - a0)) / TAU)), pts = []
  for (let i = 0; i <= k; i++) {
    const a = a0 + ((a1 - a0) * i) / k
    pts.push([m.v(add(add(c, u, Math.cos(a) * (r - w / 2)), v, Math.sin(a) * (r - w / 2)), n, FLAT, tint), m.v(add(add(c, u, Math.cos(a) * (r + w / 2)), v, Math.sin(a) * (r + w / 2)), n, FLAT, tint)])
  }
  for (let i = 0; i < k; i++) m.quad(pts[i][0], pts[i][1], pts[i + 1][1], pts[i + 1][0])
}
const glow = (room, k = 1) => GLOW[room.kind].c.map((v) => v * 2 * k)
/** The frame on the wall `side` ('e' | 'w' | 'n' | 's' of a rect room), `at` along it and `y` up, +z facing into the room, `in` metres off the wall. */
function onWall(room, side, at, y, inset = 0) {
  const { hx, hz } = room.span
  return { e: frame(hx - inset, y, at, -Math.PI / 2), w: frame(-hx + inset, y, at, Math.PI / 2), n: frame(at, y, -hz + inset, 0), s: frame(at, y, hz - inset, Math.PI) }[side]
}
/** `F`'s basis at the point `p`. */
const at = (F, p) => ({ ...F, x: p[0], y: p[1], z: p[2] })
const inwardYaw = (a) => Math.atan2(-Math.cos(a), -Math.sin(a))
/** The frame on a round room's wall at bearing `a`. */
const roundWall = (room, a, inset, y) => frame(Math.cos(a) * (room.dome.Rr - inset), y, Math.sin(a) * (room.dome.Rr - inset), inwardYaw(a))

const stoneBox = (c, x, y0, z, hx, h, hz, tint, yaw = 0) => blk(c, c.M.stone, x, y0, z, hx, h, hz, tint, yaw)
// Matte clay: a shiny lathe is smoothed to three times the triangles.
const glaze = (h) => rgb(0.05 + h * 0.04, 0.36, 0.3)
const jarAt = (c, x, y, z, r, h, tint = glaze(c.rng())) => lathe(c, c.M.linen, x, y, z, [[0, 0], [r * 0.6, 0], [r, h * 0.3], [r * 0.95, h * 0.7], [r * 0.5, h * 0.92], [r * 0.55, h], [r * 0.48, h], [0, h * 0.9]], tint, { segs: 10, flat: true })
const eggAt = (c, x, y, z, s = 1) => blob(c, c.M.linen, x, y, z, 0.07 * s, 0.095 * s, 0.07 * s, EGG(c.rng()), { rough: 0.02 })
const basketAt = (c, x, y, z, r, h) => lathe(c, c.M.grain, x, y, z, [[0, 0], [r * 0.8, 0], [r, h * 0.5], [r * 1.05, h], [r * 0.95, h], [r * 0.85, h * 0.5], [r * 0.7, 0.02]], WICKER, { segs: 14, rough: 0.03, uvM: 0.2 })
const fish = (c, x, y, z, yaw, s = 1) => {
  const F = frame(x, y, z, yaw)
  c.K.blob(c.M.linen, F, [0, 0, 0], 0.035 * s, 0.1 * s, 0.025 * s, rgb(0.55, 0.12, 0.5), { segs: 6, rows: 4, flat: true })
  c.K.leaf(c.M.linen, put(F, 0, -0.08 * s, 0), [0, -1, 0], 0.07 * s, 0.035 * s, [1, 0, 0], rgb(0.55, 0.12, 0.4))
}
const skull = (c, x, y, z, yaw, s = 1) => {
  const F = frame(x, y, z, yaw)
  c.K.blob(c.M.linen, F, [0, 0.1 * s, 0], 0.11 * s, 0.1 * s, 0.14 * s, BONE, { segs: 7, rows: 4, rough: 0.03 })
  c.K.blob(c.M.linen, F, [0, 0.05 * s, 0.14 * s], 0.06 * s, 0.05 * s, 0.09 * s, BONE, { segs: 5, rows: 3 })
  for (const sd of [-1, 1]) c.K.rod(c.M.linen, put(F, sd * 0.09 * s, 0.16 * s, -0.02 * s), put(F, sd * 0.22 * s, 0.32 * s, -0.04 * s), 0.025 * s, 0.006, BONE, { segs: 4 })
}
const flower = (c, x, y, z, h) => {
  rod(c, c.M.linen, [x, y, z], [x + c.K.j(0.03), y + h, z + c.K.j(0.03)], 0.006, rgb(0.28, 0.3, 0.3), { segs: 3 })
  blob(c, c.M.linen, x, y + h, z, 0.035, 0.02, 0.035, FLOWERS[Math.floor(c.rng() * FLOWERS.length)], { segs: 6, rows: 3 })
}
const sag = (a, b, drop, n = 6) => Array.from({ length: n + 1 }, (_, k) => { const t = k / n; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - drop * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t] })
const knots = (c, x, y0, y1, z, n, tint) => {
  rod(c, c.M.linen, [x, y0, z], [x, y1, z], 0.007, tint, { segs: 3 })
  for (let k = 0; k < n; k++) blob(c, c.M.linen, x, y0 + (y1 - y0) * (0.15 + 0.7 * c.rng()), z, 0.014, 0.014, 0.014, tint, { segs: 5, rows: 3 })
}

// --- the things ------------------------------------------------------------------------

const ITEMS = {
  // Windsworn
  perch(it, c) {
    const R = c.room.dome.Rr, w = rgb(0.1, 0.18, 0.55)
    c.K.limb(c.M.grain, [0, 0, 0], [0.1, it.top, 0.05], 0.14, 0.09, w, { bow: 0.015, segs: 8 })
    for (const b of it.bars) {
      const dx = Math.cos(b.a) * b.len, dz = Math.sin(b.a) * b.len
      rod(c, c.M.grain, [-dx, b.y, -dz], [dx, b.y, dz], 0.045, wood(c, -0.04))
      for (const s of [-1, 1]) blk(c, c.M.linen, s * dx, b.y - 0.9, s * dz, 0.015, 0.8, 0.22, (Math.round(b.y) + s) % 2 ? RUST : CREAM, b.a + Math.PI / 2)
    }
    void R
  },
  nest(it, c) {
    const r = it.r
    lathe(c, c.M.grain, 0, 0, 0, [[r * 0.82, 0], [r, 0.1], [r * 1.06, 0.26], [r * 0.98, 0.3], [r * 0.85, 0.18], [r * 0.7, 0.07]], WICKER, { segs: 20, rough: 0.05, uvM: 0.25 })
    for (let k = 0; k < 9; k++) { const a = c.rng() * TAU; blob(c, c.M.linen, Math.cos(a) * r * 0.92, 0.2, Math.sin(a) * r * 0.92, 0.12, 0.04, 0.07, k % 2 ? RUST : CREAM, { segs: 6, rows: 3 }) }
  },
  'hang-perch'(it, c) {
    const x = it.x, z = it.z, y = it.y, dx = -Math.sin(it.a) * 0.55, dz = Math.cos(it.a) * 0.55, w = wood(c)
    rod(c, c.M.grain, [x - dx, y, z - dz], [x + dx, y, z + dz], 0.035, w)
    for (const s of [-1, 1]) rod(c, c.M.grain, [x + s * dx, y, z + s * dz], [x + s * dx * 0.9, c.room.ceilingAt(x, z) - 0.05, z + s * dz * 0.9], 0.012, CORD, { segs: 3 })
  },
  'wall-nest'(it, c) {
    const F = frame(it.x, 0, it.z, it.yaw)
    c.K.lathe(c.M.grain, F, [[0, 0], [0.34, 0], [0.46, 0.14], [0.5, 0.3], [0.44, 0.32], [0.32, 0.16], [0, 0.1]], WICKER, { segs: 14, rough: 0.05, uvM: 0.2 })
    c.K.blob(c.M.linen, F, [0, 0.14, 0], 0.3, 0.08, 0.3, FUR, { segs: 8, rows: 4, rough: 0.05 })
  },
  brazier(it, c) {
    const F = frame(it.x, 0, it.z)
    c.K.lathe(c.M.stone, F, [[0, 0.58], [0.36, 0.6], [0.4, 0.72], [0.34, 0.78], [0.3, 0.7], [0, 0.66]], IRON, { segs: 14 })
    for (let k = 0; k < 3; k++) { const q = (k / 3) * TAU + 0.4; c.K.limb(c.M.stone, put(F, Math.cos(q) * 0.38, 0.72, Math.sin(q) * 0.38), put(F, Math.cos(q) * 0.2, 0, Math.sin(q) * 0.2), 0.022, 0.016, IRON, { bow: 0.01 }) }
    lathe(c, c.M.stone, it.x, 0, it.z, [[0.3, 0], [0.34, 0.01], [0.3, 0.02]], rgb(0.05, 0.1, 0.1), { segs: 10, flat: true })
  },
  'low-table'(it, c) {
    const w = wood(c), F = frame(it.x, 0, it.z, it.yaw)
    slab(c.M.grain, c.K.crook(F, 0.005), [-it.hx, it.h - 0.06, -it.hz], [it.hx, it.h, it.hz], w, woodUV)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) c.K.limb(c.M.grain, put(F, sx * (it.hx - 0.1), 0, sz * (it.hz - 0.1)), put(F, sx * (it.hx - 0.08), it.h - 0.05, sz * (it.hz - 0.08)), 0.035, 0.03, w, { bow: 0.006 })
    for (const [dx, dz] of [[-0.35, 0.05], [0.1, -0.1], [0.45, 0.12]]) jarAt(c, ...put(F, dx, it.h, dz), 0.06 + c.rng() * 0.03, 0.1 + c.rng() * 0.06)
  },
  cushion(it, c) {
    blob(c, c.M.linen, it.x, 0.07, it.z, 0.32, 0.08, 0.32, c.rng() < 0.5 ? RUST : rgb(0.09, 0.4, 0.45), { segs: 10, rows: 5, rough: 0.04, flat: false })
  },
  'hood-rack'(it, c) {
    const F = roundWall(c.room, it.a, 0.05, it.y), w = wood(c, -0.03)
    slab(c.M.grain, F, [-0.5, -0.1, -0.03], [0.5, 0.1, 0.03], w, woodUV)
    for (const k of [-1, 0, 1]) {
      c.K.limb(c.M.grain, put(F, k * 0.35, 0, 0.03), put(F, k * 0.35, 0, 0.16), 0.02, 0.02, w, { bow: 0 })
      c.K.blob(c.M.linen, F, [k * 0.35, -0.28, 0.1], 0.14, 0.3, 0.1, k === 0 ? RUST : CREAM, { segs: 8, rows: 5, rough: 0.04, flat: false })
    }
  },
  'spear-rack'(it, c) {
    const F = roundWall(c.room, it.a, 0.18, 0.4), w = wood(c, -0.05)
    for (const y of [0, 1.1]) slab(c.M.grain, F, [-0.5, y, -0.03], [0.5, y + 0.06, 0.03], w, woodUV)
    for (const k of [-0.3, 0, 0.3]) {
      const p0 = put(F, k, -0.35, 0.1), p1 = put(F, k * 0.9, 1.7 + c.rng() * 0.2, 0.03)
      rod(c, c.M.grain, p0, p1, 0.018, w)
      c.K.limb(c.M.stone, p1, add(p1, norm(sub(p1, p0)), 0.22), 0.03, 0.002, IRON, { segs: 4, bow: 0 })
    }
  },
  shelf(it, c) {
    const R = c.room.dome.Rr, w = wood(c), n = Math.ceil(((it.a1 - it.a0) * R) / 0.45)
    for (let k = 0; k < n; k++) {
      const a = it.a0 + ((it.a1 - it.a0) * (k + 0.5)) / n, F = roundWall(c.room, a, 0.15, it.y)
      slab(c.M.grain, F, [-0.25, -0.025, -0.14], [0.25, 0.025, 0.12], w, woodUV)
      if (k % 3 === 0) jarAt(c, ...put(F, 0, 0.025, 0), 0.07, 0.16 + c.rng() * 0.1)
      else if (k % 3 === 1) for (let q = 0; q < 3; q++) slab(c.M.linen, c.K.crook(at(F, put(F, -0.1 + q * 0.09, 0.025, 0)), 0.01), [-0.03, 0, -0.08], [0.03, 0.2, 0.08], rgb(0.02 + q * 0.1, 0.4, 0.2), woodUV)
    }
  },
  'peg-feathers'(it, c) {
    const F = roundWall(c.room, it.a, 0.04, it.y)
    c.K.limb(c.M.grain, put(F, 0, 0, 0), put(F, 0, 0, 0.13), 0.02, 0.016, wood(c), { bow: 0 })
    for (let k = 0; k < 5; k++) c.K.leaf(c.M.linen, put(F, c.K.j(0.04), -0.02, 0.14), norm(turnDown(F, c.K.j(0.25), 0.15 * k)), 0.38 + c.rng() * 0.1, 0.035, put({ ...F, x: 0, y: 0, z: 0 }, 1, 0, 0), (k + (it.rust ? 1 : 0)) % 2 ? RUST : CREAM)
  },
  chimes(it, c) {
    const ce = c.room.ceilingAt(it.x, it.z), F = frame(it.x, it.y, it.z)
    rod(c, c.M.grain, [it.x, it.y, it.z], [it.x, ce, it.z], 0.006, CORD, { segs: 3 })
    c.K.lathe(c.M.grain, F, [[0, 0], [0.12, 0], [0.12, 0.03], [0, 0.03]], wood(c), { segs: 10, flat: true })
    for (let k = 0; k < 5; k++) { const q = (k / 5) * TAU; rod(c, c.M.stone, [it.x + Math.cos(q) * 0.09, it.y, it.z + Math.sin(q) * 0.09], [it.x + Math.cos(q) * 0.09, it.y - 0.2 - k * 0.04, it.z + Math.sin(q) * 0.09], 0.012, PEWTER, { segs: 5 }) }
  },
  'drying-string'(it, c) {
    const a = [it.x - 0.8, it.y, it.z], b = [it.x + 0.8, it.y, it.z]
    c.K.tube(c.M.linen, sag(a, b, 0.1), [0.008, 0.008, 0.008, 0.008, 0.008, 0.008, 0.008], CORD, { segs: 4, caps: false })
    for (let k = 1; k < 6; k++) { const p = sag(a, b, 0.1)[k]; blob(c, c.M.linen, p[0], p[1] - 0.12, p[2], 0.03, 0.1, 0.03, k % 2 ? rgb(0.25, 0.4, 0.3) : rgb(0.03, 0.55, 0.38), { segs: 5, rows: 4 }) }
  },
  'rope-coil'(it, c) {
    lathe(c, c.M.linen, it.x, 0, it.z, [[it.r * 0.5, 0], [it.r * 1.1, 0], [it.r * 1.1, 0.12], [it.r * 0.5, 0.12], [it.r * 0.5, 0]], CORD, { segs: 12, uvM: 0.1 })
  },
  // Mirefolk
  'fire-pit'(it, c) {
    const stone = FLINT
    for (let k = 0; k < 10; k++) { const q = (k / 10) * TAU; blob(c, c.M.stone, it.x + Math.cos(q) * (it.hx + 0.08), 0.1, it.z + Math.sin(q) * (it.hz + 0.08), 0.17, 0.12, 0.15, stone, { segs: 6, rows: 4, rough: 0.12, flat: false }) }
    c.K.disc(c.M.stone, [it.x, 0.02, it.z], [0, 1, 0], Math.max(it.hx, it.hz), rgb(0.06, 0.1, 0.2), { segs: 14, uvM: 0.5 })
    for (let k = 0; k < 3; k++) rod(c, c.M.grain, [it.x - 0.3 + k * 0.3, 0.06, it.z - 0.15], [it.x - 0.15 + k * 0.3, 0.14, it.z + 0.2], 0.04, rgb(0.06, 0.1, 0.12))
  },
  'basking-slab'(it, c) {
    stoneBox(c, it.x, 0, it.z, it.hx, 0.2, it.hz, FLINT)
    blob(c, c.M.linen, it.x, 0.21, it.z, it.hx * 0.8, 0.025, it.hz * 0.8, TEAL, { segs: 8, rows: 3, flat: false })
  },
  hatch(it, c) {
    const w = wood(c, -0.06)
    c.K.disc(c.M.stone, [it.x, 0.015, it.z], [0, 1, 0], Math.min(it.hx, it.hz) * 0.95, rgb(0.5, 0.35, 0.03), { segs: 12, uvM: 0.5 })
    for (const [dx, dz, hx, hz] of [[0, it.hz, it.hx + 0.1, 0.06], [0, -it.hz, it.hx + 0.1, 0.06], [it.hx, 0, 0.06, it.hz], [-it.hx, 0, 0.06, it.hz]]) blk(c, c.M.grain, it.x + dx, 0, it.z + dz, hx, 0.08, hz, w)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) post(c, it.x + sx * it.hx, 0, 0.95, it.z + sz * it.hz, 0.035, w)
    for (const sz of [-1, 1]) rod(c, c.M.linen, [it.x - it.hx, 0.9, it.z + sz * it.hz], [it.x + it.hx, 0.9, it.z + sz * it.hz], 0.01, CORD, { segs: 3 })
  },
  'egg-pit'(it, c) {
    const r = it.r
    lathe(c, c.M.stone, it.x, 0, it.z, [[r * 0.7, 0.02], [r * 0.7, 0.12], [r, 0.2], [r * 1.08, 0.3], [r * 0.98, 0.32], [r * 0.7, 0.18]], FLINT, { segs: 16, rough: 0.05, uvM: 0.4 })
    c.K.disc(c.M.linen, [it.x, 0.14, it.z], [0, 1, 0], r * 0.72, rgb(0.12, 0.35, 0.4), { segs: 12, uvM: 0.3 })
    for (let k = 0; k < it.eggs; k++) { const q = (k / it.eggs) * TAU; eggAt(c, it.x + Math.cos(q) * r * 0.4, 0.2, it.z + Math.sin(q) * r * 0.4, 1.1) }
  },
  basket(it, c) {
    basketAt(c, it.x, 0, it.z, 0.28, 0.32)
    for (let k = 0; k < it.eggs; k++) eggAt(c, it.x + c.K.j(0.1), 0.3, it.z + c.K.j(0.1))
  },
  rack(it, c) {
    const w = wood(c, -0.03)
    const ends = [[it.x, it.z - it.hz + 0.05], [it.x, it.z + it.hz - 0.05]]
    for (const [x, z] of ends) for (const sx of [-1, 1]) post(c, x + sx * it.hx * 0.7, 0, 1.75, z, 0.04, w)
    for (const y of [1.2, 1.7]) rod(c, c.M.grain, [it.x, y, ends[0][1]], [it.x, y, ends[1][1]], 0.025, w)
    for (let k = 0; k < it.fish; k++) fish(c, it.x + (k % 2 ? 0.1 : -0.1), 1.65 - (k % 2) * 0.5, it.z - it.hz + 0.25 + ((it.hz * 2 - 0.5) * k) / Math.max(1, it.fish - 1), k)
  },
  pen(it, c) {
    const w = wood(c, -0.04)
    for (const [dx, dz, ax] of [[0, -it.hz, 'x'], [0, it.hz, 'x'], [-it.hx, 0, 'z'], [it.hx, 0, 'z']]) {
      const len = ax === 'x' ? it.hx : it.hz
      for (const y of [0.35, 0.7]) rod(c, c.M.grain, ax === 'x' ? [it.x + dx - len, y, it.z + dz] : [it.x + dx, y, it.z + dz - len], ax === 'x' ? [it.x + dx + len, y, it.z + dz] : [it.x + dx, y, it.z + dz + len], 0.022, w)
      for (const s of [-1, 0, 1]) post(c, it.x + dx + (ax === 'x' ? s * len : 0), 0, 0.9, it.z + dz + (ax === 'z' ? s * len : 0), 0.03, w)
    }
    c.K.disc(c.M.linen, [it.x, 0.015, it.z], [0, 1, 0], Math.max(it.hx, it.hz) * 0.9, rgb(0.12, 0.35, 0.4), { segs: 12, uvM: 0.4 })
  },
  fowl(it, c) {
    const F = frame(it.x, 0.22, it.z, it.yaw), col = rgb(0.1, 0.35, 0.5)
    c.K.blob(c.M.linen, F, [0, 0, 0], 0.13, 0.12, 0.17, col, { segs: 8, rows: 5 })
    c.K.blob(c.M.linen, F, [0, 0.14, 0.14], 0.05, 0.06, 0.05, col, { segs: 6, rows: 4 })
    c.K.limb(c.M.linen, put(F, 0, -0.08, 0), put(F, 0, -0.22, 0), 0.012, 0.01, rgb(0.1, 0.5, 0.5), { bow: 0, segs: 4 })
  },
  jar(it, c) { jarAt(c, it.x, 0, it.z, it.r, it.h) },
  peat(it, c) {
    for (let k = 0; k < 4; k++) blk(c, c.M.grain, it.x + c.K.j(0.05), 0.12 * (k % 3), it.z - it.hz + 0.15 + k * 0.28, it.hx * 0.9, 0.11, 0.12, rgb(0.07, 0.3, 0.1))
  },
  mat(it, c) {
    c.M.linen.grid(1, 1, (i, j) => ({ p: put(frame(it.x, 0.012, it.z, it.yaw), (i ? 1 : -1) * it.hx, 0, (j ? 1 : -1) * it.hz), n: [0, 1, 0], uv: [i * it.hx * 2 * 3, j * it.hz * 2 * 3] }), c.rng() < 0.5 ? TEAL : REED, 1)
  },
  net(it, c) {
    const x = c.room.span.hx * it.side - it.side * 0.1, n = 6, top = c.room.ceilingAt(x, 0) - 0.5
    for (let k = 0; k <= n; k++) { const z = it.z0 + ((it.z1 - it.z0) * k) / n; rod(c, c.M.linen, [x, top, z], [x, top - 1.6, z], 0.006, CORD, { segs: 3 }) }
    for (let k = 0; k < 6; k++) rod(c, c.M.linen, [x, top - k * 0.3, it.z0], [x, top - k * 0.3, it.z1], 0.006, CORD, { segs: 3 })
    for (let k = 0; k < 5; k++) blob(c, c.M.grain, x, top + 0.04, it.z0 + ((it.z1 - it.z0) * (k + 0.5)) / 5, 0.04, 0.04, 0.04, rgb(0.06, 0.3, 0.2), { segs: 5, rows: 3 })
  },
  gaffs(it, c) {
    const w = wood(c, -0.04)
    for (let k = 0; k < 3; k++) {
      const p1 = [it.x - 0.08, 2.1 + k * 0.1, it.z + k * 0.25 - 0.25]
      rod(c, c.M.grain, [it.x - 0.45, 0, p1[2] + 0.08], p1, 0.022, w)
      c.K.limb(c.M.stone, p1, [p1[0] - 0.2, p1[1] + 0.05, p1[2]], 0.015, 0.004, IRON, { segs: 4, bow: 0.04 })
    }
  },
  cordboard(it, c) {
    const F = frame(it.x, 1.0, it.z, -Math.PI / 2)
    slab(c.M.grain, F, [-0.5, 0, 0], [0.5, 0.08, 0.05], wood(c, -0.04), woodUV)
    for (let k = 0; k < it.rows; k++) knots(c, ...[put(F, -0.44 + (0.88 * k) / Math.max(1, it.rows - 1), 0, 0.1)].map((p) => p[0]), 1.0, 0.0 + 0.98 + 0, 0, 0, CORD)
  },
  lantern(it, c) {
    const ce = c.room.ceilingAt(it.x, it.z)
    rod(c, c.M.grain, [it.x, it.y + 0.2, it.z], [it.x, ce, it.z], 0.008, CORD, { segs: 3 })
    lathe(c, c.M.stone, it.x, it.y, it.z, [[0.04, 0], [0.09, 0.03], [0.1, 0.16], [0.05, 0.2], [0.02, 0.22], [0.02, 0.2]], IRON, { segs: 8 })
  },
  // Bonewardens
  'long-fire'(it, c) {
    for (let k = 0; k < 12; k++) { const q = (k / 12) * TAU, ex = Math.cos(q) * (it.hx + 0.15), ez = Math.sin(q) * (it.hz + 0.15); blob(c, c.M.stone, it.x + ex, 0.17, it.z + ez, 0.24, 0.2, 0.22, FLINT, { segs: 6, rows: 4, rough: 0.12, flat: false }) }
    c.K.disc(c.M.stone, [it.x, 0.03, it.z], [0, 1, 0], it.hz, rgb(0.06, 0.1, 0.18), { segs: 12, uvM: 0.5 })
    for (let k = 0; k < 4; k++) rod(c, c.M.grain, [it.x - 0.4, 0.1, it.z - 1.4 + k * 0.9], [it.x + 0.4, 0.2, it.z - 1.2 + k * 0.9], 0.07, rgb(0.06, 0.1, 0.12))
  },
  shrine(it, c) {
    stoneBox(c, it.x, 0, it.z, it.hx, 0.5, it.hz, FLINT)
    stoneBox(c, it.x, 0.5, it.z, it.hx - 0.15, 0.45, it.hz - 0.15, FLINT)
    for (let k = 0; k < 6; k++) skull(c, it.x - it.hx + 0.35 + k * ((it.hx * 2 - 0.7) / 5), 0.95, it.z + 0.05, c.K.j(0.2) + 0.1, 1.15)
    for (let k = 0; k < 6; k++) flower(c, it.x - it.hx + 0.35 + k * ((it.hx * 2 - 0.7) / 5) + 0.12, 0.95, it.z + 0.3, 0.12 + c.rng() * 0.1)
    for (let k = 0; k < 5; k++) strip(c.M.glyph, [it.x - it.hx + 0.2 + k * 0.5, 0.6, it.z + it.hz - 0.14], [it.x - it.hx + 0.2 + k * 0.5, 0.85, it.z + it.hz - 0.14], 0.03, [0, 0, 1], glow(c.room))
  },
  'rune-pillar'(it, c) {
    lathe(c, c.M.stone, it.x, 0, it.z, [[0, 0], [0.34, 0], [0.3, 0.2], [0.26, it.h * 0.9], [0.3, it.h], [0, it.h]], FLINT, { segs: 12, rough: 0.03, uvM: 0.5 })
    for (let k = 0; k < 7; k++) ring(c.M.glyph, [it.x, 0.5 + k * 0.4, it.z], [0, 1, 0], 0.285 - 0.01 * k + 0.012, 0.02, glow(c.room), { a0: k, a1: k + 2.4, segs: 14 })
  },
  den(it, c) {
    const F = frame(it.x, 0, it.z, it.yaw)
    c.K.blob(c.M.linen, F, [0, 0.12, 0], it.rx, 0.16, it.rz, FUR, { segs: 12, rows: 6, rough: 0.05, flat: false })
    c.K.blob(c.M.linen, F, [-it.rx * 0.5, 0.26, 0], it.rx * 0.4, 0.1, it.rz * 0.5, FUR, { segs: 8, rows: 4, rough: 0.05, flat: false })
    for (let k = 0; k < 3; k++) { const q = c.rng() * TAU; skull(c, it.x + Math.cos(q) * it.rx * 0.9, 0, it.z + Math.sin(q) * it.rz * 0.9, q, 0.6) }
  },
  trough(it, c) {
    stoneBox(c, it.x, 0, it.z, it.hx, 0.5, it.hz, FLINT)
    c.M.stone.quad(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => c.M.stone.v([it.x + i * (it.hx - 0.08), 0.5, it.z + j * (it.hz - 0.08)], [0, 1, 0], [i, j], SOIL)))
    for (let k = 0; k < 14; k++) flower(c, it.x + c.K.j(it.hx - 0.15), 0.5, it.z + c.K.j(it.hz - 0.15), 0.2 + c.rng() * 0.25)
  },
  table(it, c) {
    const w = wood(c), F = frame(it.x, 0, it.z)
    slab(c.M.grain, F, [-it.hx, it.h - 0.1, -it.hz], [it.hx, it.h, it.hz], w, woodUV)
    for (const s of [-1, 1]) slab(c.M.grain, F, [s * (it.hx - 0.15) - 0.07, 0, -it.hz + 0.1], [s * (it.hx - 0.15) + 0.07, it.h - 0.1, it.hz - 0.1], wood(c, -0.04), woodUV)
    if (c.room.kind === 'hold') { for (let k = 0; k < 3; k++) skull(c, it.x - 0.7 + k * 0.7, it.h, it.z + c.K.j(0.2), c.K.j(1), 0.6); jarAt(c, it.x + 0.9, it.h, it.z, 0.08, 0.2) }
    else { bookAt(c.M, c.K.crook(frame(it.x - 0.2, it.h, it.z, 0.4), 0.02), 0.05, 0.22, 0.16, rgb(0.07, 0.4, 0.2)); jarAt(c, it.x + 0.3, it.h, it.z + 0.1, 0.06, 0.12) }
  },
  stool(it, c) {
    const w = wood(c)
    if (c.room.kind === 'hold') lathe(c, c.M.stone, it.x, 0, it.z, [[0, 0], [it.r, 0], [it.r * 0.8, it.h * 0.5], [it.r, it.h], [0, it.h]], FLINT, { segs: 10, rough: 0.05, uvM: 0.4 })
    else lathe(c, c.M.grain, it.x, 0, it.z, [[0, it.h - 0.04], [it.r, it.h - 0.04], [it.r, it.h], [0, it.h]], w, { segs: 12 })
    if (c.room.kind !== 'hold') for (let k = 0; k < 3; k++) { const q = (k / 3) * TAU; c.K.limb(c.M.grain, [it.x + Math.cos(q) * it.r * 0.8, 0, it.z + Math.sin(q) * it.r * 0.8], [it.x + Math.cos(q) * it.r * 0.5, it.h - 0.03, it.z + Math.sin(q) * it.r * 0.5], 0.02, 0.016, w, { bow: 0.006 }) }
  },
  valance(it, c) {
    const s = Math.sign(-it.x), n = Math.round((it.z1 - it.z0) / 0.3)
    c.M.linen.grid(n, 3, (i, j) => {
      const z = it.z0 + ((it.z1 - it.z0) * i) / n, drop = (i % 2 ? 0.55 : 0.75) * (j / 3)
      return { p: [it.x + s * (0.05 + 0.04 * Math.sin(i + j)), it.y - drop, z], n: [s, 0, 0], uv: [z / 0.5, drop / 0.5] }
    }, FUR, 1)
  },
  garland(it, c) {
    const a = [it.x, 5.0, it.z0], b = [it.x, 5.0, it.z1], pts = sag(a, b, 0.35, 8)
    c.K.tube(c.M.linen, pts, pts.map(() => 0.012), rgb(0.28, 0.3, 0.3), { segs: 4, caps: false })
    pts.forEach((p, k) => { if (k) blob(c, c.M.linen, p[0], p[1] - 0.04, p[2], 0.05, 0.04, 0.05, FLOWERS[k % FLOWERS.length], { segs: 6, rows: 3 }) })
  },
  'stave-rack'(it, c) {
    const w = wood(c, -0.05)
    for (const y of [0.6, 1.6]) slab(c.M.grain, frame(it.x + 0.08, 0, it.z), [-0.05, y, -0.5], [0.05, y + 0.07, 0.5], w, woodUV)
    for (let k = 0; k < 3; k++) rod(c, c.M.grain, [it.x + 0.35, 0, it.z - 0.3 + k * 0.3], [it.x + 0.1, 3.0 + c.rng() * 0.2, it.z - 0.3 + k * 0.3], 0.04, w)
  },
  'bone-niche'(it, c) {
    const F = frame(it.x, 0.9, it.z, it.nx > 0 ? Math.PI / 2 : -Math.PI / 2)
    slab(c.M.stone, F, [-0.7, 0, -0.04], [0.7, 1.4, 0.02], rgb(0.58, 0.08, 0.12), woodUV)
    for (let k = 0; k < 5 + it.rows * 2; k++) skull(c, ...put(F, -0.55 + (k % 5) * 0.28, 0.5 * Math.floor(k / 5) + 0.02, 0.12), (it.nx > 0 ? Math.PI / 2 : -Math.PI / 2), 0.55)
  },
  ribs(it, c) {
    for (const z of it.zs) {
      const pts = Array.from({ length: 10 }, (_, k) => { const x = -4.5 + k; return [x, 4.6 + 1.7 * Math.max(0, 1 - (x / 4.5) ** 2) - 0.1, z] })
      c.K.tube(c.M.stone, pts, pts.map(() => 0.15), BONE, { segs: 6, caps: false })
    }
  },
  // Rememberers
  'glyph-disc'(it, c) {
    for (const r of [0.2, 0.45, 0.7, 0.95, it.r]) ring(c.M.glyph, [it.x, 0.012, it.z], [0, 1, 0], r, 0.025, glow(c.room), { a0: r * 3, a1: r * 3 + TAU * 0.86, segs: 36 })
    for (let k = 0; k < 6; k++) { const q = (k / 6) * TAU + 0.3; strip(c.M.glyph, [it.x + Math.cos(q) * 0.25, 0.012, it.z + Math.sin(q) * 0.25], [it.x + Math.cos(q) * (it.r - 0.05), 0.012, it.z + Math.sin(q) * (it.r - 0.05)], 0.02, [0, 1, 0], glow(c.room, 0.6)) }
  },
  'seed-well'(it, c) {
    lathe(c, c.M.stone, it.x, 0, it.z, [[it.r, 0], [it.r, 0.8], [it.r - 0.22, 0.8], [it.r - 0.22, 0.3], [0, 0.3]], FLINT, { segs: 16, rough: 0.03, uvM: 0.5 })
    c.K.disc(c.M.glyph, [it.x, 0.5, it.z], [0, 1, 0], it.r - 0.24, glow(c.room), { segs: 16, uvM: 0.5 })
  },
  ledge(it, c) {
    stoneBox(c, it.x, 0, it.z, it.hx, 0.45, it.hz, rgb(0.72, 0.2, 0.09))
    for (let k = 0; k < 4; k++) blk(c, c.M.stone, it.x, 0.45 + 0.04 * k, it.z - 1.1 + k * 0.7, 0.22, 0.04, 0.2, rgb(0.72, 0.25, 0.05), c.K.j(0.3))
  },
  tablets(it, c) {
    for (let k = 0; k < it.n; k++) {
      const x = it.x + c.K.j(0.03), y = k * 0.045
      blk(c, c.M.stone, x, y, it.z, 0.3, 0.04, 0.22, rgb(0.72, 0.22, 0.05), c.K.j(0.15))
      if (k === it.n - 1) ring(c.M.glyph, [x, y + 0.042, it.z], [0, 1, 0], 0.1, 0.012, glow(c.room, 0.8), { segs: 14 })
    }
  },
  hammock(it, c) {
    const half = it.len / 2, w = 0.45, ends = [[it.x - half, 1.1], [it.x + half, 1.1]]
    c.M.linen.grid(8, 2, (i, j) => {
      const t = i / 8, x = it.x - half + it.len * t, y = 1.1 - 0.5 * 4 * t * (1 - t) - 0.04 * (1 - Math.abs(j - 1)), z = it.z + (j - 1) * w
      return { p: [x, y, z], uv: [t * 3, j] }
    }, rgb(0.72, 0.18, 0.1), -1)
    for (const [x, y] of ends) for (const dz of [-w, w]) rod(c, c.M.linen, [x, y, it.z + dz], [x + Math.sign(x - it.x) * 0.15, y + 0.1, it.z + dz * 1.2], 0.008, CORD, { segs: 3 })
  },
  cords(it, c) {
    const F = it.yaw ? frame(it.x, 0, it.z, it.yaw) : frame(it.x, 0, it.z + 0.1, 0)
    rod(c, c.M.grain, put(F, -0.55, 1.9, 0.05), put(F, 0.55, 1.9, 0.05), 0.02, wood(c))
    for (let k = 0; k < it.n; k++) { const p = put(F, -0.45 + (0.9 * k) / Math.max(1, it.n - 1), 1.9, 0.07); knots(c, p[0], 1.9 - 0.5 - c.rng() * 0.5, 1.88, p[2], 3, k % 2 ? rgb(0.72, 0.15, 0.06) : rgb(0.72, 0.2, 0.12)) }
  },
  rings(it, c) {
    for (const r of [0.15, 0.3, 0.45, 0.6]) ring(c.M.glyph, [it.x, 1.5, it.z], [-1, 0, 0], r, 0.022, glow(c.room, 0.9), { a0: r * 4, a1: r * 4 + TAU * 0.9, segs: 24 })
  },
  'glyph-wall'(it, c) {
    const { hx, hz } = c.room.span, rng = mulberry32(Math.floor(it.seed * 1e9))
    const walls = [['n', hx - 0.5], ['w', hz - 0.5], ['e', hz - 0.5]]
    for (let k = 0; k < it.n; k++) {
      const [side, span] = walls[k % 3], at = (rng() * 2 - 1) * span * 0.85, y = 1.0 + rng() * 1.0, F = onWall(c.room, side, at, y, 0.01)
      const n = put({ ...F, x: 0, y: 0, z: 0 }, 0, 0, 1), cnt = 4 + Math.floor(rng() * 4)
      for (let g = 0; g < cnt; g++) {
        const p = put(F, (g - cnt / 2) * 0.2, 0, 0), r = 0.04 + rng() * 0.03
        ring(c.M.glyph, p, n, r, 0.012, glow(c.room, 0.9), { a0: rng() * 3, a1: 3 + rng() * 3, segs: 10 })
        strip(c.M.glyph, put(F, (g - cnt / 2) * 0.2, -r - 0.02, 0), put(F, (g - cnt / 2) * 0.2, -r - 0.08 - rng() * 0.05, 0), 0.01, n, glow(c.room, 0.9))
      }
    }
  },
  // Hermit
  hearth(it, c) {
    const F = frame(it.x, 0, it.z, 0), st = rgb(0.09, 0.15, 0.4)
    for (const s of [-1, 1]) slab(c.M.stone, F, [s * it.hx - 0.2, 0, -it.hz], [s * it.hx + 0.2, 1.6, it.hz], st, woodUV)
    slab(c.M.stone, F, [-it.hx - 0.2, 1.4, -it.hz], [it.hx + 0.2, 1.7, it.hz + 0.1], st, woodUV)
    slab(c.M.stone, F, [-it.hx, 0, -it.hz], [it.hx, 0.1, it.hz + 0.25], rgb(0.09, 0.15, 0.28), woodUV)
    for (let k = 0; k < 3; k++) rod(c, c.M.grain, [it.x - 0.5, 0.18, it.z - 0.1 + k * 0.12], [it.x + 0.5, 0.24, it.z - 0.08 + k * 0.12], 0.06, rgb(0.06, 0.1, 0.12))
    rod(c, c.M.stone, [it.x - 0.8, 1.25, it.z], [it.x + 0.8, 1.25, it.z], 0.02, IRON)
    lathe(c, c.M.stone, it.x + 0.15, 0.62, it.z, [[0, 0], [0.14, 0.02], [0.17, 0.12], [0.15, 0.2], [0, 0.18]], IRON, { segs: 12 })
  },
  bunk(it, c) {
    const w = wood(c, -0.03), F = frame(it.x, 0, it.z)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) post(c, it.x + sx * it.hx, 0, 0.5, it.z + sz * it.hz, 0.04, w)
    for (const sx of [-1, 1]) slab(c.M.grain, F, [sx * it.hx - 0.03, 0.3, -it.hz], [sx * it.hx + 0.03, 0.42, it.hz], w, woodUV)
    slab(c.M.grain, F, [-it.hx, 0.34, -it.hz], [it.hx, 0.4, it.hz], w, woodUV)
    c.K.blob(c.M.linen, F, [0, 0.44, 0.05], it.hx - 0.05, 0.07, it.hz - 0.06, rgb(0.1, 0.3, 0.5), { segs: 10, rows: 5, rough: 0.04, flat: false })
    c.K.blob(c.M.linen, F, [0, 0.52, 0.2], it.hx - 0.1, 0.06, it.hz * 0.7, rgb(0.72, 0.25, 0.2), { segs: 10, rows: 5, rough: 0.05, flat: false })
    c.K.blob(c.M.linen, F, [0, 0.52, -it.hz + 0.25], 0.22, 0.06, 0.14, CREAM, { segs: 8, rows: 4, flat: false })
  },
  'wall-shelf'(it, c) {
    const F = onWall(c.room, it.side > 0 ? 'e' : 'w', it.z, it.y, 0), w = wood(c)
    slab(c.M.grain, F, [-it.w / 2, 0, 0], [it.w / 2, 0.04, 0.24], w, woodUV)
    slab(c.M.grain, F, [-it.w / 2, -0.5, 0], [it.w / 2, -0.46, 0.24], w, woodUV)
    for (let k = 0; k < Math.floor(it.w / 0.09); k++) if (c.rng() < 0.85) bookAt(c.M, c.K.crook(at(F, put(F, -it.w / 2 + 0.07 + k * 0.09, 0.04, 0.12)), 0.01), 0.045, 0.2 + c.rng() * 0.06, 0.15, rgb(c.rng(), 0.4, 0.17))
  },
  herbs(it, c) {
    const { hz } = c.room.span, y = c.room.ceilingAt(0, 0) - 0.12
    rod(c, c.M.grain, [0, y, -hz + 0.4], [0, y, hz - 1.6], 0.035, wood(c, -0.06))
    for (let k = 0; k < it.n; k++) {
      const z = -hz + 0.7 + k * ((hz * 2 - 2.4) / Math.max(1, it.n - 1))
      rod(c, c.M.linen, [0, y, z], [0, y - 0.1, z], 0.006, CORD, { segs: 3 })
      blob(c, c.M.linen, 0, y - 0.22, z, 0.06, 0.14, 0.06, k % 2 ? rgb(0.25, 0.35, 0.32) : rgb(0.18, 0.3, 0.25), { segs: 6, rows: 4, rough: 0.2, flat: false })
    }
  },
  salvage(it, c) {
    stoneBox(c, it.x, 0, it.z, 0.35, 0.25, 0.3, wood(c, -0.05), 0.2)
    blk(c, c.M.grain, it.x + 0.1, 0.25, it.z - 0.05, 0.25, 0.2, 0.22, wood(c, -0.02), -0.3)
    for (let k = 0; k < 4; k++) rod(c, c.M.stone, [it.x - 0.3 + k * 0.1, 0.1, it.z + 0.3], [it.x - 0.2 + k * 0.1, 0.8 + k * 0.05, it.z + 0.5], 0.015, IRON, { segs: 4 })
    lathe(c, c.M.stone, it.x - 0.2, 0.45, it.z, [[0, 0], [0.12, 0], [0.14, 0.1], [0, 0.1]], IRON, { segs: 10 })
  },
  'egg-basket'(it, c) {
    basketAt(c, it.x, 0, it.z, 0.34, 0.2)
    c.K.blob(c.M.linen, frame(it.x, 0, it.z), [0, 0.1, 0], 0.28, 0.05, 0.28, rgb(0.1, 0.25, 0.5), { segs: 8, rows: 4, flat: false })
    blob(c, c.M.linen, it.x, 0.27, it.z, 0.12, 0.17, 0.12, rgb(0.52, 0.22, 0.58), { rough: 0.02, segs: 10, rows: 6 })
  },
  sack(it, c) { sackAt(c.M, c.K, frame(it.x, 0, it.z), 0.3, 0.55, BURLAP(c.rng())) },
}

/** The vector `ang` off straight down in F's xz, as a world direction (for a hanging bunch). */
function turnDown(F, ang, spread) {
  return [F.ax[0] * ang + F.az[0] * spread, -1, F.ax[2] * ang + F.az[2] * spread]
}

// --- light -----------------------------------------------------------------------------

/** The room's light plan: its candles, its panes as light sources and its fill. */
function lightPlan(room) {
  let glass = 0
  const win = room.windows.map((w) => {
    glass += w.w * w.h
    return { p: [w.x - w.nx * 0.12, w.y - w.ny * 0.12, w.z - w.nz * 0.12], ax: [w.nx, w.ny, w.nz], k: SHADE.glass * Math.sqrt(w.w * w.h) }
  })
  return { win, fill: DARK_FILL + (1 - DARK_FILL) * Math.min(1, glass / 1.2) }
}

/** Metres in from the walls at (x, z). */
function edgeAt(room, x, z) {
  if (room.plan.round) return Math.max(0, room.plan.round - Math.hypot(x, z))
  let best = 0
  for (const r of room.plan.rects) if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) best = Math.max(best, Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z))
  return best
}

function bake(room, plan, m) {
  const n = m.count, L = new Float32Array(n * 3), C = new Float32Array(n * 3), W = new Float32Array(n * 3), P = m.pos, N = m.nrm
  for (let i = 0; i < n; i++) {
    const px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2]
    let amb = SHADE.amb * (0.8 + 0.2 * ny)
    amb *= 1 - (1 - SHADE.corner) * (1 - smooth(0, 0.6, py)) * (1 - smooth(0, 0.8, edgeAt(room, px, pz)))
    let cand = 0
    for (const l of room.lights) {
      const dx = l.x - px, dy = l.y - py, dz = l.z - pz, d = Math.hypot(dx, dy, dz) || 1
      if (d > 6 * l.reach) continue
      const got = SHADE.candle * l.i * Math.exp(-d / l.reach) * (0.35 + 0.65 * Math.max(0, (nx * dx + ny * dy + nz * dz) / d))
      cand += got
      C[i * 3] += (got * dx) / d; C[i * 3 + 1] += (got * dy) / d; C[i * 3 + 2] += (got * dz) / d
    }
    let win = 0
    for (const w of plan.win) {
      const dx = px - w.p[0], dy = py - w.p[1], dz = pz - w.p[2], along = dx * w.ax[0] + dy * w.ax[1] + dz * w.ax[2]
      if (along <= -0.1) continue
      const dl = Math.hypot(dx, dy, dz) || 1, facing = Math.max(0, -(nx * dx + ny * dy + nz * dz) / dl)
      const got = w.k * (SHADE.spill * Math.exp(-dl / SHADE.spillM) * (0.5 + 0.5 * facing) + (smooth(0.15, 0.85, along / dl) * Math.max(0.2, facing)) / (1 + (dl / SHADE.beamM) ** 2))
      win += got
      W[i * 3] -= (got * dx) / dl; W[i * 3 + 1] -= (got * dy) / dl; W[i * 3 + 2] -= (got * dz) / dl
    }
    L[i * 3] = amb * (PAL[room.kind].fill ?? DARK_FILL)
    L[i * 3 + 1] = SHADE.cap * (1 - Math.exp(-cand / SHADE.cap))
    L[i * 3 + 2] = win + amb * (plan.fill - DARK_FILL) * LEVELS.amb / LEVELS.win
  }
  m.lit = L; m.cdir = C; m.wdir = W
}

/** The room's merged meshes' buffers, baked: `{ id: Mesher }` with `lit`, `cdir`, `wdir` set. No textures or GL; the gate counts triangles off these. */
export function buildDwellingMeshes(room) {
  const rng = mulberry32(hash32(room.seed, 0xd3e1, room.variant)), K = kit(rng), pal = PAL[room.kind]
  const M = Object.fromEntries(MESHES.map((id) => [id, new Mesher()]))
  const T = { floor: pal.floor, wall: pal.wall, roof: pal.roof ?? pal.wall, rust: pal.rust, cream: pal.cream }
  if (room.plan.round) roundShell(room, M, T)
  else cellShell(room, M, T)
  doorOn(room, M, K, T)
  for (const w of room.windows) paneOn(room, M, K, w)
  const c = { M, K, room, rng }
  for (const it of room.items) {
    const make = ITEMS[it.kind]
    if (!make) throw new Error(`buildDwellingMeshes: no builder for ${it.kind}`)
    make(it, c)
  }
  const plan = lightPlan(room)
  for (const id of MESHES) {
    const m = M[id]
    if (m.count === 0) continue
    bake(room, plan, m)
    if (id === 'window') for (let i = 0; i < m.count; i++) { m.lit[i * 3] *= GLASS; m.lit[i * 3 + 1] *= GLASS; m.lit[i * 3 + 2] = PANE_SKY }
    if (id === 'glyph') for (let i = 0; i < m.count; i++) { m.lit[i * 3] = GLOW[room.kind].e / LEVELS.amb; m.lit[i * 3 + 1] = 0; m.lit[i * 3 + 2] = 0 }
  }
  return M
}

/** Who is at home. The instanced peoples' puppets are not in yet, so this holds the roll's residents and draws none. */
export class DwellingResidents {
  constructor(room) {
    this.room = room
    this.group = new THREE.Group()
    this.all = room.folk
  }

  bodies(into) { return into }

  voices(into) { return into }

  dispose() { this.group.removeFromParent() }
}

/** The meshes for dwelling `room` at (ox, oy, oz), lit too by the torches in `uTorch` (lighting.uniforms'); `tex` is loadInteriorTextures()'s. `update(t, dayness, eye)` flickers the flames and brings the windows up with the day. */
export class DwellingView {
  constructor(room, tex, ox, oy, oz, uTorch) {
    if (!room.dwelling) throw new Error('DwellingView: needs a rollDwelling room')
    this.room = room
    this.group = new THREE.Group()
    this.group.position.set(ox, oy, oz)
    this.uniforms = houseUniforms(uTorch)
    const M = buildDwellingMeshes(room), T = houseTextures(tex), speckMap = speckleTexture(), pal = PAL[room.kind]
    const maps = { floor: T[pal.maps.floor], wall: T[pal.maps.wall], roof: T[pal.maps.roof], grain: T.grain, linen: T.linen, stone: T.flag, pages: T.pages, glyph: speckMap, window: T.leaded }
    for (const id of MESHES) {
      const m = M[id]
      if (m.count === 0) continue
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(m.nrm, 3))
      g.setAttribute('speck', new THREE.Float32BufferAttribute(m.speck, 1))
      g.setAttribute('shine', new THREE.Float32BufferAttribute(m.shine, 1))
      g.setAttribute('cdir', new THREE.Float32BufferAttribute(m.cdir, 3))
      g.setAttribute('wdir', new THREE.Float32BufferAttribute(m.wdir, 3))
      g.setAttribute('tuv', new THREE.Float32BufferAttribute(m.uv, 2))
      g.setAttribute('tint', new THREE.Float32BufferAttribute(m.tint, 3))
      g.setAttribute('light', new THREE.Float32BufferAttribute(m.lit, 3))
      g.setIndex(m.idx)
      g.computeBoundingSphere()
      const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { map: { value: maps[id] }, speckMap: { value: speckMap }, ...this.uniforms }, fog: false })
      const mesh = new THREE.Mesh(g, mat)
      mesh.name = `dwelling-${id}`
      mesh.frustumCulled = false
      this.group.add(mesh)
    }
    this.fire = room.flames.length ? new TriFlames(room.flames.length, TRI_FIRE, { seed: room.seed % 97 + 3 }) : null
    if (this.fire) {
      room.flames.forEach((f, i) => this.fire.place(i, ox + f.x, oy + f.y, oz + f.z, { height: f.height, radius: f.radius, phase: i * 1.7 }))
      this.group.add(this.fire.group)
    }
  }

  update(t, dayness, eye) {
    const f = 0.9 + 0.06 * Math.sin(t * 7.3) + 0.04 * Math.sin(t * 13.7 + 1.3)
    this.uniforms.uFlicker.value = f
    skyThroughGlass(dayness, this.uniforms.uSky.value)
    if (this.fire) this.fire.update(t, [f, f, f], eye)
  }

  dispose() {
    this.group.removeFromParent()
    this.group.traverse((o) => {
      o.geometry?.dispose()
      if (o.material && o.material.isShaderMaterial) o.material.dispose()
    })
    if (this.fire) this.fire.dispose()
  }
}

export { shiny, SHINE }
