// The battle simulator's piece of country: the slice scripts/battle-slice.mjs copied out of a baked v17 sector, drawn with a cut-down copy of v17's land shader, with trees and grass.
import THREE from '../three-instance.js'
import { loadGroundArray } from '../game/world/terrain.js'
import { LAYER, LAYERS } from '../world/ground-layers.js'
import { loadFoliageArt } from '../game/world/foliage-art.js'
import { buildBladeClump, createBladeMaterial } from '../props/grass-blades.js'
import { createGround } from './ground.js'

const DIR = '/battle/slice'
const ZENITH = new THREE.Color(0.2, 0.42, 0.78), HORIZON = new THREE.Color(0.72, 0.84, 0.94), HAZE = new THREE.Color(0.66, 0.78, 0.9)
const MAX_TREE_M = 14, TRUNK_R = 0.028 // trunk radius per metre of height
const GRASS = { clumps: 3600, reach: 26, step: 5 } // clumps round the player, how far out (m), and how far she walks before they are laid again (m)
const BOULDER = 8

const AIR = /* glsl */ `
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vnoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  vec3 tone(vec3 c) { c *= 1.05; c = (c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14); return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }
`
const LAND_VERT = /* glsl */ `
  attribute vec4 aux; attribute vec4 tint;
  varying vec3 vPos, vNor; varying vec4 vCol, vAux; varying vec2 vEdge;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPos = w.xyz; vNor = normal; vCol = tint; vAux = aux;
    vEdge = 16.0 * vec2(tint.a * tint.a, aux.b * aux.b);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`
const LAND_FRAG = /* glsl */ `
  precision highp sampler2DArray;
  uniform sampler2D uFloor, uLight; uniform sampler2DArray uTiles; uniform vec4 uMap; uniform float uRes; uniform vec3 uSun, uHaze;
  varying vec3 vPos, vNor; varying vec4 vCol, vAux; varying vec2 vEdge;
  ${AIR}
  vec3 tile(vec2 p, float m, float layer) { return 2.0 * textureGrad(uTiles, vec3(p / m, layer), dFdx(p) / m, dFdy(p) / m).rgb; }
  void main() {
    vec2 uv = ((vPos.xz - uMap.xy) / uRes + 0.5) / uMap.zw;
    float fl = step(0.5, vAux.a);
    vec2 lt = texture2D(uLight, uv).rg;
    float ao = mix(vAux.r, lt.r, fl), lit = mix(vAux.g, lt.g, fl);
    vec2 e = smoothstep(vec2(0.0), vec2(3.0, 1.5), vEdge);
    float bare = (1.0 - fl) * min(e.x, e.y);
    vec3 n = normalize(vNor), face = abs(normalize(cross(dFdx(vPos), dFdy(vPos))));
    vec2 wall = face.y > max(face.x, face.z) ? vPos.xz : face.x > face.z ? vPos.zy : vPos.xy;
    vec3 soil = tile(vPos.xz, 2.0, ${LAYER.forest}.0), stone = tile(wall, 2.0, ${LAYER.rock}.0);
    vec3 albedo = pow(mix(texture2D(uFloor, uv).rgb, vCol.rgb, bare), vec3(2.2)) * mix(soil, stone, bare);
    float ndl = dot(n, uSun), direct = smoothstep(-0.05, 0.4, ndl) * (0.55 + 0.45 * max(ndl, 0.0)) * lit;
    vec3 sky = mix(vec3(0.34, 0.4, 0.62), vec3(0.5, 0.64, 0.9), n.y * 0.5 + 0.5) * (0.35 + 0.65 * ao);
    vec3 bounce = vec3(0.5, 0.42, 0.26) * (0.5 - 0.5 * n.y) * 0.5 * ao;
    vec3 c = albedo * (vec3(1.0, 0.9, 0.72) * 1.5 * direct * (0.6 + 0.4 * ao) + sky * 0.6 + bounce);
    float f = 1.0 - exp(-max(0.0, length(vPos - cameraPosition) - 40.0) * 0.0035); // thick for so short a view: it hides where the slice ends
    gl_FragColor = vec4(tone(mix(c, uHaze, f)), 1.0);
  }`
const SKY_VERT = 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }'
const SKY_FRAG = /* glsl */ `
  uniform vec3 uSun, uZenith, uHorizon, uHaze; varying vec3 vDir;
  ${AIR}
  void main() {
    vec3 d = normalize(vDir);
    vec3 c = mix(uHorizon, uZenith, pow(clamp(d.y, 0.0, 1.0), 0.55));
    float s = max(dot(d, uSun), 0.0);
    c += vec3(1.0, 0.86, 0.6) * (0.25 * pow(s, 8.0) + 0.9 * pow(s, 400.0));
    vec2 p = d.xz / (max(d.y, 0.0) + 0.16) * 1.3;
    float n = vnoise(vec3(p, 0.0)) * 0.55 + vnoise(vec3(p * 2.3, 3.0)) * 0.3 + vnoise(vec3(p * 5.1, 7.0)) * 0.15;
    c = mix(c, mix(vec3(0.74, 0.8, 0.9), vec3(1.0), smoothstep(0.55, 0.85, n + 0.25 * s)), smoothstep(0.57, 0.72, n) * smoothstep(0.0, 0.12, d.y) * 0.92);
    gl_FragColor = vec4(tone(mix(uHaze, c, smoothstep(0.0, 0.1, d.y))), 1.0);
  }`

const get = async (file) => { const r = await fetch(`${DIR}/${file}`); if (!r.ok) throw new Error(`${DIR}/${file}: HTTP ${r.status}. Run node scripts/battle-slice.mjs`); return r }
async function mapTexture(file) {
  const bmp = await createImageBitmap(await (await get(file)).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' })
  const t = new THREE.Texture(bmp)
  Object.assign(t, { flipY: false, colorSpace: THREE.NoColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: 4, needsUpdate: true })
  return t
}

function tileMesh(t, land, material) {
  const g = new THREE.BufferGeometry(), at = t.at, nv = t.nv
  const put = (name, array, normalized) => g.setAttribute(name, new THREE.BufferAttribute(array, 4, normalized))
  const p = new Uint16Array(land, at, nv * 4), P = new Float32Array(nv * 3)
  for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) P[i * 3 + k] = p[i * 4 + k] / 65535
  g.setAttribute('position', new THREE.BufferAttribute(P, 3))
  const N = new Int8Array(land, at + nv * 8, nv * 4), n3 = new Float32Array(nv * 3)
  for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) n3[i * 3 + k] = N[i * 4 + k] / 127
  g.setAttribute('normal', new THREE.BufferAttribute(n3, 3))
  put('tint', new Uint8Array(land, at + nv * 12, nv * 4), true)
  put('aux', new Uint8Array(land, at + nv * 16, nv * 4), true)
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(land, at + nv * 20, t.ni), 1))
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.5, 0.5, 0.5), Math.sqrt(3) / 2)
  const m = new THREE.Mesh(g, material)
  m.position.set(t.x - t.s / 8, t.y0, t.z - t.s / 8)
  m.scale.set(t.s * 1.25, Math.max(t.y1 - t.y0, 1e-3), t.s * 1.25)
  m.updateMatrixWorld()
  m.matrixAutoUpdate = false
  return m
}

const roll = (x, z, salt) => { const v = Math.sin(x * 12.9898 + z * 78.233 + salt) * 43758.5453; return v - Math.floor(v) }

/** Loads the slice into `scene`. Returns { ground, square, sun, update(eye, seconds) }. */
export async function loadWorld({ renderer, scene }) {
  const meta = await (await get('slice.json')).json()
  const [land, cm, treeBytes, floor, light, tiles, art] = await Promise.all([
    get('land.bin').then((r) => r.arrayBuffer()), get('ground.bin').then((r) => r.arrayBuffer()), get('trees.bin').then((r) => r.arrayBuffer()),
    mapTexture('floor.webp'), mapTexture('light.webp'), loadGroundArray(), loadFoliageArt({ renderer, scene }),
  ])
  if (!LAYERS.includes('forest')) throw new Error('world: no forest ground tile')
  const sun = new THREE.Vector3(...meta.sun).normalize(), { square, map } = meta
  tiles.colorSpace = THREE.SRGBColorSpace

  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({
    vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false,
    uniforms: { uSun: { value: sun }, uZenith: { value: ZENITH }, uHorizon: { value: HORIZON }, uHaze: { value: HAZE } },
  }))
  sky.frustumCulled = false
  sky.renderOrder = 10 // after the land, so it fills only what is left
  scene.add(sky, new THREE.HemisphereLight(0xcfe2ff, 0x7a6a48, 1.7))
  const lamp = new THREE.DirectionalLight(0xfff0d4, 2.6)
  lamp.position.copy(sun)
  scene.add(lamp)
  scene.fog = new THREE.FogExp2(new THREE.Color().setRGB(0.66, 0.78, 0.9, THREE.SRGBColorSpace), 0.0045)

  const landMaterial = new THREE.ShaderMaterial({
    vertexShader: LAND_VERT, fragmentShader: LAND_FRAG,
    uniforms: { uFloor: { value: floor }, uLight: { value: light }, uTiles: { value: tiles }, uMap: { value: new THREE.Vector4(map.x0, map.z0, map.w, map.h) }, uRes: { value: map.res }, uSun: { value: sun }, uHaze: { value: HAZE } },
  })
  for (const t of meta.tiles) scene.add(tileMesh(t, land, landMaterial))

  // Trees: [x, y, z, height, kind] each.
  const T = new Float32Array(treeBytes), stands = new Map(), trunks = []
  const inSquare = (x, z) => x >= square.x && z >= square.z && x <= square.x + square.size && z <= square.z + square.size
  const stand = (id, x, y, z, s) => { if (!stands.has(id)) stands.set(id, []); stands.get(id).push({ x, y, z, s }) }
  for (let i = 0; i < T.length; i += 5) {
    const [x, y, z, h, kind] = T.subarray(i, i + 5)
    if (kind >= BOULDER) {
      const s = h / art.species.get('boulder').height * 0.8
      stand('boulder', x, y - 0.1 * h, z, s)
      if (inSquare(x, z)) trunks.push({ x, z, r: art.species.get('boulder').radius * s * 0.8 })
    } else {
      const height = Math.min(MAX_TREE_M, h * 1.25), id = inSquare(x, z) && roll(x, z, 1) < 0.35 ? 'oak-proc' : 'pine'
      stand(id, x, y - 0.1, z, height / art.species.get(id).height)
      if (inSquare(x, z)) trunks.push({ x, z, r: height * TRUNK_R })
    }
  }
  const ground = createGround(meta.grid, new Int16Array(cm), trunks)
  for (let i = 0; i < 420; i++) {
    const x = square.x + roll(i, 3, 5) * square.size, z = square.z + roll(i, 7, 6) * square.size, id = i % 3 ? 'fern' : 'antlerbush-1'
    if (ground.free(x, z)) stand(id, x, ground.heightAt(x, z), z, 0.7 + 0.6 * roll(i, 9, 7))
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), white = new THREE.Color(1, 1, 1)
  for (const [id, list] of stands) {
    const s = art.species.get(id), mesh = new THREE.InstancedMesh(s.geometry, art.material, list.length)
    list.forEach((p, i) => {
      const look = s.look?.(p.x, p.z)
      m4.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(up, roll(p.x, p.z, 2) * 6.283), look ? new THREE.Vector3(look.x, look.y, look.z).multiplyScalar(p.s) : new THREE.Vector3(p.s, p.s, p.s))
      mesh.setMatrixAt(i, m4)
      mesh.setColorAt(i, look ? new THREE.Color(...look.tint) : white)
    })
    mesh.name = `trees-${id}`
    mesh.computeBoundingSphere()
    scene.add(mesh)
  }

  const blade = buildBladeClump({}, 1), bladeMaterial = createBladeMaterial({ wind: true })
  blade.setAttribute('aTipMul', new THREE.InstancedBufferAttribute(new Float32Array(GRASS.clumps).fill(1), 1))
  const grass = new THREE.InstancedMesh(blade, bladeMaterial, GRASS.clumps)
  grass.frustumCulled = false
  const green = new THREE.Color(), laid = { x: Infinity, z: Infinity }
  // Each clump holds one spot of a lattice as wide as the field, so laying the field again moves only what fell out of reach.
  const lay = (cx, cz) => {
    const wide = GRASS.reach * 2, near = (v, c) => v + Math.round((c - v) / wide) * wide
    for (let i = 0; i < GRASS.clumps; i++) {
      const x = near(roll(i, 1, 11) * wide, cx), z = near(roll(i, 2, 12) * wide, cz), far = Math.hypot(x - cx, z - cz) / GRASS.reach
      const s = far > 1 || !ground.free(x, z) ? 0 : (0.55 + 0.6 * roll(i, 3, 13)) * Math.min(1, 4 * (1 - far))
      m4.compose(new THREE.Vector3(x, ground.heightAt(x, z) - 0.03, z), q.setFromAxisAngle(up, roll(i, 4, 14) * 6.283), new THREE.Vector3(s, s, s))
      grass.setMatrixAt(i, m4)
      grass.setColorAt(i, green.setHSL(0.24 + 0.05 * roll(i, 5, 15), 0.42, 0.2 + 0.09 * roll(i, 6, 16)))
    }
    grass.instanceMatrix.needsUpdate = grass.instanceColor.needsUpdate = true
    Object.assign(laid, { x: cx, z: cz })
  }
  scene.add(grass)

  return { trunks,
    ground, square, sun,
    update(eye, seconds) {
      if (Math.hypot(eye.x - laid.x, eye.z - laid.z) > GRASS.step) lay(eye.x, eye.z)
      bladeMaterial.userData.uniforms.uTime.value = seconds
    },
  }
}

/** Open ground to fight on with trees round it, near the middle of the slice: { x, z }. */
export function clearing({ ground, square, trunks }) {
  const c = square.x + square.size / 2, d = square.z + square.size / 2
  let best = null
  for (let i = 0; i < 400; i++) {
    const a = i * 2.4, r = 3 * Math.sqrt(i), x = c + Math.cos(a) * r, z = d + Math.sin(a) * r, y = ground.heightAt(x, z)
    let open = 0
    for (let k = 0; k < 60; k++) { const px = x + Math.cos(k) * (2 + k / 4), pz = z + Math.sin(k) * (2 + k / 4); if (ground.free(px, pz) && Math.abs(ground.heightAt(px, pz) - y) < 1.2) open++ }
    const near = trunks.filter((t) => Math.hypot(t.x - x, t.z - z) < 32).length, score = open + Math.min(30, near) - r / 40
    if (!best || score > best.score) best = { x, z, score }
  }
  return { x: best.x, z: best.z }
}
