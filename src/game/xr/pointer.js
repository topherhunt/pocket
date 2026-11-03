// Panel raycast: the first hit of a ray (a controller's -Z, or the desktop cursor) on the registered panel objects. Panels register as they open; nothing registers yet.
import THREE from '../../three-instance.js'

const ray = new THREE.Raycaster()
const origin = new THREE.Vector3()
const dir = new THREE.Vector3()
const MAX_M = 6

export function createPointer() {
  const panels = new Set()
  return {
    panels,
    /** The nearest { object, point, distance } hit by the ray of `node` (an Object3D pointing down -Z), or null. */
    cast(node) {
      if (panels.size === 0) return null
      node.getWorldPosition(origin)
      dir.set(0, 0, -1).transformDirection(node.matrixWorld)
      ray.set(origin, dir)
      ray.far = MAX_M
      return ray.intersectObjects([...panels], true)[0] ?? null
    },
  }
}
