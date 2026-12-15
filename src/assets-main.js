// assets.html: every creature, person and prop (tools/assets/index.mjs) four to a row under a filter bar; a click opens one asset with each
// of its clips side by side, turned and zoomed together. One WebGL canvas fixed over the page draws each view into its element's rectangle,
// so the page holds one context however many tiles it has; a tile's view is built as it nears the viewport and dropped as it leaves.

import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { cullTripoBackfaces } from './tripo-culling.js'
import { loadRoster, lodGeometry, makeMaterial } from './v2/render/wild-creatures.js'
import { glowTime } from './creature-glow.js'

const $ = (s, el = document) => el.querySelector(s)
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e }

const res = await fetch('/__assets')
const index = res.headers.get('content-type')?.startsWith('application/json') ? await res.json() : { error: 'assets.html reads its index from the dev server: run npm start.' }
if (index.error) { document.body.append(h('div', 'err', index.error)); throw new Error(index.error) }
const ASSETS = index.assets.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name))
const byId = new Map(ASSETS.map((a) => [a.id, a]))

// --- drawing ------------------------------------------------------------------

const renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: true, alpha: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.setClearColor(0x000000, 0)
renderer.setScissorTest(true)

function makeScene() {
  const scene = new THREE.Scene()
  scene.add(new THREE.HemisphereLight(0xe4ecff, 0x5b4c3c, 1.8))
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.2)
  sun.position.set(3, 5, 2)
  scene.add(sun)
  return scene
}

// Creatures and people face +X, props +Z. An orbit is azimuth from the asset's front toward its right, elevation, and a zoom on the framing distance.
const VIEWS = { three: [0.75, 0.32], front: [0, 0.08], side: [Math.PI / 2, 0.08], back: [Math.PI, 0.08], top: [0.75, 1.45] }
const orbitOf = (name) => ({ theta: VIEWS[name][0], phi: VIEWS[name][1], zoom: 1 })

function aim(camera, frame, orbit, face, aspect) {
  camera.aspect = aspect
  const d = (frame.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.05 * orbit.zoom
  const c = Math.cos(orbit.phi), theta = orbit.theta + face
  camera.position.set(frame.center.x + d * c * Math.cos(theta), frame.center.y + d * Math.sin(orbit.phi), frame.center.z + d * c * Math.sin(theta))
  camera.near = d / 50
  camera.far = d * 4
  camera.lookAt(frame.center)
  camera.updateProjectionMatrix()
}

// The roster forms draw as the island draws them: geo.bin's LOD0 skinned by anim.bin's pose texels (wild-creatures.js).
let rosterLoad = null
const rosterKit = () => rosterLoad ??= loadRoster().then(({ roster, geo, anim, atlas }) => {
  atlas.flipY = false
  atlas.colorSpace = THREE.SRGBColorSpace
  const { width, height, texels } = roster.anim
  const data = new Uint16Array(width * height * 4)
  data.set(new Uint16Array(anim, 0, texels * 4))
  const pose = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.HalfFloatType)
  pose.minFilter = pose.magFilter = THREE.NearestFilter
  pose.needsUpdate = true
  const plain = makeMaterial(atlas, pose), glows = new Map(), geos = new Map()
  return {
    roster,
    material: (key) => { const b = roster.forms[key]; if (!b.glow) return plain; if (!glows.has(key)) glows.set(key, makeMaterial(atlas, pose, b.glow)); return glows.get(key) },
    geometry: (key) => { if (!geos.has(key)) geos.set(key, lodGeometry(geo, roster.forms[key].lods[0])); return geos.get(key) },
  }
})

function vatBody(kit, key, clipName) {
  const body = kit.roster.forms[key], clip = body.clips[clipName], base = kit.geometry(key)
  const g = new THREE.BufferGeometry()
  for (const [n, a] of Object.entries(base.attributes)) g.setAttribute(n, a)
  g.setIndex(base.index)
  const A = new THREE.InstancedBufferAttribute(new Float32Array(4), 4)
  g.setAttribute('aInstA', A)
  g.setAttribute('aInstB', new THREE.InstancedBufferAttribute(new Float32Array(4), 4))
  const mesh = new THREE.InstancedMesh(g, kit.material(key), 1)
  mesh.setMatrixAt(0, new THREE.Matrix4())
  mesh.frustumCulled = false
  // A one-shot clip replays after a beat, so a grid of them keeps showing all of each.
  const tick = (t) => {
    const ct = t * clip.rate
    const at = clip.loop ? ((ct / clip.dur) % 1) * clip.frames : Math.min(clip.frames - 1, (ct % (clip.dur + 0.8)) * kit.roster.fps)
    A.setXYZW(0, clip.start, clip.loop ? clip.frames : -clip.frames, at, body.joints)
    A.needsUpdate = true
  }
  const { min, max } = body.bounds
  const box = new THREE.Box3(new THREE.Vector3(...min), new THREE.Vector3(...max))
  return { root: mesh, tick, frame: frameOf(box), dispose: () => g.dispose() }
}

// A GLB is loaded once and cloned per view; its materials become the game's matte Lambert, which also keeps TRELLIS's guessed metalness from
// rendering black without an environment map. A classic creature or the baked stone bridge carries its LOD tiers as extra meshes: only LOD0 stays.
const gltfs = new Map()
const loader = new GLTFLoader()
const loadGlb = (url) => {
  if (!gltfs.has(url)) gltfs.set(url, loader.loadAsync(url).then((gltf) => {
    cullTripoBackfaces(gltf.scene)
    const tiers = []
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return
      if (/-lod\d+-mesh$|^lod[1-9]$/.test(o.name)) { tiers.push(o); return }
      const m = o.material
      o.material = new THREE.MeshLambertMaterial({ map: m.map, color: m.map ? 0xffffff : m.color, side: m.side, transparent: m.transparent, alphaTest: m.alphaTest })
    })
    for (const o of tiers) o.removeFromParent()
    gltf.scene.updateMatrixWorld(true)
    gltf.frame = frameOf(new THREE.Box3().setFromObject(gltf.scene))
    return gltf
  }))
  return gltfs.get(url)
}

function glbBody(gltf, clipName) {
  const root = gltf.animations.length ? cloneSkinned(gltf.scene) : gltf.scene.clone()
  const mixer = clipName ? new THREE.AnimationMixer(root) : null
  if (mixer) mixer.clipAction(gltf.animations.find((c) => c.name === clipName)).play()
  return { root, tick: (t, dt) => mixer?.update(dt), frame: gltf.frame, dispose: () => mixer?.stopAllAction() }
}

function frameOf(box) {
  const sphere = box.getBoundingSphere(new THREE.Sphere())
  return { center: box.getCenter(new THREE.Vector3()), radius: sphere.radius }
}

/** The clips an asset can show, idle first; [] for a static mesh. */
async function clipsOf(a) {
  if (a.view.vat) return Object.keys((await rosterKit()).roster.forms[a.view.vat].clips)
  const names = (await loadGlb(a.view.glb)).animations.map((c) => c.name)
  return names.sort((x, y) => (y === 'idle') - (x === 'idle'))
}

async function makeBody(a, clip) {
  if (a.view.vat) return vatBody(await rosterKit(), a.view.vat, clip)
  return glbBody(await loadGlb(a.view.glb), clip)
}

// A view: one body in its own scene, drawn into `el`'s rectangle by `orbit`.
function makeView(el, a, body, orbit) {
  const scene = makeScene()
  scene.add(body.root)
  return { el, scene, body, orbit, face: a.kind === 'prop' ? Math.PI / 2 : 0, camera: new THREE.PerspectiveCamera(30, 1, 0.01, 100) }
}
const disposeView = (v) => v.body.dispose()

let gridViews = new Map() // tile element -> view
let detailViews = []
let detailOpen = false
let last = performance.now() / 1000

function draw(nowMs) {
  requestAnimationFrame(draw)
  const t = nowMs / 1000, dt = Math.min(0.1, t - last)
  last = t
  glowTime.value = t
  const W = innerWidth, H = innerHeight
  const size = renderer.getSize(new THREE.Vector2())
  if (size.x !== W || size.y !== H) renderer.setSize(W, H, false)
  renderer.setScissor(0, 0, W, H)
  renderer.clear()
  const top = (detailOpen ? $('#detail .bar') : $('body > .bar')).getBoundingClientRect().bottom
  for (const v of detailOpen ? detailViews : gridViews.values()) {
    const r = v.el.getBoundingClientRect()
    if (r.bottom <= top || r.top >= H || r.right <= 0 || r.left >= W) continue
    v.body.tick(t, dt)
    aim(v.camera, v.body.frame, v.orbit, v.face, r.width / r.height)
    const clipTop = Math.max(r.top, top)
    renderer.setViewport(r.left, H - r.bottom, r.width, r.height)
    renderer.setScissor(r.left, H - r.bottom, r.width, r.bottom - clipTop)
    renderer.render(v.scene, v.camera)
  }
}
requestAnimationFrame(draw)

// --- the grid -------------------------------------------------------------------

const GRID_ORBIT = orbitOf('three')
const tiles = new Map() // id -> tile element
for (const a of ASSETS) {
  const tile = h('div', `tile qa-tile qa-${a.kind}`)
  tile.dataset.id = a.id
  const view = h('div', 'view')
  if (!a.view) {
    if (a.image) { const img = h('img'); img.loading = 'lazy'; img.src = a.image; view.append(img) }
    view.append(h('div', 'note', a.stage === 'slot' ? 'slot: nothing generated yet' : 'concept art only: no mesh yet'))
  }
  const cap = h('div', 'cap')
  cap.append(h('b', '', a.name), h('span', `stage stage-${a.stage}`, a.stage))
  tile.append(view, cap, h('div', 'dim', [a.kind, a.biome, a.plan, a.set].filter(Boolean).join(' / ')))
  tile.addEventListener('click', () => { location.hash = a.id })
  tiles.set(a.id, tile)
  $('#grid').append(tile)
}

// Only tiles within about a screen of the viewport hold a view; at most a few load at once.
const wanted = new Set()
const loading = new Set()
const queue = []
const observer = new IntersectionObserver((entries) => {
  for (const e of entries) {
    const tile = e.target
    if (e.isIntersecting) { if (!wanted.has(tile)) { wanted.add(tile); queue.push(tile); pump() } }
    else {
      wanted.delete(tile)
      const v = gridViews.get(tile)
      if (v) { disposeView(v); gridViews.delete(tile) }
    }
  }
}, { rootMargin: '100% 0px' })
for (const [id, tile] of tiles) if (byId.get(id).view) observer.observe(tile)

async function pump() {
  while (queue.length && loading.size < 4) {
    const tile = queue.shift()
    if (!wanted.has(tile) || gridViews.has(tile)) continue
    loading.add(tile)
    const a = byId.get(tile.dataset.id)
    try {
      const clips = await clipsOf(a)
      const body = await makeBody(a, clips[0] ?? null)
      if (wanted.has(tile)) gridViews.set(tile, makeView($('.view', tile), a, body, GRID_ORBIT))
      else body.dispose()
    } catch (err) {
      $('.view', tile).append(h('div', 'note err', String(err.message ?? err)))
      console.error(a.id, err)
    }
    loading.delete(tile)
  }
  if (queue.length) setTimeout(pump, 0)
}

// --- the filter bar ---------------------------------------------------------------

const params = new URLSearchParams(location.search)
const FILTERS = [...document.querySelectorAll('body > .bar select')]
const LABEL = { kind: 'every kind', biome: 'every biome', plan: 'every body plan', set: 'every set', stage: 'every stage' }
for (const sel of FILTERS) {
  const key = sel.dataset.key
  const values = [...new Set(ASSETS.map((a) => a[key]).filter(Boolean))].sort()
  sel.append(new Option(LABEL[key], ''), ...(key === 'stage' ? [new Option('not shipped', '!shipped')] : []), ...values.map((v) => new Option(v, v)))
  sel.value = params.get(key) ?? ''
  sel.addEventListener('change', applyFilters)
}
const search = $('.qa-search')
search.value = params.get('q') ?? ''
search.addEventListener('input', applyFilters)

let shown = []
function applyFilters() {
  const q = search.value.trim().toLowerCase()
  const want = Object.fromEntries(FILTERS.map((s) => [s.dataset.key, s.value]))
  const query = new URLSearchParams(Object.entries({ ...want, q }).filter(([, v]) => v))
  history.replaceState(null, '', `${location.pathname}${query.size ? '?' + query : ''}${location.hash}`)
  shown = ASSETS.filter((a) => {
    for (const [k, v] of Object.entries(want)) {
      if (v === '!shipped' ? a.stage === 'shipped' : v && a[k] !== v) return false
    }
    return !q || [a.id, a.name, a.set, a.info.family].some((s) => s && s.toLowerCase().includes(q))
  })
  const on = new Set(shown)
  for (const a of ASSETS) tiles.get(a.id).style.display = on.has(a) ? '' : 'none'
  $('.qa-count').textContent = `${shown.length} of ${ASSETS.length}`
}
applyFilters()

// --- the detail view ----------------------------------------------------------------

const detailOrbit = orbitOf('three')
let openToken = 0

async function openDetail(id) {
  const token = ++openToken
  closeDetail(false)
  detailOpen = true
  $('#detail').classList.add('open')
  document.body.style.overflow = 'hidden'
  $('#detail').scrollTop = 0
  Object.assign(detailOrbit, orbitOf('three'))
  const a = byId.get(id)
  if (!a) throw new Error(`assets: no asset "${id}"`)

  const head = $('.qa-head')
  if (a.image) { const img = h('img'); img.src = a.image; head.append(img) }
  const text = h('div')
  const facts = [a.kind, a.biome, a.plan, a.set, ...Object.entries(a.info).map(([k, v]) => `${k} ${v}`), `stage: ${a.stage}`].filter(Boolean)
  text.append(h('h2', '', a.name), h('div', 'dim', `${a.id} -- ${facts.join(' / ')}`))
  if (a.prompt) text.append(h('p', 'dim', a.prompt))
  if (a.view?.glb) text.append(h('p', 'dim', a.view.glb))
  head.append(text)

  const box = $('#clips')
  if (!a.view) { box.append(h('div', 'dim', a.stage === 'slot' ? 'A slot: nothing generated yet.' : 'Concept art only: no mesh yet.')); return }
  const clips = await clipsOf(a)
  if (token !== openToken) return
  box.classList.toggle('one', clips.length === 0)
  for (const clip of clips.length ? clips : [null]) {
    const cell = h('div')
    const view = h('div', 'view qa-clip')
    cell.append(h('div', 'label', clip ?? 'static mesh'), view)
    box.append(cell)
    const body = await makeBody(a, clip)
    if (token !== openToken) { body.dispose(); return }
    detailViews.push(makeView(view, a, body, detailOrbit))
  }
}

function closeDetail(leave = true) {
  for (const v of detailViews) disposeView(v)
  detailViews = []
  $('.qa-head').replaceChildren()
  $('#clips').replaceChildren()
  if (!leave) return
  openToken++
  detailOpen = false
  $('#detail').classList.remove('open')
  document.body.style.overflow = ''
}

// Every detail view shares one orbit: a drag or a wheel over any of them turns or zooms them all.
let drag = null
$('#clips').addEventListener('pointerdown', (e) => {
  if (!e.target.closest('.view')) return
  drag = { x: e.clientX, y: e.clientY }
  e.target.setPointerCapture(e.pointerId)
})
$('#clips').addEventListener('pointermove', (e) => {
  if (!drag) return
  detailOrbit.theta += (e.clientX - drag.x) * 0.01
  detailOrbit.phi = THREE.MathUtils.clamp(detailOrbit.phi + (e.clientY - drag.y) * 0.01, -1.4, 1.5)
  drag = { x: e.clientX, y: e.clientY }
})
addEventListener('pointerup', () => { drag = null })
$('#clips').addEventListener('wheel', (e) => {
  if (!e.target.closest('.view')) return
  e.preventDefault()
  detailOrbit.zoom = THREE.MathUtils.clamp(detailOrbit.zoom * Math.exp(e.deltaY * 0.001), 0.15, 4)
}, { passive: false })
$('#clips').addEventListener('dblclick', () => Object.assign(detailOrbit, orbitOf('three')))
for (const b of document.querySelectorAll('[data-view]')) b.addEventListener('click', () => Object.assign(detailOrbit, orbitOf(b.dataset.view)))

const step = (by) => {
  const at = shown.findIndex((a) => a.id === location.hash.slice(1))
  if (at >= 0 && shown.length) location.hash = shown[(at + by + shown.length) % shown.length].id
}
$('.qa-back').addEventListener('click', () => { location.hash = '' })
$('.qa-prev').addEventListener('click', () => step(-1))
$('.qa-next').addEventListener('click', () => step(1))
addEventListener('keydown', (e) => {
  if (!detailOpen || e.target.closest?.('input, select')) return
  if (e.key === 'Escape') location.hash = ''
  if (e.key === 'ArrowLeft') step(-1)
  if (e.key === 'ArrowRight') step(1)
})

const route = () => {
  const id = decodeURIComponent(location.hash.slice(1))
  if (!id) return closeDetail()
  openDetail(id).catch((err) => { $('.qa-head').append(h('div', 'err', String(err.message ?? err))); console.error(err) })
}
addEventListener('hashchange', route)
route()

window.__assets = { ASSETS, gridViews, get detailViews() { return detailViews } }
