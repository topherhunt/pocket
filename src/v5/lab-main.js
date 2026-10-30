// The landform lab (v5-lab.html): a patch sculpted, meshed and walked, with its graph, ladders and ropes, placeholder trees, the reach the gate walked and any faults it found. Double-click to stand where you clicked.
// The patch is the hand-written LAB (?biome= restyles it), or with ?room= one room of the v5 island's continuous ground (terra.js).
import THREE from '../three-instance.js'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { SEED } from '../v2/config.js'
import { loadMacro } from '../v4/macro.js'
import { planGraph } from '../v4/graph.js'
import { LAB } from './lab-graph.js'
import { sculpt } from './sculpt.js'
import { ROOM5 } from './room-lab.js'
import { terraRoom } from './terra.js'
import { styleOf } from './style.js'
import { LOOK, meshField } from './mesh.js'
import { verify } from './verify.js'
import { scatter } from './scatter.js'

const params = new URLSearchParams(location.search)
const $ = (id) => document.getElementById(id)
const show = { graph: true, trees: true, walk: false, faults: true }
for (const k of params.get('hide')?.split(',') ?? []) { if (!(k in show)) throw new Error(`hide: unknown layer ${k}`); show[k] = false }
for (const k of params.get('show')?.split(',') ?? []) { if (!(k in show)) throw new Error(`show: unknown layer ${k}`); show[k] = true }
const EDGE = { path: 0xffffff, hidden: 0x6dff7a, bridge: 0xffd84a, drop: 0xff9a3a, ladder: 0x4ad8ff, rope: 0xff5ad8 }
const NODE = { exit: 0x4ad8ff, glade: 0xffffff, feature: 0xffd84a, way: 0xbbbbbb, cave: 0xc27bff, treasure: 0x6dff7a, lair: 0xff4a4a }

const LAB_BIOMES = ['forest', 'jungle', 'canyon', 'snow']
const t0 = performance.now()
let lab, field, graph = null, dropped = []
const roomId = params.has('room') ? +params.get('room') : null
const seed = +(params.get('seed') ?? 1), rooms = +(params.get('rooms') ?? 90)
if (roomId !== null) {
  const macro = await loadMacro({ seed: SEED, get: (p) => fetch(p), root: `/world-v3/${SEED}` })
  graph = planGraph(macro, { seed, rooms, minExits: ROOM5.minExits })
  if (!graph.rooms[roomId]) throw new Error(`room ${roomId}: no such room among ${graph.rooms.length}`)
  ;({ lab, field, dropped } = terraRoom(graph, macro, roomId))
} else {
  lab = params.has('biome') ? { ...LAB, biome: params.get('biome') } : LAB
  field = sculpt(lab)
}
const look = styleOf(lab.biome).look

const stage = $('stage')
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setPixelRatio(Math.min(2, devicePixelRatio))
stage.append(renderer.domElement)
const scene = new THREE.Scene()
scene.background = new THREE.Color().setRGB(...look.sky)
scene.fog = new THREE.Fog(scene.background, 250, 900)
const camera = new THREE.PerspectiveCamera(60, 1, 0.2, 3000)
const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3020, 1.1))
const sun = new THREE.DirectionalLight(0xfff1dc, 1.4)
sun.position.set(...LOOK.sun)
scene.add(sun)

function resize() {
  const r = stage.getBoundingClientRect()
  renderer.setSize(r.width, r.height)
  camera.aspect = r.width / r.height
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize)
const linear = (c) => c.map((v) => Math.pow(Math.max(0, v), 2.2))

function label(text, colour) {
  const c = document.createElement('canvas'), ctx = c.getContext('2d')
  ctx.font = 'bold 28px monospace'
  c.width = ctx.measureText(text).width + 20
  c.height = 46
  ctx.font = 'bold 28px monospace'
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, c.width, c.height)
  ctx.fillStyle = colour; ctx.fillText(text, 10, 34)
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }))
  sp.scale.set(c.width / 9, c.height / 9, 1)
  sp.renderOrder = 10
  return sp
}

const grid = field.fillGrid()
const t1 = performance.now()
const mesh = meshField(field, grid)
const t2 = performance.now()
const gate = verify(field, grid)
const t3 = performance.now()
const flora = scatter(field, grid)

const groups = {}
{
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(mesh.position, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(mesh.normal, 3))
  geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(mesh.color.map((v) => Math.pow(Math.max(0, v), 2.2))), 3))
  geo.setIndex(new THREE.BufferAttribute(mesh.index, 1))
  groups.terrain = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }))
  // The sea, run out past the patch to the fog.
  if (Number.isFinite(field.waterY)) {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x2a5d78, transparent: true, opacity: 0.85 }))
    sea.position.set(lab.size / 2, field.waterY, lab.size / 2)
    groups.terrain.add(sea)
  }
}

const floorAt = (x, z) => field.F[Math.round(z) * field.n + Math.round(x)]

function graphLayer() {
  const g = new THREE.Group()
  for (const L of field.links) {
    const pts = field.route(L).map(([x, y, z]) => new THREE.Vector3(x, y + 0.5, z))
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: EDGE[L.e.kind], depthTest: false, transparent: true, opacity: 0.8 })))
  }
  const dot = new THREE.SphereGeometry(1, 10, 8)
  for (const d of lab.nodes) {
    const m = new THREE.Mesh(dot, new THREE.MeshBasicMaterial({ color: NODE[d.kind], depthTest: false }))
    const y = floorAt(...d.at)
    m.position.set(d.at[0], y + 1, d.at[1])
    m.renderOrder = 5
    const sp = label(`${d.id} ${d.kind}`, '#' + NODE[d.kind].toString(16).padStart(6, '0'))
    sp.position.set(d.at[0], y + 6, d.at[1])
    g.add(m, sp)
  }
  return g
}

// Ladders against the cliff an edge climbs; ropes coiled 0.35 m in from the top edge, hanging 0.2 m out from it (DESIGN §41 The rope).
function props() {
  const g = new THREE.Group()
  const wood = new THREE.MeshLambertMaterial({ color: 0x7a5a3a }), hemp = new THREE.MeshLambertMaterial({ color: 0xc8b48a })
  for (const { e, gap } of field.links) {
    if (e.kind !== 'ladder' && e.kind !== 'rope') continue
    // The floors 3 m either side of the cliff along its normal (a to b), as the gate's hop reads them.
    const ya = floorAt(gap.x - gap.nx * 3, gap.z - gap.nz * 3), yb = floorAt(gap.x + gap.nx * 3, gap.z + gap.nz * 3)
    const lo = Math.min(ya, yb), hi = Math.max(ya, yb), toLow = ya < yb ? -1 : 1
    const p = new THREE.Group()
    p.position.set(gap.x, 0, gap.z)
    p.rotation.y = Math.atan2(gap.nx * toLow, gap.nz * toLow)
    if (e.kind === 'ladder') {
      const h = hi - lo + 1
      for (const side of [-0.3, 0.3]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.08), wood)
        rail.position.set(side, lo + h / 2, 0.25)
        p.add(rail)
      }
      for (let y = lo + 0.3; y < hi + 0.8; y += 0.3) {
        const rung = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.05, 0.05), wood)
        rung.position.set(0, y, 0.25)
        p.add(rung)
      }
    } else {
      const coil = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.09, 6, 14).rotateX(Math.PI / 2), hemp)
      coil.position.set(0, hi + 0.1, -0.35)
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, hi - lo), hemp)
      line.position.set(0, (hi + lo) / 2, 0.2)
      p.add(coil, line)
    }
    g.add(p)
  }
  return g
}

function trees() {
  const g = new THREE.Group()
  const n = flora.trees.length / 4
  const form = styleOf(lab.biome).trees.form
  const trunk = form === 'scrub' ? new THREE.CylinderGeometry(0.1, 0.18, 1.6, 5).translate(0, 0.8, 0) : new THREE.CylinderGeometry(0.25, 0.4, 16, 5).translate(0, 8, 0)
  const crown = { conifer: () => new THREE.ConeGeometry(3.4, 13, 7).translate(0, 3 + 6.5, 0), broadleaf: () => new THREE.IcosahedronGeometry(4.6, 1).scale(1, 0.75, 1).translate(0, 15, 0), scrub: () => new THREE.IcosahedronGeometry(1.4, 1).scale(1, 0.7, 1).translate(0, 1.5, 0) }[form]()
  const mt = new THREE.InstancedMesh(trunk, new THREE.MeshLambertMaterial({ color: 0x4a3626 }), n)
  const mc = new THREE.InstancedMesh(crown, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), n)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), v = new THREE.Vector3(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0)
  for (let t = 0; t < n; t++) {
    const [x, y, z, sc] = flora.trees.subarray(t * 4, t * 4 + 4)
    q.setFromAxisAngle(up, t * 2.4)
    m.compose(v.set(x, y - 0.2, z), q, s.set(sc, sc, sc))
    mt.setMatrixAt(t, m); mc.setMatrixAt(t, m)
    mc.setColorAt(t, c.setRGB(...linear(look.crown.map((u) => u * (0.85 + 0.3 * ((t * 0.618) % 1))))))
  }
  g.add(mt, mc)
  const nb = flora.bushes.length / 4
  const mb = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: new THREE.Color().setRGB(...linear(look.bush)), flatShading: true }), nb)
  for (let t = 0; t < nb; t++) {
    const [x, y, z, r] = flora.bushes.subarray(t * 4, t * 4 + 4)
    q.setFromAxisAngle(up, t * 2.4)
    mb.setMatrixAt(t, m.compose(v.set(x, y + r * 0.6, z), q, s.set(r, r * 1.1, r)))
  }
  g.add(mb)
  return g
}

function walk() {
  const { spans, reached } = gate, pts = []
  for (let k = 0; k < field.N; k++) {
    for (let s = spans.start[k]; s < spans.start[k + 1]; s++) if (reached[s]) pts.push(k % field.n, spans.top[s] + 0.15, (k / field.n) | 0)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3))
  return new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x40ffd0, size: 0.5 }))
}

function faults() {
  const g = new THREE.Group(), ball = new THREE.SphereGeometry(0.6, 8, 6)
  for (const [list, colour] of [[gate.forbidden, 0xff2020], [gate.leaks, 0xff00ff], [gate.stranded, 0xffa020]]) {
    for (const [x, y, z] of list) {
      const m = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: colour, depthTest: false }))
      m.position.set(x, y + 0.5, z)
      m.renderOrder = 6
      g.add(m)
    }
  }
  return g
}

groups.terrain.add(props())
groups.graph = graphLayer()
groups.trees = trees()
groups.walk = walk()
groups.faults = faults()
for (const [k, g] of Object.entries(groups)) { g.visible = show[k] ?? true; scene.add(g) }

const kinds = [0, 0, 0, 0, 0, 0, 0, 0]
for (const k of field.kind) kinds[k]++
const pct = (v) => `${((v / field.N) * 100).toFixed(0)}%`
const floorY = field.F.filter((_, k) => field.kind[k] === 0), yLo = Math.min(...floorY), yHi = Math.max(...floorY)
$('legend').innerHTML = Object.entries(EDGE).map(([k, c]) => `<span style="color:#${c.toString(16).padStart(6, '0')}">${k}</span>`).join(' ')
const ok = gate.mismatches.length === 0 && gate.forbidden.length === 0 && gate.leaks.length === 0 && gate.stranded.length <= gate.floor * 0.003
$('gate').innerHTML = [
  `<div class="qa-gate-verdict" style="color:${ok ? '#6dff7a' : '#ff4a4a'}">${ok ? 'PASS' : 'FAIL'}</div>`,
  `reach vs graph: ${gate.mismatches.length} mismatches${gate.mismatches.length ? ' -- ' + gate.mismatches.slice(0, 6).join('; ') : ''}`,
  `forbidden-band steps: ${gate.forbidden.length} (red)`,
  `leaks off the floor: ${gate.leaks.length} (magenta)`,
  `stranded floor: ${gate.stranded.length} of ${gate.floor} px (orange)`,
  `${gate.reachedCount} reached spans`,
  dropped.length ? `dropped spare edges the floors do not honour: ${dropped.join('; ')}` : '',
].filter(Boolean).join('<br>')
$('stats').textContent = [
  `${lab.size} m ${lab.biome} patch, lattice ${field.n}x${field.ny}x${field.n} at 1 m, y ${field.yMin}..${field.yMax}`,
  `floors span ${yLo.toFixed(0)}..${yHi.toFixed(0)} m (${(yHi - yLo).toFixed(0)} m)`,
  `edges: ${Object.entries(lab.edges.reduce((m, e) => ((m[e.kind] = (m[e.kind] ?? 0) + 1), m), {})).map(([k, v]) => `${k} ${v}`).join(', ')}`,
  `slopes (paths climbing 3 m or more) ${lab.edges.filter((e) => (e.kind === 'path' || e.kind === 'hidden') && Math.abs(field.byId.get(e.a).y - field.byId.get(e.b).y) >= 3).length} vs ladders and ropes ${lab.edges.filter((e) => e.kind === 'ladder' || e.kind === 'rope').length}`,
  `floor ${pct(kinds[0])}, wall ${pct(kinds[1])}, drop ${pct(kinds[2])}, ravine ${pct(kinds[3])}, thicket ${pct(kinds[4])}, sloped face ${pct(kinds[5])}, sea ${pct(kinds[6])}, beyond the edge ${pct(kinds[7])}`,
  `${(mesh.index.length / 3000).toFixed(0)}k tris, ${(mesh.position.length / 3000).toFixed(0)}k verts`,
  `${flora.trees.length / 4} trees, ${flora.bushes.length / 4} bushes`,
  `sculpt ${(t1 - t0).toFixed(0)} ms, mesh ${(t2 - t1).toFixed(0)} ms, walk ${(t3 - t2).toFixed(0)} ms`,
].join('\n')

// Where it stands in the world, and the patches beside it.
if (roomId !== null) {
  const r = graph.rooms[roomId], hrefOf = (id) => `/v5-lab.html?seed=${seed}&rooms=${rooms}&room=${id}`
  $('world').href = `/v5-world.html?seed=${seed}&rooms=${rooms}`
  $('what').textContent = `room ${roomId} of the v5 room map (seed ${seed}), fitted to the macro terrain at ${lab.room.scale.toFixed(2)} m per m`
  $('where-head').textContent = 'room'
  $('where').innerHTML = `<a class="qa-prev" href="${hrefOf((roomId + graph.rooms.length - 1) % graph.rooms.length)}">&larr; room ${(roomId + graph.rooms.length - 1) % graph.rooms.length}</a> <a class="qa-next" href="${hrefOf((roomId + 1) % graph.rooms.length)}">room ${(roomId + 1) % graph.rooms.length} &rarr;</a>`
  $('room').innerHTML = [
    `${r.biome}, macro heights ${r.height.min.toFixed(0)}..${r.height.max.toFixed(0)} m, so ${((r.height.max - r.height.min) * lab.room.scale * ROOM5.relief).toFixed(0)} m over the patch`,
    `${lab.nodes.filter((d) => d.kind === 'exit').length} exits:`,
    ...lab.nodes.filter((d) => d.kind === 'exit').map((d) => `  ${d.id} (${d.via}) -> <a href="${hrefOf(d.to)}">room ${d.to}</a> (${graph.rooms[d.to].biome})`),
  ].join('\n')
} else {
  $('what').textContent = `bible §9 build steps 1-2: the hand-written 256 m patch from src/v5/lab-graph.js${lab.biome === LAB.biome ? '' : `, restyled ${lab.biome}`}`
  $('where-head').textContent = 'biome'
  $('where').innerHTML = LAB_BIOMES.map((b) => `<a class="qa-biome-${b}${b === lab.biome ? ' on' : ''}" href="/v5-lab.html${b === LAB.biome ? '' : `?biome=${b}`}">${b}</a>`).join(' ')
}

function overview() {
  const mid = (yLo + yHi) / 2
  controls.target.set(128, mid, 128)
  camera.position.set(128 + 150, mid + 140 + (yHi - yLo) / 2, 128 + 210)
  controls.update()
}
renderer.domElement.addEventListener('dblclick', (ev) => {
  const rect = renderer.domElement.getBoundingClientRect()
  const ray = new THREE.Raycaster()
  ray.setFromCamera(new THREE.Vector2(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1), camera)
  const hit = ray.intersectObject(groups.terrain, false)[0]
  if (!hit) return
  const eye = hit.point.clone().add(new THREE.Vector3(0, 1.7, 0))
  const look = new THREE.Vector3().subVectors(eye, camera.position).setY(0).normalize()
  camera.position.copy(eye)
  controls.target.copy(eye).addScaledVector(look, 0.5)
  controls.update()
})
const toggles = $('toggles')
for (const k of Object.keys(show)) {
  const b = document.createElement('button')
  b.textContent = k
  b.className = `qa-toggle-${k}`
  b.classList.toggle('on', show[k])
  b.onclick = () => { show[k] = !show[k]; b.classList.toggle('on', show[k]); groups[k].visible = show[k] }
  toggles.append(b)
}
$('overview').onclick = overview

resize()
overview()
const cam = params.get('cam')?.split(',').map(Number)
if (cam?.length === 6) { camera.position.set(...cam.slice(0, 3)); controls.target.set(...cam.slice(3)); controls.update() }
requestAnimationFrame(() => requestAnimationFrame(() => { window.__shot = true }))
renderer.setAnimationLoop(() => { controls.update(); renderer.render(scene, camera) })
