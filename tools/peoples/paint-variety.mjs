// ---------------------------------------------------------------------------
// Paints a people mesh's variety atlas, public/creatures/<id>.vary.webp, and its
// <id>.vary.json, from the shipped <id>.glb and <id>.webp (design/pocket/peoples/
// variety.md has the layout and the shader's reading).
//
//   node tools/peoples/paint-variety.mjs [id ...]
//
// The atlas is COLUMNS tiles side by side, each the colour atlas's layout at
// half size: column 0 is the region mask (tribes-game recolor.ts's code: red
// skin, green hair, blue cloth, yellow accent, black kept), columns 1..6 the
// skin layers (RGB overlay colour, alpha strength). Regions come from the colour
// atlas's own clusters and the bone and height behind each texel; the layers are
// drawn in body space (uvbake.mjs), so a beard lands on the jaw whatever the
// island layout, on every tier alike. No generated art: all of it is code.
// ---------------------------------------------------------------------------

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { magick } from '../tripo-pack.mjs'
import { CREATURES_DIR, bakeTexels, readAtlas, readTiers } from './uvbake.mjs'
import { PEOPLES } from '../creatures/ship-biped.mjs'

export const LAYERS = ['grime', 'freckles', 'tattoo', 'wear', 'beard', 'elder']
const COLUMNS = LAYERS.length + 1
const SCALE = 0.5

const fract = (x) => x - Math.floor(x)
const hash3 = (x, y, z, s = 0) => fract(Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + s * 19.19) * 43758.5453)
function noise3(x, y, z, s = 0) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z)
  const fx = x - ix, fy = y - iy, fz = z - iz
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz)
  const c = (a, b, d) => hash3(ix + a, iy + b, iz + d, s)
  const l = (p, q, t) => p + (q - p) * t
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w)
}
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)

const KEPT = 0, SKIN = 1, HAIR = 2, CLOTH = 3, ACCENT = 4

/** HSV of 0-255 channels. */
function hsv(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn
  let h = 0
  if (d > 0) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: h * 60, s: mx ? d / mx : 0, v: mx / 255 }
}

// Region rules by people: (colour, body height 0..1, joint name, normal) -> region. The humans' texture is orange skin, near-black hair, pale cloth and brown leather; each nonhuman people names what its skin is.
const BARE = /^(Hand|Wrist|Head|Neck|Toe|Ankle)/
const RULES = {
  human: ({ h, s, v }, y, bone) => {
    if (v < 0.07) return KEPT
    if (y > 0.8 && v < 0.24 && bone === 'Head') return HAIR
    if (s >= 0.6 && v >= 0.33 && h > 12 && h < 40) return SKIN
    if (s < 0.47 && v > 0.3) return CLOTH
    return ACCENT
  },
}
const OTHER = {
  // Fur, scales, feathers and the like: the commonest chroma family is the skin, the near-black the hair, the lightest low-chroma the cloth.
  generic: ({ h, s, v }, y, bone) => (v < 0.07 ? KEPT : v < 0.2 ? HAIR : s < 0.3 && v > 0.4 ? CLOTH : s >= 0.3 && v >= 0.33 ? SKIN : ACCENT),
}
const ruleOf = (id) => (id.startsWith('human-') ? RULES.human : OTHER.generic)

/** The region mask, a colour per texel in tribes-game's code, and each region's mean linear luma and mean sRGB colour (hex). */
function paintMask(id, tiers, atlas, texels, joints, ymin, ymax) {
  const { W, H, pos, bone, filled } = texels
  const rule = ruleOf(id)
  const region = new Uint8Array(W * H)
  const sums = [0, 0, 0, 0, 0], counts = [0, 0, 0, 0, 0]
  const rgb = [0, 1, 2, 3, 4].map(() => [0, 0, 0])
  for (let o = 0; o < W * H; o++) {
    if (!filled[o]) continue
    const x = o % W, y = (o / W) | 0
    const ax = Math.min(atlas.width - 1, Math.round((x + 0.5) / SCALE - 0.5)), ay = Math.min(atlas.height - 1, Math.round((y + 0.5) / SCALE - 0.5))
    const a = (ay * atlas.width + ax) * 4
    const r = atlas.data[a], g = atlas.data[a + 1], b = atlas.data[a + 2]
    const yn = (pos[o * 3 + 1] - ymin) / (ymax - ymin)
    let reg = rule(hsv(r, g, b), yn, joints[bone[o]])
    // A hand or head texel the colour rule took for cloth is skin.
    if (reg === CLOTH && BARE.test(joints[bone[o]]) && !joints[bone[o]].startsWith('Head')) reg = SKIN
    region[o] = reg
    const l = 0.2126 * toLinear(r / 255) + 0.7152 * toLinear(g / 255) + 0.0722 * toLinear(b / 255)
    sums[reg] += l
    rgb[reg][0] += r; rgb[reg][1] += g; rgb[reg][2] += b
    counts[reg]++
  }
  // Single stray texels take the majority of their neighbours, so a mask edge is a clean line.
  const smooth = new Uint8Array(region)
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const o = y * W + x
      if (!filled[o]) continue
      const votes = [0, 0, 0, 0, 0]
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (filled[o + dy * W + dx]) votes[region[o + dy * W + dx]]++
      let best = region[o]
      for (let k = 0; k < 5; k++) if (votes[k] > votes[best] + 2) best = k
      smooth[o] = best
    }
  }
  const luma = [1, 2, 3, 4].map((k) => (counts[k] ? sums[k] / counts[k] : 1))
  const color = [1, 2, 3, 4].map((k) => (counts[k] ? (Math.round(rgb[k][0] / counts[k]) << 16) | (Math.round(rgb[k][1] / counts[k]) << 8) | Math.round(rgb[k][2] / counts[k]) : 0x808080))
  return { region: smooth, luma, color }
}

const MASK_RGB = [[0, 0, 0], [255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 0]]

/** Fills texels no triangle reaches from the nearest filled one, `px` pixels out, so a linear fetch at an island edge never reads the empty. */
function dilate(buf, filled, W, H, px) {
  let known = Uint8Array.from(filled, (f) => (f ? 1 : 0))
  for (let pass = 0; pass < px; pass++) {
    const next = new Uint8Array(known)
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const o = y * W + x
        if (known[o]) continue
        for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const nx = x + dx, ny = y + dy
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || !known[ny * W + nx]) continue
          for (let c = 0; c < 4; c++) buf[o * 4 + c] = buf[(ny * W + nx) * 4 + c]
          next[o] = 1
          break
        }
      }
    }
    known = next
  }
}

// --- the skin layers: (point, normal, joint, region, height 0..1) -> [r, g, b, a] in 0..1 ---------------------------

const clamp01 = (x) => Math.max(0, Math.min(1, x))
const isArm = /^(Shoulder|Elbow|Clavicle)/
const isForearm = /^(Elbow|Wrist|Hand)/
const isLeg = /^(Hip|Knee|Ankle|Toe)/

function layerPaint(layer, ctx) {
  const { p, n, bone, region, y, face, id } = ctx
  const male = id.endsWith('male-a') && !id.includes('female') || id === 'windsworn-male-a'
  switch (layer) {
    case 'grime': {
      // Dust climbing from the ground, soot on the hands and forearms, blotches on cloth.
      const low = clamp01(1 - y / 0.42)
      const hands = isForearm.test(bone) ? 0.5 : 0
      const blot = noise3(p[0] * 22, p[1] * 22, p[2] * 22, 1) * 0.6 + noise3(p[0] * 60, p[1] * 60, p[2] * 60, 2) * 0.4
      const a = clamp01((low * 0.9 + hands + (region === CLOTH ? 0.15 : 0)) * (blot * 1.6 - 0.35))
      return [0.09, 0.07, 0.05, a * 0.85]
    }
    case 'freckles': {
      if (!face.cheeks && !(isArm.test(bone) && n[1] > 0.3)) return [0, 0, 0, 0]
      const cell = 70
      const gx = Math.floor(p[0] * cell), gy = Math.floor(p[1] * cell), gz = Math.floor(p[2] * cell)
      const hit = hash3(gx, gy, gz, 5) > (face.cheeks ? 0.8 : 0.9)
      const d = Math.hypot(fract(p[0] * cell) - 0.5, fract(p[1] * cell) - 0.5, fract(p[2] * cell) - 0.5)
      return hit && d < 0.42 && region === SKIN ? [0.32, 0.16, 0.07, 0.75] : [0, 0, 0, 0]
    }
    case 'tattoo': {
      // Banded sleeves on the upper arms and a ring of ticks at the brow; ink blue-black.
      if (region !== SKIN && region !== CLOTH && region !== ACCENT) return [0, 0, 0, 0]
      const band = isArm.test(bone) && !bone.startsWith('Clavicle') ? (fract(p[1] * 26) < 0.28 || fract(p[1] * 26 + 0.5) < 0.06 ? 1 : 0) : 0
      const brow = face.brow && fract(p[2] * 60) < 0.35 ? 1 : 0
      return band || brow ? [0.08, 0.1, 0.22, region === SKIN ? 0.85 : 0] : [0, 0, 0, 0]
    }
    case 'wear': {
      // Patches and fraying on cloth and leather: cells of lighter or darker cloth, a few holes.
      if (region !== CLOTH && region !== ACCENT) return [0, 0, 0, 0]
      const c = 16
      const gx = Math.floor(p[0] * c), gy = Math.floor(p[1] * c), gz = Math.floor(p[2] * c)
      const r = hash3(gx, gy, gz, 9)
      const inside = Math.min(fract(p[0] * c), 1 - fract(p[0] * c), fract(p[1] * c), 1 - fract(p[1] * c), fract(p[2] * c), 1 - fract(p[2] * c))
      if (r > 0.82 && inside > 0.08) { const tone = 0.35 + 0.5 * hash3(gx, gy, gz, 11); return [tone, tone * 0.86, tone * 0.66, 0.8] }
      if (r > 0.78 && inside < 0.08) return [0.1, 0.07, 0.05, 0.7]
      const wornA = noise3(p[0] * 40, p[1] * 40, p[2] * 40, 3) > 0.74 ? 0.5 : 0
      return wornA ? [0.12, 0.09, 0.06, wornA] : [0, 0, 0, 0]
    }
    case 'beard': {
      if (!male || !face.jaw) return [0, 0, 0, 0]
      // Grey texels are the hair colour at that brightness (the shader's rule), so a beard greys and reddens with the head.
      const fuzz = noise3(p[0] * 90, p[1] * 90, p[2] * 90, 4)
      return fuzz > 0.28 ? [0.7 + 0.3 * fuzz, 0.7 + 0.3 * fuzz, 0.7 + 0.3 * fuzz, 0.92] : [0, 0, 0, 0]
    }
    case 'elder': {
      // Wrinkles across the brow and cheeks, the eyes taken violet, and on a man a full beard in the hair's colour.
      if (face.eye) return [0.62, 0.2, 1, 1]
      if (male && face.jaw) {
        const fuzz = noise3(p[0] * 90, p[1] * 90, p[2] * 90, 4)
        if (fuzz > 0.18) return [0.7 + 0.3 * fuzz, 0.7 + 0.3 * fuzz, 0.7 + 0.3 * fuzz, 0.95]
      }
      if (!face.face || region !== SKIN) return [0, 0, 0, 0]
      const line = fract(p[1] * 140 + noise3(p[0] * 30, p[1] * 30, p[2] * 30, 6) * 0.9) < 0.14
      return line ? [0.2, 0.1, 0.06, 0.55] : [0, 0, 0, 0]
    }
  }
  throw new Error(`no painter for the ${layer} layer`)
}

/** Where on the face a texel is: the head's front half, sliced by height and side. `hr` is the head's rest box. */
function faceOf(p, n, bone, y, head, region, darkest) {
  const none = { face: false, cheeks: false, jaw: false, brow: false, eye: false }
  if (bone !== 'Head' && bone !== 'Neck') return none
  const dx = p[0] - head.cx, dz = p[2] - head.cz
  const front = n[0] > 0.25 && dx > head.depth * 0.05
  if (!front) return none
  const t = (p[1] - head.y0) / (head.y1 - head.y0)
  const face = t > 0.05 && t < 0.85
  return {
    face,
    cheeks: face && t > 0.3 && t < 0.62 && Math.abs(dz) > head.width * 0.08,
    jaw: t < 0.5 && t > 0.0 && Math.abs(dz) < head.width * 0.5,
    brow: face && t > 0.62 && t < 0.72,
    eye: darkest && t > 0.4 && t < 0.78,
  }
}

function paintLayers(id, texels, atlas, joints, region, ymin, ymax, head) {
  const { W, H, pos, nor, bone, filled } = texels
  const cols = LAYERS.map(() => new Uint8Array(W * H * 4))
  for (let o = 0; o < W * H; o++) {
    if (!filled[o]) continue
    const p = [pos[o * 3], pos[o * 3 + 1], pos[o * 3 + 2]]
    const n = [nor[o * 3], nor[o * 3 + 1], nor[o * 3 + 2]]
    const x = o % W, yy = (o / W) | 0
    const ax = Math.min(atlas.width - 1, Math.round((x + 0.5) / SCALE - 0.5)), ay = Math.min(atlas.height - 1, Math.round((yy + 0.5) / SCALE - 0.5))
    const a = (ay * atlas.width + ax) * 4
    const darkest = Math.max(atlas.data[a], atlas.data[a + 1], atlas.data[a + 2]) < 40
    const y = (p[1] - ymin) / (ymax - ymin)
    const ctx = { p, n, bone: joints[bone[o]], region: region[o], y, id, face: faceOf(p, n, joints[bone[o]], y, head, region[o], darkest) }
    LAYERS.forEach((name, k) => {
      const c = layerPaint(name, ctx)
      for (let q = 0; q < 3; q++) cols[k][o * 4 + q] = Math.round(clamp01(c[q]) * 255)
      cols[k][o * 4 + 3] = Math.round(clamp01(c[3]) * 255)
    })
  }
  return cols
}

/** The head's box in the top tier: the vertices skinned mostly to the Head joint. */
function headBox(top, joints) {
  const hi = joints.indexOf('Head')
  const lo = [Infinity, Infinity, Infinity], up = [-Infinity, -Infinity, -Infinity]
  for (let v = 0; v < top.positions.length / 3; v++) {
    let w = 0
    for (let q = 0; q < 4; q++) if (top.joints[v * 4 + q] === hi) w += top.weights[v * 4 + q]
    if (w < 0.6) continue
    for (let d = 0; d < 3; d++) { lo[d] = Math.min(lo[d], top.positions[v * 3 + d]); up[d] = Math.max(up[d], top.positions[v * 3 + d]) }
  }
  if (!isFinite(lo[0])) throw new Error('no head vertices')
  return { cx: (lo[0] + up[0]) / 2, cz: (lo[2] + up[2]) / 2, y0: lo[1], y1: up[1], depth: up[0] - lo[0], width: up[2] - lo[2] }
}

export function paintVariety(id) {
  const { tiers, joints, extras } = readTiers(id)
  const atlas = readAtlas(id)
  const texels = bakeTexels(tiers, atlas.width, atlas.height, SCALE)
  const { W, H, pos, filled } = texels
  let ymin = Infinity, ymax = -Infinity
  for (let i = 1; i < tiers[0].positions.length; i += 3) { ymin = Math.min(ymin, tiers[0].positions[i]); ymax = Math.max(ymax, tiers[0].positions[i]) }
  const head = headBox(tiers[0], joints)
  const { region, luma, color } = paintMask(id, tiers, atlas, texels, joints, ymin, ymax)

  const maskBuf = new Uint8Array(W * H * 4)
  for (let o = 0; o < W * H; o++) {
    const c = MASK_RGB[region[o]]
    maskBuf[o * 4] = c[0]; maskBuf[o * 4 + 1] = c[1]; maskBuf[o * 4 + 2] = c[2]; maskBuf[o * 4 + 3] = 255
  }
  dilate(maskBuf, filled, W, H, 3)
  const layers = paintLayers(id, texels, atlas, joints, region, ymin, ymax, head)
  for (const l of layers) dilate(l, filled, W, H, 2)

  // The columns side by side, row by row.
  const out = Buffer.alloc(W * COLUMNS * H * 4)
  const cols = [maskBuf, ...layers]
  for (let y = 0; y < H; y++) for (let c = 0; c < COLUMNS; c++) Buffer.from(cols[c].buffer, y * W * 4, W * 4).copy(out, (y * COLUMNS * W + c * W) * 4)
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paint-vary-'))
  try {
    const raw = path.join(dir, 'vary.rgba')
    fs.writeFileSync(raw, out)
    magick(['-size', `${W * COLUMNS}x${H}`, '-depth', '8', `rgba:${raw}`, '-define', 'webp:lossless=true', '-define', 'webp:exact=true', path.join(CREATURES_DIR, `${id}.vary.webp`)])
    if (process.env.VARY_DEBUG) magick(['-size', `${W * COLUMNS}x${H}`, '-depth', '8', `rgba:${raw}`, path.join(process.env.VARY_DEBUG, `${id}.vary.png`)])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
  const counts = [0, 0, 0, 0, 0]
  for (let o = 0; o < W * H; o++) if (filled[o]) counts[region[o]]++
  const meta = { id, columns: COLUMNS, layers: LAYERS, tile: [W, H], regionLuma: luma.map((l) => +l.toFixed(4)), regionColor: color, regionTexels: counts.slice(1) }
  fs.writeFileSync(path.join(CREATURES_DIR, `${id}.vary.json`), `${JSON.stringify(meta)}\n`)
  console.log(`vary ${id}: ${W * COLUMNS}x${H}, region texels skin/hair/cloth/accent ${counts.slice(1).join('/')}, luma ${meta.regionLuma.join('/')}`)
  return meta
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const wanted = process.argv.slice(2)
  for (const id of wanted.length ? wanted : PEOPLES) paintVariety(id)
}
