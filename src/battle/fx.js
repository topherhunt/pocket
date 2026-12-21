// What a move does to the world. Water is a breaking wave that runs along the ground into its target, with a wet film behind it (one draw) and thrown drops (another); every other element makes do with coloured shards from the same pool as the drops until its own effect is made.
import THREE from '../three-instance.js'

export const FX_COLOR = { Fire: 0xff7a2a, Water: 0x6fc4f5, Flora: 0x5fc44f, Stone: 0xa3937c, Wind: 0xd8f0f7, Frost: 0xd6f4ff, Venom: 0xb458e6, Gloom: 0x6a52a0, Sinew: 0xe0a35c }
const SHARDS = 520
const PATH = 32, BEHIND = 3 // ground samples along a wave's run, and how far behind its start they begin (m)

// The wave seen from the side, its foot at x = 0, running to +x: up the back, over the crest, down inside the curl.
const PROFILE = [[-2.6, 0], [-1.5, 0.16], [-0.75, 0.48], [-0.2, 0.86], [0.18, 1], [0.52, 0.95], [0.76, 0.74], [0.8, 0.52], [0.56, 0.66], [0.3, 0.62], [0.12, 0.38], [0.16, 0.12], [0.42, 0]]
const NOISE = /* glsl */ `
  float h2(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }`

function waveGeometry() {
  const curve = new THREE.CatmullRomCurve3(PROFILE.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal'), P = 30, U = 22, S = 36, V = 8
  const pos = [], nor = [], index = []
  // position: across (-1..1), then where on the profile (x, y); normal.xy: the profile's own; normal.z: how far along the profile, or -1 for the film.
  const sheet = (n, m, at) => { const base = pos.length / 3; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) at(i / n, (j / m) * 2 - 1); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = base + i * (m + 1) + j, b = a + m + 1; index.push(a, b, a + 1, a + 1, b, b + 1) } }
  sheet(P, U, (k, u) => { const p = curve.getPoint(k), t = curve.getTangent(k); pos.push(u, p.x, p.y); nor.push(-t.y, t.x, k) })
  sheet(S, V, (k, u) => { pos.push(u, k, 0); nor.push(0, 1, -1) })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setIndex(index)
  return g
}

export class Fx {
  constructor(scene, ground, sun) {
    this.ground = ground
    this.now = 0
    this.wave = null
    this.next = 0
    this.later = []
    this.uniforms = {
      uTime: { value: 0 }, uFrom: { value: new THREE.Vector2() }, uWay: { value: new THREE.Vector2() }, uGround: { value: Array.from({ length: PATH }, () => new THREE.Vector2()) },
      uFront: { value: 0 }, uHigh: { value: 1 }, uWide: { value: 1 }, uRise: { value: 0 }, uGone: { value: 0 }, uDry: { value: 0 }, uRun: { value: 1 }, uStep: { value: 1 }, uSun: { value: sun },
    }
    this.mesh = new THREE.Mesh(waveGeometry(), new THREE.ShaderMaterial({
      uniforms: this.uniforms, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        uniform vec2 uFrom, uWay, uGround[${PATH}]; uniform float uFront, uHigh, uWide, uRise, uRun, uStep, uTime;
        varying vec3 vP, vN; varying vec4 vW; // vW: across, along (m), profile place or -1, height share
        vec2 groundAt(float s) { float k = clamp((s + ${BEHIND}.0) / uStep, 0.0, ${PATH - 1}.0 - 0.001); int i = int(k); return mix(uGround[i], uGround[i + 1], fract(k)); }
        void main() {
          float u = position.x, film = step(normal.z, -0.5), s, y, wide = uWide;
          float low = 1.0 - pow(abs(u), 3.0);
          if (film > 0.5) { s = position.y * uRun; y = 0.05; wide *= 1.05 + 0.12 * sin(s * 2.1); }
          else {
            float h = uHigh * uRise * low * (0.94 + 0.06 * sin(u * 9.0 + uTime * 7.0));
            s = uFront + position.y * uHigh * mix(0.45, 1.0, uRise) * (0.55 + 0.45 * low) - u * u * 0.45 * uHigh;
            y = position.z * h + 0.03; wide *= 0.55 + 0.45 * min(1.0, uRise + 0.3);
          }
          vec2 g = groundAt(s), side = vec2(-uWay.y, uWay.x), at = uFrom + uWay * s + side * u * wide;
          vP = vec3(at.x, g.x + g.y * u * wide + y, at.y);
          vN = film > 0.5 ? vec3(0, 1, 0) : normalize(vec3(uWay.x * normal.x + side.x * u * 0.5, normal.y, uWay.y * normal.x + side.y * u * 0.5));
          vW = vec4(u, s, normal.z, film > 0.5 ? 0.0 : position.z);
          gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uFront, uHigh, uGone, uDry, uWide; uniform vec3 uSun; varying vec3 vP, vN; varying vec4 vW;
        ${NOISE}
        void main() {
          vec2 across = vec2(vW.x * uWide, vW.y);
          vec3 foam = vec3(0.94, 0.985, 1.0), c;
          if (vW.z < -0.5) {
            float wet = 0.6 * vn(across * 2.2) + 0.4 * vn(across * 5.5 + 9.0), age = clamp((uFront - vW.y) * 0.1, 0.0, 0.45) + uDry + 0.55 * smoothstep(0.7, 1.0, abs(vW.x));
            if (vW.y > uFront || vW.y < 0.1 || wet < age + 0.12) discard;
            float rim = smoothstep(0.1, 0.02, wet - age - 0.12);
            c = mix(vec3(0.24, 0.55, 0.78), foam, max(rim, 0.55 * smoothstep(0.62, 0.7, vn(across * 4.0 + vec2(0.0, -uTime * 1.3)))));
          } else {
            vec3 n = normalize(vN), v = normalize(cameraPosition - vP);
            if (dot(n, v) < 0.0) n = -n;
            float climb = vW.z * 7.0, flow = vn(vec2(across.x * 3.2, climb * 1.2 - uTime * 4.5)), fine = vn(vec2(across.x * 8.0, climb * 2.6 - uTime * 7.0));
            float ragged = 0.6 * flow + 0.4 * fine, edge = smoothstep(0.62, 1.0, abs(vW.x));
            if (ragged < uGone * 1.05 || ragged < edge * 0.85) discard;
            float up = smoothstep(0.0, 1.0, vW.w), light = 0.55 + 0.45 * max(0.0, dot(n, uSun));
            c = mix(vec3(0.05, 0.25, 0.55), vec3(0.16, 0.62, 0.82), up) * light * 1.15;
            c += vec3(0.1, 0.5, 0.5) * pow(max(0.0, dot(-v, uSun)), 3.0) * up; // light through the crest
            c = mix(c, vec3(0.72, 0.88, 0.98), 0.55 * pow(1.0 - max(0.0, dot(n, v)), 3.0));
            c += vec3(1.0) * smoothstep(0.93, 0.97, dot(reflect(-v, n), uSun) + 0.06 * fine);
            float lip = smoothstep(0.42, 0.56, vW.z) * smoothstep(0.86, 0.66, vW.z), foot = smoothstep(0.9, 1.0, vW.z) + smoothstep(0.12, 0.0, vW.z);
            float white = max(step(1.0 - 0.62 * lip - 0.55 * foot - 0.35 * edge, ragged), step(0.74, flow) * 0.55);
            white = max(white, smoothstep(0.12, 0.03, ragged - max(uGone * 1.05, edge * 0.85)) * step(0.02, uGone + edge));
            c = mix(c, foam * (0.8 + 0.2 * light), white);
          }
          gl_FragColor = vec4(c, 1.0);
        }`,
    }))
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.name = 'fx-wave'

    const g = new THREE.InstancedBufferGeometry(), drop = new THREE.OctahedronGeometry(1, 0)
    g.setAttribute('position', drop.attributes.position)
    g.setAttribute('normal', drop.attributes.normal)
    for (const n of ['born', 'fly', 'kind', 'hue']) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(SHARDS * 4), 4).setUsage(THREE.DynamicDrawUsage))
    this.attrs = g.attributes
    this.shards = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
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
    scene.add(this.mesh, this.shards)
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

  /**
   * Plays `move` (its element, type and power) from one actor to another; `miss` sends it wide. Returns { hit, done }: the seconds until it lands and until it is over.
   */
  play(move, type, from, to, miss = false) {
    const color = FX_COLOR[move.element], big = 0.6 + 0.4 * Math.max(from.size, to.size), at = to.heart
    if (type === 'ward') return this.ward(to, color)
    if (type === 'hinder') return this.hinder(to, color)
    if (move.element === 'Water' && move.power > 0) return this.surge(from, to, move.power, miss)
    if (miss) { at.x += (Math.random() < 0.5 ? -1 : 1) * (0.8 + to.size); at.y -= 0.2 }
    const flight = 0.45
    this.stream(from.mouth, at, color, 26, flight, 0.05 * big)
    this.at(flight * 0.75, () => this.burst(at, color, miss ? 8 : type === 'afflict' ? 26 : 36, type === 'afflict' ? { speed: 1.2, g: -0.6, life: 1.1, size: 0.07 * big } : { speed: 2.6 + move.power / 40 }))
    return { hit: flight * 0.75, done: 1 }
  }
  ward(on, color) {
    const p = _w.set(on.x, on.y, on.z), r = 0.35 + on.size * 0.6
    for (let i = 0; i < 44; i++) this.shard(p, _v.set(0, (0.7 + on.tall) * (0.5 + 0.5 * Math.random()), 0), { life: 1.2, size: 0.06, r, spin: 2.6, color, delay: 0.5 * Math.random() })
    return { hit: 0.5, done: 1.5 }
  }
  hinder(on, color) {
    const p = _w.set(on.x, on.y + 0.1 + on.aloft, on.z), r = 0.25 + on.size * 0.55
    for (let i = 0; i < 48; i++) this.shard(_p.copy(p).setY(p.y + on.tall * 1.2 * Math.random()), _v.set(0, -0.12, 0), { life: 1.4, size: 0.05, r: r * (0.8 + 0.4 * Math.random()), spin: -5, color, delay: 0.4 * Math.random() })
    return { hit: 0.55, done: 1.6 }
  }

  /** The wave: it wells up at the attacker's feet, runs along the ground, breaks over the target and sinks away. */
  surge(from, to, power, miss) {
    const dx = to.x - from.x, dz = to.z - from.z, far = Math.hypot(dx, dz), aside = miss ? 0.35 : 0, a = Math.atan2(dz, dx) + aside, way = { x: Math.cos(a), z: Math.sin(a) }
    const lead = from.long * 0.5, u = this.uniforms, x = from.x + way.x * lead, z = from.z + way.z * lead, run = far - lead + 2.4
    const high = Math.min(2.4, Math.max(0.55, 0.35 + power * 0.007 + 0.35 * Math.max(from.tall, to.tall)))
    u.uFrom.value.set(x, z)
    u.uWay.value.set(way.x, way.z)
    u.uHigh.value = high
    u.uWide.value = high * 1.35
    u.uRun.value = run
    const step = u.uStep.value = (run + BEHIND + 3) / (PATH - 1), side = high
    for (let i = 0; i < PATH; i++) {
      const s = i * step - BEHIND, px = x + way.x * s, pz = z + way.z * s, y = this.ground.heightAt(px, pz)
      u.uGround.value[i].set(y, (this.ground.heightAt(px - way.z * side, pz + way.x * side) - this.ground.heightAt(px + way.z * side, pz - way.x * side)) / (2 * side))
    }
    const reach = far - lead - to.long * 0.3, hit = 0.55 + reach / 6.5
    this.wave = { t: 0, x, z, way, high, reach, hit, run, thrown: 0, broke: false, to, miss }
    return { hit, done: hit + 1.3 }
  }

  at(seconds, act) { this.later.push({ at: this.now + seconds, act }) }

  update(dt) {
    this.now += dt
    const u = this.uniforms, w = this.wave
    u.uTime.value = this.now
    for (const l of this.later.splice(0)) if (l.at <= this.now) l.act(); else this.later.push(l)
    this.shards.visible = (this.until ?? 0) > this.now
    this.mesh.visible = w !== null
    if (!w) return
    w.t += dt
    const well = Math.min(1, w.t / 0.45), over = Math.max(0, w.t - w.hit)
    const front = w.t < w.hit ? 0.1 + (w.reach - 0.1) * Math.max(0, (w.t - 0.25) / (w.hit - 0.25)) ** 1.25 : w.reach + 1.7 * (1 - Math.exp(-over * 3.5))
    u.uFront.value = front
    u.uRise.value = over === 0 ? well ** 0.7 * (0.75 + 0.25 * w.t / w.hit) : Math.max(0.05, 1 - over * 2.1)
    u.uGone.value = Math.min(1, Math.max(0, over - 0.12) * 1.7)
    u.uDry.value = Math.max(0, over - 0.35) * 0.55
    const lip = (across) => { const s = front + 0.7 * w.high, x = w.x + w.way.x * s - w.way.z * across, z = w.z + w.way.z * s + w.way.x * across; return _p.set(x, this.ground.heightAt(x, z) + w.high * 0.9 * u.uRise.value, z) }
    if (over === 0 && w.t > 0.3) for (w.thrown += dt * 110; w.thrown > 1; w.thrown--) {
      const s = 2.5 + 3 * Math.random()
      this.shard(lip((Math.random() * 2 - 1) * w.high * 1.1), _v.set(w.way.x * s + Math.random() - 0.5, 0.8 + 1.8 * Math.random(), w.way.z * s + Math.random() - 0.5), { g: 9.8, life: 0.45 + 0.3 * Math.random(), size: w.high * (0.016 + 0.03 * Math.random()), color: Math.random() < 0.5 ? 0xf0fbff : 0x7cc9f2 })
    }
    if (over > 0 && !w.broke) {
      w.broke = true
      const at = w.miss ? lip(0) : _w.copy(w.to.heart)
      _w.copy(at)
      for (let i = 0; i < 150; i++) {
        const a = Math.random() * 6.283, out = 0.8 + 2.4 * Math.random(), up = 2 + 4.2 * Math.random() * Math.sqrt(w.high), r = 0.15 + 0.4 * w.high * Math.random()
        this.shard(_p.set(_w.x + Math.cos(a) * r, _w.y - 0.1, _w.z + Math.sin(a) * r), _v.set(Math.cos(a) * out + w.way.x * 1.6, up, Math.sin(a) * out + w.way.z * 1.6), { g: 9.8, life: 0.5 + 0.6 * Math.random(), size: w.high * (0.02 + 0.055 * Math.random() ** 2), color: Math.random() < 0.55 ? 0xf0fbff : 0x5fb6ea })
      }
    }
    if (over > 1.7) this.wave = null
  }

  clear() { this.wave = null; this.later = []; this.now += 100 }
}
const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Color()
