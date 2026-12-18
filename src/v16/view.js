// Viewer for the v16 island: the baked coarse tiles (scripts/v16-bake.mjs) far off, finer ones built in workers near the camera. URL: ?w=<bake name>&cam=x,y,z,tx,ty,tz or &eye=x,z,heading,pitch,height, &fov=55&hud=0&trees=0&lod=1&fine=0&solo=1 (load no layer but this one). Click to capture the mouse (Esc frees it); WASD flies, space up, shift down, faster the higher above the ground; double-tap space (or G) to walk, space to take off again; the address bar follows the camera.
import THREE from '../three-instance.js'
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/addons/lines/LineMaterial.js'
import { SNOW_VERT, SNOW_FRAG } from '../snow-light.js'

const q = new URLSearchParams(location.search), first = q.get('w') ?? 'joined'
const hud = document.querySelector('#hud'), hudText = hud.querySelector('.qa-hud-text'), copyCam = hud.querySelector('.qa-copy-cam'), spinner = hud.querySelector('.qa-loading')
let camText = ''
// The readout's cam=... line to the clipboard: the button, or C while the mouse is captured.
const copyCoords = () => navigator.clipboard.writeText(camText).then(() => { copyCam.textContent = 'Copied'; setTimeout(() => { copyCam.textContent = 'Copy my coords' }, 1200) })
copyCam.addEventListener('click', copyCoords)
const togglePaths = hud.querySelector('.qa-toggle-paths')
// One button per layer that has a bake under its own name; each shows that bake in place of the one on screen (openLayer). Keys 1 to 5 do the same.
const LAYERS = [['macro', '1 Heightmap'], ['land', '2 Landforms'], ['coast', '3 Coast'], ['slabs', '4 Slabs'], ['joined', '5 Refined']]
const baked = await Promise.all(LAYERS.map(([layer]) => fetch(`/world-v16/${layer}/index.json`, { method: 'HEAD' }).then((r) => r.ok)))
const buttons = new Map()
LAYERS.forEach(([layer, label], i) => {
  if (!baked[i]) return
  const b = document.createElement('button')
  b.type = 'button'; b.className = `qa-layer qa-layer-${layer}`; b.textContent = label
  b.addEventListener('click', () => openLayer(layer))
  buttons.set(layer, b)
  hud.querySelector('.qa-layers').appendChild(b)
})
if (q.get('hud') === '0') hud.style.display = 'none'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight)
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(Number(q.get('fov') ?? 55), innerWidth / innerHeight, 0.5, 9000)

const sun = new THREE.Vector3()
const SKY = { zenith: new THREE.Color(0.2, 0.42, 0.78), horizon: new THREE.Color(0.72, 0.84, 0.94), haze: new THREE.Color(0.66, 0.78, 0.9) }
const shared = { uSun: { value: sun }, uZenith: { value: SKY.zenith }, uHorizon: { value: SKY.horizon }, uHaze: { value: SKY.haze } }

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

const land = new THREE.ShaderMaterial({
  uniforms: shared,
  vertexShader: /* glsl */ `
    attribute vec4 color; attribute vec4 aux;
    varying vec3 vPos; varying vec3 vNor; varying vec4 vCol; varying vec4 vAux;
    ${SNOW_VERT}
    void main() { vPos = position; vNor = normalize(normal.xyz); vCol = color; vAux = aux; lightSnow(vNor, color.rgb, aux.r, aux.g); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uSun, uZenith, uHorizon, uHaze;
    varying vec3 vPos; varying vec3 vNor; varying vec4 vCol; varying vec4 vAux;
    ${NOISE}
    ${SNOW_FRAG}
    void main() {
      float rock = vCol.a, ao = vAux.r, lit = vAux.g, snow = vAux.b;
      vec3 n = normalize(vNor);
      vec3 albedo = pow(vCol.rgb, vec3(2.2));
      float fine = mix(0.5, vnoise(vPos * vec3(1.7, 3.4, 1.7)), clamp(1.4 - distance(vPos, cameraPosition) / 120.0, 0.0, 1.0)), mid = vnoise(vPos * 0.31), broad = vnoise(vPos * 0.06);
      float near = clamp(1.3 - distance(vPos, cameraPosition) / 60.0, 0.0, 1.0);
      float streak = mix(0.5, vnoise(vPos * vec3(1.3, 0.11, 1.3) + 7.0), near), bed = mix(0.5, vnoise(vPos * vec3(0.13, 2.6, 0.13) + 3.0), near);
      vec3 rockC = albedo * (0.68 + 0.24 * fine + 0.2 * mid + 0.2 * streak + 0.16 * bed);
      vec3 turf = albedo * (0.68 + 0.2 * mid + 0.22 * broad + 0.3 * mix(0.5, vnoise(vPos * vec3(7.0, 1.0, 7.0)), near));
      turf = mix(turf, turf * vec3(1.25, 1.08, 0.6), smoothstep(0.42, 0.75, vnoise(vPos * 0.023 + 3.0)));
      albedo = mix(turf, rockC, rock);
      albedo = mix(albedo, vec3(0.93, 0.95, 1.0) * (0.9 + 0.1 * mid), snow * 0.6);
      albedo = mix(albedo, albedo * vec3(0.4, 0.85, 0.85), smoothstep(0.2, -1.2, vPos.y));

      float ndl = dot(n, uSun), direct = smoothstep(-0.05, 0.4, ndl) * (0.55 + 0.45 * max(ndl, 0.0)) * lit;
      vec3 sky = mix(vec3(0.34, 0.4, 0.62), vec3(0.5, 0.64, 0.9), n.y * 0.5 + 0.5) * (0.35 + 0.65 * ao);
      vec3 bounce = vec3(0.5, 0.42, 0.26) * (0.5 - 0.5 * n.y) * 0.5 * ao;
      vec3 c = albedo * (vec3(1.0, 0.9, 0.72) * 1.5 * direct * (0.6 + 0.4 * ao) + sky * 0.6 + bounce);
      c = mix(c, snowLight(), snow);
      c = mix(c, DEEP, smoothstep(-1.5, -12.0, vPos.y));
      gl_FragColor = vec4(tone(haze(c, vPos, cameraPosition, uHaze)), 1.0);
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

/** A tile buffer (layout: buildTile in tile.js) as [land geometry, water geometry or null, triangles]. */
function readTile(buf) {
  const [nv, ni, nw] = new Uint32Array(buf, 0, 3), g = new THREE.BufferGeometry()
  let o = 12
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, o, nv * 3), 3)); o += nv * 12
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, o, nv * 4), 4, true)); o += nv * 4
  g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(buf, o, nv * 4), 4, true)); o += nv * 4
  g.setAttribute('aux', new THREE.BufferAttribute(new Uint8Array(buf, o, nv * 4), 4, true)); o += nv * 4
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, o, ni), 1)); o += ni * 4
  if (!nw) return [g, null, ni / 3]
  const w = new THREE.BufferGeometry()
  w.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, o, nw * 3), 3))
  return [g, w, ni / 3]
}

// Levels of detail. A tile of level L is SIZE[L] metres across at SIZE[L] / 64 metres a cell, and gives way to its four quarters once the camera is within SPLIT[L] of it. Level 3 is the bake; workers build the rest from the same plan. ?lod=2 doubles the distances, ?fine=1 stops at level 1.
const SIZE = [32, 64, 128, 256], SPLIT = [0, 48, 130, 300].map((d) => d * Number(q.get('lod') ?? 1)), KEEP = 1.15, finest = Number(q.get('fine') ?? 0)
const NONE = 0, QUEUED = 1, BUILDING = 2, READY = 3
const makeNode = (L, x, z, level, ymin, ymax) => ({ L, x, z, level, ymin, ymax, kids: null, land: null, water: null, tris: 0, state: NONE, split: false, seen: 0, dist: 0, dead: false })
function attach(node, buf) {
  const [g, w, tris] = readTile(buf), size = SIZE[node.level]
  let ymin = Infinity, ymax = -Infinity
  for (let p = g.attributes.position.array, i = 1; i < p.length; i += 3) { if (p[i] < ymin) ymin = p[i]; if (p[i] > ymax) ymax = p[i] }
  node.ymin = ymin; node.ymax = ymax; node.tris = tris
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(node.x + size / 2, (ymin + ymax) / 2, node.z + size / 2), Math.hypot(size, size, ymax - ymin) / 2 + size / 8)
  node.land = new THREE.Mesh(g, land); node.land.visible = false; node.L.group.add(node.land)
  if (w) { w.boundingSphere = g.boundingSphere; node.water = new THREE.Mesh(w, water); node.water.visible = false; node.L.group.add(node.water) }
}

// A layer is one bake with everything of it under one group. Every loaded layer keeps the tiles round the camera built, whichever is on screen, so showing another swaps two groups and waits for nothing. cur is the one on screen.
const layers = new Map(), loading = new Map(), named = new Map()
let cur = null

// One pool of workers builds for every layer. A worker learns a bake (makes its plan, 15 s of work) before it builds for it: LEARN workers at a time for the layer on screen, one for the others. More at once only slows each (Chrome, 10 cores: 2 learn in 15 s, 6 in 25 s), so the first two build the nearest tiles while the rest learn.
const LEARN = 2, jobs = new Map(), free = [], queue = []
let nextId = 0, learning = 0
for (let i = Math.max(2, Math.min(6, (navigator.hardwareConcurrency ?? 4) - 2)); i > 0; i--) {
  const w = new Worker(new URL('./tile-worker.js', import.meta.url), { type: 'module' })
  w.knows = new Set()
  w.onmessage = (e) => {
    const m = e.data
    free.push(w)
    if (m.sig !== undefined) { const L = named.get(m.bake); w.knows.add(m.bake); learning--; L.stale ||= m.sig !== L.index.sig; return }
    const node = jobs.get(m.id)
    jobs.delete(m.id)
    if (node.dead) return
    if (m.buf) attach(node, m.buf)
    node.state = READY
  }
  w.onerror = (e) => { hud.style.display = ''; hudText.textContent = `tile worker failed: ${e.message}`; throw new Error(`tile worker: ${e.message}`) }
  free.push(w)
}
const teach = (w, L) => { learning++; w.postMessage({ bake: L.name, seed: L.index.seed, layer: L.index.layer, dents: L.dents }) }

// Tiles out of view wait behind those in it, as if OUT m further off.
const OUT = 300, view = new THREE.Frustum(), box = new THREE.Box3(), vp = new THREE.Matrix4()
const inView = (n) => { const s = SIZE[n.level]; return view.intersectsBox(box.set(box.min.set(n.x, n.ymin, n.z), box.max.set(n.x + s, n.ymax, n.z + s))) }
let tick = 0, waiting = 0
function distTo(n) { const s = SIZE[n.level], p = camera.position; return Math.hypot(Math.max(n.x - p.x, 0, p.x - n.x - s), Math.max(n.ymin - p.y, 0, p.y - n.ymax), Math.max(n.z - p.z, 0, p.z - n.z - s)) }
function visit(n) {
  n.seen = tick
  if (n.level > finest && distTo(n) < SPLIT[n.level] * (n.split ? KEEP : 1)) {
    if (!n.kids) { const h = SIZE[n.level] / 2; n.kids = [0, 1, 2, 3].map((c) => makeNode(n.L, n.x + (c & 1) * h, n.z + (c >> 1) * h, n.level - 1, n.ymin, n.ymax)) }
    let ready = true
    for (const k of n.kids) {
      k.seen = tick
      if (k.state === READY) continue
      // The layer on screen is built first, the others behind it.
      ready = false; k.dist = distTo(k) + (n.L === cur ? 0 : 1e6) + (inView(k) ? 0 : OUT)
      if (k.state === NONE) { k.state = QUEUED; queue.push(k) }
    }
    // A tile stays on screen until all four quarters can replace it.
    if (ready) { n.split = true; for (const k of n.kids) visit(k); return }
    if (n.L === cur) waiting++
  }
  n.split = false
  if (n.land) n.L.shown.push(n)
}
function drop(n) {
  n.dead = true
  if (n.kids) n.kids.forEach(drop)
  for (const m of [n.land, n.water]) if (m) { n.L.group.remove(m); m.geometry.dispose() }
}
function prune(n) {
  if (!n.kids) return
  if (!n.split && n.kids.every((k) => k.seen < tick - 600)) { n.kids.forEach(drop); n.kids = null } else n.kids.forEach(prune)
}
function lod() {
  tick++; waiting = 0
  camera.updateMatrixWorld(); view.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  for (const L of layers.values()) {
    for (const n of L.shown) { n.land.visible = false; if (n.water) n.water.visible = false }
    L.shown = []
    for (const r of L.roots) visit(r)
    for (const n of L.shown) { n.land.visible = true; if (n.water) n.water.visible = true }
  }
  // Forget what the camera left behind, then hand the nearest waiting tiles to the free workers.
  for (let i = queue.length - 1; i >= 0; i--) if (queue[i].dead || queue[i].seen < tick - 30) { queue[i].state = NONE; queue.splice(i, 1) }
  while (free.length && queue.length) {
    let b = 0
    for (let i = 1; i < queue.length; i++) if (queue[i].dist < queue[b].dist) b = i
    const n = queue[b], L = n.L, wi = free.findIndex((w) => w.knows.has(L.name))
    if (wi < 0) {
      if (learning >= (L === cur ? LEARN : 1)) break
      teach(free.pop(), L)
      continue
    }
    const id = nextId++
    queue.splice(b, 1); jobs.set(id, n); n.state = BUILDING
    free.splice(wi, 1)[0].postMessage({ id, bake: L.name, x: n.x, z: n.z, size: SIZE[n.level], res: SIZE[n.level] / 64 })
  }
  if (tick % 120 === 0) for (const L of layers.values()) L.roots.forEach(prune)
  window.__idle = waiting === 0
  if (spinner.hidden !== window.__idle) spinner.hidden = window.__idle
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
async function dress(L) {
const { index, base, group: scene } = L
if (index.trees && q.get('trees') !== '0') {
  const t = new Float32Array(await (await fetch(`${base}/trees.bin`)).arrayBuffer()), n = t.length / 5, rnd = (i, s) => { const v = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return v - Math.floor(v) }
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
if (index.bridges.length + index.ladders.length) {
  const box = new THREE.BoxGeometry(1, 1, 1), log = new THREE.CylinderGeometry(0.5, 0.43, 1, 9).rotateX(Math.PI / 2)
  for (const g of [box, log]) g.setAttribute('leaf', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1))
  const parts = [[], []], m = new THREE.Matrix4(), qt = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), V = (x, y, z) => new THREE.Vector3(x, y, z)
  const rnd = (i, k) => { const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v) }
  // A unit shape stretched from p to q (its z axis along the span), w wide and h tall.
  const span = (list, p, q, w, h, tone) => list.push({ m: m.compose(p.clone().add(q).multiplyScalar(0.5), qt.setFromUnitVectors(Z, q.clone().sub(p).normalize()), V(w, h, p.distanceTo(q))).clone(), tone })
  index.bridges.forEach((br, bi) => {
    const a = V(...br.a), b = V(...br.b), len = a.distanceTo(b), along = b.clone().sub(a).normalize(), side = V(b.z - a.z, 0, a.x - b.x).normalize(), w = br.w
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
  for (const L of index.ladders) {
    const foot = V(...L.a), head = V(...L.b), side = V(foot.z - head.z, 0, head.x - foot.x).normalize(), n = Math.floor(foot.distanceTo(head) / 0.36)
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
// The pathability overlay of the layer on screen (the bake's graph.bin, scripts/v13-graph.mjs): a 3 m disc at each walked room's centre, the ways between rooms, each slide slope (orange, walked down only) and a curtain along each sector boundary; a layer with no paths yet shows the curtains alone. A line is 3 px wide near the camera and 1 px past 100 m. A disc or line the ground hides shows through it at half strength within SEEN[0] m of the camera, fading out by SEEN[1] m, so far paths never show through mountains. Built on first use; &paths=1 opens with it on.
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
async function showPaths() {
  const L = cur
  if (L.paths) { L.paths.visible = !L.paths.visible; togglePaths.textContent = L.paths.visible ? 'Hide paths' : 'Show paths'; return }
  togglePaths.textContent = 'Loading paths'
  const got = await fetch(`${L.base}/graph.bin`)
  if (!got.ok) { togglePaths.textContent = 'No paths in this bake'; throw new Error(`no graph.bin in bake "${L.name}": bake it again`) }
  const g = new Float32Array(await got.arrayBuffer())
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
  if (L === cur) togglePaths.textContent = 'Hide paths'
}
togglePaths.addEventListener('click', showPaths)
const sea = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2), water)
// The deep: one colour under the sea wherever the sea bed is deeper than 12 m or absent.
const deep = new THREE.Mesh(sea.geometry, new THREE.ShaderMaterial({
  uniforms: shared,
  vertexShader: /* glsl */ `varying vec3 vPos; void main() { vPos = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0); }`,
  fragmentShader: /* glsl */ `uniform vec3 uHaze; varying vec3 vPos; ${NOISE} void main() { gl_FragColor = vec4(tone(haze(DEEP, vPos, cameraPosition, uHaze)), 1.0); }`,
}))
scene.add(sea, deep)

// The ground under (x, z) at or below height y, from the tiles on screen; NaN where there is none.
const ray = new THREE.Raycaster(), DOWN = new THREE.Vector3(0, -1, 0), from = new THREE.Vector3()
function groundAt(x, y, z) {
  const lands = []
  for (const n of cur.shown) { const s = SIZE[n.level]; if (x >= n.x - 1 && z >= n.z - 1 && x <= n.x + s + 1 && z <= n.z + s + 1) lands.push(n.land) }
  ray.set(from.set(x, y, z), DOWN)
  const hit = ray.intersectObjects(lands, false)[0]
  return hit ? hit.point.y : NaN
}

const load = (name) => {
  if (!loading.has(name)) loading.set(name, (async () => {
    const base = `/world-v16/${name}`, got = await fetch(`${base}/index.json`)
    if (!got.ok) { hudText.textContent = `No bake named "${name}" in public/world-v16. Bake it: node --max-old-space-size=2500 scripts/v16-bake.mjs ${name} 1 joined`; throw new Error(`no bake at ${base}`) }
    const index = await got.json(), S = index.stats, K = S.kinds
    const dents = index.dents ? new Float32Array(await (await fetch(`${base}/dents.bin`)).arrayBuffer()) : null // the bake's ledge dents (scripts/v16-ledges.mjs)
    const L = { name, base, index, dents, group: new THREE.Group(), roots: null, shown: [], paths: null, stale: false, about: !S.trails ? `v16 "${name}", seed ${index.seed}: the land before any room or path is cut` : `v16 "${name}", seed ${index.seed}: ${S.rooms} rooms, ${S.unreached} lands of 100 m2 or more unreached, ${S.onward} links leading a dead end onward, ${S.ladders} ladders, ${S.tunnels} tunnels, ${K.arch} rock arches, ${K.log} logs, ${K.plank} plank walks, ${K.rope} rope bridges, ${K.bar} sandbars; ${((100 * S.homeCells) / S.cells).toFixed(1)}% of standable ground joined to the start` }
    L.group.visible = false; scene.add(L.group); named.set(name, L)
    // The first layer's plan is started now: it needs nothing the tiles and trees bring.
    if (name === first) for (let i = 0; i < LEARN; i++) teach(free.pop(), L)
    L.roots = await Promise.all(index.tiles.map(async (t) => {
      const n = makeNode(L, t.x, t.z, 3, t.ymin, t.ymax)
      attach(n, await (await fetch(`${base}/${t.file}`)).arrayBuffer()); n.state = READY
      return n
    }))
    await dress(L)
    layers.set(name, L)
    return L
  })())
  return loading.get(name)
}
/** Puts a bake on screen in place of the one there, the camera where it is. */
async function openLayer(name) {
  const L = await load(name)
  if (cur) cur.group.visible = false
  cur = L; L.group.visible = true; sun.set(...L.index.sun)
  for (const [layer, b] of buttons) b.disabled = layer === name
  hudText.textContent = L.about
  togglePaths.textContent = L.paths && L.paths.visible ? 'Hide paths' : 'Show paths'
  q.set('w', name); history.replaceState(null, '', `?${q}`)
}
await openLayer(first)
if (q.get('paths') === '1') showPaths()
// The other baked layers load once the first has settled, unless ?solo=1.
if (q.get('solo') !== '1') (async () => {
  for (const [layer] of LAYERS.filter((_, i) => baked[i])) { while (!window.__idle) await new Promise((r) => setTimeout(r, 400)); await load(layer) }
})()

// Camera: position and target from the URL (cam), or standing on the ground (eye), else a view of the start from the sea.
const st = cur.index.start, STEP = 1, TALL = 1.7
let yaw = 0, pitch = 0, walk = false, settle = false, feet = 0, fall = 0, tall = TALL, calm = 0
const aim = () => camera.lookAt(camera.position.x + Math.sin(yaw) * Math.cos(pitch), camera.position.y + Math.sin(pitch), camera.position.z + Math.cos(yaw) * Math.cos(pitch))
function setCam(c) {
  if (c.length !== 6 || !c.every(Number.isFinite)) throw new Error(`cam wants six numbers (x,y,z of the eye, then of what it looks at), got "${q.get('cam')}"`)
  camera.position.set(c[0], c[1], c[2])
  yaw = Math.atan2(c[3] - c[0], c[5] - c[2]); pitch = Math.atan2(c[4] - c[1], Math.hypot(c[3] - c[0], c[5] - c[2]))
  walk = false; calm = 0; window.__shot = false; aim()
}
// eye=x,z,heading,pitch,height: heading in degrees clockwise from north. The eye rides the top of the ground until the tiles around it are fine.
function setEye(x, z, head = 0, tilt = 0, height = TALL) {
  camera.position.set(x, 0, z)
  yaw = Math.PI - (head * Math.PI) / 180; pitch = (tilt * Math.PI) / 180; tall = height
  walk = settle = true; calm = 0; window.__shot = false
}
if (q.get('eye')) setEye(...q.get('eye').split(',').map(Number))
else setCam((q.get('cam') ?? `${st.x},${st.y + 70},${st.z + 190},${st.x},${st.y + 10},${st.z - 60}`).split(',').map(Number))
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
  if (e.code === 'KeyC' && !e.metaKey && !e.ctrlKey) copyCoords()
  const k = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code)
  if (k >= 0 && baked[k] && LAYERS[k][0] !== cur.name && !e.metaKey && !e.ctrlKey) openLayer(LAYERS[k][0])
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

let last = performance.now(), stamp = 0
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000), p = camera.position
  last = now
  const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0), shift = keys.has('ShiftLeft') || keys.has('ShiftRight'), u = (keys.has('Space') ? 1 : 0) - (shift ? 1 : 0)
  if (!tick) lod()
  if (settle) {
    const g = groundAt(p.x, 900, p.z)
    if (Number.isNaN(g)) throw new Error(`eye=${p.x},${p.z}: no ground there`)
    feet = Math.max(g, 0); p.y = feet + tall
    if (window.__idle && tick > 3) settle = false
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
  lod()
  sky.position.copy(p); sea.position.set(p.x, 0, p.z); deep.position.set(p.x, -12, p.z)
  renderer.render(scene, camera)
  calm = window.__idle && !settle ? calm + 1 : 0
  window.__shot = calm >= 3
  if (now - stamp > 500) {
    stamp = now
    let tris = 0
    const { shown, about, stale } = cur
    for (const n of shown) tris += n.tris
    const t = [p.x + Math.sin(yaw) * Math.cos(pitch) * 100, p.y + Math.sin(pitch) * 100, p.z + Math.cos(yaw) * Math.cos(pitch) * 100], c = [p.x, p.y, p.z, ...t].map((v) => v.toFixed(0)).join(',')
    camText = `cam=${c}`
    hudText.textContent = `${about}\n${shown.length} tiles, ${(tris / 1e6).toFixed(2)} M triangles, building ${jobs.size + queue.length}\n${walk ? 'on foot (climbs 0.9 m, drops off anything): WASD, shift = run, space = fly' : 'flying: WASD, space = up, shift = down, faster the higher you are; double-tap space = walk'}${document.pointerLockElement === canvas ? '' : '; click to capture the mouse'}; C = copy coords${stale ? '\nTHE BAKE IS STALE: run node scripts/v16-bake.mjs' : ''}\n${camText}`
    if (f || s || u || !(q.get('cam') || q.get('eye'))) { q.delete('eye'); q.set('cam', c); history.replaceState(null, '', `?${q}`) }
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
