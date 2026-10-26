/**
 * Repaints a remeshed flora tier with tiling bark and leaf textures (design/pocket/flora/species.md,
 * "First mesh pass"). Faces split by the hue of the TRELLIS bake; bark wraps its local limb axis so
 * the grain follows every root and branch, leaves take src/mesh/paint.js planar projection, and the
 * bake's luminance and an occlusion pass survive as vertex colour. Runs in the browser on a loaded
 * glTF scene; the review page is tmp/flora-review.html.
 */

import * as THREE from 'three'
import { buildFaceAdjacency, faceFrames, projectUvs, unweld } from '../../src/mesh/paint.js'
import { foliageBlob } from './flora-foliage.js'

export const BARK = 0
export const LEAF = 1

/**
 * One material, so one draw, the way the engine's prop material does it (src/material.js): every
 * texture is a 128 px layer of one array, and the per-vertex `texLayer` picks the layer. `sources` are
 * drawables (images, canvases), resized to the layer size. Double-sided, but the first `oneSided`
 * layers (bark) drop their back faces as single-sided would, and layers from `unlitFrom` on draw unlit.
 * Layers from `shellFrom` on light by their authored normal from either side, as the engine's prop
 * material lights every layer (src/material.js, "BOTH SIDES OF A CUTOUT").
 * `cards`: vertices with a nonzero `offset` attribute are vertical cards that yaw to face the camera,
 * `offset` being the corner's signed half width.
 */
export const LAYER_PX = 128
export function layerMaterial(sources, { oneSided = 1, cards = false, unlitFrom = sources.length, shellFrom = sources.length } = {}) {
  const data = new Uint8Array(LAYER_PX * LAYER_PX * 4 * sources.length)
  const c = document.createElement('canvas')
  c.width = c.height = LAYER_PX
  const ctx = c.getContext('2d', { willReadFrequently: true })
  sources.forEach((src, i) => {
    ctx.clearRect(0, 0, LAYER_PX, LAYER_PX)
    ctx.drawImage(src, 0, 0, LAYER_PX, LAYER_PX)
    data.set(ctx.getImageData(0, 0, LAYER_PX, LAYER_PX).data, i * LAYER_PX * LAYER_PX * 4)
  })
  const array = new THREE.DataArrayTexture(data, LAYER_PX, LAYER_PX, sources.length)
  array.wrapS = array.wrapT = THREE.RepeatWrapping
  array.magFilter = THREE.LinearFilter
  array.minFilter = THREE.LinearMipmapLinearFilter
  array.generateMipmaps = true
  array.colorSpace = THREE.SRGBColorSpace
  array.needsUpdate = true
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide })
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFlora = { value: array }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float texLayer;\nvarying float vTexLayer;\nvarying vec2 vFloraUv;${cards ? '\nattribute float offset;' : ''}`)
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvTexLayer = texLayer;\nvFloraUv = uv;')
    if (cards) shader.vertexShader = shader.vertexShader
      // The model matrix is rotation and uniform scale, so its transpose carries world directions back to model space.
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        vec3 toCam = cameraPosition - (modelMatrix * vec4(position, 1.0)).xyz;
        vec3 faceW = normalize(vec3(toCam.x, 0.0, toCam.z));
        if (offset != 0.0) objectNormal = normalize(transpose(mat3(modelMatrix)) * faceW);`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (offset != 0.0) transformed += normalize(transpose(mat3(modelMatrix)) * vec3(faceW.z, 0.0, -faceW.x)) * offset;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nprecision highp sampler2DArray;\nuniform sampler2DArray uFlora;\nvarying float vTexLayer;\nvarying vec2 vFloraUv;')
      .replace('#include <map_fragment>', `
        if (vTexLayer < ${oneSided}.0 - 0.5 && !gl_FrontFacing) discard;
        diffuseColor *= texture(uFlora, vec3(vFloraUv, floor(vTexLayer + 0.5)));`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\nif (vTexLayer > ${shellFrom}.0 - 0.5) normal *= faceDirection;`)
      .replace('#include <opaque_fragment>', `if (vTexLayer > ${unlitFrom}.0 - 0.5) outgoingLight = diffuseColor.rgb;\n#include <opaque_fragment>`)
  }
  return mat
}

/**
 * The bark faces' charts of a TRELLIS bake, repacked into `layers` layers of LAYER_PX, at the largest
 * scale that fits. A chart is the faces sharing bake uv corners; each lands whole in one layer, inside
 * a padding its edge texels are dilated into, so mips don't pull in the bake's black gaps.
 * @returns { canvases, uv (per corner, bark faces rewritten), layer (per face), scale: layer px per bake px }
 */
export function packBark(faceSlot, uvBake, image, layers = 4, pad = 1) {
  const n = faceSlot.length, W = image.width, H = image.height
  const parent = new Int32Array(n).map((_, i) => i)
  const find = (x) => { while (parent[x] !== x) x = parent[x] = parent[parent[x]]; return x }
  const owner = new Map()
  for (let f = 0; f < n; f++) if (faceSlot[f] === BARK) for (let j = 0; j < 3; j++) {
    const key = Math.round(uvBake[f * 6 + j * 2] * 8192) * 8193 + Math.round(uvBake[f * 6 + j * 2 + 1] * 8192)
    const o = owner.get(key)
    if (o === undefined) owner.set(key, f)
    else parent[find(f)] = find(o)
  }
  let area = 0
  for (let f = 0; f < n; f++) if (faceSlot[f] === BARK) {
    const u = uvBake.subarray(f * 6, f * 6 + 6)
    area += Math.abs((u[2] - u[0]) * (u[5] - u[1]) - (u[4] - u[0]) * (u[3] - u[1])) / 2 * W * H
  }
  // Pieces are charts, cut on a grid of `cell` bake px when one big chart would cap the scale (each cut a seam).
  const chartsOf = (cell) => {
    const charts = new Map()
    for (let f = 0; f < n; f++) if (faceSlot[f] === BARK) {
      const cx = (uvBake[f * 6] + uvBake[f * 6 + 2] + uvBake[f * 6 + 4]) / 3 * W, cy = (uvBake[f * 6 + 1] + uvBake[f * 6 + 3] + uvBake[f * 6 + 5]) / 3 * H
      const r = `${find(f)},${Math.floor(cx / cell)},${Math.floor(cy / cell)}`
      if (!charts.has(r)) charts.set(r, { faces: [], x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity })
      const c = charts.get(r)
      c.faces.push(f)
      for (let j = 0; j < 3; j++) {
        const x = uvBake[f * 6 + j * 2] * W, y = uvBake[f * 6 + j * 2 + 1] * H
        c.x0 = Math.min(c.x0, x); c.y0 = Math.min(c.y0, y); c.x1 = Math.max(c.x1, x); c.y1 = Math.max(c.y1, y)
      }
    }
    return [...charts.values()]
  }

  // A piece's footprint at `scale`: its triangles rasterized (plus each corner's texel, so slivers count),
  // grown by `pad`, as offsets into a layer row-major. Bounding boxes would waste most of the layer: charts sprawl.
  const footprint = (c, scale) => {
    const w = Math.ceil((c.x1 - c.x0) * scale) + 2 * pad + 1, h = Math.ceil((c.y1 - c.y0) * scale) + 2 * pad + 1
    if (w > LAYER_PX || h > LAYER_PX) return null
    const m = new Uint8Array(w * h)
    for (const f of c.faces) {
      const p = [0, 1, 2].map((j) => [(uvBake[f * 6 + j * 2] * W - c.x0) * scale + pad, (uvBake[f * 6 + j * 2 + 1] * H - c.y0) * scale + pad])
      for (const [x, y] of p) m[Math.floor(y) * w + Math.floor(x)] = 1
      const d = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[2][0] - p[0][0]) * (p[1][1] - p[0][1])
      if (!d) continue
      for (let y = Math.floor(Math.min(p[0][1], p[1][1], p[2][1])); y <= Math.max(p[0][1], p[1][1], p[2][1]); y++)
        for (let x = Math.floor(Math.min(p[0][0], p[1][0], p[2][0])); x <= Math.max(p[0][0], p[1][0], p[2][0]); x++) {
          const px = x + 0.5, py = y + 0.5
          const a = ((p[1][0] - px) * (p[2][1] - py) - (p[2][0] - px) * (p[1][1] - py)) / d
          const b = ((p[2][0] - px) * (p[0][1] - py) - (p[0][0] - px) * (p[2][1] - py)) / d
          if (a >= 0 && b >= 0 && a + b <= 1) m[y * w + x] = 1
        }
    }
    const offsets = []
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let hit = 0
      for (let dy = -pad; dy <= pad && !hit; dy++) for (let dx = -pad; dx <= pad && !hit; dx++) {
        const xx = x + dx, yy = y + dy
        hit = xx >= 0 && yy >= 0 && xx < w && yy < h && m[yy * w + xx]
      }
      if (hit) offsets.push(y * LAYER_PX + x)
    }
    return { w, h, offsets }
  }
  // Largest footprint first, each into the first free spot of the first layer it fits.
  const place = (list, scale) => {
    const occ = Array.from({ length: layers }, () => new Uint8Array(LAYER_PX * LAYER_PX))
    const pieces = list.map((c) => ({ c, f: footprint(c, scale) }))
    if (pieces.some((p) => !p.f)) return null
    pieces.sort((a, b) => b.f.offsets.length - a.f.offsets.length)
    const out = []
    for (const { c, f } of pieces) {
      let spot = null
      for (let l = 0; l < layers && !spot; l++) {
        const o = occ[l]
        for (let y = 0; y + f.h <= LAYER_PX && !spot; y++) for (let x = 0; x + f.w <= LAYER_PX && !spot; x++) {
          const at = y * LAYER_PX + x, k = f.offsets
          let i = 0
          while (i < k.length && !o[at + k[i]]) i++
          if (i === k.length) { spot = { c, l, x, y }; for (const d of k) o[at + d] = 1 }
        }
      }
      if (!spot) return null
      out.push(spot)
    }
    return out
  }
  // Binary search on scale, below the ceiling where the bark's own area fills every layer.
  let scale = 0, best = null
  for (const cell of [Infinity, W / 8]) {
    const list = chartsOf(cell)
    let lo = 0, hi = Math.sqrt(layers * LAYER_PX * LAYER_PX / area), fit = null
    for (let k = 0; k < 10; k++) {
      const mid = (lo + hi) / 2, p = place(list, mid)
      if (p) { lo = mid; fit = p } else hi = mid
    }
    if (fit && lo > scale * 1.1) { scale = lo; best = fit }
  }
  if (!best) throw new Error(`packBark: bark charts don't fit ${layers} layers at any scale`)

  const canvases = Array.from({ length: layers }, () => { const c = document.createElement('canvas'); c.width = c.height = LAYER_PX; return c })
  const uv = uvBake.slice(), layer = new Int32Array(n)
  for (const { c, l, x, y } of best) {
    const ctx = canvases[l].getContext('2d')
    const ox = x + pad - c.x0 * scale, oy = y + pad - c.y0 * scale
    ctx.save()
    ctx.beginPath()
    for (const f of c.faces) {
      layer[f] = l
      for (let j = 0; j < 3; j++) {
        const px = uvBake[f * 6 + j * 2] * W * scale + ox, py = uvBake[f * 6 + j * 2 + 1] * H * scale + oy
        uv[f * 6 + j * 2] = px / LAYER_PX
        uv[f * 6 + j * 2 + 1] = py / LAYER_PX
        j ? ctx.lineTo(px, py) : ctx.moveTo(px, py)
      }
      ctx.closePath()
    }
    ctx.clip()
    ctx.drawImage(image, ox, oy, W * scale, H * scale)
    ctx.restore()
  }
  canvases.forEach((cv) => dilate(cv, pad + 1))
  return { canvases, uv, layer, scale }
}

/** Grows opaque texels into the transparent ones `passes` times, then fills the rest with the mean. */
function dilate(canvas, passes) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const img = ctx.getImageData(0, 0, LAYER_PX, LAYER_PX), d = img.data, N = LAYER_PX
  for (let i = 3; i < d.length; i += 4) d[i] = d[i] > 127 ? 255 : 0
  for (let p = 0; p < passes; p++) {
    const prev = d.slice()
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4
      if (prev[i + 3]) continue
      let r = 0, g = 0, b = 0, m = 0
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy
        if (xx < 0 || yy < 0 || xx >= N || yy >= N) continue
        const k = (yy * N + xx) * 4
        if (prev[k + 3]) { r += prev[k]; g += prev[k + 1]; b += prev[k + 2]; m++ }
      }
      if (m) { d[i] = r / m; d[i + 1] = g / m; d[i + 2] = b / m; d[i + 3] = 255 }
    }
  }
  const mean = [0, 0, 0]
  let m = 0
  for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { mean[0] += d[i]; mean[1] += d[i + 1]; mean[2] += d[i + 2]; m++ }
  for (let i = 0; i < d.length; i += 4) if (!d[i + 3]) { d[i] = mean[0] / m; d[i + 1] = mean[1] / m; d[i + 2] = mean[2] / m; d[i + 3] = 255 }
  ctx.putImageData(img, 0, 0)
}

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

/**
 * Per-corner ambient occlusion: the fraction of short rays off each corner that escape a voxelised
 * copy of the surface. Reaches `reach` of the bounding size, so it finds the hollows between roots,
 * not the whole crown's shadow. Rays start two voxels out, past the corner's own surface voxel.
 */
export function cornerOcclusion(positions, normals, { res = 72, reach = 0.18, rays = 24 } = {}) {
  const n = positions.length / 3
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    min[k] = Math.min(min[k], positions[i * 3 + k])
    max[k] = Math.max(max[k], positions[i * 3 + k])
  }
  const cell = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / res
  const grid = new Uint8Array(res ** 3)
  const at = (x, y, z) => {
    const i = Math.floor((x - min[0]) / cell), j = Math.floor((y - min[1]) / cell), k = Math.floor((z - min[2]) / cell)
    return i < 0 || j < 0 || k < 0 || i >= res || j >= res || k >= res ? -1 : (k * res + j) * res + i
  }
  // Rasterise each face by barycentric samples spaced under a voxel apart.
  for (let f = 0; f < n / 3; f++) {
    const a = f * 9
    const e = Math.max(...[0, 3, 6].map((o) => Math.hypot(positions[a + (o + 3) % 9] - positions[a + o], positions[a + (o + 4) % 9] - positions[a + o + 1], positions[a + (o + 5) % 9] - positions[a + o + 2])))
    const steps = Math.max(1, Math.ceil((e / cell) * 2))
    for (let u = 0; u <= steps; u++) for (let v = 0; v <= steps - u; v++) {
      const bu = u / steps, bv = v / steps, bw = 1 - bu - bv
      const c = at(...[0, 1, 2].map((k) => positions[a + k] * bw + positions[a + 3 + k] * bu + positions[a + 6 + k] * bv))
      if (c >= 0) grid[c] = 1
    }
  }
  // Fixed spiral of directions on the sphere; each corner keeps those in its normal's hemisphere.
  const dirs = Array.from({ length: rays * 2 }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / (rays * 2), r = Math.sqrt(1 - y * y), t = i * 2.39996
    return [Math.cos(t) * r, y, Math.sin(t) * r]
  })
  const maxSteps = Math.ceil((reach * res) / 0.75)
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const p = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]]
    const nn = [normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]]
    let open = 0, cast = 0
    for (const d of dirs) {
      const cos = d[0] * nn[0] + d[1] * nn[1] + d[2] * nn[2]
      if (cos <= 0) continue
      cast += cos
      let hit = false
      for (let s = 0; s < maxSteps && !hit; s++) {
        const t = (2 + s * 0.75) * cell
        hit = grid[at(p[0] + d[0] * t, p[1] + d[1] * t, p[2] + d[2] * t)] === 1
      }
      if (!hit) open += cos
    }
    out[i] = cast ? open / cast : 1
  }
  return out
}

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }

/**
 * Bark UVs that run along each limb: v along the local axis, u round it. The axis of a face is the
 * direction its neighbourhood's normals are all perpendicular to (smallest eigenvector of the
 * area-weighted sum of n n^T), signed to point up and out from the trunk foot; the radius comes
 * from how fast the normals turn across that neighbourhood. Faces of one limb share an axis and
 * centre to within smoothing, so the seams left are one per limb where the angle wraps, plus small
 * steps where the axis bends. Writes into `uv` (per corner) for the faces in `slot`.
 */
function axialUvs(positions, faceSlot, slot, tileMetres, uv, { reach = 0.8, maxFaces = 80 } = {}) {
  const n = positions.length / 9
  const { normals, centroids } = faceFrames(positions)
  const { neighbours } = buildFaceAdjacency(positions)
  const fN = (f) => [normals[f * 3], normals[f * 3 + 1], normals[f * 3 + 2]]
  const fC = (f) => [centroids[f * 3], centroids[f * 3 + 1], centroids[f * 3 + 2]]
  const area = (f) => {
    const a = f * 9, e1 = [0, 1, 2].map((k) => positions[a + 3 + k] - positions[a + k]), e2 = [0, 1, 2].map((k) => positions[a + 6 + k] - positions[a + k])
    return Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]) / 2
  }
  const faces = [...Array(n).keys()].filter((f) => faceSlot[f] === slot)
  if (!faces.length) return
  let foot = [0, Infinity, 0]
  for (const f of faces) if (centroids[f * 3 + 1] < foot[1]) foot = fC(f)

  const near = (f) => {
    const c = fC(f), out = [f], seen = new Set(out)
    for (let ring = 0, front = [f]; front.length && out.length < maxFaces; ring++) {
      const next = []
      for (const g of front) for (let j = 0; j < 3; j++) {
        const h = neighbours[g * 3 + j]
        if (h < 0 || seen.has(h) || faceSlot[h] !== slot) continue
        seen.add(h)
        const ch = fC(h)
        if (ring >= 2 && Math.hypot(ch[0] - c[0], ch[1] - c[1], ch[2] - c[2]) > reach) continue
        out.push(h)
        next.push(h)
      }
      front = next
    }
    return out
  }
  const hood = new Map(faces.map((f) => [f, near(f)]))

  // Axis: power iteration on tr(M) I - M, whose top eigenvector is M's bottom one.
  const axis = new Map()
  for (const f of faces) {
    const M = [0, 0, 0, 0, 0, 0, 0, 0, 0]
    for (const g of hood.get(f)) {
      const w = area(g), m = fN(g)
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) M[r * 3 + c] += w * m[r] * m[c]
    }
    const tr = M[0] + M[4] + M[8]
    let a = [0.1, 1, 0.07]
    for (let it = 0; it < 24; it++) a = norm([0, 1, 2].map((r) => tr * a[r] - (M[r * 3] * a[0] + M[r * 3 + 1] * a[1] + M[r * 3 + 2] * a[2])))
    axis.set(f, a)
  }
  const signed = (f, a) => {
    const c = fC(f), out = norm([c[0] - foot[0], 0, c[2] - foot[2]])
    return a[1] + 0.5 * dot(a, out) < 0 ? [-a[0], -a[1], -a[2]] : a
  }
  for (const f of faces) axis.set(f, signed(f, axis.get(f)))
  for (let pass = 0; pass < 2; pass++) {
    const prev = new Map(axis)
    for (const f of faces) {
      const a = prev.get(f), sum = [...a]
      for (const g of hood.get(f)) { const b = prev.get(g), s = Math.sign(dot(a, b)) || 1; for (let k = 0; k < 3; k++) sum[k] += s * b[k] }
      axis.set(f, signed(f, norm(sum)))
    }
  }

  // Radius: |dp| / |dn| across the neighbourhood, both taken across the axis.
  const across = (v, a) => { const d = dot(v, a); return [v[0] - d * a[0], v[1] - d * a[1], v[2] - d * a[2]] }
  let radius = new Map()
  for (const f of faces) {
    const a = axis.get(f), c = fC(f), m = fN(f), rs = []
    for (const g of hood.get(f)) {
      if (g === f) continue
      const cg = fC(g), mg = fN(g)
      const dn = Math.hypot(...across([mg[0] - m[0], mg[1] - m[1], mg[2] - m[2]], a))
      if (dn > 0.05) rs.push(Math.hypot(...across([cg[0] - c[0], cg[1] - c[1], cg[2] - c[2]], a)) / dn)
    }
    rs.sort((x, y) => x - y)
    radius.set(f, Math.min(3, Math.max(0.05, rs.length ? rs[rs.length >> 1] : 0.3)))
  }
  for (let pass = 0; pass < 2; pass++) {
    const prev = radius
    radius = new Map(faces.map((f) => { const h = hood.get(f); return [f, h.reduce((s, g) => s + prev.get(g), 0) / h.length] }))
  }

  for (const f of faces) {
    const a = axis.get(f), r = radius.get(f), m = norm(across(fN(f), a)), c0 = fC(f)
    const centre = [c0[0] - r * m[0], c0[1] - r * m[1], c0[2] - r * m[2]]
    // e1 is X carried by the smallest rotation taking Y to the axis, so neighbours agree on theta = 0.
    const k = [a[2], 0, -a[0]], cy = a[1]
    const e1 = norm([1 - (k[2] * k[2]) / (1 + cy), -a[0], (k[0] * k[2]) / (1 + cy)])
    const e2 = [a[1] * e1[2] - a[2] * e1[1], a[2] * e1[0] - a[0] * e1[2], a[0] * e1[1] - a[1] * e1[0]]
    let first = null
    for (let j = 0; j < 3; j++) {
      const i = f * 3 + j, p = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]]
      const d = [p[0] - centre[0], p[1] - centre[1], p[2] - centre[2]]
      let t = Math.atan2(dot(d, e2), dot(d, e1))
      if (first === null) first = t
      else { while (t - first > Math.PI) t -= 2 * Math.PI; while (t - first < -Math.PI) t += 2 * Math.PI }
      uv[i * 2] = (t * r) / tileMetres
      uv[i * 2 + 1] = dot(p, a) / tileMetres
    }
  }
}

const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b
// Leaf is a green that clearly beats red and blue; the grey-green moss on the bark does not. A
// conifer's needles bake greyer, so its species passes a looser `leafTest`, with `above` (a fraction
// of the height) keeping the moss on its root flare bark.
const LEAF_TEST = { r: 1.12, b: 1.08, gap: 0.05, above: 0 }
const isLeaf = ([r, g, b], t) => g > r * t.r && g > b * t.b && g - Math.min(r, b) > t.gap

/**
 * A remesh tier unwelded in model space, each face classed BARK or LEAF by the bake's hue, and
 * each corner's bake luminance and bake uv.
 */
export function classifyTier(scene, { smoothPasses = 2, leafTest = LEAF_TEST } = {}) {
  const { geometry, image } = readTier(scene)
  geometry.computeBoundingBox()
  const height = geometry.boundingBox.max.y - geometry.boundingBox.min.y
  const idx = geometry.index ? geometry.index.array : null
  const uvIn = geometry.attributes.uv.array
  const welded = unweld({ positions: geometry.attributes.position.array, normals: geometry.attributes.normal?.array, indices: idx })
  const n = welded.positions.length / 9
  const corner = (f, j) => (idx ? idx[f * 3 + j] : f * 3 + j)
  const sample = bakePixels(image)
  const pos = welded.positions, leafY = geometry.boundingBox.min.y + (leafTest.above ?? 0) * height

  // Per face: class by the mean colour of its corners; per corner: luminance for the shade.
  const faceSlot = new Int32Array(n)
  const lum = new Float32Array(n * 3)
  const uvBake = new Float32Array(n * 6)
  for (let f = 0; f < n; f++) {
    const mean = [0, 0, 0]
    for (let j = 0; j < 3; j++) {
      const v = corner(f, j)
      uvBake[(f * 3 + j) * 2] = uvIn[v * 2]
      uvBake[(f * 3 + j) * 2 + 1] = uvIn[v * 2 + 1]
      const rgb = sample(uvIn[v * 2], uvIn[v * 2 + 1])
      lum[f * 3 + j] = luma(rgb)
      for (let k = 0; k < 3; k++) mean[k] += rgb[k] / 3
    }
    faceSlot[f] = isLeaf(mean, leafTest) && Math.max(pos[f * 9 + 1], pos[f * 9 + 4], pos[f * 9 + 7]) > leafY ? LEAF : BARK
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
  return { positions: welded.positions, normals: welded.normals, faceSlot, lum, uvBake, image, height, count: n }
}

/**
 * @param scene     a loaded remesh tier (gltf.scene)
 * @param heightM   the plant's true height, so tile sizes are metres on any model scale
 * @param bark/leaf { map: THREE.Texture, tileMetres }; bark `{ pack: layers }` instead keeps the TRELLIS
 *                  bake on the bark faces, its bark charts repacked into that many layers (`packBark`);
 *                  leaf null with a packed bark keeps the bake on every face: a solid small plant
 * @param contrast  exponent on the bake's relative luminance: 0 keeps the bark flat, higher deepens hollows
 * @param tone      multiplier on all bark, matching the pale tile to the bake's darker wood
 * @param depth     exponent on the corner occlusion, darkening the nooks between roots and the folds of a blob
 * @param fruit     `fruitCards` output, drawn unlit as the last layer
 * @param foliage   foliageBlob options: the tier is all wood, and a generated crown in the leaf slot wraps it
 *                  (wood faces wholly inside the crown are dropped); `tris` caps the crown alone
 */
export function paintTier(scene, { heightM, bark, leaf, contrast = 1.5, tone = 0.8, depth = 1.5, floor = 0.12, smoothPasses = 2, leafTest = LEAF_TEST, foliage = null, fruit = null }) {
  const tier = classifyTier(scene, { smoothPasses, leafTest })
  const { height } = tier
  const toMetres = heightM / height
  let { positions, normals, faceSlot, lum, uvBake, count: n } = tier
  const blobLeaf = foliage !== null
  const baked = bark.pack !== undefined
  if (leaf === null) {
    if (!baked || blobLeaf) throw new Error('leaf null keeps the whole bake: it needs a packed bark and no generated crown')
    faceSlot.fill(BARK)
  }
  if (blobLeaf && baked) throw new Error('a generated crown drops the bake uvs; use tiled bark with it')
  if (blobLeaf) {
    faceSlot.fill(BARK)
    const { tris, ...shape } = foliage
    const field = foliageBlob(positions.map((x) => x * toMetres), shape)
    const keep = [...Array(n).keys()].filter((f) => ![0, 1, 2].every((j) => field.inside(...[0, 1, 2].map((k) => positions[(f * 3 + j) * 3 + k] * toMetres))))
    const blob = field.mesh(tris)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(blob.positions.map((x) => x / toMetres), 3))
    g.setIndex(new THREE.BufferAttribute(blob.indices, 1))
    g.computeVertexNormals()
    const crown = unweld({ positions: g.attributes.position.array, normals: g.attributes.normal.array, indices: g.index.array })
    const m = keep.length + blob.tris
    const cut = (src, w, extra) => {
      const dst = new Float32Array(m * 3 * w)
      keep.forEach((f, i) => dst.set(src.subarray(f * 3 * w, (f + 1) * 3 * w), i * 3 * w))
      if (extra) dst.set(extra, keep.length * 3 * w)
      return dst
    }
    positions = cut(positions, 3, crown.positions)
    normals = cut(normals, 3, crown.normals)
    lum = cut(lum, 1, null)
    faceSlot = new Int32Array(m).fill(LEAF, keep.length)
    n = m
  }

  // Shade is the bake's luminance relative to a bright-but-not-highlight bark texel, times occlusion.
  const ao = cornerOcclusion(positions, normals)
  const barkLum = []
  for (let f = 0; f < n; f++) if (faceSlot[f] === BARK) for (let j = 0; j < 3; j++) barkLum.push(lum[f * 3 + j])
  if (!barkLum.length) throw new Error('no bark faces: the leaf test took the whole tier')
  barkLum.sort((a, b) => a - b)
  const ref = barkLum[Math.floor(barkLum.length * 0.8)]
  const colors = new Float32Array(n * 9).fill(1)
  for (let f = 0; f < n; f++) {
    // A generated crown has no bake, so only occlusion shades it; a TRELLIS crown keeps the tile's own colour.
    if (faceSlot[f] === LEAF && !blobLeaf) continue
    // Baked bark already carries its own light and shade.
    if (faceSlot[f] === BARK && baked) continue
    for (let j = 0; j < 3; j++) {
      const shade = faceSlot[f] === BARK ? Math.min(1, lum[f * 3 + j] / ref) ** contrast : 1
      const s = (faceSlot[f] === BARK ? tone : 1) * Math.max(floor, shade * ao[f * 3 + j] ** depth)
      colors.fill(s, (f * 3 + j) * 3, (f * 3 + j) * 3 + 3)
    }
  }

  const metresPos = positions.map((x) => x * toMetres)
  const { uvProj } = projectUvs(metresPos, faceSlot.map((x) => (x === LEAF ? 0 : -1)), [leaf && { projection: 'planar', tileMetres: leaf.tileMetres }])
  // Bark takes layers 0..k-1, leaf layer k.
  let barkLayers = [bark.map?.image], faceLayer = faceSlot, scale = null
  if (baked) {
    const packed = packBark(faceSlot, uvBake, tier.image, bark.pack)
    for (let f = 0; f < n; f++) if (faceSlot[f] === BARK) uvProj.set(packed.uv.subarray(f * 6, f * 6 + 6), f * 6)
    barkLayers = packed.canvases
    faceLayer = faceSlot.map((x, f) => (x === BARK ? packed.layer[f] : bark.pack))
    scale = packed.scale
  } else axialUvs(metresPos, faceSlot, BARK, bark.tileMetres, uvProj)

  const v = n * 3, fv = fruit ? fruit.positions.length / 3 : 0
  const join = (a, b, w) => { const d = new Float32Array((v + fv) * w); d.set(a); if (b) d.set(b, v * w); return d }
  const texLayer = new Float32Array(v + fv).fill(barkLayers.length + (leaf ? 1 : 0))
  for (let f = 0; f < n; f++) texLayer.fill(faceLayer[f], f * 3, f * 3 + 3)
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.BufferAttribute(join(positions, fruit?.positions, 3), 3))
  out.setAttribute('normal', new THREE.BufferAttribute(join(normals, null, 3), 3))
  out.setAttribute('uv', new THREE.BufferAttribute(join(uvProj, fruit?.uv, 2), 2))
  out.setAttribute('color', new THREE.BufferAttribute(join(colors, new Float32Array(fv * 3).fill(1), 3), 3))
  out.setAttribute('texLayer', new THREE.BufferAttribute(texLayer, 1))
  if (fruit) out.setAttribute('offset', new THREE.BufferAttribute(join(new Float32Array(v), fruit.offset, 1), 1))
  const split = faceSlot.reduce((c, x) => c + (x === BARK), 0)
  // Leaves draw double-sided: a decimated crown can fold through itself, and single-sided those folds are holes.
  const layers = [...barkLayers, ...(leaf ? [leaf.map.image] : []), ...(fruit ? [fruit.image] : [])]
  const group = new THREE.Group()
  group.add(new THREE.Mesh(out, layerMaterial(layers, { oneSided: barkLayers.length, cards: !!fruit, unlitFrom: barkLayers.length + 1 })))
  return { object: group, faces: { bark: split, leaf: n - split }, fruit: fruit?.count ?? 0, layers: layers.length, sources: layers, barkScale: scale, toMetres }
}
