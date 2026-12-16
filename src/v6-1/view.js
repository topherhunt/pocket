// Viewer for baked v6 tiles (scripts/v6-1-bake.mjs). URL: ?w=<bake name>&cam=x,y,z,tx,ty,tz&fov=55&hud=0. Drag to look, WASD/QE to fly, shift for speed; the address bar follows the camera.
import THREE from '../three-instance.js'
import { SNOW_VERT, SNOW_FRAG } from '../snow-light.js'

const q = new URLSearchParams(location.search), name = q.get('w') ?? 'island', base = `/world-v6-1/${name}`
const hud = document.querySelector('#hud')
if (q.get('hud') === '0') hud.style.display = 'none'

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight)
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(Number(q.get('fov') ?? 55), innerWidth / innerHeight, 0.5, 9000)

const index = await (await fetch(`${base}/index.json`)).json()
const sun = new THREE.Vector3(...index.sun)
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
      vec3 face = normalize(cross(dFdx(vPos), dFdy(vPos))), n = normalize(mix(normalize(vNor), face, rock * 0.55));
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

/** A tile file: Uint32 [verts, indices], then Float32 positions (3 each), Int8 normals (4), Uint8 colour + rock (4), Uint8 ao, sun, snow, spare (4), Uint32 indices. */
function readTile(buf) {
  const [nv, ni] = new Uint32Array(buf, 0, 2), g = new THREE.BufferGeometry()
  let o = 8
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, o, nv * 3), 3)); o += nv * 12
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, o, nv * 4), 4, true)); o += nv * 4
  g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(buf, o, nv * 4), 4, true)); o += nv * 4
  g.setAttribute('aux', new THREE.BufferAttribute(new Uint8Array(buf, o, nv * 4), 4, true)); o += nv * 4
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, o, ni), 1))
  return g
}
let tris = 0
await Promise.all(index.tiles.map(async (t) => {
  const g = readTile(await (await fetch(`${base}/${t.file}`)).arrayBuffer())
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(t.x + t.size / 2, (t.ymin + t.ymax) / 2, t.z + t.size / 2), Math.hypot(t.size, t.size, t.ymax - t.ymin) / 2 + 2)
  scene.add(new THREE.Mesh(g, land)); tris += t.tris
}))
if (index.lakeVerts) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(await (await fetch(`${base}/lakes.bin`)).arrayBuffer()), 3))
  scene.add(new THREE.Mesh(g, water))
}
// Trees: trees.bin holds x, y, z, height, biome per tree. Two unit-height shapes; leaf is 0 on the trunk and 1 on the foliage, whose normals are rounded.
function treeShape(parts) {
  const pos = [], nor = [], leaf = []
  for (const [g, isLeaf, cx, cy, cz] of parts) {
    const p = g.toNonIndexed(), a = p.attributes.position, n = p.attributes.normal
    for (let i = 0; i < a.count; i++) {
      pos.push(a.getX(i), a.getY(i), a.getZ(i)); leaf.push(isLeaf)
      const v = isLeaf ? new THREE.Vector3(a.getX(i) - cx, (a.getY(i) - cy) * 1.4 + 0.1, a.getZ(i) - cz).normalize() : new THREE.Vector3(n.getX(i), n.getY(i), n.getZ(i))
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
const SHAPES = [treeShape([trunk(0.5), blob(0.3, 0, 0.7, 0), blob(0.2, 0.17, 0.52, 0.08), blob(0.19, -0.15, 0.56, -0.1)]), treeShape([trunk(0.3), tier(0.26, 0.2, 0.6), tier(0.2, 0.45, 0.82), tier(0.13, 0.68, 1)])]
const TINT = [[[0.26, 0.42, 0.16], [0.42, 0.54, 0.2]], [[0.42, 0.46, 0.24], [0.56, 0.5, 0.3]], [[0.16, 0.34, 0.18], [0.3, 0.46, 0.2]], [[0.9, 0.56, 0.14], [0.72, 0.2, 0.1]], [[0.18, 0.33, 0.2], [0.33, 0.42, 0.2]], [[0.16, 0.3, 0.26], [0.7, 0.78, 0.84]]]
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
if (index.trees) {
  const t = new Float32Array(await (await fetch(`${base}/trees.bin`)).arrayBuffer()), n = t.length / 5, rnd = (i, s) => { const v = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return v - Math.floor(v) }
  const shapeOf = (i) => (t[i * 5 + 4] === 5 || ((t[i * 5 + 4] === 4 || t[i * 5 + 4] === 2) && rnd(i, 1) < 0.35) ? 1 : 0)
  const m = new THREE.Matrix4(), e = new THREE.Euler(), s = new THREE.Vector3(), p = new THREE.Vector3(), qt = new THREE.Quaternion(), col = new THREE.Color()
  for (let shape = 0; shape < 2; shape++) {
    let count = 0
    for (let i = 0; i < n; i++) if (shapeOf(i) === shape) count++
    const mesh = new THREE.InstancedMesh(SHAPES[shape], treeMat, count)
    mesh.frustumCulled = false
    for (let i = 0, c = 0; i < n; i++) {
      if (shapeOf(i) !== shape) continue
      const h = t[i * 5 + 3], a = TINT[t[i * 5 + 4]], w = rnd(i, 2)
      m.compose(p.set(t[i * 5], t[i * 5 + 1], t[i * 5 + 2]), qt.setFromEuler(e.set(0, rnd(i, 3) * 6.283, 0)), s.set(h * (0.85 + 0.4 * rnd(i, 4)), h, h * (0.85 + 0.4 * rnd(i, 5))))
      mesh.setMatrixAt(c, m); mesh.setColorAt(c++, col.setRGB(a[0][0] + (a[1][0] - a[0][0]) * w, a[0][1] + (a[1][1] - a[0][1]) * w, a[0][2] + (a[1][2] - a[0][2]) * w))
    }
    scene.add(mesh)
  }
}
// Bridges: a fallen log over a short span, else a sagging rope bridge of planks, two hand ropes and four posts.
if (index.bridges.length) {
  const box = new THREE.BoxGeometry(1, 1, 1), log = new THREE.CylinderGeometry(0.5, 0.5, 1, 7).rotateX(Math.PI / 2)
  for (const g of [box, log]) g.setAttribute('leaf', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(1), 1))
  const parts = [[], []], m = new THREE.Matrix4(), qt = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1)
  // A unit shape stretched from p to q (its z axis along the span), w wide and h tall.
  const span = (list, p, q, w, h, tone) => list.push({ m: m.compose(p.clone().add(q).multiplyScalar(0.5), qt.setFromUnitVectors(Z, q.clone().sub(p).normalize()), new THREE.Vector3(w, h, p.distanceTo(q))).clone(), tone })
  for (const br of index.bridges) {
    const a = new THREE.Vector3(...br.a), b = new THREE.Vector3(...br.b), len = a.distanceTo(b)
    if (len < 16) { span(parts[1], a.clone().setY(a.y + 0.25), b.clone().setY(b.y + 0.25), 1.5, 1.5, 0.8); continue }
    const side = new THREE.Vector3(b.z - a.z, 0, a.x - b.x).normalize(), n = Math.ceil(len / 0.7), sag = (t) => -0.035 * len * 4 * t * (1 - t)
    const deck = (t) => a.clone().lerp(b, t).add(new THREE.Vector3(0, 0.3 + sag(t), 0))
    for (let i = 0; i < n; i++) span(parts[0], deck(i / n).addScaledVector(side, -0.9), deck(i / n).addScaledVector(side, 0.9), 0.55, 0.09, 0.8 + 0.4 * ((i * 7) % 5) / 5)
    for (const s of [-0.95, 0.95]) {
      for (let i = 0; i < n; i += 3) span(parts[0], deck(i / n).addScaledVector(side, s).setY(deck(i / n).y + 1.05), deck(Math.min(1, (i + 3) / n)).addScaledVector(side, s).setY(deck(Math.min(1, (i + 3) / n)).y + 1.05), 0.07, 0.07, 0.6)
      for (const e of [a, b]) span(parts[0], e.clone().addScaledVector(side, s).setY(e.y - 0.5), e.clone().addScaledVector(side, s).setY(e.y + 1.7), 0.24, 0.24, 0.7)
    }
  }
  parts.forEach((list, shape) => {
    if (!list.length) return
    const mesh = new THREE.InstancedMesh(shape ? log : box, treeMat, list.length)
    mesh.frustumCulled = false
    list.forEach((p, i) => { mesh.setMatrixAt(i, p.m); mesh.setColorAt(i, new THREE.Color(0.55 * p.tone, 0.4 * p.tone, 0.25 * p.tone)) })
    scene.add(mesh)
  })
}
const sea = new THREE.Mesh(new THREE.PlaneGeometry(16000, 16000).rotateX(-Math.PI / 2), water)
// The deep: one colour under the sea wherever the baked sea bed is deeper than 12 m or absent.
const deep = new THREE.Mesh(sea.geometry, new THREE.ShaderMaterial({
  uniforms: shared,
  vertexShader: /* glsl */ `varying vec3 vPos; void main() { vPos = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0); }`,
  fragmentShader: /* glsl */ `uniform vec3 uHaze; varying vec3 vPos; ${NOISE} void main() { gl_FragColor = vec4(tone(haze(DEEP, vPos, cameraPosition, uHaze)), 1.0); }`,
}))
scene.add(sea, deep)

// Camera: position and target from the URL, else a view over the baked window.
const r = index.rect, mid = [r.x + r.size / 2, r.z + r.size / 2]
const cam = (q.get('cam') ?? `${mid[0] - r.size * 0.55},${r.size * 0.55 + 80},${mid[1] + r.size * 0.75},${mid[0]},40,${mid[1]}`).split(',').map(Number)
camera.position.set(cam[0], cam[1], cam[2])
let yaw = Math.atan2(cam[3] - cam[0], cam[5] - cam[2]), pitch = Math.atan2(cam[4] - cam[1], Math.hypot(cam[3] - cam[0], cam[5] - cam[2]))
// eye=x,z,heading,pitch,height: stand on the ground at (x, z), heading in degrees clockwise from north.
if (q.get('eye')) {
  const [ex, ez, head = 0, tilt = 0, tall = 1.7] = q.get('eye').split(',').map(Number)
  const ray = new THREE.Raycaster(new THREE.Vector3(ex, 900, ez), new THREE.Vector3(0, -1, 0)), hit = ray.intersectObjects(scene.children.filter((m) => m.material === land))[0]
  if (!hit) throw new Error(`eye=${ex},${ez}: no ground there in this bake`)
  camera.position.set(ex, Math.max(hit.point.y, 0) + tall, ez)
  yaw = Math.PI - (head * Math.PI) / 180; pitch = (tilt * Math.PI) / 180
}
const aim = () => camera.lookAt(camera.position.x + Math.sin(yaw) * Math.cos(pitch), camera.position.y + Math.sin(pitch), camera.position.z + Math.cos(yaw) * Math.cos(pitch))
aim()
// window.__cam(x, y, z, tx, ty, tz): move the camera in-page (capture scripts); __shot goes true again after three frames.
window.__cam = (x, y, z, tx, ty, tz) => {
  camera.position.set(x, y, z)
  yaw = Math.atan2(tx - x, tz - z); pitch = Math.atan2(ty - y, Math.hypot(tx - x, tz - z))
  aim(); window.__shot = false; frames = 0
}

const keys = new Set()
addEventListener('keydown', (e) => keys.add(e.code)); addEventListener('keyup', (e) => keys.delete(e.code))
renderer.domElement.addEventListener('pointermove', (e) => { if (e.buttons & 1) { yaw -= e.movementX * 0.004; pitch = Math.max(-1.5, Math.min(1.5, pitch - e.movementY * 0.004)); aim() } })
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix() })

const views = index.rooms.length ? `\n${index.rooms.length} rooms in the island plan` : ''
let last = performance.now(), frames = 0, stamp = 0
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000), speed = (keys.has('ShiftLeft') ? 160 : 28) * dt
  last = now
  const f = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0), s = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0), u = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0)
  if (f || s || u) {
    camera.position.x += (Math.sin(yaw) * Math.cos(pitch) * f - Math.cos(yaw) * s) * speed
    camera.position.z += (Math.cos(yaw) * Math.cos(pitch) * f + Math.sin(yaw) * s) * speed
    camera.position.y += (Math.sin(pitch) * f + u) * speed
    aim()
  }
  sky.position.copy(camera.position); sea.position.set(camera.position.x, 0, camera.position.z); deep.position.set(camera.position.x, -12, camera.position.z)
  renderer.render(scene, camera)
  if (++frames === 3) window.__shot = true
  if (now - stamp > 500) {
    stamp = now
    const p = camera.position, t = [p.x + Math.sin(yaw) * Math.cos(pitch) * 100, p.y + Math.sin(pitch) * 100, p.z + Math.cos(yaw) * Math.cos(pitch) * 100]
    const c = [p.x, p.y, p.z, ...t].map((v) => v.toFixed(0)).join(',')
    hud.textContent = `v6 "${name}" -- ${index.tiles.length} tiles, ${(tris / 1e6).toFixed(2)} M triangles at ${index.res} m\ndrag to look, WASD + Q/E to fly, shift = fast${views}\ncam=${c}`
    if (f || s || u || !q.get('cam')) { q.set('cam', c); history.replaceState(null, '', `?${q}`) }
  }
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
