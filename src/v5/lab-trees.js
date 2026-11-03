// The lab's real trees: the tree bank's pine and oak (props/tree-bank.js), LOD0 and LOD1 meshes near the eye and impostor cards past FAR, one InstancedMesh per species and tier. Positions are lab coordinates.
import THREE from '../three-instance.js'
import { TREE_BANK_SPECIES, buildTreeBank, bakeTreeImpostors, treeImpostorLayers } from '../props/tree-bank.js'
import { buildTextureArray, loadImageLayers } from '../textures.js'
import { createPropMaterial } from '../material.js'

export const FAR = 100, NEAR = 40 // metres: cards past FAR, LOD1 past NEAR, LOD0 inside
const FORM = { conifer: 'pine', broadleaf: 'oak' } // biome tree form -> bank species
const HEIGHT = { pine: 16, oak: 14 } // metres at scale 1

/** Resolves once the atlas is loaded and the cards are photographed. The bank plants pine only; oak is switched on here, before the bank is built. */
export async function createLabTrees(renderer) {
  TREE_BANK_SPECIES.oak.planted = true
  const atlas = buildTextureArray()
  await loadImageLayers(atlas)
  const bank = buildTreeBank({ billboard: true })
  bakeTreeImpostors(renderer, atlas)
  const material = createPropMaterial(atlas, { billboardLayers: treeImpostorLayers(), vertexColors: true })
  const species = bank.variants.map((v) => v.species)
  const scale = bank.variants.map((v, i) => HEIGHT[v.species] / bank.tiers[0].geometries[i].userData.tree.height)
  const stands = species.map(() => []) // per species: flat [x, y, z, size] runs
  const meshes = []
  const group = new THREE.Group()
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
  let last = null

  function rebuild() {
    for (const row of meshes) for (const mesh of row) { group.remove(mesh); mesh.dispose() }
    meshes.length = 0
    stands.forEach((list, v) => {
      const cap = list.length / 4
      meshes.push(bank.tiers.map((tier) => {
        const mesh = new THREE.InstancedMesh(tier.geometries[v], material, Math.max(1, cap))
        mesh.count = 0
        mesh.frustumCulled = false
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
        group.add(mesh)
        return mesh
      }))
    })
    last = null
  }
  rebuild() // update() indexes meshes every frame, even in a scrub room that never calls add()

  return {
    group,
    /** Add trees of a biome form from flat [x, y, z, size] runs, shifted by (dx, dz). Scrub has no bank tree and is skipped (returns false). */
    add(form, list, dx = 0, dz = 0) {
      const v = species.indexOf(FORM[form])
      if (v < 0) return false
      for (let t = 0; t < list.length; t += 4) stands[v].push(list[t] + dx, list[t + 1], list[t + 2] + dz, list[t + 3])
      rebuild()
      return true
    },
    count: () => stands.reduce((n, l) => n + l.length / 4, 0),
    /** Re-sort the trees into tiers by distance from eye once it has moved 4 m. */
    update(eye) {
      if (last && last.distanceToSquared(eye) < 16) return
      last = (last ?? new THREE.Vector3()).copy(eye)
      stands.forEach((list, v) => {
        const n = [0, 0, 0]
        for (let t = 0; t < list.length; t += 4) {
          const d = Math.hypot(list[t] - eye.x, list[t + 1] - eye.y, list[t + 2] - eye.z), tier = d < NEAR ? 0 : d < FAR ? 1 : 2
          const sz = list[t + 3] * scale[v]
          m.compose(p.set(list[t], list[t + 1] - 0.15, list[t + 2]), q.setFromAxisAngle(up, t * 0.618 * Math.PI), s.setScalar(sz))
          meshes[v][tier].setMatrixAt(n[tier]++, m)
        }
        for (let tier = 0; tier < 3; tier++) { meshes[v][tier].count = n[tier]; meshes[v][tier].instanceMatrix.needsUpdate = true }
      })
    },
  }
}
