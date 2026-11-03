// The terrain view: merged .mesh chunks (one vertex-coloured mesh per CHUNK_TILES x CHUNK_TILES tiles, built by the decode worker), far.mesh beneath them, the sea. stream.js decides what is resident; this holds the meshes. A flat ground is a plain disc.
import THREE from '../../three-instance.js'

const FLAT_RADIUS = 400
const GROUND_COLOUR = new THREE.Color(0x5d7a45)
// far.mesh is a 16 m lattice of the top surface; sunk and offset so the resident tiles always win the depth test over it.
const FAR_SINK_M = 2
const SEA_SIZE = 6000
const SEA_COLOUR = 0x1f4d7a

function geometryOf(data) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(data.position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(data.normal, 3))
  g.setAttribute('color', new THREE.BufferAttribute(data.color, 3))
  g.setIndex(new THREE.BufferAttribute(data.index, 1))
  g.computeBoundingSphere()
  return g
}

/** Adds the terrain view of `source` (loadSource's result, or null for flat) to `scene`. */
export function createTerrain(scene, source) {
  const group = new THREE.Group()
  group.name = 'terrain'
  const chunks = new Map()
  let far = null
  const view = {
    group,
    chunks,
    /** Shows `data` (the worker's merged buffers) for chunk `key`, positioned at island point `origin`; replaces the chunk's previous mesh. */
    setChunk(key, data, origin) {
      const old = chunks.get(key)
      const mesh = new THREE.Mesh(geometryOf(data), material)
      mesh.name = `chunk ${key}`
      mesh.position.set(origin.x, 0, origin.z)
      mesh.matrixAutoUpdate = false
      mesh.updateMatrix()
      group.add(mesh)
      chunks.set(key, mesh)
      if (old !== undefined) { group.remove(old); old.geometry.dispose() }
    },
    dropChunk(key) {
      const old = chunks.get(key)
      if (old === undefined) return
      group.remove(old)
      old.geometry.dispose()
      chunks.delete(key)
    },
    setFar(data) {
      if (far !== null) throw new Error('terrain: far.mesh is set once')
      far = new THREE.Mesh(geometryOf(data), farMaterial)
      far.name = 'far'
      far.position.y = -FAR_SINK_M
      far.matrixAutoUpdate = false
      far.updateMatrix()
      group.add(far)
    },
    /** Triangles of every mesh held, whether or not the camera sees it. */
    tris() {
      let n = 0
      for (const m of group.children) n += m.geometry.index ? m.geometry.index.count / 3 : m.geometry.attributes.position.count / 3
      return n
    },
  }
  const material = new THREE.MeshLambertMaterial({ vertexColors: true })
  const farMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 })
  if (source === null) {
    group.add(new THREE.Mesh(new THREE.CircleGeometry(FLAT_RADIUS, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: GROUND_COLOUR })))
  } else {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(SEA_SIZE, SEA_SIZE).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: SEA_COLOUR }))
    sea.position.y = source.manifest.sea
    group.add(sea)
  }
  scene.add(group)
  return view
}
