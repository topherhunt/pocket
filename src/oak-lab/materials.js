import * as THREE from 'three'

// Shared wind uniforms and the two materials a lab oak wears: Lambert bark and the hand-lit foliage shader.
// Foliage lighting: albedo * (hemisphere(n.y) + sun * wrapped(n.l)), n being the baked crown normal, not the card's.

export const WIND = {
  uTime: { value: 0 },
  uWind: { value: 1 },
}

export const LIGHT = {
  uSunDir: { value: new THREE.Vector3(0.5, 0.8, 0.3).normalize() },
  uSunCol: { value: new THREE.Color(1, 1, 1) },
  uSkyCol: { value: new THREE.Color(0.4, 0.5, 0.7) },
  uGndCol: { value: new THREE.Color(0.2, 0.18, 0.1) },
}

// Trees are 10 m: the sway grows with the square of height over that.
const SWAY = /* glsl */ `
uniform float uTime;
uniform float uWind;
vec3 sway(vec3 p) {
  float h = clamp(p.y / 10.0, 0.0, 1.0);
  float a = uWind * h * h;
  float ph = uTime * 1.3 + p.x * 0.35 + p.z * 0.3;
  p.x += a * (0.22 * sin(ph) + 0.08 * sin(uTime * 2.3 + p.y));
  p.z += a * 0.12 * sin(ph * 0.8 + 1.0);
  return p;
}
`

const VERT = /* glsl */ `
${SWAY}
attribute vec3 tint;
attribute vec3 bb;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vTint;
void main() {
  vec3 p = sway(position);
  p += normal * 0.04 * uWind * sin(uTime * 5.0 + position.x * 4.0 + position.z * 3.0 + position.y * 2.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
#ifdef BILLBOARD
  mv.xy += bb.xy;
#endif
  gl_Position = projectionMatrix * mv;
  vUv = uv;
  vN = normal;
  vTint = tint;
}
`

const FRAG = /* glsl */ `
uniform sampler2D map;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSkyCol;
uniform vec3 uGndCol;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vTint;
void main() {
  vec4 t = texture2D(map, vUv);
#ifdef COUNT
  // Overdraw meter: R counts every leaf fragment shaded, G those the alpha test keeps.
  gl_FragColor = vec4(1.0 / 255.0, t.a < 0.5 ? 0.0 : 1.0 / 255.0, 0.0, 1.0);
  return;
#endif
#ifndef SOLID
  if (t.a < 0.5) discard;
#endif
  vec3 n = normalize(vN);
  float w = clamp(dot(n, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
  vec3 lit = mix(uGndCol, uSkyCol, n.y * 0.5 + 0.5) + uSunCol * w * w;
  gl_FragColor = vec4(t.rgb * vTint * lit, 1.0);
  gl_FragColor = linearToOutputTexel(gl_FragColor);
}
`

/**
 * `face` as foliage.js returns it. `mode`: 'cut' (alpha-tested leaves), 'solid' (no alpha test, for `opaque`
 * foliage) or 'count' (the overdraw meter's additive variant).
 */
export function makeFoliageMaterial(map, face, mode = 'cut') {
  const defines = { fixed: {}, camera: { BILLBOARD: 1 } }[face]
  if (!defines) throw new Error(`unknown face ${face}`)
  if (!['cut', 'solid', 'count'].includes(mode)) throw new Error(`unknown mode ${mode}`)
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, ...WIND, ...LIGHT },
    defines: { ...defines, ...(mode === 'solid' ? { SOLID: 1 } : mode === 'count' ? { COUNT: 1 } : {}) },
    vertexShader: VERT,
    fragmentShader: FRAG,
    side: THREE.DoubleSide,
    ...(mode === 'count' ? { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false } : {}),
  })
}

export function makeWoodMaterial(map) {
  const m = new THREE.MeshLambertMaterial({ map, vertexColors: true })
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = WIND.uTime
    shader.uniforms.uWind = WIND.uWind
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${SWAY}\nvoid main() {`)
      .replace('#include <begin_vertex>', 'vec3 transformed = sway(position);')
  }
  m.customProgramCacheKey = () => 'oak-wood-sway'
  return m
}

/** Time-of-day presets. Colours are linear-ish multipliers; intensities are what foliage uses directly. */
export const TOD = {
  dawn: { sun: [0.55, 0.28, 0.4], col: 0xffa86a, i: 0.9, sky: 0xb6a3b8, gnd: 0x4a3a30, hemi: 0.55, bg: 0xe8b9a0, ground: 0x59693a },
  noon: { sun: [0.4, 0.85, 0.35], col: 0xfff3dc, i: 1.15, sky: 0x9ec4ff, gnd: 0x5b4a34, hemi: 0.75, bg: 0x9cc8ee, ground: 0x6c8a3f },
  dusk: { sun: [-0.6, 0.18, 0.3], col: 0xff7a3c, i: 0.85, sky: 0x7a6aa0, gnd: 0x3a2c2c, hemi: 0.5, bg: 0xc9806e, ground: 0x4a5a30 },
  night: { sun: [0.3, 0.7, -0.4], col: 0x7f9bff, i: 0.3, sky: 0x1e2a58, gnd: 0x0a0c14, hemi: 0.4, bg: 0x0b1226, ground: 0x1a2a20 },
}
