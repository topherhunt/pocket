// The terrain view: merged .mesh chunks (one mesh per CHUNK_TILES x CHUNK_TILES tiles, built by the decode worker), far.mesh on the tiles they leave, the sea. stream.js decides what is resident; this holds the meshes. Two ground programs, vertex colour lit by the day (lighting.js) times a tiling texture: one fetch for most triangles, and blending for those at a boundary or near a way (design/07-terrain-material.md). A flat ground is a plain disc.
import THREE from '../../three-instance.js'
import { TILE } from '../../world/format.js'
import { cutFar, composeFar } from './far-cover.js'
import { LAYERS, LAYER, layerFile, layerMetres, CLIFF_FLAT, CLIFF_FULL, LIGHT_SCALE, ROAD_HALF_M, ROAD_FRAY_M, PATH_HALF_M, WAY_RANGE_M, WAY_TEXELS } from '../../world/ground-layers.js'

const FLAT_RADIUS = 400
const GROUND_COLOUR = new THREE.Color(0x5d7a45)
const SEA_SIZE = 6000
const SEA_COLOUR = 0x1f4d7a
const TILE_PX = 256
const DETAIL_MEAN = 0.5 // linear mean of the stored tiles; the shader multiplies by 1 / DETAIL_MEAN
const W_EPS = 0.002
// Drawn as themselves over the ground by the way overlay, so they keep their colour and alpha. Cobble's alpha is 0.5 + 0.5 * stone mask.
const OVERLAY = new Set(['cobble', 'path'])
// The ways texture is a torus of tile cells, so a resident tile needs no re-layout as the head moves. Must exceed the widest selection in tiles (select.js radius 320 m).
const WAY_CELLS = 16
const WAY_SPAN_M = WAY_CELLS * TILE

const toLinear = (b) => { const c = b / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
const toSRGB = (l) => Math.round(255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055))

/** The ground tiles as one sampler2DArray. All but OVERLAY are divided by their per-channel linear mean (to DETAIL_MEAN) so they modulate the vertex colour without shifting its hue or brightness. */
async function loadGroundArray() {
  const data = new Uint8Array(TILE_PX * TILE_PX * 4 * LAYERS.length)
  const cv = new OffscreenCanvas(TILE_PX, TILE_PX), cx = cv.getContext('2d', { willReadFrequently: true })
  await Promise.all(LAYERS.map(async (name, layer) => {
    const url = `/terrain/${layerFile(name)}`
    const res = await fetch(url)
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`)
    const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none' })
    if (bmp.width !== bmp.height || (bmp.width !== TILE_PX && bmp.width !== TILE_PX / 2)) throw new Error(`${url}: ${bmp.width}x${bmp.height}, ground tiles are ${TILE_PX} or ${TILE_PX / 2} square`)
    cx.clearRect(0, 0, TILE_PX, TILE_PX)
    cx.drawImage(bmp, 0, 0, TILE_PX, TILE_PX)
    const px = cx.getImageData(0, 0, TILE_PX, TILE_PX).data, mean = [0, 0, 0], base = layer * TILE_PX * TILE_PX * 4
    if (OVERLAY.has(name)) { data.set(px, base); return }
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

const glf = (n) => n.toFixed(3)
const rockAxis = /* glsl */ `(vAxis < 0.5 ? vP.xz : vAxis < 1.5 ? vP.xy : vP.zy)`
// A face's plane: 0 xz, 1 xy, 2 zy. Flat, so one fetch serves it and the mip stays clean on a steep face.
const VERT_COMMON = /* glsl */ `
  vP = (modelMatrix * vec4(position, 1.0)).xyz;
  vec3 an = abs(normal);
  vAxis = an.y >= max(an.x, an.z) ? 0.0 : (an.z > an.x ? 1.0 : 2.0);
`

// The one-fetch program. The bake promises each triangle here is one layer or full rock (scripts/bake/ways.mjs), so the provoking vertex speaks for all three corners. A way's tiles are not normalised and carry no ground colour, so their core takes colour from the light as the blend overlay does: the two must match across the cut.
const CHEAP = {
  key: 'pocket-ground-cheap',
  vertDecl: /* glsl */ `
    attribute vec4 ground;
    const float GROUND_METRES[${LAYERS.length}] = float[${LAYERS.length}](${LAYERS.map((n) => glf(layerMetres(n))).join(', ')});
    flat varying float vLayer, vAxis, vInvScale;
    varying vec3 vP;
  `,
  vertBody: /* glsl */ `
    {
      ${VERT_COMMON}
      vLayer = normal.y <= ${glf(CLIFF_FULL)} ? ${glf(LAYER.rock)} : ground.x;
      vInvScale = 1.0 / GROUND_METRES[int(vLayer)];
      if (abs(ground.x - ${glf(LAYER.cobble)}) < 0.5 || abs(ground.x - ${glf(LAYER.path)}) < 0.5) vColor = vec3(pow(ground.w / 255.0 * ${glf(LIGHT_SCALE)}, 2.2) * ${glf(DETAIL_MEAN)});
    }
  `,
  fragDecl: /* glsl */ `
    uniform highp sampler2DArray uGround;
    flat varying float vLayer, vAxis, vInvScale;
    varying vec3 vP;
  `,
  fragBody: /* glsl */ `
    diffuseColor.rgb *= texture(uGround, vec3(${rockAxis} * vInvScale, vLayer)).rgb / ${glf(DETAIL_MEAN)};
  `,
}

// The blending program. Three vec4 varyings hold the layers' weights, expanded from the stored (A, B, w), and only layers present are fetched. Then rock from the normal, frayed by the rock tile as Aurora's cliffs are, then the ways.
const SLOTS = [0, 1, 2].map((v) => [0, 1, 2, 3].map((c) => v * 4 + c).filter((i) => i < LAYERS.length))
const weightLine = (v) => {
  const ids = `vec4(${[0, 1, 2, 3].map((c) => glf(v * 4 + c)).join(', ')})`
  return `vGw${v} = wA * (1.0 - step(0.5, abs(${ids} - ground.x))) + wB * (1.0 - step(0.5, abs(${ids} - ground.y)));`
}
const fetchLayer = (v, i) => {
  const w = `vGw${v}.${'xyzw'[i - v * 4]}`, m = glf(layerMetres(LAYERS[i]))
  return `if (${w} > ${W_EPS}) g += ${w} * textureGrad(uGround, vec3(vP.xz / ${m}, ${glf(i)}), dx / ${m}, dy / ${m}).rgb;`
}
const fetchLayers = () => [0, 1, 2].flatMap((v) => SLOTS[v].filter((i) => !OVERLAY.has(LAYERS[i])).map((i) => fetchLayer(v, i))).join('\n        ')
const metresOf = (name) => glf(layerMetres(name))
const BLEND = {
  key: 'pocket-ground-blend',
  vertDecl: /* glsl */ `
    attribute vec4 ground;
    varying vec4 vGw0, vGw1, vGw2;
    flat varying float vAxis;
    varying vec3 vP;
    varying float vCliff, vLight;
  `,
  vertBody: /* glsl */ `
    {
      ${VERT_COMMON}
      float wB = ground.z / 255.0, wA = 1.0 - wB;
      ${[0, 1, 2].map(weightLine).join('\n      ')}
      vCliff = 1.0 - smoothstep(${glf(CLIFF_FULL)}, ${glf(CLIFF_FLAT)}, normal.y);
      vLight = pow(ground.w / 255.0 * ${glf(LIGHT_SCALE)}, 2.2);
    }
  `,
  fragDecl: /* glsl */ `
    uniform highp sampler2DArray uGround;
    uniform sampler2D uWays;
    varying vec4 vGw0, vGw1, vGw2;
    flat varying float vAxis;
    varying vec3 vP;
    varying float vCliff, vLight;
  `,
  fragBody: /* glsl */ `
    {
      vec2 dx = dFdx(vP.xz), dy = dFdy(vP.xz);
      vec2 wd = (1.0 - texture(uWays, vP.xz / ${glf(WAY_SPAN_M)}).rg) * ${glf(WAY_RANGE_M)};
      vec2 wa = max(vec2(0.05), fwidth(wd));
      float cliff = 0.0;
      vec3 r = vec3(0.0);
      if (vCliff > ${W_EPS}) {
        vec2 ra = ${rockAxis} / ${metresOf('rock')};
        r = textureGrad(uGround, vec3(ra, ${glf(LAYER.rock)}), dFdx(ra), dFdy(ra)).rgb;
        float tone = dot(r, vec3(0.3333)) / ${glf(DETAIL_MEAN)} - 1.0;
        cliff = smoothstep(0.3, 0.7, clamp(vCliff + tone * vCliff * (1.0 - vCliff) * 2.0, 0.0, 1.0));
      }
      vec3 g = vec3(0.0);
      if (cliff < 0.998) {
        ${fetchLayers()}
      }
      vec3 col = diffuseColor.rgb * mix(g, r, cliff) / ${glf(DETAIL_MEAN)};
      float open = 1.0 - cliff;
      if (open > ${W_EPS} && wd.y < ${glf(PATH_HALF_M + 0.4)}) {
        vec3 t = textureGrad(uGround, vec3(vP.xz / ${metresOf('path')}, ${glf(LAYER.path)}), dx / ${metresOf('path')}, dy / ${metresOf('path')}).rgb;
        float d = wd.y + max(-0.33, 0.15 - dot(t, vec3(0.3333))) * 1.2;
        col = mix(col, t * vLight, (1.0 - smoothstep(${glf(PATH_HALF_M)} - wa.y, ${glf(PATH_HALF_M)} + wa.y, d)) * open);
      }
      if (open > ${W_EPS} && wd.x < ${glf(ROAD_HALF_M + 0.4)}) {
        vec4 t = textureGrad(uGround, vec3(vP.xz / ${metresOf('cobble')}, ${glf(LAYER.cobble)}), dx / ${metresOf('cobble')}, dy / ${metresOf('cobble')});
        float d = wd.x + (1.0 - t.a) * ${glf(ROAD_FRAY_M)};
        col = mix(col, t.rgb * vLight, (1.0 - smoothstep(${glf(ROAD_HALF_M)} - wa.x, ${glf(ROAD_HALF_M)} + wa.x, d)) * open);
      }
      diffuseColor.rgb = col;
    }
  `,
}

function groundMaterial(program, lighting, uniforms, parameters) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...parameters })
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${program.vertDecl}`).replace('#include <color_vertex>', `#include <color_vertex>\n${program.vertBody}`)
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${program.fragDecl}`).replace('#include <color_fragment>', `#include <color_fragment>\n${program.fragBody}`)
  }
  m.customProgramCacheKey = () => program.key
  lighting.patch(m, { mode: 'vertex', cacheKey: program.key })
  return m
}

/** The torus of tile way masks the blend program reads, updated as tiles become resident. */
function createWays(renderer) {
  const side = WAY_CELLS * WAY_TEXELS
  const tex = new THREE.DataTexture(new Uint8Array(side * side * 2), side, side, THREE.RGFormat)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.minFilter = tex.magFilter = THREE.LinearFilter
  tex.needsUpdate = true
  renderer.initTexture(tex)
  const none = new Uint8Array(WAY_TEXELS * WAY_TEXELS * 2)
  const src = new THREE.DataTexture(none, WAY_TEXELS, WAY_TEXELS, THREE.RGFormat)
  const held = new Map() // cell -> 'i,j' drawn there
  const at = new THREE.Vector2()
  const cell = (n) => ((n % WAY_CELLS) + WAY_CELLS) % WAY_CELLS
  return {
    tex,
    put(ways) {
      for (const { i, j, data } of ways) {
        const c = cell(i) + cell(j) * WAY_CELLS, tile = `${i},${j}`
        if (held.get(c) === tile) continue
        held.set(c, tile)
        src.image.data = data ?? none
        renderer.copyTextureToTexture(src, tex, null, at.set(cell(i) * WAY_TEXELS, cell(j) * WAY_TEXELS))
      }
    },
  }
}

function geometryOf(data) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(data.position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(data.normal, 3))
  g.setAttribute('color', new THREE.BufferAttribute(data.color, 3))
  g.setAttribute('ground', new THREE.BufferAttribute(data.ground, 4))
  g.setIndex(new THREE.BufferAttribute(data.index, 1))
  g.computeBoundingSphere()
  return g
}

/** Adds the terrain view of `source` (loadSource's result, or null for flat) to `scene`; `lighting` is the stage's WorldLighting; `renderer` takes the way masks. `groundReady` resolves once the ground tiles are on the GPU's way. */
export function createTerrain(scene, source, lighting, renderer) {
  const group = new THREE.Group()
  group.name = 'terrain'
  const rooms = new THREE.Group()
  rooms.name = 'rooms'
  group.add(rooms)
  const chunks = new Map(), chunkTiles = new Map()
  let far = null, farCut = null, lattice = false, covered = null
  const uGround = { value: null }
  let ways = null
  // The far index holds only tiles no chunk covers, swapped in the frame a chunk comes or goes so the two surfaces never overlap and never leave a hole.
  const coverFar = () => {
    if (far === null) return
    const tiles = new Set(lattice ? [] : [...chunkTiles.values()].flat())
    if (covered !== null && tiles.size === covered.size && [...tiles].every((k) => covered.has(k))) return
    covered = tiles
    far.geometry.setDrawRange(0, composeFar(farCut.tiles, tiles, far.geometry.index.array))
    far.geometry.index.needsUpdate = true
  }
  const view = {
    group,
    rooms,
    chunks,
    chunkTiles,
    groundReady: Promise.resolve(),
    /** True while the Debug panel shows far.mesh alone. */
    get lattice() { return lattice },
    /** Debug: far.mesh over the whole island with the room chunks hidden, or back. */
    showLattice(on) {
      lattice = on
      rooms.visible = !on
      coverFar()
    },
    /** Shows `data` (the worker's merged buffers) for chunk `key`, positioned at island point `origin`; replaces the chunk's previous mesh. With `split`, a chunk holding both kinds of triangle pays a second draw so most of it takes the cheap program; without, all of it blends. `tiles` ({ i, j }) are the tiles it covers. */
    setChunk(key, data, origin, split, tiles) {
      const old = chunks.get(key)
      ways.put(data.ways)
      const geometry = geometryOf(data), I = data.index.length
      const twoDraws = split && data.blendStart > 0 && data.blendStart < I
      if (twoDraws) { geometry.addGroup(0, data.blendStart, 0); geometry.addGroup(data.blendStart, I - data.blendStart, 1) }
      const mesh = new THREE.Mesh(geometry, twoDraws ? [cheap, blend] : data.blendStart === I ? cheap : blend)
      mesh.name = `chunk ${key}`
      mesh.position.set(origin.x, 0, origin.z)
      mesh.matrixAutoUpdate = false
      mesh.updateMatrix()
      rooms.add(mesh)
      chunks.set(key, mesh)
      chunkTiles.set(key, tiles.map((t) => `${t.i},${t.j}`))
      if (old !== undefined) { rooms.remove(old); old.geometry.dispose() }
      coverFar()
    },
    dropChunk(key) {
      const old = chunks.get(key)
      if (old === undefined) return
      rooms.remove(old)
      old.geometry.dispose()
      chunks.delete(key)
      chunkTiles.delete(key)
      coverFar()
    },
    setFar(data) {
      if (far !== null) throw new Error('terrain: far.mesh is set once')
      farCut = cutFar(data)
      far = new THREE.Mesh(geometryOf(farCut), cheap)
      far.geometry.index.setUsage(THREE.DynamicDrawUsage)
      far.name = 'far'
      far.matrixAutoUpdate = false
      far.userData = { latticeVerts: farCut.latticeVerts, latticeTris: farCut.latticeTris }
      group.add(far)
      coverFar()
    },
    /** Triangles of every mesh drawn, whether or not the camera sees it. */
    tris() {
      let n = 0
      group.traverseVisible((m) => {
        if (!m.isMesh) return
        const g = m.geometry
        n += Math.min(g.index ? g.index.count : g.attributes.position.count, g.drawRange.count) / 3
      })
      return n
    },
  }
  let cheap = null, blend = null
  if (source === null) {
    group.add(new THREE.Mesh(new THREE.CircleGeometry(FLAT_RADIUS, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: GROUND_COLOUR })))
  } else {
    view.groundReady = loadGroundArray().then((tex) => { uGround.value = tex })
    ways = createWays(renderer)
    cheap = groundMaterial(CHEAP, lighting, { uGround }, {})
    blend = groundMaterial(BLEND, lighting, { uGround, uWays: { value: ways.tex } }, {})
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(SEA_SIZE, SEA_SIZE).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: SEA_COLOUR }))
    sea.position.y = source.manifest.sea
    group.add(sea)
  }
  scene.add(group)
  return view
}
