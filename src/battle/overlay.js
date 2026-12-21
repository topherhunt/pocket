// What passes over the whole view: the shell of light that rushes past as battle begins, the red that closes in as she walks out, and the words that float ahead of her.
import THREE from '../three-instance.js'

const WARP_S = 1.25
const AHEAD_M = 2

export class Overlay {
  constructor(scene) {
    this.uniforms = { uWarp: { value: 1 }, uRed: { value: 0 }, uLook: { value: new THREE.Vector3(0, 0, -1) } }
    // One shell round the head for both: streaks along the way she looks, and red at the edges of view.
    this.shell = new THREE.Mesh(new THREE.SphereGeometry(1.2, 48, 32), new THREE.ShaderMaterial({
      uniforms: this.uniforms, side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform float uWarp, uRed; uniform vec3 uLook; varying vec3 vD;
        float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
        void main() {
          vec3 d = normalize(vD), s = normalize(cross(uLook, vec3(0.0, 1.0, 0.001))), u = cross(s, uLook);
          float off = acos(clamp(dot(d, uLook), -1.0, 1.0)), round = atan(dot(d, u), dot(d, s)) / 6.28318 + 0.5;
          vec4 c = vec4(0.0);
          if (uWarp < 1.0) {
            float lane = floor(round * 90.0), in_ = fract(round * 90.0), roll = h1(lane);
            float head = uWarp * (2.6 + 1.2 * roll) - 0.7 * roll, tail = 0.25 + 0.5 * h1(lane + 7.0);
            float streak = smoothstep(head - tail, head, off) * step(off, head) * smoothstep(0.5, 0.2, abs(in_ - 0.5)) * step(0.35, roll);
            float ring = exp(-pow((off - uWarp * 2.6) * 5.0, 2.0));
            float fade = 1.0 - smoothstep(0.6, 1.0, uWarp);
            c = vec4(mix(vec3(0.1, 0.5, 1.0), vec3(0.85, 0.96, 1.0), streak), min(0.85, (streak * 0.8 + ring * 0.6) * fade));
          }
          float red = smoothstep(1.1 - 0.75 * uRed, 1.5 - 0.6 * uRed, off + 0.35) * min(1.0, uRed * 3.0) * 0.6;
          c = mix(c, vec4(0.75, 0.02, 0.03, red), step(0.001, red) * (1.0 - c.a));
          if (c.a < 0.004) discard;
          gl_FragColor = c;
        }`,
    }))
    this.shell.frustumCulled = false
    this.shell.renderOrder = 2000
    this.shell.visible = false
    this.red = 0

    const canvas = document.createElement('canvas')
    Object.assign(canvas, { width: 1024, height: 160 })
    this.ctx = canvas.getContext('2d')
    this.texture = new THREE.CanvasTexture(canvas)
    Object.assign(this.texture, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: false, minFilter: THREE.LinearFilter })
    this.words = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5 * 160 / 1024), new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false }))
    this.words.renderOrder = 2001
    this.words.visible = false
    this.text = ''
    this.until = 0
    scene.add(this.shell, this.words)
  }

  warp() { this.uniforms.uWarp.value = 0 }

  /** Floats `text` ahead of her for `seconds`, or until said again. */
  say(text, seconds = Infinity) {
    this.until = seconds
    if (text === this.text) return
    if (!this.words.visible) this.fresh = true
    this.text = text
    const { ctx } = this
    ctx.clearRect(0, 0, 1024, 160)
    if (text) {
      ctx.font = 'bold 72px "Noto Serif", Georgia, "Times New Roman", serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.lineWidth = 14
      ctx.lineJoin = 'round'
      ctx.strokeStyle = 'rgba(10, 12, 20, 0.85)'
      ctx.strokeText(text, 512, 80, 1000)
      ctx.fillStyle = '#ffffff'
      ctx.fillText(text, 512, 80, 1000)
      this.texture.needsUpdate = true
    }
    this.words.visible = text !== ''
  }

  update(dt, eye, look) {
    const warp = this.uniforms.uWarp, red = this.uniforms.uRed
    warp.value = Math.min(1, warp.value + dt / WARP_S)
    red.value += (this.red - red.value) * Math.min(1, dt * 5)
    if (red.value < 0.004 && this.red === 0) red.value = 0
    this.uniforms.uLook.value.copy(look)
    this.shell.position.copy(eye)
    this.shell.visible = warp.value < 1 || red.value > 0
    if ((this.until -= dt) <= 0) this.say('')
    if (!this.words.visible) return
    const flat = _a.set(look.x, 0, look.z).normalize(), want = _b.copy(eye).addScaledVector(flat, AHEAD_M)
    want.y = eye.y + 0.18
    this.words.position.lerp(want, this.fresh ? 1 : Math.min(1, dt * 3))
    this.fresh = false
    this.words.lookAt(eye)
  }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3()
