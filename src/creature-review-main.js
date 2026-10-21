// creature-review.html: each roster form's mesh-source image beside its remeshed
// tiers, with a comment box per creature. Data comes from tools/creatures/batch-mesh.mjs;
// rigged creatures (tools/creatures/rig-kit.mjs pack) add `rig <tris>` tiers and a clip menu.
//
// One WebGL renderer draws every card and copies its frame into that card's 2D
// canvas. A canvas per card would hit the browser's ~16 live WebGL context limit
// and silently blank the oldest viewers.
//
// ?ids=a,b filters the page; window.__shot goes true once every card has drawn;
// window.__reviewCards is for tmp/review-test.mjs.
// Only rigged cards on screen with a clip playing redraw each frame.

import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { applyGlow, glowTime } from './creature-glow.js'

const SIZE = 512
const COMMENTS_KEY = 'creature-review:comments'
const fetchJson = async (url) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url}: ${res.status}`)
  return res.json()
}
const [manifest, trellis, remesh, rigs, { gloss }] = await Promise.all([
  fetchJson('/tools/concept/mesh-sources.json'),
  fetchJson('/tools/creatures/work/batch-trellis.json'),
  fetchJson('/tools/creatures/work/batch-remesh.json'),
  fetchJson('/tools/creatures/work/batch-rig.json'),
  fetchJson('/tools/creatures/gloss.json'),
])

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(SIZE, SIZE, false)
renderer.outputColorSpace = THREE.SRGBColorSpace
const loader = new GLTFLoader()
const comments = JSON.parse(localStorage.getItem(COMMENTS_KEY) ?? '{}')
const $ = (sel) => document.querySelector(sel)
let wireframe = false
let matte = false

const only = new URLSearchParams(location.search).get('ids')?.split(',')
const images = manifest.images.filter((img) => !only || only.includes(img.id))
const cards = images.map(makeCard)
window.__reviewCards = cards
$('#grid').append(...cards.map((c) => c.el))

function makeCard(img) {
  const t = trellis[img.id], r = remesh[img.id], rig = rigs[img.id]
  const el = document.createElement('div')
  el.className = `card qa-card qa-card-${img.id}`
  el.innerHTML = `
    <h3>${img.id}<span class="n">${t?.file ? `mesh ${t.file}` : ''}</span><span class="n">gloss ${gloss[img.id] ?? '?'}</span></h3>
    <div class="pair"><img class="qa-source" loading="lazy" src="/design/pocket/art/mesh-sources/${img.id}.jpg"><canvas class="qa-viewer" width="${SIZE}" height="${SIZE}"></canvas></div>
    <div class="tiers"></div>
    <div class="err"></div>
    <textarea class="qa-comment" placeholder="comments on ${img.id}"></textarea>`
  el.querySelector('img').title = img.prompt
  const card = { id: img.id, el, canvas: el.querySelector('canvas'), tiers: [], models: new Map(), shown: null, drawn: false, onScreen: false }
  const err = el.querySelector('.err')
  if (t?.error) err.textContent = `TRELLIS failed: ${t.error}`
  else if (r?.error) err.textContent = `remesh failed: ${r.error}`
  else if (!t) err.textContent = 'no mesh yet'
  else if (!r) err.textContent = 'not remeshed yet'
  else if (r.dropped) err.textContent = `tier dropped: ${r.dropped.join('; ')}`

  if (t?.file) {
    const stem = t.file.replace(/\.glb$/, '')
    card.tiers = [
      ...(rig?.tiers ?? []).map((tris) => ({ label: `rig ${tris}`, mesh: `tier${tris}`, url: `/tools/creatures/work/${img.id}/rigged.glb`, stat: `rigged, ${rig.clips.length} clips` })),
      ...(r?.tiers ?? []).map((tier) => ({ label: `${tier.tris}`, url: `/tools/creatures/work/${img.id}/meshes/${tier.file}`, stat: `seal ${tier.sealRes}, ${tier.crossings} crossings, ${Math.round(tier.fill * 100)}% uv, ${Math.round(tier.bytes / 1024)} KB` })),
      { label: 'source', url: `/tools/creatures/work/${img.id}/meshes/${stem}.glb`, stat: 'raw TRELLIS output (large)' },
    ]
    const row = el.querySelector('.tiers'), stat = document.createElement('span')
    stat.className = 'stat'
    card.buttons = card.tiers.map((tier, i) => {
      const b = document.createElement('button')
      b.className = `qa-tier qa-tier-${tier.label === 'source' ? 'source' : tier.mesh ? `rig-${i + 1}` : i + 1 - (rig?.tiers.length ?? 0)}`
      b.textContent = tier.label
      b.onclick = () => show(card, tier).then(() => { stat.textContent = tier.stat })
      row.append(b)
      return b
    })
    if (rig) {
      const pick = document.createElement('select')
      pick.className = 'qa-clip'
      pick.innerHTML = rig.clips.map((c) => `<option>${c}</option>`).join('')
      pick.value = rig.clips.includes('idle') ? 'idle' : rig.clips[0]
      pick.onchange = () => play(card, pick.value)
      row.append(pick)
      card.pick = pick
    }
    row.append(stat)
    card.stat = stat
  }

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
  return card
}

function setupView(card, object) {
  const box = new THREE.Box3().setFromObject(object)
  const center = box.getCenter(new THREE.Vector3()), radius = box.getSize(new THREE.Vector3()).length() / 2
  card.scene = new THREE.Scene()
  card.scene.background = new THREE.Color(0x737a83)
  card.scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.6))
  const sun = new THREE.DirectionalLight(0xffffff, 2)
  sun.position.set(2, 3, 2)
  card.scene.add(sun)
  card.camera = new THREE.PerspectiveCamera(30, 1, radius / 100, radius * 20)
  const d = radius / Math.sin(THREE.MathUtils.degToRad(15)) * 0.85
  card.camera.position.set(center.x + d * Math.sin(0.5) * 0.98, center.y + d * 0.2, center.z + d * Math.cos(0.5) * 0.98)
  card.controls = new OrbitControls(card.camera, card.canvas)
  card.controls.target.copy(center)
  card.controls.enablePan = false
  card.controls.enableZoom = false
  card.controls.update()
  card.controls.addEventListener('change', () => draw(card))
}

async function show(card, tier) {
  card.buttons.forEach((b, i) => b.classList.toggle('on', card.tiers[i] === tier))
  if (!card.models.has(tier.url)) card.models.set(tier.url, loader.loadAsync(tier.url))
  const gltf = await card.models.get(tier.url)
  const object = gltf.scene
  if (!card.scene) setupView(card, object)
  if (card.shown) card.scene.remove(card.shown)
  card.shown = object
  card.scene.add(object)
  applyLook(object)
  applyGlow(object)
  if (tier.mesh) {
    object.traverse((o) => { if (o.isMesh) o.visible = o.name === tier.mesh })
    if (!card.mixer) {
      card.mixer = new THREE.AnimationMixer(object)
      card.clips = gltf.animations
      play(card, card.pick.value)
    }
  }
  card.playing = Boolean(tier.mesh)
  draw(card)
}

function play(card, name) {
  const clip = card.clips?.find((c) => c.name === name)
  if (!clip) return
  card.mixer.stopAllAction()
  card.mixer.clipAction(clip).play()
}

const clock = new THREE.Clock()
function tick() {
  const dt = clock.getDelta()
  glowTime.value = clock.elapsedTime
  for (const card of cards) if (card.playing && card.onScreen) { card.mixer.update(dt); draw(card) }
  requestAnimationFrame(tick)
}
requestAnimationFrame(tick)

function draw(card) {
  renderer.render(card.scene, card.camera)
  card.canvas.getContext('2d').drawImage(renderer.domElement, 0, 0, SIZE, SIZE)
  card.drawn = true
  if (cards.every((c) => c.drawn || !c.tiers.length)) window.__shot = true
}

// "no metal" drops the baked metalness map, keeping the as-shipped material to restore.
function applyLook(object) {
  object.traverse((o) => {
    if (!o.isMesh) return
    o.material.wireframe = wireframe
    o.userData.metal ??= { map: o.material.metalnessMap, value: o.material.metalness }
    o.material.metalnessMap = matte ? null : o.userData.metal.map
    o.material.metalness = matte ? 0 : o.userData.metal.value
    o.material.needsUpdate = true
  })
}

// The first tier loads as a card nears the viewport; the large source mesh only on click.
const seen = new IntersectionObserver((entries) => {
  for (const e of entries) {
    if (!e.isIntersecting) continue
    seen.unobserve(e.target)
    const card = cards.find((c) => c.el === e.target)
    show(card, card.tiers[0]).then(() => { card.stat.textContent = card.tiers[0].stat })
  }
}, { rootMargin: '800px' })
const onScreen = new IntersectionObserver((entries) => { for (const e of entries) cards.find((c) => c.el === e.target).onScreen = e.isIntersecting })
for (const card of cards) if (card.tiers.length) { seen.observe(card.el); onScreen.observe(card.el) }

function applyFilter() {
  const q = $('.qa-filter').value.trim().toLowerCase(), commentedOnly = $('.qa-only-commented').checked
  for (const card of cards) card.el.hidden = (q && !card.id.includes(q)) || (commentedOnly && !comments[card.id])
}

function updateCount() {
  const meshed = cards.filter((c) => remesh[c.id]?.tiers).length, rigged = cards.filter((c) => rigs[c.id]).length
  $('.qa-count').textContent = `${cards.length} forms, ${meshed} remeshed, ${rigged} rigged, ${Object.keys(comments).length} commented`
}

$('.qa-filter').oninput = applyFilter
$('.qa-only-commented').onchange = applyFilter
const restyle = () => { for (const card of cards) if (card.shown) { applyLook(card.shown); draw(card) } }
$('.qa-wire').onchange = (e) => { wireframe = e.target.checked; restyle() }
$('.qa-matte').onchange = (e) => { matte = e.target.checked; restyle() }

// navigator.clipboard exists only in a secure context, and the dev server is also opened over plain http by LAN address.
$('.qa-copy').onclick = async () => {
  const text = JSON.stringify(Object.fromEntries(manifest.images.filter((img) => comments[img.id]).map((img) => [img.id, comments[img.id]])), null, 2)
  if (navigator.clipboard) await navigator.clipboard.writeText(text)
  else {
    const ta = Object.assign(document.createElement('textarea'), { value: text })
    document.body.append(ta)
    ta.select()
    const ok = document.execCommand('copy')
    ta.remove()
    if (!ok) throw new Error('copy failed')
  }
  $('.qa-toast').textContent = `copied ${Object.keys(comments).length} comments`
  setTimeout(() => { $('.qa-toast').textContent = '' }, 2500)
}

updateCount()
