// Draws models.html's plants, rocks and other natural things that are no GLB (src/props/nature.js) in the game's own prop material and texture array.
import * as THREE from 'three'
import { createPropMaterial } from './material.js'
import { bakeFloraCards, floraCard, loadFloraBank } from './props/flora-bank.js'
import { buildNature } from './props/nature.js'
import { TEX_SIZE, buildTextureArray, loadImageLayers } from './textures.js'

const GROUND = 0x3fae4a // the see-through sheet at height 0
const SNOW = 0.55 // the season's snow a snow tree is shown under

let kitLoad = null
const kit = () => kitLoad ??= (async () => {
  const atlas = buildTextureArray()
  const [bank] = await Promise.all([loadFloraBank(), loadImageLayers(atlas)])
  const plain = createPropMaterial(atlas, { vertexColors: true, limbTurn: true })
  const snowy = createPropMaterial(atlas, { vertexColors: true, limbTurn: true, seasons: true })
  // Snow of its own, at every height, whatever the shared season says.
  const compile = snowy.onBeforeCompile
  snowy.onBeforeCompile = (shader, r) => {
    compile(shader, r)
    shader.uniforms.uSnow = { value: SNOW }
    shader.uniforms.uSnowLine = { value: -1e6 }
  }
  const wire = createPropMaterial(atlas, { vertexColors: true, limbTurn: true })
  Object.assign(wire, { wireframe: true, transparent: true, opacity: 0.35 })
  wire.color.setHex(0)
  return { atlas, plain, snowy, wire, bank: new Map(bank.map((s) => [s.id, s])) }
})()

async function subject(id) {
  const { bank } = await kit()
  const s = bank.get(id)
  if (!s) return buildNature(id)
  s.geometry.computeBoundingBox()
  return { geometry: s.geometry, snow: false }
}

/** `{ root, mesh, box, tris, wire }` of nature asset `id`: its mesh over a sheet marking the ground it is to stand in, the mesh's bounds, and the material that draws its triangles. */
export async function natureMesh(id) {
  const { plain, snowy, wire } = await kit(), { geometry, snow } = await subject(id)
  const mesh = new THREE.Mesh(geometry, snow ? snowy : plain), b = geometry.boundingBox
  mesh.frustumCulled = false
  const reach = 0.6 * Math.max(b.max.x - b.min.x, b.max.z - b.min.z, 0.5 * b.max.y)
  const ground = new THREE.Mesh(new THREE.CircleGeometry(reach, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: GROUND, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false }))
  ground.position.set((b.min.x + b.max.x) / 2, 0, (b.min.z + b.max.z) / 2)
  ground.name = 'ground'
  return { root: new THREE.Group().add(mesh, ground), mesh, box: b, tris: (geometry.index ?? geometry.attributes.position).count / 3, wire }
}

/** Its far card as the game photographs it: `{ pixels, ext, size }`, the square picture top row first, the quad it fills and its width. */
export async function natureCard(renderer, id) {
  const { atlas } = await kit(), { geometry } = await subject(id), b = geometry.boundingBox
  const s = { id, geometry, height: b.max.y, radius: Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z) }
  const [{ pixels }] = bakeFloraCards(renderer, atlas, [s])
  return { pixels, ext: floraCard(s), size: TEX_SIZE }
}
