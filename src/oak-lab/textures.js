import * as THREE from 'three'
import { mulberry32 } from '../sim/mathx.js'

// The foliage atlas, painted on a canvas: 2x2 tiles of TILE px. Tiles: clump, puff, dense, sprig.
// Transparent texels carry a mid green so mip levels bleed green, not black.

export const TILE = 256
export const ATLAS = TILE * 2
export const TILES = { clump: [0, 1], puff: [1, 1], dense: [0, 0], sprig: [1, 0] }
const INSET = 1.5 / ATLAS

/** UV rect [u0, v0, u1, v1] of a tile, inset so mips do not bleed across tiles. */
export function tileRect(name) {
  const [cx, cy] = TILES[name]
  return [cx / 2 + INSET, cy / 2 + INSET, (cx + 1) / 2 - INSET, (cy + 1) / 2 - INSET]
}

const GREENS = ['#1c3519', '#2a4720', '#395726', '#4a692d', '#5d7b34', '#728f3d']

function leaf(ctx, x, y, ang, size, color) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(ang)
  const N = 14
  const side = (sg) => {
    const pts = []
    for (let i = 0; i <= N; i++) {
      const t = i / N
      const lobes = 0.62 + 0.38 * Math.abs(Math.sin(t * Math.PI * 3.5))
      pts.push([t * size, sg * size * 0.36 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.85)), 0.9) * lobes])
    }
    return pts
  }
  const a = side(1), b = side(-1).reverse()
  ctx.beginPath()
  ctx.moveTo(0, 0)
  for (const [px, py] of a) ctx.lineTo(px, py)
  for (const [px, py] of b) ctx.lineTo(px, py)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  ctx.lineWidth = Math.max(1, size * 0.03)
  ctx.strokeStyle = 'rgba(20,40,12,0.55)'
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(size * 0.92, 0)
  ctx.strokeStyle = 'rgba(190,220,120,0.35)'
  ctx.lineWidth = Math.max(1, size * 0.04)
  ctx.stroke()
  ctx.restore()
}

/**
 * Leaves scattered in a region, darkest and lowest first so the sunlit tops overlap the shaded ones.
 * `region(rng)` returns [x, y, outwardAngle, depth01] or null to reject.
 */
function scatter(ctx, ox, oy, rng, count, size, region) {
  const items = []
  while (items.length < count) {
    const r = region(rng)
    if (r) items.push(r)
  }
  items.sort((a, b) => a[3] - b[3])
  for (const [x, y, ang, d] of items) {
    const g = Math.min(GREENS.length - 1, Math.floor(d * GREENS.length * (0.85 + rng() * 0.3)))
    leaf(ctx, ox + x, oy + y, ang + (rng() - 0.5) * 1.4, size * (0.8 + rng() * 0.5), GREENS[g])
  }
}

export function makeFoliageAtlas() {
  const c = document.createElement('canvas')
  c.width = c.height = ATLAS
  const ctx = c.getContext('2d')
  const rng = mulberry32(4242)
  const T = TILE
  // Canvas y is down; tile cy=1 is the top row in texture space, so it is drawn in the top half.
  const origin = (name) => { const [cx, cy] = TILES[name]; return [cx * T, (1 - cy) * T] }

  // clump: a round leafy bunch with a ragged edge, leaves radiating from a centre.
  {
    const [ox, oy] = origin('clump')
    scatter(ctx, ox, oy, rng, 260, 34, (r) => {
      const a = r() * Math.PI * 2, d = Math.pow(r(), 0.6)
      const rad = T * 0.31 * (0.9 + 0.1 * Math.sin(a * 5 + 1))
      const x = T / 2 + Math.cos(a) * rad * d, y = T / 2 + Math.sin(a) * rad * d
      return [x, y, a + (r() - 0.5) * 3.5, 1 - d * 0.6 - (y - T / 2) / T * 0.8 + r() * 0.15]
    })
  }
  // puff: larger and denser, for camera-facing billboards; shaded from the bottom up.
  {
    const [ox, oy] = origin('puff')
    scatter(ctx, ox, oy, rng, 420, 32, (r) => {
      const a = r() * Math.PI * 2, d = Math.pow(r(), 0.5)
      const rad = T * 0.33 * (0.88 + 0.12 * Math.sin(a * 4 + 2) + 0.06 * Math.sin(a * 9))
      const x = T / 2 + Math.cos(a) * rad * d, y = T / 2 + Math.sin(a) * rad * d * 0.9
      return [x, y, a + (r() - 0.5) * 3.5, 0.1 + 0.6 * (1 - y / T) + 0.3 * r()]
    })
  }
  // dense: edge to edge leaves with a few holes, for shell lobes.
  {
    const [ox, oy] = origin('dense')
    scatter(ctx, ox, oy, rng, 520, 34, (r) => {
      const x = r() * T, y = r() * T
      if (Math.sin(x * 0.05 + y * 0.03) * Math.cos(y * 0.047 - x * 0.02) > 0.78) return null
      return [x, y, r() * 6.28, r()]
    })
  }
  // sprig: a twig running up the tile with leaves along it.
  {
    const [ox, oy] = origin('sprig')
    ctx.strokeStyle = '#4a3622'
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.moveTo(ox + T * 0.5, oy + T)
    ctx.quadraticCurveTo(ox + T * 0.45, oy + T * 0.5, ox + T * 0.52, oy + T * 0.05)
    ctx.stroke()
    scatter(ctx, ox, oy, rng, 90, 40, (r) => {
      const t = r()
      const y = T * 0.96 - t * T * 0.9
      const sg = r() < 0.5 ? -1 : 1
      return [T * 0.5 + sg * T * 0.05, y, -Math.PI / 2 + sg * (0.9 - t * 0.4) + (r() - 0.5) * 0.5, 0.15 + t * 0.6 + r() * 0.25]
    })
  }

  const img = ctx.getImageData(0, 0, ATLAS, ATLAS)
  for (let i = 0; i < img.data.length; i += 4) {
    if (img.data[i + 3] < 12) { img.data[i] = 70; img.data[i + 1] = 110; img.data[i + 2] = 46 }
  }
  ctx.putImageData(img, 0, 0)

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  tex.generateMipmaps = true
  tex.minFilter = THREE.LinearMipmapLinearFilter
  return tex
}

export function loadTexture(url) {
  const t = new THREE.TextureLoader().load(url)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 4
  return t
}
