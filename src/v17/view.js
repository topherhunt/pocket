// Viewer for the v17 pack (scripts/v17-bake.mjs, design/pocket/23-terrain-v17.md): the baked quadtree of tiles is drawn as it is, and only the ground right by the viewer is made finer (refine.js). URL: ?w=<pack name, default s0; all for the ten sectors at once>&cam=x,y,z,tx,ty,tz or &eye=x,z,heading,pitch,height, &fov=55&hud=0&trees=0&paths=1&tiles=1&detail=75. Click to capture the mouse (Esc frees it); WASD flies, space up, shift down, faster the higher above the ground; double-tap space (or G) to walk, space to take off again; the address bar follows the camera.
import THREE from '../three-instance.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { makePick } from './pick.js'
import { refine } from './refine.js'
import { HALF } from '../v16/world.js'

const q = new URLSearchParams(location.search), first = q.get('w') ?? 's0'
const hud = document.querySelector('#hud'), hudText = hud.querySelector('.qa-hud-text'), copyCam = hud.querySelector('.qa-copy-cam'), spinner = hud.querySelector('.qa-loading')
let camText = '', news = '' // news: what the readout adds once a newer bake is on disk, or a sector will not load
// The readout's cam=... line to the clipboard: the button, or C while the mouse is captured.
const copyCoords = () => navigator.clipboard.writeText(camText).then(() => { copyCam.textContent = 'Copied'; setTimeout(() => { copyCam.textContent = 'Copy my coords' }, 1200) })
copyCam.addEventListener('click', copyCoords)
const togglePaths = hud.querySelector('.qa-toggle-paths'), layerBar = hud.querySelector('.qa-layers')
if (q.get('hud') === '0') hud.style.display = 'none'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight)
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(Number(q.get('fov') ?? 55), innerWidth / innerHeight, 0.5, 9000)

const sun = new THREE.Vector3(-0.52, 0.6, 0.61).normalize()
const SKY = { zenith: new THREE.Color(0.2, 0.42, 0.78), horizon: new THREE.Color(0.72, 0.84, 0.94), haze: new THREE.Color(0.66, 0.78, 0.9) }
const tint = { uTint: { value: 0 } }, shared = { uSun: { value: sun }, uZenith: { value: SKY.zenith }, uHorizon: { value: SKY.horizon }, uHaze: { value: SKY.haze }, uGrain: { value: 1 } }

const NOISE = /* glsl */ `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vnoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  vec3 skyColor(vec3 d, vec3 sun, vec3 zenith, vec3 horizon) {
    float h = clamp(d.y, 0.0, 1.0);
    vec3 c = mix(horizon, zenith, pow(h, 0.55));
    float s = max(dot(d, sun), 0.0);
    c += vec3(1.0, 0.86, 0.6) * (0.25 * pow(s, 8.0) + 0.9 * pow(s, 400.0));
    // Cumulus on a plane overhead, thinning to nothing at the horizon.
    vec2 p = d.xz / (max(d.y, 0.0) + 0.16) * 1.3;
    float n = vnoise(vec3(p, 0.0)) * 0.55 + vnoise(vec3(p * 2.3, 3.0)) * 0.3 + vnoise(vec3(p * 5.1, 7.0)) * 0.15;
    float cover = smoothstep(0.57, 0.72, n) * smoothstep(0.0, 0.12, d.y);
    vec3 cloud = mix(vec3(0.74, 0.8, 0.9), vec3(1.0), smoothstep(0.55, 0.85, n + 0.25 * s));
    return mix(c, cloud, cover * 0.92);
  }
  vec3 haze(vec3 c, vec3 pos, vec3 cam, vec3 hazeCol) {
    // Haze thins with height (scale 220 m), integrated along the ray, so a high camera looks down through little of it.
    float dist = length(pos - cam), a = max(pos.y, 0.0) / 220.0, b = max(cam.y, 0.0) / 220.0, dy = b - a;
    float mean = abs(dy) < 0.01 ? exp(-a) : (exp(-a) - exp(-b)) / dy;
    float f = 1.0 - exp(-dist * (0.000012 + 0.00014 * mean));
    return mix(c, hazeCol, clamp(f, 0.0, 0.9));
  }
  const vec3 DEEP = vec3(0.015, 0.11, 0.2); // the sea bed out of sight
  vec3 tone(vec3 c) { c *= 1.05; c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }
`

const LEVEL_TINT = [[0.2, 0.9, 0.3], [0.2, 0.85, 1.0], [1.0, 0.95, 0.2], [1.0, 0.6, 0.1], [1.0, 0.25, 0.2], [0.8, 0.35, 1.0]] // the tile overlay's colour of each level, finest first
// Tile positions are quantised to [0, 1] per tile (the mesh matrix carries corner and size), so world position is modelMatrix * position and the normal goes through untouched.
// Each pack has its own floor maps. Where packs are drawn side by side, each stops OVER m past its own sector's border (uOwn; -1: alone, drawn whole).
const GRAIN = 60 // how far off the ground's fine grain shows (m)
const NEAR = [7, 16] // ground within the first (m) is drawn refined (refine.js), and past the second as baked
const OVER = 4, owners = { uOwners: { value: null } }
const landOf = () => new THREE.ShaderMaterial({
  uniforms: { ...shared, ...owners, ...tint, uFloor: { value: null }, uLight: { value: null }, uMap: { value: new THREE.Vector4() }, uRes: { value: 1 }, uOwn: { value: -1 } },
  vertexShader: /* glsl */ `
    attribute vec4 color; attribute vec4 aux; attribute float beds;
    #ifdef FINE
      attribute vec3 base, flat_;
    #endif
    varying vec3 vPos; varying vec3 vNor; varying vec4 vCol; varying vec4 vAux; varying float vBeds; varying vec3 vTile;
    void main() {
      #ifdef FINE
        // From the baked ground to the refined one as the viewer comes near, so nothing pops.
        float k = 1.0 - smoothstep(${NEAR[0].toFixed(1)}, ${NEAR[1].toFixed(1)}, distance((modelMatrix * vec4(base, 1.0)).xyz, cameraPosition));
        vec4 w = modelMatrix * vec4(mix(base, position, k), 1.0); vTile = vec3(base.xz / 32.0, 0.0); vNor = mix(flat_, normal, k);
      #else
        vec4 w = modelMatrix * vec4(position, 1.0); vTile = vec3(position.xz * 1.25 - 0.125, log2(modelMatrix[0][0] / 40.0)); vNor = normal;
      #endif
      vPos = w.xyz; vCol = color; vAux = aux; vBeds = beds; gl_Position = projectionMatrix * viewMatrix * w; }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uSun, uZenith, uHorizon, uHaze; uniform sampler2D uFloor, uLight, uOwners; uniform vec4 uMap; uniform float uRes, uOwn, uTint, uGrain; varying vec3 vTile;
    vec3 levelTint(float l) { return ${LEVEL_TINT.map((c, l) => `l < ${l}.5 ? vec3(${c.join(', ')}) : `).join('')}vec3(1.0); }
    bool mine(vec2 p) { float s = floor(texture2D(uOwners, p / ${(2 * HALF).toFixed(1)} + 0.5).r * 255.0 + 0.5); return s == uOwn || s > 250.0; }
    varying vec3 vPos; varying vec3 vNor; varying vec4 vCol; varying vec4 vAux; varying float vBeds;
    ${NOISE}
    // The close-up grain on top of the baked colour; the one place a detail texture would replace.
    vec3 surface(vec3 albedo, float rock, vec3 p, out float mid) {
      float fine = mix(0.5, vnoise(p * vec3(1.7, 3.4, 1.7)), clamp(1.4 - distance(p, cameraPosition) / 120.0, 0.0, 1.0)), broad = vnoise(p * 0.06);
      mid = vnoise(p * 0.31);
      float near = clamp(1.3 - distance(p, cameraPosition) / 60.0, 0.0, 1.0);
      float streak = mix(0.5, vnoise(p * vec3(1.3, 0.11, 1.3) + 7.0), near), bed = mix(0.5, vnoise(p * vec3(0.13, 2.6, 0.13) + 3.0), near);
      vec3 rockC = albedo * (0.68 + 0.24 * fine + 0.2 * mid + 0.2 * streak + 0.16 * bed);
      // Strata: tones laid by height, warped a little so no bed runs level, as strong as the land's own rock shows them.
      float lay = p.y + 2.2 * vnoise(p * 0.021) + 0.5 * vnoise(p * 0.13);
      rockC *= mix(vec3(1.0), mix(vec3(0.74, 0.7, 0.7), vec3(1.2, 1.13, 1.02), 0.6 * vnoise(vec3(0.5, lay * 0.36, 0.5)) + 0.4 * vnoise(vec3(0.5, lay * 1.3, 9.5))), vBeds);
      vec3 turf = albedo * (0.68 + 0.2 * mid + 0.22 * broad + 0.3 * mix(0.5, vnoise(p * vec3(7.0, 1.0, 7.0)), near));
      turf = mix(turf, turf * vec3(1.25, 1.08, 0.6), smoothstep(0.42, 0.75, vnoise(p * 0.023 + 3.0)));
      return mix(turf, rockC, rock);
    }
    // Snow's lit and shaded ramp (as src/snow-light.js, per fragment here); color is sRGB, ao and sun 1 for open and lit.
    vec3 snowLight(vec3 n, vec3 color, float ao, float sunLit) {
      vec3 tint = pow(color, vec3(2.2)) / vec3(0.89, 0.93, 1.0) * mix(0.5, 1.0, ao);
      float lit = clamp(0.5 * dot(n, uSun) / max(uSun.y, 0.25), 0.0, 1.0) * sunLit;
      return mix(mix(vec3(0.11, 0.17, 0.33), vec3(0.2, 0.28, 0.46), n.y * n.y) * tint, vec3(2.3, 2.15, 1.95) * tint, lit * lit);
    }
    void main() {
      if (uOwn >= 0.0 && !mine(vPos.xz) && !mine(vPos.xz + vec2(${OVER.toFixed(1)}, 0.0)) && !mine(vPos.xz - vec2(${OVER.toFixed(1)}, 0.0)) && !mine(vPos.xz + vec2(0.0, ${OVER.toFixed(1)})) && !mine(vPos.xz - vec2(0.0, ${OVER.toFixed(1)}))) discard;
      // Where aux.a marks a floor the maps own colour, light and snow; texel centres sit on the grid points.
      float fl = step(0.5, vAux.a);
      vec2 uv = ((vPos.xz - uMap.xy) / uRes + 0.5) / uMap.zw;
      vec3 fc = texture2D(uFloor, uv).rgb, lt = texture2D(uLight, uv).rgb;
      vec3 srgb = mix(vCol.rgb, fc, fl);
      float ao = mix(vAux.r, lt.r, fl), lit = mix(vAux.g, lt.g, fl), snow = mix(vAux.b, lt.b, fl), mid;
      vec3 n = normalize(vNor);
      vec3 albedo = surface(pow(srgb, vec3(2.2)), vCol.a, vPos, mid);
      // Grain finer than any mesh: cracks and beds on rock, a light mottle on floors, as relief (m) that bends the normal and darkens what lies low. Each size fades out before it is smaller than a pixel.
      float far = distance(vPos, cameraPosition);
      vec3 dx = dFdx(vPos), dy = dFdy(vPos);
      if (uGrain > 0.0 && far < ${GRAIN.toFixed(1)}) {
        float rk = (1.0 - fl) * vCol.a, k0 = 1.0 - smoothstep(${(GRAIN / 4).toFixed(1)}, ${GRAIN.toFixed(1)}, far), k1 = 1.0 - smoothstep(6.0, 22.0, far), k2 = 1.0 - smoothstep(3.0, 9.0, far);
        vec3 q = vPos + 0.35 * vec3(vnoise(vPos * 1.3), vnoise(vPos * 1.3 + 5.0), vnoise(vPos * 1.3 + 9.0));
        float crack = min(2.5 * abs(2.0 * vnoise(q * vec3(1.5, 2.6, 1.5)) - 1.0), 1.0), bedding = min(2.0 * abs(2.0 * vnoise(q * vec3(0.7, 6.0, 0.7) + 11.0) - 1.0), 1.0), grit = vnoise(vPos * 9.0), dust = vnoise(vPos * 23.0);
        float rise = mix(0.015 * grit * k1 + 0.004 * dust * k2, (0.055 * crack + 0.02 * bedding) * k0 + 0.018 * grit * k1 + 0.006 * dust * k2, rk);
        vec3 r1 = cross(dy, n), r2 = cross(n, dx);
        float area = dot(dx, r1);
        n = normalize(max(abs(area), 1e-9) * n - sign(area) * (dFdx(rise) * r1 + dFdy(rise) * r2));
        albedo *= mix(1.0, 0.76 + 0.24 * crack + 0.06 * bedding, rk * k0) * mix(1.0, 0.92 + 0.16 * grit, k1) * mix(1.0, 0.92 + 0.16 * dust, k2);
      }
      albedo = mix(albedo, vec3(0.93, 0.95, 1.0) * (0.9 + 0.1 * mid), snow * 0.6);
      albedo = mix(albedo, albedo * vec3(0.4, 0.85, 0.85), smoothstep(0.2, -1.2, vPos.y));

      float ndl = dot(n, uSun), direct = smoothstep(-0.05, 0.4, ndl) * (0.55 + 0.45 * max(ndl, 0.0)) * lit;
      vec3 sky = mix(vec3(0.34, 0.4, 0.62), vec3(0.5, 0.64, 0.9), n.y * 0.5 + 0.5) * (0.35 + 0.65 * ao);
      vec3 bounce = vec3(0.5, 0.42, 0.26) * (0.5 - 0.5 * n.y) * 0.5 * ao;
      vec3 c = albedo * (vec3(1.0, 0.9, 0.72) * 1.5 * direct * (0.6 + 0.4 * ao) + sky * 0.6 + bounce);
      c = mix(c, snowLight(n, srgb, ao, lit), snow);
      c = mix(c, DEEP, smoothstep(-1.5, -12.0, vPos.y));
      gl_FragColor = vec4(tone(haze(c, vPos, cameraPosition, uHaze)), 1.0);
      if (uTint > 0.0) {
        vec2 e = min(vTile.xy, 1.0 - vTile.xy) / max(fwidth(vTile.xy), 1e-6);
        gl_FragColor.rgb = mix(gl_FragColor.rgb * mix(vec3(1.0), levelTint(vTile.z), 0.65), levelTint(vTile.z), 1.0 - smoothstep(1.0, 2.0, min(e.x, e.y)));
      }
    }
  `,
})

const water = new THREE.ShaderMaterial({
  uniforms: shared, transparent: true, depthWrite: false,
  vertexShader: /* glsl */ `varying vec3 vPos; void main() { vPos = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uSun, uZenith, uHorizon, uHaze; varying vec3 vPos;
    ${NOISE}
    void main() {
      vec3 v = normalize(cameraPosition - vPos);
      float w = vnoise(vec3(vPos.xz * 0.35, 1.0)) + 0.5 * vnoise(vec3(vPos.xz * 1.1, 4.0));
      vec3 n = normalize(vec3((w - 0.75) * 0.16, 1.0, (vnoise(vec3(vPos.zx * 0.4, 9.0)) - 0.5) * 0.16));
      float fres = 0.04 + 0.96 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
      vec3 refl = skyColor(reflect(-v, n), uSun, uZenith, uHorizon);
      vec3 body = vec3(0.03, 0.38, 0.46);
      vec3 c = mix(body, refl, fres);
      gl_FragColor = vec4(tone(haze(c, vPos, cameraPosition, uHaze)), mix(0.5, 0.97, fres));
    }
  `,
})

const sky = new THREE.Mesh(new THREE.SphereGeometry(8000, 32, 16), new THREE.ShaderMaterial({
  uniforms: shared, side: THREE.BackSide, depthWrite: false,
  vertexShader: /* glsl */ `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `uniform vec3 uSun, uZenith, uHorizon; varying vec3 vDir; ${NOISE} void main() { gl_FragColor = vec4(tone(skyColor(normalize(vDir), uSun, uZenith, uHorizon)), 1.0); }`,
}))
scene.add(sky)

// A pack, fetched once. Its `land` is the one ArrayBuffer every tile geometry views.
const BAKE = 'node scripts/v17-bake.mjs --sector'
const packs = []
async function fetchPack(name) {
  const base = `/world-v17/${name}`
  let got = 0, baked = null
  const get = async (file, kind) => {
    const r = await fetch(`${base}/${file}`)
    if (!r.ok) throw new Error(`no ${file} in public/world-v17/${name}. Bake it: ${BAKE} ${name.slice(1)} --name ${name}`)
    if (kind === 'json') baked = r.headers.get('Last-Modified')
    const v = kind === 'json' ? await r.json() : kind === 'image' ? await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' }) : await r.arrayBuffer()
    hudText.textContent = `Loading ${name}: ${++got} of 7 files${all ? `, sector ${packs.length + 1} of 10` : ''}`
    return v
  }
  const [index, land, floor, light, waterBin, trees, graph] = await Promise.all([get('index.json', 'json'), get('land.bin'), get('floor.webp', 'image'), get('light.webp', 'image'), get('water.bin'), get('trees.bin'), get('graph.bin')])
  // What the two gates failed this bake on. No file: not run on it yet.
  const gates = await Promise.all(['walk', 'shape'].map(async (g) => { const r = await fetch(`${base}/${g}-gate.json`); return r.ok ? r.json() : null }))
  return { name, base, baked, gates, index, land, floor, light, waterBin, trees, graph, group: new THREE.Group(), material: landOf(), rock: { index, land, grid: null }, layer: null, placed: new THREE.Group(), pools: new THREE.Group(), paths: null }
}
function mapTexture(img) {
  const t = new THREE.Texture(img)
  t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; t.needsUpdate = true
  return t
}

let pick = null
// How fine the ground is drawn. From 10 up: the most thousands of triangles one eye may have before it, every level drawn in closer to keep to it. Under 10: each level kept that many times as far out, whatever it costs (2 is one level finer at any distance). detail= in the URL; the whole island opens at 75, as ten sectors leave 46 too little for the ground nearby.
const PLAIN = first === 'all' ? 75 : 46
let detail = Number(q.get('detail') ?? PLAIN)
let shown = []
function tileMesh(t) {
  if (t.mesh) return t.mesh
  const { pack } = t, b = t.land, nv = t.nv, o = t.at, g = new THREE.BufferGeometry()
  const pos = new THREE.InterleavedBuffer(new Uint16Array(b, o, nv * 4), 4)
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(pos, 3, 0, true)); g.setAttribute('beds', new THREE.InterleavedBufferAttribute(pos, 1, 3, true))
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b, o + nv * 8, nv * 4), 4, true))
  g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(b, o + nv * 12, nv * 4), 4, true))
  g.setAttribute('aux', new THREE.BufferAttribute(new Uint8Array(b, o + nv * 16, nv * 4), 4, true))
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, o + nv * 20, t.ni), 1))
  g.boundingBox = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 1, 1)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.5, 0.5, 0.5), Math.sqrt(3) / 2)
  const m = new THREE.Mesh(g, pack.material), w = t.s * 1.25
  m.position.set(t.x - t.s / 8, t.y0, t.z - t.s / 8); m.scale.set(w, Math.max(t.y1 - t.y0, 1e-3), w)
  m.visible = false; pack.group.add(m)
  return (t.mesh = m)
}

// The finest tiles near the viewer, refined in memory: one is made a frame, the nearest first, and dropped well past where it shows. The button, F, or fine=0 in the URL.
let fine = q.get('fine') !== '0'
const refined = new Set(), away = (t, p) => Math.hypot(Math.max(t.x - p.x, 0, p.x - t.x - t.s), Math.max(t.y0 - p.y, 0, p.y - t.y1), Math.max(t.z - p.z, 0, p.z - t.z - t.s))
function fineMesh(t) {
  const r = refine(t, t.land), g = new THREE.BufferGeometry(), at = (n, a, w, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, w, norm))
  at('position', r.pos, 3); at('normal', r.nor, 3); at('base', r.base, 3); at('flat_', r.flat, 3); at('beds', r.beds, 1); at('color', r.color, 4, true); at('aux', r.aux, 4, true)
  g.setIndex(new THREE.BufferAttribute(r.idx, 1))
  const { pack } = t
  if (!pack.fine) { pack.fine = landOf(); pack.fine.uniforms = pack.material.uniforms; pack.fine.defines = { FINE: '' } }
  const m = new THREE.Mesh(g, pack.fine)
  m.position.set(t.x, t.y0, t.z); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(t.s / 2, (t.y1 - t.y0) / 2, t.s / 2), Math.hypot(t.s, (t.y1 - t.y0) / 2, t.s)); pack.group.add(m); refined.add(t)
  t.fine = m; t.more = r.ground - (t.is[2] - t.is[1])
}
function coarsen(t) { t.pack.group.remove(t.fine); t.fine.geometry.dispose(); t.fine = null; refined.delete(t) }
function lod() {
  const p = camera.position, next = detail < 10 ? pick(p.x, p.y, p.z, detail) : pick(p.x, p.y, p.z, 1, detail * 1000)
  for (const [t] of shown) { t.mesh.visible = false; if (t.fine) t.fine.visible = false }
  const near = fine && layer === 'finished' ? next.filter(([t]) => t.l === 0 && t.pack.rock.index.levels[0] && away(t, p) < NEAR[1]) : []
  const due = near.filter(([t]) => !t.fine).sort((a, b) => away(a[0], p) - away(b[0], p))[0]
  if (due) fineMesh(due[0])
  for (const t of refined) if (away(t, p) > 2 * NEAR[1]) coarsen(t)
  const use = new Set(near.map(([t]) => t))
  for (const s of next) {
    const [t, n, from] = s, m = tileMesh(t), on = use.has(t) && t.fine
    m.visible = !on
    if (on) { t.fine.visible = true; t.fine.geometry.setDrawRange(from, n + t.more); s[1] = n + t.more } else m.geometry.setDrawRange(from, n)
  }
  shown = next
  if (tint.uTint.value) label()
  return !due
}

// The layers under the finished ground (scripts/v17-layers.mjs), each with levels of its own: keys 1 to 5, or layer= in the URL. 4 is the slabs as the plan laid them and, pressed again, as the solver settled them; 5 is the finished ground, the only one that needs no fetching.
const LAYERS = [['macro', '1 Heightmap'], ['land', '2 Landforms'], ['coast', '3 Coast'], ['planned', '4 Slabs, planned'], ['settled', '4 Slabs, settled'], ['finished', '5 Finished']]
let layer = 'finished', turn = 0
const viewOf = (p) => p.layer ?? p.rock
function drawn() {
  for (const p of packs) { p.placed.visible = !p.layer; p.pools.visible = !p.layer || p.layer.pools }
  pick = makePick(...packs.map((p) => viewOf(p).index))
}
function drop(p) {
  if (!p.layer) return
  for (const t of p.layer.index.tiles) { if (t.mesh) { p.group.remove(t.mesh); t.mesh.geometry.dispose() } if (t.tag) { tags.remove(t.tag); t.tag.material.map.dispose(); t.tag.material.dispose() } }
  shown = shown.filter(([t]) => !p.layer.index.tiles.includes(t)); p.layer = null
}
async function fetchLayer(p, name) {
  const base = `/world-v17/layers/${p.name}`, how = `no layers of ${p.name} yet. Make them: node scripts/v17-layers.mjs ${p.name.slice(1)}`, [a, b] = await Promise.all([fetch(`${base}/index.json`), fetch(`${base}/${name}.bin`)])
  if (![a, b].every((r) => r.ok && r.headers.get('Content-Type') !== 'text/html')) throw new Error(how) // Vite answers a missing file with its own page
  const book = await a.json(), land = await new Response(b.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), { tiles } = book.layers[name]
  for (const t of tiles) { t.pack = p; t.land = land }
  return { name, index: { ...p.index, levels: book.levels, tiles }, land, grid: null, pools: name === 'planned' || name === 'settled' }
}
/** Draws one layer of every pack loaded, each as it arrives. */
async function openLayer(name) {
  if (!LAYERS.some(([n]) => n === name)) throw new Error(`layer=${name}: there are ${LAYERS.map(([n]) => n).join(', ')}`)
  const mine = ++turn
  layer = name
  for (const b of layerBar.querySelectorAll('button')) b.disabled = b.dataset.layer === name
  if (name === 'finished') q.delete('layer'); else q.set('layer', name)
  history.replaceState(null, '', `?${q}`)
  news = ''; spinner.hidden = false; window.__idle = false
  try { for (let i = 0; i < packs.length; i++) { if ((packs[i].layer ? packs[i].layer.name : 'finished') === name) continue; const v = name === 'finished' ? null : await fetchLayer(packs[i], name); if (mine !== turn) return; drop(packs[i]); packs[i].layer = v; drawn() } } catch (e) { if (mine === turn) news = `\n${e.message}` }
  if (mine === turn) { spinner.hidden = !loading; window.__idle = !loading }
}
for (const [name, text] of LAYERS) { const b = document.createElement('button'); b.type = 'button'; b.className = `qa-layer qa-layer-${name}`; b.dataset.layer = name; b.textContent = text; b.disabled = name === layer; b.addEventListener('click', () => openLayer(name)); layerBar.append(b) }

const toggleFine = hud.querySelector('.qa-toggle-fine')
function setFine(v) {
  fine = v; shared.uGrain.value = fine ? 1 : 0; toggleFine.textContent = fine ? 'Plain near ground (F)' : 'Refine near ground (F)'
  if (fine) q.delete('fine'); else q.set('fine', 0)
  history.replaceState(null, '', `?${q}`)
}
toggleFine.addEventListener('click', () => setFine(!fine)); setFine(fine)

// The detail buttons, or T for the next.
const DETAIL = [[46, '46k budget'], [75, '75k'], [100, '100k'], [2, 'one level finer'], [4, 'two levels finer'], [8, 'three levels finer']], detailBar = hud.querySelector('.qa-details')
function setDetail(v) {
  detail = v
  if (v === PLAIN) q.delete('detail'); else q.set('detail', v)
  history.replaceState(null, '', `?${q}`)
  for (const b of detailBar.querySelectorAll('button')) b.disabled = Number(b.dataset.detail) === v
}
for (const [v, text] of DETAIL) { const b = document.createElement('button'); b.type = 'button'; b.className = `qa-detail qa-detail-${v}`; b.dataset.detail = v; b.textContent = text; b.disabled = v === detail; b.addEventListener('click', () => setDetail(v)); detailBar.append(b) }

// The ground's triangles in view, and the tiles they are in, each a draw call.
const cone = new THREE.Frustum(), seen = new THREE.Box3(), both = new THREE.Matrix4()
function inView() {
  cone.setFromProjectionMatrix(both.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  let n = 0, tiles = 0
  for (const [t, m] of shown) { seen.min.set(t.x, t.y0, t.z); seen.max.set(t.x + t.s, t.y1, t.z + t.s); if (cone.intersectsBox(seen)) { n += m / 3; tiles++ } }
  return { n, tiles }
}

// Trees and the rest of what is placed come from the pack. One group holds everything but the sea.
function loadPack(pack) {
  const { index } = pack, land = pack.material
  for (const t of [...index.tiles, ...index.far]) { t.pack = pack; t.land = pack.land }
  land.uniforms.uFloor.value = mapTexture(pack.floor); land.uniforms.uLight.value = mapTexture(pack.light)
  const M = index.map
  if (pack.floor.width !== M.w || pack.floor.height !== M.h || pack.light.width !== M.w || pack.light.height !== M.h) throw new Error(`floor.webp / light.webp are ${pack.floor.width}x${pack.floor.height} / ${pack.light.width}x${pack.light.height}, index.json map says ${M.w}x${M.h}`)
  land.uniforms.uMap.value.set(M.x0, M.z0, M.w, M.h); land.uniforms.uRes.value = M.res
  if (all) land.uniforms.uOwn.value = index.sectors[0]
  packs.push(pack); drawn()
  for (const w of index.water) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pack.waterBin, w.at, w.n), 3))
    pack.pools.add(new THREE.Mesh(g, water))
  }
  pack.group.add(pack.placed, pack.pools); scene.add(pack.group)
  dress(pack)
}

// Trees and boulders: trees.bin holds x, y, z, height, kind each (kind = biome for a tree, 8 + biome for a boulder), drawn in 256 m blocks so the far ones cull. Three unit-height shapes; leaf is 0 on a trunk and 1 elsewhere; foliage normals are rounded, a boulder keeps its facets.
function treeShape(parts) {
  const pos = [], nor = [], leaf = []
  for (const [g, isLeaf, cx, cy, cz] of parts) {
    const p = g.toNonIndexed(), a = p.attributes.position, n = p.attributes.normal
    for (let i = 0; i < a.count; i++) {
      pos.push(a.getX(i), a.getY(i), a.getZ(i)); leaf.push(isLeaf ? 1 : 0)
      const v = isLeaf === 1 ? new THREE.Vector3(a.getX(i) - cx, (a.getY(i) - cy) * 1.4 + 0.1, a.getZ(i) - cz).normalize() : new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i))
      nor.push(v.x, v.y, v.z)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('leaf', new THREE.Float32BufferAttribute(leaf, 1))
  return g
}
const blob = (r, x, y, z) => [new THREE.IcosahedronGeometry(r, 0).scale(1.2, 0.9, 1.2).translate(x, y, z), 1, x, y, z]
const tier = (r, y0, y1) => [new THREE.ConeGeometry(r, y1 - y0, 6, 1, true).translate(0, (y0 + y1) / 2, 0), 1, 0, y0, 0]
const trunk = (h) => [new THREE.CylinderGeometry(0.025, 0.045, h, 5, 1, true).translate(0, h / 2, 0), 0, 0, 0, 0]
function boulder() {
    const g = new THREE.IcosahedronGeometry(0.62, 0), a = g.attributes.position, h = (x, y, z) => { const v = Math.sin(Math.round(x * 50) * 12.9898 + Math.round(y * 50) * 78.233 + Math.round(z * 50) * 37.719) * 43758.5453; return v - Math.floor(v) }
    for (let i = 0; i < a.count; i++) { const x = a.getX(i), y = a.getY(i), z = a.getZ(i), k = 0.6 + 0.75 * h(x, y, z); a.setXYZ(i, x * k * 1.3, Math.max(y * k * 0.9 + 0.36, 0), z * k) }
    g.computeVertexNormals()
    return [g, 2, 0, 0, 0]
  }
const SHAPES = [treeShape([trunk(0.5), blob(0.3, 0, 0.7, 0), blob(0.2, 0.17, 0.52, 0.08), blob(0.19, -0.15, 0.56, -0.1)]), treeShape([trunk(0.3), tier(0.26, 0.2, 0.6), tier(0.2, 0.45, 0.82), tier(0.13, 0.68, 1)]), treeShape([boulder()])]
// Foliage tones by biome (world.js order).
const STONE = [[[0.5, 0.5, 0.45], [0.66, 0.64, 0.56]], [[0.62, 0.3, 0.19], [0.8, 0.5, 0.3]], [[0.36, 0.42, 0.4], [0.52, 0.56, 0.5]], [[0.66, 0.5, 0.33], [0.82, 0.66, 0.45]], [[0.25, 0.26, 0.28], [0.34, 0.35, 0.36]], [[0.36, 0.4, 0.48], [0.52, 0.55, 0.62]]]
const TINT = [[[0.26, 0.42, 0.16], [0.42, 0.54, 0.2]], [[0.42, 0.46, 0.24], [0.56, 0.5, 0.3]], [[0.14, 0.34, 0.17], [0.3, 0.48, 0.2]], [[0.5, 0.5, 0.26], [0.62, 0.56, 0.3]], [[0.18, 0.33, 0.2], [0.33, 0.42, 0.2]], [[0.16, 0.3, 0.26], [0.7, 0.78, 0.84]]]
const treeMat = new THREE.ShaderMaterial({
  uniforms: shared, side: THREE.DoubleSide,
  vertexShader: /* glsl */ `
    attribute float leaf; varying vec3 vPos; varying vec3 vNor; varying vec3 vTint; varying vec2 vLeaf;
    void main() { vec4 w = instanceMatrix * vec4(position, 1.0); vPos = w.xyz; vNor = normalize(mat3(instanceMatrix) * normal); vTint = instanceColor; vLeaf = vec2(leaf, position.y); gl_Position = projectionMatrix * viewMatrix * w; }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uSun, uHaze; varying vec3 vPos; varying vec3 vNor; varying vec3 vTint; varying vec2 vLeaf;
    ${NOISE}
    void main() {
      vec3 n = normalize(vNor), albedo = mix(vec3(0.07, 0.045, 0.03), pow(vTint, vec3(2.2)) * (0.55 + 0.6 * vLeaf.y), vLeaf.x);
      float direct = smoothstep(-0.35, 0.7, dot(n, uSun));
      vec3 c = albedo * (vec3(1.0, 0.9, 0.72) * 1.5 * direct + mix(vec3(0.3, 0.36, 0.5), vec3(0.5, 0.64, 0.9), n.y * 0.5 + 0.5) * 0.55);
      gl_FragColor = vec4(tone(haze(c, vPos, cameraPosition, uHaze)), 1.0);
    }
  `,
})
// A layer's trees and what is built on its ground, added to its group.
function dress(L) {
const { index, placed: scene } = L
if (q.get('trees') !== '0') {
  const t = new Float32Array(L.trees), n = t.length / 5, rnd = (i, s) => { const v = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return v - Math.floor(v) }
  const blocks = new Map()
  for (let i = 0; i < n; i++) {
    const b = t[i * 5 + 4], shape = b >= 8 ? 2 : b === 5 || ((b === 4 || b === 2) && rnd(i, 1) < 0.35) ? 1 : 0, key = `${shape},${Math.floor(t[i * 5] / 256)},${Math.floor(t[i * 5 + 2] / 256)}`
    if (!blocks.has(key)) blocks.set(key, [])
    blocks.get(key).push(i)
  }
  const m = new THREE.Matrix4(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(), qt = new THREE.Quaternion(), col = new THREE.Color()
  for (const [key, list] of blocks) {
    const mesh = new THREE.InstancedMesh(SHAPES[Number(key[0])], treeMat, list.length)
    list.forEach((i, c) => {
      const h = t[i * 5 + 3], kind = t[i * 5 + 4], a = kind >= 8 ? STONE[kind - 8] : TINT[kind], w = rnd(i, 2)
      m.compose(p.set(t[i * 5], t[i * 5 + 1], t[i * 5 + 2]), qt.setFromEuler(e.set(0, rnd(i, 3) * 6.283, 0)), s.set(h * (0.85 + 0.4 * rnd(i, 4)), h, h * (0.85 + 0.4 * rnd(i, 5))))
      mesh.setMatrixAt(c, m); mesh.setColorAt(c, col.setRGB(a[0][0] + (a[1][0] - a[0][0]) * w, a[0][1] + (a[1][1] - a[0][1]) * w, a[0][2] + (a[1][2] - a[0][2]) * w))
    })
    mesh.computeBoundingSphere()
    scene.add(mesh)
  }
}
// What is built on the ground, all of instanced boxes and logs: fallen logs, plank walks (on legs where they run low over water), sagging rope bridges, and ladders up the walls.
const spans = index.built.filter((k) => k.kind !== 'ladder' && k.kind !== 'tunnel' && k.kind !== 'arch'), ladders = index.built.filter((k) => k.kind === 'ladder')
if (spans.length + ladders.length) {
  const box = new THREE.BoxGeometry(1, 1, 1), log = new THREE.CylinderGeometry(0.5, 0.43, 1, 9).rotateX(Math.PI / 2)
  for (const g of [box, log]) g.setAttribute('leaf', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1))
  const parts = [[], []], m = new THREE.Matrix4(), qt = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), V = (x, y, z) => new THREE.Vector3(x, y, z)
  const rnd = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v) }
  // A unit shape stretched from p to q (its z axis along the span), w wide and h tall.
  const span = (list, p, q, w, h, tone) => list.push({ m: m.compose(p.clone().add(q).multiplyScalar(0.5), qt.setFromUnitVectors(Z, q.clone().sub(p).normalize()), V(w, h, p.distanceTo(q))).clone(), tone })
  spans.forEach((br, bi) => {
    const a = V(br.ax, br.ay, br.az), b = V(br.bx, br.by, br.bz), len = a.distanceTo(b), along = b.clone().sub(a).normalize(), side = V(b.z - a.z, 0, a.x - b.x).normalize(), w = br.w
    if (br.kind === 'log') {
      // The trunk lies past both banks with its top at the deck; a root plate at the thick end, a few broken limbs.
      const p = a.clone().addScaledVector(along, -1.6).setY(a.y - w / 2 + 0.08), q = b.clone().addScaledVector(along, 1.3).setY(b.y - w / 2 + 0.08)
      span(parts[1], q, p, w, w, 0.8)
      span(parts[1], p.clone().addScaledVector(along, -0.5), p.clone().addScaledVector(along, 0.15), w * 1.9, w * 1.9, 0.6)
      for (let i = 0; i < 4; i++) {
        const t = 0.15 + 0.7 * rnd(bi, i), ang = (rnd(bi, i + 9) - 0.5) * 2.4, from = p.clone().lerp(q, t), out = side.clone().multiplyScalar(Math.sin(ang) * (i & 1 ? 1 : -1)).add(V(0, -0.15 + 0.5 * Math.abs(Math.cos(ang)), 0)).addScaledVector(along, 0.5).normalize()
        span(parts[1], from, from.clone().addScaledVector(out, w * (0.9 + 1.2 * rnd(bi, i + 20))), 0.2 * w, 0.2 * w, 0.65)
      }
      return
    }
    if (br.kind === 'plank') {
      // Past 6 m a walk is jointed: lengths of about 4 m meet on a pair of posts, each joint knocked a little out of line. Low over water every post is a leg driven into the bed.
      const segs = len > 6 ? Math.ceil(len / 4.2) : 1, J = []
      for (let k = 0; k <= segs; k++) {
        const mid = k > 0 && k < segs, c = a.clone().lerp(b, k / segs).addScaledVector(side, mid ? (rnd(bi, k + 200) - 0.5) * 0.6 : 0)
        c.y += 0.12 + (mid ? (rnd(bi, k + 210) - 0.5) * 0.18 : 0)
        if (br.low) c.y = Math.min(Math.max(c.y, br.water + 0.3), br.water + 0.97)
        J.push(c)
      }
      J.forEach((c, k) => {
        const post = (p, sd) => p.clone().addScaledVector(side, (w / 2 + 0.05) * sd)
        for (const sd of [-1, 1]) {
          const e = post(c, sd)
          if (br.low) span(parts[1], e.clone().setY(e.y - 2.6), e.clone().setY(e.y + (rnd(bi, k * 2 + sd) < 0.5 ? 0.25 : 0.95)), 0.2, 0.2, 0.6)
          else { span(parts[0], e.clone().setY(e.y - 0.2), e.clone().setY(e.y + 1.05), 0.12, 0.12, 0.65); if (k < segs) span(parts[0], e.clone().setY(e.y + 1), post(J[k + 1], sd).setY(J[k + 1].y + 1), 0.08, 0.1, 0.7) }
        }
        if (k === segs) return
        const d = J[k + 1], fwd = d.clone().sub(c).normalize(), n = Math.ceil(c.distanceTo(d) / 0.42)
        for (let i = 0; i < n; i++) { const o = c.clone().lerp(d, (i + 0.5) / n), q = k * 40 + i, skew = (rnd(bi, q) - 0.5) * 0.12, wide = w / 2 + 0.12 * rnd(bi, q + 50); span(parts[0], o.clone().addScaledVector(side, -wide).addScaledVector(fwd, skew), o.clone().addScaledVector(side, wide).addScaledVector(fwd, -skew), 0.36, 0.07, 0.75 + 0.4 * rnd(bi, q + 100)) }
        for (const sd of [-0.32, 0.32]) span(parts[1], c.clone().addScaledVector(side, sd * w).setY(c.y - 0.14), d.clone().addScaledVector(side, sd * w).setY(d.y - 0.14), 0.2, 0.2, 0.55)
      })
      return
    }
    const n = Math.ceil(len / 0.7), sag = (t) => -br.sag * 4 * t * (1 - t), deck = (t) => a.clone().lerp(b, t).add(V(0, 0.3 + sag(t), 0))
    for (let i = 0; i < n; i++) span(parts[0], deck(i / n).addScaledVector(side, -0.9), deck(i / n).addScaledVector(side, 0.9), 0.55, 0.09, 0.8 + 0.4 * ((i * 7) % 5) / 5)
    for (const sd of [-0.95, 0.95]) {
      for (let i = 0; i < n; i += 3) span(parts[0], deck(i / n).addScaledVector(side, sd).setY(deck(i / n).y + 1.05), deck(Math.min(1, (i + 3) / n)).addScaledVector(side, sd).setY(deck(Math.min(1, (i + 3) / n)).y + 1.05), 0.07, 0.07, 0.6)
      for (const e of [a, b]) span(parts[0], e.clone().addScaledVector(side, sd).setY(e.y - 0.5), e.clone().addScaledVector(side, sd).setY(e.y + 1.7), 0.24, 0.24, 0.7)
    }
  })
  for (const L of ladders) {
    const foot = V(L.ax, L.ay, L.az), head = V(L.bx, L.by, L.bz), side = V(foot.z - head.z, 0, head.x - foot.x).normalize(), n = Math.floor(foot.distanceTo(head) / 0.36)
    for (const sd of [-0.27, 0.27]) span(parts[0], foot.clone().addScaledVector(side, sd), head.clone().addScaledVector(side, sd), 0.09, 0.07, 0.7)
    for (let i = 1; i < n; i++) { const c = foot.clone().lerp(head, i / n); span(parts[0], c.clone().addScaledVector(side, -0.3), c.clone().addScaledVector(side, 0.3), 0.05, 0.05, 0.85) }
  }
  parts.forEach((list, shape) => {
    if (!list.length) return
    const mesh = new THREE.InstancedMesh(shape ? log : box, treeMat, list.length)
    mesh.frustumCulled = false
    list.forEach((p, i) => { mesh.setMatrixAt(i, p.m); mesh.setColorAt(i, new THREE.Color(0.55 * p.tone, 0.4 * p.tone, 0.25 * p.tone)) })
    scene.add(mesh)
  })
}
}
// The pathability overlay (the pack's graph.bin, scripts/v13-graph.mjs): a 3 m disc at each walked room's centre, the ways between rooms, each slide slope (orange, walked down only) and a curtain along each sector boundary; a layer with no paths yet shows the curtains alone. A line is 3 px wide near the camera and 1 px past 100 m. A disc or line the ground hides shows through it at half strength within SEEN[0] m of the camera, fading out by SEEN[1] m, so far paths never show through mountains. Built on first use; &paths=1 opens with it on.
const SEEN = [50, 100]
const FAR_THIN = 'vNear = length( ( position.y < 0.5 ) ? start.xyz : end.xyz ); offset *= mix( linewidth, 1.0, smoothstep( 80.0, 100.0, vNear ) );'
const fade = (a) => `${a} * ( 1.0 - smoothstep( ${SEEN[0].toFixed(1)}, ${SEEN[1].toFixed(1)}, vNear ) )`
// The hidden copy of a basic material: drawn only behind the ground, at half strength fading out with distance.
function behind(color) {
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.5, depthFunc: THREE.GreaterDepth, depthWrite: false })
  mat.onBeforeCompile = (s) => {
    s.vertexShader = 'varying float vNear;\n' + s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvNear = length( mvPosition.xyz );')
    s.fragmentShader = 'varying float vNear;\n' + s.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>\ngl_FragColor.a = ${fade('gl_FragColor.a')};`)
  }
  return mat
}
function pathLines(positions, color) {
  const geo = new LineSegmentsGeometry().setPositions(positions), out = []
  for (const hidden of [false, true]) {
    const mat = new LineMaterial({ color, linewidth: 3, ...(hidden ? { transparent: true, opacity: 0.5, depthFunc: THREE.GreaterDepth, depthWrite: false } : {}) })
    const tail = 'gl_FragColor = vec4( diffuseColor.rgb, alpha );'
    if (!mat.vertexShader.includes('offset *= linewidth;') || !mat.fragmentShader.includes(tail)) throw new Error('LineMaterial shader changed: the far 1 px and hidden fade hooks need new anchors')
    mat.vertexShader = 'varying float vNear;\n' + mat.vertexShader.replace('offset *= linewidth;', FAR_THIN)
    mat.fragmentShader = 'varying float vNear;\n' + mat.fragmentShader.replace(tail, hidden ? `gl_FragColor = vec4( diffuseColor.rgb, ${fade('alpha')} );` : tail)
    const lines = new LineSegments2(geo, mat)
    lines.frustumCulled = false
    out.push(lines)
  }
  return out
}
let pathsOn = false
function showPaths() {
  pathsOn = !pathsOn; togglePaths.textContent = pathsOn ? 'Hide paths' : 'Show paths'
  for (const p of packs) { if (pathsOn) makePaths(p); if (p.paths) p.paths.visible = pathsOn }
}
function makePaths(L) {
  if (L.paths) return
  const g = new Float32Array(L.graph)
  // graph.bin (scripts/v16-graph.mjs): a header of counts, rooms (x, y, z, gx, gz, main), then main ways, other ways, sector bounds, slides and one-way ways as segments.
  const [nr, nm, no, nb, ns, n1] = g, at = { o: 8 }, take = (n, w) => { const p = g.subarray(at.o, at.o + n * w); at.o += n * w; return p }
  const rooms = take(nr, 6), mainWays = take(nm, 6), otherWays = take(no, 6), bounds = take(nb, 6), slides = take(ns, 6), oneWays = take(n1, 6)
  const paths = L.paths = new THREE.Group()
  const blue = 0x1560ff, purple = 0x9b40ff, amber = 0xffb000
  // Room nodes: main blue, the rest purple.
  for (const [main, color] of [[1, blue], [0, purple]]) {
    const ids = []
    for (let i = 0; i < nr; i++) if (rooms[i * 6 + 5] === main) ids.push(i)
    if (!ids.length) continue
    const disc = new THREE.CircleGeometry(1.5, 20).rotateX(-Math.PI / 2), discs = new THREE.InstancedMesh(disc, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }), ids.length)
    const m = new THREE.Matrix4(), qt = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), nrm = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1)
    ids.forEach((i, k) => discs.setMatrixAt(k, m.compose(new THREE.Vector3(rooms[i * 6], rooms[i * 6 + 1] + 0.45, rooms[i * 6 + 2]), qt.setFromUnitVectors(up, nrm.set(-rooms[i * 6 + 3], 1, -rooms[i * 6 + 4]).normalize()), one)))
    const hidden = new THREE.InstancedMesh(disc, behind(color), ids.length)
    hidden.instanceMatrix = discs.instanceMatrix
    discs.frustumCulled = hidden.frustumCulled = false
    paths.add(discs, hidden)
  }
  if (nm) paths.add(...pathLines(mainWays, blue))
  if (no) paths.add(...pathLines(otherWays, purple))
  if (n1) paths.add(...pathLines(oneWays, amber))
  if (ns) paths.add(...pathLines(slides, 0xff7a00))
  // A sector boundary: a curtain from under the ground to 14 m over it.
  const pos = new Float32Array(nb * 18)
  for (let i = 0; i < nb; i++) { const b = bounds.subarray(i * 6, i * 6 + 6), [x0, y0, z0, x1, y1, z1] = b; pos.set([x0, y0 - 3, z0, x1, y1 - 3, z1, x1, y1 + 14, z1, x0, y0 - 3, z0, x1, y1 + 14, z1, x0, y0 + 14, z0], i * 18) }
  const curtain = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)), new THREE.MeshBasicMaterial({ color: 0xff3fb4, transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false }))
  curtain.frustumCulled = false
  paths.add(curtain)
  L.group.add(paths)
}
togglePaths.addEventListener('click', showPaths)

// The tile overlay: each tile tinted and edged by its level, with a tag that says the level, the error that level aims for and its triangles. The button, L, or tiles=1 in the URL.
const tags = new THREE.Group(), toggleTiles = hud.querySelector('.qa-toggle-tiles')
tags.visible = false; scene.add(tags)
function tagOf(t) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), level = viewOf(t.pack).index.levels[t.l] // none: a sheet of the rest of the island round a lone sector
  c.width = 256; c.height = 96
  g.fillStyle = `rgb(${LEVEL_TINT[Math.min(t.l, 5)].map((v) => v * 255).join(',')})`; g.fillRect(0, 0, 256, 96)
  g.fillStyle = '#000'; g.textAlign = 'center'; g.font = 'bold 48px monospace'; g.fillText(level ? `L${t.l}` : 'rest', 128, 42); g.font = '28px monospace'; g.fillText(`${level ? `${level.err} m ` : ''}${((t.is[2] - t.is[1]) / 3000).toFixed(1)}k`, 128, 82)
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), sizeAttenuation: false, depthTest: false, transparent: true, opacity: 0.85 }))
  s.scale.set(0.064, 0.024, 1); s.position.set(t.x + t.s / 2, (t.y0 + t.y1) / 2, t.z + t.s / 2); tags.add(s)
  return (t.tag = s)
}
function label() {
  const on = new Set(shown.map(([t]) => t.tag ?? tagOf(t)))
  for (const s of tags.children) s.visible = on.has(s)
}
function showTiles() {
  tint.uTint.value = 1 - tint.uTint.value; tags.visible = !!tint.uTint.value; toggleTiles.textContent = tags.visible ? 'Hide tiles (L)' : 'Show tiles (L)'
}
toggleTiles.addEventListener('click', showTiles)
const sea = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2), water)
// The deep: one colour under the sea wherever the sea bed is deeper than 12 m or absent.
const deep = new THREE.Mesh(sea.geometry, new THREE.ShaderMaterial({
  uniforms: shared,
  vertexShader: /* glsl */ `varying vec3 vPos; void main() { vPos = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0); }`,
  fragmentShader: /* glsl */ `uniform vec3 uHaze; varying vec3 vPos; ${NOISE} void main() { gl_FragColor = vec4(tone(haze(DEEP, vPos, cameraPosition, uHaze)), 1.0); }`,
}))
scene.add(sea, deep)

// The ground under (x, z) at or below height y: the highest surface of the level-0 tile there (its triangles decoded once, on first use); NaN where there is none.
function groundAt(x, y, z) {
  const own = all ? ownerAt(x, z) : -1
  let best = NaN
  for (const p of packs) if (!all || own === 255 || p.index.sectors[0] === own) { const g = groundIn(viewOf(p), x, y, z); if (!(g <= best) && !Number.isNaN(g)) best = g }
  return best
}
function groundIn(pack, x, y, z) {
  let { grid } = pack
  if (!grid) {
    const t0 = pack.index.tiles.filter((t) => t.l === 0), s = t0[0].s, ox = Math.min(...t0.map((t) => t.x)), oz = Math.min(...t0.map((t) => t.z))
    grid = pack.grid = { s, ox, oz, cells: new Map(t0.map((t) => [`${Math.round((t.x - ox) / s)},${Math.round((t.z - oz) / s)}`, t])) }
  }
  const t = grid.cells.get(`${Math.floor((x - grid.ox) / grid.s)},${Math.floor((z - grid.oz) / grid.s)}`)
  if (!t) return NaN
  if (!t.xyz) {
    const raw = new Uint16Array(pack.land, t.at, t.nv * 4), w = t.s * 1.25, h = t.y1 - t.y0, v = new Float32Array(t.nv * 3)
    for (let i = 0; i < t.nv; i++) { v[i * 3] = t.x - t.s / 8 + (raw[i * 4] / 65535) * w; v[i * 3 + 1] = t.y0 + (raw[i * 4 + 1] / 65535) * h; v[i * 3 + 2] = t.z - t.s / 8 + (raw[i * 4 + 2] / 65535) * w }
    t.xyz = v; t.idx = new Uint16Array(pack.land, t.at + t.nv * 20 + t.is[1] * 2, t.is[2] - t.is[1])
  }
  const v = t.xyz, ix = t.idx, EPS = -1e-4
  let best = NaN
  for (let i = 0; i < ix.length; i += 3) {
    const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3, ax = v[a], az = v[a + 2], bx = v[b], bz = v[b + 2], cx = v[c], cz = v[c + 2]
    if ((x < ax && x < bx && x < cx) || (x > ax && x > bx && x > cx) || (z < az && z < bz && z < cz) || (z > az && z > bz && z > cz)) continue
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
    if (Math.abs(d) < 1e-6) continue
    const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2
    if (l1 < EPS || l2 < EPS || l3 < EPS) continue
    const h = l1 * v[a + 1] + l2 * v[b + 1] + l3 * v[c + 1]
    if (h <= y + 1e-3 && !(h <= best)) best = h
  }
  return best
}

// Which sector owns each 8 m of the island (255: none), as the packs beside each other need to know.
const all = first === 'all'
let ownerAt = null
async function loadOwners() {
  const r = await fetch('/world-v17/sectors.bin')
  if (!r.ok) throw new Error(`no sectors.bin in public/world-v17. Any bake writes it: ${BAKE} 0 --name s0`)
  const at = new Uint8Array(await r.arrayBuffer()), n = Math.sqrt(at.length), t = new THREE.DataTexture(at, n, n, THREE.RedFormat)
  t.unpackAlignment = 1; t.needsUpdate = true; owners.uOwners.value = t
  const cell = (v) => Math.max(0, Math.min(n - 1, Math.floor(((v + HALF) / (2 * HALF)) * n)))
  ownerAt = (x, z) => at[cell(z) * n + cell(x)]
  // The sectors by how near each comes to the camera.
  const [x, , z] = (q.get('cam') ?? q.get('eye')?.replace(',', ',0,') ?? '1500,0,-300').split(',').map(Number), far = new Array(10).fill(Infinity)
  at.forEach((s, k) => { if (s < 10) far[s] = Math.min(far[s], Math.hypot((((k % n) + 0.5) / n) * 2 * HALF - HALF - x, ((Math.floor(k / n) + 0.5) / n) * 2 * HALF - HALF - z)) })
  return far.map((_, s) => s).sort((a, b) => far[a] - far[b])
}
let pack, loading = all
try {
  const order = all ? await loadOwners() : []
  pack = await fetchPack(all ? `s${order[0]}` : first)
  loadPack(pack)
  // The other sectors follow one at a time, while the first is flown over.
  if (all) (async () => { for (const s of order.slice(1)) { const p = await fetchPack(`s${s}`); loadPack(p); if (pathsOn) makePaths(p); if (layer !== 'finished') await openLayer(layer) } loading = false; spinner.hidden = true; window.__idle = true })().catch((e) => { news = `\n${e.message}`; spinner.hidden = true; throw e })
} catch (e) { hud.style.display = ''; hudText.textContent = e.message; spinner.hidden = true; throw e }
if (!all) { spinner.hidden = true; window.__idle = true }
if (q.get('paths') === '1') showPaths()
if (q.get('tiles') === '1') showTiles()
if (q.has('layer')) openLayer(q.get('layer'))

// Camera: position and target from the URL (cam), or standing on the ground (eye), else a view of the start from the sea.
const st = pack.index.start, STEP = 1, TALL = 1.7
let yaw = 0, pitch = 0, walk = false, settle = false, feet = 0, fall = 0, tall = TALL, calm = 0
const aim = () => camera.lookAt(camera.position.x + Math.sin(yaw) * Math.cos(pitch), camera.position.y + Math.sin(pitch), camera.position.z + Math.cos(yaw) * Math.cos(pitch))
function setCam(c) {
  if (c.length !== 6 || !c.every(Number.isFinite)) throw new Error(`cam wants six numbers (x,y,z of the eye, then of what it looks at), got "${q.get('cam')}"`)
  camera.position.set(c[0], c[1], c[2])
  yaw = Math.atan2(c[3] - c[0], c[5] - c[2]); pitch = Math.atan2(c[4] - c[1], Math.hypot(c[3] - c[0], c[5] - c[2]))
  walk = false; calm = 0; window.__shot = false; aim()
}
// eye=x,z,heading,pitch,height: heading in degrees clockwise from north.
function setEye(x, z, head = 0, tilt = 0, height = TALL) {
  camera.position.set(x, 0, z)
  yaw = Math.PI - (head * Math.PI) / 180; pitch = (tilt * Math.PI) / 180; tall = height
  walk = settle = true; calm = 0; window.__shot = false
}
if (q.get('eye')) setEye(...q.get('eye').split(',').map(Number))
else setCam((q.get('cam') ?? `${st[0]},${st[1] + 70},${st[2] + 190},${st[0]},${st[1] + 10},${st[2] - 60}`).split(',').map(Number))
window.__cam = (...c) => setCam(c)
window.__eye = setEye

// Flying as in v2-v3 (src/player.js LOCOMOTION): speed runs from LOW m/s at 2 m above the ground to HIGH at 500 m, and the camera keeps CLEAR m off the ground.
const keys = new Set(), canvas = renderer.domElement, LOW = 10, HIGH = 1000, CLEAR = 2, DOUBLE_TAP_MS = 320
let tap = 0
// Walking starts on the ground under the camera.
function toggleWalk() {
  let g = groundAt(camera.position.x, camera.position.y, camera.position.z)
  if (Number.isNaN(g)) g = groundAt(camera.position.x, 900, camera.position.z)
  walk = !walk && !Number.isNaN(g)
  feet = g; fall = 0; tall = TALL; tap = 0
}
addEventListener('keydown', (e) => {
  if (e.code === 'Space') e.preventDefault()
  if (e.repeat) return
  keys.add(e.code)
  if (e.code === 'KeyG') toggleWalk()
  if (/^Digit[1-5]$/.test(e.code)) openLayer(e.code === 'Digit4' ? (layer === 'planned' ? 'settled' : 'planned') : LAYERS.find(([, t]) => t[0] === e.code[5])[0])
  if (e.code === 'KeyT') setDetail(DETAIL[(DETAIL.findIndex(([v]) => v === detail) + 1) % DETAIL.length][0])
  if (e.code === 'KeyL') showTiles()
  if (e.code === 'KeyF') setFine(!fine)
  if (e.code === 'KeyC' && !e.metaKey && !e.ctrlKey) copyCoords()
  if (e.code !== 'Space') return
  // Space takes off from a walk; a double tap in flight lands.
  const now = performance.now()
  if (walk || now - tap < DOUBLE_TAP_MS) toggleWalk(); else tap = now
})
addEventListener('keyup', (e) => keys.delete(e.code))
addEventListener('blur', () => keys.clear())
canvas.addEventListener('click', () => { if (document.pointerLockElement !== canvas) canvas.requestPointerLock() })
addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas) { yaw -= e.movementX * 0.0022; pitch = Math.max(-1.5, Math.min(1.5, pitch - e.movementY * 0.0022)) } })
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix() })

const clock = (t) => new Date(t).toLocaleString('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
/** What the readout says of a pack: the one the camera is over. */
function about(p) {
  const fails = p.gates.flatMap((g) => g ?? [])
  return `v17 "${p.name}"${all ? ` of the whole island (${packs.length} of 10 sectors loaded)` : ''}, baked ${clock(p.baked)}, ${fails.length ? `fails: ${fails.join('; ')}` : p.gates.includes(null) ? 'not checked yet' : 'passed every check'}`
}
setInterval(async () => { for (const p of packs) { const r = await fetch(`${p.base}/index.json`, { method: 'HEAD' }); if (r.ok && r.headers.get('Last-Modified') !== p.baked) news = `\nA NEWER BAKE OF ${p.name} IS READY (${clock(r.headers.get('Last-Modified'))}): reload the page` } }, 30000)
const sectors = hud.querySelector('.qa-sectors')
for (const [w, text] of [['all', 'island'], ...Array.from({ length: 10 }, (_, i) => [`s${i}`, `s${i}`])]) { const a = document.createElement('a'); a.href = `?w=${w}`; a.textContent = text; sectors.append(a) }
let last = performance.now(), stamp = 0, ticks = 0
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000), p = camera.position
  last = now; ticks++
  const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0), shift = keys.has('ShiftLeft') || keys.has('ShiftRight'), u = (keys.has('Space') ? 1 : 0) - (shift ? 1 : 0)
  if (settle) {
    const g = groundAt(p.x, 900, p.z)
    if (Number.isNaN(g)) throw new Error(`eye=${p.x},${p.z}: no ground there`)
    feet = Math.max(g, 0); p.y = feet + tall
    if (ticks > 3) settle = false
  } else if (walk) {
    // On foot: a rise of up to STEP within reach of a stride is climbed, anything taller stops you, and any drop is taken.
    const speed = (shift ? 11 : 4.5) * dt, dx = Math.sin(yaw) * f - Math.cos(yaw) * s, dz = Math.cos(yaw) * f + Math.sin(yaw) * s, l = Math.hypot(dx, dz)
    if (l > 0) {
      const ahead = groundAt(p.x + (dx / l) * 0.6, feet + 1.5, p.z + (dz / l) * 0.6)
      if (ahead - feet <= STEP) { p.x += (dx / l) * speed; p.z += (dz / l) * speed }
    }
    const g = groundAt(p.x, feet + 1.5, p.z)
    if (!Number.isNaN(g)) {
      if (feet > g + 0.05) { fall += 22 * dt; feet = Math.max(g, feet - fall * dt) } else { fall = 0; feet += (g - feet) * Math.min(1, 14 * dt) }
    }
    p.y = feet + tall
  } else if (f || s || u) {
    // The ground is looked for from just over the camera, then from the sky (the camera is under an overhang or in the rock), else it is the sea.
    const under = () => { let g = groundAt(p.x, p.y + CLEAR, p.z); if (Number.isNaN(g)) g = groundAt(p.x, 900, p.z); return Number.isNaN(g) ? 0 : Math.max(g, 0) }
    const speed = (LOW + (HIGH - LOW) * Math.max(0, Math.min(1, (p.y - under() - 2) / 498))) * dt
    p.x += (Math.sin(yaw) * Math.cos(pitch) * f - Math.cos(yaw) * s) * speed
    p.z += (Math.cos(yaw) * Math.cos(pitch) * f + Math.sin(yaw) * s) * speed
    p.y = Math.max(p.y + (Math.sin(pitch) * f + u) * speed, under() + CLEAR)
  }
  aim()
  const made = lod()
  sky.position.copy(p); sea.position.set(p.x, 0, p.z); deep.position.set(p.x, -12, p.z)
  renderer.render(scene, camera)
  calm = !settle && made ? calm + 1 : 0
  window.__shot = calm >= 3 && spinner.hidden
  if (now - stamp > 500) {
    stamp = now
    const { n, tiles } = inView(), k = (n) => `${(n / 1000).toFixed(0)}k`
    const t = [p.x + Math.sin(yaw) * Math.cos(pitch) * 100, p.y + Math.sin(pitch) * 100, p.z + Math.cos(yaw) * Math.cos(pitch) * 100], c = [p.x, p.y, p.z, ...t].map((v) => v.toFixed(0)).join(',')
    camText = `cam=${c}`
    hudText.textContent = `${about(packs.find((k) => all && k.index.sectors[0] === ownerAt(p.x, p.z)) ?? pack)}${news}\nground in view${packs.some((p) => p.layer) ? ` (${LAYERS.find(([n]) => n === layer)[1]})` : ''}: ${k(n)} triangles in ${tiles} draw calls${shown.reach < 1 ? `; to fit the budget every level is drawn in to ${Math.round(shown.reach * 100)}% of its distance` : ''}\n${walk ? 'on foot (climbs 0.9 m, drops off anything): WASD, shift = run, space = fly' : 'flying: WASD, space = up, shift = down, faster the higher you are; double-tap space = walk'}${document.pointerLockElement === canvas ? '' : '; click to capture the mouse'}; C = copy coords\n${camText}`
    if (f || s || u || !(q.get('cam') || q.get('eye'))) { q.delete('eye'); q.set('cam', c); history.replaceState(null, '', `?${q}`) }
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
