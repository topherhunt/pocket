// Frost. Ice is cut gems: deep blue and cyan facets with white edges and a sun glint. It grows in sudden jerks, locks, then shatters facet by facet. Ground frost is hexagonal plates carrying fern stars, with a hard white front.
import THREE from '../../three-instance.js'
import { RATE, hiss, tone, bell } from '../synth.js'
import { NOISE, TRACK, LIE, Track, Lie, fxMesh, shape } from './kit.js'

const fit = (a, lo, hi) => Math.min(hi, Math.max(lo, a))
const ICE = [0xeaffff, 0x8fe8ff, 0x2f9bff, 0xffffff]
const NEVER = 1e9
const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3()

// --- crystals: one InstancedBufferGeometry of a six-sided prism with a long pointed tip and a short point below --------------------------------------
// Per vertex: position = (angle 0..1, level 0 base / 1 shoulder / 2 apex / 3 lower point, face centre angle); bary and mask give white edges that skip the hidden diagonals.
function crystalBase() {
  const pos = [], bary = [], mask = []
  const tri = (a, b, c, m) => { [a, b, c].forEach((v, i) => { pos.push(...v); bary.push(i === 0 ? 1 : 0, i === 1 ? 1 : 0, i === 2 ? 1 : 0); mask.push(...m) }) }
  for (let i = 0; i < 6; i++) {
    const a = i / 6, b = (i + 1) / 6, f = (i + 0.5) / 6
    tri([a, 0, f], [b, 0, f], [b, 1, f], [1, 0, 1]); tri([a, 0, f], [b, 1, f], [a, 1, f], [1, 1, 0]); tri([a, 1, f], [b, 1, f], [f, 2, f], [1, 1, 1]); tri([b, 0, f], [a, 0, f], [f, 3, f], [1, 1, 1])
  }
  return shape({ position: [3, pos], bary: [3, bary], mask: [3, mask] })
}

// ia: root xyz, length. ib: axis xyz, radius. ic: start, grow (s), break, seed. id: flight end xyz, launch time (NEVER = stays put).
const CRYSTAL_VERT = /* glsl */ `
  attribute vec3 bary, mask; attribute vec4 ia, ib, ic, id; uniform float uTime; varying vec3 vP, vB; varying vec4 vK; varying float vBlade;
  ${NOISE}
  void main() {
    float k = clamp((uTime - ic.x) / ic.y, 0.0, 1.0), seed = ic.w;
    float g = k > 0.0 ? (floor(k * 5.0) + smoothstep(0.0, 0.3, fract(k * 5.0))) / 5.0 : 0.0;
    float sh = clamp((uTime - ic.z) / 0.35, 0.0, 1.0), f = clamp((uTime - id.w) / max(ic.z - id.w, 0.001), 0.0, 1.0);
    vec3 root = ia.xyz, axis = normalize(ib.xyz);
    if (f > 0.0) { vec3 to = id.xyz - ia.xyz; float e = f * f; root = ia.xyz + to * e + vec3(0.0, 0.4 * length(to) * e * (1.0 - e), 0.0); axis = normalize(mix(axis, normalize(to), smoothstep(0.0, 0.25, f))); }
    vec3 up = abs(axis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0), sd = normalize(cross(axis, up)), qd = cross(axis, sd);
    float cid = mod(floor(position.x * 6.0 + 0.5), 6.0), lv = position.y, len = ia.w * g;
    float blade = step(10.0, seed), shoulder = mix(0.1 + 0.6 * h2(vec2(seed * 3.1, 7.0)), 0.33, blade), thin = mix(mix(0.5, 1.35, h2(vec2(seed * 2.3, 5.0))), 1.0, blade), flying = id.w < 1e8 ? 1.0 : 0.0;
    float along = lv < 0.5 ? 0.0 : lv < 1.5 ? shoulder : lv < 2.5 ? 1.0 : -(0.12 + 0.28 * flying);
    float rad = lv < 1.5 ? ib.w * thin * mix(0.6 + 0.8 * h2(vec2(cid, seed * 17.0)), 0.9 + 0.2 * h2(vec2(cid, seed * 17.0)), blade) * (lv < 0.5 ? 1.0 : 0.85) : 0.0;
    rad *= smoothstep(0.0, 0.08, g) * mix(0.55, 1.0, g);
    float ang = position.x * 6.2832 + seed * 6.0 + 0.3 * (h2(vec2(cid, seed * 9.0)) - 0.5);
    vec3 p = root + axis * (len * along - ia.w * 0.06) + (sd * cos(ang) + qd * sin(ang)) * rad;
    if (lv > 1.5) p += (sd * cos(seed * 9.0) + qd * sin(seed * 9.0)) * ib.w * (lv < 2.5 ? mix(0.9 * thin, 0.05, blade) : 0.2);
    if (sh > 0.0) {
      float tip = mask.y * mask.z, fa = position.z * 6.2832 + seed * 6.0, fh = h2(vec2(position.z * 91.0 + tip * 3.0 + mask.z, seed));
      float hf = tip > 0.5 ? 0.5 + 0.5 * shoulder : (mask.y < 0.5 ? 0.33 : 0.67) * shoulder, ts = sh * 0.35;
      vec3 dirf = sd * cos(fa) + qd * sin(fa), fc = root + axis * len * hf + dirf * ib.w * 0.7;
      p = fc + (p - fc) * (1.0 - smoothstep(0.3, 1.0, sh));
      p += normalize(dirf + axis * 0.4 + vec3(0.0, 0.6, 0.0)) * (0.5 + ia.w * 1.6) * (0.6 + 0.8 * fh) * ts * 2.0 - vec3(0.0, 9.8 * ts * ts, 0.0);
    }
    vP = p; vB = bary + (1.0 - mask); vBlade = blade;
    vK = vec4(position.x * 6.0 - (position.z * 6.0 - 0.5), min(position.y, 2.0) * 0.5, position.z * 6.0, seed);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`
const CRYSTAL_FRAG = /* glsl */ `
  uniform vec3 uSun; uniform float uTime; varying vec3 vP, vB; varying vec4 vK; varying float vBlade;
  ${NOISE}
  float ln(float d) { return 1.0 - smoothstep(0.8, 1.8, d / max(fwidth(d), 1e-5)); }
  void main() {
    vec3 n = normalize(cross(dFdx(vP), dFdy(vP))), v = normalize(cameraPosition - vP);
    if (dot(n, v) < 0.0) n = -n;
    float fh = h2(vec2(floor(vK.z + 0.5), vK.w * 13.0)), lit = dot(n, uSun) * 0.5 + 0.5;
    vec3 c = mix(vec3(0.03, 0.17, 0.56), vec3(0.1, 0.58, 0.93), smoothstep(0.1, 0.9, lit * 0.75 + fh * 0.4));
    c = mix(c, vec3(0.5, 0.94, 1.0), 0.5 * smoothstep(0.5, 1.0, vK.y));
    c = mix(c, vec3(0.55, 0.95, 1.0), 0.45 * pow(1.0 - max(dot(n, v), 0.0), 2.0));
    c = mix(c, vec3(0.75, 0.97, 1.0), 0.6 * ln(vK.x - 0.5));
    c = mix(c, vec3(1.0), smoothstep(0.5, 0.7, pow(max(dot(n, normalize(uSun + v)), 0.0), 40.0)));
    c = mix(c, vec3(0.9, 1.0, 1.0), vBlade * 0.7 * smoothstep(0.82, 1.0, sin(vP.y * 5.0 + atan(vP.z, vP.x) * 2.0 - uTime * 9.0)));
    c = mix(c, vec3(0.96, 0.995, 1.0), ln(min(min(vB.x, vB.y), vB.z)));
    gl_FragColor = vec4(c, 1.0);
  }`

/** `N` crystals in one draw. add() takes times in seconds from the start of the effect; update(t) throws shards where each one shatters. */
function crystals(kit, name, N) {
  const g = new THREE.InstancedBufferGeometry(), base = crystalBase(), at = {}, T = { t0: 0 }
  for (const k of ['position', 'bary', 'mask']) g.setAttribute(k, base.attributes[k])
  for (const k of ['ia', 'ib', 'ic', 'id']) g.setAttribute(k, at[k] = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage))
  g.instanceCount = N
  const brk = new Float32Array(N), pop = new Uint8Array(N), mid = new Float32Array(N * 4)
  let n = 0
  return {
    mesh: fxMesh(kit, name, g, { vertexShader: CRYSTAL_VERT, fragmentShader: CRYSTAL_FRAG }),
    begin() { n = 0; T.t0 = kit.now; pop.fill(1); for (let i = 0; i < N; i++) { at.ic.array[i * 4] = NEVER; at.ic.array[i * 4 + 1] = 1; at.ic.array[i * 4 + 2] = NEVER } },
    /** root and axis are [x, y, z]; dest and launch make it fly from root to dest, starting at `launch`. */
    add({ root, axis, len, rad, t0, grow = 0.3, end, blade = false, seed = Math.random() + (blade ? 10 : 0), dest = root, launch = NEVER }) {
      if (n >= N) throw new Error(`frost: more than ${N} crystals in ${name}`)
      const i = n++, a = new THREE.Vector3(...axis).normalize()
      at.ia.array.set([...root, len], i * 4); at.ib.array.set([a.x, a.y, a.z, rad], i * 4)
      at.ic.array.set([T.t0 + t0, grow, T.t0 + end, seed], i * 4)
      at.id.array.set([...dest, launch === NEVER ? NEVER : T.t0 + launch], i * 4)
      brk[i] = end; pop[i] = 0
      mid.set([dest[0] + a.x * len * 0.5, dest[1] + a.y * len * 0.5, dest[2] + a.z * len * 0.5, len], i * 4)
      return i
    },
    commit() { for (const k in at) at[k].needsUpdate = true },
    update(t) {
      for (let i = 0; i < n; i++) {
        if (pop[i] || t < brk[i]) continue
        pop[i] = 1
        const len = mid[i * 4 + 3]
        for (let j = 0, m = Math.min(12, 4 + Math.round(len * 8)); j < m; j++) {
          const a = Math.random() * 6.283, s = 0.8 + 2.2 * Math.random() * Math.sqrt(len)
          kit.shard(_p.set(mid[i * 4], mid[i * 4 + 1], mid[i * 4 + 2]), _v.set(Math.cos(a) * s, 1 + 2.5 * Math.random(), Math.sin(a) * s), { g: 9.8, life: 0.5 + 0.5 * Math.random(), size: len * (0.03 + 0.07 * Math.random() ** 2), color: ICE[(Math.random() * 4) | 0] })
        }
      }
    },
  }
}

/** A crystal standing on the ground at x, z, tilted `tilt` rad from upright toward world angle `bearing`. */
function stand(kit, C, x, z, o) {
  const s = Math.sin(o.tilt ?? 0)
  C.add({ ...o, root: [x, kit.ground.heightAt(x, z), z], axis: [s * Math.cos(o.bearing ?? 0), Math.cos(o.tilt ?? 0), s * Math.sin(o.bearing ?? 0)] })
}

// --- ground frost: hexagonal plates, each with a fern star, growing outward in steps behind a white front ----------------
function grid(nx, ny, x0) {
  const pos = [], index = []
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) pos.push(x0 + (i / nx) * (1 - x0), (j / ny) * 2 - 1, 0)
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const a = i * (ny + 1) + j, b = a + ny + 1; index.push(a, b, a + 1, a + 1, b, b + 1) }
  return shape({ position: [3, pos] }, index)
}
const SHEET_FRAG = (cell) => /* glsl */ `
  uniform float uTime, uFront, uCell, uGone, uRun, uWide, uReach; uniform vec3 uDeep, uMid, uLite; varying vec2 vS;
  ${NOISE}
  vec4 hexOf(vec2 uv) { vec2 r = vec2(1.0, 1.7320508), h = r * 0.5, a = mod(uv, r) - h, b = mod(uv - h, r) - h, gv = dot(a, a) < dot(b, b) ? a : b; return vec4(gv, uv - gv); }
  float ln(float d) { return 1.0 - smoothstep(0.6, 1.5, d / max(fwidth(d), 1e-5)); }
  void main() {
    vec4 hx = hexOf(vS / uCell);
    vec2 cen = hx.zw * uCell, lp = hx.xy * 2.0;
    float seed = h2(hx.zw * 1.7 + 4.1);
    ${cell}
    if (!ok || h2(hx.zw * 2.3 + 9.0) < 0.1) discard;
    float rr = (uFront - arr) / (uCell * 1.6);
    if (rr <= 0.0) discard;
    float r = rr >= 1.0 ? 1.0 : (floor(rr * 4.0) + 0.45) / 4.0;
    float melt = clamp((uGone - seed * 0.45) * 2.5, 0.0, 1.0), rv = r * (1.0 - melt);
    float hv = max(dot(abs(lp), vec2(0.5, 0.866)), abs(lp.x)) / 0.9;
    if (hv > rv || rv < 0.04) discard;
    float rel = hv / rv, ang = atan(lp.y, lp.x), sector = floor((ang + 3.14159) / 1.0472), wh = h2(vec2(sector, seed * 31.0));
    vec3 c = mix(uDeep, uMid, 0.15 + 0.85 * wh);
    c = mix(c, uLite, 0.35 * (1.0 - rel));
    float rl = length(lp), a6 = mod(ang + 3.14159, 1.0472) - 0.5236;
    vec2 f = vec2(rl * cos(a6), rl * abs(sin(a6)));
    float bu = fract(f.x * 3.2) / 3.2, fern = min(f.y, bu < 0.22 ? abs(f.y - bu * 1.3) * 0.62 : 1.0);
    c = mix(c, uLite, 0.85 * ln(fern) * step(0.1, f.x) * step(rel, 0.93));
    c = mix(c, vec3(0.96, 0.995, 1.0), smoothstep(0.88, 0.94, rel));
    c = mix(c, vec3(0.92, 1.0, 1.0), 0.85 * clamp(1.0 - (uFront - arr) / (uCell * 0.9), 0.0, 1.0));
    c = mix(c, vec3(1.0), 0.8 * step(0.95, h2(vec2(sector, seed * 31.0 + floor(uTime * 1.5)))));
    gl_FragColor = vec4(c, 1.0);
  }`
const TRACK_CELL = 'float ramp = smoothstep(0.0, uReach, cen.x); bool ok = cen.x > uCell && cen.x < uRun - uCell && abs(cen.y) < uWide * (0.28 + 0.72 * ramp) * (0.45 + 0.55 * seed); float arr = cen.x + 0.45 * abs(cen.y);'
const LIE_CELL = 'bool ok = length(cen) < uWide * (0.7 + 0.3 * seed); float arr = length(cen);'

/** A sheet of frost down a Track, or about a spot (Lie). uWide: half the width or the radius. */
function sheet(kit, mode, [deep, mid, lite] = [[0.05, 0.28, 0.68], [0.18, 0.72, 0.98], [0.75, 0.96, 1]]) {
  const track = mode === 'track', base = track ? new Track(kit.ground) : new Lie(kit.ground), V = (a) => ({ value: new THREE.Vector3(...a) })
  const u = { ...base.uniforms, uFront: { value: 0 }, uCell: { value: 0.3 }, uGone: { value: 0 }, uRun: { value: 1 }, uWide: { value: 1 }, uReach: { value: 1 }, uDeep: V(deep), uMid: V(mid), uLite: V(lite) }
  const vert = track
    ? `uniform float uRun, uWide, uCell; varying vec2 vS; ${TRACK} void main() { float s = position.x * uRun, w = position.y * (uWide + 2.0 * uCell); vS = vec2(s, w); gl_Position = projectionMatrix * viewMatrix * vec4(onTrack(s, w) + vec3(0.0, 0.05, 0.0), 1.0); }`
    : `uniform float uWide, uCell; varying vec2 vS; ${LIE} void main() { vec2 d = position.xy * (uWide + 2.0 * uCell); vS = d; gl_Position = projectionMatrix * viewMatrix * vec4(onLie(d) + vec3(0.0, 0.05, 0.0), 1.0); }`
  let geo
  if (track) geo = grid(56, 16, 0)
  else {
    const pos = [], index = [], N = 22
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) pos.push((i / N) * 2 - 1, (j / N) * 2 - 1, 0)
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, b = a + N + 1; index.push(a, b, a + 1, a + 1, b, b + 1) }
    geo = shape({ position: [3, pos] }, index)
  }
  return { base, u, mesh: fxMesh(kit, 'frost-sheet', geo, { uniforms: u, vertexShader: vert, fragmentShader: SHEET_FRAG(track ? TRACK_CELL : LIE_CELL) }) }
}

// --- snowflakes: camera-facing six-armed flakes that fly in from a start point and orbit a centre ------------------------
// fa: phase, orbit radius, height, size (m). fb: start, fly time, spin (rad/s), kind + seed (kind 1 is a sigil with a ring). fc: start point xyz, end time.
const FLAKE_VERT = /* glsl */ `
  attribute vec4 fa, fb, fc; uniform float uTime, uSink; uniform vec3 uCenter; varying vec2 vQ; varying float vKind, vSeed;
  void main() {
    float age = uTime - fb.x, kind = floor(fb.w), seed = fb.w - kind, e = clamp(age / max(fb.y, 0.001), 0.0, 1.0), a = fa.x + fb.z * max(age, 0.0);
    e = e * e * (3.0 - 2.0 * e);
    vec3 orb = uCenter + vec3(cos(a), 0.0, sin(a)) * fa.y * (1.0 + 0.12 * sin(age * 3.0 + seed * 40.0)) + vec3(0.0, fa.z - uSink * max(age, 0.0) + 0.06 * sin(age * 4.0 + seed * 30.0), 0.0);
    vec3 c = mix(fc.xyz, orb, e) + normalize(vec3(orb.z - fc.z, 0.0, fc.x - orb.x) + 1e-4) * sin(e * 3.1416) * (seed - 0.5) * 1.2;
    float size = fa.w * smoothstep(0.0, 0.3, age) * (1.0 - smoothstep(fc.w - 0.45 - seed * 0.2, fc.w, uTime));
    float rot = seed * 6.2832 + uTime * (seed - 0.5) * 3.0 + kind * uTime * 0.8, cr = cos(rot), sr = sin(rot);
    vec2 q = position.xy, qr = vec2(q.x * cr - q.y * sr, q.x * sr + q.y * cr);
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), upv = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vQ = q; vKind = kind; vSeed = seed;
    gl_Position = projectionMatrix * viewMatrix * vec4(c + (right * qr.x + upv * qr.y) * size, 1.0);
  }`
const FLAKE_FRAG = /* glsl */ `
  varying vec2 vQ; varying float vKind, vSeed;
  void main() {
    float r = length(vQ), a = atan(vQ.y, vQ.x), a6 = mod(a + 0.5236, 1.0472) - 0.5236;
    vec2 f = vec2(r * cos(a6), r * abs(sin(a6))), dir = vec2(0.5, 0.866), pb = f - vec2(0.36, 0.0), pc = f - vec2(0.62, 0.0);
    float arm = max(f.y - 0.12 * (1.0 - 0.4 * f.x), f.x - (vKind > 0.5 ? 0.78 : 0.9));
    float d = min(min(arm, length(pb - dir * clamp(dot(pb, dir), 0.0, 0.3)) - 0.08), min(length(pc - dir * clamp(dot(pc, dir), 0.0, 0.22)) - 0.07, r - 0.17));
    if (vKind > 0.5) d = min(d, max(abs(r - 0.93) - 0.03, fract(a * 2.865) - 0.6));
    if (d > 0.0) discard;
    vec3 c = mix(vec3(0.05, 0.35, 0.85), vec3(0.4, 0.88, 1.0), 0.8 * (1.0 - r));
    vec3 rim = vec3(0.95, 1.0, 1.0);
    if (vKind < 0.5 && vSeed > 0.6) { c = vec3(0.97, 1.0, 1.0); rim = vec3(0.12, 0.45, 0.92); }
    gl_FragColor = vec4(mix(c, rim, smoothstep(-0.05, -0.02, d)), 1.0);
  }`

/** `N` flakes in one draw: set() each, then commit(). */
function flakes(kit, N) {
  const g = new THREE.InstancedBufferGeometry(), at = {}
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  for (const k of ['fa', 'fb', 'fc']) g.setAttribute(k, at[k] = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4).setUsage(THREE.DynamicDrawUsage))
  g.instanceCount = N
  const u = { uCenter: { value: new THREE.Vector3() }, uSink: { value: 0 } }
  let n = 0, T0 = 0
  return {
    u, N,
    mesh: fxMesh(kit, 'frost-flakes', g, { uniforms: u, vertexShader: FLAKE_VERT, fragmentShader: FLAKE_FRAG }),
    begin() { n = 0; T0 = kit.now; for (let i = 0; i < N; i++) { at.fb.array[i * 4] = NEVER; at.fc.array[i * 4 + 3] = NEVER } },
    add({ phase = Math.random() * 6.283, rad, h, size, t0, fly, spin, kind = 0, start, end }) {
      if (n >= N) throw new Error('frost: too many flakes')
      const i = n++
      at.fa.array.set([phase, rad, h, size], i * 4); at.fb.array.set([T0 + t0, fly, spin, kind + Math.random() * 0.999], i * 4); at.fc.array.set([...start, T0 + end], i * 4)
    },
    commit() { for (const k in at) at[k].needsUpdate = true },
  }
}

// --- the four effects --------------------------------------------------------------------------------------------------
function strike(kit) {
  const N = 9, C = crystals(kit, 'frost-lances', N), S = sheet(kit, 'lie'), way = { x: 1, z: 0 }
  const fl = { r: new Float32Array(N * 3), d: new Float32Array(N * 3), a: new Float32Array(N), b: new Float32Array(N) }
  let hit, done, n = 0
  return {
    meshes: [C.mesh, S.mesh],
    sounds: ['frostLance', 'frostShatter'],
    play({ move, from, to, miss: wide }) {
      const dx = to.x - from.x, dz = to.z - from.z, d = Math.hypot(dx, dz) || 1, heart = to.heart
      way.x = dx / d; way.z = dz / d
      const L = fit(0.4 + 0.3 * from.size + 0.25 * to.size + move.power * 0.004, 0.45, 2.4), shoulder = from.y + from.aloft + from.tall * 0.95 + 0.15
      const lead = from.long * 0.3 + 0.2 + L * 0.15, sp = fit(L * 0.17, 0.12, 0.4), aimY = Math.max(heart.y, to.y + to.aloft + to.tall * 0.6)
      n = N
      C.begin()
      let first = NEVER, last = 0
      for (let i = 0; i < N; i++) {
        const k = i - (N - 1) / 2, lat = k * sp, rx = from.x + way.x * (lead - Math.abs(k) * 0.05 * L) - way.z * lat, rz = from.z + way.z * (lead - Math.abs(k) * 0.05 * L) + way.x * lat
        const ry = shoulder + 0.25 * L * (1 - Math.abs(k) / (N / 2)), j = (i * 4) % N, launch = 0.62 + j * 0.06, len = L * (0.85 + 0.3 * Math.random())
        const stuck = i % 3 === 1, ang = (i / N) * 6.283, ring = to.size * 0.5 + 0.35 + 0.3 * to.size
        let px, pz, py
        if (stuck) { px = to.x + Math.cos(ang) * ring; pz = to.z + Math.sin(ang) * ring; py = kit.ground.heightAt(px, pz) }
        else {
          const sx = (Math.random() - 0.5) * to.size * 0.5 + (wide ? (1.1 + to.size) * (i % 2 ? 1 : -1) : 0)
          px = heart.x - way.z * sx; pz = heart.z + way.x * sx; py = wide ? kit.ground.heightAt(px, pz) + 0.1 : aimY + (Math.random() - 0.5) * to.tall * 0.4
        }
        _v.set(px - rx, py - ry - len * 0.3, pz - rz)
        const dist = _v.length(), fly = 0.26 + dist / 18, end = launch + fly + (stuck ? 0.4 : 0)
        _v.normalize()
        const o = i * 3, ex = px - _v.x * len * 0.9, ey = py - _v.y * len * 0.9, ez = pz - _v.z * len * 0.9
        fl.r.set([rx, ry, rz], o); fl.d.set([ex, ey, ez], o); fl.a[i] = launch; fl.b[i] = launch + fly
        C.add({ root: [rx, ry, rz], axis: [way.x * 0.8 - way.z * k / N, 0.7, way.z * 0.8 + way.x * k / N], len, rad: L * (0.085 + 0.035 * Math.random()), t0: 0.04 + i * 0.04, grow: 0.25, end, dest: [ex, ey, ez], launch })
        first = Math.min(first, launch + fly); last = Math.max(last, end)
      }
      C.commit()
      hit = first; done = last + 0.75
      const tx = heart.x - way.z * (wide ? 1.1 + to.size : 0), tz = heart.z + way.x * (wide ? 1.1 + to.size : 0)
      S.base.lay(tx, tz, 1)
      S.u.uWide.value = 0.45 + 0.4 * L; S.u.uCell.value = 0.2 + 0.08 * L
      return { hit, done }
    },
    update(t, dt) {
      C.update(t)
      for (let i = 0; i < n; i++) {
        const f = (t - fl.a[i]) / (fl.b[i] - fl.a[i])
        if (f <= 0 || f >= 1 || Math.random() > dt * 70) continue
        const e = f * f, o = i * 3, ax = fl.r[o], az = fl.r[o + 2], ay = fl.r[o + 1]
        _p.set(ax + (fl.d[o] - ax) * e, ay + (fl.d[o + 1] - ay) * e, az + (fl.d[o + 2] - az) * e)
        kit.shard(_p, _v.set((Math.random() - 0.5) * 0.6, -0.3 - 0.5 * Math.random(), (Math.random() - 0.5) * 0.6), { g: 4, life: 0.35 + 0.2 * Math.random(), size: 0.025 + 0.04 * Math.random(), color: ICE[(Math.random() * 4) | 0] })
      }
      const over = Math.max(0, t - hit)
      S.u.uFront.value = S.u.uWide.value * 1.3 * (1 - Math.exp(-over * 9)) * (t > hit ? 1 : 0)
      S.u.uGone.value = Math.max(0, over - 0.2) * 1.6
      return t < done
    },
  }
}

function afflict(kit) {
  const S = sheet(kit, 'track'), track = S.base, C = crystals(kit, 'frost-growth', 40), u = S.u
  let hit, reach, past, rain, to0, rho, hail = 0, ringAt, goneAt
  const tf = (s) => 0.1 + (hit - 0.1) * (s / reach) ** (1 / 1.3)
  return {
    meshes: [S.mesh, C.mesh],
    sounds: ['frostCreep', 'frostLock'],
    play({ move, from, to, miss }) {
      const big = fit(0.55 + move.power / 130, 0.7, 1.4), name = move.name
      past = 1.2 + 0.8 * big
      track.lay(from, to, { past, side: 1.6, miss })
      reach = track.far
      hit = fit(0.5 + reach / 7 + (move.power > 90 ? 0.25 : 0), 0.6, 1.15)
      const W = (0.55 + 0.6 * big) * (0.7 + 0.25 * Math.min(to.size, 3))
      u.uRun.value = track.run; u.uWide.value = W; u.uReach.value = reach; u.uCell.value = 0.38 + 0.14 * big
      u.uFront.value = 0; u.uGone.value = 0
      rain = name === 'hailstorm'; hail = 0
      goneAt = hit + 0.95
      ringAt = hit
      C.begin()
      const sx = track.way.x, sz = track.way.z
      for (let i = 0; i < 14; i++) {
        const s = reach * (0.08 + 0.85 * (i + Math.random() * 0.7) / 14), uu = (Math.random() * 2 - 1) * W * (0.3 + 0.6 * s / reach), h = (0.28 + 0.3 * big) * (0.5 + 0.8 * s / reach) * (0.6 + 0.8 * Math.random())
        track.at(s, uu, 0, _p)
        stand(kit, C, _p.x, _p.z, { len: h, rad: h * 0.2, t0: tf(s) + 0.02, grow: 0.3, end: goneAt + Math.random() * 0.2, tilt: 0.25 + 0.2 * Math.random(), bearing: Math.atan2(-Math.sign(uu) * sx, Math.sign(uu) * sz) })
      }
      track.at(reach, 0, 0, _p)
      const cx = _p.x, cz = _p.z
      rho = to.size * 0.45 + 0.4
      const H = Math.max((to.tall + to.aloft) * 1.15 + 0.4 * big, 0.9), n = 9
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.283 + Math.random() * 0.3, h = H * (0.8 + 0.3 * Math.random())
        stand(kit, C, cx + Math.cos(a) * rho, cz + Math.sin(a) * rho, { len: h, rad: fit(h * 0.14, H * 0.1, H * 0.15), t0: hit - 0.08 + i * 0.035, grow: 0.32, end: goneAt + i * 0.02, tilt: Math.atan(0.8 * rho / h), bearing: a + Math.PI })
      }
      for (let i = 0; i < 5; i++) {
        const a = ((i + 0.5) / 5) * 6.283 + Math.random() * 0.4, h = H * (1.3 + 0.35 * Math.random())
        stand(kit, C, cx + Math.cos(a) * rho * 1.9, cz + Math.sin(a) * rho * 1.9, { len: h, rad: fit(h * 0.12, H * 0.1, H * 0.15), t0: hit + 0.05 + i * 0.04, grow: 0.38, end: goneAt + 0.1 + i * 0.03, tilt: Math.atan(rho * 1.3 / h), bearing: a + Math.PI })
      }
      C.commit()
      to0 = { x: cx, y: kit.ground.heightAt(cx, cz), z: cz, r: rho }
      return { hit, done: goneAt + 0.7 }
    },
    update(t, dt) {
      C.update(t)
      const over = t - hit
      u.uFront.value = t < hit ? reach * Math.max(0, (t - 0.1) / (hit - 0.1)) ** 1.3 : reach + (past + u.uWide.value) * (1 - Math.exp(-over * 3))
      u.uGone.value = Math.max(0, t - goneAt) * 1.5
      if (rain && t > hit - 0.3 && t < hit + 0.9) for (hail += dt * 90; hail > 1; hail--) {
        const a = Math.random() * 6.283, r = to0.r * 3 * Math.sqrt(Math.random())
        kit.shard(_p.set(to0.x + Math.cos(a) * r, to0.y + 5, to0.z + Math.sin(a) * r), _v.set(0, -13, 0), { life: 0.4, size: 0.05 + 0.05 * Math.random(), color: Math.random() < 0.5 ? 0xffffff : 0x8fe8ff })
      }
      return t < goneAt + 0.7
    },
  }
}

function hinder(kit) {
  const C = crystals(kit, 'frost-hold', 28), F = flakes(kit, 260)
  let hit, done
  return {
    meshes: [F.mesh, C.mesh],
    sounds: ['frostWhirl', 'frostLock'],
    play({ move, from, to }) {
      const kind = move.effect, head = to.y + to.aloft + to.tall * 0.95, R = 0.3 + 0.55 * to.size, mouth = from.mouth, sc = fit(0.5 + to.size * 0.6, 0.5, 2.4)
      C.begin(); F.begin()
      F.u.uCenter.value.set(to.x, 0, to.z); F.u.uSink.value = 0
      if (kind === 'blind') {
        hit = 0.7; done = hit + 1.4
        for (let i = 0; i < 60; i++) {
          const big = i < 10, t0 = 0.05 + 0.45 * Math.random() ** 2
          F.add({ rad: R * (0.8 + 0.7 * Math.random()), h: head + (Math.random() - 0.4) * to.tall * 0.8, size: (big ? 0.22 + 0.12 * Math.random() : 0.06 + 0.1 * Math.random() ** 2) * sc, t0, fly: 0.35 + 0.3 * Math.random(), spin: 6 + 4 * Math.random(), start: [mouth.x + Math.random() * 0.3, mouth.y + Math.random() * 0.2, mouth.z + Math.random() * 0.3], end: done - 0.2 + Math.random() * 0.2 })
        }
      } else if (kind === 'mark') {
        hit = 0.8; done = hit + 1.3
        F.add({ rad: 0, h: head + 0.5 * sc + 0.3 * to.tall, size: 0.55 * sc + 0.3, t0: 0.25, fly: 0.55, spin: 0, kind: 1, start: [mouth.x, mouth.y, mouth.z], end: done })
        for (let i = 0; i < 10; i++) F.add({ phase: (i / 10) * 6.283, rad: 0.7 * sc + 0.4, h: head + 0.5 * sc + 0.3 * to.tall, size: 0.1 * sc, t0: 0.4 + i * 0.03, fly: 0.4, spin: 1.6, start: [mouth.x, mouth.y, mouth.z], end: done })
        const rho = to.size * 0.55 + 0.2
        for (let i = 0; i < 6; i++) { const a = (i / 6) * 6.283; stand(kit, C, to.x + Math.cos(a) * rho, to.z + Math.sin(a) * rho, { len: 0.5 * to.tall + 0.3, rad: 0.07 + 0.05 * to.tall, t0: 0.5 + i * 0.03, grow: 0.3, end: done - 0.1, tilt: 0.15, bearing: a }) }
      } else if (kind === 'root') {
        hit = 0.5; done = hit + 1.4
        const rho = 0.45 * to.size + 0.25, H = 0.75 * to.tall + 0.5
        for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283; stand(kit, C, to.x + Math.cos(a) * rho, to.z + Math.sin(a) * rho, { len: H * (0.9 + 0.3 * Math.random()), rad: H * 0.2, t0: 0.12 + i * 0.02, grow: 0.25, end: done - 0.1 + i * 0.01, tilt: Math.atan2(rho * 1.1, H * 0.9), bearing: a + Math.PI + 0.35 }) }
        for (let i = 0; i < 10; i++) { const a = ((i + 0.5) / 10) * 6.283; stand(kit, C, to.x + Math.cos(a) * rho * 1.7, to.z + Math.sin(a) * rho * 1.7, { len: H * (0.6 + 0.4 * Math.random()), rad: H * 0.17, t0: 0.18 + i * 0.02, grow: 0.25, end: done - 0.05 + i * 0.01, tilt: 0.35, bearing: a }) }
      } else if (kind === 'fear') {
        hit = 0.75; done = hit + 1.3
        const H = 1.6 * (to.tall + to.aloft) + 0.6, back = Math.atan2(from.z - to.z, from.x - to.x), off = to.size * 0.5 + 0.35
        for (let i = 0; i < 7; i++) {
          const a = back + (i - 3) * 0.6, h = H * (0.55 + 0.45 * (1 - Math.abs(i - 3) / 3)) * (0.9 + 0.2 * Math.random())
          stand(kit, C, to.x + Math.cos(a) * off, to.z + Math.sin(a) * off, { len: h, rad: H * 0.1, t0: 0.2 + Math.abs(i - 3) * 0.08, grow: 0.55, end: done - 0.1 + i * 0.01, tilt: Math.atan2(off * 0.9, h), bearing: a + Math.PI })
        }
        F.u.uSink.value = 0.9
        for (let i = 0; i < 70; i++) F.add({ rad: R * (1 + 1.4 * Math.random()), h: head + 1.2 * to.tall + 0.8 + 0.6 * Math.random(), size: (0.06 + 0.07 * Math.random()) * sc, t0: 0.3 + 0.7 * Math.random(), fly: 0.001, spin: 0.5 + Math.random(), start: [to.x, head, to.z], end: done - 0.2 })
      } else throw new Error(`frost hinder: no effect ${kind}`)
      C.commit(); F.commit()
      return { hit, done }
    },
    update(t) { C.update(t); return t < done },
  }
}

function ward(kit) {
  const C = crystals(kit, 'frost-ward', 20), S = sheet(kit, 'lie'), u = S.u
  let hit, done, heal, rad, cx, cz, cy
  return {
    meshes: [C.mesh, S.mesh],
    sounds: ['frostChime', null],
    play({ move, to }) {
      heal = move.effect === 'heal'
      hit = heal ? 0.7 : 0.8; done = hit + 1.4
      const rho = to.size * 0.45 + 0.2, H = Math.max(to.tall + to.aloft, 0.3), mx = 0.32, tint = heal ? [[0.2, 0.62, 0.8], [0.45, 0.88, 0.95], [0.9, 1, 1]] : [[0.05, 0.28, 0.68], [0.18, 0.72, 0.98], [0.75, 0.96, 1]]
      cx = to.x; cz = to.z; cy = to.y
      C.begin()
      if (heal) {
        for (let i = 0; i < 7; i++) { const a = (i / 7) * 6.283 + 0.3; stand(kit, C, cx + Math.cos(a) * rho * 1.25, cz + Math.sin(a) * rho * 1.25, { len: 0.3 * H + 0.2, rad: 0.05 + 0.05 * H, t0: 0.25 + i * 0.09, grow: 0.5, end: done - 0.15, tilt: 0.4, bearing: a }) }
        for (let i = 0; i < 40; i++) kit.shard(_p.set(cx, cy + 0.1, cz), _v.set(0, 0.5 + 0.5 * Math.random(), 0), { life: 1.4, size: 0.03 + 0.03 * Math.random(), r: rho * (0.4 + 0.9 * Math.random()), spin: 2 + 2 * Math.random(), color: Math.random() < 0.5 ? 0xd8fbff : 0x7fdcff, delay: 0.1 + 0.8 * Math.random() })
        rad = rho * 2.2
      } else {
        const top = H * 1.4 + 0.4, tilt = (r) => Math.atan2(r, top)
        for (let i = 0; i < 12; i++) {
          const o = i % 2, a = (i >> 1) / 6 * 6.283 + o * 0.52, r = rho * (o ? 0.72 : 1)
          stand(kit, C, cx + Math.cos(a) * r, cz + Math.sin(a) * r, { blade: true, len: Math.hypot(r, top) * (o ? 0.98 : 1), rad: r * (o ? 0.5 : 0.56), t0: 0.05 + o * 0.12 + (i >> 1) * 0.03, grow: 0.4, end: done - 0.1 + i * 0.005, tilt: tilt(r), bearing: a + Math.PI })
        }
        rad = rho * 1.5
      }
      C.commit()
      S.base.lay(cx, cz, 1)
      u.uWide.value = rad; u.uCell.value = heal ? 0.36 : 0.3 + 0.06 * to.size; u.uFront.value = 0; u.uGone.value = 0
      for (const [k, a] of [['uDeep', tint[0]], ['uMid', tint[1]], ['uLite', tint[2]]]) u[k].value.set(...a)
      return { hit, done }
    },
    update(t) {
      C.update(t)
      u.uFront.value = rad * 1.2 * fit((t - 0.05) / (heal ? 1.0 : 0.5), 0, 1)
      u.uGone.value = Math.max(0, t - (done - 0.7)) * 1.5
      return t < done
    },
  }
}

export const sounds = {
  frostLance: [1.3, () => { const n = hiss(), c = hiss(), p = [tone(), tone()]; let click = 0; return (t) => { if (t < 0.5 && Math.random() < (14 + 140 * t) / RATE) click = 1; click *= 0.992; let sw = 0; for (let i = 0; i < 7; i++) sw += bell(t, 0.5 + i * 0.07, 0.05); sw = Math.min(1, sw); return Math.min(1, t * 80) * Math.min(1, (1.3 - t) / 0.2) * (0.35 * click * c(6500) + 0.55 * sw * n(2500 + 4500 * sw) + 0.12 * sw * p[0](3200) + 0.08 * p[1](4800) * bell(t, 0.8, 0.25)) } }],
  frostShatter: [1.3, () => { const n = hiss(), low = hiss(), p = Array.from({ length: 9 }, (_, i) => ({ at: 0.02 + 0.5 * Math.random() ** 1.5, f: 2400 + 6500 * Math.random(), k: 5 + 6 * Math.random(), g: 0.07 + 0.08 * Math.random() })); return (t) => { let ring = 0; for (const q of p) if (t > q.at) ring += q.g * Math.exp(-(t - q.at) * q.k) * Math.sin(6.2832 * q.f * (t - q.at)); return Math.min(1, t * 200) * (0.8 * n(7000 * Math.exp(-t * 3) + 1500) * Math.exp(-t * 7) + 0.8 * low(150) * Math.exp(-t * 9) + ring) * Math.min(1, (1.3 - t) / 0.2) } }],
  frostCreep: [1.2, () => { const c = hiss(), n = hiss(), p = tone(); let click = 0; return (t) => { if (Math.random() < (20 + 220 * t) / RATE) click = 1; click *= 0.99; return Math.min(1, t * 20) * Math.min(1, (1.2 - t) / 0.15) * (0.4 * click * c(5000) + 0.3 * n(4000 + 2500 * t) * t + 0.09 * p(1900 + 900 * t) * t) } }],
  frostLock: [1.1, () => { const low = hiss(), n = hiss(), a = tone(), b = tone(), s = tone(); return (t) => Math.min(1, t * 300) * Math.min(1, (1.1 - t) / 0.2) * (0.7 * low(110) * Math.exp(-t * 8) + 0.4 * s(95 - 40 * Math.min(1, t * 6)) * Math.exp(-t * 7) + 0.5 * n(6000) * Math.exp(-t * 25) + 0.22 * (a(1850) + 0.6 * b(2790)) * Math.exp(-t * 4.5)) }],
  frostWhirl: [1.5, () => { const n = hiss(), c = hiss(), a = tone(), b = tone(); return (t) => { const e = Math.min(1, t / 0.5) ** 1.4 * Math.min(1, (1.5 - t) / 0.5); return e * (0.6 * n(900 + 1400 * Math.sin(t * 5) ** 2 + 1200 * t) + 0.2 * c(6500) * (0.6 + 0.4 * Math.sin(t * 17)) + 0.07 * (a(2300 + 300 * Math.sin(t * 8)) + b(3100 + 400 * Math.sin(t * 6)))) } }],
  frostChime: [1.7, () => { const t1 = tone(), t2 = tone(), t3 = tone(), t4 = tone(), n = hiss(); return (t) => { const e = Math.min(1, t / 0.12) * Math.exp(-t * 1.8) * Math.min(1, (1.7 - t) / 0.3); return e * (0.22 * t1(880) + 0.2 * t2(1320) + 0.16 * t3(1760) + 0.1 * t4(2640 + 25 * Math.sin(t * 12))) + 0.12 * n(7000) * Math.exp(-t * 3) * Math.min(1, t * 60) } }],
}

export default (kit) => ({ strike: strike(kit), afflict: afflict(kit), hinder: hinder(kit), ward: ward(kit) })
