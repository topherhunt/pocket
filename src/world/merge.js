// Merges decoded terrain meshes (src/world/mesh.js) into one drawable buffer set. Three-free, so the decode worker and the node gates share it.
import { decodeOct } from './mesh.js'

// Vertex colours are baked as sRGB bytes; the shader wants linear floats.
const LINEAR = Float32Array.from({ length: 256 }, (_, v) => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})

/**
 * @param {import('./mesh.js').QuantMesh[]} meshes
 * @param {{ x: number, z: number }} origin  island point the positions are made relative to, so a far-from-zero chunk keeps float32 precision
 * @returns {{ position: Float32Array, normal: Float32Array, color: Float32Array, ground: Uint8Array, index: Uint16Array|Uint32Array, blendStart: number, tris: number, box: { min: number[], max: number[] } }}
 * The box is in the same origin-relative space; the index holds every mesh's one-fetch triangles first, blendStart indices of them.
 */
export function mergeMeshes(meshes, origin) {
  let V = 0, I = 0
  for (const m of meshes) { V += m.pos.length / 3; I += m.index.length }
  const position = new Float32Array(V * 3), normal = new Float32Array(V * 3), color = new Float32Array(V * 3), ground = new Uint8Array(V * 4)
  const index = V > 65535 ? new Uint32Array(I) : new Uint16Array(I)
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  const base = []
  let v0 = 0, i0 = 0
  for (const m of meshes) {
    base.push(v0)
    const n = m.pos.length / 3
    for (let v = 0; v < n; v++) {
      const o = (v0 + v) * 3
      const x = m.x0 + m.pos[v * 3] * m.hstep - origin.x, y = (m.ybase + m.pos[v * 3 + 1]) / 100, z = m.z0 + m.pos[v * 3 + 2] * m.hstep - origin.z
      position[o] = x; position[o + 1] = y; position[o + 2] = z
      if (x < min[0]) min[0] = x; if (x > max[0]) max[0] = x
      if (y < min[1]) min[1] = y; if (y > max[1]) max[1] = y
      if (z < min[2]) min[2] = z; if (z > max[2]) max[2] = z
      const [nx, ny, nz] = decodeOct(m.nrm[v * 2], m.nrm[v * 2 + 1])
      normal[o] = nx; normal[o + 1] = ny; normal[o + 2] = nz
      ground.set(m.ground.subarray(v * 4, v * 4 + 4), (v0 + v) * 4)
      color[o] = LINEAR[m.col[v * 3]]; color[o + 1] = LINEAR[m.col[v * 3 + 1]]; color[o + 2] = LINEAR[m.col[v * 3 + 2]]
    }
    v0 += n
  }
  meshes.forEach((m, n) => { for (let k = 0; k < m.blendStart; k++) index[i0++] = m.index[k] + base[n] })
  const blendStart = i0
  meshes.forEach((m, n) => { for (let k = m.blendStart; k < m.index.length; k++) index[i0++] = m.index[k] + base[n] })
  if (V === 0) throw new Error('mergeMeshes: no vertices')
  return { position, normal, color, ground, index, blendStart, tris: I / 3, box: { min, max } }
}
