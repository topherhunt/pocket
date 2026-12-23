// The test wood (design/pocket/flora/ragged-trees.md "The test wood"): walk among a biome's trees at the game's density on a flat floor, change how they swap to cards, and one press measures the speed and posts it for scripts/trace-report.mjs.
import * as THREE from 'three'
import { Input } from '/src/input.js'
import { setHeadEye } from '/src/head-eye.js'
import { setPropClock } from '/src/material.js'
import { createStage } from '/src/game/world/stage.js'
import { Trees, loadTreeArt, photographTrees } from '/src/game/world/trees.js'
import { swapDistance } from '/src/game/world/tree-swap.js'
import { createSession } from '/src/game/xr/session.js'
import { BIOME_TREES, TREE_SCALE } from '/src/props/nature.js'
import { hash2, noise2, smoothstep } from '/src/v16/noise.js'
import { TraceHud, postTrace } from '/src/v2/perf-trace.js'
import { Battery } from '/tools/creatures/marionette/battery.js'

const EYE_M = 1.6, WOOD_M = 170, MAX = 1100
const BIOMES = Object.keys(BIOME_TREES)
/** Metres between the grid points a biome's trees are drawn from; a clump noise keeps about half. */
const SPACING = { desert: 24, canyon: 16, forest: 6.5, jungle: 14, snow: 6.5, swamp: 9, coast: 12 }
const FLOOR = { desert: 0xb99a63, canyon: 0xa8704a, forest: 0x55692f, jungle: 0x47602c, snow: 0xd9dee6, swamp: 0x4d5233, coast: 0xc7b483 }
const REACHES = [[1, 'swap as planned'], [0.63, 'swap at 0.63x'], [1.25, 'swap at 1.25x'], [0, 'cards only']]
const SIZES = [512, 256, 128]
/** The speed test's ways of drawing one wood: swap distance multiplier and clumps. */
const HOWS = { cards: [0, true], near: [0.63, true], game: [1, true], far: [1.25, true], single: [1, false], mesh: [Infinity, false] }

const params = new URLSearchParams(location.search), statusEl = document.getElementById('status')
const { renderer, camera, fbscale } = createSession(document.body, params)
const scene = new THREE.Scene(), stage = createStage(scene, renderer), input = new Input(renderer), rig = new THREE.Group(), hud = new TraceHud(camera)
rig.add(camera)
scene.add(rig)
stage.clock.weather = 0.2
stage.clock.pin(Number(params.get('hour') ?? 10))

const ground = new THREE.Mesh(new THREE.RingGeometry(0, 900, 48, 60).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial())
stage.lighting.patch(ground.material, { mode: 'vertex', cacheKey: 'wood-floor' })
scene.add(ground)

const art = await loadTreeArt(), pools = new Map()
/** The trees with their card pictures `size` px a side; one pool is in the scene at a time. */
function treesAt(size) {
  if (!pools.has(size)) {
    const photos = photographTrees(renderer, art, { size })
    stage.lighting.patch(photos.cards.material, { mode: 'vertex', cacheKey: 'game-tree-card' })
    pools.set(size, new Trees(art, photos, MAX, { lighting: stage.lighting }))
  }
  return pools.get(size)
}

const pick = (name, list, fallback) => { const v = params.get(name) ?? fallback; if (!list.map(String).includes(String(v))) throw new Error(`?${name} is one of ${list.join(', ')}, not ${v}`); return list.findIndex((x) => String(x) === String(v)) }
const S = { biome: pick('biome', BIOMES, 'forest'), view: pick('view', ['wood', 'lineup'], 'wood'), reach: 0, clumps: params.get('clumps') !== '0', size: pick('px', SIZES, 512) }
if (params.has('reach')) S.reach = pick('reach', REACHES.map((r) => r[0]), 1)
let trees = null

const unit = (a, b, s) => hash2(a, b, s) / 4294967296
function woodOf(biome) {
  const out = [], sp = SPACING[biome], n = Math.ceil(WOOD_M / sp), ids = BIOME_TREES[biome]
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const x = (i + unit(i, j, 1)) * sp, z = (j + unit(i, j, 2)) * sp, clump = noise2(x / 85, z / 85, 3) + 0.5 * noise2(x / 27, z / 27, 4)
    if (Math.hypot(x, z) > WOOD_M || Math.hypot(x, z) < 5 || unit(i, j, 5) > 0.75 * smoothstep(-0.5, 0.2, clump)) continue
    const id = ids[Math.floor(unit(i, j, 6) * ids.length)], [a, b] = TREE_SCALE[id]
    // The desert's claw trees are all mossless, the swamp's an even mix of the four states.
    out.push({ id, biome, x, y: 0, z, yaw: unit(i, j, 7) * Math.PI * 2, scale: a + (b - a) * unit(i, j, 8), moss: biome === 'desert' ? 3 : Math.floor(unit(i, j, 9) * 4) })
  }
  return out
}

/** Each of the biome's trees twice in a row across her view, a crown and a bit apart, both at the distance they swap at. */
function lineupOf(biome) {
  const out = [], of = BIOME_TREES[biome].map((id) => { const scale = (TREE_SCALE[id][0] + TREE_SCALE[id][1]) / 2, crown = art.species.get(id).crown * scale; return { id, scale, crown, d: swapDistance(crown) } })
  let a = -of.reduce((s, t) => s + (2.4 * t.crown) / t.d, 0) / 2
  for (const t of of) {
    const step = (1.2 * t.crown) / t.d
    for (const how of ['mesh', 'card']) { a += step / 2; out.push({ ...t, biome, how, x: Math.sin(a) * t.d, y: 0, z: -Math.cos(a) * t.d, yaw: 0, moss: biome === 'desert' ? 3 : 0 }); a += step / 2 }
  }
  return out
}

function replant() {
  const next = treesAt(SIZES[S.size]), biome = BIOMES[S.biome]
  if (trees !== next) {
    if (trees) { trees.group.removeFromParent(); trees.photos.cards.group.removeFromParent() }
    trees = next
    scene.add(trees.group, trees.photos.cards.group)
  }
  ground.material.color.set(FLOOR[biome])
  const list = S.view === 1 ? lineupOf(biome) : woodOf(biome)
  trees.plant(list)
  if (S.view === 1) list.forEach((t, i) => { trees.trees[i].swap = t.how === 'mesh' ? Infinity : 0 })
}
replant()

const _eye = new THREE.Vector3(), _dir = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0)
const head = () => { camera.getWorldPosition(_eye); camera.getWorldDirection(_dir); return { x: _eye.x, y: _eye.y, z: _eye.z, yaw: Math.atan2(_dir.x, -_dir.z) } }
function pxPerDeg() {
  const eye = renderer.xr.isPresenting ? renderer.xr.getCamera().cameras[0] : camera, w = renderer.xr.isPresenting ? eye.viewport.z : renderer.domElement.width
  return ((w / 2) * eye.projectionMatrix.elements[0] * Math.PI) / 180
}

// ---- the speed test --------------------------------------------------------------------------------

let battery = null, note = null
function start() {
  const session = renderer.xr.getSession()
  if (S.view === 1) { S.view = 0; replant() }
  battery = new Battery('wood', Object.keys(HOWS).map((how) => ({ how, n: trees.trees.length })), {
    userAgent: navigator.userAgent, xr: renderer.xr.isPresenting, refreshHz: session?.frameRate ?? null, fbScale: fbscale, foveation: renderer.xr.getFoveation() ?? null,
    pxPerDeg: +pxPerDeg().toFixed(2), biome: BIOMES[S.biome], trees: trees.trees.length, cardPx: SIZES[S.size],
  })
}
async function finish(aborted) {
  const trace = battery.trace(aborted), say = (text, color) => { note = { text, color, until: performance.now() + 15000 } }
  battery = null
  say('SAVING...', '#cfe3ff')
  try {
    await postTrace(trace)
    say(aborted ? 'STOPPED, part saved' : 'DONE, saved', '#8fd48f')
  } catch (err) {
    console.error('wood trace upload failed', err)
    say(`SAVE FAILED: ${err.message}`.slice(0, 33), '#ff6b6b')
  }
}
for (const e of ['sessionstart', 'sessionend']) renderer.xr.addEventListener(e, () => { if (battery) finish(true) })

// ---- controls --------------------------------------------------------------------------------------

const act = {
  test: () => { battery ? finish(true) : start() },
  biome: () => { S.biome = (S.biome + 1) % BIOMES.length; replant() },
  view: () => { S.view = 1 - S.view; rig.position.set(0, 0, 0); replant() },
  reach: () => { S.reach = (S.reach + 1) % REACHES.length },
  clumps: () => { S.clumps = !S.clumps },
  size: () => { S.size = (S.size + 1) % SIZES.length; replant() },
  hour: () => { stage.clock.skip(2) },
}
const KEYS = { t: 'test', n: 'biome', v: 'view', c: 'reach', u: 'clumps', p: 'size', h: 'hour' }
const BUTTONS = [['right', 'PRIMARY', 'biome'], ['right', 'SECONDARY', 'view'], ['left', 'PRIMARY', 'reach'], ['left', 'SECONDARY', 'clumps'], ['left', 'GRIP', 'size'], ['right', 'GRIP', 'hour']]
const keys = {}
addEventListener('keydown', (e) => { const k = e.key.toLowerCase(); keys[k] = true; if (KEYS[k] && !e.repeat && (!battery || k === 't')) act[KEYS[k]]() })
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false })
addEventListener('blur', () => { for (const k in keys) keys[k] = false })
let snapped = false
function controls(dt) {
  const hands = input.update(), hit = (hand, b) => hands[hand].buttons[b]?.justPressed === true
  if (hit('left', 'TRIGGER') || hit('right', 'TRIGGER')) return act.test()
  if (battery) return
  for (const [hand, b, what] of BUTTONS) if (hit(hand, b)) act[what]()
  const key = (a, b) => (keys[a] ? 1 : 0) - (keys[b] ? 1 : 0), dead = (v) => (Math.abs(v) > 0.2 ? v : 0)
  const f = dead(-hands.left.axes[1]) + key('w', 's'), g = dead(hands.left.axes[0]) + key('d', 'a'), { x, z, yaw } = head(), v = (keys.shift ? 15 : 5) * dt
  rig.position.x += (Math.sin(yaw) * f + Math.cos(yaw) * g) * v
  rig.position.z += (-Math.cos(yaw) * f + Math.sin(yaw) * g) * v
  const turn = hands.right.axes[0] + key('arrowright', 'arrowleft')
  if (Math.abs(turn) < 0.3) snapped = false
  else if (Math.abs(turn) > 0.6 && !snapped) {
    snapped = true
    // About the head, not the rig's origin, so a turn does not carry her sideways.
    const a = -Math.sign(turn) * (Math.PI / 6)
    rig.position.sub(_eye.set(x, 0, z)).applyAxisAngle(Y, a).add(_eye)
    rig.rotation.y += a
  }
}

// ---- the loop --------------------------------------------------------------------------------------

if (params.has('at')) { const [x, z, yaw] = params.get('at').split(',').map(Number); rig.position.set(x, 0, z); rig.rotation.y = (-yaw * Math.PI) / 180 }
let last = performance.now(), seconds = 0, frames = 0
renderer.setAnimationLoop(() => {
  const now = performance.now(), ms = now - last, dt = Math.min(0.1, ms / 1000)
  last = now
  if (!renderer.xr.isPresenting) camera.position.set(0, EYE_M, 0)
  controls(dt)
  seconds += dt
  rig.updateMatrixWorld(true)
  const at = head(), how = battery ? battery.step.how : null, t0 = performance.now()
  setHeadEye(at.x, at.y, at.z)
  setPropClock(seconds)
  stage.update(at, dt, stage.clock)
  const shown = how !== 'none'
  trees.group.visible = trees.photos.cards.group.visible = shown
  if (shown) {
    [trees.reach, trees.clumping] = how ? HOWS[how] : S.view === 1 ? [1, false] : [REACHES[S.reach][0], S.clumps]
    trees.update(at)
  }
  const { meshes, cards, clumps } = trees.stats
  if (battery) hud.show(`HOLD STILL  ${battery.at + 1} of ${battery.steps.length}`, '#ffd48f')
  else if (note && now < note.until) hud.show(note.text, note.color)
  else hud.show(S.view === 1 ? `${BIOMES[S.biome]}: mesh, card  ${SIZES[S.size]} px` : `${BIOMES[S.biome]}  ${REACHES[S.reach][1]}`, '#cfe3ff')
  statusEl.textContent = note && now < note.until ? note.text : `${BIOMES[S.biome]}, ${REACHES[S.reach][1]}, clumps ${S.clumps ? 'on' : 'off'}, ${SIZES[S.size]} px cards: ${meshes} meshes, ${cards} cards, ${clumps} clumps, ${renderer.info.render.calls} draws`
  const t1 = performance.now()
  renderer.render(scene, camera)
  const t2 = performance.now()
  if (++frames === 20) window.__shot = true
  if (!battery) return
  const { calls, triangles } = renderer.info.render
  battery.frame({ now, ms, jsMs: t1 - t0, renderMs: t2 - t1, calls, tris: triangles, head: at })
  if (battery.done) finish(false)
})
const show = (biome) => { S.biome = BIOMES.indexOf(biome); replant() }
window.__wood = { S, act, show, biomes: BIOME_TREES, renderer, scene, rig, camera, stage, art, get trees() { return trees }, get battery() { return battery } }
