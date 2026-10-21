// creature-clips.html: one row per rigged creature, its mesh-source art beside the rigged
// mesh (first tier) playing a clip, with a clip menu and prev/next buttons that wrap.
// Same single-renderer pattern as creature-review-main.js: one WebGL context draws every
// row and copies into the row's 2D canvas, since ~16 live contexts is the browser limit.
// Per-row comments persist in localStorage and copy out as JSON. ?ids=a,b filters the
// page; window.__clipRows is for tmp/clips-test.mjs.

import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { applyGlow, glowTime } from './creature-glow.js'

const SIZE = 512
const COMMENTS_KEY = 'creature-clips:comments'
const fetchJson = async (url) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  return res.json()
}
const [manifest, rigs, { gloss }] = await Promise.all([
  fetchJson('/tools/concept/mesh-sources.json'),
  fetchJson('/tools/creatures/work/batch-rig.json'),
  fetchJson('/tools/creatures/gloss.json'),
])

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(SIZE, SIZE, false)
renderer.outputColorSpace = THREE.SRGBColorSpace
const loader = new GLTFLoader()
const comments = JSON.parse(localStorage.getItem(COMMENTS_KEY) ?? '{}')
const $ = (sel) => document.querySelector(sel)
let metal = $('.qa-metal').checked

const only = new URLSearchParams(location.search).get('ids')?.split(',')
const rows = manifest.images.filter((img) => rigs[img.id] && (!only || only.includes(img.id))).map(makeRow)
window.__clipRows = rows
$('#rows').append(...rows.map((r) => r.el))
updateCount()

function updateCount() {
  $('.qa-count').textContent = `${rows.length} rigged creatures, ${Object.keys(comments).length} commented`
}

function makeRow(img) {
  const rig = rigs[img.id]
  const el = document.createElement('div')
  el.className = `row qa-row qa-row-${img.id}`
  el.innerHTML = `
    <h3>${img.id}<span class="dim">${rig.clips.length} clips</span><span class="dim">gloss ${gloss[img.id] ?? '?'}</span></h3>
    <div class="pair">
      <img loading="lazy" src="/design/pocket/art/mesh-sources/${img.id}.jpg">
      <div>
        <canvas class="qa-viewer" width="${SIZE}" height="${SIZE}"></canvas>
        <div class="clips">
          <button class="qa-prev" title="previous clip">&lt;</button>
          <select class="qa-clip">${rig.clips.map((c) => `<option>${c}</option>`).join('')}</select>
          <button class="qa-next" title="next clip">&gt;</button>
        </div>
      </div>
    </div>
    <textarea class="qa-comment" placeholder="comments on this creature's clips"></textarea>`
  el.querySelector('img').title = img.prompt
  const box = el.querySelector('textarea')
  box.value = comments[img.id] ?? ''
  el.classList.toggle('commented', Boolean(box.value.trim()))
  box.oninput = () => {
    if (box.value.trim()) comments[img.id] = box.value
    else delete comments[img.id]
    localStorage.setItem(COMMENTS_KEY, JSON.stringify(comments))
    el.classList.toggle('commented', Boolean(box.value.trim()))
    updateCount()
  }
  const row = { id: img.id, el, rig, canvas: el.querySelector('canvas'), pick: el.querySelector('select'), onScreen: false }
  row.pick.value = rig.clips.includes('idle') ? 'idle' : rig.clips[0]
  row.pick.onchange = () => play(row)
  const step = (d) => {
    row.pick.selectedIndex = (row.pick.selectedIndex + d + rig.clips.length) % rig.clips.length
    play(row)
  }
  el.querySelector('.qa-prev').onclick = () => step(-1)
  el.querySelector('.qa-next').onclick = () => step(1)
  return row
}

async function load(row) {
  const gltf = await loader.loadAsync(`/tools/creatures/work/${row.id}/rigged.glb`)
  const object = gltf.scene
  object.traverse((o) => { if (o.isMesh) o.visible = o.name === `tier${row.rig.tiers[0]}` })
  row.materials = []
  object.traverse((o) => { if (o.isMesh) row.materials.push({ m: o.material, roughness: o.material.roughness }) })
  applyLook(row)
  applyGlow(object)
  const box = new THREE.Box3().setFromObject(object)
  const center = box.getCenter(new THREE.Vector3()), radius = box.getSize(new THREE.Vector3()).length() / 2
  row.scene = new THREE.Scene()
  row.scene.background = new THREE.Color(0x737a83)
  row.scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 3.2))
  const sun = new THREE.DirectionalLight(0xffffff, 4)
  sun.position.set(2, 3, 2)
  row.scene.add(sun, object)
  row.camera = new THREE.PerspectiveCamera(30, 1, radius / 100, radius * 20)
  const d = radius / Math.sin(THREE.MathUtils.degToRad(15)) * 0.85
  row.camera.position.set(center.x + d * Math.sin(0.5) * 0.98, center.y + d * 0.2, center.z + d * Math.cos(0.5) * 0.98)
  row.controls = new OrbitControls(row.camera, row.canvas)
  row.controls.target.copy(center)
  row.controls.enablePan = false
  row.controls.enableZoom = false
  row.controls.update()
  row.controls.addEventListener('change', () => draw(row))
  row.mixer = new THREE.AnimationMixer(object)
  row.clips = gltf.animations
  play(row)
}

function play(row) {
  if (!row.mixer) return
  const clip = row.clips.find((c) => c.name === row.pick.value)
  if (!clip) throw new Error(`${row.id}: no clip ${row.pick.value} in rigged.glb`)
  row.mixer.stopAllAction()
  row.mixer.clipAction(clip).play()
  row.playing = clip.name
  row.mixer.update(0)
  draw(row)
}

// The gloss.json value as metalness with roughness 1, in place of the roughness rig-kit baked from it.
function applyLook(row) {
  const g = gloss[row.id] ?? 0
  for (const { m, roughness } of row.materials) {
    m.metalness = metal ? g : 0
    m.roughness = metal && g > 0 ? 1 : roughness
  }
}

function draw(row) {
  renderer.render(row.scene, row.camera)
  row.canvas.getContext('2d').drawImage(renderer.domElement, 0, 0, SIZE, SIZE)
}

const clock = new THREE.Clock()
function tick() {
  const dt = clock.getDelta()
  glowTime.value = clock.elapsedTime
  for (const row of rows) if (row.mixer && row.onScreen) { row.mixer.update(dt); draw(row) }
  requestAnimationFrame(tick)
}
requestAnimationFrame(tick)

const near = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue
    near.unobserve(e.target)
    load(rows.find((r) => r.el === e.target))
  }
}, { rootMargin: '800px' })
const visible = new IntersectionObserver((entries) => { for (const e of entries) rows.find((r) => r.el === e.target).onScreen = e.isIntersecting })
for (const row of rows) { near.observe(row.el); visible.observe(row.el) }

function applyFilter() {
  const q = $('.qa-filter').value.trim().toLowerCase(), commentedOnly = $('.qa-only-commented').checked
  for (const row of rows) row.el.hidden = (Boolean(q) && !row.id.includes(q)) || (commentedOnly && !comments[row.id])
}
$('.qa-filter').oninput = applyFilter
$('.qa-only-commented').onchange = applyFilter
$('.qa-metal').onchange = (e) => {
  metal = e.target.checked
  for (const row of rows) if (row.mixer) { applyLook(row); draw(row) }
}

// navigator.clipboard exists only in a secure context, and the dev server is also opened over plain http by LAN address.
$('.qa-copy').onclick = async () => {
  const text = JSON.stringify(Object.fromEntries(rows.filter((r) => comments[r.id]).map((r) => [r.id, comments[r.id]])), null, 2)
  if (navigator.clipboard) await navigator.clipboard.writeText(text)
  else {
    const ta = Object.assign(document.createElement('textarea'), { value: text })
    document.body.append(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    if (!ok) throw new Error('copy failed')
  }
  toast(`copied ${Object.keys(comments).length} comments`)
}

// Clears every stored comment, including rows a ?ids= filter hides.
$('.qa-clear').onclick = () => {
  const n = Object.keys(comments).length
  if (!n || !confirm(`Clear all ${n} comments? Copy them first if you still need them.`)) return
  for (const id of Object.keys(comments)) delete comments[id]
  localStorage.removeItem(COMMENTS_KEY)
  for (const row of rows) {
    row.el.querySelector('textarea').value = ''
    row.el.classList.remove('commented')
  }
  applyFilter()
  updateCount()
  toast(`cleared ${n} comments`)
}

function toast(text) {
  $('.qa-toast').textContent = text
  setTimeout(() => { $('.qa-toast').textContent = '' }, 2500)
}
