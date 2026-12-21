// The battle simulator (battle.html): one wild creature in a small piece of forest, and a battle with it start to finish. Drag to look and WASD to walk on a desktop; a headset uses its sticks and trigger.
import THREE from '../three-instance.js'
import { createSession } from '../game/xr/session.js'
import { createDesktop } from '../game/xr/desktop.js'
import { setHeadEye } from '../head-eye.js'
import { glowTime } from '../creature-glow.js'
import { CHASE_CHANCE } from '../pocket/encounter.js'
import { FORMS, MOVES } from '../pocket/stats.js'
import { typeOf } from '../pocket/moves.js'
import { loadWorld } from './world.js'
import { loadBodies, portrait } from './actor.js'
import { Ring } from './ring.js'
import { Panel } from './panel.js'
import { Overlay } from './overlay.js'
import { Fx } from './fx.js'
import { Sound } from './sound.js'
import { createPouch } from './pouch.js'
import { Director } from './director.js'
import { CLIMB } from './ground.js'

const EYE_M = 1.62, WALK = 3.6, RUN = 6.5, HURRY = 3.5
const SNAP = Math.PI / 6
const $ = (s) => document.querySelector(s)
const params = new URLSearchParams(location.search)

const { renderer, camera } = createSession($('#view'), params)
renderer.info.autoReset = false
const scene = new THREE.Scene(), rig = new THREE.Group()
rig.add(camera)
scene.add(rig)
const desk = createDesktop(renderer.domElement), sound = new Sound()
const [world, bodies] = await Promise.all([loadWorld({ renderer, scene }), loadBodies(), sound.load()])
const { ground } = world

// --- her ----------------------------------------------------------------------------------------------------------------
const player = { x: 0, y: 0, z: 0, yaw: 0 }
{ // a clearing: open ground to fight on, with trees round it
  const c = world.square.x + world.square.size / 2, d = world.square.z + world.square.size / 2
  let best = null
  for (let i = 0; i < 400; i++) {
    const a = i * 2.4, r = 3 * Math.sqrt(i), x = c + Math.cos(a) * r, z = d + Math.sin(a) * r, y = ground.heightAt(x, z)
    let open = 0
    for (let k = 0; k < 60; k++) { const px = x + Math.cos(k) * (2 + k / 4), pz = z + Math.sin(k) * (2 + k / 4); if (ground.free(px, pz) && Math.abs(ground.heightAt(px, pz) - y) < 1.2) open++ }
    const near = world.trunks.filter((t) => Math.hypot(t.x - x, t.z - z) < 32).length, score = open + Math.min(30, near) - r / 40
    if (!best || score > best.score) best = { x, z, score }
  }
  Object.assign(player, { x: best.x, z: best.z })
}
function walk(dx, dz) {
  const ok = (x, z) => ground.free(x, z) && ground.inside(x, z, 3) && ground.heightAt(x, z) - ground.heightAt(player.x, player.z) <= CLIMB * 1.3 * Math.hypot(x - player.x, z - player.z) + 0.02
  if (ok(player.x + dx, player.z + dz)) { player.x += dx; player.z += dz } else if (ok(player.x + dx, player.z)) player.x += dx; else if (ok(player.x, player.z + dz)) player.z += dz
}

// --- what a battle is made of -------------------------------------------------------------------------------------------
const pouch = createPouch()
pouch.visible = false
camera.add(pouch)
pouch.rotation.x = 0.25
pouch.scale.setScalar(0.8)
const pictures = new Map(), portraits = (form) => { if (!pictures.has(form)) pictures.set(form, portrait(renderer, bodies, form)); return pictures.get(form) }
const panel = new Panel(scene), ring = new Ring(scene, ground), overlay = new Overlay(scene), fx = new Fx(scene, ground, world.sun)
const director = new Director({ scene, bodies, ground, panel, ring, overlay, fx, sound, pouch, player, portraits, moves: MOVES })

// --- pointing -----------------------------------------------------------------------------------------------------------
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2(9, 9)
let down = null, held = false
renderer.domElement.addEventListener('pointermove', (e) => mouse.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2))
renderer.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY] })
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return
  mouse.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2)
  aim()
  const id = panel.point(ray)
  if (id) director.press(id)
})
const beam = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0x9fd4ff, fog: false }))
beam.frustumCulled = false
const hands = [0, 1].map((i) => {
  const c = renderer.xr.getController(i)
  c.addEventListener('connected', (e) => { c.userData.hand = e.data.handedness })
  c.addEventListener('selectstart', () => { held = true; if (c.userData.hand === 'left') return; aim(); const id = panel.point(ray); if (id) director.press(id) })
  c.addEventListener('selectend', () => { held = false })
  rig.add(c)
  return c
})
const handOf = (side) => hands.find((c) => c.userData.hand === side)
function aim() {
  if (!renderer.xr.isPresenting) return ray.setFromCamera(mouse, camera)
  const c = handOf('right')
  if (!c) return
  c.updateWorldMatrix(true, false)
  ray.ray.origin.setFromMatrixPosition(c.matrixWorld)
  ray.ray.direction.set(0, 0, -1).transformDirection(c.matrixWorld)
}
renderer.xr.addEventListener('sessionstart', () => { handOf('right')?.add(beam); (handOf('left') ?? rig).add(pouch); pouch.position.set(0, 0.02, -0.06); pouch.rotation.set(0, 0, 0) })
renderer.xr.addEventListener('sessionend', () => { beam.removeFromParent(); camera.add(pouch); pouch.rotation.set(0.25, 0, 0) })
let snapped = false, raised = 0, turnTo = null
director.onMeet = ({ axis }) => { turnTo = Math.atan2(-axis.x, -axis.z) }
renderer.domElement.addEventListener('pointerdown', () => { turnTo = null })
/** The sticks: left walks, right turns by steps. */
function sticks() {
  let move = 0, strafe = 0
  for (const s of renderer.xr.getSession().inputSources) {
    if (!s.gamepad) continue
    const [, , x = 0, y = 0] = s.gamepad.axes
    if (s.handedness === 'left') { strafe = Math.abs(x) > 0.15 ? x : 0; move = Math.abs(y) > 0.15 ? -y : 0 }
    else if (Math.abs(x) < 0.4) snapped = false
    else if (!snapped && Math.abs(x) > 0.7) { snapped = true; desk.yaw -= Math.sign(x) * SNAP }
  }
  return { move, strafe }
}

// --- controls -----------------------------------------------------------------------------------------------------------
const sim = { six: ['Brookrunner', 'Sproutfawn', 'Kindlekit', 'Stumpowl', 'Shagcalf', 'Grovebearer'], level: 12, wild: params.get('wild') ?? 'Greypup', under: 1, slow: 1 }
const forms = Object.keys(FORMS).filter((f) => bodies.has(f)).sort()
if (!forms.includes(sim.wild)) throw new Error(`?wild: no creature ${sim.wild}`)
const options = (el, list, on) => { el.innerHTML = list.map((v) => `<option${v === on ? ' selected' : ''}>${v}</option>`).join('') }
const begin = () => { director.reset({ six: sim.six.map((form) => ({ form, level: sim.level })), wild: { form: sim.wild, level: Math.max(1, sim.level - sim.under) } }); $('#sight').value = director.sight }
options($('#wild'), forms, sim.wild)
options($('#lead'), forms, sim.six[0])
$('#wild').onchange = (e) => { sim.wild = e.target.value; begin() }
$('#lead').onchange = (e) => { sim.six[0] = e.target.value; begin() }
$('#level').onchange = (e) => { sim.level = Math.min(100, Math.max(1, Number(e.target.value) || 1)); e.target.value = sim.level; begin() }
$('#under').onchange = (e) => { sim.under = Number(e.target.value) || 0; begin() }
$('#sight').oninput = (e) => { director.sight = Number(e.target.value); $('#sight-m').textContent = `${director.sight} m` }
$('#chase').onchange = (e) => { director.chase = { temper: undefined, always: 1, never: 0 }[e.target.value] }
$('#slow').oninput = (e) => { sim.slow = Number(e.target.value); $('#slow-x').textContent = `${sim.slow}x` }
$('#again').onclick = begin
$('#skip').onclick = () => { if (director.state === 'roam') director.cut(director.come) }
for (const type of ['strike', 'afflict', 'hinder', 'ward']) {
  const g = document.createElement('optgroup')
  g.label = type
  for (const m of Object.values(MOVES).filter((o) => typeOf(o) === type).sort((a, b) => a.element.localeCompare(b.element))) g.append(new Option(`${m.element}: ${m.name}`, m.name))
  $('#move').append(g)
}
$('#move').value = 'surge'
$('#play').onclick = () => director.demo($('#move').value, null, false)
$('#play-back').onclick = () => director.demo($('#move').value, null, true)
$('#fold').onclick = () => $('#sim').classList.toggle('folded')

// --- the frame ----------------------------------------------------------------------------------------------------------
const eye = new THREE.Vector3(), look = new THREE.Vector3(), way = new THREE.Vector3()
let last = performance.now(), still = null
function frame(t) {
  const real = Math.min(0.1, (t - last) / 1000), xr = renderer.xr.isPresenting
  last = t
  step(still ?? real, xr)
  renderer.info.reset()
  renderer.render(scene, camera)
}
function step(real, xr) {
  const hurry = (held || desk.keys.has('KeyF')) && !panel.mesh.visible
  const dt = real * sim.slow * (hurry ? HURRY : 1)
  sound.speed = Math.max(0.35, sim.slow)
  const { move, strafe } = xr ? sticks() : desk.intent(), fast = xr || desk.keys.has('ShiftLeft') || desk.keys.has('ShiftRight') ? RUN : WALK
  rig.rotation.y = desk.yaw
  if (!xr) {
    // On a desktop the view turns itself to the battle, and the Pocket is only held up while it is wanted.
    if (turnTo !== null) {
      const by = Math.atan2(Math.sin(turnTo - desk.yaw), Math.cos(turnTo - desk.yaw)), k = Math.min(1, real * 5)
      desk.yaw += by * k
      desk.pitch += (-0.2 - desk.pitch) * k
      if (Math.abs(by) < 0.01 && Math.abs(desk.pitch + 0.2) < 0.01) turnTo = null
    }
    raised += ((director.pocketUp ? 1 : 0) - raised) * Math.min(1, real * 8)
    pouch.position.set(0.3, -0.62 + 0.3 * raised, -0.6)
  }
  if (!xr) { camera.position.set(0, EYE_M, 0); camera.rotation.set(desk.pitch, 0, 0) }
  camera.getWorldDirection(way)
  const f = Math.hypot(way.x, way.z) || 1, n = Math.max(1, Math.hypot(move, strafe)), v = (fast * real) / n
  if (move || strafe) walk(((way.x * move - way.z * strafe) / f) * v, ((way.z * move + way.x * strafe) / f) * v)
  const g = ground.heightAt(player.x, player.z)
  player.y += (g - player.y) * Math.min(1, real * 12)
  player.yaw = Math.atan2(-way.x, -way.z)
  rig.position.set(player.x, player.y, player.z)
  rig.updateMatrixWorld(true)
  camera.getWorldPosition(eye)
  camera.getWorldDirection(look)
  setHeadEye(eye.x, eye.y, eye.z)
  glowTime.value += real
  aim()
  panel.point(ray)
  panel.update(real)
  director.update(dt)
  ring.update(dt, director.now)
  fx.update(dt)
  overlay.update(real, eye, look)
  for (const b of Object.values(director.bars)) b.update(dt, eye)
  world.update(eye, director.now)
  sound.listen(eye, look)
}
player.y = ground.heightAt(player.x, player.z)
scene.updateMatrixWorld(true)
begin()
$('#sight').oninput({ target: $('#sight') })
renderer.setAnimationLoop(frame)
document.body.classList.add('qa-ready')
// For the check and the stills: the parts, and a way to hold time still or step it.
window.battle = { director, player, desk, sim, panel, ring, fx, sound, renderer, camera, scene, ground, overlay, hold: (dt) => { still = dt }, step: (dt, n = 1) => { for (let i = 0; i < n; i++) step(dt, false) } }
