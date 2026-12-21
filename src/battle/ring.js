// The battle's ring (battle-experience.md, The ring): a neon-blue band draped on the ground, one draw call, and the diamond sparks that float up out of it, another.
import THREE from '../three-instance.js'
import { HEAD_EYE_DECL, HEAD_EYE_GLSL, bindHeadEye } from '../head-eye.js'

const BAND_M = 0.1, GLOW_M = 0.22 // the band's width, and the soft light either side of it
const SEGMENTS = 180, SPARKS = 260
const STEP_M = 0.6 // a rise between neighbours past this is a wall or a drop, and the band breaks
export const NEON = new THREE.Color(0, 0.36, 1)

// Drawn as if a little nearer the eye, so grass roots and the ground's own bumps don't swallow it.
const LIFT = 'vec4 near = viewMatrix * w; near.xyz *= 1.0 - 0.35 / max(1.0, length(near.xyz)); near = projectionMatrix * near; gl_Position.z = near.z / near.w * gl_Position.w;'

export class Ring {
  constructor(scene, ground) {
    this.ground = ground
    this.uniforms = { uTime: { value: 0 }, uShown: { value: 0 }, uFlare: { value: 0 }, uColor: { value: NEON } }
    const n = SEGMENTS + 1, g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 4 * 3), 3))
    g.setAttribute('across', new THREE.BufferAttribute(new Float32Array(n * 4 * 3), 3)) // -1..1 over the glow, 0..1 round the ring, 1 where it is broken
    const index = []
    for (let i = 0; i < SEGMENTS; i++) for (let k = 0; k < 3; k++) { const a = i * 4 + k; index.push(a, a + 4, a + 1, a + 1, a + 4, a + 5) }
    g.setIndex(index)
    this.band = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, // blended, not added: added light turns white on sand
      vertexShader: `attribute vec3 across; varying vec3 vA; void main() { vA = across; vec4 w = modelMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * w; ${LIFT} }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uShown, uFlare; uniform vec3 uColor; varying vec3 vA;
        void main() {
          float to = abs(vA.y * 2.0 - 1.0);
          if (vA.z > 0.5 || to < 1.0 - uShown) discard;
          float d = abs(vA.x) * ${(GLOW_M + BAND_M / 2).toFixed(3)}, core = 1.0 - smoothstep(${(BAND_M * 0.4).toFixed(3)}, ${(BAND_M * 0.55).toFixed(3)}, d);
          float glow = pow(max(0.0, 1.0 - d / ${(GLOW_M + BAND_M / 2).toFixed(3)}), 2.0) * 0.45;
          float tip = smoothstep(0.06, 0.0, to - (1.0 - uShown)) * step(uShown, 0.995);
          float breathe = 0.88 + 0.12 * sin(uTime * 1.6 + vA.y * 25.0);
          float heart = 1.0 - smoothstep(0.0, ${(BAND_M * 0.45).toFixed(3)}, d);
          vec3 c = mix(uColor, vec3(0.3, 0.86, 1.0), heart * 0.85 * breathe);
          gl_FragColor = vec4(mix(c, vec3(0.9, 0.98, 1.0), max(tip, uFlare * (0.35 + 0.65 * core))), clamp(core + glow * (1.7 + 2.0 * uFlare) * breathe, 0.0, 1.0));
        }`,
    }))
    const d = new THREE.InstancedBufferGeometry()
    d.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 0.55, 0, 0, 0, 1, 0, -0.55, 0, 0]), 3))
    d.setIndex([0, 1, 2, 0, 2, 3])
    d.setAttribute('foot', new THREE.InstancedBufferAttribute(new Float32Array(SPARKS * 4), 4)) // where it rises from, and its place round the ring
    d.setAttribute('roll', new THREE.InstancedBufferAttribute(new Float32Array(SPARKS * 3).map(() => Math.random()), 3))
    this.sparks = new THREE.Mesh(d, new THREE.ShaderMaterial({
      uniforms: bindHeadEye({ ...this.uniforms }), side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        attribute vec4 foot; attribute vec3 roll; uniform float uTime, uShown; varying float vT; ${HEAD_EYE_DECL}
        void main() {
          float t = fract(uTime * (0.16 + 0.12 * roll.x) + roll.y);
          vec3 c = foot.xyz + vec3(sin(uTime * 0.9 + roll.z * 40.0) * 0.07 * t, t * (0.75 + 0.35 * roll.z), cos(uTime * 0.7 + roll.x * 40.0) * 0.07 * t);
          vec3 to = ${HEAD_EYE_GLSL} - c, side = normalize(vec3(to.z, 0.0, -to.x));
          float size = (0.018 + 0.075 * roll.x * roll.x) * (1.0 - t) * smoothstep(0.0, 0.08, t) * step(1.0 - uShown, abs(foot.w * 2.0 - 1.0));
          vT = t;
          gl_Position = projectionMatrix * viewMatrix * vec4(c + (side * position.x + vec3(0.0, position.y, 0.0)) * size, 1.0);
        }`,
      fragmentShader: 'uniform vec3 uColor; varying float vT; void main() { gl_FragColor = vec4(mix(vec3(0.35, 0.88, 1.0), uColor, smoothstep(0.0, 0.7, vT)), 1.0); }',
    }))
    for (const m of [this.band, this.sparks]) { m.frustumCulled = false; m.visible = false; scene.add(m) }
    this.want = 0
  }

  /** Lays the ring round `arena` and draws it in from the far side. */
  open({ x, z, r }) {
    const { ground } = this, pos = this.band.geometry.attributes.position, across = this.band.geometry.attributes.across, foot = this.sparks.geometry.attributes.foot
    const half = GLOW_M + BAND_M / 2, sides = [-1, -0.3, 0.3, 1], ok = (px, pz) => ground.free(px, pz) && ground.inside(px, pz, 0.5)
    let last = null
    for (let i = 0; i <= SEGMENTS; i++) {
      const a = (i / SEGMENTS) * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), y = ground.heightAt(x + c * r, z + s * r)
      const broken = !ok(x + c * r, z + s * r) || (last !== null && Math.abs(y - last) > STEP_M)
      last = y
      sides.forEach((k, j) => {
        const px = x + c * (r + k * half), pz = z + s * (r + k * half)
        pos.setXYZ(i * 4 + j, px, ground.heightAt(px, pz) + 0.05, pz)
        across.setXYZ(i * 4 + j, k, i / SEGMENTS, broken ? 1 : 0)
      })
    }
    for (let i = 0; i < SPARKS; i++) {
      const f = Math.random(), a = f * 2 * Math.PI, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r
      foot.setXYZW(i, px, ok(px, pz) ? ground.heightAt(px, pz) + 0.03 : -1000, pz, f)
    }
    for (const at of [pos, across, foot]) at.needsUpdate = true
    this.uniforms.uShown.value = 0
    this.want = 1
  }

  close() { this.want = 0 }
  /** It blazes for a moment, as it does when it holds her in. */
  flare() { this.uniforms.uFlare.value = 1 }

  update(dt, now) {
    const s = this.uniforms.uShown
    s.value += Math.sign(this.want - s.value) * Math.min(Math.abs(this.want - s.value), dt * 1.1)
    this.uniforms.uFlare.value = Math.max(0, this.uniforms.uFlare.value - dt * 1.6)
    this.uniforms.uTime.value = now
    this.band.visible = this.sparks.visible = s.value > 0
  }
}
