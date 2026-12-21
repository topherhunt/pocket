// Treasure chests drawn and worked by hand (design/pocket/systems/economy.md §Treasure chests). A hand's trigger at the lid grabs it, and the lid follows the hand about its hinge; past LID.crack the chest is opened and what it holds lies inside. The trigger at a thing takes it: it is hers at once, rides the hand while she holds the trigger and goes into her backpack as she lets go.
// One draw call for every chest within DRAW_M: the chests and what lies in the open ones are one merged mesh, rebuilt when a thing is taken, a lid starts or stops moving, or a chest comes or goes. Lids on the move are one more, and so is a held thing.

import THREE from '../../three-instance.js'
import { createPropMaterial } from '../../material.js'
import { MODEL } from '../../pocket/items/index.js'
import { TOWN_PROPS, loadProp, mapArray } from '../../v2/render/town-props.js'
import { gltfLoader } from '../../v2/render/critters.js'
import { CHEST_REACH_M } from '../play/chests.js'
import { FRONT_M, LID, chestFrame, handAngle, hingeOf, into, lay, lidDistance } from '../play/chest-layout.js'

const DRAW_M = 65
const TEX_PX = 256
/** How near the lid a hand must be to grab it, and how far it may stray before it loses it, metres. */
const LID_M = 0.12, LOST_M = 0.6
/** How near a thing a hand must be to take it, metres: level, below its middle and above it. */
const THING = { level: 0.15, below: 0.15, above: 0.4 }
/** A hand nearer the hinge than this turns the lid no further: a small move there would swing it wildly. */
const AXIS_M = 0.08
const FALL_RAD_S = 5
const FULL = [1, 1, 1]

/** The part of `geo` its index range [from, n] draws, as { pos, nrm, uv, color, idx }. */
function part(geo, [from, n]) {
  const idx = geo.index.array.slice(from, from + n), first = Math.min(...idx), count = Math.max(...idx) - first + 1
  const cut = (name, w) => geo.getAttribute(name).array.slice(first * w, (first + count) * w)
  const c = geo.getAttribute('color'), color = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) color.set([c.getX(first + i), c.getY(first + i), c.getZ(first + i)], i * 3)
  return { pos: cut('position', 3), nrm: cut('normal', 3), uv: cut('uv', 2), color, idx: idx.map((i) => i - first) }
}

/** Pieces ({ mesh: { pos, nrm, uv, color or null, idx }, layer, at: { x, y, z, yaw }, tilt: how far its front is raised about its own x before `at`, radians }) as one geometry in createPropMaterial's attributes. */
function merge(pieces) {
  const verts = pieces.reduce((n, p) => n + p.mesh.pos.length / 3, 0), tris = pieces.reduce((n, p) => n + p.mesh.idx.length, 0)
  const pos = new Float32Array(verts * 3), nrm = new Float32Array(verts * 3), uv = new Float32Array(verts * 2), color = new Float32Array(verts * 3), layer = new Float32Array(verts), idx = new Uint32Array(tris)
  let v = 0, o = 0
  for (const { mesh: m, layer: l, at, tilt = 0 } of pieces) {
    const n = m.pos.length / 3, c = Math.cos(at.yaw), s = Math.sin(at.yaw), ct = Math.cos(tilt), st = Math.sin(tilt)
    for (let k = 0; k < n; k++) {
      const j = k * 3, w = (v + k) * 3
      const py = m.pos[j + 1] * ct + m.pos[j + 2] * st, pz = m.pos[j + 2] * ct - m.pos[j + 1] * st
      const ny = m.nrm[j + 1] * ct + m.nrm[j + 2] * st, nz = m.nrm[j + 2] * ct - m.nrm[j + 1] * st
      pos.set([at.x + m.pos[j] * c + pz * s, at.y + py, at.z - m.pos[j] * s + pz * c], w)
      nrm.set([m.nrm[j] * c + nz * s, ny, -m.nrm[j] * s + nz * c], w)
      color.set(m.color === null ? FULL : m.color.subarray(j, j + 3), w)
    }
    uv.set(m.uv, v * 2)
    layer.fill(l, v, v + n)
    for (let k = 0; k < m.idx.length; k++) idx[o + k] = m.idx[k] + v
    v += n
    o += m.idx.length
  }
  const geo = new THREE.BufferGeometry()
  for (const [name, a, w] of [['position', pos, 3], ['normal', nrm, 3], ['uvProj', uv, 2], ['texLayer', layer, 1], ['color', color, 3]]) geo.setAttribute(name, new THREE.BufferAttribute(a, w))
  geo.setIndex(new THREE.BufferAttribute(idx, 1))
  geo.computeBoundingSphere()
  return geo
}

/** The shipped chest, standing on its foot at its size in metres: { body, lid (about its hinge), hinge, lidBox, foot, map }. */
async function loadChest(size) {
  const gltf = await (await gltfLoader()).loadAsync('gen-props/treasure-chest.glb')
  gltf.scene.updateMatrixWorld(true)
  let mesh = null
  gltf.scene.traverse((o) => { if (o.isMesh) mesh = o })
  const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)
  geo.computeBoundingBox()
  const b = geo.boundingBox, { hinge: raw } = mesh.userData
  if (raw === undefined) throw new Error('chests: the shipped chest has no hinge (tools/mesh/adaptive/hinge.mjs)')
  const hinge = hingeOf(raw, { min: b.min.toArray(), max: b.max.toArray() }, size)
  geo.translate(...hinge.move).scale(hinge.scale, hinge.scale, hinge.scale)
  geo.computeBoundingBox()
  const foot = { hx: geo.boundingBox.max.x, hz: geo.boundingBox.max.z }
  const lid = part(geo, raw.lid), lidBox = { x0: Infinity, y0: Infinity, z0: Infinity, x1: -Infinity, y1: -Infinity, z1: -Infinity }
  for (let i = 0; i < lid.pos.length; i += 3) ['x', 'y', 'z'].forEach((a, k) => {
    lidBox[`${a}0`] = Math.min(lidBox[`${a}0`], lid.pos[i + k])
    lidBox[`${a}1`] = Math.max(lidBox[`${a}1`], lid.pos[i + k])
  })
  for (let i = 0; i < lid.pos.length; i += 3) { lid.pos[i + 1] -= hinge.pivot.y; lid.pos[i + 2] -= hinge.pivot.z }
  const { map } = mesh.material
  mesh.material.dispose()
  return { body: part(geo, raw.body), lid, hinge, lidBox, foot, map }
}

export class ChestMeshes {
  static async create(scene, { game, ground }) {
    const sizes = new Map(Object.values(MODEL).map((m) => [m.mesh, m.size]))
    const [chest, ...things] = await Promise.all([loadChest(TOWN_PROPS['treasure-chest'].size), ...[...sizes].map(([id, size]) => loadProp(id, { size }))])
    const array = mapArray([chest, ...things].map(({ map }) => ({ map, opaque: true })), TEX_PX)
    const models = new Map([...sizes.keys()].map((id, k) => {
      const { geometry: g, foot } = things[k]
      return [id, { layer: k + 1, foot, mesh: { pos: g.getAttribute('position').array, nrm: g.getAttribute('normal').array, uv: g.getAttribute('uv').array, color: null, idx: g.index.array } }]
    }))
    return new ChestMeshes(scene, { game, ground, chest, models, array })
  }

  constructor(scene, { game, ground, chest, models, array }) {
    Object.assign(this, { game, ground, chest, models, array })
    this.group = new THREE.Group()
    this.group.name = 'qa-chests'
    const look = () => createPropMaterial(array, { vertexColors: true, side: THREE.FrontSide })
    this.solid = look()
    this.still = null // the merged mesh
    const most = Math.max(...game.chests.list.map((c) => game.chests.near(c.x, c.z, 2 * DRAW_M).length))
    this.lids = new THREE.InstancedMesh(merge([{ mesh: chest.lid, layer: 0, at: { x: 0, y: 0, z: 0, yaw: 0 } }]), look(), most)
    this.lids.frustumCulled = false // its instances move
    this.lids.count = 0 // drawn as nothing, not hidden, so its program is compiled before she first grabs a lid
    this.group.add(this.lids)
    this.seen = new Map() // chest key -> { chest, frame, units, places, angle, goal, by: the hand on its lid or null }
    this.hands = new Map() // hand id -> { pressed, lid: { s, off } or null, thing: { item, n, mesh, turn, h } or null }
    this.was = ''
    this.v = new THREE.Vector3()
    this.q = new THREE.Quaternion()
    this.m = new THREE.Matrix4()
    this.turn = new THREE.Matrix4()
    scene.add(this.group)
  }

  #see(chest) {
    const key = chest.key.join(), { game, ground } = this
    const units = game.chests.holds(chest) === null ? null : game.chests.units(chest)
    if (!this.seen.has(key)) this.seen.set(key, { chest, frame: chestFrame(ground.surface, chest, this.chest.foot), units: null, places: [], angle: units === null ? 0 : LID.open, goal: units === null ? 0 : LID.open, by: null })
    const s = this.seen.get(key)
    if (units !== s.units) {
      s.units = units
      s.places = units === null ? [] : lay(units.map((u) => this.models.get(MODEL[u.item].mesh).foot), this.chest.hinge.box)
      if (s.by === null) s.goal = units === null ? 0 : LID.open
    }
    return s
  }

  // The chests within `m` of (x, z) whose ground is in, nearest first.
  #near(x, z, m) {
    const { ground } = this, r = FRONT_M
    return this.game.chests.near(x, z, m).filter((c) => [[-r, -r], [r, -r], [-r, r], [r, r]].every(([u, w]) => ground.loaded(c.x + u, c.z + w))).map((c) => this.#see(c))
  }

  #reachable() {
    const { x, z } = this.game.player
    return this.game.fight.on ? [] : this.#near(x, z, CHEST_REACH_M)
  }

  #take(s, slot) {
    return this.game.apply({ type: 'take-from-chest', key: s.chest.key, slot })
  }

  // What a hand at `at` closes on: { s, slot } a thing, { s } a lid, or null.
  #under(at) {
    const { pivot, box } = this.chest.hinge
    let best = null, bd = Infinity
    for (const s of this.#reachable()) {
      const p = into(s.frame, at.x, at.y, at.z)
      if (s.units !== null && s.angle > LID.stay) s.units.forEach((u, slot) => {
        if (u.taken) return
        const d = Math.hypot(p.x - s.places[slot].x, p.z - s.places[slot].z), up = p.y - box.y0 - this.models.get(MODEL[u.item].mesh).foot.h / 2
        if (d <= THING.level && up >= -THING.below && up <= THING.above && d < bd) { best = { s, slot }; bd = d }
      })
    }
    if (best !== null) return best
    for (const s of this.#reachable()) {
      const d = lidDistance(pivot, this.chest.lidBox, s.angle, into(s.frame, at.x, at.y, at.z))
      if (d <= LID_M && d < bd) { best = { s }; bd = d }
    }
    return best
  }

  #letGo(hand) {
    const { s } = hand.lid
    hand.lid = null
    if (s.by !== hand) return // the other hand has it now
    s.by = null
    s.goal = s.angle > LID.stay ? LID.open : 0
  }

  // Works hand `h` ({ id, node, pressed }) into `out`.
  #work(h, out) {
    if (!this.hands.has(h.id)) this.hands.set(h.id, { pressed: false, lid: null, thing: null })
    const hand = this.hands.get(h.id), { pivot } = this.chest.hinge
    h.node.getWorldPosition(this.v)
    h.node.getWorldQuaternion(this.q)
    const pressed = h.pressed && !hand.pressed
    hand.pressed = h.pressed
    const found = pressed ? this.#under(this.v) : null
    if (found !== null) {
      out.used.add(h.id)
      const { s, slot } = found, p = into(s.frame, this.v.x, this.v.y, this.v.z)
      if (slot === undefined) { s.by = hand; hand.lid = { s, off: s.angle - handAngle(pivot, p) } }
      else {
        const got = this.#take(s, slot), model = this.models.get(MODEL[got.item].mesh)
        const mesh = new THREE.Mesh(merge([{ mesh: model.mesh, layer: model.layer, at: { x: 0, y: -model.foot.h / 2, z: 0, yaw: s.frame.yaw + s.places[slot].yaw } }]), this.solid)
        this.group.add(mesh)
        hand.thing = { ...got, mesh, turn: this.q.clone().invert() }
      }
    }
    if (hand.lid !== null) {
      const { s, off } = hand.lid, p = into(s.frame, this.v.x, this.v.y, this.v.z)
      if (!h.pressed || s.by !== hand || !this.#reachable().includes(s) || lidDistance(pivot, this.chest.lidBox, s.angle, p) > LOST_M) this.#letGo(hand)
      else {
        if (Math.hypot(p.y - pivot.y, p.z - pivot.z) > AXIS_M) s.angle = Math.min(LID.open, Math.max(0, handAngle(pivot, p) + off))
        if (s.angle > LID.crack && s.units === null) {
          this.game.apply({ type: 'open-chest', key: s.chest.key })
          this.#see(s.chest)
        }
      }
    }
    if (hand.thing === null) return
    if (!h.pressed) return this.#stow(hand, out)
    hand.thing.mesh.position.copy(this.v)
    hand.thing.mesh.quaternion.copy(this.q).multiply(hand.thing.turn)
  }

  #stow(hand, out) {
    const { mesh, item, n } = hand.thing
    out.got.push({ item, n })
    this.group.remove(mesh)
    mesh.geometry.dispose()
    hand.thing = null
  }

  /** How far off, metres, the nearest chest in reach is that `press` would open or take from; null for none. */
  offer() {
    const s = this.#pressable()
    return s === null ? null : Math.hypot(s.chest.x - this.game.player.x, s.chest.z - this.game.player.z)
  }

  #pressable() {
    return this.#reachable().find((s) => s.units === null || s.units.some((u) => !u.taken)) ?? null
  }

  /** The E key's turn at that chest: opens a shut one and answers { opened: what lies in it }, or takes the next thing and answers { got }. */
  press() {
    const s = this.#pressable()
    if (s.units === null) return { opened: this.game.apply({ type: 'open-chest', key: s.chest.key }) }
    s.goal = LID.open
    return { got: this.#take(s, s.units.findIndex((u) => !u.taken)) }
  }

  /** Every frame. `hands`: [{ id, node, pressed }], a node posed at each hand and whether its trigger is down; none at a desk. Answers { used: the ids whose press closed on a chest, got: [{ item, n }] let go into her backpack }. */
  update(dt, x, z, hands) {
    const near = this.#near(x, z, DRAW_M), out = { used: new Set(), got: [] }
    for (const [key, s] of this.seen) if (!near.includes(s)) this.seen.delete(key)
    for (const h of hands) this.#work(h, out)
    for (const [id, hand] of this.hands) {
      if (hands.some((h) => h.id === id)) continue
      if (hand.lid !== null) this.#letGo(hand)
      if (hand.thing !== null) this.#stow(hand, out)
      this.hands.delete(id)
    }
    for (const s of near) if (s.by === null) s.angle += Math.min(FALL_RAD_S * dt, Math.abs(s.goal - s.angle)) * Math.sign(s.goal - s.angle)
    const moving = near.filter((s) => s.by !== null || s.angle !== s.goal)
    moving.forEach((s, i) => {
      const { x, y, z, yaw } = this.#hinge(s)
      this.lids.setMatrixAt(i, this.m.makeRotationY(yaw).setPosition(x, y, z).multiply(this.turn.makeRotationX(-s.angle)))
    })
    this.lids.count = moving.length
    this.lids.instanceMatrix.needsUpdate = true
    this.#draw(near, moving)
    return out
  }

  // Where `s`'s lid hangs: { x, y, z, yaw }.
  #hinge({ frame: { x, y, z, yaw } }) {
    const { pivot } = this.chest.hinge
    return { x: x + pivot.z * Math.sin(yaw), y: y + pivot.y, z: z + pivot.z * Math.cos(yaw), yaw }
  }

  #draw(near, moving) {
    const now = near.map((s) => `${s.chest.key}:${moving.includes(s) ? 'moving' : s.angle}:${s.units === null ? '' : s.units.map((u) => (u.taken ? 0 : u.item))}`).join(';')
    if (now === this.was) return
    this.was = now
    if (this.still !== null) { this.group.remove(this.still); this.still.geometry.dispose(); this.still = null }
    if (near.length === 0) return
    const pieces = near.flatMap((s) => {
      const { x, y, z, yaw } = s.frame, c = Math.cos(yaw), n = Math.sin(yaw)
      const lid = moving.includes(s) ? [] : [{ mesh: this.chest.lid, layer: 0, at: this.#hinge(s), tilt: s.angle }]
      const things = (s.units ?? []).flatMap((u, slot) => {
        if (u.taken) return []
        const { mesh, layer } = this.models.get(MODEL[u.item].mesh), p = s.places[slot]
        return [{ mesh, layer, at: { x: x + p.x * c + p.z * n, y: y + this.chest.hinge.box.y0, z: z - p.x * n + p.z * c, yaw: yaw + p.yaw } }]
      })
      return [...lid, { mesh: this.chest.body, layer: 0, at: s.frame }, ...things]
    })
    this.still = new THREE.Mesh(merge(pieces), this.solid)
    this.group.add(this.still)
  }

  dispose() {
    this.group.removeFromParent()
    for (const h of this.hands.values()) if (h.thing !== null) h.thing.mesh.geometry.dispose()
    if (this.still !== null) this.still.geometry.dispose()
    this.lids.geometry.dispose()
    this.lids.material.dispose()
    this.lids.dispose()
    this.solid.dispose()
    this.array.dispose()
  }
}
