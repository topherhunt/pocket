// What every move's effect is built from: the ground it runs over, noise for its shaders, and the shared shards. design/pocket/systems/battle-effects.md says what an effect must be.
import THREE from '../../three-instance.js'

export const PATH = 32, BEHIND = 3 // ground samples along a run, and how far behind its start they begin (m)

export const NOISE = /* glsl */ `
  float h2(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }`

/** Vertex shader: onTrack(s, u) is the world point on the ground `s` m along the run and `u` m to its side. Needs a Track's uniforms. */
export const TRACK = /* glsl */ `
  uniform vec2 uFrom, uWay, uGround[${PATH}]; uniform float uStep;
  vec2 groundAt(float s) { float k = clamp((s + ${BEHIND}.0) / uStep, 0.0, ${PATH - 1}.0 - 0.001); int i = int(k); return mix(uGround[i], uGround[i + 1], fract(k)); }
  vec3 onTrack(float s, float u) { vec2 g = groundAt(s), at = uFrom + uWay * s + vec2(-uWay.y, uWay.x) * u; return vec3(at.x, g.x + g.y * u, at.y); }`

/** Vertex shader: onLie(d) is the world point on the ground `d` (x, z) m from the middle of a spot. Needs a Lie's uniforms. */
export const LIE = /* glsl */ `
  uniform vec3 uSpot; uniform vec2 uSlope;
  vec3 onLie(vec2 d) { return vec3(uSpot.x + d.x, uSpot.y + dot(uSlope, d), uSpot.z + d.y); }`

/** The ground along a straight run from one creature to another: for an effect that travels over it. */
export class Track {
  constructor(ground) {
    this.ground = ground
    this.uniforms = { uFrom: { value: new THREE.Vector2() }, uWay: { value: new THREE.Vector2(1, 0) }, uStep: { value: 1 }, uGround: { value: Array.from({ length: PATH }, () => new THREE.Vector2()) } }
  }

  /** Lays it from the front of `from` toward `to`, `past` m beyond and `side` m to either side; a miss runs wide. `far` is the metres from its start to the target's middle. */
  lay(from, to, { past = 2.4, side = 1, miss = false } = {}) {
    const dx = to.x - from.x, dz = to.z - from.z, a = Math.atan2(dz, dx) + (miss ? 0.35 : 0), lead = from.long * 0.5, { ground, uniforms: u } = this
    this.way = { x: Math.cos(a), z: Math.sin(a) }
    this.x = from.x + this.way.x * lead
    this.z = from.z + this.way.z * lead
    this.far = Math.hypot(dx, dz) - lead
    this.run = this.far + past
    u.uFrom.value.set(this.x, this.z)
    u.uWay.value.set(this.way.x, this.way.z)
    const step = u.uStep.value = (this.run + BEHIND + 3) / (PATH - 1)
    for (let i = 0; i < PATH; i++) {
      const s = i * step - BEHIND, x = this.x + this.way.x * s, z = this.z + this.way.z * s
      u.uGround.value[i].set(ground.heightAt(x, z), (ground.heightAt(x - this.way.z * side, z + this.way.x * side) - ground.heightAt(x + this.way.z * side, z - this.way.x * side)) / (2 * side))
    }
    return this
  }

  /** The point `s` m along, `u` m to the side and `up` m over the ground, into `out`. */
  at(s, u, up, out) { const x = this.x + this.way.x * s - this.way.z * u, z = this.z + this.way.z * s + this.way.x * u; return out.set(x, this.ground.heightAt(x, z) + up, z) }
}

/** The ground round one spot, as a tilted plane: for an effect that sits about a creature. */
export class Lie {
  constructor(ground) {
    this.ground = ground
    this.uniforms = { uSpot: { value: new THREE.Vector3() }, uSlope: { value: new THREE.Vector2() } }
  }
  lay(x, z, r = 1) {
    const h = (a, b) => this.ground.heightAt(a, b)
    this.uniforms.uSpot.value.set(x, h(x, z), z)
    this.uniforms.uSlope.value.set((h(x + r, z) - h(x - r, z)) / (2 * r), (h(x, z + r) - h(x, z - r)) / (2 * r))
    return this
  }
}

/** A mesh for an effect: hidden until played, never culled. `uniforms` are its own on top of the clock (`uTime`, s) and the sun's direction (`uSun`). */
export function fxMesh(kit, name, geometry, { uniforms = {}, vertexShader, fragmentShader, side = THREE.DoubleSide, ...how }) {
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms: { uTime: kit.time, uSun: kit.sun, ...uniforms }, vertexShader, fragmentShader, side, ...how }))
  mesh.name = `fx-${name}`
  mesh.frustumCulled = false
  mesh.visible = false
  return mesh
}

/** Geometry from plain arrays: { attribute: [size, numbers] }, and an index. */
export function shape(attributes, index) {
  const g = new THREE.BufferGeometry()
  for (const [name, [size, list]] of Object.entries(attributes)) g.setAttribute(name, new THREE.Float32BufferAttribute(list, size))
  if (index) g.setIndex(index)
  return g
}
