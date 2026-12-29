// Bakes what v19's water reflects (src/v19/skyline.js) off the ten packs as they ship, into public/world-v19/skyline.bin. Run it after any pack is baked again: node scripts/v19-skyline.mjs [prefix, default s] [name, default skyline] [--content]
// --content takes the trees and boulders the content planning page stands there (content.bin) in place of the packs' own stand-ins, into skyline-content.bin.
// A probe marches the ground (HEIGHT m cells, POOL m past NEAR) outward along each direction, trees and boulders among it nearest first. What a direction holds is the mean colour of all that shows on the way out, each part weighted by the slice of view it fills, and darkened as far as other ground keeps the sun off it.
// Beside it goes <name>-probes.bin, where the probes float: x, y, z and 1 for a far one, as Float32. The viewer shows them with the paths.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { REBAKE, decodePlaced, stampOf } from '../src/content/placed.js'
import { BIOMES, HALF } from '../src/v19/world.js'
import { FAR, NEAR, diamondDir, diamondOf, gridTransform, packSkyline } from '../src/v19/skyline.js'
import { file, treeShapes } from './lib/content-placement.mjs'

const EYE = 0.2, AMBIENT = 0.36, DIRECT = 0.99, // of water.js's light on the land, by brightness
   CELL = 2, POOL = 8, OFF = -100
// Metres between probes, over an inland sheet and over the sea, and half the square the sea's fill.
const LAYERS = { near: { az: 128, inland: 12, sea: 35, from: 3, to: NEAR, step: 2 }, far: { az: 512, inland: 30, sea: 100, from: NEAR, to: FAR, step: 8 } }
const SEA = 2350, TREES = 1400 // no tree further off than this is baked
const STEEP = 1.2 // rise over run past which a face shows its rock, not the ground on top
const LEAF = [[0.34, 0.48, 0.18], [0.49, 0.48, 0.27], [0.22, 0.41, 0.18], [0.56, 0.53, 0.28], [0.25, 0.38, 0.2], [0.43, 0.54, 0.55], [0.37, 0.51, 0.19]]
const STONE = [[0.58, 0.57, 0.5], [0.71, 0.4, 0.24], [0.44, 0.49, 0.45], [0.74, 0.58, 0.39], [0.3, 0.3, 0.32], [0.44, 0.48, 0.55]]

const args = process.argv.slice(2).filter((a) => a !== '--content'), content = process.argv.includes('--content'), pre = args[0] ?? 's', name = args[1] ?? (content ? 'skyline-content' : 'skyline'), t0 = performance.now(), dir = 'public/world-v19', lin = (v) => v ** 2.2, LIN = Float32Array.from({ length: 256 }, (_, i) => lin(i / 255))
const owners = readFileSync(`${dir}/sectors.bin`), on = Math.sqrt(owners.length), ownerAt = (x, z) => owners[Math.max(0, Math.min(on - 1, Math.floor(((z + HALF) / (2 * HALF)) * on))) * on + Math.max(0, Math.min(on - 1, Math.floor(((x + HALF) / (2 * HALF)) * on)))]

const n = (2 * HALF) / CELL, H = new Float32Array(n * n).fill(OFF), C = new Float32Array(n * n * 3), W = new Float32Array(n * n * 4) // W: the rock of the faces in a cell, summed, and how many
const things = [], quads = [], probes = [], REACH = 64 // a river, which lies at no one level, is cut into sheets this wide (m)
/** A lossy picture's pixels, by dwebp. */
function pixels(file) {
  const ppm = execFileSync('dwebp', ['-quiet', '-ppm', file, '-o', '-'], { maxBuffer: 2 ** 28 }), m = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(ppm.subarray(0, 40).toString('latin1'))
  return { w: +m[1], h: +m[2], px: ppm.subarray(m[0].length) }
}
const placed = content ? decodePlaced(file('content.bin')) : null, shapes = content ? await treeShapes() : null
/** A pack's trees and boulders as content.bin has them. */
function stand({ stamp, trees, boulders }, index, at) {
  if (stamp !== stampOf(index)) throw new Error(`content.bin was not baked on ${at} as it is now. Run: ${REBAKE}`)
  const kind = (biome) => BIOMES.findIndex((b) => b.name === biome)
  for (const { id, biome, x, y, z, scale } of trees) { const { crown, tall } = shapes.get(id); things.push({ x, z, base: y, half: (crown * scale) / 2, tall: tall * scale, spike: biome === 'snow' ? 1 : 0.45, rgb: LEAF[biome === 'coast' ? 6 : kind(biome)].map((v) => lin(v) * 0.95) }) }
  for (const { biome, x, y, z, size } of boulders) things.push({ x, z, base: y, half: size / 2, tall: size * 0.6, spike: 0.45, rgb: STONE[kind(biome)].map((v) => lin(v) * 0.9) })
}
let sun
for (let s = 0; s < 10; s++) {
  const at = `${dir}/${pre}${s}`, index = JSON.parse(readFileSync(`${at}/index.json`, 'utf8')), M = index.map, floor = pixels(`${at}/floor.webp`), land = readFileSync(`${at}/land.bin`), buf = land.buffer.slice(land.byteOffset, land.byteOffset + land.byteLength), me = index.sectors[0]
  sun = index.sun
  if (floor.w !== M.w || floor.h !== M.h) throw new Error(`${at}: floor.webp is ${floor.w}x${floor.h}, index.json says ${M.w}x${M.h}`)
  for (const t of index.tiles) {
    if (t.l !== 1) continue
    const raw = new Uint16Array(buf, t.at, t.nv * 4), col = new Uint8Array(buf, t.at + t.nv * 12, t.nv * 4), idx = new Uint16Array(buf, t.at + t.nv * 20 + t.is[1] * 2, t.is[2] - t.is[1]), w = (t.s * 1.25) / 65535, X = (i) => t.x - t.s / 8 + raw[i * 4] * w, Y = (i) => t.y0 + (raw[i * 4 + 1] / 65535) * (t.y1 - t.y0), Z = (i) => t.z - t.s / 8 + raw[i * 4 + 2] * w
    for (let f = 0; f < idx.length; f += 3) {
      const [a, b, c] = idx.subarray(f, f + 3), ax = X(a), ay = Y(a), az = Z(a), bx = X(b), by = Y(b), bz = Z(b), cx = X(c), cy = Y(c), cz = Z(c)
      if (ownerAt((ax + bx + cx) / 3, (az + bz + cz) / 3) !== me) continue
      const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay), ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az), nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), up = Math.abs(ny) / (Math.hypot(nx, ny, nz) || 1), steep = up < 0.64
      if (steep) for (let q = 0; q <= 4; q++) for (let p = 0; p <= 4 - q; p++) {
        const u = p / 4, v = q / 4, k = Math.floor((az + (bz - az) * u + (cz - az) * v + HALF) / CELL) * n + Math.floor((ax + (bx - ax) * u + (cx - ax) * v + HALF) / CELL)
        if (k < 0 || k >= n * n) continue
        for (let e = 0; e < 3; e++) W[k * 4 + e] += (LIN[col[a * 4 + e]] + LIN[col[b * 4 + e]] + LIN[col[c * 4 + e]]) / 3
        W[k * 4 + 3]++
      }
      if (Math.abs(ny) < 1e-6) continue
      const i0 = Math.ceil((Math.min(ax, bx, cx) + HALF) / CELL - 0.5), i1 = Math.floor((Math.max(ax, bx, cx) + HALF) / CELL - 0.5), j0 = Math.ceil((Math.min(az, bz, cz) + HALF) / CELL - 0.5), j1 = Math.floor((Math.max(az, bz, cz) + HALF) / CELL - 0.5), d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
      for (let j = Math.max(0, j0); j <= Math.min(n - 1, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(n - 1, i1); i++) {
        const x = (i + 0.5) * CELL - HALF, z = (j + 0.5) * CELL - HALF, u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue
        const y = u * ay + v * by + (1 - u - v) * cy, k = j * n + i
        if (y <= H[k]) continue
        H[k] = y
        const fi = Math.max(0, Math.min(M.w - 1, Math.round((x - M.x0) / M.res))), fj = Math.max(0, Math.min(M.h - 1, Math.round((z - M.z0) / M.res))), o = (fj * M.w + fi) * 3
        for (let e = 0; e < 3; e++) C[k * 3 + e] = LIN[floor.px[o + e]]
      }
    }
  }
  if (content) stand(placed.get(`${pre}${s}`), index, at)
  const trees = content ? [] : new Float32Array(new Uint8Array(readFileSync(`${at}/trees.bin`)).buffer)
  for (let i = 0; i < trees.length; i += 5) {
    const [x, y, z, h, kind] = trees.subarray(i, i + 5)
    if (ownerAt(x, z) !== me) continue
    const rock = kind >= 8, cone = kind === 5
    things.push({ x, z, base: y, half: h * (rock ? 0.75 : cone ? 0.24 : 0.36), tall: h * 0.95, spike: cone ? 1 : 0.45, rgb: (rock ? STONE[kind - 8] : LEAF[kind]).map((v) => lin(v) * (rock ? 0.9 : 0.95)) })
  }
  const water = new Float32Array(new Uint8Array(readFileSync(`${at}/water.bin`)).buffer)
  // Two triangles a quad: x, z of its first corner and of its last but one's opposite, and the lowest and highest it lies.
  const runs = index.water.filter((w) => ['river', 'lip', 'fall'].includes(w.kind)), run = (i) => runs.find((w) => i * 4 >= w.at && i < w.at / 4 + w.n)?.kind, reach = (i, x, z) => (run(i) ? `${s}:${Math.floor(x / REACH)}:${Math.floor(z / REACH)}` : null)
  for (let i = 0; i < water.length; i += 18) { const X = [], Y = [], Z = []; for (let v = 0; v < 18; v += 3) { X.push(water[i + v]); Y.push(water[i + v + 1]); Z.push(water[i + v + 2]) } quads.push({ kind: run(i), reach: reach(i, X[0], Z[0]), x0: Math.min(...X), x1: Math.max(...X), y0: Math.min(...Y), y1: Math.max(...Y), z0: Math.min(...Z), z1: Math.max(...Z) }) }
}
const read = performance.now()

// S: how high over each cell the shadow of the ground toward the sun reaches, carried from cell to cell away from it.
const S = new Float32Array(n * n).fill(OFF), flat = Math.hypot(sun[0], sun[2]), toSun = [sun[0] / flat, sun[2] / flat]
{
  const alongX = Math.abs(toSun[0]) >= Math.abs(toSun[1]), [lead, side] = alongX ? toSun : [toSun[1], toSun[0]], way = Math.sign(lead), slant = side / Math.abs(lead), drop = (CELL * Math.hypot(1, slant) * sun[1]) / flat
  const cell = (a, b) => (alongX ? b * n + a : a * n + b), top = (k) => Math.max(H[k], S[k])
  for (let q = 1; q < n; q++) {
    const a = way > 0 ? n - 1 - q : q
    for (let b = 0; b < n; b++) { const c = b + slant, lo = Math.floor(c), f = c - lo; if (lo >= 0 && lo + 1 < n) S[cell(a, b)] = top(cell(a + way, lo)) * (1 - f) + top(cell(a + way, lo + 1)) * f - drop }
  }
}

// The far march's ground: the highest of each POOL m square, with the colour there and the rock of all its faces.
const m = n / (POOL / CELL), PH = new Float32Array(m * m).fill(OFF), PC = new Float32Array(m * m * 3), PS = new Float32Array(m * m), PW = new Float32Array(m * m * 4)
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
  const k = j * n + i, o = Math.floor(j / 4) * m + Math.floor(i / 4)
  for (let e = 0; e < 4; e++) PW[o * 4 + e] += W[k * 4 + e]
  if (H[k] > PH[o]) { PH[o] = H[k]; PS[o] = S[k]; for (let e = 0; e < 3; e++) PC[o * 3 + e] = C[k * 3 + e] }
}

// Inland sheets: water at one level whose squares lie within JOIN m of each other, over every pack, and each reach of a river by itself.
const JOIN = 24, sheets = []
for (const q of quads) {
  const meet = sheets.filter((s) => (q.reach || s.reach) ? q.reach === s.reach : q.y0 <= s.y1 + 0.02 && q.y1 >= s.y0 - 0.02 && q.x0 <= s.x1 + JOIN && q.x1 >= s.x0 - JOIN && q.z0 <= s.z1 + JOIN && q.z1 >= s.z0 - JOIN), one = { ...q, quads: [q] }
  for (const s of meet) { for (const a of ['x', 'y', 'z']) { one[`${a}0`] = Math.min(one[`${a}0`], s[`${a}0`]); one[`${a}1`] = Math.max(one[`${a}1`], s[`${a}1`]) } one.quads.push(...s.quads); sheets.splice(sheets.indexOf(s), 1) }
  sheets.push(one)
}

// A river's probes stand on one lattice over the whole island, each moved to the nearest of its water, so two reaches agree where they meet.
const flows = quads.filter((q) => q.kind === 'river').map((q) => ({ x: (q.x0 + q.x1) / 2, y: q.y1, z: (q.z0 + q.z1) / 2 })).filter((p) => heightAt(p.x, p.z) < p.y)
const nearest = (x, z) => flows.reduce((a, b) => ((b.x - x) ** 2 + (b.z - z) ** 2 < (a.x - x) ** 2 + (a.z - z) ** 2 ? b : a))

const volumes = {}
for (const [layer, L] of Object.entries(LAYERS)) {
  const grids = [{ sea: true, x0: -SEA, x1: SEA, z0: -SEA, z1: SEA }, ...sheets].map((s) => { const p = s.sea ? L.sea : L.inland; if (s.reach) { const [x0, x1, z0, z1] = [Math.floor(s.x0 / p), Math.ceil(s.x1 / p), Math.floor(s.z0 / p), Math.ceil(s.z1 / p)]; return { x0: x0 * p, x1: x1 * p, z0: z0 * p, z1: z1 * p, sheet: s, nx: x1 - x0 + 1, nz: z1 - z0 + 1 } } return { x0: s.x0, x1: s.x1, z0: s.z0, z1: s.z1, sheet: s, nx: Math.ceil((s.x1 - s.x0) / p) + 1, nz: Math.ceil((s.z1 - s.z0) / p) + 1 } })
  const { W: vw, H: vh } = shelve(grids), data = new Uint8Array(vw * vh * L.az * 4)
  let afloat = 0
  const made = new Map() // where in the volume each of the rivers' probes is
  for (const g of grids) {
    const wet = [], fill = (to, from) => { for (let a = 0; a < L.az; a++) { const o = a * vw * vh; data.copyWithin((o + to) * 4, (o + from) * 4, (o + from) * 4 + 4) } }
    if (g.sheet.reach) {
      for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
        const p = nearest(g.x0 + ((g.x1 - g.x0) * i) / (g.nx - 1), g.z0 + ((g.z1 - g.z0) * j) / (g.nz - 1)), to = (g.v0 + j) * vw + g.u0 + i
        if (made.has(p)) fill(to, made.get(p)); else { probe(L, layer === 'far', data, vw, vh, g.u0 + i, g.v0 + j, p.x, p.y, p.z); made.set(p, to); afloat++ }
      }
      continue
    }
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) {
      const x = g.x0 + ((g.x1 - g.x0) * i) / (g.nx - 1), z = g.z0 + ((g.z1 - g.z0) * j) / (g.nz - 1), y = g.sheet.sea ? (heightAt(x, z) < 0 ? 0 : null) : (g.sheet.quads.find((q) => x >= q.x0 - 1 && x <= q.x1 + 1 && z >= q.z0 - 1 && z <= q.z1 + 1 && heightAt(x, z) < q.y1)?.y1 ?? null)
      if (y !== null) wet.push([i, j, x, y, z])
    }
    // Water that slips between the probes gets one, in the middle of its widest square.
    if (!wet.length) { const q = g.sheet.quads.reduce((a, b) => ((b.x1 - b.x0) * (b.z1 - b.z0) > (a.x1 - a.x0) * (a.z1 - a.z0) ? b : a)); wet.push([0, 0, (q.x0 + q.x1) / 2, q.y1, (q.z0 + q.z1) / 2]) }
    // A probe on dry land moves to the nearest of its water, so the shore never blends toward a view from inside the bank, or from far out under the other shore.
    const afar = new Set(wet.map((p) => p[1] * g.nx + p[0]))
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) if (!afar.has(j * g.nx + i)) { const p = shore(g, g.x0 + ((g.x1 - g.x0) * i) / (g.nx - 1), g.z0 + ((g.z1 - g.z0) * j) / (g.nz - 1), 1.5 * (g.sheet.sea ? L.sea : L.inland)); if (p) wet.push([i, j, ...p]) }
    for (const p of wet) probe(L, layer === 'far', data, vw, vh, g.u0 + p[0], g.v0 + p[1], p[2], p[3], p[4])
    afloat += wet.length
    // One with no water that near is no corner of any, and takes its nearest neighbour's view.
    const is = new Set(wet.map((p) => p[1] * g.nx + p[0]))
    for (let j = 0; j < g.nz; j++) for (let i = 0; i < g.nx; i++) if (!is.has(j * g.nx + i)) {
      let best = null, off = Infinity
      for (const p of wet) { const d = (p[0] - i) ** 2 + (p[1] - j) ** 2; if (d < off) { off = d; best = p } }
      const from = (g.v0 + best[1]) * vw + g.u0 + best[0], to = (g.v0 + j) * vw + g.u0 + i
      fill(to, from)
    }
  }
  volumes[layer] = { W: vw, H: vh, D: L.az, grids, data, afloat }
}

const { near, far } = volumes, r2 = (v) => +v.toFixed(2), dims = ({ W, H, D }) => ({ W, H, D }), both = (i) => ({ near: gridTransform(near.grids[i], near.W, near.H), far: gridTransform(far.grids[i], far.W, far.H) })
const header = { near: dims(near), far: dims(far), sea: both(0), sheets: sheets.map((s, i) => ({ x0: r2(s.x0), x1: r2(s.x1), y0: r2(s.y0), y1: r2(s.y1), z0: r2(s.z0), z1: r2(s.z1), ...both(i + 1) })) }
const bytes = await packSkyline(header, near.data, far.data)
writeFileSync(`${dir}/${name}.bin`, bytes)
writeFileSync(`${dir}/${name}-probes.bin`, Float32Array.from(probes))
const say = (v) => `${v.W}x${v.H}x${v.D}, ${(v.data.length / 2 ** 20).toFixed(1)} MB, ${v.afloat} probes afloat`
console.log(`${name}.bin: ${(bytes.length / 2 ** 20).toFixed(1)} MB, ${((performance.now() - t0) / 1000).toFixed(0)} s (${((read - t0) / 1000).toFixed(0)} s reading packs ${pre}0 to ${pre}9), ${sheets.length} inland sheets, ${things.length} trees and boulders\n  near ${say(near)}\n  far ${say(far)}`)

function heightAt(x, z) {
  const i = Math.floor((x + HALF) / CELL), j = Math.floor((z + HALF) / CELL)
  return i < 0 || j < 0 || i >= n || j >= n ? OFF : H[j * n + i]
}

/** The nearest of grid `g`'s water to (x, z) within `far` metres, as [x, y, z], or null. */
function shore(g, x, z, far) {
  const quads = g.sheet.quads?.filter((q) => q.x1 >= x - far && q.x0 <= x + far && q.z1 >= z - far && q.z0 <= z + far)
  if (quads && !quads.length) return null
  let best = null, off = far
  for (let b = Math.floor((z - far) / CELL); b <= (z + far) / CELL; b++) for (let a = Math.floor((x - far) / CELL); a <= (x + far) / CELL; a++) {
    const u = (a + 0.5) * CELL, v = (b + 0.5) * CELL, d = Math.hypot(u - x, v - z)
    if (d >= off) continue
    const y = quads ? quads.find((q) => u >= q.x0 && u <= q.x1 && v >= q.z0 && v <= q.z1 && heightAt(u, v) < q.y1)?.y1 : heightAt(u, v) < 0 ? 0 : undefined
    if (y !== undefined) { best = [u, y, v]; off = d }
  }
  return best
}

function probe(L, distant, data, vw, vh, u, v, x, y, z) {
  const { az, from, to, step } = L, eye = y + EYE, grid = distant ? PH : H, top = new Float64Array(az), dist = new Float64Array(az), sum = new Float64Array(az * 4), cell = distant ? POOL : CELL, side = distant ? m : n, ground = distant ? PC : C, rock = distant ? PW : W, shadow = distant ? PS : S
  probes.push(x, y, z, distant ? 1 : 0)
  L.dirs ??= Array.from({ length: az }, (_, a) => diamondDir((a + 0.5) / az))
  const seen = [], reach = Math.min(to, TREES)
  for (const t of things) { const r = Math.hypot(t.x - x, t.z - z); if (r >= from && r < reach) seen.push([r, t]) }
  seen.sort((a, b) => a[0] - b[0])
  // A thing's own slice is laid in before the ground beyond it is met: the marches below stop at each one's distance.
  // dark: how high the shadow reaches there.
  const rise = (a, e, r, g, b, d, dark) => { const w = e - top[a], lit = Math.max(0, Math.min(1, (eye + e * d - dark) / (w * d))), direct = DIRECT * (0.6 - 0.4 * (L.dirs[a][0] * toSun[0] + L.dirs[a][1] * toSun[1])), f = (AMBIENT + direct * lit) / (AMBIENT + direct); r *= f; g *= f; b *= f; top[a] = e; dist[a] += d * w; sum[a * 4] += r * w; sum[a * 4 + 1] += g * w; sum[a * 4 + 2] += b * w; sum[a * 4 + 3] += w }
  const at = Float64Array.from({ length: az }, () => from), was = new Float64Array(az).fill(distant ? OFF : y) // near, the march starts from the water, or a bank that stands straight out of it would pass for the ground on its top
  const march = (a, until) => {
    let r = at[a], h0 = was[a]
    const [dx, dz] = L.dirs[a]
    for (; r < until; r += step) {
      const i = Math.floor((x + dx * r + HALF) / cell), j = Math.floor((z + dz * r + HALF) / cell)
      if (i < 0 || j < 0 || i >= side || j >= side) { h0 = OFF; continue }
      const k = j * side + i, h = grid[k], e = (h - eye) / r // before: the cell the march comes from, which may hold a plumb wall's faces and its shadow
      if (e > top[a]) {
        const before = Math.floor((z + dz * (r - step) + HALF) / cell) * side + Math.floor((x + dx * (r - step) + HALF) / cell), w = rock[k * 4 + 3] ? k : before, c = h0 > OFF && h - h0 > STEEP * step && rock[w * 4 + 3] ? 1 / rock[w * 4 + 3] : 0
        if (c) rise(a, e, rock[w * 4] * c, rock[w * 4 + 1] * c, rock[w * 4 + 2] * c, r, shadow[before]); else rise(a, e, ground[k * 3], ground[k * 3 + 1], ground[k * 3 + 2], r, shadow[k])
      }
      h0 = Math.max(h, 0)
    }
    at[a] = r; was[a] = h0
  }
  for (const [r, t] of seen) {
    const ex = t.x - x, ez = t.z - z, mid = diamondOf(ex, ez) * az - 0.5, w = Math.ceil((t.half / r) * az * 0.25) + 1, cover = Math.max(t.half, (r * 2.6) / az)
    for (let k = Math.floor(mid) - w; k <= Math.ceil(mid) + w; k++) {
      const a = ((k % az) + az) % az, off = Math.abs(ex * L.dirs[a][1] - ez * L.dirs[a][0])
      if (off > cover || ex * L.dirs[a][0] + ez * L.dirs[a][1] < 0) continue
      march(a, r)
      const e = (t.base - eye + t.tall * (1 - t.spike * (off / cover))) / r
      if (e > top[a]) rise(a, e, ...t.rgb, r, S[Math.floor((t.z + HALF) / CELL) * n + Math.floor((t.x + HALF) / CELL)])
    }
  }
  const byte = (q) => Math.max(0, Math.min(255, Math.round(q * 255)))
  for (let a = 0; a < az; a++) {
    march(a, to)
    const o = ((a * vh + v) * vw + u) * 4, k = sum[a * 4 + 3]
    data[o] = byte(Math.sqrt(k ? sum[a * 4] / k : 0.1)); data[o + 1] = byte(Math.sqrt(k ? sum[a * 4 + 1] / k : 0.13))
    data[o + 2] = byte(Math.sqrt(distant ? (k ? dist[a] / k : to) / FAR : k ? sum[a * 4 + 2] / k : 0.06))
    data[o + 3] = byte(Math.sqrt(top[a] / Math.hypot(1, top[a])))
  }
}

/** Lays the grids out on shelves, tallest first, at the width that wastes least: sets each one's u0, v0. */
function shelve(grids) {
  const tall = [...grids].sort((a, b) => b.nz - a.nz || b.nx - a.nx)
  const lay = (W) => { let u = 0, v = 0, shelf = 0; const at = tall.map((g) => { if (u + g.nx > W) { u = 0; v += shelf; shelf = 0 } shelf ||= g.nz; return [(u += g.nx) - g.nx, v] }); return { W, H: v + shelf, at } }
  let best = null
  for (let W = Math.max(...grids.map((g) => g.nx)); W <= 512; W++) { const l = lay(W); if (l.H <= 512 && (!best || l.W * l.H < best.W * best.H)) best = l }
  if (!best) throw new Error('v19-skyline: the probes do not fit a 512 x 512 sheet')
  tall.forEach((g, i) => { [g.u0, g.v0] = best.at[i] })
  return best
}
