// Hand edits to a generated creature mesh, for a fault a reroll would not reliably fix: one entry per creature in TOUCHES.
//
//   node tools/creatures/touch-mesh.mjs <id>
//
// Reads meshes/0.glb and its 1000-triangle tier and writes meshes/1.glb and meshes/1-lod2.glb; the originals stay as generated. With
// `"source": "1.glb"` in rigs/<id>.json the adaptive build (tools/mesh/adaptive/build.mjs) works from those. An entry's `shape` moves
// canonical vertices (forward +X, up +Y, ground y = 0) and may collapse triangles, its `paint` edits the dense colour map.

import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { glbBuffer, readAccessor, readGlb, writeAccessor, writeGlb } from './apply-rig-edit.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const mix = (a, b, t) => a + (b - a) * t

/** Calls `fn(texel, point)` for every texel a triangle covers, with its canonical point. */
function eachTexel({ P, U, I, size }, near, fn) {
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]]
    if (!v.some((i) => near([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]))) continue
    const uv = v.map((i) => [U[i * 2] * size, U[i * 2 + 1] * size])
    const [[ax, ay], [bx, by], [cx, cy]] = uv
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    if (!det) continue
    const range = (k) => [Math.max(0, Math.floor(Math.min(...uv.map((q) => q[k])) - 1)), Math.min(size - 1, Math.ceil(Math.max(...uv.map((q) => q[k])) + 1))]
    const [x0, x1] = range(0), [y0, y1] = range(1)
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay
      const b = (px * (cy - ay) - (cx - ax) * py) / det, c = ((bx - ax) * py - px * (by - ay)) / det
      if (Math.min(b, c, 1 - b - c) < -0.5) continue
      fn((y * size + x) * 3, [0, 1, 2].map((k) => P[v[0] * 3 + k] * (1 - b - c) + P[v[1] * 3 + k] * b + P[v[2] * 3 + k] * c))
    }
  }
}

/** The forked fishtail drawn in to the midline and out behind as one long taper. */
function salamanderTail(P, outline) {
  const START = -0.34, END = -0.505, LONG = 0.56
  const at = (bins, x) => { const f = Math.max(0, Math.min(bins.length - 1.001, (START - x) / 0.005)), i = Math.floor(f); return mix(bins[i], bins[i + 1], f - i) }
  for (let i = 0; i < P.length; i += 3) {
    const [x, y, z] = [P[i], P[i + 1], P[i + 2]]
    if (x > START || y < 0.1) continue
    const t = Math.min(1, (START - x) / (START - END)), u = 0.3 * t + 0.7 * t ** 1.6
    const inner = at(outline.inner, x), outer = at(outline.outer, x)
    const s = Math.max(0, Math.min(1, (Math.abs(z) - inner) / Math.max(1e-4, outer - inner)))
    const wide = 0.115 * (1 - u) ** 0.8 + (at(outline.outer, START) - 0.115) * Math.exp(-((u / 0.14) ** 2)) + 0.008
    const top = at(outline.top, x), low = at(outline.low, x), mid = (top + low) / 2, high = (top - low) / 2
    // Past the notch each lobe is a lens of its own, so its section is redrawn as half of one round tail.
    const round = mid + Math.sign(y - mid) * high * Math.sqrt(1 - s * s)
    P[i] = START - LONG * u
    P[i + 1] = mix(y, round, smooth(-0.4, -0.45, x)) - 0.075 * u * u
    P[i + 2] = Math.sign(z) * s * wide
  }
}

/** Half-widths and heights of the dense tail every 5 mm back from x = -0.34: what the shape edit measures both tiers against. */
function tailOutline(P) {
  const out = { inner: [], outer: [], top: [], low: [] }
  for (let x = -0.34; x > -0.507; x -= 0.005) {
    const z = [], y = []
    for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i] - x) < 0.004 && P[i + 1] > 0.1) { z.push(Math.abs(P[i + 2])); y.push(P[i + 1]) }
    if (!z.length) { for (const k of Object.keys(out)) out[k].push(out[k].at(-1)); continue }
    out.inner.push(x > -0.445 ? 0 : z.reduce((a, b) => Math.min(a, b)))
    out.outer.push(z.reduce((a, b) => Math.max(a, b)))
    out.top.push(y.reduce((a, b) => Math.max(a, b)))
    out.low.push(y.reduce((a, b) => Math.min(a, b)))
  }
  return out
}

/** A tail bound kinked to the left, swung round its root to point straight back; the thigh and heel beside the root stay where they are. */
function straightTail(P) {
  const TURN = 0.76, ROOT = [-0.2, -0.02], back = [-Math.cos(TURN), -Math.sin(TURN)]
  for (let i = 0; i < P.length; i += 3) {
    const [x, y, z] = [P[i] - ROOT[0], P[i + 1], P[i + 2] - ROOT[1]]
    const along = x * back[0] + z * back[1], left = Math.abs(x * back[1] - z * back[0])
    if (along < -0.04 || x > 0.06) continue
    const beside = (1 - smooth(0.11, 0.14, along)) * Math.max(smooth(0.06, 0.09, left), smooth(0.04, 0.05, left) * (1 - smooth(0.15, 0.17, y)))
    const turn = TURN * smooth(-0.04, 0.16, along) * (1 - beside), c = Math.cos(turn), s = Math.sin(turn)
    P[i] = ROOT[0] + x * c + z * s
    P[i + 2] = ROOT[1] - x * s + z * c + 0.02 * (turn / TURN)
  }
}

/** Gilamaw's left heel spur, fused to its tail by a tube of skin, cut free: the heel's end drawn to a point, the tail's closed over. */
function freeSpur(P, I) {
  const HEEL = [-0.215, 0.13, -0.125], TAIL = [-0.3, 0.185, -0.05], WIDE = 0.036, TAPER = 0.01, TIP = 0.056, CUT = 0.07, SEAL = 0.084
  const run = TAIL.map((v, k) => v - HEEL[k]), long = Math.hypot(...run), n = run.map((v) => v / long)
  const at = (i) => {
    const d = [0, 1, 2].map((k) => P[i * 3 + k] - HEEL[k]), u = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]
    return { u, off: Math.hypot(...d.map((v, k) => v - u * n[k])) }
  }
  const tube = Array.from({ length: P.length / 3 }, (_, i) => at(i)).map(({ u, off }) => (off < WIDE && u > TAPER && u < SEAL ? u : null))
  for (let t = 0; t < I.length; t += 3) {
    const us = [0, 1, 2].map((k) => tube[I[t + k]] ?? null), known = us.filter((u) => u !== null)
    if (known.some((u) => u < CUT) && [0, 1, 2].some((k) => at(I[t + k]).u >= CUT)) I[t + 1] = I[t + 2] = I[t]
  }
  tube.forEach((u, i) => {
    if (u === null) return
    const heel = u < CUT, along = heel ? Math.min(u, TIP) : SEAL, wide = heel ? Math.max(0, 1 - (u - TAPER) / (TIP - TAPER)) : 0
    for (let k = 0; k < 3; k++) P[i * 3 + k] = HEEL[k] + along * n[k] + wide * (P[i * 3 + k] - HEEL[k] - u * n[k])
  })
}

/** The tail half as long again behind the hips, its stretch easing in. */
function longTail(P) {
  const START = -0.31, LONG = 0.35, MORE = 0.5 * LONG
  for (let i = 0; i < P.length; i += 3) {
    const u = (START - P[i]) / LONG
    if (u > 0) P[i] -= MORE * u ** 1.25
  }
}

/** Fenlure's own markings, brought out of a near-black map: pale jaw, throat and belly, brown patches down the back and over the brows, amber eyes. */
function fenlureColors(map) {
  const PALE = [172, 132, 92], BROWN = [112, 82, 56], RIM = [196, 154, 106], AMBER = [246, 160, 38], EMBER = [186, 84, 14]
  const EYES = [-1, 1].map((side) => ({ at: [0.405, 0.39, 0.116 * side], glint: [0.424, 0.404, 0.112 * side] }))
  const PATCHES = [[0.1, 0.05, 0.075, 0.035], [-0.03, -0.055, 0.065, 0.032], [-0.15, 0.045, 0.07, 0.03], [-0.28, -0.02, 0.06, 0.028], [-0.42, 0.01, 0.055, 0.022], [0.395, 0.066, 0.05, 0.026], [0.395, -0.066, 0.05, 0.026]]
  const { px } = map, was = Uint8Array.from(px), off = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
  eachTexel(map, (p) => p[1] < 0.5, (o, p) => {
    const [x, y, z] = p, light = 0.3 * was[o] + 0.59 * was[o + 1] + 0.11 * was[o + 2]
    const put = (c, k, shade = 1) => { for (let i = 0; i < 3; i++) px[o + i] = Math.round(mix(px[o + i], Math.min(255, c[i] * shade), k)) }
    for (let i = 0; i < 3; i++) px[o + i] = Math.min(255, Math.round(was[o + i] * [1.3, 1.2, 1.15][i] + 5))
    const low = x > 0.2 ? 1 - smooth(0.335, 0.35, y) : (1 - smooth(0.19, 0.23, y)) * (1 - 0.7 * smooth(0.13, 0.17, Math.abs(z)))
    put(PALE, low * smooth(27, 42, light), mix(0.82, 1.12, smooth(40, 75, light)))
    for (const [cx, cz, rx, rz] of PATCHES) if (y > (cx > 0.3 ? 0.42 : 0.2)) {
      const edge = 1 + 0.16 * Math.sin(5 * Math.atan2((z - cz) / rz, (x - cx) / rx) + cx * 40)
      put(BROWN, 1 - smooth(0.92, 1.02, Math.hypot((x - cx) / rx, (z - cz) / rz) / edge), mix(0.9, 1.1, smooth(12, 40, light)))
    }
    if (x < 0.3) return
    for (const eye of EYES) {
      const r = off(p, eye.at)
      if (r > 0.066) continue
      put(RIM, 1 - smooth(0.06, 0.064, r))
      put([14, 10, 8], 1 - smooth(0.05, 0.053, r))
      put(AMBER.map((c, i) => mix(EMBER[i], c, smooth(0.41, 0.37, y))), 1 - smooth(0.044, 0.047, r))
      put([10, 8, 8], 1 - smooth(0.024, 0.027, r))
      put([255, 250, 240], 1 - smooth(0.011, 0.014, off(p, eye.glint)))
    }
  })
}

const TOUCHES = {
  fenlure: { measure: tailOutline, shape: salamanderTail, paint: fenlureColors },
  gilamaw: { shape: (P, _, I) => { straightTail(P); freeSpur(P, I) } },
  gorgemaw: { shape: longTail },
  // The cracks in the shell came out near black: the concept's bright violet, keyed on the trace of it they kept.
  geodlet: {
    paint: ({ px }) => {
      for (let o = 0; o < px.length; o += 3) {
        const [r, g, b] = [px[o], px[o + 1], px[o + 2]]
        const k = smooth(0.14, 0.34, (Math.min(r, b) - g) / Math.max(r, b, 1))
        if (k) [150, 62, 255].forEach((c, i) => { px[o + i] = Math.round(mix(px[o + i], c, k)) })
      }
    },
  },
  // The highlight in each eye, up and toward the middle, and the grey smudges around it blacked out.
  glimmergrub: {
    paint: (map) => {
      const EYES = [-1, 1].map((side) => ({ at: [0.47, 0.212, 0.098 * side], dot: [0.47, 0.224, 0.09 * side] }))
      const off = (p, q) => Math.hypot(p[1] - q[1], p[2] - q[2])
      eachTexel(map, (p) => p[0] > 0.4 && EYES.some((e) => off(p, e.at) < 0.06), (o, p) => {
        for (const e of EYES) {
          if (p[0] < 0.4 || off(p, e.at) > 0.045) continue
          const white = 1 - smooth(0.0105, 0.0125, off(p, e.dot)), px = map.px
          const dark = Math.max(px[o], px[o + 1], px[o + 2]) < 70 && off(p, e.at) < 0.036
          for (let i = 0; i < 3; i++) px[o + i] = Math.round(mix(dark ? 14 : px[o + i], 245, white))
        }
      })
    },
  },
}

function canonical(P, { yaw, shift }, back = false) {
  const a = (yaw * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), out = new Float32Array(P.length)
  for (let i = 0; i < P.length; i += 3) {
    const [x, y, z] = back ? [P[i] - shift[0], P[i + 1] - shift[1], P[i + 2] - shift[2]] : [P[i], P[i + 1], P[i + 2]]
    const [tx, tz] = back ? [x * c - z * s, x * s + z * c] : [x * c + z * s, -x * s + z * c]
    out.set(back ? [tx, y, tz] : [tx + shift[0], y + shift[1], tz + shift[2]], i)
  }
  return out
}

function normals(P, I, keep, moved) {
  const sum = new Float64Array(P.length)
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3]
    const e = [0, 1, 2].map((k) => P[b + k] - P[a + k]), f = [0, 1, 2].map((k) => P[c + k] - P[a + k])
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]
    for (const v of [a, b, c]) for (let k = 0; k < 3; k++) sum[v + k] += n[k]
  }
  for (let i = 0; i < P.length; i += 3) {
    const l = Math.hypot(sum[i], sum[i + 1], sum[i + 2])
    if (moved(i) && l) for (let k = 0; k < 3; k++) keep[i + k] = sum[i + k] / l
  }
  return keep
}

/** `json`'s bufferView `view` replaced by `bytes`, every other view as it was. */
function replaceView(json, bin, view, bytes) {
  const parts = []
  let at = 0
  json.bufferViews.forEach((v, i) => {
    const data = i === view ? bytes : bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength)
    const pad = (4 - (at % 4)) % 4
    parts.push(Buffer.alloc(pad), data)
    v.byteOffset = at + pad
    v.byteLength = data.length
    at = v.byteOffset + data.length
  })
  parts.push(Buffer.alloc((4 - (at % 4)) % 4))
  const out = Buffer.concat(parts)
  json.buffers[0].byteLength = out.length
  return out
}

const id = process.argv[2], touch = TOUCHES[id]
if (!touch) throw new Error(`touch-mesh: name one of ${Object.keys(TOUCHES).join(', ')}`)
const dir = path.join(HERE, 'work', id, 'meshes')
const { frame } = JSON.parse(fs.readFileSync(path.join(HERE, 'rigs', `${id}.json`), 'utf8'))
let measured = null
for (const [from, to, dense] of [['0.glb', '1.glb', true], ['0-lod2.glb', '1-lod2.glb', false]]) {
  const glb = readGlb(path.join(dir, from)), { json } = glb
  let { bin } = glb
  const prim = json.meshes[0].primitives[0], I = readAccessor(json, bin, prim.indices)
  const P = canonical(readAccessor(json, bin, prim.attributes.POSITION), frame)
  if (touch.shape) {
    if (dense) measured = touch.measure?.(P)
    const was = P.slice()
    touch.shape(P, measured, I)
    writeAccessor(json, bin, prim.indices, I)
    const raw = canonical(P, frame, true), moved = (i) => was[i] !== P[i] || was[i + 1] !== P[i + 1] || was[i + 2] !== P[i + 2]
    writeAccessor(json, bin, prim.attributes.NORMAL, normals(raw, I, readAccessor(json, bin, prim.attributes.NORMAL), moved))
    writeAccessor(json, bin, prim.attributes.POSITION, raw)
    const acc = json.accessors[prim.attributes.POSITION], span = (fn, k) => { let m = raw[k]; for (let i = k; i < raw.length; i += 3) m = fn(m, raw[i]); return m }
    acc.min = [0, 1, 2].map((k) => span(Math.min, k))
    acc.max = [0, 1, 2].map((k) => span(Math.max, k))
  }
  if (touch.paint && dense) {
    const image = json.images[json.textures[json.materials[prim.material].pbrMetallicRoughness.baseColorTexture.index].extensions?.EXT_texture_webp?.source ?? 0]
    const view = json.bufferViews[image.bufferView], tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'touch-mesh-'))
    const src = path.join(tmp, 'in.webp'), raw = path.join(tmp, 'out.rgb'), webp = path.join(tmp, 'out.webp')
    fs.writeFileSync(src, bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength))
    const px = execFileSync('magick', [src, '-depth', '8', 'rgb:-'], { maxBuffer: 1 << 28 }), size = Math.sqrt(px.length / 3)
    if (!Number.isInteger(size)) throw new Error(`${id}: the colour map is not square`)
    touch.paint({ px, size, P, U: readAccessor(json, bin, prim.attributes.TEXCOORD_0), I })
    fs.writeFileSync(raw, px)
    execFileSync('magick', ['-size', `${size}x${size}`, '-depth', '8', `rgb:${raw}`, '-quality', '95', webp])
    bin = replaceView(json, bin, image.bufferView, fs.readFileSync(webp))
    fs.rmSync(tmp, { recursive: true })
  }
  writeGlb(path.join(dir, to), json, bin)
  console.log(`${id}: wrote meshes/${to}, ${Math.round(glbBuffer(json, bin).length / 1024)} KB`)
}
