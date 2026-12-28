/** Contact sheets of solved clips, drawn in software: a row per clip, frames left to right, the ground as a line. */
import { spawnSync } from 'node:child_process'
import { readAccessor, readGlb } from './glb.ts'
import { readSkin, skinned, worldsAt } from './solver/body-check.ts'

const VIEWS = { side: [90, 6], left: [-90, 6], quarter: [50, 18], front: [0, 10], back: [180, 15], top: [90, 80] }
const LIGHT = [0.35, 0.8, 0.48]
const norm = (v) => { const l = Math.hypot(...v) || 1; return v.map((x) => x / l) }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

function magick(args, input) {
  const r = spawnSync('magick', args, { input, maxBuffer: 1 << 28, timeout: 30_000, env: { ...process.env, MAGICK_THREAD_LIMIT: '1' } })
  if (r.error || r.status) throw new Error(`magick: ${r.error ?? r.stderr}`)
  return r.stdout
}

function textureOf({ json, bin }) {
  const v = json.bufferViews[json.images[0].bufferView]
  const size = 256
  return { size, rgb: magick(['-', '-resize', `${size}x${size}!`, '-depth', '8', 'rgb:-'], bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)) }
}

/** The camera stands at `view`'s azimuth (degrees off the creature's forward, toward its right) and elevation. */
export function drawSheet(file, rows, { view = 'quarter', frames = 10, size = 200, from, to, out }) {
  if (!VIEWS[view]) throw new Error(`no view "${view}" -- have ${Object.keys(VIEWS).join(', ')}`)
  const [n, S] = [Number(frames), Number(size)]
  const glb = readGlb(file)
  const skin = readSkin(file)
  const uv = readAccessor(glb.json, glb.bin, glb.json.meshes[0].primitives[0].attributes.TEXCOORD_0)
  const tex = textureOf(glb)
  const [az, el] = VIEWS[view].map((d) => (d * Math.PI) / 180)
  const toward = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)]
  const right = norm(cross([0, 1, 0], toward)), up = cross(toward, right)
  const poses = rows.map(({ solved }) => {
    const { times } = solved
    const [a, b] = [from === undefined ? times[0] : Number(from), to === undefined ? times.at(-1) : Number(to)]
    return Array.from({ length: n }, (_, k) => {
      const t = a + ((b - a) * k) / Math.max(1, n - 1)
      const i = times.reduce((m, x, j) => (Math.abs(x - t) < Math.abs(times[m] - t) ? j : m), 0)
      const w = worldsAt(solved, i)
      return { t: times[i], at: skinned(skin, (j) => w.get(j)) }
    })
  })
  // One frame for the whole sheet, so rows compare and a leap shows as height.
  const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity]
  for (const { at } of poses.flat()) for (let i = 0; i < at.length; i += 3) {
    const p = [at[i], at[i + 1], at[i + 2]], s = [dot(p, right), dot(p, up)]
    for (const k of [0, 1]) { lo[k] = Math.min(lo[k], s[k]); hi[k] = Math.max(hi[k], s[k]) }
  }
  const px = (Math.max(hi[0] - lo[0], hi[1] - lo[1]) * 1.06) / S
  const x0 = (lo[0] + hi[0]) / 2 - (S * px) / 2, y0 = lo[1] - 0.03 * S * px
  const H = Math.min(S, Math.ceil((hi[1] - lo[1]) / px + 0.06 * S))
  const W = n * S, img = Buffer.alloc(W * H * rows.length * 3)
  const flat = el < 1
  poses.forEach((row, r) => row.forEach(({ at }, c) => {
    const depth = new Float32Array(S * H).fill(-Infinity)
    const put = (x, y, rgb) => { const o = ((r * H + H - 1 - y) * W + c * S + x) * 3; for (const k of [0, 1, 2]) img[o + k] = Math.max(0, Math.min(255, rgb[k])) }
    for (let y = 0; y < H; y++) for (let x = 0; x < S; x++) {
      // The ground plane, in half-body squares, so a slide or a float shows.
      const sx = x0 + (x + 0.5) * px, sy = y0 + (y + 0.5) * px
      const d = -(sx * right[1] + sy * up[1]) / toward[1]
      const g = [0, 2].map((k) => sx * right[k] + sy * up[k] + d * toward[k])
      const far = flat && Math.hypot(g[0], g[1]) > S * px * 0.75
      const odd = (Math.floor(g[0] / (S * px * 0.12)) + Math.floor(g[1] / (S * px * 0.12))) & 1
      put(x, y, x === 0 ? [90, 90, 90] : far ? [205, 214, 224] : odd ? [150, 160, 140] : [162, 172, 150])
      if (!far) depth[y * S + x] = d
    }
    const f = skin.faces
    const P = (i) => { const p = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]]; return [(dot(p, right) - x0) / px, (dot(p, up) - y0) / px, dot(p, toward), p] }
    for (let t = 0; t < f.length; t += 3) {
      const [a, b, d] = [P(f[t]), P(f[t + 1]), P(f[t + 2])]
      const area = (b[0] - a[0]) * (d[1] - a[1]) - (d[0] - a[0]) * (b[1] - a[1])
      if (area <= 1e-9) continue
      const nrm = norm(cross(b[3].map((v, k) => v - a[3][k]), d[3].map((v, k) => v - a[3][k])))
      const lit = 0.55 + 0.6 * Math.max(0, dot(nrm, LIGHT))
      const [x1, x2] = [Math.max(0, Math.floor(Math.min(a[0], b[0], d[0]))), Math.min(S - 1, Math.ceil(Math.max(a[0], b[0], d[0])))]
      const [y1, y2] = [Math.max(0, Math.floor(Math.min(a[1], b[1], d[1]))), Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], d[1])))]
      for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) {
        const [qx, qy] = [x + 0.5, y + 0.5]
        const wa = ((b[0] - qx) * (d[1] - qy) - (d[0] - qx) * (b[1] - qy)) / area
        const wb = ((d[0] - qx) * (a[1] - qy) - (a[0] - qx) * (d[1] - qy)) / area
        const wc = 1 - wa - wb
        if (wa < 0 || wb < 0 || wc < 0) continue
        const z = wa * a[2] + wb * b[2] + wc * d[2]
        if (z <= depth[y * S + x]) continue
        depth[y * S + x] = z
        const U = [0, 1].map((k) => wa * uv[f[t] * 2 + k] + wb * uv[f[t + 1] * 2 + k] + wc * uv[f[t + 2] * 2 + k])
        const o = (Math.min(255, Math.max(0, Math.floor(U[1] * tex.size))) * tex.size + Math.min(255, Math.max(0, Math.floor(U[0] * tex.size)))) * 3
        put(x, y, [0, 1, 2].map((k) => tex.rgb[o + k] * lit * 1.25))
      }
    }
  }))
  const label = rows.flatMap(({ label: name }, r) => poses[r].flatMap(({ t }, c) => ['-annotate', `+${c * S + 5}+${r * H + 14}`, c ? t.toFixed(2) : `${name} ${t.toFixed(2)}`]))
  magick(['-size', `${W}x${H * rows.length}`, '-depth', '8', 'rgb:-', '-font', '/System/Library/Fonts/Helvetica.ttc', '-pointsize', '13', '-fill', 'black', ...label, '-quality', '82', out], img)
}
