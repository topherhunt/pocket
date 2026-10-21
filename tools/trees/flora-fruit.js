/**
 * Hanging fruit as cards that turn about their vertical axis to face the camera, dotted over a
 * crown's leaf faces and weighted to hang mostly from its underside. Each card is an opaque ellipse, so the silhouette is geometry
 * and the crown pays no alpha test. The picture is drawn in code; `paintTier` folds the cards into the tree's
 * own mesh as its last, unlit layer, so the fruit glows and costs no draw of its own.
 */

import * as THREE from 'three'
import { LEAF, classifyTier } from './flora-paint.js'

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A lantern fruit: amber core, orange rind with dark ribs, a dark stem cap at the top. */
function fruitTexture(size = 64) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  const body = g.createRadialGradient(size * 0.45, size * 0.55, size * 0.05, size / 2, size / 2, size * 0.6)
  body.addColorStop(0, '#fff2a8')
  body.addColorStop(0.45, '#ffb02e')
  body.addColorStop(1, '#b84a10')
  g.fillStyle = body
  g.fillRect(0, 0, size, size)
  g.strokeStyle = 'rgba(120, 40, 5, 0.55)'
  g.lineWidth = size / 32
  for (const x of [-0.28, 0, 0.28]) {
    g.beginPath()
    g.moveTo(size / 2, size * 0.04)
    g.quadraticCurveTo(size * (0.5 + x * 1.5), size / 2, size / 2, size * 0.96)
    g.stroke()
  }
  g.fillStyle = '#3b2a14'
  g.fillRect(size * 0.4, 0, size * 0.2, size * 0.1)
  return c
}

/**
 * @param scene    a loaded remesh tier with a baked map (gltf.scene)
 * @param heightM  the plant's true height
 * @param count    fruit per tree
 * @param sizeM    [width, height] of one fruit in metres
 * @returns { positions, uv, offset (per corner, `layerMaterial` cards), count, image }: triangles in the tier's model space
 */
export function fruitCards(scene, { heightM, count = 40, sizeM = [0.16, 0.22], seed = 1 }) {
  const { positions, normals, faceSlot, height, count: n } = classifyTier(scene)
  const toModel = height / heightM
  const [w, h] = sizeM.map((m) => m * toModel)

  // Leaf faces by area, the underside three times over and the top a quarter: fruit hangs, it doesn't perch.
  const faces = [], weights = []
  let total = 0
  for (let f = 0; f < n; f++) {
    if (faceSlot[f] !== LEAF) continue
    const ny = (normals[f * 9 + 1] + normals[f * 9 + 4] + normals[f * 9 + 7]) / 3
    const a = f * 9
    const e1 = [0, 1, 2].map((k) => positions[a + 3 + k] - positions[a + k])
    const e2 = [0, 1, 2].map((k) => positions[a + 6 + k] - positions[a + k])
    const area = Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2
    total += area * (ny < -0.2 ? 3 : ny > 0.4 ? 0.25 : 1)
    faces.push(f)
    weights.push(total)
  }
  if (!faces.length) throw new Error('no leaf faces to hang fruit on')

  const rand = mulberry32(seed)
  // A card's corners sit on its vertical axis; `offset` carries the horizontal, which the shader turns to the camera.
  const ellipse = new THREE.CircleGeometry(0.5, 10).scale(w, h, 1).translate(0, -h / 2, 0).toNonIndexed()
  const ep = ellipse.attributes.position.array, eu = ellipse.attributes.uv.array, k = ep.length / 3
  const cardPos = new Float32Array(count * k * 3), uv = new Float32Array(count * k * 2), offset = new Float32Array(count * k)
  for (let i = 0; i < count; i++) {
    const pick = rand() * total
    let lo = 0, hi = weights.length - 1
    while (lo < hi) { const mid = (lo + hi) >> 1; weights[mid] < pick ? (lo = mid + 1) : (hi = mid) }
    const f = faces[lo], a = f * 9
    // A random point on the face, pushed out along its normal so the card clears the leaves.
    let r1 = rand(), r2 = rand()
    if (r1 + r2 > 1) { r1 = 1 - r1; r2 = 1 - r2 }
    const p = [0, 1, 2].map((k) => positions[a + k] + (positions[a + 3 + k] - positions[a + k]) * r1 + (positions[a + 6 + k] - positions[a + k]) * r2)
    const nn = [0, 1, 2].map((k) => (normals[a + k] + normals[a + 3 + k] + normals[a + 6 + k]) / 3)
    const at = p.map((x, j) => x + nn[j] * w * 0.6), s = 0.8 + rand() * 0.4
    for (let c = 0; c < k; c++) {
      cardPos.set([at[0], at[1] + ep[c * 3 + 1] * s, at[2]], (i * k + c) * 3)
      offset[i * k + c] = ep[c * 3] * s
      uv.set([eu[c * 2], 1 - eu[c * 2 + 1]], (i * k + c) * 2)
    }
  }
  return { positions: cardPos, uv, offset, count, image: fruitTexture() }
}
