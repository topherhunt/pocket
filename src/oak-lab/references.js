import * as THREE from 'three'
import { buildTreeOak } from '../props/tree-oak.js'
import { loadTexture } from './textures.js'
import { WIND } from './materials.js'

// The two oaks the lab compares against: the shipped TRELLIS mesh (public/flora/oak-trunk-3.*) and the earlier
// procedural scoop oak (props/tree-oak.js). Both draw through plain Lambert here, not the game's prop material.

/** Parses a flora bin: position f32x3, uv f32x2, index u16, normal i8x3, color u8x3, texLayer u8 (src/props/flora-bank.js). */
function parseFloraBin(buf, meta) {
  if (meta.wideIndex) throw new Error('oak-trunk-3 unexpectedly has a 32-bit index')
  const v = meta.vertices, n = meta.indices
  let at = 0
  const take = (Type, count) => {
    const a = new Type(buf.slice(at, at + count * Type.BYTES_PER_ELEMENT))
    at += count * Type.BYTES_PER_ELEMENT
    return a
  }
  const pos = take(Float32Array, v * 3), uv = take(Float32Array, v * 2), index = take(Uint16Array, n)
  const nrm = take(Int8Array, v * 3), col = take(Uint8Array, v * 3), layer = take(Uint8Array, v)
  if (at !== buf.byteLength) throw new Error(`oak-trunk-3.bin: parsed ${at} of ${buf.byteLength} bytes`)
  return { pos, uv, index, nrm, col, layer }
}

function layerGeometry(d, want) {
  const idx = []
  for (let i = 0; i < d.index.length; i += 3) if (d.layer[d.index[i]] === want) idx.push(d.index[i], d.index[i + 1], d.index[i + 2])
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2))
  g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(d.nrm, (x) => x / 127), 3))
  g.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(d.col, (x) => x / 255), 3))
  g.setIndex(idx)
  g.computeBoundingSphere()
  return g
}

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

/** The shipped oak, scaled so its height is `height` metres. Returns { group, tris, draws, textures }. */
export async function loadShippedOak(height) {
  const meta = (await (await fetch('/flora/flora.json')).json())['oak-trunk-3']
  const buf = await (await fetch('/flora/oak-trunk-3.bin')).arrayBuffer()
  const d = parseFloraBin(buf, meta)
  const bark = loadTexture('/flora/oak-trunk-3-0.png'), leaf = loadTexture('/flora/oak-trunk-3-1.png')
  const group = new THREE.Group()
  const scale = height / meta.height
  let tris = 0
  for (const [layer, map] of [[0, bark], [1, leaf]]) {
    const g = layerGeometry(d, layer)
    tris += g.index.count / 3
    const m = swayWood(new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide }))
    group.add(new THREE.Mesh(g, m))
  }
  group.scale.setScalar(scale)
  return { group, tris, vertices: meta.vertices, draws: 2, gameDraws: 1, texBytes: 2 * texBytes(128, 128), nativeHeight: meta.height }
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
