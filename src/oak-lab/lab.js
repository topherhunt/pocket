import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { buildOakSkeleton, buildOakWood } from './oak.js'
import { STRATEGIES } from './foliage.js'
import { makeFoliageAtlas, loadTexture, ATLAS } from './textures.js'
import { makeFoliageMaterial, makeWoodMaterial, WIND, LIGHT, TOD } from './materials.js'
import { loadShippedOak, buildScoopOak, texBytes } from './references.js'

// The oak lab: reference row (shipped mesh oak, earlier scoop oak) plus one row per foliage strategy, all at one seed.

const HEIGHT = 10
const REFS = 4
const SPACING = 12
const ROW_GAP = 40
const q = new URLSearchParams(location.search)

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: q.has('shot') })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.setSize(innerWidth, innerHeight)
document.body.appendChild(renderer.domElement)
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.5, 400)
const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true

const sun = new THREE.DirectionalLight(0xffffff, 1)
const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1)
scene.add(sun, hemi)
const groundMat = new THREE.MeshLambertMaterial({ color: 0x6c8a3f })
const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 500), groundMat)
ground.rotation.x = -Math.PI / 2
ground.position.z = 100
scene.add(ground)

// A soft dark disc under each tree stands in for shadows, which the Quest build does not draw.
const blobTex = (() => {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const x = c.getContext('2d')
  const g = x.createRadialGradient(32, 32, 2, 32, 32, 32)
  g.addColorStop(0, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)')
  x.fillStyle = g; x.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
})()
const blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false })
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)

function setTod(name) {
  const t = TOD[name]
  if (!t) throw new Error(`unknown time of day ${name}`)
  const dir = new THREE.Vector3(...t.sun).normalize()
  LIGHT.uSunDir.value.copy(dir)
  LIGHT.uSunCol.value.set(t.col).multiplyScalar(t.i)
  LIGHT.uSkyCol.value.set(t.sky).multiplyScalar(t.hemi)
  LIGHT.uGndCol.value.set(t.gnd).multiplyScalar(t.hemi)
  sun.color.set(t.col)
  sun.intensity = t.i * Math.PI
  sun.position.copy(dir.clone().multiplyScalar(50))
  hemi.color.set(t.sky)
  hemi.groundColor.set(t.gnd)
  hemi.intensity = t.hemi * Math.PI
  scene.background = new THREE.Color(t.bg)
  scene.fog = new THREE.Fog(t.bg, 90, 220)
  groundMat.color.set(t.ground)
}

const atlas = await makeFoliageAtlas()
const barkTex = loadTexture('/trees/bark_oak_lab.png')
const woodMat = makeWoodMaterial(barkTex)
const FACES = ['fixed', 'camera']
const foliageMats = Object.fromEntries(FACES.map((f) => [f, makeFoliageMaterial(atlas, f)]))
const countMats = Object.fromEntries(FACES.map((f) => [f, makeFoliageMaterial(atlas, f, 'count')]))
const opaqueMat = makeFoliageMaterial(atlas, 'fixed', 'solid')
const allMats = [woodMat, opaqueMat, ...Object.values(foliageMats)]
const BARK_BYTES = texBytes(256, 256), ATLAS_BYTES = texBytes(ATLAS, ATLAS)
const astc = (w, h) => Math.round(w * h * 16 / 36 * 4 / 3)

const rows = []
const placeTree = (obj, x, z, blobR) => {
  obj.position.set(x, 0, z)
  scene.add(obj)
  const b = new THREE.Mesh(blobGeo, blobMat)
  b.scale.setScalar(blobR * 2)
  b.position.set(x, 0.03, z)
  scene.add(b)
  return [obj, b]
}
const xOf = (i) => (i - (REFS - 1) / 2) * SPACING

// Reference row.
{
  const shipped = await loadShippedOak(HEIGHT)
  const scoops = [1, 2, 3].map((s) => buildScoopOak(s * 1000 + 7, 9))
  placeTree(shipped.group, xOf(0), 0, 5)
  scoops.forEach((s, i) => placeTree(s.group, xOf(i + 1), 0, 4))
  rows.push({
    id: 'ref', label: 'Reference', z: 0,
    note: 'Left: shipped TRELLIS mesh oak (scaled to 10 m; the game scales it 0.45-0.8 of 18.5 m). Right: earlier scoop oak, props/tree-oak.js.',
    variants: [
      { name: 'shipped', tris: shipped.tris, draws: shipped.draws, gameDraws: shipped.gameDraws, tex: shipped.texBytes, texAstc: 2 * astc(128, 128), meshes: shipped.group.children },
      ...scoops.map((s, i) => ({ name: `scoop ${i + 1}`, tris: s.tris, draws: s.draws, gameDraws: s.gameDraws, tex: s.texBytes, texAstc: 2 * astc(128, 128), meshes: s.group.children })),
    ],
  })
}

// --- Overdraw meter ---------------------------------------------------------
// Renders one tree alone from 4 azimuths at 25 m into FILL x FILL px: opaque layers write depth, then every leaf
// fragment that survives the depth test against them adds 1 to R, and 1 to G if the alpha test would keep it.
// Leaves write no depth here, so leaf-on-leaf layers all count: an alpha-tested draw can't hide its own later
// fragments early, so on the headset they all get shaded too. Opaque foliage hides leaves per pixel here, but the
// headset rejects them early only by coarse LRZ blocks, so `loose` repeats the count with only the wood hiding
// leaves: the headset sits between `shaded` and `loose`.

const FILL = 256
const fillTarget = new THREE.WebGLRenderTarget(FILL, FILL)
const fillCam = new THREE.PerspectiveCamera(45, 1, 0.5, 200)
const fillPx = new Uint8Array(FILL * FILL * 4)
const depthMat = new THREE.MeshBasicMaterial({ color: 0x0000ff })
function measureFill(woodGeo, opaqueGeo, leafGeo, face) {
  const sc = new THREE.Scene()
  const opaque = opaqueGeo && new THREE.Mesh(opaqueGeo, depthMat)
  sc.add(new THREE.Mesh(woodGeo, depthMat), new THREE.Mesh(leafGeo, countMats[face]))
  if (opaque) sc.add(opaque)
  for (const m of sc.children) m.frustumCulled = false
  let shaded = 0, kept = 0, tree = 0, loose = 0
  for (let k = 0; k < 8; k++) {
    if (opaque) opaque.visible = k < 4
    else if (k === 4) break
    const a = k * Math.PI / 2 + 0.4
    fillCam.position.set(Math.sin(a) * 25, 5, Math.cos(a) * 25)
    fillCam.lookAt(0, 5, 0)
    renderer.setRenderTarget(fillTarget)
    renderer.setClearColor(0x000000, 0)
    renderer.clear()
    renderer.render(sc, fillCam)
    renderer.readRenderTargetPixels(fillTarget, 0, 0, FILL, FILL, fillPx)
    for (let i = 0; i < fillPx.length; i += 4) {
      if (k >= 4) { loose += fillPx[i]; continue }
      shaded += fillPx[i]; kept += fillPx[i + 1]
      if (fillPx[i + 1] || fillPx[i + 2]) tree++
    }
  }
  renderer.setRenderTarget(null)
  return { shaded: shaded / 4, kept: kept / 4, tree: tree / 4, loose: opaque ? loose / 4 : shaded / 4 }
}

// Strategy rows: one tree each, at x = 0, rebuilt on reroll.
let seed = Number(q.get('seed') ?? 1)
let built = []
function buildRows() {
  for (const o of built) scene.remove(o)
  built = []
  rows.length = 1
  STRATEGIES.forEach((st, ri) => {
    const row = { id: st.id, label: st.label, z: (ri + 1) * ROW_GAP, note: st.note, variants: [] }
    const skel = buildOakSkeleton({ seed, height: HEIGHT })
    const wood = new THREE.Mesh(buildOakWood(skel), woodMat)
    const { geometry, face, opaque } = st.build(skel, seed)
    const leaves = new THREE.Mesh(geometry, foliageMats[face])
    // Opaque layers draw before the alpha-tested leaves so their depth hides the cards behind them.
    leaves.renderOrder = 1
    wood.frustumCulled = leaves.frustumCulled = false
    const g = new THREE.Group()
    g.add(wood, leaves)
    const opaqueMesh = opaque && new THREE.Mesh(opaque, opaqueMat)
    if (opaqueMesh) g.add(opaqueMesh)
    const opaqueTris = opaque ? opaque.index.count / 3 : 0
    built.push(...placeTree(g, 0, row.z, skel.crown.radii.x))
    row.variants.push({
      name: `seed ${seed}`,
      tris: wood.geometry.index.count / 3 + opaqueTris + geometry.index.count / 3,
      woodTris: wood.geometry.index.count / 3,
      leafTris: opaqueTris + geometry.index.count / 3,
      draws: opaqueMesh ? 3 : 2, gameDraws: opaqueMesh ? 2 : 1,
      tex: BARK_BYTES + ATLAS_BYTES, texAstc: astc(256, 256) + astc(ATLAS, ATLAS),
      meshes: opaqueMesh ? [wood, opaqueMesh, leaves] : [wood, leaves],
      fill: measureFill(wood.geometry, opaque, geometry, face),
    })
    rows.push(row)
  })
  renderHud()
}

// --- HUD --------------------------------------------------------------------

const $ = (id) => document.getElementById(id)
const kb = (b) => (b / 1024).toFixed(0)
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length
const fillLine = (r) => {
  if (!r.variants[0].fill) return ''
  const f = (k) => mean(r.variants.map((v) => v.fill[k]))
  const loose = f('loose') > f('shaded') ? ` (up to ${(f('loose') / 1000).toFixed(1)}k)` : ''
  return `<div class="qa-fill">alpha-tested frags <b>${(f('shaded') / 1000).toFixed(1)}k</b>${loose}, ${(f('shaded') / f('tree')).toFixed(2)} per tree px, ${Math.round(100 * (1 - f('kept') / f('shaded')))}% discarded</div>`
}
const labels = document.getElementById('labels')
let labelEls = []
const xAt = (r, i) => (r.id === 'ref' ? xOf(i) : 0)
function renderHud() {
  $('seed').textContent = seed
  $('rows').innerHTML = rows.map((r) => {
    const t = r.variants.map((v) => v.tris)
    const v0 = r.variants[0]
    const woodLeaf = v0.woodTris !== undefined ? `<div class="dim">wood ${v0.woodTris} + foliage ${v0.leafTris}</div>` : ''
    const tris = t.length > 1 ? `<b>${Math.round(mean(t))}</b> mean (${t.map(Math.round).join(', ')})` : `<b>${t[0]}</b>`
    return `<section class="qa-row" data-row="${r.id}"><h3>${r.id === 'ref' ? '' : r.id + ' '}${r.label}</h3>
      <div>tris ${tris}</div>${woodLeaf}
      <div>draws ${v0.draws} here, ${v0.gameDraws} with a layered material</div>${fillLine(r)}
      <div>tex ${kb(v0.tex)} KB RGBA8, ~${kb(v0.texAstc)} KB ASTC 6x6</div>
      <div class="dim">${r.note}</div></section>`
  }).join('')
  labels.replaceChildren()
  labelEls = rows.flatMap((r) => r.variants.map((v, i) => {
    const el = document.createElement('div')
    el.textContent = `${v.name} -- ${Math.round(v.tris)} tris`
    labels.appendChild(el)
    return { el, pos: new THREE.Vector3(xAt(r, i), HEIGHT + 1.5, r.z) }
  }))
}
buildRows()

const VIEWS = {
  overview: [[0, 100, 250], [0, 0, 75]],
  front: [[0, 16, 20], [0, 4, 0]],
  row0: [[0, 8, 34], [0, 5, 0]],
}
STRATEGIES.forEach((st, i) => { VIEWS[`row${i + 1}`] = [[0, 7, (i + 1) * ROW_GAP + 26], [0, 5, (i + 1) * ROW_GAP]] })
function setView(name) {
  const v = VIEWS[name]
  if (!v) throw new Error(`unknown view ${name}`)
  camera.position.set(...v[0])
  controls.target.set(...v[1])
  controls.update()
  $('view').value = name
}
/** Frames one tree: row index, reference index (row 0 only), and an optional lower/closer camera. */
function focusTree(ri, si, { dist = 22, height = 5, azim = 0 } = {}) {
  const x = xAt(rows[ri], si), z = rows[ri].z
  controls.target.set(x, 5, z)
  camera.position.set(x + Math.sin(azim) * dist, height, z + Math.cos(azim) * dist)
  controls.update()
}

function setWire(on) {
  for (const m of [...allMats, ...rows.flatMap((r) => r.variants.flatMap((v) => v.meshes.map((m) => m.material)))]) m.wireframe = on
}

$('reroll').onclick = () => {
  seed = 1 + Math.floor(Math.random() * 9999)
  q.set('seed', seed)
  history.replaceState(null, '', `?${q}`)
  buildRows()
}
$('wind').onchange = (e) => { WIND.uWind.value = e.target.checked ? 1 : 0 }
$('tod').onchange = (e) => setTod(e.target.value)
$('wire').onchange = (e) => setWire(e.target.checked)
$('view').onchange = (e) => setView(e.target.value)
$('view').innerHTML = Object.keys(VIEWS).map((k) => `<option>${k}</option>`).join('')
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
})

setTod(q.get('tod') ?? 'noon')
WIND.uWind.value = q.get('wind') === '0' ? 0 : 1
$('wind').checked = WIND.uWind.value === 1
$('tod').value = q.get('tod') ?? 'noon'
if (q.has('wire')) { setWire(true); $('wire').checked = true }
if (q.has('tree')) {
  const [ri, si, dist, h, az] = q.get('tree').split(',').map(Number)
  focusTree(ri, si, { dist: dist || 22, height: h || 5, azim: az || 0 })
} else setView(q.get('view') ?? `row${STRATEGIES.length}`)
if (q.has('nohud')) document.body.classList.add('nohud')

const clock = new THREE.Clock()
const tmp = new THREE.Vector3()
renderer.setAnimationLoop(() => {
  WIND.uTime.value = q.has('t') ? Number(q.get('t')) : clock.getElapsedTime()
  controls.update()
  for (const { el, pos } of labelEls) {
    tmp.copy(pos).project(camera)
    const on = tmp.z < 1 && Math.abs(tmp.x) < 1.1 && (camera.position.y > 40 || Math.abs(pos.z - controls.target.z) < 20)
    el.style.display = on ? 'block' : 'none'
    el.style.transform = `translate(-50%, -100%) translate(${(tmp.x * 0.5 + 0.5) * innerWidth}px, ${(-tmp.y * 0.5 + 0.5) * innerHeight}px)`
  }
  renderer.render(scene, camera)
  $('info').textContent = `scene: ${renderer.info.render.calls} draw calls, ${renderer.info.render.triangles} tris`
  window.__shot = true
})

window.oakLab = { setView, focusTree, setTod, rows, camera, controls, measureFill }
