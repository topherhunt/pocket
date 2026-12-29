// models.html: every creature, person, building, prop, item and natural thing (tools/assets/index.mjs) four to a row under a filter bar, each as a still the page draws
// once and the dev server keeps (index.mjs THUMBS); a click opens one asset in 3D with each of its clips side by side, turned, zoomed and
// panned together, and a switch between its LOD0, its marionette if it is a moving being, its still card, and the generation its LOD0 was built from.
// One WebGL canvas fixed over the detail page draws each detail view into its element's rectangle.

import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { cullTripoBackfaces } from './tripo-culling.js'
import { CreatureCards } from './v2/render/creature-cards.js'
import { loadRoster, lodGeometry, makeMaterial } from './v2/render/wild-creatures.js'
import { SPUN_VIEWS, bakeCritterCard, critterCardExtents, loadCritterGlb, spunBounds } from './v2/render/critters.js'
import { ladderGeometries } from './v2/render/gen-props.js'
import { SharedCards, cardPicture } from './v2/render/shared-cards.js'
import { buildingCard } from './v2/render/building-card.js'
import { lightCard, lightWindows, maskCard, maskMaterial, windowNight } from './v2/render/window-glow.js'
import { TEX_SIZE } from './textures.js'
import { applyGlow, glowTime } from './creature-glow.js'
import { SPOTS } from './pocket/eggs.js'
import { hovers } from './pocket/posture.js'
import { SKIN_PX, eggShape, eggSkin, eggWear } from './pocket/egg-look.js'
import { creatureMarionette, personMarionette, playVat, oneShot, turnOf } from './models-marionette.js'
import { mossStates, natureCard, natureMesh } from './models-nature.js'
import { commentButton } from './models-comments.js'

const $ = (s, el = document) => el.querySelector(s)
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e }

const res = await fetch('/__assets')
const index = res.headers.get('content-type')?.startsWith('application/json') ? await res.json() : { error: 'models.html reads its index from the dev server: run npm start.' }
if (index.error) { document.body.append(h('div', 'err', index.error)); throw new Error(index.error) }
const KIND_NAMES = { npc: 'NPCs', tree: 'Nature - Trees', nature: 'Nature - Other', discarded: 'Discarded Props' }
const kindName = (kind) => KIND_NAMES[kind] ?? kind.replace(/^./, (c) => c.toUpperCase()) + 's'
const ASSETS = index.assets.sort((a, b) => kindName(a.kind).localeCompare(kindName(b.kind)) || a.name.localeCompare(b.name))
const byId = new Map(ASSETS.map((a) => [a.id, a]))
const BATCHES = index.batches

// --- drawing ------------------------------------------------------------------

const renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: true, alpha: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.setClearColor(0x000000, 0)
renderer.setScissorTest(true)

const GREEN = 0x3fae4a

/** The ground a body stands on: a see-through sheet under a tree, whose roots run on below it, and gridlines under all else, a 1, 2 or 5 step apart. */
function floorOf(a, { center, radius, reach, floor }) {
  let ground
  if (a.kind === 'tree') {
    ground = new THREE.Mesh(new THREE.CircleGeometry(reach, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: GREEN, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }))
    ground.name = 'sheet'
  } else {
    const ten = 10 ** Math.floor(Math.log10(radius / 2)), cell = [5, 2, 1].find((n) => n * ten <= radius / 2) * ten, cells = 2 * Math.ceil((1.2 * radius) / cell)
    ground = new THREE.GridHelper(cells * cell, cells, GREEN, GREEN)
    ground.name = 'grid'
  }
  ground.position.set(center.x, floor, center.z)
  return ground
}

// The sky's and the sun's strength, and how far on the lit windows and lanterns are, at the hours the detail page offers.
const HOURS = { day: [1.8, 2.2, 0], dusk: [0.7, 0.7, 0.5], night: [0.35, 0.15, 1] }
function setHour(scene, hour) {
  const [sky, sun, night] = HOURS[hour]
  scene.getObjectByName('sky').intensity = sky
  scene.getObjectByName('sun').intensity = sun
  windowNight.value = night
}

/** `body` lit, on its floor; `disposeFloor` frees what this added. */
function makeScene(a, body) {
  const scene = new THREE.Scene()
  const sky = new THREE.HemisphereLight(0xe4ecff, 0x5b4c3c), sun = new THREE.DirectionalLight(0xfff1dc)
  sky.name = 'sky'
  sun.name = 'sun'
  sun.position.set(3, 5, 2)
  scene.add(sky, sun, body.root, floorOf(a, body.frame))
  return scene
}
const disposeFloor = (scene) => { const { geometry, material } = scene.getObjectByName('sheet') ?? scene.getObjectByName('grid'); geometry.dispose(); material.dispose() }

// Creatures and people face +X, all else +Z. An orbit is azimuth from the asset's front toward its right, elevation, a zoom on the framing
// distance, and a pan in view heights.
const START_ORBIT = { theta: 0.75, phi: 0.32, zoom: 1, panX: 0, panY: 0 } // a 3/4 view
const faceOf = (a) => (a.kind === 'creature' || a.kind === 'npc' ? 0 : Math.PI / 2)

function aim(camera, frame, orbit, face, aspect) {
  camera.aspect = aspect
  const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
  const d = (frame.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.05 * orbit.zoom
  const c = Math.cos(orbit.phi), theta = orbit.theta + face
  camera.position.set(frame.center.x + d * c * Math.cos(theta), frame.center.y + d * Math.sin(orbit.phi), frame.center.z + d * c * Math.sin(theta))
  camera.near = d / 50
  camera.far = d * 4
  camera.lookAt(frame.center)
  camera.updateMatrixWorld()
  const span = 2 * d * half, e = camera.matrixWorld.elements
  camera.position.x += -orbit.panX * span * e[0] + orbit.panY * span * e[4]
  camera.position.y += -orbit.panX * span * e[1] + orbit.panY * span * e[5]
  camera.position.z += -orbit.panX * span * e[2] + orbit.panY * span * e[6]
  camera.updateMatrixWorld()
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
    roster, atlas, pose,
    material: (key) => { const b = roster.forms[key]; if (!b.glow) return plain; if (!glows.has(key)) glows.set(key, makeMaterial(atlas, pose, b.glow)); return glows.get(key) },
    geometry: (key) => { if (!geos.has(key)) geos.set(key, lodGeometry(geo, roster.forms[key].lods[0])); return geos.get(key) },
  }
})

const vatFrame = (body) => frameOf(new THREE.Box3(new THREE.Vector3(...body.bounds.min), new THREE.Vector3(...body.bounds.max)), 0)

const vatStats = ({ roster }, key) => {
  const { tile, w, h } = roster.atlas
  return `${roster.forms[key].lods[0].tris.toLocaleString()} triangles · texture: a ${tile} px tile of the shared ${w}×${h} creature atlas`
}

function vatBody(kit, key, clipName) {
  const body = kit.roster.forms[key], clip = body.clips[clipName], base = kit.geometry(key)
  const g = new THREE.BufferGeometry()
  for (const [n, a] of Object.entries(base.attributes)) g.setAttribute(n, a)
  g.setIndex(base.index)
  const [A, B] = ['aInstA', 'aInstB'].map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(4), 4); g.setAttribute(n, a); return a })
  const mesh = new THREE.InstancedMesh(g, kit.material(key), 1)
  mesh.setMatrixAt(0, new THREE.Matrix4())
  mesh.frustumCulled = false
  const tick = (t) => playVat(A, B, clip, body.clips.idle, t, kit.roster.fps, body.joints)
  return { root: mesh, tick, turn: turnOf(clip.dur, clip.loop) / clip.rate, frame: vatFrame(body), stats: vatStats(kit, key), dispose: () => g.dispose() }
}

// A GLB is loaded once and cloned per view; its materials become the game's matte Lambert, which also keeps TRELLIS's guessed metalness from
// rendering black without an environment map. A classic creature or the baked stone bridge carries its LOD tiers as extra meshes: only LOD0 stays.
// Backfaces are culled as the game culls them; the one model the game draws from both sides is the open-dished lamp post (v2/render/lamps.js).
const BOTH_SIDES = /\/lamp-post-leafkin[/.]/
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
      o.material = new THREE.MeshLambertMaterial({ map: m.map, color: m.map ? 0xffffff : m.color, side: BOTH_SIDES.test(url) ? THREE.DoubleSide : m.side, transparent: m.transparent, alphaTest: m.alphaTest })
      if (m.userData.windowGlow) { lightWindows(o.material); gltf.windowGlow = true }
    })
    for (const o of tiers) o.removeFromParent()
    applyGlow(gltf.scene)
    gltf.scene.updateMatrixWorld(true)
    gltf.frame = frameOf(new THREE.Box3().setFromObject(gltf.scene))
    gltf.stats = meshStats(gltf.scene)
    return gltf
  }))
  return gltfs.get(url)
}

/** Drop a GLB the grid drew a still of. Disposing frees only GPU storage, so a view still holding it uploads it again. */
async function forgetGlb(url) {
  const gltf = await gltfs.get(url)
  gltfs.delete(url)
  gltf.scene.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose() } })
}

function meshStats(root) {
  let tris = 0
  const maps = new Set()
  root.traverse((o) => {
    if (!o.isMesh) return
    tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3
    const img = o.material.map?.image
    if (img) maps.add(`${img.width}×${img.height}`)
  })
  return `${Math.round(tris).toLocaleString()} triangles · texture ${[...maps].join(', ') || 'none'}`
}

/** Loops the clip, or, given the name of an `idle`, plays it as a one-shot that eases into that idle for a beat before each replay. */
function glbBody(gltf, clipName, idle = null) {
  const root = gltf.animations.length ? cloneSkinned(gltf.scene) : gltf.scene.clone()
  const mixer = clipName ? new THREE.AnimationMixer(root) : null
  const clip = mixer && gltf.animations.find((c) => c.name === clipName)
  const action = mixer?.clipAction(clip).play()
  const rest = idle && mixer.clipAction(gltf.animations.find((c) => c.name === idle)).play()
  let at = 0
  const tick = (t, dt) => {
    at += dt
    if (!rest) { mixer?.update(dt); return }
    const shot = oneShot(at, clip.duration)
    action.time = shot.at
    rest.time = at % rest.getClip().duration
    action.setEffectiveWeight(shot.share)
    rest.setEffectiveWeight(1 - shot.share)
    mixer.update(0)
  }
  const restart = () => { at = 0; action.reset() }
  return { root, tick, ...(clip && { turn: turnOf(clip.duration, !rest), restart }), frame: gltf.frame, stats: gltf.stats, dispose: () => mixer?.stopAllAction() }
}

/** How a body in `box` is framed, the height of its `floor`, and how far from its middle the sheet under a tree reaches. */
function frameOf(box, floor = box.min.y) {
  const size = box.getSize(new THREE.Vector3())
  return { center: box.getCenter(new THREE.Vector3()), radius: size.length() / 2, reach: 0.6 * Math.max(size.x, size.z, 0.5 * box.max.y), floor }
}

// The eggs shown side by side, by kind and seed.
const EGGS = Object.keys(SPOTS).flatMap((kind, k) => [1, 2, 3, 4].map((n) => ({ kind, seed: k * 100 + n })))
const eggLabel = (e) => `${e.kind}: ${eggWear(e.kind, e.seed).pattern}`

function eggBody(label) {
  const { kind, seed } = EGGS.find((e) => `${eggLabel(e)} ${e.seed}` === label), shape = eggShape()
  const geometry = new THREE.BufferGeometry()
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(shape[name], size))
  geometry.setIndex(shape.index)
  const map = new THREE.DataTexture(eggSkin(kind, seed), SKIN_PX, SKIN_PX)
  Object.assign(map, { colorSpace: THREE.SRGBColorSpace, wrapS: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true })
  const root = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ map }))
  return { root, tick() {}, frame: frameOf(new THREE.Box3().setFromObject(root)), stats: `${shape.index.length / 3} triangles · texture ${SKIN_PX}×${SKIN_PX}, drawn from the egg's seed`, dispose: () => { geometry.dispose(); map.dispose() } }
}

/** Turns `pivot`, inside `root`, about Y to the camera: all the way, or at most 45 degrees (`heading`, critters.js HEADING_CARD_VERTEX). */
function facer(root, pivot, heading = false) {
  const eye = new THREE.Vector3()
  return (camera) => {
    root.updateMatrixWorld()
    root.worldToLocal(eye.copy(camera.position))
    let yaw = Math.atan2(eye.x, eye.z)
    // The quad's axis never turns past its body's: seen from behind, it shows the picture's back.
    if (heading) yaw = THREE.MathUtils.clamp(Math.atan(Math.tan(yaw)), -Math.PI / 4, Math.PI / 4)
    pivot.rotation.y = yaw
  }
}

/** Mesh tier `lod` of a natural thing, framed as its LOD0; the last of three is a facade, which turns to the camera. */
async function natureBody(id, lod = 0, state = null) {
  const { root, mesh, box, tris, wire } = await natureMesh(id, lod, state)
  mesh.userData.wireMaterial = wire
  if (lod === 2) mesh.name = 'spin'
  return { root, tick() {}, ...(lod === 2 && { face: facer(root, mesh) }), frame: frameOf(box, 0), stats: `${tris.toLocaleString()} triangles · ${TEX_SIZE} px tiles of the shared texture array`, dispose: () => root.children.forEach((o) => o.geometry.dispose()) }
}

/** The one stance a creature fights in, filled in once the roster has loaded. */
function stanceLabel(form) {
  const p = h('p')
  rosterKit().then(({ roster }) => p.append(h('span', 'stage stance qa-stance', hovers(roster.forms[form]) ? 'hovers' : 'stands')))
  return p
}

const BORROWS = ['run', 'sleep', 'hover'] // states that often play another state's clip, which is then shown once

/** The clips an asset can show, idle first, or a code-made one's variants; [] for a static mesh. */
async function clipsOf(a) {
  if (a.view.nature) return mossStates(a.view.nature)
  if (a.view.code === 'egg') return EGGS.map((e) => `${eggLabel(e)} ${e.seed}`)
  if (a.view.vat) {
    const { clips } = (await rosterKit()).roster.forms[a.view.vat], names = Object.keys(clips)
    const own = a.oh && !a.oh.only ? names.filter((c) => !clips[c].src.startsWith('oh_')) : names // a candidate slot shows the rest
    const aloft = clips.walk.src === clips.fly?.src // it cannot walk: the game's walk and run are its flight
    return own.filter((c) => !(aloft && (c === 'walk' || c === 'run') && clips[c].src === clips.fly.src)).filter((c) => !names.some((o) => o !== c && !BORROWS.includes(o) && BORROWS.includes(c) && clips[o].src === clips[c].src && clips[o].rate === clips[c].rate))
  }
  const names = (await loadGlb(a.view.glb)).animations.map((c) => c.name)
  return names.sort((x, y) => (y === 'idle') - (x === 'idle'))
}

async function makeBody(a, clip) {
  if (a.view.nature) return natureBody(a.view.nature, 0, clip)
  if (a.view.code === 'egg') return eggBody(clip)
  if (a.view.vat) return vatBody(await rosterKit(), a.view.vat, clip ?? 'idle') // null once every clip it has is a candidate's
  return glbBody(await loadGlb(a.view.glb), clip)
}

// The slots of a moving being in page order; its other clips come after, each a slot of its own but for a trailing number.
const SLOTS = ['idle', 'walk', 'run', 'fly', 'hover', 'swim', 'swim-idle', 'attack', 'hit', 'knockdown', 'alert', 'sleep', 'graze']
const OH_SLOT = { swimidle: 'swim-idle', flinch: 'hit', eat: 'graze' } // where a candidate's name is not its slot's
const OH_LOOPS = ['idle', 'walk', 'run', 'fly', 'hover', 'swim', 'swimidle', 'alert', 'sleep', 'eat']
const ohKind = (clip) => /^oh_([a-z]+)\d*$/.exec(clip)[1]
const ohBody = async (a, clip) => {
  const gltf = await loadGlb(a.oh.glb)
  const body = glbBody(gltf, clip, OH_LOOPS.includes(ohKind(clip)) ? null : 'oh_idle')
  return { ...body, stats: vatStats(await rosterKit(), a.view.vat), frame: travelFrame(gltf, clip) }
}

/** The frame of a clip whose root bone travels: the resting body's box, stretched over the ground and up as far as the root goes. */
function travelFrame(gltf, clipName) {
  const box = new THREE.Box3().setFromObject(gltf.scene), floor = box.min.y, rest = box.clone()
  for (const { name, values } of gltf.animations.find((c) => c.name === clipName).tracks.filter((t) => t.name.endsWith('.position'))) {
    const from = gltf.scene.getObjectByName(name.slice(0, -'.position'.length)).position
    for (let i = 0; i < values.length; i += 3) box.union(rest.clone().translate(new THREE.Vector3(values[i] - from.x, Math.max(0, values[i + 1] - from.y), values[i + 2] - from.z)))
  }
  return frameOf(box, floor)
}

/** The candidate clips (tools/creatures/oh) that wait for a choice. */
async function candidatesOf(a) {
  const names = (await loadGlb(a.oh.glb)).animations.map((c) => c.name)
  if (!a.oh.only) return names
  const unbuilt = a.oh.only.filter((c) => !names.includes(c))
  if (unbuilt.length) throw new Error(`${a.id}: ${unbuilt.join(', ')} not built: run node tools/creatures/oh/oh.mjs build ${a.id}`)
  return a.oh.only
}

/** `clips` by the slot they fill, `[[slot, clips]]`: a moving being's versions of one move together, the ones in the game first. */
function bySlot(a, clips) {
  if (a.kind !== 'creature' && a.kind !== 'npc') return clips.map((c) => [c, [c]])
  const slots = new Map()
  for (const c of clips) {
    const slot = c.startsWith('oh_') ? OH_SLOT[ohKind(c)] ?? ohKind(c) : c.replace(/\d+$/, '')
    if (c.startsWith('oh_') && !SLOTS.includes(slot)) throw new Error(`${a.id}: no place for ${c}`)
    if (!slots.has(slot)) slots.set(slot, [])
    slots.get(slot).push(c)
  }
  const rank = (slot) => (SLOTS.includes(slot) ? SLOTS.indexOf(slot) : SLOTS.length)
  return [...slots].sort(([x], [y]) => rank(x) - rank(y))
}

/** The marionette of a creature or person: `{ clips, make( clip ) }`, photographed once a visit. */
const puppets = new Map()
const marionetteOf = (a) => {
  if (!puppets.has(a.id)) puppets.set(a.id, a.view.vat ? rosterKit().then((kit) => creatureMarionette(renderer, kit, a.view.vat)) : personMarionette(renderer, a.id))
  return puppets.get(a.id)
}

// --- far cards: photographed by the game's own bake, as the game photographs each kind ------------------------------------------------------

/** A card body: `data` a TEX_SIZE square picture bottom row first, on a quad of `ext` (cardPicture's) that turns to the camera as `facer` does; `light` patches its material. */
function cardBody(data, ext, frame, heading, label, light = null) {
  const map = new THREE.DataTexture(data, TEX_SIZE, TEX_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType)
  map.colorSpace = THREE.SRGBColorSpace
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2 * ext.hw, 2 * ext.hh), new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide }))
  light?.(quad.material)
  quad.position.y = ext.cy
  const pivot = new THREE.Group().add(quad)
  const root = new THREE.Group().add(pivot)
  return { root, tick() {}, face: facer(root, pivot, heading), frame, stats: `${label}: 2 triangles · picture ${TEX_SIZE}×${TEX_SIZE}`, dispose: () => { map.dispose(); quad.geometry.dispose() } }
}

const flipRows = (top, size) => {
  const out = new Uint8Array(top.length), row = size * 4
  for (let y = 0; y < size; y++) out.set(top.subarray(y * row, (y + 1) * row), (size - 1 - y) * row)
  return out
}

// A prop's card: its spun side view, photographed from the mesh the game loads (loadProp: loadCritterGlb, ladderGeometries), at the GLB's size;
// a building's is the same of the house turned to show its front and left walls (building-card.js).
async function propCard(a, frame) {
  const pick = await loadCritterGlb(a.view.glb)
  let geometry = ladderGeometries([pick])[0], bounds
  if (a.front) {
    const square = geometry;
    ({ geometry, bounds } = buildingCard(square, a.front))
    square.dispose()
  } else {
    const box = geometry.boundingBox
    bounds = { halfX: Math.max(-box.min.x, box.max.x), halfZ: Math.max(-box.min.z, box.max.z), height: box.max.y }
  }
  const texture = bakeCritterCard(renderer, geometry, pick.map, spunBounds(bounds), SPUN_VIEWS)
  const { windowGlow } = await loadGlb(a.view.glb)
  if (windowGlow) {
    const mask = new THREE.Mesh(geometry, maskMaterial(pick.map))
    maskCard(texture.image.data, bakeCritterCard(renderer, mask, null, spunBounds(bounds), SPUN_VIEWS).image.data)
    mask.material.dispose()
  }
  const body = cardBody(texture.image.data, cardPicture('spun', bounds), frame, false, a.front ? `far card, spun, front ${a.front} and left walls` : 'far card, spun', windowGlow && lightCard)
  body.root.position.set(...pick.origin.map((v) => -v))
  geometry.dispose()
  pick.map.dispose()
  return body
}

// A person's card: the front in its idle pose (humans.js bakeHumanCard), in the base map; the game's wears each look's colours.
async function personCard(a, frame) {
  const gltf = await loadGlb(a.view.glb)
  const subject = cloneSkinned(gltf.scene)
  const idle = gltf.animations.find((c) => c.name === 'idle')
  if (idle) { const mixer = new THREE.AnimationMixer(subject); mixer.clipAction(idle).play(); mixer.update(0) }
  subject.traverse((o) => { if (o.isMesh) o.material = new THREE.MeshBasicMaterial({ map: o.material.map, toneMapped: false, alphaTest: 0.5 }) })
  subject.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(subject)
  const bounds = { halfX: Math.max(Math.abs(box.min.x), Math.abs(box.max.x)), halfZ: Math.max(Math.abs(box.min.z), Math.abs(box.max.z)), height: box.max.y }
  const texture = bakeCritterCard(renderer, subject, null, bounds, ['front'])
  const ext = critterCardExtents(bounds)
  return cardBody(texture.image.data, { cy: (ext.y0 + ext.y1) / 2, hw: ext.hz, hh: (ext.y1 - ext.y0) / 2 }, frame, false, 'far card, spun front in the base map')
}

// A roster creature's card, in a pool of the viewer's own.
let cardLoad = null
const creatureCards = () => cardLoad ??= loadRoster().then((assets) => new CreatureCards(renderer, new SharedCards(4096), assets))

async function creatureCard(a) {
  const cards = await creatureCards()
  const body = cards.bodies[a.view.vat]
  const bounds = { halfX: Math.max(Math.abs(body.bounds.min[0]), Math.abs(body.bounds.max[0])), halfZ: Math.max(Math.abs(body.bounds.min[2]), Math.abs(body.bounds.max[2])), height: body.bounds.max[1] }
  return cardBody(flipRows(cards.cards.pixels(cards.picture(a.view.vat)), TEX_SIZE), cardPicture('heading', bounds), vatFrame(body), true, 'far card, heading')
}

async function cardOf(a, clip) {
  if (a.card === 'heading') return creatureCard(a)
  if (a.view.nature) {
    const { pixels, ext, size } = await natureCard(renderer, a.view.nature, clip)
    return cardBody(flipRows(pixels, size), ext, frameOf((await natureMesh(a.view.nature)).box, 0), false, 'far card, spun')
  }
  const frame = (await loadGlb(a.view.glb)).frame
  if (a.card === 'spun') return propCard(a, frame)
  if (a.card === 'front') return personCard(a, frame)
  throw new Error(`assets: ${a.id} has no far card`)
}

// --- stills -------------------------------------------------------------------------

const THUMB_PX = 512
const thumbTarget = new THREE.WebGLRenderTarget(THUMB_PX, THUMB_PX, { samples: 4, colorSpace: THREE.SRGBColorSpace })

/** Draw `a`'s still at the grid's 3/4 view, hand it to the dev server to keep, and return a URL for it now. */
async function drawThumb(a) {
  const clips = await clipsOf(a)
  const body = await makeBody(a, clips[0] ?? null)
  body.tick(0.4, 0.4)
  const scene = makeScene(a, body)
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100)
  aim(camera, body.frame, START_ORBIT, faceOf(a), 1)
  renderer.setRenderTarget(thumbTarget)
  renderer.clear()
  setHour(scene, 'day')
  renderer.render(scene, camera)
  const px = new Uint8Array(THUMB_PX * THUMB_PX * 4)
  renderer.readRenderTargetPixels(thumbTarget, 0, 0, THUMB_PX, THUMB_PX, px)
  renderer.setRenderTarget(null)
  body.dispose()
  disposeFloor(scene)
  if (a.view.glb) forgetGlb(a.view.glb)
  // Bottom row first and premultiplied by the antialiased edge's coverage; a 2D canvas wants top row first and straight alpha.
  const img = new ImageData(THUMB_PX, THUMB_PX), row = THUMB_PX * 4
  for (let y = 0; y < THUMB_PX; y++) img.data.set(px.subarray((THUMB_PX - 1 - y) * row, (THUMB_PX - y) * row), y * row)
  const d = img.data
  for (let i = 0; i < d.length; i += 4) {
    const al = d[i + 3]
    if (al > 0 && al < 255) for (let k = 0; k < 3; k++) d[i + k] = Math.min(255, (d[i + k] * 255) / al)
  }
  const canvas = new OffscreenCanvas(THUMB_PX, THUMB_PX)
  canvas.getContext('2d').putImageData(img, 0, 0)
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.9 })
  if (blob.type !== 'image/webp') throw new Error(`assets: this browser encoded the still as ${blob.type}, not WebP`)
  const saved = await fetch(`/__assets/thumb?id=${a.id}&key=${a.thumbKey}`, { method: 'POST', body: blob })
  if (!saved.ok) throw new Error(`assets: the dev server refused ${a.id}'s still: ${await saved.text()}`)
  return URL.createObjectURL(blob)
}

// --- the grid -------------------------------------------------------------------

/** What of an asset waits for a choice: a creature's clips, or a mesh built but not shipped; null when nothing does. */
const undecided = (a) => (a.oh ? 'candidate animations' : a.kind !== 'discarded' && ['mesh', 'rigged', 'candidate'].includes(a.stage) ? 'candidate mesh' : null)

const tiles = new Map() // id -> tile element
for (const a of ASSETS) {
  const tile = h('div', `tile qa-tile qa-${a.kind}`)
  tile.dataset.id = a.id
  const view = h('div', 'view')
  const src = a.view ? a.thumb : a.image
  if (src) { const img = h('img', 'qa-still'); img.loading = 'lazy'; img.src = src; img.alt = a.name; view.append(img) }
  if (!a.view) view.append(h('div', 'note', a.stage === 'slot' ? 'slot: nothing generated yet' : 'concept art only: no mesh yet'))
  else if (!a.thumb) view.append(h('div', 'note qa-drawing', 'drawing its still'))
  view.append(commentButton({ asset: a.id }, a.name))
  const cap = h('div', 'cap')
  const waiting = undecided(a)
  cap.append(h('b', '', a.name), waiting ? h('span', 'stage undecided qa-undecided', waiting) : h('span', `stage stage-${a.stage}`, a.stage))
  tile.append(view, cap, h('div', 'dim one-line qa-subline', [[kindName(a.kind), a.biome, a.plan].filter(Boolean).join(' / '), a.tris && `${a.tris} tris`, a.texPx && `${a.texPx}px`].filter(Boolean).join(' · ')))
  tile.addEventListener('click', () => { location.hash = a.id })
  tiles.set(a.id, tile)
  $('#grid').append(tile)
}

// A still missing or out of date is drawn as its tile nears the viewport, one at a time.
const queue = []
let drawing = false
const observer = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { observer.unobserve(e.target); queue.push(e.target) }
  pump()
}, { rootMargin: '100% 0px' })
for (const [id, tile] of tiles) if (byId.get(id).view && !byId.get(id).thumb) observer.observe(tile)

async function pump() {
  if (drawing) return
  drawing = true
  for (let tile; (tile = queue.shift());) {
    const a = byId.get(tile.dataset.id)
    const view = $('.view', tile)
    try {
      const img = h('img', 'qa-still')
      img.src = await drawThumb(a)
      img.alt = a.name
      $('.note', view).remove()
      view.prepend(img)
    } catch (err) {
      $('.note', view).replaceWith(h('div', 'note err', String(err.message ?? err)))
      console.error(a.id, err)
    }
  }
  drawing = false
}

// --- the filter bar ---------------------------------------------------------------

const params = new URLSearchParams(location.search)
const FILTERS = [...document.querySelectorAll('body > .bar select')]
const LABEL = { kind: 'every type', biome: 'every biome', plan: 'every body plan', stage: 'every stage', batch: 'every batch' }
for (const sel of FILTERS) {
  const key = sel.dataset.key
  sel.append(new Option(LABEL[key], ''))
  if (key === 'batch') {
    for (const b of [...BATCHES].reverse()) {
      const o = new Option(`Batch ${b.n}${b.n === BATCHES.length ? ' (latest)' : ''}: ${b.count}`, String(b.n))
      o.title = `${b.date}: ${b.note}`
      sel.append(o)
    }
  } else {
    if (key === 'stage') sel.append(new Option('not shipped', '!shipped'))
    const named = key === 'kind' ? kindName : (v) => v
    sel.append(...[...new Set(ASSETS.map((a) => a[key]).filter(Boolean))].sort((a, b) => named(a).localeCompare(named(b))).map((v) => new Option(named(v), v)))
  }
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
    // The discarded ones stay out of sight until their type, or a batch, is asked for.
    if (a.kind === 'discarded' && want.kind !== 'discarded' && !want.batch) return false
    for (const [k, v] of Object.entries(want)) {
      if (v === '!shipped' ? a.stage === 'shipped' : v && String(a[k]) !== v) return false
    }
    return !q || [a.id, a.name, a.set, a.info.family].some((s) => s && s.toLowerCase().includes(q))
  })
  const on = new Set(shown)
  for (const a of ASSETS) tiles.get(a.id).style.display = on.has(a) ? '' : 'none'
  $('.qa-count').textContent = `${shown.length} of ${ASSETS.length}`
  const note = BATCHES.find((b) => String(b.n) === want.batch)
  $('.qa-batch-note').textContent = note ? `${note.date}: ${note.note}` : ''
}
applyFilters()

// --- the detail view ----------------------------------------------------------------

// A moving being is drawn in the world as its LOD0, then its marionette; its card is a still for menus and runes. All else is its LOD0, then its card (design/05-rendering.md).
const MODES = { lod0: 'LOD0', lod1: 'LOD1', lod2: 'LOD2', marionette: 'marionette', card: 'far card', dense: 'source mesh' }
const modesOf = (a, slot = null) => slot ? ['lod0', ...(a.marionette ? ['marionette'] : [])] : [...Array.from({ length: a.lods }, (_, i) => `lod${i}`), ...(a.marionette ? ['marionette'] : []), ...(a.card ? ['card'] : []), ...(a.dense ? ['dense'] : [])]
let mode = 'lod0'

const detailOrbit = { ...START_ORBIT }
let detailViews = []
let focused = null // the detail cell clicked last
let detailOpen = false
let openToken = 0
let listY = 0, lastId = null // where the list was scrolled when a detail opened, and the asset seen last
let settled = false // whether every view of the detail on show is up
let opened = null, detailY = 0 // the { id, slot } on show, and where its asset's page was scrolled when a slot's page opened

/** The hash as `{ id, slot }`: `#<id>` an asset's page, `#<id>/<slot>` every version of one of its moves. */
const here = () => { const [id, slot = null] = decodeURIComponent(location.hash.slice(1)).split('/'); return { id, slot } }
const WIRE = new THREE.MeshBasicMaterial({ color: 0x000000, wireframe: true, transparent: true, opacity: 0.35 })

// A view, drawn into `el`'s rectangle by `orbit`: `bodies` each in its own scene, played in turn with `onTurn` told which starts.
function makeView(el, a, bodies, orbit, onTurn = null) {
  const takes = bodies.map((body) => ({ body, scene: makeScene(a, body) }))
  return { el, takes, now: 0, at: 0, get body() { return takes[this.now].body }, get scene() { return takes[this.now].scene }, orbit, onTurn, face: faceOf(a), camera: new THREE.PerspectiveCamera(30, 1, 0.01, 100) }
}

// The triangles over a static mesh; a skinned or VAT body moves out from under a still overlay, so it gets none.
function showWire(on) {
  for (const v of detailViews) {
    const meshes = []
    v.body.root.traverse((o) => { if (o.isMesh) meshes.push(o) })
    for (const o of meshes) {
      if (o.userData.wire) o.removeFromParent()
      else if (on && !o.isSkinnedMesh && !o.isInstancedMesh) { const w = new THREE.Mesh(o.geometry, o.userData.wireMaterial ?? WIRE); w.userData.wire = true; o.add(w) }
    }
  }
}

/** The badge of a clip other creatures play too: hovering names them, and a click drops a list of links to them. */
function sharedBadge({ name, with: others }) {
  const badge = h('button', 'shared qa-shared', 'shared')
  badge.type = 'button'
  badge.setAttribute('aria-expanded', 'false')
  badge.addEventListener('pointerdown', (e) => e.stopPropagation()) // a drag of the view would capture the pointer
  badge.addEventListener('click', () => {
    const open = badge.getAttribute('aria-expanded') === 'true'
    hideShared()
    if (open) return
    hideTip()
    const list = h('div', 'qa-shared-list')
    list.id = 'shared-list'
    for (const id of others) { const to = h('a', `qa-shared-to-${id}`, byId.get(id).name); to.href = `#${id}`; list.append(to) }
    document.body.append(list)
    badge.setAttribute('aria-expanded', 'true')
    const r = badge.getBoundingClientRect(), under = innerHeight - r.bottom - 12, above = r.top - 12, down = list.offsetHeight <= under || under >= above
    list.style.maxHeight = `${down ? under : above}px`
    list.style.left = `${Math.max(8, r.right - list.offsetWidth)}px`
    list.style.top = `${down ? r.bottom + 4 : r.top - 4 - list.offsetHeight}px`
  })
  badge.addEventListener('pointerenter', () => {
    if (sharedList()) return
    const tip = h('div', 'qa-tip')
    tip.id = 'tip'
    tip.append(h('b', '', name), h('div', '', `Also played by ${others.length}: ${others.map((o) => byId.get(o).name).join(', ')}`))
    document.body.append(tip)
    const r = badge.getBoundingClientRect()
    tip.style.left = `${Math.max(8, r.right - tip.offsetWidth)}px`
    tip.style.top = `${r.bottom + 6 + tip.offsetHeight > innerHeight ? Math.max(8, r.top - 6 - tip.offsetHeight) : r.bottom + 6}px`
  })
  badge.addEventListener('pointerleave', hideTip)
  return badge
}
const hideTip = () => $('#tip')?.remove()
const sharedList = () => $('#shared-list')
function hideShared() {
  sharedList()?.remove()
  $('.shared[aria-expanded="true"]')?.setAttribute('aria-expanded', 'false')
}
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#shared-list, .shared')) hideShared() }, true)
$('#detail').addEventListener('scroll', hideShared)

/** Open `id`, or the page of one `slot` of it, or swap the open detail to it: only opening from the list starts the orbit afresh. The orbit is in units of the asset's own
 * framing, so a hut and an inn held at one orbit fill the view alike. */
async function openDetail(id, slot, keepScroll = false) {
  const token = ++openToken
  settled = false
  const same = opened?.id === id, returning = same && opened.slot && !slot
  if (same && !opened.slot && slot) detailY = $('#detail').scrollTop
  opened = { id, slot }
  closeDetail(false)
  if (!detailOpen) { listY = scrollY; Object.assign(detailOrbit, START_ORBIT) }
  lastId = id
  detailOpen = true
  $('#detail').classList.add('open')
  document.body.style.overflow = 'hidden'
  if (!keepScroll) $('#detail').scrollTop = 0
  const a = byId.get(id)
  if (!a) throw new Error(`assets: no asset "${id}"`)
  $('.qa-back').textContent = slot ? `Back to ${a.name}` : 'Back to all'

  const head = $('.qa-head')
  if (a.image) { const img = h('img'); img.src = a.image; head.append(img) }
  const text = h('div')
  const batch = BATCHES.find((b) => b.n === a.batch)
  const facts = [kindName(a.kind), a.biome, a.plan, ...Object.entries(a.info).map(([k, v]) => `${k} ${v}`), `stage: ${a.stage}`, batch && `batch ${batch.n} (${batch.date})`, a.remeshed ? `remeshed ${a.remeshed}` : (a.view?.glb || a.view?.vat) && 'not remeshed yet'].filter(Boolean)
  const stats = h('p', 'stats qa-stats')
  text.append(h('h2', '', slot ? `${a.name}: ${slot}` : a.name), h('div', 'dim', `${a.id} -- ${facts.join(' / ')}`), stats)
  if (a.kind === 'creature' && a.view?.vat) text.append(stanceLabel(a.view.vat))
  if (a.prompt) text.append(h('p', 'dim', a.prompt))
  if (a.view?.glb) text.append(h('p', 'dim', a.view.glb))
  head.append(text)

  const lods = $('.qa-lods')
  const box = $('#clips')
  if (!a.view) { box.append(h('div', 'dim', a.stage === 'slot' ? 'A slot: nothing generated yet.' : 'Concept art only: no mesh yet.')); return }
  const modes = modesOf(a, slot)
  if (!modes.includes(mode)) mode = 'lod0'
  for (const m of modes) {
    const b = h('button', `qa-lod-${m}${m === mode ? ' on' : ''}`, MODES[m])
    b.addEventListener('click', () => { mode = m; route(true) })
    lods.append(b)
  }

  const show = (body, label, clip, note) => {
    const cell = h('div', clip ? `cell qa-cell-${clip}` : 'cell')
    const view = h('div', 'view qa-clip')
    view.append(commentButton({ asset: id, ...(clip && { clip }) }, clip ? `${a.name}: ${clip}` : a.name))
    if (clip && a.shared?.[clip]) view.append(sharedBadge(a.shared[clip]))
    const chin = h('div', 'label')
    chin.append(h('span', 'qa-name', label))
    if (note) chin.append(h('span', 'dim qa-standing', note))
    cell.append(view, chin)
    box.append(cell)
    detailViews.push(makeView(view, a, [body], detailOrbit))
  }
  /** One cell for a slot with several versions, which plays them in turn and opens the page of them. */
  const showVersions = (name, clips, bodies) => {
    const cell = h('div', `cell versions qa-versions qa-cell-${name}`)
    const view = h('div', 'view qa-clip')
    view.append(commentButton({ asset: id, clip: `${name} (all versions)` }, `${a.name}: every ${name}`))
    const chin = h('a', 'label qa-open-versions'), playing = h('span', 'dim', clips[0])
    chin.href = cell.dataset.href = `#${id}/${name}`
    chin.append(h('span', 'qa-name', `${name}: ${clips.length} versions ›`), playing)
    cell.append(view, chin)
    box.append(cell)
    detailViews.push(makeView(view, a, bodies, detailOrbit, (i) => { playing.textContent = clips[i] }))
  }
  if (mode === 'lod0' || mode === 'marionette' || (mode === 'card' && a.view.nature)) {
    const puppet = mode === 'marionette' ? await marionetteOf(a) : null
    const current = puppet ? puppet.clips : await clipsOf(a), clips = mode === 'lod0' && a.oh ? [...current, ...await candidatesOf(a)] : current
    if (token !== openToken) return
    const slots = bySlot(a, clips), versions = slot && slots.find(([name]) => name === slot)?.[1]
    if (slot && !versions) throw new Error(`${a.name} has no "${slot}": it has ${slots.map(([name]) => name).join(', ')}`)
    const cells = versions ? versions.map((clip) => [clip, [clip]]) : slots.length ? slots : [[null, [null]]]
    box.classList.toggle('one', cells.length === 1)
    for (const [name, takes] of cells) {
      const bodies = []
      for (const clip of takes) {
        bodies.push(puppet ? puppet.make(clip) : clip?.startsWith('oh_') ? await ohBody(a, clip) : mode === 'card' ? await cardOf(a, clip) : await makeBody(a, clip))
        if (token !== openToken) { for (const b of bodies) b.dispose(); return }
      }
      const [body] = bodies, [clip] = takes
      stats.textContent = mode !== 'lod0' ? body.stats : `LOD0: ${body.stats}${a.bytes ? ` · ${Math.round(a.bytes / 1024)} KB on disk` : ''}`
      if (takes.length > 1) showVersions(name, takes, bodies)
      else show(body, clip ?? (mode === 'card' ? MODES.card : 'static mesh'), clip, versions && a.kind === 'creature' && (clip.startsWith('oh_') ? 'candidate' : 'in the game'))
    }
    if (returning) $('#detail').scrollTo({ top: detailY, behavior: 'instant' })
  } else {
    const mesh = mode.startsWith('lod'), body = mesh ? await natureBody(a.view.nature, Number(mode[3])) : mode === 'card' ? await cardOf(a) : glbBody(await loadGlb(a.dense), null)
    if (token !== openToken) { body.dispose(); return }
    box.classList.add('one')
    stats.textContent = mesh ? `${MODES[mode]}: ${body.stats}` : mode === 'card' ? body.stats : `source mesh, before the adaptive build: ${body.stats}`
    show(body, MODES[mode])
  }
  showWire($('.qa-wire').checked)
  settled = true
}

function closeDetail(leave = true) {
  for (const { body, scene } of detailViews.flatMap((v) => v.takes)) { body.dispose(); disposeFloor(scene) }
  detailViews = []
  focused = null
  hideTip()
  hideShared()
  $('.qa-head').replaceChildren()
  $('.qa-lods').replaceChildren()
  $('#clips').replaceChildren()
  $('#clips').classList.remove('one')
  if (!leave) return
  openToken++
  detailOpen = false
  opened = null
  $('#detail').classList.remove('open')
  document.body.style.overflow = ''
  // Leaving through '#' jumps the list to its top; put it back, and bring the asset seen last into view if Prev/Next moved off it.
  scrollTo({ top: listY, behavior: 'instant' })
  const r = tiles.get(lastId)?.getBoundingClientRect()
  if (r && r.height && (r.top < $('body > .bar').offsetHeight || r.bottom > innerHeight)) tiles.get(lastId).scrollIntoView({ block: 'center', behavior: 'instant' })
}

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
  if (!detailOpen) return
  const top = $('#detail .bar').getBoundingClientRect().bottom
  for (const v of detailViews) {
    const r = v.el.getBoundingClientRect()
    if (r.bottom <= top || r.top >= H || r.right <= 0 || r.left >= W) continue
    v.at += dt
    if (v.takes.length > 1 && v.at >= v.body.turn) {
      v.at = 0
      v.now = (v.now + 1) % v.takes.length
      v.body.restart?.()
      v.onTurn(v.now)
    }
    v.body.tick(v.takes.length > 1 ? v.at : t, dt)
    aim(v.camera, v.body.frame, v.orbit, v.face, r.width / r.height)
    v.body.face?.(v.camera)
    const clipTop = Math.max(r.top, top)
    renderer.setViewport(r.left, H - r.bottom, r.width, r.height)
    renderer.setScissor(r.left, H - r.bottom, r.width, r.bottom - clipTop)
    setHour(v.scene, $('.qa-hour').value)
    renderer.render(v.scene, v.camera)
  }
}
requestAnimationFrame(draw)

// Every detail view shares one orbit: a drag turns and a shift-drag pans them all. The wheel zooms them over a page's only cell, or among several over the one clicked last; anywhere else it scrolls the page.
let drag = null, dragged = false // whether the press last begun has moved far enough to be a turn and not a click
document.addEventListener('pointerdown', (e) => {
  focused?.classList.remove('focused')
  focused = e.target.closest('#clips .cell')
  focused?.classList.add('focused')
}, true)
$('#clips').addEventListener('pointerdown', (e) => {
  const view = e.target.closest('.view')
  if (!view) return
  dragged = false
  drag = { x: e.clientX, y: e.clientY, from: [e.clientX, e.clientY], pan: e.shiftKey, h: view.getBoundingClientRect().height }
  view.setPointerCapture(e.pointerId)
})
$('#clips').addEventListener('pointermove', (e) => {
  if (!drag) return
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y
  if (Math.hypot(e.clientX - drag.from[0], e.clientY - drag.from[1]) > 4) dragged = true
  if (drag.pan) { detailOrbit.panX += dx / drag.h; detailOrbit.panY += dy / drag.h }
  else {
    detailOrbit.theta += dx * 0.01
    detailOrbit.phi = THREE.MathUtils.clamp(detailOrbit.phi + dy * 0.01, -1.4, 1.5)
  }
  Object.assign(drag, { x: e.clientX, y: e.clientY })
})
addEventListener('pointerup', () => { drag = null })
// The wheel moves the camera along the ray under the cursor (a zoom plus the matching pan), so whatever is under it stays under it.
$('#clips').addEventListener('wheel', (e) => {
  const view = e.target.closest('.view')
  if (!view || (view.parentElement !== focused && $('#clips .cell:not(:only-child)'))) return
  e.preventDefault()
  const r = view.getBoundingClientRect()
  const u = (e.clientX - r.left - r.width / 2) / r.height, v = (e.clientY - r.top - r.height / 2) / r.height
  const was = detailOrbit.zoom
  detailOrbit.zoom = THREE.MathUtils.clamp(was * Math.exp(e.deltaY * 0.001), 0.05, 4)
  const k = detailOrbit.zoom / was
  detailOrbit.panX = u - (u - detailOrbit.panX) / k
  detailOrbit.panY = v + (detailOrbit.panY - v) / k
}, { passive: false })
$('#clips').addEventListener('click', (e) => {
  const cell = e.target.closest('.versions')
  if (cell && !dragged && e.target === cell.querySelector('.view')) location.hash = cell.dataset.href
})
$('#clips').addEventListener('dblclick', () => Object.assign(detailOrbit, START_ORBIT))
$('.qa-wire').addEventListener('change', (e) => showWire(e.target.checked))

const step = (by) => {
  const { id } = here(), at = shown.findIndex((a) => a.id === id)
  if (at >= 0 && shown.length) location.hash = shown[(at + by + shown.length) % shown.length].id
}
const up = () => { const { id, slot } = here(); location.hash = slot ? id : '' }
$('.qa-back').addEventListener('click', up)
$('.qa-prev').addEventListener('click', () => step(-1))
$('.qa-next').addEventListener('click', () => step(1))
addEventListener('keydown', (e) => {
  if (!detailOpen || e.target.closest?.('input, select, textarea')) return
  if (e.key === 'Escape') { if (sharedList()) hideShared(); else up() }
  if (e.key === 'ArrowLeft') step(-1)
  if (e.key === 'ArrowRight') step(1)
  if (e.key === 'l' || e.key === 'L') {
    const { id, slot } = here(), a = byId.get(id)
    if (!a?.view) return
    const modes = modesOf(a, slot)
    mode = modes[(modes.indexOf(mode) + 1) % modes.length]
    route(true)
  }
})

const route = (keepScroll = false) => {
  const { id, slot } = here()
  if (!id) return closeDetail()
  openDetail(id, slot, keepScroll).catch((err) => { $('.qa-head').append(h('div', 'err', String(err.message ?? err))); console.error(err) })
}
addEventListener('hashchange', () => route())
route()

window.__assets = { ASSETS, get detailViews() { return detailViews }, get mode() { return mode }, get settled() { return settled }, orbit: detailOrbit, get queued() { return queue.length + drawing } }
