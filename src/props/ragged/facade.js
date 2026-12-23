import THREE from '../../three-instance.js'
import { LAYER } from '../../textures.js'

/** A pine's LOD2 from its fitted data: solid triangles in the plane of its far card, squashed to a tenth of the tree's depth, to be turned about Y to face her. It is lit as its card is, as one flat thing facing the eye. */
export function buildFacade({ position, shade, uv, index, depth, trunk, gain }, crownLayer, woodLayer) {
  const n = shade.length, g = new THREE.BufferGeometry(), wood = (i) => i >= trunk.first && i < trunk.first + trunk.count
  const set = (name, size, of) => g.setAttribute(name, new THREE.Float32BufferAttribute(Array.from({ length: n }, (_, i) => of(i)).flat(), size))
  set('position', 3, (i) => [position[i * 3], position[i * 3 + 1], position[i * 3 + 2] * depth])
  set('normal', 3, () => [0, 0, 1])
  set('uvProj', 2, (i) => [uv[i * 2], uv[i * 2 + 1]])
  set('texLayer', 1, (i) => [wood(i) ? woodLayer : crownLayer])
  set('color', 3, (i) => Array(3).fill(shade[i] * (wood(i) ? gain.trunk : gain.crown)))
  g.setIndex([...index])
  g.computeBoundingBox(); g.computeBoundingSphere()
  return g
}

export const pineFacade = (data) => buildFacade(data, LAYER.MAT_PINE, LAYER.BARK_PINE)
