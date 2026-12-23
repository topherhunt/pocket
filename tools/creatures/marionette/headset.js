// The far creatures' headset test (design/pocket/wildlife/far-creatures.md "The headset test"): look at the stand-ins, and one press measures their speed and posts it for scripts/trace-report.mjs.
import * as THREE from 'three'
import { createSession } from '/src/game/xr/session.js'
import { Input } from '/src/input.js'
import { TraceHud, postTrace } from '/src/v2/perf-trace.js'
import { Battery, CREATURE_STATES, CROWDS } from './battery.js'
import { swapM } from '/src/v2/render/marionettes.js'
import { CREATURE_IDS, IDS, PEOPLE_IDS, createMeadow, createStage } from './stage.js'

const FARS = [['puppet', 'Marionette 32 px'], ['fine', 'Marionette 64 px'], ['card', 'Still card'], ['mesh', 'Real mesh']]
const CLIPS = ['move', 'idle', 'attack']
const VIEWS = ['lineup', 'people', 'meadow']
const MEDIAN_M = 1.1 // the roster's median creature
const EYE_M = 1.6

const statusEl = document.getElementById('status')
const { renderer, camera, fbscale } = createSession(document.body, new URLSearchParams(location.search))
const stage = await createStage(renderer, { tiles: [32, 64], max: Math.max(...CROWDS) })
const { scene, bodies, looks, clipAt, begin, put, end } = stage
const meadow = createMeadow(stage), input = new Input(renderer)
scene.background = new THREE.Color(0xa9c4d8)
scene.fog = new THREE.Fog(0xa9c4d8, 60, 260)
const rig = new THREE.Group()
rig.add(camera)
scene.add(rig)
const hud = new TraceHud(camera)

const S = { far: 0, view: 'lineup', clip: 0, all: false, reach: 1 }
const _eye = new THREE.Vector3(), _dir = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0)
const head = () => { camera.getWorldPosition(_eye); camera.getWorldDirection(_dir); return { x: _eye.x, y: _eye.y, z: _eye.z, yaw: Math.atan2(_dir.x, -_dir.z) } }

/** Pixels per degree at the middle of one eye's picture. */
function pxPerDeg() {
  const eye = renderer.xr.isPresenting ? renderer.xr.getCamera().cameras[0] : camera
  const w = renderer.xr.isPresenting ? eye.viewport.z : renderer.domElement.width
  return ((w / 2) * eye.projectionMatrix.elements[0] * Math.PI) / 180
}
const swapPx = () => ((2 * Math.atan(MEDIAN_M / 2 / swapM(MEDIAN_M)) * 180) / Math.PI) * pxPerDeg()

// ---- what is drawn ---------------------------------------------------------------------------------

/** The creatures or the peoples in pairs in an arc round the origin, each at `S.reach` times its own swap distance, mesh left and stand-in right. */
function lineup(ids, t) {
  ids.forEach((id, k) => {
    const body = bodies[id], d = swapM(body.sizeM) * S.reach, gap = (body.sizeM * 0.8) / d
    for (const side of [-1, 1]) {
      const a = (k - (ids.length - 1) / 2) * 0.22 + side * gap
      put(IDS.indexOf(id), side < 0 ? 'mesh' : FARS[S.far][0], Math.sin(a) * d, 0, -Math.cos(a) * d, t * 0.4, clipAt(body, CLIPS[S.clip], t))
    }
  })
}

/** The speed test's crowd: `n` beings in view of `at`, spread over the band where stand-ins are drawn, each turning on its own spot. */
function crowd(how, n, at, t) {
  for (let i = 0; i < n; i++) {
    const kind = i % IDS.length, body = bodies[IDS[kind]]
    const u = (i * 0.7549) % 1, v = (i * 0.5698) % 1
    const d = swapM(body.sizeM) * Math.sqrt(1 + 8 * u), a = at.yaw + (v - 0.5) * 1.3
    put(kind, how, at.x + Math.sin(a) * d, 0, at.z - Math.cos(a) * d, t * 0.4 + i, clipAt(body, 'move', t + i * 0.37), Math.floor(i / IDS.length) % looks[kind].length)
  }
}

// ---- the speed test --------------------------------------------------------------------------------

let battery = null, startAt = null, note = null
function start() {
  const session = renderer.xr.getSession()
  startAt = head()
  note = null
  battery = new Battery('far-creatures', CREATURE_STATES, {
    userAgent: navigator.userAgent, xr: renderer.xr.isPresenting, blend: session?.environmentBlendMode ?? null, refreshHz: session?.frameRate ?? null,
    fbScale: fbscale, foveation: renderer.xr.getFoveation() ?? null, pxPerDeg: +pxPerDeg().toFixed(2), swapPx: +swapPx().toFixed(1),
    pictures: stage.puppets.map((p) => p.pictures), maxLayers: renderer.getContext().getParameter(renderer.getContext().MAX_ARRAY_TEXTURE_LAYERS),
  })
}
async function finish(aborted) {
  const trace = battery.trace(aborted)
  battery = null
  const say = (text, color) => { note = { text, color, until: performance.now() + 15000 }; statusEl.textContent = text }
  say('SAVING...', '#cfe3ff')
  window.farTrace = trace
  try {
    const id = await postTrace(trace)
    say(aborted ? 'STOPPED, part saved' : 'DONE, saved', '#8fd48f')
    console.log(`far-creatures trace ${id}`)
  } catch (err) {
    console.error('far-creatures trace upload failed', err)
    say(`SAVE FAILED: ${err.message}`.slice(0, 33), '#ff6b6b')
  }
}
renderer.xr.addEventListener('sessionstart', () => { if (battery) finish(true) })
renderer.xr.addEventListener('sessionend', () => { if (battery) finish(true) })

// ---- controls --------------------------------------------------------------------------------------

const act = {
  test: () => { battery ? finish(true) : start() },
  far: () => { S.far = (S.far + 1) % FARS.length },
  view: () => { S.view = VIEWS[(VIEWS.indexOf(S.view) + 1) % VIEWS.length]; rig.position.set(0, 0, 0) },
  clip: () => { S.clip = (S.clip + 1) % CLIPS.length },
  all: () => { S.all = !S.all },
}
const KEYS = { t: 'test', n: 'far', v: 'view', c: 'clip', u: 'all' }
const keys = {}
addEventListener('keydown', (e) => { const k = e.key.toLowerCase(); keys[k] = true; if (KEYS[k] && !e.repeat && (!battery || k === 't')) act[KEYS[k]]() })
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false })
addEventListener('blur', () => { for (const k in keys) keys[k] = false })
let snapped = false
function controls(dt) {
  const { left, right } = input.update()
  const hit = (hand, b) => hand.buttons[b]?.justPressed === true
  if (hit(left, 'TRIGGER') || hit(right, 'TRIGGER')) return act.test()
  if (battery) return
  if (hit(right, 'PRIMARY')) act.far()
  if (hit(right, 'SECONDARY')) act.view()
  if (hit(left, 'PRIMARY')) act.clip()
  if (hit(left, 'SECONDARY')) act.all()
  const key = (a, b) => (keys[a] ? 1 : 0) - (keys[b] ? 1 : 0), dead = (v) => (Math.abs(v) > 0.2 ? v : 0)
  const f = dead(-left.axes[1]) + key('w', 's'), g = dead(left.axes[0]) + key('d', 'a'), { yaw } = head()
  rig.position.x += (Math.sin(yaw) * f + Math.cos(yaw) * g) * 5 * dt
  rig.position.z += (-Math.cos(yaw) * f + Math.sin(yaw) * g) * 5 * dt
  const turn = right.axes[0] + key('arrowright', 'arrowleft')
  if (Math.abs(turn) < 0.3) snapped = false
  else if (Math.abs(turn) > 0.6 && !snapped) {
    snapped = true
    // About the head, not the rig's origin, so a turn does not carry her sideways.
    const { x, z } = head(), a = -Math.sign(turn) * (Math.PI / 6)
    rig.position.sub(_eye.set(x, 0, z)).applyAxisAngle(Y, a).add(_eye)
    rig.rotation.y += a
  }
  S.reach = Math.max(0.25, Math.min(4, S.reach * Math.exp((dead(-right.axes[1]) + key('arrowup', 'arrowdown')) * dt)))
}

// ---- the loop --------------------------------------------------------------------------------------

let last = performance.now(), clock = 0
renderer.setAnimationLoop(() => {
  const now = performance.now(), ms = now - last
  last = now
  if (!renderer.xr.isPresenting) camera.position.set(0, EYE_M, 0)
  const dt = Math.min(0.1, ms / 1000)
  controls(dt)
  clock += dt
  const step = battery?.step
  if (battery) hud.show(`HOLD STILL  ${battery.at + 1} of ${battery.steps.length}`, '#ffd48f')
  else if (note && now < note.until) hud.show(note.text, note.color)
  else hud.show(S.view !== 'meadow' ? `${FARS[S.far][1]}  ${Math.round(swapPx() / S.reach)} px tall` : `${FARS[S.far][1]}${S.all ? ', all' : ''}`, '#cfe3ff')
  const t0 = performance.now()
  begin()
  if (step) crowd(step.how, step.n, startAt, clock)
  else if (S.view !== 'meadow') lineup(S.view === 'people' ? PEOPLE_IDS : CREATURE_IDS, clock)
  else meadow(clock, head(), FARS[S.far][0], S.all, dt)
  end()
  const t1 = performance.now()
  renderer.render(scene, camera)
  const t2 = performance.now()
  if (!battery) return
  const { calls, triangles } = renderer.info.render
  battery.frame({ now, ms, jsMs: t1 - t0, renderMs: t2 - t1, calls, tris: triangles, head: head() })
  if (battery.done) finish(false)
})
window.__headset = { S, act, renderer, rig, camera, get battery() { return battery }, get note() { return note } }
statusEl.textContent = `Ready. ${stage.puppets[0].pictures} pictures.`
