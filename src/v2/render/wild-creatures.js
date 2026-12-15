import * as THREE from 'three'
import { CARD_RUNGS, LOD_DEG, LOD_HYSTERESIS, LOD_STEP, distAt, ladderTier, lodReach } from './critters.js'
import { CardRung } from './card-rung.js'
import { levelScale } from '../../pocket/stats.js'
import { cardPicture } from './shared-cards.js'
import { photograph } from '../../props/card-cache.js'
import { glowKey, glowShader, glowTime } from '../../creature-glow.js'
import { easeAir, flyOnly, hoverM } from '../../pocket/posture.js'

// The roster on the island (design/pocket/wildlife/renderer.md): a creature in view is LOD 0 of its species, one InstancedMesh per species made when the first of it comes near (a species with none near is not drawn), or past its mesh a heading card of the shared SharedCards pool (card-rung.js). Geometry, bone-pose texels and the colour atlas come from tools/creatures/ship-roster.mjs (public/creatures/roster/); the vertex shader skins from the pose texture, each instance's clips riding in per-instance attributes.
// What moves and what notices her is src/pocket/wild-world.js; this file only draws it.

export const DRAW = {
  max: 160, // creatures at once, meshes and cards together; the nearest win
  drawM: 210, // nothing is drawn past this, however large
  blendS: 0.2, // seconds to cross-fade between clips
  cardBakesPerFrame: 2, // species pictures photographed in one update
}

// Mesh out to 4 times the distance a body subtends LOD_DEG of arc, card out to the wildlife cards' reach (the CARD_RUNGS ladder's last), then nothing.
const RUNGS = 2
const STEPS = [LOD_STEP ** 2, LOD_STEP ** (CARD_RUNGS - 1)]
const CARD_IDS = DRAW.max + 32
const AIR_FLY_M = 0.4
const FLOWN = new Set(['idle', 'walk', 'run', 'alert', 'graze'])

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v)

/** Fetch roster.json, geo.bin, anim.bin and the atlas from `base`. */
export async function loadRoster(base = '/creatures/roster/') {
  const get = async (f, kind) => {
    const r = await fetch(base + f)
    if (!r.ok) throw new Error(`roster: ${f} ${r.status}`)
    return r[kind]()
  }
  const [roster, geo, anim] = await Promise.all([get('roster.json', 'json'), get('geo.bin', 'arrayBuffer'), get('anim.bin', 'arrayBuffer')])
  const atlas = await new THREE.TextureLoader().loadAsync(base + 'atlas.webp')
  return { roster, geo, anim, atlas }
}

/** A rustle in the undergrowth, synthesised: band-passed noise in three short swells. */
export function rustleBuffer(ctx) {
  const sr = ctx.sampleRate
  const n = Math.ceil(0.5 * sr)
  const buffer = ctx.createBuffer(1, n, sr)
  const out = buffer.getChannelData(0)
  let seed = 0x7e57, lp = 0, hp = 0
  const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1
  for (let i = 0; i < n; i++) {
    const t = i / sr
    const swell = [0.02, 0.17, 0.3].reduce((s, at) => s + (t > at ? Math.exp(-(t - at) * 14) * Math.min(1, (t - at) * 90) : 0), 0)
    lp += (rand() - lp) * 0.35
    hp += (lp - hp) * 0.08
    out[i] = (lp - hp) * swell * 0.7
  }
  return buffer
}

const VERT_DECLS = /* glsl */ `
  uniform highp sampler2D uPose;
  attribute vec4 aInstA;
  attribute vec4 aInstB;
  attribute vec4 aJoint;
  attribute vec4 aWeight;
  vec4 wcTexel( float i ) {
    int n = int( i );
    int w = textureSize( uPose, 0 ).x;
    return texelFetch( uPose, ivec2( n % w, n / w ), 0 );
  }
  vec3 wcRot( vec4 q, vec3 v ) {
    vec3 t = 2.0 * cross( q.xyz, v );
    return v + q.w * t + cross( q.xyz, t );
  }
  // clip = ( first texel, frames (negative: plays once), frame position, joints ).
  void wcSkin( vec4 clip, vec3 p, vec3 n, float amount, inout vec3 po, inout vec3 no ) {
    float frames = abs( clip.y );
    float f0 = floor( clip.z );
    float f1 = clip.y > 0.0 ? mod( f0 + 1.0, frames ) : min( f0 + 1.0, frames - 1.0 );
    float u = clip.z - f0;
    float b0 = clip.x + f0 * clip.w * 2.0;
    float b1 = clip.x + f1 * clip.w * 2.0;
    for ( int k = 0; k < 4; k ++ ) {
      float w = aWeight[ k ];
      if ( w <= 0.0 ) continue;
      float j = aJoint[ k ] * 2.0;
      vec4 qa = wcTexel( b0 + j );
      vec4 qb = wcTexel( b1 + j );
      vec4 q = normalize( mix( qa, dot( qa, qb ) < 0.0 ? - qb : qb, u ) );
      vec3 t = mix( wcTexel( b0 + j + 1.0 ).xyz, wcTexel( b1 + j + 1.0 ).xyz, u );
      po += amount * w * ( wcRot( q, p ) + t );
      no += amount * w * wcRot( q, n );
    }
  }
`

const SKIN = /* glsl */ `
  vec4 wcA = aInstA;
  vec4 wcB = aInstB;
  vec3 wcP = vec3( 0.0 );
  vec3 wcN = vec3( 0.0 );
  wcSkin( wcA, position, objectNormal, 1.0 - wcB.w, wcP, wcN );
  if ( wcB.w > 0.0 ) wcSkin( vec4( wcB.xyz, wcA.w ), position, objectNormal, wcB.w, wcP, wcN );
  objectNormal = normalize( wcN );
`

/** The roster's skinning Lambert; a form with a `glow` gets its own, whose emissive costs only that species' fragments. */
export function makeMaterial(atlas, pose, glow = null) {
  const material = new THREE.MeshLambertMaterial({ map: atlas })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPose = { value: pose }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_DECLS}`)
      .replace('#include <skinbase_vertex>', SKIN)
      .replace('#include <skinning_vertex>', 'transformed = wcP;')
    if (glow) glowShader(shader, glow)
  }
  material.customProgramCacheKey = () => (glow ? `wild-creatures-${glowKey(glow)}` : 'wild-creatures')
  return material
}

/** Geometry for one LOD block of geo.bin: positions dequantised, the rest as shipped. */
export function lodGeometry(geo, L) {
  const g = new THREE.BufferGeometry()
  const pos = new Uint16Array(geo, L.pos, L.verts * 3)
  const P = new Float32Array(L.verts * 3)
  for (let i = 0; i < P.length; i++) { const a = i % 3; P[i] = L.lo[a] + (pos[i] / 65535) * (L.hi[a] - L.lo[a]) }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(geo, L.nrm, L.verts * 4), 4, true))
  g.setAttribute('uv', new THREE.BufferAttribute(new Uint16Array(geo, L.uv, L.verts * 2), 2, true))
  g.setAttribute('aJoint', new THREE.BufferAttribute(new Uint8Array(geo, L.jnt, L.verts * 4), 4, false))
  g.setAttribute('aWeight', new THREE.BufferAttribute(new Uint8Array(geo, L.wgt, L.verts * 4), 4, true))
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(geo, L.idx, L.tris * 3), 1))
  if ('glw' in L) g.setAttribute('_glow', new THREE.BufferAttribute(new Uint8Array(geo, L.glw, L.verts), 1, true))
  return g
}

/** A half-float's bits as a number. */
function halfToFloat(h) {
  const e = (h >> 10) & 0x1f, m = h & 0x3ff, sign = h & 0x8000 ? -1 : 1
  if (e === 0) return sign * m * 2 ** -24
  if (e === 31) return m ? NaN : sign * Infinity
  return sign * (1 + m / 1024) * 2 ** (e - 15)
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0)
const WHITE = new THREE.Color(1, 1, 1), _corrupt = new THREE.Color()
// A corrupted body is its own mesh multiplied near black in the green and blue, its red breathing between dark and ember on a `period` second cycle.
const CORRUPT_PULSE = { low: 0.32, high: 0.72, rest: 0.02, period: 2.6 }
const corruptTint = (now, phase) => {
  const { low, high, rest, period } = CORRUPT_PULSE
  return _corrupt.setRGB(low + (high - low) * (0.5 + 0.5 * Math.sin((now * 2 * Math.PI) / period + phase)), rest, rest)
}
// A path blocker breathes gold, so it reads across a clearing as something set there, not a high roll.
const MARK_PULSE = { low: 0.72, high: 1.3, blue: 0.35, period: 1.8 }
const markTint = (now, phase) => {
  const { low, high, blue, period } = MARK_PULSE, v = low + (high - low) * (0.5 + 0.5 * Math.sin((now * 2 * Math.PI) / period + phase))
  return _corrupt.setRGB(v, v * 0.82, blue)
}
const _f = new THREE.Frustum(), _pv = new THREE.Matrix4(), _ball = new THREE.Sphere()

export class WildCreatures {
  /**
   * @param scene   gets the mesh
   * @param world   a WildWorld
   * @param assets  { roster, geo, anim, atlas } from loadRoster()
   * @param cards   the shared SharedCards the far creatures are drawn by
   * @param extras  providers whose `list(out)` gives { id, species, tier, level, x, z, heading, state } (labyrinth patrols, trainers' parties),
   *                heading as atan2(x, z) and state patrol, idle, noticed, chasing or engaged
   */
  constructor(scene, world, { roster, geo, anim, atlas }, { extras = [], max = DRAW.max, cards } = {}) {
    this.world = world
    this.roster = roster
    this.extras = extras
    this.max = max
    this.bodies = roster.forms
    atlas.flipY = false
    atlas.colorSpace = THREE.SRGBColorSpace

    this.geo = geo
    this.atlas = atlas
    const { width, height, texels } = roster.anim
    const poseData = new Uint16Array(width * height * 4)
    poseData.set(new Uint16Array(anim, 0, texels * 4))
    this.poseData = poseData
    const pose = new THREE.DataTexture(poseData, width, height, THREE.RGBAFormat, THREE.HalfFloatType)
    pose.minFilter = pose.magFilter = THREE.NearestFilter
    pose.needsUpdate = true
    this.material = makeMaterial(atlas, pose)
    this.glowMaterials = new Map(Object.entries(this.bodies).filter(([, b]) => b.glow).map(([key, b]) => [key, makeMaterial(atlas, pose, b.glow)]))
    this.materials = [this.material, ...this.glowMaterials.values()]

    // The meshes group: one InstancedMesh per species, made when the first one is placed near.
    this.mesh = new THREE.Group()
    this.mesh.name = 'wild-creatures'
    this.pools = new Map()
    if (!cards || typeof cards.claim !== 'function') throw new Error('WildCreatures: needs the SharedCards its far creatures are drawn by')
    this.cards = cards
    this.rung = new CardRung(cards, 'wild-creatures', CARD_IDS, 'v2-wild-creatures-card')
    this.pictures = new Map() // form key -> picture index
    this.renderer = null
    this.allBaked = false
    this.bakes = 0
    this.live = new Map() // actor id -> { rung, anim, animAt, prev, prevAt, xfAt, stamp, card, cardAt, cardSeen }
    this.pseudo = new Map() // extras' actors by id
    this.actors = new Map() // her own creatures, placed by the caller (src/v2/fight, src/v2/fold)
    this.solo = false // draw only the actors and leave the world unstepped (the Fold)
    this.stamp = 0
    this.stats = { drawn: 0, candidates: 0, meshes: 0, cards: 0 }
    this.listBuf = []
    scene.add(this.mesh)
  }

  get creatures() { return this.world.creatures }
  /** `cb(event)` for the roster's creatures and for patrols that engage her (id `lp:...`, one-member pack; they return to their round on their own, so freeze, release and remove skip them). */
  onEncounter(cb) {
    this.world.onEncounter(cb)
    for (const p of this.extras) {
      p.onEncounter = (e) => cb({ id: `lp:${e.id}`, family: e.species, form: e.species, tier: e.tier, level: e.level, danger: 1, roadM: Infinity, rewardMul: 1, reaction: 'stalk', x: e.x, z: e.z, pack: [{ id: `lp:${e.id}`, form: e.species, tier: e.tier, level: e.level }] })
    }
  }
  onSense(cb) { this.world.onSense(cb) }
  #wild(ids) { return (Array.isArray(ids) ? ids : [ids]).filter((id) => !(typeof id === 'string' && id.startsWith('lp:'))) }
  freeze(ids) { this.world.freeze(this.#wild(ids)) }
  release(ids) { this.world.release(this.#wild(ids)) }
  remove(ids, opts) { this.world.remove(this.#wild(ids), opts) }
  play(id, anim) { this.world.play(id, anim) }
  nearby(x, z, r) { return this.world.nearby(x, z, r) }
  dump() { return this.world.dump() }

  /** Her creature `id` at `level` as a drawn actor (made on first call; its size follows the level each call); the caller sets its x, y, z, heading and clip with `animActor`. */
  actor(id, form, level) {
    let a = this.actors.get(id)
    if (a && a.form === form) { a.level = level; a.scale = levelScale(level); return a }
    const key = form.toLowerCase()
    const body = this.bodies[key]
    if (!body) throw new Error(`wild-creatures: no roster body for ${form}`)
    a = { id, key, form, tier: 'H', level, scale: levelScale(level), x: 0, y: 0, z: 0, heading: 0, walkV: body.speeds.walk, runV: body.speeds.run, mode: 'wander', born: -1e9, dying: null, oneShot: null, oneShotAt: 0, anim: 'idle', animAt: 0, air: 0 }
    this.actors.set(id, a)
    return a
  }
  dropActor(id) { this.actors.delete(id) }

  /** The drawn body length in metres of creature `id` (a wild creature, extras actor or her actor): the roster's sizeM times the scale the renderer draws it at. */
  sizeOf(id) {
    const c = this.world.byId.get(id) ?? this.pseudo.get(id) ?? this.actors.get(id)
    if (c === undefined) throw new Error(`wild-creatures: no creature ${id} to size`)
    return this.bodies[c.key].sizeM * c.scale
  }
  /** The looping clip an actor is in; a change restarts it. */
  animActor(id, anim, now) {
    const a = this.actors.get(id)
    if (a.anim !== anim) { a.anim = anim; a.animAt = now }
  }
  /** One-shot clip (attack, hit, faint) on an actor, then back to its loop. */
  playActor(id, anim, now) {
    const a = this.actors.get(id)
    a.oneShot = anim
    a.oneShotAt = now
  }

  /** A fight holds an extras actor `id` at (x, z) facing `heading` in `anim`, eased to `air` m up; the provider's own place and clip wait until `unpinPseudo`. */
  pinPseudo(id, x, z, heading, anim, now, air = 0) {
    const a = this.pseudo.get(id)
    if (a.anim !== anim) { a.anim = anim; a.animAt = now }
    a.pin = true
    a.pinAir = air
    a.x = x; a.z = z; a.heading = heading
  }
  unpinPseudo(id) {
    const a = this.pseudo.get(id)
    if (a !== undefined) a.pin = false
  }
  /** One-shot clip (attack, hit) on an extras actor, then back to its loop. */
  playPseudo(id, anim, now) {
    const a = this.pseudo.get(id)
    a.oneShot = anim
    a.oneShotAt = now
  }

  /** The labyrinth patrols' entries as actors shaped like WildWorld creatures. */
  // Extras have no height of their own: a fly-only form hovers, the rest stand, and a fight's pin sets it; all eased.
  #pseudo(now, dt) {
    const seen = new Set()
    const STATE = { patrol: 'walk', idle: 'idle', noticed: 'alert', chasing: 'walk', engaged: 'attack' }
    for (const p of this.extras) {
      p.list(this.listBuf)
      for (const e of this.listBuf) {
        const key = e.species.toLowerCase()
        if (!this.bodies[key]) throw new Error(`wild-creatures: no roster body for ${e.species}`)
        const id = `lp:${e.id}`
        seen.add(id)
        let a = this.pseudo.get(id)
        if (!a) { a = { id, key, form: e.species, tier: e.tier, level: e.level, walkV: 1.2, runV: 3, mode: 'wander', born: now, phase: 0, dying: null, oneShot: null, oneShotAt: 0, anim: null, animAt: now, pin: false, pinAir: 0, air: null }; this.pseudo.set(id, a) }
        if (a.pin) { this.#air(a, a.pinAir, dt); continue }
        const anim = STATE[e.state]
        if (a.anim !== anim) { a.anim = anim; a.animAt = now }
        a.x = e.x; a.z = e.z; a.heading = Math.PI / 2 - e.heading
        a.corrupt = e.corrupt === undefined ? null : e.corrupt
        a.scale = levelScale(e.level) * (e.scale === undefined ? 1 : e.scale)
        const body = this.bodies[key]
        this.#air(a, flyOnly(body) ? hoverM(body.sizeM * a.scale) : 0, dt)
      }
    }
    for (const id of this.pseudo.keys()) if (!seen.has(id)) this.pseudo.delete(id)
  }

  #air(a, want, dt) {
    if (a.air === null) a.air = want
    else easeAir(a, want, dt)
    a.y = this.world.height(a.x, a.z) + a.air
  }

  /** Photograph the species' cards (made as they are first wanted); after the pool exists. */
  bakeCards(renderer) {
    this.renderer = renderer
  }

  /** The species' InstancedMesh, made on first call: LOD 0, the clip rows and the tint as per-instance attributes, `max` instances. */
  #pool(key) {
    let pool = this.pools.get(key)
    if (pool) return pool
    const body = this.bodies[key]
    const geometry = lodGeometry(this.geo, body.lods[0])
    const a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4).setUsage(THREE.DynamicDrawUsage)
    const b = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('aInstA', a)
    geometry.setAttribute('aInstB', b)
    const mesh = new THREE.InstancedMesh(geometry, this.glowMaterials.get(key) ?? this.material, this.max)
    mesh.name = `wild-creatures-${key}`
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    for (let i = 0; i < this.max; i++) mesh.setColorAt(i, WHITE)
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
    mesh.count = 0
    mesh.visible = false
    this.mesh.add(mesh)
    pool = { mesh, a, b, n: 0 }
    this.pools.set(key, pool)
    return pool
  }

  /** The shared-pool picture of species `key`, photographed on first use as a heading card. -1 until there is a renderer, or while this frame's bakes are spent. */
  #picture(key) {
    let i = this.pictures.get(key)
    if (i !== undefined) return i
    if (this.allBaked) throw new Error(`WildCreatures: no card for species ${key}; bakeAll() photographed only the roster's forms`)
    if (this.renderer === null || this.bakes >= DRAW.cardBakesPerFrame) return -1
    this.bakes++
    return this.#photograph(key)
  }

  /** Photograph every form in the roster now, so no creature is ever a mesh for want of its card. Needs the renderer (`bakeCards`). */
  bakeAll() {
    if (this.renderer === null) throw new Error('WildCreatures.bakeAll: bakeCards(renderer) first')
    for (const key of Object.keys(this.bodies)) if (!this.pictures.has(key)) this.#photograph(key)
    this.allBaked = true
  }

  /** Species `key`'s LOD 0 posed in `idle`, photographed into a new heading picture. */
  #photograph(key) {
    const body = this.bodies[key]
    const bounds = { halfX: Math.max(Math.abs(body.bounds.min[0]), Math.abs(body.bounds.max[0])), halfZ: Math.max(Math.abs(body.bounds.min[2]), Math.abs(body.bounds.max[2])), height: body.bounds.max[1] }
    const geometry = this.#posed(body)
    const i = this.cards.addPicture(cardPicture('heading', bounds))
    photograph(`creature/${key}`, () => this.cards.bake(this.renderer, i, geometry, this.atlas, bounds, 'heading'))
    geometry.dispose()
    this.pictures.set(key, i)
    return i
  }

  /** LOD 0 of `body` skinned on the CPU at the first frame of its idle clip, what the vertex shader does to an instance (wcSkin). */
  #posed(body) {
    const g = lodGeometry(this.geo, body.lods[0])
    const clip = body.clips.idle
    const P = g.attributes.position.array
    const J = g.attributes.aJoint.array
    const W = g.attributes.aWeight.array
    const out = new Float32Array(P.length)
    const D = this.poseData
    for (let v = 0; v < P.length / 3; v++) {
      const px = P[v * 3], py = P[v * 3 + 1], pz = P[v * 3 + 2]
      for (let k = 0; k < 4; k++) {
        const w = W[v * 4 + k] / 255
        if (w <= 0) continue
        const at = (clip.start + J[v * 4 + k] * 2) * 4
        const qx = halfToFloat(D[at]), qy = halfToFloat(D[at + 1]), qz = halfToFloat(D[at + 2]), qw = halfToFloat(D[at + 3])
        const norm = Math.hypot(qx, qy, qz, qw)
        const x = qx / norm, y = qy / norm, z = qz / norm, c = qw / norm
        // v + c * t + cross(q, t), t = 2 cross(q, v)
        const tx = 2 * (y * pz - z * py), ty = 2 * (z * px - x * pz), tz = 2 * (x * py - y * px)
        out[v * 3] += w * (px + c * tx + (y * tz - z * ty) + halfToFloat(D[at + 4]))
        out[v * 3 + 1] += w * (py + c * ty + (z * tx - x * tz) + halfToFloat(D[at + 5]))
        out[v * 3 + 2] += w * (pz + c * tz + (x * ty - y * tx) + halfToFloat(D[at + 6]))
      }
    }
    g.setAttribute('position', new THREE.BufferAttribute(out, 3))
    return g
  }

  /** One frame: step the world, then lay out the nearest actors in view. `camera` is optional (the gates have none). */
  update(you, time, dt, camera = null) {
    if (!this.solo) this.world.update(you, time, dt)
    const now = time.seconds
    glowTime.value += dt
    if (!this.solo) this.#pseudo(now, dt)
    if (camera) _f.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const cands = []
    const lists = this.solo ? [this.actors.values()] : [this.world.creatures, this.pseudo.values(), this.actors.values()]
    for (const list of lists) for (const c of list) {
      const d = Math.hypot(c.x - you.x, c.z - you.z)
      if (d > DRAW.drawM) continue
      const body = this.bodies[c.key]
      // Past its card's reach a body is nothing, and must not take one of the `max` places a nearer visible one could.
      if (d > lodReach(body.sizeM * (c.scale === undefined ? 1 : c.scale), CARD_RUNGS - 1) * (1 + LOD_HYSTERESIS)) continue
      if (camera && !_f.intersectsSphere(_ball.set(_p.set(c.x, c.y + body.sizeM * 0.5 * (c.scale === undefined ? 1 : c.scale), c.z), body.sizeM * (c.scale === undefined ? 1 : c.scale) * 0.8 + 1))) continue
      cands.push({ c, d, body })
    }
    this.stats.candidates = cands.length
    if (cands.length > this.max) { cands.sort((a, b) => a.d - b.d); cands.length = this.max }
    this.stamp++
    this.bakes = 0
    this.rung.begin()
    for (const pool of this.pools.values()) pool.n = 0
    for (const { c, d, body } of cands) this.#place(c, d, body, now)
    for (const [id, e] of this.live) if (e.stamp !== this.stamp) this.live.delete(id)
    this.rung.end()
    let meshes = 0
    for (const pool of this.pools.values()) {
      pool.mesh.count = pool.n
      pool.mesh.visible = pool.n > 0
      meshes += pool.n
      if (pool.n === 0) continue
      pool.mesh.instanceMatrix.needsUpdate = true
      pool.mesh.instanceColor.needsUpdate = true
      pool.a.needsUpdate = true
      pool.b.needsUpdate = true
    }
    this.stats.drawn = this.live.size
    this.stats.meshes = meshes
    this.stats.cards = this.rung.held.size
  }

  #clipOf(c, body, name, since, now) {
    const clip = body.clips[name]
    if (!clip) throw new Error(`wild-creatures: ${c.form} has no ${name} clip`)
    const ref = name === 'walk' ? body.speeds.walk : name === 'run' ? body.speeds.run : null
    const speed = ref ? clamp((name === 'walk' ? c.walkV : c.runV) / ref, 0.6, 1.6) : c.mode === 'bolt' ? 1.5 : 1
    const t = Math.max(0, now - since) * clip.rate * speed
    const at = clip.loop ? (t / clip.dur) % 1 * clip.frames : Math.min(clip.frames - 1, t * this.roster.fps)
    return { start: clip.start, frames: clip.loop ? clip.frames : -clip.frames, at }
  }

  #place(c, d, body, now) {
    let e = this.live.get(c.id)
    const scale = c.scale === undefined ? 1 : c.scale
    const rung = ladderTier(distAt(body.sizeM * scale, LOD_DEG), STEPS, RUNGS, d, e === undefined ? RUNGS : e.rung)
    if (e !== undefined) e.rung = rung
    if (rung === RUNGS) return
    if (e === undefined) {
      e = { rung, tint: -1, anim: null, animAt: 0, prev: null, prevAt: 0, xfAt: -1e9, stamp: 0, card: -1, cardAt: -1, cardSeen: 0 }
      this.live.set(c.id, e)
    }
    e.stamp = this.stamp
    if (c.oneShot && now - c.oneShotAt >= body.clips[c.oneShot].dur) c.oneShot = null
    // Aloft above a hop's height, a form with a fly clip flies whatever moving or standing loop the world gave it; asleep or fainting it keeps that clip.
    const name = c.oneShot ? c.oneShot : c.air > AIR_FLY_M && body.clips.fly && FLOWN.has(c.anim) ? 'fly' : c.anim
    const since = c.oneShot ? c.oneShotAt : c.animAt
    if (e.anim !== name || e.animAt !== since) {
      if (e.anim !== null) { e.prev = e.anim; e.prevAt = e.animAt; e.xfAt = now }
      e.anim = name
      e.animAt = since
    }

    const tint = c.corrupt !== undefined && c.corrupt !== null ? corruptTint(now, c.phase) : c.marked ? markTint(now, c.phase) : WHITE
    const grow = clamp((now - c.born) / 1.2, 0, 1)
    const fade = c.dying === null ? 1 : clamp(1 - (now - c.dying) / 1.2, 0, 1)
    const s = Math.min(grow, fade)
    _q.setFromAxisAngle(_up, -c.heading)
    _m.compose(_p.set(c.x, c.y, c.z), _q, _s.setScalar(Math.max(s, 1e-4) * scale))

    // Past its mesh a creature is a card, and its mesh stays until the card has dissolved all the way in; a creature with no picture yet or no free card stays a mesh.
    let mesh = true
    if (rung === 1) {
      const picture = this.#picture(c.key)
      if (picture >= 0 && this.rung.on(e, picture, _m, tint)) mesh = !this.rung.whole(e)
    }
    if (!mesh) return

    const A = this.#clipOf(c, body, e.anim, e.animAt, now)
    const blend = e.prev === null ? 0 : clamp(1 - (now - e.xfAt) / DRAW.blendS, 0, 1)
    const B = blend > 0 ? this.#clipOf(c, body, e.prev, e.prevAt, now) : A
    const pool = this.#pool(c.key)
    const n = pool.n++
    pool.mesh.setMatrixAt(n, _m)
    pool.mesh.setColorAt(n, tint)
    pool.a.setXYZW(n, A.start, A.frames, A.at, body.joints)
    pool.b.setXYZW(n, B.start, B.frames, B.at, blend)
  }

  dispose() {
    this.mesh.removeFromParent()
    this.rung.dispose()
    for (const pool of this.pools.values()) { pool.mesh.geometry.dispose(); pool.mesh.dispose() }
    for (const m of this.materials) m.dispose()
  }
}
