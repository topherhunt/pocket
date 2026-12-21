// Water. A blow is a breaking wave that wells up at the attacker's feet, runs along the ground into its target with a wet film behind it, breaks over it and sinks away. A hindrance is a whirlpool under the target, and a ward a fountain round the caster.
import THREE from '../../three-instance.js'
import { RATE, bell, hiss, tone } from '../synth.js'
import { LIE, Lie, NOISE, TRACK, Track, fxMesh, shape } from './kit.js'

// The wave seen from the side, its foot at x = 0, running to +x: up the back, over the crest, down inside the curl.
const PROFILE = [[-2.6, 0], [-1.5, 0.16], [-0.75, 0.48], [-0.2, 0.86], [0.18, 1], [0.52, 0.95], [0.76, 0.74], [0.8, 0.52], [0.56, 0.66], [0.3, 0.62], [0.12, 0.38], [0.16, 0.12], [0.42, 0]]

function waveGeometry() {
  const curve = new THREE.CatmullRomCurve3(PROFILE.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal'), P = 30, U = 22, S = 36, V = 8
  const pos = [], nor = [], index = []
  // position: across (-1..1), then where on the profile (x, y); normal.xy: the profile's own; normal.z: how far along the profile, or -1 for the film.
  const sheet = (n, m, at) => { const base = pos.length / 3; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) at(i / n, (j / m) * 2 - 1); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = base + i * (m + 1) + j, b = a + m + 1; index.push(a, b, a + 1, a + 1, b, b + 1) } }
  sheet(P, U, (k, u) => { const p = curve.getPoint(k), t = curve.getTangent(k); pos.push(u, p.x, p.y); nor.push(-t.y, t.x, k) })
  sheet(S, V, (k, u) => { pos.push(u, k, 0); nor.push(0, 1, -1) })
  return shape({ position: [3, pos], normal: [3, nor] }, index)
}

const WAVE_VERT = /* glsl */ `
  uniform float uFront, uHigh, uWide, uRise, uRun, uTime;
  varying vec3 vP, vN; varying vec4 vW; // vW: across, along (m), profile place or -1, height share
  ${TRACK}
  void main() {
    float u = position.x, film = step(normal.z, -0.5), s, y, wide = uWide;
    float low = 1.0 - pow(abs(u), 3.0);
    if (film > 0.5) { s = position.y * uRun; y = 0.05; wide *= 1.05 + 0.12 * sin(s * 2.1); }
    else {
      float h = uHigh * uRise * low * (0.94 + 0.06 * sin(u * 9.0 + uTime * 7.0));
      s = uFront + position.y * uHigh * mix(0.45, 1.0, uRise) * (0.55 + 0.45 * low) - u * u * 0.45 * uHigh;
      y = position.z * h + 0.03; wide *= 0.55 + 0.45 * min(1.0, uRise + 0.3);
    }
    vec2 g = groundAt(s), side = vec2(-uWay.y, uWay.x);
    vP = onTrack(s, u * wide) + vec3(0.0, y, 0.0);
    vN = film > 0.5 ? vec3(0, 1, 0) : normalize(vec3(uWay.x * normal.x + side.x * u * 0.5, normal.y, uWay.y * normal.x + side.y * u * 0.5));
    vW = vec4(u, s, normal.z, film > 0.5 ? 0.0 : position.z);
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }`
const WAVE_FRAG = /* glsl */ `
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
  }`

function wave(kit) {
  const track = new Track(kit.ground), u = { ...track.uniforms, uFront: { value: 0 }, uHigh: { value: 1 }, uWide: { value: 1 }, uRise: { value: 0 }, uGone: { value: 0 }, uDry: { value: 0 }, uRun: { value: 1 } }
  const p = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Vector3()
  let high, reach, hit, thrown, broke, target, wide
  const lip = (across) => track.at(u.uFront.value + 0.7 * high, across, high * 0.9 * u.uRise.value, p)
  return {
    meshes: [fxMesh(kit, 'wave', waveGeometry(), { uniforms: u, vertexShader: WAVE_VERT, fragmentShader: WAVE_FRAG })],
    sounds: ['surge', 'crash'],
    play({ move, from, to, miss }) {
      high = Math.min(2.4, Math.max(0.55, 0.35 + move.power * 0.007 + 0.35 * Math.max(from.tall, to.tall)))
      track.lay(from, to, { side: high, miss })
      u.uHigh.value = high
      u.uWide.value = high * 1.35
      u.uRun.value = track.run
      reach = track.far - to.long * 0.3
      hit = 0.55 + reach / 6.5
      thrown = 0; broke = false; target = to; wide = miss
      return { hit, done: hit + 1.3 }
    },
    update(t, dt) {
      const over = Math.max(0, t - hit), { way } = track
      u.uFront.value = t < hit ? 0.1 + (reach - 0.1) * Math.max(0, (t - 0.25) / (hit - 0.25)) ** 1.25 : reach + 1.7 * (1 - Math.exp(-over * 3.5))
      u.uRise.value = over === 0 ? Math.min(1, t / 0.45) ** 0.7 * (0.75 + 0.25 * t / hit) : Math.max(0.05, 1 - over * 2.1)
      u.uGone.value = Math.min(1, Math.max(0, over - 0.12) * 1.7)
      u.uDry.value = Math.max(0, over - 0.35) * 0.55
      if (over === 0 && t > 0.3) for (thrown += dt * 110; thrown > 1; thrown--) {
        const s = 2.5 + 3 * Math.random()
        kit.shard(lip((Math.random() * 2 - 1) * high * 1.1), v.set(way.x * s + Math.random() - 0.5, 0.8 + 1.8 * Math.random(), way.z * s + Math.random() - 0.5), { g: 9.8, life: 0.45 + 0.3 * Math.random(), size: high * (0.016 + 0.03 * Math.random()), color: Math.random() < 0.5 ? 0xf0fbff : 0x7cc9f2 })
      }
      if (over > 0 && !broke) {
        broke = true
        c.copy(wide ? lip(0) : target.heart)
        for (let i = 0; i < 150; i++) {
          const a = Math.random() * 6.283, out = 0.8 + 2.4 * Math.random(), up = 2 + 4.2 * Math.random() * Math.sqrt(high), r = 0.15 + 0.4 * high * Math.random()
          kit.shard(p.set(c.x + Math.cos(a) * r, c.y - 0.1, c.z + Math.sin(a) * r), v.set(Math.cos(a) * out + way.x * 1.6, up, Math.sin(a) * out + way.z * 1.6), { g: 9.8, life: 0.5 + 0.6 * Math.random(), size: high * (0.02 + 0.055 * Math.random() ** 2), color: Math.random() < 0.55 ? 0xf0fbff : 0x5fb6ea })
        }
      }
      return over < 1.7
    },
  }
}

// What a wave, a pool, a drop and a fountain are all coloured by. `up` is how near the top it is, 0 to 1; `fine` is noise.
const SEA = /* glsl */ `
  const vec3 FOAM = vec3(0.94, 0.985, 1.0);
  vec3 sea(vec3 n, vec3 v, float up, float fine) {
    vec3 c = mix(vec3(0.05, 0.25, 0.55), vec3(0.16, 0.62, 0.82), up) * (0.55 + 0.45 * max(0.0, dot(n, uSun))) * 1.15;
    c = mix(c, vec3(0.72, 0.88, 0.98), 0.55 * pow(1.0 - max(0.0, dot(n, v)), 3.0));
    return c + vec3(1.0) * smoothstep(0.93, 0.97, dot(reflect(-v, n), uSun) + 0.06 * fine);
  }`

// --- hinder: a whirlpool opens under the target, and water, ink or bubbles rise out of it -------------------------------
const MOOD = { root: 0, blind: 1, mark: 2, fear: 3, sleep: 4 }
const DROPS = 16

/** A flat disc of rings: position is (angle, share of the radius, 0). */
function discGeometry(R = 18, A = 48) {
  const pos = [], index = []
  for (let i = 0; i <= R; i++) for (let j = 0; j <= A; j++) pos.push((j / A) * Math.PI * 2, (i / R) ** 0.8, 0)
  for (let i = 0; i < R; i++) for (let j = 0; j < A; j++) { const a = i * (A + 1) + j, b = a + A + 1; index.push(a, a + 1, b, b, a + 1, b + 1) }
  return shape({ position: [3, pos] }, index)
}
const POOL_VERT = /* glsl */ `
  uniform float uR, uLip, uTime, uMood; varying vec3 vP, vN; varying vec3 vD; // vD: x, z (m from the middle), share of the radius
  ${LIE}
  float high(vec2 d) {
    float r = length(d) / uR, a = atan(d.y, d.x);
    if (uMood == 2.0) return uLip * 0.5 * (0.5 + 0.5 * sin((r * 3.5 + uTime * 0.9) * 6.283)) * smoothstep(1.0, 0.8, r);
    return uLip * smoothstep(1.02, 0.7, r) * mix(0.1, 1.0, smoothstep(0.1, 0.7, r)) * (0.78 + 0.22 * sin(3.0 * a + 7.0 * log(r + 0.12) + uTime * 5.0));
  }
  void main() {
    vec2 d = vec2(cos(position.x), sin(position.x)) * position.y * uR; float e = 0.05 * uR, h = high(d);
    vN = normalize(vec3(h - high(d + vec2(e, 0.0)), e, h - high(d + vec2(0.0, e))));
    vP = onLie(d) + vec3(0.0, h + 0.04, 0.0); vD = vec3(d, position.y);
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }`
const POOL_FRAG = /* glsl */ `
  uniform float uR, uTime, uGone, uMood; uniform vec3 uSun; varying vec3 vP, vN; varying vec3 vD;
  ${NOISE}
  ${SEA}
  void main() {
    float r = vD.z, turn = 2.6 * log(r + 0.08) + uTime * (uMood == 4.0 ? 1.1 : 3.4); // the nearer the middle, the further round
    vec2 q = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * vD.xy / uR;
    float flow = vn(q * 5.0 + 20.0), fine = vn(q * 12.0 + 7.0), ragged = 0.65 * flow + 0.35 * fine, edge = smoothstep(0.72, 1.0, r), away = max(uGone * 1.05, edge * 0.8);
    vec3 n = normalize(vN), v = normalize(cameraPosition - vP), c;
    if (uMood == 2.0) {
      float ring = fract(r * 3.5 + uTime * 0.9);
      if (ring > 0.56 + 0.2 * flow || ragged < uGone * 1.05 || r > 0.97) discard;
      c = mix(sea(n, v, ring * 1.6, fine), FOAM, step(ring, 0.1) + step(0.46 + 0.2 * flow, ring));
    } else {
      if (ragged < away) discard;
      c = sea(n, v, smoothstep(0.1, 0.8, r), fine);
      float arms = smoothstep(0.52, 0.56, flow * 0.6 + 0.4 * (0.5 + 0.5 * sin(3.0 * atan(vD.y, vD.x) + 7.0 * log(r + 0.12) + uTime * 5.0)));
      if (uMood == 1.0) c = mix(vec3(0.03, 0.03, 0.12), vec3(0.2, 0.24, 0.5), arms * 0.6 + 0.4 * smoothstep(0.6, 1.0, r));
      else c = mix(c * mix(0.45, 1.0, smoothstep(0.05, 0.5, r)), FOAM, arms * smoothstep(0.12, 0.4, r) * 0.92);
      c = mix(c, uMood == 1.0 ? vec3(0.45, 0.5, 0.85) : FOAM, smoothstep(0.09, 0.03, ragged - away) * step(0.02, uGone + edge));
    }
    gl_FragColor = vec4(c, 1.0);
  }`

function dropsGeometry() {
  const g = new THREE.InstancedBufferGeometry(), ball = new THREE.SphereGeometry(1, 10, 10), seed = []
  for (const n of ['position', 'normal']) g.setAttribute(n, ball.attributes[n])
  g.setIndex(ball.index)
  for (let i = 0; i < DROPS; i++) seed.push(i, (i * 0.618) % 1, (i * 0.755) % 1, (i * 0.57) % 1)
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 4))
  g.instanceCount = DROPS
  return g
}
const DROPS_VERT = /* glsl */ `
  attribute vec4 seed; uniform float uTime, uT, uMood, uWide, uTall, uGone, uSize; varying vec3 vP, vN; varying vec2 vS; // vS: seed, height share
  ${LIE}
  void main() {
    float a = seed.y * 6.283, k = position.y * 0.5 + 0.5, in01 = smoothstep(0.0, 1.0, (uT - 0.12 * seed.z) / 0.55);
    vec3 at, off = position, n = normal; vS = vec2(seed.y, k);
    if (uMood == 1.0) { // ink: fat lobes boiling out about its head
      float b = seed.x * 2.4, up = (seed.x + 0.5) / 8.0 - 1.0; vec3 dir = vec3(cos(b) * sqrt(1.0 - up * up), up, sin(b) * sqrt(1.0 - up * up));
      float s = uSize * (0.34 + 0.2 * seed.w) * in01 * (1.0 + 0.12 * sin(uTime * 3.0 + a * 3.0));
      at = onLie(vec2(0.0)) + vec3(0.0, uTall, 0.0) + dir * uSize * (0.2 + 0.42 * in01 + 0.1 * uT) * vec3(1.0, 0.85, 1.0);
      off *= s;
    } else if (uMood == 2.0) { // one great drop hanging over it, and small ones round it
      float big = step(seed.x, 0.5), s = uSize * mix(0.09, 0.42, big) * in01, point = pow(max(0.0, position.y), 1.2);
      off.xz *= mix(1.0, 0.12, point); off.y = off.y * mix(1.0, 1.9, step(0.0, position.y)); off *= s * 0.8;
      a += uTime * 2.2;
      at = onLie(vec2(0.0)) + vec3(0.0, uTall * 1.25 + uSize * (0.75 + 0.1 * sin(uTime * 4.0)), 0.0) + (1.0 - big) * vec3(cos(a), 0.3 * sin(a * 2.0), sin(a)) * uSize * 0.75;
      if (seed.x > 8.5) off *= 0.0;
    } else if (uMood == 4.0) { // bubbles wandering down round it
      float s = uSize * (0.1 + 0.2 * seed.w) * in01 * step(uGone, 0.25 + 0.7 * seed.z);
      a += uTime * 0.7 + sin(uTime + seed.w * 6.0) * 0.3;
      at = onLie(vec2(0.0)) + vec3(cos(a) * uWide * (0.55 + 0.4 * seed.z), uTall * (1.75 - 1.1 * fract(seed.w * 1.7) - 0.28 * uT), sin(a) * uWide * (0.55 + 0.4 * seed.z));
      off *= s * vec3(1.0 + 0.07 * sin(uTime * 5.0 + a), 1.0 - 0.07 * sin(uTime * 5.0 + a), 1.0);
    } else { // arms of water: low ones take its feet, tall ones stand over it
      float fear = step(2.5, uMood), n01 = fear > 0.5 ? 9.0 : 7.0, up = in01 * (1.0 - uGone * 0.7), b = seed.x / n01 * 6.283 + 0.4 * sin(seed.x * 9.0);
      float h = uTall * mix(0.62, 2.3, fear) * (0.75 + 0.5 * seed.w) * up, lean = mix(0.9, 0.85, fear) * pow(k, 2.4) * up;
      float sway = 0.1 * sin(uTime * mix(5.0, 9.0, fear) + k * 5.0 + b * 3.0) * k, coil = b + mix(1.5, 0.35, fear) * k * k + sway;
      float w = uWide * mix(0.17, 0.2, fear) * pow(1.0 - k, 0.55) * (1.0 + 0.18 * sin(k * 14.0 - uTime * 12.0)) * smoothstep(0.0, 0.2, up);
      vec2 out2 = vec2(cos(coil), sin(coil)), side = vec2(-out2.y, out2.x), round = normalize(position.xz + 0.0001);
      at = onLie(out2 * uWide * (0.92 - lean)) + vec3(0.0, h * mix(k, 1.5 * k - 0.6 * k * k * k, fear) - 0.06 * h, 0.0);
      off = vec3(out2.x * round.x + side.x * round.y, 0.0, out2.y * round.x + side.y * round.y) * w;
      n = normalize(off + vec3(0.0, 0.35 * w, 0.0) + 0.0001);
      if (seed.x > n01 - 0.5) off = at = vec3(0.0, -99.0, 0.0);
    }
    vP = at + off; vN = n;
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }`
const DROPS_FRAG = /* glsl */ `
  uniform float uTime, uGone, uMood; uniform vec3 uSun; varying vec3 vP, vN; varying vec2 vS;
  ${NOISE}
  ${SEA}
  void main() {
    vec3 n = normalize(vN), v = normalize(cameraPosition - vP), c; if (dot(n, v) < 0.0) n = -n;
    float face = dot(n, v), fine = vn(vec2(vP.x + vP.z, vP.y - uTime * (uMood == 1.0 ? -0.3 : 1.6)) * 5.0 + vS.x * 40.0);
    if (uMood == 4.0) {
      float glint = smoothstep(0.972, 0.982, dot(n, normalize(uSun + v)));
      if (face > 0.52 + 0.06 * sin(uTime * 3.0 + vS.x * 30.0) && glint < 0.5) discard;
      c = mix(mix(vec3(0.16, 0.55, 0.85), vec3(0.66, 0.62, 0.95), 0.5 + 0.5 * n.y), FOAM, max(glint, smoothstep(0.2, 0.05, face)));
    } else if (uMood == 1.0) {
      if (fine < uGone * 1.05) discard;
      float curl = vn(vec2(dot(vP.xz, vec2(3.1, 2.3)) + 0.9 * sin(vP.y * 9.0 + uTime * 2.0), vP.y * 7.0 - uTime * 0.8) * 1.4), lit = 0.6 * dot(n, uSun) + 0.4 * n.y + 0.9 * (curl - 0.5);
      c = mix(vec3(0.02, 0.02, 0.08), vec3(0.06, 0.07, 0.22), smoothstep(0.08, 0.14, lit));
      c = mix(c, vec3(0.13, 0.17, 0.42), smoothstep(0.62, 0.68, lit)); c = mix(c, vec3(0.3, 0.42, 0.8), smoothstep(0.2, 0.12, face) * smoothstep(0.2, 0.3, lit));
      c = mix(c, vec3(0.45, 0.5, 0.85), smoothstep(0.1, 0.03, fine - uGone * 1.05) * step(0.02, uGone));
    } else {
      if (fine < uGone * 1.05) discard;
      c = sea(n, v, uMood == 2.0 ? vS.y : 0.2 + 0.8 * vS.y, fine);
      if (uMood != 2.0) c = mix(c, FOAM, max(step(0.68, fine), smoothstep(0.8, 0.95, vS.y + 0.12 * fine)));
      else c = mix(c, FOAM, smoothstep(0.3, 0.18, face));
    }
    gl_FragColor = vec4(c, 1.0);
  }`

const easeOut = (k) => { const x = Math.min(1, Math.max(0, k)); return 1 - (1 - x) ** 3 }

function whirlpool(kit) {
  const lie = new Lie(kit.ground), mood = { value: 0 }, gone = { value: 0 }, u = { ...lie.uniforms, uR: { value: 1 }, uLip: { value: 0 }, uMood: mood, uGone: gone }
  const d = { ...lie.uniforms, uMood: mood, uGone: gone, uT: { value: 0 }, uWide: { value: 1 }, uTall: { value: 1 }, uSize: { value: 1 } }
  const p = new THREE.Vector3(), v = new THREE.Vector3(), spot = lie.uniforms.uSpot.value
  let wide, tall, thrown, popped
  return {
    meshes: [fxMesh(kit, 'pool', discGeometry(), { uniforms: u, vertexShader: POOL_VERT, fragmentShader: POOL_FRAG }), fxMesh(kit, 'drops', dropsGeometry(), { uniforms: d, vertexShader: DROPS_VERT, fragmentShader: DROPS_FRAG })],
    sounds: ['waterswirl', null],
    play({ move, to, from, miss }) {
      const a = Math.atan2(to.z - from.z, to.x - from.x) + Math.PI / 2, out = miss ? 1 + to.size : 0
      mood.value = MOOD[move.effect]
      wide = 0.45 + to.size * 0.62
      tall = Math.max(0.45, to.tall) + to.aloft
      lie.lay(to.x + Math.cos(a) * out, to.z + Math.sin(a) * out, wide)
      d.uWide.value = wide
      d.uTall.value = move.effect === 'blind' ? tall * 0.85 : tall
      d.uSize.value = move.effect === 'blind' ? 0.3 + 0.5 * to.tall : 0.5 + 0.4 * to.tall
      thrown = 0; popped = false
      return { hit: 0.75, done: 2.1 }
    },
    update(t, dt) {
      const low = mood.value === MOOD.fear || mood.value === MOOD.blind || mood.value === MOOD.sleep
      gone.value = Math.min(1, Math.max(0, (t - 1.45) / 0.65))
      u.uR.value = 0.01 + wide * (low ? 0.95 : 1.35) * easeOut(t / 0.55) * (1 - 0.25 * gone.value)
      u.uLip.value = wide * (mood.value === MOOD.root ? 0.42 : mood.value === MOOD.mark ? 0.14 : 0.2) * easeOut((t - 0.1) / 0.5) * (1 - gone.value)
      d.uT.value = t
      if (t < 1.4 && mood.value !== MOOD.sleep && mood.value !== MOOD.blind) for (thrown += dt * 46; thrown > 1; thrown--) {
        const a = Math.random() * 6.283, r = u.uR.value * 0.75
        kit.shard(p.set(spot.x + Math.cos(a) * r, spot.y + u.uLip.value, spot.z + Math.sin(a) * r), v.set(-Math.sin(a) * 1.6, 0.9 + 1.2 * Math.random(), Math.cos(a) * 1.6), { g: 7, life: 0.4 + 0.3 * Math.random(), size: 0.02 + wide * 0.035 * Math.random(), color: Math.random() < 0.6 ? 0xf0fbff : 0x5fb6ea })
      }
      if (t > 1.5 && !popped) {
        popped = true
        const ink = mood.value === MOOD.blind
        for (let i = 0; i < 40; i++) { const a = Math.random() * 6.283, r = wide * (0.3 + 0.6 * Math.random()); kit.shard(p.set(spot.x + Math.cos(a) * r, spot.y + tall * Math.random(), spot.z + Math.sin(a) * r), v.set(Math.cos(a), 0.6 + Math.random(), Math.sin(a)), { g: 6, life: 0.4 + 0.3 * Math.random(), size: 0.02 + 0.03 * wide * Math.random(), color: ink ? 0x2a2f66 : Math.random() < 0.5 ? 0xf0fbff : 0x7cc9f2 }) }
      }
      return t < 2.15
    },
  }
}

// --- ward: a ring of water leaps up round the caster and closes over it as a bubble; to heal, it stays an open fountain ---
const VEIL_VERT = /* glsl */ `
  uniform float uR, uHigh, uUp, uHeal, uTime; varying vec3 vP, vN; varying vec2 vW; // vW: angle, share of the way up
  ${LIE}
  vec2 side(float k) {
    vec2 dome = vec2(cos(k * 1.5708), sin(k * 1.5708)) * vec2(uR, uHigh);
    vec2 jet = vec2(uR * (0.62 + 0.75 * k * k), uHigh * 0.72 * 4.0 * k * (1.0 - k) * (0.6 + 0.4 * uUp));
    return mix(dome, jet, uHeal);
  }
  void main() {
    float a = position.x, k = position.y; vec2 at = side(k), t = normalize(side(min(1.0, k + 0.02)) - side(max(0.0, k - 0.02)) + 0.00001), dir = vec2(cos(a), sin(a));
    float push = 1.0 + 0.045 * sin(a * 5.0 + uTime * 4.0 + k * 6.0) + uHeal * 0.06 * cos(a * 9.0);
    vP = onLie(dir * at.x * push) + vec3(0.0, at.y * push + 0.02, 0.0);
    vN = normalize(vec3(dir.x * t.y, -t.x, dir.y * t.y)); vW = vec2(a, k);
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }`
const VEIL_FRAG = /* glsl */ `
  uniform float uUp, uGone, uHeal, uTime; uniform vec3 uSun; varying vec3 vP, vN; varying vec2 vW;
  ${NOISE}
  ${SEA}
  void main() {
    vec2 round = vec2(cos(vW.x), sin(vW.x)); float k = vW.y;
    float spin = uTime * 1.6 + k * 2.2, out1 = cos(k * 1.5708) * (1.0 - uHeal) + uHeal * (1.0 + k); vec2 q = mat2(cos(spin), -sin(spin), sin(spin), cos(spin)) * round * out1;
    if (uHeal > 0.5) q = round * 1.6 + vec2(0.0, k * 1.6 - uTime * 1.4);
    float flow = vn(q * 2.6 + 9.0), fine = vn(q * 6.5 + 30.0), ragged = 0.6 * flow + 0.4 * fine;
    float jets = 0.5 + 0.5 * cos(vW.x * 9.0), head = k - uUp + 0.16 * (ragged - 0.5);
    float gap = mix(0.36, 0.62 - 0.45 * jets + 0.3 * k, uHeal), away = max(gap, uGone * 1.1);
    if (head > 0.0 || ragged < away) discard;
    vec3 n = normalize(vN), v = normalize(cameraPosition - vP); if (dot(n, v) < 0.0) n = -n;
    vec3 c = sea(n, v, 0.25 + 0.75 * k, fine);
    if (uHeal > 0.5) c = mix(c, vec3(0.35, 0.9, 0.8), 0.4);
    float white = max(smoothstep(0.075, 0.035, ragged - away), smoothstep(-0.12, -0.05, head) * step(uUp, 0.99));
    c = mix(c, FOAM, max(white, step(0.72, fine) * 0.7));
    gl_FragColor = vec4(c, 1.0);
  }`

function veil(kit) {
  const lie = new Lie(kit.ground), u = { ...lie.uniforms, uR: { value: 1 }, uHigh: { value: 1 }, uUp: { value: 0 }, uGone: { value: 0 }, uHeal: { value: 0 } }
  const p = new THREE.Vector3(), v = new THREE.Vector3(), spot = lie.uniforms.uSpot.value
  let on, thrown, burst
  return {
    meshes: [fxMesh(kit, 'veil', discGeometry(26, 72), { uniforms: u, vertexShader: VEIL_VERT, fragmentShader: VEIL_FRAG })],
    sounds: ['waterveil', null],
    play({ move, to }) {
      on = to
      u.uHeal.value = move.effect === 'heal' ? 1 : 0
      u.uR.value = 0.3 + to.size * 0.68
      u.uHigh.value = 0.25 + (to.tall + to.aloft) * 1.3
      lie.lay(to.x, to.z, u.uR.value)
      thrown = 0; burst = false
      return { hit: 0.7, done: 2 }
    },
    update(t, dt) {
      const heal = u.uHeal.value === 1, r = u.uR.value, high = u.uHigh.value
      u.uUp.value = easeOut(t / 0.75) * 1.12
      u.uGone.value = Math.min(1, Math.max(0, (t - 1.45) / 0.5))
      if (t < 1.4) for (thrown += dt * (heal ? 60 : 40); thrown > 1; thrown--) {
        const a = Math.random() * 6.283
        if (heal) kit.shard(p.set(spot.x + Math.cos(a) * r * 0.5 * Math.random(), spot.y + 0.1, spot.z + Math.sin(a) * r * 0.5 * Math.random()), v.set(0, 0.7 + on.tall * 1.1, 0), { life: 0.9, size: 0.025 + 0.025 * r * Math.random(), spin: 2, r: r * 0.5, color: Math.random() < 0.5 ? 0xb8ffe6 : 0xfff3b0 })
        else kit.shard(p.set(spot.x + Math.cos(a) * r, spot.y + 0.05, spot.z + Math.sin(a) * r), v.set(Math.cos(a) * 0.8, 1 + 1.4 * Math.random(), Math.sin(a) * 0.8), { g: 7, life: 0.45, size: 0.02 + 0.03 * r * Math.random(), color: 0xf0fbff })
      }
      if (t > 1.5 && !burst) {
        burst = true
        if (!heal) for (let i = 0; i < 70; i++) { const a = Math.random() * 6.283, k = Math.random() * 1.4; kit.shard(p.set(spot.x + Math.cos(a) * r * Math.cos(k), spot.y + high * Math.sin(k), spot.z + Math.sin(a) * r * Math.cos(k)), v.set(Math.cos(a) * 1.4, 0.8 * Math.sin(k), Math.sin(a) * 1.4), { g: 7, life: 0.45 + 0.3 * Math.random(), size: 0.02 + 0.045 * r * Math.random(), color: Math.random() < 0.6 ? 0xf0fbff : 0x5fb6ea }) }
      }
      return t < 2.05
    },
  }
}

const blip = (t, at, hz, a) => { const k = t - at; return k < 0 || k > 0.09 ? 0 : a(hz * (1 + 9 * k)) * Math.sin((k / 0.09) * Math.PI) }

export const sounds = {
  surge: [2.2, () => { const n = hiss(), low = hiss(), top = hiss(); return (t) => { const e = Math.min(1, t / 0.75) ** 1.6 * Math.min(1, (2.2 - t) / 1.1); return e * (0.75 * n(250 + 1700 * Math.min(1, t)) * (0.8 + 0.2 * Math.sin(t * 23)) + 0.9 * low(140) + 0.25 * top(6000) * Math.min(1, t)) } }],
  crash: [1.8, () => { const n = hiss(), low = hiss(), drops = hiss(); let drip = 0; return (t) => { if (Math.random() < 22 / RATE) drip = 1; drip *= 0.9985; return Math.min(1, t * 60) * (0.95 * n(5500 * Math.exp(-t * 2.4) + 350) * Math.exp(-t * 2.6) + 1.1 * low(120) * Math.exp(-t * 6) + 0.25 * drip * drops(4500) * Math.min(1, t * 2) * (1 - t / 1.8)) } }],
  waterswirl: [2.1, () => { const n = hiss(), low = hiss(), a = tone(); return (t) => { const round = 0.5 + 0.5 * Math.sin(t * t * 9 + t * 8); let s = 0; for (let i = 0; i < 9; i++) s += blip(t, 0.12 + i * 0.17 + 0.05 * Math.sin(i * 7), 210 + 90 * ((i * 5) % 4), a); return Math.min(1, t * 5) * Math.min(1, (2.1 - t) * 2) * (0.6 * n(260 + 900 * round) * (0.45 + 0.55 * round) + 0.6 * low(130) + 0.28 * s) } }],
  waterveil: [2, () => { const n = hiss(), top = hiss(), v = [523, 784, 1047].map((f) => [f, tone()]); return (t) => Math.min(1, t * 8) * Math.min(1, (2 - t) * 1.6) * (0.55 * n(350 + 2600 * Math.min(1, t / 0.7)) * Math.exp(-t * 0.9) + 0.18 * top(6500) * bell(t, 0.75, 0.35) + v.reduce((s, [f, a], i) => { const k = t - 0.3 - i * 0.13; return s + a(f) * (k > 0 ? Math.min(1, k * 40) * Math.exp(-k * 3) * 0.13 : 0) }, 0)) }],
}

export default (kit) => {
  const blow = wave(kit)
  return { strike: blow, afflict: blow, hinder: whirlpool(kit), ward: veil(kit) }
}
