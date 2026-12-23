// Draws models.html's plants, rocks and other natural things that are no GLB (src/props/nature.js) in the game's own prop material and texture array.
import * as THREE from 'three'
import { createPropMaterial } from './material.js'
import { bakeFloraCards, floraCard, loadFloraBank } from './props/flora-bank.js'
import { buildNature } from './props/nature.js'
import { turnLimbs } from './props/ragged/limb.js'
import { TEX_SIZE, buildTextureArray, loadImageLayers } from './textures.js'

const GROUND = 0x3fae4a // the see-through sheet at height 0

let kitLoad = null
const kit = () => kitLoad ??= (async () => {
  const atlas = buildTextureArray()
  const [bank] = await Promise.all([loadFloraBank(), loadImageLayers(atlas)])
  const plain = createPropMaterial(atlas, { vertexColors: true, limbTurn: true })
  const snowy = createPropMaterial(atlas, { vertexColors: true, limbTurn: true, snow: true })
  const wire = createPropMaterial(atlas, { vertexColors: true, limbTurn: true })
  Object.assign(wire, { wireframe: true, transparent: true })
  // Flat bright lines, to show on dark needles and on snow, over every triangle, the parts the texture cuts out included: the prop material's own alpha test would drop them all.
  wire.alphaTest = 0
  const compile = wire.onBeforeCompile
  wire.onBeforeCompile = (shader, r) => {
    compile(shader, r)
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'gl_FragColor = vec4( 1.0, 0.8, 0.15, 0.8 );')
  }
  wire.customProgramCacheKey = () => 'models-wire'
  return { atlas, plain, snowy, wire, bank: new Map(bank.map((s) => [s.id, s])) }
})()

async function subject(id, lod = 0) {
  const { bank } = await kit()
  const s = bank.get(id)
  if (!s) return buildNature(id, lod)
  s.geometry.computeBoundingBox()
  return s.geometry
}

/** `{ root, mesh, box, tris, wire }` of nature asset `id` at mesh tier `lod`: its mesh over a sheet marking the ground it is to stand in, its LOD0's bounds, and the material that draws its triangles. */
export async function natureMesh(id, lod = 0) {
  const { plain, snowy, wire } = await kit(), geometry = await subject(id, lod)
  const mesh = new THREE.Mesh(geometry, geometry.getAttribute('aSnow') ? snowy : plain), b = (lod ? await subject(id) : geometry).boundingBox
  mesh.frustumCulled = false
  const reach = 0.6 * Math.max(b.max.x - b.min.x, b.max.z - b.min.z, 0.5 * b.max.y)
  const ground = new THREE.Mesh(new THREE.CircleGeometry(reach, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: GROUND, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }))
  ground.position.set((b.min.x + b.max.x) / 2, 0, (b.min.z + b.max.z) / 2)
  ground.name = 'ground'
  return { root: new THREE.Group().add(mesh, ground), mesh, box: b, tris: (geometry.index ?? geometry.attributes.position).count / 3, wire }
}

/** Its far card as the game photographs it: `{ pixels, ext, size }`, the square picture top row first, the quad it fills and its width. */
export async function natureCard(renderer, id) {
  const { atlas } = await kit(), full = await subject(id), b = full.boundingBox, geometry = turnLimbs(full.clone(), new THREE.Vector3(0, 0, 1))
  const s = { id, geometry, height: b.max.y, radius: Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z) }
  const [{ pixels }] = bakeFloraCards(renderer, atlas, [s])
  geometry.dispose()
  return { pixels, ext: floraCard(s), size: TEX_SIZE }
}
