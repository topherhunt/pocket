// battle-effects.html: every move effect, over and over, between two creatures standing as they do in a battle. ?only=Fire,Water brings in just those elements; ?hold leaves time to window.effects.step (tmp/battle/fx-shots.mjs).
import THREE from '../three-instance.js'
import { createSession } from '../game/xr/session.js'
import { setHeadEye } from '../head-eye.js'
import { commentButton } from '../models-comments.js'
import { FORMS, MOVES } from '../pocket/stats.js'
import { typeOf } from '../pocket/moves.js'
import { clearing, loadWorld } from './world.js'
import { Actor, loadBodies } from './actor.js'
import { layOut } from './ground.js'
import { ELEMENT_COLOR, drawIcon, loadIcons } from './icons.js'
import { Fx } from './fx.js'
import { Sound } from './sound.js'

const TYPES = ['strike', 'afflict', 'hinder', 'ward'], REST_S = 0.7, EYE_M = 1.62
const $ = (s) => document.querySelector(s)
const params = new URLSearchParams(location.search)
const only = params.get('only')?.split(',') ?? Object.keys(ELEMENT_COLOR)

const { renderer, camera } = createSession($('#view'), params)
renderer.info.autoReset = false
const scene = new THREE.Scene(), sound = new Sound()
const [world, bodies] = await Promise.all([loadWorld({ renderer, scene }), loadBodies(), sound.load(), loadIcons()])
const { ground } = world, fx = new Fx(scene, ground, world.sun)
await fx.load(sound, only)

// --- the two creatures, and where she stands ----------------------------------------------------------------------------
const spot = clearing(world), home = { yaw: 0, pitch: 0, out: 1 }
let own = null, foe = null, arena = null
const form = { from: params.get('from') ?? 'Brookrunner', to: params.get('to') ?? 'Greypup' }
function place() {
  for (const a of [own, foe]) a?.dispose()
  own = new Actor(bodies, form.from, 12)
  foe = new Actor(bodies, form.to, 12)
  arena = layOut(ground, spot, { x: 1, z: 0 }, own.size, foe.size)
  for (const [a, m] of [[own, arena.own], [foe, arena.foe]]) { Object.assign(a, { x: m.x, z: m.z, y: ground.heightAt(m.x, m.z) }); scene.add(a.mesh) }
  own.face(foe.x, foe.z)
  foe.face(own.x, own.z)
}
place()

// --- what plays ---------------------------------------------------------------------------------------------------------
let now = null, t = 0, back = params.has('back'), miss = params.has('miss'), slow = 1, tour = null, silent = false
const later = []
const after = (s, act) => later.push({ at: t + s, act })
function show(name) {
  const move = MOVES[name]
  if (!move) throw new Error(`no move called ${name}`)
  const type = typeOf(move)
  now = { move, type }
  $('.qa-name').textContent = `${move.element} ${type}: ${move.name}`
  $('#moves').replaceChildren(...Object.values(MOVES).filter((m) => m.element === move.element && typeOf(m) === type).map((m) => { const b = document.createElement('button'); b.textContent = [m.name, m.effect ?? (m.power || '')].filter(Boolean).join(' · '); b.className = m === move ? 'on' : ''; b.onclick = () => { tour = null; show(m.name) }; return b }))
  for (const b of document.querySelectorAll('#pairs button')) b.classList.toggle('on', b.dataset.pair === `${move.element} ${type}`)
  $('#now .comment-btn')?.remove()
  $('#now .comment-panel')?.remove()
  $('#now').append(commentButton({ asset: `${move.element} ${type}`, clip: move.name }, `${move.element} ${type} (${move.name})`))
  start()
}
function start() {
  later.length = 0
  fx.clear()
  const [a, b] = back ? [foe, own] : [own, foe], to = ['self', 'ally'].includes(now.move.target) ? a : b
  for (const o of [a, b]) { o.play('idle'); Object.assign(o.push, { x: 0, z: 0 }) }
  if (!silent) sound.call(a, 'roar')
  after(0.18, () => a.play('attack'))
  after(0.5, () => {
    const { hit, done, sounds: [cast, land] } = fx.play(now.move, now.type, a, to, miss)
    now.hit = hit; now.done = done
    if (cast && !silent) sound.play(cast, a.heart, { gain: 0.9 })
    after(hit, () => { if (land && !silent) sound.play(land, to.heart, { gain: miss ? 0.5 : 1 }); if (to !== a && !miss) { to.play('hit', now.move.power > 0 ? 1.15 : 0.9); if (now.move.power > 0) to.flash = 1; if (!silent) sound.call(to, 'hurt') } })
    after(0.6, () => { a.play('idle') })
    after(hit + 0.7, () => { to.play('idle') })
    after(done + REST_S, () => { if (tour) show(tour[(tour.indexOf(now.move.name) + 1) % tour.length]); else start() })
  })
}

// --- the page -----------------------------------------------------------------------------------------------------------
const pairs = new Map()
for (const m of Object.values(MOVES)) { const k = `${m.element} ${typeOf(m)}`; if (only.includes(m.element)) pairs.set(k, [...(pairs.get(k) ?? []), m.name]) }
const icon = (name, color) => { const c = document.createElement('canvas'); c.width = c.height = 52; c.style.width = '26px'; drawIcon(c.getContext('2d'), name, 26, 26, 52, color); return c }
{
  const table = $('#pairs'), head = table.insertRow()
  const label = (tag, name, color) => { const e = document.createElement(tag); e.append(icon(name, color), name); return e }
  head.append(document.createElement('th'), ...TYPES.map((type) => label('th', type, '#dde7f3')))
  for (const element of only) {
    const row = table.insertRow()
    row.append(label('th', element, ELEMENT_COLOR[element]))
    for (const type of TYPES) {
      const k = `${element} ${type}`, b = document.createElement('button')
      b.dataset.pair = k
      b.textContent = pairs.has(k) ? '▶' : ''
      b.disabled = !pairs.has(k)
      b.title = pairs.get(k)?.join(', ') ?? `${element} has no ${type}`
      b.onclick = () => { tour = null; show(pairs.get(k)[0]) }
      row.insertCell().append(b)
    }
  }
}
const forms = Object.keys(FORMS).filter((f) => bodies.has(f)).sort()
for (const [el, key] of [[$('#from'), 'from'], [$('#to'), 'to']]) { el.append(...forms.map((f) => new Option(f, f, false, f === form[key]))); el.onchange = () => { form[key] = el.value; place(); start() } }
$('#back').onchange = (e) => { back = e.target.checked; start() }
$('#miss').onchange = (e) => { miss = e.target.checked; start() }
$('#slow').oninput = (e) => { slow = Number(e.target.value); sound.speed = Math.max(0.35, slow) }
$('#tour').onclick = () => { tour = [...pairs.values()].map((v) => v[0]); show(tour[0]) }
renderer.domElement.addEventListener('pointermove', (e) => { if (e.buttons) { home.yaw -= e.movementX * 0.006; home.pitch = Math.min(1.1, Math.max(-0.12, home.pitch + e.movementY * 0.004)) } })
renderer.domElement.addEventListener('wheel', (e) => { home.out = Math.min(3, Math.max(0.3, home.out * Math.exp(e.deltaY * 0.001))) }, { passive: true })

// --- the frame ----------------------------------------------------------------------------------------------------------
const eye = new THREE.Vector3(), look = new THREE.Vector3(), mid = new THREE.Vector3()
function step(dt) {
  t += dt
  for (const l of later.splice(0)) if (l.at <= t) l.act(); else later.push(l)
  own.update(dt)
  foe.update(dt)
  fx.update(dt)
  // Her own place in the battle, swung about the point between the creatures.
  mid.set((own.x + foe.x) / 2, 0, (own.z + foe.z) / 2).setY((own.y + foe.y) / 2 + 0.4)
  const dx = spot.x - mid.x, dz = spot.z - mid.z, r = Math.hypot(dx, dz) * home.out, a = Math.atan2(dz, dx) + home.yaw
  eye.set(mid.x + Math.cos(a) * r * Math.cos(home.pitch), 0, mid.z + Math.sin(a) * r * Math.cos(home.pitch))
  eye.y = Math.max(ground.heightAt(spot.x, spot.z) + EYE_M + r * Math.sin(home.pitch), ground.heightAt(eye.x, eye.z) + 0.3)
  camera.position.copy(eye)
  camera.lookAt(mid)
  camera.updateMatrixWorld()
  camera.getWorldDirection(look)
  setHeadEye(eye.x, eye.y, eye.z)
  world.update(eye, t)
  sound.listen(eye, look)
}
/** What is drawing for the effect right now: { calls, triangles }. */
function cost() {
  const on = scene.children.filter((o) => o.name.startsWith('fx-') && o.visible)
  return { calls: on.length, triangles: on.reduce((n, o) => n + ((o.geometry.index ?? o.geometry.attributes.position).count / 3) * (o.isInstancedMesh ? o.count : o.geometry.instanceCount === undefined || o.geometry.instanceCount === Infinity ? o.geometry.attributes.born?.count ?? 1 : o.geometry.instanceCount), 0) }
}
let last = performance.now()
function frame(at) {
  step(Math.min(0.1, (at - last) / 1000) * slow)
  last = at
  render()
  const c = cost()
  if (c.calls) $('#about').textContent = `${c.calls} draw call${c.calls > 1 ? 's' : ''}, ${Math.round(c.triangles)} triangles`
}
function render() { renderer.info.reset(); renderer.render(scene, camera) }
show(params.get('move') ?? [...pairs.values()][0][0])
if (!params.has('hold')) renderer.setAnimationLoop(frame)
document.body.classList.add('qa-ready')
window.effects = { show, step, render, cost, fx, sound, home, renderer, pairs, get now() { return now }, set silent(v) { silent = v }, set back(v) { back = v }, set miss(v) { miss = v } }
