// The nonhuman peoples' folk standing in their settlements (design/pocket/workstreams/peoples.md): each `folk` entry of a built settlement (render/settlements.js, `{ people, role, x, y, z, yaw, perch?, seated? }`) is a baked puppet of its own people's mesh in its own look, doing its role's clip where it stands. Each mesh is one settled material, so the folk of a people are one draw; they do not walk.

import THREE from '../../three-instance.js'
import { mulberry32 } from '../../sim/mathx.js'
import { hash32, keyHash } from '../../sim/score.js'
import { LOD_DEG, LOD_STEP, distAt, ladderTier } from './critters.js'
import { makePuppet } from './baked-puppet.js'
import { lodFadeS, makePuppetMaterials, makeSettledMaterial } from './puppet.js'
import { dressPlain, loadPeopleMesh, nativeLook, paintPuppet } from './humans.js'
import { underside } from './townsfolk.js'
import { lazyLoad } from '../lazy-load.js'

// Which mesh each people's role stands on.
const MESH = {
  mirefolk: { fisher: 'mirefolk-male-a', 'egg-tender': 'mirefolk-female-a', herder: 'mirefolk-male-a', elder: 'mirefolk-female-a' },
  bonewardens: { warden: 'bonewardens-male-a', keeper: 'bonewardens-female-a', elder: 'bonewardens-male-a' },
  windsworn: { sentinel: 'windsworn-male-a', roost: 'windsworn-male-a', falconer: 'windsworn-male-a', elder: 'windsworn-male-a' },
  rememberers: { listener: 'rememberers-female-e', scribe: 'rememberers-female-e' },
}
const GENDER = (mesh) => (mesh.includes('-female-') ? 'female' : 'male')
// What a role does where it stands; a `seated` entry sits whatever its role.
const CLIP = { fisher: 'idle', 'egg-tender': 'gather', herder: 'idle', elder: 'talk-gesture', warden: 'idle', keeper: 'gather', sentinel: 'idle', roost: 'idle', falconer: 'gather', listener: 'idle', scribe: 'gather' }
const MESHES = [...new Set(Object.values(MESH).flatMap((roles) => Object.values(roles)))]
// Puppets a mesh keeps ready: the folk of one people within sight at once.
const PUPPETS = 8
// Metres from a settlement's folk within which the meshes are wanted.
const LOAD_M = 250
// The mesh is drawn out to 4 times the distance a person subtends LOD_DEG of arc, then not at all.
const REACH = [LOD_STEP ** 2]
const RUNGS = 1
// Folk entries of a site that are human characters drawn as townsfolk guests (the speaker's figure, main.js), not here.
const GUESTS = new Set(['hermit'])

const UP = new THREE.Vector3(0, 1, 0)
const _pos = new THREE.Vector3()
const _quat = new THREE.Quaternion()
const _scl = new THREE.Vector3()
const _mat = new THREE.Matrix4()

export class SettlementFolk {
  /** `settlements` the Settlements layer; `patch(material, cacheKey)` lights a material; `seed` the world's. */
  constructor(scene, { settlements, seed }) {
    this.settlements = settlements
    this.seed = seed
    this.batch = new THREE.Group()
    this.batch.name = 'v2-settlement-folk'
    scene.add(this.batch)
    this.plains = new Map(MESHES.map((mesh) => [mesh, makeSettledMaterial(`settlement-folk-${mesh}`)]))
    this.materials = [...this.plains.values()]
    this.pools = new Map()
    this.state = new WeakMap()
    this.shown = []
    this.assets = null
    this.lazy = lazyLoad(() => this.load())
    this.ready = this.lazy.ready
  }

  async load() {
    const assets = await Promise.all(MESHES.map(async (mesh) => [mesh, await loadPeopleMesh(mesh)]))
    this.assets = new Map(assets)
    for (const [mesh, asset] of assets) {
      const plain = this.plains.get(mesh)
      dressPlain(plain, asset)
      const puppets = Array.from({ length: PUPPETS }, () => {
        const mats = makePuppetMaterials(`settlement-folk-${mesh}`, plain)
        return makePuppet(asset, mats, { clipFade: 0.25 })
      })
      this.pools.set(mesh, { asset, free: puppets, sitY: underside(asset, 'sit-idle').y, durations: Object.fromEntries(asset.clips.map((c) => [c.name, c.duration])) })
    }
    return true
  }

  _stateOf(f, site, index) {
    let st = this.state.get(f)
    if (st !== undefined) return st
    const roles = MESH[f.people]
    if (roles === undefined) throw new Error(`SettlementFolk: no mesh for the people ${f.people}`)
    const mesh = roles[f.role]
    if (mesh === undefined) throw new Error(`SettlementFolk: ${f.people} has no ${f.role} on a mesh`)
    const vkey = hash32(this.seed, keyHash(site.id), index, 0x5e77)
    st = { mesh, vkey, lod: RUNGS, puppet: null, at: mulberry32(vkey)() * 8, look: null }
    this.state.set(f, st)
    return st
  }

  _release(st) {
    st.puppet.release()
    this.batch.remove(st.puppet.group)
    this.pools.get(st.mesh).free.push(st.puppet)
    st.puppet = null
  }

  /** Once a frame, with the head's world position and the frame's seconds. */
  update(head, dt) {
    if (this.assets === null) {
      for (const site of this.settlements.sites) {
        for (const f of site.folk) if (Math.hypot(f.x - head.x, f.z - head.z) < LOAD_M) { this.lazy.want(); return }
      }
      return
    }
    for (const site of this.settlements.sites) {
      for (let i = 0; i < site.folk.length; i++) {
        const f = site.folk[i]
        if (GUESTS.has(f.people)) continue
        const st = this._stateOf(f, site, i)
        const pool = this.pools.get(st.mesh)
        const size = pool.asset.sizeM
        st.lod = ladderTier(distAt(size, LOD_DEG), REACH, RUNGS, Math.hypot(f.x - head.x, f.y - head.y, f.z - head.z), st.lod)
        if (st.lod === RUNGS) {
          // A dissolving puppet is drawn until its clock finishes, so it is stepped here or it is never released.
          if (st.puppet !== null) { st.puppet.show(-1, lodFadeS()); st.puppet.step(dt); if (st.puppet.done) this._release(st) }
          continue
        }
        if (st.puppet === null) {
          const p = pool.free.pop()
          if (p === undefined) throw new Error(`SettlementFolk: more than ${PUPPETS} ${st.mesh} in sight at once`)
          if (st.look === null) st.look = nativeLook(GENDER(st.mesh), pool.asset.vary, st.vkey, f.role)
          paintPuppet(p, st.look)
          st.puppet = p
          this.batch.add(p.group)
        }
        const p = st.puppet
        const clip = f.seated ? 'sit-idle' : CLIP[f.role]
        p.show(0, lodFadeS())
        p.play(clip, 0, st.at)
        p.step(dt)
        const k = (size * st.look.scale) / pool.asset.height
        _pos.set(f.x, f.seated ? f.y - pool.sitY * k : f.y, f.z)
        // The mesh looks down its +X, as the townsfolk's does.
        _quat.setFromAxisAngle(UP, f.yaw + Math.PI / 2)
        _scl.setScalar(k)
        p.group.matrix.compose(_pos, _quat, _scl)
        p.group.matrixWorldNeedsUpdate = true
      }
    }
  }

  dispose() {
    this.batch.removeFromParent()
    for (const m of this.materials) m.dispose()
  }
}
