import * as THREE from 'three'

// The roster on the island (design/pocket/wildlife/renderer.md): every wild creature in view is an instance of ONE
// BatchedMesh, so the whole herd is a single draw call per eye. Geometry, bone-pose texels and the colour atlas come
// from tools/creatures/ship-roster.mjs (public/creatures/roster/); the vertex shader skins from the pose texture.
// What moves and what notices her is src/pocket/wild-world.js; this file only draws it.

export const DRAW = {
  max: 160, // instances at once; the nearest win
  lodM: 45, // LOD 0 inside this, LOD 1 beyond
  drawM: 210, // nothing is drawn past this
  blendS: 0.2, // seconds to cross-fade between clips
}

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
  uniform highp sampler2D uInst;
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
  float wcId = getIndirectIndex( gl_DrawID );
  vec4 wcA = texelFetch( uInst, ivec2( int( wcId ) * 2, 0 ), 0 );
  vec4 wcB = texelFetch( uInst, ivec2( int( wcId ) * 2 + 1, 0 ), 0 );
  vec3 wcP = vec3( 0.0 );
  vec3 wcN = vec3( 0.0 );
  wcSkin( wcA, position, objectNormal, 1.0 - wcB.w, wcP, wcN );
  if ( wcB.w > 0.0 ) wcSkin( vec4( wcB.xyz, wcA.w ), position, objectNormal, wcB.w, wcP, wcN );
  objectNormal = normalize( wcN );
`

function makeMaterial(atlas, pose, inst) {
  const material = new THREE.MeshLambertMaterial({ map: atlas })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPose = { value: pose }
    shader.uniforms.uInst = { value: inst }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_DECLS}`)
      .replace('#include <skinbase_vertex>', SKIN)
      .replace('#include <skinning_vertex>', 'transformed = wcP;')
  }
  material.customProgramCacheKey = () => 'wild-creatures'
  return material
}

/** BatchedMesh geometry for one LOD block of geo.bin: positions dequantised, the rest as shipped. */
function lodGeometry(geo, L) {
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
  return g
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0)
const CORRUPT_TINT = new THREE.Color(1.5, 0.3, 0.3), WHITE = new THREE.Color(1, 1, 1)
const _f = new THREE.Frustum(), _pv = new THREE.Matrix4(), _ball = new THREE.Sphere()

export class WildCreatures {
  /**
   * @param scene   gets the mesh
   * @param world   a WildWorld
   * @param assets  { roster, geo, anim, atlas } from loadRoster()
   * @param extras  providers whose `list(out)` gives { id, species, tier, level, x, z, heading, state } (labyrinth patrols, trainers' parties),
   *                heading as atan2(x, z) and state patrol, idle, noticed, chasing or engaged
   */
  constructor(scene, world, { roster, geo, anim, atlas }, { extras = [], max = DRAW.max } = {}) {
    this.world = world
    this.roster = roster
    this.extras = extras
    this.max = max
    this.bodies = roster.forms
    atlas.flipY = false
    atlas.colorSpace = THREE.SRGBColorSpace

    const forms = Object.values(roster.forms)
    let verts = 0, idx = 0
    for (const f of forms) for (const L of f.lods) { verts += L.verts; idx += L.tris * 3 }
    this.mesh = new THREE.BatchedMesh(max, verts, idx)
    this.mesh.name = 'wild-creatures'
    this.mesh.frustumCulled = false
    this.mesh.perObjectFrustumCulled = false
    this.mesh.sortObjects = false
    this.lods = {}
    for (const f of forms) this.lods[f.id] = f.lods.map((L) => this.mesh.addGeometry(lodGeometry(geo, L)))

    const { width, height, texels } = roster.anim
    const poseData = new Uint16Array(width * height * 4)
    poseData.set(new Uint16Array(anim, 0, texels * 4))
    const pose = new THREE.DataTexture(poseData, width, height, THREE.RGBAFormat, THREE.HalfFloatType)
    pose.minFilter = pose.magFilter = THREE.NearestFilter
    pose.needsUpdate = true
    this.inst = new Float32Array(max * 2 * 4)
    const instTex = new THREE.DataTexture(this.inst, max * 2, 1, THREE.RGBAFormat, THREE.FloatType)
    instTex.minFilter = instTex.magFilter = THREE.NearestFilter
    this.instTex = instTex
    this.material = makeMaterial(atlas, pose, instTex)
    this.mesh.material = this.material
    this.materials = [this.material]

    this.free = []
    for (let i = 0; i < max; i++) {
      const id = this.mesh.addInstance(this.lods[forms[0].id][0])
      this.mesh.setVisibleAt(id, false)
      this.free.push(id)
    }
    this.live = new Map() // actor id -> { inst, anim, animAt, prev, prevAt, xfAt, stamp }
    this.pseudo = new Map() // extras' actors by id
    this.tinted = false
    this.actors = new Map() // her own creatures, placed by the caller (src/v2/fight, src/v2/fold)
    this.solo = false // draw only the actors and leave the world unstepped (the Fold)
    this.stamp = 0
    this.stats = { drawn: 0, candidates: 0 }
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

  /** Her creature `id` as a drawn actor (made on first call); the caller sets its x, y, z, heading and clip with `animActor`. */
  actor(id, form) {
    let a = this.actors.get(id)
    if (a && a.form === form) return a
    const key = form.toLowerCase()
    const body = this.bodies[key]
    if (!body) throw new Error(`wild-creatures: no roster body for ${form}`)
    a = { id, key, form, tier: 'H', level: 1, x: 0, y: 0, z: 0, heading: 0, walkV: body.speeds.walk, runV: body.speeds.run, mode: 'wander', born: -1e9, dying: null, oneShot: null, oneShotAt: 0, anim: 'idle', animAt: 0 }
    this.actors.set(id, a)
    return a
  }
  dropActor(id) { this.actors.delete(id) }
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

  /** A fight holds an extras actor `id` at (x, z) facing `heading` in `anim`; the provider's own place and clip wait until `unpinPseudo`. */
  pinPseudo(id, x, z, heading, anim, now) {
    const a = this.pseudo.get(id)
    if (a.anim !== anim) { a.anim = anim; a.animAt = now }
    a.pin = true
    a.x = x; a.z = z; a.heading = heading
    a.y = this.world.height(x, z)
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
  #pseudo(now) {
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
        if (!a) { a = { id, key, form: e.species, tier: e.tier, level: e.level, walkV: 1.2, runV: 3, mode: 'wander', born: now, dying: null, oneShot: null, oneShotAt: 0, anim: null, animAt: now, pin: false }; this.pseudo.set(id, a) }
        if (a.pin) continue
        const anim = STATE[e.state]
        if (a.anim !== anim) { a.anim = anim; a.animAt = now }
        a.x = e.x; a.z = e.z; a.heading = Math.PI / 2 - e.heading
        a.corrupt = e.corrupt === undefined ? null : e.corrupt
        a.scale = e.scale === undefined ? 1 : e.scale
        a.y = this.world.height(e.x, e.z)
      }
    }
    for (const id of this.pseudo.keys()) if (!seen.has(id)) this.pseudo.delete(id)
  }

  /** One frame: step the world, then lay out the nearest actors in view. `camera` is optional (the gates have none). */
  update(you, time, dt, camera = null) {
    if (!this.solo) this.world.update(you, time, dt)
    const now = time.seconds
    if (!this.solo) this.#pseudo(now)
    if (camera) _f.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const cands = []
    const lists = this.solo ? [this.actors.values()] : [this.world.creatures, this.pseudo.values(), this.actors.values()]
    for (const list of lists) for (const c of list) {
      const d = Math.hypot(c.x - you.x, c.z - you.z)
      if (d > DRAW.drawM) continue
      const body = this.bodies[c.key]
      if (camera && !_f.intersectsSphere(_ball.set(_p.set(c.x, c.y + body.sizeM * 0.5, c.z), body.sizeM * 0.8 + 1))) continue
      cands.push({ c, d, body })
    }
    this.stats.candidates = cands.length
    if (cands.length > this.max) { cands.sort((a, b) => a.d - b.d); cands.length = this.max }
    this.stamp++
    for (const { c, d, body } of cands) this.#place(c, d, body, now)
    for (const [id, e] of this.live) {
      if (e.stamp === this.stamp) continue
      this.mesh.setVisibleAt(e.inst, false)
      this.free.push(e.inst)
      this.live.delete(id)
    }
    this.stats.drawn = this.live.size
    // A BatchedMesh with every instance hidden still issues its multi-draw.
    this.mesh.visible = this.live.size > 0
    this.instTex.needsUpdate = true
  }

  #clipOf(c, body, name, since, now) {
    const clip = body.clips[name]
    if (!clip) throw new Error(`wild-creatures: ${c.form} has no ${name} clip`)
    const ref = name === 'walk' ? body.speeds.walk : name === 'run' ? body.speeds.run : null
    const speed = ref ? clamp((name === 'walk' ? c.walkV : c.runV) / ref, 0.6, 1.6) : 1
    const t = Math.max(0, now - since) * clip.rate * speed
    const at = clip.loop ? (t / clip.dur) % 1 * clip.frames : Math.min(clip.frames - 1, t * this.roster.fps)
    return { start: clip.start, frames: clip.loop ? clip.frames : -clip.frames, at }
  }

  #place(c, d, body, now) {
    let e = this.live.get(c.id)
    if (!e) {
      if (!this.free.length) return
      e = { inst: this.free.pop(), tint: -1, anim: null, animAt: 0, prev: null, prevAt: 0, xfAt: -1e9, stamp: 0, lod: -1, key: c.key }
      this.live.set(c.id, e)
      this.mesh.setVisibleAt(e.inst, true)
    }
    e.stamp = this.stamp
    if (c.oneShot && now - c.oneShotAt >= body.clips[c.oneShot].dur) c.oneShot = null
    const name = c.oneShot ? c.oneShot : c.anim
    const since = c.oneShot ? c.oneShotAt : c.animAt
    if (e.anim !== name || e.animAt !== since) {
      if (e.anim !== null) { e.prev = e.anim; e.prevAt = e.animAt; e.xfAt = now }
      e.anim = name
      e.animAt = since
    }
    const lod = d < DRAW.lodM ? 0 : 1
    if (e.lod !== lod || e.key !== c.key) { this.mesh.setGeometryIdAt(e.inst, this.lods[c.key][lod]); e.lod = lod; e.key = c.key }

    // Creatures of a corruption zone (c.corrupt a zone id) are tinted red; the batch's colours are touched only once one has been seen.
    const tint = c.corrupt === undefined || c.corrupt === null ? 0 : 1
    if (e.tint !== tint && (tint === 1 || this.tinted)) {
      this.mesh.setColorAt(e.inst, tint === 1 ? CORRUPT_TINT : WHITE)
      this.tinted = true
    }
    e.tint = tint
    const grow = clamp((now - c.born) / 1.2, 0, 1)
    const fade = c.dying === null ? 1 : clamp(1 - (now - c.dying) / 1.2, 0, 1)
    const s = Math.min(grow, fade)
    _q.setFromAxisAngle(_up, -c.heading)
    this.mesh.setMatrixAt(e.inst, _m.compose(_p.set(c.x, c.y, c.z), _q, _s.setScalar(Math.max(s, 1e-4) * (c.scale === undefined ? 1 : c.scale))))

    const A = this.#clipOf(c, body, e.anim, e.animAt, now)
    const blend = e.prev === null ? 0 : clamp(1 - (now - e.xfAt) / DRAW.blendS, 0, 1)
    const B = blend > 0 ? this.#clipOf(c, body, e.prev, e.prevAt, now) : A
    const o = e.inst * 8
    this.inst.set([A.start, A.frames, A.at, body.joints, B.start, B.frames, B.at, blend], o)
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.dispose()
  }
}
