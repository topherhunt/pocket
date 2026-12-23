// The marionette trial page. URL: ?mode=grid|people|outfits|meadow &px= &turn= (degrees, or 'auto') &up= &clip= &quest=0|1 &one=<id> &far=mesh|puppet|card|angled &all=0|1 &t= (seconds, frozen) &tile=
import * as THREE from 'three'
import { QUADS } from '/src/v2/render/marionettes.js'
import { CREATURE_IDS, IDS, NAMES, PEOPLE_IDS, createMeadow, createStage } from './stage.js'

const Q = new URLSearchParams(location.search)
const FAR = { mesh: 'Real mesh', puppet: 'Marionette', card: 'Still card', angled: 'Still card, 8 angles' }
const FARS = Object.keys(FAR)
const PX_DEG = 15 // Quest 2, an estimate
const S = {
  mode: Q.get('mode') ?? 'grid', px: +(Q.get('px') ?? 50), turn: Q.get('turn') ?? 'auto', up: +(Q.get('up') ?? 8), clip: Q.get('clip') ?? 'move',
  quest: Q.get('quest') !== '0', one: Q.get('one'), far: Q.get('far') ?? 'puppet', all: Q.get('all') === '1', t: Q.has('t') ? +Q.get('t') : null,
}

const canvas = document.getElementById('view')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(1)
renderer.info.autoReset = false
const stage = await createStage(renderer, { tiles: [+(Q.get('tile') ?? 32)] })
const { bodies, looks, scene, sky, sun, ground, clipAt, begin, put, end, only } = stage, [puppets] = stage.puppets, meadow = createMeadow(stage)

// ---- drawing at the headset's own pixels, blown up ------------------------------------------------

let low = null // unsmoothed at headset pixels: the game's renderer has antialias off
const blit = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
  uniforms: { t: { value: null } }, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
  fragmentShader: 'varying vec2 u; uniform sampler2D t; void main() { gl_FragColor = texture2D( t, u ); #include <colorspace_fragment>\n }'.replace('; #include', ';\n#include'),
}))
blit.frustumCulled = false
const blitScene = new THREE.Scene().add(blit), blitCam = new THREE.Camera()
function target(w, h) {
  const samples = S.quest ? 0 : 4
  if (!low || low.width !== w || low.height !== h || low.samples !== samples) { low?.dispose(); low = new THREE.WebGLRenderTarget(w, h, { samples, type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }) }
  blit.material.uniforms.t.value = low.texture
  return low
}

// ---- the controls -----------------------------------------------------------------------------------

const bar = document.getElementById('bar'), tags = document.getElementById('tags'), info = document.getElementById('info')
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e }
const pxAt = (size, d) => (2 * Math.atan(size / 2 / d) * 180 / Math.PI) * PX_DEG
const distFor = (size, px) => size / (2 * Math.tan(((px / PX_DEG) * Math.PI) / 360))
let W = 0, H = 0, turnAt = +S.turn || 0, clock = 0
const slide = (text, key, min, max, step, show) => {
  const out = el('span'), i = el('input', { type: 'range', min, max, step, value: S[key] })
  const set = () => { out.textContent = show(S[key]) }
  i.oninput = () => { S[key] = +i.value; set() }
  set()
  return el('label', {}, text, i, out)
}
const check = (text, key) => { const i = el('input', { type: 'checkbox', checked: S[key] }); i.onchange = () => { S[key] = i.checked; layout() }; return el('label', {}, i, text) }
const choice = (list, get, set) => { const bs = list.map(([k, text]) => el('button', { textContent: text, onclick: () => { set(k); bs.forEach((b, i) => b.classList.toggle('on', list[i][0] === get())) } })); bs.forEach((b, i) => b.classList.toggle('on', list[i][0] === get())); return bs }

function controls() {
  bar.replaceChildren(...choice([['grid', 'Creatures'], ['people', 'People'], ['outfits', 'Outfits'], ['meadow', 'Meadow']], () => S.mode, (k) => { S.mode = k; S.one = null; controls(); layout() }))
  const clip = el('select', {}, ...['move', 'idle', 'attack', 'graze', 'sleep', 'talk', 'sit', 'run'].map((c) => el('option', { value: c, textContent: c, selected: c === S.clip })))
  clip.onchange = () => { S.clip = clip.value }
  const pause = el('button', { textContent: S.t === null ? 'Pause' : 'Play', onclick: () => { S.t = S.t === null ? clock : null; pause.textContent = S.t === null ? 'Pause' : 'Play' } })
  if (S.mode !== 'meadow') {
    const turn = el('input', { type: 'range', min: 0, max: 360, step: 1, value: turnAt })
    turn.oninput = () => { S.turn = turn.value; auto.classList.remove('on') }
    const auto = el('button', { textContent: 'Turn slowly', className: S.turn === 'auto' ? 'on' : '', onclick: () => { S.turn = S.turn === 'auto' ? String(turnAt) : 'auto'; auto.classList.toggle('on', S.turn === 'auto') } })
    bar.append(slide('Size', 'px', 10, 400, 1, (v) => `${v} px, a 1 m creature at ${distFor(1, v).toFixed(1)} m${Math.abs(v - 47) < 4 ? ' (mesh swaps here)' : ''}`),
      el('label', {}, 'Heading', turn, auto), slide('Seen from above', 'up', -40, 80, 1, (v) => `${v}°`), el('label', {}, 'Clip', clip), pause, check('Headset pixels', 'quest'))
    if (S.one) bar.append(el('button', { textContent: 'Back to all', onclick: () => { S.one = null; controls(); layout() } }))
  } else {
    bar.append('Past the mesh, draw:', ...choice(FARS.map((k, i) => [k, `${i + 1} ${FAR[k]}`]), () => S.far, (k) => { S.far = k }), check('Up close too', 'all'), check('Headset pixels', 'quest'), pause, el('span', { textContent: 'drag to look, WASD to move, 1-4 to switch' }))
  }
}

// ---- side by side -------------------------------------------------------------------------------------

/** What a grid shows: every creature, every people, or two humans in each of their outfits. */
const entries = () => S.one ? [{ id: S.one, look: 0 }] : S.mode === 'outfits' ? PEOPLE_IDS.slice(0, 2).flatMap((id) => looks[IDS.indexOf(id)].map((name, look) => ({ id, look, name })))
  : (S.mode === 'people' ? PEOPLE_IDS : CREATURE_IDS).map((id) => ({ id, look: 0 }))

/** The chosen creature's cut-out pictures, as the marionette wears them. */
const sheet = el('canvas', { id: 'sheet' })
document.body.append(sheet)
function tiles(list) {
  const px = Math.sqrt(list[0].length / 4), cols = 5, c = sheet.getContext('2d')
  sheet.width = cols * px
  sheet.height = Math.ceil(list.length / cols) * px
  const one = new ImageData(px, px)
  list.forEach((t, i) => {
    for (let y = 0; y < px; y++) one.data.set(t.subarray((px - 1 - y) * px * 4, (px - y) * px * 4), y * px * 4)
    c.putImageData(one, (i % cols) * px, Math.floor(i / cols) * px)
  })
}
let cells = [], cell = 0, gridW = 0, cols = 8, rows = 5
function layout() {
  W = innerWidth
  H = innerHeight - bar.offsetHeight
  renderer.setSize(W, H)
  tags.style.width = W + 'px'
  tags.style.height = H + 'px'
  tags.replaceChildren()
  cells = []
  sheet.hidden = !(S.mode !== 'meadow' && S.one)
  if (S.mode === 'meadow') return
  if (S.one) tiles(puppets.kinds[IDS.indexOf(S.one)].tiles)
  const list = entries()
  rows = S.one ? 2 : Math.ceil(list.length / 2)
  cols = S.one ? 2 : 8
  cell = Math.floor(Math.min(W / cols, H / rows))
  gridW = cell * cols
  list.forEach(({ id, look, name }, n) => FARS.forEach((how, f) => {
    const c = S.one ? f % 2 : Math.floor(n / rows) * 4 + f, r = S.one ? f >> 1 : n % rows
    cells.push({ id, look, kind: IDS.indexOf(id), how, c, r: rows - 1 - r, x: cells.length * 40 })
    const tag = el('div', { textContent: f === 0 ? (name ?? NAMES[id]) : n % rows === 0 ? FAR[how] : '', className: f ? '' : 'hit' })
    if (!f) tag.onclick = () => { S.one = S.one ? null : id; controls(); layout() }
    tag.style.left = `${(W - gridW) / 2 + c * cell + 6}px`
    tag.style.top = `${H - (rows - r) * cell + 4}px`
    tags.append(tag)
  }))
}
const cam = new THREE.PerspectiveCamera()
function drawGrid(t) {
  ground.visible = false
  scene.background = new THREE.Color(0x7d8f68)
  scene.fog = null
  if (S.turn === 'auto') turnAt = (t * 24) % 360
  else turnAt = +S.turn
  begin()
  for (const k of cells) put(k.kind, k.how, k.x, 0, 0, (turnAt * Math.PI) / 180, clipAt(bodies[k.id], S.clip, t), k.look)
  end()
  const n = S.quest ? Math.max(8, Math.round(S.px * 1.7)) : cell
  const rt = target(n * cols, n * rows)
  renderer.setRenderTarget(rt)
  renderer.info.reset()
  rt.scissorTest = true
  for (const k of cells) {
    const body = bodies[k.id], size = body.sizeM, d = distFor(size, S.px), mid = body.bounds.max[1] / 2, e = (S.up * Math.PI) / 180
    cam.fov = (2 * Math.atan((size * 0.85) / d) * 180) / Math.PI
    cam.aspect = 1
    cam.near = Math.max(0.05, d - size * 3)
    cam.far = d + size * 4
    cam.position.set(k.x, mid + Math.sin(e) * d, Math.cos(e) * d)
    cam.lookAt(k.x, mid, 0)
    cam.updateProjectionMatrix()
    rt.viewport.set(k.c * n, k.r * n, n, n)
    rt.scissor.copy(rt.viewport)
    renderer.setRenderTarget(rt)
    only(k.how === 'mesh' ? k.kind : null) // each cell sees one body; the rest would be transformed for nothing
    renderer.render(scene, cam)
  }
  rt.scissorTest = false
  rt.viewport.set(0, 0, rt.width, rt.height)
  renderer.setRenderTarget(null)
  renderer.setViewport((W - gridW) / 2, 0, gridW, cell * rows)
  renderer.render(blitScene, blitCam)
  info.textContent = S.one ? puppets.kinds[IDS.indexOf(S.one)].info.join('\n') : `click a name to see one creature large\nmarionette quads: ${[...new Set(cells.map((k) => k.kind))].map((i) => puppets.kinds[i].rows.length).join(' ')} of ${QUADS}`
}

// ---- meadow --------------------------------------------------------------------------------------------

const eye = { x: 0, z: 0, yaw: +(Q.get('yaw') ?? 0), pitch: +(Q.get('pitch') ?? -0.04) }
function drawMeadow(t, dt) {
  ground.visible = true
  scene.background = new THREE.Color(0xa9c4d8)
  scene.fog = new THREE.Fog(0xa9c4d8, 60, 260)
  const f = 5 * dt * ((keys.w ? 1 : 0) - (keys.s ? 1 : 0)), g = 5 * dt * ((keys.d ? 1 : 0) - (keys.a ? 1 : 0))
  eye.x += Math.sin(eye.yaw) * f + Math.cos(eye.yaw) * g
  eye.z += -Math.cos(eye.yaw) * f + Math.sin(eye.yaw) * g
  begin()
  const { near, far, fading } = meadow(t, eye, S.far, S.all, dt)
  end()
  const vfov = 60, n = S.quest ? Math.round(vfov * PX_DEG) : H
  cam.fov = vfov
  cam.aspect = W / H
  cam.near = 0.1
  cam.far = 500
  cam.position.set(eye.x, 1.6, eye.z)
  cam.rotation.set(eye.pitch, -eye.yaw, 0, 'YXZ')
  cam.updateProjectionMatrix()
  const rt = target(Math.round(n * cam.aspect), n)
  rt.viewport.set(0, 0, rt.width, rt.height)
  renderer.info.reset()
  renderer.setRenderTarget(rt)
  renderer.render(scene, cam)
  const calls = renderer.info.render.calls, tris = renderer.info.render.triangles
  renderer.setRenderTarget(null)
  renderer.setViewport(0, 0, W, H)
  renderer.render(blitScene, blitCam)
  const farDraws = S.far === 'mesh' ? `up to ${IDS.length}` : far ? 1 : 0
  info.textContent = `${near} near as meshes, ${far} far as ${FAR[S.far].toLowerCase()}, ${fading} dissolving\nfar beings: ${farDraws} draw${farDraws === 1 ? '' : 's'}\nwhole scene: ${calls} draws, ${(tris / 1000).toFixed(0)}k triangles`
}
const keys = {}
addEventListener('keydown', (e) => { keys[e.key.toLowerCase()] = true; if (S.mode === 'meadow' && FARS[+e.key - 1]) { S.far = FARS[+e.key - 1]; controls() } })
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false })
addEventListener('blur', () => { for (const k in keys) keys[k] = false })
canvas.addEventListener('pointermove', (e) => { if (e.buttons && S.mode === 'meadow') { eye.yaw -= e.movementX * 0.003; eye.pitch = Math.max(-1.2, Math.min(1.2, eye.pitch + e.movementY * 0.003)) } })

controls()
layout()
addEventListener('resize', layout)
/** How much of each stand-in's outline is the mesh's (shared pixels over all pixels), over `n` headings and moments. */
function score(n, px, up, mode = 'grid') {
  const ids = mode === 'people' ? PEOPLE_IDS : CREATURE_IDS
  Object.assign(S, { mode, one: null, px, up, quest: true })
  layout()
  const sum = IDS.map(() => [0, 0, 0, 0])
  for (let i = 0; i < n; i++) {
    S.turn = String((i * 360) / n + 7)
    drawGrid(i * 0.37)
    const w = low.width, h = low.height, buf = new Uint16Array(w * h * 4), c = w / cols
    renderer.readRenderTargetPixels(low, 0, 0, w, h, buf)
    const on = (x, y) => { const k = (y * w + x) * 4; return buf[k] !== buf[0] || buf[k + 1] !== buf[1] || buf[k + 2] !== buf[2] }
    const base = new Map(cells.filter((k) => k.how === 'mesh').map((k) => [k.id, k]))
    for (const k of cells) {
      const b = base.get(k.id)
      let both = 0, any = 0
      for (let y = 0; y < c; y++) for (let x = 0; x < c; x++) { const p = on(k.c * c + x, k.r * c + y), q = on(b.c * c + x, b.r * c + y); if (p && q) both++; if (p || q) any++ }
      sum[k.kind][FARS.indexOf(k.how)] += both / any / n
    }
  }
  return ids.map((id) => `${id.padEnd(20)} ${sum[IDS.indexOf(id)].slice(1).map((v) => String(Math.round(v * 100)).padStart(4)).join('')}`).join('\n') + `\n${'all'.padEnd(20)} ${[1, 2, 3].map((f) => String(Math.round(sum.reduce((a, x) => a + x[f], 0) / ids.length * 100)).padStart(4)).join('')}`
}
/** Suns for `light`, as directions in the camera's frame at heading 0 (+Z is behind the viewer), and two with no sun: `sky` the page's own, `flat` even light, which shows the pictures' colour alone. */
const SUNS = { page: [-0.5, 1, 0.65], front: [0, 0.4, 1], behind: [0, 0.4, -1], left: [-1, 0.4, 0], right: [1, 0.4, 0], overhead: [0, 1, 0], sky: null, flat: null }
/** Each stand-in's mean brightness as a percentage of its mesh's, in linear light, over `n` headings and moments: a table of bodies by sun. */
function light(how, n, px, up, mode = 'grid') {
  const ids = mode === 'people' ? PEOPLE_IDS : CREATURE_IDS, was = { sun: sun.intensity, at: sun.position.clone(), sky: sky.color.clone(), ground: sky.groundColor.clone() }
  Object.assign(S, { mode, one: null, px, up, quest: true })
  layout()
  const table = Object.entries(SUNS).map(([name, at]) => {
    sun.intensity = at ? was.sun : 0
    if (at) sun.position.set(...at)
    if (name === 'flat') { sky.color.set(0xffffff); sky.groundColor.set(0xffffff) }
    const sum = new Map(cells.map((k) => [k, [0, 0]]))
    for (let i = 0; i < n; i++) {
      S.turn = String((i * 360) / n + 7)
      drawGrid(i * 0.37)
      const w = low.width, h = low.height, buf = new Uint16Array(w * h * 4), c = w / cols, f = THREE.DataUtils.fromHalfFloat
      renderer.readRenderTargetPixels(low, 0, 0, w, h, buf)
      for (const k of cells) for (let y = 0; y < c; y++) for (let x = 0; x < c; x++) {
        const o = ((k.r * c + y) * w + k.c * c + x) * 4
        if (buf[o] === buf[0] && buf[o + 1] === buf[1] && buf[o + 2] === buf[2]) continue
        const s = sum.get(k)
        s[0] += 0.2126 * f(buf[o]) + 0.7152 * f(buf[o + 1]) + 0.0722 * f(buf[o + 2]); s[1]++
      }
    }
    const mean = (id, way) => { const s = sum.get(cells.find((k) => k.id === id && k.how === way)); return s[0] / s[1] }
    return ids.map((id) => (100 * mean(id, how)) / mean(id, 'mesh'))
  })
  sun.intensity = was.sun; sun.position.copy(was.at); sky.color.copy(was.sky); sky.groundColor.copy(was.ground)
  const line = (name, v) => name.padEnd(20) + v.map((x) => String(Math.round(x)).padStart(9)).join('')
  return [line(how, []) + Object.keys(SUNS).map((s) => s.padStart(9)).join(''), ...ids.map((id, i) => line(id, table.map((t) => t[i]))), line('all', table.map((t) => t.reduce((a, b) => a + b, 0) / ids.length))].join('\n')
}
window.__trial = { score, light, renderer, stage, puppets, S, controls, layout, eye }
console.log(`marionettes: ${puppets.pictures} pictures, quads ${IDS.map((id, i) => `${id} ${puppets.kinds[i].rows.length}`).join(', ')}`)
let last = performance.now(), frames = 0
renderer.setAnimationLoop(() => {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000)
  last = now
  clock = S.t === null ? clock + dt : S.t
  S.mode === 'meadow' ? drawMeadow(clock, dt) : drawGrid(clock)
  if (++frames >= 3) window.__shot = true
  window.__frame = frames
})
