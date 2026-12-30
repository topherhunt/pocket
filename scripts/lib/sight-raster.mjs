// Which ground shows from an eye, by drawing v19's tiles as view.js picks them into a depth buffer on each face of a cube round it: for scripts/v19-sight.mjs, which bakes it, and scripts/check-v19-sight.mjs, which tests that at a finer grain. Three-free.
import { readFileSync } from 'node:fs'
import { inflateRawSync } from 'node:zlib'
import { groundOf } from '../../src/content/ground.js'
import { stampOf } from '../../src/content/placed.js'
import { makePick, OVER } from '../../src/v19/pick.js'
import { BLOCK, bitsOf, groundKey } from '../../src/v19/sight.js'
import { HALF } from '../../src/v19/world.js'

const NEAR = 0.5 // the viewer's near plane
const FACES = [[[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[-1, 0, 0], [0, 0, -1], [0, 1, 0]], [[0, 0, 1], [-1, 0, 0], [0, 1, 0]], [[0, 0, -1], [1, 0, 0], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]]] // ahead, right, up
const read = (p) => { const b = readFileSync(new URL(`../../public/world-v19/${p}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }

export function island() {
  const owners = new Uint8Array(read('sectors.bin')), n = Math.sqrt(owners.length), cell = (v) => Math.min(n - 1, Math.max(0, Math.floor(((v + HALF) / (2 * HALF)) * n))), ownerAt = (x, z) => owners[cell(z) * n + cell(x)]
  const packs = Array.from({ length: 10 }, (_, s) => { const index = JSON.parse(readFileSync(new URL(`../../public/world-v19/s${s}/index.json`, import.meta.url))), land = read(`s${s}/land.bin`); for (const t of index.tiles) Object.assign(t, { land, sector: s }); return { name: `s${s}`, stamp: stampOf(index), index } })
  const tiles = packs.flatMap((p) => p.index.tiles), least = (k) => Math.floor(Math.min(...tiles.map((t) => t[k])) / BLOCK) * BLOCK, x0 = least('x'), z0 = least('z')
  const blocks = { x0, z0, w: Math.ceil((Math.max(...tiles.map((t) => t.x + t.s)) - x0) / BLOCK), h: Math.ceil((Math.max(...tiles.map((t) => t.z + t.s)) - z0) / BLOCK) }
  blocks.of = packs.map((p) => [...new Set(p.index.tiles.filter((t) => t.s <= BLOCK).map((t) => Math.floor((t.z - z0) / BLOCK) * blocks.w + Math.floor((t.x - x0) / BLOCK)))].sort((a, b) => a - b))
  return { packs, blocks, ownerAt, pick: makePick(...packs.map((p) => p.index)), ground: groundKey(packs.map((p) => ({ ...p, levels: p.index.levels }))) }
}

/** Sector s's ground as it can be walked (src/content/ground.js), and what each cell of its plan is. */
export function groundIn({ packs }, s) {
  const { index } = packs[s], at = (f) => read(`s${s}/${f}`), open = (f) => new Uint8Array(inflateRawSync(new Uint8Array(at(f)))), cells = open('walk.bin')
  const ground = groundOf({ index, walk: JSON.parse(new TextDecoder().decode(at('walk.json'))), land: index.tiles[0].land, waterBin: at('water.bin'), cells, soil: open('soil.bin') })
  return { ...ground, kind: cells.subarray(2 * ground.plan.w * ground.plan.h) }
}

/** A cube of `side` pixels a face. `look(eye)` draws the ground from there; then `marks(done, hit)` calls hit(bit) for each sector's block (sight.js bitsOf) that shows, or may within a pixel, and that done(bit) is false for; and `count(hidden)` is how many pixels show a tile that hidden(tile) is true for. */
export function makeEye({ blocks, ownerAt, pick }, side) {
  const { map } = bitsOf(blocks), N = side, Z = FACES.map(() => new Float32Array(N * N)), ID = FACES.map(() => new Int32Array(N * N)), far = new Float32Array(N * N), row = new Float32Array(N * N)
  const mine = (t, x, z) => [[0, 0], [OVER, 0], [-OVER, 0], [0, OVER], [0, -OVER]].some(([a, b]) => { const s = ownerAt(x + a, z + b); return s === t.sector || s > 250 })
  let drawn = [], eye = null
  /** Whether a triangle with no corner on its pack's ground has any of it between them, by looking every 4 m. */
  const within = (t, raw, a, b, c, m) => {
    const x = (i) => t.x - t.s / 8 + raw[i * 4] * m, z = (i) => t.z - t.s / 8 + raw[i * 4 + 2] * m, n = Math.ceil(Math.max(Math.hypot(x(a) - x(b), z(a) - z(b)), Math.hypot(x(b) - x(c), z(b) - z(c)), Math.hypot(x(c) - x(a), z(c) - z(a))) / 4)
    for (let i = 0; i <= n; i++) for (let j = 0; i + j <= n; j++) { const u = i / (n || 1), v = j / (n || 1), w = 1 - u - v; if (mine(t, x(a) * u + x(b) * v + x(c) * w, z(a) * u + z(b) * v + z(c) * w)) return true }
    return false
  }
  /** Of each triangle of a tile: 2 if it lies wholly on its pack's own ground, 1 in part, 0 not at all. Past it the shader discards, so only a 2 hides anything, and a 0 never shows. */
  const solid = (t) => {
    if (t.solid) return t.solid
    const raw = new Uint16Array(t.land, t.at, t.nv * 4), ix = new Uint16Array(t.land, t.at + t.nv * 20, t.ni), m = (t.s * 1.25) / 65535, own = Uint8Array.from({ length: t.nv }, (_, i) => +mine(t, t.x - t.s / 8 + raw[i * 4] * m, t.z - t.s / 8 + raw[i * 4 + 2] * m))
    return (t.solid = Uint8Array.from({ length: t.ni / 3 }, (_, i) => { const [a, b, c] = [ix[i * 3], ix[i * 3 + 1], ix[i * 3 + 2]], n = own[a] + own[b] + own[c]; return n === 3 ? 2 : n || within(t, raw, a, b, c, m) ? 1 : 0 }))
  }
  let V = new Float32Array(3 * 65536)
  const S = new Float32Array(15) // a triangle cut by the near plane: up to 4 corners, as (x, y) in pixels and 1 over the distance ahead
  /** Calls tri(first index, corners) for each triangle of a drawn tile that faces the eye in front of `face`. */
  const project = (face, { t, n, from }, tri) => {
    const [F, R, U] = FACES[face], raw = new Uint16Array(t.land, t.at, t.nv * 4), ix = new Uint16Array(t.land, t.at + t.nv * 20, t.ni), m = (t.s * 1.25) / 65535, my = (t.y1 - t.y0) / 65535, ox = t.x - t.s / 8 - eye[0], oy = t.y0 - eye[1], oz = t.z - t.s / 8 - eye[2]
    let out = 31
    for (let c = 0; c < 8 && out; c++) { const x = t.x + (c & 1) * t.s - eye[0], y = (c & 2 ? t.y1 : t.y0) - eye[1], z = t.z + (c >> 2) * t.s - eye[2], d = x * F[0] + y * F[1] + z * F[2], r = x * R[0] + y * R[1] + z * R[2], u = x * U[0] + y * U[1] + z * U[2]; out &= (d < NEAR) | ((r > d) << 1) | ((r < -d) << 2) | ((u > d) << 3) | ((u < -d) << 4) }
    if (out) return
    if (V.length < t.nv * 3) V = new Float32Array(t.nv * 3)
    for (let i = 0; i < t.nv; i++) { const x = ox + raw[i * 4] * m, y = oy + raw[i * 4 + 1] * my, z = oz + raw[i * 4 + 2] * m; V[i * 3] = x * F[0] + y * F[1] + z * F[2]; V[i * 3 + 1] = x * R[0] + y * R[1] + z * R[2]; V[i * 3 + 2] = x * U[0] + y * U[1] + z * U[2] }
    const half = N / 2
    for (let i = from; i < from + n; i += 3) {
      const q = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3], [a, b, c] = q
      if (V[a] < NEAR && V[b] < NEAR && V[c] < NEAR) continue
      if ((V[a + 1] > V[a] && V[b + 1] > V[b] && V[c + 1] > V[c]) || (V[a + 1] < -V[a] && V[b + 1] < -V[b] && V[c + 1] < -V[c]) || (V[a + 2] > V[a] && V[b + 2] > V[b] && V[c + 2] > V[c]) || (V[a + 2] < -V[a] && V[b + 2] < -V[b] && V[c + 2] < -V[c])) continue
      let k = 0
      for (let e = 0; e < 3; e++) {
        const p = q[e], o = q[(e + 1) % 3], put = (d, r, u) => { S[k * 3] = half + (r / d) * half; S[k * 3 + 1] = half + (u / d) * half; S[k * 3 + 2] = 1 / d; k++ }
        if (V[p] >= NEAR) put(V[p], V[p + 1], V[p + 2])
        if (V[p] >= NEAR !== V[o] >= NEAR) { const f = (NEAR - V[p]) / (V[o] - V[p]); put(NEAR, V[p + 1] + f * (V[o + 1] - V[p + 1]), V[p + 2] + f * (V[o + 2] - V[p + 2])) }
      }
      for (let j = 2; j < k; j++) tri(i, 0, (j - 1) * 3, j * 3)
    }
  }
  /** Twice the area of S's corners a, b, c, over nought if they face the eye: right, up and ahead make a left-handed frame, as three's screen does. */
  const area = (a, b, c) => (S[b] - S[a]) * (S[c + 1] - S[a + 1]) - (S[b + 1] - S[a + 1]) * (S[c] - S[a])
  /** Calls each(pixel, 1 / distance) over the pixels whose middles S's a, b, c cover, until it returns true. */
  const fill = (a, b, c, ar, each) => {
    const ax = S[a], ay = S[a + 1], bx = S[b], by = S[b + 1], cx = S[c], cy = S[c + 1], x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), x1 = Math.min(N - 1, Math.floor(Math.max(ax, bx, cx) - 0.5)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), y1 = Math.min(N - 1, Math.floor(Math.max(ay, by, cy) - 0.5))
    // Each share is a straight line along a row, so a row's covered pixels run from the last of the three to rise past nought to the first to fall under it.
    const du = (by - cy) / ar, dv = (cy - ay) / ar, dw = -du - dv
    for (let y = y0; y <= y1; y++) {
      const X = x0 + 0.5, Y = y + 0.5, u0 = ((bx - X) * (cy - Y) - (by - Y) * (cx - X)) / ar, v0 = ((cx - X) * (ay - Y) - (cy - Y) * (ax - X)) / ar, w0 = 1 - u0 - v0
      let from = 0, to = x1 - x0
      if (du > 0) from = Math.max(from, Math.ceil(-u0 / du)); else if (du < 0) to = Math.min(to, Math.floor(-u0 / du)); else if (u0 < 0) continue
      if (dv > 0) from = Math.max(from, Math.ceil(-v0 / dv)); else if (dv < 0) to = Math.min(to, Math.floor(-v0 / dv)); else if (v0 < 0) continue
      if (dw > 0) from = Math.max(from, Math.ceil(-w0 / dw)); else if (dw < 0) to = Math.min(to, Math.floor(-w0 / dw)); else if (w0 < 0) continue
      const q0 = u0 * S[a + 2] + v0 * S[b + 2] + w0 * S[c + 2], dq = du * S[a + 2] + dv * S[b + 2] + dw * S[c + 2], row = y * N + x0
      for (let k = from; k <= to; k++) if (each(row + k, q0 + k * dq)) return true
    }
    return false
  }
  return {
    look(x, y, z) {
      eye = [x, y, z]
      const gap = (a, p, b) => Math.max(a - p, 0, p - b)
      drawn = pick(x, y, z, 1, Infinity).map(([t, n, from]) => ({ t, n, from, d: Math.hypot(gap(t.x, x, t.x + t.s), gap(t.y0, y, t.y1), gap(t.z, z, t.z + t.s)) })).sort((a, b) => a.d - b.d)
      FACES.forEach((_, f) => { Z[f].fill(0); ID[f].fill(-1); drawn.forEach((o, id) => { const ok = solid(o.t); project(f, o, (i, a, b, c) => { const ar = area(a, b, c); if (ar > 0 && ok[i / 3] === 2) fill(a, b, c, ar, (p, near) => { if (near > Z[f][p]) { Z[f][p] = near; ID[f][p] = id } }) }) }) })
      return drawn
    },
    marks(done, hit) {
      FACES.forEach((_, f) => {
        // The farthest of each pixel and its eight neighbours: a sliver at a ridge's edge, thinner than a pixel, still counts.
        const from = Z[f], least = (src, dst, step, along) => { for (let p = 0; p < N * N; p++) { const k = along(p); dst[p] = Math.min(src[p], k > 0 ? src[p - step] : Infinity, k < N - 1 ? src[p + step] : Infinity) } }
        least(from, row, 1, (p) => p % N); least(row, far, N, (p) => Math.floor(p / N))
        for (const o of drawn) {
          const { t } = o, i0 = Math.floor((t.x - blocks.x0) / BLOCK), j0 = Math.floor((t.z - blocks.z0) / BLOCK), m = Math.max(1, t.s / BLOCK), bit = (i, j) => map[(t.sector * blocks.h + j) * blocks.w + i], all = []
          for (let j = j0; j < j0 + m; j++) for (let i = i0; i < i0 + m; i++) if (bit(i, j) >= 0) all.push(bit(i, j))
          if (all.every(done)) continue
          const raw = new Uint16Array(t.land, t.at, t.nv * 4), ix = new Uint16Array(t.land, t.at + t.nv * 20, t.ni), w = (t.s * 1.25) / 65535, block = (v, k) => Math.max(0, Math.min(m - 1, Math.floor((raw[v * 4 + k] * w - t.s / 8) / BLOCK)))
          const own = solid(t)
          project(f, o, (i, a, b, c) => {
            const ar = area(a, b, c)
            if (!(ar > 0) || !own[i / 3]) return
            const u = [block(ix[i], 0), block(ix[i + 1], 0), block(ix[i + 2], 0)], v = [block(ix[i], 2), block(ix[i + 1], 2), block(ix[i + 2], 2)], on = []
            let known = false
            for (let j = Math.min(...v); j <= Math.max(...v); j++) for (let k = Math.min(...u); k <= Math.max(...u); k++) { const id = bit(i0 + k, j0 + j); if (id < 0) continue; known = true; if (!done(id)) on.push(id) }
            if (!known) throw new Error(`sight: ground of s${t.sector} at ${t.x}, ${t.z} lies in no block of its own`)
            if (!on.length) return
            // One that covers no pixel's middle is asked of the pixel it lies in.
            const px = Math.floor((S[a] + S[b] + S[c]) / 3), py = Math.floor((S[a + 1] + S[b + 1] + S[c + 1]) / 3), near = Math.max(S[a + 2], S[b + 2], S[c + 2])
            if ((px >= 0 && py >= 0 && px < N && py < N && ar < 8 && near >= far[py * N + px]) || fill(a, b, c, ar, (p, q) => q >= far[p] * 0.9999)) on.forEach(hit)
          })
        }
      })
    },
    count(hidden) {
      const lost = drawn.map((o) => hidden(o.t))
      let n = 0
      for (const face of ID) for (const id of face) if (id >= 0 && lost[id]) n++
      return n
    },
  }
}
