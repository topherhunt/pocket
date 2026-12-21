// Wind. Bold cut-out ribbons and soft dust puffs: a blow is a bundle of curling speed strokes (gust, flurry, dive), a rolling front (squall) or a ground-standing funnel (cyclone), each landing with a dust ring, a crescent of compressed air and thrown leaves; a hinder is a dust cloud, a hawk's eye, tightening rings or screech arcs; a ward is a shell of ribbons or a rising spiral.
import THREE from '../../three-instance.js'
import { RATE, bell, hiss, tone } from '../synth.js'
import { NOISE, TRACK, Track, fxMesh, shape } from './kit.js'

const R = 40, N = 44 // ribbons in the mesh, and segments along each
const P = 80 // puffs in the puff mesh

// position: where along the ribbon (0 head .. 1 tail), across it (-1..1), and its id (evenly spread over 0..1).
function ribbonGeometry() {
  const pos = [], index = []
  for (let r = 0; r < R; r++) {
    const id = (r + 0.5) / R, base = pos.length / 3
    for (let i = 0; i <= N; i++) for (const a of [-1, 1]) pos.push(i / N, a, id)
    for (let i = 0; i < N; i++) { const a = base + i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
  }
  return shape({ position: [3, pos] }, index)
}

// uMode 0: speed strokes along the ground track, each curling at its tail. 1: bands spiralling up a funnel that stands on the track. 2: ribbons about uOrigin, as rings, arcs, helixes or shells.
const VERT = /* glsl */ `
  uniform float uMode, uTime, uShare, uWidth, uGrow, uGone;
  uniform float uFront, uLen, uSpread, uHigh, uStagger, uQuant, uReach, uDive, uAim, uPull, uCurlR, uTurn, uSlant, uRoll, uConv;
  uniform float uRad, uBand, uRise, uLift, uLean, uSnake, uSpin, uTurns, uRings, uArcs, uTilt, uTiltSpread, uYaw, uAz, uFlat, uAlong, uSpace, uCentre, uIn, uByRing, uStack, uLoose, uJag, uWing, uSlideScale, uStart, uRaise;
  uniform vec3 uOrigin, uSlide;
  ${TRACK}
  varying vec3 vP, vN; varying vec4 vW; varying float vF; // vW: along, across, id, mode; vF: where on the ribbon its colour changes, 0 head .. 1 tail, or for a wall how far up it
  float gF, gId, gH1, gH2, gH3, gIdx, gHw; vec3 gW; // the ribbon being drawn: its id, hashes of it, its half width and width direction at the last spine point
  float hash(float x) { return fract(sin(x * 127.1) * 43758.5453); }
  vec3 rotZ(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z); }
  vec3 rotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c); }
  vec3 spine(float k) {
    float on = step(gId, uShare) * (1.0 - uGone);
    gF = k;
    if (uMode > 2.5) {
      float bnd = mod(gIdx, 4.0), H = uHigh * uGrow, Rc = 0.33 * H, yc = H - Rc, tot = yc + Rc * 4.04;
      float f = fract((bnd + 0.5) / 4.0 + uTime * uRoll * 0.25 + (gH2 - 0.5) * 0.14), m = f * tot, lat = k * 2.0 - 1.0, ed = 1.0 - 0.3 * lat * lat, x, y; vec2 tg;
      if (m < yc) { x = -Rc; y = m; tg = vec2(0.0, 1.0); } else { float psi = 3.1416 - (m - yc) / Rc; x = Rc * cos(psi); y = yc + Rc * sin(psi); tg = vec2(sin(psi), -cos(psi)); }
      x = x * ed - 0.4 * uSpread * lat * lat + (gH3 - 0.5) * 0.1 * H;
      y = y * ed + 0.04 * H * sin(k * 9.0 + gId * 40.0 + uTime * 3.0);
      gF = f;
      gW = normalize(vec3(uWay.x * tg.x, tg.y, uWay.y * tg.x));
      gHw = 0.15 * H * (0.6 + 0.8 * gH2) * pow(sin(3.1416 * f), 0.5) * pow(sin(3.1416 * k), 0.35) * on;
      return onTrack(uFront + x, lat * uSpread) + vec3(0.0, y, 0.0);
    }
    if (uMode < 0.5) {
      float kc = 0.62, kk = min(k, kc), q = max(0.0, (k - kc) / (1.0 - kc));
      float hi = step(0.55, gH1), lead = step(0.86, fract(gH3 * 7.13)), grp = floor(gH2 * 3.0);
      float len = uLen * uGrow * (0.6 + 0.8 * gH1) * (1.0 + 0.4 * lead);
      float s = uFront - (uQuant > 0.5 ? grp / 3.0 : gH2) * uStagger - kk * len, sc = clamp(s / uReach, 0.0, 1.0), sw = sin(s * 0.9 + gId * 50.0 + uTime * 3.0);
      float y = 0.1 + uHigh * (gH1 + 0.3 * sin(kk * 3.1) + 0.08 * sw) + (uDive + uRaise) * (1.0 - sc) * (1.0 - sc) + uAim * sc + uPull * smoothstep(uReach, uReach + 4.0, s) + hi * uSlant * (1.0 - kk / kc);
      float u = uQuant > 0.5 ? ((grp - 1.0) * 0.9 + (gH3 - 0.5) * 0.3) * uSpread * (1.0 - uConv * sc) : (gH3 * 2.0 - 1.0) * uSpread * (0.85 + 0.15 * sw);
      float psi = q * uTurn, rc = uCurlR * (1.0 - 0.6 * q) * mix(1.0 + uRoll, 0.4, hi), per = rc * (1.0 - cos(psi)), rho = gH2 * 1.5, sg = gH1 > 0.5 ? 1.0 : -1.0, phi = gH1 * 6.2832 + k * 3.5;
      vec3 side = vec3(-uWay.y, 0.0, uWay.x);
      gW = normalize(side * cos(phi) + vec3(0.0, sin(phi), 0.0));
      gHw = uWidth * (0.45 + 0.5 * gH2 + 1.1 * lead) * pow(k, 0.4) * pow(1.0 - k, 0.9) * 2.24 * on * smoothstep(uStart, uStart + 0.5, s);
      return onTrack(s - rc * sin(psi), u + per * sin(rho) * sg) + vec3(0.0, y + per * cos(rho), 0.0);
    }
    if (uMode < 1.5) {
      float hk = mix(gH1 * 0.1, 0.78 + gH2 * 0.22, k), hr = hk * uRise, h = hr * uHigh + uLift;
      float r = uRad * (0.3 + 0.7 * pow(hr, 1.3)) * (0.85 + 0.3 * gH3);
      float th = gIdx * 2.39996 + uSpin * uTime * (1.3 - 0.7 * hk) + hk * uTurns * 6.2832;
      float cs = uFront + uLean * uHigh * hr * hr + uSnake * uHigh * hr * sin(hk * 4.0 + uTime * 1.3 + 1.7), cu = uSnake * uHigh * hr * sin(hk * 5.0 + uTime * 1.6);
      vec2 rad2 = vec2(cos(th), sin(th));
      gW = normalize(vec3(0.0, 1.0, 0.0) + 0.5 * vec3(uWay.x * rad2.x - uWay.y * rad2.y, 0.0, uWay.y * rad2.x + uWay.x * rad2.y));
      gHw = uBand * uHigh * uRise * 0.04 * (0.7 + 0.6 * gH2) * pow(sin(3.1416 * k), 0.5) * on;
      return onTrack(cs + r * rad2.x, cu + r * rad2.y) + vec3(0.0, h, 0.0);
    }
    float arcs = min(uArcs, uShare * ${R}.0), ring = mod(gIdx, uRings), spoke = step(arcs, gIdx - 0.5);
    float nseg = max(1.0, floor(arcs / uRings)), seg = floor(gIdx / uRings), al = uAlong - ring / uRings * uSpace;
    float rh1 = mix(gH2, hash(ring * 5.31 + 2.0), uByRing), rh2 = mix(gH3, hash(ring * 3.17 + 9.0), uByRing);
    float rr = uRad * (1.0 - uIn * ring);
    if (uSlideScale > 0.5) rr *= 0.3 + 0.7 * clamp(al / uReach, 0.0, 1.0);
    rr *= 1.0 + uLoose * (1.0 - smoothstep(0.0, 0.65, al)) - 0.14 * sign(uLoose) * sin(3.1416 * clamp((al - 0.55) / 0.35, 0.0, 1.0));
    float fan = step(0.5, uSlideScale + uCentre), ang = seg / nseg * 6.2832 + ring * 0.9 * (1.0 - fan) - fan * uTurns * 3.1416 + uSpin * uTime * (0.8 + 0.4 * mix(gH1, hash(ring * 1.7), uByRing)) + k * uTurns * 6.2832;
    float up = k * uHigh + uStack * (ring + 0.5) / uRings + uWing * rr * sin(3.1416 * k);
    if (spoke > 0.5) { ang = (gIdx - arcs) * 1.5708 + uSpin * uTime * 0.4; rr = uRad * mix(1.5, 0.45, k); up = 0.0; }
    vec3 loc = vec3(rr * cos(ang), uLift + up + sin(ang * 2.0 + uTime * 3.0) * 0.03 * uRad, rr * sin(ang));
    vec3 wl = normalize(mix(vec3(0.0, 1.0, 0.0), vec3(cos(ang), 0.0, sin(ang)), uFlat));
    if (spoke > 0.5 && uFlat > 0.5) wl = vec3(-sin(ang), 0.0, cos(ang));
    float tl = uTilt + (rh2 * 2.0 - 1.0) * uTiltSpread, ya = uAz + rh1 * uYaw * 6.2832;
    gW = rotY(rotZ(wl, tl), ya);
    float brk = uSlideScale > 0.5 ? smoothstep(uReach, uReach * 1.1 + 0.25, al) : 0.0;
    gHw = uWidth * (0.7 + 0.6 * gH2) * pow(sin(3.1416 * k), 0.6) * on * mix(1.0, smoothstep(0.0, 0.15, al), step(0.01, uSpace)) * (spoke > 0.5 ? 0.55 : 1.0) * (1.0 - brk) * (1.0 + uJag * (hash(floor(k * ${N}.0 + 0.5) * 1.37 + gId * 13.0) * 2.0 - 1.0));
    return uOrigin + uSlide * al + rotY(rotZ(loc, tl), ya);
  }
  void main() {
    float k = position.x, a = position.y;
    gId = position.z; gH1 = hash(gId); gH2 = hash(gId + 7.31); gH3 = hash(gId + 19.7); gIdx = floor(gId * ${R}.0);
    vec3 c1 = spine(min(k + 0.012, 1.0)), c2 = spine(max(k - 0.012, 0.0)), c0 = spine(k);
    vec3 t = normalize(c1 - c2 + vec3(0.00001, 0.0, 0.0));
    vP = c0 + gW * a * gHw;
    vN = normalize(cross(t, gW));
    vW = vec4(k, a, gId, uMode); vF = gF;
    gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0);
  }`

// White where it faces the sun, a pale teal shade only where it turns away, a thin rim on the edge and the tears.
const FRAG = /* glsl */ `
  uniform float uTime, uGone; uniform float uBold, uDrum; uniform vec3 uSun, uLit, uShade, uRim, uHead; varying vec3 vP, vN; varying vec4 vW; varying float vF;
  ${NOISE}
  void main() {
    float ae = abs(vW.y), k = vW.x;
    vec3 n = normalize(vN), v = normalize(cameraPosition - vP);
    float inner = step(dot(n, v), 0.0);
    if (inner > 0.5) n = -n;
    float tear = vn(vec2(k * 7.0 + vW.z * 53.0 - uTime * 1.3, vW.y * 2.4 + vW.z * 17.0));
    float cut = (0.4 * smoothstep(0.2, 1.0, k) + 0.22 * smoothstep(0.6, 1.0, ae) * smoothstep(0.05, 0.4, k)) * (1.0 - 0.75 * min(uDrum, 1.0)) + uGone * 0.6;
    if (tear < cut) discard;
    float light = clamp(0.5 + 0.5 * dot(n, uSun) + 0.3 * step(0.5, vW.w) * step(0.5, fract(vW.z * 11.7)), 0.0, 1.0);
    vec3 c = mix(uShade * 0.85, uShade, smoothstep(0.12, 0.2, light));
    float lt = mix(0.3, 0.55, uBold);
    c = mix(c, uLit, smoothstep(lt, lt + 0.06, light));
    c = mix(c, uShade * 0.6, (0.4 + 0.3 * uBold) * inner * step(0.5, vW.w));
    float line = smoothstep(0.05, 0.015, abs(ae - 0.42)) * step(vW.w, 0.5) * smoothstep(0.3, 0.36, light);
    c = mix(c, uShade, 0.6 * line);
    c = mix(c, uRim, max(smoothstep(0.84, 0.95, ae), 0.85 * step(0.01, cut) * smoothstep(cut + 0.05, cut, tear)));
    if (uDrum > 1.5 && mod(floor(vW.z * ${R}.0), 2.0) > 0.5) c = c * vec3(0.9, 0.95, 1.0) + vec3(0.03, 0.05, 0.12);
    float lead = vW.w > 2.5 ? smoothstep(0.78, 0.95, vF) : abs(vW.w - 1.0) < 0.5 ? 0.0 : smoothstep(0.16, 0.04, vF);
    c = mix(c, uHead, uBold * lead * step(0.01, cut + 0.5));
    gl_FragColor = vec4(c, 1.0);
  }`

// A puff is a camera-facing card, uPuff is centre and radius, uTone is dissolve, shape, tint (or spin, or tumble) and squash. Shapes: 0 lobed dust cloud, 1 bow of compressed air opening against uDir, 2 dot, 3 hawk, 4 jagged screech crescent opening against uDir, 5 wind-rose ring, 6 tumbling scale chip, 7 dust lobe shaded and depth-written as a ball.
const PUFF_VERT = /* glsl */ `
  uniform vec4 uPuff[${P}], uTone[${P}]; uniform vec3 uDir; varying vec2 vQ; varying vec4 vT, vL; varying float vI;
  void main() {
    int i = int(position.z + 0.5);
    vec4 pf = uPuff[i], tn = uTone[i];
    float sh = tn.y;
    bool hawk = abs(sh - 3.0) < 0.5, bow = abs(sh - 1.0) < 0.5 || abs(sh - 4.0) < 0.5, dust = sh < 0.5 || abs(sh - 5.0) < 0.5;
    vec2 d = (viewMatrix * vec4(hawk ? vec3(cos(tn.z), 0.0, sin(tn.z)) : uDir, 0.0)).xy, q = position.xy;
    float f = clamp(d.x * 5.0, -1.0, 1.0), ang = bow ? atan(d.y, d.x) : hawk ? -0.45 * f : abs(sh - 6.0) < 0.5 ? tn.z : 0.0, ca = cos(ang), sa = sin(ang);
    float xs = hawk ? tn.w * (f < 0.0 ? -1.0 : 1.0) : abs(sh - 6.0) < 0.5 ? tn.w : 1.0;
    vec4 vc = viewMatrix * vec4(pf.xyz, 1.0);
    vL = vec4(vc.xyz, pf.w);
    vec2 o = vec2(q.x * xs * ca - q.y * sa, q.x * xs * sa + q.y * ca);
    vc.xy += vec2(o.x, o.y * (dust ? tn.w : 1.0)) * pf.w * (sh > 6.5 ? 1.3 : 1.2);
    vQ = q; vT = tn; vI = position.z;
    gl_Position = projectionMatrix * vc;
  }`
const PUFF_FRAG = /* glsl */ `
  uniform float uTime; uniform vec3 uSun; uniform mat4 projectionMatrix; varying vec2 vQ; varying vec4 vT, vL; varying float vI;
  ${NOISE}
  vec3 lobe(vec2 o, float rg, float tint, float fade) {
    float th = atan(o.y, o.x), lo = length(o), fine = 0.6 * vn(o * 5.0 + rg * 31.0 + vec2(uTime * 0.2, -uTime * 0.13)) + 0.4 * vn(o * 15.0 - rg * 23.0 + uTime * 0.3);
    float rho = 0.66 + 0.06 * sin(th * 2.0 + rg * 5.0 + uTime * 0.5) + 0.04 * sin(th * 4.0 - rg * 3.0 - uTime * 0.7) + (fine - 0.5) * 0.55;
    if (lo > rho || fine < fade * 1.1 - 0.05) discard;
    float z = sqrt(max(0.0, 1.0 - (lo * lo) / (rho * rho)));
    vec4 cl = projectionMatrix * vec4(vL.xyz + vec3(o * vL.w * 1.3, z * vL.w * 0.8), 1.0);
    gl_FragDepth = (cl.z / cl.w) * 0.5 + 0.5;
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), back = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
    vec3 n = (right * o.x + up * o.y) / rho + back * z;
    float l = 0.6 * dot(n, uSun) + 0.4 * n.y + (vn(o * 2.6 + rg * 17.0) - 0.5) * 0.6 + (fine - 0.5) * 0.9;
    vec3 lo3 = vec3(0.2, 0.12, 0.07), mid = vec3(0.42, 0.27, 0.14), hi = vec3(0.62, 0.43, 0.22);
    if (tint > 0.5) { lo3 = vec3(0.26, 0.13, 0.08); mid = vec3(0.5, 0.29, 0.17); hi = vec3(0.71, 0.48, 0.3); }
    if (tint > 1.5) { lo3 = vec3(0.32, 0.25, 0.14); mid = vec3(0.6, 0.49, 0.28); hi = vec3(0.86, 0.75, 0.5); }
    return mix(mix(lo3, mid, smoothstep(-0.4, 0.15, l)), hi, smoothstep(0.15, 0.75, l));
  }
  void main() {
    vec2 q = vQ; float r = length(q), a = atan(q.y, q.x), sh = vT.y, dis = vT.x, seed = vI * 1.7;
    vec3 c;
    gl_FragDepth = gl_FragCoord.z;
    if (sh > 6.5) {
      c = lobe(q, seed, vT.z, dis);
    } else if (sh > 5.5) {
      float d = abs(q.x) / 0.5 + abs(q.y) / 0.92 - 1.0;
      if (d > 0.0 || vn(q * 4.0 + seed) < dis) discard;
      vec3 base = fract(vI * 0.618) < 0.5 ? vec3(0.9, 0.72, 0.36) : vec3(0.3, 0.52, 0.56);
      c = mix(base * 0.5, base * 1.15 + 0.15, vT.w);
      c = mix(c, vec3(1.0, 0.95, 0.75), smoothstep(-0.12, 0.0, d) * 0.7);
    } else if (sh > 4.5) {
      float p = abs(fract((a + vT.z) * 1.27324 + 0.5) - 0.5) * 2.0, ro = (0.98 - 0.4 * p) * (1.0 + 0.08 * cos(4.0 * (a + vT.z))), ri = 0.46, d = min(ro - r, r - ri);
      if (d < 0.0 || vn(q * 4.0 + seed) < dis) discard;
      c = mix(vec3(0.03, 0.17, 0.26), vec3(0.14, 0.46, 0.58), smoothstep(ri, ro, r));
      c = mix(c, vec3(1.0), smoothstep(0.075, 0.03, d));
    } else if (sh > 3.5) {
      float outer = (0.95 - 0.16 * abs(fract(a * 2.6) - 0.5) * 2.0) - r, inner = length(q - vec2(-0.55, 0.0)) - 0.86, d = min(outer, inner);
      if (d < 0.0 || vn(vec2(a * 3.0 + seed, r * 6.0 - dis * 4.0)) < 0.15 + 0.6 * dis) discard;
      vec3 dk = vT.z > 0.5 ? vec3(0.1, 0.18, 0.32) : vec3(0.03, 0.16, 0.24), lt = vT.z > 0.5 ? vec3(0.3, 0.45, 0.66) : vec3(0.17, 0.5, 0.62);
      c = mix(dk, lt, smoothstep(0.03, 0.5, inner));
      c = mix(c, vec3(1.0), smoothstep(0.11, 0.05, outer));
    } else if (sh > 2.5) {
      float ax = abs(q.x), up = mix(0.18, 0.46, smoothstep(0.06, 0.5, ax)) - 0.38 * smoothstep(0.5, 0.97, ax);
      float lw = -0.14 + 0.2 * smoothstep(0.5, 0.97, ax) - 0.17 * (1.0 - abs(fract(ax * 7.5) - 0.5) * 2.0) * smoothstep(0.5, 0.62, ax);
      float wing = min(min(up - q.y, q.y - lw), 0.97 - ax) * 0.8;
      float body = 0.15 * (1.0 - length(vec2(q.x / 0.17, (q.y + 0.02) / 0.52)));
      float head = max(0.13 - length(q - vec2(0.02, 0.46)), max(0.07 - length(q - vec2(0.14, 0.47)), 0.045 - length(q - vec2(0.2, 0.41))));
      float ty = -0.32 - q.y, tail = min(min(ty, q.y + 0.9 - 0.05 * abs(sin(q.x * 16.0))), 0.07 + 0.28 * ty - ax) * 0.6;
      float m = max(max(wing, body), max(head, tail));
      if (m < 0.0 || vn(q * 5.0 + seed) < dis * 0.8) discard;
      c = mix(vec3(0.03, 0.15, 0.24), vec3(0.08, 0.34, 0.46), smoothstep(0.0, 0.03, m));
      c = mix(c, vec3(1.0), smoothstep(0.045, 0.02, m) * step(0.005, m));
      c = mix(c, vec3(0.16, 0.5, 0.62), smoothstep(0.1, 0.2, m));
    } else if (sh > 1.5) {
      float e = 0.8 * (1.0 - 0.5 * dis);
      if (r > e) discard;
      c = mix(vec3(0.99), vec3(0.45, 0.72, 0.82), smoothstep(e - 0.4, e - 0.18, r));
      c = mix(c, vec3(0.16, 0.34, 0.44), smoothstep(e - 0.14, e - 0.04, r));
    } else if (sh < 0.5) {
      float edge = (0.62 + 0.1 * sin(a * 3.0 + seed) + 0.06 * sin(a * 5.0 + seed * 2.3)) * (1.0 - 0.75 * dis);
      if (r > edge || vn(q * 3.0 + seed) < dis * 0.7) discard;
      float light = 0.5 + 0.5 * q.y / max(edge, 0.05) + 0.12 * vn(q * 4.0 + seed);
      vec3 lo = vec3(0.34, 0.21, 0.1), mid = vec3(0.5, 0.33, 0.16), hi = vec3(0.68, 0.48, 0.24);
      if (vT.z > 0.5) { lo = vec3(0.38, 0.15, 0.05); mid = vec3(0.55, 0.24, 0.08); hi = vec3(0.72, 0.36, 0.12); }
      if (vT.z > 1.5) { lo = vec3(0.42, 0.29, 0.06); mid = vec3(0.62, 0.44, 0.11); hi = vec3(0.8, 0.62, 0.22); }
      c = mix(lo, mid, smoothstep(0.3, 0.45, light));
      c = mix(c, hi, smoothstep(0.6, 0.75, light));
      c = mix(c, lo * 0.8, smoothstep(edge - 0.06, edge - 0.01, r));
    } else {
      float sc = 1.0 - 0.3 * dis, da = 0.85 * sc - r, db = length(q - vec2(-0.05 * sc, 0.0)) - 0.77 * sc, d = min(da, db);
      if (d < 0.0 || q.x < 0.0 || vn(vec2(a * 3.0 + seed, r * 6.0 - dis * 4.0)) < 0.25 + 0.6 * dis) discard;
      c = mix(vec3(0.08, 0.34, 0.46), vec3(1.0), smoothstep(0.07, 0.03, da));
      c = mix(vec3(0.03, 0.15, 0.24), c, smoothstep(0.0, 0.03, d));
    }
    gl_FragColor = vec4(c, 1.0);
  }`

const BASE = { uMode: 0, uShare: 0.5, uWidth: 0.05, uGrow: 1, uGone: 0, uFront: 0, uLen: 3, uSpread: 1, uHigh: 1, uStagger: 0, uQuant: 0, uReach: 1, uDive: 0, uAim: 0, uPull: 0, uCurlR: 0.3, uTurn: 5.6, uSlant: 0, uRoll: 0, uConv: 0, uRad: 1, uBand: 1, uRise: 1, uLift: 0, uLean: 0.1, uSnake: 0.1, uSpin: 1, uTurns: 1, uRings: 1, uArcs: 99, uTilt: 0, uTiltSpread: 0, uYaw: 0, uAz: 0, uFlat: 0, uAlong: 0, uSpace: 0, uCentre: 0, uIn: 0, uByRing: 0, uStack: 0, uLoose: 0, uJag: 0, uWing: 0, uSlideScale: 0, uStart: -99, uRaise: 0, uDrum: 0 }
const WHITE = [[0.99, 1, 0.98], [0.5, 0.76, 0.84], [0.2, 0.4, 0.5]], DUSTY = [[0.86, 0.56, 0.2], [0.5, 0.26, 0.1], [0.2, 0.1, 0.04], [0.95, 0.72, 0.28]], GREEN = [[1, 1, 0.95], [0.56, 0.84, 0.64], [0.18, 0.46, 0.34]]
// bold palettes carry a fourth colour, the white (or gold) leading edge; the rest is dark enough to read on pale ground
const TEAL = [[0.2, 0.55, 0.66], [0.06, 0.28, 0.4], [0.02, 0.12, 0.2], [1, 1, 1]], SLATE = [[0.3, 0.5, 0.78], [0.12, 0.24, 0.5], [1, 1, 1], [1, 1, 1]]
const DUST = [0x7a5230, 0x5c3b22, 0x8d6a38, 0x6a4526], LEAF = [0x6f9c3c, 0xc9ae3e, 0x8aa63e, 0xb87a32, 0x9aa84a], AIR = [0x1f6f86, 0xf6faf6, 0x2c8aa0], SCALE = [0x7a4c30, 0xc2a266, 0x5c3b22, 0x4a8088, 0xe2cc92], PETAL = [0xf4f8e8, 0xa8d070, 0xf6faf6, 0xd8ecb0]
const pick = (list) => list[(Math.random() * list.length) | 0], clamp = (x, a, b) => Math.min(b, Math.max(a, x)), swell = (x) => x * x * (3 - 2 * x), frac = (x) => x - Math.floor(x)

/** The ribbon mesh every wind effect is made of, with its uniforms: `reset` puts the defaults back and applies `over`. */
function ribbons(kit, name) {
  const track = new Track(kit.ground), u = { ...track.uniforms, uOrigin: { value: new THREE.Vector3() }, uSlide: { value: new THREE.Vector3() }, uLit: { value: new THREE.Vector3() }, uShade: { value: new THREE.Vector3() }, uRim: { value: new THREE.Vector3() }, uHead: { value: new THREE.Vector3() }, uBold: { value: 0 } }
  for (const [k, v] of Object.entries(BASE)) u[k] = { value: v }
  return {
    track, u,
    mesh: fxMesh(kit, name, ribbonGeometry(), { uniforms: u, vertexShader: VERT, fragmentShader: FRAG }),
    reset(over, [lit, shade, rim, head] = WHITE) {
      for (const k of Object.keys(BASE)) u[k].value = over[k] ?? BASE[k]
      u.uLit.value.set(...lit); u.uShade.value.set(...shade); u.uRim.value.set(...rim); u.uHead.value.set(...(head ?? [1, 1, 1])); u.uBold.value = head ? 1 : 0
      u.uOrigin.value.set(0, 0, 0); u.uSlide.value.set(0, 0, 0)
    },
  }
}

/** The puff mesh: `set` places puff i (radius 0 hides it), `clear` hides all, `dir` is the way a crescent faces. */
function puffs(kit, name) {
  const pos = [], index = [], u = { uPuff: { value: Array.from({ length: P }, () => new THREE.Vector4()) }, uTone: { value: Array.from({ length: P }, () => new THREE.Vector4(0, 0, 0, 1)) }, uDir: { value: new THREE.Vector3(1, 0, 0) } }
  for (let i = 0; i < P; i++) { const b = pos.length / 3; for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pos.push(x, y, i); index.push(b, b + 1, b + 2, b, b + 2, b + 3) }
  return {
    mesh: fxMesh(kit, name, shape({ position: [3, pos] }, index), { uniforms: u, vertexShader: PUFF_VERT, fragmentShader: PUFF_FRAG }),
    dir: u.uDir.value,
    set(i, x, y, z, r, dissolve = 0, kind = 0, squash = 1, tint = 0) { u.uPuff.value[i].set(x, y, z, r); u.uTone.value[i].set(dissolve, kind, tint, squash) },
    clear() { for (const v of u.uPuff.value) v.w = 0 },
  }
}

// Strike: strokes run along the ground and over the target, or a funnel crosses it and stays on it; each blow lands with a dust ring, a crescent of air and thrown leaves.
function strike(kit) {
  const { track, u, mesh, reset } = ribbons(kit, 'wind-blow'), pf = puffs(kit, 'wind-dust'), p = new THREE.Vector3(), v = new THREE.Vector3(), base = new THREE.Vector3(), heart = new THREE.Vector3()
  let name, big, hit, reach, speed, front, prev, spread, bursts, lagged, emit, len, H, size
  const burst = (n, at) => {
    const { way } = track
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, out = 0.6 + 1.6 * Math.random(), r = 0.1 + 0.3 * big * Math.random(), push = 3 + 4 * Math.random()
      kit.shard(p.set(at.x + Math.cos(a) * r, at.y - 0.1 + 0.4 * Math.random(), at.z + Math.sin(a) * r), v.set(Math.cos(a) * out + way.x * push, 1 + 2.4 * Math.random() * Math.sqrt(big), Math.sin(a) * out + way.z * push), { g: 6, life: 0.6 + 0.7 * Math.random(), size: big * (0.03 + 0.06 * Math.random() ** 2), spin: (Math.random() - 0.5) * 6, r: 0.05, color: Math.random() < 0.3 ? pick(DUST) : pick(LEAF) })
    }
  }
  const e = {
    meshes: [mesh, pf.mesh],
    sounds: ['windGale', 'windBuffet'],
    play({ move, from, to, miss }) {
      name = move.name
      const tall = Math.max(from.tall, to.tall)
      big = clamp(0.55 + 0.4 * tall + 0.006 * move.power, 0.8, 2.4)
      track.lay(from, to, { side: big, miss, past: 3 })
      const twist = name === 'cyclone', squall = name === 'squall'
      if (twist) H = clamp(4.25 * to.tall, 2.7, 5.5)
      else if (squall) H = Math.max(1.5, 1.8 * to.tall)
      reach = twist ? track.far - 0.03 * H : track.far - to.long * 0.3
      bursts = 0; emit = 0; prev = 0; front = 0; size = 0.4 * to.size + 0.3 * big
      if (miss) { track.at(reach + 0.5, 0, 0, base); heart.copy(base).y += 0.4 } else { base.set(to.x, to.y, to.z); heart.copy(to.heart) }
      pf.dir.set(track.way.x, 0, track.way.z); pf.clear()
      if (twist) {
        reset({ uMode: 1, uHigh: H, uRad: 0.45 * H, uBand: 1.6, uLean: 0.04, uSnake: 0.08, uSpin: 2.6, uTurns: 2.8, uShare: 0.5, uRise: 0 }, TEAL)
        hit = Math.min(1.2, 0.6 + reach / 5.5)
        spread = 0.3 * H
        this.sounds = ['windTwist', 'windBuffet']
      } else {
        const dive = name === 'dive', flurry = name === 'flurry'
        len = squall ? 0.9 * H : (2.2 + 1.6 * big) * (flurry ? 0.55 : 1)
        spread = squall ? 0.5 * H + 0.5 : dive ? 0.12 + 0.08 * big : flurry ? 0.5 + 0.5 * big : 0.22 + 0.3 * big
        reset(squall ? { uMode: 3, uShare: 1, uHigh: H, uSpread: spread, uRoll: 1.2, uGrow: 0 } : {
          uMode: 0, uShare: dive ? 0.5 : flurry ? 0.3 : 0.62, uWidth: (flurry ? 0.06 + 0.03 * big : 0.06 + 0.03 * big) * (dive ? 1.3 : 1), uLen: len, uSpread: spread, uStart: 0, uRaise: dive ? 0 : Math.max(0.15, from.mouth.y - from.y),
          uHigh: dive ? 0.12 : flurry ? 0.1 + 0.15 * big : 0.12 + 0.22 * big, uReach: reach, uDive: dive ? 2.2 + 0.8 * big : 0, uAim: dive ? Math.max(0, to.heart.y - to.y) : 0, uPull: dive ? 1.4 + 0.4 * big : 0,
          uCurlR: flurry ? 0.35 + 0.35 * big : 0.2 + 0.28 * big, uTurn: flurry ? 4.2 : 5.6, uConv: flurry ? 0.9 : 0,
          uStagger: flurry ? 3.6 : 0.8, uQuant: flurry ? 1 : 0, uGrow: 0,
        }, TEAL)
        hit = Math.min(1.2, (dive ? 0.45 : 0.5) + reach / (dive ? 16 : 11))
        this.sounds = [dive ? 'windSwoop' : 'windGale', 'windBuffet']
      }
      speed = 1.4 * Math.max(0.5, reach - 0.1) / (hit - 0.12)
      lagged = (name === 'flurry' ? 1.2 : 1) / speed
      return { hit, done: hit + (twist ? 1.55 : 1.1) }
    },
    update(t, dt) {
      const over = Math.max(0, t - hit), { way } = track, twist = name === 'cyclone', squall = name === 'squall', flurry = name === 'flurry'
      let unw = 0
      if (twist) {
        const x = clamp((t - 0.1) / (hit - 0.1), 0, 1)
        unw = clamp((over - 0.7) / 0.85, 0, 1)
        front = reach * x ** 1.2
        u.uRise.value = Math.min(1, t / 0.7) ** 0.7 * (1 - 0.9 * unw ** 1.5)
        u.uGone.value = unw ** 1.5
        u.uSpin.value = 2.6 + 3 * unw
      } else {
        const x = clamp((t - 0.12) / (hit - 0.12), 0, 1)
        front = t < hit ? 0.1 + (reach - 0.1) * x ** 1.35 : reach + speed * (1 - Math.exp(-4 * over)) / 4
        u.uGrow.value = Math.min(1, t / 0.3) ** 0.7 * (1 - 0.35 * u.uGone.value)
        u.uGone.value = clamp((over - 0.15) / 0.85, 0, 1)
      }
      u.uFront.value = front
      const sp = dt > 0 ? (front - prev) / dt : 0, gone = u.uGone.value
      prev = front
      if (t > 0.12 && gone < 0.7 && (twist || front > reach * (name === 'dive' ? 0.5 : 0.1))) for (emit += dt * (twist ? 90 : 80); emit > 1; emit--) {
        const along = twist ? 0 : Math.random() * len * 0.8, across = (Math.random() * 2 - 1) * (twist ? 0.1 * spread : spread)
        track.at(front - along, across, squall ? 0.1 + Math.random() * H * 0.5 : 0.05, p)
        if (twist) kit.shard(p, v.set(way.x * sp * 0.5, H * (0.5 + 0.7 * Math.random()), way.z * sp * 0.5), { life: 0.9, size: 0.04 + 0.02 * H * Math.random() ** 2, r: H * (0.05 + 0.25 * Math.random()), spin: (Math.random() < 0.5 ? -1 : 1) * (4 + 3 * Math.random()), color: Math.random() < 0.4 ? pick(DUST) : pick(LEAF) })
        else kit.shard(p, v.set(way.x * sp * 0.4 + Math.random() - 0.5, 0.8 + 2 * Math.random(), way.z * sp * 0.4 + Math.random() - 0.5), { g: 5, life: 0.5 + 0.4 * Math.random(), size: big * (0.025 + 0.05 * Math.random()), spin: 4, r: 0.04, color: Math.random() < 0.4 ? pick(DUST) : pick(LEAF) })
      }
      const hits = flurry ? 3 : 1
      while (bursts < hits && t >= hit + bursts * lagged) {
        burst(twist ? 110 : flurry ? 45 : 140, heart)
        bursts++
      }
      // landing: a dust ring along the ground and a crescent of air at the target
      const ringAt = hit + (flurry ? 2 * lagged : 0), ra = Math.max(0, t - ringAt)
      for (let i = 0; i < 10; i++) {
        if (t < ringAt || twist) { pf.set(i, 0, 0, 0, 0); continue }
        const a = i * 0.6283 + 0.3 * Math.sin(i * 5.1), d = (0.2 * big + (1.1 + 0.9 * big) * (1 - Math.exp(-5 * ra))) * (0.85 + 0.3 * frac(i * 0.37))
        pf.set(i, base.x + Math.cos(a) * d + way.x * 0.7 * ra, base.y + (0.12 + 0.09 * big) * (1 + ra), base.z + Math.sin(a) * d + way.z * 0.7 * ra, (0.07 + 0.06 * big) * (1 + 1.4 * ra), clamp((ra - 0.05) / 0.55, 0, 1), 0, 0.45)
      }
      for (let b = 0; b < 3; b++) {
        const tb = t - (hit + b * lagged)
        if (twist || b >= hits || tb < 0 || tb > 0.4) pf.set(10 + b, 0, 0, 0, 0)
        else pf.set(10 + b, heart.x - way.x * 0.1, heart.y, heart.z - way.z * 0.1, size * (0.7 + 1.3 * swell(tb / 0.4)), clamp((tb - 0.1) / 0.3, 0, 1), 1)
      }
      for (let j = 0; j < 35; j++) {
        if (twist ? j >= 22 : !squall || j >= 24 || t < 0.12) { pf.set(13 + j, 0, 0, 0, 0); continue }
        const h1 = frac(j * 0.618), h2 = frac(j * 0.7549)
        let r
        if (twist) {
          const a = j * 0.628 + t * (j % 2 ? 3.2 : -2.6), d = H * (0.05 + 0.1 * h1); r = H * 0.05 * (0.7 + 0.9 * h2)
          track.at(front, 0, 0, p)
          pf.set(13 + j, p.x + Math.cos(a) * d, p.y + H * (0.02 + 0.07 * h2) + H * 0.03 * Math.sin(t * 2.5 + j), p.z + Math.sin(a) * d, r * Math.min(1, t / 0.4), clamp(unw + 0.3 * h1, 0, 1), 0, 0.6, j % 3 === 0 ? 1 : 0)
        } else {
          r = H * 0.1 * (0.6 + 0.8 * h1)
          track.at(front + (h1 - 0.55) * 0.5 * H, (h2 * 2 - 1) * spread * 0.85, r * 0.3 + H * 0.08 * (0.5 + 0.5 * Math.sin(t * 3 + j)), p)
          pf.set(13 + j, p.x, p.y, p.z, r * Math.min(1, u.uGrow.value * 2), clamp((h1 - 0.45) / 0.55, 0, 1) * 0.6 + 0.5 * gone, 0, 0.6, j % 4 === 0 ? 1 : 0)
        }
      }
      return over < (twist ? 1.55 : 1.05)
    },
  }
  return e
}

const HINDERS = { blind: 1, mark: 1, root: 1, fear: 1 }

// Hinder: blind is a wingbeat of dust carried over to a dense churning cloud of lobes and scale chips round the head, mark a teal hawk that swoops from the attacker, circles the target and hovers over its head above a wind-rose ring, root three hoops cinching from feet to shoulders, fear four jagged crescents of screech racing from the attacker's mouth to break over the target.
function hinder(kit) {
  const { u, mesh, reset } = ribbons(kit, 'wind-bind'), pf = puffs(kit, 'wind-puff'), p = new THREE.Vector3(), v = new THREE.Vector3(), mouth = new THREE.Vector3(), way = new THREE.Vector3(), eye = new THREE.Vector3(), start = new THREE.Vector3(), at = new THREE.Vector3(), last = new THREE.Vector3()
  let kind, hit, big, rad, width, reachM, to_, emit, broke, span, a0, heading, side, rc, gap, ringY
  const flight = (t, out) => { // the hawk's place at time t: a swoop in, one circle round the target, then a hover over its head
    const tA = 0.3, tB = 0.55, e = swell(clamp(t / tA, 0, 1)), c = clamp((t - tA) / tB, 0, 1), cr = rad * (1.5 - 0.5 * c), a = a0 + side * 6.2832 * swell(c), low = to_.y + to_.aloft + 0.55 * to_.tall
    if (t < tA) return out.set(start.x + (to_.x + Math.cos(a0) * rad * 1.5 - start.x) * e, start.y + (low - start.y) * e * e + 0.25 * Math.sin(Math.PI * e), start.z + (to_.z + Math.sin(a0) * rad * 1.5 - start.z) * e)
    if (c < 1) return out.set(to_.x + Math.cos(a) * cr, low + (eye.y - low) * c * c, to_.z + Math.sin(a) * cr)
    return out.set(eye.x, eye.y + 0.04 * Math.sin((t - tA - tB) * 5), eye.z)
  }
  return {
    meshes: [mesh, pf.mesh],
    sounds: ['windDust', null],
    play({ move, from, to }) {
      kind = move.effect
      if (!HINDERS[kind]) throw new Error(`Wind hinder: no ${kind}`)
      to_ = to; emit = 0; big = to.size; broke = false; pf.clear()
      mouth.copy(kind === 'fear' ? from.mouth : to.mouth)
      if (kind === 'blind') {
        start.copy(from.mouth)
        const dx = mouth.x - start.x, dz = mouth.z - start.z, d = Math.hypot(dx, dz) || 1
        way.set(-dz / d, 0, dx / d)
        rad = clamp(0.8 * Math.max(to.size, 0.5 * to.tall), 0.75, 2)
        reset({ uShare: 0 }, DUSTY)
        hit = 0.6
        this.sounds = ['windDust', null]
      } else if (kind === 'mark') {
        start.copy(from.mouth)
        span = Math.max(1.3, 0.9 * to.tall); rad = span * 0.7
        ringY = to.y + to.aloft + to.tall + 0.08
        eye.set(to.x, ringY + 0.5 * span, to.z)
        a0 = Math.atan2(from.z - to.z, from.x - to.x); side = 1; heading = 0; last.copy(start)
        reset({ uShare: 0 }, TEAL)
        hit = 0.85
        this.sounds = ['windScout', null]
      } else if (kind === 'root') {
        const tall = to.tall
        rad = 0.28 + 0.24 * big; width = 0.04 + 0.09 * tall
        reset({ uMode: 2, uShare: 0.075, uRad: rad, uRings: 3, uArcs: 3, uHigh: 0, uTurns: 0.95, uSpin: 3, uWidth: width, uByRing: 1, uTiltSpread: 0.03, uStack: 1.1 * tall, uLift: -0.05, uLoose: 0.7, uSpace: 0.5, uDrum: 1 }, TEAL)
        u.uOrigin.value.set(to.x, to.y + to.aloft, to.z)
        hit = 0.75
        this.sounds = ['windSpiral', null]
      } else {
        const dx = to.heart.x - mouth.x, dy = to.heart.y - mouth.y, dz = to.heart.z - mouth.z, dist = Math.hypot(dx, dy, dz)
        way.set(dx / dist, dy / dist, dz / dist)
        reachM = Math.max(0.6, dist - to.long * 0.25); rc = Math.max(0.7, 0.5 * to.tall + 0.45); gap = 1.35 * rc
        reset({ uShare: 0 }, TEAL)
        pf.dir.copy(way)
        hit = 0.65
        this.sounds = ['windScreech', null]
      }
      return { hit, done: hit + (kind === 'fear' ? 1.1 : kind === 'root' ? 1.2 : kind === 'mark' ? 1.1 : 1.3) }
    },
    update(t, dt) {
      const over = Math.max(0, t - hit), grow = Math.min(1, t / 0.25), end = clamp((over - 0.45) / 0.7, 0, 1)
      u.uGone.value = kind === 'blind' ? end : kind === 'fear' ? clamp((over - 0.3) / 0.6, 0, 1) : kind === 'mark' ? clamp((over - 0.5) / 0.6, 0, 1) : clamp((over - 0.7) / 0.5, 0, 1)
      if (kind === 'blind') {
        const cr = rad, cloud = swell(clamp((t - 0.2) / 0.4, 0, 1)), fade = clamp((over - 0.45) / 0.8, 0, 1)
        for (let i = 0; i < 50; i++) { // lobes churning round the head
          const h1 = frac(i * 0.618), h2 = frac(i * 0.7549), h3 = frac(i * 0.5698), a = i * 2.4 + t * (1.2 + 2.4 * h1) * (i % 2 ? 1 : -1), d = cr * (0.1 + 0.8 * Math.sqrt(h2)) * (0.92 + 0.08 * Math.sin(t * 3 + i))
          pf.set(i, mouth.x + Math.cos(a) * d, mouth.y + cr * 0.7 * (h3 * 2 - 1) + 0.1 * cr * Math.sin(t * 2.6 + i * 1.9), mouth.z + Math.sin(a) * d, cr * (0.2 + 0.14 * h1) * cloud, clamp(0.15 * h3 + fade, 0, 1), 7, 1, h1 < 0.45 ? 0 : h1 < 0.75 ? 1 : 2)
        }
        for (let m = 0; m < 10; m++) { // two wings of dust beating over from the attacker
          const w = m % 2 ? 1 : -1, k = m >> 1, x = clamp((t - 0.05 * k) / 0.5, 0, 1), ex = swell(x), flap = Math.sin(t * 16 + k), sw = w * (0.15 + 1.4 * ex * (1 - ex) + 0.1 * flap)
          pf.set(50 + m, start.x + (mouth.x - start.x) * ex + way.x * sw, start.y + (mouth.y - start.y) * ex + 0.25 * flap + 0.3 * Math.sin(Math.PI * ex), start.z + (mouth.z - start.z) * ex + way.z * sw, x >= 1 ? 0 : 0.1 + 0.05 * k, 0.1 + 0.4 * ex, 7, 1, 1 + (m % 2))
        }
        for (let i = 0; i < 14; i++) { // glinting scale chips tumbling in the cloud
          const h1 = frac(i * 0.382 + 0.1), h2 = frac(i * 0.618), a = i * 1.9 + t * (1.6 + 2 * h1) * (i % 2 ? -1 : 1), d = cr * (0.2 + 0.85 * h2)
          pf.set(60 + i, mouth.x + Math.cos(a) * d, mouth.y + cr * 0.8 * Math.sin(i * 2.3 + t * (1.5 + h1)), mouth.z + Math.sin(a) * d, (0.14 * cr + 0.05) * cloud, clamp(fade + 0.2 * h2, 0, 1), 6, 0.25 + 0.75 * Math.abs(Math.cos(t * 5 + i * 1.3)), t * (3 + 2 * h1) + i)
        }
        if (t > 0.2 && over < 0.7) for (emit += dt * 60; emit > 1; emit--) kit.shard(p.set(mouth.x, mouth.y + (Math.random() - 0.5) * 0.4 * cr, mouth.z), v.set(0, 0.1 + 0.3 * Math.random(), 0), { life: 0.9, size: 0.04 * (0.6 + 0.6 * Math.random()), r: cr * (0.4 + 0.9 * Math.random()), spin: (Math.random() < 0.5 ? -1 : 1) * 5, color: pick(SCALE) })
      } else if (kind === 'mark') {
        const hang = swell(clamp((t - 0.55) / 0.35, 0, 1)), flap = Math.abs(Math.sin(t * (t < 0.85 ? 15 : 7)))
        flight(t, at)
        if (t > 0.02 && (at.x - last.x) ** 2 + (at.z - last.z) ** 2 > 1e-8) heading = Math.atan2(at.z - last.z, at.x - last.x)
        last.copy(at)
        pf.set(0, at.x, at.y, at.z, (span / 2.28) * (0.6 + 0.4 * Math.min(1, t / 0.2)), u.uGone.value, 3, 0.6 + 0.4 * flap, heading)
        pf.set(1, to_.x, ringY, to_.z, 0.65 * span * hang, u.uGone.value, 5, 0.55, 1.2 * t)
        if (over < 0.8) for (emit += dt * 45; emit > 1; emit--) kit.shard(p.set(at.x + (Math.random() - 0.5) * 0.15, at.y - 0.05, at.z + (Math.random() - 0.5) * 0.15), v.set(0, -0.3, 0), { life: 0.5, size: 0.035 + 0.02 * Math.random(), g: 1, color: pick(AIR) })
      } else if (kind === 'root') {
        u.uAlong.value = 1.1 * clamp(t / (hit + 0.25), 0, 1)
        u.uWidth.value = width * grow
        const pull = clamp(t / hit, 0, 1), fade = clamp((over - 0.2) / 0.6, 0, 1)
        for (let i = 0; i < 10; i++) {
          const a = i * 0.628 + t * 2.4, d = rad * (2.6 - 1.7 * pull) * (0.8 + 0.4 * frac(i * 0.37))
          pf.set(i, to_.x + Math.cos(a) * d, to_.y + to_.aloft + 0.05 + 0.08 * frac(i * 0.61), to_.z + Math.sin(a) * d, rad * 0.32 * (0.7 + 0.5 * frac(i * 0.83)), clamp(0.2 * frac(i * 0.5) + fade, 0, 1), 0, 0.45, i % 3 === 0 ? 1 : 0)
        }
        if (over < 0.6) for (emit += dt * 20; emit > 1; emit--) kit.shard(p.set(to_.x, to_.y + 0.05, to_.z), v.set(0, 0.5 + Math.random(), 0), { life: 0.8, size: 0.035 * (0.5 + big), r: rad * (0.9 + 0.8 * Math.random()), spin: 4, color: Math.random() < 0.5 ? pick(DUST) : pick(LEAF) })
      } else {
        const f = (reachM / hit) * t
        for (let i = 0; i < 4; i++) { // crescents spaced along the path, growing; past the target they slow and break
          let s = f - i * gap
          if (s > reachM) s = reachM + 0.7 * (s - reachM)
          if (s <= 0.02) { pf.set(i, 0, 0, 0, 0); continue }
          const r = rc * (0.25 + 0.75 * clamp(s / reachM, 0, 1)), near = clamp(1.2 - Math.abs(s - reachM) / (0.5 * reachM), 0, 1)
          pf.set(i, mouth.x + way.x * s, mouth.y + way.y * s + 0.04 * r * Math.sin(t * 28 + i * 2) * near, mouth.z + way.z * s, r, u.uGone.value, 4, 1, i % 2)
        }
        if (!broke && t >= hit) {
          broke = true
          for (let i = 0; i < 28; i++) {
            const a = Math.random() * 6.283, o = 1 + 2 * Math.random()
            kit.shard(p.copy(to_.heart), v.set(way.x * 1.5 + Math.cos(a) * o * 0.5, Math.sin(a) * o + 0.5, way.z * 1.5 + Math.sin(a) * o * 0.5), { g: 2, life: 0.5 + 0.4 * Math.random(), size: 0.04 + 0.03 * Math.random(), color: pick(AIR) })
          }
        }
      }
      return t < hit + (kind === 'fear' ? 1.1 : kind === 'root' ? 1.2 : kind === 'mark' ? 1.1 : 1.3)
    },
  }
}

// Ward: shield is a spinning drum of five broad bands that closes round the caster and holds; heal is an open spiral of a few thin ribbons rising through it with petals and seeds.
function ward(kit) {
  const { u, mesh, reset } = ribbons(kit, 'wind-ward'), p = new THREE.Vector3(), v = new THREE.Vector3(), heart = new THREE.Vector3()
  let kind, hit, rad, width, emit, who, rise
  return {
    meshes: [mesh],
    sounds: ['windWall', null],
    play({ move, to }) {
      kind = move.effect
      if (kind !== 'shield' && kind !== 'heal') throw new Error(`Wind ward: no ${kind}`)
      who = to; emit = 0; hit = 0.55
      if (kind === 'shield') {
        heart.copy(to.heart)
        rad = 0.45 * Math.max(to.size, 0.5 * to.tall) + 0.25; width = 0.02 + 0.085 * to.tall
        reset({ uMode: 2, uShare: 0.125, uRad: rad, uRings: 5, uArcs: 5, uHigh: 0, uTurns: 0.92, uSpin: 3.2, uWidth: width, uByRing: 1, uStack: 1.1 * to.tall, uLift: -0.02, uDrum: 2 }, TEAL)
        u.uOrigin.value.set(to.x, to.y + to.aloft, to.z)
        this.sounds = ['windWall', null]
      } else {
        rad = 0.3 * to.size + 0.3; width = 0.035 + 0.02 * rad; rise = to.tall * 1.5 + 0.6
        reset({ uMode: 2, uShare: 0.065, uRad: rad, uArcs: 3, uHigh: rise, uLift: -0.1, uTurns: 1.1, uSpin: 1.2, uWidth: width }, GREEN)
        u.uOrigin.value.set(to.x, to.y + to.aloft, to.z)
        this.sounds = ['windFresh', null]
      }
      return { hit, done: hit + (kind === 'shield' ? 1.0 : 1.5) }
    },
    update(t, dt) {
      if (kind === 'shield') {
        const e = clamp(t / 0.55, 0, 1), gone = clamp((t - 1.05) / 0.5, 0, 1)
        u.uGone.value = gone
        u.uRad.value = rad * (1 + 1.2 * (1 - e) ** 3) * (1 + 0.4 * gone)
        u.uWidth.value = width * Math.min(1, t / 0.2)
        if (t < 1.1) for (emit += dt * 30; emit > 1; emit--) kit.shard(p.set(heart.x, heart.y + (Math.random() - 0.5) * who.tall, heart.z), v.set(0, 0, 0), { life: 0.9, size: 0.04 + 0.03 * rad, r: rad * (0.8 + 0.3 * Math.random()), spin: (Math.random() < 0.5 ? -1 : 1) * (3 + 2 * Math.random()), color: Math.random() < 0.5 ? pick(AIR) : pick(LEAF) })
        return t < 1.55
      }
      const grow = swell(clamp(t / 0.7, 0, 1)), gone = clamp((t - 1.2) / 0.8, 0, 1)
      u.uHigh.value = rise * grow
      u.uLift.value = -0.1 + 0.5 * gone
      u.uGone.value = gone
      u.uWidth.value = width * Math.min(1, t / 0.25)
      if (t < 1.4) for (emit += dt * 22; emit > 1; emit--) {
        const a = Math.random() * 6.283, r = rad * (0.3 + 1.0 * Math.random())
        kit.shard(p.set(who.x + Math.cos(a) * r, who.y + who.aloft + 0.05 + Math.random() * 0.3 * rise, who.z + Math.sin(a) * r), v.set(0, 0.5 + 0.7 * Math.random(), 0), { life: 1.2, size: 0.035 + 0.03 * Math.random(), spin: 2, r: 0.12 * Math.random(), color: pick(PETAL) })
      }
      return t < 2.05
    },
  }
}

export const sounds = {
  windGale: [1.5, () => { const n = hiss(), lo = hiss(), w = tone(); return (t) => { const e = Math.min(1, t / 0.9) ** 1.7 * Math.min(1, (1.5 - t) / 0.35), f = 300 + 2400 * Math.min(1, t) ** 1.5; return e * (0.55 * n(f) * (0.75 + 0.25 * Math.sin(t * 17)) + 0.5 * lo(170) + 0.1 * w(f * 1.3 + 60 * Math.sin(t * 9))) } }],
  windSwoop: [1.0, () => { const n = hiss(), w = tone(); return (t) => { const e = bell(t, 0.5, 0.3) * Math.min(1, (1 - t) * 8), f = 1100 * Math.exp(-t * 1.3) + 250; return e * (0.5 * n(f * 2.2) + 0.25 * w(f)) } }],
  windTwist: [1.9, () => { const n = hiss(), lo = hiss(), w = tone(); return (t) => { const e = Math.min(1, t / 1.0) ** 1.5 * Math.min(1, (1.9 - t) / 0.4); return e * (0.5 * n(250 + 700 * t) * (0.6 + 0.4 * Math.sin(t * 31)) + 0.7 * lo(120 + 30 * Math.sin(t * 5)) + 0.18 * w(170 + 60 * t + 12 * Math.sin(t * 6))) } }],
  windBuffet: [1.2, () => { const n = hiss(), lo = hiss(), leaf = hiss(); let tick = 0; return (t) => { if (Math.random() < 30 / RATE) tick = 1; tick *= 0.998; return Math.min(1, t * 80) * (0.8 * n(4500 * Math.exp(-t * 3) + 300) * Math.exp(-t * 3) + 0.9 * lo(110) * Math.exp(-t * 7) + 0.3 * tick * leaf(5000) * (1 - t / 1.2)) } }],
  windDust: [1.5, () => { const n = hiss(), g = hiss(); return (t) => bell(t, 0.55, 0.4) * Math.min(1, (1.5 - t) * 6) * (0.45 * n(1400 + 1400 * Math.sin(t * 5)) + 0.4 * g(6500) * (0.6 + 0.4 * Math.sin(t * 54))) }],
  windScout: [1.2, () => { const n = hiss(), w = tone(); const chirp = (t, at) => { const x = t - at; return x < 0 || x > 0.22 ? 0 : Math.sin(Math.PI * x / 0.22) * w(1300 + 1700 * x / 0.22) }; return (t) => 0.35 * (chirp(t, 0.1) + chirp(t, 0.38)) + 0.25 * bell(t, 0.5, 0.45) * n(2200) * Math.min(1, (1.2 - t) * 5) }],
  windSpiral: [1.6, () => { const n = hiss(), w = tone(); return (t) => { const e = Math.min(1, t / 0.9) * Math.min(1, (1.6 - t) / 0.3); return e * (0.55 * n(500 + 1500 * t) + 0.16 * w(380 + 700 * t * t + 20 * Math.sin(t * 20))) } }],
  windScreech: [1.4, () => { const w = tone(), h = tone(), n = hiss(); return (t) => { const e = Math.min(1, t * 20) * Math.min(1, (1.4 - t) / 0.35) * (0.55 + 0.45 * bell(t, 0.5, 0.5)), f = 2300 + 500 * Math.sin(t * 14) + 500 * t; return e * (0.3 * w(f) + 0.14 * h(f * 2.01) + 0.25 * n(5200)) } }],
  windWall: [1.7, () => { const n = hiss(), lo = tone(); return (t) => { const e = bell(t, 0.55, 0.45) * Math.min(1, (1.7 - t) * 5); return e * (0.6 * n(400 + 1400 * bell(t, 0.5, 0.4)) * (0.75 + 0.25 * Math.sin(t * 11)) + 0.22 * lo(110 + 20 * t)) } }],
  windFresh: [1.9, () => { const n = hiss(), a = tone(), b = tone(); return (t) => { const e = bell(t, 0.8, 0.55) * Math.min(1, (1.9 - t) * 4); return e * 0.5 * n(1500 + 800 * Math.sin(t * 3)) + 0.12 * bell(t, 0.5, 0.2) * a(660) + 0.1 * bell(t, 0.85, 0.25) * b(880) } }],
}

export default (kit) => ({ strike: strike(kit), hinder: hinder(kit), ward: ward(kit) })
