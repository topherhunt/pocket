// One merged mesh, one draw call, of which any of its parts are drawn: the triangles of those that are lie packed at the front of its index. A village's houses, and its props.
import THREE from '../three-instance.js'

export class PartedMesh {
  /** `attributes` [name, array, size]s; `index` every part's triangles, a part being any `{ from, count, drawn }` of it. None is drawn at first. */
  constructor(name, attributes, index, parts, material) {
    const geometry = new THREE.BufferGeometry()
    for (const [key, array, size] of attributes) geometry.setAttribute(key, new THREE.BufferAttribute(array, size))
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(index.length), 1))
    geometry.computeBoundingSphere()
    this.index = index
    this.parts = parts
    this.packed = [] // the parts drawn, as they lie in the index, and how much of it they fill
    this.count = 0
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.name = name
    this.mesh.visible = false
  }

  /** Costs an upload of the part's own triangles to draw it, and of those lying after it to stop. */
  draw(part, on) {
    if (part.drawn === on) return
    part.drawn = on
    const { index } = this.mesh.geometry
    let at = this.count
    if (on) {
      index.array.set(this.index.subarray(part.from, part.from + part.count), at)
      this.packed.push(part)
      this.count += part.count
    } else {
      const i = this.packed.indexOf(part)
      at = this.packed.slice(0, i).reduce((n, p) => n + p.count, 0)
      index.array.copyWithin(at, at + part.count, this.count)
      this.packed.splice(i, 1)
      this.count -= part.count
    }
    this.mesh.visible = this.count > 0
    this.mesh.geometry.setDrawRange(0, this.count)
    if (this.count === at) return
    index.addUpdateRange(at, this.count - at)
    index.needsUpdate = true
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    for (const p of this.parts) p.drawn = false
  }
}
