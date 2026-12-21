// Stone. Rock is worn boulders and spires in warm grey-brown, thrown, heaved and stacked in the world; fractured ground, dust and amber crystal sit under and over them.
import THREE from '../../three-instance.js'
import { RATE, hiss, tone, bell } from '../synth.js'
import { NOISE, LIE, TRACK, Lie, Track, fxMesh, shape } from './kit.js'

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const mix = (a, b, k) => a + (b - a) * k
const ease = (x) => 1 - (1 - clamp(x)) ** 3
const SLATE = 0, UMBER = 1, EARTH = 2, AMBER = 3, ROSE = 4, PALE = 5
const SHARD = [0x7a6e60, 0x8d7a64, 0xd9c8a0, 0xe8dcc0, 0x5a5048]
const GOLD = 0xffd36a, ROSY = 0xffb4c4

// --- the rock: an icosphere pushed about by low noise, then cut flat by planes; unit-ish, flat base at y = -0.35 ------------------
const geoms = new Map()
function rockGeometry(detail) {
  if (geoms.has(detail)) return geoms.get(detail)
  let s = 7
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647
  const planes = [[0, -1, 0, 0.35]]
  for (let k = 0; k < 7; k++) {
    const x = rnd() * 2 - 1, y = rnd() * 1.6 - 0.4, z = rnd() * 2 - 1, l = Math.hypot(x, y, z)
    planes.push([x / l, y / l, z / l, 0.3 + 0.12 * rnd()])
  }
  let ico = new THREE.IcosahedronGeometry(0.5, detail)
  if (ico.index) ico = ico.toNonIndexed()
  const src = ico.attributes.position, P = []
  for (let i = 0; i < src.count; i++) {
    const l = Math.hypot(src.getX(i), src.getY(i), src.getZ(i)), ux = src.getX(i) / l, uy = src.getY(i) / l, uz = src.getZ(i) / l
    const r = 0.5 * (1 + 0.2 * Math.sin(5 * ux + 1.3) * Math.cos(4 * uy + 0.7) + 0.16 * Math.sin(6 * uz + 3 * ux) + 0.1 * Math.sin(11 * uy + 5 * uz))
    const p = [ux * r, uy * r, uz * r]
    for (const [nx, ny, nz, d] of planes) { const e = p[0] * nx + p[1] * ny + p[2] * nz - d; if (e > 0) { p[0] -= nx * e; p[1] -= ny * e; p[2] -= nz * e } }
    P.push(p)
  }
  const key = (p) => `${Math.round(p[0] * 2e3)},${Math.round(p[1] * 2e3)},${Math.round(p[2] * 2e3)}`, smooth = new Map(), face = []
  for (let t = 0; t < P.length; t += 3) {
    const [a, b, c] = [P[t], P[t + 1], P[t + 2]], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    face.push(n)
    for (const p of [a, b, c]) { const m = smooth.get(key(p)) ?? [0, 0, 0]; m[0] += n[0]; m[1] += n[1]; m[2] += n[2]; smooth.set(key(p), m) }
  }
  const norm = (v) => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
  const pos = [], nor = [], edge = []
  P.forEach((p, i) => {
    const f = face[Math.floor(i / 3)], fl = Math.hypot(...f), fn = fl > 1e-9 ? norm(f) : norm(p), sm = norm(smooth.get(key(p)))
    const n = norm([fn[0] * 0.65 + sm[0] * 0.35, fn[1] * 0.65 + sm[1] * 0.35, fn[2] * 0.65 + sm[2] * 0.35])
    pos.push(...p); nor.push(...n); edge.push(clamp((1 - (fn[0] * sm[0] + fn[1] * sm[1] + fn[2] * sm[2])) * 7))
  })
  const g = shape({ position: [3, pos], normal: [3, nor], edge: [1, edge] })
  geoms.set(detail, g)
  return g
}

/** A hexagonal crystal: long flat faces, a pointed tip at y = 0.5, flat base at y = -0.5 (18 triangles). */
function crystalGeometry() {
  if (geoms.has('crystal')) return geoms.get('crystal')
  const N = 6, ring = (y) => Array.from({ length: N }, (_, i) => [Math.cos((i / N) * 6.2832) * 0.5, y, Math.sin((i / N) * 6.2832) * 0.5]), A = ring(-0.5), B = ring(0.12), tip = [0, 0.5, 0]
  const pos = [], nor = []
  const tri = (a, b, c) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    const g = [(a[0] + b[0] + c[0]) / 3, 0, (a[2] + b[2] + c[2]) / 3]
    if (n[0] * g[0] + n[2] * g[2] < 0) { [b, c] = [c, b]; n = n.map((x) => -x) }
    const l = Math.hypot(...n)
    for (const p of [a, b, c]) { pos.push(...p); nor.push(n[0] / l, n[1] / l, n[2] / l) }
  }
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; tri(A[i], A[j], B[j]); tri(A[i], B[j], B[i]); tri(B[i], B[j], tip) }
  const g = shape({ position: [3, pos], normal: [3, nor], edge: [1, pos.map(() => 0).slice(0, pos.length / 3)] })
  geoms.set('crystal', g)
  return g
}

const ROCK_VERT = (lump) => /* glsl */ `
  attribute vec3 iPos, iSize; attribute vec4 iQuat, iLook; attribute float edge;
  varying vec3 vP, vN, vLoc; varying vec4 vL; varying float vE;
  vec3 rot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
  void main() {
    vec3 q = position;
    q.xz *= 1.0 - iLook.w * 0.75 * smoothstep(-0.3, 0.55, q.y);
    q *= 1.0 + ${lump} * sin(dot(position, vec3(9.1, 7.3, 8.2)) + iLook.y * 40.0);
    vLoc = q; vL = iLook; vE = edge;
    vP = rot(iQuat, q * iSize) + iPos;
    vN = rot(iQuat, normal / max(iSize, vec3(0.001)));
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }`
const ROCK_FRAG = /* glsl */ `
  uniform float uTime; uniform vec3 uSun; varying vec3 vP, vN, vLoc; varying vec4 vL; varying float vE;
  ${NOISE}
  void main() {
    vec3 n = normalize(vN);
    float l = 0.7 * (dot(n, uSun) * 0.5 + 0.5) + 0.3 * smoothstep(-0.2, 0.9, n.y) + (vn(vLoc.xz * 3.0 + vL.y * 9.0) - 0.5) * 0.08;
    vec3 dark = vec3(0.15, 0.14, 0.14), mid = vec3(0.33, 0.3, 0.28), top = vec3(0.58, 0.53, 0.47);
    if (vL.x > 4.5) { dark = vec3(0.36, 0.33, 0.3); mid = vec3(0.64, 0.59, 0.52); top = vec3(0.88, 0.83, 0.73); }
    else if (vL.x > 1.5) { dark = vec3(0.3, 0.23, 0.15); mid = vec3(0.55, 0.45, 0.3); top = vec3(0.78, 0.69, 0.47); }
    else if (vL.x > 0.5) { dark = vec3(0.2, 0.15, 0.12); mid = vec3(0.4, 0.31, 0.24); top = vec3(0.64, 0.52, 0.4); }
    float tone = 0.88 + 0.24 * vL.y;
    vec3 c = mix(dark, mid, smoothstep(0.34, 0.37, l));
    c = mix(c, top, smoothstep(0.62, 0.65, l)) * tone + vE * 0.08;
    float dusted = (0.5 + 0.5 * vn(vLoc.xz * 5.0 + vL.y * 5.0)) * smoothstep(0.5, 0.8, n.y);
    c = mix(c, vec3(0.8, 0.71, 0.52), smoothstep(0.3, 0.42, dusted) * 0.6 * step(vL.x, 1.5));
    float moss = step(0.8, vL.y) * step(0.76, vn(vLoc.xz * 9.0 + vL.y * 3.0)) * smoothstep(0.2, 0.6, n.y);
    c = mix(c, vec3(0.34, 0.4, 0.2), moss * 0.85);
    float cr = vn(vLoc.xy * 2.6 + vLoc.z * 2.1 + vL.y * 31.0), w = max(fwidth(cr), 0.012), ad = abs(cr - 0.5);
    c = mix(c, c * 0.22, (1.0 - smoothstep(w * 0.5, w * 1.5, ad)) * 0.9);
    c = mix(c, vec3(1.0, 0.62, 0.16) * (0.85 + 0.15 * sin(uTime * 3.0 + vL.y * 20.0)), (1.0 - smoothstep(0.0, w * 0.6, ad)) * vL.z);
    gl_FragColor = vec4(c, 1.0);
  }`
const CRYSTAL_FRAG = /* glsl */ `
  uniform float uTime; uniform vec3 uSun; varying vec3 vP, vN, vLoc; varying vec4 vL; varying float vE;
  void main() {
    vec3 n = normalize(vN);
    bool amber = vL.x < 3.5;
    vec3 deep = amber ? vec3(0.76, 0.32, 0.06) : vec3(0.72, 0.28, 0.4), mid = amber ? vec3(1.0, 0.62, 0.14) : vec3(0.95, 0.56, 0.66), lite = amber ? vec3(1.0, 0.9, 0.5) : vec3(1.0, 0.88, 0.92);
    float l = 0.65 * (dot(n, uSun) * 0.5 + 0.5) + 0.35 * clamp(vLoc.y + 0.5, 0.0, 1.0);
    vec3 c = mix(deep, mid, smoothstep(0.3, 0.34, l));
    c = mix(c, lite, smoothstep(0.62, 0.66, l));
    c = mix(c, lite, pow(abs(dot(n, normalize(cameraPosition - vP))), 5.0) * 0.55);
    float glint = smoothstep(0.94, 1.0, sin(vLoc.y * 6.0 - uTime * 3.0 + vL.y * 20.0));
    c = mix(c, vec3(1.0, 0.97, 0.88), glint * 0.75 * vL.z);
    gl_FragColor = vec4(c, 1.0);
  }`

const _q = new THREE.Quaternion(), _e = new THREE.Euler()

/** A pool of rocks (or crystals) drawn as one instanced mesh; each is driven by the effect or falls and bounces on its own. */
class Rocks {
  constructor(kit, name, cap, { detail = 2, crystal = false } = {}) {
    this.kit = kit
    this.cap = cap
    this.n = 0
    this.foot = crystal ? 0.5 : 0.35
    const f = (k) => new Float32Array(cap * k), g = new THREE.InstancedBufferGeometry(), base = crystal ? crystalGeometry() : rockGeometry(detail)
    for (const k of ['position', 'normal', 'edge']) g.setAttribute(k, base.attributes[k])
    this.out = { iPos: f(3), iQuat: f(4), iSize: f(3), iLook: f(4) }
    for (const [k, a] of Object.entries(this.out)) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, a.length / cap).setUsage(THREE.DynamicDrawUsage))
    this.g = g
    Object.assign(this, { x: f(1), y: f(1), z: f(1), vx: f(1), vy: f(1), vz: f(1), rx: f(1), ry: f(1), rz: f(1), wx: f(1), wy: f(1), wz: f(1), sx: f(1), sy: f(1), sz: f(1), look: f(4), t0: f(1), life: f(1), phys: f(1), grow: f(1), keep: f(1) })
    this.mesh = fxMesh(kit, name, g, { vertexShader: ROCK_VERT(crystal ? '0.0' : '0.1'), fragmentShader: crystal ? CRYSTAL_FRAG : ROCK_FRAG, side: THREE.FrontSide })
  }

  reset() { this.n = 0 }

  /** A rock of size (sx, sy, sz) m at (x, y, z) (its middle): `phys` makes it fall and bounce, from `t0` s, shrinking away after `life` s more. `taper` narrows its top (0 to 1); `base` keeps its foot on the ground as it grows and shrinks. */
  add(x, y, z, sx, sy, sz, { tint = SLATE, glow = 0, taper = 0, base = 0, t0 = 0, life = 99, phys = 0, v = null, spin = 0, ry = Math.random() * 6.28, rx = 0, rz = 0, grow = 0 } = {}) {
    const i = this.n++
    if (i >= this.cap) throw new Error(`Stone: more than ${this.cap} rocks`)
    this.x[i] = x; this.y[i] = y; this.z[i] = z
    this.vx[i] = v ? v.x : 0; this.vy[i] = v ? v.y : 0; this.vz[i] = v ? v.z : 0
    this.rx[i] = rx; this.ry[i] = ry; this.rz[i] = rz
    this.wx[i] = (Math.random() - 0.5) * spin; this.wy[i] = (Math.random() - 0.5) * spin; this.wz[i] = (Math.random() - 0.5) * spin
    this.sx[i] = sx; this.sy[i] = sy; this.sz[i] = sz
    const k = i * 4
    this.look[k] = tint; this.look[k + 1] = Math.random(); this.look[k + 2] = glow; this.look[k + 3] = taper
    this.t0[i] = t0; this.life[i] = life; this.phys[i] = phys; this.grow[i] = grow; this.keep[i] = base
    return i
  }

  /** Lets a driven rock go: it falls from where it is, at `v` m/s. */
  free(i, vx, vy, vz, spin = 6) { this.phys[i] = 1; this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz; this.wx[i] = (Math.random() - 0.5) * spin; this.wy[i] = (Math.random() - 0.5) * spin; this.wz[i] = (Math.random() - 0.5) * spin }

  step(t, dt) {
    const { ground } = this.kit, o = this.out
    for (let i = 0; i < this.n; i++) {
      const born = t - this.t0[i], k = i * 4
      let size = born < 0 ? 0 : 1
      if (this.grow[i] > 0) size = ease(born / this.grow[i])
      const gone = clamp((born - this.life[i]) / 0.45)
      size *= 1 - gone * gone
      if (this.phys[i] && born >= 0) {
        this.vy[i] -= 13 * dt
        this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.z[i] += this.vz[i] * dt
        this.rx[i] += this.wx[i] * dt; this.ry[i] += this.wy[i] * dt; this.rz[i] += this.wz[i] * dt
        const rad = 0.36 * (this.sx[i] + this.sy[i] + this.sz[i]) / 3, floor = ground.heightAt(this.x[i], this.z[i]) + rad
        if (this.y[i] < floor) {
          this.y[i] = floor
          if (this.vy[i] < -1.5) { this.vy[i] *= -0.3; this.vx[i] *= 0.62; this.vz[i] *= 0.62; this.wx[i] *= 0.5; this.wy[i] *= 0.5; this.wz[i] *= 0.5 } else { this.vy[i] = 0; const f = Math.max(0, 1 - 7 * dt); this.vx[i] *= f; this.vz[i] *= f; this.wx[i] *= f; this.wy[i] *= f; this.wz[i] *= f }
        }
      }
      _q.setFromEuler(_e.set(this.rx[i], this.ry[i], this.rz[i], 'YXZ'))
      o.iPos[i * 3] = this.x[i]
      o.iPos[i * 3 + 1] = this.y[i] + (this.keep[i] ? (size - 1) * this.foot * this.sy[i] : -gone * gone * 0.3 * this.sy[i])
      o.iPos[i * 3 + 2] = this.z[i]
      o.iQuat[k] = _q.x; o.iQuat[k + 1] = _q.y; o.iQuat[k + 2] = _q.z; o.iQuat[k + 3] = _q.w
      o.iSize[i * 3] = this.sx[i] * size; o.iSize[i * 3 + 1] = this.sy[i] * size; o.iSize[i * 3 + 2] = this.sz[i] * size
      o.iLook[k] = this.look[k]; o.iLook[k + 1] = this.look[k + 1]; o.iLook[k + 2] = this.look[k + 2]; o.iLook[k + 3] = this.look[k + 3]
    }
    for (const a of Object.values(this.g.attributes)) if (a.isInstancedBufferAttribute) a.needsUpdate = true
    this.g.instanceCount = this.n
  }
}

/** Flat broken slabs of ground tilted up round a point, between radii r0 and r1; they appear at `t0` and sink after `life`. */
function plates(rocks, ground, cx, cz, n, r0, r1, size, t0, life) {
  for (let k = 0; k < n; k++) {
    const a = ((k + Math.random() * 0.7) / n) * 6.283, d = mix(r0, r1, Math.random()), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, s = size * (0.6 + 0.7 * Math.random())
    rocks.add(x, ground.heightAt(x, z) + s * 0.08, z, s * 1.3, s * 0.3, s * 1.1, { tint: EARTH, t0, life, ry: -a, rz: 0.3 + 0.5 * Math.random(), rx: (Math.random() - 0.5) * 0.3, grow: 0.15 })
  }
}

// --- dust: small lobes, each a card facing you, shaded and depth-tested as a ball; noise frays its rim and eats it away as it fades ---
const DUST = /* glsl */ `
  uniform mat4 projectionMatrix;
  vec3 dustLobe(vec2 o, float rg, vec3 vv, float R, float fray, float fade) {
    float th = atan(o.y, o.x), lo = length(o), fine = 0.6 * vn(o * 5.0 + rg * 31.0 + vec2(uTime * 0.2, -uTime * 0.13)) + 0.4 * vn(o * 15.0 - rg * 23.0 + uTime * 0.3);
    float rho = 0.66 + 0.06 * sin(th * 2.0 + rg * 5.0 + uTime * 0.5) + 0.04 * sin(th * 4.0 - rg * 3.0 - uTime * 0.7) + (fine - 0.5) * (0.5 + 0.5 * fray);
    if (lo > rho || fine < fade * 1.1 - 0.05) discard;
    float z = sqrt(max(0.0, 1.0 - (lo * lo) / (rho * rho)));
    vec4 cl = projectionMatrix * vec4(vv + vec3(o * R * 1.3, z * R * 0.8), 1.0);
    gl_FragDepth = (cl.z / cl.w) * 0.5 + 0.5;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), back = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
    vec3 n = (right * o.x + up * o.y) / rho + back * z;
    float l = 0.6 * dot(n, uSun) + 0.4 * n.y + (vn(o * 2.6 + rg * 17.0) - 0.5) * 0.6 + (fine - 0.5) * 0.9;
    return mix(mix(vec3(0.25, 0.18, 0.12), vec3(0.5, 0.39, 0.27), smoothstep(-0.4, 0.15, l)), vec3(0.74, 0.62, 0.45), smoothstep(0.15, 0.75, l)) * (0.94 + 0.12 * rg);
  }`
const CARD = [[-1, -1], [1, -1], [-1, 1], [-1, 1], [1, -1], [1, 1]]
const FACING = /* glsl */ `
  vec3 facing(vec2 o, float R) { return (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * o.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * o.y) * R * 1.3; }`

// --- the pad: dust puffs, scar, fractures and ripples on the ground about one spot ----------------------------------------------
function padGeometry() {
  const pos = [], nor = [], aux = [], kind = [], cells = []
  const RINGS = 10, SEGS = 32, at = (r, k) => { const a = (k / SEGS) * 6.2832; return [Math.cos(a) * r / RINGS, 0, Math.sin(a) * r / RINGS] }
  for (let r = 0; r < RINGS; r++) for (let k = 0; k < SEGS; k++) for (const p of [at(r, k), at(r + 1, k), at(r, k + 1), at(r, k + 1), at(r + 1, k), at(r + 1, k + 1)]) { pos.push(...p); nor.push(0, 1, 0); aux.push(0, 0, 0, 0); kind.push(0); cells.push(Math.round(Math.hypot(p[0], p[2]) * RINGS), Math.round(((Math.atan2(p[2], p[0]) / 6.2832 + 1) % 1) * SEGS) % SEGS) }
  const K = 16
  for (let b = 0; b < K; b++) {
    const a = (b + Math.random() * 0.8) / K, sp = 0.45 + 0.55 * Math.random(), sz = 0.35 + 1.2 * Math.random() ** 2, dl = Math.random()
    for (const [x, y] of CARD) { pos.push(x, y, 0); nor.push(0, 1, 0); aux.push(a, sp, sz, dl); kind.push(1) }
  }
  const g = shape({ position: [3, pos], normal: [3, nor], aux: [4, aux], kind: [1, kind], dy: [1, kind.map(() => 0)] })
  g.userData.disc = pos.length / 3 - K * CARD.length
  g.userData.cells = cells
  return g
}

const PAD_VERT = /* glsl */ `
  attribute vec4 aux; attribute float kind; attribute float dy; uniform float uR, uAge, uReach, uDust, uLift; varying vec2 vLoc; varying float vKind; varying vec4 vLobe;
  ${LIE}
  ${FACING}
  void main() {
    vec3 vP;
    vKind = kind; vLobe = vec4(0.0);
    if (kind < 0.5) { vLoc = position.xz * uR; vP = onLie(vLoc) + vec3(0.0, 0.03 + dy, 0.0); }
    else {
      float age = max(0.0, uAge - aux.w * 0.25), k = 1.0 - exp(-age * 3.0), live = step(0.001, uAge);
      float a = aux.x * 6.2832, rad = uDust * aux.z * (0.4 + 0.6 * sqrt(k)) * live;
      vec2 d = vec2(cos(a), sin(a)) * (uReach * (0.35 + 0.65 * aux.y) * k + 0.2 * uDust);
      vec3 mid = onLie(d) + vec3(0.0, rad * 0.6 + uLift * k * aux.y, 0.0);
      vLobe = vec4((viewMatrix * vec4(mid, 1.0)).xyz, rad);
      vLoc = position.xy; vKind = 1.0 + aux.x;
      vP = mid + facing(vLoc, rad);
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }`
const PAD_FRAG = /* glsl */ `
  uniform float uTime, uFade, uScarR, uCrackR, uGlow, uGone, uSeed; uniform vec3 uSun, uRings, uRingA;
  varying vec2 vLoc; varying float vKind; varying vec4 vLobe;
  ${NOISE}
  ${DUST}
  float jag(float r, float h) { return (abs(fract(r * 0.9 + h * 5.0) - 0.5) - 0.25) * 0.7 + (abs(fract(r * 2.7 + h * 11.0) - 0.5) - 0.25) * 0.3; }
  float ripple(float r, float a, float R, float A, inout vec3 c) {
    float rag = 0.7 + 0.6 * vn(vec2(a * 3.0 + uSeed, r * 2.0)), d = (r - R) / (0.2 * A * rag + 0.001);
    if (A <= 0.0 || abs(d) > 1.0) return 0.0;
    c = d < 0.0 ? vec3(0.86, 0.77, 0.58) : vec3(0.36, 0.28, 0.2);
    return 1.0;
  }
  void main() {
    if (vKind > 0.5) {
      gl_FragColor = vec4(dustLobe(vLoc, vKind - 1.0, vLobe.xyz, vLobe.w, 0.25, uFade), 1.0);
      return;
    }
    gl_FragDepth = gl_FragCoord.z;
    float r = length(vLoc), a = atan(vLoc.y, vLoc.x), wob = vn(vLoc * 1.3 + uSeed);
    vec3 c = vec3(0.0); float on = 0.0;
    float sc = r - uScarR * (0.6 + 0.8 * wob);
    if (sc < 0.0) { c = mix(vec3(0.27, 0.19, 0.12), vec3(0.6, 0.47, 0.3), smoothstep(-0.12, 0.0, sc)); on = 1.0; }
    if (uCrackR > 0.0) {
      float cell = (a + 3.14159) * 7.0 / 6.28319, id = floor(cell), h = h2(vec2(id, uSeed)), h3 = h2(vec2(id + 9.0, uSeed));
      float mid = (id + 0.5 + (h - 0.5) * 0.3) * 6.28319 / 7.0 - 3.14159, len = uCrackR * (0.3 + 0.7 * h3);
      float v = atan(sin(a - mid), cos(a - mid)) * r - jag(r, h), w = (0.03 + 0.03 * uCrackR) * pow(clamp(1.0 - r / len, 0.0, 1.0), 0.7) * (0.6 + 0.8 * h2(vec2(floor(r * 5.0), id)));
      float id2 = floor(cell - 0.5), g = h2(vec2(id2 + 3.0, uSeed)), off = (cell - 1.0 - id2) * 6.28319 / 7.0;
      float ch = r * cos(off) + sin(off * 9.0 + g * 6.0) * 0.06 * r, step1 = uCrackR * (0.24 + 0.14 * g), step2 = uCrackR * (0.5 + 0.16 * g);
      float d1 = r < len ? abs(v) - w : 9.0, d2 = abs(ch - step1) - 0.02 - 0.012 * uCrackR, d3 = g > 0.45 ? abs(ch - step2) - 0.015 - 0.008 * uCrackR : 9.0;
      float best = min(d1, min(d2, d3)), sd = best == d1 ? v : (best == d2 ? ch - step1 : ch - step2);
      if (best < 0.0) {
        on = 1.0;
        c = sd > 0.0 && best > -0.4 * w ? vec3(0.34, 0.25, 0.17) : vec3(0.08, 0.055, 0.04);
        c = mix(c, vec3(1.0, 0.6, 0.14), uGlow * exp(-r / (0.3 * uCrackR + 0.2)) * clamp(-best / max(w, 0.02), 0.0, 1.0));
      }
    }
    float rp = ripple(r, a, uRings.x, uRingA.x, c) + ripple(r, a, uRings.y, uRingA.y, c) + ripple(r, a, uRings.z, uRingA.z, c);
    if (rp > 0.0) on = 1.0;
    if (on < 0.5 || wob < uGone) discard;
    gl_FragColor = vec4(c, 1.0);
  }`

/** The ground about one spot (a tilted plane): a dark scar, fractures, ripples, and a ring of dust lobes. */
class Pad {
  constructor(kit, name, R) {
    this.lie = new Lie(kit.ground)
    this.R = R
    this.hcache = new Map()
    const keys = ['uAge', 'uReach', 'uDust', 'uLift', 'uFade', 'uScarR', 'uCrackR', 'uGlow', 'uGone', 'uSeed']
    this.u = { ...this.lie.uniforms, uR: { value: R }, uRings: { value: new THREE.Vector3() }, uRingA: { value: new THREE.Vector3() }, ...Object.fromEntries(keys.map((k) => [k, { value: 0 }])) }
    this.mesh = fxMesh(kit, name, padGeometry(), { uniforms: this.u, vertexShader: PAD_VERT, fragmentShader: PAD_FRAG, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
  }

  /** Puts it at (x, z), clear of any earlier use. */
  at(x, z) {
    for (const [k, c] of Object.entries(this.u)) if (k !== 'uR' && typeof c.value === 'number') c.value = 0
    this.u.uRings.value.set(-1, -1, -1); this.u.uRingA.value.set(0, 0, 0)
    this.u.uAge.value = -1
    this.u.uSeed.value = Math.random() * 50
    this.lie.lay(x, z, 1)
    const { ground } = this.lie, sp = this.u.uSpot.value, sl = this.u.uSlope.value, pos = this.mesh.geometry.attributes.position, dy = this.mesh.geometry.attributes.dy, grid = this.mesh.geometry.userData.cells
    for (let i = 0; i < this.mesh.geometry.userData.disc; i++) {
      const lx = pos.getX(i) * this.R, lz = pos.getZ(i) * this.R, k = grid[i * 2] * 64 + grid[i * 2 + 1]
      if (!this.hcache.has(k)) this.hcache.set(k, ground.heightAt(sp.x + lx, sp.z + lz) - (sp.y + sl.x * lx + sl.y * lz))
      dy.setX(i, this.hcache.get(k))
    }
    this.hcache.clear()
    dy.needsUpdate = true
    return this.u
  }
}

// --- puffs: dust clouds, each lobe driven like a rock ----------------------------------------------------------------------------
const PUFF_VERT = /* glsl */ `
  attribute vec4 iA, iB; varying vec2 vLoc; varying vec4 vLobe; varying vec3 vWay;
  ${FACING}
  void main() {
    vLoc = position.xy; vWay = iB.xyz;
    vLobe = vec4((viewMatrix * vec4(iA.xyz, 1.0)).xyz, iA.w);
    gl_Position = projectionMatrix * viewMatrix * vec4(iA.xyz + facing(vLoc, iA.w), 1.0);
  }`
const PUFF_FRAG = /* glsl */ `
  uniform float uTime; uniform vec3 uSun; varying vec2 vLoc; varying vec4 vLobe; varying vec3 vWay;
  ${NOISE}
  ${DUST}
  void main() { gl_FragColor = vec4(dustLobe(vLoc, vWay.y, vLobe.xyz, vLobe.w, vWay.z, vWay.x), 1.0); }`

class Puffs {
  constructor(kit, name, cap) {
    this.cap = cap
    this.n = 0
    const f = (k) => new Float32Array(cap * k), g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(CARD.flatMap(([x, y]) => [x, y, 0]), 3))
    this.out = { iA: f(4), iB: f(4) }
    for (const [k, a] of Object.entries(this.out)) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, 4).setUsage(THREE.DynamicDrawUsage))
    this.g = g
    Object.assign(this, { x: f(1), y: f(1), z: f(1), vx: f(1), vy: f(1), vz: f(1), r: f(1), t0: f(1), life: f(1), seed: f(1), drag: f(1), fray: f(1) })
    this.mesh = fxMesh(kit, name, g, { vertexShader: PUFF_VERT, fragmentShader: PUFF_FRAG })
  }

  reset() { this.n = 0; this.next = 0 }

  /** A puff of radius `r` at (x, y, z) from `t0` s, drifting at `v` and dissolving after `life` s; `fray` (0 to 0.4) is how ragged its edge is. Past the cap it reuses the oldest. */
  add(x, y, z, r, { v = null, t0 = 0, life = 0.8, drag = 2, fray = 0.2 } = {}) {
    const i = this.n < this.cap ? this.n++ : (this.next = (this.next + 1) % this.cap)
    this.x[i] = x; this.y[i] = y; this.z[i] = z
    this.vx[i] = v ? v.x : 0; this.vy[i] = v ? v.y : 0; this.vz[i] = v ? v.z : 0
    this.r[i] = r; this.t0[i] = t0; this.life[i] = life; this.seed[i] = Math.random(); this.drag[i] = drag; this.fray[i] = fray
  }

  step(t, dt) {
    const o = this.out
    for (let i = 0; i < this.n; i++) {
      const born = t - this.t0[i], k = i * 4, d = Math.exp(-this.drag[i] * dt)
      if (born >= 0) { this.x[i] += this.vx[i] * dt; this.y[i] += this.vy[i] * dt; this.z[i] += this.vz[i] * dt; this.vx[i] *= d; this.vy[i] *= d; this.vz[i] *= d }
      const fade = clamp((born - this.life[i]) / 0.7), size = born < 0 ? 0 : this.r[i] * (0.4 + 0.6 * ease(born / 0.5)) * (1 - fade * fade)
      o.iA[k] = this.x[i]; o.iA[k + 1] = this.y[i]; o.iA[k + 2] = this.z[i]; o.iA[k + 3] = size
      o.iB[k] = fade; o.iB[k + 1] = this.seed[i]; o.iB[k + 2] = this.fray[i]; o.iB[k + 3] = 0
    }
    for (const a of Object.values(this.g.attributes)) if (a.isInstancedBufferAttribute) a.needsUpdate = true
    this.g.instanceCount = this.n
  }
}

// --- the blow: a boulder torn from the ground and hurled (slam), or boulders dropped from above, the last the biggest (rockfall) --
function strike(kit) {
  const { ground } = kit, rocks = new Rocks(kit, 'rocks', 40, { detail: 1 }), pad = new Pad(kit, 'impact', 4.4), u = pad.u
  const S = new THREE.Vector3(), E = new THREE.Vector3(), p = new THREE.Vector3(), v = new THREE.Vector3()
  const shots = Array.from({ length: 6 }, () => ({ i: 0, go: 0, fly: 0, arc: 0, r: 1, sx: 0, sz: 0, ex: 0, ey: 0, ez: 0 }))
  let R, hit, tear, n, way, fall, H
  return {
    meshes: [rocks.mesh, pad.mesh],
    sounds: ['stoneTear', 'stoneImpact'],
    play({ move, from, to, miss: wide }) {
      const pw = move.power
      fall = pw > 60
      R = clamp(0.3 + pw * 0.0045 + 0.2 * Math.max(from.tall, to.tall), 0.4, 1.6)
      let dx = to.x - from.x, dz = to.z - from.z
      const len = Math.hypot(dx, dz), ang = Math.atan2(dz, dx) + (wide ? 0.35 : 0)
      dx = Math.cos(ang); dz = Math.sin(ang)
      way = { x: dx, z: dz }
      const lead = from.long * 0.5 + R * 1.3
      S.set(from.x + dx * lead, 0, from.z + dz * lead)
      S.y = ground.heightAt(S.x, S.z)
      if (wide) E.set(from.x + dx * len, 0, from.z + dz * len)
      else E.copy(to.heart)
      if (wide) E.y = ground.heightAt(E.x, E.z) + R * 0.5
      const dist = Math.hypot(E.x - S.x, E.z - S.z)
      rocks.reset()
      if (fall) {
        n = 6; hit = 0.95; H = 4.5 + 2 * R
        for (let k = 0; k < n; k++) {
          const sh = shots[k], big = k === n - 1, r = big ? R * 0.95 : R * (0.32 + 0.16 * Math.random()), a = Math.random() * 6.283, d = to.size * 0.5 + R * 0.5 + Math.random() * R * 0.5
          sh.r = r; sh.fly = 0.3 + 0.05 * r; sh.go = (big ? hit : 0.42 + 0.1 * k) - sh.fly
          sh.ex = big ? E.x : to.x + Math.cos(a) * d; sh.ez = big ? E.z : to.z + Math.sin(a) * d
          sh.ey = ground.heightAt(sh.ex, sh.ez) + r * 0.45
          sh.i = rocks.add(sh.ex, sh.ey + H, sh.ez, r * 1.5, r * 1.2, r * 1.4, { tint: k % 2 ? UMBER : SLATE, t0: sh.go })
        }
      } else {
        n = 1; tear = 0.34
        const fly = clamp(0.3 + dist / 14, 0.4, 0.78), sh = shots[0]
        hit = tear + fly
        sh.r = R; sh.go = tear; sh.fly = fly; sh.arc = 0.4 + dist * 0.04
        sh.sx = S.x; sh.sz = S.z; sh.ex = E.x; sh.ez = E.z; sh.ey = E.y
        sh.i = rocks.add(sh.sx, S.y, sh.sz, R * 1.5, R * 1.2, R * 1.4, { tint: SLATE })
      }
      plates(rocks, ground, E.x, E.z, 5, R * 1.1, R * 1.8, R * 0.5, hit, 1.0)
      pad.at(E.x, E.z)
      return { hit, done: hit + 1.5 }
    },
    update(t, dt) {
      const over = t - hit
      for (let k = 0; k < n; k++) {
        const sh = shots[k], i = sh.i, big = k === n - 1
        if (rocks.phys[i] || t < sh.go - 0.0001 && fall) continue
        if (fall) {
          const f = clamp((t - sh.go) / sh.fly), x = sh.ex, z = sh.ez
          rocks.x[i] = x; rocks.z[i] = z; rocks.y[i] = sh.ey + H * (1 - f * f)
          rocks.rx[i] += dt * 3; rocks.ry[i] += dt * 2
          if (f >= 1) land(sh, i, big, t)
          continue
        }
        const gy = ground.heightAt(sh.sx, sh.sz)
        if (t < sh.go) {
          const e = ease(t / sh.go)
          rocks.x[i] = sh.sx + (Math.random() - 0.5) * 0.04 * (1 - e); rocks.z[i] = sh.sz
          rocks.y[i] = gy + sh.r * (-0.7 + 1.2 * e)
          rocks.ry[i] += dt * 2; rocks.rz[i] = (1 - e) * 0.3
          if (t < sh.go - 0.05 && Math.random() < dt * 40) kit.shard(p.set(sh.sx, gy + 0.05, sh.sz), v.set((Math.random() - 0.5) * 2, 1.5 + Math.random() * 2, (Math.random() - 0.5) * 2), { g: 9.8, life: 0.5 + 0.3 * Math.random(), size: 0.02 + sh.r * 0.05 * Math.random(), color: SHARD[1 + Math.floor(Math.random() * 3)] })
        } else {
          const f = clamp((t - sh.go) / sh.fly), q = f ** 1.3, h = 4 * f * (1 - f) * sh.arc
          const x = mix(sh.sx, sh.ex, q), z = mix(sh.sz, sh.ez, q), floor = ground.heightAt(x, z) + sh.r * 0.45
          rocks.x[i] = x; rocks.z[i] = z
          rocks.y[i] = Math.max(floor, mix(S.y + sh.r * 0.7, sh.ey, f) + h)
          const sp = 7 + 6 * f
          rocks.rx[i] += dt * sp; rocks.ry[i] += dt * sp * 0.6; rocks.rz[i] += dt * sp * 0.4
          if (rocks.y[i] === floor && Math.random() < dt * 50) kit.shard(p.set(x, floor - sh.r * 0.4, z), v.set(-way.x * 1.5 + (Math.random() - 0.5), 1 + Math.random() * 2, -way.z * 1.5 + (Math.random() - 0.5)), { g: 9.8, life: 0.4, size: 0.03 + 0.04 * Math.random(), color: SHARD[2] })
          if (Math.random() < dt * 30) kit.shard(p.set(x, rocks.y[i], z), v.set(-way.x * 1.2, 0.2, -way.z * 1.2), { g: 9.8, life: 0.35, size: 0.02 + sh.r * 0.04 * Math.random(), color: SHARD[Math.floor(Math.random() * 2)] })
          if (f >= 1) land(sh, i, true, t)
        }
      }
      rocks.step(t, dt)
      if (over > 0) {
        u.uAge.value = over
        u.uReach.value = R * 3.1
        u.uDust.value = R * 0.38
        u.uLift.value = R * 0.6
        u.uFade.value = clamp((over - 0.4) / 0.8)
        u.uScarR.value = R * 0.9 * ease(over * 9)
        u.uCrackR.value = R * 2.7 * ease(over * 3.2)
        u.uGlow.value = clamp(1 - over * 2.5)
        u.uGone.value = clamp((over - 0.85) * 1.7)
      }
      return over < 1.5
    },
  }
  function land(sh, i, big, t) {
    const x = rocks.x[i], y = rocks.y[i], z = rocks.z[i]
    if (big) {
      rocks.sx[i] = rocks.sy[i] = rocks.sz[i] = 0
      rocks.phys[i] = 1
      shatter(t, x, y, z)
    } else {
      rocks.free(i, (Math.random() - 0.5) * 3, 2 + 2 * Math.random(), (Math.random() - 0.5) * 3, 9)
      rocks.life[i] = t - rocks.t0[i] + 0.9
      kit.burst(p.set(x, y - sh.r * 0.4, z), SHARD[2], 12, { speed: 2.4, life: 0.5, size: 0.05 })
    }
  }
  function shatter(t, x, y, z) {
    const m = 12
    for (let k = 0; k < m; k++) {
      const a = Math.random() * 6.283, out = (1.6 + 3.8 * Math.random()) * (0.7 + 0.5 * Math.sqrt(R)), r = R * (k < 2 ? 0.55 : 0.2 + 0.28 * Math.random())
      v.set(Math.cos(a) * out + way.x * 2, 2 + 3.2 * Math.random(), Math.sin(a) * out + way.z * 2)
      rocks.add(x + Math.cos(a) * R * 0.3, Math.max(y, ground.heightAt(x, z) + r), z + Math.sin(a) * R * 0.3, r * (1.2 + 0.5 * Math.random()), r * (0.9 + 0.4 * Math.random()), r * (1.2 + 0.5 * Math.random()), { tint: k % 3 === 0 ? UMBER : SLATE, phys: 1, v, spin: 10, t0: t, life: k < 2 ? 1.05 : 0.7 + 0.25 * Math.random() })
    }
    for (let k = 0; k < 46; k++) {
      const a = Math.random() * 6.283, out = 1 + 4.5 * Math.random()
      kit.shard(p.set(x + Math.cos(a) * R * 0.5, y - R * 0.3, z + Math.sin(a) * R * 0.5), v.set(Math.cos(a) * out, 1 + 4 * Math.random(), Math.sin(a) * out), { g: 9.8, life: 0.5 + 0.5 * Math.random(), size: R * (0.04 + 0.06 * Math.random() ** 2), color: SHARD[Math.floor(Math.random() * 5)] })
    }
  }
}

// --- the slide: a low wide front of tumbling rocks, many small and few big, breaks over the target under billowing dust -----------
function avalanche(kit) {
  const { ground } = kit, N = 64, rocks = new Rocks(kit, 'slide', N, { detail: 0 }), dust = new Puffs(kit, 'slide-dust', 60), track = new Track(ground)
  const v = new THREE.Vector3(), p = new THREE.Vector3(), D = Array.from({ length: N }, () => ({ s0: 0, u0: 0, s1: 0, u1: 0, go: 0, arr: 0, r: 0 }))
  let hit, far, spawn, W, dr, burst
  return {
    meshes: [rocks.mesh, dust.mesh],
    sounds: ['stoneRumble', 'stoneCrash'],
    play({ from, to, miss }) {
      const tl = to.tall
      W = 0.8 + 0.9 * tl; dr = 0.14 + 0.3 * tl
      track.lay(from, to, { past: 1, side: 1, miss })
      far = track.far
      hit = 1.05; spawn = 0; burst = false
      rocks.reset(); dust.reset()
      const rmin = 0.05 + 0.1 * tl
      for (let i = 0; i < N; i++) {
        const d = D[i], r = clamp(rmin * (1 - Math.random()) ** -0.6, rmin, 0.8 * tl)
        d.r = r
        d.s0 = 0.3 + Math.random() * 0.9; d.u0 = (Math.random() - 0.5) * 2 * W
        d.s1 = miss ? far - 1 + Math.random() * 2.5 : far - 0.9 + Math.random() * 1.4; d.u1 = (Math.random() - 0.5) * 2 * W * (miss ? 1.4 : 0.9)
        d.go = Math.random() * 0.5; d.arr = hit - 0.35 + Math.random() * 0.55
        track.at(d.s0, d.u0, 0, p)
        rocks.add(p.x, p.y, p.z, r * 1.2, r * 0.95, r * 1.1, { tint: Math.random() < 0.45 ? UMBER : SLATE, t0: d.go, life: hit + 0.95 + 0.15 * Math.random() })
      }
      return { hit, done: hit + 1.6 }
    },
    update(t, dt) {
      const { way } = track, over = t - hit
      for (let i = 0; i < N; i++) {
        const d = D[i]
        if (rocks.phys[i] || t < d.go) continue
        const rise = ease((t - d.go) / 0.28)
        if (t < d.go + 0.28) { track.at(d.s0, d.u0, 0, p); rocks.x[i] = p.x; rocks.z[i] = p.z; rocks.y[i] = p.y + d.r * (-0.4 + 0.7 * rise); rocks.rz[i] = (1 - rise) * 0.4; continue }
        const tau = clamp((t - d.go - 0.28) / (d.arr - d.go - 0.28)), q = tau ** 1.4
        track.at(mix(d.s0, d.s1, q), mix(d.u0, d.u1, q), 0, p)
        const hop = Math.abs(Math.sin(tau * 11 + d.go * 20)) * d.r * 0.5 * Math.min(1, tau * 3)
        rocks.x[i] = p.x; rocks.z[i] = p.z; rocks.y[i] = p.y + d.r * 0.33 + hop
        const sp = 6 + 12 * tau
        rocks.rx[i] += dt * sp * 0.3; rocks.ry[i] += dt * sp * 0.2; rocks.rz[i] += dt * sp
        if (tau >= 1) { rocks.free(i, way.x * 3.5 * (0.4 + Math.random()), 1 + 2 * Math.random(), way.z * 3.5 * (0.4 + Math.random()), 8); kit.burst(p.set(rocks.x[i], p.y, rocks.z[i]), SHARD[2], 4, { speed: 1.6, life: 0.45, size: 0.03 + 0.05 * d.r }) }
      }
      if (t > 0.2 && t < hit + 0.2) for (spawn += dt * 50; spawn > 1; spawn--) {
        const i = Math.floor(Math.random() * N)
        if (t < D[i].go + 0.3 || rocks.phys[i]) continue
        dust.add(rocks.x[i], ground.heightAt(rocks.x[i], rocks.z[i]) + 0.05, rocks.z[i], Math.min(0.7, dr) * (0.5 + 0.8 * Math.random() ** 2), { t0: t, life: 0.5 + 0.3 * Math.random(), v: v.set(way.x * 0.6, 0.8 + 1.2 * Math.random(), way.z * 0.6), drag: 1.6, fray: 0.12 })
        if (Math.random() < 0.4) kit.shard(p.set(rocks.x[i], rocks.y[i], rocks.z[i]), v.set(way.x * 2 + Math.random() - 0.5, 1 + 2 * Math.random(), way.z * 2 + Math.random() - 0.5), { g: 9.8, life: 0.5, size: 0.03 + 0.03 * Math.random(), color: SHARD[Math.floor(Math.random() * 5)] })
      }
      if (over > -0.05 && !burst) {
        burst = true
        for (let k = 0; k < 18; k++) {
          const a = Math.random() * 6.283, rr = (0.2 + Math.random()) * (0.5 + 0.5 * W)
          track.at(far + Math.cos(a) * rr * 0.8, Math.sin(a) * rr, 0.15, p)
          dust.add(p.x, p.y, p.z, Math.min(0.7, dr) * (0.7 + 0.8 * Math.random()), { t0: t, life: 0.5 + 0.4 * Math.random(), v: v.set(Math.cos(a) * 1.8 + way.x, 0.8 + 1.4 * Math.random(), Math.sin(a) * 1.8 + way.z), drag: 2, fray: 0.1 })
        }
      }
      rocks.step(t, dt)
      dust.step(t, dt)
      return over < 1.6
    },
  }
}

// --- the quake: a zigzag split races to the target and opens; pairs of slabs jut up beside it in a wave, tallest at the target ------
function fissureGeometry() {
  const S = 96, V = 4, pos = [], index = []
  for (let i = 0; i <= S; i++) for (let j = 0; j <= V; j++) pos.push((j / V) * 2 - 1, i / S, 0)
  for (let i = 0; i < S; i++) for (let j = 0; j < V; j++) { const a = i * (V + 1) + j, b = a + V + 1; index.push(a, b, a + 1, a + 1, b, b + 1) }
  return shape({ position: [3, pos] }, index)
}
const FISSURE_VERT = /* glsl */ `
  uniform float uRun, uWide; varying vec2 vC;
  ${TRACK}
  void main() {
    float s = position.y * uRun, x = position.x * uWide;
    vC = vec2(s, x);
    gl_Position = projectionMatrix * viewMatrix * vec4(onTrack(s, x) + vec3(0.0, 0.05, 0.0), 1.0);
  }`
const FISSURE_FRAG = /* glsl */ `
  uniform float uFront, uShut, uGlow, uEnd, uSeed; varying vec2 vC;
  ${NOISE}
  void main() {
    float s = vC.x, x = vC.y;
    if (s > uFront || s < 0.0) discard;
    float zig = (abs(fract(s * 0.9 + uSeed * 0.1) - 0.5) * 2.0 - 0.5) * 0.5 + (vn(vec2(s * 1.6, uSeed)) - 0.5) * 0.4;
    float born = uFront - s, open = smoothstep(0.0, 1.0, born) * (1.0 - uShut), k = clamp(s / uEnd, 0.0, 1.0);
    float w = (0.08 + 0.14 * k) * (0.6 + 0.8 * vn(vec2(s * 7.0, uSeed + 9.0))) * open;
    float e = (vn(vec2(s * 10.0, x * 8.0 + uSeed)) - 0.5) * 0.07;
    float b1 = s - uEnd * 0.3, b2 = s - uEnd * 0.6, sg = uSeed > 20.0 ? 1.0 : -1.0;
    float d1 = abs(x - zig) + e - w;
    float d2 = abs(x - zig - sg * b1 * 0.7) + e - 0.5 * w * (1.0 - b1 / 1.3), d3 = abs(x - zig + sg * b2 * 0.7) + e - 0.45 * w * (1.0 - b2 / 1.1);
    if (b1 < 0.0 || b1 > 1.3) d2 = 9.0;
    if (b2 < 0.0 || b2 > 1.1) d3 = 9.0;
    float best = min(d1, min(d2, d3)), lw = (0.03 + 0.05 * step(0.3, vn(vec2(s * 6.0, uSeed + 3.0)))) * step(0.001, w);
    if (best > lw || w < 0.004) discard;
    vec3 c = x - zig > 0.0 ? vec3(0.86, 0.77, 0.6) : vec3(0.3, 0.22, 0.15);
    if (best < 0.0) c = mix(vec3(0.2, 0.13, 0.08), vec3(1.0, 0.6, 0.14), 0.55 * uGlow * clamp(-best / max(w, 0.02), 0.0, 1.0) * exp(-born * 0.4));
    gl_FragColor = vec4(c, 1.0);
  }`

function quake(kit) {
  const { ground } = kit, rocks = new Rocks(kit, 'quake', 20, { detail: 1 }), track = new Track(ground)
  const u = { ...track.uniforms, uRun: { value: 1 }, uWide: { value: 1.8 }, uFront: { value: 0 }, uShut: { value: 0 }, uGlow: { value: 1 }, uEnd: { value: 1 }, uSeed: { value: 0 } }
  const mesh = fxMesh(kit, 'fissure', fissureGeometry(), { uniforms: u, vertexShader: FISSURE_VERT, fragmentShader: FISSURE_FRAG, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
  const p = new THREE.Vector3(), slabs = Array.from({ length: 20 }, () => ({ i: 0, s: 0, off: 0, sink: 0 }))
  let hit, far, n
  return {
    meshes: [rocks.mesh, mesh],
    sounds: ['stoneRumble', 'stoneCrash'],
    play({ from, to, miss }) {
      track.lay(from, to, { past: 2.4, side: 1.5, miss })
      far = track.far
      hit = 0.5 + far / 11
      u.uRun.value = track.run; u.uEnd.value = track.run; u.uSeed.value = Math.random() * 40
      const speed = (far + 1) / (hit - 0.15), first = from.long * 0.5 + 0.8, last = Math.max(first + 1, far - to.size * 0.4), top = Math.max(1.2, 1.5 * to.tall)
      const pairs = clamp(Math.round((last - first) / 0.8), 4, 10), { way } = track
      rocks.reset(); n = 0
      for (let q = 0; q < pairs; q++) for (const side of [-1, 1]) {
        const f = q / (pairs - 1), s = mix(first, last, f), h = mix(0.4, top, f ** 1.4) * (0.9 + 0.2 * Math.random()), k = slabs[n++]
        const ang = Math.atan2(way.x * side, -way.z * side), t0 = (s - 0.3) / speed + 0.1 + Math.random() * 0.05
        Object.assign(k, { s, off: side * (0.4 + 0.3 * h), sink: hit + 0.45 + 0.35 * (1 - f) + Math.random() * 0.2 })
        track.at(s, k.off, 0, p)
        k.i = rocks.add(p.x, p.y, p.z, h * 0.4, h, Math.min(1.5, h * 0.6), { tint: Math.random() < 0.5 ? PALE : UMBER, taper: 0.45, ry: -ang, rz: -(0.1 + 0.2 * Math.random()), t0 })
      }
      return { hit, done: hit + 1.4 }
    },
    update(t, dt) {
      const over = t - hit
      u.uFront.value = clamp((t - 0.12) / (hit - 0.12)) ** 1.1 * (track.run + 0.2)
      u.uGlow.value = clamp(1 - over * 1.5)
      u.uShut.value = clamp((over - 0.6) * 1.2)
      for (let j = 0; j < n; j++) {
        const k = slabs[j], i = k.i, born = t - rocks.t0[i]
        if (born < 0) continue
        const rise = ease(born / 0.32), over1 = 1 + 0.15 * Math.sin(clamp(born / 0.45) * 3.14), sunk = clamp((t - k.sink) / 0.5)
        track.at(k.s, k.off, 0, p)
        rocks.x[i] = p.x; rocks.z[i] = p.z
        rocks.y[i] = p.y + (-0.9 + 1.6 * rise * over1) * rocks.sy[i] * 0.5 - sunk * rocks.sy[i] * 0.9
        if (born < dt * 1.5) kit.burst(p.set(p.x, p.y + 0.1, p.z), SHARD[2], 6, { speed: 2, life: 0.5, size: 0.05 })
      }
      rocks.step(t, dt)
      return over < 1.4
    },
  }
}

// --- sunder: stone fangs rise round the target, close in, and burst ---------------------------------------------------------
function shatter(kit) {
  const { ground } = kit, rocks = new Rocks(kit, 'fangs', 26, { detail: 1 }), pad = new Pad(kit, 'web', 4.4), u = pad.u
  const p = new THREE.Vector3(), v = new THREE.Vector3(), F = Array.from({ length: 8 }, () => ({ i: 0, ang: 0, r: 0, burst: false }))
  let hit, cx, cz, rr
  return {
    meshes: [rocks.mesh, pad.mesh],
    sounds: ['stoneRumble', 'stoneCrash'],
    play({ to }) {
      const sc = 0.16 + 0.26 * to.tall
      cx = to.x; cz = to.z
      rr = to.size * 0.5 + 0.6 * sc
      hit = 0.72
      rocks.reset()
      pad.at(cx, cz)
      pad.u.uR.value = Math.max(4.4, rr * 2.4)
      for (let a = 0; a < 8; a++) {
        const f = F[a], ang = ((a + Math.random() * 0.3) / 8) * 6.283, r = sc * (0.65 + 0.3 * Math.random())
        Object.assign(f, { ang, burst: false, r })
        f.i = rocks.add(cx + Math.cos(ang) * rr, ground.heightAt(cx + Math.cos(ang) * rr, cz + Math.sin(ang) * rr), cz + Math.sin(ang) * rr, r * 1.0, r * 2.6, r * 1.0, { tint: a % 2 ? SLATE : UMBER, taper: 0.75, ry: -ang, rz: -0.4, t0: 0.12 + Math.random() * 0.12 })
      }
      return { hit, done: hit + 1.5 }
    },
    update(t, dt) {
      const over = t - hit
      for (const f of F) {
        const i = f.i, born = t - rocks.t0[i]
        if (born < 0 || f.burst) continue
        const rise = ease(born / 0.3), close = ease((t - 0.35) / (hit - 0.35)), r1 = mix(rr, rr * 0.55, close)
        if (born < dt * 1.5) kit.burst(p.set(cx + Math.cos(f.ang) * rr, ground.heightAt(cx + Math.cos(f.ang) * rr, cz + Math.sin(f.ang) * rr), cz + Math.sin(f.ang) * rr), SHARD[2], 10, { speed: 2.4, life: 0.6, size: 0.05 })
        rocks.x[i] = cx + Math.cos(f.ang) * r1; rocks.z[i] = cz + Math.sin(f.ang) * r1
        rocks.y[i] = ground.heightAt(rocks.x[i], rocks.z[i]) + (-0.9 + 1.6 * rise) * rocks.sy[i] * 0.5
        rocks.rz[i] = mix(-0.2, 0.75, close) * rise
        if (over > 0.06 && !f.burst) {
          f.burst = true
          const cy = rocks.y[i] + rocks.sy[i] * 0.3
          rocks.sx[i] = rocks.sy[i] = rocks.sz[i] = 0
          for (let k = 0; k < 2; k++) {
            const a = f.ang + (Math.random() - 0.5) * 1.2, out = 2.5 + 4 * Math.random(), r = f.r * (0.4 + 0.3 * Math.random())
            v.set(Math.cos(a) * out, 2 + 4 * Math.random(), Math.sin(a) * out)
            rocks.add(rocks.x[i], cy + k * 0.18 * f.r, rocks.z[i], r * 1.5, r * 1.2, r * 1.4, { tint: k % 2 ? UMBER : SLATE, phys: 1, v, spin: 12, t0: t, life: 0.7 + 0.3 * Math.random() })
          }
          kit.burst(p.set(rocks.x[i], cy, rocks.z[i]), SHARD[Math.floor(Math.random() * 5)], 10, { speed: 4, life: 0.7, size: 0.06 })
        }
      }
      u.uAge.value = -1
      u.uCrackR.value = rr * 3.2 * ease((t - 0.1) / 0.6)
      u.uScarR.value = rr * 0.85 * ease((t - 0.2) / 0.5)
      u.uGlow.value = clamp(over * 4) * clamp(1 - (over - 0.1) * 2.5)
      u.uGone.value = clamp((over - 0.8) * 1.6)
      rocks.step(t, dt)
      return over < 1.5
    },
  }
}

// --- hinders and wards ---------------------------------------------------------------------------------------------------------
/** Puts rock `i` upright at angle `ang` and distance `rad` from (cx, cz), `rise` (0 to 1) out of the ground and leaning `lean` rad inward. */
function stand(rocks, ground, i, cx, cz, ang, rad, rise, lean = 0) {
  const x = cx + Math.cos(ang) * rad, z = cz + Math.sin(ang) * rad
  rocks.x[i] = x; rocks.z[i] = z
  rocks.y[i] = ground.heightAt(x, z) + (-0.9 + 1.6 * rise) * rocks.sy[i] * 0.5
  rocks.rz[i] = lean * rise
}

/** Rocks plus a ground pad about the target, for the effects that stand stones up round it. */
function circle(kit, name, cap, detail = 2) {
  const rocks = new Rocks(kit, name, cap, { detail }), pad = new Pad(kit, name + '-pad', 4.4)
  return { rocks, pad, u: pad.u, meshes: [rocks.mesh, pad.mesh] }
}

/** Blind: a clump of small lobes rolls in from the attacker, wraps the target's head and churns slowly with grit circling; the face is hidden. */
function blind(kit) {
  const N = 48, puffs = new Puffs(kit, 'cloud', N), p = new THREE.Vector3(), v = new THREE.Vector3(), W = []
  let hit, cx, cy, cz, fx, fy, fz, ft, rad
  return {
    meshes: [puffs.mesh],
    sounds: ['stoneGrind', 'stoneKnock'],
    play({ from, to }) {
      rad = clamp(0.8 * Math.max(to.size, 0.5 * to.tall), 0.75, 2)
      const m = to.mouth, f = from.mouth
      cx = m.x; cy = m.y; cz = m.z
      fx = f.x; fy = f.y; fz = f.z
      hit = 0.55; ft = 0
      puffs.reset()
      for (let j = 0; j < N; j++) {
        const big = Math.random() ** 2
        puffs.add(fx, fy, fz, rad * (0.24 + 0.24 * big), { t0: j * 0.012, life: 1.0 + 0.25 * Math.random(), drag: 0, fray: 0.35 + 0.35 * Math.random() })
        W[j] = { a: Math.random() * 6.283, r: rad * 0.8 * Math.random() ** 0.6, h: (Math.random() - 0.5) * rad * 1.1, w: (0.5 + 0.9 * Math.random()) * (Math.random() < 0.5 ? -1 : 1) }
      }
      return { hit, done: hit + 1.3 }
    },
    update(t, dt) {
      const k = ease(t / hit)
      for (let j = 0; j < N; j++) {
        const w = W[j], a = w.a + t * w.w, r = w.r * (1 + 0.12 * Math.sin(t * 2 + j))
        puffs.x[j] = mix(fx, cx, k) + Math.cos(a) * r * k
        puffs.y[j] = mix(fy, cy, k) + (w.h + 0.08 * Math.sin(t * 1.7 + j * 2)) * k
        puffs.z[j] = mix(fz, cz, k) + Math.sin(a) * r * k
      }
      if (t > 0.35 && t < hit + 0.9) for (ft += dt * 24; ft > 1; ft--) {
        const a = Math.random() * 6.283
        kit.shard(p.set(cx + Math.cos(a) * rad, cy + (Math.random() - 0.5) * rad, cz + Math.sin(a) * rad), v.set(0, 0, 0), { life: 0.9, size: 0.03, r: rad * (0.9 + 0.4 * Math.random()), spin: (Math.random() < 0.5 ? -1 : 1) * 2.4, color: SHARD[Math.floor(Math.random() * 5)] })
      }
      puffs.step(t, dt)
      return t < hit + 1.3
    },
  }
}

/** Mark: raised rings of earth roll in to the target, then one large amber crystal hangs point down over its head, turning. */
function mark(kit) {
  const { ground } = kit, pad = new Pad(kit, 'mark-pad', 4.4), gem = new Rocks(kit, 'mark-gem', 1, { crystal: true }), u = pad.u
  let hit, cx, cz, hy, rmax
  return {
    meshes: [gem.mesh, pad.mesh],
    sounds: ['stoneGrind', 'stoneKnock'],
    play({ to }) {
      const h = Math.max(0.7, 0.6 * to.tall), m = to.mouth
      cx = m.x; cz = m.z; hy = m.y + 0.35 + h * 0.5
      rmax = to.size * 0.5 + 1.5
      hit = 0.55
      gem.reset(); pad.at(to.x, to.z)
      gem.add(cx, hy, cz, h * 0.45, h, h * 0.45, { tint: AMBER, glow: 1, rx: Math.PI, t0: 0.15, life: hit + 1.0, grow: 0.4 })
      return { hit, done: hit + 1.4 }
    },
    update(t, dt) {
      const rings = [0, 0, 0], amps = [0, 0, 0]
      for (let k = 0; k < 3; k++) {
        const ph = (t - 0.05 - k * 0.27) / 0.85
        rings[k] = ph > 0 && ph < 1 ? rmax * (1 - ph * ph * 0.9 - 0.1 * ph) : -1
        amps[k] = ph > 0 && ph < 1 ? Math.sin(ph * 3.1416) : 0
      }
      u.uRings.value.set(rings[0], rings[1], rings[2]); u.uRingA.value.set(amps[0], amps[1], amps[2])
      gem.y[0] = hy + (1 - ease((t - 0.15) / 0.45)) * 1.2 + Math.sin(t * 3) * 0.03
      gem.ry[0] += dt * 1.4
      gem.step(t, dt)
      return t < hit + 1.4
    },
  }
}

/** Root: a collar of pale rocks rolls in from every side and locks round the legs, two rows high, to about half the creature's height. */
function root(kit) {
  const { ground } = kit, c = circle(kit, 'root', 24, 1), { rocks, u } = c, A = [], RW = [], RD = [], T0 = [], P = new THREE.Vector3()
  let hit, cx, cz, n, rscale
  return {
    meshes: c.meshes,
    sounds: ['stoneGrind', 'stoneKnock'],
    play({ to }) {
      const s = Math.max(0.22, 0.34 * to.tall), rin = to.size * 0.45 + s * 0.6
      cx = to.x; cz = to.z; hit = 0.75; n = 0; rscale = rin
      rocks.reset(); c.pad.at(cx, cz)
      for (let row = 0; row < 2; row++) for (let j = 0, m = row ? 8 : 12; j < m; j++, n++) {
        const z = s * (row ? 0.85 : 1) * (0.9 + 0.3 * Math.random())
        A[n] = ((j + 0.5 * row + Math.random() * 0.4) / m) * 6.283
        RW[n] = row ? rin * 0.8 : rin
        RD[n] = rin + 2.2 + Math.random()
        T0[n] = 0.05 + row * 0.12 + Math.random() * 0.25
        rocks.add(cx, ground.heightAt(cx, cz), cz, z * 1.3, z, z * 1.2, { tint: Math.random() < 0.7 ? PALE : SLATE, t0: T0[n], life: hit + 1.0 })
      }
      return { hit, done: hit + 1.3 }
    },
    update(t, dt) {
      for (let j = 0; j < n; j++) {
        const b = t - T0[j], close = ease(b / 0.5), rad = mix(RD[j], RW[j], close), row = j >= 12 ? 1 : 0
        const x = cx + Math.cos(A[j]) * rad, z = cz + Math.sin(A[j]) * rad, gy = ground.heightAt(x, z)
        rocks.x[j] = x; rocks.z[j] = z
        rocks.y[j] = gy + rocks.sy[j] * 0.4 + row * rocks.sy[j] * 0.85 + Math.abs(Math.sin(close * 9)) * 0.06 * (1 - close)
        rocks.rz[j] += dt * (1 - close) * 9 * (j % 2 ? 1 : -1)
        if (b > 0 && b < dt * 1.5) kit.burst(P.set(x, gy, z), SHARD[2], 4, { speed: 1.4, life: 0.5, size: 0.04 })
      }
      u.uCrackR.value = rscale * 1.6 * ease((t - 0.1) / 0.5); u.uScarR.value = 0.6 * ease((t - 0.3) / 0.4)
      u.uGlow.value = clamp(1 - (t - 0.3) * 2.5)
      u.uGone.value = clamp((t - hit - 0.7) * 2)
      rocks.step(t, dt)
      return t < hit + 1.3
    },
  }
}

/** Fear: three tall rough stone spires burst up round the target, lean in over it so it is cornered, and shake, shedding grit. */
function fear(kit) {
  const { ground } = kit, c = circle(kit, 'fear', 10), { rocks, u } = c, C = [], P = new THREE.Vector3(), V = new THREE.Vector3()
  let hit, cx, cz, rad, gr
  return {
    meshes: c.meshes,
    sounds: ['stoneGrind', 'stoneKnock'],
    play({ from, to }) {
      cx = to.x; cz = to.z
      const a0 = Math.atan2(from.z - to.z, from.x - to.x), w = 0.3 + 0.35 * to.tall
      rad = to.size * 0.5 + 0.25 + w * 0.5
      hit = 0.6; gr = 0
      rocks.reset(); c.pad.at(cx, cz)
      for (let j = 0; j < 3; j++) {
        C[j] = a0 + (j - 1) * 0.8
        rocks.add(cx, ground.heightAt(cx, cz), cz, w * (0.9 + 0.3 * (j === 1)), to.tall * (2.2 + 0.4 * (j === 1)) + 0.5, w, { tint: j === 1 ? SLATE : UMBER, taper: 0.8, t0: 0.08 + j * 0.07, life: hit + 1.0, ry: -C[j] })
      }
      plates(rocks, ground, cx, cz, 5, rad * 1.1, rad * 1.7, w * 0.6, 0.2, hit + 0.8)
      return { hit, done: hit + 1.3 }
    },
    update(t, dt) {
      for (let j = 0; j < 3; j++) {
        const b = t - rocks.t0[j], rise = ease(b / 0.35)
        stand(rocks, ground, j, cx, cz, C[j], rad, rise, mix(0.25, 0.6, ease((t - 0.4) / 0.4)))
        rocks.rx[j] = t < hit + 0.4 ? Math.sin(t * 30 + j * 2) * 0.035 * rise : 0
        if (b > 0 && b < dt * 1.5) kit.burst(P.set(rocks.x[j], rocks.y[j] - rocks.sy[j] * 0.3, rocks.z[j]), SHARD[2], 9, { speed: 2.2, life: 0.6, size: 0.05 })
      }
      if (t > 0.3 && t < hit + 0.6) for (gr += dt * 22; gr > 1; gr--) {
        const j = Math.floor(Math.random() * 3)
        kit.shard(P.set(rocks.x[j] + (Math.random() - 0.5) * 0.2, rocks.y[j] + rocks.sy[j] * (0.2 + 0.25 * Math.random()), rocks.z[j] + (Math.random() - 0.5) * 0.2), V.set((Math.random() - 0.5) * 0.6, -0.3, (Math.random() - 0.5) * 0.6), { g: 9.8, life: 0.6, size: 0.03 + 0.03 * Math.random(), color: SHARD[Math.floor(Math.random() * 3)] })
      }
      u.uCrackR.value = rad * 2.2 * ease((t - 0.1) / 0.5); u.uScarR.value = rad * 0.7 * ease((t - 0.2) / 0.4)
      u.uGlow.value = clamp(1 - (t - 0.3) * 2.5)
      u.uGone.value = clamp((t - hit - 0.7) * 2)
      rocks.step(t, dt)
      return t < hit + 1.3
    },
  }
}

function hinderOf(kit) {
  return variants({ blind: blind(kit), mark: mark(kit), root: root(kit), fear: fear(kit) }, (m) => m.effect)
}

/** Shield: standing stones burst up one after another round the caster, shoulder to shoulder with rough tops; a pulse of amber runs round their carved marks. The two stones behind stay low so the caster shows. */
function shield(kit) {
  const { ground } = kit, c = circle(kit, 'shield', 9), { rocks, u } = c, A = [], P = new THREE.Vector3()
  let hit, cx, cz, rad, n
  return {
    meshes: c.meshes,
    sounds: ['stoneRise', 'stoneLock'],
    play({ move, to }) {
      n = move.name === 'bulwark' ? 9 : 8
      cx = to.x; cz = to.z
      rad = Math.max(to.size, to.long) * 0.6 + 0.5
      hit = 0.8
      rocks.reset(); c.pad.at(cx, cz)
      const gap = to.heading + Math.PI, wide = (6.283 * rad) / n
      for (let j = 0; j < n; j++) {
        A[j] = gap + ((j + 0.5) / n) * 6.283
        const behind = Math.abs(Math.atan2(Math.sin(A[j] - gap), Math.cos(A[j] - gap))) < 0.5, h = to.tall * (behind ? 0.5 : 1.2 * (0.85 + 0.3 * Math.random())) + 0.1
        rocks.add(cx, ground.heightAt(cx, cz), cz, 0.2 + 0.12 * to.tall, h, wide * 1.1, { tint: j % 2 ? SLATE : UMBER, taper: 0.4, t0: 0.05 + j * 0.06, life: hit + 1.0, ry: -A[j] })
      }
      return { hit, done: hit + 1.4 }
    },
    update(t, dt) {
      for (let j = 0; j < n; j++) {
        const b = t - rocks.t0[j], rise = ease(b / 0.3), over = 1 + 0.12 * Math.sin(clamp(b / 0.45) * 3.14)
        stand(rocks, ground, j, cx, cz, A[j], rad, Math.min(1.05, rise * over), 0)
        if (b > 0 && b < dt * 1.5) kit.burst(P.set(rocks.x[j], ground.heightAt(rocks.x[j], rocks.z[j]), rocks.z[j]), SHARD[2], 7, { speed: 2, life: 0.5, size: 0.04 })
        const d = Math.abs(((t - 0.55) * 7 - j + n * 4) % n), pulse = Math.max(0, 1 - Math.min(d, n - d) / 1.6)
        rocks.look[j * 4 + 2] = pulse * clamp((t - 0.5) * 4) * clamp(1 - (t - hit - 0.3) * 1.5)
      }
      u.uAge.value = t; u.uReach.value = rad * 1.5; u.uDust.value = 0.1 + 0.1 * rad; u.uLift.value = 0.3; u.uFade.value = clamp((t - 0.5) / 0.6)
      rocks.step(t, dt)
      return t < hit + 1.4
    },
  }
}

/** Heal: faceted amber and rose crystal clusters of different heights ring the creature, growing with a glint; motes rise up the body. */
function drink(kit) {
  const { ground } = kit, gems = new Rocks(kit, 'drink', 16, { crystal: true }), P = new THREE.Vector3(), V = new THREE.Vector3()
  let hit, cx, cz, rad, spawn, tl
  return {
    meshes: [gems.mesh],
    sounds: ['stoneRise', 'stoneChime'],
    play({ to }) {
      cx = to.x; cz = to.z; tl = to.tall
      rad = to.size * 0.5 + 0.25
      hit = 0.65; spawn = 0
      gems.reset()
      const w = 0.11 + 0.06 * tl, gy = ground.heightAt(cx, cz), hmax = 0.45 + 0.9 * tl, sizes = [4, 3, 5, 3]
      let j = 0
      sizes.forEach((m, c) => {
        const ca = ((c + 0.2) / sizes.length) * 6.283, bx = cx + Math.cos(ca) * rad, bz = cz + Math.sin(ca) * rad
        for (let q = 0; q < m; q++, j++) {
          const h = hmax * (0.3 + 0.7 * Math.random()), a = Math.random() * 6.283, lean = 0.08 + 0.3 * Math.random(), d = 0.03 + 0.12 * Math.random()
          gems.add(bx + Math.cos(a) * d, gy + h * 0.45, bz + Math.sin(a) * d, w * (0.8 + 0.5 * Math.random()), h, w * (0.8 + 0.5 * Math.random()), { tint: (c + q) % 3 === 0 ? ROSE : AMBER, glow: 1, base: 1, t0: 0.05 + c * 0.07 + q * 0.04, life: hit + 1.0, grow: 0.5, rx: Math.sin(a) * lean, rz: Math.cos(a) * lean, ry: Math.random() * 6 })
        }
      })
      return { hit, done: hit + 1.3 }
    },
    update(t, dt) {
      if (t > 0.2 && t < hit + 0.8) for (spawn += dt * 36; spawn > 1; spawn--) {
        const a = Math.random() * 6.283, r = rad * (0.6 + 0.6 * Math.random())
        kit.shard(P.set(cx + Math.cos(a) * r, ground.heightAt(cx, cz) + 0.05, cz + Math.sin(a) * r), V.set(0, (0.5 + 0.9 * tl) * (0.7 + 0.5 * Math.random()), 0), { g: -0.3, life: 1.2, size: 0.045, color: Math.random() < 0.5 ? GOLD : ROSY })
      }
      gems.step(t, dt)
      return t < hit + 1.3
    },
  }
}

function wardOf(kit) {
  return variants({ shield: shield(kit), heal: drink(kit) }, (m) => m.effect)
}

export const sounds = {
  stoneTear: [0.8, () => { const n = hiss(), low = hiss(), crack = hiss(); let c = 0; return (t) => { if (Math.random() < 38 / RATE) c = 1; c *= 0.995; const e = Math.min(1, t / 0.3) ** 1.5 * Math.min(1, (0.8 - t) / 0.25); return e * (0.9 * low(110 + 90 * t) + 0.55 * n(300 + 900 * t) * (0.7 + 0.3 * Math.sin(t * 70)) + 0.5 * c * crack(2400)) } }],
  stoneImpact: [1.5, () => { const n = hiss(), low = hiss(), gravel = hiss(); const th = tone(); let g = 0; return (t) => { if (Math.random() < 60 * Math.exp(-t * 2.2) / RATE) g = 1; g *= 0.992; return 0.75 * Math.min(1, t * 400) * (0.7 * th(85 * Math.exp(-t * 7) + 38) * Math.exp(-t * 6) + 0.9 * low(130) * Math.exp(-t * 5) + 0.8 * n(4200 * Math.exp(-t * 14) + 300) * Math.exp(-t * 9) + 0.45 * g * gravel(3200) * Math.min(1, (1.5 - t))) } }],
  stoneRumble: [1.0, () => { const low = hiss(), n = hiss(), th = tone(); let c = 0; return (t) => { if (Math.random() < 30 / RATE) c = 1; c *= 0.996; const e = Math.min(1, t / 0.35) ** 1.5 * Math.min(1, (1.0 - t) / 0.2); return e * (0.8 * low(90 + 60 * t) + 0.3 * th(48 + 10 * Math.sin(t * 9)) + 0.4 * n(500 + 700 * t) * (0.6 + 0.4 * Math.sin(t * 55)) + 0.35 * c * n(2200)) } }],
  stoneCrash: [1.8, () => { const low = hiss(), n = hiss(), g = hiss(), th = tone(); let c = 0; return (t) => { if (Math.random() < 90 * Math.exp(-t * 1.6) / RATE) c = 1; c *= 0.991; return 0.8 * Math.min(1, t * 300) * (0.8 * th(70 * Math.exp(-t * 5) + 32) * Math.exp(-t * 4) + 1.0 * low(150) * Math.exp(-t * 3.2) + 0.7 * n(3600 * Math.exp(-t * 9) + 300) * Math.exp(-t * 6) + 0.5 * c * g(2800) * Math.min(1, 1.8 - t)) } }],
  stoneGrind: [0.7, () => { const n = hiss(), low = hiss(); return (t) => { const e = Math.min(1, t / 0.15) * Math.min(1, (0.7 - t) / 0.2); return e * (0.6 * low(160 + 80 * t) + 0.5 * n(700 + 500 * Math.sin(t * 18)) * (0.55 + 0.45 * Math.sin(t * 90))) } }],
  stoneKnock: [0.7, () => { const th = tone(), n = hiss(), low = hiss(); return (t) => { const k = (a) => Math.exp(-Math.max(0, t - a) * 22) * (t >= a ? 1 : 0); return Math.min(1, t * 400) * (0.8 * th(120 + 40 * Math.exp(-t * 10)) * (k(0) + 0.6 * k(0.13)) + 0.6 * n(1500) * (k(0) + 0.5 * k(0.13)) + 0.4 * low(200) * Math.exp(-t * 7)) * Math.min(1, 0.7 - t) } }],
  stoneRise: [0.8, () => { const low = hiss(), n = hiss(), th = tone(); return (t) => { const e = Math.min(1, t / 0.2) * Math.min(1, (0.8 - t) / 0.2), pulse = 0.5 + 0.5 * Math.sin(t * 46); return e * (0.7 * low(120 + 100 * t) + 0.35 * th(60 + 30 * t) + 0.3 * n(900) * pulse) } }],
  stoneLock: [1.0, () => { const th = tone(), n = hiss(), low = hiss(); return (t) => 0.75 * Math.min(1, t * 400) * (0.9 * th(95 * Math.exp(-t * 6) + 50) * Math.exp(-t * 7) + 0.6 * n(2600 * Math.exp(-t * 12) + 400) * Math.exp(-t * 11) + 0.5 * low(180) * Math.exp(-t * 5)) * Math.min(1, 1 - t) }],
  stoneChime: [1.4, () => { const a = tone(), b = tone(), c = tone(), low = hiss(); return (t) => Math.min(1, t * 120) * Math.min(1, 1.4 - t) * (0.35 * a(660) * Math.exp(-t * 3) + 0.3 * b(990) * Math.exp(-t * 4) + 0.2 * c(1320) * Math.exp(-t * 5.5) + 0.3 * low(140) * Math.exp(-t * 8)) }],
}

// One effect over several: fx shows only the meshes listed in `meshes`, so each play swaps in the chosen variant's own.
function variants(by, pick) {
  const all = Object.values(by).flatMap((e) => e.meshes), live = [...all]
  let cur = null
  return {
    meshes: live,
    sounds: null,
    play(a) {
      for (const m of live) m.visible = false
      cur = by[pick(a.move)]
      if (!cur) throw new Error(`Stone: no variant for ${a.move.name}`)
      live.splice(0, live.length, ...cur.meshes)
      const r = cur.play(a)
      this.sounds = cur.sounds
      return r
    },
    update: (t, dt) => cur.update(t, dt),
  }
}

function afflictOf(kit) {
  return variants({ avalanche: avalanche(kit), quake: quake(kit), shatter: shatter(kit) }, (m) => m.name)
}

export default (kit) => ({
  strike: strike(kit),
  afflict: afflictOf(kit),
  hinder: hinderOf(kit),
  ward: wardOf(kit),
})
