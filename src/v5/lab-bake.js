// Shared by the island and lab viewers: a baked room's binary (scripts/bake-v5-island.mjs) decoded, and its top surface meshed at a stride.
import THREE from '../three-instance.js'

export const SKIRT = 30 // how far a room's edge drops to hide its seam with the next
const lin = (v) => Math.pow(v, 2.2)

/** Index entry r plus its r<id>.bin buffer: top, rgb, own, treeData [x,y,z,scale], bushData [x,y,z,radius], all in island coordinates. */
export function decodeRoom(r, buf) {
  const N = r.n * r.n
  let o = 0
  const take = (T, len) => { const a = new T(buf, o, len); o += len * T.BYTES_PER_ELEMENT; return a }
  const room = { ...r, top: take(Float32Array, N), rgb: take(Uint8Array, N * 3), own: take(Uint8Array, N) }
  room.treeData = take(Float32Array, r.trees * 4); room.bushData = take(Float32Array, r.bushes * 4)
  return room
}

/** A dock (terra.js `docks`, offset by `origin`) as planks on posts down to the sea floor: a stand-in for the procedural one. */
export function dockMesh({ at, dir, len, y }, origin = [0, 0]) {
  const g = new THREE.Group(), wood = new THREE.MeshLambertMaterial({ color: 0x7a5a3a })
  g.position.set(origin[0] + at[0], y, origin[1] + at[1])
  g.rotation.y = Math.atan2(dir[0], dir[1])
  for (let t = 0; t < len; t += 0.5) g.add(new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.08, 0.4), wood).translateZ(t + 0.25))
  for (let t = 0.5; t < len; t += 3) for (const sx of [-1.1, 1.1]) g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, y + 8), wood).translateX(sx).translateY(-(y + 8) / 2 + 0.3).translateZ(t))
  return g
}

// Room r's top surface at stride s: quads anchored on island points that are multiples of s, kept where the room owns the anchor, so every room's quads tile the island at every stride without overlap. Where a kept quad's neighbour is not kept, its edge drops SKIRT m as a wall in both windings, hiding the step to whatever the next room draws there.
export function heightMesh(r, s, material) {
  const { n, top, rgb, own } = r, [ox, oz] = r.origin
  const i0 = (((-ox) % s) + s) % s, j0 = (((-oz) % s) + s) % s, cols = Math.floor((n - 1 - i0) / s), rows = Math.floor((n - 1 - j0) / s)
  const K = (a, b) => (j0 + b * s) * n + i0 + a * s
  const ok = new Uint8Array(cols * rows)
  for (let b = 0; b < rows; b++) for (let a = 0; a < cols; a++) {
    ok[b * cols + a] = own[K(a, b)] && [K(a, b), K(a + 1, b), K(a, b + 1), K(a + 1, b + 1)].every((k) => top[k] === top[k]) ? 1 : 0
  }
  const kept = (a, b) => a >= 0 && b >= 0 && a < cols && b < rows && ok[b * cols + a] === 1
  const pos = [], col = [], nor = [], idx = [], vid = new Int32Array((cols + 1) * (rows + 1)).fill(-1)
  const h = (a, b) => { const k = K(Math.min(cols, Math.max(0, a)), Math.min(rows, Math.max(0, b))); return top[k] === top[k] ? top[k] : null }
  const colour = (a, b) => {
    const i = i0 + a * s, j = j0 + b * s, half = s >> 1, c = [0, 0, 0]
    let m = 0
    for (let y = Math.max(0, j - half); y <= Math.min(n - 1, j + half); y++) for (let x = Math.max(0, i - half); x <= Math.min(n - 1, i + half); x++) {
      const k = y * n + x
      if (!own[k]) continue
      c[0] += rgb[k * 3]; c[1] += rgb[k * 3 + 1]; c[2] += rgb[k * 3 + 2]; m++
    }
    const k = K(a, b)
    return m ? c.map((v) => lin(v / m / 255)) : [0, 1, 2].map((q) => lin(rgb[k * 3 + q] / 255))
  }
  const vert = (a, b) => {
    const q = b * (cols + 1) + a
    if (vid[q] >= 0) return vid[q]
    const y = h(a, b), dx = (h(a + 1, b) ?? y) - (h(a - 1, b) ?? y), dz = (h(a, b + 1) ?? y) - (h(a, b - 1) ?? y), l = Math.hypot(dx, 2 * s, dz)
    vid[q] = pos.length / 3
    pos.push(ox + i0 + a * s, y, oz + j0 + b * s); nor.push(-dx / l, (2 * s) / l, -dz / l); col.push(...colour(a, b))
    return vid[q]
  }
  for (let b = 0; b < rows; b++) for (let a = 0; a < cols; a++) {
    if (!ok[b * cols + a]) continue
    const p = vert(a, b), q = vert(a + 1, b), u = vert(a, b + 1), w = vert(a + 1, b + 1)
    idx.push(p, u, q, q, u, w)
    for (const [na, nb, [a1, b1], [a2, b2], nx, nz] of [[a, b - 1, [a, b], [a + 1, b], 0, -1], [a, b + 1, [a, b + 1], [a + 1, b + 1], 0, 1], [a - 1, b, [a, b], [a, b + 1], -1, 0], [a + 1, b, [a + 1, b], [a + 1, b + 1], 1, 0]]) {
      if (kept(na, nb)) continue
      const v0 = pos.length / 3
      for (const [ea, eb] of [[a1, b1], [a2, b2]]) {
        const y = h(ea, eb), c = colour(ea, eb).map((v) => v * 0.5), x = ox + i0 + ea * s, z = oz + j0 + eb * s
        pos.push(x, y, z, x, y - SKIRT, z); nor.push(nx, 0, nz, nx, 0, nz); col.push(...c, ...c)
      }
      idx.push(v0, v0 + 1, v0 + 2, v0 + 2, v0 + 1, v0 + 3, v0, v0 + 2, v0 + 1, v0 + 2, v0 + 3, v0 + 1)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1))
  geo.computeBoundingSphere()
  return new THREE.Mesh(geo, material)
}
