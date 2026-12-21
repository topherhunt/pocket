// Venom. Deep violet slime with acid-lime light at the rims and in the bubbles, a little muted pink in between. Afflicts are frayed lobe cards, ribbons and a lobed pool; ropes are CPU tubes; webs, haze, sigils and the cobra hood are camera-facing flat cut-outs.
import THREE from '../../three-instance.js'
import { RATE, hiss, tone, bell } from '../synth.js'
import { NOISE, fxMesh } from './kit.js'

const TAU = Math.PI * 2, COLORS = [0xb43fe6, 0xb8ff3a, 0x6a1fb8, 0xf4e6ff, 0x7a1fc8]
const rnd = (a, b) => a + (b - a) * Math.random()
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
/** A tube seed: the whole part picks the wobble phase, the fraction the colour (0.1 violet, 0.5 muted pink). */
const seedOf = (pink = 0.12) => Math.floor(Math.random() * 50) + (Math.random() < pink ? 0.5 : 0.1)

/** `count` instances of a tube: position is (along 0..1, cos, sin); iA..iD are four vec4s per instance, written by the effect's play. */
function tubes(rings, sides, count) {
  const g = new THREE.InstancedBufferGeometry(), pos = [], index = []
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= sides; j++) pos.push(i / rings, Math.cos((j / sides) * TAU), Math.sin((j / sides) * TAU))
  for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) { const a = i * (sides + 1) + j, b = a + sides + 1; index.push(a, b, a + 1, a + 1, b, b + 1) }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  for (const n of ['iA', 'iB', 'iC', 'iD']) g.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(THREE.DynamicDrawUsage))
  g.instanceCount = 0
  return g
}
/** Writes one instance's four vec4s and keeps the draw count at the highest written. */
function put(g, i, a, b, c, d) {
  for (const [n, v] of [['iA', a], ['iB', b], ['iC', c], ['iD', d]]) { g.attributes[n].array.set(v, i * 4); g.attributes[n].needsUpdate = true }
  g.instanceCount = Math.max(g.instanceCount, i + 1)
}

// Smooth wet shading: near-black violet in shade, violet in light, a lime rim that glows strongest on the shaded side, one small crisp highlight. `lime` (0..1) pushes the body toward lime.
const SLIME = /* glsl */ `
  uniform vec3 uSun;
  vec3 slime(vec3 n, vec3 v, vec3 base, float lime) {
    float nv = clamp(dot(n, v), 0.0, 1.0), lit = clamp(dot(n, uSun) * 0.5 + 0.5, 0.0, 1.0);
    vec3 c = mix(base * vec3(0.1, 0.04, 0.17), base, smoothstep(0.1, 0.9, lit));
    c += base * vec3(0.5, 0.2, 0.6) * smoothstep(0.7, 1.0, lit) * 0.4;
    float rim = smoothstep(0.45, 0.95, 1.0 - nv);
    float glow = clamp(rim * (0.3 + 0.5 * (1.0 - lit) + 0.4 * lime), 0.0, 0.92);
    c = mix(c * (1.0 - 0.95 * smoothstep(0.0, 0.5, glow)), vec3(0.62, 1.0, 0.14), glow * glow * 1.15); // through black: violet straight to lime goes grey
    vec3 r = reflect(-v, n);
    return c + vec3(1.0, 0.96, 1.0) * 0.9 * smoothstep(0.984, 0.991, dot(r, uSun));
  }`

// --- the afflict: toxin spits a ragged gob; blight boils the ground; miasma rolls a fume bank; bog mire wells up and holds the legs; smother flings a sheet. Shapes are frayed lobe cards and ribbons (Flat) over a lobed pool. ---
// The pool: a near-black lens with slow violet swirls and a lobed, lime-glowing edge cut in the fragment shader. position.z 1 marks the skirt that creeps up the target's legs. gh is the ground height under each vertex at full size.
const POOL_VERT = /* glsl */ `
  attribute float gh; uniform vec3 uC; uniform float uPool, uFull, uDepth, uSeed, uT, uCreep, uRs; varying vec3 vN, vP; varying vec4 vD; varying float vA;
  void main() {
    float a = position.y; vec2 dir = vec2(cos(a), sin(a)); vA = a;
    if (position.z < 0.5) {
      float r1 = position.x, wide = max(uPool, 0.001), rr = r1 * wide, dydr = -2.0 * uDepth * r1 / wide;
      vP = vec3(uC.x + dir.x * rr, mix(uC.y, gh, uPool / uFull) + uDepth * max(0.0, 1.0 - r1 * r1) * (1.0 + 0.06 * sin(uT * 3.0 + a * 4.0)) + 0.012, uC.z + dir.y * rr);
      vN = normalize(vec3(-dydr * dir.x, 1.0, -dydr * dir.y)); vD = vec4(dir * rr, r1, 0.0);
    } else {
      float f = position.x, hh = uCreep * (0.6 + 0.4 * sin(a * 5.0 + uSeed)), rs = uRs * (1.0 + 0.1 * (1.0 - f));
      vP = vec3(uC.x + dir.x * rs, gh + f * hh, uC.z + dir.y * rs);
      vN = normalize(vec3(dir.x, 0.3, dir.y)); vD = vec4(a * uRs, f * hh, f, 1.0);
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }`
// uDark blackens the swirls, uBoil speeds them, uMud swaps violet and lime for mud and dull green.
const POOL_FRAG = /* glsl */ `
  uniform float uT, uGone, uSeed, uDark, uBoil, uMud; varying vec3 vN, vP; varying vec4 vD; varying float vA;
  ${NOISE}
  ${SLIME}
  void main() {
    float r1 = vD.z, a = vA;
    float e = 0.74 + 0.1 * sin(3.0 * a + uSeed) + 0.06 * sin(5.0 * a + 2.0 * uSeed) + 0.04 * sin(9.0 * a + 3.0 * uSeed) + 0.12 * (vn(vec2(cos(a), sin(a)) * 2.2 + uSeed) - 0.5);
    if (r1 > e) discard;
    vec2 q = vD.xy;
    float w1 = vn(q * 1.6 + vec2(uT * 0.12 * (1.0 + 3.0 * uBoil), 0.0)), w2 = vn(q * 2.8 + w1 * 2.2 - uT * 0.1 * (1.0 + 3.0 * uBoil));
    if (0.7 * w2 + 0.3 * w1 + 0.5 * smoothstep(0.6, 1.0, r1 / e) < uGone * 1.5) discard;
    vec3 v = normalize(cameraPosition - vP), n = normalize(vN + vec3(w1 - 0.5, 0.0, w2 - 0.5) * (0.45 + 0.4 * uBoil));
    vec3 c = slime(n, v, mix(vec3(0.06, 0.015, 0.12), vec3(0.4, 0.09, 0.7), smoothstep(0.4, 0.8, w2) * 0.9 * (1.0 - 0.8 * uDark)), 0.0);
    c = mix(c, vec3(0.17, 0.11, 0.12) * (0.4 + w2), uMud);
    c = mix(c, vec3(0.6, 0.1, 0.45), 0.3 * (1.0 - uMud) * smoothstep(e - 0.28, e - 0.18, r1) * (1.0 - smoothstep(e - 0.18, e - 0.12, r1)));
    c = mix(c, mix(vec3(0.62, 1.0, 0.14), vec3(0.26, 0.34, 0.1), uMud), 0.85 * smoothstep(e - 0.16, e - 0.05, r1));
    gl_FragColor = vec4(c, 1.0);
  }`

const GOBR = [0.78, 0.64, 0.56, 0.46, 0.36]
const MUD = [0.34, 0.22, 0.17], FUME = [0.34, 0.14, 0.48]
const pt = { x: 0, y: 0, z: 0 }, arcO = { x: 0, y: 0, z: 0, r: 0, m: 0 }
/** The flight path of the head at 0..1 along the spit, written to pt. */
function pathAt(s, u) { u = clamp(u, 0, 1); pt.x = lerp(s.ax, s.lx, u); pt.y = lerp(s.ay, s.ly, u) + s.arc * 4 * u * (1 - u); pt.z = lerp(s.az, s.lz, u) }
function strandAt(k, o, d) {
  pathAt(d.g, (d.age - 0.04 - 0.28 * k) / d.g.Tf)
  o.x = pt.x; o.y = pt.y - d.R * 0.6 * Math.sin(Math.PI * k); o.z = pt.z; o.r = d.R * 0.07 * (1 - 0.6 * k); o.m = 0.2
}
function arcAt(k, o, d) {
  const s = clamp(d.u - (1 - k) * 0.5, 0, 1)
  o.x = lerp(d.sx, d.ex, s); o.z = lerp(d.sz, d.ez, s); o.y = lerp(d.sy, d.ey, s) + d.h * 4 * s * (1 - s)
  o.r = d.r * k ** 0.8 * (1 - smooth(1, 1.5, d.u)) * smooth(0, 0.04, d.u); o.m = 0.35
}
function groundVeinAt(k, o, d) {
  const a = d.a + Math.sin(k * 5 + d.ph) * 0.25 * k, r = k * d.L
  o.x = d.cx + Math.cos(a) * r; o.z = d.cz + Math.sin(a) * r; o.y = d.gy(o.x, o.z) + 0.05; o.r = d.w * (1 - k) ** 0.6; o.m = 0.6
}
/** The ragged spit: five merging lobes tumbling along the flight, beads and a sagging strand behind; it collapses at g.Tf. */
function drawGob(flat, g, t) {
  const age = t - g.tl, u = age / g.Tf
  if (age < 0 || u > 1.06) return
  const R = g.R0 * smooth(0, 0.08, age) * (1 - smooth(0.98, 1.06, u))
  pathAt(g, u); const hx = pt.x, hy = pt.y, hz = pt.z
  pathAt(g, u + 0.03); let dx = pt.x, dy = pt.y, dz = pt.z
  pathAt(g, u - 0.03); dx -= pt.x; dy -= pt.y; dz -= pt.z
  const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl
  let e1x = -dz, e1z = dx; const el = Math.hypot(e1x, e1z) || 1; e1x /= el; e1z /= el
  const e2x = dy * e1z, e2y = dz * e1x - dx * e1z, e2z = -dy * e1x
  flat.mid.set(hx - dx * R, hy - dy * R, hz - dz * R)
  for (let i = 0; i < 5; i++) {
    const along = -i * 0.62 * R * (0.9 + 0.2 * Math.sin(i * 2.3 + g.seed)), ang = t * (7 + i) + i * 1.9 + g.seed, off = R * (i === 0 ? 0.1 : 0.32) * (1 + 0.3 * Math.sin(t * 11 + i)), c = Math.cos(ang) * off, s = Math.sin(ang) * off
    flat.sprite(KIND.goo, hx + dx * along + e1x * c + e2x * s, hy + dy * along + e2y * s, hz + dz * along + e1z * c + e2z * s, (R * GOBR[i] * (1 + 0.15 * Math.sin(t * 12 + i * 2))) / 0.62, g.seed + i, 0, 0, VIOLET, 0.2)
  }
  for (let j = 0; j < 4; j++) {
    const aj = age - 0.07 * (j + 1) - 0.02
    if (aj < 0) continue
    pathAt(g, aj / g.Tf)
    flat.sprite(KIND.lobe, pt.x, pt.y - R * 0.12 * (j + 1), pt.z, (R * (0.2 - 0.035 * j)) / 0.62, g.seed + 9 + j, 0, 0, VIOLET, 0.4)
  }
  strandD.g = g; strandD.age = age; strandD.R = R
  flat.strand(VIOLET, 5, strandAt, strandD)
}
const strandD = { g: null, age: 0, R: 0 }

function goo(kit) {
  const flat = new Flat(kit, 'venom-goo', 170)
  const pg = new THREE.BufferGeometry(), RD = 8, SD = 28, RK = 3, pos = [], index = []
  for (let i = 0; i <= RD; i++) for (let j = 0; j <= SD; j++) pos.push(i / RD, (j / SD) * TAU, 0)
  for (let i = 0; i < RD; i++) for (let j = 0; j < SD; j++) { const a = i * (SD + 1) + j, b = a + SD + 1; index.push(a, b, a + 1, a + 1, b, b + 1) }
  const skirt = pos.length / 3
  for (let i = 0; i <= RK; i++) for (let j = 0; j <= SD; j++) pos.push(i / RK, (j / SD) * TAU, 1)
  for (let i = 0; i < RK; i++) for (let j = 0; j < SD; j++) { const a = skirt + i * (SD + 1) + j, b = a + SD + 1; index.push(a, b, a + 1, a + 1, b, b + 1) }
  const ghA = new THREE.BufferAttribute(new Float32Array(pos.length / 3), 1).setUsage(THREE.DynamicDrawUsage)
  pg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); pg.setAttribute('gh', ghA); pg.setIndex(index)
  const poolMesh = fxMesh(kit, 'venom-pool', pg, { uniforms: { uT: { value: 0 }, uGone: { value: 0 }, uC: { value: new THREE.Vector3() }, uPool: { value: 0 }, uFull: { value: 1 }, uDepth: { value: 0.1 }, uSeed: { value: 0 }, uCreep: { value: 0 }, uRs: { value: 0.5 }, uDark: { value: 0 }, uBoil: { value: 0 }, uMud: { value: 0 } }, vertexShader: POOL_VERT, fragmentShader: POOL_FRAG })
  const pu = poolMesh.material.uniforms
  const p = new THREE.Vector3(), v = new THREE.Vector3()
  const g = { ax: 0, ay: 0, az: 0, lx: 0, ly: 0, lz: 0, arc: 1, R0: 0.3, tl: 0.25, Tf: 0.5, seed: 0 }
  const arcs = Array.from({ length: 4 }, () => ({ sx: 0, sy: 0, sz: 0, ex: 0, ey: 0, ez: 0, h: 0, r: 0, f: 0.5, u: 0 }))
  const bubs = Array.from({ length: 7 }, () => ({ x: 0, y: 0, z: 0, birth: 0, life: 1, R: 0.1 }))
  const fumes = Array.from({ length: 40 }, () => ({ dly: 0, lane: 0, h: 0, r: 0, ang: 0, rad: 0 }))
  const ropes = Array.from({ length: 5 }, () => ({ ang: 0, ph: 0 }))
  const sheet = []
  for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (a * a + b * b <= 7) sheet.push({ a: a / 2, b: b / 2, ph: Math.random() * 6 })
  const veinD = { cx: 0, cz: 0, a: 0, L: 0, w: 0.04, ph: 0, gy: kit.ground.heightAt }
  const veinA = Array.from({ length: 6 }, (_, i) => (i / 6) * TAU), veinP = Array.from({ length: 6 }, () => Math.random() * 6)
  let mode = 'toxin', nArcs = 0, nBubs = 0, hit = 1, poolR = 1, melt = 1.1, creep = 0, tcx = 0, tcz = 0, tcy = 0, tall = 1, size = 1, ax = 0, az = 0, Rs = 1
  return {
    meshes: [flat.mesh, poolMesh],
    sounds: ['venomspit', 'venomsplat'],
    play({ move, from, to, miss }) {
      const name = move.name, gy = kit.ground.heightAt
      mode = name === 'blight' ? 'blight' : name === 'miasma' ? 'miasma' : name === 'bog mire' ? 'mire' : name === 'smother' ? 'smother' : 'toxin'
      const blight = mode === 'blight', gobbed = mode === 'toxin' || blight
      const dx = from.x - to.x, dz = from.z - to.z, dist = Math.hypot(dx, dz), ux = dx / dist, uz = dz / dist
      const R0 = clamp(0.8 * to.tall, 0.3, 1.4) * 0.7 * (blight ? 1.2 : 1), sc = R0 * 2
      let lx = to.x, lz = to.z
      if (miss) { lx += -uz * (to.size * 0.9 + 0.9); lz += ux * (to.size * 0.9 + 0.9) } else if (gobbed) { lx += ux * to.size * 0.3; lz += uz * to.size * 0.3 }
      tcx = miss ? lx : to.x; tcz = miss ? lz : to.z; tcy = gy(tcx, tcz); tall = to.tall; size = to.size; ax = from.x; az = from.z
      const tl = blight ? 0.5 : mode === 'mire' ? 0.05 : mode === 'miasma' ? 0.2 : 0.25
      const Tf = mode === 'mire' ? 0.4 : mode === 'miasma' ? clamp(0.5 + dist / 14, 0.6, 1) : clamp(0.25 + dist / (blight ? 10 : 14), 0.35, 0.7)
      hit = tl + Tf
      Object.assign(g, { ax: from.mouth.x, ay: from.mouth.y, az: from.mouth.z, lx, ly: gy(lx, lz), lz, arc: 0.5 + dist * 0.16, R0, tl, Tf, seed: Math.floor(Math.random() * 40) + 1 })
      nArcs = nBubs = 0
      Rs = clamp(to.size * 0.55 + 0.35, 0.45, 1.3)
      // pool size and look per move
      const cap = 0.7 * to.long + 0.6, miss6 = miss ? 0.6 : 1
      poolR = mode === 'miasma' ? 0 : Math.min(mode === 'blight' ? (0.6 + 0.9 * to.size ** 0.8 + sc * 1.4) * 1.5 * miss6 : mode === 'mire' ? 0.5 + 0.75 * to.size : mode === 'smother' ? 0.35 + 0.6 * to.size : (0.35 + 0.45 * to.size ** 0.8 + sc * 1.3) * miss6, cap)
      pu.uC.value.set(tcx, tcy, tcz); pu.uFull.value = Math.max(poolR, 0.01); pu.uRs.value = 0.3 + to.size * 0.5
      pu.uDepth.value = 0.03 + 0.1 * Math.min(sc, 1); pu.uSeed.value = Math.random() * 6
      pu.uDark.value = blight ? 1 : mode === 'mire' ? 0.4 : 0; pu.uBoil.value = blight ? 1 : mode === 'mire' ? 0.4 : 0; pu.uMud.value = mode === 'mire' ? 1 : 0
      const ga = ghA.array
      for (let i = 0, k = 0; i <= RD; i++) for (let j = 0; j <= SD; j++, k++) { const r = (i / RD) * poolR, a = (j / SD) * TAU; ga[k] = gy(tcx + Math.cos(a) * r, tcz + Math.sin(a) * r) }
      const rs = 0.3 + to.size * 0.5
      for (let i = 0; i <= RK; i++) for (let j = 0; j <= SD; j++) { const a = (j / SD) * TAU; ga[skirt + i * (SD + 1) + j] = gy(tcx + Math.cos(a) * rs, tcz + Math.sin(a) * rs) }
      ghA.needsUpdate = true
      creep = miss || mode === 'miasma' ? 0 : (blight ? 0.3 : mode === 'mire' ? 0.25 : 0.18) * to.tall
      melt = hit + 1.0
      if (gobbed) {
        // the crown of thin arcs, and the drips shed in flight
        nArcs = blight ? 3 : 4
        for (let i = 0; i < nArcs; i++) {
          const a = (i / nArcs) * TAU + rnd(-0.4, 0.4), d = rnd(0.8, 1.4) * (sc * 1.4 + to.size * 0.5), c = arcs[i]
          Object.assign(c, { sx: lx, sy: g.ly + R0 * 0.3, sz: lz, ex: lx + Math.cos(a) * d, ez: lz + Math.sin(a) * d, f: rnd(0.4, 0.55), r: R0 * rnd(0.1, 0.17), h: (blight ? 0.35 : 0.8) * rnd(0.6, 1.1) * (0.4 + sc), u: 0 })
          c.ey = gy(c.ex, c.ez) + 0.03
        }
        for (let i = 0; i < 4; i++) {
          const u1 = rnd(0.2, 0.8), at = tl + Tf * u1
          kit.at(at, () => { pathAt(g, u1); p.set(pt.x, pt.y - R0 * 0.6, pt.z); kit.shard(p, v.set(0, -0.3, 0), { g: 9.8, life: rnd(0.4, 0.7), size: R0 * rnd(0.12, 0.2), color: COLORS[(Math.random() * 3) | 0] }) })
        }
      }
      // bubbles: a few small ones, or fat ones that swell to half the target's height and burst
      const nb = blight ? 7 : mode === 'mire' ? 3 : mode === 'toxin' ? 2 : 0
      for (let i = 0; i < nb; i++) {
        const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * poolR * (blight ? 0.6 : 0.5), b = bubs[nBubs++]
        b.x = tcx + Math.cos(a) * r; b.z = tcz + Math.sin(a) * r; b.y = gy(b.x, b.z) + pu.uDepth.value * 0.5
        b.birth = hit + 0.15 + i * (blight ? 0.1 : 0.12) + rnd(0, 0.15); b.life = blight ? rnd(0.5, 0.8) : rnd(0.4, 0.7); b.R = blight ? clamp(0.25 * to.tall, 0.12, 0.7) * rnd(0.6, 1) : R0 * rnd(0.22, 0.4)
        const bb = b
        kit.at(b.birth + b.life, () => { p.set(bb.x, bb.y + bb.R, bb.z); kit.burst(p, COLORS[Math.random() < 0.6 ? 1 : 0], blight ? 10 : 6, { speed: 1.4, size: 0.012 + bb.R * 0.1, life: 0.3, g: 7 }) })
      }
      if (mode === 'miasma') {
        for (const f of fumes) {
          Object.assign(f, { dly: rnd(0, 0.35) * Tf, lane: rnd(-1, 1) * (0.5 + to.size * 0.4), h: rnd(0.03, 0.3) * to.tall + 0.06, r: rnd(0.3, 0.55) * Math.min(0.5 + 0.3 * to.size + 0.2 * to.tall, 1.35), ang: Math.random() * TAU, rad: rnd(0.5, 1.15) })
        }
      } else if (mode === 'mire') {
        for (let i = 0; i < 5; i++) { ropes[i].ang = (i / 5) * TAU + 0.3; ropes[i].ph = Math.random() * 6 }
      }
      kit.at(hit, () => {
        p.set(lx, g.ly, lz)
        const n = gobbed ? 44 : mode === 'smother' ? 24 : mode === 'mire' ? 20 : 14
        for (let i = 0; i < n; i++) { const a = Math.random() * TAU, o = rnd(0.8, 3.2), c = COLORS[(Math.random() * 4) | 0]; kit.shard(p, v.set(Math.cos(a) * o - ux * 0.8, rnd(1, 4.2), Math.sin(a) * o - uz * 0.8), { g: 9.8, life: rnd(0.4, 0.9), size: sc * rnd(0.03, 0.08), color: c }) }
      })
      return { hit, done: hit + 1.55 }
    },
    update(t) {
      const gone = clamp((t - melt) * 1.7, 0, 1), live = 1 - gone
      pu.uT.value = t; pu.uGone.value = gone
      flat.begin()
      if (mode === 'toxin' || mode === 'blight') {
        drawGob(flat, g, t)
        for (let i = 0; i < nArcs; i++) {
          const c = arcs[i]; c.u = (t - hit) / c.f
          if (c.u <= 0 || c.u > 1.5) continue
          flat.strand(VIOLET, 7, arcAt, c)
          if (c.u < 1) { arcAt(1, arcO, c); flat.sprite(KIND.lobe, arcO.x, arcO.y, arcO.z, (c.r * 1.3) / 0.62, g.seed + i, 0, 0, VIOLET, 0.5) }
        }
        if (mode === 'blight' && t > hit) {
          const gr = smooth(hit + 0.1, hit + 0.9, t) * live
          veinD.cx = tcx; veinD.cz = tcz; veinD.L = poolR * 0.95 * gr; veinD.w = 0.045 * live
          if (gr > 0.01) for (let i = 0; i < 6; i++) { veinD.a = veinA[i]; veinD.ph = veinP[i]; flat.strand(GREEN, 8, groundVeinAt, veinD, true) }
        }
      } else if (mode === 'miasma') {
        const nl = Math.hypot(tcx - ax, tcz - az) || 1, nx = (tcx - ax) / nl, ny = (tcz - az) / nl
        for (const f of fumes) {
          const age = t - g.tl - f.dly, u = clamp(age / (g.Tf * 0.65), 0, 1), e = easeOut(u)
          if (age < 0) continue
          const ang = f.ang + t * 0.6, ring = f.rad * Math.min(size + 0.35, 1.9), rx = tcx + Math.cos(ang) * ring, rz = tcz + Math.sin(ang) * ring
          const lat = f.lane * (1 - e), px = ax - ny * lat, pz = az + nx * lat
          const gr = smooth(0.4, 1, u), rise = f.h * (0.3 + 0.7 * gr) + 0.04 * Math.sin(t * 2.5 + f.ang * 3)
          flat.sprite(KIND.fume, lerp(px, rx, e), tcy + rise, lerp(pz, rz, e), f.r * (0.5 + 0.5 * e) * live / 0.62, f.ang * 7, 0, 0.15 + 0.75 * gone, FUME, 1)
        }
      } else if (mode === 'mire') {
        const run = clamp((t) / hit, 0, 1)
        if (t < hit + 0.15) for (let i = 0; i < 6; i++) {
          const u = clamp((t - 0.04 * i) / hit, 0, 1)
          if (u <= 0) continue
          flat.sprite(KIND.lobe, lerp(ax, tcx, u), tcy + 0.1 + 0.05 * Math.sin(t * 9 + i), lerp(az, tcz, u), (0.1 + 0.05 * size) * (1 - smooth(0.95, 1, run) * 0.6) / 0.62, g.seed + i, 0, 0, MUD, 0.1)
        }
        const gr = smooth(hit, hit + 0.7, t) * live
        for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) {
          if (gr <= 0.01) break
          const hh = ((j + 0.5) / 6) * gr * 0.5 * tall, ang = ropes[i].ang + hh * 2.2 / Math.max(tall, 0.4) + Math.sin(t * 2 + ropes[i].ph) * 0.2, rad = (0.3 + size * 0.75) * (1 - 0.12 * j / 6), rr = (0.09 + 0.08 * size) * (1 - 0.3 * j / 5) * (0.4 + 0.6 * gr)
          flat.sprite(KIND.lobe, tcx + Math.cos(ang) * rad, tcy + hh + rr * 0.5, tcz + Math.sin(ang) * rad, rr / 0.62, g.seed + i * 6 + j, 0, 0, MUD, 0.15)
        }
      } else {
        // smother: a crumpled sheet in flight opens, drapes over the target and slides off
        const u = (t - g.tl) / g.Tf
        if (u >= 0 && live > 0.02) {
          const w = smooth(0.65, 1.0, u), slide = smooth(hit + 0.45, melt + 0.3, t), spread = 0.2 + 0.8 * smooth(0.15, 0.7, u)
          pathAt(g, u); const cx = pt.x, cy = pt.y, cz = pt.z
          const H = 0.85 * tall, spin = t * 3
          flat.mid.set(lerp(cx, tcx, w), lerp(cy - 0.3 * Rs, tcy - 0.35 * tall, w), lerp(cz, tcz, w))
          for (let i = 0; i < sheet.length; i++) {
            const s = sheet[i], rr = s.a * s.a + s.b * s.b, ca = Math.cos(spin), sa = Math.sin(spin)
            const fx = cx + (s.a * ca - s.b * sa) * Rs * spread, fz = cz + (s.a * sa + s.b * ca) * Rs * spread, fy = cy + Math.sin(s.ph + t * 12) * 0.12 * Rs * spread
            const dx = tcx + s.a * Rs * (1 + 0.25 * slide), dz = tcz + s.b * Rs * (1 + 0.25 * slide), dy = tcy + H * Math.max(0.05, 1 - 0.8 * rr) * (1 - 0.92 * slide) + 0.05
            flat.sprite(KIND.goo, lerp(fx, dx, w), lerp(fy, dy, w), lerp(fz, dz, w), (0.42 * Rs * (0.4 + 0.6 * spread) * (0.8 + 0.2 * live)) / 0.62, g.seed + i, 0, 1 - live, VIOLET, 0.15)
          }
        }
      }
      if (mode !== 'miasma') {
        for (let i = 0; i < nBubs; i++) {
          const b = bubs[i], u = (t - b.birth) / b.life
          if (u < 0 || u >= 1) continue
          const r = b.R * easeOut(u * 1.4) * (1 + 0.3 * smooth(0.88, 1, u)) * live
          flat.sprite(KIND.lobe, b.x, b.y + r * 0.7, b.z, r / 0.62, -(7 + i), 0, 0, mode === 'mire' ? MUD : VIOLET, 0.8)
        }
      }
      flat.end()
      pu.uPool.value = t < hit || poolR === 0 ? 0.001 : Math.max(0.001, poolR * easeOut((t - hit) / 0.4))
      pu.uCreep.value = creep * smooth(hit + 0.15, hit + 0.9, t)
      return t < hit + 1.55
    },
  }
}


// --- ropes: tubes built on the CPU (a tail, a strand, a drip, a ring) into one dynamic mesh, shaded as slime ---------------
const ROPE_VERT = /* glsl */ `
  attribute vec3 col; varying vec3 vN, vP, vC;
  void main() { vN = normal; vP = position; vC = col; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`
const ROPE_FRAG = /* glsl */ `
  varying vec3 vN, vP, vC;
  ${SLIME}
  void main() {
    vec3 v = normalize(cameraPosition - vP), n = normalize(vN);
    if (dot(n, v) < 0.0) n = -n;
    gl_FragColor = vec4(slime(n, v, vC, step(0.5, vC.g - vC.b)), 1.0);
  }`
const VIOLET = [0.28, 0.06, 0.5], MAGENTA = [0.5, 0.08, 0.5], GREEN = [0.45, 0.85, 0.12], PALE = [0.62, 0.95, 0.5], TAIL = [0.3, 0.05, 0.5], BONE = [0.85, 0.82, 0.68], SILK = [0.78, 0.76, 0.92]
const lerp = (a, b, k) => a + (b - a) * k
const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k) }
const easeOut = (k) => 1 - (1 - clamp(k, 0, 1)) ** 3

class Ropes {
  /** `count` tubes of `rings` x `sides`; tube(col, f, d) asks f(k, o, d) for o.x..z, o.r (radius) and o.m (0..1 toward acid green) at k = 0..1. */
  constructor(kit, name, count, rings, sides) {
    const vs = (rings + 1) * (sides + 1), index = []
    for (let t = 0; t < count; t++) for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) { const a = t * vs + i * (sides + 1) + j, b = a + sides + 1; index.push(a, b, a + 1, a + 1, b, b + 1) }
    this.g = new THREE.BufferGeometry()
    this.count = count; this.rings = rings; this.sides = sides; this.vs = vs; this.n = 0
    this.at = ['position', 'normal', 'col'].map((k) => { const a = new THREE.BufferAttribute(new Float32Array(count * vs * 3), 3).setUsage(THREE.DynamicDrawUsage); this.g.setAttribute(k, a); return a })
    this.g.setIndex(index)
    this.g.setDrawRange(0, 0)
    this.mesh = fxMesh(kit, name, this.g, { vertexShader: ROPE_VERT, fragmentShader: ROPE_FRAG })
    this.o = { x: 0, y: 0, z: 0, r: 0, m: 0 }
    this.c = new Float32Array((rings + 1) * 5)
    this.co = Array.from({ length: sides + 1 }, (_, j) => Math.cos((j / sides) * TAU))
    this.si = Array.from({ length: sides + 1 }, (_, j) => Math.sin((j / sides) * TAU))
  }
  begin() { this.n = 0 }
  end() { for (const a of this.at) a.needsUpdate = true; this.g.setDrawRange(0, this.n * this.rings * this.sides * 6) }
  tube(col, f, d) {
    if (this.n >= this.count) throw new Error('venom: more tubes than the mesh holds')
    const { rings: R, sides: S, c, o } = this, P = this.at[0].array, N = this.at[1].array, C = this.at[2].array
    for (let i = 0; i <= R; i++) { o.m = 0; f(i / R, o, d); c[i * 5] = o.x; c[i * 5 + 1] = o.y; c[i * 5 + 2] = o.z; c[i * 5 + 3] = o.r; c[i * 5 + 4] = o.m }
    let nx = 0, ny = 0, nz = 0
    for (let i = 0; i <= R; i++) {
      const a = Math.max(i - 1, 0) * 5, b = Math.min(i + 1, R) * 5
      let tx = c[b] - c[a], ty = c[b + 1] - c[a + 1], tz = c[b + 2] - c[a + 2]
      const len = Math.hypot(tx, ty, tz), slope = len > 1e-6 ? (c[b + 3] - c[a + 3]) / len : 0
      if (len > 1e-6) { tx /= len; ty /= len; tz /= len } else { tx = 0; ty = 1; tz = 0 }
      const d0 = nx * tx + ny * ty + nz * tz
      nx -= tx * d0; ny -= ty * d0; nz -= tz * d0
      let nl = Math.hypot(nx, ny, nz)
      if (nl < 1e-4) { const rx = Math.abs(ty) > 0.9 ? 1 : 0, ry = 1 - rx; nx = ty * 0 - tz * ry; ny = tz * rx - tx * 0; nz = tx * ry - ty * rx; nl = Math.hypot(nx, ny, nz) || 1 }
      nx /= nl; ny /= nl; nz /= nl
      const mx = ty * nz - tz * ny, my = tz * nx - tx * nz, mz = tx * ny - ty * nx
      const m = c[i * 5 + 4], cr = lerp(col[0], GREEN[0], m), cg = lerp(col[1], GREEN[1], m), cb = lerp(col[2], GREEN[2], m)
      for (let j = 0; j <= S; j++) {
        const co = this.co[j], si = this.si[j]
        const rx = nx * co + mx * si, ry = ny * co + my * si, rz = nz * co + mz * si, q = (this.n * this.vs + i * (S + 1) + j) * 3
        P[q] = c[i * 5] + rx * c[i * 5 + 3]; P[q + 1] = c[i * 5 + 1] + ry * c[i * 5 + 3]; P[q + 2] = c[i * 5 + 2] + rz * c[i * 5 + 3]
        const ex = rx - tx * slope, ey = ry - ty * slope, ez = rz - tz * slope, el = Math.hypot(ex, ey, ez) || 1
        N[q] = ex / el; N[q + 1] = ey / el; N[q + 2] = ez / el
        C[q] = cr; C[q + 1] = cg; C[q + 2] = cb
      }
    }
    this.n++
  }
}

// --- flat cut-outs facing the camera: silk ribbons, ragged puffs, beads, the brand and the cobra hood, all in one mesh ---
// cor: (corner x, corner y, kind); aux: ribbon tangent xyz or (seed, angle, fade) for a sprite, then half width or half size; col: rgb and the share of lime.
const KIND = { ribbon: 0, puff: 1, bead: 2, sigil: 3, hood: 4, flat: 6, lobe: 7, fume: 8, goo: 9 }
const FLAT_VERT = /* glsl */ `
  attribute vec4 aux, col; attribute vec3 cor; varying vec4 vCol, vAux; varying vec3 vCor, vCen;
  void main() {
    vec3 p = position;
    if (cor.z < 0.5 || (cor.z > 5.5 && cor.z < 6.5)) {
      vec3 w = cor.z > 5.5 ? cross(aux.xyz, vec3(0.0, 1.0, 0.0)) : cross(aux.xyz, cameraPosition - position);
      p += w / max(length(w), 1e-5) * cor.x * aux.w;
    } else {
      vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
      float cs = cos(aux.y), sn = sin(aux.y);
      p += (rt * (cor.x * cs - cor.y * sn) + up * (cor.x * sn + cor.y * cs)) * aux.w;
    }
    vCol = col; vAux = aux; vCor = cor; vCen = position;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`
const FLAT_FRAG = /* glsl */ `
  uniform float uTime; uniform vec3 uMid; uniform mat4 projectionMatrix; varying vec4 vCol, vAux; varying vec3 vCor, vCen;
  ${NOISE}
  ${SLIME}
  const vec3 LIME = vec3(0.62, 1.0, 0.14);
  float seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }
  float sigD(vec2 q) {
    float d = abs(length(q) - 0.86) - 0.07;
    float arc = abs(length(q - vec2(-0.1, -0.02)) - 0.46) - 0.11 * (1.0 - 0.45 * smoothstep(-0.3, 0.4, q.y));
    if (q.x > -0.1 && q.y > -0.48 && q.y < 0.44) d = min(d, arc);
    d = min(d, length(q - vec2(-0.1, -0.44)) - 0.19);
    return min(d, seg(q, vec2(-0.1, 0.44), vec2(-0.52, 0.2)) - 0.09 * (1.0 - clamp(dot(q - vec2(-0.1, 0.44), vec2(-0.42, -0.24)) / 0.23, 0.0, 1.0)));
  }
  void main() {
    float kd = vCor.z; vec2 q = vCor.xy; vec3 c = vec3(0.0);
    gl_FragDepth = gl_FragCoord.z;
    if (kd < 0.5 || (kd > 5.5 && kd < 6.5)) {
      float e = abs(q.x); if (e > 1.0) discard;
      c = mix(vCol.rgb, LIME, vCol.a) * (0.72 + 0.28 * (1.0 - e * e)) + vec3(0.2) * smoothstep(0.5, 0.0, e) * (1.0 - vCol.a);
      c = mix(c, vec3(0.1, 0.02, 0.2), 0.9 * smoothstep(0.5, 0.78, e));
    } else if (kd > 6.5) {
      bool fume = kd > 7.5 && kd < 8.5, goo = kd > 8.5;
      float rg = abs(vAux.x), fr = fume ? 0.5 : vAux.x < 0.0 ? 0.08 : 0.26, th = atan(q.y, q.x);
      float fine = 0.6 * vn(q * (fume ? 3.0 : 5.0) + rg * 31.0 + vec2(uTime * 0.2, -uTime * 0.13)) + 0.4 * vn(q * (fume ? 8.0 : 15.0) - rg * 23.0 + uTime * 0.3);
      float rho = 0.66 + 0.06 * sin(th * 2.0 + rg * 5.0 + uTime * 0.5) + 0.04 * sin(th * 4.0 - rg * 3.0 - uTime * 0.7) + (fine - 0.5) * fr;
      float lo = length(q); if (lo > rho || fine < vAux.z * 1.1 - 0.05) discard;
      float z = sqrt(max(0.0, 1.0 - (lo * lo) / (rho * rho)));
      vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), bk = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
      vec4 cl = projectionMatrix * viewMatrix * vec4(vCen + (rt * q.x + up * q.y + bk * z * rho) * vAux.w, 1.0);
      gl_FragDepth = (cl.z / cl.w) * 0.5 + 0.5;
      vec3 n = normalize((rt * q.x + up * q.y) / rho + bk * z);
      if (goo) { // lobes lit as one body about uMid, so they read as a single wrinkled mass
        vec3 w = vCen + (rt * q.x + up * q.y + bk * z * rho) * vAux.w;
        float r1 = vn(vec2(w.x - w.z, w.y) * 5.0 + uTime * 0.6), r2 = vn(vec2(w.x + w.z, w.y * 0.7) * 6.0 - uTime * 0.4);
        n = normalize(normalize(w - uMid) + 0.25 * n + rt * (r1 - 0.5) * 1.1 + up * (r2 - 0.5) * 1.1);
        c = slime(n, normalize(cameraPosition - w), mix(vCol.rgb, vec3(0.46, 0.08, 0.46), smoothstep(0.55, 0.75, r1)), vCol.a);
      } else if (fume) { // matte smoke; its colour streams through the whole cloud, not lobe by lobe
        vec3 w = vCen + (rt * q.x + up * q.y) * vAux.w;
        float m = vn(vec2(w.x * 0.8 - w.z * 0.5 + w.y * 0.9, w.y * 0.7 - w.x * 0.5 - w.z * 0.6) * 2.1 + fine * 0.9 + vec2(uTime * 0.35, -uTime * 0.5)), l = 0.7 * n.y + 0.3 * n.x + (fine - 0.5) * 1.3;
        vec3 tone = mix(vCol.rgb, vCol.a > 0.5 ? vec3(0.36, 0.48, 0.12) : vec3(0.44, 0.1, 0.4), smoothstep(0.42, 0.72, m));
        c = mix(mix(tone * 0.35, tone * 0.75, smoothstep(-0.4, 0.1, l)), tone * 1.15 + 0.04, smoothstep(0.35, 0.95, l));
      } else {
        c = slime(n, normalize(cameraPosition - vCen), vCol.rgb * (0.7 + 0.6 * fine), vCol.a);
        c = mix(c, LIME * 0.8, smoothstep(0.82, 1.0, lo / rho) * vCol.a * 0.6);
      }
    } else if (kd < 1.5) {
      float d = length(q), n = vn(q * 2.4 + vAux.x * 9.0 + vec2(uTime * 0.25, 0.0)) * 0.65 + vn(q * 6.0 - vAux.x * 5.0) * 0.35, edge = d + (n - 0.5) * 0.9 + vAux.z * 0.8;
      if (edge > 0.78) discard;
      c = mix(vCol.rgb * (0.3 + 0.9 * smoothstep(0.2, 0.8, n)), vec3(0.6, 1.0, 0.14), smoothstep(0.5, 0.76, edge) * (0.5 + 0.5 * vCol.a));
    } else if (kd < 2.5) {
      vec3 body = mix(vCol.rgb, vec3(0.3, 0.55, 0.1), vCol.a);
      if (vAux.x > 0.5) { if (abs(q.x) + abs(q.y) * 3.0 > 1.0) discard; c = mix(body * 0.6, vec3(0.62, 1.0, 0.14), smoothstep(-1.0, 0.8, q.x)); }
      else {
        float d = length(q); if (d > 1.0) discard;
        vec3 n = vec3(q, sqrt(1.0 - d * d));
        c = mix(body * 0.12, body, clamp(dot(n, normalize(vec3(-0.4, 0.6, 0.7))), 0.0, 1.0));
        c = mix(c, vec3(0.62, 1.0, 0.14), smoothstep(0.55, 1.0, d) * 0.85) + smoothstep(0.2, 0.13, length(q - vec2(-0.35, 0.38))) * 0.8;
      }
    } else if (kd < 3.5) {
      float d = sigD(q);
      if (d > 0.05) discard;
      float pulse = 0.85 + 0.15 * sin(uTime * 2.5);
      c = d < 0.0 ? mix(vec3(0.55, 1.0, 0.1), vec3(0.85, 1.0, 0.6), smoothstep(-0.05, -0.015, d)) * pulse : vec3(0.12, 0.02, 0.24);
    } else {
      float y = q.y, hw = y < -0.1 ? mix(0.16, 0.88, smoothstep(-1.0, -0.1, y)) : 0.88 * sqrt(max(0.0, 1.0 - pow((y + 0.1) / 0.75, 2.0)));
      float hood = (abs(q.x) < hw && y > -1.0) ? 1.0 : 0.0, hh = (y - 0.1) / 0.5, headw = mix(0.14, 0.38, smoothstep(0.0, 0.75, hh)) * sqrt(max(0.0, 1.0 - pow(max(0.0, hh - 0.6) / 0.42, 2.0)));
      float head = (hh > 0.0 && hh < 1.0 && abs(q.x) < headw) ? 1.0 : 0.0;
      float fang = (y > -0.05 && y < 0.14 && abs(abs(q.x) - 0.05) < 0.022 * (y + 0.05) / 0.19 + 0.003) ? 1.0 : 0.0;
      if (hood + head + fang < 0.5) discard;
      float u = abs(q.x) / max(hw, 0.01), shade = 0.4 + 0.6 * sqrt(max(0.0, 1.0 - u * u));
      c = vec3(0.3, 0.06, 0.5) * shade * (0.7 + 0.5 * vn(vec2(q.x * 9.0, y * 7.0)));
      float spec = smoothstep(0.04, 0.015, abs(length(vec2(abs(q.x) - 0.5, y - 0.0)) - 0.12));
      float belly = step(abs(q.x), 0.13 * (1.0 + 0.5 * (y + 1.0))) * step(y, 0.05);
      c = mix(c, vec3(0.62, 1.0, 0.14), max(spec, 0.8 * smoothstep(0.8, 0.95, u)));
      c = mix(c, mix(vec3(0.42, 0.34, 0.3), vec3(0.8, 0.74, 0.52), smoothstep(0.0, 0.35, fract(y * 8.0))), belly);
      if (head > 0.5) {
        c = vec3(0.4, 0.09, 0.6) * (0.55 + 0.45 * sqrt(max(0.0, 1.0 - q.x * q.x * 9.0))) + vec3(0.1, 0.18, 0.0) * hh;
        vec2 e = vec2(abs(q.x) - 0.19, y - 0.38);
        c = mix(c, vec3(0.7, 1.0, 0.2), smoothstep(1.0, 0.8, length(e / vec2(0.085, 0.055))));
        c = mix(c, vec3(0.02, 0.0, 0.05), step(abs(e.x), 0.016) * step(abs(e.y), 0.055) * step(length(e / vec2(0.085, 0.055)), 1.0));
        c = mix(c, vec3(0.1, 0.02, 0.2), smoothstep(headw - 0.025, headw, abs(q.x)));
      }
      if (fang > 0.5 && head < 0.5) c = vec3(0.95, 0.93, 0.8);
    }
    gl_FragColor = vec4(c, 1.0);
  }`
class Flat {
  constructor(kit, name, count) {
    const v = count * 4, index = []
    this.count = count; this.n = 0
    this.P = new Float32Array(v * 3); this.X = new Float32Array(v * 4); this.C = new Float32Array(v * 3); this.K = new Float32Array(v * 4)
    this.g = new THREE.BufferGeometry()
    this.at = [['position', this.P, 3], ['aux', this.X, 4], ['cor', this.C, 3], ['col', this.K, 4]].map(([k, a, s]) => { const b = new THREE.BufferAttribute(a, s).setUsage(THREE.DynamicDrawUsage); this.g.setAttribute(k, b); return b })
    for (let q = 0; q < count; q++) index.push(q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 1, q * 4 + 3, q * 4 + 2)
    this.g.setIndex(index); this.g.setDrawRange(0, 0)
    this.mesh = fxMesh(kit, name, this.g, { uniforms: { uMid: { value: new THREE.Vector3() } }, vertexShader: FLAT_VERT, fragmentShader: FLAT_FRAG })
    this.mid = this.mesh.material.uniforms.uMid.value
    this.o = { x: 0, y: 0, z: 0, r: 0, m: 0 }
    this.pt = new Float32Array(65 * 5)
  }
  begin() { this.n = 0 }
  end() { for (const a of this.at) a.needsUpdate = true; this.g.setDrawRange(0, this.n * 6) }
  vert(i, x, y, z, a, b, c, d, cx, cy, kind, col, m) {
    const q = this.n * 4 + i
    this.P[q * 3] = x; this.P[q * 3 + 1] = y; this.P[q * 3 + 2] = z
    this.X[q * 4] = a; this.X[q * 4 + 1] = b; this.X[q * 4 + 2] = c; this.X[q * 4 + 3] = d
    this.C[q * 3] = cx; this.C[q * 3 + 1] = cy; this.C[q * 3 + 2] = kind
    this.K[q * 4] = col[0]; this.K[q * 4 + 1] = col[1]; this.K[q * 4 + 2] = col[2]; this.K[q * 4 + 3] = m
  }
  /** A camera-facing square of half size `size`; `fade` and `seed` feed the kind's shader. */
  sprite(kind, x, y, z, size, seed, ang, fade, col, m) {
    if (this.n >= this.count) throw new Error('venom: more flat quads than the mesh holds')
    for (let i = 0; i < 4; i++) this.vert(i, x, y, z, seed, ang, fade, size, i & 1 ? 1 : -1, i & 2 ? 1 : -1, kind, col, m)
    this.n++
  }
  /** A ribbon of `n` quads along f(k, o, d) (o.r the half width, o.m the lime share); flat lies it on the ground, else it faces the camera. */
  strand(col, n, f, d, flat = false) {
    const { pt, o } = this
    for (let i = 0; i <= n; i++) { o.m = 0; f(i / n, o, d); pt[i * 5] = o.x; pt[i * 5 + 1] = o.y; pt[i * 5 + 2] = o.z; pt[i * 5 + 3] = o.r; pt[i * 5 + 4] = o.m }
    if (this.n + n > this.count) throw new Error('venom: more flat quads than the mesh holds')
    const kind = flat ? KIND.flat : KIND.ribbon
    for (let s = 0; s < n; s++) {
      for (let e = 0; e < 2; e++) {
        const i = s + e, a = Math.max(i - 1, 0) * 5, b = Math.min(i + 1, n) * 5
        let tx = pt[b] - pt[a], ty = pt[b + 1] - pt[a + 1], tz = pt[b + 2] - pt[a + 2]
        const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l
        for (let sd = 0; sd < 2; sd++) this.vert(e * 2 + sd, pt[i * 5], pt[i * 5 + 1], pt[i * 5 + 2], tx, ty, tz, pt[i * 5 + 3], sd ? 1 : -1, i / n, kind, col, pt[i * 5 + 4])
      }
      this.n++
    }
  }
}

// A drip: a gob hangs from an anchor on a stretching neck, falls, and the neck snaps. Written each frame by dropStep.
function mkDrop(ax, ay, az, t0, gy, R, green) {
  const hang = 3.2 * R, tf = t0 + 0.4 + Math.random() * 0.2
  return { ax, ay, az, t0, gy, R, green, tf, tl: tf + Math.sqrt((2 * Math.max(0.05, ay - hang - gy)) / 9.8), px: 0, py: 0, pz: 0, hx: ax, hy: ay, hz: az, r: 0, neck: 0 }
}
function dropStep(d, t, fade = 1) {
  const gr = smooth(0, 0.3, t - d.t0), sn = smooth(d.tf, d.tf + 0.12, t), hang = 3.2 * d.R * gr
  d.hy = d.ay - hang - (t > d.tf ? 4.9 * (t - d.tf) ** 2 : 0)
  if (t >= d.tl) d.hy = d.gy + d.R * 0.3
  d.hx = d.ax; d.hz = d.az
  d.r = d.R * gr * (1 - smooth(d.tl, d.tl + 0.12, t)) * fade
  d.neck = d.R * 0.3 * (1 - sn) * gr * fade
  d.px = d.ax; d.py = lerp(d.ay, d.hy + 4.5 * d.R, sn); d.pz = d.az
}
function dropAt(k, o, d) {
  o.x = lerp(d.px, d.hx, k); o.y = lerp(d.py, d.hy, k); o.z = lerp(d.pz, d.hz, k)
  o.r = d.neck * (1 - k) ** 0.6 + d.r * (k > 0.56 ? Math.sqrt(Math.max(0, 1 - ((k - 0.78) / 0.22) ** 2)) : 0)
  o.m = d.green
}
function dripBurst(kit, d) {
  const p = new THREE.Vector3(d.hx, d.gy + 0.05, d.hz)
  kit.at(d.tl, () => kit.burst(p, COLORS[Math.random() < 0.6 ? 1 : 0], 5, { speed: 1.2, size: 0.01 + d.R * 0.14, life: 0.3, g: 7 }))
}
function bubbleAt(k, o, d) { o.x = d.x; o.y = d.y + d.r * (1 - 2 * k); o.z = d.z; o.r = d.r * 2 * Math.sqrt(k * (1 - k)); o.m = d.m }

// --- strike: a scorpion tail arches up behind the attacker and jabs a bone-pale needle into the heart, a bead of venom at its tip ---
// The tail is one cubic Bezier: the tail to t 0.54, the swollen venom bulb to 0.66, the curved barb from 0.64 to 1.
const T_BULB = 0.54, T_BULB_END = 0.66, T_NEEDLE = 0.64
function bez(tt, o, s) {
  const u = 1 - tt, b0 = u * u * u, b1 = 3 * u * u * tt, b2 = 3 * u * tt * tt, b3 = tt * tt * tt
  o.x = b0 * s.x0 + b1 * s.x1 + b2 * s.x2 + b3 * s.x3
  o.y = b0 * s.y0 + b1 * s.y1 + b2 * s.y2 + b3 * s.y3
  o.z = b0 * s.z0 + b1 * s.z1 + b2 * s.z2 + b3 * s.z3
}
function tailAt(k, o, s) {
  const tt = k * T_BULB_END
  bez(tt, o, s)
  const notch = 0.5 - 0.5 * Math.cos(tt * TAU * 6)
  let r
  if (tt < T_BULB) r = s.rb * (1 - 0.58 * (tt / T_BULB)) * (1 - 0.1 * notch)
  else { const m = (tt - T_BULB) / (T_BULB_END - T_BULB); r = s.rb * 0.42 * (1 + 2.4 * Math.sin(Math.PI * m) ** 0.7) * (1 - 0.5 * smooth(0.7, 1, m)) }
  o.r = r * s.vis * Math.min(1, 0.4 + 12 * k)
  o.m = tt > T_BULB ? 0.5 * smooth(T_BULB, T_BULB + 0.05, tt) : 0.3 * notch ** 3
}
function needleAt(k, o, s) {
  bez(lerp(T_NEEDLE, 1, k), o, s)
  o.r = (s.rb * 0.22 * (1 - k) + 0.004) * s.vis
  o.m = smooth(0.2, 0.9, k)
}
function veinAt(k, o, d) {
  const w = Math.sin(k * 9 + d.ph) * 0.12 * d.len * k
  o.x = d.x + d.dx * k * d.len + d.wx * w; o.y = d.y + d.dy * k * d.len + d.wy * w; o.z = d.z + d.dz * k * d.len + d.wz * w
  o.r = d.r * (1 - k) ** 0.7; o.m = 1
}
function sting(kit) {
  const tail = new Ropes(kit, 'venom-tail', 1, 44, 8), fine = new Ropes(kit, 'venom-sting', 10, 12, 6)
  const s = { x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, x2: 0, y2: 0, z2: 0, x3: 0, y3: 0, z3: 0, rb: 0.15, vis: 0 }
  const root = new THREE.Vector3(), win = new THREE.Vector3(), tgt = new THREE.Vector3(), p = new THREE.Vector3(), v = new THREE.Vector3(), tip = { x: 0, y: 0, z: 0 }
  const bead = { x: 0, y: 0, z: 0, r: 0, m: 1 }, flash = { x: 0, y: 0, z: 0, r: 0, m: 1 }, veins = [0, 1, 2].map(() => ({ x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, wx: 0, wy: 0, wz: 0, ph: 0, len: 0, r: 0.012 }))
  const WIND = 0.5; let hit = 0.64, H = 2, fx = 1, fz = 0, drops = [], sc = 1, spin = 0
  return {
    meshes: [tail.mesh, fine.mesh],
    sounds: ['venomsting', 'venomstab'],
    play({ move, from, to, miss }) {
      sc = clamp(0.6 + 0.3 * Math.max(from.tall, to.tall) + 0.004 * move.power, 0.7, 1.5)
      const dx = to.x - from.x, dz = to.z - from.z, dist = Math.hypot(dx, dz)
      fx = dx / dist; fz = dz / dist
      s.rb = 0.13 * sc
      H = Math.max(1.2, 0.3 * dist + 0.5 * sc + 0.8 * from.tall)
      root.set(from.x - fx * from.long * 0.2, from.y + 0.25, from.z - fz * from.long * 0.2)
      win.set(from.x - fx * 0.3, from.y + H * 0.65, from.z - fz * 0.3)
      if (miss) { const sx = to.x - fz * (to.size * 0.9 + 0.8), sz = to.z + fx * (to.size * 0.9 + 0.8); tgt.set(sx, kit.ground.heightAt(sx, sz) + 0.08, sz) } else tgt.copy(to.heart)
      hit = WIND + 0.14
      spin = Math.random() * TAU
      drops = []
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * TAU, d = mkDrop(tgt.x + Math.cos(a) * 0.1 * sc, tgt.y + 0.05 * sc, tgt.z + Math.sin(a) * 0.1 * sc, hit + 0.1 + i * 0.12, kit.ground.heightAt(tgt.x, tgt.z), sc * rnd(0.05, 0.08), Math.random() < 0.4 ? 1 : 0)
        drops.push(d); dripBurst(kit, d)
      }
      kit.at(hit, () => { p.copy(tgt); for (let i = 0; i < 30; i++) { const a = Math.random() * TAU, o = rnd(0.8, 3), c = COLORS[(Math.random() * 4) | 0]; kit.shard(p, v.set(Math.cos(a) * o, rnd(0.5, 3.5), Math.sin(a) * o), { g: 9.8, life: rnd(0.4, 0.8), size: sc * rnd(0.03, 0.08), color: c }) } })
      return { hit, done: hit + 0.9 }
    },
    update(t) {
      const wind = easeOut(t / WIND), pl = clamp((t - WIND) / (hit - WIND), 0, 1), rt = smooth(hit + 0.4, hit + 0.8, t), sh = t > hit ? 0.03 * Math.sin(t * 70) * (1 - smooth(hit, hit + 0.4, t)) : 0
      const tx = lerp(lerp(root.x, win.x, wind), tgt.x, pl * pl), ty = lerp(lerp(root.y + 0.3, win.y, wind), tgt.y, pl * pl), tz = lerp(lerp(root.z, win.z, wind), tgt.z, pl * pl)
      const ox = lerp(-fx * 0.3 * H, 0, pl), oy = lerp(0.4 * H, 0.8 * H, pl), oz = lerp(-fz * 0.3 * H, 0, pl)
      s.x0 = root.x; s.y0 = root.y; s.z0 = root.z
      s.x1 = root.x - fx * 0.15 * H; s.y1 = root.y + 0.9 * H; s.z1 = root.z - fz * 0.15 * H
      s.x3 = lerp(tx, root.x, rt) + sh; s.y3 = lerp(ty, root.y + 0.4, rt); s.z3 = lerp(tz, root.z, rt) + sh
      s.x2 = s.x3 + ox * (1 - rt); s.y2 = s.y3 + oy * (1 - rt * 0.5); s.z2 = s.z3 + oz * (1 - rt)
      s.vis = smooth(0, 0.15, t) * (1 - rt) ** 0.5
      tail.begin(); tail.tube(TAIL, tailAt, s); tail.end()
      fine.begin()
      fine.tube(BONE, needleAt, s)
      // the bead of venom at the needle tip swells as the needle goes in, then the lime flash and three veins from the puncture
      bez(1, tip, s)
      bead.x = tip.x; bead.y = tip.y; bead.z = tip.z
      bead.r = s.rb * 0.17 * smooth(WIND, hit, t) * s.vis * (1 + 0.3 * smooth(hit - 0.05, hit + 0.05, t))
      bead.y -= bead.r * 0.8
      if (bead.r > 0.002) fine.tube(GREEN, bubbleAt, bead)
      const ft = t - hit
      if (ft > 0 && ft < 0.35) {
        flash.x = tgt.x; flash.y = tgt.y; flash.z = tgt.z; flash.r = 0.2 * sc * Math.sin(Math.PI * clamp(ft / 0.2, 0, 1)) ** 0.7 * (ft < 0.2 ? 1 : 0)
        if (flash.r > 0.003) fine.tube(GREEN, bubbleAt, flash)
      }
      if (ft > 0) {
        let nx = s.x3 - s.x2, ny = s.y3 - s.y2, nz = s.z3 - s.z2
        const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl
        let ex = ny * 1 - nz * 0, ey = nz * 0 - nx * 1, ez = 0
        const el = Math.hypot(ex, ey, ez) || 1; ex /= el; ey /= el; ez /= el
        const e2x = ny * ez - nz * ey, e2y = nz * ex - nx * ez, e2z = nx * ey - ny * ex
        for (let i = 0; i < 3; i++) {
          const d = veins[i], a = spin + (i / 3) * TAU, ca = Math.cos(a), sa = Math.sin(a)
          d.x = tgt.x; d.y = tgt.y; d.z = tgt.z
          d.dx = ex * ca + e2x * sa; d.dy = ey * ca + e2y * sa; d.dz = ez * ca + e2z * sa
          d.wx = -ex * sa + e2x * ca; d.wy = -ey * sa + e2y * ca; d.wz = -ez * sa + e2z * ca
          d.ph = i * 2; d.len = 0.4 * sc * easeOut(ft / 0.3); d.r = 0.014 * sc * (1 - smooth(0.3, 0.7, ft))
          if (d.r > 0.001) fine.tube(PALE, veinAt, d)
        }
      }
      for (const d of drops) if (t > d.t0 && t < d.tl + 0.15) { dropStep(d, t); fine.tube(d.green ? GREEN : MAGENTA, dropAt, d) }
      fine.end()
      return t < hit + 0.9
    },
  }
}

// --- hinder: root is a web flung over the target that pegs down and draws tight; blind a ragged swarm round the head; mark a stinger brand on the creature; fear a rearing cobra ---
const SPOKES = 12, TURNS = 5, CHORDS = SPOKES * TURNS - 1
const webQ = (m) => 0.12 + (0.88 * (m + 1)) / (SPOKES * TURNS)
const BEADS = Array.from({ length: 14 }, (_, j) => 2 + 4 * j)
function chordAt(k, o, d) { o.x = lerp(d.ax, d.bx, k); o.y = lerp(d.ay, d.by, k) - d.sag * 4 * k * (1 - k); o.z = lerp(d.az, d.bz, k); o.r = d.hw; o.m = d.m }
function moteAt(k, o, d) { o.x = d.x + d.dx * (k - 0.4) * d.len; o.y = d.y + d.dy * (k - 0.4) * d.len; o.z = d.z + d.dz * (k - 0.4) * d.len; o.r = d.hw * (1 - Math.abs(2 * k - 1)); o.m = 0.3 + 0.7 * k }
function neckAt(k, o, d) {
  const bend = Math.sin(Math.PI * k) * d.bend
  o.x = lerp(d.x0, d.x1, k) + d.px * bend; o.y = lerp(d.y0, d.y1, k); o.z = lerp(d.z0, d.z1, k) + d.pz * bend
  o.r = d.r * (1 - 0.3 * k) * (1 + 0.12 * Math.sin(k * 14)) * Math.min(1, 0.2 + 8 * k) * d.vis
  o.m = 0.25 * Math.max(0, Math.sin(k * 18)) ** 4
}
function rattleAt(k, o, d) {
  const sway = Math.sin(k * 5 - d.t * 6) * 0.1 * k * d.H + Math.sin(d.t * 55 + d.ph) * d.shake * k * k * k
  o.x = d.x + d.lx * k * k * d.H + d.px * sway; o.z = d.z + d.lz * k * k * d.H + d.pz * sway; o.y = d.y + d.H * k
  const bead = k > 0.66 ? 0.9 + 1.2 * Math.abs(Math.sin((k - 0.66) * 30)) : 1
  o.r = d.r * (1 - 0.5 * k) * bead * d.vis * Math.min(1, 0.3 + 10 * k) * (k > 0.97 ? (1 - k) * 30 : 1)
  o.m = k > 0.66 ? 0.5 * Math.abs(Math.cos((k - 0.66) * 30)) ** 3 : 0
}
function hinder(kit) {
  const flat = new Flat(kit, 'venom-flat', 200), rope = new Ropes(kit, 'venom-hinder', 4, 18, 8)
  const mouth = new THREE.Vector3(), heart = new THREE.Vector3(), p = new THREE.Vector3(), v = new THREE.Vector3(), brand = new THREE.Vector3()
  const web = { cx: 0, cz: 0, R: 1, hh: 0.8, fx: 1, fz: 0, fy: 0, e1x: 0, e1y: 0, e1z: 0, e2x: 0, e2y: 1, e2z: 0, hw: 0.012, lag: [] }
  const spoke = { ang: 0, i: 0, t: 0, hw: 0.01 }, chord = { ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, sag: 0, hw: 0.01, m: 0 }, mote = { x: 0, y: 0, z: 0, dx: 1, dy: 0, dz: 0, len: 0.1, hw: 0.02 }
  const ringD = { x: 0, z: 0, R: 1, hw: 0.025 }, neck = { x0: 0, y0: 0, z0: 0, x1: 0, y1: 0, z1: 0, px: 0, pz: 0, bend: 0, r: 0.1, vis: 1 }
  const puffs = [], motes = [], drops = [], rat = { x: 0, z: 0, y: 0, H: 1, lx: 0, lz: 0, px: 0, pz: 0, r: 0.05, t: 0, shake: 0, ph: 0, vis: 0 }
  let mode = 'root', hit = 0.5, doneAt = 1.9, wide = 0.5, tall = 0.5, headY = 0, toX = 0, toZ = 0, fwx = 1, fwz = 0, S = 1, bx = 0, bz = 0, bsz = 0.4, brandAng = 0
  const gy = (x, z) => kit.ground.heightAt(x, z)
  const ringAt = (k, o, d) => { const a = k * TAU; o.x = d.x + Math.cos(a) * d.R; o.z = d.z + Math.sin(a) * d.R; o.y = gy(o.x, o.z) + 0.06; o.r = d.hw; o.m = 0.9 }
  // a point of the web: angle, share of the radius q, written into p
  function webPoint(ang, q, spokeI, t) {
    const u = clamp(t / hit, 0, 1), eu = easeOut(u), w = smooth(0, 0.22, t - hit), tt = smooth(hit + 0.3, hit + 0.65, t)
    const cs = Math.cos(ang), sn = Math.sin(ang), rf = web.R * (0.25 + 0.75 * eu) * q
    const cxf = lerp(mouth.x, heart.x, eu), cyf = lerp(mouth.y, heart.y, eu) + Math.sin(Math.PI * u) * 0.4, czf = lerp(mouth.z, heart.z, eu), lag = web.lag[spokeI] * q * (1 - u * 0.6) * web.R
    const fxp = cxf + (web.e1x * cs + web.e2x * sn) * rf - web.fx * lag, fyp = cyf + (web.e1y * cs + web.e2y * sn) * rf - web.fy * lag, fzp = czf + (web.e1z * cs + web.e2z * sn) * rf - web.fz * lag
    const r2 = q * web.R * (1 - 0.4 * tt * (1 - q)), x = web.cx + cs * r2, z = web.cz + sn * r2, y = gy(x, z) + 0.05 + web.hh * (1 - q * q) * (1 - 0.35 * tt)
    p.set(lerp(fxp, x, w), lerp(fyp, y, w), lerp(fzp, z, w))
  }
  const spokeAt = (k, o, d) => { webPoint(d.ang, lerp(0.08, 1, k), d.i, d.t); o.x = p.x; o.y = p.y; o.z = p.z; o.r = d.hw; o.m = 0.5 * Math.max(0, Math.sin(k * 9 + d.i)) ** 3 }
  const shrinkOf = (t) => 1 - smooth(hit + 1.0, hit + 1.35, t)
  // an orbiting position for a swarm member
  const orbit = (q, t, out) => {
    const gr = smooth(hit - 0.1, hit + 0.35, t), tt = Math.max(0, t - q.delay), u = clamp(tt / hit, 0, 1), eu = easeOut(u)
    const ang = q.a + 1.6 * q.s * Math.max(0, t - hit), ro = q.ro * (0.3 + 0.7 * gr)
    out.x = lerp(lerp(mouth.x, toX, eu), toX + Math.cos(ang) * ro, gr); out.z = lerp(lerp(mouth.z, toZ, eu), toZ + Math.sin(ang) * ro, gr)
    out.y = lerp(lerp(mouth.y, headY, eu), headY + q.h + 0.12 * Math.sin(t * 2 + q.w), gr)
    return gr
  }
  const pa = { x: 0, y: 0, z: 0 }, pb = { x: 0, y: 0, z: 0 }
  return {
    meshes: [flat.mesh, rope.mesh],
    sounds: ['venomweb', null],
    play({ move, from, to: tgt, miss }) {
      mode = move.effect
      mouth.copy(from.mouth); heart.copy(tgt.heart)
      const side = miss ? tgt.size * 0.9 + 0.9 : 0, dx = tgt.x - from.x, dz = tgt.z - from.z, dist = Math.hypot(dx, dz), fx = dx / dist, fz = dz / dist
      fwx = fx; fwz = fz
      toX = tgt.x - fz * side; toZ = tgt.z + fx * side
      wide = 0.45 + tgt.size * 0.62; tall = Math.max(0.45, tgt.tall) + tgt.aloft; headY = tgt.y + tgt.aloft + tgt.tall * 0.9
      flat.g.setDrawRange(0, 0); flat.n = 0; rope.g.setDrawRange(0, 0); rope.n = 0
      puffs.length = motes.length = drops.length = 0
      hit = mode === 'root' ? 0.5 : 0.55
      const fl = Math.hypot(heart.x - mouth.x, heart.y - mouth.y, heart.z - mouth.z) || 1
      web.fx = (heart.x - mouth.x) / fl; web.fy = (heart.y - mouth.y) / fl; web.fz = (heart.z - mouth.z) / fl
      if (mode === 'root') {
        web.cx = toX; web.cz = toZ; web.R = 0.8 + tgt.size * 0.95; web.hh = miss ? 0.15 : Math.max(0.35, tgt.tall * 0.85)
        let ex = -web.fz, ey = 0, ez = web.fx // forward x up
        const el = Math.hypot(ex, ey, ez) || 1; ex /= el; ey /= el; ez /= el
        web.e1x = ex; web.e1y = ey; web.e1z = ez
        web.e2x = web.fy * ez - web.fz * ey; web.e2y = web.fz * ex - web.fx * ez; web.e2z = web.fx * ey - web.fy * ex
        web.hw = 0.022 + 0.012 * web.R
        for (let i = 0; i < SPOKES; i++) web.lag[i] = 0.5 + 0.9 * Math.random()
        kit.at(hit, () => { p.set(toX, gy(toX, toZ) + 0.2, toZ); for (let i = 0; i < 22; i++) { const a = Math.random() * TAU, o = rnd(0.8, 2.6); kit.shard(p, v.set(Math.cos(a) * o, rnd(0.5, 2.6), Math.sin(a) * o), { g: 9.8, life: rnd(0.3, 0.7), size: rnd(0.025, 0.06), color: COLORS[(Math.random() * 4) | 0] }) } })
        doneAt = hit + 1.4
      } else if (mode === 'blind') {
        const Rc = clamp(0.8 * Math.max(tgt.size, 0.5 * tgt.tall), 0.75, 2)
        for (let i = 0; i < 34; i++) puffs.push({ x: 0, y: 0, z: 0, w: Math.random() * 6, seed: Math.random() * 40 + 1, a: Math.random() * TAU, ro: Rc * Math.sqrt(rnd(0.02, 0.8)), h: rnd(-0.5, 0.5) * Rc * 0.7, R: Rc * rnd(0.3, 0.45), s: rnd(0.6, 1.4), delay: rnd(0, 0.15) })
        for (let i = 0; i < 14; i++) motes.push({ x: 0, y: 0, z: 0, w: Math.random() * 6, a: Math.random() * TAU, ro: Rc * rnd(1.35, 1.75), h: rnd(-0.4, 0.9) * Rc * 0.8, s: rnd(2, 3.4), delay: rnd(0, 0.2), f: rnd(3, 6) })
        doneAt = hit + 1.5
      } else if (mode === 'mark') {
        bsz = clamp(0.5 * tgt.tall + 0.35, 0.45, 1.1)
        brand.set(toX, tgt.y + tgt.aloft + tgt.tall + bsz * 0.95, toZ)
        brandAng = (Math.random() - 0.5) * 0.3
        for (let i = 0; i < 3; i++) { const d = mkDrop(brand.x + (i - 1) * bsz * 0.5, brand.y - bsz * (i === 1 ? 0.8 : 0.6), brand.z, hit + 0.2 + i * 0.25, gy(brand.x, brand.z), bsz * rnd(0.07, 0.1), 1); drops.push(d); dripBurst(kit, d) }
        doneAt = hit + 1.5
      } else {
        S = clamp(0.5 * tall + 0.4, 0.5, 1.6)
        bx = toX + fx * wide * 0.9; bz = toZ + fz * wide * 0.9
        const gx = bx - fz * S * 1.5, gz = bz + fx * S * 1.5
        Object.assign(rat, { x: gx, z: gz, y: gy(gx, gz), H: S * 1.1, lx: -fx * 0.5, lz: -fz * 0.5, px: -fz, pz: fx, r: 0.04 + 0.025 * S, ph: 1 })
        for (let i = 0; i < 16; i++) kit.shard(p.set(toX, headY, toZ), v.set(0, 0.2, 0), { life: 1.0, size: 0.03, r: wide * rnd(0.6, 1.3), spin: rnd(5, 9), color: COLORS[Math.random() < 0.5 ? 0 : 4], delay: hit + rnd(0, 0.5) })
        doneAt = hit + 1.5
      }
      return { hit, done: doneAt }
    },
    update(t) {
      flat.begin(); rope.begin()
      const shr = shrinkOf(t)
      if (mode === 'root') {
        const hw = web.hw * shr, twist = 0.4 * (1 - smooth(0, hit, t)), sag = 0.03 * web.R * (1 - 0.6 * smooth(hit, hit + 0.4, t))
        spoke.hw = hw; spoke.t = t
        for (let i = 0; i < SPOKES; i++) { spoke.ang = (i / SPOKES) * TAU + twist; spoke.i = i; flat.strand(SILK, 4, spokeAt, spoke) }
        chord.hw = hw * 0.75; chord.sag = sag
        for (let m = 0; m < CHORDS; m++) {
          webPoint(((m % SPOKES) / SPOKES) * TAU + twist, webQ(m), m % SPOKES, t); chord.ax = p.x; chord.ay = p.y; chord.az = p.z
          webPoint((((m + 1) % SPOKES) / SPOKES) * TAU + twist, webQ(m + 1), (m + 1) % SPOKES, t); chord.bx = p.x; chord.by = p.y; chord.bz = p.z
          chord.m = m % 7 === 0 ? 0.55 : 0
          flat.strand(SILK, 2, chordAt, chord)
        }
        for (const m of BEADS) {
          webPoint(((m % SPOKES) / SPOKES) * TAU + twist, webQ(m), m % SPOKES, t)
          flat.sprite(KIND.bead, p.x, p.y - 0.012, p.z, (0.04 + 0.02 * web.R) * shr * (1 + 0.15 * Math.sin(t * 4 + m)), 0, 0, 0, VIOLET, 0.6)
        }
      } else if (mode === 'blind') {
        const thin = 0.08 + 0.4 * smooth(hit + 0.2, hit + 1.2, t) + 0.5 * smooth(hit + 0.95, hit + 1.4, t)
        for (const q of puffs) {
          const gr = orbit(q, t, q), tt = Math.max(0, t - q.delay)
          flat.sprite(KIND.fume, q.x, q.y, q.z, (q.R * (0.5 + 0.5 * gr) * smooth(0, 0.12, tt)) / 0.62, q.seed, 0, 0.12 + thin * 0.85, VIOLET, 0)
        }
        for (const q of motes) {
          orbit(q, t, pb); const ph = q.w + t * q.f
          const r = 0.4 + 0.6 * Math.abs(Math.sin(ph)); pb.x = toX + (pb.x - toX) * r; pb.z = toZ + (pb.z - toZ) * r
          orbit(q, t - 0.03, pa); pa.x = toX + (pa.x - toX) * (0.4 + 0.6 * Math.abs(Math.sin(ph - 0.03 * q.f))); pa.z = toZ + (pa.z - toZ) * (0.4 + 0.6 * Math.abs(Math.sin(ph - 0.03 * q.f)))
          const dx = pb.x - pa.x, dy = pb.y - pa.y, dz = pb.z - pa.z, dl = Math.hypot(dx, dy, dz) || 1
          mote.x = pb.x; mote.y = pb.y; mote.z = pb.z; mote.dx = dx / dl; mote.dy = dy / dl; mote.dz = dz / dl; mote.len = 0.26 + 0.06 * wide; mote.hw = 0.035 * shr * smooth(0, 0.15, t - q.delay)
          flat.strand(GREEN, 2, moteAt, mote)
        }
      } else if (mode === 'mark') {
        const u = clamp(t / hit, 0, 1), eu = easeOut(u)
        if (t < hit) {
          const dl = Math.hypot(heart.x - mouth.x, heart.y - mouth.y, heart.z - mouth.z) || 1
          mote.x = lerp(mouth.x, brand.x, eu); mote.y = lerp(mouth.y, brand.y, eu); mote.z = lerp(mouth.z, brand.z, eu)
          mote.dx = (heart.x - mouth.x) / dl; mote.dy = (heart.y - mouth.y) / dl; mote.dz = (heart.z - mouth.z) / dl; mote.len = 0.6; mote.hw = 0.02
          flat.strand(BONE, 2, moteAt, mote)
        } else {
          const st = easeOut((t - hit) / 0.18), pulse = 1 + 0.04 * Math.sin(t * 5)
          flat.sprite(KIND.sigil, brand.x, brand.y, brand.z, bsz * (1 + 0.6 * (1 - st)) * pulse * shr, 0, brandAng, 0, GREEN, 1)
          ringD.x = toX; ringD.z = toZ; ringD.R = wide * 0.8 * (1 + 0.6 * (1 - st) ** 2) * pulse; ringD.hw = 0.06 * shr
          flat.strand(GREEN, 40, ringAt, ringD, true)
          for (const d of drops) if (t > d.t0 && t < d.tl + 0.15) { dropStep(d, t, shr); rope.tube(GREEN, dropAt, d) }
        }
      } else {
        const rise = easeOut(t / hit), lunge = smooth(hit + 0.2, hit + 0.5, t) * (1 - smooth(hit + 0.85, hit + 1.15, t)), vis = rise * shr
        const sway = Math.sin(t * 2.4) * 0.22 * S * (1 - lunge), gx = gy(bx, bz), size = S * vis * (1 + 0.25 * lunge)
        const hx = bx - fwx * wide * 0.9 * lunge * 0.8 - fwz * sway, hz = bz - fwz * wide * 0.9 * lunge * 0.8 + fwx * sway
        const hy = gx + S * 1.7 + tall * 0.3 - 0.3 * S * lunge
        neck.x0 = bx; neck.y0 = gx; neck.z0 = bz; neck.x1 = hx; neck.y1 = hy - size * 0.85; neck.z1 = hz; neck.px = -fwz; neck.pz = fwx; neck.bend = 0.25 * S * (1 - lunge); neck.r = 0.22 * S; neck.vis = vis
        rope.tube(VIOLET, neckAt, neck)
        flat.sprite(KIND.hood, hx, hy, hz, size, 0, 0.12 * Math.sin(t * 2.4) * (1 - lunge), 0, VIOLET, 0)
        rat.t = t; rat.vis = rise * shr; rat.shake = 0.12 * smooth(hit * 0.6, hit, t)
        rope.tube(VIOLET, rattleAt, rat)
      }
      flat.end(); rope.end()
      return t < doneAt
    },
  }
}

// --- ward: overlapping slimy scales slide shut over a dome round the caster, dripping (shield); a thin helix of antivenin and lime motes rises (heal) ---
const PHMAX = 1.4
const HTURNS = 2.2
const DOME_VERT = /* glsl */ `
  uniform vec3 uC; uniform float uR, uH, uProg; varying vec3 vN, vP, vT; varying vec2 vUV;
  void main() {
    float a = position.x, k = position.y, ph = k * ${PHMAX.toFixed(3)}, ca = cos(a), sa = sin(a), grow = 0.9 + 0.1 * (1.0 - pow(1.0 - clamp(uProg, 0.0, 1.0), 3.0));
    float c = pow(cos(ph), 0.55); vec3 d = vec3(c * ca * uR, sin(ph) * uH, c * sa * uR) * grow;
    vP = uC + d + vec3(0.0, 0.02, 0.0);
    vN = normalize(vec3(uH * cos(ph) * ca, 0.55 * uR * sin(ph) * pow(cos(ph), -0.45), uH * cos(ph) * sa));
    vT = vec3(-sa, 0.0, ca); vUV = vec2(a, k);
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }`
const DOME_FRAG = /* glsl */ `
  uniform float uProg, uGone, uSeed; varying vec3 vN, vP, vT; varying vec2 vUV;
  ${SLIME}
  float hsh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  const float ROWS = 5.0, COLS = 10.0;
  // One rounded scale of a row, two rows long, hanging over the row below. True where it covers this point; l is the height above its lower edge.
  bool scale(float row, float y, out float h, out float x, out float l) {
    float g = vUV.x / 6.28318 * COLS + 0.5 * mod(row, 2.0);
    h = hsh(vec2(mod(floor(g), COLS), row) + uSeed); x = fract(g) * 2.0 - 1.0;
    float s = clamp((uProg - 0.3 * h - 0.09 * row) * 4.0, 0.0, 1.0);
    l = y - (row + 1.0 - 2.0 * s * (1.0 - abs(x * x * x)));
    return l > 0.0 && s > 0.0 && row < ROWS && h > max(0.1 + 0.12 * max(0.0, row - 2.0), uGone * 1.05);
  }
  void main() {
    float y = vUV.y * ROWS, row = floor(y), h, x, l, h2, x2, l2, under = 0.0;
    if (!scale(row + 1.0, y, h, x, l)) {
      if (!scale(row, y, h2, x2, l2)) discard;
      under = smoothstep(-0.3, 0.0, l) * step(row + 1.0, ROWS - 0.5); h = h2; x = x2; l = l2;
    }
    float pick = fract(h * 17.3);
    vec3 v = normalize(cameraPosition - vP), up = normalize(cross(vT, vN)), n = normalize(vN + vT * x * 0.8 + up * (0.55 - 0.5 * l));
    vec3 base = pick < 0.14 ? vec3(0.2, 0.34, 0.08) : pick > 0.82 ? vec3(0.5, 0.08, 0.5) : vec3(0.3, 0.06, 0.5);
    vec3 c = slime(n, v, base, step(pick, 0.14)) * (1.0 - 0.55 * under) * (0.85 + 0.15 * smoothstep(0.02, 0.05, abs(x)));
    gl_FragColor = vec4(mix(c, vec3(0.62, 1.0, 0.14), 0.8 * smoothstep(0.13, 0.05, l)), 1.0);
  }`
function helixAt(k, o, d) {
  const kk = lerp(d.k0, d.k1, k), ang = d.ph + TAU * HTURNS * kk + d.t * 2.6
  o.x = d.x + Math.cos(ang) * d.R * (1 - 0.3 * kk); o.z = d.z + Math.sin(ang) * d.R * (1 - 0.3 * kk); o.y = d.y + d.H * kk
  o.r = d.r * (1.6 * (1 - kk) + 0.15) * Math.sin(Math.PI * Math.min(1, k * 1.1)) ** 0.5 * d.vis; o.m = 0.35 + 0.35 * Math.sin(kk * 25)
}
function veil(kit) {
  const g = new THREE.BufferGeometry(), A = 40, K = 10, pos = [], index = []
  for (let i = 0; i <= K; i++) for (let j = 0; j <= A; j++) pos.push((j / A) * TAU, i / K, 0)
  for (let i = 0; i < K; i++) for (let j = 0; j < A; j++) { const a = i * (A + 1) + j, b = a + A + 1; index.push(a, b, a + 1, a + 1, b, b + 1) }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(index)
  const dome = fxMesh(kit, 'venom-dome', g, { uniforms: { uC: { value: new THREE.Vector3() }, uR: { value: 1 }, uH: { value: 1 }, uProg: { value: 0 }, uGone: { value: 0 }, uSeed: { value: 0 } }, vertexShader: DOME_VERT, fragmentShader: DOME_FRAG })
  const u = dome.material.uniforms, tube = new Ropes(kit, 'venom-ward', 8, 24, 6), p = new THREE.Vector3(), v = new THREE.Vector3()
  let heal = false, hit = 0.65, drops = [], bubs = [], helix = [], cx = 0, cz = 0, cy = 0, H = 1, R = 1
  return {
    meshes: [dome, tube.mesh],
    sounds: ['venomward', null],
    play({ move, to }) {
      heal = move.effect === 'heal'
      R = 0.2 + to.size * 0.38; H = Math.max(0.45, to.tall * 0.95) + to.aloft + 0.15
      cx = to.x; cz = to.z; cy = to.y
      drops = []; bubs = []; helix = []
      dome.geometry.setDrawRange(0, heal ? 0 : Infinity)
      u.uC.value.set(cx, cy, cz); u.uR.value = R; u.uH.value = (to.aloft + 0.85 * Math.max(0.45, to.tall)) / Math.sin(PHMAX); u.uSeed.value = Math.random() * 9
      hit = heal ? 0.6 : 0.65
      if (!heal) for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU + Math.random() * 0.4, x = cx + Math.cos(a) * R * 0.95, z = cz + Math.sin(a) * R * 0.95; const d = mkDrop(x, cy + H * rnd(0.12, 0.5), z, hit - 0.1 + i * 0.12, kit.ground.heightAt(x, z), rnd(0.04, 0.07) * (0.6 + R * 0.5), i % 3 === 0 ? 1 : 0); drops.push(d); dripBurst(kit, d) }
      else {
        for (let i = 0; i < 2; i++) helix.push({ x: cx, z: cz, y: cy + 0.05, R: R * 0.9, H, ph: i * Math.PI, r: 0.035 + 0.02 * R, k0: 0, k1: 0, t: 0, vis: 1 })
        for (let i = 0; i < 6; i++) bubs.push({ x: 0, y: 0, z: 0, r: 0, m: 1, j: i, R: 0.05 + 0.03 * R })
        kit.at(hit, () => { for (let i = 0; i < 22; i++) { const a = Math.random() * TAU; p.set(cx + Math.cos(a) * R * 0.6, cy + 0.1, cz + Math.sin(a) * R * 0.6); kit.shard(p, v.set(0, rnd(0.5, 1.6), 0), { g: -0.3, life: rnd(0.8, 1.4), size: 0.022, color: COLORS[Math.random() < 0.7 ? 1 : 3], delay: rnd(0, 0.5) }) } })
      }
      return { hit, done: hit + 1.3 }
    },
    update(t) {
      tube.begin()
      if (!heal) {
        u.uProg.value = t / hit * 0.8 + 0.2 * smooth(hit - 0.2, hit, t) - 0.05
        u.uGone.value = smooth(hit + 0.85, hit + 1.3, t)
        for (const d of drops) if (t > d.t0 && t < d.tl + 0.15) { dropStep(d, t, 1 - u.uGone.value); tube.tube(d.green ? GREEN : MAGENTA, dropAt, d) }
      } else {
        const rise = easeOut(t / 0.8), gone = smooth(hit + 0.4, hit + 1.2, t)
        for (const h of helix) { h.t = t; h.k1 = rise; h.k0 = gone; h.vis = 1 - 0.3 * gone; if (h.k1 - h.k0 > 0.02) tube.tube(PALE, helixAt, h) }
        for (const b of bubs) {
          const kk = ((t * 0.5 + b.j / 6) % 1) * rise, h = helix[b.j & 1], ang = h.ph + TAU * HTURNS * kk + t * 2.6, rr = h.R * (1 - 0.3 * kk)
          b.x = cx + Math.cos(ang) * rr; b.z = cz + Math.sin(ang) * rr; b.y = cy + 0.05 + H * kk
          b.r = t > 0.1 ? b.R * (1.3 - kk) * (1 - smooth(0.8, 1, kk / Math.max(rise, 0.01))) * (1 - gone) : 0
          if (b.r > 0.004) tube.tube(GREEN, bubbleAt, b)
        }
      }
      tube.end()
      return t < hit + 1.3
    },
  }
}

// --- sounds -----------------------------------------------------------------------------------------------------------------
const pop = (t, at, hz, len) => { const k = t - at; return k > 0 && k < len ? Math.sin(k * (hz * (1 + 2.2 * (1 - k / len)) * TAU)) * Math.exp(-k * 9 / len) * Math.min(1, k * 600) : 0 }
export const sounds = {
  // afflict, cast: a wet gurgle swelling up and the lob
  venomspit: [0.9, () => { const n = hiss(), g = hiss(), a = tone(); return (t) => { const e = Math.min(1, t * 20) * Math.min(1, (0.9 - t) * 7), bub = 0.5 + 0.5 * Math.sin(t * 70 + 6 * Math.sin(t * 11)); return e * (0.35 * n(200 + 1400 * bell(t, 0.3, 0.18)) * (0.4 + 0.6 * bub) + 0.5 * g(160) * (0.3 + 0.7 * bub) + 0.22 * a(140 + 420 * t) * bub + 0.3 * pop(t, 0.1, 380, 0.07) + 0.25 * pop(t, 0.22, 520, 0.06)) } }],
  // afflict, land: a heavy slap and splat, then a pool of slow pops
  venomsplat: [1.6, () => { const n = hiss(), low = hiss(), p = tone(); let bub = 0; return (t) => { if (t > 0.15 && Math.random() < 9 / RATE) bub = 1; bub *= 0.9992; return Math.min(1, t * 80) * Math.min(1, (1.6 - t) * 3) * (0.9 * n(2600 * Math.exp(-t * 14) + 260) * Math.exp(-t * 9) + 0.9 * low(110) * Math.exp(-t * 7) + 0.3 * bub * p(300 + 700 * bub) * Math.min(1, t * 3) * (1 - t / 1.6)) } }],
  // strike, cast: a tail whipping up, a rising hiss
  venomsting: [0.8, () => { const n = hiss(), a = tone(); return (t) => Math.min(1, t * 25) * Math.min(1, (0.8 - t) * 12) * (0.6 * n(300 + 4200 * (t / 0.8) ** 2) * (0.3 + 0.7 * (t / 0.8)) + 0.2 * a(220 + 600 * t * t) * (t / 0.8) * Math.min(1, t * 3)) }],
  // strike, land: a sharp pierce, a wet squelch, then dripping
  venomstab: [1.3, () => { const n = hiss(), low = hiss(), top = hiss(), p = tone(); let drip = 0; return (t) => { if (t > 0.25 && Math.random() < 7 / RATE) drip = 1; drip *= 0.9985; return Math.min(1, t * 120) * Math.min(1, (1.3 - t) * 4) * (0.7 * top(7000) * Math.exp(-t * 40) + 0.8 * n(1500 * Math.exp(-t * 8) + 200) * Math.exp(-t * 6) + 0.7 * low(120) * Math.exp(-t * 8) + 0.28 * drip * p(900 + 600 * drip) * (1 - t / 1.3)) } }],
  // hinder: strands whipping and snapping taut, then a dry rattle and hiss
  venomweb: [1.9, () => { const n = hiss(), tw = tone(), top = hiss(), rat = hiss(); return (t) => { const lash = bell(t, 0.3, 0.16), tight = t > 0.5 ? Math.exp(-(t - 0.5) * 5) : 0, rattle = (Math.sin(t * 150) > 0.2 ? 1 : 0.25) * bell(t, 1.0, 0.35) * (0.5 + 0.5 * Math.sin(t * 31)); return Math.min(1, t * 20) * Math.min(1, (1.9 - t) * 3) * (0.5 * n(500 + 3500 * lash) * lash + 0.3 * tw(330 - 80 * Math.min(1, (t - 0.5) * 3)) * tight * (t > 0.5 ? Math.min(1, (t - 0.5) * 60) : 0) + 0.3 * rat(3500) * rattle + 0.18 * top(5200) * bell(t, 0.9, 0.5)) } }],
  // ward: scales clicking shut in a rising run over a slick hiss, and a bubbling shimmer
  venomward: [1.9, () => { const n = hiss(), a = tone(), b = tone(); return (t) => { let s = 0; for (let i = 0; i < 9; i++) s += pop(t, 0.08 + i * 0.065, 700 + 120 * i, 0.05) * 0.22; return Math.min(1, t * 30) * Math.min(1, (1.9 - t) * 2.5) * (s + 0.4 * n(400 + 2400 * Math.min(1, t / 0.7)) * bell(t, 0.5, 0.35) + 0.12 * a(520) * bell(t, 0.9, 0.4) + 0.1 * b(780) * bell(t, 1.05, 0.4) + 0.2 * pop(t, 1.15, 420, 0.09)) } }],
}

export default (kit) => ({
  strike: sting(kit),
  afflict: goo(kit),
  hinder: hinder(kit),
  ward: veil(kit),
})
