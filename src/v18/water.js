// The surface of v18's water, after Aurora's src/v2/render/mirror-water.js: crisp ripples near, a matte gleam far off, over a clear picture of the baked skyline (skyline.js, scripts/v18-skyline.mjs). Opaque, and it captures nothing as you play. What it reflects and why: design/pocket/24-terrain-v18.md, Water.
import THREE from '../three-instance.js'
import { FAR, sheetAt, unpackSkyline } from './skyline.js'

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
// Each water's own colour (linear), its waves' height and speed against the sea's, how much it mirrors looking straight down, what it leaves of the sky's colour, and, on water that runs downhill, how white it breaks where it is steep.
const KINDS = {
  sea: { tint: [0.009, 0.045, 0.062], wave: 1, pace: 1, mirror: 0.6, sky: [0.54, 0.66, 0.85] },
  swamp: { tint: [0.012, 0.024, 0.009], wave: 0.22, pace: 0.25, mirror: 0.35, sky: [0.32, 0.44, 0.42] },
  river: { tint: [0.01, 0.045, 0.048], wave: 0.8, pace: 1.6, mirror: 0.45, sky: [0.5, 0.64, 0.78], foam: 0.75 },
  fall: { tint: [0.05, 0.12, 0.13], wave: 1, pace: 2, mirror: 0.2, sky: [0.5, 0.64, 0.78], foam: 1 },
  lake: { tint: [0.008, 0.04, 0.045], wave: 0.45, pace: 0.5, mirror: 0.6, sky: [0.5, 0.64, 0.78] },
}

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
/** One wave: its mean slope at the pixel's own size goes to g, and what the pixel cannot resolve to var. */
const layer = ({ wavelength, slope, rotate, offset, heading, speed, fine }, k) => {
  const th = (rotate * Math.PI) / 180, c = Math.cos(th), s = Math.sin(th), hd = (heading * Math.PI) / 180
  return `
      q = (p - vec2(${F(Math.sin(hd) * speed)}, ${F(-Math.cos(hd) * speed)}) * drift) * ${F(1 / wavelength)};
      q = mat2(${F(c)}, ${F(s)}, ${F(-s)}, ${F(c)}) * q + vec2(${F(offset[0])}, ${F(offset[1])})${fine ? ' + w * 0.6' : ''};
      n = textureLod(uWave, q * ${F(1 / CELLS)}, lod - ${F(Math.log2((wavelength * CELLS) / N))}).rgb;
      ${k === 0 ? 'w = n.xy;' : ''}
      a = ${F(slope)} * uStir.x * ${fine ? 'fine' : 'swell'};
      g += a * vec2(${F(c)} * n.x + ${F(s)} * n.y, ${F(-s)} * n.x + ${F(c)} * n.y);
      var += a * a * max(n.z - dot(n.xy, n.xy), 0.0);`
}

const FRAGMENT = /* glsl */ `
  precision highp sampler3D;
  varying vec3 vPos;
  varying vec4 vSky; // where in the volumes this water looks (near x, y, far x, y); x -1 on the sea, which works its own out by pixel, and -2 where nothing is baked
  uniform vec3 uSun, uZenith, uHorizon, uHaze, uBody, uSkyTint;
  uniform vec2 uStir;
  uniform float uTime, uMirror;
  uniform sampler2D uWave;
  uniform sampler3D uSkyNear, uSkyFar;
  uniform vec4 uSeaNear, uSeaNearIn, uSeaFar, uSeaFarIn;
  // Metres: the ripples are drawn in full up to CRISP and gone by MATTE; the reflected land is steady from CLEAR on.
  const float CRISP = 40.0, MATTE = 400.0, CLEAR = 110.0;
  // Slope variance the far water gains, the share of its swell it loses, and how much of the roughness blurs the far picture of land and sky.
  const float ROUGH = 0.035, EVEN = 0.6, BLUR = 0.05, GAIN = 1.5;
  // Metres off over which the sea melts into the sky behind it, done before the sheet's rim.
  const float MELT = 5000.0, MELTED = 7800.0;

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
    rgb = haze(rgb * light, vPos + dir * away, vPos, uHaze);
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
  vec3 skyAlong(vec3 d) { return skyColor(d, vec3(0.0), uZenith, uHorizon) + vec3(0.25, 0.215, 0.15) * pow(max(dot(d, uSun), 0.0), 8.0); }
  // The sun's GGX lobe on the mean normal, with Schlick Fresnel on the half vector.
  float lobe(vec3 L, vec3 V, vec3 N, float nv, float a2) {
    vec3 H = normalize(L + V);
    float nh = max(dot(N, H), 0.0), d = nh * nh * (a2 - 1.0) + 1.0, x = 1.0 - clamp(dot(L, H), 0.0, 1.0), x2 = x * x;
    return a2 / (3.14159 * d * d) * (0.02 + 0.98 * x2 * x2 * x) * 0.25 / max(nv, 0.12);
  }

  void main() {
    vec3 toEye = cameraPosition - vPos;
    float dist = length(toEye);
    vec3 V = toEye / dist;
    vec2 p = vPos.xz, px = dFdx(p), py = dFdy(p);
    float matte = smoothstep(CRISP, MATTE, dist);
    // The pixel's size on the water as a mip level: the mean of its two sides, or grazing water blurs along its short one.
    float lod = 0.5 * log2(abs(px.x * py.y - px.y * py.x) + 1e-9), drift = 0.5 * uTime * uStir.y;

    vec2 g = vec2(0.0), w = vec2(0.0), q;
    vec3 n;
    float a, still = uStir.x * uStir.x, var = ROUGH * matte * uStir.x, swell = 1.0 - EVEN * matte, fine = 1.0 - matte;
    var += still * (${power(false)} * (1.0 - swell * swell) + ${power(true)} * (1.0 - fine * fine));
    ${WAVES.map((l, k) => (l.fine ? '' : layer(l, k))).join('')}
    if (fine > 0.004) {
      ${WAVES.map((l, k) => (l.fine ? layer(l, k) : '')).join('')}
    }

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
    vec3 c = mix(uBody, refl, mix(uMirror, 1.0, x2 * x2 * x / (1.0 + 10.0 * var)));
    #ifdef FOAM
    {
      float level = abs(normalize(cross(dFdx(vPos), dFdy(vPos))).y), run = uTime * 0.55, along = vPos.x * 0.21 + vPos.z * 0.17;
      float streak = textureLod(uWave, vec2(along * 1.7, vPos.y * 0.035 + run), 0.0).r + 0.7 * textureLod(uWave, vec2(along * 4.1 + 0.3, vPos.y * 0.09 + run * 1.6), 0.0).g;
      float fleck = textureLod(uWave, vPos.xz * 0.16 + vec2(run * 0.35, -run * 0.2), 0.0).r + textureLod(uWave, vPos.zx * 0.31 - run * 0.3, 0.0).g;
      float white = max(smoothstep(0.9, 0.5, level) * (0.62 + 0.3 * streak), smoothstep(0.9995, 0.985, level) * smoothstep(0.35, 0.9, fleck) * 0.6);
      c = mix(c, vec3(0.62, 0.7, 0.74), clamp(white * FOAM, 0.0, 1.0));
    }
    #endif
    c = haze(c, vPos, cameraPosition, uHaze);
    if (dist > MELT) c = mix(c, skyColor(-V, uSun, uZenith, uHorizon), smoothstep(MELT, MELTED, dist));
    gl_FragColor = vec4(tone(c), 1.0);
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
 * The island's water: `of(kind)` is the material of a KINDS row, `place(geometry)` gives an inland sheet its aSky, and `uTime` runs the waves, in seconds.
 * sky: the viewer's uSun, uZenith, uHorizon and uHaze. glsl: its skyColor, haze and tone.
 */
export async function makeWater({ sky, glsl, url = '/world-v18/skyline.bin' }) {
  const r = await fetch(url)
  if (!r.ok || (r.headers.get('content-type') ?? '').startsWith('text/html')) throw new Error(`no ${url}. Bake it: node scripts/v18-skyline.mjs [pack prefix]`)
  const { header, near, far } = await unpackSkyline(await r.arrayBuffer()), v4 = (a, i) => ({ value: new THREE.Vector4().fromArray(a, i) }), uTime = { value: 0 }
  const shared = { ...sky, uTime, uWave: { value: WAVE.tex }, uSkyNear: { value: volume(near, header.near) }, uSkyFar: { value: volume(far, header.far) }, uSeaNear: v4(header.sea.near, 0), uSeaNearIn: v4(header.sea.near, 4), uSeaFar: v4(header.sea.far, 0), uSeaFarIn: v4(header.sea.far, 4) }
  const made = {}
  const of = (kind) => {
    if (!KINDS[kind]) throw new Error(`water.js: no water of kind ${kind}`)
    const { tint, wave, pace, mirror, sky: left, foam } = KINDS[kind]
    return (made[kind] ??= new THREE.ShaderMaterial({
      name: `water-${kind}`,
      defines: foam ? { FOAM: foam.toFixed(2) } : {},
      uniforms: { ...shared, uBody: { value: new THREE.Vector3(...tint) }, uSkyTint: { value: new THREE.Vector3(...left) }, uStir: { value: new THREE.Vector2(wave, pace) }, uMirror: { value: mirror } },
      vertexShader: /* glsl */ `${kind === 'sea' ? '' : 'attribute vec4 aSky;'} varying vec3 vPos; varying vec4 vSky; void main() { vPos = (modelMatrix * vec4(position, 1.0)).xyz; vSky = ${kind === 'sea' ? 'vec4(-1.0)' : 'aSky'}; gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0); }`,
      fragmentShader: glsl + FRAGMENT,
    }))
  }
  // Three vertices at a time, as a triangle lies on one sheet.
  const place = (g) => {
    const P = g.attributes.position.array, out = new Float32Array((P.length / 3) * 4).fill(-2)
    let lost = 0
    for (let i = 0; i < P.length / 3; i++) {
      const [x, y, z] = P.subarray(i * 3, i * 3 + 3), f = (i - (i % 3)) * 3, s = sheetAt(header, (P[f] + P[f + 3] + P[f + 6]) / 3, (P[f + 1] + P[f + 4] + P[f + 7]) / 3, (P[f + 2] + P[f + 5] + P[f + 8]) / 3)
      if (!s) { lost++; continue }
      ;[s.near, s.far].forEach((t, k) => { out[i * 4 + 2 * k] = Math.min(Math.max(x * t[0] + t[1], t[4]), t[5]); out[i * 4 + 2 * k + 1] = Math.min(Math.max(z * t[2] + t[3], t[6]), t[7]) })
    }
    if (lost) console.warn(`water.js: ${lost / 3} triangles of water are not in ${url}, and reflect no land. Bake it again: node scripts/v18-skyline.mjs [pack prefix]`)
    g.setAttribute('aSky', new THREE.BufferAttribute(out, 4))
  }
  return { of, place, uTime }
}
