import * as THREE from 'three'
import { buildTreeOak } from '../props/tree-oak.js'
import { loadTexture } from './textures.js'
import { WIND } from './materials.js'

// The oak the lab compares against: the earlier procedural scoop oak (props/tree-oak.js), drawn through plain
// Lambert here, not the game's prop material.

function swayWood(m) {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = WIND.uTime
    shader.uniforms.uWind = WIND.uWind
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', 'uniform float uTime;\nuniform float uWind;\nvoid main() {')
      .replace('#include <begin_vertex>', `vec3 transformed = position;
        float sh = clamp(position.y / 10.0, 0.0, 1.0);
        transformed.x += uWind * sh * sh * 0.22 * sin(uTime * 1.3 + position.x * 0.35 + position.z * 0.3);`)
  }
  m.customProgramCacheKey = () => 'oak-ref-sway'
  return m
}

export const texBytes = (w, h) => Math.round(w * h * 4 * 4 / 3)

/** The earlier scoop oak (tree-oak.js defaults) at `seed`. */
export function buildScoopOak(seed, height) {
  const { trunk, foliage, stats } = buildTreeOak({ seed, height })
  const wood = new THREE.BufferGeometry()
  wood.setAttribute('position', trunk.attributes.position)
  wood.setAttribute('normal', trunk.attributes.normal)
  wood.setAttribute('uv', trunk.attributes.uvProj)
  wood.setAttribute('color', trunk.attributes.color)
  wood.setIndex(trunk.index)
  const group = new THREE.Group()
  const bark = loadTexture('/trees/bark_oak.png')
  const mat = loadTexture('/trees/mat_oak.png')
  group.add(new THREE.Mesh(wood, swayWood(new THREE.MeshLambertMaterial({ map: bark, vertexColors: true }))))
  group.add(new THREE.Mesh(foliage, swayWood(new THREE.MeshLambertMaterial({ map: mat, vertexColors: true, alphaTest: 0.5, side: THREE.DoubleSide }))))
  return { group, tris: stats.triangles, vertices: stats.vertices, draws: 2, gameDraws: 2, texBytes: 2 * texBytes(128, 128) }
}
