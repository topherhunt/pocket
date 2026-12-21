// Sinew, the element of body and muscle: jaws that snap shut, long bone-white claw slashes, a ram's head charging, thrown mud and a mud mask, paw prints, talons, a roar of dark crescents, a ribcage of bone plates, fibre ribbons. Bone ivory, dark red-brown and dusty tan; amber only as an accent.
import THREE from '../../three-instance.js'
import { RATE, bell, hiss, tone } from '../synth.js'
import { LIE, NOISE, TRACK, Lie, Track, fxMesh, shape } from './kit.js'

// --- geometry -----------------------------------------------------------------------------------------------------------
// Every vertex carries info = (part, material, along, across) and slot = four numbers the part's own shader reads. A grid wraps round (a tube) or stays open (a sheet).
const geo = () => ({ pos: [], info: [], slot: [], index: [] })
function grid(g, n, m, at, wrap = false) {
  const base = g.pos.length / 3, cols = wrap ? m : m + 1
  for (let i = 0; i <= n; i++) for (let j = 0; j < cols; j++) {
    const v = (j / m) * 2 - 1, [x, y, z, part, mat, s0 = 0, s1 = 0, s2 = 0, s3 = 0] = at(i / n, v)
    g.pos.push(x, y, z); g.info.push(part, mat, i / n, v); g.slot.push(s0, s1, s2, s3)
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = base + i * cols + j, b = a + cols, a1 = base + i * cols + ((j + 1) % cols), b1 = a1 + cols; g.index.push(a, b, a1, a1, b, b1) }
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
/** A tube along `point(k)` of radius `radius(k)`, closed at the far end by its own taper. With `anchor(k)` the positions are offsets from the anchor and the slot is the anchor. */
function tube(g, point, radius, n, sides, part, mat, slot = [], ref = [0, 0, 1], anchor) {
  grid(g, n, sides, (k, v) => {
    const p = anchor ? sub(point(k), anchor(k)) : point(k), t = unit(sub(point(Math.min(1, k + 0.02)), point(Math.max(0, k - 0.02)))), u = unit(cross(t, ref)), w = cross(t, u), a = Math.PI * v, r = radius(k)
    return [p[0] + r * (Math.cos(a) * u[0] + Math.sin(a) * w[0]), p[1] + r * (Math.cos(a) * u[1] + Math.sin(a) * w[1]), p[2] + r * (Math.cos(a) * u[2] + Math.sin(a) * w[2]), part, mat, ...(anchor ? anchor(k) : slot)]
  }, true)
}
const finish = (g) => { const s = shape({ position: [3, g.pos], info: [4, g.info], slot: [4, g.slot] }, g.index); s.computeVertexNormals(); return s }


// Jaws, drawn in a plane facing her: an upper and a lower toothed arch that meet at the corners, so open they frame the target. Position is the offset from the arch's centre line and slot = (x, h, z, side), the arch point at full gape; the lower is the upper mirrored.
const JAW_END = 1.9, JAW_TEETH = 13
const arch = (th) => [Math.sin(th), (Math.cos(th) - Math.cos(JAW_END)) / (1 - Math.cos(JAW_END)), -0.35 * Math.sin(th) ** 2]
function jaw(g, side) {
  const span = JAW_END - 0.16, step = (2 * span) / (JAW_TEETH - 1), at = (k) => arch(-JAW_END + 2 * JAW_END * k)
  tube(g, at, (k) => 0.09 * (1 - 0.4 * (2 * k - 1) ** 2), 24, 5, 0, 0, [], [0, 0, 1], (k) => [...at(k), side])
  for (let i = 0; i < JAW_TEETH - (side < 0 ? 1 : 0); i++) {
    const th = -span + (i + (side < 0 ? 0.5 : 0)) * step, b = arch(th), len = (0.3 + 0.5 * Math.exp(-(((Math.abs(th) - 1.35) / 0.4) ** 2))) * (side < 0 ? 0.92 : 1), dx = Math.sign(b[0])
    tube(g, (k) => [b[0] - dx * 0.3 * len * k * k - 0.15 * b[0] * len * k, b[1] - len * k, b[2] + 0.05 * len * k], (k) => (0.22 * len + 0.02) * (1 - k) ** 0.85 + 0.002, 3, 4, 0, 1, [], [0, 0, 1], () => [...b, side])
  }
}

// A rake: four slash ribbons per set, two sets so a second rake can cross the first. The shader lays each along its slash.
function claws(g) {
  for (let set = 0; set < 2; set++) for (let c = 0; c < 4; c++) grid(g, 16, 2, (k, v) => [k, v, 0, 1, 0, set, c])
}

// A charging head, nose toward +x: a wedge skull lofted from sections (x, half width, half height, centre height), brow ridges, glowing eyes, two ram horns curling back and round (material 1), and a mane of torn dust trailing behind (material 2). One per head, so a rampage can send three.
const SKULL = [[-0.7, 0, 0, 0.3], [-0.55, 0.3, 0.3, 0.36], [-0.2, 0.43, 0.47, 0.4], [0.2, 0.34, 0.4, 0.3], [0.52, 0.22, 0.22, 0.12], [0.8, 0.19, 0.17, 0.03], [0.92, 0.1, 0.1, 0.02], [0.96, 0, 0, 0.02]]
const HORN = [[0.0, 0.6, 0.3], [-0.25, 0.74, 0.58], [-0.52, 0.56, 0.82], [-0.46, 0.22, 0.94], [-0.12, 0.04, 0.82], [0.12, 0.14, 0.6]]
const MANE = 6
const skullCurves = () => [new THREE.CatmullRomCurve3(SKULL.map(([x, w, h]) => new THREE.Vector3(x, w, h))), new THREE.CatmullRomCurve3(SKULL.map(([x, , , c]) => new THREE.Vector3(x, c, 0)))]
/** Skull wedge; slot.x = head id. */
function skullGrid(g, part, h) {
  const [sec, mid] = skullCurves()
  grid(g, 12, 8, (k, v) => {
    const s = sec.getPoint(k), m = mid.getPoint(k), a = Math.PI * v, ca = Math.cos(a)
    return [s.x, m.y + s.z * (ca < 0 ? 0.78 : 1) * ca, s.y * Math.sin(a), part, 0, h]
  }, true)
}
/** Two ram horns (material 1), brow ridges and glowing eyes (material 3). */
function crown(g, part, h) {
  for (const side of [-1, 1]) {
    const horn = new THREE.CatmullRomCurve3(HORN.map(([x, y, z]) => new THREE.Vector3(x, y, z * side)))
    tube(g, (k) => horn.getPoint(k).toArray(), (k) => 0.17 * (1 - k) ** 0.75 + 0.02, 10, 5, part, 1, [h])
    tube(g, (k) => [0.02 + 0.5 * k, 0.8 - 0.14 * k, side * (0.1 + 0.28 * Math.sin(k * 1.5))], (k) => 0.075 * (1 - k * 0.5), 3, 4, part, 0, [h])
    grid(g, 3, 4, (k, v) => { const a = Math.PI * k, b = Math.PI * v; return [0.38 + 0.075 * Math.cos(a), 0.47 + 0.075 * Math.sin(a) * Math.cos(b), side * 0.27 + 0.075 * Math.sin(a) * Math.sin(b), part, 3, h] }, true)
  }
}
function charge(g) {
  for (let h = 0; h < 3; h++) {
    skullGrid(g, 2, h)
    crown(g, 2, h)
    for (let m = 0; m < MANE; m++) {
      const f = m / (MANE - 1) - 0.5, y = 0.5 + 0.34 * Math.sin(m * 2.3), len = 1.7 + 1.3 * ((m * 5) % 8) / 8
      tube(g, (k) => [-0.5 - len * k, y + 0.12 * k + 0.12 * Math.sin(k * 5 + m), f * 1.0 * (1 + 0.8 * k)], (k) => 0.16 * (1 - k) ** 0.7 + 0.01, 4, 3, 2, 2, [h, m])
    }
  }
}

function blowGeometry() {
  const g = geo()
  jaw(g, 1); jaw(g, -1); claws(g); charge(g)
  return finish(g)
}


// The hit: a spark star facing her, spikes thrown out of the spot, and a crown of dust lying on the ground.
const SPIKES = 14, TEETH_RING = 24
function impactGeometry() {
  const g = geo(), tri = (a, b, c) => g.index.push(a, b, c)
  g.pos.push(0, 0, 0); g.info.push(0, 0, 0, 0); g.slot.push(0, 0, 0, 0)
  for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = i % 2 ? 0.34 : [1, 0.8, 0.92, 0.7][(i >> 1) % 4]; g.pos.push(Math.cos(a) * r, Math.sin(a) * r, 0); g.info.push(0, 1, 1, 0); g.slot.push(0, 0, 0, 0) }
  for (let i = 0; i < 16; i++) tri(0, 1 + i, 1 + ((i + 1) % 16))
  for (let s = 0; s < SPIKES; s++) {
    const y = 1 - (s + 0.5) / SPIKES * 1.15, r = Math.sqrt(1 - y * y), a = s * 2.399963, dir = [Math.cos(a) * r, y, Math.sin(a) * r], len = 0.7 + 0.3 * ((s * 7) % 5) / 4, base = g.pos.length / 3
    for (let i = 0; i < 6; i++) { const b = (i / 6) * Math.PI * 2; g.pos.push(Math.cos(b), Math.sin(b), 0); g.info.push(1, 0, 0, 0); g.slot.push(...dir, len) }
    g.pos.push(0, 0, 1); g.info.push(1, 0, 1, 0); g.slot.push(...dir, len)
    for (let i = 0; i < 6; i++) tri(base + i, base + ((i + 1) % 6), base + 6)
  }
  const ring = g.pos.length / 3
  for (let i = 0; i < TEETH_RING * 2; i++) { const a = (i / (TEETH_RING * 2)) * Math.PI * 2; for (const kind of [0, i % 2 ? 2 : 1]) { g.pos.push(Math.cos(a), Math.sin(a), kind); g.info.push(2, kind, kind ? 1 : 0, 0); g.slot.push(0, 0, 0, 0) } }
  for (let i = 0; i < TEETH_RING * 2; i++) { const a = ring + i * 2, b = ring + ((i + 1) % (TEETH_RING * 2)) * 2; tri(a, a + 1, b); tri(b, a + 1, b + 1) }
  const s = shape({ position: [3, g.pos], info: [4, g.info], slot: [4, g.slot] }, g.index)
  const n = new Float32Array(g.pos.length); for (let i = 0; i < n.length; i += 3) n[i + 2] = 1
  s.setAttribute('normal', new THREE.BufferAttribute(n, 3))
  return s
}

// --- shaders ------------------------------------------------------------------------------------------------------------
const CEL = /* glsl */ `
  float cel(float l) { return smoothstep(0.30, 0.36, l) * 0.5 + smoothstep(0.62, 0.68, l) * 0.5; }
  const vec3 IVORY = vec3(1.0, 0.95, 0.80), BONE = vec3(0.66, 0.52, 0.36), GOLD = vec3(0.97, 0.72, 0.22), AMBER = vec3(0.78, 0.40, 0.10), UMBER = vec3(0.34, 0.12, 0.07), GUM = vec3(0.30, 0.09, 0.08), RUST = vec3(0.52, 0.19, 0.13), TAN = vec3(0.88, 0.72, 0.48), DUSK = vec3(0.60, 0.43, 0.27);`

const BLOW_VERT = /* glsl */ `
  uniform float uMode, uScale, uOpen, uShake, uHorn, uWake, uSquash, uTime, uLift;
  uniform vec4 uSwipe0, uSwipe1;
  uniform vec3 uAt, uFronts, uSizes, uGones;
  uniform float uGone;
  ${TRACK}
  attribute vec4 info, slot;
  varying vec3 vP, vN, vL; varying vec4 vI; varying float vGone;
  vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
  void hide() { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); }
  void main() {
    float part = info.x;
    if (abs(part + 1.0 - uMode) > 0.5) { hide(); return; }
    vI = info; vL = position; vGone = uGone;
    if (part > 1.5) {
      float hd = slot.x, mat = info.y, S = hd < 0.5 ? uSizes.x : hd < 1.5 ? uSizes.y : uSizes.z, f = hd < 0.5 ? uFronts.x : hd < 1.5 ? uFronts.y : uFronts.z;
      if (S < 0.001 || (mat > 0.5 && mat < 1.5 && uHorn < 0.01)) { hide(); return; }
      vGone = hd < 0.5 ? uGones.x : hd < 1.5 ? uGones.y : uGones.z;
      vec3 q = position, side = vec3(-uWay.y, 0.0, uWay.x);
      if (mat > 1.5 && mat < 2.5) { q.x = -0.5 + (q.x + 0.5) * uWake; q.y += sin(uTime * 9.0 + q.x * 4.0 + slot.y * 2.0) * 0.06 * (-0.5 - q.x); }
      float lat = hd < 0.5 ? 0.0 : hd < 1.5 ? -0.5 : 0.5;
      vP = onTrack(f + q.x * S * uSquash, (lat + q.z) * S) + vec3(0.0, (0.3 + q.y) * S, 0.0);
      vN = vec3(uWay.x, 0.0, uWay.y) * normal.x + vec3(0.0, 1.0, 0.0) * normal.y + side * normal.z;
      gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
      return;
    }
    vec3 toCam = cameraPosition - uAt, Z = normalize(vec3(toCam.x, 0.0, toCam.z) + vec3(0.0001, 0.0, 0.0)), R = vec3(Z.z, 0.0, -Z.x);
    R *= dot(R, vec3(uWay.x, 0.0, uWay.y)) < 0.0 ? -1.0 : 1.0;
    vec3 p = position, n = normal;
    if (part > 0.5) {
      vec4 sw = slot.x < 0.5 ? uSwipe0 : uSwipe1;
      float c = slot.y, tt = sw.x - c * 0.035, head = clamp(tt / 0.06, 0.0, 1.0), tail = clamp((tt - 0.3) / 0.5, 0.0, 1.0);
      if (head - tail < 0.002) { hide(); return; }
      float kk = position.x, s = mix(tail, head, kk), len = 1.0 - 0.08 * abs(c - 1.5);
      vec2 P = vec2((s - 0.5) * 0.6 * sw.w, -(s - 0.5) * 0.8 + 0.1 * sin(3.14159 * s)) * len, T = normalize(vec2(0.6 * sw.w, -0.8 + 0.31 * cos(3.14159 * s))), N2 = vec2(-T.y, T.x);
      float wd = 0.088 * min(1.0, 2.2 / uScale) * pow(sin(3.14159 * pow(kk, 0.65)), 0.85);
      p = vec3(rot(P + N2 * ((c - 1.5) * 0.23 + position.y * wd), sw.y) + vec2(0.0, uLift), 0.25);
      n = vec3(0.0, 0.0, 1.0);
      vL = vec3(kk, position.y, c);
    } else {
      float side = slot.w, A = uOpen * (side > 0.0 ? 1.0 : 0.88);
      p = vec3(slot.x + position.x + uShake, side * (slot.y * A + position.y), slot.z + position.z);
      n = vec3(normal.x, normal.y * side, normal.z);
      vL = slot.xyz * 5.0 + position * 14.0;
    }
    vec3 w = uAt + (R * p.x + vec3(0.0, 1.0, 0.0) * p.y + Z * p.z) * uScale;
    vP = w;
    vN = R * n.x + vec3(0.0, 1.0, 0.0) * n.y + Z * n.z;
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }`
const BLOW_FRAG = /* glsl */ `
  uniform float uTime; uniform vec3 uSun; varying vec3 vP, vN, vL; varying vec4 vI; varying float vGone;
  ${NOISE}
  ${CEL}
  void main() {
    vec3 n = normalize(vN), v = normalize(cameraPosition - vP), c;
    if (dot(n, v) < 0.0) n = -n;
    float part = vI.x, mat = vI.y, L = cel(0.5 + 0.5 * dot(n, uSun)), rim = pow(1.0 - max(0.0, dot(n, v)), 3.0);
    float rag = part > 0.5 && part < 1.5 ? 1.0 : vn(vL.xy * 4.0 + vL.z * 3.0);
    if (rag < vGone) discard;
    if (part > 0.5 && part < 1.5) {
      float core = 1.0 - abs(vL.y);
      c = mix(vec3(0.28, 0.08, 0.06), vec3(0.55, 0.20, 0.14), smoothstep(0.0, 0.45, core));
      c = mix(c, IVORY, smoothstep(0.35, 0.7, core));
      c = mix(c, vec3(1.0, 0.99, 0.93), smoothstep(0.75, 0.95, core));
      gl_FragColor = vec4(c, 1.0);
      return;
    }
    if (part < 0.5) {
      if (mat < 0.5) c = mix(GUM, RUST, L * 0.8);
      else {
        c = mix(vec3(0.50, 0.36, 0.23), IVORY, 0.15 + 0.85 * L);
        c = mix(mix(GUM, c, 0.5), c, smoothstep(0.0, 0.3, vI.z));
        c = mix(c, vec3(1.0, 0.99, 0.93), smoothstep(0.6, 1.0, vI.z) * 0.6);
      }
    } else if (mat > 2.5) {
      c = mix(vec3(1.0, 0.8, 0.3), vec3(1.0, 0.97, 0.85), smoothstep(0.3, 0.0, length(vI.zw - vec2(0.5, 0.0))));
      gl_FragColor = vec4(c, 1.0);
      return;
    } else if (mat > 1.5) {
      float streak = vn(vec2(vI.z * 5.0 - uTime * 6.0 + vI.w * 9.0, vI.w * 7.0 + vL.z * 3.0));
      if (streak < 0.2 + 0.6 * vI.z) discard;
      c = mix(mix(DUSK, TAN, L), vec3(0.96, 0.86, 0.66), (1.0 - vI.z) * 0.6);
    } else if (mat > 0.5) {
      c = mix(vec3(0.48, 0.34, 0.21), IVORY, 0.15 + 0.85 * L);
      c = mix(c, UMBER, 0.55 * step(fract(vI.z * 8.0), 0.12) * (1.0 - vI.z));
      c = mix(c, vec3(1.0, 0.98, 0.9), smoothstep(0.8, 1.0, vI.z) * 0.7);
    } else {
      c = mix(vec3(0.24, 0.10, 0.07), vec3(0.50, 0.24, 0.16), L);
      c = mix(c, vec3(0.62, 0.36, 0.24), smoothstep(0.7, 1.0, vL.y) * 0.4);
    }
    float bone = step(part, 0.5) * step(0.5, mat) + step(1.5, part) * step(0.5, mat) * step(mat, 1.5);
    c = mix(mix(c, IVORY, 0.35 * rim), UMBER * 0.6, bone * smoothstep(0.35, 0.08, dot(n, v)));
    c += vec3(1.0) * 0.5 * smoothstep(0.94, 0.97, dot(reflect(-v, n), uSun));
    c = mix(c, IVORY * 1.1, smoothstep(vGone + 0.1, vGone, rag) * step(0.01, vGone));
    gl_FragColor = vec4(c, 1.0);
  }`


const IMPACT_VERT = /* glsl */ `
  uniform vec3 uAt; uniform float uSpark, uSpin, uSpike; uniform vec2 uRing;
  attribute vec4 info, slot;
  varying vec3 vP, vN; varying vec4 vI;
  ${LIE}
  void main() {
    float part = info.x;
    vI = info; vN = normal;
    vec3 w;
    if (part < 0.5) {
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      float c = cos(uSpin), s = sin(uSpin);
      w = uAt + (right * (c * position.x - s * position.y) + up * (s * position.x + c * position.y)) * uSpark;
      vN = cross(right, up);
    } else if (part < 1.5) {
      vec3 d = normalize(slot.xyz), u = normalize(cross(d, vec3(0.31, 0.2, 0.93))), t = cross(d, u);
      float along = position.z, len = slot.w * uSpike;
      w = uAt + d * (0.12 * uSpike + along * len) + (u * position.x + t * position.y) * len * 0.11 * (1.0 - along);
      vN = normalize(d * 0.5 + u * position.x + t * position.y);
    } else {
      float r = position.z < 0.5 ? uRing.x : position.z < 1.5 ? uRing.y : mix(uRing.x, uRing.y, 0.55);
      w = onLie(vec2(position.x, position.y) * r) + vec3(0.0, 0.05, 0.0);
      vN = vec3(0.0, 1.0, 0.0);
    }
    vP = w;
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }`
const IMPACT_FRAG = /* glsl */ `
  uniform vec3 uSun; varying vec3 vP, vN; varying vec4 vI;
  ${CEL}
  void main() {
    float part = vI.x;
    vec3 c;
    if (part < 0.5) c = mix(IVORY, TAN, smoothstep(0.25, 0.75, vI.z));
    else {
      vec3 n = normalize(vN);
      float L = cel(0.5 + 0.5 * dot(n, uSun));
      if (part < 1.5) c = mix(mix(DUSK, TAN, L), IVORY, smoothstep(0.35, 0.9, vI.z));
      else c = mix(DUSK, mix(TAN, IVORY, 0.7), smoothstep(0.0, 1.0, 1.0 - vI.z * 0.9)) * (0.85 + 0.15 * L);
    }
    gl_FragColor = vec4(c, 1.0);
  }`

// --- the blow -----------------------------------------------------------------------------------------------------------
const KIND = { bite: 'jaws', maul: 'jaws', rend: 'claws', scratch: 'claws', pounce: 'claws', gore: 'charge', rampage: 'charge', tackle: 'charge' }
const MODE = { jaws: 1, claws: 2, charge: 3 }
const SOUNDS = { jaws: ['sinewSnarl', 'sinewSnap'], claws: ['sinewSwish', 'sinewRake'], charge: ['sinewRush', 'sinewSlam'] }
const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k) }
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const V3 = () => ({ value: new THREE.Vector3() })

function blow(kit) {
  const V4 = () => ({ value: new THREE.Vector4() })
  const track = new Track(kit.ground), way = track.uniforms.uWay.value
  const u = { ...track.uniforms, uMode: { value: 1 }, uScale: { value: 0 }, uOpen: { value: 0 }, uShake: { value: 0 }, uAt: V3(), uGone: { value: 0 }, uSwipe0: V4(), uSwipe1: V4(), uLift: { value: 0 }, uFronts: V3(), uSizes: V3(), uGones: V3(), uHorn: { value: 1 }, uWake: { value: 1 }, uSquash: { value: 1 } }
  const lie = new Lie(kit.ground), iu = { ...lie.uniforms, uAt: V3(), uSpark: { value: 0 }, uSpin: { value: 0 }, uSpike: { value: 0 }, uRing: { value: new THREE.Vector2() } }
  const b = new THREE.Vector3(), c = new THREE.Vector3(), mouth = new THREE.Vector3(), pv = new THREE.Vector3(), vv = new THREE.Vector3(), emit = [0, 0, 0]
  let kind, hit, size, aim, from, to, marks, landed, name, sHit, s0, speed, reach, stagger, heads
  /** The spark, spikes and crown of one hit, `over` seconds after it; `weight` is how hard it is. */
  const land = (over, weight) => {
    const k = Math.min(1, over / 0.3), live = over >= 0, out = live ? size * weight * 0.45 * (0.3 + 0.9 * (1 - (1 - k) ** 2)) : 0
    iu.uSpark.value = live ? size * weight * 0.45 * smooth(0, 0.03, over) * (1 - smooth(0.06, 0.25, over)) : 0
    iu.uSpin.value = 0.2 + over * 0.6
    iu.uSpike.value = live ? size * weight * 0.4 * (1 - (1 - smooth(0.01, 0.07, over)) ** 2) * (1 - smooth(0.12, 0.35, over)) : 0
    iu.uRing.value.set(out * (0.5 + 0.5 * smooth(0.05, 0.35, over)), out)
  }
  const strike = (weight) => {
    iu.uAt.value.copy(b)
    lie.lay(to.x, to.z, 1)
    kit.burst(b, 0xf3ead2, Math.round(20 * weight), { speed: 3 + size, up: 0.3, size: 0.05 * size, life: 0.7 })
    kit.burst(b, 0xc9a977, Math.round(12 * weight), { speed: 2 + size, up: 0.5, size: 0.06 * size, life: 0.9 })
  }
  const rake = (sw, m, t, roll, flip) => sw.value.set(t - (m - 0.06), roll, 0, flip)
  const effect = {
    meshes: [fxMesh(kit, 'sinew-blow', blowGeometry(), { uniforms: u, vertexShader: BLOW_VERT, fragmentShader: BLOW_FRAG }), fxMesh(kit, 'sinew-hit', impactGeometry(), { uniforms: iu, vertexShader: IMPACT_VERT, fragmentShader: IMPACT_FRAG })],
    sounds: SOUNDS.jaws,
    play({ move, from: f, to: t, miss }) {
      name = move.name
      kind = KIND[name]
      if (!kind) throw new Error(`Sinew strike: no look for ${name}`)
      effect.sounds = SOUNDS[kind]
      from = f; to = t
      const dist = Math.hypot(to.x - from.x, to.z - from.z)
      size = Math.min(4, 0.8 + 0.4 * to.size + 0.008 * move.power) * (1 + 0.045 * dist) * (name === 'maul' ? 1.3 : name === 'scratch' ? 0.8 : 1)
      u.uMode.value = MODE[kind]
      aim = to.heart
      if (miss) { aim.x += (aim.z - from.z > 0 ? 1 : -1) * (0.9 + to.size); aim.y -= 0.25 }
      hit = Math.min(1.2, (name === 'maul' ? 0.95 : kind === 'claws' ? 0.45 : 0.55) + dist * 0.035)
      heads = name === 'rampage' ? 3 : 1; stagger = name === 'rampage' ? 0.22 : 0
      if (kind === 'jaws') {
        mouth.copy(from.mouth)
        reach = clamp(to.tall + 0.3, 0.7, 3.5) * (name === 'maul' ? 1.25 : 1)
      } else if (kind === 'claws') {
        way.set(to.x - from.x, to.z - from.z).normalize()
        reach = clamp(2.5 * to.tall, 1.9, 5.5) * (name === 'scratch' ? 0.8 : 1)
        u.uLift.value = name === 'pounce' ? 0.3 : 0
      } else {
        track.lay(from, to, { past: 3.5, miss })
        reach = Math.max(0.7, from.tall)
        u.uHorn.value = name === 'tackle' ? 0 : 1
        s0 = -0.4; sHit = Math.max(0.5, track.far - 0.95 * reach - to.long * 0.3)
        hit = Math.min(1.2, 0.45 + dist * 0.04)
        speed = 1.6 * (sHit - s0) / hit
      }
      marks = name === 'rend' ? [hit, hit + 0.24] : heads > 1 ? [hit, hit + stagger, hit + 2 * stagger] : [hit]
      landed = -1; emit[0] = emit[1] = emit[2] = 0
      u.uSwipe0.value.set(0, 0, 0, 1); u.uSwipe1.value.set(0, 0, 0, 1)
      effect.update(0, 0)
      return { hit, done: marks[marks.length - 1] + 1.0 }
    },
    update(t, dt) {
      let mark = -1
      for (let i = 0; i < marks.length; i++) if (t >= marks[i]) mark = i
      const over = mark < 0 ? -1 : t - marks[mark]
      b.copy(aim)
      if (mark > landed) { landed = mark; strike(kind === 'claws' ? 0.6 : 1) }
      if (kind === 'jaws') {
        const grow = smooth(0, 0.25, t), snap = smooth(hit - 0.1, hit, t) ** 1.5, gape = 0.95 * smooth(0.06, 0.4, t) + 0.05 * t / hit
        c.copy(mouth).lerp(b, smooth(0, 0.3, t))
        u.uScale.value = reach * grow * (1 + (over >= 0 ? 0.06 * Math.sin(over * 40) * Math.exp(-over * 9) : 0))
        u.uOpen.value = Math.max(0.05, gape * (1 - snap) + 0.07 * snap + (over >= 0 ? 0.05 * Math.sin(over * 55) * Math.exp(-over * 10) : 0))
        c.y = Math.max(c.y, to.y + 0.06 + 0.9 * u.uOpen.value * u.uScale.value)
        u.uAt.value.copy(c)
        u.uShake.value = over >= 0 ? 0.06 * Math.sin(over * 60) * Math.exp(-over * 12) : 0
        u.uGone.value = clamp((over - 0.35) * 2.2, 0, 1)
        land(over, 1)
      } else if (kind === 'claws') {
        u.uAt.value.copy(b)
        u.uScale.value = reach
        rake(u.uSwipe0, marks[0], t, name === 'scratch' ? -0.35 : name === 'pounce' ? -0.6 : 0, 1)
        if (marks.length > 1) rake(u.uSwipe1, marks[1], t, 0, -1)
        land(over, 0.55)
      } else {
        const sizes = u.uSizes.value, fronts = u.uFronts.value, gones = u.uGones.value, rampage = heads > 1
        for (let k = 0; k < 3; k++) {
          const tk = t - k * stagger, ov = tk - hit, live = k < heads
          sizes.setComponent(k, live ? reach * smooth(0, 0.12, tk) : 0)
          fronts.setComponent(k, ov < 0 ? s0 + (sHit - s0) * (Math.max(0, tk) / hit) ** 1.6 : sHit + (rampage ? speed * (1 - Math.exp(-ov * 4)) / 4 : 0.12 * reach * (1 - Math.exp(-ov * 14))))
          gones.setComponent(k, clamp((ov - 0.3) * 2.5, 0, 1))
          if (live && tk > 0.05 && ov < 0.25 && dt > 0) {
            for (emit[k] += dt * 45; emit[k] > 1; emit[k]--) {
              const s = fronts.getComponent(k) - 0.7 * reach
              track.at(s, (Math.random() - 0.5) * reach * 1.2, 0.05, pv)
              kit.shard(pv, vv.set(-way.x * 1.5 + (Math.random() - 0.5) * 2, 0.5 + 1.6 * Math.random(), -way.y * 1.5 + (Math.random() - 0.5) * 2), { g: 4, life: 0.5 + 0.4 * Math.random(), size: 0.05 + 0.05 * reach * Math.random(), color: Math.random() < 0.6 ? 0xd2b583 : 0x8f6e42 })
            }
          }
        }
        u.uSquash.value = 1 - 0.3 * Math.exp(-Math.max(0, over) * 9) * (over >= 0)
        u.uWake.value = 0.45 + 0.55 * Math.min(1, t / hit)
        land(over, rampage ? 1.2 : 1)
      }
      return t < marks[marks.length - 1] + 1
    },
  }
  return effect
}


// --- hinder and ward ----------------------------------------------------------------------------------------------------
// Hinder parts: 0 mud mask, 1 thrown mud, 2 paw prints, 3 paw sigil, 4 talons, 5 crown ring on the ground, 6 roar bands. Ward parts: 0 bone ribs, 1 helix ribbons.
const RING_N = 5, CLODS = 14, PRINTS = 6, TALONS = 7, RIBS = 8
const TALON = [[1, 0], [1.12, 0.5], [0.95, 1.0], [0.42, 1.24]]
const quad = (g, part, id = 0) => { const base = g.pos.length / 3; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.pos.push(x, y, 0); g.info.push(part, 0, x, y); g.slot.push(id, 0, 0, 0) } g.index.push(base, base + 1, base + 2, base, base + 2, base + 3) }
const sphere = (g, n, m, part, id) => grid(g, n, m, (k, v) => { const a = Math.PI * k, b = Math.PI * v; return [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b), part, 0, id] }, true)

function hinderGeometry() {
  const g = geo(), tri = (a, b, c) => g.index.push(a, b, c)
  quad(g, 0)
  for (let c = 0; c < CLODS; c++) sphere(g, 4, 6, 1, c)
  for (let i = 0; i < PRINTS; i++) quad(g, 2, i)
  quad(g, 3)
  const curve = new THREE.CatmullRomCurve3(TALON.map(([x, y]) => new THREE.Vector3(x, y, 0)))
  for (let i = 0; i < TALONS; i++) tube(g, (k) => curve.getPoint(k).toArray(), (k) => 0.13 * (1 - k) ** 0.8 + 0.01, 12, 6, 4, 0, [(i / TALONS) * Math.PI * 2 + 0.3 * Math.sin(i * 5.3)], [0, 0, 1])
  const ring = g.pos.length / 3, N = TEETH_RING * 2
  for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2; for (const kind of [0, i % 2 ? 2 : 1]) { g.pos.push(Math.cos(a), 0, Math.sin(a)); g.info.push(5, kind, kind ? 1 : 0, 0); g.slot.push(0, 0, 0, 0) } }
  for (let i = 0; i < N; i++) { const a = ring + i * 2, b = ring + ((i + 1) % N) * 2; tri(a, a + 1, b); tri(b, a + 1, b + 1) }
  for (let r = 0; r < RING_N; r++) grid(g, 2, 18, (k, v) => [v, k, 0, 6, 0, 0, 0, 0, r], true)
  return finish(g)
}
function wardGeometry() {
  const g = geo()
  for (let r = 0; r < RIBS; r++) grid(g, 16, 2, (k, v) => [k, v, 0, 0, 0, r])
  for (let r = 0; r < 2; r++) grid(g, 40, 2, (k, v) => [k, v, 0, 1, 0, r])
  return finish(g)
}

const PAW = /* glsl */ `
  float paw(vec2 p) {
    float d = length((p - vec2(0.0, -0.22)) * vec2(1.0, 1.25)) - 0.42;
    d = min(d, length(p - vec2(-0.55, 0.12)) - 0.16); d = min(d, length(p - vec2(-0.2, 0.45)) - 0.16);
    d = min(d, length(p - vec2(0.2, 0.45)) - 0.16); return min(d, length(p - vec2(0.55, 0.12)) - 0.16);
  }`

const HINDER_VERT = /* glsl */ `
  uniform float uMode, uA, uB, uC, uR, uTall, uGone, uSpin, uFar, uTime, uFaceR;
  uniform vec3 uAt, uHeart, uMouth, uFace;
  attribute vec4 info, slot;
  varying vec3 vP, vN, vL; varying vec4 vI; varying vec2 vX;
  ${TRACK}
  ${LIE}
  ${NOISE}
  void hide() { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); }
  void main() {
    float part = info.x, mat = info.y;
    float want = part < 1.5 ? 0.0 : part < 3.5 ? 1.0 : part < 5.5 ? 2.0 : 3.0;
    if (abs(uMode - want) > 0.5) { hide(); return; }
    vec3 way3 = vec3(uWay.x, 0.0, uWay.y), side3 = vec3(-uWay.y, 0.0, uWay.x), up = vec3(0.0, 1.0, 0.0), w, n = normal;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), upv = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vI = info; vL = position; vX = vec2(0.0);
    if (part < 0.5) {
      if (uB < 0.001) { hide(); return; }
      vec3 toCam = normalize(cameraPosition - uFace);
      float s = uFaceR * (0.55 + 0.45 * smoothstep(0.0, 1.0, uB));
      w = uFace + toCam * 0.3 * uFaceR + (right * position.x + upv * position.y) * s; n = toCam;
    } else if (part < 1.5) {
      float c = slot.x, h = h2(vec2(c, 3.1)), u = clamp((uA - c * 0.03) / 0.4, 0.0, 1.0);
      if (u <= 0.0 || u >= 0.999) { hide(); return; }
      vec3 p0 = onTrack(u * uFar, (h2(vec2(c, 9.7)) - 0.5) * 0.5 * uR);
      p0.y = mix(uMouth.y, uFace.y, u) + 4.0 * u * (1.0 - u) * 0.35 * uR * (0.5 + h);
      float sz = uR * (0.06 + 0.06 * h) * (1.0 - smoothstep(0.85, 1.0, u));
      w = p0 + (way3 * position.x * 2.6 + up * position.y * 0.55 + side3 * position.z) * sz;
      n = position;
    } else if (part < 2.5) {
      float i = slot.x, lit = clamp(uA * ${PRINTS + 1}.0 - i, 0.0, 1.0);
      if (lit <= 0.0) { hide(); return; }
      float sz = 0.3 * uR, sgn = mod(i, 2.0) < 0.5 ? -1.0 : 1.0;
      w = onTrack((i + 0.6) / ${PRINTS}.0 * uFar + position.y * sz * 1.15, sgn * 0.4 * uR + position.x * sz) + vec3(0.0, 0.09, 0.0);
      vX = vec2(lit, 1.0 - uGone); n = up;
    } else if (part < 3.5) {
      float k = uB * (1.0 + 0.05 * sin(uTime * 7.0)), sz = (0.35 + 0.4 * uR) * k;
      if (k < 0.001) { hide(); return; }
      w = uHeart + up * (uTall * 0.7 + 0.25 * uR + 0.15 * sin(uTime * 3.0)) + (right * position.x + upv * position.y) * sz; n = cross(right, upv);
    } else if (part < 4.5) {
      if (uA < 0.001) { hide(); return; }
      float a = slot.x, ly = position.y, lx = position.x * (1.0 - 0.38 * uB * smoothstep(0.3, 1.1, ly)), ca = cos(a), sa = sin(a);
      vec3 q = vec3(lx, ly - (1.0 - uA) * 1.4, position.z) * uR;
      w = uAt + vec3(ca * q.x - sa * q.z, q.y, sa * q.x + ca * q.z);
      n = vec3(ca * normal.x - sa * normal.z, normal.y, sa * normal.x + ca * normal.z);
    } else if (part < 5.5) {
      float rr = mat < 0.5 ? uC * 0.55 : mat < 1.5 ? uC : uC * 0.76;
      w = onLie(position.xz * rr) + vec3(0.0, 0.05, 0.0); n = up;
    } else {
      float id = slot.w, u = clamp((uA - id * 0.09) / 0.5, 0.0, 1.0);
      if (u <= 0.0 || u >= 0.999) { hide(); return; }
      float th = position.x * 3.14159, rr = position.y, tk = (0.3 + 0.7 * abs(cos(th))) * (1.0 - 0.45 * u);
      float e = vn(vec2(th * 2.0 + id * 5.0, uTime * 6.0));
      float al = mix(0.8 * (1.0 - 0.6 * tk), 0.8, rr) + 0.07 * (e - 0.5);
      float D = 0.7 + u * (uFar - 0.5), Dc = min(D, 1.1 + 1.3 * uTall);
      vec3 radial = up * cos(th) * 0.9 + side3 * sin(th);
      w = uMouth + way3 * (D - (1.0 - cos(al)) * Dc) + radial * sin(al) * Dc;
      n = normalize(way3 * cos(al) + radial * sin(al)); vX = vec2(u, id);
    }
    vP = w; vN = n;
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }`
const HINDER_FRAG = /* glsl */ `
  uniform float uGone, uTime, uSpin, uGroundY, uC; uniform vec3 uSun, uSpot; uniform vec2 uSlope;
  varying vec3 vP, vN, vL; varying vec4 vI; varying vec2 vX;
  ${NOISE}
  ${CEL}
  ${PAW}
  void main() {
    float part = vI.x, mat = vI.y;
    vec3 n = normalize(vN), v = normalize(cameraPosition - vP), c;
    if (dot(n, v) < 0.0 && part != 5.0) n = -n;
    float lit = 0.5 + 0.5 * dot(n, uSun), L = cel(lit), rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    if (part < 0.5) {
      vec2 p = vI.zw;
      float r = length(p), n1 = vn(p * 3.2 + 7.0), n2 = vn(p * 8.0 + vec2(3.0, 1.0)), blob = 0.56 + 0.3 * (n1 - 0.5) * 2.0;
      float col = p.x * 5.0 + n1, cid = floor(col), f = abs(fract(col) - 0.5);
      float dl = (0.15 + 0.55 * h2(vec2(cid, 2.0))) * uC;
      float drip = step(f, 0.09 + 0.05 * h2(vec2(cid, 4.0))) * step(-0.4 - dl, p.y) * step(p.y, -0.3) * step(abs(p.x), 0.62);
      float speck = step(blob, r) * step(r, 0.95) * step(0.78, vn(p * 13.0 + 2.0));
      if (!((r < blob && n2 > 0.36) || drip > 0.5 || speck > 0.5)) discard;
      if (vn(p * 6.0 + uTime * 0.5) < uGone) discard;
      c = mix(vec3(0.15, 0.08, 0.045), vec3(0.34, 0.20, 0.11), smoothstep(0.3, 0.9, n1));
      c = mix(c, vec3(0.09, 0.045, 0.025), smoothstep(blob - 0.12, blob, r) * 0.7);
      c += vec3(0.45, 0.38, 0.3) * step(0.84, n2) * step(r, blob - 0.1);
    } else if (part < 1.5) {
      c = mix(vec3(0.12, 0.06, 0.035), vec3(0.30, 0.17, 0.10), L);
      c += vec3(0.5) * smoothstep(0.93, 0.97, dot(reflect(-v, n), uSun));
    } else if (part < 3.5) {
      float d, k = vX.x;
      if (part < 2.5) {
        d = paw(vI.zw); if (vn(vI.zw * 4.0 + vI.x) > vX.y + 0.05 && vX.y < 1.0) discard; if (d > 0.1) discard;
        c = d > 0.0 ? vec3(0.07, 0.03, 0.015) : mix(vec3(0.22, 0.12, 0.07), vec3(0.34, 0.20, 0.11), smoothstep(-0.02, -0.25, d));
        gl_FragColor = vec4(mix(vec3(1.0, 0.98, 0.85), c, k), 1.0); return;
      } else {
        vec2 p = vI.zw; float r = length(p), a = atan(p.y, p.x) + uSpin;
        float ring = abs(r - 0.84) - 0.06, tick = max(abs(r - 1.0) - 0.07, abs(fract(a * 1.9099) - 0.5) - 0.2);
        d = min(paw(p * 1.8 + vec2(0.0, 0.1)) / 1.8, min(ring, tick));
        k = 1.0;
      }
      if (d > 0.045) discard;
      c = d > 0.0 ? UMBER : mix(mix(GOLD, IVORY, smoothstep(-0.02, -0.12, d) * 0.7), AMBER, 0.3 * smoothstep(0.0, 1.0, vI.w * 0.5 + 0.5));
    } else if (part < 4.5) {
      if (vP.y < uSpot.y + dot(uSlope, vP.xz - uSpot.xz)) discard;
      c = mix(UMBER * 1.4, mix(AMBER, IVORY, L), smoothstep(0.0, 0.18, vI.z));
      c = mix(c, AMBER, 0.75 * step(fract(vI.z * 5.0), 0.12) * step(0.15, vI.z));
      c = mix(c, vec3(1.0, 0.99, 0.9), smoothstep(0.82, 0.96, vI.z));
      c = mix(c, IVORY, 0.4 * rim);
    } else if (part < 5.5) {
      c = mix(AMBER, mix(GOLD, IVORY, 0.7), 1.0 - vI.z * 0.9);
    } else {
      float rr = vI.z, e = vn(vec2(vI.w * 6.0 + vX.y * 5.0, uTime * 7.0 + vX.y));
      if (vP.y < uGroundY + 0.04 || rr > 0.6 + 0.4 * e) discard;
      if (vn(vec2(vI.w * 10.0 + vX.y * 3.0, rr * 4.0)) < (vX.x - 0.6) * 1.6) discard;
      c = mix(vec3(0.24, 0.09, 0.055), vec3(0.40, 0.17, 0.10), L);
      c = mix(c, IVORY, smoothstep(0.45, 0.62, rr + 0.1 * e));
    }
    gl_FragColor = vec4(c, 1.0);
  }`

const WARD_VERT = /* glsl */ `
  uniform float uMode, uLong, uTall, uRise, uTime, uUp, uTail;
  uniform vec3 uAt;
  uniform vec2 uFwd;
  attribute vec4 info, slot;
  varying vec3 vP, vN; varying vec4 vI; varying vec2 vX;
  void main() {
    float part = info.x;
    vec3 w, n = normal; vI = info; vX = vec2(0.0);
    if ((part > 0.5) == (uMode < 0.5) || (part < 0.5 && uRise < 0.001)) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
    vec3 fwd = vec3(uFwd.x, 0.0, uFwd.y), side = vec3(-uFwd.y, 0.0, uFwd.x);
    if (part < 0.5) {
      float id = slot.x, f = id / ${RIBS - 1}.0, k = info.z, phi = k * 3.14159, env = 0.65 + 0.35 * cos(3.14159 * (f - 0.5));
      float Wd = max(0.25, 0.5 * uLong) * env, Hd = (uTall * 1.08 + 0.08) * (0.85 + 0.15 * env), wid = max(0.035, 0.05 * uLong) * (0.7 + 0.3 * sin(phi));
      w = uAt + fwd * ((f - 0.5) * 0.8 * uLong + position.y * wid) + side * (-cos(phi) * Wd) + vec3(0.0, sin(phi) * Hd, 0.0);
      n = normalize(side * (-cos(phi) * Hd) + vec3(0.0, sin(phi) * Wd, 0.0));
      vX = vec2(clamp((uRise - id * 0.035) / 0.7, 0.0, 1.0), id);
    } else {
      float r = slot.x, k = info.z, v = info.w, ang = r * 3.14159 + uTime * 0.8 + k * 8.8, rad = max(0.25, 0.66 * uLong) * (0.95 + 0.05 * sin(k * 6.0 + uTime * 2.0 + r));
      float wd = 0.05 * rad * pow(sin(3.14159 * k), 0.7) + 0.006;
      w = uAt + vec3(cos(ang) * rad, k * (uTall + 0.25) * 1.1 + v * wd, sin(ang) * rad); n = vec3(cos(ang), 0.0, sin(ang));
    }
    vP = w; vN = n;
    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  }`
const WARD_FRAG = /* glsl */ `
  uniform float uMode, uUp, uTail, uGone, uTime, uGlint; uniform vec3 uSun; varying vec3 vP, vN; varying vec4 vI; varying vec2 vX;
  ${NOISE}
  ${CEL}
  void main() {
    float part = vI.x;
    vec3 n = normalize(vN), v = normalize(cameraPosition - vP), c;
    if (dot(n, v) < 0.0) n = -n;
    float L = cel(0.5 + 0.5 * dot(n, uSun));
    if (part < 0.5) {
      float k = vI.z, q = vX.x * 0.5;
      if (k > q && k < 1.0 - q) discard;
      if (vn(vec2(k * 30.0, vX.y)) < uGone) discard;
      float edge = smoothstep(0.62, 0.95, abs(vI.w)), foot = smoothstep(0.12, 0.0, min(k, 1.0 - k));
      c = mix(BONE, IVORY, 0.35 + 0.65 * L);
      c = mix(c, RUST, 0.6 * foot);
      c = mix(c, UMBER * 0.7, edge);
      c = mix(c, vec3(1.0, 0.99, 0.92), smoothstep(0.2, 0.0, abs(vX.y / ${RIBS - 1}.0 - uGlint)) * step(0.001, uGlint) * (1.0 - edge));
    } else {
      float k = vI.z, e = 0.05 * vn(vec2(k * 9.0, vI.w * 2.0 + vI.y));
      if (k > uUp + e || k < uTail + e) discard;
      c = mix(IVORY, mix(TAN, vec3(0.88, 0.58, 0.45), smoothstep(0.5, 1.0, k)), smoothstep(0.0, 0.6, k));
      c = mix(c, vec3(1.0, 0.99, 0.9), smoothstep(0.5, 0.0, abs(vI.w)) * 0.55);
      c = mix(c, AMBER, smoothstep(0.84, 1.0, abs(vI.w)) * 0.7);
    }
    gl_FragColor = vec4(c, 1.0);
  }`

const HINDER = { blind: 0, mark: 1, root: 2, fear: 3 }
function hinder(kit) {
  const track = new Track(kit.ground), lie = new Lie(kit.ground), way = track.uniforms.uWay.value
  const u = { ...track.uniforms, ...lie.uniforms, uMode: { value: 0 }, uA: { value: 0 }, uB: { value: 0 }, uC: { value: 0 }, uR: { value: 1 }, uTall: { value: 1 }, uGone: { value: 0 }, uSpin: { value: 0 }, uFar: { value: 1 }, uFaceR: { value: 1 }, uGroundY: { value: 0 }, uAt: V3(), uHeart: V3(), uMouth: V3(), uFace: V3() }
  const p = new THREE.Vector3(), q = new THREE.Vector3()
  let kind, to, size, fired, swept
  const dust = (n, color, speed) => kit.burst(u.uHeart.value, color, n, { speed, up: 0.5, size: 0.05 * size, life: 0.9 })
  const effect = {
    meshes: [fxMesh(kit, 'sinew-hinder', hinderGeometry(), { uniforms: u, vertexShader: HINDER_VERT, fragmentShader: HINDER_FRAG })],
    sounds: ['sinewDust', null],
    play({ move, from, to: t }) {
      kind = move.effect; to = t
      if (!(kind in HINDER)) throw new Error(`Sinew hinder: no look for ${kind}`)
      effect.sounds = [{ blind: 'sinewDust', mark: 'sinewPaws', root: 'sinewTalon', fear: 'sinewRoar' }[kind], null]
      track.lay(from, to, { past: 0 })
      size = 0.55 + 0.5 * to.size
      u.uMode.value = HINDER[kind]; u.uR.value = size; u.uFar.value = Math.max(0.5, track.far - 0.1); u.uTall.value = to.tall + to.aloft
      u.uAt.value.set(to.x, to.y, to.z); u.uHeart.value.copy(to.heart); u.uMouth.value.copy(from.mouth); u.uFace.value.copy(to.mouth)
      u.uFaceR.value = Math.max(0.35, 0.75 * to.tall); u.uGroundY.value = from.y
      lie.lay(to.x, to.z, size)
      u.uA.value = u.uB.value = u.uC.value = u.uGone.value = 0; fired = false; swept = 0
      effect.update(0, 0)
      return kind === 'mark' ? { hit: 0.9, done: 2.4 } : kind === 'root' ? { hit: 0.45, done: 2.0 } : kind === 'fear' ? { hit: 0.55, done: 1.85 } : { hit: 0.5, done: 2.0 }
    },
    update(t, dt) {
      if (kind === 'blind') {
        const face = u.uFace.value, R = u.uFaceR.value
        u.uA.value = t / 0.7; u.uB.value = smooth(0.35, 0.6, t); u.uC.value = smooth(0.55, 1.5, t); u.uGone.value = Math.max(0, t - 1.5) * 2
        if (t >= 0.45 && !fired) { fired = true; dust(14, 0x3b2515, 2.0 + size); dust(8, 0x6a4a2a, 1.4 + size) }
        if (t > 0.5 && t < 1.4 && dt > 0) for (swept += dt * 18; swept > 1; swept--) kit.shard(p.set(face.x + (Math.random() - 0.5) * R, face.y + (Math.random() - 0.3) * R * 0.6, face.z + (Math.random() - 0.5) * R), q.set((Math.random() - 0.5) * 0.4, 0.2, (Math.random() - 0.5) * 0.4), { g: 9, life: 0.7 + 0.3 * Math.random(), size: 0.04 + 0.05 * R * Math.random(), color: Math.random() < 0.6 ? 0x2e1b0f : 0x5a3b20 })
      } else if (kind === 'mark') {
        u.uA.value = Math.min(1, t / 0.85); u.uGone.value = Math.max(0, Math.min(1, (t - 1.6) / 0.6)); u.uSpin.value = t * 0.8
        u.uB.value = smooth(0.7, 1.05, t) * (1 - smooth(2.0, 2.4, t))
        if (t >= 0.85 && !fired) { fired = true; dust(20, 0xe8d8b0, 1.4 + size) }
      } else if (kind === 'root') {
        u.uA.value = smooth(0, 0.4, t) * (1 - smooth(1.5, 2.0, t)); u.uB.value = smooth(0.35, 0.8, t)
        u.uC.value = size * 1.5 * smooth(0, 0.5, t) * (1 - smooth(1.5, 2.0, t))
        if (t >= 0.1 && !fired) { fired = true; dust(22, 0x8a5a2b, 2.0 + size); dust(14, 0xfff0c8, 1.4 + size) }
      } else {
        u.uA.value = Math.min(1, t / 0.8)
        if (t > 0.05 && t < 0.85 && dt > 0) for (swept += dt * 60; swept > 1; swept--) { track.at(0.5 + (t / 0.8) * (u.uFar.value - 0.5), (Math.random() - 0.5) * 2.2, 0.05, p); kit.shard(p, q.set(way.x * 1.8, 0.35 + 0.5 * Math.random(), way.y * 1.8), { g: 2, life: 0.6 + 0.4 * Math.random(), size: 0.07 + 0.07 * size * Math.random(), color: Math.random() < 0.6 ? 0xc9a977 : 0x8a6b45 }) }
        if (t >= 0.55 && !fired) { fired = true; dust(14, 0xc9a977, 2.2 + size) }
      }
      return t < 2.4
    },
  }
  return effect
}

function ward(kit) {
  const lie = new Lie(kit.ground), u = { ...lie.uniforms, uMode: { value: 0 }, uR: { value: 1 }, uLong: { value: 1 }, uTall: { value: 1 }, uRise: { value: 0 }, uGlint: { value: 0 }, uUp: { value: 0 }, uTail: { value: 0 }, uGone: { value: 0 }, uAt: V3(), uFwd: { value: new THREE.Vector2() } }
  const p = new THREE.Vector3(), v = new THREE.Vector3()
  let on, heal, fired, thrown
  const effect = {
    meshes: [fxMesh(kit, 'sinew-ward', wardGeometry(), { uniforms: u, vertexShader: WARD_VERT, fragmentShader: WARD_FRAG })],
    sounds: ['sinewBrace', null],
    play({ move, to }) {
      on = to; heal = move.effect === 'heal'
      if (!heal && move.effect !== 'shield') throw new Error(`Sinew ward: no look for ${move.effect}`)
      effect.sounds = [heal ? 'sinewMend' : 'sinewBrace', null]
      u.uMode.value = heal ? 1 : 0; u.uR.value = 0.3 + to.size * 0.62; u.uLong.value = to.long; u.uTall.value = to.tall + to.aloft
      u.uAt.value.set(to.x, to.y, to.z); u.uFwd.value.set(Math.cos(to.heading), Math.sin(to.heading)); lie.lay(to.x, to.z, u.uR.value)
      u.uRise.value = u.uUp.value = u.uTail.value = u.uGone.value = u.uGlint.value = 0
      fired = false; thrown = 0
      effect.update(0, 0)
      return heal ? { hit: 0.8, done: 2.1 } : { hit: 0.55, done: 2.05 }
    },
    update(t, dt) {
      const r = u.uR.value
      if (!heal) {
        u.uRise.value = smooth(0, 0.55, t); u.uGlint.value = t > 0.55 ? (t - 0.55) * 1.8 : 0; u.uGone.value = Math.max(0, (t - 1.5) * 2)
        if (t >= 0.55 && !fired) { fired = true; for (let i = 0; i < 24; i++) { const a = Math.random() * 6.283; kit.shard(p.set(on.x + Math.cos(a) * r * 0.6, on.y + 0.1 + Math.random() * u.uTall.value, on.z + Math.sin(a) * r * 0.6), v.set(Math.cos(a) * 1.6, 0.3 + Math.random(), Math.sin(a) * 1.6), { g: 6, life: 0.5 + 0.3 * Math.random(), size: 0.02 + 0.03 * r * Math.random(), color: Math.random() < 0.5 ? 0xe8d8b0 : 0xb08a5c }) } }
      } else {
        u.uUp.value = smooth(0, 1.1, t) * 1.15; u.uTail.value = smooth(1.3, 2.0, t) * 1.2
        if (t < 1.6) for (thrown += dt * 55; thrown > 1; thrown--) { const a = Math.random() * 6.283; kit.shard(p.set(on.x + Math.cos(a) * r * 0.6 * Math.random(), on.y + 0.1, on.z + Math.sin(a) * r * 0.6 * Math.random()), v.set(0, 0.3 + on.tall * 0.6, 0), { life: 1.4, size: 0.02 + 0.02 * r * Math.random(), spin: 1.4, r: r * 0.5, color: [0xffe6a8, 0xf3c98a, 0xe8a07a][Math.floor(Math.random() * 3)] }) }
      }
      return t < 2.1
    },
  }
  return effect
}

export const sounds = {
  sinewSnarl: [0.8, () => { const n = hiss(), low = hiss(); return (t) => Math.min(1, t * 30) * Math.min(1, (0.8 - t) * 8) * (0.3 * n(300 + 3000 * t) + 0.3 * low(180) * (0.6 + 0.4 * Math.sin(t * 70))) }],
  sinewSnap: [0.6, () => { const n = hiss(), low = hiss(), tk = tone(); return (t) => 0.7 * Math.min(1, t * 200) * (0.9 * n(5500) * Math.exp(-t * 40) + 0.9 * tk(120 - 60 * Math.min(1, t * 6)) * Math.exp(-t * 9) + 0.3 * low(300) * Math.exp(-t * 14)) }],
  sinewSwish: [0.5, () => { const n = hiss(); return (t) => Math.min(1, t * 40) * Math.min(1, (0.5 - t) * 30) * 0.8 * n(900 + 5000 * bell(t, 0.25, 0.12)) * bell(t, 0.25, 0.14) }],
  sinewRake: [0.8, () => { const n = hiss(), low = hiss(); return (t) => { let s = 0; for (let i = 0; i < 3; i++) { const k = t - i * 0.07; if (k > 0) s += n(3000 + 3500 * Math.exp(-k * 8)) * Math.exp(-k * 11) } return Math.min(1, t * 300) * (0.6 * s + 0.9 * low(220) * Math.exp(-t * 16)) * Math.min(1, (0.8 - t) * 10) } }],
  sinewRush: [0.9, () => { const n = hiss(), low = hiss(); return (t) => Math.min(1, t * 20) * Math.min(1, (0.9 - t) * 12) * (t / 0.9) ** 1.4 * (0.7 * n(250 + 1400 * t) + 1.0 * low(130) * (0.55 + 0.45 * Math.abs(Math.sin(t * t * 38)))) }],
  sinewSlam: [0.9, () => { const n = hiss(), low = hiss(), tk = tone(); return (t) => 0.65 * Math.min(1, t * 300) * Math.min(1, (0.9 - t) * 10) * (1.0 * tk(80 - 45 * Math.min(1, t * 5)) * Math.exp(-t * 7) + 0.9 * n(2800) * Math.exp(-t * 22) + 0.5 * low(500) * Math.exp(-t * 9)) }],
  sinewDust: [1.0, () => { const n = hiss(), top = hiss(); let drip = 0; return (t) => { if (Math.random() < 40 / RATE && t > 0.45) drip = 1; drip *= 0.998; return Math.min(1, t * 30) * Math.min(1, (1 - t) * 6) * (0.9 * n(500 + 3000 * bell(t, 0.3, 0.15)) * bell(t, 0.3, 0.18) + 0.5 * top(4500) * drip + 0.5 * n(300) * bell(t, 0.55, 0.15)) } }],
  sinewPaws: [1.0, () => { const th = tone(), a = tone(), b = tone(), n = hiss(); return (t) => { let s = 0; for (let i = 0; i < 7; i++) { const k = t - 0.04 - i * 0.11; if (k > 0) s += (th(95 - 25 * Math.min(1, k * 20)) + 0.3 * n(600)) * Math.exp(-k * 28) } const k2 = Math.max(0, t - 0.85); return Math.min(1, t * 200) * Math.min(1, (1 - t) * 8) * (0.7 * s + 0.35 * (a(660) + 0.7 * b(990)) * (k2 > 0 ? Math.exp(-k2 * 9) * Math.min(1, k2 * 100) : 0)) } }],
  sinewTalon: [1.3, () => { const n = hiss(), g = hiss(), tk = tone(); return (t) => { let s = 0; for (let i = 0; i < 6; i++) { const k = t - 0.03 - i * 0.06; if (k > 0) s += g(700 + 900 * i) * Math.exp(-k * 16) } const c = t - 0.8; return Math.min(1, t * 200) * Math.min(1, (1.3 - t) * 8) * (0.8 * s + 0.35 * n(1400) * bell(t, 0.35, 0.25) * (0.6 + 0.4 * Math.sin(t * 160)) + (c > 0 ? 0.9 * tk(230) * Math.exp(-c * 22) + 0.6 * n(4000) * Math.exp(-c * 40) : 0)) } }],
  sinewRoar: [1.3, () => { const a = tone(), b = tone(), n = hiss(); return (t) => { const e = bell(t, 0.5, 0.32), hz = 95 + 30 * bell(t, 0.5, 0.3) + 6 * Math.sin(t * 52); return 0.75 * Math.min(1, t * 12) * Math.min(1, (1.3 - t) * 6) * e * (0.6 * a(hz) + 0.4 * b(hz * 2.01 + 3) + 0.5 * n(500 + 900 * e) * (0.7 + 0.3 * Math.sin(t * 70))) } }],
  sinewBrace: [1.3, () => { const n = hiss(), tk = tone(), c = tone(); return (t) => { const creak = n(380 + 200 * Math.sin(t * 9)) * (0.5 + 0.5 * Math.sin(t * 95)) * Math.min(1, t / 0.4) * (t < 0.5 ? 1 : 0); const k = t - 0.5; return 0.75 * Math.min(1, t * 50) * Math.min(1, (1.3 - t) * 8) * (0.55 * creak + (k > 0 ? 1.0 * tk(62) * Math.exp(-k * 8) + 0.6 * n(1000) * Math.exp(-k * 30) + 0.25 * c(440) * Math.exp(-k * 5) : 0)) } }],
  sinewMend: [2.0, () => { const f = [330, 440, 554].map((hz) => [hz, tone()]), n = hiss(); return (t) => Math.min(1, t * 6) * Math.min(1, (2 - t) * 2.5) * (f.reduce((s, [hz, a], i) => s + 0.22 * a(hz * (1 + 0.004 * Math.sin(t * 5 + i))) * bell(t, 0.8 + 0.12 * i, 0.55), 0) + 0.12 * n(3500) * bell(t, 0.9, 0.5)) }],
}

export default (kit) => ({ strike: blow(kit), hinder: hinder(kit), ward: ward(kit) })