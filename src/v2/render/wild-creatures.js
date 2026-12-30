import * as THREE from 'three'
import { CUT_M, FAR, GONE, MESH, Marionettes, fading, longestM, rungAt, sendFirst, settle, share, stepRung } from './marionettes.js'
import { levelScale } from '../../pocket/stats.js'
import { glowKey, glowShader, glowTime } from '../../creature-glow.js'
import { easeAir, flyOnly, hoverM, idleClip, knockdownAt, pickClip } from '../../pocket/posture.js'

// The roster on the island (design/pocket/wildlife/renderer.md): a creature in view is LOD 0 of its species, one InstancedMesh per species made when the first of it comes near (a species with none near is not drawn), then a marionette, all of them one InstancedMesh (marionettes.js), then nothing, at distances its own size sets. Geometry, bone-pose texels and the colour atlas come from tools/creatures/ship-roster.mjs (public/creatures/roster/); the vertex shader skins from the pose texture, each instance's clips riding in per-instance attributes.
// What moves and what notices her is src/pocket/wild-world.js; this file only draws it.

export const DRAW = {
  max: 320, // creatures at once, meshes and marionettes together; the nearest win
  blendS: 0.2, // seconds to cross-fade between clips
}

export const FAR_GUESTS = 64 // people the shared marionettes have room for beside `max` creatures
const AIR_FLY_M = 0.4
const FLOWN = new Set(['idle', 'walk', 'run', 'alert', 'graze'])
/** What a creature that lives in water plays there for each loop the world gives it, if its form can swim. */
const AFLOAT = { walk: 'swim', run: 'swim', idle: 'swim-idle', alert: 'swim-idle', graze: 'swim-idle' }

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
   * @param marionettes  the set the far creatures are drawn from, loadMarionettes()'s
   * @param extras  providers whose `list(out)` gives { id, species, tier, level, x, z, heading, state } (labyrinth patrols, trainers' parties),
   *                heading as atan2(x, z) and state patrol, idle, noticed, chasing or engaged
   */
  constructor(scene, world, { roster, geo, anim, atlas }, { extras = [], max = DRAW.max, marionettes } = {}) {
    this.world = world
    this.roster = roster
    this.extras = extras
    this.max = max
    this.bodies = roster.forms
    atlas.flipY = false
    atlas.colorSpace = THREE.SRGBColorSpace

    this.geo = geo
    this.atlas = atlas
    if (!marionettes) throw new Error('WildCreatures: needs the marionettes its far creatures are drawn from')
    // The peoples' poses follow the roster's, so one texture poses everyone the marionettes draw.
    const { width, texels } = roster.anim, height = Math.ceil((texels + marionettes.poses.length / 4) / width)
    const poseData = new Uint16Array(width * height * 4)
    poseData.set(new Uint16Array(anim, 0, texels * 4))
    poseData.set(marionettes.poses, texels * 4)
    this.people = new Map([...marionettes.people].map(([id, p]) => [id, { ...p, kind: marionettes.kindOf.get(id), clips: Object.fromEntries(Object.entries(p.clips).map(([name, c]) => [name, { ...c, start: c.start + texels }])) }]))
    const pose = new THREE.DataTexture(poseData, width, height, THREE.RGBAFormat, THREE.HalfFloatType)
    pose.minFilter = pose.magFilter = THREE.NearestFilter
    pose.needsUpdate = true
    this.pose = pose
    this.materials = new Map() // `${form key, or '' for every form with no glow}${mid-dissolve}` -> material
    this.sizes = new Map(Object.entries(this.bodies).map(([key, b]) => [key, longestM(b)]))

    // The meshes group: one InstancedMesh per species, made when the first one is placed near, and a second for those mid-dissolve, made when the first one dissolves.
    this.mesh = new THREE.Group()
    this.mesh.name = 'wild-creatures'
    this.pools = new Map()
    this.kindOf = marionettes.kindOf
    for (const key of Object.keys(this.bodies)) if (!this.kindOf.has(key)) throw new Error(`WildCreatures: no marionette of ${key}; run tools/creatures/marionette/bake.mjs`)
    this.far = new Marionettes(marionettes, { pose, max: max + FAR_GUESTS })
    this.guests = []
    this.live = new Map() // actor id -> { from, to, p (marionettes.js stepRung), anim, animAt, prev, prevAt, xfAt, stamp }
    this.you = null // where she was at the last update
    this.pseudo = new Map() // extras' actors by id
    this.actors = new Map() // her own creatures, placed by the caller (src/v2/fight, src/v2/fold)
    this.solo = false // draw only the actors and leave the world unstepped (the Fold)
    this.stamp = 0
    this.stats = { drawn: 0, candidates: 0, meshes: 0, marionettes: 0 }
    this.listBuf = []
    scene.add(this.mesh, this.far.mesh)
  }

  get creatures() { return this.world.creatures }
  /** `draw(far)` puts up to FAR_GUESTS others, the people, into the shared marionettes each update. */
  joinFar(draw) { this.guests.push(draw) }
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
  /** One-shot clip (attack, hit, knockdown) on an actor, then back to its loop. */
  playActor(id, anim, now) {
    const a = this.actors.get(id)
    a.oneShot = pickClip(this.bodies[a.key], anim)
    a.oneShotAt = now
  }

  /** A fight holds an extras actor `id` at (x, z) facing `heading` in `anim` (in `knockdown` it stays down), eased to `air` m up; the provider's own place and clip wait until `unpinPseudo`. */
  pinPseudo(id, x, z, heading, anim, now, air = 0) {
    const a = this.pseudo.get(id)
    if (a.anim !== anim) { a.anim = anim; a.animAt = now }
    a.lieS = Infinity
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
    a.oneShot = pickClip(this.bodies[a.key], anim)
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
        if (!a) { a = { id, key, form: e.species, tier: e.tier, level: e.level, walkV: 1.2, runV: 3, mode: 'wander', born: now, phase: 0, roll: Math.random(), dying: null, oneShot: null, oneShotAt: 0, anim: null, animAt: now, pin: false, pinAir: 0, air: null }; this.pseudo.set(id, a) }
        if (a.pin) { this.#air(a, a.pinAir, dt); continue }
        const body = this.bodies[key]
        const state = STATE[e.state], anim = state === 'idle' ? state : pickClip(body, state, a.roll)
        if (a.anim !== anim) { a.anim = anim; a.animAt = now }
        a.x = e.x; a.z = e.z; a.heading = Math.PI / 2 - e.heading
        a.corrupt = e.corrupt === undefined ? null : e.corrupt
        a.scale = levelScale(e.level) * (e.scale === undefined ? 1 : e.scale)
        this.#air(a, flyOnly(body) ? Math.max(0, hoverM(body.sizeM * a.scale) - (body.rise ?? 0) * a.scale) : 0, dt)
      }
    }
    for (const id of this.pseudo.keys()) if (!seen.has(id)) this.pseudo.delete(id)
  }

  #air(a, want, dt) {
    if (a.air === null) a.air = want
    else easeAir(a, want, dt)
    a.y = this.world.height(a.x, a.z) + a.air
  }

  /** The skinning material of form `key`: one for all with no glow, and each again for those mid-dissolve. */
  #material(key, dissolving) {
    const { glow = null } = this.bodies[key], id = `${glow ? key : ''}${dissolving}`
    let material = this.materials.get(id)
    if (material) return material
    material = makeMaterial(this.atlas, this.pose, glow)
    if (dissolving) fading(material)
    this.materials.set(id, material)
    return material
  }

  /** The species' InstancedMesh, made on first call: LOD 0, the clip rows and the tint as per-instance attributes, `max` instances. Those mid-dissolve have their own, since a shader that discards costs the settled ones too. */
  #pool(key, dissolving) {
    const id = dissolving ? `${key}-dissolving` : key
    let pool = this.pools.get(id)
    if (pool) return pool
    const body = this.bodies[key]
    const geometry = lodGeometry(this.geo, body.lods[0])
    const a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4).setUsage(THREE.DynamicDrawUsage)
    const b = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('aInstA', a)
    geometry.setAttribute('aInstB', b)
    const fade = dissolving ? new THREE.InstancedBufferAttribute(new Float32Array(this.max), 1).setUsage(THREE.DynamicDrawUsage) : null
    if (fade) geometry.setAttribute('aFade', fade)
    const mesh = new THREE.InstancedMesh(geometry, this.#material(key, dissolving), this.max)
    mesh.name = `wild-creatures-${id}`
    mesh.frustumCulled = false
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    for (let i = 0; i < this.max; i++) mesh.setColorAt(i, WHITE)
    mesh.instanceColor.setUsage(THREE.DynamicDrawUsage)
    mesh.count = 0
    mesh.visible = false
    this.mesh.add(mesh)
    pool = { mesh, a, b, fade, sent: [mesh.instanceMatrix, mesh.instanceColor, a, b, ...(fade ? [fade] : [])], n: 0 }
    this.pools.set(id, pool)
    return pool
  }

  /** One frame: step the world, then lay out the nearest actors in view. `camera` is optional (the gates have none). */
  update(you, time, dt, camera = null) {
    if (!this.solo) this.world.update(you, time, dt)
    const now = time.seconds
    glowTime.value += dt
    if (!this.solo) this.#pseudo(now, dt)
    if (camera) _f.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const cut = this.you !== null && Math.hypot(you.x - this.you.x, you.z - this.you.z) > CUT_M
    this.you = { x: you.x, z: you.z }
    this.stamp++
    const cands = []
    const lists = this.solo ? [this.actors.values()] : [this.world.creatures, this.pseudo.values(), this.actors.values()]
    for (const list of lists) for (const c of list) {
      // Her height counts too: she flies.
      const d = Math.hypot(c.x - you.x, c.z - you.z, camera ? c.y - camera.matrixWorld.elements[13] : 0)
      const body = this.bodies[c.key], size = this.sizes.get(c.key) * (c.scale === undefined ? 1 : c.scale)
      const inView = !camera || _f.intersectsSphere(_ball.set(_p.set(c.x, c.y + size * 0.5, c.z), size * 0.8 + 1))
      let e = this.live.get(c.id)
      const fresh = e === undefined
      if (fresh) this.live.set(c.id, e = { from: GONE, to: GONE, p: 1, anim: null, animAt: 0, prev: null, prevAt: 0, xfAt: -1e9, stamp: 0 })
      e.stamp = this.stamp
      // New, out of view or after a teleport, nothing was seen to change: it is put on what its distance alone gives (MESH holds neither edge back).
      if (fresh || cut || !inView) settle(e, rungAt(d, size, MESH))
      else stepRung(e, rungAt(d, size, e.to), dt)
      if (!inView) e.anim = e.prev = null
      if (inView && (e.to !== GONE || e.p < 1)) cands.push({ c, d, body, e })
    }
    for (const [id, e] of this.live) if (e.stamp !== this.stamp) this.live.delete(id)
    this.stats.candidates = cands.length
    if (cands.length > this.max) { cands.sort((a, b) => a.d - b.d); cands.length = this.max }
    this.far.begin()
    for (const pool of this.pools.values()) pool.n = 0
    for (const { c, body, e } of cands) this.#place(c, body, e, now)
    this.stats.marionettes = this.far.n
    if (!this.solo) for (const draw of this.guests) draw(this.far)
    this.far.end()
    let meshes = 0
    for (const pool of this.pools.values()) {
      pool.mesh.count = pool.n
      pool.mesh.visible = pool.n > 0
      meshes += pool.n
      if (pool.n > 0) for (const a of pool.sent) sendFirst(a, pool.n)
    }
    this.stats.drawn = cands.length
    this.stats.meshes = meshes
  }

  #clipOf(c, body, name, since, now) {
    const clip = body.clips[name]
    if (!clip) throw new Error(`wild-creatures: ${c.form} has no ${name} clip`)
    const ref = name === 'walk' ? body.speeds.walk : name === 'run' ? body.speeds.run : null
    const speed = ref ? clamp((name === 'walk' ? c.walkV : c.runV) / ref, 0.6, 1.6) : c.mode === 'bolt' ? 1.5 : 1
    const s = Math.max(0, now - since), t = (clip.lies ? knockdownAt(clip, s, c.lieS ?? 0) : s) * clip.rate * speed
    const at = clip.loop ? (t / clip.dur) % 1 * clip.frames : Math.min(clip.frames - 1, t * this.roster.fps)
    return { start: clip.start, frames: clip.loop ? clip.frames : -clip.frames, at }
  }

  #place(c, body, e, now) {
    const scale = c.scale === undefined ? 1 : c.scale
    if (c.oneShot && now - c.oneShotAt >= body.clips[c.oneShot].dur) c.oneShot = null
    // Aloft above a hop's height, a form that also stands flies whatever moving or standing loop the world gave it, and a hoverer holds its hover rather than feed; asleep or knocked down each keeps that clip.
    const name = c.oneShot ? c.oneShot : c.air > AIR_FLY_M && body.clips.fly && (flyOnly(body) ? c.anim === 'graze' : FLOWN.has(c.anim)) ? (flyOnly(body) ? 'idle' : 'fly') : c.swims && body.clips.swim && c.anim in AFLOAT ? AFLOAT[c.anim] : c.anim === 'idle' ? idleClip(body, c.id, c.animAt) : c.anim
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

    const A = this.#clipOf(c, body, e.anim, e.animAt, now)
    const blend = e.prev === null ? 0 : clamp(1 - (now - e.xfAt) / DRAW.blendS, 0, 1)
    const B = blend > 0 ? this.#clipOf(c, body, e.prev, e.prevAt, now) : A
    const far = share(e, FAR), mesh = share(e, MESH)
    if (far > 0) this.far.put(this.kindOf.get(c.key), _m, { ...A, joints: body.joints }, { fade: far === 1 ? 1 : -far, tint, from: B, left: blend })
    if (mesh === 0) return
    const pool = this.#pool(c.key, mesh < 1), n = pool.n++
    pool.mesh.setMatrixAt(n, _m)
    pool.mesh.setColorAt(n, tint)
    pool.a.setXYZW(n, A.start, A.frames, A.at, body.joints)
    pool.b.setXYZW(n, B.start, B.frames, B.at, blend)
    if (pool.fade) pool.fade.setX(n, mesh)
  }

  dispose() {
    this.mesh.removeFromParent()
    this.far.dispose()
    for (const pool of this.pools.values()) { pool.mesh.geometry.dispose(); pool.mesh.dispose() }
    for (const m of this.materials.values()) m.dispose()
  }
}
