// The terrain view: merged .mesh chunks (one mesh per CHUNK_TILES x CHUNK_TILES tiles, built by the decode worker), far.mesh beneath them, the sea. stream.js decides what is resident; this holds the meshes. One ground material for chunks and far: vertex colour lit by the day (lighting.js), times a tiling detail texture per ground layer (design/07-terrain-material.md). A flat ground is a plain disc.
import THREE from '../../three-instance.js'
import { LAYERS, layerFile, TILE_M, CLIFF_FLAT, CLIFF_FULL } from '../../world/ground-layers.js'

const FLAT_RADIUS = 400
const GROUND_COLOUR = new THREE.Color(0x5d7a45)
// far.mesh is a 16 m lattice of the top surface; sunk and offset so the resident tiles always win the depth test over it.
const FAR_SINK_M = 2
const SEA_SIZE = 6000
const SEA_COLOUR = 0x1f4d7a
const TILE_PX = 128
const DETAIL_MEAN = 0.5 // linear mean of the stored tiles; the shader multiplies by 1 / DETAIL_MEAN
const W_EPS = 0.002

const toLinear = (b) => { const c = b / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
const toSRGB = (l) => Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055))

/** The ground tiles as one sampler2DArray, each divided by its per-channel linear mean (to DETAIL_MEAN) so it modulates the vertex colour without shifting its hue or brightness. */
async function loadGroundArray() {
  const data = new Uint8Array(TILE_PX * TILE_PX * 4 * LAYERS.length)
  const cv = new OffscreenCanvas(TILE_PX, TILE_PX), cx = cv.getContext('2d', { willReadFrequently: true })
  await Promise.all(LAYERS.map(async (name, layer) => {
    const url = `/terrain/${layerFile(name)}`
    const res = await fetch(url)
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
    const bmp = await createImageBitmap(await res.blob())
    if (bmp.width !== TILE_PX || bmp.height !== TILE_PX) throw new Error(`${url}: ${bmp.width}x${bmp.height}, ground tiles are ${TILE_PX}x${TILE_PX}`)
    cx.clearRect(0, 0, TILE_PX, TILE_PX)
    cx.drawImage(bmp, 0, 0)
    const px = cx.getImageData(0, 0, TILE_PX, TILE_PX).data, mean = [0, 0, 0], base = layer * TILE_PX * TILE_PX * 4
    for (let p = 0; p < px.length; p += 4) for (let c = 0; c < 3; c++) mean[c] += toLinear(px[p + c])
    for (let c = 0; c < 3; c++) mean[c] /= TILE_PX * TILE_PX
    for (let p = 0; p < px.length; p += 4) {
      for (let c = 0; c < 3; c++) data[base + p + c] = toSRGB(Math.min(1, (toLinear(px[p + c]) / mean[c]) * DETAIL_MEAN))
      data[base + p + 3] = 255
    }
  }))
  const tex = new THREE.DataArrayTexture(data, TILE_PX, TILE_PX, LAYERS.length)
  tex.format = THREE.RGBAFormat
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.magFilter = THREE.LinearFilter
  tex.generateMipmaps = true
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}

// Layer weights: three vec4 varyings hold the 11 layers' weights, expanded in the vertex shader from the stored (A, B, w). A triangle whose three corners all say "layer k, weight 0" has weight 1 on k and 0 elsewhere across its face, so the fragment shader takes one fetch; a cliff weight from the normal adds the rock fetches; anything else sums the layers whose weight is above W_EPS.
const SLOTS = [0, 1, 2].map((v) => [0, 1, 2, 3].map((c) => v * 4 + c).filter((i) => i < LAYERS.length))
const VERT_DECL = /* glsl */ `
  attribute vec3 ground;
  varying vec4 vGw0, vGw1, vGw2;
  varying vec2 vGuv;
  varying vec4 vCuv;
  varying vec2 vCuw;
  varying float vCliff;
`
const VERT_BODY = /* glsl */ `
  {
    float wB = ground.z / 255.0, wA = 1.0 - wB;
    vGw0 = wA * (1.0 - step(0.5, abs(vec4(0.0, 1.0, 2.0, 3.0) - ground.x))) + wB * (1.0 - step(0.5, abs(vec4(0.0, 1.0, 2.0, 3.0) - ground.y)));
    vGw1 = wA * (1.0 - step(0.5, abs(vec4(4.0, 5.0, 6.0, 7.0) - ground.x))) + wB * (1.0 - step(0.5, abs(vec4(4.0, 5.0, 6.0, 7.0) - ground.y)));
    vGw2 = wA * (1.0 - step(0.5, abs(vec4(8.0, 9.0, 10.0, 11.0) - ground.x))) + wB * (1.0 - step(0.5, abs(vec4(8.0, 9.0, 10.0, 11.0) - ground.y)));
    vGuv = position.xz / ${TILE_M.toFixed(1)};
    vCuv = vec4(position.xy, position.zy) / ${TILE_M.toFixed(1)};
    vec2 axz = abs(normal.xz) + 0.001;
    vCuw = axz / (axz.x + axz.y);
    vCliff = 1.0 - smoothstep(${CLIFF_FULL.toFixed(2)}, ${CLIFF_FLAT.toFixed(2)}, normal.y);
  }
`
const fetchLayers = () => [0, 1, 2].flatMap((v) => SLOTS[v].map((i) => `if (vGw${v}.${'xyzw'[i - v * 4]} > ${W_EPS}) g += vGw${v}.${'xyzw'[i - v * 4]} * textureGrad(uGround, vec3(vGuv, ${i}.0), dx, dy).rgb;`)).join('\n    ')
const FRAG_DECL = /* glsl */ `
  uniform highp sampler2DArray uGround;
  varying vec4 vGw0, vGw1, vGw2;
  varying vec2 vGuv;
  varying vec4 vCuv;
  varying vec2 vCuw;
  varying float vCliff;
`
const FRAG_BODY = /* glsl */ `
  {
    vec2 dx = dFdx(vGuv), dy = dFdy(vGuv);
    vec3 g = vec3(0.0);
    if (vCliff < 0.998) {
      ${fetchLayers()}
    }
    if (vCliff > ${W_EPS}) {
      vec2 cxd = dFdx(vCuv.xy), cyd = dFdy(vCuv.xy), zxd = dFdx(vCuv.zw), zyd = dFdy(vCuv.zw);
      vec3 r = vCuw.x * textureGrad(uGround, vec3(vCuv.xy, ${LAYERS.indexOf('rock')}.0), cxd, cyd).rgb + vCuw.y * textureGrad(uGround, vec3(vCuv.zw, ${LAYERS.indexOf('rock')}.0), zxd, zyd).rgb;
      g = mix(g, r, vCliff);
    }
    diffuseColor.rgb *= g / ${DETAIL_MEAN.toFixed(1)};
  }
`

function groundMaterial(lighting, uGround, parameters) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...parameters })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uGround = uGround
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERT_DECL}`).replace('#include <color_vertex>', `#include <color_vertex>\n${VERT_BODY}`)
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${FRAG_DECL}`).replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_BODY}`)
  }
  m.customProgramCacheKey = () => 'pocket-ground'
  lighting.patch(m, { mode: 'vertex', cacheKey: 'pocket-ground' })
  return m
}

function geometryOf(data) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(data.position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(data.normal, 3))
  g.setAttribute('color', new THREE.BufferAttribute(data.color, 3))
  g.setAttribute('ground', new THREE.BufferAttribute(data.ground, 3))
  g.setIndex(new THREE.BufferAttribute(data.index, 1))
  g.computeBoundingSphere()
  return g
}

/** Adds the terrain view of `source` (loadSource's result, or null for flat) to `scene`; `lighting` is the stage's WorldLighting. `groundReady` resolves once the ground tiles are on the GPU's way. */
export function createTerrain(scene, source, lighting) {
  const group = new THREE.Group()
  group.name = 'terrain'
  const chunks = new Map()
  let far = null
  const uGround = { value: null }
  const view = {
    group,
    chunks,
    groundReady: Promise.resolve(),
    /** Shows `data` (the worker's merged buffers) for chunk `key`, positioned at island point `origin`; replaces the chunk's previous mesh. */
    setChunk(key, data, origin) {
      const old = chunks.get(key)
      const mesh = new THREE.Mesh(geometryOf(data), material)
      mesh.name = `chunk ${key}`
      mesh.position.set(origin.x, 0, origin.z)
      mesh.matrixAutoUpdate = false
      mesh.updateMatrix()
      group.add(mesh)
      chunks.set(key, mesh)
      if (old !== undefined) { group.remove(old); old.geometry.dispose() }
    },
    dropChunk(key) {
      const old = chunks.get(key)
      if (old === undefined) return
      group.remove(old)
      old.geometry.dispose()
      chunks.delete(key)
    },
    setFar(data) {
      if (far !== null) throw new Error('terrain: far.mesh is set once')
      far = new THREE.Mesh(geometryOf(data), farMaterial)
      far.name = 'far'
      far.position.y = -FAR_SINK_M
      far.matrixAutoUpdate = false
      far.updateMatrix()
      group.add(far)
    },
    /** Triangles of every mesh held, whether or not the camera sees it. */
    tris() {
      let n = 0
      for (const m of group.children) n += m.geometry.index ? m.geometry.index.count / 3 : m.geometry.attributes.position.count / 3
      return n
    },
  }
  let material = null, farMaterial = null
  if (source === null) {
    group.add(new THREE.Mesh(new THREE.CircleGeometry(FLAT_RADIUS, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: GROUND_COLOUR })))
  } else {
    view.groundReady = loadGroundArray().then((tex) => { uGround.value = tex })
    material = groundMaterial(lighting, uGround, {})
    farMaterial = groundMaterial(lighting, uGround, { polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 })
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(SEA_SIZE, SEA_SIZE).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: SEA_COLOUR }))
    sea.position.y = source.manifest.sea
    group.add(sea)
  }
  scene.add(group)
  return view
}
