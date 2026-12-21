// Plays what a move does to the world. Each element's own effects live in src/battle/fx/<element>.js; this holds the clock and the shards they share, and shows an effect's meshes only while it plays.
import THREE from '../three-instance.js'

const ELEMENTS = {
  Fire: () => import('./fx/fire.js'), Water: () => import('./fx/water.js'), Flora: () => import('./fx/flora.js'), Stone: () => import('./fx/stone.js'), Wind: () => import('./fx/wind.js'),
  Frost: () => import('./fx/frost.js'), Venom: () => import('./fx/venom.js'), Gloom: () => import('./fx/gloom.js'), Sinew: () => import('./fx/sinew.js'),
}
const SHARDS = 520

export class Fx {
  constructor(scene, ground, sun) {
    this.scene = scene
    this.ground = ground
    this.now = 0
    this.time = { value: 0 }
    this.sun = { value: sun }
    this.next = 0
    this.later = []
    this.effects = new Map() // element -> { strike, afflict, hinder, ward }
    this.playing = new Map() // effect -> seconds into it

    const g = new THREE.InstancedBufferGeometry(), drop = new THREE.OctahedronGeometry(1, 0)
    g.setAttribute('position', drop.attributes.position)
    g.setAttribute('normal', drop.attributes.normal)
    for (const n of ['born', 'fly', 'kind', 'hue']) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(SHARDS * 4), 4).setUsage(THREE.DynamicDrawUsage))
    this.attrs = g.attributes
    this.shards = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { uTime: this.time, uSun: this.sun },
      vertexShader: /* glsl */ `
        attribute vec4 born, fly, kind, hue; uniform float uTime; uniform vec3 uSun; varying vec3 vC;
        void main() {
          float t = uTime - born.w, k = t / max(fly.w, 0.001), size = kind.x * (k < 0.0 || k > 1.0 ? 0.0 : min(1.0, k * 12.0) * (1.0 - k * k));
          vec3 v = fly.xyz - vec3(0.0, kind.y * t, 0.0), c = born.xyz + fly.xyz * t - vec3(0.0, 0.5 * kind.y * t * t, 0.0);
          float a = hue.w + kind.w * t; c += vec3(cos(a), 0.0, sin(a)) * kind.z;
          vec3 along = normalize(v + vec3(0.0001, 0.001, 0.0)), side = normalize(cross(along, vec3(0.31, 0.2, 0.93))), up = cross(side, along);
          float stretch = 1.0 + min(2.0, length(v) * 0.22), sp = hue.w * 5.0 + uTime * 5.0;
          vec2 r = vec2(position.x * cos(sp) - position.z * sin(sp), position.x * sin(sp) + position.z * cos(sp));
          vec3 p = side * r.x + up * r.y + along * position.y * stretch, n = normalize(side * normal.x + up * normal.z + along * normal.y);
          vC = hue.rgb * (0.72 + 0.4 * max(0.0, dot(n, uSun)));
          gl_Position = projectionMatrix * viewMatrix * vec4(c + p * size, 1.0);
        }`,
      fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }',
    }))
    this.shards.frustumCulled = false
    this.shards.name = 'fx-shards'
    scene.add(this.shards)
  }

  /** Brings in the elements' effects, and their sounds. */
  async load(sound, elements = Object.keys(ELEMENTS)) {
    await Promise.all(elements.map(async (element) => {
      const { default: make, sounds } = await ELEMENTS[element](), effects = make(this)
      sound.add(sounds)
      this.effects.set(element, effects)
      for (const e of new Set(Object.values(effects))) for (const m of e.meshes) this.scene.add(m)
    }))
  }

  /** Builds these effects' shaders ahead of their first use, which would otherwise stall a frame. */
  async warm(renderer, camera, pairs) {
    for (const [element, type] of pairs) for (const m of this.of(element, type).meshes) await renderer.compileAsync(m, camera, this.scene)
  }

  of(element, type) {
    const e = this.effects.get(element)?.[type]
    if (!e) throw new Error(`Fx: no ${type} effect for ${element}`)
    return e
  }

  /** One shard: from `p`, flying at `v` (m/s) for `life` s; it falls at `g`, or circles `r` m out at `spin` rad/s. */
  shard(p, v, { life = 0.7, size = 0.05, g = 0, r = 0, spin = 0, color = 0xffffff, delay = 0 }) {
    const i = this.next, c = _c.setHex(color, THREE.NoColorSpace), k = 0.85 + 0.3 * Math.random(), { born, fly, kind, hue } = this.attrs
    this.next = (i + 1) % SHARDS
    born.setXYZW(i, p.x, p.y, p.z, this.now + delay)
    fly.setXYZW(i, v.x, v.y, v.z, life)
    kind.setXYZW(i, size, g, r, spin)
    hue.setXYZW(i, c.r * k, c.g * k, c.b * k, Math.random() * 6.283)
    this.until = Math.max(this.until ?? 0, this.now + delay + life)
    for (const a of [born, fly, kind, hue]) a.needsUpdate = true
  }

  burst(p, color, n, { speed = 3, up = 0.5, ...how } = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, h = Math.random() * 2 - 1 + up, s = speed * (0.4 + 0.6 * Math.random())
      this.shard(p, _v.set(Math.cos(a), h, Math.sin(a)).normalize().multiplyScalar(s), { g: 6, life: 0.4 + 0.4 * Math.random(), size: 0.03 + 0.05 * Math.random(), color, ...how })
    }
  }

  /** Shards in a stream from `a` to `b`, the last arriving after `seconds`. */
  stream(a, b, color, n, seconds, size = 0.05) {
    for (let i = 0; i < n; i++) {
      const life = seconds * 0.6, p = _p.copy(a).add(_v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.15))
      const g = 4, v = _v.copy(b).sub(p).divideScalar(life)
      v.y += 0.5 * g * life
      this.shard(p, v, { life, g, size: size * (0.6 + 0.8 * Math.random()), color, delay: (i / n) * seconds * 0.4 })
    }
  }

  /** Shards rising in a ring about a creature: a boon, or a stat that moved. */
  halo(on, color) {
    const p = _w.set(on.x, on.y, on.z), r = 0.35 + on.size * 0.6
    for (let i = 0; i < 44; i++) this.shard(p, _v.set(0, (0.7 + on.tall) * (0.5 + 0.5 * Math.random()), 0), { life: 1.2, size: 0.06, r, spin: 2.6, color, delay: 0.5 * Math.random() })
    return { hit: 0.5, done: 1.5 }
  }

  at(seconds, act) { this.later.push({ at: this.now + seconds, act }) }

  /**
   * Plays `move` from one actor to another; `miss` sends it wide. Returns { hit, done, sounds }: the seconds until it lands and until it is over, and the names of the sounds it starts and lands with (null for none).
   */
  play(move, type, from, to, miss = false) {
    const e = this.of(move.element, type)
    this.playing.set(e, 0)
    return { ...e.play({ move, from, to, miss }), sounds: e.sounds }
  }

  update(dt) {
    this.now += dt
    this.time.value = this.now
    for (const l of this.later.splice(0)) if (l.at <= this.now) l.act(); else this.later.push(l)
    for (const [e, was] of this.playing) {
      const t = was + dt, on = e.update(t, dt)
      if (on) this.playing.set(e, t); else this.playing.delete(e)
      for (const m of e.meshes) m.visible = on
    }
    this.shards.visible = (this.until ?? 0) > this.now
  }

  clear() {
    for (const e of this.playing.keys()) for (const m of e.meshes) m.visible = false
    this.playing.clear()
    this.later = []
    this.now += 100
  }
}
const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Color()
