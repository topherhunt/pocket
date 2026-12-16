// village-meshes.html: the generated village buildings (tools/concept/villages-mesh.json), each as its picture, its dense source mesh and
// the mesh the game draws, then all of them from the ground at Quest 2 pixel density with their far cards. Dev server only: the meshes live
// in the gitignored workspace. The 1024 px maps and both 8,000-triangle ones are tools/mesh/adaptive/retexture.py's. One WebGL canvas draws every view, as in assets-main.js.

import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { cullTripoBackfaces } from './tripo-culling.js'
import manifest from '../tools/concept/villages-mesh.json'

const $ = (s, el = document) => el.querySelector(s)
const $$ = (s, el = document) => [...el.querySelectorAll(s)]
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e }
const WORK = '/tools/props/gen/work'
const CARD_PX = 128, CARD_FROM_M = 60, PX_PER_DEG = 20, PERSON_M = 1.8, EYE_M = 1.6

const renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: true, alpha: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.setClearColor(0x000000, 0)
renderer.autoClear = false

function lit(scene) {
  scene.add(new THREE.HemisphereLight(0xe4ecff, 0x5b4c3c, 1.8))
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.2)
  sun.position.set(3, 5, 4)
  scene.add(sun)
  return scene
}

const loader = new GLTFLoader()
/** A building's mesh at its real height, standing on y = 0 and centred, in the game's matte Lambert. */
async function load(url, heightM) {
  const { scene } = await loader.loadAsync(url)
  cullTripoBackfaces(scene)
  const box = new THREE.Box3().setFromObject(scene), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3())
  const k = heightM / size.y
  scene.scale.multiplyScalar(k)
  scene.position.set(-mid.x * k, -box.min.y * k, -mid.z * k)
  let tris = 0, material = null
  scene.traverse((o) => {
    if (!o.isMesh) return
    tris += o.geometry.index.count / 3
    material = o.material = new THREE.MeshLambertMaterial({ map: o.material.map, side: o.material.side })
    material.map.anisotropy = 4
  })
  return { root: new THREE.Group().add(scene), tris, material, size: size.multiplyScalar(k) }
}

function shrunk(map, px) {
  const c = document.createElement('canvas')
  c.width = c.height = px
  const g = c.getContext('2d')
  g.imageSmoothingQuality = 'high'
  g.drawImage(map.image, 0, 0, px, px)
  const t = new THREE.CanvasTexture(c)
  t.flipY = map.flipY
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

/** The far card: the front view in a square 128 px picture, on a quad its scene turns toward the camera. */
function farCard(b) {
  const side = Math.max(b.size.y, Math.hypot(b.size.x, b.size.z)) * 1.02
  const target = new THREE.WebGLRenderTarget(CARD_PX, CARD_PX, { samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, type: THREE.HalfFloatType })
  const cam = new THREE.OrthographicCamera(-side / 2, side / 2, side, 0, 0.1, 200)
  cam.position.set(0, 0, 100)
  const scene = lit(new THREE.Scene()).add(b.root)
  renderer.setRenderTarget(target)
  renderer.clear()
  renderer.render(scene, cam)
  renderer.setRenderTarget(null)
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(side, side).translate(0, side / 2, 0), new THREE.MeshBasicMaterial({ map: target.texture, alphaTest: 0.5 }))
  return new THREE.Group().add(quad)
}

const fail = (e) => { document.body.append(h('div', 'err', String(e.stack ?? e))); throw e }

// --- loading --------------------------------------------------------------------

/** A game mesh with its maps at each size, and its triangles as lines. */
async function gameMesh(id, heightM, file512, file1024) {
  const [game, fine] = await Promise.all([load(`${WORK}/${id}/${file512}.glb`, heightM), loader.loadAsync(`${WORK}/${id}/${file1024}.glb`)])
  let fineMap
  fine.scene.traverse((o) => { if (o.isMesh) fineMap = o.material.map })
  fineMap.anisotropy = 4
  const maps = { 256: shrunk(game.material.map, 256), 512: game.material.map, 1024: fineMap }
  if (maps[512].image.width !== 512 || fineMap.image.width !== 1024) throw new Error(`${id}: maps are ${maps[512].image.width} and ${fineMap.image.width} px, not 512 and 1024`)
  const wire = new THREE.Group()
  game.root.traverse((o) => {
    if (!o.isMesh) return
    const lines = new THREE.LineSegments(new THREE.WireframeGeometry(o.geometry), new THREE.LineBasicMaterial({ color: 0x0b2a3a }))
    o.updateWorldMatrix(true, false)
    lines.applyMatrix4(o.matrixWorld)
    wire.add(lines)
  })
  wire.visible = false
  return { ...game, maps, wire }
}

const buildings = await Promise.all(manifest.images.map(async ({ id, heightM }) => {
  const [dense, at4000, at8000] = await Promise.all([
    load(`${WORK}/${id}/meshes/0.glb`, heightM), gameMesh(id, heightM, 'meshes/0-adaptive', 'adaptive-1024'), gameMesh(id, heightM, 'adaptive-8000-512', 'adaptive-8000-1024'),
  ])
  return { id, name: id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()), heightM, dense, games: { 4000: at4000, 8000: at8000 }, game: at4000 }
})).catch(fail)
for (const b of buildings) b.card = farCard(b.game)

const person = await loader.loadAsync('/creatures/human-male-a.glb').catch(fail)
cullTripoBackfaces(person.scene)
const personBox = new THREE.Box3().setFromObject(person.scene)
person.scene.scale.multiplyScalar(PERSON_M / (personBox.max.y - personBox.min.y))
person.scene.traverse((o) => { if (o.isMesh) { o.material = new THREE.MeshLambertMaterial({ map: o.material.map }); o.frustumCulled = false } })

// --- the comparison rows ----------------------------------------------------------

const VIEWS = { three: [0.6, 0.12], front: [0, 0.05], side: [Math.PI / 2, 0.05], back: [Math.PI, 0.05], top: [0.6, 1.2] }
const orbit = { theta: VIEWS.three[0], phi: VIEWS.three[1], zoom: 1 }
const views = []
for (const b of buildings) {
  const section = h('section', `qa-building qa-${b.id}`), row = h('div', 'row')
  const s = b.game.size
  section.append(h('h2', '', `${b.name}: ${s.x.toFixed(1)} m wide, ${s.z.toFixed(1)} m deep, ${s.y.toFixed(1)} m tall`), row)
  const column = (caption) => { const cell = h('div'), view = h('div', 'view'); cell.append(view, h('div', 'cap', caption)); row.append(cell); return view }
  const img = h('img')
  img.src = `/design/pocket/art/villages-mesh/${b.id}.jpg`
  column('The picture').append(img)
  const slot = new THREE.Group(), radius = s.length() / 2, center = new THREE.Vector3(0, s.y / 2, 0)
  views.push({ el: column(`Raw mesh: ${b.dense.tris.toLocaleString()} triangles, 2048 px`), scene: lit(new THREE.Scene()).add(b.dense.root), radius, center })
  views.push({ el: column('Game mesh, at the triangles and texture picked above'), scene: lit(new THREE.Scene()).add(slot), slot, game: b, radius, center })
  $('#rows').append(section)
}

// --- the ground view -----------------------------------------------------------------

const street = { el: $('#street'), theta: 0.35, dist: 14, at: 0, draw: 'auto', target: null }
const ground = lit(new THREE.Scene())
ground.background = new THREE.Color(0x9db4c8)
ground.add(new THREE.Mesh(new THREE.CircleGeometry(600, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x6f7a5a })))
let x = 0
for (const [i, b] of buildings.entries()) {
  if (i) x += b.game.size.x / 2 + 4
  b.x = x
  x += b.game.size.x / 2
  b.slot = new THREE.Group()
  b.slot.position.x = b.x
  b.card.position.x = b.x
  ground.add(b.slot, b.card)
}
ground.add(person.scene)
const eye = new THREE.PerspectiveCamera(50, 1, 0.1, 1500)
const blit = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ depthTest: false }))
const blitScene = new THREE.Scene().add(blit), blitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1)

function drawStreet(w, hgt) {
  const b = buildings[street.at]
  if (street.target?.width !== w || street.target?.height !== hgt) {
    street.target?.dispose()
    street.target = new THREE.WebGLRenderTarget(w, hgt, { samples: 4, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })
    blit.material.map = street.target.texture
    blit.material.needsUpdate = true
  }
  eye.fov = hgt / PX_PER_DEG
  eye.aspect = w / hgt
  eye.position.set(b.x + Math.sin(street.theta) * street.dist, EYE_M, Math.cos(street.theta) * street.dist)
  eye.lookAt(b.x, b.heightM / 2, 0)
  eye.updateProjectionMatrix()
  person.scene.position.set(b.x - b.game.size.x / 2 - 0.3, 0, b.game.size.z / 2 + 0.4)
  for (const o of buildings) {
    const far = street.draw === 'card' || (street.draw === 'auto' && Math.hypot(eye.position.x - o.x, eye.position.z) > CARD_FROM_M)
    o.card.visible = far
    o.card.rotation.y = Math.atan2(eye.position.x - o.x, eye.position.z)
    o.slot.clear()
    if (!far) o.slot.add(o.game.root, o.game.wire)
  }
  renderer.setRenderTarget(street.target)
  renderer.clear()
  renderer.render(ground, eye)
  renderer.setRenderTarget(null)
}

// --- drawing: only when something changed ------------------------------------------------

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 500)
let dirty = true
const touch = () => { dirty = true }
addEventListener('scroll', touch, { passive: true })
addEventListener('resize', touch)

function inView(el, render) {
  const r = el.getBoundingClientRect(), top = Math.max(r.top, $('.bar').getBoundingClientRect().bottom), H = innerHeight
  if (r.bottom <= top || r.top >= H) return
  render(r, () => {
    renderer.setViewport(r.left, H - r.bottom, r.width, r.height)
    renderer.setScissor(r.left, H - r.bottom, r.width, r.bottom - top)
    renderer.setScissorTest(true)
  })
  renderer.setScissorTest(false)
}

function frame() {
  requestAnimationFrame(frame)
  if (!dirty) return
  dirty = false
  const size = renderer.getSize(new THREE.Vector2())
  if (size.x !== innerWidth || size.y !== innerHeight) renderer.setSize(innerWidth, innerHeight, false)
  renderer.clear()
  inView(street.el, (r, place) => { drawStreet(Math.round(r.width), Math.round(r.height)); place(); renderer.render(blitScene, blitCam) })
  for (const v of views) {
    inView(v.el, (r, place) => {
      if (v.game) { v.slot.clear(); v.slot.add(v.game.game.root, v.game.game.wire) }
      const d = (v.radius / Math.sin(THREE.MathUtils.degToRad(15))) * orbit.zoom, c = Math.cos(orbit.phi)
      camera.position.set(Math.sin(orbit.theta) * c * d, v.center.y + Math.sin(orbit.phi) * d, Math.cos(orbit.theta) * c * d)
      camera.lookAt(v.center)
      place()
      renderer.render(v.scene, camera)
    })
  }
  window.__shot = true
}

// --- controls -----------------------------------------------------------------------------

function drag(el, move) {
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); e.preventDefault() })
  el.addEventListener('pointermove', (e) => { if (el.hasPointerCapture(e.pointerId)) { move(e.movementX, e.movementY); touch() } })
}
for (const v of views) {
  drag(v.el, (dx, dy) => { orbit.theta -= dx * 0.008; orbit.phi = THREE.MathUtils.clamp(orbit.phi + dy * 0.006, -0.1, 1.5) })
  v.el.addEventListener('wheel', (e) => { e.preventDefault(); orbit.zoom = THREE.MathUtils.clamp(orbit.zoom * Math.exp(e.deltaY * 0.001), 0.15, 4); touch() }, { passive: false })
}
drag(street.el, (dx) => { street.theta -= dx * 0.005 })
const choose = (buttons, on) => { for (const b of buttons) b.addEventListener('click', () => { for (const o of buttons) o.classList.toggle('on', o === b); on(b); touch() }) }
const everyGame = () => buildings.flatMap((b) => Object.values(b.games))
choose($$('[data-tex]'), (b) => { for (const g of everyGame()) g.material.map = g.maps[b.dataset.tex] })
choose($$('[data-tris]'), (b) => { for (const o of buildings) o.game = o.games[b.dataset.tris] })
choose($$('[data-draw]'), (b) => { street.draw = b.dataset.draw })
for (const b of $$('[data-view]')) b.addEventListener('click', () => { [orbit.theta, orbit.phi] = VIEWS[b.dataset.view]; orbit.zoom = 1; touch() })
$('.qa-wire').addEventListener('click', (e) => { const on = e.target.classList.toggle('on'); for (const g of everyGame()) g.wire.visible = on; touch() })
for (const [i, b] of buildings.entries()) { const o = h('button', i ? '' : 'on', b.name); o.dataset.at = i; $('.qa-pick').append(o) }
choose($$('[data-at]'), (b) => { street.at = Number(b.dataset.at) })
const dist = $('.qa-dist')
const setDist = () => { street.dist = Number(dist.value); $('.qa-dist-out').textContent = `${street.dist} m`; touch() }
dist.addEventListener('input', setDist)
setDist()
frame()
