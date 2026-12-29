// The surface of v19's water, after Aurora's src/v2/render/mirror-water.js: crisp ripples near, a matte gleam far off, over a clear picture of the baked skyline (skyline.js, scripts/v19-skyline.mjs). Opaque, and it captures nothing as you play. What it reflects and why: design/pocket/24-terrain-v18.md, Water.
import THREE from '../three-instance.js'
import { FAR, sheetAt, unpackSkyline } from './skyline.js'
import { MURK } from './bed.js'

// The wave tile: texels, noise cells, mip levels.
const N = 128, CELLS = 8, LEVELS = 8
// Two broad swells, then three fine waves drawn only near. Metres, slope, metres a second, degrees.
const WAVES = [
  { wavelength: 52, slope: 0.055, speed: 6.75, rotate: 13, heading: 17, offset: [148.2, 402.7] },
  { wavelength: 21, slope: 0.05, speed: 21, rotate: 41, heading: 74, offset: [317.4, -88.1] },
  { wavelength: 7.5, slope: 0.052, speed: 12, rotate: 97, heading: 131, offset: [-604.9, 251.3], fine: true },
  { wavelength: 2.6, slope: 0.042, speed: 7, rotate: 152, heading: 168, offset: [72.6, 933.8], fine: true },
  { wavelength: 0.65, slope: 0.03, speed: 3.5, rotate: 206, heading: 214, offset: [-441.5, -170.2], fine: true },
]
// Each water's own colour (linear), its waves' height and speed against the sea's, how much it mirrors looking straight down, what it leaves of the sky's colour, and, on water that runs downhill, how fast it runs (m/s), how its waves are drawn out across and along it, and how white it is.
const KINDS = {
  sea: { tint: [0.009, 0.045, 0.062], wave: 1, pace: 1, mirror: 0.6, sky: [0.54, 0.66, 0.85] },
  swamp: { tint: [0.012, 0.024, 0.009], wave: 0.22, pace: 0.25, mirror: 0.35, sky: [0.32, 0.44, 0.42] },
  river: { tint: [0.01, 0.045, 0.048], wave: 1.7, pace: 1.6, mirror: 0.45, sky: [0.5, 0.64, 0.78], run: 2.2, draw: [1, 0.55] },
  fall: { tint: [0.05, 0.12, 0.13], wave: 1, pace: 2, mirror: 0.2, sky: [0.5, 0.64, 0.78], run: 11, draw: [6, 0.6], white: 1 },
  lip: { tint: [0.01, 0.045, 0.048], wave: 1.7, pace: 2, mirror: 0.45, sky: [0.5, 0.64, 0.78], run: 11, draw: [6, 0.6] }, // the river's look on the fall's run: across a lip only the look blends, as waves drawn out and run unlike at a triangle's corners would shear
  brink: { tint: [0.025, 0.075, 0.08], wave: 1.4, pace: 2, mirror: 0.35, sky: [0.5, 0.64, 0.78], run: 11, draw: [6, 0.6], white: 0.35 }, // between a fall's two rounded rows, part way from lip to fall
  lake: { tint: [0.008, 0.04, 0.045], wave: 0.45, pace: 0.5, mirror: 0.6, sky: [0.5, 0.64, 0.78] },
}
const INLAND = ['swamp', 'lake', 'river', 'fall', 'lip', 'brink']
// On running water: each wave's drift across and along it, against its kind's own.
const DOWN = [[0.05, 0.8], [-0.07, 1], [0.1, 1.15], [-0.12, 0.9], [0.08, 1.3]]

/** One tile of gradient noise: d/dx, d/dy and their squared length, with exact box-averaged mips. */
function bakeWave() {
  let seed = 90210
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const dirs = Array.from({ length: CELLS * CELLS }, () => { const a = rnd() * 2 * Math.PI; return [Math.cos(a), Math.sin(a)] })
  const at = (i, j) => dirs[(j % CELLS) * CELLS + (i % CELLS)]
  let cur = new Float32Array(N * N * 4), msq = 0
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const px = ((x + 0.5) * CELLS) / N, py = ((y + 0.5) * CELLS) / N, i = Math.floor(px), j = Math.floor(py), f = px - i, g = py - j
    const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10), slope = (t) => 30 * t * t * (t * (t - 2) + 1)
    const u = fade(f), v = fade(g), a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1)
    const va = a[0] * f + a[1] * g, vb = b[0] * (f - 1) + b[1] * g, vc = c[0] * f + c[1] * (g - 1), vd = d[0] * (f - 1) + d[1] * (g - 1), k3 = va - vb - vc + vd
    const mix = (k) => a[k] + u * (b[k] - a[k]) + v * (c[k] - a[k]) + u * v * (a[k] - b[k] - c[k] + d[k])
    const dx = mix(0) + slope(f) * (vb - va + k3 * v), dy = mix(1) + slope(g) * (vc - va + k3 * u)
    cur.set([dx, dy, dx * dx + dy * dy, 1], (y * N + x) * 4)
    msq += (dx * dx + dy * dy) / (N * N)
  }
  const levels = [cur]
  for (let l = 1; l < LEVELS; l++) {
    const w = N >> l, p = w * 2, next = new Float32Array(w * w * 4)
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) for (let k = 0; k < 4; k++) { const o = (2 * y * p + 2 * x) * 4 + k; next[(y * w + x) * 4 + k] = 0.25 * (cur[o] + cur[o + 4] + cur[o + p * 4] + cur[o + p * 4 + 4]) }
    levels.push(next)
    cur = next
  }
  const half = (f) => Uint16Array.from(f, (v) => THREE.DataUtils.toHalfFloat(v)), tex = new THREE.DataTexture(half(levels[0]), N, N, THREE.RGBAFormat, THREE.HalfFloatType)
  tex.mipmaps = levels.map((d, l) => ({ data: half(d), width: N >> l, height: N >> l }))
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter
  tex.generateMipmaps = false; tex.needsUpdate = true
  return { tex, msq }
}

const WAVE = bakeWave(), F = (v) => v.toFixed(6), power = (fine) => F(WAVE.msq * WAVES.filter((l) => !!l.fine === fine).reduce((t, l) => t + l.slope ** 2, 0))
/** One wave: its mean slope at the pixel's own size goes to g, and what the pixel cannot resolve to var. On a river p is metres across and along it, and every wave runs down it, each at a pace and a slant of its own. */
const layer = ({ wavelength, slope, rotate, offset, heading, speed, fine }, k) => {
  const th = (rotate * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th), hd = (heading * Math.PI) / 180
  return `
      q = (p - WAY(vec2(${F(Math.sin(hd) * speed)}, ${F(-Math.cos(hd) * speed)}), vec2(${F(DOWN[k][0])}, ${F(DOWN[k][1])})) * drift) * ${F(1 / wavelength)};
      q = mat2(${F(c)}, ${F(s)}, ${F(-s)}, ${F(c)}) * q + vec2(${F(offset[0])}, ${F(offset[1])})${fine ? ' + w * 0.6' : ''};
      n = textureLod(uWave, q * ${F(1 / CELLS)}, lod - ${F(Math.log2((wavelength * CELLS) / N))}).rgb;
      ${k === 0 ? 'w = n.xy;' : k > 2 ? `streak += ${k === 3 ? 'n.x' : '0.7 * n.y'};` : ''}
      a = ${F(slope)} * uStir.x * ${fine ? 'fine' : 'swell'};
      g += a * vec2(${F(c)} * n.x + ${F(s)} * n.y, ${F(-s)} * n.x + ${F(c)} * n.y);
      var += a * a * max(n.z - dot(n.xy, n.xy), 0.0);`
}

const FRAGMENT = /* glsl */ `
  precision highp sampler3D;
  varying vec3 vPos;
  #ifdef INLAND
  varying vec4 vFlow; // metres across and along the water, drawn out as its kind has it, and the way downstream (x, z)
  varying vec4 vBody, vLeft; // its kind's colour and how much it mirrors; what it leaves of the sky's colour, and how white it is
  varying vec3 vStir; // its waves' height, their speed, and 1 where they run downstream
  #define uBody vBody.rgb
  #define uMirror vBody.a
  #define uSkyTint vLeft.rgb
  #define uStir vStir
  #define WAY(sea, down) (vStir.z > 0.5 ? down : sea)
  #else
  uniform vec3 uBody, uSkyTint;
  uniform vec2 uStir;
  uniform float uMirror;
  #define WAY(sea, down) (sea)
  #endif
  varying vec4 vSky; // where in the volumes this water looks (near x, y, far x, y); x -1 on the sea, which works its own out by pixel, and -2 where nothing is baked
  uniform vec3 uSun, uZenith, uHorizon, uHaze;
  uniform float uTime, uUnder; // uUnder: 1 while the eye is under water
  uniform sampler2D uWave;
  uniform sampler3D uSkyNear, uSkyFar;
  uniform vec4 uSeaNear, uSeaNearIn, uSeaFar, uSeaFarIn;
  // Metres: the ripples are drawn in full up to CRISP and gone by MATTE; the reflected land is steady from CLEAR on.
  const float CRISP = 40.0, MATTE = 400.0, CLEAR = 110.0;
  // Slope variance the far water gains, the share of its swell it loses, and how much of the roughness blurs the far picture of land and sky.
  const float ROUGH = 0.035, EVEN = 0.6, BLUR = 0.05, GAIN = 1.5;
  // Metres off over which the sea melts into the sky behind it, done before the sheet's rim.
  const float MELT = 5000.0, MELTED = 7800.0; const vec2 AURORA_MELT = vec2(1200.0, 5000.0); // metres over which the sea melts into the sky, and through Aurora's air, whose far sea is darker than its sky

  void skylineAt(vec2 d, out vec4 near, out vec4 far) {
    float s = d.x / (abs(d.x) + abs(d.y) + 1e-5), az = d.y >= 0.0 ? 0.25 - 0.25 * s : 0.75 + 0.25 * s;
    vec4 uv = vSky;
    if (uv.x < -0.5) uv = vec4(clamp(vPos.xz * uSeaNear.xz + uSeaNear.yw, uSeaNearIn.xz, uSeaNearIn.yw), clamp(vPos.xz * uSeaFar.xz + uSeaFar.yw, uSeaFarIn.xz, uSeaFarIn.yw));
    near = textureLod(uSkyNear, vec3(uv.xy, az), 0.0);
    far = textureLod(uSkyFar, vec3(uv.zw, az), 0.0);
  }
  // The land along unit direction dir (dir.y >= 0) as seen from this patch of water: lit colour, and coverage 0 to 1. soft widens the skyline's edge, in sine of elevation.
  vec4 landAlong(vec3 dir, float soft) {
    if (vSky.x < -1.5) return vec4(0.0);
    vec4 n, t;
    skylineAt(dir.xz, n, t);
    n *= n;
    float sine = t.a * t.a, away = ${FAR.toFixed(1)} * t.b * t.b * (0.75 + 0.5 * min(dir.y / (sine + 1e-4), 1.0));
    // Far blue follows from red over green: low for leaf and grass, level with green for rock and snow, lower again for sand.
    vec3 rgb = t.rgr * t.rgr;
    float rg = rgb.r / max(rgb.g, 1e-4);
    rgb.b = rgb.g * max(0.33 + 0.6 * smoothstep(0.7, 1.0, rg) - 1.8 * max(rg - 1.03, 0.0), 0.35);
    vec3 light = vec3(0.3, 0.36, 0.5) + vec3(1.0, 0.9, 0.72) * 1.1 * (0.6 - 0.4 * dot(dir.xz, normalize(uSun.xz)));
    float far = 1.0 - smoothstep(sine - 0.003 - soft, sine + 0.003 + soft, dir.y), near = 1.0 - smoothstep(n.a - 0.015 - soft, n.a + 0.015 + soft, dir.y);
    rgb = uAurora.x > 0.0 ? untone(aurora(tone(rgb * light), away, uAuroraNear)) : haze(rgb * light, vPos + dir * away, vPos, uHaze);
    return vec4(mix(rgb, n.rgb * light, near), max(far, near));
  }
  // How much of the sun this patch of water sees over the land and the trees, 0 to 1.
  float sunSeen() {
    if (vSky.x < -1.5) return 1.0;
    vec4 n, t;
    skylineAt(uSun.xz, n, t);
    float top = max(n.a * n.a, t.a * t.a);
    return smoothstep(top - 0.012, top + 0.02, uSun.y);
  }
  // The sky with the sun's wide glow and without its disc, which lobe() draws.
  vec3 skyAlong(vec3 d) { vec3 c = skyColor(d, vec3(0.0), uZenith, uHorizon) + vec3(0.25, 0.215, 0.15) * pow(max(dot(d, uSun), 0.0), 8.0); return uAurora.x > 0.0 ? untone(finishSky(c, d)) : c; }
  // The sun's GGX lobe on the mean normal, with Schlick Fresnel on the half vector.
  float lobe(vec3 L, vec3 V, vec3 N, float nv, float a2) {
    vec3 H = normalize(L + V);
    float nh = max(dot(N, H), 0.0), d = nh * nh * (a2 - 1.0) + 1.0, x = 1.0 - clamp(dot(L, H), 0.0, 1.0), x2 = x * x;
    return a2 / (3.14159 * d * d) * (0.02 + 0.98 * x2 * x2 * x) * 0.25 / max(nv, 0.12);
  }

  // The surface from below, along the eye's ray V: land and sky where they stand when seen from above, bent sideways by the waves, and towards the horizon a mirror of the depths, lit by the sky. Real refraction would lift the horizon to 41 degrees. RIM: the sines of elevation the mirror fades out between; WOBBLE: how far the waves bend it.
  const vec2 RIM = vec2(0.02, 0.16);
  const float WOBBLE = 1.0;
  vec3 ceiling(vec3 V, vec2 g, float var) {
    vec3 b = normalize(V - vec3(g.x, 0.0, g.y) * WOBBLE);
    vec4 land = landAlong(b, 0.4 * sqrt(var));
    vec3 above = 0.6 * (mix(skyAlong(b), land.rgb, land.a) + vec3(1.0, 0.94, 0.82) * 2.5 * pow(max(dot(b, uSun), 0.0), 350.0) * sunSeen());
    vec3 sheen = mix(murk(vec3(b.x, -b.y, b.z)), 0.3 * (uZenith + uHorizon), 0.25) * mix(1.0, 1.4, clamp(0.5 - dot(g, V.xz) * 6.0, 0.0, 1.0));
    return mix(sheen, mix(above, sheen, 0.18), smoothstep(RIM.x, RIM.y, b.y));
  }

  void main() {
    vec3 toEye = cameraPosition - vPos;
    float dist = length(toEye);
    vec3 V = toEye / dist;
    #ifdef INLAND
    vec2 p = vFlow.xy;
    #else
    vec2 p = vPos.xz;
    #endif
    vec2 px = dFdx(p), py = dFdy(p);
    float matte = smoothstep(CRISP, MATTE, dist);
    // The pixel's size on the water as a mip level: the mean of its two sides, or grazing water blurs along its short one.
    float lod = 0.5 * log2(abs(px.x * py.y - px.y * py.x) + 1e-9), drift = 0.5 * uTime * uStir.y;

    vec2 g = vec2(0.0), w = vec2(0.0), q;
    vec3 n;
    float a, still = uStir.x * uStir.x, var = ROUGH * matte * uStir.x, swell = 1.0 - EVEN * matte, fine = 1.0 - matte, streak = 0.0;
    var += still * (${power(false)} * (1.0 - swell * swell) + ${power(true)} * (1.0 - fine * fine));
    ${WAVES.map((l, k) => (l.fine ? '' : layer(l, k))).join('')}
    if (fine > 0.004) {
      ${WAVES.map((l, k) => (l.fine ? layer(l, k) : '')).join('')}
    }

    #ifdef INLAND
    g = g.y * vFlow.zw + g.x * vec2(-vFlow.w, vFlow.z);
    #endif
    vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
    float nv = max(dot(N, V), 0.02);
    // The sun takes all of the roughness; the picture of land and sky only BLUR of it from CLEAR metres on, or a far hill smears away.
    float calm = smoothstep(0.5 * CRISP, CLEAR, dist), seen = var * mix(1.0, BLUR, calm);
    vec2 gr = g * mix(1.0, 0.15 + 0.85 * BLUR, calm);
    vec3 R = reflect(-V, normalize(vec3(-gr.x, 1.0, -gr.y)));
    // Rough water's mean reflected ray rises, and the skyline's edge smears.
    R.y = sqrt(R.y * R.y + 0.3 * seen);
    R = normalize(R);
    vec4 land = landAlong(R, 0.4 * sqrt(seen));
    vec3 refl = mix(skyAlong(R) * uSkyTint, land.rgb, land.a);
    refl += vec3(1.0, 0.94, 0.82) * (lobe(uSun, V, N, nv, var + 0.0004) * GAIN * sunSeen());

    float x = 1.0 - nv, x2 = x * x;
    #ifdef INLAND
    float mirror = uMirror + 1.4 * vLeft.a * (1.0 - vLeft.a);
    #else
    float mirror = uMirror;
    #endif
    vec3 c = gl_FrontFacing ? mix(uBody, refl, mix(mirror, 1.0, x2 * x2 * x / (1.0 + 10.0 * var))) : ceiling(-V, g, var);
    #ifdef INLAND
    // A fall is white, streaked by the waves already read. The white comes in evenly down its two rounded rows, over water that mirrors strongly.
    c = mix(c, vec3(0.62, 0.7, 0.74), clamp(vLeft.a * (0.62 + 0.3 * streak), 0.0, 1.0));
    #endif
    c = uUnder > 0.5 ? tone(sunk(c, -toEye)) : finish(c, vPos, cameraPosition, uHaze, 1.0 / gl_FragCoord.w);
    vec2 melt = uAurora.x > 0.0 ? AURORA_MELT : vec2(MELT, MELTED);
    if (dist > melt.x && uUnder < 0.5) c = mix(c, finishSky(skyColor(-V, uSun, uZenith, uHorizon), -V), smoothstep(melt.x, melt.y, dist));
    gl_FragColor = vec4(c, 1.0);
  }
`

function volume(data, { W, H, D }) {
  const t = new THREE.Data3DTexture(data, W, H, D)
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter
  t.wrapR = THREE.RepeatWrapping // depth is the compass
  t.unpackAlignment = 1; t.needsUpdate = true
  return t
}

/**
 * The island's water, in two draws: `sea` and `inland` are the materials, `join(runs)` the one geometry of all that lies inland, and `uTime` runs the waves, in seconds.
 * dive(under) shows both from below too, or not: dry, the backs of a river's edges would show where they stand out of its banks.
 * sky: the viewer's uSun, uZenith, uHorizon, uHaze and uUnder. glsl: its skyColor, haze, tone, untone, aurora, finish and finishSky.
 */
export async function makeWater({ sky, glsl, url = '/world-v19/skyline.bin' }) {
  const r = await fetch(url)
  if (!r.ok || (r.headers.get('content-type') ?? '').startsWith('text/html')) throw new Error(`no ${url}. Bake it: node scripts/v19-skyline.mjs [pack prefix]`)
  const { header, near, far } = await unpackSkyline(await r.arrayBuffer()), v4 = (a, i) => ({ value: new THREE.Vector4().fromArray(a, i) }), uTime = { value: 0 }
  const shared = { ...sky, uTime, uWave: { value: WAVE.tex }, uSkyNear: { value: volume(near, header.near) }, uSkyFar: { value: volume(far, header.far) }, uSeaNear: v4(header.sea.near, 0), uSeaNearIn: v4(header.sea.near, 4), uSeaFar: v4(header.sea.far, 0), uSeaFarIn: v4(header.sea.far, 4) }
  const material = (name, uniforms, defines, vertexShader) => new THREE.ShaderMaterial({ name, defines, uniforms: { ...shared, ...uniforms }, vertexShader, fragmentShader: glsl + MURK + FRAGMENT })
  const { tint, wave, pace, mirror, sky: left } = KINDS.sea
  const sea = material('water-sea', { uBody: { value: new THREE.Vector3(...tint) }, uSkyTint: { value: new THREE.Vector3(...left) }, uStir: { value: new THREE.Vector2(wave, pace) }, uMirror: { value: mirror } }, {}, /* glsl */ `
    varying vec3 vPos; varying vec4 vSky;
    void main() { vPos = (modelMatrix * vec4(position, 1.0)).xyz; vSky = vec4(-1.0); gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0); }`)
  const row = (f) => INLAND.map((k) => new THREE.Vector4(...f(KINDS[k])))
  const inland = material('water-inland', { uKindBody: { value: row((k) => [...k.tint, k.mirror]) }, uKindLeft: { value: row((k) => [...k.sky, k.white ?? 0]) }, uKindStir: { value: row((k) => [k.wave, k.run ? 2 * k.run * k.draw[1] : k.pace, k.run ? 1 : 0, 0]) } }, { INLAND: '' }, /* glsl */ `
    attribute vec4 aSky, aFlow; attribute float aKind;
    uniform vec4 uKindBody[${INLAND.length}], uKindLeft[${INLAND.length}], uKindStir[${INLAND.length}];
    varying vec3 vPos, vStir; varying vec4 vSky, vFlow, vBody, vLeft;
    void main() { int k = int(aKind + 0.5); vPos = position; vSky = aSky; vFlow = aFlow; vBody = uKindBody[k]; vLeft = uKindLeft[k]; vStir = uKindStir[k].xyz; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`)

  /** One geometry of all the inland water given, so it is one draw: runs of { kind, pos: x, y, z by vertex, flow: metres across and along and the way downstream by vertex, or null on still water }. */
  function join(runs) {
    const n = runs.reduce((s, r) => s + r.pos.length / 3, 0), pos = new Float32Array(n * 3), flow = new Float32Array(n * 4), kind = new Uint8Array(n), out = new Float32Array(n * 4).fill(-2)
    let at = 0, lost = 0
    // Where a lip's lower corners are, which the fall under it shares.
    const brink = new Set(), spot = (r, i) => `${r.pos[i * 3].toFixed(2)},${r.pos[i * 3 + 1].toFixed(2)},${r.pos[i * 3 + 2].toFixed(2)}`
    for (const r of runs) if (r.kind === 'lip') for (let i = 0; i < r.pos.length / 3; i++) { const t = (i - (i % 3)) * 3, ys = [r.pos[t + 1], r.pos[t + 4], r.pos[t + 7]]; if (2 * r.pos[i * 3 + 1] < Math.min(...ys) + Math.max(...ys)) brink.add(spot(r, i)) }
    for (const r of runs) {
      const k = INLAND.indexOf(r.kind), m = r.pos.length / 3, [across, along] = KINDS[r.kind]?.draw ?? [1, 1]
      if (k < 0) throw new Error(`water.js: no inland water of kind ${r.kind}`)
      if (!!r.flow !== !!KINDS[r.kind].run) throw new Error(`water.js: a ${r.kind} ${r.flow ? 'with' : 'without'} a flow`)
      pos.set(r.pos, at * 3); kind.fill(k, at, at + m)
      if (r.kind === 'lip' || r.kind === 'fall') for (let i = 0; i < m; i++) if (brink.has(spot(r, i))) kind[at + i] = INLAND.indexOf('brink')
      for (let i = 0; i < m; i++) flow.set(r.flow ? [r.flow[i * 4] * across, r.flow[i * 4 + 1] * along, r.flow[i * 4 + 2], r.flow[i * 4 + 3]] : [-r.pos[i * 3], r.pos[i * 3 + 2], 0, 1], (at + i) * 4)
      at += m
    }
    // Three vertices at a time, as a triangle lies on one sheet.
    for (let i = 0; i < n; i += 3) {
      const mid = (a) => (pos[i * 3 + a] + pos[i * 3 + 3 + a] + pos[i * 3 + 6 + a]) / 3, s = sheetAt(header, mid(0), mid(1), mid(2))
      if (!s) { lost++; continue }
      for (let v = i; v < i + 3; v++) [s.near, s.far].forEach((t, k) => { out[v * 4 + 2 * k] = Math.min(Math.max(pos[v * 3] * t[0] + t[1], t[4]), t[5]); out[v * 4 + 2 * k + 1] = Math.min(Math.max(pos[v * 3 + 2] * t[2] + t[3], t[6]), t[7]) })
    }
    if (lost) console.warn(`water.js: ${lost} triangles of water are not in ${url}, and reflect no land. Bake it again: node scripts/v19-skyline.mjs [pack prefix]`)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aFlow', new THREE.BufferAttribute(flow, 4)); g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1)); g.setAttribute('aSky', new THREE.BufferAttribute(out, 4))
    return g
  }
  const dive = (under) => { sea.side = inland.side = under ? THREE.DoubleSide : THREE.FrontSide }
  return { sea, inland, join, uTime, dive }
}
