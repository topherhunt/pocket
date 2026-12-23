// Draws models.html's plants, rocks and other natural things that are no GLB (src/props/nature.js) in the game's own prop material and texture array.
import * as THREE from 'three'
import { createPropMaterial } from './material.js'
import { bakeFloraCards, floraCard, loadFloraBank } from './props/flora-bank.js'
import { buildNature } from './props/nature.js'
import { turnLimbs } from './props/ragged/limb.js'
import { MOSS_STATES, shownIndex } from './props/ragged/moss.js'
import { TEX_SIZE, buildTextureArray, loadImageLayers } from './textures.js'

const GROUND = 0x3fae4a // the see-through sheet at height 0

let kitLoad = null
const kit = () => kitLoad ??= (async () => {
  const atlas = buildTextureArray()
  const [bank] = await Promise.all([loadFloraBank(), loadImageLayers(atlas)])
  const plain = createPropMaterial(atlas, { vertexColors: true, limbTurn: true })
  const snowy = createPropMaterial(atlas, { vertexColors: true, limbTurn: true, snow: true })
  const mossy = createPropMaterial(atlas, { vertexColors: true, limbTurn: true, mossHalves: true })
  const [wire, mossWire] = [false, true].map((mossHalves) => lines(createPropMaterial(atlas, { vertexColors: true, limbTurn: true, mossHalves })))
  return { atlas, plain, snowy, mossy, wire, mossWire, bank: new Map(bank.map((s) => [s.id, s])) }
})()

/** Makes a prop material draw flat bright lines, to show on dark needles and on snow, over every triangle, the parts the texture cuts out included: its own alpha test would drop them all. */
function lines(material) {
  const compile = material.onBeforeCompile, key = material.customProgramCacheKey()
  Object.assign(material, { wireframe: true, transparent: true, alphaTest: 0 })
  material.onBeforeCompile = (shader, r) => {
    compile(shader, r)
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'gl_FragColor = vec4( 1.0, 0.8, 0.15, 0.8 );')
  }
  material.customProgramCacheKey = () => `models-wire ${key}`
  return material
}

async function subject(id, lod = 0) {
  const { bank } = await kit()
  const s = bank.get(id)
  if (!s) return buildNature(id, lod)
  s.geometry.computeBoundingBox()
  return s.geometry
}

const hideOf = (state) => { const s = MOSS_STATES.find((s) => s.name === state); if (!s) throw new Error(`models: no moss state "${state}"`); return s.hide }
/** The moss states nature asset `id` can be shown in, by name; [] for one without. */
export const mossStates = async (id) => ((await subject(id)).getAttribute('aMoss') ? MOSS_STATES.map((s) => s.name) : [])

/** `{ root, mesh, box, tris, wire }` of nature asset `id` at mesh tier `lod`, in moss state `state` if it has them: its mesh over a sheet marking the ground it is to stand in, its LOD0's bounds, and the material that draws its triangles. */
export async function natureMesh(id, lod = 0, state = null) {
  const { plain, snowy, mossy, wire, mossWire } = await kit(), geometry = await subject(id, lod), moss = geometry.getAttribute('aMoss')
  // The game sets aMossHide per instance; this lone mesh says it on every vertex.
  if (moss) geometry.setAttribute('aMossHide', new THREE.Float32BufferAttribute(new Float32Array(moss.count).fill(state ? hideOf(state) : 0), 1))
  const mesh = new THREE.Mesh(geometry, moss ? mossy : geometry.getAttribute('aSnow') ? snowy : plain), b = (lod ? await subject(id) : geometry).boundingBox
  mesh.frustumCulled = false
  const reach = 0.6 * Math.max(b.max.x - b.min.x, b.max.z - b.min.z, 0.5 * b.max.y)
  const ground = new THREE.Mesh(new THREE.CircleGeometry(reach, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: GROUND, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }))
  ground.position.set((b.min.x + b.max.x) / 2, 0, (b.min.z + b.max.z) / 2)
  ground.name = 'ground'
  return { root: new THREE.Group().add(mesh, ground), mesh, box: b, tris: (geometry.index ?? geometry.attributes.position).count / 3, wire: moss ? mossWire : wire }
}

/** Its far card, in moss state `state` if it has them, as the game photographs it: `{ pixels, ext, size }`, the square picture top row first, the quad it fills and its width. */
export async function natureCard(renderer, id, state = null) {
  const { atlas } = await kit(), full = await subject(id), b = full.boundingBox, geometry = turnLimbs(full.clone(), new THREE.Vector3(0, 0, 1))
  if (state) geometry.setIndex(shownIndex(full, hideOf(state)))
  const s = { id, geometry, height: b.max.y, radius: Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z) }
  const [{ pixels }] = bakeFloraCards(renderer, atlas, [s])
  geometry.dispose()
  return { pixels, ext: floraCard(s), size: TEX_SIZE }
}
