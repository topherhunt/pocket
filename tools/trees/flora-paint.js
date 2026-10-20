/**
 * Repaints a remeshed flora tier with tiling bark and leaf textures (design/pocket/flora/species.md,
 * "Tiled trees"). Faces split by the hue of the TRELLIS bake, UVs come from src/mesh/paint.js
 * projection, and the bake's luminance survives as a vertex colour that darkens the shadowed bark.
 * Runs in the browser on a loaded glTF scene; the review page is tmp/flora-review.html.
 */

import * as THREE from 'three'
import { buildFaceAdjacency, projectUvs, unweld } from '../../src/mesh/paint.js'

export const BARK = 0
export const LEAF = 1

/** The one textured mesh of a remesh tier, flattened to world space. Throws on anything else. */
function readTier(scene) {
  const meshes = []
  scene.updateMatrixWorld(true)
  scene.traverse((o) => { if (o.isMesh) meshes.push(o) })
  if (meshes.length !== 1) throw new Error(`expected one mesh in the tier, got ${meshes.length}`)
  const [mesh] = meshes
  const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)
  const map = mesh.material.map
  if (!map || !g.attributes.uv) throw new Error('tier has no baked map or uv to classify by')
  return { geometry: g, image: map.image }
}

/**
 * The bake as blurred RGB pixels, so one sample reads a patch, not a single texel's noise. glTF
 * textures are not flipped, so uv (0,0) is the image's top-left pixel.
 */
function bakePixels(image, size = 256, blurPx = 2) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  ctx.filter = `blur(${blurPx}px)`
  ctx.drawImage(image, 0, 0, size, size)
  const data = ctx.getImageData(0, 0, size, size).data
  return (u, v) => {
    const x = Math.min(size - 1, Math.max(0, Math.floor((u - Math.floor(u)) * size)))
    const y = Math.min(size - 1, Math.max(0, Math.floor((v - Math.floor(v)) * size)))
    const i = (y * size + x) * 4
    return [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255]
  }
}

const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b
// Leaf is a green that clearly beats red and blue; the grey-green moss on the bark does not.
const isLeaf = ([r, g, b]) => g > r * 1.12 && g > b * 1.08 && g - Math.min(r, b) > 0.05

/**
 * @param scene     a loaded remesh tier (gltf.scene)
 * @param heightM   the plant's true height, so tile sizes are metres on any model scale
 * @param bark/leaf { map: THREE.Texture, tileMetres }
 * @param contrast  exponent on the bake's relative luminance: 0 keeps the bark flat, higher deepens hollows
 * @param tone      multiplier on all bark, matching the pale tile to the bake's darker wood
 */
export function paintTier(scene, { heightM, bark, leaf, contrast = 1.5, tone = 0.8, floor = 0.15, smoothPasses = 2 }) {
  const { geometry, image } = readTier(scene)
  geometry.computeBoundingBox()
  const toMetres = heightM / (geometry.boundingBox.max.y - geometry.boundingBox.min.y)

  const idx = geometry.index ? geometry.index.array : null
  const pos = geometry.attributes.position.array
  const uvIn = geometry.attributes.uv.array
  const welded = unweld({ positions: pos, normals: geometry.attributes.normal?.array, indices: idx })
  const n = welded.positions.length / 9
  const corner = (f, j) => (idx ? idx[f * 3 + j] : f * 3 + j)
  const sample = bakePixels(image)

  // Per face: class by the mean colour of its corners; per corner: luminance for the shade.
  const faceSlot = new Int32Array(n)
  const lum = new Float32Array(n * 3)
  for (let f = 0; f < n; f++) {
    const mean = [0, 0, 0]
    for (let j = 0; j < 3; j++) {
      const v = corner(f, j)
      const rgb = sample(uvIn[v * 2], uvIn[v * 2 + 1])
      lum[f * 3 + j] = luma(rgb)
      for (let k = 0; k < 3; k++) mean[k] += rgb[k] / 3
    }
    faceSlot[f] = isLeaf(mean) ? LEAF : BARK
  }

  // Majority vote over edge neighbours clears single-face speckle at the crown's edge.
  const { neighbours } = buildFaceAdjacency(welded.positions)
  for (let p = 0; p < smoothPasses; p++) {
    const prev = faceSlot.slice()
    for (let f = 0; f < n; f++) {
      let leafVotes = 0, barkVotes = 0
      for (let j = 0; j < 3; j++) {
        const nb = neighbours[f * 3 + j]
        if (nb >= 0) prev[nb] === LEAF ? leafVotes++ : barkVotes++
      }
      if (leafVotes >= 2) faceSlot[f] = LEAF
      else if (barkVotes >= 2) faceSlot[f] = BARK
    }
  }

  // Shade is luminance relative to a bright-but-not-highlight bark texel, so only hollows darken.
  const barkLum = []
  for (let f = 0; f < n; f++) if (faceSlot[f] === BARK) for (let j = 0; j < 3; j++) barkLum.push(lum[f * 3 + j])
  if (!barkLum.length) throw new Error('no bark faces: the leaf test took the whole tier')
  barkLum.sort((a, b) => a - b)
  const ref = barkLum[Math.floor(barkLum.length * 0.8)]
  const colors = new Float32Array(n * 9).fill(1)
  for (let f = 0; f < n; f++) {
    if (faceSlot[f] !== BARK) continue
    for (let j = 0; j < 3; j++) {
      const s = tone * Math.max(floor, Math.min(1, lum[f * 3 + j] / ref) ** contrast)
      colors.fill(s, (f * 3 + j) * 3, (f * 3 + j) * 3 + 3)
    }
  }

  const metresPos = welded.positions.map((x) => x * toMetres)
  const { uvProj } = projectUvs(metresPos, faceSlot, [
    { projection: 'planar', tileMetres: bark.tileMetres },
    { projection: 'planar', tileMetres: leaf.tileMetres },
  ])

  // Faces sorted into one group per slot, so each material draws a contiguous range.
  const order = [...Array(n).keys()].sort((a, b) => faceSlot[a] - faceSlot[b])
  const out = new THREE.BufferGeometry()
  const pick = (src, w) => {
    const dst = new Float32Array(n * 3 * w)
    order.forEach((f, i) => dst.set(src.subarray(f * 3 * w, (f + 1) * 3 * w), i * 3 * w))
    return dst
  }
  out.setAttribute('position', new THREE.BufferAttribute(pick(welded.positions, 3), 3))
  out.setAttribute('normal', new THREE.BufferAttribute(pick(welded.normals, 3), 3))
  out.setAttribute('uv', new THREE.BufferAttribute(pick(uvProj, 2), 2))
  out.setAttribute('color', new THREE.BufferAttribute(pick(colors, 3), 3))
  const barkFaces = order.findIndex((f) => faceSlot[f] === LEAF)
  const split = barkFaces < 0 ? n : barkFaces
  out.addGroup(0, split * 3, BARK)
  out.addGroup(split * 3, (n - split) * 3, LEAF)

  const material = (map) => {
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.colorSpace = THREE.SRGBColorSpace
    return new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.9 })
  }
  const mesh = new THREE.Mesh(out, [material(bark.map), material(leaf.map)])
  const group = new THREE.Group()
  group.add(mesh)
  return { object: group, faces: { bark: split, leaf: n - split } }
}
