// Things that never move, merged into one mesh: one draw call, written to the GPU once and never touched again, drawn whole or not at all. A village's houses, and its props.
import THREE from '../three-instance.js'

export class StillMesh {
  /** `attributes` [name, array, size]s. Hidden once `send` is through. */
  constructor(name, attributes, index, material) {
    const geometry = new THREE.BufferGeometry()
    for (const [key, array, size] of attributes) geometry.setAttribute(key, new THREE.BufferAttribute(array, size))
    geometry.setIndex(new THREE.BufferAttribute(index, 1))
    geometry.computeBoundingSphere()
    this.triangles = index.length / 3
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.name = name
  }

  /** Steps until the GPU holds it. three uploads a mesh when it is first drawn, so this one is drawn with no triangles, wherever she looks. */
  *send() {
    const { mesh } = this
    let sent = false
    mesh.frustumCulled = false
    mesh.geometry.setDrawRange(0, 0)
    mesh.onAfterRender = () => { sent = true }
    while (!sent) yield
    // Not in onAfterRender: a headset's second eye may still have it to draw.
    mesh.onAfterRender = () => {}
    mesh.visible = false
    mesh.geometry.setDrawRange(0, Infinity)
    mesh.frustumCulled = true
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
  }
}
