// Gloom. Darkness drawn for daylight: near-black indigo bodies with torn edges, a crisp violet rim and a few cold bright accents. A blow is a hand of shadow claws that rises out of the target's own shadow and rakes through it.
import THREE from '../../three-instance.js'
import { bell, hiss, tone } from '../synth.js'
import { LIE, Lie, NOISE, TRACK, Track, fxMesh, shape } from './kit.js'

const INK = 'vec3(0.035, 0.022, 0.09)', DEEP = 'vec3(0.14, 0.08, 0.3)', RIM = 'vec3(0.6, 0.4, 1.0)', PALE = 'vec3(0.88, 0.82, 1.0)', FOLD = 'vec3(0.34, 0.2, 0.66)'
const ease = (x) => x * x * (3 - 2 * x), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const SHARD = () => (Math.random() < 0.6 ? 0x2a1a55 : Math.random() < 0.7 ? 0xb69cff : 0xffffff)

// --- strike: four claws and the swept marks they leave, over a pool of the target's shadow -------------------------------
const CLAWS = 4, ALONG = 22, AROUND = 6, SWEEP = 16

function clawGeometry() {
  const pos = [], kind = [], index = []
  // position: (claw, along 0..1, around the claw or back along the sweep); kind 0 claw, 1 sweep mark (claw, across, along), 2 pool (radius share, angle)
  const grid = (n, m, k, at) => { const base = pos.length / 3; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { pos.push(...at(i / n, j / m)); kind.push(k) } for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = base + i * (m + 1) + j, b = a + m + 1; index.push(a, b, a + 1, a + 1, b, b + 1) } }
  for (let c = 0; c < CLAWS; c++) grid(ALONG, AROUND, 0, (k, a) => [c, k, a * Math.PI * 2])
  for (let c = 0; c < CLAWS; c++) grid(SWEEP, 4, 1, (q, y) => [c, y, q])
  grid(8, 48, 2, (r, a) => [r, a * Math.PI * 2, 0])
  return shape({ position: [3, pos], kind: [1, kind] }, index)
}

const CLAW_VERT = /* glsl */ `
  attribute float kind; uniform float uLen, uSwing, uStart, uCurl, uGrow, uSpread, uSpan, uPivot, uPool, uRad, uPoolOpen, uTrailGone, uRing, uTime; uniform vec2 uWay; // uRing 1: the claws stand round the target and close on it
  varying vec3 vP, vN, vA; varying float vK, vB; // vA: along, around or sweep share, claw index
  ${LIE}
  vec2 rot(vec2 v, float a) { return vec2(v.x * cos(a) + v.y * sin(a), -v.x * sin(a) + v.y * cos(a)); }
  // the claw's centre line in (toward the attacker, up) and its hooked-side normal
  void line(float c, float k, float a, out vec2 p, out vec2 nr) {
    float cu = uCurl * (0.9 + 0.07 * c), th = cu * k * uGrow, lf = 0.7 + 0.3 * (1.0 - abs(c - 1.3) / 1.7);
    p = rot(uLen * lf * vec2(1.0 - cos(th), sin(th)) / cu, a); nr = rot(vec2(cos(th), -sin(th)), a);
  }
  void main() {
    vec2 way = kind < 1.5 ? rot(uWay, uRing * (position.x * 1.5708 + 0.785)) : uWay, side = vec2(-way.y, way.x), p, nr; float row = 1.0 - uRing; vec3 w, n = vec3(0, 1, 0); vK = kind; vA = position;
    if (kind < 0.5) {
      float c = position.x, k = position.y, ang = position.z, lat = row * (c - 1.5) * uSpread * (1.0 - 0.45 * k * uGrow), r = uRad * pow(1.0 - k, 0.8) * (0.55 + 0.45 * min(1.0, k * 7.0)) * min(1.0, uGrow * 3.0);
      line(c, k, uSwing, p, nr); vA = vec3(k, ang, c);
      vec2 d = way * uPivot - way * (p.x + nr.x * r * sin(ang)) + side * (lat + cos(ang) * r * 0.8);
      w = onLie(d) + vec3(0.0, p.y + nr.y * r * sin(ang) - 0.04 * uLen, 0.0);
      n = normalize(vec3(-way.x * nr.x * sin(ang) + side.x * cos(ang), nr.y * sin(ang), -way.y * nr.x * sin(ang) + side.y * cos(ang)));
    } else if (kind < 1.5) {
      // a thin crescent along the tip's path, pointed at both ends
      float c = position.x, y = position.y, q = position.z, wd = pow(sin(3.14159 * q), 0.7) * (1.0 - uTrailGone) * min(1.0, uSpan * 10.0), k = 1.0 - 0.1 * wd * (1.0 - y), a = uSwing - q * uSpan * 0.8;
      line(c, k, max(a, uStart), p, nr);
      w = onLie(way * uPivot - way * p.x + side * (row * (c - 1.5) * uSpread * (1.0 - 0.45 * k * uGrow) + (y - 0.5) * uRad * 0.9 * wd)) + vec3(0.0, p.y - 0.04 * uLen, 0.0);
      vA = vec3(y, q, c);
    } else {
      float rf = position.x, ang = position.y, rr = uPool * rf * 1.25 * uPoolOpen;
      vec2 d = vec2(cos(ang), sin(ang)) * rr; w = onLie(d) + vec3(0.0, 0.03, 0.0); vA = vec3(rf, d); vB = ang;
    }
    vP = w; vN = n;
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }`
const CLAW_FRAG = /* glsl */ `
  uniform float uTime, uGone, uPoolGone, uSpan; uniform vec3 uSun; varying vec3 vP, vN, vA; varying float vK, vB;
  ${NOISE}
  void main() {
    vec3 c;
    if (vK < 0.5) {
      float k = vA.x, rag = vn(vec2(k * 6.0 - uTime * 1.2, vA.y * 0.9 + vA.z * 3.1)), thr = max((0.3 - k) * 3.0, uGone * 1.25);
      if (rag < thr) discard;
      vec3 n = normalize(vN), v = normalize(cameraPosition - vP); float rim = 1.0 - abs(dot(n, v)), light = max(0.0, dot(n, uSun));
      c = mix(${INK}, ${DEEP}, 0.5 * light + 0.55 * k + 0.1);
      c = mix(c, ${RIM}, smoothstep(0.58, 0.68, rim));
      c = mix(c, ${PALE}, smoothstep(0.93, 0.99, k) * 0.8);
      c = mix(c, ${RIM}, smoothstep(0.1, 0.0, rag - thr));
    } else if (vK < 1.5) {
      if (uSpan < 0.02) discard;
      c = mix(${PALE}, ${RIM}, smoothstep(0.5, 0.95, abs(vA.x - 0.5) * 2.0));
    } else {
      float rf = vA.x, rag = 0.6 * vn(vA.yz * 1.5 + 4.0) + 0.4 * vn(vA.yz * 4.0 - uTime * 0.4), spike = 0.5 * sin(vB * 5.0 + 1.0) + 0.3 * sin(vB * 11.0 + 2.0) + 0.2 * sin(vB * 19.0 + rf * 4.0), edge = rf * 1.25 + (rag - 0.5) * 0.45 - 0.14 * max(0.0, spike) * (1.0 + rf) + uPoolGone * 1.4;
      if (edge > 0.95) discard;
      c = mix(${INK}, ${DEEP}, 0.3 * rag);
      float vein = smoothstep(0.93, 0.985, sin(vB * 3.0 + rf * 9.0 - uTime * 0.9 + 0.9 * rag)) * (1.0 - smoothstep(0.5, 0.9, rf));
      c = mix(c, ${FOLD}, vein * 0.9);
      c = mix(c, ${RIM}, smoothstep(0.84, 0.94, edge));
      vec2 g = vA.yz * 4.0, f = fract(g) - 0.5; float star = step(0.9, h2(floor(g))) * smoothstep(0.1, 0.04, length(f + 0.2 * (h2(floor(g) + 3.0) - 0.5))); c = mix(c, ${PALE}, star * step(rf, 0.8));
    }
    gl_FragColor = vec4(c, 1.0);
  }`

function claws(kit) {
  const lie = new Lie(kit.ground), way = new THREE.Vector2(), u = {
    ...lie.uniforms, uWay: { value: way }, uLen: { value: 2 }, uSwing: { value: 0 }, uStart: { value: 0 }, uCurl: { value: 1.6 }, uGrow: { value: 0 }, uSpread: { value: 0.5 }, uSpan: { value: 0 },
    uPivot: { value: 1 }, uPool: { value: 1 }, uPoolOpen: { value: 0 }, uRad: { value: 0.1 }, uGone: { value: 0 }, uTrailGone: { value: 0 }, uPoolGone: { value: 0 }, uRing: { value: 0 },
  }
  const p = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Vector3(), e = new THREE.Vector3()
  let len, hit, rake, struck, target, source, wide, drain, far
  return {
    meshes: [fxMesh(kit, 'claws', clawGeometry(), { uniforms: u, vertexShader: CLAW_VERT, fragmentShader: CLAW_FRAG })],
    sounds: ['gloomRise', 'gloomRake'],
    play({ move, from, to, miss }) {
      const P = move.power, ring = P >= 110, H = Math.max(to.tall, 0.5 * to.size, 0.5)
      len = ring ? clamp(1.6 + 2.2 * H, 2.4, 6.5) : clamp((1.5 + 2.2 * H) * (0.7 + P / 140), 2, 10)
      far = ring ? 0.3 : 0.85
      hit = move.prio ? 0.6 : ring ? 1.2 : 0.85
      const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz)
      way.set(dx / d, dz / d)
      const off = miss ? to.size * 0.5 + 0.4 * len : 0
      const hc = to.heart
      lie.lay(hc.x - way.y * off, hc.z + way.x * off, 1.5)
      u.uLen.value = len; u.uSpread.value = Math.max(len * 0.2, to.size * 0.35); u.uRad.value = len * (ring ? 0.075 : 0.1); u.uRing.value = ring ? 1 : 0; u.uPivot.value = (ring ? 0.5 : 0.3) * len + (ring ? 0.15 : 0.3) * to.long; u.uPool.value = Math.min(len * 0.5 + 0.4 * to.size, Math.max(0.5, d - 0.6 * from.size - 0.3) / 1.25)
      rake = hit - 0.42; struck = false; target = to; source = from; wide = miss; drain = !!move.drain
      return { hit, done: hit + (drain ? 1.55 : 1.25) }
    },
    update(t) {
      const over = t - hit, s = clamp((t - rake) / 0.5), rear = -0.4, poolGone = clamp((over - 0.5) / 0.7)
      u.uGrow.value = 1 - (1 - clamp(t / (hit * 0.55))) ** 3
      u.uStart.value = rear
      u.uSwing.value = t < rake ? rear - 0.12 * ease(clamp((t - hit * 0.5) / (rake - hit * 0.5))) + 0.015 * Math.sin(t * 11) : rear - 0.12 + (far - rear + 0.12) * s ** 1.8
      u.uSpan.value = t < rake ? 0 : Math.max(0.03, (u.uSwing.value - rear))
      u.uGone.value = clamp((over - 0.7) / 0.6)
      u.uTrailGone.value = clamp((over + 0.1) / 0.35)
      u.uPoolGone.value = poolGone
      u.uPoolOpen.value = ease(clamp(t / (0.6 * hit))) * (1 + 0.05 * Math.sin(t * 6)) * (1 - 0.4 * ease(poolGone))
      if (over >= 0 && !struck) {
        struck = true
        c.copy(wide ? target.heart.set(target.x + way.y * len * 0.4, target.y + 0.3, target.z - way.x * len * 0.4) : target.heart)
        for (let i = 0; i < (wide ? 20 : 70); i++) {
          const a = Math.random() * 6.283, out = 0.6 + 2.2 * Math.random()
          kit.shard(p.set(c.x + Math.cos(a) * 0.2, c.y + (Math.random() - 0.4) * 0.5, c.z + Math.sin(a) * 0.2), v.set(Math.cos(a) * out - way.x * 1.8, 1 + 3 * Math.random(), Math.sin(a) * out - way.y * 1.8), { g: 6, life: 0.5 + 0.6 * Math.random(), size: len * (0.012 + 0.03 * Math.random() ** 2), color: SHARD() })
        }
        if (drain && !wide) {
          e.copy(source.heart)
          kit.stream(c, e, 0xb69cff, 40, 1.1, 0.09)
          kit.stream(c, e, 0x2a1a55, 40, 1.1, 0.11)
          kit.stream(c, e, 0xffffff, 12, 1.1, 0.05)
        }
      }
      return over < (drain ? 1.55 : 1.25)
    },
  }
}

// --- sprites: upright cut-out shapes that turn to face her about the vertical: hands, eyes, moons, stars, smoke, a looming figure, a reticle, a spiral ---
const HAND = 0, EYE = 1, MOON = 2, STAR = 3, FIGURE = 4, PUFF = 5, RETICLE = 6, SPIRAL = 7, POOL = 8, EYES = 9

const SPRITE_VERT = /* glsl */ `
  attribute vec4 aA, aB, aC, aD, aE; uniform float uTime; varying vec2 vUv; varying vec4 vS; // aA: centre, kind; aB: half size, born, life; aC: orbit r0, r1, angle, spin; aD: rise, param, flip, phase; aE: lean (x, z)
  void main() {
    float k = (uTime - aB.z) / aB.w; vUv = vec2(position.x * aD.z, position.y); vS = vec4(aA.w, k, aD.y, aD.w);
    if (k < 0.0 || k > 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float e = 1.0 - (1.0 - k) * (1.0 - k), rr = mix(aC.x, aC.y, e), an = aC.z + aC.w * (uTime - aB.z);
    vec3 c = aA.xyz + vec3(cos(an) * rr, aD.x * e, sin(an) * rr) + vec3(aE.x, 0.0, aE.y) * (position.y + 1.0) * 0.5 * aB.y, to = cameraPosition - c, right = normalize(vec3(to.z, 0.0, -to.x));
    if (aA.w > 8.5) c += normalize(to) * aB.x * 1.6; // the pair of eyes looks out from the front of its cloud
    gl_Position = projectionMatrix * viewMatrix * vec4(c + right * position.x * aB.x + vec3(0.0, position.y * aB.y, 0.0), 1.0);
  }`
const SPRITE_FRAG = /* glsl */ `
  uniform float uTime; uniform vec3 uSun; varying vec2 vUv; varying vec4 vS;
  ${NOISE}
  float cone(vec2 p, vec2 a, vec2 b, float ra, float rb) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h) - mix(ra, rb, h); }
  // two tapering bones curling by curl (sg: which way)
  float finger(vec2 p, vec2 b, float a, float len, float curl, float sg, float r) {
    vec2 e1 = b + vec2(sin(a + curl * 0.55 * sg), cos(a + curl * 0.55 * sg)) * len * 0.55;
    return min(cone(p, b, e1, r, r * 0.78), cone(p, e1, e1 + vec2(sin(a + curl * 1.5 * sg), cos(a + curl * 1.5 * sg)) * len * 0.5, r * 0.78, r * 0.3));
  }
  float hand(vec2 p, float curl) {
    p *= 1.12;
    float d = min(cone(p, vec2(0.0, -1.4), vec2(0.0, -0.15), 0.17, 0.22), length((p - vec2(0.0, 0.12)) * vec2(1.0, 1.15)) - 0.34);
    d = min(d, finger(p, vec2(-0.22, 0.3), -0.3, 0.62, curl, 1.0, 0.125));
    d = min(d, finger(p, vec2(-0.07, 0.38), -0.1, 0.76, curl, 1.0, 0.125));
    d = min(d, finger(p, vec2(0.08, 0.38), 0.1, 0.72, curl, -1.0, 0.125));
    d = min(d, finger(p, vec2(0.22, 0.3), 0.3, 0.56, curl, -1.0, 0.115));
    return min(d, finger(p, vec2(0.28, 0.0), 1.0, 0.42, curl, -1.0, 0.15)) / 1.12;
  }
  // an almond eye of width 2 in its own space: pale, violet iris, black slit; 0 outside it
  float almond(vec2 e, float open) { return step(abs(e.x), 1.0) * step(abs(e.y), max(0.0, 1.0 - e.x * e.x) * 0.5 * open); }
  void main() {
    float kind = vS.x, k = vS.y, par = vS.z, env = smoothstep(0.0, 0.22, k) * (1.0 - smoothstep(0.72, 1.0, k));
    float rg = vn(vUv * 3.2 + vec2(vS.w * 7.0, uTime * 0.35));
    if ((1.0 - env) * 1.05 > rg) discard;
    vec2 p = vUv; float d = 1.0, rim = 0.07; vec3 c = ${INK}; float lit = 0.0, pale = 0.0;
    if (kind < 0.5) {
      d = hand(p, par * smoothstep(0.25, 0.6, k) + 0.06 * sin(uTime * 9.0 + vS.w)) + (rg - 0.5) * 0.05;
      if (p.y < -0.5 && rg < (-0.5 - p.y) * 1.3) discard;
      lit = 0.5 + 0.5 * p.y;
    } else if (kind < 1.5) {
      d = length(p * vec2(1.0, 1.12)) - 0.95 + (rg - 0.5) * 0.5; lit = 0.3;
      float blink = 1.0 - 0.9 * smoothstep(0.97, 1.0, sin(uTime * 1.3 + vS.w)), open = par * smoothstep(0.1, 0.45, k) * blink;
      vec2 e = p / 0.8; pale = almond(e, open);
      if (pale > 0.5) { float iris = length(vec2(e.x, e.y * 2.2)); c = iris < 0.5 ? ${RIM} : ${PALE}; if (abs(e.x) < 0.07 && abs(e.y) < 0.4) c = ${INK}; rim = 0.0; }
    } else if (kind < 2.5) {
      d = max(length(p) - 0.8, -(length(p - vec2(0.42, 0.14)) - 0.72)); c = ${PALE}; rim = 0.12; pale = 1.0;
    } else if (kind < 3.5) {
      vec2 sp = p / (0.85 + 0.15 * sin(uTime * 1.6 + vS.w)); d = min((sqrt(abs(sp.x)) + sqrt(abs(sp.y)) - 1.0) * 0.5, length(sp) - 0.18); c = ${PALE}; rim = 0.0; pale = 1.0;
    } else if (kind < 4.5) {
      // a cloaked figure whose hem tears away to smoke
      float w = mix(0.3, 0.85, smoothstep(0.45, -0.95, p.y));
      d = min(length((p - vec2(0.0, 0.52)) * vec2(1.0, 0.85)) - 0.3, max(max(abs(p.x) - w, p.y - 0.42), -1.0 - p.y)) + (rg - 0.5) * 0.08; lit = 0.5 + 0.5 * p.y;
      if (p.y < -0.15 && rg < (-0.15 - p.y) * 1.25) discard;
      float ex = (abs(p.x) - 0.17) / 0.12; pale = almond(vec2(ex, (p.y - 0.52) / 0.12), par * smoothstep(0.2, 0.5, k));
      if (pale > 0.5) { c = ${PALE}; if (abs(ex) < 0.18) c = ${INK}; rim = 0.0; }
    } else if (kind < 5.5) {
      // a wisp of smoke: soft shading toward the sun, a slow curl, a frayed edge with a thin rim
      d = length(p) - 0.8 + 0.07 * sin(atan(p.y, p.x) * 2.0 + vS.w * 5.0 + uTime * 0.5) + 0.04 * sin(atan(p.y, p.x) * 4.0 - vS.w * 3.0 - uTime * 0.7) + (rg - 0.5) * 0.3 + (vn(p * 7.0 + vS.w * 5.0 - uTime * 0.6) - 0.5) * 0.22;
      vec3 sv = normalize((viewMatrix * vec4(uSun, 0.0)).xyz), nm = vec3(p / 0.85, sqrt(max(0.0, 1.0 - dot(p, p) / 0.72)));
      float sa = uTime * 0.35 + vS.w, cr = vn(mat2(cos(sa), -sin(sa), sin(sa), cos(sa)) * p * 2.2 + vS.w * 4.0), sh = 0.32 + 0.4 * dot(normalize(nm), sv) + 0.35 * (cr - 0.5);
      c = mix(${INK}, ${DEEP}, smoothstep(0.2, 0.6, sh)); c = mix(c, ${FOLD}, 0.7 * smoothstep(0.55, 1.0, sh));
      c = mix(c, ${RIM}, smoothstep(-0.05, -0.015, d) * smoothstep(0.1, 0.6, sh));
      rim = 0.0; pale = 1.0;
    } else if (kind < 6.5) {
      p *= 1.0 + 0.9 * (1.0 - smoothstep(0.0, 1.0, min(1.0, k * 2.2)));
      float a = uTime * 0.7, r = length(p); vec2 q = abs(vec2(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a)));
      d = abs(r - 0.8) - 0.05; d = max(d, 0.16 - abs(q.x - q.y) * 0.7071);
      float tick = min(cone(q, vec2(0.34, 0.0), vec2(0.62, 0.0), 0.045, 0.045), cone(q, vec2(0.0, 0.34), vec2(0.0, 0.62), 0.045, 0.045));
      if (tick < d) { d = tick; c = ${PALE}; rim = 0.0; pale = 1.0; }
    } else if (kind > 8.5) {
      vec2 e = vec2((abs(p.x) - 0.52) / 0.42, (p.y + 0.12 * (abs(p.x) - 0.52)) / 0.42); d = 0.5 - almond(e, par * smoothstep(0.2, 0.35, k) * (1.0 - 0.95 * smoothstep(0.96, 1.0, sin(uTime * 4.0 + vS.w))));
      c = abs(e.x) < 0.14 ? ${INK} : ${PALE}; rim = 0.0; pale = 1.0;
    } else if (kind > 7.5) {
      // a small ground pool seen edge on
      d = length(p) - 0.85 + (rg - 0.5) * 0.3; c = mix(${INK}, ${FOLD}, 0.5 * smoothstep(-0.3, -0.05, d)); c = mix(c, ${RIM}, smoothstep(-0.12, -0.03, d)); rim = 0.0; pale = 1.0;
    } else {
      // a slow two-armed spiral on a dark disc
      float r = length(p), ph = atan(p.y, p.x) * 2.0 - r * 9.0 + uTime * 1.3;
      d = r - 0.95 + (rg - 0.5) * 0.12; lit = 0.3;
      if (sin(ph) > 0.3 && r > 0.1 && r < 0.86) { c = mix(${RIM}, ${PALE}, r); pale = 1.0; }
    }
    if (d > 0.0) discard;
    if (pale < 0.5) { c = mix(${INK}, ${DEEP}, 0.7 * lit); c = mix(c, ${RIM}, smoothstep(-rim, -rim * 0.15, d) * step(0.001, rim)); }
    gl_FragColor = vec4(c, 1.0);
  }`

function sprites(kit, max = 24) {
  const g = new THREE.InstancedBufferGeometry(), a = {}
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  for (const n of ['aA', 'aB', 'aC', 'aD', 'aE']) g.setAttribute(n, a[n] = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage))
  let n = 0
  return {
    mesh: fxMesh(kit, 'sprites', g, { vertexShader: SPRITE_VERT, fragmentShader: SPRITE_FRAG }),
    clear() { n = 0; g.instanceCount = 0 },
    /** One sprite: `size` is its half width and height (m); `orbit` circles (r0 to r1, start angle, spin) about `at`; it drifts `rise` m up; `param` is how open or curled it is; `lean` shifts its top (x, z, as a share of its height). */
    add({ kind, at, size, delay = 0, life, orbit = [0, 0, 0, 0], rise = 0, param = 1, flip = 1, lean = [0, 0], phase = Math.random() * 6.28 }) {
      if (n >= max) throw new Error('gloom sprites: too many')
      a.aA.setXYZW(n, at[0], at[1], at[2], kind); a.aB.setXYZW(n, size[0], size[1], kit.now + delay, life); a.aC.set(orbit, n * 4); a.aD.setXYZW(n, rise, param, flip, phase); a.aE.setXYZW(n, lean[0], lean[1], 0, 0)
      g.instanceCount = ++n
      for (const k in a) a[k].needsUpdate = true
    },
  }
}

// --- afflict: a tide of night, a wall of torn tongues running over the ground with eyes opening in it, and a dark carpet left behind -------------
const TIDE_VERT = /* glsl */ `
  uniform float uFront, uHigh, uWide, uRise, uRun, uTime; varying vec3 vP; varying vec4 vW; // across, along (m), height share, carpet
  ${TRACK}
  void main() {
    float u = position.x, v = position.y, carpet = position.z, s, y, wide = uWide;
    if (carpet > 0.5) { s = v * uRun; y = 0.05; wide *= 1.0 + 0.12 * sin(s * 1.7); }
    else { s = uFront - 0.5 * u * u * uHigh + 0.55 * v * v * uHigh * uRise; y = v * uHigh * uRise * (0.93 + 0.07 * sin(u * 7.0 + uTime * 2.0)); wide *= 0.6 + 0.4 * min(1.0, uRise + 0.3); }
    vP = onTrack(s, u * wide) + vec3(0.0, y, 0.0); vW = vec4(u, s, v, carpet);
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }`
const TIDE_FRAG = /* glsl */ `
  uniform float uTime, uFront, uGone, uDry, uWide, uHigh, uEye, uRun; varying vec3 vP; varying vec4 vW;
  ${NOISE}
  vec3 eyes(vec3 c, vec2 p) {
    vec2 g = p / uEye, id = floor(g), f = fract(g) - 0.5; float hh = h2(id + 7.0);
    if (hh > 0.42) return c;
    f += (vec2(h2(id + 1.0), h2(id + 2.0)) - 0.5) * 0.3;
    float open = smoothstep(0.0, 0.5, sin(uTime * 1.1 + hh * 40.0)) * (1.0 - uGone), x = f.x / 0.36;
    if (abs(x) < 1.0 && abs(f.y) < max(0.0, 1.0 - x * x) * 0.11 * open) { c = ${PALE}; if (abs(f.x) < 0.02) c = ${INK}; }
    return c;
  }
  void main() {
    vec2 pos = vec2(vW.x * uWide, vW.y); vec3 c;
    if (vW.w > 0.5) {
      float wet = 0.6 * vn(pos * 1.8) + 0.4 * vn(pos * 4.5 + 9.0), age = clamp((uFront - vW.y) * 0.07, 0.0, 0.35) + uDry + 0.9 * smoothstep(0.55, 1.0, abs(vW.x)) + 0.6 * (1.0 - smoothstep(0.1, 1.8, vW.y)) + 0.9 * smoothstep(1.6, 0.0, min(uFront, uRun) - vW.y) * step(1.0, uFront);
      if (vW.y > uFront || vW.y < 0.1 || wet < age + 0.1) discard;
      c = mix(${INK}, ${DEEP}, 0.45 * wet); c = mix(c, ${FOLD}, smoothstep(0.03, 0.0, abs(wet - 0.55)) * 0.9);
      c = mix(c, ${RIM}, smoothstep(0.07, 0.0, wet - age - 0.1)); if (wet > age + 0.25) c = eyes(c, pos);
    } else {
      float v = vW.z, tong = 0.55 * vn(vec2(pos.x * 1.6, uTime * 0.5)) + 0.45 * vn(vec2(pos.x * 4.3 + 5.0, v * 1.5 - uTime * 1.5)), cut = 0.12 + tong - uGone * 1.3 - 1.2 * smoothstep(0.45, 1.0, abs(vW.x) + 0.35 * (tong - 0.5));
      if (v > cut) discard;
      float bn = vn(vec2(pos.x * 1.3 + v * 1.4, v * 2.2 - uTime * 0.7));
      c = mix(${INK}, ${DEEP}, 0.25 * v + 0.5 * smoothstep(0.45, 0.7, bn)); c = mix(c, ${FOLD}, smoothstep(0.03, 0.0, abs(bn - 0.58)) * 0.9);
      c = eyes(c, vec2(pos.x, v * uHigh)); c = mix(c, ${RIM}, smoothstep(0.08, 0.0, cut - v));
    }
    gl_FragColor = vec4(c, 1.0);
  }`

function tideGeometry() {
  const pos = [], index = []
  const sheet = (n, m, z) => { const base = pos.length / 3; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) pos.push((i / n) * 2 - 1, j / m, z); for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = base + i * (m + 1) + j, b = a + m + 1; index.push(a, b, a + 1, a + 1, b, b + 1) } }
  sheet(44, 16, 0)
  sheet(36, 32, 1)
  return shape({ position: [3, pos] }, index)
}

function tide(kit) {
  const track = new Track(kit.ground), u = { ...track.uniforms, uFront: { value: 0 }, uHigh: { value: 1 }, uWide: { value: 1 }, uRise: { value: 0 }, uGone: { value: 0 }, uDry: { value: 0 }, uRun: { value: 1 }, uEye: { value: 1 } }
  const p = new THREE.Vector3(), v = new THREE.Vector3()
  let high, reach, hit, thrown, broke, target, wide
  const at = (across, up) => track.at(u.uFront.value, across, up, p)
  return {
    meshes: [fxMesh(kit, 'tide', tideGeometry(), { uniforms: u, vertexShader: TIDE_VERT, fragmentShader: TIDE_FRAG })],
    sounds: ['gloomTide', 'gloomPall'],
    play({ move, from, to, miss }) {
      high = clamp(0.9 + move.power * 0.012 + 0.5 * Math.max(from.tall, to.tall), 0.9, 3.2)
      track.lay(from, to, { side: high, miss })
      u.uHigh.value = high; u.uWide.value = high * 1.35; u.uRun.value = track.run; u.uEye.value = 0.7 + 0.35 * high
      reach = track.far - to.long * 0.2
      hit = 0.65 + reach / 6
      thrown = 0; broke = false; target = to; wide = miss
      return { hit, done: hit + 1.5 }
    },
    update(t, dt) {
      const over = Math.max(0, t - hit), { way } = track
      u.uFront.value = t < hit ? 0.1 + (reach - 0.1) * Math.max(0, (t - 0.2) / (hit - 0.2)) ** 1.3 : reach + 1.4 * (1 - Math.exp(-over * 3))
      u.uRise.value = over === 0 ? Math.min(1, t / 0.5) ** 0.7 : Math.max(0.05, 1 - Math.max(0, over - 0.35) * 1.3)
      u.uGone.value = clamp((over - 0.25) / 1.0)
      u.uDry.value = Math.max(0, over - 0.4) * 0.5
      if (over === 0 && t > 0.25) for (thrown += dt * 70; thrown > 1; thrown--) {
        at((Math.random() * 2 - 1) * high * 1.4, high * 0.2 + Math.random() * high * 0.8)
        kit.shard(p, v.set(way.x * 1.2 + Math.random() - 0.5, 0.5 + 1.4 * Math.random(), way.z * 1.2 + Math.random() - 0.5), { g: -0.5, life: 0.6 + 0.5 * Math.random(), size: high * (0.015 + 0.03 * Math.random()), color: Math.random() < 0.7 ? 0x2a1a55 : Math.random() < 0.6 ? 0x9a7aff : 0xffffff })
      }
      if (over > 0 && !broke) {
        broke = true
        const c = wide ? at(0, 0) : target.heart
        for (let i = 0; i < 70; i++) {
          const a = Math.random() * 6.283, out = 0.5 + 1.6 * Math.random()
          kit.shard(v.set(c.x + Math.cos(a) * 0.3, c.y - 0.1, c.z + Math.sin(a) * 0.3), p.set(Math.cos(a) * out, 0.8 + 2.4 * Math.random(), Math.sin(a) * out), { g: 1.5, life: 0.8 + 0.8 * Math.random(), size: high * (0.015 + 0.04 * Math.random() ** 2), color: Math.random() < 0.6 ? 0x2a1a55 : Math.random() < 0.6 ? 0x9a7aff : 0xffffff })
        }
      }
      return over < 1.5
    },
  }
}

// --- hinder: one set of sprites arranged to show which hindrance it is --------------------------------------------------
function hinder(kit) {
  const sp = sprites(kit), arrange = {
    // a hood of night gathers about the face, and something looks out of it
    blind(to) {
      const s = Math.min(0.3 + 0.2 * to.size, 0.8), { x, y, z } = to.mouth, b = Math.min(to.size, 2.5)
      for (let i = 0; i < 14; i++) { const m = [0.6, 1.25, 0.85, 1.5, 0.7, 1.05, 0.5][i % 7]; sp.add({ kind: PUFF, at: [x, y + ((i % 5) - 2) * 0.1 * (1 + b), z], size: [s * m, s * m], delay: i * 0.04, life: 1.5, orbit: [(0.9 + 0.6 * b) * (0.5 + 0.9 * ((i * 5) % 7) / 6), 0.15 + 0.16 * b, i * 0.45, (1.2 + (i % 4) * 0.55) * (i % 3 ? 1 : -1)], rise: 0.2 * (i % 2 ? 1 : -1) * b }) }
      sp.add({ kind: EYES, at: [x, y + 0.1 * b, z], size: [s * 0.85, s * 0.85], delay: 0.35, life: 1.4 })
      for (let i = 0; i < 4; i++) sp.add({ kind: STAR, at: [x, y + 0.2 * b, z], size: [0.07 + 0.05 * b, 0.07 + 0.05 * b], delay: 0.1 * i, life: 1.4, orbit: [1.6 + b, 0.5 + 0.4 * b, i * 1.57, -3.2] })
      return { hit: 0.8, done: 2.0 }
    },
    // hands rise out of the ground about its feet and close on its legs
    root(to, head, ground, from) {
      const n = 5, hs = 0.42 + 0.45 * to.tall, R = 0.3 + 0.35 * to.long + 0.35 * to.size, wx = to.x - from.x, wz = to.z - from.z, wd = Math.hypot(wx, wz) || 1
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + 0.6, lat = (-wz * Math.cos(a) + wx * Math.sin(a)) / wd, orbit = [R + 0.4, R, a, 0]
        sp.add({ kind: POOL, at: [to.x, ground + 0.03, to.z], size: [0.45 * hs, 0.16 * hs], delay: 0.14 * i, life: 1.8, orbit })
        sp.add({ kind: HAND, at: [to.x, ground + hs * 0.4, to.z], size: [hs, hs], delay: 0.14 * i + 0.05, life: 1.7, orbit, rise: hs * 0.5, param: 1.2, flip: lat > 0 ? -1 : 1 })
      }
      return { hit: 0.9, done: 2.2 }
    },
    // an eye opens over it and a reticle closes about its heart
    mark(to, head) {
      const hs = 0.45 + 0.5 * to.size, c = to.heart
      sp.add({ kind: EYE, at: [to.x, head + hs * 1.3, to.z], size: [hs, hs], life: 2.0, rise: 0.15 })
      sp.add({ kind: RETICLE, at: [c.x, c.y, c.z], size: Array(2).fill(0.5 + 0.7 * to.size), delay: 0.2, life: 1.8 })
      for (let i = 0; i < 5; i++) sp.add({ kind: STAR, at: [to.x, head + hs * 1.3, to.z], size: [0.07 + 0.04 * to.size, 0.07 + 0.04 * to.size], delay: 0.1 * i, life: 1.5, orbit: [hs * 1.3, hs * 0.9, i * 1.26, 1.3] })
      return { hit: 0.8, done: 2.2 }
    },
    // a huge shadow behind it leans over it, hands raised, eyes opening
    fear(to, head, ground, from) {
      const hs = clamp(1.25 * to.tall, 0.9, 3.6), dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d
      const back = 0.5 * to.size + 0.6 + 0.3 * hs, fx = to.x + ux * back, fz = to.z + uz * back
      sp.add({ kind: FIGURE, at: [fx, ground + hs * 0.95, fz], size: [hs * 0.8, hs], life: 2.0, rise: hs * 0.05, param: 1, lean: [-ux * 0.45, -uz * 0.45] })
      for (const side of [-1, 1]) sp.add({ kind: HAND, at: [fx - uz * side * hs * 0.65 - ux * hs * 0.3, ground + hs * 1.3, fz + ux * side * hs * 0.65 - uz * hs * 0.3], size: [hs * 0.32, hs * 0.32], delay: 0.15, life: 1.8, rise: hs * 0.1, param: 0.25, flip: side })
      for (let i = 0; i < 5; i++) sp.add({ kind: PUFF, at: [fx, ground + 0.3, fz], size: [0.18 + 0.15 * hs, 0.18 + 0.15 * hs], delay: 0.05 * i, life: 1.8, orbit: [0.2, hs * 0.5, i * 1.26, 0.6], rise: 0.5 * hs })
      return { hit: 0.8, done: 2.1 }
    },
    // a slow spiral turns over its head under a small moon, and a veil of night settles
    sleep(to, head) {
      const s = to.size, hs = 0.42 + 0.25 * s
      sp.add({ kind: SPIRAL, at: [to.x, head + hs + 0.3, to.z], size: [hs, hs], life: 2.3, rise: -0.2 })
      sp.add({ kind: MOON, at: [to.x, head + 0.35 + 0.2 * s, to.z], size: Array(2).fill(0.11 + 0.09 * s), delay: 0.15, life: 2.1, orbit: [0.55 + 0.4 * s, 0.45 + 0.3 * s, 0.6, 0.5], rise: -0.15 })
      for (let i = 0; i < 5; i++) sp.add({ kind: STAR, at: [to.x, head + 0.25 + 0.1 * i, to.z], size: [0.06 + 0.03 * s, 0.06 + 0.03 * s], delay: 0.15 * i, life: 1.9, orbit: [0.55 + 0.4 * s, 0.35 + 0.3 * s, i * 1.26, 0.9], rise: -0.3 })
      for (let i = 0; i < 5; i++) sp.add({ kind: PUFF, at: [to.x, head + 0.8, to.z], size: Array(2).fill(0.18 + 0.2 * s), delay: 0.2 * i, life: 1.9, orbit: [0.45 + 0.5 * s, 0.25 + 0.3 * s, i * 1.26, 0.6], rise: -0.7 })
      return { hit: 0.9, done: 2.4 }
    },
  }
  let end
  return {
    meshes: [sp.mesh],
    sounds: ['gloomWhisper', null],
    play({ move, from, to }) {
      const make = arrange[move.effect]
      if (!make) throw new Error(`gloom hinder: no effect for ${move.effect}`)
      sp.clear()
      const r = make(to, to.y + to.aloft + to.tall, to.y, from)
      end = r.done
      return r
    },
    update: (t) => t < end,
  }
}

// --- ward: a cloak of night sky that draws about the caster, or a cup of dark petals that opens round it and closes gently --------------------
const SHELL_VERT = /* glsl */ `
  uniform float uR, uH, uOpen, uClose, uMode, uTime; varying vec3 vP, vN, vL, vA; // vL: metres from the middle; vA: angle share, share of the way up
  ${LIE}
  void main() {
    float h = position.y, ang = position.x * 6.2832, r, y, fold = sin(ang * 7.0 + h * 3.0 + uTime * 0.8); vec2 dir = vec2(cos(ang), sin(ang));
    if (uMode < 0.5) { r = uR * sqrt(max(0.0, 1.0 - h * h)) * (1.0 + 0.05 * fold * (0.3 + h)); y = h * uH; vN = normalize(vec3(dir.x * sqrt(max(0.0, 1.0 - h * h)), h, dir.y * sqrt(max(0.0, 1.0 - h * h)))); }
    else {
      r = uR * (0.2 + 0.8 * sin(h * 2.5)) * mix(0.4, 1.0, uOpen) * (1.0 - uClose * 0.5 * h * h) * (1.0 + 0.04 * fold); y = uH * h * mix(0.5, 1.0, uOpen); vN = normalize(vec3(dir.x, 0.6 - h, dir.y));
    }
    vL = vec3(dir.x * r, y, dir.y * r); vA = vec3(position.x, h, 0.0);
    vP = onLie(dir * r) + vec3(0.0, y, 0.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }`
const SHELL_FRAG = /* glsl */ `
  uniform float uR, uH, uOpen, uGone, uMode, uTime, uSpin; uniform vec3 uSun; varying vec3 vP, vN, vL, vA;
  ${NOISE}
  void main() {
    float a = vA.x, h = vA.y, ang = a * 6.2832, fold = sin(ang * 7.0 + h * 3.0 + uTime * 0.8);
    float gapn = vn(vec2(vL.x + vL.y * 0.7, vL.z - vL.y * 0.5) * 0.9 + vec2(uTime * 0.25, -uTime * 0.4)), thr = mix(0.46, 0.17, uMode) + uGone * 1.2, edge = h;
    if (uMode < 0.5) {
      float sp = h * 0.6 + 0.4 * (0.5 + 0.5 * cos(ang - uSpin)), hem = 0.08 + 0.12 * abs(sin(ang * 5.5)) + 0.1 * gapn;
      if (sp > uOpen * 1.3 - 0.1 + (gapn - 0.5) * 0.15 || h < hem) discard;
      edge = h - hem;
    } else {
      float tip = (0.62 + 0.38 * pow(0.5 + 0.5 * cos(ang * 5.0), 0.7)) * (0.35 + 0.65 * uOpen);
      if (h > tip) discard;
      edge = tip - h;
    }
    if (gapn < thr) discard;
    vec3 n = normalize(vN), v = normalize(cameraPosition - vP); bool back = dot(n, v) < 0.0; if (back) n = -n;
    float rim = 1.0 - abs(dot(n, v)), light = max(0.0, dot(n, uSun)); vec3 c;
    if (uMode < 0.5) {
      c = mix(${INK}, ${DEEP}, 0.2 * light + 0.25 * (0.5 + 0.5 * fold)); c = mix(c, ${FOLD}, smoothstep(0.9, 1.0, fold) * 0.6);
      vec2 g = h > 0.55 ? mat2(cos(uSpin + uTime * 0.25), -sin(uSpin + uTime * 0.25), sin(uSpin + uTime * 0.25), cos(uSpin + uTime * 0.25)) * vL.xz : vec2(ang * uR, vL.y);
      vec2 gg = g / 0.4, id = floor(gg), f = fract(gg) - 0.5; float hh = h2(id + 3.0), tw = 0.75 + 0.25 * sin(uTime * 1.5 + hh * 30.0);
      f += (vec2(h2(id + 1.0), h2(id + 2.0)) - 0.5) * 0.35;
      float star = step(sqrt(abs(f.x)) + sqrt(abs(f.y)), sqrt(0.2 * tw)) * step(hh, 0.3);
      float moon = step(max(length(f) - 0.26, -(length(f - vec2(0.11, 0.06)) - 0.22)), 0.0) * step(0.93, hh) * step(hh, 0.99);
      c = mix(c, ${PALE}, max(star, moon));
    } else {
      c = back ? mix(${INK}, ${FOLD}, 0.15 + 0.3 * h) : mix(${INK}, ${DEEP}, 0.3 * light + 0.3 * h); c = mix(c, ${RIM}, smoothstep(0.1, 0.0, edge) * 0.9);
    }
    c = mix(c, ${RIM}, smoothstep(0.6, 0.8, rim) * (uMode > 0.5 ? (back ? 0.05 : 0.2) : (back ? 0.4 : 1.0))); c = mix(c, ${RIM}, smoothstep(0.06, 0.0, gapn - thr));
    gl_FragColor = vec4(c, 1.0);
  }`
function shellGeometry() {
  const pos = [], index = [], A = 48, H = 20
  for (let i = 0; i <= A; i++) for (let j = 0; j <= H; j++) pos.push(i / A, j / H, 0)
  for (let i = 0; i < A; i++) for (let j = 0; j < H; j++) { const a = i * (H + 1) + j, b = a + H + 1; index.push(a, b, a + 1, a + 1, b, b + 1) }
  return shape({ position: [3, pos] }, index)
}

function ward(kit) {
  const sp = sprites(kit, 8), lie = new Lie(kit.ground), u = { ...lie.uniforms, uR: { value: 1 }, uH: { value: 1 }, uOpen: { value: 0 }, uClose: { value: 0 }, uGone: { value: 0 }, uMode: { value: 0 }, uSpin: { value: 0 } }
  const p = new THREE.Vector3(), v = new THREE.Vector3()
  let heal, hit, rate, target
  return {
    meshes: [fxMesh(kit, 'shell', shellGeometry(), { uniforms: u, vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG }), sp.mesh],
    sounds: ['gloomVeil', null],
    play({ move, to }) {
      if (move.effect !== 'shield' && move.effect !== 'heal') throw new Error(`gloom ward: no effect for ${move.effect}`)
      heal = move.effect === 'heal'; target = to
      u.uMode.value = heal ? 1 : 0
      u.uR.value = 0.5 + 0.6 * to.size
      u.uH.value = heal ? 0.3 + 0.85 * to.tall + to.aloft : 0.35 + to.tall * 1.25 + to.aloft
      lie.lay(to.x, to.z, u.uR.value)
      u.uSpin.value = Math.random() * 6.283
      hit = heal ? 0.9 : 0.8; rate = 0
      sp.clear()
      if (heal) sp.add({ kind: MOON, at: [to.x, to.y + u.uH.value + 0.3 + 0.2 * to.size, to.z], size: Array(2).fill(0.1 + 0.08 * to.size), delay: 0.25, life: 1.9, rise: -0.1 })
      return { hit, done: hit + 1.3 }
    },
    update(t, dt) {
      u.uOpen.value = 1 - (1 - clamp(t / hit)) ** 2
      u.uClose.value = ease(clamp((t - hit * 0.7) / 1.0))
      u.uGone.value = clamp((t - hit - 0.5) / 0.8)
      if (heal && t > 0.3 && t < hit + 0.8) for (rate += dt * 36; rate > 1; rate--) {
        const a = Math.random() * 6.283, r = u.uR.value * 0.7 * Math.sqrt(Math.random())
        kit.shard(p.set(target.x + Math.cos(a) * r, target.y + 0.1, target.z + Math.sin(a) * r), v.set(0, 0.7 + 1.1 * Math.random(), 0), { g: -0.2, life: 0.9 + 0.5 * Math.random(), size: 0.035 + 0.04 * Math.random(), color: Math.random() < 0.5 ? 0xc9b8ff : 0xffffff })
      }
      return t < hit + 1.3
    },
  }
}

export const sounds = {
  gloomRise: [1.2, () => { const n = hiss(), a = tone(), b = tone(); return (t) => { const e = Math.min(1, t / 0.7) ** 1.5 * Math.min(1, (1.2 - t) / 0.3); return e * (0.45 * n(300 + 700 * t) + 0.3 * a(70 + 25 * t) + 0.15 * b(142 + 40 * t)) } }],
  gloomRake: [1.2, () => { const n = hiss(), low = hiss(), top = hiss(); return (t) => Math.min(1, t * 80) * (0.7 * n(7000 * Math.exp(-t * 6) + 500) * Math.exp(-t * 4.5) + 0.8 * low(110) * Math.exp(-t * 7) + 0.25 * top(9000) * bell(t, 0.04, 0.05)) }],
  gloomTide: [2.2, () => { const n = hiss(), low = hiss(), a = tone(); return (t) => { const e = Math.min(1, t / 1.0) ** 1.4 * Math.min(1, (2.2 - t) / 0.5); return e * (0.55 * n(180 + 500 * Math.min(1, t)) * (0.8 + 0.2 * Math.sin(t * 5)) + 0.7 * low(90) + 0.18 * a(55 + 10 * t)) } }],
  gloomPall: [1.8, () => { const n = hiss(), low = hiss(), top = hiss(); return (t) => Math.min(1, t * 50) * Math.min(1, (1.8 - t) / 0.4) * (1.1 * low(80) * Math.exp(-t * 2.5) + 0.5 * n(1400 * Math.exp(-t * 2) + 200) * Math.exp(-t * 2.2) + 0.12 * top(5000) * Math.min(1, t * 2) * (1 - t / 1.8)) }],
  gloomWhisper: [1.6, () => { const n = hiss(), a = tone(), b = tone(); return (t) => { const e = Math.min(1, t / 0.35) * Math.min(1, (1.6 - t) / 0.5), s = 0.5 + 0.5 * Math.sin(t * 9 + 2 * Math.sin(t * 2.3)); return e * (0.5 * n(3800 + 1500 * s) * s + 0.2 * a(233 + 6 * Math.sin(t * 5.5)) + 0.14 * b(349 + 9 * Math.sin(t * 4.1))) } }],
  gloomVeil: [2.0, () => { const n = hiss(), a = tone(), b = tone(), c = tone(); return (t) => { const e = Math.min(1, t / 0.6) ** 1.5 * Math.min(1, (2.0 - t) / 0.7); return e * (0.3 * a(196) + 0.22 * b(294.3) + 0.14 * c(392.6 + 4 * Math.sin(t * 3)) + 0.25 * n(2500 + 2500 * Math.sin(t * 1.7) ** 2) * (0.4 + 0.6 * Math.sin(t * 7) ** 2)) } }],
}

export default (kit) => ({ strike: claws(kit), afflict: tide(kit), hinder: hinder(kit), ward: ward(kit) })
