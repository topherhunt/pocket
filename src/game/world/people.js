// People on the shared meshes (design/pocket/systems/v5-client.md §C People): the survivor sitting on his driftwood log by the wreck, a few townsfolk standing at doors, and the trainers, the nonhuman peoples' on their own meshes, loaded when one first comes near. One settled material and one instanced draw per mesh; a person is mesh-drawn within SHOW_M and absent past it. A look's `layer` and colours are per-instance (humans.js paintPuppet), the seam the skins work writes through.

import THREE from '../../three-instance.js'
import { cloneBones, makePuppetMaterials, makeSettledMaterial } from '../../v2/render/puppet.js'
import { bakedRoot, cullBakedTo, makePuppet, setBakedClock } from '../../v2/render/baked-puppet.js'
import { HUMAN_MESH, NAMED, dressPlain, loadPeopleMesh, loadWardrobe, nativeLook, paintPuppet, rollHumanLook, townOutfit } from '../../v2/render/humans.js'
import { PEOPLES } from '../play/trainer-peoples.js'
import { hash32 } from '../../sim/score.js'

const SHOW_M = 70
const POOL = { male: 8, female: 6 }
const NATIVE_POOL = 4 // of one nonhuman mesh in sight at once
const FACE = -Math.PI / 2 // the meshes look down their +X; a heading is atan2(x, z) of the way they face
const HUMAN_M = 1.75 // a person's height before the look's scale
const THIGH = 0.05
const FOLK_PER_TOWN = 5
const LOG = { radius: 0.25, length: 2.6, color: 0x6b5a44 }

// The seated pelvis underside in the clip's first frame, in asset units (townsfolk.js underside).
function underside(asset, clip) {
  const copies = new Map()
  const rig = cloneBones(asset.root, copies)
  const mixer = new THREE.AnimationMixer(rig)
  mixer.clipAction(asset.clips.find((c) => c.name === clip)).play()
  mixer.update(0)
  rig.updateMatrixWorld(true)
  const byName = new Map([...copies.values()].map((b) => [b.name, b]))
  const at = new THREE.Vector3()
  for (const l of asset.legs) at.add(byName.get(THREE.PropertyBinding.sanitizeNodeName(l.chain[0])).getWorldPosition(new THREE.Vector3()))
  at.divideScalar(asset.legs.length)
  return at.y - THIGH * asset.height
}

/** Everyone to draw: the survivor first, FOLK_PER_TOWN per town, then a hermit per hermitage, as { id, gender, look, outfit, clip, x, y, z, heading, seat }. `wardrobes` is { male, female } of loadWardrobe's `looks`; `ground.surface(x, z)` seats the townsfolk. */
export function peopleOf(world, ground, wardrobes, trainers) {
  const { survivor, towns, hermitages } = world.places
  const out = [{ id: 'survivor', gender: 'male', look: NAMED.survivor, outfit: 'survivor', clip: 'sit-idle', x: survivor.x, y: survivor.y, z: survivor.z, heading: survivor.yaw, seat: survivor.seat }]
  for (const town of towns) {
    town.buildings.slice(0, FOLK_PER_TOWN).forEach((b, k) => {
      const key = hash32(b.seed, k)
      const gender = k % 2 === 0 ? 'male' : 'female'
      const nx = Math.sin(b.yaw), nz = Math.cos(b.yaw)
      const x = b.door.x + nx * 1.4, z = b.door.z + nz * 1.4
      out.push({ id: `${town.id}:${k}`, gender, look: rollHumanLook(key, gender), outfit: townOutfit(wardrobes[gender], town.biome, b.trade, key), clip: 'idle', x, y: ground.surface(x, z), z, heading: Math.atan2(nx, nz), seat: 0 })
    })
  }
  for (const h of hermitages) {
    const gender = hash32(h.seed, 0x4e41) % 2 === 0 ? 'male' : 'female'
    out.push({ id: h.id, gender, look: rollHumanLook(h.seed, gender), outfit: gender === 'male' ? 'm-hermit' : 'f-hermit', clip: 'idle', x: h.foot.x, y: h.foot.y, z: h.foot.z, heading: h.yaw, seat: 0 })
  }
  for (const t of trainers) {
    const gender = t.seed % 2 === 0 ? 'male' : 'female'
    const { meshes } = PEOPLES[t.people ?? 'humans']
    if (meshes !== null) {
      out.push({ id: t.id, mesh: meshes[t.seed % meshes.length], seedKey: t.seed, look: null, clip: 'idle', x: t.x, y: t.y, z: t.z, roams: true, heading: (t.seed % 628) / 100, seat: 0 })
      continue
    }
    out.push({ id: t.id, gender, look: rollHumanLook(t.seed, gender), outfit: townOutfit(wardrobes[gender], t.biome, 'trader', t.seed), clip: 'idle', x: t.x, y: t.y, z: t.z, roams: t.x === undefined, heading: (t.seed % 628) / 100, seat: 0 })
  }
  return out
}

/** The survivor's log: a cylinder along the shore under the seat. */
function logMesh(survivor) {
  const g = new THREE.CylinderGeometry(LOG.radius, LOG.radius, LOG.length, 8).rotateZ(Math.PI / 2)
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: LOG.color }))
  m.name = 'qa-survivor-log'
  m.position.set(survivor.x, survivor.y + LOG.radius, survivor.z)
  m.rotation.y = survivor.yaw
  return m
}

/**
 * Adds the people to `scene`; `whereabouts()` says where each trainer in `trainers` without an x stands now (id -> { x, y, z }), a new Map when the line changed, and `movers()` who is on their feet now (x, y, z, heading, pose each frame). Returns { update(x, z, seconds, dt), stats, dispose() }; call update every frame after the camera moved. `camera` culls the baked bodies to its frustum.
 */
export async function mountPeople({ scene, camera, world, ground, trainers, whereabouts, movers }) {
  const meshes = {}
  for (const g of ['male', 'female']) meshes[g] = await loadPeopleMesh(HUMAN_MESH[g])
  const wardrobes = {}
  for (const g of ['male', 'female']) wardrobes[g] = await loadWardrobe(HUMAN_MESH[g])
  const pools = {}
  const materials = []
  for (const g of ['male', 'female']) {
    const asset = meshes[g]
    const plain = makeSettledMaterial(`people-${HUMAN_MESH[g]}`)
    dressPlain(plain, asset, wardrobes[g])
    materials.push(plain)
    const puppets = Array.from({ length: POOL[g] }, () => {
      const mats = makePuppetMaterials(`people-${HUMAN_MESH[g]}`, plain)
      mats.in.map = mats.out.map = asset.map
      mats.in.needsUpdate = mats.out.needsUpdate = true
      materials.push(mats.in, mats.out)
      return makePuppet(asset, mats, { clipFade: 0.25 })
    })
    pools[g] = { asset, sitY: underside(asset, 'sit-idle'), free: puppets, sizeM: HUMAN_M }
  }
  // A nonhuman mesh streams in the first time one of its people comes near; until then they are not drawn.
  const loading = new Set()
  async function loadNative(mesh) {
    loading.add(mesh)
    const asset = await loadPeopleMesh(mesh)
    const plain = makeSettledMaterial(`people-${mesh}`)
    dressPlain(plain, asset)
    materials.push(plain)
    const puppets = Array.from({ length: NATIVE_POOL }, () => {
      const mats = makePuppetMaterials(`people-${mesh}`, plain)
      materials.push(mats.in, mats.out)
      return makePuppet(asset, mats, { clipFade: 0.25 })
    })
    pools[mesh] = { asset, sitY: underside(asset, 'sit-idle'), free: puppets, sizeM: asset.sizeM }
  }
  scene.add(bakedRoot)
  cullBakedTo(camera)
  const log = logMesh(world.places.survivor)
  scene.add(log)

  let placed = null // the whereabouts the roaming trainers stand at
  const people = peopleOf(world, ground, { male: wardrobes.male.looks, female: wardrobes.female.looks }, trainers).map((p) => ({ ...p, pool: p.mesh ?? p.gender, puppet: null, d: Infinity }))
  const byId = new Map(people.map((p) => [p.id, p]))
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)

  function release(p) {
    p.puppet.release()
    bakedRoot.remove(p.puppet.group)
    pools[p.pool].free.push(p.puppet)
    p.puppet = null
  }

  return {
    stats: () => ({ people: people.length, shown: people.filter((p) => p.puppet !== null).length }),
    update(x, z, seconds, dt) {
      setBakedClock(seconds)
      const where = whereabouts()
      if (where !== placed) {
        placed = where
        for (const p of people) {
          if (!p.roams) continue
          const t = where.get(p.id)
          Object.assign(p, t === undefined ? { x: Infinity, z: Infinity } : { x: t.x, y: t.y, z: t.z }, { clip: 'idle' })
        }
      }
      for (const t of movers()) {
        const p = byId.get(t.id)
        p.x = t.x
        p.y = t.y
        p.z = t.z
        p.heading = t.heading ?? p.heading
        if (p.clip !== t.pose) {
          p.clip = t.pose
          if (p.puppet !== null) p.puppet.play(p.clip)
        }
      }
      for (const p of people) p.d = Math.hypot(p.x - x, p.z - z)
      const near = people.filter((p) => p.d < SHOW_M).sort((a, b) => a.d - b.d)
      for (const p of people) if (p.puppet !== null && !near.includes(p)) release(p)
      for (const p of near) {
        const pool = pools[p.pool]
        if (pool === undefined) {
          if (!loading.has(p.pool)) loadNative(p.pool)
          continue
        }
        if (p.puppet === null) {
          const puppet = pool.free.pop()
          if (puppet === undefined) continue
          p.puppet = puppet
          if (p.mesh === undefined) {
            paintPuppet(puppet, p.look)
            puppet.paint.layer = wardrobes[p.gender].looks.findIndex((l) => l.name === p.outfit)
            if (puppet.paint.layer < 0) throw new Error(`people: ${p.id} wears ${p.outfit}, which the wardrobe lacks`)
          } else {
            if (p.look === null) p.look = nativeLook(p.mesh.includes('-female-') ? 'female' : 'male', pool.asset.vary, p.seedKey, 'folk')
            paintPuppet(puppet, p.look)
          }
          bakedRoot.add(puppet.group)
          puppet.play(p.clip)
          puppet.show(0, 0)
        }
        const k = (pool.sizeM * p.look.scale) / pool.asset.height
        const y = p.y + p.seat - (p.clip === 'sit-idle' ? pool.sitY * k : 0)
        q.setFromAxisAngle(up, p.heading + FACE)
        m.compose(pos.set(p.x, y, p.z), q, s.setScalar(k))
        p.puppet.group.matrix.copy(m)
        p.puppet.group.matrixWorldNeedsUpdate = true
        p.puppet.step(dt)
      }
    },
    dispose() {
      for (const p of people) if (p.puppet !== null) release(p)
      scene.remove(bakedRoot)
      scene.remove(log)
      log.geometry.dispose()
      log.material.dispose()
      for (const mat of materials) mat.dispose()
      for (const w of Object.values(wardrobes)) w.texture.dispose()
    },
  }
}
