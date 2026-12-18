// village-meshes.html: the generated village buildings (tools/concept/villages-mesh.json). Each gets its picture, its dense source mesh and the builds it can be judged against, then a view of it standing in the game's world (village-meshes-world.js) at Quest 2 pixel density. Dev server only: the meshes live in the gitignored workspace and in tools/mesh/adaptive/still.py's output. One hidden WebGL canvas draws each view and copies it to that view's own canvas, so a view redraws only when its building is touched.

import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { cullTripoBackfaces } from './tripo-culling.js'
import { createVillageWorld } from './village-meshes-world.js'
import manifest from '../tools/concept/villages-mesh.json'

const $ = (s, el = document) => el.querySelector(s)
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e }
const WORK = '/tools/props/gen/work', BUILT = '/tmp/buildings'
const CARD_FROM_M = 60, PX_PER_DEG = 20, PERSON_M = 1.8, EYE_M = 1.6, FOV = 30
const VIEWS = { '3/4': [0.6, 0.12], Front: [0, 0.05], Side: [Math.PI / 2, 0.05], Back: [Math.PI, 0.05], Top: [0.6, 1.2] }
// The builds of one building; `metric` names its row in metrics.json.
const BUILDS = [
  { key: 'new', name: 'New, 256 px', file: (id) => `${WORK}/${id}/meshes/0-adaptive.glb`, metric: 'mesh' },
  { key: 'plain512', name: 'Last round\'s texturing, 512 px', file: (id) => `${BUILT}/${id}/plain-512.glb`, metric: 'plain-512' },
  { key: 'plain256', name: 'Last round\'s texturing, 256 px', file: (id) => `${BUILT}/${id}/plain-256.glb`, metric: 'plain-256' },
  { key: 'first', name: 'What I showed you first, 512 px', file: (id) => `${WORK}/${id}/first-delivery.glb` },
]

const dpr = Math.min(devicePixelRatio, 2)
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
renderer.setPixelRatio(1)
renderer.setClearColor(0x000000, 0)

const loader = new GLTFLoader()
/** A building's mesh at its real height, standing on y = 0 and centred, in the game's matte Lambert. */
async function load(url, heightM) {
  const { scene } = await loader.loadAsync(url)
  cullTripoBackfaces(scene)
  const box = new THREE.Box3().setFromObject(scene), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3())
  const k = heightM / size.y
  scene.scale.multiplyScalar(k)
  scene.position.set(-mid.x * k, -box.min.y * k, -mid.z * k)
  scene.updateMatrixWorld(true)
  let tris = 0, px = 0
  const wire = new THREE.Group()
  scene.traverse((o) => {
    if (!o.isMesh) return
    tris += o.geometry.index.count / 3
    o.material = new THREE.MeshLambertMaterial({ map: o.material.map, side: o.material.side, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 })
    o.material.map.anisotropy = 4
    px = o.material.map.image.width
    o.userData.lines = () => {
      const l = new THREE.LineSegments(new THREE.WireframeGeometry(o.geometry), new THREE.LineBasicMaterial({ color: 0x0b2a3a }))
      l.applyMatrix4(o.matrixWorld)
      return l
    }
  })
  return { root: new THREE.Group().add(scene), wire, tris, px, size: size.multiplyScalar(k) }
}

function lit(root) {
  const scene = new THREE.Scene(), sun = new THREE.DirectionalLight(0xfff1dc, 2.2)
  sun.position.set(3, 5, 4)
  return scene.add(new THREE.HemisphereLight(0xe4ecff, 0x5b4c3c, 1.8), sun, root)
}

const fail = (e) => { document.body.append(h('div', 'err', String(e.stack ?? e))); throw e }
addEventListener('unhandledrejection', (e) => { document.body.append(h('div', 'err', String(e.reason?.stack ?? e.reason))) })

const buildings = await Promise.all(manifest.images.map(async ({ id, heightM }) => {
  const res = await fetch(`${BUILT}/${id}/metrics.json`)
  if (!res.ok) throw new Error(`${id}: no metrics.json; run node tools/mesh/adaptive/build.mjs ${id}`)
  const metrics = (await res.json()).textures
  const [dense, ...builds] = await Promise.all([load(`${WORK}/${id}/meshes/0.glb`, heightM), ...BUILDS.map((b) => load(b.file(id), heightM))])
  return { id, name: id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()), heightM, dense, metrics, builds: new Map(BUILDS.map((b, i) => [b.key, { ...b, ...builds[i] }])) }
})).catch(fail)

const world = await createVillageWorld(renderer, new Map(buildings.map((b) => [b.id, b.builds.get('new').size]))).catch(fail)
for (const b of buildings) {
  b.placed = new Map()
  for (const [key, build] of b.builds) {
    const mesh = build.root.clone(), card = world.card(build.root.clone(), build.size)
    world.stand(b.id, mesh)
    world.stand(b.id, card)
    b.placed.set(key, { mesh, card })
  }
}
const person = await loader.loadAsync('/creatures/human-male-a.glb').catch(fail)
cullTripoBackfaces(person.scene)
const personBox = new THREE.Box3().setFromObject(person.scene)
person.scene.scale.multiplyScalar(PERSON_M / (personBox.max.y - personBox.min.y))
person.scene.traverse((o) => { if (o.isMesh) { o.material = new THREE.MeshLambertMaterial({ map: o.material.map }); o.frustumCulled = false } })
world.scene.add(person.scene)

// --- one building's section -----------------------------------------------------------

const views = []
const orbitCam = new THREE.PerspectiveCamera(FOV, 1, 0.1, 500), eye = new THREE.PerspectiveCamera(35, 1, 0.1, 1500)
const right = new THREE.Vector3(), up = new THREE.Vector3()

/** Moves `pan` by a drag of (dx, dy) pixels across `cam`'s view, `m` metres to the pixel. */
function slide(pan, cam, dx, dy, m) {
  cam.matrixWorld.extractBasis(right, up, new THREE.Vector3())
  pan.addScaledVector(right, -dx * m).addScaledVector(up, dy * m)
}

function aimOrbit(v, o) {
  const d = (v.radius / Math.sin(THREE.MathUtils.degToRad(FOV / 2))) * o.zoom, c = Math.cos(o.phi)
  orbitCam.position.set(Math.sin(o.theta) * c * d, Math.sin(o.phi) * d, Math.cos(o.theta) * c * d).add(v.center).add(o.pan)
  orbitCam.lookAt(v.center.clone().add(o.pan))
  orbitCam.updateMatrixWorld()
  return d
}

function aimWorld(b, w, hgt) {
  const s = world.spot(b.id), o = b.street, c = Math.cos(o.phi)
  const target = new THREE.Vector3(s.x, b.heightM / 2, s.z).add(o.pan)
  eye.fov = hgt / PX_PER_DEG
  eye.aspect = w / hgt
  eye.position.set(target.x + Math.sin(b.orbit.theta) * c * o.dist, Math.max(0.3, EYE_M + o.pan.y + Math.sin(o.phi) * o.dist), target.z + Math.cos(b.orbit.theta) * c * o.dist)
  eye.lookAt(target)
  eye.updateProjectionMatrix()
  eye.updateMatrixWorld()
}

function drawWorld(b, w, hgt) {
  aimWorld(b, w, hgt)
  const s = world.spot(b.id), size = b.builds.get('new').size
  person.scene.position.set(s.x + 1.6, 0, s.z + size.z / 2 + 1)
  for (const o of buildings) {
    const at = world.spot(o.id), far = o.street.draw === 'card' || (o.street.draw === 'auto' && Math.hypot(eye.position.x - at.x, eye.position.z - at.z) > CARD_FROM_M)
    for (const [key, p] of o.placed) {
      p.mesh.visible = key === o.street.build && !far
      p.card.visible = key === o.street.build && far
      p.card.rotation.y = Math.atan2(eye.position.x - at.x, eye.position.z - at.z)
    }
  }
  world.aim(eye)
  renderer.render(world.scene, eye)
}

/** A row of buttons of which one is on; `pick(value)` on a click. */
function choice(label, options, on, pick) {
  const span = h('span', `qa-${label.toLowerCase().replace(/\W+/g, '-')}`, `${label} `)
  for (const [value, name] of options) {
    const b = h('button', value === on ? 'on' : '', name)
    b.addEventListener('click', () => { for (const o of span.children) o.classList.toggle('on', o === b); pick(value) })
    span.append(b)
  }
  return span
}

for (const b of buildings) {
  const size = b.builds.get('new').size, home = VIEWS['3/4']
  b.orbit = { theta: home[0], phi: home[1], zoom: 1, pan: new THREE.Vector3() }
  b.street = { dist: 22, phi: 0, pan: new THREE.Vector3(), draw: 'auto', build: 'new' }
  const mine = [], touch = () => { for (const v of mine) v.dirty = true }
  const section = h('section', `qa-building qa-${b.id}`), dials = h('div', 'dials'), row = h('div', 'row'), streetDials = h('div', 'dials')
  section.id = b.id
  section.append(h('h2', '', `${b.name}: ${size.x.toFixed(1)} m wide, ${size.z.toFixed(1)} m deep, ${size.y.toFixed(1)} m tall`), dials, row, h('h3', '', 'In the world, at headset size'), streetDials)
  $('#rows').append(section)
  const link = h('a', '', b.name)
  link.href = `#${b.id}`
  $('.qa-jump').append(link)

  const add = (el, scale, draw) => { const v = { el, scale, draw, dirty: true, ctx: el.getContext('2d') }; mine.push(v); views.push(v); return v }
  const cell = (child, caption) => { const c = h('div'); c.append(child, h('div', 'cap', caption)); row.append(c) }
  const img = h('img', 'view')
  img.src = `/design/pocket/art/villages-mesh/${b.id}.jpg`
  cell(img, 'The picture it was made from')
  const closeUp = (model, caption) => {
    const el = h('canvas', 'view'), scene = lit(model.root), v = { radius: size.length() / 2, center: new THREE.Vector3(0, size.y / 2, 0) }
    scene.add(model.wire)
    cell(el, caption)
    add(el, dpr, () => { aimOrbit(v, b.orbit); orbitCam.aspect = 1; orbitCam.updateProjectionMatrix(); renderer.render(scene, orbitCam) })
    el.addEventListener('pointermove', (e) => {
      if (!el.hasPointerCapture(e.pointerId)) return
      if (e.shiftKey) slide(b.orbit.pan, orbitCam, e.movementX, e.movementY, (2 * aimOrbit(v, b.orbit) * Math.tan(THREE.MathUtils.degToRad(FOV / 2))) / el.clientHeight)
      else { b.orbit.theta -= e.movementX * 0.008; b.orbit.phi = THREE.MathUtils.clamp(b.orbit.phi + e.movementY * 0.006, -0.1, 1.5) }
      touch()
    })
    el.addEventListener('wheel', (e) => { e.preventDefault(); b.orbit.zoom = THREE.MathUtils.clamp(b.orbit.zoom * Math.exp(e.deltaY * 0.001), 0.1, 4); touch() }, { passive: false })
  }
  closeUp(b.dense, `Raw mesh: ${b.dense.tris.toLocaleString()} triangles, ${b.dense.px} px`)
  for (const g of b.builds.values()) {
    const m = g.metric && b.metrics[g.metric]
    closeUp(g, `${g.name}: ${g.tris.toLocaleString()} triangles${m ? `, colour error ${m.rms.toFixed(1)}, fine detail kept ${Math.round(m.detail * 100)}%` : ', the older mesh'}`)
  }

  const street = h('canvas', 'street qa-street')
  section.append(street)
  const sv = add(street, 1, (w, hgt) => drawWorld(b, w, hgt))
  street.addEventListener('pointermove', (e) => {
    if (!street.hasPointerCapture(e.pointerId)) return
    if (e.shiftKey) { aimWorld(b, street.clientWidth, street.clientHeight); slide(b.street.pan, eye, e.movementX, e.movementY, (b.street.dist * Math.PI) / 180 / PX_PER_DEG); sv.dirty = true; return }
    b.orbit.theta -= e.movementX * 0.005
    b.street.phi = THREE.MathUtils.clamp(b.street.phi + e.movementY * 0.004, 0, 1.4)
    touch()
  })
  for (const { el } of mine) el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); e.preventDefault() })

  const range = h('input', 'qa-dist'), out = h('b'), label = h('span', '', 'Distance ')
  Object.assign(range, { type: 'range', min: 5, max: 200, step: 0.5, value: b.street.dist })
  label.append(range, out)
  const setDist = (m) => { b.street.dist = THREE.MathUtils.clamp(m, 5, 200); range.value = b.street.dist; out.textContent = `${Math.round(b.street.dist)} m`; sv.dirty = true }
  range.addEventListener('input', () => setDist(Number(range.value)))
  street.addEventListener('wheel', (e) => { e.preventDefault(); setDist(b.street.dist * Math.exp(e.deltaY * 0.001)) }, { passive: false })
  setDist(b.street.dist)

  const look = h('span', 'qa-views', 'Look from ')
  for (const [name, [theta, phi]] of Object.entries(VIEWS)) {
    const o = h('button', '', name)
    o.addEventListener('click', () => {
      Object.assign(b.orbit, { theta, phi, zoom: 1 })
      b.orbit.pan.set(0, 0, 0)
      b.street.pan.set(0, 0, 0)
      b.street.phi = name === 'Top' ? phi : 0
      touch()
    })
    look.append(o)
  }
  const wire = h('button', 'qa-wire', 'Show triangles')
  wire.addEventListener('click', () => {
    const on = wire.classList.toggle('on')
    for (const g of b.builds.values()) {
      if (on && g.wire.children.length === 0) g.root.traverse((o) => { if (o.isMesh) g.wire.add(o.userData.lines()) })
      g.wire.visible = on
    }
    touch()
  })
  dials.append(look, wire)
  streetDials.append(
    choice('Mesh', BUILDS.map((o) => [o.key, o.name]), 'new', (k) => { b.street.build = k; sv.dirty = true }),
    label,
    choice('Draw', [['auto', 'as the game would'], ['mesh', 'mesh only'], ['card', 'far card only']], 'auto', (d) => { b.street.draw = d; sv.dirty = true }),
  )
}
if (location.hash) document.getElementById(location.hash.slice(1)).scrollIntoView({ behavior: 'instant' })

// --- drawing: a view is drawn when it is stale and on screen ----------------------------------

addEventListener('resize', () => { for (const v of views) v.dirty = true })

function draw(v, r) {
  const w = Math.round(r.width * v.scale), hgt = Math.round(r.height * v.scale), size = renderer.getSize(new THREE.Vector2())
  if (v.el.width !== w || v.el.height !== hgt) Object.assign(v.el, { width: w, height: hgt })
  if (size.x < w || size.y < hgt) renderer.setSize(Math.max(size.x, w), Math.max(size.y, hgt), false)
  const full = renderer.getSize(size).y
  renderer.setViewport(0, 0, w, hgt)
  renderer.setScissor(0, 0, w, hgt)
  renderer.setScissorTest(true)
  v.draw(w, hgt)
  v.ctx.clearRect(0, 0, w, hgt)
  v.ctx.drawImage(renderer.domElement, 0, full - hgt, w, hgt, 0, 0, w, hgt)
  v.dirty = false
  v.drawn = (v.drawn ?? 0) + 1
}

function frame() {
  requestAnimationFrame(frame)
  for (const v of views) {
    if (!v.dirty) continue
    const r = v.el.getBoundingClientRect()
    if (r.bottom > 0 && r.top < innerHeight) draw(v, r)
  }
  window.__shot = true
}
window.__views = views
$('.qa-loading').remove()
frame()
