// Placeholder creature bodies, shared by the wild and the guardians (design/pocket/systems/v5-client.md §C): one tinted box per creature, scaled to its size. A corrupted body is black with a red glow. `bodyLook` is pure; `createBodies(THREE)` builds the meshes.

const ELEMENT_COLOR = {
  Fire: 0xd9531e, Water: 0x2f78d6, Flora: 0x3f9e3f, Stone: 0x8a7f72, Wind: 0xa9d8e8,
  Frost: 0xc4ecf5, Venom: 0x8e3fb5, Gloom: 0x4a3a66, Sinew: 0xb5834a,
}
const CORRUPT = { color: 0x050505, emissive: 0xc01010 }
const SHAPE = { x: 0.5, y: 0.45, z: 1 }

/** { color, emissive } of a body whose first element is `elements[0]`; emissive 0 when clean. */
export function bodyLook(elements, corrupt) {
  if (corrupt) return CORRUPT
  const c = ELEMENT_COLOR[elements[0]]
  if (c === undefined) throw new Error(`bodies: no colour for element ${elements[0]}`)
  return { color: c, emissive: 0 }
}

/** `{ make({ elements, size, corrupt }) -> Mesh, place(mesh, x, y, z, heading), dispose() }`: the mesh's origin is the box centre, so `place` lifts it by half its height. */
export function createBodies(THREE) {
  const geo = new THREE.BoxGeometry(SHAPE.x, SHAPE.y, SHAPE.z)
  const mats = new Map()
  const material = (look) => {
    const key = `${look.color},${look.emissive}`
    if (!mats.has(key)) mats.set(key, new THREE.MeshLambertMaterial({ color: look.color, emissive: look.emissive }))
    return mats.get(key)
  }
  return {
    make({ elements, size, corrupt }) {
      if (!(size > 0)) throw new Error(`bodies: size ${size}`)
      const m = new THREE.Mesh(geo, material(bodyLook(elements, corrupt)))
      m.scale.setScalar(size)
      m.userData.size = size
      return m
    },
    place(mesh, x, y, z, heading) {
      mesh.position.set(x, y + (SHAPE.y / 2) * mesh.userData.size, z)
      mesh.rotation.y = heading
    },
    dispose() {
      geo.dispose()
      for (const m of mats.values()) m.dispose()
      mats.clear()
    },
  }
}

/**
 * The guardians standing at their doors: one body each from `roster` (guardians.js), hidden once beaten or farther than `drawM` from her. Returns `{ sync(x, z), dispose() }`; call `sync` each frame with her position.
 */
export function mountGuardianBodies({ scene, bodies, roster, beaten, drawM = Infinity }) {
  const meshes = roster.map((g) => {
    const m = bodies.make({ elements: g.elements, size: g.size, corrupt: g.corrupt })
    bodies.place(m, g.x, g.y, g.z, (3 * Math.PI) / 2 - g.yaw) // g.yaw points at the door; the body faces back into its room
    scene.add(m)
    return [g, m]
  })
  return {
    sync(x, z) { for (const [g, m] of meshes) m.visible = !beaten(g.id) && Math.hypot(g.x - x, g.z - z) <= drawM },
    dispose() { for (const [, m] of meshes) scene.remove(m) },
  }
}
