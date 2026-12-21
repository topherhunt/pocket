// Flora. A blow is a chain of thick, thorned, leafy vines that burst from the ground one after another from the attacker towards the target, rear up in S-curves, and the last few whip down across the target before withering back into the turf.
import THREE from '../../three-instance.js'
import { hiss, tone } from '../synth.js'
import { NOISE, TRACK, Track, fxMesh, shape } from './kit.js'

const SLOTS = 7, RINGS = 26, SIDES = 6, THORNS = 7, LEAVES = 4

// Every vine is a tube bent in the shader along its curve; the geometry is only rings.
// position: (k along, ring angle, vine slot); normal.x: 0 tube, 1 thorn base corner, 2 thorn tip, 3 leaf; normal.y: thorn corner angle, or leaf fraction along; normal.z: leaf side.
function vineGeometry() {
  const pos = [], nor = [], index = []
  for (let id = 0; id < SLOTS; id++) {
    const base = pos.length / 3
    for (let i = 0; i <= RINGS; i++) for (let j = 0; j <= SIDES; j++) { pos.push(1 - (1 - i / RINGS) ** 1.35, (j / SIDES) * Math.PI * 2, id); nor.push(0, 0, 0) }
    for (let i = 0; i < RINGS; i++) for (let j = 0; j < SIDES; j++) { const a = base + i * (SIDES + 1) + j, b = a + SIDES + 1; index.push(a, b, a + 1, a + 1, b, b + 1) }
    for (let m = 0; m < THORNS; m++) {
      const k = 0.1 + 0.62 * (m + 0.5) / THORNS, a = m * Math.PI, t = pos.length / 3
      for (let c = 0; c < 3; c++) { pos.push(k, a, id); nor.push(1, (c * Math.PI * 2) / 3, 0) }
      pos.push(k, a, id); nor.push(2, 0, 0)
      index.push(t, t + 1, t + 3, t + 1, t + 2, t + 3, t + 2, t, t + 3)
    }
    for (let m = 0; m < LEAVES; m++) {
      const k = 0.07 + 0.4 * m / LEAVES, a = m * Math.PI + id * 1.3, t = pos.length / 3
      for (const [along, side] of [[0, 0], [0.4, -1], [0.4, 1], [0.8, -0.55], [0.8, 0.55], [1, 0]]) { pos.push(k, a, id); nor.push(3, along, side) }
      index.push(t, t + 1, t + 2, t + 1, t + 3, t + 2, t + 3, t + 4, t + 2, t + 3, t + 5, t + 4)
    }
  }
  return shape({ position: [3, pos], normal: [3, nor] }, index)
}

// Pose A rears up in an S-curve; pose B (lashers only) arches over and ends at the target's heart, its tip sweeping from one side across to the other.
const VINE_VERT = /* glsl */ `
  uniform float uT, uHigh, uCount, uLashers, uThick, uThorn, uSprint, uGrow, uT0, uGap, uWithdraw, uHeartH, uReach, uWide, uAimU;
  varying vec3 vN, vP; varying vec4 vA;
  ${TRACK}
  float ease(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
  float h1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
  vec3 gB, gF, gS, gE, gC; float gH, gPh, gBl, gSw, gQ, gLean;
  vec3 curve(float k) {
    float w = sin(k * 5.2 + gPh) * k;
    vec3 a = gB + vec3(0.0, gH * k * (1.0 - 0.12 * k), 0.0) + gF * (gLean * gH * k * k + 0.17 * gH * w) + gS * 0.06 * gH * sin(k * 3.6 + gPh * 1.7) * k;
    float m = 1.0 - k;
    vec3 b = m * m * gB + 2.0 * m * k * gC + k * k * gE + gS * 0.1 * gH * sin(k * 8.0 - gQ * 12.0) * k * (1.0 - gQ);
    return mix(a, b, gBl);
  }
  void main() {
    float k = position.x, ang = position.y, id = position.z, kind = normal.x;
    if (id >= uCount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float n = uCount, fr = (id + 0.5) / n, sgn = mod(id, 2.0) < 0.5 ? 1.0 : -1.0, lj = id - (n - uLashers), lasher = step(-0.5, lj);
    float s0 = 0.3 + (0.8 * uReach - 0.3) * fr, u0 = sgn * uWide * mix(0.5 + 0.4 * h1(id + 3.0), 0.35, lasher);
    float tt = uT - id * uSprint / n, g = clamp(tt / uGrow, 0.0, 1.0), wd = ease((uT - uWithdraw - 0.07 * id) / 0.5);
    float gr = (1.0 - pow(1.0 - g, 3.0)) * (1.0 - wd), brown = ease((uT - uWithdraw + 0.4) / 0.6);
    gQ = clamp((uT - (uT0 + lj * uGap)) / 0.27, 0.0, 1.0) * lasher;
    gBl = ease(gQ * 3.0); gSw = sgn * uWide * 1.25 * (1.0 - 2.0 * ease(gQ));
    gB = onTrack(s0, u0) - vec3(0.0, 0.08 * uHigh * (1.0 - gr), 0.0);
    vec2 w2 = uWay; gF = normalize(vec3(w2.x, 0.0, w2.y)); gS = vec3(-gF.z, 0.0, gF.x);
    gH = uHigh * (0.9 + 0.2 * h1(id)); gPh = id * 1.7 + uT * 1.6; gLean = 0.3;
    gE = onTrack(uReach, uAimU) + vec3(0.0, uHeartH, 0.0) + gS * gSw;
    gC = gB + vec3(0.0, gH * 1.25, 0.0) + (vec3(gE.x, gB.y, gE.z) - gB) * 0.35;

    float kk = k * gr, e = 0.012;
    vec3 c = curve(kk), T3 = normalize(curve(min(kk + e, 1.0)) - curve(max(kk - e, 0.0)) + vec3(0.0, 1e-4, 0.0));
    vec3 ref = normalize(gS + 0.3 * gF), N3 = normalize(cross(T3, ref)), B3 = cross(T3, N3);
    float r0 = uThick * min(0.07 * uHigh, 0.3), r = r0 * mix(1.0, 0.14, pow(k, 0.55)) + r0 * 0.6 * smoothstep(0.1, 0.0, k);
    r *= 1.0 + 1.0 * exp(-pow((k - 0.9) / 0.04, 2.0));
    r *= k > 0.97 ? sqrt(max(0.0, 1.0 - pow((k - 0.97) / 0.03, 2.0))) : 1.0;
    r *= smoothstep(0.0, 0.05, gr);
    vec3 rad = cos(ang) * N3 + sin(ang) * B3, p, nn;
    if (kind < 0.5) { p = c + rad * r; nn = rad; }
    else if (kind > 2.5) {
      float L = 0.2 * uHigh * (1.0 - 0.6 * k) * gr, along = normal.y;
      vec3 dd = normalize(rad + T3 * 0.5 + vec3(0.0, 0.2, 0.0)), sd = normalize(cross(dd, T3));
      p = c + rad * r * 0.9 + dd * L * along - vec3(0.0, 0.35 * L * along * along, 0.0) + sd * normal.z * 0.5 * L * sin(3.14159 * min(along * 0.9 + 0.1, 1.0));
      nn = normalize(vec3(0.0, 1.0, 0.0) + rad * 0.3);
    } else {
      vec3 d = normalize(rad - T3 * 0.6), e1 = normalize(cross(d, T3)), e2 = cross(d, e1), at = c + rad * r * 0.95;
      float tl = (0.6 * r0 * (1.0 - 0.5 * k) + 1.2 * r) * uThorn + 0.004;
      if (kind > 1.5) { p = at + d * tl - T3 * tl * 0.55; nn = d; }
      else { float b = normal.y; p = at + (e1 * cos(b) + e2 * sin(b)) * (r * 0.55 + 0.005 * uHigh); nn = normalize(d + (e1 * cos(b) + e2 * sin(b)) * 0.8); }
    }
    vP = p; vN = nn; vA = vec4(k, kind > 2.5 ? normal.y : ang, kind, brown);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`
const VINE_FRAG = /* glsl */ `
  uniform float uTime; uniform vec3 uSun, uBud; varying vec3 vN, vP; varying vec4 vA;
  void main() {
    vec3 n = normalize(vN), v = normalize(cameraPosition - vP);
    if (dot(n, v) < 0.0 && (vA.z < 0.5 || vA.z > 2.5)) n = -n;
    float lit = dot(n, uSun) * 0.5 + 0.5, cel = smoothstep(0.38, 0.5, lit) * 0.55 + smoothstep(0.72, 0.8, lit) * 0.45, rim = pow(1.0 - max(0.0, dot(n, v)), 2.5);
    float bud = smoothstep(0.86, 0.88, vA.x) * step(vA.z, 0.5), stripe = step(0.78, fract(vA.x * 7.0 + vA.y * 0.318)) * (1.0 - bud);
    vec3 c = mix(vec3(0.02, 0.13, 0.07), vec3(0.06, 0.34, 0.1), cel);
    c = mix(c, mix(vec3(0.1, 0.4, 0.1), vec3(0.3, 0.7, 0.14), cel), stripe);
    c = mix(c, vec3(0.2, 0.12, 0.05), smoothstep(0.1, 0.0, vA.x) * step(vA.z, 0.5));
    c += vec3(0.5, 0.85, 0.12) * rim * (0.5 + 0.5 * cel);
    vec3 bc = mix(uBud * 0.55, uBud, cel);
    c = mix(c, bc + vec3(0.25, 0.05, 0.1) * rim, bud);
    if (vA.z > 0.5 && vA.z < 2.5) { c = mix(vec3(0.2, 0.04, 0.08), vec3(0.45, 0.12, 0.12), cel); c = mix(c, vec3(1.0, 0.82, 0.45), smoothstep(1.35, 2.0, vA.z) * 0.8); }
    if (vA.z > 2.5) c = mix(mix(vec3(0.04, 0.3, 0.07), vec3(0.28, 0.72, 0.12), cel), vec3(0.75, 0.95, 0.25), smoothstep(0.9, 1.0, vA.y) * 0.5) + vec3(0.4, 0.6, 0.1) * rim * 0.3;
    c = mix(c, vec3(0.5, 0.42, 0.16) * (0.6 + 0.4 * cel), smoothstep(0.0, 0.8, vA.w));
    gl_FragColor = vec4(c, 1.0);
  }`

// sprint: seconds over which the vines sprout; grow: a vine's rise; gap: between lashes.
const BLOWS = {
  vine: { count: 5, lashers: 3, thick: 1, thorn: 1.2, sprint: 0.7, grow: 0.45, gap: 0.18, big: 1, bud: [0.92, 0.1, 0.5] },
  'thorn lash': { count: 5, lashers: 3, thick: 0.85, thorn: 1.9, sprint: 0.5, grow: 0.38, gap: 0.13, big: 1, bud: [0.95, 0.3, 0.25] },
  overgrowth: { count: 7, lashers: 3, thick: 1.15, thorn: 1.4, sprint: 0.7, grow: 0.55, gap: 0.22, big: 1.3, bud: [1.0, 0.7, 0.1] },
}

function vines(kit) {
  const track = new Track(kit.ground), u = { ...track.uniforms }
  for (const n of ['uT', 'uHigh', 'uCount', 'uLashers', 'uThick', 'uThorn', 'uSprint', 'uGrow', 'uT0', 'uGap', 'uWithdraw', 'uHeartH', 'uReach', 'uWide', 'uAimU']) u[n] = { value: 0 }
  u.uBud = { value: new THREE.Vector3() }
  const p = new THREE.Vector3(), v = new THREE.Vector3(), sprouted = new Uint8Array(SLOTS), lashed = new Uint8Array(SLOTS)
  let hit, kind, miss, target, s0s = new Float32Array(SLOTS)
  return {
    meshes: [fxMesh(kit, 'vines', vineGeometry(), { uniforms: u, vertexShader: VINE_VERT, fragmentShader: VINE_FRAG })],
    sounds: ['floraRustle', 'floraLash'],
    play({ move, from, to, miss: wide }) {
      miss = wide; target = to
      kind = BLOWS[move.name]
      if (!kind) throw new Error(`Flora strike has no look for ${move.name}`)
      const high = Math.min(6, Math.max(1.6, 2.2 * to.tall) * kind.big)
      track.lay(from, to, { side: high, miss })
      Object.assign(u.uHigh, { value: high })
      u.uCount.value = kind.count; u.uLashers.value = kind.lashers; u.uThick.value = kind.thick; u.uThorn.value = kind.thorn; u.uSprint.value = kind.sprint; u.uGrow.value = kind.grow; u.uGap.value = kind.gap
      u.uReach.value = track.far - to.long * 0.15
      u.uWide.value = Math.max(0.6, 0.45 * to.long + 0.3 * to.tall)
      u.uAimU.value = miss ? 1.2 * to.size : 0
      u.uHeartH.value = to.heart.y - to.y
      u.uBud.value.set(...kind.bud)
      const t0 = ((kind.count - kind.lashers) * kind.sprint) / kind.count + kind.grow + 0.1
      u.uT0.value = t0
      u.uWithdraw.value = t0 + (kind.lashers - 1) * kind.gap + 0.45
      hit = t0 + 0.12
      for (let i = 0; i < kind.count; i++) s0s[i] = 0.3 + (0.8 * u.uReach.value - 0.3) * ((i + 0.5) / kind.count)
      sprouted.fill(0); lashed.fill(0)
      return { hit, done: hit + 1.6 }
    },
    update(t) {
      u.uT.value = t
      const aim = miss ? track.at(track.far, 1.2 * target.size, 0.3, p) : p.copy(target.heart)
      for (let j = 0; j < kind.lashers; j++) if (!lashed[j] && t > u.uT0.value + j * kind.gap + 0.12) {
        lashed[j] = 1
        for (let n = 0; n < 34; n++) {
          const a = Math.random() * 6.283, out = 1.5 + 3.5 * Math.random()
          kit.shard(aim, v.set(Math.cos(a) * out, 1 + 3 * Math.random(), Math.sin(a) * out), { g: 7, life: 0.6 + 0.5 * Math.random(), size: 0.06 + 0.09 * Math.random(), color: n % 4 === 0 ? 0xe0287a : n % 4 === 1 ? 0x3fbf3a : n % 4 === 2 ? 0x1f7a2a : 0xf2c43a })
        }
      }
      for (let i = 0; i < kind.count; i++) if (!sprouted[i] && t > (i * kind.sprint) / kind.count) {
        sprouted[i] = 1
        track.at(s0s[i], 0, 0.05, p)
        for (let n = 0; n < 12; n++) kit.shard(p, v.set((Math.random() - 0.5) * 4, 2 + 3 * Math.random(), (Math.random() - 0.5) * 4), { g: 9.8, life: 0.6 + 0.4 * Math.random(), size: 0.08 + 0.1 * Math.random(), color: n < 8 ? 0x5a3a1e : 0x3fae3a })
      }
      return t < hit + 1.6
    },
  }
}

// A thistledown seed: a dark stalk and seed under a fan of bladed filaments. normal.x: how far out the filament (0 root, 1 tip), normal.y: 1 for the seed and stalk.
function seedGeometry() {
  const pos = [], nor = [], index = [], FILAMENTS = 20
  for (let i = 0; i < FILAMENTS; i++) {
    const a = i * 2.39996, polar = 0.3 + (i % 4) * 0.28, dx = Math.sin(polar) * Math.cos(a), dy = Math.cos(polar), dz = Math.sin(polar) * Math.sin(a), px = -Math.sin(a) * 0.1, pz = Math.cos(a) * 0.1, t = pos.length / 3
    pos.push(0, 0, 0, dx + px, dy, dz + pz, dx - px, dy, dz - pz); nor.push(0, 0, 0, 1, 0, 0, 1, 0, 0)
    index.push(t, t + 1, t + 2)
  }
  const t = pos.length / 3
  pos.push(-0.03, 0, 0, 0.03, 0, 0, 0, -0.95, 0, 0.03, 0, 0, -0.03, 0, 0, 0, 0, 0.03); nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0)
  index.push(t, t + 1, t + 2)
  return shape({ position: [3, pos], normal: [3, nor] }, index)
}

/** `base` drawn `n` times, each with four random numbers (`aS`) for its own path. */
function instanced(base, n) {
  const g = new THREE.InstancedBufferGeometry(), r = new Float32Array(n * 4).map(() => Math.random())
  for (const [name, a] of Object.entries(base.attributes)) g.setAttribute(name, a)
  g.setIndex(base.index)
  g.setAttribute('aS', new THREE.InstancedBufferAttribute(r, 4))
  g.instanceCount = n
  return g
}

const SEED_VERT = /* glsl */ `
  attribute vec4 aS; uniform vec3 uA, uB; uniform float uT, uSize, uSpread, uTall, uRad, uFade, uCount, uLat, uArc;
  varying vec4 vV; varying vec3 vP;
  void main() {
    if (float(gl_InstanceID) >= uCount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float k = clamp((uT - aS.x * uSpread) / (0.6 + 0.3 * aS.y), 0.0, 1.0), e = k * k * (3.0 - 2.0 * k), swing = sin(3.14159 * k);
    float ang = aS.z * 6.283 + uT * 0.7, ring = uRad * (0.6 + 0.5 * aS.w);
    vec3 dest = uB + vec3(cos(ang) * ring, (aS.y - 0.35) * uTall * 1.2, sin(ang) * ring), way = dest - uA;
    vec3 side = normalize(vec3(-way.z, 0.0, way.x) + vec3(0.0001, 0.0, 0.0));
    vec3 c = mix(uA + (aS.xyz - 0.5) * 0.3, dest, e) + side * sin(k * 7.0 + aS.z * 9.0) * uLat * swing + vec3(0.0, swing * uArc + 0.06 * sin(uT * 3.0 + aS.w * 9.0), 0.0);
    float fade = clamp((uT - uFade - aS.x * 0.35) / 0.35, 0.0, 1.0);
    float sc = uSize * (0.75 + 0.5 * aS.w) * smoothstep(0.0, 0.12, k) * (1.0 + 0.4 * sin(fade * 3.14159)) * (1.0 - fade * fade);
    float yaw = uT * 1.1 + aS.z * 6.283, tilt = 0.5 * sin(uT * 2.0 + aS.w * 6.0);
    vec3 q = position; q = vec3(q.x, q.y * cos(tilt) - q.z * sin(tilt), q.y * sin(tilt) + q.z * cos(tilt));
    q = vec3(q.x * cos(yaw) + q.z * sin(yaw), q.y, -q.x * sin(yaw) + q.z * cos(yaw));
    vP = c + q * sc; vV = vec4(normal.xy, aS.w, fade);
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }`
const SEED_FRAG = /* glsl */ `
  uniform vec3 uSun; varying vec4 vV; varying vec3 vP;
  void main() {
    vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); if (dot(n, cameraPosition - vP) < 0.0) n = -n;
    float lit = smoothstep(0.2, 0.6, dot(n, uSun) * 0.5 + 0.5);
    vec3 c = mix(mix(vec3(0.45, 0.08, 0.5), vec3(0.9, 0.3, 0.75), vV.x), vec3(1.0, 0.86, 0.95), smoothstep(0.78, 1.0, vV.x));
    c *= 0.7 + 0.4 * lit;
    c = mix(c, vec3(0.2, 0.08, 0.1), vV.y);
    gl_FragColor = vec4(c, 1.0);
  }`

// A puffball pod hops over from the caster, lands round the target's feet, swells and shakes, then its top lifts off and a brown and ochre spore cloud (shards) pours out, pulses and hangs round the target until the pods dissolve.
const PUFFBALLS = 6
const ballAngle = (i) => i * 2.39996 + 0.4
const ballRing = (i) => 0.75 + 0.35 * ((i * 0.618) % 1)
const ballSplit = (hit, i) => hit + 0.35 + 0.06 * i

// Height of a pod on its way: three hops that shrink as it lands (the JS twin is ballAt).
const HOP = /* glsl */ `float hop(float f, float R) { return abs(sin(3.14159 * 3.0 * f)) * (1.0 - f) * R * 2.2 + sin(3.14159 * f) * R * 0.8; }`
const hop = (f, R) => Math.abs(Math.sin(Math.PI * 3 * f)) * (1 - f) * R * 2.2 + Math.sin(Math.PI * f) * R * 0.8

const BALL_VERT = /* glsl */ `
  uniform vec3 uA, uB; uniform float uT, uHit, uSize, uRad, uFeet, uCount, uGone;
  varying vec3 vN, vP; varying vec4 vV;
  float ease(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
  ${HOP}
  void main() {
    float id = float(gl_InstanceID);
    if (id >= uCount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float ang = id * 2.39996 + 0.4, ring = uRad * (0.75 + 0.35 * fract(id * 0.618)), R = uSize * (0.85 + 0.3 * fract(id * 0.37));
    float fly = clamp((uT - 0.04 * id) / (uHit * 0.8), 0.0, 1.0), sw = ease((uT - uHit) / 0.35), sp = ease((uT - (uHit + 0.35 + 0.06 * id)) / 0.3);
    vec3 land = vec3(uB.x + cos(ang) * ring, uFeet + R, uB.z + sin(ang) * ring);
    vec3 c = mix(uA, land, fly) + vec3(0.0, hop(fly, R), 0.0) + vec3(sin(uT * 40.0 + id), 0.0, cos(uT * 37.0 + id)) * 0.02 * R * sw * (1.0 - sp);
    float rr = R * (0.6 + 0.4 * ease(fly)) * (1.0 + 0.4 * sw) * (1.0 - ease(uGone));
    vec3 q = position * rr;
    if (position.y > 0.001) { q.x += q.y * sp * 0.5 + cos(ang) * sp * 0.35 * rr; q.y += sp * 0.9 * rr; }
    vP = c + q; vN = position; vV = vec4(position.y, sw * (1.0 - sp), sp, id);
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }`
const BALL_FRAG = /* glsl */ `
  uniform float uGone; uniform vec3 uSun; varying vec3 vN, vP; varying vec4 vV;
  ${NOISE}
  void main() {
    if (vn(vP.xz * 5.0 - vP.y * 4.0 + 3.0) < uGone * 1.1) discard;
    vec3 n = normalize(vN);
    if (!gl_FrontFacing) { gl_FragColor = vec4(mix(vec3(0.16, 0.12, 0.03), vec3(0.95, 0.55, 0.1), smoothstep(0.0, 1.0, vV.z) * 0.6), 1.0); return; }
    vec3 v = normalize(cameraPosition - vP);
    float lit = dot(n, uSun) * 0.5 + 0.5, rim = pow(1.0 - max(0.0, dot(n, v)), 2.5), wart = step(0.6, vn(vN.xz * 2.3 + vN.y * 1.7 + vV.w * 7.0));
    vec3 c = mix(vec3(0.27, 0.11, 0.06), vec3(0.66, 0.31, 0.15), smoothstep(0.25, 0.75, lit));
    c = mix(c, vec3(0.97, 0.9, 0.7) * (0.75 + 0.3 * lit), wart);
    c += vec3(0.4, 0.2, 0.06) * rim * 0.5;
    c = mix(c, vec3(1.0, 0.6, 0.12), smoothstep(0.1, 0.0, abs(vV.x)) * vV.y * 0.9);
    gl_FragColor = vec4(c, 1.0);
  }`

function drift(kit) {
  const p = new THREE.Vector3(), v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3()
  const seedU = { uA: { value: a }, uB: { value: b } }
  for (const n of ['uT', 'uHit', 'uSize', 'uSpread', 'uTall', 'uRad', 'uFade', 'uCount', 'uLat', 'uArc']) seedU[n] = { value: 0 }
  const ballU = { uA: { value: a }, uB: { value: b } }
  for (const n of ['uT', 'uHit', 'uSize', 'uRad', 'uFeet', 'uCount', 'uGone']) ballU[n] = { value: 0 }
  const SEEDS = 70, SPORES = [0x8f5a3c, 0xb98352, 0x6e4632, 0xd2a86a, 0x9aa05a, 0xa8683c]
  let hit, spore, popped, target, feet, ring, size, acc, dist
  return {
    meshes: [
      fxMesh(kit, 'seeds', instanced(seedGeometry(), SEEDS), { uniforms: seedU, vertexShader: SEED_VERT, fragmentShader: SEED_FRAG }),
      fxMesh(kit, 'puffballs', instanced(new THREE.IcosahedronGeometry(1, 1), PUFFBALLS), { uniforms: ballU, vertexShader: BALL_VERT, fragmentShader: BALL_FRAG }),
    ],
    sounds: ['floraDrift', 'floraPuff'],
    play({ move, from, to, miss }) {
      spore = move.name === 'spore burst'
      target = to
      dist = Math.hypot(to.x - from.x, to.z - from.z)
      const big = 0.7 + 0.3 * Math.max(from.size, to.size) + move.power * 0.004
      a.copy(from.mouth)
      b.copy(to.heart); if (miss) { b.x += 1.4 + to.size; b.y -= 0.2 }
      hit = 0.55 + dist / 7
      seedU.uHit.value = ballU.uHit.value = hit
      seedU.uCount.value = spore ? 0 : SEEDS; ballU.uCount.value = spore ? PUFFBALLS : 0
      seedU.uSize.value = 0.14 * big; seedU.uSpread.value = hit * 0.55; seedU.uTall.value = to.tall; seedU.uRad.value = 0.35 + to.size * 0.55; seedU.uFade.value = hit + 0.7; seedU.uLat.value = 0.5 * big; seedU.uArc.value = 0.6 * big
      size = spore ? Math.min(0.7, Math.max(0.2, 0.35 * to.tall) * (0.85 + 0.15 * big)) : 0.05; ring = Math.max(0.3 + to.size * 0.6, size * 2.4)
      feet = to.y
      ballU.uSize.value = size; ballU.uRad.value = ring; ballU.uFeet.value = feet; ballU.uGone.value = 0
      popped = false; acc = 0
      return { hit, done: spore ? hit + 2.6 : hit + 1.6 }
    },
    update(t, dt) {
      seedU.uT.value = ballU.uT.value = t
      ballU.uGone.value = Math.max(0, (t - hit - 1.9) / 0.5)
      if (spore) {
        // Pods shed a spore trail on the way in; after the split the cloud pours out in pulses until the pods dissolve.
        acc += dt * (t < hit ? 40 : t < hit + 1.9 ? 230 * (0.7 + 0.3 * Math.sin((t - hit) * 9)) : 0)
        const emit = Math.floor(acc)
        acc -= emit
        for (let n = emit; n > 0; n--) {
          const i = (Math.random() * PUFFBALLS) | 0, ang = ballAngle(i), r = ring * ballRing(i)
          const th = Math.random() * 6.283, s = 0.3 + 0.9 * Math.random()
          let color = SPORES[(Math.random() * SPORES.length) | 0]
          if (t < hit) {
            const fly = Math.min(1, Math.max(0, (t - 0.04 * i) / (hit * 0.8)))
            if (fly <= 0 || fly >= 1) continue
            p.set(a.x + (b.x + Math.cos(ang) * r - a.x) * fly, feet + size + hop(fly, size), a.z + (b.z + Math.sin(ang) * r - a.z) * fly)
            kit.shard(p, v.set(Math.cos(th) * 0.3, 0.3, Math.sin(th) * 0.3), { g: 0.5, life: 0.5, size: 0.03 + 0.03 * Math.random(), color })
            continue
          }
          if (t < ballSplit(hit, i)) continue
          p.set(b.x + Math.cos(ang) * r, feet + size * 1.4, b.z + Math.sin(ang) * r)
          kit.shard(p, v.set(Math.cos(th) * s * 1.3 - Math.cos(ang) * 0.3, 0.2 + 0.9 * Math.random(), Math.sin(th) * s * 1.3 - Math.sin(ang) * 0.3), { g: -0.1, life: 1.4 + 0.7 * Math.random(), size: 0.045 + 0.075 * Math.random(), color })
        }
      } else if (!popped && t > hit + 0.7) {
        popped = true
        for (let n = 0; n < 40; n++) kit.shard(p.set(b.x + (Math.random() - 0.5) * target.size, b.y + (Math.random() - 0.5) * target.tall, b.z + (Math.random() - 0.5) * target.size), v.set((Math.random() - 0.5) * 1.5, 0.5 + Math.random(), (Math.random() - 0.5) * 1.5), { g: 0.5, life: 0.8 + 0.5 * Math.random(), size: 0.03 + 0.04 * Math.random(), color: n % 2 ? 0xe056c0 : 0xffd9f0 })
      }
      return t < hit + (spore ? 2.6 : 1.6)
    },
  }
}

// One flower: bladed petals, a pollen centre, a stem tube and two stem leaves. position.x is the part (0 petal, 1 centre, 2 stem, 5 leaf); a leaf's position.y is where on the stem it sits; normal = (angle, 0..1 along, side -1..1).
const PETALS = 9, CENTRE = 6, STEM_RINGS = 7, STEM_SIDES = 5
function flowerGeometry() {
  const pos = [], nor = [], index = []
  const blade = (kind, a, quads) => {
    const t = pos.length / 3
    for (const [along, side] of quads) { pos.push(kind, 0, 0); nor.push(a, along, side) }
    index.push(t, t + 1, t + 2, t + 1, t + 3, t + 2)
  }
  for (let i = 0; i < PETALS; i++) blade(0, i * 6.2832 / PETALS, [[0, 0], [0.5, -1], [0.5, 1], [1, 0]])
  for (let i = 0; i < CENTRE; i++) blade(1, (i + 0.5) * 6.2832 / CENTRE, [[0, 0], [0.5, -1], [0.5, 1], [1, 0]])
  const t0 = pos.length / 3
  for (let i = 0; i <= STEM_RINGS; i++) for (let j = 0; j <= STEM_SIDES; j++) { pos.push(2, 0, 0); nor.push((j / STEM_SIDES) * 6.2832, i / STEM_RINGS, 0) }
  for (let i = 0; i < STEM_RINGS; i++) for (let j = 0; j < STEM_SIDES; j++) { const a = t0 + i * (STEM_SIDES + 1) + j, b = a + STEM_SIDES + 1; index.push(a, b, a + 1, a + 1, b, b + 1) }
  for (const [at, a] of [[0.35, 0.6], [0.6, 3.8]]) {
    const t = pos.length / 3
    for (const [along, side] of [[0, 0], [0.4, -1], [0.4, 1], [0.8, -0.55], [0.8, 0.55], [1, 0]]) { pos.push(5, at, 0); nor.push(a, along, side) }
    index.push(t, t + 1, t + 2, t + 1, t + 3, t + 2, t + 3, t + 4, t + 2, t + 3, t + 5, t + 4)
  }
  return shape({ position: [3, pos], normal: [3, nor] }, index)
}

// Tube rings at each of `at` along a curve, `sides` round: position (along, angle, part).
function tubeRings(at, sides, part, pos, nor, index) {
  const t = pos.length / 3
  for (const x of at) for (let j = 0; j <= sides; j++) { pos.push(x, (j / sides) * 6.2832, part); nor.push(0, 0, 0) }
  for (let i = 0; i < at.length - 1; i++) for (let j = 0; j < sides; j++) { const p = t + i * (sides + 1) + j, q = p + sides + 1; index.push(p, q, p + 1, p + 1, q, q + 1) }
}
const steps = (n) => Array.from({ length: n + 1 }, (_, i) => i / n)

// The maw (fear): two cupped lobes, each an outer and an inner sheet that meet at the rim, a row of teeth along each rim, a hinge barrel and the stem. position: (a, b, part), normal: (lobe, tooth corner, 0). Parts: 0 lobe outside (a along, b across), 1 lobe inside, 2 tooth (a along the rim, b side), 3 stem, 4 barrel.
const TEETH = 7
function mawGeometry() {
  const pos = [], nor = [], index = []
  for (let lobe = 0; lobe < 2; lobe++) {
    for (const part of [0, 1]) {
      const t = pos.length / 3
      for (let i = 0; i <= 10; i++) for (let j = 0; j <= 8; j++) { pos.push(i / 10, -1 + j / 4, part); nor.push(lobe, 0, 0) }
      for (let i = 0; i < 10; i++) for (let j = 0; j < 8; j++) { const a = t + i * 9 + j, b = a + 9; index.push(a, b, a + 1, a + 1, b, b + 1) }
    }
    for (const side of [-1, 1]) for (let i = 0; i < TEETH; i++) {
      const t = pos.length / 3
      for (let corner = 0; corner < 4; corner++) { pos.push((i + 0.25 + 0.5 * lobe) / TEETH, side, 2); nor.push(lobe, corner, 0) }
      index.push(t, t + 1, t + 3, t + 1, t + 2, t + 3, t + 2, t, t + 3)
    }
  }
  tubeRings(steps(18), 7, 3, pos, nor, index)
  tubeRings([-1.05, -1, 1, 1.05], 8, 4, pos, nor, index)
  return shape({ position: [3, pos], normal: [3, nor] }, index)
}

// Sap roots: a bark tube and a flat pool under its foot, one per instance. position: (along or radius, angle, part); parts 11 root, 12 pool.
const ROOTS = 6
function rootGeometry() {
  const pos = [], nor = [], index = []
  tubeRings(steps(22), 7, 11, pos, nor, index)
  const t = pos.length / 3
  pos.push(0, 0, 12); nor.push(0, 0, 0)
  for (let j = 0; j < 10; j++) { pos.push(1, (j / 10) * 6.2832, 12); nor.push(0, 0, 0) }
  for (let j = 0; j < 10; j++) index.push(t, t + 1 + j, t + 1 + ((j + 1) % 10))
  return shape({ position: [3, pos], normal: [3, nor] }, index)
}

// Modes: 0 flowers on stems in a ring, 1 mark bullseye, 3 sap roots and 6 fear maw (each from its own geometry, swapped into this mesh), 4 bark plates, 5 parachute seeds.
const BLOOM_VERT = /* glsl */ `
  attribute vec4 aS; uniform vec3 uC, uHead, uFace;
  uniform float uT, uMode, uHit, uEnd, uSpan, uSize, uTall, uRad, uCount, uStem, uCup0, uCup1, uBend0, uBend1, uWid, uThick;
  varying vec4 vV; varying vec3 vP, vN;
  float ease(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
  const vec3 UP = vec3(0.0, 1.0, 0.0);
  vec3 gG, gQ, gK, gBase, gAx, gU, gW; float gGrow, gCup, gBend, gSz, gR0p;
  vec3 stemAt(float f) {
    f *= gGrow;
    float m = 1.0 - f; return m * m * gG + 2.0 * m * f * gQ + f * f * gK;
  }
  // The point at fraction s along a petal whose path bends by gBend radians per length.
  vec3 pet(float s, float a, float len) {
    float ad, rd;
    if (abs(gBend) < 0.01) { ad = cos(gCup) * s; rd = sin(gCup) * s; }
    else { ad = (sin(gCup) - sin(gCup - gBend * s)) / gBend; rd = (cos(gCup - gBend * s) - cos(gCup)) / gBend; }
    vec3 r = gU * cos(a) + gW * sin(a);
    return gBase + r * gR0p + gAx * ad * len + r * rd * len;
  }
  const float PI = 3.14159265;
  float cl(float t, float a, float b, float c, float d) { return ease((t - a) / (b - a)) - ease((t - c) / (d - c)); }
  // A curve pG-pQ-pK with a sideways wiggle; tubeAt walks its first gr of the way and sets the tube frame gN, gB.
  vec3 pG, pQ, pK, pWig, gN, gB; float pPh;
  vec3 path(float f) { float m = 1.0 - f; return m * m * pG + 2.0 * m * f * pQ + f * f * pK + pWig * sin(f * 9.0 + pPh) * sin(PI * f); }
  vec3 tubeAt(float f, float gr) {
    vec3 T = normalize(path(min(f + 0.01, 1.0) * gr) - path(max(f - 0.01, 0.0) * gr) + vec3(0.0, 1e-4, 0.0));
    vec3 rv = abs(T.y) < 0.9 ? UP : vec3(1.0, 0.0, 0.0);
    gN = normalize(cross(T, rv)); gB = cross(T, gN);
    return path(f * gr);
  }
  float bump(float f, float c) { float x = (f - c) / 0.04; return exp(-x * x); }
  float lobeW(float u) { return sin(PI * pow(0.16 + 0.84 * u, 0.9)); }
  void put(vec3 p) { vP = p; vN = UP; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }

  // The maw rears up behind the target, arches over it, opens, lunges at its head, snaps twice (closing at hit and hit+0.7) and draws back. The head hangs from the stem on a hinge barrel; lobes are rotated about it.
  void maw() {
    float part = position.z, a = position.x, b = position.y, lobe = normal.x, h = uHit, T = uT;
    float grow = ease(T / (0.8 * h)), gone = ease((T - uEnd) / 0.6), gr = grow * (1.0 - gone);
    float lg = ease((T - 0.55 * h) / (0.45 * h)) * (1.0 - gone);
    float snap = clamp(cl(T, h - 0.12, h + 0.05, h + 0.2, h + 0.5) + cl(T, h + 0.55, h + 0.7, h + 0.85, h + 1.15), 0.0, 1.0);
    float L = uSize * smoothstep(0.3, 1.0, grow) * (1.0 - gone), W = 0.55 * L;
    float th = mix(mix(0.1, 0.95, ease((T - 0.3 * h) / (0.45 * h))), 0.03, snap);
    th = mix(th, 0.1, gone);
    vec3 A = normalize(uFace * 0.8 - UP * 0.6), Hh = normalize(cross(A, UP)), Nn = cross(Hh, A);
    vec3 K = mix(uHead + UP * 0.5 * uSize - uFace * 0.25 * uSize, uHead - A * 0.5 * uSize, 0.8 * lg) + A * 0.1 * uSize * snap;
    pG = uC - uFace * uRad - UP * 0.05; pK = K; pQ = vec3(mix(pG.x, K.x, 0.3), uC.y + (K.y - uC.y) * 1.7, mix(pG.z, K.z, 0.3)); pWig = vec3(0.0); pPh = 0.0;
    vec3 H = path(gr), p;
    if (part < 2.5) {
      float sg = lobe < 0.5 ? 1.0 : -1.0;
      vec3 d = A * cos(th) + Nn * sg * sin(th), o = Nn * sg * cos(th) - A * sin(th);
      if (part < 1.5) {
        float u = a, v = b, v2 = v * v, u2 = u * u;
        float cup = 0.34 * L * (1.0 - v2) * sin(PI * (0.1 + 0.9 * u)), tk = 0.05 * L * (1.0 - v2 * v2) * (1.0 - u2 * u2 * u2);
        p = H + d * L * u + Hh * W * lobeW(u) * v + o * (part < 0.5 ? cup + tk : cup - tk);
        vV = vec4(6.0 + part, u, abs(v), lobe);
      } else {
        float ut = mix(0.12, 0.92, a), sd = b, c = normal.y, du = 0.045, lt = 0.27 * L * (0.6 + 0.4 * sin(PI * ut));
        vec3 e = H + d * L * ut + Hh * sd * W * lobeW(ut) * 0.96;
        if (c < 0.5) p = H + d * L * (ut - du) + Hh * sd * W * lobeW(ut - du) * 0.96;
        else if (c < 1.5) p = H + d * L * (ut + du) + Hh * sd * W * lobeW(ut + du) * 0.96;
        else if (c < 2.5) p = e - Hh * sd * 0.14 * W;
        else p = e - o * lt + d * 0.12 * lt - Hh * sd * 0.03 * W;
        vV = vec4(8.0, ut, 0.0, c);
      }
    } else if (part < 3.5) {
      vec3 P = tubeAt(a, gr);
      float r = uThick * mix(1.0, 0.62, a) * (1.0 + 0.7 * pow(1.0 - a, 8.0)) * smoothstep(0.0, 0.15, grow) * (1.0 - 0.6 * gone);
      p = P + (cos(b) * gN + sin(b) * gB) * r;
      vV = vec4(9.0, a, 0.0, 0.0);
    } else {
      float cap = abs(a) > 1.01 ? 0.0 : 1.0;
      p = H - A * 0.04 * L + Hh * a * 0.74 * W + (A * cos(b) + Nn * sin(b)) * 0.14 * L * cap;
      vV = vec4(10.0, a, b, 0.0);
    }
    put(p);
  }

  // Sap roots burst from a ring on the ground, arch over the target and dive back in on the far side; beads of sap swell on them and a thin pool spreads under each foot.
  void root() {
    float id = float(gl_InstanceID), f = position.x, b = position.y, part = position.z;
    float a0 = id * 6.28318 / uCount + 0.5 * aS.z, a1 = a0 + 3.14159 + (aS.y - 0.5) * 1.2, r0 = uRad * (0.9 + 0.25 * aS.x), r1 = uRad * (0.5 + 0.3 * aS.w);
    float grow = ease((uT - (uHit - 0.45) - aS.x * uSpan) / 0.6), gone = ease((uT - uEnd) / 0.5), gr = grow * (1.0 - gone);
    pG = uC + vec3(cos(a0), 0.0, sin(a0)) * r0 - UP * 0.06;
    vec3 E = uC + vec3(cos(a1), 0.0, sin(a1)) * r1 - UP * 0.06, side = normalize(vec3(pG.z - E.z, 0.0, E.x - pG.x));
    pK = E; pQ = 0.5 * (pG + E) + UP * uTall * (1.0 + 1.1 * aS.w) + side * (aS.y - 0.5) * r0;
    pWig = side * 0.07 * r0; pPh = aS.z * 6.28;
    vec3 p;
    if (part < 11.5) {
      float swell = ease((uT - uHit) / 0.9), bead = max(max(bump(f, 0.28 + 0.08 * aS.w), bump(f, 0.55 - 0.05 * aS.y)), bump(f, 0.8));
      float r = uThick * (1.35 - 0.95 * f) * (1.0 + 0.12 * sin(f * 26.0 + id * 2.0)) * (1.0 - 0.8 * smoothstep(0.88, 1.0, f)) * (1.0 + (0.9 + 0.8 * swell) * bead);
      p = tubeAt(f, gr) + (cos(b) * gN + sin(b) * gB) * r;
      vV = vec4(11.0, f, bead, aS.z);
    } else {
      float pr = uThick * 3.6 * (0.8 + 0.5 * aS.y) * ease((uT - uHit + 0.3) / 0.9) * (1.0 - gone), jag = 0.8 + 0.2 * sin(b * 3.0 + id * 2.0) + 0.12 * sin(b * 5.0 + id);
      vec3 pc = uC + (pG - uC) * 0.8;
      p = vec3(pc.x + cos(b) * pr * jag * f, uC.y + 0.025, pc.z + sin(b) * pr * jag * f);
      vV = vec4(12.0, f, 0.0, 0.0);
    }
    put(p);
  }

  void main() {
    float id = float(gl_InstanceID);
    if (id >= uCount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    if (uMode > 5.5) { maw(); return; }
    if (uMode > 2.5 && uMode < 3.5) { root(); return; }
    float f = id / max(uCount - 1.0, 1.0), kind = position.x, a0 = normal.x, along = normal.y, side = normal.z;
    float t0 = uT - uHit - aS.x * uSpan;
    float grow = ease(t0 / 0.5), open = ease((t0 - 0.15) / 0.55), gone = 1.0 - ease((uT - uEnd - aS.y * 0.25) / 0.5);
    float sz = uSize * (0.7 + 0.6 * aS.w) * grow * gone, tubeR = 0.0, spin = aS.z * 6.283;
    vec3 ax = UP, base = uC;
    gGrow = 1.0; gR0p = 0.0;
    gG = gQ = gK = uC;
    if (uMode < 0.5) {
      float a = id * 6.28318 / uCount + 0.3 * aS.z, rad = uRad * (0.85 + 0.3 * aS.y), h = uStem * (0.35 + 0.8 * aS.w);
      vec3 g = uC + vec3(cos(a) * rad, 0.0, sin(a) * rad), inward = normalize(vec3(uC.x - g.x, 0.0, uC.z - g.z));
      ax = normalize(UP * 0.95 + inward * 0.55 + vec3(sin(uT * 1.7 + id), 0.0, cos(uT * 1.3 + id)) * 0.04);
      gG = g - UP * 0.02; gK = g + UP * h; gQ = gK - ax * h * 0.45; gGrow = grow;
      tubeR = uThick * (0.6 + 0.8 * aS.w) * gone; sz *= smoothstep(0.6, 1.0, grow);
    } else if (uMode < 1.5) {
      vec3 mainAt = uHead + UP * (uTall * 0.35 + 0.05 * sin(uT * 3.0));
      float ang = uT * 2.2 + id * 1.047;
      base = id < 0.5 ? mainAt : mainAt + vec3(cos(ang) * uRad, 0.15 * sin(ang * 2.0), sin(ang) * uRad);
      if (id < 0.5) sz *= 2.4; else sz *= 0.6;
      ax = normalize(cameraPosition - base);
    } else if (uMode < 4.5) {
      float rise = ease((uT - uHit - id * uSpan) / 0.5);
      base = uC + UP * (uStem * id - (1.0 - rise) * uTall * 0.7);
      sz = uSize * (1.0 - 0.12 * id) * rise * gone; spin = id * 0.35; gR0p = uRad * (1.0 - 0.1 * id);
    } else {
      float fall = clamp(t0 / 1.7, 0.0, 1.0), a = aS.z * 6.283 + fall * 4.0, rad = uRad * (0.35 + 0.7 * aS.y) * (1.0 - 0.35 * fall);
      base = uC + vec3(cos(a) * rad, uTall * (1.7 - 1.65 * fall) * (0.8 + 0.3 * aS.w), sin(a) * rad);
      ax = normalize(UP + vec3(sin(uT * 2.0 + id), 0.0, cos(uT * 1.7 + id)) * 0.15);
      gK = base; gG = base - UP * sz * 3.0; gQ = mix(gG, gK, 0.5); tubeR = uThick * grow * gone; sz *= grow;
    }
    if (uMode < 0.5) base = stemAt(1.0);
    float cupBlend = uMode > 3.5 && uMode < 4.5 ? ease((uT - uHit) / 0.55) : open;
    gCup = mix(uCup0, uCup1, cupBlend); gBend = mix(uBend0, uBend1, cupBlend);
    if (uMode > 3.5 && uMode < 4.5) { float re = ease((uT - uEnd + 0.1) / 0.5); gCup = mix(gCup, uCup0, re); gBend = mix(gBend, uBend0, re); }
    gBase = base; gAx = ax; gSz = sz;
    gU = normalize(cross(ax, abs(ax.y) < 0.95 ? UP : vec3(1.0, 0.0, 0.0))); gW = cross(ax, gU);
    vec3 p; vN = UP;
    if (kind > 4.5) {
      float ff = position.y, e = 0.01;
      vec3 P = stemAt(ff), T = normalize(stemAt(min(ff + e, 1.0)) - stemAt(max(ff - e, 0.0)) + vec3(0.0, 1e-4, 0.0));
      vec3 rv = abs(T.y) < 0.9 ? UP : vec3(1.0, 0.0, 0.0), N = normalize(cross(T, rv)), B = cross(T, N), ro = cos(a0) * N + sin(a0) * B;
      vec3 dd = normalize(ro + T * 0.5 + UP * 0.2), sd = normalize(cross(dd, T));
      float L = (uMode < 0.5 ? 0.55 * uSize : 0.0) * grow * gone * (0.8 + 0.4 * aS.w);
      p = P + dd * L * along - UP * 0.3 * L * along * along + sd * side * 0.5 * L * sin(3.14159 * min(along * 0.9 + 0.1, 1.0));
      vN = UP;
    } else if (kind > 1.5 && kind < 2.5) {
      float e = 0.01, ff = along;
      vec3 P = stemAt(ff), T = normalize(stemAt(min(ff + e, 1.0)) - stemAt(max(ff - e, 0.0)) + vec3(0.0, 1e-4, 0.0));
      vec3 rv = abs(T.y) < 0.9 ? UP : vec3(1.0, 0.0, 0.0), N = normalize(cross(T, rv)), B = cross(T, N);
      float r = tubeR * mix(1.0, 0.5, ff);
      vec3 rad = cos(a0) * N + sin(a0) * B;
      p = P + rad * r; vN = rad;
    } else {
      float a = a0 + spin, len = (kind > 0.5 ? 0.3 : 1.0) * sz;
      float c = kind > 0.5 ? 1.55 : gCup;
      float wid = (kind > 0.5 ? 0.22 : 0.5 * uWid) * sz * sin(3.14159 * min(along * 0.95 + 0.05, 1.0)) * (1.0 + 0.3 * along);
      vec3 tang = -gU * sin(a) + gW * cos(a);
      if (kind > 0.5) { vec3 d = gAx * cos(c) + (gU * cos(a) + gW * sin(a)) * sin(c); p = gBase + d * len * along + tang * side * wid + gAx * 0.25 * sz; }
      else p = pet(along, a, len) + tang * side * wid;
    }
    vP = p; vV = vec4(kind, along, aS.z, abs(side));
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`
const BLOOM_FRAG = /* glsl */ `
  uniform vec3 uSun, uCa, uCb, uCc, uCd, uCs, uCe; uniform float uEdgeW; varying vec4 vV; varying vec3 vP, vN;
  ${NOISE}
  // The maw (parts 6 to 10) and the roots (11, 12).
  vec3 wild(vec3 n, vec3 v) {
    float k = vV.x - 6.0, lit = dot(n, uSun) * 0.5 + 0.5, cel = smoothstep(0.35, 0.5, lit) * 0.5 + smoothstep(0.7, 0.8, lit) * 0.5;
    float spec = pow(max(dot(n, normalize(uSun + v)), 0.0), 36.0);
    if (k < 0.5) {
      vec3 c = mix(vec3(0.05, 0.17, 0.09), vec3(0.24, 0.43, 0.15), cel);
      c = mix(c, vec3(0.42, 0.1, 0.13) * (0.7 + 0.5 * cel), smoothstep(0.55, 0.75, vn(vec2(vV.y * 5.0, vV.z * 4.0 + vV.w * 9.0))) * 0.8);
      c *= 1.0 - 0.35 * step(0.82, fract(vV.y * 5.0 + vV.z * 1.5));
      return mix(c, vec3(0.68, 0.72, 0.28), smoothstep(0.85, 1.0, vV.z) * 0.7);
    }
    if (k < 1.5) {
      vec3 c = mix(vec3(0.62, 0.05, 0.14), vec3(0.86, 0.22, 0.27), cel * 0.8);
      c = mix(vec3(0.1, 0.0, 0.05), c, smoothstep(0.05, 0.55, vV.y));
      c = mix(c, vec3(1.0, 0.5, 0.35), smoothstep(0.82, 1.0, max(vV.z, vV.y)) * 0.45);
      return c + vec3(1.0, 0.85, 0.8) * spec * 0.6;
    }
    if (k < 2.5) return vec3(0.98, 0.94, 0.8) * (0.65 + 0.4 * cel) * (0.8 + 0.2 * step(2.5, vV.w));
    if (k < 3.5) return mix(vec3(0.06, 0.2, 0.09), vec3(0.27, 0.46, 0.16), cel) * (0.9 + 0.1 * sin(vV.y * 60.0));
    if (k < 4.5) return mix(vec3(0.04, 0.15, 0.07), vec3(0.18, 0.35, 0.12), cel) * (0.8 + 0.2 * step(0.5, fract(vV.y * 6.0)));
    if (k < 5.5) {
      vec3 c = uCs * (1.0 + 0.8 * cel) * (0.85 + 0.15 * sin(vV.y * 80.0 + vV.w * 20.0));
      return mix(c, uCe * (0.75 + 0.35 * cel) + vec3(1.0, 0.95, 0.7) * spec * 0.8, smoothstep(0.35, 0.7, vV.z));
    }
    return mix(uCe * 0.45, uCe * 0.95, smoothstep(0.9, 0.0, vV.y)) + vec3(1.0, 0.95, 0.7) * spec * 0.7;
  }
  void main() {
    if (vV.x > 5.5) {
      vec3 n = normalize(cross(dFdx(vP), dFdy(vP))), v = normalize(cameraPosition - vP);
      if (dot(n, v) < 0.0) n = -n;
      gl_FragColor = vec4(wild(n, v), 1.0);
      return;
    }
    vec3 n = vV.x > 1.5 && vV.x < 2.5 ? normalize(vN) : normalize(cross(dFdx(vP), dFdy(vP))); if (dot(n, cameraPosition - vP) < 0.0 && (vV.x < 1.5 || vV.x > 4.5)) n = -n;
    float lit = dot(n, uSun) * 0.5 + 0.5, cel = smoothstep(0.35, 0.5, lit) * 0.5 + smoothstep(0.7, 0.8, lit) * 0.5;
    vec3 c;
    if (vV.x > 4.5) c = mix(vec3(0.05, 0.32, 0.08), vec3(0.3, 0.75, 0.14), cel) + vec3(0.3, 0.5, 0.05) * smoothstep(0.8, 1.0, vV.y) * 0.4;
    else if (vV.x > 1.5) {
      c = uCs * (0.7 + 0.5 * cel) + vec3(0.25, 0.4, 0.05) * pow(1.0 - max(0.0, dot(n, normalize(cameraPosition - vP))), 2.5) * 0.6;
    }
    else if (vV.x > 0.5) c = uCc * (0.8 + 0.3 * cel);
    else {
      c = mix(mix(uCa, uCb, vV.y), mix(uCd, uCb, vV.y), step(0.6, vV.z));
      c *= 0.65 + 0.5 * cel;
      if (uEdgeW > 0.001) {
        c *= 1.0 - 0.25 * step(0.5, fract(vV.w * 2.5 + vV.y * 0.0));
        c = mix(c, uCe * (0.75 + 0.35 * cel), max(smoothstep(1.0 - uEdgeW, 1.0, vV.w), smoothstep(0.9, 1.0, vV.y)));
      } else {
        c = mix(c, vec3(1.0, 0.95, 0.8), smoothstep(0.7, 1.0, vV.y) * 0.55);
        c = mix(c, c * 0.55, smoothstep(0.75, 1.0, vV.w) * 0.8);
      }
    }
    gl_FragColor = vec4(c, 1.0);
  }`

// Motes are camera-facing cards. Modes: 0 a cloud of round grains swirling about uB, 2 tumbling petals climbing about uB in three spiral strands.
const MOTE_VERT = /* glsl */ `
  attribute vec4 aS; uniform vec3 uB; uniform float uT, uHit, uSize, uRad, uTall, uCount, uGone, uMode, uSpan, uHaze;
  varying vec2 vQ; varying float vF, vH; varying vec4 vBall;
  float ease(float x) { x = clamp(x, 0.0, 1.0); return x * x * (3.0 - 2.0 * x); }
  void main() {
    float id = float(gl_InstanceID);
    if (id >= uCount) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    float r = uSize * (0.4 + 1.6 * aS.w * aS.w), t0 = uT - uHit - aS.x * uSpan;
    vec3 c;
    if (uMode > 1.5) {
      float rise = clamp(t0 / 1.3, 0.0, 1.0), ang = (floor(mod(id, 3.0)) + 0.35 * aS.z) * 2.0944 + rise * 6.5, rr = uRad * (0.8 + 0.3 * aS.y) * (1.0 - 0.3 * rise);
      c = uB + vec3(cos(ang) * rr, rise * uTall * 1.7 + uSize * (aS.y - 0.5), sin(ang) * rr);
      r = uSize * (0.75 + 0.6 * aS.w) * sin(3.14159 * rise);
    } else {
      float grow = ease(t0 / 0.4), ph = aS.x * 6.283 + uT * (0.35 + 0.6 * aS.z) * (aS.y > 0.5 ? 1.0 : -1.0), lat = (aS.z - 0.5) * 2.4, rr = uRad * (0.15 + aS.y * aS.y) * grow * (1.0 + 0.25 * t0);
      c = uB + rr * vec3(cos(lat) * cos(ph), 0.7 * sin(lat), cos(lat) * sin(ph)) + vec3(0.0, uRad * (0.1 * sin(uT * 1.3 + id * 0.7) + 0.06 * t0), 0.0);
      r *= grow;
      if (id < uHaze) { c = uB + uRad * 0.75 * sqrt(aS.y) * vec3(cos(ph), 0.7 * sin(lat), sin(ph)) + vec3(0.0, uRad * 0.05 * t0, 0.0); r = uRad * (0.36 + 0.3 * aS.w) * grow * (1.0 + 0.1 * sin(uT * 2.0 + id)); }
    }
    r *= 1.0 - ease(uGone);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vQ = position.xy; vF = fract(aS.x * 13.7 + aS.z * 5.3); vH = id < uHaze ? 1.0 : uMode > 1.5 ? -1.0 : 0.0; vBall = vec4((viewMatrix * vec4(c, 1.0)).xyz, r);
    vec2 q = position.xy;
    if (vH < 0.0) { float a = aS.w * 6.283 + uT * (1.5 + 2.0 * aS.y), k = 0.35 + 0.65 * abs(cos(uT * (2.0 + 2.5 * aS.z) + id)); q = vec2(q.x * k * cos(a) - q.y * sin(a), q.x * k * sin(a) + q.y * cos(a)); }
    gl_Position = projectionMatrix * viewMatrix * vec4(c + (right * q.x + up * q.y) * r, 1.0);
  }`
const MOTE_FRAG = /* glsl */ `
  uniform vec3 uCa, uCb, uCc, uSun; uniform mat4 projectionMatrix; uniform float uTime, uGone; varying vec2 vQ; varying float vF, vH; varying vec4 vBall;
  ${NOISE}
  // Haze puffs (vH) are cards shaded and depth-tested as frayed balls; the grains are gold discs, a few of them dark; petals (vH < 0) are notched teardrops.
  void main() {
    float d = length(vQ);
    if (vH > 0.5) {
      float fine = 0.6 * vn(vQ * 4.0 + vF * 31.0 + vec2(uTime * 0.2, -uTime * 0.13)) + 0.4 * vn(vQ * 13.0 - vF * 23.0 + uTime * 0.3), edge = 0.8 + (fine - 0.5) * 0.8;
      if (d > edge || fine < uGone * 1.1 - 0.05) discard;
      float z = sqrt(max(0.0, 1.0 - (d * d) / (edge * edge)));
      vec4 cl = projectionMatrix * vec4(vBall.xyz + vec3(vQ, z * 0.7) * vBall.w, 1.0);
      gl_FragDepth = (cl.z / cl.w) * 0.5 + 0.5;
      float l = 0.6 * dot(vQ.x / edge * vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) + vQ.y / edge * vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) + z * vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]), uSun) + 0.4 * vQ.y + (fine - 0.5) * 1.1;
      gl_FragColor = vec4(mix(mix(vec3(0.42, 0.27, 0.05), vec3(0.78, 0.56, 0.12), smoothstep(-0.35, 0.15, l)), vec3(0.97, 0.84, 0.4), smoothstep(0.2, 0.8, l)), 1.0);
      return;
    }
    gl_FragDepth = gl_FragCoord.z;
    if (vH < -0.5) {
      float u = vQ.y * 0.5 + 0.5, w = 0.72 * sin(3.14159 * pow(u, 1.5)), x = abs(vQ.x);
      if (x > w || u > 0.84 + 0.5 * x) discard;
      vec3 p = vF < 0.45 ? uCa : vF < 0.75 ? uCb : uCc;
      p = mix(p * 0.6, p, smoothstep(0.0, 0.5, u)) * (1.0 - 0.3 * smoothstep(0.07, 0.0, x) * (1.0 - u));
      gl_FragColor = vec4(mix(p, vec3(1.0), 0.45 * smoothstep(0.5, 0.0, x / w) * u), 1.0);
      return;
    }
    if (d > 1.0) discard;
    bool dark = vF > 0.88;
    vec3 c = mix(dark ? vec3(0.48, 0.26, 0.04) : uCb, dark ? vec3(0.29, 0.15, 0.02) : uCa, smoothstep(0.55, 1.0, d));
    c = mix(c, uCc, smoothstep(0.45, 0.0, length(vQ - vec2(-0.3, 0.3))) * (dark ? 0.2 : 0.8));
    gl_FragColor = vec4(c, 1.0);
  }`

/** Flowers, roots, a maw, plates and motes for the hinders and wards. A plan fills the uniforms for one move, names the blooms geometry (`geo`) and returns its timing. */
function bloomer(kit, plan) {
  const p = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Vector3(), head = new THREE.Vector3(), mc = new THREE.Vector3()
  const FLOWERS = 24, MOTES = 180
  const col = () => ({ value: new THREE.Color() })
  const fu = { uC: { value: c }, uFace: { value: new THREE.Vector3() }, uHead: { value: head }, uCa: col(), uCb: col(), uCc: col(), uCd: col(), uCs: col(), uCe: col() }
  for (const n of ['uT', 'uMode', 'uHit', 'uEnd', 'uSpan', 'uSize', 'uTall', 'uRad', 'uCount', 'uStem', 'uCup0', 'uCup1', 'uBend0', 'uBend1', 'uWid', 'uThick', 'uEdgeW']) fu[n] = { value: 0 }
  const pu = { uB: { value: mc }, uCa: col(), uCb: col(), uCc: col() }
  for (const n of ['uT', 'uHit', 'uSize', 'uRad', 'uTall', 'uCount', 'uGone', 'uMode', 'uSpan', 'uHaze']) pu[n] = { value: 0 }
  const quad = shape({ position: [3, [-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]] }, [0, 1, 2, 1, 3, 2])
  const shapes = { flowers: instanced(flowerGeometry(), FLOWERS), roots: instanced(rootGeometry(), ROOTS), maw: instanced(mawGeometry(), 1) }
  const blooms = fxMesh(kit, 'blooms', shapes.flowers, { uniforms: fu, vertexShader: BLOOM_VERT, fragmentShader: BLOOM_FRAG })
  let end, hitAt, burst, burstColors, burstWho
  const burstAt = new THREE.Vector3()
  return {
    meshes: [
      blooms,
      fxMesh(kit, 'motes', instanced(quad, MOTES), { uniforms: pu, vertexShader: MOTE_VERT, fragmentShader: MOTE_FRAG }),
    ],
    sounds: null,
    play({ move, from, to, miss }) {
      const plot = plan(move, from, to, miss), who = plot.who
      this.sounds = [plot.sound, null]
      fu.uFace.value.set(plot.face.x, 0, plot.face.z)
      c.set(who.x, who.y, who.z); head.copy(who.heart); head.y = who.y + who.tall
      const f = plot.flowers, m = plot.motes
      blooms.geometry = shapes[f.geo]
      fu.uMode.value = f.mode; fu.uHit.value = plot.hit; fu.uEnd.value = plot.hit + plot.hold; fu.uSpan.value = f.span; fu.uSize.value = f.size; fu.uTall.value = who.tall; fu.uRad.value = f.rad
      fu.uCount.value = f.count; fu.uStem.value = f.stem; fu.uCup0.value = f.cup0; fu.uCup1.value = f.cup1; fu.uBend0.value = f.bend0; fu.uBend1.value = f.bend1; fu.uWid.value = f.wid; fu.uThick.value = f.thick; fu.uEdgeW.value = f.edge
      fu.uCa.value.set(f.colors[0]); fu.uCb.value.set(f.colors[1]); fu.uCc.value.set(f.colors[2]); fu.uCd.value.set(f.colors[3]); fu.uCs.value.set(f.stemC); fu.uCe.value.set(f.edgeC)
      pu.uMode.value = m.mode; pu.uHit.value = plot.hit; pu.uSpan.value = m.span; pu.uSize.value = m.size; pu.uTall.value = who.tall * m.flat; pu.uRad.value = m.rad; pu.uCount.value = m.count; pu.uHaze.value = m.haze; pu.uGone.value = 0
      pu.uCa.value.set(m.colors[0]); pu.uCb.value.set(m.colors[1]); pu.uCc.value.set(m.colors[2])
      mc.copy(m.head ? head : c)
      end = plot.hit + plot.hold
      burst = false; burstColors = plot.burst; burstWho = who
      burstAt.copy(who.heart)
      hitAt = plot.hit
      return { hit: plot.hit, done: plot.hit + plot.hold + 0.8 }
    },
    update(t) {
      fu.uT.value = pu.uT.value = t
      pu.uGone.value = Math.max(0, (t - end - 0.1) / 0.6)
      if (!burst && t > hitAt) {
        burst = true
        for (let n = 0; n < 36; n++) kit.shard(p.set(burstAt.x + (Math.random() - 0.5) * burstWho.size, burstAt.y + (Math.random() - 0.5) * burstWho.tall, burstAt.z + (Math.random() - 0.5) * burstWho.size), v.set((Math.random() - 0.5) * 1.6, 0.4 + Math.random(), (Math.random() - 0.5) * 1.6), { g: 0.3, life: 0.7 + 0.5 * Math.random(), size: 0.025 + 0.035 * Math.random(), color: burstColors[n % burstColors.length] })
      }
      return t < end + 0.8
    },
  }
}

const FLOWER = { geo: 'flowers', mode: 0, count: 0, span: 0.1, size: 0, rad: 0, stem: 0, thick: 0, cup0: 1, cup1: 1, bend0: 0, bend1: 0, wid: 1, edge: 0, colors: [0, 0, 0, 0], stemC: 0x1b5a1e, edgeC: 0xffffff }
const MOTE = { mode: 0, count: 0, haze: 0, span: 0.2, size: 0, rad: 0, flat: 1, head: false, colors: [0, 0, 0] }

// Each look takes the one affected (`who`) and its flower scale `s`; sizes track the body's height `T`, so a flower stays a fraction of its creature.
const TONES = {
  blind: (who, s, T) => ({ sound: 'floraPuff', hold: 1.1, burst: [0xe39a10, 0xffc83a, 0x8a4a08], flowers: FLOWER,
    motes: { ...MOTE, mode: 0, count: 150, haze: 36, span: 0.25, size: 0.022 * s, rad: Math.max(0.6, 0.4 * T + 0.16), head: true, colors: [0xcead50, 0xf2da7a, 0xfff8d0] } }),
  mark: (who, s) => ({ sound: 'floraChime', hold: 1.2, burst: [0xe0287a, 0xffd21a], motes: MOTE,
    flowers: { ...FLOWER, mode: 1, count: 7, span: 0.15, size: 0.22 * s, rad: 0.45 * s, cup0: 1.5, cup1: 1.5, wid: 1.1, colors: [0x7a0f4a, 0xff3c9a, 0xffd21a, 0xc81f2a] } }),
  root: (who, s, T) => ({ sound: 'floraGrow', hit: 0.6, hold: 1.3, burst: [0x5a3a1e, 0x8a6a2a, 0xe3a820], motes: MOTE,
    flowers: { ...FLOWER, geo: 'roots', mode: 3, count: ROOTS, span: 0.3, rad: 0.45 * who.long + 0.3 * T + 0.15, thick: Math.max(0.07, 0.11 * T), stemC: 0x6e4e28, edgeC: 0xd8b038 } }),
  fear: (who) => { const L = Math.min(2.6, Math.max(1.1, 1.2 * who.tall)); return { sound: 'floraShriek', hit: 0.9, hold: 1.0, burst: [0x7a0f2a, 0xff3c4a, 0x2a0a3a], motes: MOTE,
    flowers: { ...FLOWER, geo: 'maw', mode: 6, count: 1, size: L, rad: 0.55 * who.long + 0.25 * L, thick: 0.085 * L } } },
  sleep: (who, s, T) => ({ sound: 'floraDrowse', hold: 1.7, burst: [0xb9a0ff, 0xe8dcff], motes: MOTE,
    flowers: { ...FLOWER, mode: 5, count: 30, span: 0.8, size: 0.13 * T, rad: 0.4 * T + 0.2, thick: 0.005, cup0: 1.8, cup1: 1.8, wid: 1.1, colors: [0x9a82e0, 0xd8c8ff, 0xffffff, 0xf2eaff], stemC: 0xd8ccff } }),
}

const bloomPlan = (tone, who, other) => {
  const T = Math.max(who.tall, 0.4), s = 0.6 + 0.9 * Math.max(who.tall, 0.3), look = tone(who, s, T)
  return { who, face: new THREE.Vector3(other.x - who.x, 0, other.z - who.z).normalize(), hit: look.hit ?? 0.5, ...look }
}

/** The five hindrances share two meshes; move.effect picks which one plays. */
function hinder(kit) {
  return bloomer(kit, (move, from, to) => {
    const tone = TONES[move.effect]
    if (!tone) throw new Error(`Flora hinder has no look for effect ${move.effect}`)
    return bloomPlan(tone, to, from)
  })
}

// Mend and overgrow are one effect at two scales: a ring of tilted blossoms on leafy stems clear of the body, with petals spiralling up round it.
const bouquet = (who, o) => {
  const T = Math.max(who.tall, 0.4)
  return { sound: 'floraBloom', hold: o.hold, burst: o.burst,
    flowers: { ...FLOWER, mode: 0, count: o.count, span: 0.5, size: o.size * T, rad: 0.55 * who.long + 0.25 * T + 0.15, stem: o.stem * T, thick: o.thick * T, cup0: 0.3, cup1: 1.25, colors: o.colors },
    motes: { ...MOTE, mode: 2, count: o.motes, span: 0.9, size: o.mote * T, rad: 0.5 * T + 0.55 * who.long, colors: o.petals } }
}

const WARDS = {
  shield: (who) => { const U = Math.max(who.tall, who.long * 0.8); return { sound: 'floraBark', hold: 1.4, burst: [0x5a3a1e, 0x3fae3a, 0xf2c43a], motes: MOTE,
    flowers: { ...FLOWER, mode: 4, count: 3, span: 0.12, size: 0.8 * U, rad: 0.4 * U, stem: 0.1 * U, cup0: 1.15, cup1: 0.5, bend0: 0.2, bend1: 1.8, wid: 0.9, edge: 0.28, colors: [0x5a3a1a, 0xa0703a, 0, 0x7a4a24], edgeC: 0x9be03a } } },
  mend: (who) => bouquet(who, { count: 8, size: 0.38, stem: 0.8, thick: 0.04, motes: 90, mote: 0.12, hold: 1.5, burst: [0xffd21a, 0xffffff, 0xff7ab4], colors: [0xe0287a, 0xff9ac8, 0xffd21a, 0xffe45a], petals: [0xff4a9a, 0xffe6f0, 0xffd21a] }),
  overgrow: (who) => bouquet(who, { count: 9, size: 0.5, stem: 1.05, thick: 0.045, motes: 130, mote: 0.14, hold: 1.9, burst: [0xffd21a, 0xff5a3a, 0xe0287a, 0x6fd23a], colors: [0xff6a1a, 0xffd21a, 0xe0287a, 0xff3c8a], petals: [0xff6a1a, 0xffe9a0, 0xa6e03a] }),
}

function ward(kit) {
  return bloomer(kit, (move, from, to) => {
    const tone = move.effect === 'shield' ? WARDS.shield : move.name === 'overgrow' ? WARDS.overgrow : WARDS.mend
    return bloomPlan((who) => ({ motes: MOTE, ...tone(who) }), from, to)
  })
}

export const sounds = {
  floraRustle: [1.4, () => { const n = hiss(); return (t) => Math.min(1, t * 12) * Math.min(1, (1.4 - t) * 4) * 0.6 * n(1500 + 2500 * Math.sin(t * 9) ** 2) }],
  floraDrift: [1.6, () => { const n = hiss(), t1 = tone(); return (t) => Math.min(1, t * 4) * Math.min(1, (1.6 - t) * 2) * (0.35 * n(2500 + 1500 * Math.sin(t * 5)) + 0.15 * t1(900 + 200 * Math.sin(t * 6))) }],
  floraPuff: [1.2, () => { const n = hiss(), low = hiss(); return (t) => Math.min(1, t * 80) * (0.8 * n(1200 * Math.exp(-t * 3) + 200) * Math.exp(-t * 3) + 0.9 * low(90) * Math.exp(-t * 9)) }],
  floraShriek: [1.2, () => { const n = hiss(), t1 = tone(); return (t) => Math.min(1, t * 40) * Math.min(1, (1.2 - t) * 5) * (0.25 * t1(900 + 700 * Math.sin(t * 20) + 600 * t) + 0.3 * n(3000 + 800 * Math.sin(t * 30))) }],
  floraDrowse: [1.8, () => { const n = hiss(), t1 = tone(); return (t) => Math.sin(Math.PI * t / 1.8) ** 2 * (0.3 * n(500 - 250 * t) + 0.2 * t1(220 - 60 * t)) }],
  floraGrow: [1.6, () => { const n = hiss(), low = hiss(); return (t) => Math.min(1, t * 6) * Math.min(1, (1.6 - t) * 4) * (0.4 * n(700 + 500 * Math.sin(t * 14) ** 2) + 0.4 * low(120) * (0.5 + 0.5 * Math.sin(t * 22))) }],
  floraChime: [1.2, () => { const t1 = tone(), t2 = tone(); return (t) => Math.min(1, t * 200) * Math.exp(-t * 3.2) * (0.35 * t1(1320) + 0.25 * t2(1980)) }],
  floraBark: [1.4, () => { const n = hiss(), low = tone(); return (t) => Math.min(1, t * 20) * Math.min(1, (1.4 - t) * 5) * (0.5 * n(400 + 700 * Math.min(1, t * 1.5)) * Math.min(1, t * 3) + 0.3 * low(70 + 40 * t)) }],
  floraBloom: [1.6, () => { const t1 = tone(), t2 = tone(), n = hiss(); return (t) => Math.min(1, t * 10) * Math.min(1, (1.6 - t) * 4) * (0.25 * t1(500 + 500 * t) + 0.2 * t2(750 + 750 * t) + 0.15 * n(4000)) }],
  floraLash: [1.2, () => { const n = hiss(), low = hiss(); return (t) => Math.min(1, t * 60) * (0.9 * n(3000 * Math.exp(-t * 5) + 300) * Math.exp(-t * 5) + 0.9 * low(110) * Math.exp(-t * 8)) }],
}

export default (kit) => {
  const blow = vines(kit)
  return { strike: blow, afflict: drift(kit), hinder: hinder(kit), ward: ward(kit) }
}
