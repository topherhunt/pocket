// People on the shared meshes (design/pocket/systems/v5-client.md §C People): the survivor sitting on his driftwood log by the wreck, a few townsfolk standing at doors, and the trainers, the nonhuman peoples' on their own meshes, loaded when one first comes near. One settled material and one instanced draw per mesh; past the distance their size sets a person is a marionette of the pool the creatures' are in, and past PERSON_GONE_M nothing (design/pocket/wildlife/far-creatures.md "People"). A look's `layer` and colours are per-instance (humans.js paintPuppet), the seam the skins work writes through.

import THREE from '../../three-instance.js'
import { cloneBones, makePuppetMaterials, makeSettledMaterial } from '../../v2/render/puppet.js'
import { bakedRoot, cullBakedTo, makePuppet, setBakedClock } from '../../v2/render/baked-puppet.js'
import { CUT_M, FAR, GONE, MESH, PERSON_GONE_M, rungAt, settle, share, stepRung } from '../../v2/render/marionettes.js'
import { FAR_GUESTS } from '../../v2/render/wild-creatures.js'
import { HUMAN_MESH, NAMED, dressPlain, loadPeopleMesh, loadWardrobe, lookGap, lookTint, nativeLook, paintPuppet, rollHumanLook, townOutfit } from '../../v2/render/humans.js'
import { PEOPLES } from '../play/trainer-peoples.js'
import { hash32, keyHash } from '../../sim/score.js'

const POOL = { male: 8, female: 6 }
const NATIVE_POOL = 4 // of one nonhuman mesh near at once; whoever finds none free stays a marionette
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

/** The index of the photographed look of `far`, a people's marionette, most like `look`. */
const nearest = (look, { looks, regions }) => looks.reduce((best, l, i) => (lookGap(look, l, regions) < lookGap(look, looks[best], regions) ? i : best), 0)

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
 * Adds the people to `scene`; `whereabouts()` says where each trainer in `trainers` without an x stands now (id -> { x, y, z }), a new Map when the line changed, and `movers()` who is on their feet now (x, y, z, heading, pose each frame). Returns { update(x, z, seconds, dt), stats, dispose() }; call update every frame after the camera moved. `camera` culls the bodies to its frustum. `creatures` is the WildCreatures whose marionettes the far ones join: update it after this, each frame.
 */
export async function mountPeople({ scene, camera, creatures, world, ground, trainers, whereabouts, movers }) {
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
    pools[g] = { asset, free: puppets }
  }
  // A nonhuman mesh streams in the first time one of its people comes near; until then they are marionettes.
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
    pools[mesh] = { asset, free: puppets }
  }
  scene.add(bakedRoot)
  cullBakedTo(camera)
  const log = logMesh(world.places.survivor)
  scene.add(log)

  let placed = null // the whereabouts the roaming trainers stand at
  const people = peopleOf(world, ground, { male: wardrobes.male.looks, female: wardrobes.female.looks }, trainers).map((p) => {
    const id = p.mesh ?? HUMAN_MESH[p.gender], far = creatures.people.get(id)
    if (far === undefined) throw new Error(`people: ${id} has no marionette; run tools/creatures/marionette/bake.mjs`)
    const look = p.look ?? nativeLook(p.mesh.includes('-female-') ? 'female' : 'male', far, p.seedKey, 'folk')
    const farLook = p.mesh === undefined ? far.looks.findIndex((l) => l.name === p.outfit) : nearest(look, far)
    if (farLook < 0) throw new Error(`people: ${p.id} wears ${p.outfit}, which has no marionette`)
    const farTint = p.mesh === undefined ? null : lookTint(look, far.looks[farLook], far.regions)
    const k = ((p.mesh === undefined ? HUMAN_M : far.sizeM) * look.scale) / far.sizeM
    // `k` is on a body in metres; `at` the seconds into the clip, one clock for the mesh and the marionette.
    return { ...p, look, far, farLook, farTint, k, size: far.longestM * k, pool: p.mesh ?? p.gender, puppet: null, d: Infinity, at: (keyHash(p.id) % 1000) / 100, was: { x: Infinity, z: Infinity }, from: GONE, to: GONE, p: 1, m: new THREE.Matrix4() }
  })
  const seatM = underside(meshes.male, 'sit-idle') * (meshes.male.sizeM / meshes.male.height) // only the survivor sits
  const byId = new Map(people.map((p) => [p.id, p]))
  const q = new THREE.Quaternion(), pos = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
  const frustum = new THREE.Frustum(), pv = new THREE.Matrix4(), ball = new THREE.Sphere()
  const you = { x: Infinity, z: Infinity }
  let distant = [] // who is some part marionette this frame, nearest first
  creatures.joinFar((marionettes) => {
    for (const p of distant.slice(0, FAR_GUESTS)) {
      const clip = p.far.clips[p.clip], shown = share(p, FAR)
      if (clip === undefined) throw new Error(`people: ${p.id} has no ${p.clip} clip`)
      const at = clip.loop ? ((p.at / clip.dur) % 1) * clip.frames : Math.min(clip.frames - 1, p.at * creatures.roster.fps)
      marionettes.put(p.far.kind, p.m, { start: clip.start, frames: clip.loop ? clip.frames : -clip.frames, at, joints: p.far.joints }, { look: p.farLook, tint: p.farTint, fade: shown === 1 ? 1 : -shown })
    }
  })

  /** Give `p` a mesh, if theirs has loaded and one is free. */
  function take(p) {
    const puppet = pools[p.pool]?.free.pop()
    if (puppet === undefined) return false
    p.puppet = puppet
    paintPuppet(puppet, p.look)
    if (p.mesh === undefined) {
      puppet.paint.layer = wardrobes[p.gender].looks.findIndex((l) => l.name === p.outfit)
      if (puppet.paint.layer < 0) throw new Error(`people: ${p.id} wears ${p.outfit}, which the wardrobe lacks`)
    }
    bakedRoot.add(puppet.group)
    puppet.play(p.clip, 0, p.at)
    puppet.show(0, 0)
    return true
  }

  function release(p) {
    p.puppet.release()
    bakedRoot.remove(p.puppet.group)
    pools[p.pool].free.push(p.puppet)
    p.puppet = null
  }

  return {
    stats: () => ({ people: people.length, meshes: people.filter((p) => p.puppet !== null).length, marionettes: distant.length }),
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
          p.at = 0
          if (p.puppet !== null) p.puppet.play(p.clip)
        }
      }
      const cut = !(Math.hypot(x - you.x, z - you.z) <= CUT_M), eye = camera.matrixWorld.elements[13]
      Object.assign(you, { x, z })
      frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
      for (const p of people) p.d = p.x === Infinity ? Infinity : Math.hypot(p.x - x, p.z - z, p.y - eye)
      distant = []
      for (const p of people.toSorted((a, b) => a.d - b.d)) {
        const moved = !(Math.hypot(p.x - p.was.x, p.z - p.was.z) <= CUT_M)
        p.was.x = p.x
        p.was.z = p.z
        if (p.d > PERSON_GONE_M && p.to === GONE && p.p === 1) continue
        if (p.mesh !== undefined && pools[p.pool] === undefined && !loading.has(p.pool)) loadNative(p.pool)
        const inView = p.d < Infinity && frustum.intersectsSphere(ball.set(pos.set(p.x, p.y + p.size / 2, p.z), p.size))
        const still = cut || moved || !inView
        let rung = rungAt(p.d, p.size, still ? MESH : p.to, PERSON_GONE_M)
        if (rung === MESH && p.puppet === null && !take(p)) rung = FAR
        if (still) settle(p, rung)
        else stepRung(p, rung, dt)
        p.at += dt
        const mesh = share(p, MESH)
        if (p.puppet !== null && mesh === 0 && rung !== MESH) release(p)
        if (p.to === GONE && p.p === 1) continue
        q.setFromAxisAngle(up, p.heading + FACE)
        p.m.compose(pos.set(p.x, p.y + p.seat - (p.clip === 'sit-idle' ? seatM * p.k : 0), p.z), q, s.setScalar(p.k))
        if (inView && share(p, FAR) > 0) distant.push(p)
        if (p.puppet === null) continue
        const { asset } = pools[p.pool]
        p.puppet.group.matrix.copy(p.m).scale(s.setScalar(asset.sizeM / asset.height))
        p.puppet.group.matrixWorldNeedsUpdate = true
        p.puppet.step(dt)
        if (p.puppet.baked) p.puppet.hold(mesh)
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
