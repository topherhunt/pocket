// Flora view: one InstancedMesh per `species/form` over low-poly stand-in shapes, tinted per species through vertex colour (stylized art placeholder; real generator banks come later, v5-client.md §B Budget). No BatchedMesh.
import THREE from '../../three-instance.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const TRUNK = 0x5b4632
// Canopy colour per baked species (scripts/bake/dress.mjs banks); a species not listed here throws.
const CANOPY = {
  'oak-proc': 0x4f7a3a, pine: 0x2f5a3a, 'mangrove-3': 0x3f6b4a, 'drowned-1': 0x4a6358, 'lanternfruit-4': 0x7a8a3a,
  'strangler-proc': 0x3d6e44, 'bristlecone-1': 0x5d7050, 'joshua-proc': 0x8a8a4e, 'juniper-2': 0x5a7a60,
  'candelabra-1': 0x9a8a4a, thicket: 0x44652f,
}

// Shapes are modelled at scale 1; each part is (geometry, y of its middle, colour).
function part(source, y, colour) {
  const geometry = source.index === null ? source : source.toNonIndexed()
  geometry.translate(0, y, 0)
  const c = new THREE.Color(colour)
  const n = geometry.attributes.position.count
  const rgb = new Float32Array(n * 3)
  for (let v = 0; v < n; v++) { rgb[v * 3] = c.r; rgb[v * 3 + 1] = c.g; rgb[v * 3 + 2] = c.b }
  geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
  geometry.deleteAttribute('uv')
  return geometry
}
const FORMS = {
  conifer: (c) => [
    part(new THREE.CylinderGeometry(0.25, 0.35, 2, 4, 1, true), 1, TRUNK),
    part(new THREE.ConeGeometry(2, 5, 5, 1, true), 3.5, c),
    part(new THREE.ConeGeometry(1.4, 4, 5, 1, true), 6.5, c),
  ],
  broadleaf: (c) => [
    part(new THREE.CylinderGeometry(0.3, 0.4, 3, 5, 1, true), 1.5, TRUNK),
    part(new THREE.OctahedronGeometry(2.6, 0).scale(1, 0.8, 1), 5, c),
  ],
  // Stilt roots: four slanted legs splay from the trunk's waist to the mud under a low flat crown.
  mangrove: (c) => [
    part(new THREE.CylinderGeometry(0.2, 0.3, 2, 5, 1, true), 2.2, TRUNK),
    part(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 3, 1, true).rotateZ(0.5).translate(0.55, 0, 0), 1.1, TRUNK),
    part(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 3, 1, true).rotateZ(-0.5).translate(-0.55, 0, 0), 1.1, TRUNK),
    part(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 3, 1, true).rotateX(0.5).translate(0, 0, -0.55), 1.1, TRUNK),
    part(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 3, 1, true).rotateX(-0.5).translate(0, 0, 0.55), 1.1, TRUNK),
    part(new THREE.OctahedronGeometry(2.1, 0).scale(1, 0.55, 1), 3.9, c),
  ],
  bush: (c) => [part(new THREE.OctahedronGeometry(1, 0).scale(1, 0.7, 1), 0.6, c)],
  scrub: (c) => [part(new THREE.ConeGeometry(0.9, 2.2, 4, 1, true), 1.1, c)],
}

function shapeOf(key) {
  const [species, form] = key.split('/')
  if (CANOPY[species] === undefined) throw new Error(`flora: no canopy colour for species ${species}`)
  if (FORMS[form] === undefined) throw new Error(`flora: no stand-in shape for form ${form}`)
  return mergeGeometries(FORMS[form](CANOPY[species]), false)
}

/** Adds the flora view to `scene`. */
export function createFlora(scene) {
  const group = new THREE.Group()
  group.name = 'flora'
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  const meshes = new Map()
  scene.add(group)
  return {
    group,
    /**
     * Replaces everything drawn: `items` maps 'species/form' to packed x, y, z, scale, yaw (5 numbers an instance).
     */
    set(items) {
      for (const [key, packed] of items) {
        const n = packed.length / 5
        let mesh = meshes.get(key)
        if (mesh === undefined || mesh.instanceMatrix.count < n) {
          if (mesh !== undefined) { group.remove(mesh); mesh.dispose() }
          const geometry = mesh === undefined ? shapeOf(key) : mesh.geometry
          mesh = new THREE.InstancedMesh(geometry, material, Math.max(256, 2 ** Math.ceil(Math.log2(n))))
          mesh.name = key
          mesh.frustumCulled = false
          mesh.count = 0
          group.add(mesh)
          meshes.set(key, mesh)
        }
        const a = mesh.instanceMatrix.array
        for (let k = 0; k < n; k++) {
          const x = packed[k * 5], y = packed[k * 5 + 1], z = packed[k * 5 + 2], s = packed[k * 5 + 3], yaw = packed[k * 5 + 4]
          const c = Math.cos(yaw) * s, sn = Math.sin(yaw) * s, o = k * 16
          a[o] = c; a[o + 1] = 0; a[o + 2] = -sn; a[o + 3] = 0
          a[o + 4] = 0; a[o + 5] = s; a[o + 6] = 0; a[o + 7] = 0
          a[o + 8] = sn; a[o + 9] = 0; a[o + 10] = c; a[o + 11] = 0
          a[o + 12] = x; a[o + 13] = y; a[o + 14] = z; a[o + 15] = 1
        }
        mesh.count = n
        mesh.visible = n > 0
        mesh.instanceMatrix.needsUpdate = true
      }
      for (const [key, mesh] of meshes) if (!items.has(key)) { mesh.count = 0; mesh.visible = false }
    },
    instances() {
      let n = 0
      for (const m of meshes.values()) n += m.count
      return n
    },
    tris() {
      let n = 0
      for (const m of meshes.values()) n += m.count * m.geometry.attributes.position.count / 3
      return n
    },
    /** Meshes with at least one instance: the draw calls flora costs. */
    draws() {
      let n = 0
      for (const m of meshes.values()) if (m.visible) n++
      return n
    },
  }
}
