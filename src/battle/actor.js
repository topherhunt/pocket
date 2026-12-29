// A creature on the battlefield: the roster's baked body (wild-creatures.js draws the same one), with the motion the battle gives it on top: hops, lunges, flinches, growing out of the Pocket, floating.
import THREE from '../three-instance.js'
import { loadRoster, lodGeometry, makeMaterial } from '../v2/render/wild-creatures.js'
import { levelScale } from '../pocket/stats.js'
import { flyOnly, hoverM, hovers, knockdownAt, pickClip } from '../pocket/posture.js'

const BLEND_S = 0.18
const SWIM_M = 1 // a fish out of water swims this high off the ground
const UP = new THREE.Vector3(0, 1, 0)

export async function loadBodies() {
  const { roster, geo, anim, atlas } = await loadRoster()
  atlas.flipY = false
  atlas.colorSpace = THREE.SRGBColorSpace
  const { width, height, texels } = roster.anim, data = new Uint16Array(width * height * 4)
  data.set(new Uint16Array(anim, 0, texels * 4))
  const pose = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType)
  pose.minFilter = pose.magFilter = THREE.NearestFilter
  pose.needsUpdate = true
  const plain = makeMaterial(atlas, pose), glows = new Map(), shapes = new Map()
  const keep = (map, key, make) => { if (!map.has(key)) map.set(key, make()); return map.get(key) }
  return {
    roster, has: (form) => form.toLowerCase() in roster.forms,
    material: (key) => { const b = roster.forms[key]; return b.glow ? keep(glows, key, () => makeMaterial(atlas, pose, b.glow)) : plain },
    geometry: (key) => keep(shapes, key, () => lodGeometry(geo, roster.forms[key].lods[0])),
  }
}

export class Actor {
  constructor(bodies, form, level) {
    const key = form.toLowerCase(), body = bodies.roster.forms[key]
    if (!body) throw new Error(`Actor: ${form} has no body`)
    Object.assign(this, { form, level, body, fps: bodies.roster.fps, x: 0, y: 0, z: 0, heading: 0, grow: 1, lift: 0, push: { x: 0, z: 0 }, flash: 0, tilt: 0, squash: 0 })
    this.full = levelScale(level)
    this.size = body.sizeM * this.full // its longest side (m)
    this.tall = body.bounds.max[1] * this.full
    this.long = (body.bounds.max[0] - body.bounds.min[0]) * this.full
    this.swims = body.plan === 'fish'
    this.fights(false)
    this.aloft = this.floats // eased, so a flyer knocked down sinks
    const base = bodies.geometry(key), g = new THREE.BufferGeometry()
    for (const [n, a] of Object.entries(base.attributes)) g.setAttribute(n, a)
    g.setIndex(base.index)
    g.setAttribute('aInstA', this.a = new THREE.InstancedBufferAttribute(new Float32Array(4), 4))
    g.setAttribute('aInstB', this.b = new THREE.InstancedBufferAttribute(new Float32Array(4), 4))
    this.mesh = new THREE.InstancedMesh(g, bodies.material(key), 1)
    this.mesh.frustumCulled = false
    this.mesh.name = `creature-${key}`
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1))
    this.now = null
    this.play('idle')
  }

  /** Takes up its fighting stance, rising off the ground if it hovers, or goes back to walking. */
  fights(on) { this.floats = this.swims ? SWIM_M : flyOnly(this.body) || (on && hovers(this.body)) ? Math.max(hoverM(this.body.sizeM), this.rise) : 0 }
  /** Metres of its height that its hover clip gives it, and every combat clip with it, so the mesh is raised only by the rest. */
  get rise() { return (this.body.rise ?? 0) * this.full }
  /** The state whose clip it plays for `name`: aloft, a creature with a hover clip holds it, and flies where it would walk or run. */
  stateOf(name) { return (this.floats && 'hover' in this.body.clips && { idle: 'hover', alert: 'hover', walk: 'fly', run: 'fly' }[name]) || name }

  /** Starts a clip, one of the state's pool, blending over from the last; `rate` multiplies its own, and a knockdown stays down `lieS` seconds. Returns how long a one-shot lasts (s). */
  play(name, rate = 1, lieS = 0) {
    const state = this.stateOf(name)
    if (this.now?.state === state && this.now.clip.loop) { this.now.name = name; this.now.rate = rate; return Infinity }
    const clip = this.body.clips[pickClip(this.body, state)]
    if (!clip) throw new Error(`${this.form} has no ${name} clip`)
    this.was = this.now
    this.now = { name, state, clip, rate, lieS, t: 0 }
    return clip.loop ? Infinity : clip.dur / (clip.rate * rate) + lieS
  }

  /** Metres its mesh is raised to stand `aloft`. */
  get raised() { return this.floats ? this.aloft * (1 - this.rise / this.floats) : this.aloft }

  /** The middle of its body, where a blow lands. */
  get heart() { return new THREE.Vector3(this.x + this.push.x, this.y + this.lift + this.aloft + this.tall * 0.5 * this.grow, this.z + this.push.z) }
  /** The front of its body, where its move comes from. */
  get mouth() { const h = this.heart, r = this.long * 0.45; return h.set(h.x + Math.cos(this.heading) * r, h.y + this.tall * 0.12, h.z + Math.sin(this.heading) * r) }

  face(x, z, dt = Infinity) {
    const want = Math.atan2(z - this.z, x - this.x), d = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading))
    this.heading += dt === Infinity ? d : d * Math.min(1, dt * 7)
  }

  update(dt) {
    const at = ({ clip, rate, lieS, t }) => (clip.loop ? (((t * clip.rate * rate) / clip.dur) % 1) * clip.frames : Math.min(clip.frames - 1, (clip.lies ? knockdownAt(clip, t, lieS) : t) * clip.rate * rate * this.fps))
    const n = this.now
    n.t += dt
    if (this.was) this.was.t += dt
    const mix = this.was ? Math.max(0, 1 - n.t / BLEND_S) : 0
    if (mix === 0) this.was = null
    this.a.setXYZW(0, n.clip.start, n.clip.loop ? n.clip.frames : -n.clip.frames, at(n), this.body.joints)
    if (this.was) this.b.setXYZW(0, this.was.clip.start, this.was.clip.loop ? this.was.clip.frames : -this.was.clip.frames, at(this.was), mix)
    else this.b.setXYZW(0, 0, 0, 0, 0)
    this.a.needsUpdate = this.b.needsUpdate = true
    this.aloft += ((n.name === 'sleep' || (n.name === 'knockdown' && n.t < n.clip.lies + n.lieS) ? 0 : this.floats) - this.aloft) * Math.min(1, dt * 2.5)
    this.flash = Math.max(0, this.flash - dt * 4)
    const s = this.full * this.grow, bob = this.swims ? 0.06 * Math.sin(n.t * 2.4) : 0
    _p.set(this.x + this.push.x, this.y + this.lift + this.raised + bob, this.z + this.push.z)
    _q.setFromAxisAngle(UP, -this.heading).multiply(_r.setFromAxisAngle(_z, this.tilt))
    this.mesh.setMatrixAt(0, _m.compose(_p, _q, _s.set(s * (1 + this.squash * 0.5), s * (1 - this.squash), s * (1 + this.squash * 0.5))))
    this.mesh.instanceMatrix.needsUpdate = true
    this.mesh.setColorAt(0, _c.setScalar(1 + 2.2 * this.flash))
    this.mesh.instanceColor.needsUpdate = true
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.dispose()
  }
}
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = new THREE.Vector3(), _z = new THREE.Vector3(0, 0, 1), _c = new THREE.Color()

/** One picture of `form`, as a canvas, for its tile: three-quarter view on a clear ground. */
export function portrait(renderer, bodies, form, px = 192) {
  const actor = new Actor(bodies, form, 1), scene = new THREE.Scene(), { min, max } = actor.body.bounds
  actor.floats = actor.aloft = 0
  actor.update(0.6)
  scene.add(actor.mesh, new THREE.HemisphereLight(0xffffff, 0x8a7a60, 2.2))
  const sun = new THREE.DirectionalLight(0xffffff, 2.4)
  sun.position.set(2, 3, 1.5)
  scene.add(sun)
  const r = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) * 0.56, cam = new THREE.OrthographicCamera(-r, r, r, -r, 0.01, 100), y = max[1] / 2
  cam.position.set(8, y + 3, 9)
  cam.lookAt(0, y, 0)
  const target = new THREE.WebGLRenderTarget(px, px), bytes = new Uint8Array(px * px * 4), clear = renderer.getClearAlpha(), xr = renderer.xr.enabled
  renderer.xr.enabled = false
  renderer.setClearAlpha(0)
  renderer.setRenderTarget(target)
  renderer.clear()
  renderer.render(scene, cam)
  renderer.readRenderTargetPixels(target, 0, 0, px, px, bytes)
  renderer.setRenderTarget(null)
  renderer.setClearAlpha(clear)
  renderer.xr.enabled = xr
  target.dispose()
  actor.dispose()
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = px
  const ctx = canvas.getContext('2d'), image = ctx.createImageData(px, px)
  for (let row = 0; row < px; row++) image.data.set(bytes.subarray((px - 1 - row) * px * 4, (px - row) * px * 4), row * px * 4)
  // A render target holds linear light: the canvas wants sRGB.
  for (let i = 0; i < image.data.length; i++) if (i % 4 !== 3) image.data[i] = Math.round(255 * (image.data[i] / 255) ** (1 / 2.2))
  ctx.putImageData(image, 0, 0)
  return canvas
}
