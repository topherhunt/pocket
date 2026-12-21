// Fire. Flames are camera-facing tongues drawn in flat bands (near-white, yellow, orange, red) that lick, tear off at the tip and rise; smoke is fat impostor lobes lit on one side and glowing from below.
import THREE from '../../three-instance.js'
import { hiss, tone } from '../synth.js'
import { NOISE, TRACK, LIE, Track, Lie, fxMesh, shape } from './kit.js'

const ROWS = 10
const seeded = (() => { let s = 20241221; return () => (s = (s * 16807) % 2147483647) / 2147483647 })()

/** `n` tongues as upright strips of `rows` segments (x across -1..1, y along 0..1, z 0) with four random seeds each, then an optional ground sheet of `g` by `g` cells (z 1, x and y -1..1). */
function flameGeometry(n, g = 0, rows = ROWS) {
  const pos = [], seed = [], index = []
  for (let i = 0; i < n; i++) {
    const r = [seeded(), seeded(), seeded(), seeded()], base = pos.length / 3
    for (let j = 0; j <= rows; j++) for (const x of [-1, 1]) { pos.push(x, j / rows, 0); seed.push(...r) }
    for (let j = 0; j < rows; j++) { const a = base + j * 2; index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3) }
  }
  if (g) {
    const base = pos.length / 3
    for (let i = 0; i <= g; i++) for (let j = 0; j <= g; j++) { pos.push((i / g) * 2 - 1, (j / g) * 2 - 1, 1); seed.push(0, 0, 0, 0) }
    for (let i = 0; i < g; i++) for (let j = 0; j < g; j++) { const a = base + i * (g + 1) + j, b = a + g + 1; index.push(a, b, a + 1, a + 1, b, b + 1) }
  }
  return shape({ position: [3, pos], seed: [4, seed] }, index)
}

const FLAME_VERT = (decl, place, sheet) => /* glsl */ `
  attribute vec4 seed; uniform float uTime; varying vec2 vUV, vM; varying vec4 vS; varying float vSheet;
  ${decl}
  void main() {
    vec3 P; vSheet = position.z; vUV = position.xy; vM = vec2(0.0); vS = vec4(0.0);
    if (position.z > 0.5) { ${sheet || 'P = vec3(0.0);'} }
    else {
      vec3 B, D = vec3(0.0, 1.0, 0.0); float L = 1.0, W = 0.3, H = 0.5, G = 1.0;
      ${place}
      vec3 toCam = cameraPosition - B, sd = cross(D, toCam);
      sd = dot(sd, sd) < 1e-6 ? vec3(1.0, 0.0, 0.0) : normalize(sd);
      float y = position.y, ph = seed.x * 40.0 + uTime * (3.0 + 2.0 * seed.y);
      float lick = (sin(y * 3.5 - ph) * 0.18 + sin(y * 8.0 - ph * 1.6) * 0.06) * y * L + (seed.z - 0.5) * 0.9 * y * y * L;
      P = B + D * (y * L * G) + sd * (position.x * W * G + lick * G) + normalize(toCam) * seed.w * 0.05;
      vS = vec4(seed.x, H, G, seed.y);
    }
    gl_Position = projectionMatrix * viewMatrix * vec4(P, 1.0);
  }`

const FLAME_FRAG = (decl, sheet) => /* glsl */ `
  uniform float uTime; varying vec2 vUV, vM; varying vec4 vS; varying float vSheet;
  ${NOISE}
  ${decl}
  float tongue(float y) { return y >= 1.0 ? 0.0 : pow(1.0 - y, 0.55) * (1.0 - exp(-y * 9.0)); }
  void main() {
    vec3 c;
    if (vSheet > 0.5) { ${sheet || 'discard;'} }
    else {
      float y = vUV.y, x = vUV.x, sx = vS.x * 61.0;
      float n1 = vn(vec2(sx + x * 1.3, y * 3.0 - uTime * (2.0 + vS.w * 2.0)));
      float tear = vn(vec2(sx * 1.7 + 5.0, y * 2.2 - uTime * (1.1 + vS.w)));
      float rag = 0.8 + 0.4 * n1, xs = x - (n1 - 0.5) * 0.35 * y;
      if (abs(xs) > tongue(y) * rag || (y > 0.28 && tear < (y - 0.28) * 0.95)) discard;
      float lk = 0.85 + 0.3 * n1 + (vS.y - 0.5) * 0.3;
      c = abs(xs) < tongue(y / (0.4 * lk)) * 0.36 * rag ? vec3(1.0, 0.96, 0.72)
        : abs(xs) < tongue(y / (0.64 * lk)) * 0.58 * rag ? vec3(1.0, 0.8, 0.18)
        : abs(xs) < tongue(y / (0.86 * lk)) * 0.8 * rag ? vec3(1.0, 0.43, 0.07) : vec3(0.74, 0.1, 0.06);
    }
    gl_FragColor = vec4(c, 1.0);
  }`

const flameMesh = (kit, name, geometry, uniforms, { decl = '', place, sheetPlace, fragDecl = '', sheetFrag }) =>
  fxMesh(kit, name, geometry, { uniforms, vertexShader: FLAME_VERT(decl, place, sheetPlace), fragmentShader: FLAME_FRAG(fragDecl, sheetFrag) })

const COLORS = [0xff8a20, 0xffd24a, 0xd83a12, 0xfff1a8]
const pick = () => COLORS[Math.floor(Math.random() * 3.99)]
const ease = (k) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3

// A strike: a ball of tongues streaming a tail arcs over and bursts into a crown of tongues.
const COMET_DECL = `uniform vec3 uHead, uVel, uImpact; uniform float uBall, uTail, uFly, uCrown, uBloom, uGone;`
const COMET_PLACE = `
  float r0 = seed.x, r1 = seed.y, r2 = seed.z, r3 = seed.w;
  vec3 j = vec3(r1 - 0.5, r2 - 0.5, fract(r0 * 7.3) - 0.5);
  if (r3 < 0.4) {
    float k = r0 * r0;
    if (r0 < 0.15) { B = uHead + j * uBall * 0.4; D = normalize(j * 2.0 + vec3(0.0, 0.4, 0.0) - uVel * 0.5); L = uBall * 1.7; W = uBall * 0.7; H = 0.9; }
    else { B = uHead - uVel * k * uTail + j * uBall * (1.0 - 0.5 * k); D = normalize(-uVel * 0.85 + vec3(0.0, 0.45, 0.0) + j * 0.6); L = uBall * (1.4 + 1.8 * (1.0 - k)); W = uBall * (0.5 + 0.4 * (1.0 - k)); H = 0.8 - 0.5 * k; }
    G = uFly;
  } else {
    float a = r1 * 6.2832, e = 0.3 + r2 * 0.95, g = min(1.0, max(0.0, uBloom * 1.5 - r0 * 0.5));
    vec3 spray = vec3(cos(a) * cos(e), sin(e), sin(a) * cos(e));
    D = normalize(spray + vec3(0.0, 0.7, 0.0)); B = uImpact + vec3(cos(a), 0.0, sin(a)) * 0.08 * uCrown + vec3(0.0, uGone * uCrown * (0.3 + r0), 0.0);
    L = uCrown * (0.7 + 0.9 * r2) * (1.0 - 0.5 * uGone); W = uCrown * (0.26 + 0.2 * r0); H = 0.9 - 0.45 * uGone;
    G = (1.0 - pow(1.0 - g, 3.0)) * (1.0 - smoothstep(r0 * 0.5, r0 * 0.5 + 0.5, uGone));
  }`

function ember(kit) {
  const V3 = () => ({ value: new THREE.Vector3() })
  const u = { uHead: V3(), uVel: V3(), uImpact: V3(), uBall: { value: 0.2 }, uTail: { value: 1 }, uFly: { value: 0 }, uCrown: { value: 1 }, uBloom: { value: 0 }, uGone: { value: 0 } }
  const a = new THREE.Vector3(), b = new THREE.Vector3(), start = new THREE.Vector3(), end = new THREE.Vector3(), p = new THREE.Vector3(), v = new THREE.Vector3()
  let hit, flight, arc, struck, ball, crown, miss
  const at = (e, out) => out.lerpVectors(start, end, e).setY(start.y + (end.y - start.y) * e + arc * 4 * e * (1 - e))
  return {
    meshes: [flameMesh(kit, 'ember', flameGeometry(160), u, { decl: COMET_DECL, place: COMET_PLACE })],
    sounds: ['fireCast', 'fireBurst'],
    play({ move, from, to, miss: wide }) {
      ball = Math.min(0.5, 0.15 + move.power * 0.0023 + 0.03 * from.size)
      crown = 0.55 + move.power * 0.01 + 0.3 * to.tall
      start.copy(from.mouth); end.copy(to.heart)
      if (wide) { end.x += (Math.random() < 0.5 ? -1 : 1) * (0.9 + to.size); end.y = kit.ground.heightAt(end.x, end.z) + 0.15 }
      miss = wide
      flight = 0.5 + start.distanceTo(end) * 0.04
      arc = 0.5 + start.distanceTo(end) * 0.12
      hit = 0.2 + flight; struck = false
      u.uBall.value = ball; u.uTail.value = ball * 5; u.uCrown.value = crown; u.uImpact.value.copy(end)
      return { hit, done: hit + 1.3 }
    },
    update(t, dt) {
      const e = Math.min(1, Math.max(0, (t - 0.2) / flight) ** 1.5)
      at(e, a); at(Math.max(0, e - 0.03), b)
      u.uHead.value.copy(a)
      u.uVel.value.copy(a).sub(b).normalize()
      if (e === 0) u.uVel.value.set(0, 1, 0).multiplyScalar(-1)
      u.uFly.value = t < hit ? Math.min(1, t / 0.2) : 0
      const over = Math.max(0, t - hit)
      u.uBloom.value = Math.min(1, over / 0.4)
      u.uGone.value = Math.max(0, (over - 0.35) / 0.9)
      if (over > 0 && !struck) {
        struck = true
        for (let i = 0; i < 46; i++) {
          const th = Math.random() * 6.283, s = 1.2 + 2.6 * Math.random(), rise = i < 30
          kit.shard(p.copy(end), v.set(Math.cos(th) * s, rise ? 1.5 + 2 * Math.random() : 2 + 3 * Math.random(), Math.sin(th) * s), { g: rise ? 1.5 : 7, life: 0.7 + 0.8 * Math.random(), size: crown * (0.02 + 0.045 * Math.random()), color: pick() })
        }
      }
      return over < 1.3
    },
  }
}


// An afflict: a wall of tongues sweeps the ground into its target, wraps it, and leaves cooling, cracked scorch. Flare burst throws rays from the target's heart; hot coals lob lumps that settle into a bed.
const WALL_DECL = `${TRACK}
  uniform float uFront, uHigh, uWide, uLen, uSpan, uWrap, uRingR, uRingH, uStyle, uGone, uRise, uTS; uniform vec4 uPad; uniform vec3 uHeart;`
const WALL_PLACE = `
  float r0 = seed.x, r1 = seed.y, r2 = seed.z, r3 = seed.w, side = r1 * 2.0 - 1.0, a = r3 * 6.2832;
  vec3 j = vec3(r1 - 0.5, 0.0, r2 - 0.5), lean = vec3(uWay.x, 0.0, uWay.y), off = lean * cos(a) + vec3(-uWay.y, 0.0, uWay.x) * sin(a);
  float fade = 1.0 - smoothstep(r0 * 0.4, r0 * 0.4 + 0.6, uGone);
  if (uStyle < 1.5) {
    bool head = r3 < 0.35;
    float s = head ? uFront - r0 * uLen * 0.35 : r0 * uSpan, age = uFront - s;
    float grow = smoothstep(0.0, 0.7, age) * (1.0 - smoothstep(uLen * 0.3, uLen, age));
    float hh = uHigh * (head ? 1.0 : 0.75) * (1.0 - 0.45 * abs(side)) * (0.65 + 0.7 * r2) * grow * uRise;
    B = onTrack(s, side * uWide * (head ? 0.5 : 1.0)); D = normalize(lean * (head ? 1.0 : 0.5) + vec3(0.0, 1.0, 0.0) + j * 0.3); L = hh; W = hh * 0.34; H = 0.85 - 0.3 * min(age, uLen) / uLen;
    if (uStyle > 0.5) { L *= 0.3; W *= 0.5; }
    float rr = uRingR * (0.5 + 0.5 * r1);
    vec3 rb = onTrack(uTS + cos(a) * rr, sin(a) * rr);
    vec3 rd = normalize(vec3(0.0, 1.6, 0.0) - 0.5 * off);
    float rl = uRingH * (0.5 + 1.1 * r2 * r2 + 0.3 * r0) * (1.0 + 0.6 * sin(min(uWrap, 1.0) * 3.1416));
    if (uStyle < 0.5) { B = mix(B, rb, uWrap); D = normalize(mix(D, rd, uWrap)); L = mix(L, rl, uWrap); W = mix(W, rl * 0.34, uWrap); H = mix(H, 0.9, uWrap); }
    else {
      float e = 0.1 + 0.8 * r2; vec3 ray = normalize(vec3(cos(a) * cos(e), sin(e) * 1.2, sin(a) * cos(e)));
      B = mix(B, uHeart + ray * 0.2 * uRingR, uWrap); D = normalize(mix(D, ray, uWrap)); L = mix(L, uRingH * (0.45 + 0.7 * r0) * (0.4 + 0.6 * uWrap), uWrap); W = mix(W, uRingH * (0.1 + 0.08 * r1), uWrap); H = mix(H, 1.0, uWrap);
    }
  } else {
    float rr = uRingR * sqrt(r1);
    B = onTrack(uTS + cos(a) * rr, sin(a) * rr); D = normalize(vec3(0.0, 1.0, 0.0) + j * 0.5); L = uHigh * 0.3 * (0.6 + 0.8 * r2) * smoothstep(r0 * 0.7, r0 * 0.7 + 0.3, uWrap); W = L * 0.45; H = 0.6;
  }
  L *= fade; W *= fade;`
const WALL_SHEET = `
  float s = mix(uPad.x, uPad.y, position.y * 0.5 + 0.5), u = position.x * uPad.z; P = onTrack(s, u) + vec3(0.0, 0.05, 0.0); vM = vec2(s, u);`
const WALL_SHEET_FRAG = `
  float n = 0.6 * vn(vM * 1.5 + 3.0) + 0.4 * vn(vM * 4.0 + 9.0);
  float bd = length(vUV), cut = 0.12 + uGoneS + 0.9 * smoothstep(0.25, 0.95, bd);
  if (vM.x > uFront - 0.3 - n * 0.9 || n < cut) discard;
  float lava = 1.0 - uCool, vein = abs(vn(vM * 3.2 + 17.0) - 0.5), rim = smoothstep(0.07, 0.0, n - cut);
  c = vec3(0.2, 0.14, 0.11) * (0.8 + 0.4 * n);
  if (vein < 0.07 * lava) c = vein < 0.03 * lava ? vec3(1.0, 0.85, 0.3) : vec3(1.0, 0.42, 0.08);
  if (rim > 0.5 && lava > 0.2) c = vec3(0.95, 0.3, 0.06);`

function wall(kit) {
  const track = new Track(kit.ground), V = (x) => ({ value: x })
  const u = { ...track.uniforms, uFront: V(0), uHigh: V(1), uWide: V(1), uLen: V(2), uSpan: V(8), uWrap: V(0), uRingR: V(1), uRingH: V(1), uStyle: V(0), uGone: V(0), uRise: V(0), uTS: V(0), uPad: V(new THREE.Vector4()), uHeart: V(new THREE.Vector3()), uGoneS: V(0), uCool: V(0) }
  const p = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Vector3()
  let high, reach, hit, style, thrown, struck, target, ring, tall, bits
  return {
    meshes: [flameMesh(kit, 'wall', flameGeometry(220, 22, 6), u, { decl: WALL_DECL, place: WALL_PLACE, sheetPlace: WALL_SHEET, fragDecl: 'uniform float uFront, uGoneS, uCool;', sheetFrag: WALL_SHEET_FRAG })],
    sounds: ['fireRush', 'fireBurn'],
    play({ move, from, to, miss }) {
      style = move.name === 'flare burst' ? 1 : move.name === 'hot coals' ? 2 : 0
      high = Math.min(2.3, Math.max(0.6, 0.35 + move.power * 0.012 + 0.3 * Math.max(from.tall, to.tall)))
      track.lay(from, to, { side: high, miss, past: 1 })
      reach = track.far - to.long * 0.2
      ring = 0.3 + to.long * 0.55; tall = Math.min(high, Math.max(0.5, to.tall * 1.5 + 0.35))
      u.uStyle.value = style; u.uHigh.value = high; u.uWide.value = high * 1.3; u.uLen.value = 2 + high; u.uSpan.value = reach + 0.5
      u.uTS.value = reach; u.uRingR.value = ring; u.uRingH.value = tall
      u.uHeart.value.copy(to.heart).add(c.set(0, 0, 0))
      if (style) u.uPad.value.set(reach - ring * 1.5, reach + ring * 1.5, ring * 1.5, 0); else u.uPad.value.set(0.4, reach + ring * 1.2, high * 0.8, 0)
      hit = style === 2 ? 0.75 : 0.5 + reach / 7
      thrown = 0; struck = false; target = to
      return { hit, done: hit + 1.6 }
    },
    update(t, dt) {
      const over = Math.max(0, t - hit), { way } = track
      u.uFront.value = style ? (t < hit ? 0.1 + (reach - 0.1) * Math.max(0, (t - 0.2) / (hit - 0.2)) ** 1.3 : 1e3) : t < hit ? 0.1 + (reach - 0.1) * Math.max(0, (t - 0.2) / (hit - 0.2)) ** 1.25 : reach + 1.2 * (1 - Math.exp(-over * 3))
      if (style && t >= hit) u.uFront.value = 1e3
      u.uRise.value = Math.min(1, t / 0.4)
      u.uWrap.value = ease(over / (style === 2 ? 0.7 : 0.35))
      u.uGone.value = Math.max(0, (over - 0.85) / 0.75)
      u.uGoneS.value = Math.max(0, (over - 1.05) / 0.5) * 0.9
      u.uCool.value = Math.min(0.97, Math.max(0, over - 0.25) * 0.6)
      if (!struck && over === 0 && t > 0.3 && style !== 2) for (thrown += dt * 70; thrown > 1; thrown--) {
        track.at(u.uFront.value, (Math.random() * 2 - 1) * high * 0.8, high * 0.5 * Math.random(), p)
        kit.shard(p, v.set(way.x * 1.5, 1.2 + 1.5 * Math.random(), way.z * 1.5), { g: -0.8, life: 0.6 + 0.4 * Math.random(), size: high * (0.015 + 0.02 * Math.random()), color: pick() })
      }
      if (over > 0 && !struck) {
        struck = true
        c.copy(target.heart)
        for (let i = 0; i < (style === 2 ? 70 : 60); i++) {
          const a = Math.random() * 6.283, out = 0.5 + 2.4 * Math.random() * Math.min(1, ring * 1.5)
          kit.shard(p.copy(c), v.set(Math.cos(a) * out, 1.5 + 3 * Math.random(), Math.sin(a) * out), { g: style === 2 ? 9 : 2, life: 0.6 + 0.8 * Math.random(), size: tall * (0.02 + 0.045 * Math.random()), color: pick() })
        }
      }
      return over < 1.6
    },
  }
}

// Smoke: impostor spheres drawn as soft two-grey lobes, glowing faintly from below where fire feeds them.
function lobeGeometry(n) {
  const pos = [], seed = [], index = []
  for (let i = 0; i < n; i++) {
    const r = [seeded(), seeded(), seeded(), seeded()], base = i * 4
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { pos.push(x, y, 0); seed.push(...r) }
    index.push(base, base + 1, base + 2, base + 2, base + 1, base + 3)
  }
  return shape({ position: [3, pos], seed: [4, seed] }, index)
}

const LOBE_VERT = (decl, place) => /* glsl */ `
  attribute vec4 seed; uniform float uTime; varying vec3 vVV; varying vec2 vOff; varying vec4 vL;
  ${decl}
  void main() {
    vec3 C = vec3(0.0, -999.0, 0.0); float R = 0.0, glow = 0.5;
    ${place}
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vVV = (viewMatrix * vec4(C, 1.0)).xyz; vOff = position.xy; vL = vec4(R, glow, 0.0, r0);
    gl_Position = projectionMatrix * viewMatrix * vec4(C + (right * position.x + up * position.y) * R * 1.3, 1.0);
  }`

const LOBE_FRAG = /* glsl */ `
  uniform float uTime; uniform vec3 uSun; uniform mat4 projectionMatrix; varying vec3 vVV; varying vec2 vOff; varying vec4 vL;
  ${NOISE}
  void main() {
    vec2 o = vOff; float th = atan(o.y, o.x), rg = vL.w, lo = length(o);
    float rho = 0.62 + 0.06 * sin(th * 2.0 + rg * 5.0 + uTime * 0.5) + 0.04 * sin(th * 4.0 - rg * 3.0 - uTime * 0.7) + (vn(o * 5.0 + rg * 31.0 + vec2(uTime * 0.2, -uTime * 0.13)) - 0.5) * 0.3;
    if (lo > rho) discard;
    float z = sqrt(max(0.0, 1.0 - (lo * lo) / (rho * rho))), R = vL.x;
    vec4 cl = projectionMatrix * vec4(vVV + vec3(o * R * 1.3, z * R * 0.8), 1.0); gl_FragDepth = (cl.z / cl.w) * 0.5 + 0.5;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), back = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
    vec3 n = right * (o.x / rho) + up * (o.y / rho) + back * z;
    float bump = vn(o * 1.7 + rg * 31.0 + vec2(uTime * 0.2, -uTime * 0.13));
    float l = dot(n, uSun) + (bump - 0.5) * 0.7, g = max(-n.y, 0.0) * vL.y;
    vec3 c = mix(vec3(0.14, 0.12, 0.13), vec3(0.52, 0.46, 0.42), smoothstep(-0.3, 0.5, l));
    c = mix(c, vec3(0.95, 0.4, 0.1), smoothstep(0.35, 0.8, g) * 0.85);
    if (vn(o * 9.0 + rg * 40.0 + vec2(0.0, uTime * 1.3)) > 0.84 && z > 0.2) c = vec3(1.0, 0.78, 0.3);
    gl_FragColor = vec4(c, 1.0);
  }`

// What a hinder or a ward does about one creature. Modes: 0 blind (ragged smoke circling the face), 1 mark (a flame pillar behind it, a ringed sigil over its head, flames at its feet), 2 root (a molten pool), 3 fear (a beast head of flame with a streaming mane), 4 shield (a whirl of tongues closing into a cage), 5 heal (a double spiral of gold flames).
const STAND_DECL = `${LIE}
  uniform vec3 uC, uHeart, uFace, uMouth; uniform float uMode, uR, uT, uRise, uGone, uSpin, uLift, uOpen, uLunge, uHeadR, uHeadY, uHeadD, uSheetR, uTop;`
const HEADPOS = `
  float pop = clamp(uRise * 1.5, 0.0, 1.0), hsz = uHeadR * (uMode > 2.5 ? (0.3 + 0.7 * pop) * (1.0 + 0.2 * uOpen) : pop * (1.0 + 0.06 * sin(uTime * 4.0))) * (1.0 - smoothstep(0.3, 1.0, uGone));
  vec3 HC = uC + vec3(0.0, uHeadY * min(1.0, uRise * 1.3) + uGone * uHeadR * 1.2, 0.0) + uFace * (uHeadD * (1.0 - 1.7 * uLunge));`
const STAND_COMMON = `
  float r0 = seed.x, r1 = seed.y, r2 = seed.z, r3 = seed.w, a = r1 * 6.2832;
  vec2 ex = vec2(cos(a), sin(a));
  ${HEADPOS}`
const STAND_PLACE = `${STAND_COMMON}
  float grow = clamp(uRise * 1.5 - r0 * 0.5, 0.0, 1.0), fade = 1.0 - smoothstep(r0 * 0.4, r0 * 0.4 + 0.6, uGone);
  G = grow * fade; vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), upv = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  if (uMode < 0.5) { L = 0.0; }
  else if (uMode < 1.5) {
    vec2 cd2 = normalize((uC - cameraPosition).xz + 1e-4), pd = vec2(-cd2.y, cd2.x);
    if (r3 < 0.6) {
      float w = 0.12 + 0.05 * uT, rise = clamp(uRise * 1.4 - r0 * 0.4, 0.0, 1.0);
      B = onLie(cd2 * (uR + 0.25 + 0.1 * r0) + pd * (r1 - 0.5) * 2.0 * w);
      D = normalize(up + vec3(pd.x, 0.0, pd.y) * (r2 - 0.5) * 0.12);
      L = uTop * (0.4 + 0.6 * r2) * (0.92 + 0.08 * sin(uTime * 3.0 + r0 * 20.0)) * rise; W = 0.15 + 0.04 * uT; H = 0.9; G = rise * fade;
    } else {
      float aa = r1 * 6.2832 + uSpin * 0.3, rr = (uR * 1.2 + 0.35) * (0.92 + 0.16 * r2);
      B = onLie(vec2(cos(aa), sin(aa)) * rr); D = normalize(up - vec3(cos(aa), 0.0, sin(aa)) * 0.15);
      L = (0.28 + 0.3 * min(uT, 1.5) * r2) * (0.75 + 0.25 * sin(uTime * 3.0 + r0 * 30.0)); W = L * 0.3; H = 0.6;
    }
  }
  else if (uMode < 2.5) {
    if (r3 < 0.7) { float rr = uSheetR * (0.3 + 0.65 * r1); B = onLie(ex * rr); D = normalize(up - vec3(ex.x, 0.0, ex.y) * 0.35); L = uSheetR * (0.12 + 0.4 * r2 * r2) * (0.6 + 0.4 * sin(uTime * 2.5 + r0 * 30.0)); W = L * 0.4; H = 0.55; }
    else { float rr = uR * 0.5 * (0.6 + 0.4 * r1); B = onLie(ex * rr); D = up; L = uT * (0.3 + 0.35 * r2); W = L * 0.3; H = 0.7; }
  }
  else if (uMode < 3.5) {
    float sgn = dot(uFace, rt) < 0.0 ? 1.0 : -1.0, s = r1, ft = 0.15 + 0.6 * s;
    vec2 q = vec2(mix(0.2, -0.5, s) - 0.18, 0.43 - 0.56 * pow(s, 1.4)), qd = normalize(vec2(-0.55 - 0.5 * s, 0.85 - 0.5 * s + 0.5 * (r3 - 0.5)));
    B = HC + (rt * sgn * q.x + upv * q.y) * hsz;
    D = normalize(rt * sgn * qd.x + upv * qd.y + up * uGone * 1.5);
    L = hsz * (1.1 + 1.5 * r2) * (0.5 + 0.55 * sin(3.1416 * ft)) * (1.0 + 0.3 * uLunge); W = L * 0.1; H = 1.0;
  }
  else if (uMode < 4.5) {
    float k = step(0.5, r3), aa = a + uSpin * (1.0 - 1.6 * k), rr = uSheetR * (0.92 + 0.1 * k);
    vec3 tg = vec3(-sin(aa), 0.0, cos(aa)) * (1.0 - 2.0 * k), rd = vec3(cos(aa), 0.0, sin(aa));
    B = onLie(vec2(cos(aa), sin(aa)) * rr); D = normalize(up * 1.2 + tg * 0.7 - rd * 0.9); L = (uT * 0.55 + 0.3) * (0.8 + 0.3 * r2); W = L * 0.2; H = 0.55;
  }
  else {
    float k = step(0.5, r3), p = fract(r0 + uTime * 0.28), aa = p * 5.0 + k * 3.1416 + uSpin, rr = uR * (0.7 + 0.15 * sin(p * 6.2832));
    B = onLie(vec2(cos(aa), sin(aa)) * rr) + vec3(0.0, p * (uT * 1.4 + 0.3), 0.0); D = up;
    L = r1 < 0.45 ? (0.22 + 0.2 * r2) * (0.8 + uT * 0.8) * sin(3.1416 * p) : 0.0; W = L * 0.5; H = 1.0;
  }`
const STAND_LOBE_PLACE = `${STAND_COMMON}
  float grow = clamp(uRise * 1.4 - r0 * 0.4, 0.0, 1.0), fade = 1.0 - smoothstep(r0 * 0.4, r0 * 0.4 + 0.6, uGone), gg = grow * fade;
  if (uMode < 0.5) {
    float hd = uHeadR, p = fract(r0 + uTime * 0.1), aa = r1 * 6.2832 + uSpin * 0.35 * (0.5 + r2), rr = hd * (0.15 + 0.75 * r3);
    C = uMouth + vec3(cos(aa) * rr, (r2 - 0.5) * hd * 0.9 + (p - 0.3) * hd * 0.8, sin(aa) * rr);
    if (r2 > 0.6) C += normalize(cameraPosition - uMouth) * hd * (0.35 + 0.4 * r0);
    R = hd * (0.28 + 0.3 * r2) * pow(sin(3.1416 * p), 0.6) * gg; glow = 0.9 * (1.0 - 0.5 * p);
  }`
const STAND_SHEET = `
  vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), upv = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  ${HEADPOS}
  if (uMode > 0.5 && uMode < 1.5 || uMode > 2.5 && uMode < 3.5) {
    float sgn = uMode > 2.5 && dot(uFace, rt) >= 0.0 ? -1.0 : 1.0;
    P = HC + (rt * position.x + upv * position.y) * hsz + (uMode > 2.5 ? normalize(cameraPosition - HC) * hsz * 0.2 : vec3(0.0)); vM = vec2(position.x * sgn, position.y);
  }
  else { P = onLie(position.xy * uSheetR) + vec3(0.0, 0.05, 0.0); vM = position.xy * uSheetR; }`
const STAND_FRAG_DECL = `uniform float uMode, uRise, uGone, uSpin, uOpen;`
const STAND_SHEET_FRAG = `
  float r = length(vUV);
  if (uMode > 3.5 && uMode < 4.5) {
    float edge = r + (vn(vM * 3.0 + uTime * 0.3) - 0.5) * 0.12;
    if (edge < 0.9 || edge > 0.97 || uRise < 0.05 || vn(vM * 2.0) < uGone) discard;
    c = vec3(1.0, 0.43, 0.07);
  } else if (uMode > 0.5 && uMode < 1.5) {
    float nz = vn(vUV * 4.0 + uTime * 0.7), ring = r + (nz - 0.5) * 0.05;
    if (ring > 1.0 || nz < uGone * 0.9) discard;
    vec2 g = vec2(vUV.x + 0.08 * sin(vUV.y * 4.0 - uTime * 4.0), vUV.y); float ty = (g.y + 0.55) / 1.1, ax = abs(g.x);
    c = ring > 0.94 ? vec3(0.74, 0.1, 0.06) : ring > 0.88 ? vec3(1.0, 0.43, 0.07) : ring > 0.8 ? vec3(1.0, 0.8, 0.18) : vec3(0.55, 0.07, 0.05);
    if (ring <= 0.76) c = ax < tongue(ty / 0.45) * 0.14 ? vec3(1.0, 0.96, 0.72) : ax < tongue(ty / 0.7) * 0.28 ? vec3(1.0, 0.8, 0.18) : ax < tongue(ty) * 0.44 ? vec3(1.0, 0.43, 0.07) : c;
  } else if (uMode > 2.5 && uMode < 3.5) {
    vec2 p = vec2(vM.x + 0.18, vM.y + 0.03); float nz = vn(p * 3.0 + vec2(uTime * 0.5, -uTime * 0.8));
    if (nz < uGone * 0.9) discard;
    p += (vec2(nz, vn(p * 3.0 + 7.0)) - 0.5) * 0.05;
    float gape = 0.08 + 0.45 * uOpen, hx = -0.28, jx = p.x - hx;
    float yT = 0.46 - max(0.0, p.x - 0.12) * 0.46 - max(0.0, -0.3 - p.x) * 1.4, yU = 0.04 - max(0.0, p.x - 0.5) * 0.1;
    float yL = yU - max(0.0, jx) * gape, yB = yL - 0.17 * (1.0 - clamp(jx / 1.1, 0.0, 1.0));
    bool inUp = p.x > -0.55 && p.x < 0.9 && p.y < yT && (p.y > yU || p.x < hx && p.y > -0.15);
    bool inLow = jx > 0.0 && p.x < 0.8 && p.y > yB && p.y < yL;
    bool inThroat = jx > 0.0 && p.x < 0.88 && p.y > yL && p.y < yU;
    float tu = 1.0 - abs(fract(p.x * 4.5) * 2.0 - 1.0), tl = 1.0 - abs(fract(p.x * 4.5 + 0.5) * 2.0 - 1.0);
    bool fang = (p.x > 0.0 && p.x < 0.86 && p.y < yU && p.y > yU - 0.15 * tu && p.y > yL && jx > 0.0) || (p.x > 0.05 && p.x < 0.74 && p.y > yL && p.y < yL + 0.12 * tl && jx > 0.0);
    vec2 e = p - vec2(0.1, 0.24); float ax = dot(e, vec2(0.894, -0.447)), ay = dot(e, vec2(0.447, 0.894));
    bool eye = abs(ax) < 0.27 && abs(ay) < 0.1 * (1.0 - abs(ax) / 0.27) + 0.012;
    bool brow = abs(ax) < 0.34 && ay > 0.07 && ay < 0.17 - 0.1 * abs(ax);
    if (!(inUp || inLow || inThroat || fang)) discard;
    float tb = yT - p.y + (nz - 0.5) * 0.05, tj = p.y - yB + (nz - 0.5) * 0.04;
    vec3 band = inLow ? (tj < 0.05 ? vec3(0.74, 0.1, 0.06) : tj < 0.11 ? vec3(1.0, 0.43, 0.07) : vec3(1.0, 0.8, 0.18)) : (tb < 0.07 ? vec3(0.74, 0.1, 0.06) : tb < 0.17 ? vec3(1.0, 0.43, 0.07) : vec3(1.0, 0.8, 0.18));
    c = eye && inUp ? vec3(1.0, 0.96, 0.72) : brow && inUp ? vec3(0.74, 0.1, 0.06) : fang ? vec3(1.0, 0.96, 0.72) : inThroat ? vec3(0.3, 0.04, 0.05) : band;
  } else if (uMode > 1.5 && uMode < 2.5) {
    float edge = r + (vn(vM * 1.2) - 0.5) * 0.3, n = vn(vM * 2.4 + uTime * 0.05 + 4.0), bub = vn(vM * 5.0 + uTime * 0.2);
    if (edge > mix(0.0, 1.0, min(1.0, uRise * 1.4)) * (1.0 - uGone)) discard;
    float plate = 0.5 + 0.1 * sin(uTime * 0.7);
    c = n > plate ? (n < plate + 0.05 ? vec3(1.0, 0.43, 0.07) : vec3(0.18, 0.12, 0.1)) : edge > 0.88 ? vec3(0.74, 0.1, 0.06) : edge > 0.6 ? vec3(1.0, 0.43, 0.07) : bub > 0.7 ? vec3(1.0, 0.96, 0.72) : vec3(1.0, 0.8, 0.18);
  } else discard;`

function stand(kit, type) {
  const lie = new Lie(kit.ground), V = (x) => ({ value: x })
  const u = { ...lie.uniforms, uMode: V(0), uC: V(new THREE.Vector3()), uHeart: V(new THREE.Vector3()), uFace: V(new THREE.Vector3(1, 0, 0)), uR: V(0.5), uT: V(0.5), uRise: V(0), uGone: V(0), uSpin: V(0), uLift: V(0), uOpen: V(0), uLunge: V(0), uMouth: V(new THREE.Vector3()), uHeadR: V(1), uHeadY: V(1), uHeadD: V(1), uSheetR: V(1), uTop: V(2) }
  const effect = {
    meshes: [
      flameMesh(kit, `${type}-flames`, flameGeometry(130, 16), u, { decl: STAND_DECL, place: STAND_PLACE, sheetPlace: STAND_SHEET, fragDecl: STAND_FRAG_DECL, sheetFrag: STAND_SHEET_FRAG }),
      fxMesh(kit, `${type}-smoke`, lobeGeometry(24), { uniforms: u, vertexShader: LOBE_VERT(STAND_DECL, STAND_LOBE_PLACE), fragmentShader: LOBE_FRAG, side: THREE.DoubleSide }),
    ],
    sounds: ['fireSmoke', 'fireWhump'],
    play({ move, from, to }) {
      const mode = type === 'ward' ? (move.effect === 'heal' ? 5 : 4) : { blind: 0, mark: 1, root: 2, fear: 3 }[move.effect]
      if (mode === undefined) throw new Error(`fire stand: no mode for ${move.name}`)
      const r = Math.max(0.35, to.long * 0.55), t = Math.max(0.45, to.tall)
      lie.lay(to.x, to.z, r)
      u.uMode.value = mode; u.uC.value.set(to.x, to.y, to.z); u.uHeart.value.copy(to.heart); u.uMouth.value.copy(to.mouth)
      u.uR.value = r; u.uT.value = t; u.uSheetR.value = mode === 2 ? r * 2.2 + 0.6 : mode === 4 ? r * 1.2 + 0.2 : r * 1.5 + 0.4
      u.uTop.value = Math.min(3 * t, Math.max(3, 1.6 * t)); u.uHeadD.value = 0
      if (mode === 0) u.uHeadR.value = Math.min(2, Math.max(0.75, 0.5 * to.size))
      if (mode === 1) { u.uTop.value = Math.min(5, Math.max(2.4, 1.6 * t + 1)); u.uHeadR.value = Math.min(0.9, Math.max(0.5, 0.3 * t)); u.uHeadY.value = t + 0.2 + u.uHeadR.value * 1.1 }
      if (mode === 3) { const hs = Math.min(5, Math.max(1.4, 2 * t)) / 1.47; u.uHeadR.value = hs; u.uHeadY.value = t * 0.8 + hs * 0.35; u.uHeadD.value = r + hs * 0.7 }
      u.uFace.value.set(from === to ? Math.cos(to.heading) : to.x - from.x, 0, from === to ? Math.sin(to.heading) : to.z - from.z).normalize()
      effect.sounds = [{ blind: 'fireSmoke', mark: 'fireBeacon', root: 'fireMolten', fear: 'fireRoar', shield: 'fireWard', heal: 'fireAsh' }[move.effect], move.effect === 'heal' ? null : 'fireWhump']
      return { hit: 0.55, done: 2.05 }
    },
    update(t, dt) {
      const over = Math.max(0, t - 0.55)
      u.uRise.value = Math.min(1, t / 0.7)
      u.uGone.value = Math.max(0, (over - 0.75) / 0.75)
      u.uSpin.value += dt * (u.uMode.value === 4 ? 2.2 : u.uMode.value === 1 ? 1.2 : 0.7)
      u.uLift.value = t * 0.35
      const fear = u.uMode.value === 3
      u.uLunge.value = fear ? ease((t - 0.3) / 0.3) : 0
      u.uOpen.value = fear ? ease((t - 0.45) / 0.25) * (1 - ease((over - 0.5) / 0.4)) : 0
      return over < 1.5
    },
  }
  return effect
}

export const sounds = {
  fireCast: [0.9, () => { const n = hiss(), low = hiss(); return (t) => Math.min(1, t * 30) * Math.min(1, (0.9 - t) / 0.3) * (0.8 * n(900 + 2200 * Math.min(1, t * 2)) * (0.7 + 0.3 * Math.sin(t * 60)) + 0.5 * low(180)) * (0.4 + 0.6 * Math.min(1, t * 2)) }],
  fireRush: [1.0, () => { const n = hiss(), low = hiss(); return (t) => Math.min(1, t * 8) * Math.min(1, (1 - t) / 0.3) * (0.7 * n(500 + 1500 * t) * (0.75 + 0.25 * Math.sin(t * 40)) + 0.7 * low(150)) }],
  fireBurn: [1.8, () => { const n = hiss(), low = hiss(), sp = hiss(); return (t) => Math.min(1, t * 60) * ((0.9 * low(100) * Math.exp(-t * 4)) + 0.5 * n(2500 * Math.exp(-t * 1.5) + 400) * Math.exp(-t * 1.2) + 0.4 * sp(6000) * (Math.random() < 0.04 ? 1 : 0.1) * (1 - t / 1.8)) }],
  fireBurst: [1.4, () => { const n = hiss(), low = hiss(), sp = hiss(); return (t) => Math.min(1, t * 80) * (0.9 * low(110) * Math.exp(-t * 5) + 0.8 * n(3000 * Math.exp(-t * 3) + 300) * Math.exp(-t * 3.5) + 0.35 * sp(5000) * (Math.random() < 0.05 ? 1 : 0.15) * Math.exp(-t * 2)) }],
  fireSmoke: [1.6, () => { const n = hiss(), low = hiss(); return (t) => Math.min(1, t * 6) * Math.min(1, (1.6 - t) / 0.5) * (0.8 * n(600 + 250 * Math.sin(t * 3)) + 0.6 * low(120)) }],
  fireBeacon: [1.6, () => { const a = tone(), n = hiss(); return (t) => Math.min(1, t * 30) * Math.min(1, (1.6 - t) / 0.4) * (0.35 * a(220 * Math.pow(2, t * 0.8)) + 0.2 * a(331 * Math.pow(2, t * 0.8)) + 0.3 * n(1200 + 800 * t)) }],
  fireMolten: [1.8, () => { const n = hiss(), low = hiss(); return (t) => Math.min(1, t * 10) * Math.min(1, (1.8 - t) / 0.5) * (0.7 * low(90 + 60 * Math.sin(t * 9)) + 0.4 * n(300) * Math.max(0, Math.sin(t * 17) * Math.sin(t * 5.3))) }],
  fireRoar: [1.4, () => { const n = hiss(), low = hiss(); return (t) => Math.min(1, t * 12) * Math.min(1, (1.4 - t) / 0.4) * (0.7 * n(700 + 500 * Math.sin(t * 25)) * (0.8 + 0.2 * Math.sin(t * 70)) + 0.7 * low(110)) }],
  fireWard: [1.8, () => { const a = tone(), n = hiss(); return (t) => Math.min(1, t * 6) * Math.min(1, (1.8 - t) / 0.6) * (0.3 * a(147) + 0.2 * a(220) + 0.45 * n(500 + 400 * t) * (0.8 + 0.2 * Math.sin(t * 30))) }],
  fireAsh: [1.8, () => { const a = tone(), n = hiss(); return (t) => Math.min(1, t * 5) * Math.min(1, (1.8 - t) / 0.7) * (0.25 * a(392 * (1 + 0.5 * t)) + 0.15 * a(588 * (1 + 0.5 * t)) + 0.3 * n(2500) * (Math.random() < 0.05 ? 1 : 0.1)) }],
  fireWhump: [0.9, () => { const n = hiss(), low = hiss(); return (t) => Math.min(1, t * 90) * Math.exp(-t * 5) * (0.9 * low(100) + 0.5 * n(1500 * Math.exp(-t * 4) + 200)) }],
}

export default (kit) => ({
  strike: ember(kit),
  afflict: wall(kit),
  hinder: stand(kit, 'hinder'),
  ward: stand(kit, 'ward'),
})
